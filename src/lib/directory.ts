import { courseScopedKey } from "./courseScope";
import { rememberDeletedProfiles, deletedProfileIds } from './deletedProfiles';
import { assignmentForCourse, canSeeProfile, isAssignedStaff, readAssignments } from "./assignments";
import { activeCourseId } from "../data/courses";
import { parseLessonQuizState } from "./lessonQuizProgress";
import { hasVerifiedLegacyQuizContext, recoverLegacyQuizContext, verifyLegacyQuizSource } from "./legacyQuizRecovery";
import type { LessonQuizEvidence } from "./academicEvidence";
import { supabase } from "./supabase";
import type { EnrolmentInfo, PoeDoc, Profile, ProgressState } from "../types";
import { isCompanyAdministrator } from "../types";
import { getSession, loadProfiles, loadChecklistTicks, loadPoeDocs, loadProgress } from "../store";
import { TENANT_ID } from "./tenant";
import { mergeProgressEvidence } from "./progressEvidence";

export interface CloudDirectory {
  /** profiles synced by other signed-in accounts (this account's own rows excluded) */
  profiles: Profile[];
  /** profile id -> uploaded POE documents */
  poe: Record<string, Record<string, PoeDoc>>;
  /** profile id -> owning auth user id (for cross-account management) */
  owners: Record<string, string>;
  /** profile id -> auth user id inferred from progress rows, even when the
   * profile itself is missing from the synced directory snapshot */
  progressOwners?: Record<string, string>;
}

/** Every identity token that identifies a person — the same profile on a
 *  different device may have a partially-filled enrolment, so we index by
 *  every token and match if *any* one lines up. */
export function identityKeys(p: Profile): string[] {
  const keys: string[] = [];
  const id = (p.enrolment?.idNumber ?? "").trim().toLowerCase();
  if (id) keys.push(`id:${id}`);
  const email = (p.enrolment?.email ?? "").trim().toLowerCase();
  if (email) keys.push(`em:${email}`);
  const name = (p.name ?? "").trim().toLowerCase();
  if (name) keys.push(`nm:${name}`);
  const enrolFull = [
    (p.enrolment?.firstNames ?? "").trim(),
    (p.enrolment?.surname ?? "").trim(),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  if (enrolFull && enrolFull !== name) keys.push(`nm:${enrolFull}`);
  return keys;
}

/** True when `a` is a strictly newer ISO login timestamp than `b`. */
function newerLoginTs(a?: string, b?: string): boolean {
  return (a ? Date.parse(a) : 0) > (b ? Date.parse(b) : 0);
}

/** Cloud profiles that are not already represented locally (by id or any
 *  identity token), with duplicate cloud copies of the same person collapsed
 *  to the freshest one. */
export function remoteOnlyProfiles(local: Profile[], cloudProfiles: Profile[]): Profile[] {
  const localIds = new Set(local.map((p) => p.id));
  const localKeys = new Set<string>();
  for (const p of local) for (const k of identityKeys(p)) localKeys.add(k);
  const remote = cloudProfiles.filter(
    (p) => !localIds.has(p.id) && !identityKeys(p).some((k) => localKeys.has(k))
  );
  const deduped: Profile[] = [];
  const chosen = new Map<string, Profile>();
  for (const p of remote) {
    const keys = identityKeys(p);
    const existingKey = keys.find((k) => chosen.has(k));
    if (!existingKey) {
      for (const k of keys) chosen.set(k, p);
      deduped.push(p);
    } else {
      const cur = chosen.get(existingKey)!;
      if (newerLoginTs(p.lastLogin, cur.lastLogin)) {
        const idx = deduped.indexOf(cur);
        if (idx >= 0) deduped[idx] = p;
        for (const k of identityKeys(cur)) if (chosen.get(k) === cur) chosen.delete(k);
        for (const k of keys) chosen.set(k, p);
      }
    }
  }
  return deduped;
}

/** Collapse duplicate copies of the same person anywhere in a list (matching
 *  identity keys) to the freshest-login copy — the local profile store can
 *  hold the same learner twice (seeded copy + their own sign-in copy). */
export function dedupeProfiles(list: Profile[]): Profile[] {
  const deduped: Profile[] = [];
  const chosen = new Map<string, Profile>();
  for (const p of list) {
    const keys = identityKeys(p);
    const existingKey = keys.find((k) => chosen.has(k));
    if (!existingKey) {
      for (const k of keys) chosen.set(k, p);
      deduped.push(p);
    } else {
      const cur = chosen.get(existingKey)!;
      if (newerLoginTs(p.lastLogin, cur.lastLogin)) {
        const idx = deduped.indexOf(cur);
        if (idx >= 0) deduped[idx] = p;
        for (const k of identityKeys(cur)) if (chosen.get(k) === cur) chosen.delete(k);
        for (const k of keys) chosen.set(k, p);
      }
    }
  }
  return deduped;
}

/** Last successful reads — pages render instantly from these on remount
 *  (stale-while-revalidate) instead of flashing “unknown” placeholders. */
let cachedDirectory: CloudDirectory | null = null;
let cachedSuperUid: string | undefined;
function scopeStaffDirectory(directory: CloudDirectory): CloudDirectory {
  const viewer = loadProfiles().find(p => p.id === getSession());
  if (!viewer || !isAssignedStaff(viewer)) return directory;
  const assignments = readAssignments();
  const cloudProfiles = directory.profiles.map(p => ({ ...p, cloudUserId: p.cloudUserId ?? directory.owners[p.id] }));
  const assignedLocalProfiles = loadProfiles().filter(p => canSeeProfile(viewer, p, assignments));
  const assignedIdentityKeys = new Set(assignedLocalProfiles.flatMap(identityKeys));
  const assignedOwners = new Set(assignedLocalProfiles.flatMap(p => p.cloudUserId ? [p.cloudUserId] : []));
  // Staff assignments often retain the seeded learner id while the learner's
  // own account stores POE against a newer profile id. Keep that cloud alias
  // whenever its stable identity fields match an assigned local learner.
  const profiles = cloudProfiles.filter(p =>
    canSeeProfile(viewer, p, assignments) ||
    (!!directory.owners[p.id] && assignedOwners.has(directory.owners[p.id])) ||
    identityKeys(p).some(key => assignedIdentityKeys.has(key))
  );
  const assignment = assignmentForCourse(viewer, assignments, activeCourseId());
  const ids = new Set([
    ...profiles.map(p => p.id),
    ...assignedLocalProfiles.map(p => p.id),
    ...assignment.learnerIds,
    ...Object.entries(directory.owners)
      .filter(([, owner]) => assignedOwners.has(owner))
      .map(([id]) => id),
    ...Object.entries(directory.progressOwners ?? {})
      .filter(([, owner]) => assignedOwners.has(owner))
      .map(([id]) => id),
  ]);
  return { ...directory, profiles,
    poe: Object.fromEntries(Object.entries(directory.poe).filter(([id]) => ids.has(id))),
    owners: Object.fromEntries(Object.entries(directory.owners).filter(([id]) => ids.has(id))),
    progressOwners: Object.fromEntries(Object.entries(directory.progressOwners ?? {}).filter(([id]) => ids.has(id))),
  };
}

export function getCachedDirectory(): CloudDirectory | null {
  return cachedDirectory ? scopeStaffDirectory(cachedDirectory) : null;
}
export function getCachedSuperUserAuthId(): string | undefined {
  return cachedSuperUid;
}

/** Minimal same-cohort learner identities for the New Chat picker. */
export async function fetchChatPeers(courseId: string): Promise<Profile[]> {
  if (!supabase) throw new Error("Cloud chat is unavailable.");
  const { data, error } = await supabase.rpc("chat_peers", { requested_course_id: courseId });
  if (error) throw new Error(`Could not load classmates: ${error.message}`);
  if (!Array.isArray(data)) throw new Error("The classmate directory returned an invalid response.");
  return data.flatMap((row): Profile[] => {
    if (!row || typeof row.profile_id !== "string" || typeof row.display_name !== "string") return [];
    const avatar = typeof row.avatar === "string" && /^data:image\/(?:jpeg|png|webp|gif);base64,/i.test(row.avatar)
      ? row.avatar
      : undefined;
    return [{
      id: row.profile_id,
      name: row.display_name,
      role: "Learner",
      createdAt: "",
      cohortId: typeof row.cohort_id === "string" ? row.cohort_id : "default",
      ...(typeof row.auth_user_id === "string" ? { cloudUserId: row.auth_user_id } : {}),
      ...(avatar ? { avatar } : {}),
    }];
  });
}

export interface CohortLeaderboardEntry {
  profile: Profile;
  xp: number;
}

/** Viewer-authorized leaderboard identities and XP only; raw learner evidence stays private. */
export async function fetchCohortLeaderboard(): Promise<CohortLeaderboardEntry[]> {
  if (!supabase) throw new Error("The leaderboard is unavailable offline.");
  const { data, error } = await supabase.rpc("cohort_leaderboard");
  if (error) throw new Error(`Could not load leaderboard XP: ${error.message}`);
  if (!Array.isArray(data)) throw new Error("The leaderboard returned an invalid response.");
  return data.flatMap((row): CohortLeaderboardEntry[] => {
    if (!row || typeof row.profile_id !== "string" ||
      (row.auth_user_id !== null && typeof row.auth_user_id !== "string") ||
      typeof row.display_name !== "string" || typeof row.xp !== "number" ||
      !Number.isFinite(row.xp) || row.xp < 0) return [];
    const avatar = typeof row.avatar === "string" && /^data:image\/(?:jpeg|png|webp|gif);base64,/i.test(row.avatar)
      ? row.avatar
      : undefined;
    return [{
      profile: {
        id: row.profile_id,
        name: row.display_name,
        role: "Learner",
        createdAt: "",
        cohortId: typeof row.cohort_id === "string" ? row.cohort_id : "default",
        ...(typeof row.auth_user_id === "string" ? { cloudUserId: row.auth_user_id } : {}),
        ...(avatar ? { avatar } : {}),
      },
      xp: row.xp,
    }];
  });
}

/** The authenticated account's own profiles, independent of directory deduplication. */
export async function fetchAccountProfiles(authUserId: string): Promise<Profile[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from("app_state").select("value")
    .eq("tenant_id", TENANT_ID).eq("user_id", authUserId).eq("key", "itss.profiles").maybeSingle();
  if (error) return null;
  if (!data?.value) return [];
  try {
    const profiles: unknown = JSON.parse(data.value);
    return Array.isArray(profiles) ? profiles.filter((profile): profile is Profile =>
      !!profile && typeof profile.id === "string" && typeof profile.name === "string" && typeof profile.role === "string"
    ) : null;
  } catch { return null; }
}

/**
 * Reads every account's synced profiles and POE document indexes so staff can
 * see users who sign in with their own email accounts. Requires the read-all
 * SELECT policy on app_state (supabase/schema.sql) — without it, only the
 * current account's rows come back and this returns an empty directory.
 */
export async function fetchCloudDirectory(): Promise<CloudDirectory | null> {
  if (!supabase) return null;
  for (let offset = 0; ; offset += 1000) {
    const deleted = await supabase.from('deleted_profiles').select('profile_id')
      .eq('tenant_id', TENANT_ID).order('profile_id').range(offset, offset + 999);
    if (deleted.error) break; // Backwards compatible until the migration is installed.
    rememberDeletedProfiles((deleted.data ?? []).map(row => row.profile_id));
    if ((deleted.data?.length ?? 0) < 1000) break;
  }

  async function readVisibleProfiles() {
    const response = await supabase!.rpc("visible_profiles", { requested_course_id: activeCourseId() });
    if (!response.error) return response as { data: { user_id: string; value: string }[]; error: null };
    const viewer = loadProfiles().find(p => p.id === getSession());
    // Fail closed for assigned staff until the database migration is installed.
    if (viewer && isAssignedStaff(viewer)) return { data: null, error: response.error };
    return supabase!.from("app_state").select("user_id,value").eq("tenant_id", TENANT_ID).eq("key", "itss.profiles");
  }
  const [profRes, poeRes, adminRes] = await Promise.all([
    readVisibleProfiles(),
    supabase.from("app_state").select("user_id,key,value").eq("tenant_id", TENANT_ID).like("key", courseScopedKey("itss.poe.%")),
    supabase.from("admins").select("user_id").eq("tenant_id", TENANT_ID),
  ]);
  // Learner profiles remain useful even when the optional POE index query is
  // unavailable (for example while its policy or storage migration is being
  // updated). Do not discard the entire directory in that case.
  if (profRes.error) return null;
  if (poeRes.error) {
    console.error("Could not load cloud POE index; continuing without POE data:", poeRes.error);
  }

  const profiles: Profile[] = [];
  const owners: CloudDirectory["owners"] = {};
  const adminIds = new Set((adminRes.error ? [] : adminRes.data ?? []).map((row) => row.user_id));
  // The same profile id can appear in more than one account's row. Prefer the
  // designated Super User account, then the profile's stamped cloud owner,
  // then the freshest remaining copy.
  const chosen = new Map<string, { p: Profile; owner: string; canonical: boolean; designatedAdmin: boolean }>();
  const loginTime = (p: Profile) => (p.lastLogin ? Date.parse(p.lastLogin) : 0);
  for (const row of profRes.data ?? []) {
    try {
      for (const p of JSON.parse(row.value) as Profile[]) {
        if (!p?.id) continue;
        const cur = chosen.get(p.id);
        // A profile's stamped cloud auth id is the canonical ownership signal.
        // Profile ids are app-generated strings, so comparing them to auth UUIDs
        // can never establish ownership. The designated admin also wins for the
        // Super User profile, even if a stale copied profile logged in later.
        const incomingOwn = p.cloudUserId === row.user_id;
        const incomingAdmin = p.role === "Super User" && adminIds.has(row.user_id);
        const t = loginTime(p);
        if (!cur) {
          chosen.set(p.id, { p, owner: row.user_id, canonical: incomingOwn, designatedAdmin: incomingAdmin });
        } else {
          const curT = loginTime(cur.p);
          if (
            (incomingAdmin && !cur.designatedAdmin) ||
            (incomingAdmin === cur.designatedAdmin && incomingOwn && !cur.canonical) ||
            (incomingAdmin === cur.designatedAdmin && incomingOwn === cur.canonical && t > curT)
          ) {
            chosen.set(p.id, { p, owner: row.user_id, canonical: incomingOwn, designatedAdmin: incomingAdmin });
          }
        }
      }
    } catch {
      /* ignore malformed rows */
    }
  }
  for (const { p, owner } of chosen.values()) {
    if (deletedProfileIds().has(p.id)) continue;
    // only the designated account may hold the Super User role
    profiles.push(p.role === "Super User" ? { ...p, role: "Facilitator" } : p);
    owners[p.id] = owner;
  }

  const poe: CloudDirectory["poe"] = {};
  for (const row of poeRes.data ?? []) {
    const pid = row.key.slice(courseScopedKey("itss.poe.").length);
    if (!pid || pid.includes(".")) continue;
    try {
      poe[pid] = { ...(poe[pid] ?? {}), ...(JSON.parse(row.value) as Record<string, PoeDoc>) };
    } catch {
      /* ignore malformed rows */
    }
  }

  cachedDirectory = { profiles, poe, owners };
  return scopeStaffDirectory(cachedDirectory);
}

/** Auth uid of the sole designated super user, read straight from the
 *  `admins` table. Every signed-in account can read that table (see the
 *  "read admins" RLS policy in supabase/schema.sql), so this works as a
 *  reliable fallback for direct-messaging the super user even before their
 *  own profile row has stamped a cloudUserId. */
export async function fetchSuperUserAuthId(): Promise<string | undefined> {
  if (!supabase) return undefined;
  try {
    const { data, error } = await supabase.from("admins").select("user_id").eq("tenant_id", TENANT_ID).limit(1);
    if (error) return undefined;
    const row = Array.isArray(data) ? data[0] : undefined;
    const uid = row?.user_id as string | undefined;
    if (uid) cachedSuperUid = uid;
    return uid;
  } catch {
    return undefined;
  }
}

/** Purge a profile from the current account's cloud snapshot: overwrite this
 *  account's own itss.profiles row (with the profile filtered out) and delete
 *  its data keys. Runs *directly* against Supabase — bypasses the debounced
 *  sync layer so nothing can race the removal. Returns an error message, or
 *  null on success. */
export async function purgeOwnProfileCopy(profileId: string): Promise<string | null> {
  if (!supabase) return null; // local-only mode: nothing to purge
  const { data: auth, error: authErr } = await supabase.auth.getUser();
  if (authErr || !auth.user) return "Not signed in to the cloud — nothing to sync.";
  const me = auth.user.id;

  // Read *this* account's own profiles row and strip the target profile out.
  const { data: profRow, error: readErr } = await supabase
    .from("app_state")
    .select("value")
    .eq("user_id", me)
    .eq("tenant_id", TENANT_ID)
    .eq("key", "itss.profiles")
    .maybeSingle();
  if (readErr) return `Could not read cloud profiles: ${readErr.message}`;

  if (profRow) {
    let list: Profile[] = [];
    try {
      list = (JSON.parse(profRow.value) as Profile[]).filter((p) => p?.id && p.id !== profileId);
    } catch {
      list = [];
    }
    const { error: writeErr } = await supabase.from("app_state").upsert(
      {
        user_id: me,
        tenant_id: TENANT_ID,
        key: "itss.profiles",
        value: JSON.stringify(list),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "tenant_id,user_id,key" }
    );
    if (writeErr) return `Could not update cloud profiles: ${writeErr.message}`;
  }

  const dataKeys = [
    courseScopedKey(`itss.progress.${profileId}`),
    courseScopedKey(`itss.poe.${profileId}`),
    courseScopedKey(`itss.notes.${profileId}`),
    courseScopedKey(`itss.noteorder.${profileId}`),
    courseScopedKey(`itss.notetitles.${profileId}`),
    courseScopedKey(`itss.checklist.${profileId}`),
    courseScopedKey(`itss.sectiond.${profileId}`),
  ];
  const { error: delErr } = await supabase
    .from("app_state")
    .delete()
    .eq("user_id", me)
    .eq("tenant_id", TENANT_ID)
    .in("key", dataKeys);
  if (delErr) return `Could not delete cloud data rows: ${delErr.message}`;
  return null;
}

export interface CloudLearnerData extends CloudDirectory {
  /** profile id -> saved progress from the owning account */
  progress: Record<string, ProgressState>;
  /** profile id -> Appendix C checklist ticks from the owning account */
  checklists: Record<string, Record<string, "yes" | "no">>;
}

/**
 * Directory plus each learner's progress and Appendix C checklist, for
 * cross-account reporting (compliance records). Progress evidence is retained
 * across saved copies of the same profile; checklists prefer the owning account.
 */
export async function fetchCloudLearnerData(onProgress?: (percent: number) => void): Promise<CloudLearnerData | null> {
  if (!supabase) return null;
  let completed = 0;
  onProgress?.(0);
  async function tracked<T>(request: PromiseLike<T>): Promise<T> {
    const result = await request;
    onProgress?.(++completed * 25);
    return result;
  }
  const [dir, progRes, checkRes] = await Promise.all([
    tracked(fetchCloudDirectory()),
    tracked(supabase.from("app_state").select("user_id,key,value").eq("tenant_id", TENANT_ID).like("key", courseScopedKey("itss.progress.%"))),
    tracked(supabase.from("app_state").select("user_id,key,value").eq("tenant_id", TENANT_ID).like("key", courseScopedKey("itss.checklist.%"))),
  ]);
  if (!dir) return null;
  if (progRes.error) {
    console.error("Could not load learner progress evidence:", progRes.error);
    return null;
  }
  if (checkRes.error) {
    console.error("Could not load learner checklists; continuing without checklist data:", checkRes.error);
  }

  const viewer = loadProfiles().find(p => p.id === getSession());
  const allowedIds = viewer && isAssignedStaff(viewer) ? new Set(dir.profiles.map(p => p.id)) : null;

  const pick = <T,>(
    rows: { user_id: string; key: string; value: string }[] | null,
    prefix: string
  ): Record<string, T> => {
    const out: Record<string, T> = {};
    for (const row of rows ?? []) {
      const pid = row.key.slice(prefix.length);
      if (!pid || pid.includes(".")) continue;
      if (allowedIds && !allowedIds.has(pid)) continue;
      // the owning account's copy wins; otherwise first row seen
      if (pid in out && dir.owners[pid] !== row.user_id) continue;
      try {
        out[pid] = JSON.parse(row.value) as T;
      } catch {
        /* ignore malformed rows */
      }
    }
    return out;
  };

  const progress: Record<string, ProgressState> = {};
  const progressOwners: Record<string, string> = {};
  for (const row of progRes.data ?? []) {
    const pid = row.key.slice(courseScopedKey("itss.progress.").length);
    if (!pid || pid.includes(".")) continue;
    if (allowedIds && !allowedIds.has(pid)) continue;
    // Keep this relationship even when the matching profile snapshot is
    // stale or absent. It lets staff resolve a learner's canonical progress
    // by the learner's cloud auth id instead of silently falling back to an
    // empty seeded profile.
    if (!(pid in progressOwners) || dir.owners[pid] === row.user_id) {
      progressOwners[pid] = row.user_id;
    }
    try {
      const snapshot = JSON.parse(row.value) as ProgressState;
      if (!snapshot || !snapshot.units || typeof snapshot.units !== "object" || Array.isArray(snapshot.units)) {
        throw new Error("Invalid learner progress snapshot.");
      }
      const existing = progress[pid];
      progress[pid] = !existing ? snapshot
        : dir.owners[pid] === row.user_id
        ? mergeProgressEvidence(existing, snapshot)
        : mergeProgressEvidence(snapshot, existing);
    } catch (error) {
      console.error("Could not read learner progress evidence:", row.key, error);
      // One damaged/stale row must not hide every other learner's valid
      // progress. Keep loading the remaining snapshots and let the direct
      // profile lookup provide another chance to recover this one.
      continue;
    }
  }

  onProgress?.(100);
  return {
    ...dir,
    progress,
    progressOwners,
    checklists: pick<Record<string, "yes" | "no">>(
      checkRes.error ? null : checkRes.data,
      courseScopedKey("itss.checklist.")
    ),
  };
}

/** Read a profile's saved progress (quiz/exercise scores) from its owning
 *  account's cloud storage — used when staff view users from other accounts. */
export async function fetchCloudProgress(
  owner: string,
  profileId: string,
  alternateProfileId?: string,
  additionalProfileIds: string[] = [],
  throwOnError = false
): Promise<ProgressState | null> {
  if (!supabase) return null;
  const profileIds = [...new Set(
    [profileId, alternateProfileId, ...additionalProfileIds].filter((id): id is string => Boolean(id))
  )];
  const { data, error } = await supabase
    .from("app_state")
    .select("user_id,value")
    .eq("tenant_id", TENANT_ID)
    .in("key", profileIds.map((id) => courseScopedKey(`itss.progress.${id}`)));
  if (error) {
    if (throwOnError) throw new Error("Saved learner progress could not be loaded. Please try again.");
    return null;
  }
  if (!data?.length) return null;
  let merged: ProgressState | null = null;
  // Reconcile every row visible through RLS. Duplicate profile copies are
  // common after account/profile migrations; merge non-owner copies first so
  // the designated owner's current values remain preferred without losing
  // stronger scores or historical evidence from another copy.
  const ordered = [...data].sort(
    (a, b) => Number(a.user_id === owner) - Number(b.user_id === owner)
  );
  for (const row of ordered) {
    try {
      const next = JSON.parse(row.value) as ProgressState;
      merged = merged ? mergeProgressEvidence(merged, next) : next;
    } catch {
      /* ignore malformed snapshots and keep any valid progress */
    }
  }
  return merged;
}

/** Lesson-slide quiz submissions are stored separately from progress results. */
export async function fetchCloudLessonQuizzes(profileIds: Iterable<string>, onProgress?: (saved: LessonQuizEvidence) => void): Promise<LessonQuizEvidence> {
  const client = supabase;
  if (!client) return {};
  const result: LessonQuizEvidence = {};
  const sources = new Map<string, Promise<boolean>>();
  const confirmedSource = (unitId: string): Promise<boolean> => {
    if (!/^[\w-]+$/.test(unitId)) return Promise.resolve(false);
    if (!sources.has(unitId)) sources.set(unitId, (async () => {
      const { data, error } = await client.from("shared_state").select("key,value").eq("tenant_id", TENANT_ID)
        .or(`key.eq.itss.lessonedits.${unitId},key.like.itss.lessonedits.${unitId}.built-%,key.eq.itss.unitbuilder.${unitId}.shared`).abortSignal(AbortSignal.timeout(20000));
      return !error && await verifyLegacyQuizSource(unitId, data ?? []);
    })().catch(() => false));
    return sources.get(unitId)!;
  };
  await Promise.all([...new Set(profileIds)].map(async id => {
    const prefix = courseScopedKey(`itss.lessonquiz.${id}.`);
    for (let from = 0; ; from += 1000) {
      const { data, error } = await client.from("app_state").select("key,value,updated_at")
        .eq("tenant_id", TENANT_ID).like("key", `${prefix}%`).order("updated_at").range(from, from + 999)
        .abortSignal(AbortSignal.timeout(20000));
      if (error) throw new Error("Saved lesson quizzes could not be loaded. Please try again.");
      for (const row of data ?? []) {
        if (!row.key.startsWith(prefix)) continue;
        try {
          const unitId = row.key.slice(prefix.length);
          const saved = parseLessonQuizState(row.value);
          const confirmed = !saved.identities && hasVerifiedLegacyQuizContext(unitId) && await confirmedSource(unitId);
          (result[unitId] ??= []).push(recoverLegacyQuizContext(unitId, saved, !!confirmed));
        }
        catch { /* Keep loading valid submissions without rewriting damaged rows. */ }
      }
      onProgress?.({ ...result });
      if (!data || data.length < 1000) break;
    }
  }));
  return result;
}

/** Resolve the cloud link for a locally-held profile. Direct id match wins;
 *  otherwise falls back to identity-token matching (email/ID/name) so a
 *  locally-seeded profile can pick up its owner's cloud data even when the
 *  local and cloud copies were created independently with different ids. */
export function resolveCloudLink(
  local: Profile,
  cloud: CloudLearnerData | CloudDirectory | null | undefined
): { owner: string; cloudId: string } | undefined {
  if (!cloud) return undefined;
  const direct = cloud.owners[local.id];
  if (direct) return { owner: direct, cloudId: local.id };
  // Account ownership is the stable relationship between an old seeded
  // learner and the learner's signed-in profile. Prefer it over mutable
  // names/email/enrolment fields and select the freshest owned profile when
  // an account still contains a legacy duplicate.
  if (local.cloudUserId) {
    const owned = cloud.profiles
      .filter(p => cloud.owners[p.id] === local.cloudUserId)
      .sort((a, b) => (b.lastLogin ? Date.parse(b.lastLogin) : 0) - (a.lastLogin ? Date.parse(a.lastLogin) : 0));
    if (owned[0]) return { owner: local.cloudUserId, cloudId: owned[0].id };
  }
  const localKeys = new Set(identityKeys(local));
  if (localKeys.size === 0) return undefined;
  for (const cp of cloud.profiles) {
    if (identityKeys(cp).some((k) => localKeys.has(k))) {
      const owner = cloud.owners[cp.id];
      if (owner) return { owner, cloudId: cp.id };
    }
  }
  if (local.cloudUserId && cloud.progressOwners) {
    const ownedProgressIds = Object.entries(cloud.progressOwners)
      .filter(([, owner]) => owner === local.cloudUserId)
      .map(([id]) => id);
    if (ownedProgressIds.length === 1) {
      return { owner: local.cloudUserId, cloudId: ownedProgressIds[0] };
    }
  }
  return undefined;
}

/** Fill a locally-seeded profile with visual/metadata fields (avatar,
 *  lastLogin, enrolment name/email) from its owning cloud account when the
 *  local copy is missing them. Used everywhere a seeded profile is shown so
 *  learners look and feel the same across every page. */
export function mergeProfileWithCloud(
  local: Profile,
  cloud: CloudLearnerData | CloudDirectory | null | undefined
): Profile {
  const link = resolveCloudLink(local, cloud);
  if (!link || !cloud) return local;
  const remote = cloud.profiles.find((p) => p.id === link.cloudId);
  if (!remote) return local;
  const patch: Partial<Profile> = {};
  if (!local.avatar && remote.avatar) patch.avatar = remote.avatar;
  const localLoginT = local.lastLogin ? Date.parse(local.lastLogin) : 0;
  const remoteLoginT = remote.lastLogin ? Date.parse(remote.lastLogin) : 0;
  if (remoteLoginT > localLoginT) patch.lastLogin = remote.lastLogin;
  if (!local.enrolment && remote.enrolment) patch.enrolment = remote.enrolment;
  else if (local.enrolment && remote.enrolment) {
    // fill in individual missing enrolment fields (e.g. staff seeded name only)
    const mergedEnrol = { ...remote.enrolment, ...local.enrolment } as EnrolmentInfo & Record<string, unknown>;
    for (const k of Object.keys(remote.enrolment) as (keyof EnrolmentInfo)[]) {
      const lv = local.enrolment[k];
      const rv = remote.enrolment[k];
      if ((lv === undefined || lv === "" || lv === null) && rv) {
        mergedEnrol[k as string] = rv as unknown;
      }
    }
    patch.enrolment = mergedEnrol as EnrolmentInfo;
  }
  if (!local.signatureImage && remote.signatureImage) patch.signatureImage = remote.signatureImage;
  // learn the auth uid from the cloud directory owners map so chat can address
  // this person even before they've signed in for the first time
  if (!local.cloudUserId && link.owner) patch.cloudUserId = link.owner;
  return Object.keys(patch).length ? { ...local, ...patch } : local;
}

/** Retain evidence from local and cloud copies of the same learner. Different
 *  quizzes/exercises are combined; matching assessments keep a real best result,
 *  not a synthetic score. Source snapshots are never overwritten. */
export function bestProgress(
  profile: Profile,
  cloud?: CloudLearnerData | null
): ProgressState {
  const local = loadProgress(profile.id);
  if (!cloud) return local;

  // A learner can have a seeded profile id and a later sign-in profile id.
  // Merge every cloud snapshot belonging to either identity, not just the
  // freshest directory copy, otherwise older quiz/exercise evidence vanishes
  // from the leaderboard after an account migration.
  const ids = cloudProfileIds(profile, cloud);
  let merged = local;
  let found = false;
  for (const id of ids) {
    const remote = cloud.progress[id];
    if (!remote) continue;
    merged = mergeProgressEvidence(merged, remote);
    found = true;
  }
  return found ? merged : local;
}

/** Retain distinct POE files from both snapshots; cloud wins for the same key. */
export function bestPoeDocs(
  profile: Profile,
  cloud?: CloudLearnerData | CloudDirectory | null
): Record<string, PoeDoc> {
  const local = loadPoeDocs(profile.id);
  if (!cloud) return local;
  const ids = cloudProfileIds(profile, cloud);
  let merged = { ...local };
  for (const id of ids) {
    if (cloud.poe[id]) merged = { ...merged, ...cloud.poe[id] };
  }
  return merged;
}

/** All profile ids that can belong to the same learner across seeded and
 * signed-in copies. Used by staff views to recover progress after migrations. */
export function cloudProfileIds(
  profile: Profile,
  cloud: CloudLearnerData | CloudDirectory | null | undefined
): Set<string> {
  const ids = new Set([profile.id]);
  if (!cloud) return ids;
  const link = resolveCloudLink(profile, cloud);
  if (link) ids.add(link.cloudId);
  const owner = profile.cloudUserId ?? link?.owner ?? cloud.owners[profile.id];
  if (owner) {
    for (const [id, candidateOwner] of Object.entries(cloud.owners)) {
      if (candidateOwner === owner) ids.add(id);
    }
    for (const [id, candidateOwner] of Object.entries(cloud.progressOwners ?? {})) {
      if (candidateOwner === owner) ids.add(id);
    }
  }
  const keys = new Set(identityKeys(profile));
  for (const cp of cloud.profiles) {
    if (identityKeys(cp).some((key) => keys.has(key))) ids.add(cp.id);
  }
  return ids;
}

/** The single profile id new workflow records should use. Existing seeded
 * ids remain readable aliases, but new assessment/moderation data is attached
 * to the learner's signed-in cloud profile whenever it exists. */
export function canonicalProfileId(
  profile: Profile,
  cloud: CloudLearnerData | CloudDirectory | null | undefined
): string {
  return resolveCloudLink(profile, cloud)?.cloudId ?? profile.id;
}

/** "Best" Appendix C checklist (same richer-copy rule). */
export function bestChecklist(
  profile: Profile,
  cloud?: CloudLearnerData | null
): Record<string, "yes" | "no"> {
  const local = loadChecklistTicks(profile.id);
  const link = resolveCloudLink(profile, cloud);
  const remote = link ? cloud?.checklists?.[link.cloudId] : undefined;
  if (!remote) return local;
  return Object.keys(local).length >= Object.keys(remote).length ? local : remote;
}


const RLS_HINT =
  "Could not save to the cloud — make sure the latest supabase/schema.sql has been run and your account has been added to the admins table.";

async function readOwnerProfiles(owner: string): Promise<Profile[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("app_state")
    .select("value")
    .eq("user_id", owner)
    .eq("tenant_id", TENANT_ID)
    .eq("key", "itss.profiles")
    .maybeSingle();
  if (error || !data) return null;
  try {
    return JSON.parse(data.value) as Profile[];
  } catch {
    return null;
  }
}

async function writeOwnerProfiles(owner: string, profiles: Profile[]): Promise<string | null> {
  if (!supabase) return "Cloud sync is not configured.";
  const { error } = await supabase.from("app_state").upsert(
    {
      user_id: owner,
      tenant_id: TENANT_ID,
      key: "itss.profiles",
      value: JSON.stringify(profiles),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "tenant_id,user_id,key" }
  );
  return error ? RLS_HINT : null;
}

/** Update a profile that lives in another account's cloud storage.
 *  Returns an error message, or null on success. The change reaches the
 *  account owner the next time their app loads. */
export async function updateCloudProfile(
  owner: string,
  profileId: string,
  patch: Partial<Profile>
): Promise<string | null> {
  const viewer = loadProfiles().find(p => p.id === getSession());
  if (viewer && isCompanyAdministrator(viewer)) {
    if (!supabase) return 'Cloud sync is not configured.';
    const result = await supabase.rpc('update_company_user_profile', { profile_owner: owner, profile_id: profileId, patch });
    return result.error?.message ?? null;
  }
  const profiles = await readOwnerProfiles(owner);
  if (!profiles) return RLS_HINT;
  if (!profiles.some(p => p.id === profileId)) return "The saved profile was not found. Refresh the user list and try again.";
  const next = profiles.map((p) => (p.id === profileId ? { ...p, ...patch } : p));
  const error = await writeOwnerProfiles(owner, next);
  if (error || (patch.role === undefined && patch.staffRoles === undefined)) return error;
  const permission = await supabase!.rpc("sync_qualification_administrator", {
    profile_owner: owner, profile_id: profileId,
  });
  return permission.error ? `The profile was saved, but qualification access could not be updated: ${permission.error.message}. Retry saving the account role.` : null;
}

/** Delete a profile (and its saved data) from another account's cloud storage.
 *  Returns an error message, or null on success. */
export async function deleteCloudProfile(owner: string, profileId: string): Promise<string | null> {
  if (!supabase) return "Cloud sync is not configured.";
  const profiles = await readOwnerProfiles(owner);
  if (!profiles) return RLS_HINT;
  const err = await writeOwnerProfiles(
    owner,
    profiles.filter((p) => p.id !== profileId)
  );
  if (err) return err;
  const dataKeys = [
    courseScopedKey(`itss.progress.${profileId}`),
    courseScopedKey(`itss.poe.${profileId}`),
    courseScopedKey(`itss.notes.${profileId}`),
    courseScopedKey(`itss.noteorder.${profileId}`),
    courseScopedKey(`itss.notetitles.${profileId}`),
    courseScopedKey(`itss.checklist.${profileId}`),
    courseScopedKey(`itss.sectiond.${profileId}`),
  ];
  await supabase.from("app_state").delete().eq("user_id", owner).eq("tenant_id", TENANT_ID).in("key", dataKeys);
  return null;
}
