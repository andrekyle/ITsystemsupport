import { supabase } from "./supabase";
import { clearDeviceSessions } from "./deviceSession";
import { isLargeStateKey, isProgressKey, loadUnitPack, unitPackSnapshot, receiveUnitPack, storedUnitPacks, clearUnitPacks } from "./unitStorage";
import { mergeProgressChanges, mergeProgressEvidence, parseProgressSnapshot } from "./progressEvidence";
import { hasPendingLessonEdits, receiveLessonEdits } from "./lessonEditStore";
import {
  PENDING_KEY,
  pendingWrites,
  loadPendingWrites,
  rememberPendingWrite,
  forgetPendingWrite,
  waitForPendingWrites,
} from "./syncPendingStorage";
import {
  clearOnboardingPacks,
  ONBOARDING_KEY,
  receiveOnboardingPacks,
} from "./onboardingStorage";
import { TENANT_ID } from "./tenant";
import type { ProgressState } from "../types";

/**
 * Cloud sync for the app's localStorage state.
 *
 * Every `itss.*` key (except device-local ones) is mirrored to the
 * `app_state` table in Supabase, one row per key, scoped to the signed-in
 * auth user. On login the cloud snapshot is written into localStorage before
 * the app renders, so every existing hook keeps working unchanged.
 * Pending payloads live in IndexedDB, including legacy syncPending migration,
 * so file data is never duplicated into quota-limited localStorage.
 * Pending queues are tenant-isolated. Unowned legacy poll caches are never
 * seeded into cloud state; Voting loads the tenant's authoritative record.
 */

const PREFIX = "itss.";
const UNIT_BUILDER_SAVE_PROBE = "unitbuilder-save-probe.";
const ATTENDANCE_REGISTER_RE = /^itss\.attendance\.(\d{4}-\d{2}-\d{2})$/;
const attendanceMigrationKey = (date: string) => `itssDevice.attendanceMigrated.${date}`;
const TENANT_CACHE_KEY = "itssDevice.cloudTenant";
/** device-local keys that should not follow the account across devices */
const LOCAL_ONLY = new Set(["itss.session", "itss.route", "itss.theme", "itss.activeCourse", PENDING_KEY]);

/** keys whose content is shared with every account (facilitator uploads,
 *  attendance registers, announcements, Q&A, reviews, outcomes, audit trail) */
function isShared(key: string) {
  return (
    key.endsWith(".shared") ||
    key.startsWith("itss.planslides.") ||
    key.startsWith("itss.deckoverrides.") ||
    key.startsWith("itss.lessonfigs.") ||
    key.startsWith("itss.lessonedits.") ||
    key.startsWith("itss.attendance.")
  );
}

let userId: string | null = null;
const timers = new Map<string, ReturnType<typeof setTimeout>>();
// the untouched setter, captured before installSync() wraps it
const rawSet = localStorage.setItem.bind(localStorage);
function rememberPending(key: string, value: string | null, baseValue = isProgressKey(key) ? unitPackSnapshot(key) : undefined) {
  if (!userId) return Promise.resolve();
  const existing = pendingFor(key);
  return rememberPendingWrite({
    userId, tenantId: TENANT_ID, key, value, revision: crypto.randomUUID(),
    baseValue: existing ? existing.baseValue : baseValue,
  });
}
function pendingFor(key: string) {
  return pendingWrites().find(write => write.userId === userId && write.tenantId === TENANT_ID && write.key === key);
}

/** Whether the current account still has an unsent value for this key. */
export function hasPendingCloudWrite(key: string): boolean {
  return !!pendingFor(key);
}
const pushes = new Map<string, Promise<boolean>>();
const pushErrors = new Map<string, string>();

/** Store a value that was just pulled FROM the cloud without echoing it back
 *  up — an echo could land after someone else's newer save and undo it. */
export function writeFromCloud(key: string, value: string): void | Promise<void> {
  if (key.startsWith(UNIT_BUILDER_SAVE_PROBE)) return;
  if (key.startsWith("itss.presence.")) return;
  if (isProgressKey(key)) return reconcileCloudProgress(key, value).catch(error => {
    console.error("Could not reconcile saved progress; the original local copy was kept:", error);
    throw error;
  });
  if (pendingFor(key)) return;
  if (key === ONBOARDING_KEY) {
    receiveOnboardingPacks(value);
    return;
  }
  if(isLargeStateKey(key)){receiveUnitPack(key,value);return;}
  if(key.startsWith("itss.lessonedits.")){
    if (!hasPendingLessonEdits(key)) receiveLessonEdits(key,value);
    return;
  }
  const attendanceMatch = key.match(ATTENDANCE_REGISTER_RE);
  if (attendanceMatch && !localStorage.getItem(attendanceMigrationKey(attendanceMatch[1]))) {
    // One-time recovery for legacy registers: different devices may hold
    // rows that were lost when the old whole-register cloud blob was last
    // overwritten. Preserve the union until AttendancePage has uploaded each
    // row into its new collision-free record.
    try {
      const localValue = localStorage.getItem(key);
      if (localValue) {
        const local = JSON.parse(localValue) as {
          header?: Record<string, string>;
          rows?: Record<string, unknown>;
          order?: string[];
        };
        const cloud = JSON.parse(value) as typeof local;
        const localRows = local.rows ?? {};
        const cloudRows = cloud.rows ?? {};
        const cloudOrder = cloud.order ?? [];
        const localOrder = local.order ?? [];
        value = JSON.stringify({
          ...cloud,
          header: { ...(cloud.header ?? {}), ...(local.header ?? {}) },
          rows: { ...cloudRows, ...localRows },
          order: [...cloudOrder, ...localOrder.filter((id) => !cloudOrder.includes(id))],
        });
      }
    } catch {
      /* malformed legacy data falls back to the valid cloud value */
    }
  }
  rawSet(key, value);
  if (key === "itss.staff-assignments.shared") window.dispatchEvent(new Event("itss:staff-assignments"));
  if (key === "itss.profiles" || (key.startsWith("itss.course.") && key.endsWith(".shared"))) {
    window.dispatchEvent(new StorageEvent("storage", { key }));
  }
}

export async function refreshSharedKeys(keys: readonly string[]): Promise<void> {
  if (supabase && keys.length) {
    const { data, error } = await supabase
      .from("shared_state")
      .select("key,value")
      .eq("tenant_id", TENANT_ID)
      .in("key", [...keys]);
    if (error) throw new Error(`Could not refresh shared workflow data: ${error.message}`);
    for (const row of data ?? []) await writeFromCloud(row.key, row.value);
  }
  for (const key of keys) {
    try {
      window.dispatchEvent(new StorageEvent("storage", { key }));
    } catch {
      window.dispatchEvent(new Event("storage"));
    }
  }
}

/** Course rosters need a small independent read, even if bulk content sync fails. */
export async function refreshCourseCatalogue(): Promise<void> {
  if (!supabase) return;
  const owner = userId;
  const { data, error } = await supabase.from("shared_state").select("key,value")
    .eq("tenant_id", TENANT_ID).like("key", "itss.course.%.shared");
  if (userId !== owner) return;
  if (error) throw new Error(`Could not check course assignments: ${error.message}`);
  for (const row of data ?? []) await writeFromCloud(row.key, row.value);
}

async function reconcileCloudProgress(key: string, value: string): Promise<void> {
  const owner = userId;
  const cloud = parseProgressSnapshot(value);
  await loadUnitPack(key);
  if (userId !== owner) return;
  const pending = pendingFor(key);
  if (pending?.value === null) return;
  const localValue = pending?.value ?? unitPackSnapshot(key);
  const local = localValue === null ? undefined : parseProgressSnapshot(localValue);
  // Pending edits apply only changed fields. With no pending edits, recover
  // missing evidence while preferring the cloud's nonempty narrative fields.
  const merged = JSON.stringify(local
    ? pending ? mergeProgressWrite(local, cloud, pending.baseValue) : mergeProgressEvidence(local, cloud)
    : cloud);
  const persisted = pending ? rememberPendingWrite({
    ...pending, value: merged, baseValue: value, revision: crypto.randomUUID(),
  }) : Promise.resolve();
  receiveUnitPack(key, merged, true);
  await persisted;
}

function mergeProgressWrite(local: ProgressState, current: ProgressState, baseValue?: string | null): ProgressState {
  if (baseValue === undefined) return mergeProgressEvidence(current, local, "save");
  return mergeProgressChanges(baseValue === null ? { units: {} } : parseProgressSnapshot(baseValue), local, current);
}

function syncable(key: string) {
  return key.startsWith(PREFIX) && !LOCAL_ONLY.has(key) && !key.startsWith(UNIT_BUILDER_SAVE_PROBE);
}

/** Profile id encoded in account-owned learner state. Old facilitator/device
 * copies can retain these keys after the profile has moved to its own account;
 * they must not recreate deleted duplicate cloud rows on the next sign-in. */
function ownedProfileId(key: string): string | undefined {
  const direct = key.match(
    /^itss\.(?:progress|poe|notes|noteorder|notetitles|checklist|sectiond)\.(?:custom-[^.]+\.)?([^.]+)$/
  );
  if (direct) return direct[1];
  return key.match(/^itss\.lessonquiz\.(?:custom-[^.]+\.)?([^.]+)\./)?.[1];
}

async function pushProgress(key: string, value: string, owner: string): Promise<void> {
  if (!supabase) throw new Error("Cloud saving is unavailable.");
  for (let attempt = 0; attempt < 3; attempt++) {
    const remote = await supabase.from("app_state").select("value,updated_at")
      .eq("user_id", owner).eq("tenant_id", TENANT_ID).eq("key", key).maybeSingle();
    if (remote.error) throw new Error(remote.error.message);
    if (userId !== owner) throw new Error("The signed-in account changed while saving.");
    const pending = pendingFor(key);
    if (pending?.value === null) throw new Error("This progress was removed while saving. Retry the latest change.");
    const local = parseProgressSnapshot(pending?.value ?? value);
    const current = remote.data ? parseProgressSnapshot(remote.data.value) : { units: {} };
    const merged = JSON.stringify(mergeProgressWrite(local, current, pending?.baseValue));
    if (pending) {
      await rememberPendingWrite({ ...pending, value: merged, baseValue: remote.data?.value ?? null });
    }
    if (userId !== owner) throw new Error("The signed-in account changed while saving.");
    const updatedAt = new Date(Math.max(Date.now(),
      remote.data ? new Date(remote.data.updated_at).getTime() + 1 : 0)).toISOString();
    const result = remote.data
      ? await supabase.from("app_state").update({ value: merged, updated_at: updatedAt })
        .eq("user_id", owner).eq("tenant_id", TENANT_ID).eq("key", key)
        .eq("updated_at", remote.data.updated_at).select("key").maybeSingle()
      : await supabase.from("app_state").insert({
        user_id: owner, tenant_id: TENANT_ID, key, value: merged, updated_at: updatedAt,
      }).select("key").maybeSingle();
    if (result.error) {
      if (result.error.code === "23505") continue;
      throw new Error(result.error.message);
    }
    if (!result.data) continue; // Another device saved after our read; merge its new revision.
    if (userId === owner && pendingFor(key)?.revision === pending?.revision) {
      receiveUnitPack(key, merged, true);
    }
    return;
  }
  throw new Error("Progress changed on another device while saving. Your edits are still on this device. Keep this page open and reconnect or edit again to retry.");
}

async function pushKey(key: string, value: string | null) {
  if (!supabase || !userId) return false;
  const owner = userId;
  const previous = pushes.get(key);
  const pushing = (async () => {
    await previous;
    await waitForPendingWrites();
    if (userId !== owner) return false;
    const pending = pendingFor(key);
    if (pending) value = pending.value;
    try {
      let result;
      if (isShared(key)) {
        if (value === null) {
          result = await supabase.from("shared_state").delete().eq("tenant_id", TENANT_ID).eq("key", key);
        } else {
          result = await supabase
            .from("shared_state")
            .upsert({ tenant_id: TENANT_ID, key, value, updated_at: new Date().toISOString() }, { onConflict: "tenant_id,key" });
        }
      } else if (value === null) {
        result = await supabase.from("app_state").delete().eq("user_id", owner).eq("tenant_id", TENANT_ID).eq("key", key);
      } else if (isProgressKey(key)) {
        await pushProgress(key, value, owner);
        result = { error: null };
      } else {
        result = await supabase
          .from("app_state")
          .upsert(
            { user_id: owner, tenant_id: TENANT_ID, key, value, updated_at: new Date().toISOString() },
            { onConflict: "tenant_id,user_id,key" }
          );
      }
      if (result.error) {
        pushErrors.set(key, result.error.message || "The database rejected the save.");
        return false;
      }
      if (pending) await forgetPendingWrite(pending);
      pushErrors.delete(key);
      return true;
    } catch (error) {
      pushErrors.set(key, error instanceof Error ? error.message : "The cloud request failed.");
      // Keep the durable pending write for the next connection or reload.
      return false;
    }
  })();
  pushes.set(key, pushing);
  const saved = await pushing;
  if (pushes.get(key) === pushing) pushes.delete(key);
  return saved;
}

function queue(key: string, value: string | null, baseValue?: string | null) {
  const persisted = rememberPending(key, value, baseValue);
  void persisted.catch(error => console.error("Could not persist pending cloud save:", error));
  const existing = timers.get(key);
  if (existing) clearTimeout(existing);
  timers.set(
    key,
    setTimeout(() => {
      timers.delete(key);
      void persisted.then(() => pushKey(key, value)).catch(error =>
        console.error("Could not queue cloud save:", error));
    }, 600)
  );
}

/** Immediately push a key's current localStorage state to the cloud,
 *  bypassing the debounce — for destructive actions (e.g. removing a
 *  profile) that must not lose the race against navigation/tab close. */
export async function flushKey(key: string, requireCloud = false): Promise<void> {
  return flushValue(key, localStorage.getItem(key), requireCloud);
}

/** Immediately push an explicit value that is stored outside localStorage. */
export async function flushValue(
  key: string,
  value: string | null,
  requireCloud = false
): Promise<void> {
  if (requireCloud && (!supabase || !userId)) {
    throw new Error("Cloud saving requires a connection and a signed-in account. Your edits have not been saved to the cloud.");
  }
  const t = timers.get(key);
  if (t) {
    clearTimeout(t);
    timers.delete(key);
  }
  if (requireCloud) {
    try {
      await rememberPending(key, value);
    } catch (error) {
      console.error("Could not persist pending cloud save:", error);
      throw new Error("This browser could not store the pending cloud save. Check browser storage permissions and available disk space, then try again.");
    }
  }
  const saved = await pushKey(key, value);
  if (requireCloud && !saved) {
    const detail = pushErrors.get(key);
    throw new Error(detail
      ? `Cloud save failed: ${detail}. Your edits are still on this device.`
      : "Cloud save failed. Your edits are still on this device and will retry when you reconnect.");
  }
  if (requireCloud && pendingFor(key)) throw new Error("More edits were made while saving. The latest changes remain queued for automatic saving.");
}

/** Save every edit queued for the signed-in account before an operation that
 * removes its local data (notably sign-out).  A failed push deliberately
 * rejects so the caller can keep the local copy instead of losing work. */
export async function flushPendingCloudWrites(): Promise<void> {
  if (!supabase || !userId) return;

  const owner = userId;
  const ownedPending = () => pendingWrites().filter(
    write => write.userId === owner && write.tenantId === TENANT_ID
  );

  // A blur handler or another in-flight update can create a newer revision
  // while its previous revision is being uploaded. Retry a bounded number of
  // snapshots so that normal revision races do not permanently block sign-out.
  for (let pass = 0; pass < 4; pass++) {
    await waitForPendingWrites();
    if (userId !== owner) return;
    const keys = new Set<string>([
      ...timers.keys(),
      ...ownedPending().map(write => write.key),
    ]);
    if (keys.size === 0) return;

    for (const key of keys) {
      const timer = timers.get(key);
      if (timer) clearTimeout(timer);
      timers.delete(key);
      const pending = ownedPending().find(write => write.key === key);
      const value = pending ? pending.value : localStorage.getItem(key);
      const saved = await pushKey(key, value);
      if (!saved) {
        const detail = pushErrors.get(key);
        throw new Error(detail
          ? `Cloud save failed: ${detail}. Your work is still on this device.`
          : "Cloud save failed. Your work is still on this device.");
      }
    }

    await waitForPendingWrites();
    if (ownedPending().length === 0 && timers.size === 0) return;
  }

  throw new Error("New edits kept arriving while cloud saving. Your latest work is still on this device.");
}

/**
 * Patch localStorage so every write/removal of a syncable key is mirrored to
 * the cloud. Installed once at startup; harmless in local-only mode because
 * pushes are no-ops until a user id is set.
 */
export function installSync() {
  const remove = localStorage.removeItem.bind(localStorage);
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith(UNIT_BUILDER_SAVE_PROBE)) remove(key);
    }
  } catch {
    /* legacy cleanup is best effort */
  }
  localStorage.setItem = (key: string, value: string) => {
    if (key.startsWith(UNIT_BUILDER_SAVE_PROBE)) return;
    if(isLargeStateKey(key)){
      const baseValue = isProgressKey(key) ? unitPackSnapshot(key) : undefined;
      receiveUnitPack(key,value);
      if(syncable(key))queue(key,value,baseValue);
      return;
    }
    rawSet(key, value);
    if (syncable(key)) queue(key, value);
  };
  localStorage.removeItem = (key: string) => {
    remove(key);
    if (syncable(key)) queue(key, null);
  };
  window.addEventListener("online", () => {
    for (const write of pendingWrites().filter(write => write.userId === userId && write.tenantId === TENANT_ID)) {
      void pushKey(write.key, write.value);
    }
  });
}

/**
 * Hydrate localStorage from the signed-in user's cloud snapshot, then push up
 * any local keys the cloud does not have yet (first login from this device).
 * Cloud values win unless this account has an unsynced local write. Progress
 * reconciles saved evidence in either direction instead of replacing a record.
 */
export async function startSync(authUserId: string, onProgress?: (percent: number) => void): Promise<void> {
  userId = authUserId;
  if (!supabase) return;
  onProgress?.(0);
  const cachedTenant = localStorage.getItem(TENANT_CACHE_KEY);
  if (cachedTenant && cachedTenant !== TENANT_ID) {
    // A browser may be reused after the same deployment is reconfigured for a
    // different company. Never upload the previous tenant's local cache into
    // the new tenant merely because the new cloud has no matching keys yet.
    wipeLocalData();
  }
  // An absent marker is an older installation, not evidence of another tenant.
  localStorage.setItem(TENANT_CACHE_KEY, TENANT_ID);
  try {
    await loadPendingWrites();
  } catch (error) {
    console.error("Could not load pending cloud saves; cloud hydration was skipped to protect local edits:", error);
    return;
  }
  const dirtyAtStart = new Set(pendingWrites().filter(write => write.userId === authUserId && write.tenantId === TENANT_ID).map(write => write.key));
  onProgress?.(10);

  // Fetch independent access and content records together, while still waiting
  // for access records before exposing the hydrated app.
  const catalogueReady = refreshCourseCatalogue()
    .catch(error => console.error("Could not refresh course assignments:", error))
    .then(() => onProgress?.(25));
  const [own, shared] = await Promise.all([
    // app_state is readable across accounts (staff directory) — hydrate
    // strictly from THIS user's own rows
    supabase.from("app_state").select("key,value").eq("user_id", authUserId).eq("tenant_id", TENANT_ID),
    supabase.from("shared_state").select("key,value").eq("tenant_id", TENANT_ID),
    catalogueReady,
  ]);
  if (own.error || userId !== authUserId) return; // stay on local data rather than blocking the app
  onProgress?.(50);
  const recordCount = (own.data?.length ?? 0) + (shared.error ? 0 : shared.data?.length ?? 0);
  let cachedRecords = 0;
  const recordCached = () => onProgress?.(50 + Math.round(++cachedRecords / Math.max(1, recordCount) * 35));

  const cloudKeys = new Set<string>();
  for (const row of own.data ?? []) {
    cloudKeys.add(row.key);
    if (!LOCAL_ONLY.has(row.key) && (!dirtyAtStart.has(row.key) || isProgressKey(row.key))) {
      await writeFromCloud(row.key, row.value);
      if (userId !== authUserId) return;
    }
    recordCached();
  }
  for (const row of shared.error ? [] : shared.data ?? []) {
    cloudKeys.add(row.key);
    if (!LOCAL_ONLY.has(row.key) && !dirtyAtStart.has(row.key)) {
      try { await writeFromCloud(row.key, row.value); }
      catch (error) {
        console.error("Could not cache shared record:", row.key, error);
      }
    }
    recordCached();
  }
  onProgress?.(85);
  // When this account already has an authoritative cloud profile list, only
  // upload per-profile state for ids still present in that list. Without this
  // guard, a browser that once held another learner's seeded progress can
  // resurrect that duplicate row after an administrator consolidates it.
  let ownedProfileIds: Set<string> | null = null;
  if (cloudKeys.has("itss.profiles")) {
    try {
      const profiles = JSON.parse(localStorage.getItem("itss.profiles") ?? "[]") as { id?: string }[];
      ownedProfileIds = new Set(profiles.map((profile) => profile.id).filter((id): id is string => Boolean(id)));
    } catch {
      ownedProfileIds = null;
    }
  }
  const orphanedProfileState = (key: string) => {
    const profileId = ownedProfileId(key);
    return !!profileId && !!ownedProfileIds && !ownedProfileIds.has(profileId);
  };
  for (const write of pendingWrites().filter(write => write.userId === authUserId && write.tenantId === TENANT_ID)) {
    if (orphanedProfileState(write.key)) {
      await forgetPendingWrite(write);
      continue;
    }
    await pushKey(write.key, write.value);
  }

  // Shared course material is published explicitly by its editor. A cache
  // miss (or a truncated cloud listing) must never make a learner republish it.
  for(const [key,value] of await storedUnitPacks().catch(()=>[] as [string,string][])) {
    if(!isShared(key) && !cloudKeys.has(key) && !orphanedProfileState(key)) await pushKey(key,value);
  }
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    // Polls must come from an explicit tenant-aware mutation, never an unowned legacy cache.
    if (key && !isShared(key) && syncable(key) && !cloudKeys.has(key) && !orphanedProfileState(key)) {
      const value = localStorage.getItem(key);
      if (value !== null) void pushKey(key, value);
    }
  }
  onProgress?.(100);
}

export function stopSync() {
  userId = null;
  for (const t of timers.values()) clearTimeout(t);
  timers.clear();
}

/** Remove all synced app data from this browser (used on cloud sign-out). */
export function wipeLocalData() {
  clearDeviceSessions();
  clearUnitPacks();
  void clearOnboardingPacks();
  const doomed: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key === `itssDevice.polls.${TENANT_ID}` ||
        (key && key.startsWith(PREFIX) && key !== "itss.theme" && key !== "itss.activeCourse")) doomed.push(key);
  }
  for (const key of doomed) localStorage.removeItem(key);
}
