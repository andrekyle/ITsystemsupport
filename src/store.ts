import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { deletedProfileIds } from './lib/deletedProfiles';
import { readDeviceSession, writeDeviceSession } from './lib/deviceSession';
import type { EnrolmentInfo, PoeDoc, Profile, ProgressState, Role, UnitActivity, UnitProgress } from "./types";
import { canUpholdPoeResult } from "./lib/poeModeration";
import { evidenceVersions, replaceEvidence, returnEvidence, type PoeVersion } from "./lib/poeVersions";
import { UNIT_ACTIVITIES } from "./types";
import { MODULES, POE_SECTIONS } from "./data/course";
import { activeCourseId } from "./data/courses";
import { cloudEnabled, supabase } from "./lib/supabase";
import { flushKey, flushValue, refreshSharedKeys, writeFromCloud } from "./lib/sync";
import { logAudit } from "./lib/audit";
import { courseScopedKey, courseScopedUnit, qualificationScopedKey } from "./lib/courseScope";
import { TENANT, TENANT_ID } from "./lib/tenant";
import { tenantFilePrefix } from "./lib/files";
import { lessonFigureFolder, matchFigureFile, safeFigureId, type StoredFigureFile } from "./lib/lessonFigureRecovery";
import { cachedLessonEdits, flushLessonEdits, loadLessonEdits, queueLessonEdits, receiveLessonEdits, subscribeLessonEdits, watchLessonEdits } from "./lib/lessonEditStore";
import { flushUnitPack, loadUnitPack, unitPackSnapshot, rememberUnitPack } from "./lib/unitStorage";
import { SAVED_SIGNATURE_REFERENCE } from "./lib/signature";
import { parseProgressSnapshot } from "./lib/progressEvidence";
import { hasFormativeEvidence, savedWorkbookAnswers } from "./lib/academicEvidence";
import {
  loadOnboardingPacks,
  loadOnboardingPacksForUpdate,
  ONBOARDING_KEY,
  persistOnboardingPacks,
} from "./lib/onboardingStorage";

const PROFILES_KEY = "itss.profiles";
const DEFAULT_STAFF_REGISTRATION_NUMBER = "DMAC638830020";
const SESSION_KEY = "itss.session";
const THEME_KEY = "itss.theme";
export const THEME_CHANGE_EVENT = "itss-theme-change";
const progressKey = (profileId: string) => courseScopedKey(`itss.progress.${profileId}`);

export type Theme = "light" | "dark";

export function getTheme(): Theme {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function setTheme(theme: Theme) {
  localStorage.setItem(THEME_KEY, theme);
  document.documentElement.dataset.theme = theme;
  window.dispatchEvent(new CustomEvent<Theme>(THEME_CHANGE_EVENT, { detail: theme }));
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Remove only attendance signature images that already exist in their
 * authoritative per-person row key. Older register blobs duplicated those
 * base64 images and could fill localStorage, preventing workbook answers from
 * being saved. Returns the number of compacted registers. */
function compactRedundantAttendanceImages(): number {
  const registerPattern = /^itss\.attendance\.(\d{4}-\d{2}-\d{2})$/;
  let compacted = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    const date = key?.match(registerPattern)?.[1];
    if (!key || !date) continue;
    try {
      const data = JSON.parse(localStorage.getItem(key) ?? "null") as {
        rows?: Record<string, Record<string, unknown>>;
      } | null;
      if (!data?.rows) continue;
      let changed = false;
      const rows = Object.fromEntries(Object.entries(data.rows).map(([profileId, row]) => {
        const rowKey = `itss.attendance.${date}.row.${profileId}`;
        if (!("signatureImage" in row) || !localStorage.getItem(rowKey)) return [profileId, row];
        const { signatureImage: _duplicate, ...compactRow } = row;
        changed = true;
        return [profileId, compactRow];
      }));
      if (!changed) continue;
      localStorage.setItem(key, JSON.stringify({ ...data, rows }));
      compacted++;
    } catch {
      /* Never alter a register that cannot be parsed safely. */
    }
  }
  return compacted;
}

function write(key: string, value: unknown) {
  const encoded = JSON.stringify(value);
  try {
    localStorage.setItem(key, encoded);
  } catch (error) {
    if (!compactRedundantAttendanceImages()) throw error;
    localStorage.setItem(key, encoded);
  }
}

/* ---------- profiles ---------- */

/** The designated super user of this installation — promoted automatically. */
const SUPER_USER_NAME = TENANT.superUserName;
/**
 * The ONE and only cloud account that may hold the Super User role.
 * The `admins` table is still consulted for server-side RLS (so this account
 * can moderate chat, etc.), but no other account is ever promoted to Super
 * User in the client — even if it appears in that table by mistake.
 */
const SUPER_USER_EMAIL = TENANT.superUserEmail;

let accountEmail: string | null = null;
/** Set by App whenever the cloud session changes — gates super-user promotion. */
export function setAccountEmail(email: string | null | undefined) {
  accountEmail = email ? email.trim().toLowerCase() : null;
}

let accountIsAdmin = false;
/**
 * Set by App from the `admins` table. Kept for potential server-driven UI
 * hints; it deliberately does NOT influence Super User promotion — only the
 * single hard-coded {@link SUPER_USER_EMAIL} account may hold that role.
 */
export function setAccountAdmin(isAdmin: boolean) {
  accountIsAdmin = isAdmin;
}
/** Whether the current cloud account is listed in the `admins` table.
 *  Not used to grant the Super User role — see {@link onSuperAccount}. */
export function isAccountAdmin(): boolean {
  return accountIsAdmin;
}

/** True when the current cloud account is entitled to the Super User role. */
function onSuperAccount(): boolean {
  return cloudEnabled ? accountEmail === SUPER_USER_EMAIL : true;
}

/** True when this name identifies the designated super user (exempt from the
 *  staff access code — they are auto-promoted on sign-in anyway). */
export function isDesignatedSuperUser(name: string): boolean {
  const nm = name.trim().toLowerCase();
  return nm === SUPER_USER_NAME.trim().toLowerCase() || nm === SUPER_USER_EMAIL;
}

export function loadProfiles(): Profile[] {
  const deleted = deletedProfileIds();
  const profiles = read<Profile[]>(PROFILES_KEY, []).filter(p => !deleted.has(p.id));
  // In cloud mode only the one designated super-user email holds Super User;
  // in local-only mode the designated name identifies the super user.
  const superAccount = onSuperAccount();
  const superName = SUPER_USER_NAME.trim().toLowerCase();
  const currentSessionId =
    typeof localStorage !== "undefined" ? localStorage.getItem(SESSION_KEY) : null;
  let superProfileId: string | null = null;
  if (superAccount) {
    const score = (p: Profile) => {
      const nm = p.name.trim().toLowerCase();
      const enrolEmail = p.enrolment?.email?.trim().toLowerCase() ?? "";
      if (currentSessionId && p.id === currentSessionId) return 100;
      if (cloudEnabled && !!accountEmail && (nm === accountEmail || enrolEmail === accountEmail)) return 90;
      if (nm === superName || nm === SUPER_USER_EMAIL) return 80;
      if (p.role === "Super User") return 70;
      return 0;
    };
    let best = 0;
    for (const p of profiles) {
      const candidateScore = score(p);
      if (candidateScore > best) {
        best = candidateScore;
        superProfileId = p.id;
      }
    }
  }
  let changed = false;
  for (const p of profiles) {
    if ((p.role === "Assessor" || p.role === "Moderator") && !p.registrationNumber?.trim()) {
      p.registrationNumber = DEFAULT_STAFF_REGISTRATION_NUMBER;
      changed = true;
    }
    // Exactly one profile may hold the Super User role. Prefer the active
    // session, then the account email, then the designated name.
    const entitled = superAccount && !!superProfileId && p.id === superProfileId;
    if (entitled && p.role !== "Super User") {
      p.baseRole = p.role; // remember the real role for when the promotion lapses
      p.role = "Super User";
      changed = true;
    }
    // no one else may ever hold the Super User role — restore their real role
    if (!entitled && p.role === "Super User") {
      p.role = p.baseRole && p.baseRole !== "Super User" ? p.baseRole : "Facilitator";
      delete p.baseRole;
      changed = true;
    }
    // on the super user's cloud account, other profiles are only ever opened
    // for inspection — any last-login stamp on them is an artifact, clear it.
    // Never clear the currently-signed-in session's stamp: that person is
    // actually online, even if their auth account also carries admin rights.
    if (
      cloudEnabled &&
      superAccount &&
      p.role !== "Super User" &&
      p.lastLogin &&
      p.id !== currentSessionId
    ) {
      delete p.lastLogin;
      changed = true;
    }
  }
  if (changed) write(PROFILES_KEY, profiles);
  return profiles;
}

export function createProfile(
  name: string,
  role: Role,
  enrolment?: EnrolmentInfo,
  passwordHash?: string,
  cohortId?: string
): Profile {
  const existing = loadProfiles();
  const dup = findDuplicateProfile(existing, { name, enrolment });
  if (dup) throw new DuplicateProfileError(dup);
  const assignedCohort = cohortId?.trim();
  if (role === "Learner" && !assignedCohort) {
    throw new Error("Every learner profile must be assigned to a cohort.");
  }
  const profile: Profile = {
    id: `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim(),
    role,
    createdAt: new Date().toISOString(),
    ...((role === "Assessor" || role === "Moderator")
      ? { registrationNumber: DEFAULT_STAFF_REGISTRATION_NUMBER }
      : {}),
    ...(assignedCohort ? { cohortId: assignedCohort } : {}),
    ...(enrolment ? { enrolment } : {}),
    ...(passwordHash ? { passwordHash } : {}),
  };
  write(PROFILES_KEY, [...existing, profile]);
  return profile;
}

/** Thrown by createProfile / assertNoDuplicateProfile when a profile that
 *  matches an existing one (by ID number, email, or full name) is submitted.
 *  Callers surface the message to the user and abort the sign-up flow. */
export class DuplicateProfileError extends Error {
  readonly existing: Profile;
  constructor(existing: Profile, message?: string) {
    super(message ?? duplicateProfileMessage(existing));
    this.name = "DuplicateProfileError";
    this.existing = existing;
  }
}

function duplicateProfileMessage(existing: Profile): string {
  return `An account for ${existing.name} already exists. Users cannot have two accounts — sign in with the existing profile instead.`;
}

const norm = (s: string | undefined) => (s ?? "").trim().toLowerCase();

/** Returns the first profile in `candidates` that identifies the same person
 *  as `attempt`. Match rules (all case-insensitive):
 *   - non-blank enrolment ID number matches, OR
 *   - non-blank enrolment email matches, OR
 *   - trimmed full name matches. */
export function findDuplicateProfile(
  candidates: Profile[],
  attempt: { name: string; enrolment?: EnrolmentInfo }
): Profile | undefined {
  const name = norm(attempt.name);
  const id = norm(attempt.enrolment?.idNumber);
  const email = norm(attempt.enrolment?.email);
  return candidates.find((p) => {
    if (name && norm(p.name) === name) return true;
    if (id && norm(p.enrolment?.idNumber) === id) return true;
    if (email && norm(p.enrolment?.email) === email) return true;
    return false;
  });
}

/** Throws DuplicateProfileError if a matching profile already exists in
 *  `candidates` (typically local + cloud profiles combined). Used by sign-up
 *  flows *before* they call createProfile so cloud-only duplicates are caught. */
export function assertNoDuplicateProfile(
  candidates: Profile[],
  attempt: { name: string; enrolment?: EnrolmentInfo }
) {
  const dup = findDuplicateProfile(candidates, attempt);
  if (dup) throw new DuplicateProfileError(dup);
}

/* ---------- password hashing (salted PBKDF2, legacy SHA-256 supported) ---------- */

const PBKDF2_ITERATIONS = 150_000;

const toHex = (buf: ArrayBuffer | Uint8Array) =>
  Array.from(buf instanceof Uint8Array ? buf : new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

const fromHex = (hex: string) =>
  new Uint8Array((hex.match(/.{2}/g) ?? []).map((h) => parseInt(h, 16)));

async function pbkdf2Hex(password: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    key,
    256
  );
  return toHex(bits);
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return toHex(buf);
}

/** Hash a sign-in password with salted PBKDF2 (format: pbkdf2$iterations$salt$hash). */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2Hex(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toHex(salt)}$${hash}`;
}

/** Check a password against a stored hash. Accepts current PBKDF2 hashes and
 *  legacy unsalted SHA-256 hex hashes created by earlier versions. */
export async function verifyPassword(password: string, stored: string | undefined): Promise<boolean> {
  if (!stored) return false;
  if (stored.startsWith("pbkdf2$")) {
    const [, iterStr, saltHex, hashHex] = stored.split("$");
    const iterations = Number(iterStr);
    if (!iterations || !saltHex || !hashHex) return false;
    return (await pbkdf2Hex(password, fromHex(saltHex), iterations)) === hashHex;
  }
  return (await sha256Hex(password)) === stored;
}

/** Read a profile's POE documents without subscribing (for lists/counts). */
export function loadPoeDocs(profileId: string): Record<string, PoeDoc> {
  return read<Record<string, PoeDoc>>(courseScopedKey(`itss.poe.${profileId}`), {});
}

/** Number of POE items with at least one uploaded file (multi-file keys use "id__n"). */
export function poeItemCount(docs: Record<string, PoeDoc>): number {
  const validItems = new Set(POE_SECTIONS.flatMap(section => section.items.map(item => item.id)));
  return new Set(Object.keys(docs).map((k) => k.split("__")[0]).filter(id => validItems.has(id))).size;
}

export function deleteProfile(id: string) {
  write(PROFILES_KEY, loadProfiles().filter((p) => p.id !== id));
  localStorage.removeItem(progressKey(id));
  localStorage.removeItem(courseScopedKey(`itss.poe.${id}`));
  localStorage.removeItem(courseScopedKey(`itss.notes.${id}`));
  localStorage.removeItem(courseScopedKey(`itss.noteorder.${id}`));
  localStorage.removeItem(courseScopedKey(`itss.notetitles.${id}`));
}

export function updateProfile(id: string, patch: Partial<Profile>): Profile | undefined {
  const profiles = loadProfiles();
  const idx = profiles.findIndex((p) => p.id === id);
  if (idx === -1) return undefined;
  const updated = { ...profiles[idx], ...patch, id };
  profiles[idx] = updated;
  write(PROFILES_KEY, profiles);
  return updated;
}

export function getSession(): string | null {
  return readDeviceSession(SESSION_KEY);
}

const LAST_PROFILE_KEY = "itss.lastprofile";

/** The most recently active profile id on this device — used to pre-select
 *  the right card on the SignIn picker so a super/facilitator who has many
 *  seeded student profiles doesn't accidentally click a student's row. */
export function getLastProfileId(): string | null {
  return readDeviceSession(LAST_PROFILE_KEY);
}

/** Forget the most-recently-used profile on this device — called when the user
 *  removes that profile from the sign-in picker. */
export function forgetLastProfileId() {
  writeDeviceSession(LAST_PROFILE_KEY, null);
}

export function setSession(profileId: string | null) {
  if (profileId) {
    writeDeviceSession(SESSION_KEY, profileId);
    writeDeviceSession(LAST_PROFILE_KEY, profileId);
    touchLastOnline(profileId);
  } else {
    writeDeviceSession(SESSION_KEY, null);
  }
}

/**
 * Stamp the profile's last-online time — except when the super user opens
 * another profile to inspect it: that is a view, not that person signing in.
 * Called at sign-in and periodically while the app stays open.
 */
export function touchLastOnline(profileId: string) {
  const profiles = read<Profile[]>(PROFILES_KEY, []);
  const p = profiles.find((x) => x.id === profileId);
  // A super/admin viewing someone else's profile shouldn't stamp them as
  // online — but the actively-signed-in profile *is* the person, even when
  // their auth account happens to be an admin. Never suppress the stamp for
  // the current session.
  const currentSessionId = getSession();
  const isCurrentSession = currentSessionId === profileId;
  const superViewing =
    cloudEnabled && onSuperAccount() && p?.role !== "Super User" && !isCurrentSession;
  if (p && !superViewing) {
    p.lastLogin = new Date().toISOString();
    try { write(PROFILES_KEY, profiles); }
    catch (error) { console.warn("Could not update last-online time:", error); }
  }
}

/* ---------- progress ---------- */

const EMPTY: ProgressState = { units: {} };

function readProgress(profileId: string): ProgressState {
  try {
    const encoded = unitPackSnapshot(progressKey(profileId));
    return encoded ? JSON.parse(encoded) as ProgressState : EMPTY;
  } catch { return EMPTY; }
}

function compactProgressStorage(state: ProgressState, savedSignature?: string): ProgressState {
  let changed = false;
  const units = Object.fromEntries(Object.entries(state.units).map(([us, unit]) => {
    if (!unit.logbook) return [us, unit];
    const logbook = { ...unit.logbook };
    for (const [key, value] of Object.entries(logbook)) {
      if (savedSignature && /signature/i.test(key) && value === savedSignature) {
        logbook[key] = SAVED_SIGNATURE_REFERENCE;
        changed = true;
        continue;
      }
      if (!key.includes(".task-mark.") || typeof value !== "string") continue;
      try {
        const mark = JSON.parse(value) as Record<string, unknown>;
        // Correct excerpts drive the workbook's green concept ticks. They are
        // learner evidence, not disposable AI metadata, and must survive saves.
        if (!("matchedCriteria" in mark) && !("id" in mark)) continue;
        delete mark.matchedCriteria;
        delete mark.id;
        logbook[key] = JSON.stringify(mark);
        changed = true;
      } catch {
        // Leave malformed legacy values untouched; the workbook already ignores them.
      }
    }
    return [us, changed ? { ...unit, logbook } : unit];
  }));
  return changed ? { ...state, units } : state;
}

/** Read a profile's saved progress without subscribing (staff/super-user views). */
export function loadProgress(profileId: string): ProgressState {
  return readProgress(profileId);
}

/** Persist and verify the latest learner progress locally and in the cloud. */
export async function flushProgress(profileId: string): Promise<void> {
  const key = progressKey(profileId);
  const value = await flushUnitPack(key);
  await flushValue(key, value, cloudEnabled);
}

export function useProgress(profileId: string) {
  const [state, setState] = useState<ProgressState>(() => readProgress(profileId));
  const [hydration, setHydration] = useState({ profileId, ready: false, error: "" });
  const ready = hydration.profileId === profileId && hydration.ready;
  const loadError = hydration.profileId === profileId ? hydration.error : "";

  useEffect(() => {
    let active = true;
    setHydration({ profileId, ready: false, error: "" });
    void loadUnitPack(progressKey(profileId)).then(() => {
      if (!active) return;
      const encoded = unitPackSnapshot(progressKey(profileId));
      if (encoded !== null) {
        parseProgressSnapshot(encoded);
      }
      setState(readProgress(profileId));
      setHydration({ profileId, ready: true, error: "" });
    }).catch(error => {
      if (active) setHydration({
        profileId,
        ready: false,
        error: error instanceof Error ? error.message : "Your saved work could not be loaded.",
      });
    });
    return () => { active = false; };
  }, [profileId]);

  // One-time backfill per load: credit evidence-backed activities that were
  // recorded before auto-crediting existed, so learners who did quizzes /
  // exercises / POE uploads without ticking the stage no longer read as 0%.
  // Quizzes and marked exercises are both FORMATIVE assessment evidence.
  useEffect(() => {
    if (!ready) return;
    const key = progressKey(profileId);
    const cur = readProgress(profileId);
    let changed = false;
    const units = { ...cur.units };
    for (const [us, unit] of Object.entries(cur.units)) {
      const acts = { ...unit.activities };
      const hasQuiz =
        !!(unit.quiz && unit.quiz.total) ||
        Object.values(unit.quizzes ?? {}).some((q) => q.total > 0);
      const hasExercise = Object.values(unit.exercises ?? {}).some((e) => e.total > 0);
      if ((hasQuiz || hasExercise) && !acts["Formative Assessment"]) {
        acts["Formative Assessment"] = true;
        changed = true;
      }
      units[us] = { ...unit, activities: acts };
    }
    const poe = read<Record<string, PoeDoc>>(poeKey(profileId), {});
    for (const k of Object.keys(poe)) {
      for (const us of poeDocUnits(k)) {
        const unit = units[us] ?? { activities: {} };
        if (!unit.activities["POE Evidence"]) {
          units[us] = { ...unit, activities: { ...unit.activities, "POE Evidence": true } };
          changed = true;
        }
      }
    }
    if (changed) {
      write(key, { ...cur, units });
      setState(readProgress(profileId));
    }
  }, [profileId, ready]);

  // live-sync when another tab writes this profile's progress
  useEffect(() => {
    const refresh = () => setState(readProgress(profileId));
    const onStorage = (e: StorageEvent) => { if (e.key === progressKey(profileId)) refresh(); };
    window.addEventListener("storage", onStorage);
    window.addEventListener("unit-built", refresh);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("unit-built", refresh);
    };
  }, [profileId]);

  const update = useCallback(
    (fn: (prev: ProgressState) => ProgressState) => {
      if (!ready) throw new Error("Your saved work is still loading. Wait until it has loaded before editing.");
      const encoded = unitPackSnapshot(progressKey(profileId));
      const fresh = encoded === null ? EMPTY : parseProgressSnapshot(encoded);
      const next = fn(fresh);
      write(progressKey(profileId), next);
      setState(next);
    },
    [profileId, ready]
  );

  const toggleActivity = useCallback(
    (us: string, activity: UnitActivity) => {
      update((prev) => {
        const unit: UnitProgress = prev.units[us] ?? { activities: {} };
        const done = !unit.activities[activity];
        return {
          ...prev,
          units: {
            ...prev.units,
            [us]: { ...unit, activities: { ...unit.activities, [activity]: done } },
          },
        };
      });
    },
    [update]
  );

  const saveQuizResult = useCallback(
    (us: string, score: number, total: number, quizId?: string, attempt?: unknown) => {
      const actor = read<Profile[]>(PROFILES_KEY, []).find((p) => p.id === profileId);
      if (actor) {
        logAudit(actor, "quiz.submit", `US ${us}${quizId ? ` (${quizId})` : ""}: scored ${score}/${total}`);
      }
      update((prev) => {
        const unit: UnitProgress = prev.units[us] ?? { activities: {} };
        const q = quizId ? unit.quizzes?.[quizId] : unit.quiz;
        const history = [
          { score, total, date: new Date().toISOString() },
          ...(q?.history ?? []),
        ].slice(0, 3);
        const result = {
          best: Math.max(q?.best ?? 0, score),
          total,
          attempts: (q?.attempts ?? 0) + 1,
          history,
        };
        // Also persist the per-question snapshot to the logbook so staff can
        // review which options the learner picked, not just the score.
        const logbookKey = `quiz.${quizId ?? "quiz"}.picks`;
        const nextLogbook = attempt !== undefined
          ? { ...unit.logbook, [logbookKey]: JSON.stringify(attempt) }
          : unit.logbook;
        // Quizzes are formative assessment — taking one IS the formative
        // evidence, so credit that activity automatically.
        const nextActivities = { ...unit.activities, "Formative Assessment": true as const };
        return {
          ...prev,
          units: {
            ...prev.units,
            [us]: quizId
              ? { ...unit, activities: nextActivities, logbook: nextLogbook, quizzes: { ...unit.quizzes, [quizId]: result } }
              : { ...unit, activities: nextActivities, logbook: nextLogbook, quiz: result },
          },
        };
      });
    },
    [update]
  );

  const setLogbookField = useCallback(
    (us: string, key: string, value: string | boolean) => {
      update((prev) => {
        const savedSignature = read<Profile[]>(PROFILES_KEY, []).find(profile => profile.id === profileId)?.signatureImage;
        const compacted = compactProgressStorage(prev, savedSignature);
        const unit: UnitProgress = compacted.units[us] ?? { activities: {} };
        let nextValue = value;
        if (key.includes(".task-mark.") && typeof value === "string") {
          try {
            const mark = JSON.parse(value) as Record<string, unknown>;
            delete mark.matchedCriteria;
            delete mark.id;
            nextValue = JSON.stringify(mark);
          } catch {
            // Preserve the original value so existing validation remains authoritative.
          }
        }
        return {
          ...compacted,
          units: {
            ...compacted.units,
            [us]: { ...unit, logbook: { ...unit.logbook, [key]: nextValue } },
          },
        };
      });
    },
    [profileId, update]
  );

  /** Persist a group of related answer fields in one transaction. This is
   * important for activity marking: separate React updates can be batched or
   * observed out of order while the AI result is returning. */
  const setLogbookFields = useCallback(
    (us: string, fields: Record<string, string | boolean>) => {
      update((prev) => {
        const savedSignature = read<Profile[]>(PROFILES_KEY, []).find(profile => profile.id === profileId)?.signatureImage;
        const compacted = compactProgressStorage(prev, savedSignature);
        const unit: UnitProgress = compacted.units[us] ?? { activities: {} };
        const logbook = { ...unit.logbook };
        for (const [key, value] of Object.entries(fields)) {
          if (key.includes(".task-mark.") && typeof value === "string") {
            try {
              const mark = JSON.parse(value) as Record<string, unknown>;
              delete mark.matchedCriteria;
              delete mark.id;
              logbook[key] = JSON.stringify(mark);
              continue;
            } catch {
              // Preserve the original value when the caller supplied malformed JSON.
            }
          }
          logbook[key] = value;
        }
        return { ...compacted, units: { ...compacted.units, [us]: { ...unit, logbook } } };
      });
    },
    [profileId, update]
  );

  const saveExerciseResult = useCallback(
    (us: string, exId: string, score: number, total: number) => {
      const actor = read<Profile[]>(PROFILES_KEY, []).find((p) => p.id === profileId);
      if (actor) {
        logAudit(actor, "exercise.submit", `US ${us} exercise ${exId}: marked ${score}/${total}`);
      }
      update((prev) => {
        const unit: UnitProgress = prev.units[us] ?? { activities: {} };
        const cur = unit.exercises?.[exId];
        return {
          ...prev,
          units: {
            ...prev.units,
            [us]: {
              ...unit,
              // Marked exercise attempts ARE the formative evidence — credit
              // the activity so completion reflects the work automatically.
              activities: { ...unit.activities, "Formative Assessment": true },
              exercises: {
                ...unit.exercises,
                [exId]: {
                  best: Math.max(cur?.best ?? 0, score),
                  last: score,
                  total,
                  attempts: (cur?.attempts ?? 0) + 1,
                },
              },
            },
          },
        };
      });
    },
    [update]
  );

  return { state, ready, loadError, toggleActivity, saveQuizResult, setLogbookField, setLogbookFields, saveExerciseResult };
}

/* ---------- shared app settings (controlled by the super user) ---------- */

const SHARED_SETTINGS_KEY = courseScopedKey("itss.settings.shared");

export interface SharedSettings {
  /** allow non-super users to download shared/staff-uploaded content */
  allowSharedDownloads: boolean;
  /** link to the lesson evaluation form (set by the super user) */
  evaluationUrl: string;
  /** link to the cohort's Wayground (Quizizz) space for live gamified quizzes */
  waygroundUrl: string;
  /** support mailbox learners can contact (mailto / Outlook links) */
  supportEmail: string;
  /** link to the cohort's Microsoft Teams team or channel */
  teamsUrl: string;
}

const DEFAULT_SHARED_SETTINGS: SharedSettings = {
  allowSharedDownloads: false,
  evaluationUrl: "",
  waygroundUrl: "",
  supportEmail: "",
  teamsUrl: "",
};

function readSharedSettings(): SharedSettings {
  return { ...DEFAULT_SHARED_SETTINGS, ...read<Partial<SharedSettings>>(SHARED_SETTINGS_KEY, {}) };
}

export function useSharedSettings(): [SharedSettings, (patch: Partial<SharedSettings>) => void] {
  const [settings, setSettings] = useState<SharedSettings>(readSharedSettings);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === SHARED_SETTINGS_KEY) setSettings(readSharedSettings());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const update = useCallback((patch: Partial<SharedSettings>) => {
    const next = { ...readSharedSettings(), ...patch };
    if (Object.keys(patch).length) write(SHARED_SETTINGS_KEY, next);
    setSettings(next);
  }, []);

  return [settings, update];
}

export interface WorkbookMemoCriterion { id: string; taskId?: string; text: string; marks: number }
export interface WorkbookMemoTask { id: string; task: number; text: string; marks: number; modelAnswer?: string }
export interface WorkbookMemoItem { id: string; question: string; maxMarks: number; tasks?: WorkbookMemoTask[]; criteria: WorkbookMemoCriterion[] }
export interface WorkbookMemoState {
  generatedModelAnswers?: Record<string, string>;
  file?: PoeDoc;
  items: WorkbookMemoItem[];
  updatedAt?: string;
  model?: string;
}

/** Shared, facilitator-managed marking memo for one unit standard. */
export function useWorkbookMemo(us: string) {
  const key = `itss.workbookmemo.${courseScopedUnit(us)}.shared`;
  const empty: WorkbookMemoState = { items: [] };
  const snapshot = useCallback(() => {
    try {
      const encoded = unitPackSnapshot(key);
      return encoded ? JSON.parse(encoded) as WorkbookMemoState : empty;
    } catch { return empty; }
  }, [key]);
  const [value, setValue] = useState<WorkbookMemoState>(snapshot);

  useEffect(() => {
    const refresh = () => setValue(snapshot());
    window.addEventListener("unit-built", refresh);
    return () => window.removeEventListener("unit-built", refresh);
  }, [snapshot]);

  const update = useCallback((updater: (fresh: WorkbookMemoState) => WorkbookMemoState) => {
    const next = updater(snapshot());
    // installSync intercepts this key and routes it to IndexedDB + cloud sync.
    localStorage.setItem(key, JSON.stringify(next));
    setValue(next);
    return next;
  }, [key, snapshot]);

  return [value, update] as const;
}

/* ---------- generic shared-state hook (synced to every account) ---------- */

/** Subscribe to a shared `itss.*.shared` JSON key. Mutations re-read fresh
 *  storage before writing so concurrent tabs/devices don't clobber each other. */
function useSharedState<T>(key: string, empty: T): [T, (updater: (fresh: T) => T) => T] {
  const [value, setValue] = useState<T>(() => read<T>(key, empty));

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === key) setValue(read<T>(key, empty));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const update = useCallback(
    (updater: (fresh: T) => T) => {
      const next = updater(read<T>(key, empty));
      write(key, next);
      setValue(next);
      // Native storage events only fire in other tabs. Notify other hooks in
      // this tab as well (for example, POE moderation updating the header).
      try {
        window.dispatchEvent(new StorageEvent("storage", { key }));
      } catch {
        window.dispatchEvent(new Event("storage"));
      }
      return next;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key]
  );

  return [value, update];
}

const newId = () => `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

/** Navigation labels belong to the unit, independently of built-content revisions. */
export function useUnitTabLabels(us: string) {
  return useSharedState<Record<string, string>>(`itss.unittabs.${courseScopedUnit(us)}.shared`, {});
}

/** Staff feedback is shared independently of the learner's answer progress. */
export function useSummativeFeedback(learnerId: string, us: string) {
  const key = `itss.summative-feedback.${courseScopedUnit(us)}.${learnerId}.shared`;
  const [fields, update] = useSharedState<Record<string, string | boolean>>(key, {});
  return { fields, update, save: () => flushKey(key, cloudEnabled) };
}

/** Unit logbook entries shared by the learner and their assigned reviewers. */
export function useUnitLogbookEntries(learnerId: string, us: string) {
  const key = `itss.logbook-entries.${courseScopedUnit(us)}.${learnerId}.shared`;
  const [fields, update] = useSharedState<Record<string, string | boolean>>(key, {});
  return { fields, update, save: () => flushKey(key, cloudEnabled) };
}

export interface UnitTabLayout {
  hidden: string[];
  custom: { id: string; title: string; text: string }[];
}
const tabLayoutWrites = new Map<string, Promise<UnitTabLayout>>();
function decodeTabLayout(raw: string | null): UnitTabLayout {
  try {
    const saved = JSON.parse(raw ?? "{}") as Partial<UnitTabLayout>;
    return { hidden: Array.isArray(saved?.hidden) ? saved.hidden : [], custom: Array.isArray(saved?.custom) ? saved.custom : [] };
  } catch { return { hidden: [], custom: [] }; }
}

export function useUnitTabLayout(us: string) {
  const key = `itss.unittablayout.${courseScopedUnit(us)}.shared`;
  const subscribe = useCallback((listener: () => void) => {
    window.addEventListener("unit-built", listener);
    window.addEventListener("storage", listener);
    return () => {
      window.removeEventListener("unit-built", listener);
      window.removeEventListener("storage", listener);
    };
  }, []);
  const snapshot = useSyncExternalStore(subscribe, () => unitPackSnapshot(key), () => null);
  const value = useMemo(() => decodeTabLayout(snapshot), [snapshot]);
  const update = useCallback(async (updater: (fresh: UnitTabLayout) => UnitTabLayout) => {
    const previous = tabLayoutWrites.get(key);
    const saving = (async () => {
      await previous?.catch(() => {});
      await loadUnitPack(key);
      const next = updater(decodeTabLayout(unitPackSnapshot(key)));
      const encoded = JSON.stringify(next);
      // Report success only after the shared database accepts the change.
      // Browser storage availability must not determine whether a tab can save.
      if (supabase) {
        const { error } = await supabase.from("shared_state").upsert({
          tenant_id: TENANT_ID, key, value: encoded, updated_at: new Date().toISOString(),
        }, { onConflict: "tenant_id,key" });
        if (error) throw new Error(`Tab changes could not be saved to the database: ${error.message}`);
      } else {
        throw new Error("A database connection is required to save tabs. Connect and sign in, then retry.");
      }
      rememberUnitPack(key, encoded);
      return next;
    })();
    tabLayoutWrites.set(key, saving);
    try { return await saving; }
    finally { if (tabLayoutWrites.get(key) === saving) tabLayoutWrites.delete(key); }
  }, [key]);
  return [value, update] as const;
}

/* ---------- announcements (staff → everyone) ---------- */

const ANNOUNCE_KEY = courseScopedKey("itss.announce.shared");

export interface Announcement {
  id: string;
  title: string;
  body: string;
  byId: string;
  by: string;
  role: Role;
  at: string;
  pinned?: boolean;
}

export function useAnnouncements() {
  const [list, update] = useSharedState<Announcement[]>(ANNOUNCE_KEY, []);
  const post = useCallback(
    (author: Profile, title: string, body: string) =>
      update((fresh) => [
        {
          id: newId(),
          title: title.trim(),
          body: body.trim(),
          byId: author.id,
          by: author.name,
          role: author.role,
          at: new Date().toISOString(),
        },
        ...fresh,
      ]),
    [update]
  );
  const remove = useCallback(
    (id: string) => update((fresh) => fresh.filter((a) => a.id !== id)),
    [update]
  );
  const togglePin = useCallback(
    (id: string) =>
      update((fresh) => fresh.map((a) => (a.id === id ? { ...a, pinned: !a.pinned } : a))),
    [update]
  );
  const sorted = [...list].sort((a, b) =>
    a.pinned === b.pinned ? b.at.localeCompare(a.at) : a.pinned ? -1 : 1
  );
  return { announcements: sorted, post, remove, togglePin };
}

/** Read announcements without subscribing (dashboard teaser). */
export function loadAnnouncements(): Announcement[] {
  return [...read<Announcement[]>(ANNOUNCE_KEY, [])].sort((a, b) =>
    a.pinned === b.pinned ? b.at.localeCompare(a.at) : a.pinned ? -1 : 1
  );
}

/* ---------- Q&A support threads (learners ask, staff answer) ---------- */

const QA_KEY = courseScopedKey("itss.qa.shared");

export interface QaReply {
  id: string;
  body: string;
  byId: string;
  by: string;
  role: Role;
  at: string;
  /** set when the author edits within the 24-hour window */
  editedAt?: string;
}

export interface QaThread {
  id: string;
  title: string;
  body: string;
  /** unit standard the question relates to (optional) */
  unit?: string;
  byId: string;
  by: string;
  role: Role;
  at: string;
  /** set when the author edits within the 24-hour window */
  editedAt?: string;
  resolved?: boolean;
  replies: QaReply[];
}

export function useQaThreads() {
  const [threads, update] = useSharedState<QaThread[]>(QA_KEY, []);
  const ask = useCallback(
    (author: Profile, title: string, body: string, unit?: string) =>
      update((fresh) => [
        {
          id: newId(),
          title: title.trim(),
          body: body.trim(),
          ...(unit ? { unit } : {}),
          byId: author.id,
          by: author.name,
          role: author.role,
          at: new Date().toISOString(),
          replies: [],
        },
        ...fresh,
      ]),
    [update]
  );
  const reply = useCallback(
    (author: Profile, threadId: string, body: string) =>
      update((fresh) =>
        fresh.map((t) =>
          t.id === threadId
            ? {
                ...t,
                replies: [
                  ...t.replies,
                  {
                    id: newId(),
                    body: body.trim(),
                    byId: author.id,
                    by: author.name,
                    role: author.role,
                    at: new Date().toISOString(),
                  },
                ],
              }
            : t
        )
      ),
    [update]
  );
  const toggleResolved = useCallback(
    (threadId: string) =>
      update((fresh) =>
        fresh.map((t) => (t.id === threadId ? { ...t, resolved: !t.resolved } : t))
      ),
    [update]
  );
  /** Author edit (UI enforces the 24-hour window). Clears `unit` when omitted. */
  const editQuestion = useCallback(
    (threadId: string, title: string, body: string, unit?: string) =>
      update((fresh) =>
        fresh.map((t) => {
          if (t.id !== threadId) return t;
          const { unit: _drop, ...rest } = t;
          return {
            ...rest,
            ...(unit ? { unit } : {}),
            title: title.trim(),
            body: body.trim(),
            editedAt: new Date().toISOString(),
          };
        })
      ),
    [update]
  );
  /** Edit an existing reply's body. UI enforces who may edit + the time window. */
  const editReply = useCallback(
    (threadId: string, replyId: string, body: string) =>
      update((fresh) =>
        fresh.map((t) =>
          t.id !== threadId
            ? t
            : {
                ...t,
                replies: t.replies.map((r) =>
                  r.id !== replyId
                    ? r
                    : { ...r, body: body.trim(), editedAt: new Date().toISOString() }
                ),
              }
        )
      ),
    [update]
  );
  const remove = useCallback(
    (threadId: string) => update((fresh) => fresh.filter((t) => t.id !== threadId)),
    [update]
  );
  return { threads, ask, reply, toggleResolved, editQuestion, editReply, remove };
}

/* ---------- Voting Station (polls: vote for an action or person) ---------- */

const POLLS_KEY = courseScopedKey("itss.polls.shared");
const POLLS_CACHE_KEY = `itssDevice.polls.${TENANT_ID}${courseScopedUnit("cohort") === "cohort" ? "" : `.${courseScopedUnit("cohort")}`}`;

export interface PollOption {
  id: string;
  label: string;
}

/** One profile's vote in a poll (one vote per profile, changeable while open). */
export interface PollVote {
  /** id of the chosen option */
  option: string;
  by: string;
  at: string;
}

/** A person invited to vote in a restricted poll (name denormalised for display). */
export interface PollParticipant {
  id: string;
  name: string;
}

export interface Poll {
  id: string;
  question: string;
  description?: string;
  options: PollOption[];
  byId: string;
  by: string;
  role: Role;
  at: string;
  /** closed polls show results only — no further votes accepted */
  closed?: boolean;
  /** if set (non-empty), only these people may vote — everyone else sees results only */
  participants?: PollParticipant[];
  /** ISO timestamp voting opens — before this the poll is "scheduled" and locked */
  opensAt?: string;
  /** ISO timestamp voting automatically closes */
  closesAt?: string;
  /** voter profile id -> their vote */
  votes: Record<string, PollVote>;
}

export type PollStatus = "scheduled" | "open" | "closed";

/** Live status of a poll: manual close and the schedule window both count. */
export function pollStatus(p: Poll, now: number = Date.now()): PollStatus {
  if (p.closed) return "closed";
  if (p.closesAt && Date.parse(p.closesAt) <= now) return "closed";
  if (p.opensAt && Date.parse(p.opensAt) > now) return "scheduled";
  return "open";
}

/** Whether this profile is allowed to cast a vote (poll open + on the participant list). */
export function canVoteInPoll(p: Poll, profileId: string, now: number = Date.now()): boolean {
  if (pollStatus(p, now) !== "open") return false;
  return !p.participants?.length || p.participants.some((m) => m.id === profileId);
}

/** Extra settings when opening a poll. */
export interface PollExtras {
  description?: string;
  /** restrict voting to these people (empty/absent = whole class) */
  participants?: PollParticipant[];
  /** schedule: when voting opens */
  opensAt?: string;
  /** schedule: when voting automatically closes */
  closesAt?: string;
}

/** Freshest tenant poll list; null only when cloud sync is not configured. */
async function pullPolls(): Promise<Poll[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("shared_state")
    .select("value")
    .eq("tenant_id", TENANT_ID)
    .eq("key", POLLS_KEY)
    .maybeSingle();
  if (error) throw new Error(`Could not load ${TENANT.name} polls: ${error.message}`);
  if (!data?.value) return [];
  const list = JSON.parse(data.value) as Poll[];
  if (!Array.isArray(list)) throw new Error(`The ${TENANT.name} poll record is invalid.`);
  return list;
}

/**
 * Polls are one shared list that every device writes back whole, so a change
 * must always be applied to the freshest cloud copy — never to whatever this
 * device last saw — or one stale save would erase other people's polls and
 * votes. Every mutation therefore pulls, applies, saves and pushes at once,
 * and the list is re-pulled every few seconds while the page is open.
 */
export function usePolls() {
  const [list, setList] = useState<Poll[]>(() => read<Poll[]>(POLLS_CACHE_KEY, []));
  const [error, setError] = useState("");

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === POLLS_CACHE_KEY) setList(read<Poll[]>(POLLS_CACHE_KEY, []));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // live refresh: on mount, every 5s, and whenever the tab regains focus
  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const cloud = await pullPolls();
        if (!alive || !cloud) return;
        const json = JSON.stringify(cloud);
        writeFromCloud(POLLS_KEY, json);
        if (json !== localStorage.getItem(POLLS_CACHE_KEY)) {
          localStorage.setItem(POLLS_CACHE_KEY, json);
          setList(cloud);
        }
        setError("");
      } catch (cause) {
        if (alive) setError(cause instanceof Error ? cause.message : "Polls could not be loaded.");
      }
    };
    void refresh();
    const t = window.setInterval(() => void refresh(), 5000);
    window.addEventListener("focus", refresh);
    return () => {
      alive = false;
      window.clearInterval(t);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const mutate = useCallback(async (updater: (fresh: Poll[]) => Poll[]): Promise<Poll[]> => {
    const base = (await pullPolls()) ?? read<Poll[]>(POLLS_CACHE_KEY, []);
    const next = updater(base);
    write(POLLS_KEY, next);
    localStorage.setItem(POLLS_CACHE_KEY, JSON.stringify(next));
    setList(next);
    await flushKey(POLLS_KEY, !!supabase);
    return next;
  }, []);

  const create = useCallback(
    (author: Profile, question: string, options: string[], extras?: PollExtras) =>
      mutate((fresh) => [
        {
          id: newId(),
          question: question.trim(),
          ...(extras?.description?.trim() ? { description: extras.description.trim() } : {}),
          options: options.map((label) => ({ id: newId(), label: label.trim() })),
          byId: author.id,
          by: author.name,
          role: author.role,
          at: new Date().toISOString(),
          ...(extras?.participants?.length ? { participants: extras.participants } : {}),
          ...(extras?.opensAt ? { opensAt: extras.opensAt } : {}),
          ...(extras?.closesAt ? { closesAt: extras.closesAt } : {}),
          votes: {},
        },
        ...fresh,
      ]),
    [mutate]
  );
  const vote = useCallback(
    async (voter: Profile, pollId: string, optionId: string) => {
      const cast = (fresh: Poll[]) =>
        fresh.map((p) =>
          p.id === pollId &&
          canVoteInPoll(p, voter.id) &&
          p.options.some((o) => o.id === optionId)
            ? {
                ...p,
                votes: {
                  ...p.votes,
                  [voter.id]: { option: optionId, by: voter.name, at: new Date().toISOString() },
                },
              }
            : p
        );
      await mutate(cast);
      // a classmate saving in the same instant can overwrite this vote — check it landed
      const check = await pullPolls();
      if (check && check.find((p) => p.id === pollId)?.votes[voter.id]?.option !== optionId) {
        await mutate(cast);
      }
    },
    [mutate]
  );
  const retract = useCallback(
    (voterId: string, pollId: string) =>
      mutate((fresh) =>
        fresh.map((p) => {
          if (p.id !== pollId || pollStatus(p) !== "open" || !p.votes[voterId]) return p;
          const votes = { ...p.votes };
          delete votes[voterId];
          return { ...p, votes };
        })
      ),
    [mutate]
  );
  const setClosed = useCallback(
    (pollId: string, closed: boolean) =>
      mutate((fresh) =>
        fresh.map((p) => {
          if (p.id !== pollId) return p;
          if (closed) return { ...p, closed: true };
          // reopening: a still-future opensAt would keep it locked and an elapsed
          // closesAt would instantly re-close it — clear whichever applies
          const now = Date.now();
          const next: Poll = { ...p, closed: false };
          if (next.opensAt && Date.parse(next.opensAt) > now) delete next.opensAt;
          if (next.closesAt && Date.parse(next.closesAt) <= now) delete next.closesAt;
          return next;
        })
      ),
    [mutate]
  );
  const remove = useCallback(
    (pollId: string) => mutate((fresh) => fresh.filter((p) => p.id !== pollId)),
    [mutate]
  );
  const clearVotes = useCallback(
    (pollId: string) =>
      mutate((fresh) =>
        fresh.map((poll) => (poll.id === pollId ? { ...poll, votes: {} } : poll))
      ),
    [mutate]
  );
  // open polls first, then scheduled, then closed — newest first within each group
  const now = Date.now();
  const rank: Record<PollStatus, number> = { open: 0, scheduled: 1, closed: 2 };
  const polls = [...list].sort(
    (a, b) => rank[pollStatus(a, now)] - rank[pollStatus(b, now)] || b.at.localeCompare(a.at)
  );
  return { polls, error, create, vote, retract, setClosed, remove, clearVotes };
}

/* ---------- direct chat (1-to-1 conversations, database-enforced privacy) --------- */

/** Deterministic profile-pair key — same value regardless of which side asks.
 *  Used for grouping messages into a conversation on the client. */
const CHAT_PAIR_SEP = "~~"; // profile ids may contain "_" or "-", but never "~"
export const chatPairKey = (a: string, b: string): string => {
  const [x, y] = a < b ? [a, b] : [b, a];
  return `${x}${CHAT_PAIR_SEP}${y}`;
};

export interface ChatMessage {
  id: string;
  byId: string;
  /** the sender's Supabase auth.users.id — the canonical identity of the sender */
  bySenderAuthId: string;
  by: string;
  role: Role;
  body: string;
  at: string;
  /** whether the recipient has read the message */
  read?: boolean;
  /** timestamp of the last edit, if the sender has edited this message */
  editedAt?: string;
  /** the recipient's reaction to this message — "👍" (like) or "❤️" (love) */
  reaction?: string;
  /** shared id across every copy of a "message all learners" broadcast */
  broadcastId?: string;
}

function currentChatCourseId(): string {
  try {
    const active = localStorage.getItem("itss.activeCourse") || "itss";
    return active === "itss" ? "itssinvestec2026" : active;
  } catch { return "itssinvestec2026"; }
}
const chatCohortId = (profile?: Profile) => profile?.cohortId?.trim() || "default";

/** Wire representation of a message row in Supabase. */
interface DbChatRow {
  id: string;
  tenant_id: string;
  sender_user_id: string;
  recipient_user_id: string;
  sender_profile_id: string;
  recipient_profile_id: string;
  sender_name: string;
  recipient_name?: string | null;
  sender_role: Role;
  body: string;
  sent_at: string;
  read_at: string | null;
  edited_at?: string | null;
  reaction?: string | null;
  broadcast_id?: string | null;
  course_id?: string | null;
  cohort_id?: string | null;
}

function rowToMessage(row: DbChatRow): ChatMessage {
  return {
    id: row.id,
    byId: row.sender_profile_id,
    bySenderAuthId: row.sender_user_id,
    by: row.sender_name,
    role: row.sender_role,
    body: row.body,
    at: row.sent_at,
    read: !!row.read_at,
    editedAt: row.edited_at ?? undefined,
    reaction: row.reaction ?? undefined,
    broadcastId: row.broadcast_id ?? undefined,
  };
}

/** Info the caller needs to load / send a specific 1-to-1 conversation. */
export interface ChatPeer {
  /** the other person's app profile id (may differ from their auth id) */
  profileId: string;
  /** the other person's Supabase auth.users id — required to send */
  authUserId?: string;
  /** Name snapshot stored on outgoing rows so the thread is labelled before a reply. */
  displayName?: string;
}

/**
 * Subscribe to a live thread between the current viewer and one other person.
 * Polls Supabase every few seconds; sending inserts a row (RLS enforces
 * that only the sender's auth user can create it). Read receipts update the
 * recipient's own rows.
 */
export function useChat(myProfile: Profile, peer: ChatPeer) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [myAuthId, setMyAuthId] = useState<string | null>(null);
  const otherAuthId = peer.authUserId ?? null;
  const courseId = currentChatCourseId();
  const cohortId = chatCohortId(myProfile);

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (alive) setMyAuthId(data.user?.id ?? null);
    });
    return () => {
      alive = false;
    };
  }, []);

  // forget the previous conversation the moment the peer changes so the new
  // thread never renders (or scroll-measures) another person's messages
  useEffect(() => {
    setMessages([]);
  }, [otherAuthId]);

  useEffect(() => {
    if (!supabase || !myAuthId || !otherAuthId) return;
    let alive = true;
    const load = async () => {
      if (!supabase) return;
      const { data, error } = await supabase
        .from("chat_messages")
        .select("*")
        .eq("tenant_id", TENANT_ID)
        .eq("course_id", courseId)
        .eq("cohort_id", cohortId)
        .or(
          `and(sender_user_id.eq.${myAuthId},recipient_user_id.eq.${otherAuthId}),and(sender_user_id.eq.${otherAuthId},recipient_user_id.eq.${myAuthId})`
        )
        .order("sent_at", { ascending: true });
      if (!alive || error || !data) return;
      setMessages((data as DbChatRow[]).map(rowToMessage));
    };
    void load();
    const t = setInterval(load, 4000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [myAuthId, otherAuthId, courseId, cohortId]);

  const send = useCallback(
    async (author: Profile, body: string) => {
      if (!supabase || !myAuthId || !otherAuthId) return;
      const text = body.trim();
      if (!text) return;
      const optimistic: ChatMessage = {
        id: newId(),
        byId: author.id,
        bySenderAuthId: myAuthId,
        by: author.name,
        role: author.role,
        body: text,
        at: new Date().toISOString(),
        read: false,
      };
      setMessages((prev) => [...prev, optimistic]);
      const row = {
        tenant_id: TENANT_ID,
        course_id: courseId,
        cohort_id: cohortId,
        sender_user_id: myAuthId,
        recipient_user_id: otherAuthId,
        sender_profile_id: author.id,
        recipient_profile_id: peer.profileId,
        sender_name: author.name,
        recipient_name: peer.displayName,
        sender_role: author.role,
        body: text,
      };
      let { error } = await supabase.from("chat_messages").insert(row);
      // Keep messaging available while the recipient-name migration rolls out.
      if (error && (error.code === "42703" || error.code === "PGRST204")) {
        const { recipient_name: _recipientName, ...legacyRow } = row;
        ({ error } = await supabase.from("chat_messages").insert(legacyRow));
      }
      if (error) {
        // rollback optimistic entry on failure so nothing lingers wrongly
        setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      }
    },
    [myAuthId, otherAuthId, peer.profileId, peer.displayName, courseId, cohortId]
  );

  const markRead = useCallback(async () => {
    if (!supabase || !myAuthId || !otherAuthId) return;
    await supabase
      .from("chat_messages")
      .update({ read_at: new Date().toISOString() })
      .eq("tenant_id", TENANT_ID)
      .eq("recipient_user_id", myAuthId)
      .eq("sender_user_id", otherAuthId)
      .is("read_at", null);
  }, [myAuthId, otherAuthId]);

  /** Update the body of one of my own messages. The `.eq("sender_user_id", ...)`
   *  filter — plus the RLS policy — guarantees you can only edit your own.
   *  RLS-blocked updates return NO error, just 0 rows — so we require the
   *  updated row back (.select) and roll the optimistic change back on failure.
   *  Editing a broadcast copy (broadcastId set) updates EVERY recipient's copy. */
  const edit = useCallback(
    async (msgId: string, newBody: string, broadcastId?: string): Promise<boolean> => {
      if (!supabase || !myAuthId) return false;
      const body = newBody.trim();
      if (!body) return false;
      const editedAt = new Date().toISOString();
      // optimistic update so the UI feels instant (keep the old value for rollback)
      let old: { body: string; editedAt?: string } | null = null;
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== msgId) return m;
          old = { body: m.body, editedAt: m.editedAt };
          return { ...m, body, editedAt };
        })
      );
      const patch = { body, edited_at: editedAt };
      let ok = false;
      if (broadcastId) {
        const { data, error } = await supabase
          .from("chat_messages")
          .update(patch)
          .eq("tenant_id", TENANT_ID)
          .eq("broadcast_id", broadcastId)
          .eq("sender_user_id", myAuthId)
          .select("id");
        ok = !error && !!data && data.length > 0;
        // un-migrated database (no broadcast_id column): fall back to this copy only
        if (error && (error.code === "42703" || error.code === "PGRST204")) {
          const res = await supabase
            .from("chat_messages")
            .update(patch)
            .eq("tenant_id", TENANT_ID)
            .eq("id", msgId)
            .eq("sender_user_id", myAuthId)
            .select("id");
          ok = !res.error && !!res.data && res.data.length > 0;
        }
      } else {
        const { data, error } = await supabase
          .from("chat_messages")
          .update(patch)
          .eq("tenant_id", TENANT_ID)
          .eq("id", msgId)
          .eq("sender_user_id", myAuthId)
          .select("id");
        ok = !error && !!data && data.length > 0;
      }
      if (!ok && old) {
        const o = old as { body: string; editedAt?: string };
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, body: o.body, editedAt: o.editedAt } : m))
        );
      }
      return ok;
    },
    [myAuthId]
  );

  /** React to a message the other person sent me (👍 / ❤️ — null clears it).
   *  Only the recipient may react, enforced by the `.eq("recipient_user_id")`
   *  filter plus RLS. Like `edit`, a blocked update returns 0 rows, no error —
   *  so we require the row back and roll the optimistic change back on failure. */
  const react = useCallback(
    async (msgId: string, reaction: string | null): Promise<boolean> => {
      if (!supabase || !myAuthId) return false;
      let old: string | undefined;
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== msgId) return m;
          old = m.reaction;
          return { ...m, reaction: reaction ?? undefined };
        })
      );
      const { data, error } = await supabase
        .from("chat_messages")
        .update({ reaction })
        .eq("tenant_id", TENANT_ID)
        .eq("id", msgId)
        .eq("recipient_user_id", myAuthId)
        .select("id");
      const ok = !error && !!data && data.length > 0;
      if (!ok) {
        const o = old;
        setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, reaction: o } : m)));
      }
      return ok;
    },
    [myAuthId]
  );

  return { messages, send, markRead, edit, react };
}

/** Delete every message in a thread. RLS ensures only the super user (admin)
 *  can wipe an entire conversation; ordinary senders can only delete their
 *  own individual messages. Returns true on success. */
export async function deleteChatThread(messageIds: string[]): Promise<boolean> {
  if (!supabase || messageIds.length === 0) return true;
  const { error } = await supabase
    .from("chat_messages")
    .delete()
    .eq("tenant_id", TENANT_ID)
    .in("id", messageIds);
  return !error;
}

/**
 * Broadcast the same message to a list of recipients — one direct-message row
 * per recipient, so RLS still privately delivers each copy. Returns the count
 * of successful deliveries.
 */
export async function broadcastChatMessage(
  sender: Profile,
  senderAuthId: string,
  recipients: { profileId: string; authUserId: string; name: string }[],
  body: string,
  courseId = currentChatCourseId(),
  cohortId = chatCohortId(sender)
): Promise<number> {
  if (!supabase) return 0;
  const text = body.trim();
  if (!text) return 0;
  // one shared id across all copies — lets the sender edit the broadcast later
  const broadcastId = crypto.randomUUID();
  const rows = recipients.map((r) => ({
    tenant_id: TENANT_ID,
    course_id: courseId,
    cohort_id: cohortId,
    sender_user_id: senderAuthId,
    recipient_user_id: r.authUserId,
    sender_profile_id: sender.id,
    recipient_profile_id: r.profileId,
    sender_name: sender.name,
    recipient_name: r.name,
    sender_role: sender.role,
    body: text,
  }));
  if (rows.length === 0) return 0;
  const { error } = await supabase
    .from("chat_messages")
    .insert(rows.map((r) => ({ ...r, broadcast_id: broadcastId })));
  if (!error) return rows.length;
  // un-migrated database (no broadcast_id column): deliver without the link
  if (error.code === "42703" || error.code === "PGRST204") {
    const legacyRows = rows.map(({ recipient_name: _recipientName, ...row }) => row);
    const res = await supabase.from("chat_messages").insert(legacyRows);
    return res.error ? 0 : rows.length;
  }
  return 0;
}

/** Summary of a single chat thread — for listing conversations in a sidebar. */
export interface ChatThreadInfo {
  /** Stable auth-user pair key so profile relinking cannot split a conversation. */
  key: string;
  aId: string;
  bId: string;
  /** Profile ids observed for each auth participant, newest first. */
  participantProfileIds: Record<string, string[]>;
  /** Last sender name observed for each auth participant. */
  participantNames: Record<string, string>;
  messages: ChatMessage[];
  latest?: ChatMessage;
  /** how many messages the given profile has *not* read yet */
  unreadFor: (profileId: string) => number;
}

/**
 * Subscribe to every chat thread the current viewer may see.
 *  - a normal user sees threads they are a participant in (RLS filters rows).
 *  - a super user sees every conversation (admin RLS policy).
 * The hook groups the visible messages by profile-pair so the UI can list
 * conversations.
 */
export function useChatThreads(cohortId = "default"): ChatThreadInfo[] {
  const [threads, setThreads] = useState<ChatThreadInfo[]>([]);
  const courseId = currentChatCourseId();

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    const load = async () => {
      if (!supabase) return;
      // RLS handles who can see which row.
      const { data, error } = await supabase
        .from("chat_messages")
        .select("*")
        .eq("tenant_id", TENANT_ID)
        .eq("course_id", courseId)
        .eq("cohort_id", cohortId)
        .order("sent_at", { ascending: true });
      if (!alive || error || !data) return;
      const grouped = new Map<string, ChatMessage[]>();
      const pair = new Map<string, { aId: string; bId: string }>();
      const profileIds = new Map<string, Map<string, string[]>>();
      const participantNames = new Map<string, Record<string, string>>();
      for (const row of data as DbChatRow[]) {
        // Defence in depth: never render a row returned for another tenant,
        // even if a production RLS policy is temporarily misconfigured.
        if (row.tenant_id !== TENANT_ID) continue;
        // Auth user IDs remain stable when a seeded/local profile is linked to
        // its cloud account. Grouping on profile IDs created duplicate threads
        // and orphaned "Unknown" contacts after that relinking.
        const [aId, bId] =
          row.sender_user_id < row.recipient_user_id
            ? [row.sender_user_id, row.recipient_user_id]
            : [row.recipient_user_id, row.sender_user_id];
        const key = chatPairKey(row.sender_user_id, row.recipient_user_id);
        if (!grouped.has(key)) {
          grouped.set(key, []);
          pair.set(key, { aId, bId });
          profileIds.set(key, new Map());
          participantNames.set(key, {});
        }
        grouped.get(key)!.push(rowToMessage(row));
        const ids = profileIds.get(key)!;
        for (const [authId, profileId] of [
          [row.sender_user_id, row.sender_profile_id],
          [row.recipient_user_id, row.recipient_profile_id],
        ] as const) {
          const observed = ids.get(authId) ?? [];
          ids.set(authId, [profileId, ...observed.filter((id) => id !== profileId)]);
        }
        participantNames.get(key)![row.sender_user_id] = row.sender_name;
        if (row.recipient_name) participantNames.get(key)![row.recipient_user_id] = row.recipient_name;
      }
      const out: ChatThreadInfo[] = [];
      for (const [key, msgs] of grouped) {
        const { aId, bId } = pair.get(key)!;
        out.push({
          key,
          aId,
          bId,
          participantProfileIds: Object.fromEntries(profileIds.get(key) ?? []),
          participantNames: participantNames.get(key) ?? {},
          messages: msgs,
          latest: msgs[msgs.length - 1],
          // A message is unread for a given viewer if they were the recipient
          // (i.e. not the author) and it has not been marked read yet.
          unreadFor: (viewerId: string) =>
            msgs.filter((m) => m.byId !== viewerId && m.bySenderAuthId !== viewerId && !m.read).length,
        });
      }
      out.sort((a, b) => (b.latest?.at ?? "").localeCompare(a.latest?.at ?? ""));
      setThreads(out);
    };
    void load();
    const t = setInterval(load, 5000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [courseId, cohortId]);

  return threads;
}

/* ---------- POE reviews (assessor verdicts per evidence item) ---------- */

const POE_REVIEW_KEY = qualificationScopedKey("itss.poereview.shared");

export type PoeReviewStatus = "competent" | "nyc";

export interface PoeReview {
  evidence?: PoeDoc;
  evidenceFiles?: Record<string, PoeDoc>;
  stampDocumentKey?: string;
  versions?: PoeVersion[];
  correction?: { to: "Facilitator" | "Assessor"; requestedAt: string; note?: string; resolvedAt?: string };
  /** Set only once the assessor records a decision. A stamp may be saved first. */
  status?: PoeReviewStatus;
  note?: string;
  byId: string;
  by: string;
  at: string;
  assessmentStamp?: PoeDoc;
  moderationStamp?: PoeDoc;
  moderation?: {
    status: "confirmed" | "returned";
    note?: string;
    byId: string;
    by: string;
    at: string;
  };
}

/** learner profile id -> POE item id -> review */
export type PoeReviewMap = Record<string, Record<string, PoeReview>>;

/** Pull the latest shared assessment/moderation record immediately. This is
 * used before opening or stamping evidence so one staff member never works
 * from another staff member's stale local snapshot. */
export async function refreshPoeReviews(): Promise<PoeReviewMap> {
  const local = read<PoeReviewMap>(POE_REVIEW_KEY, {});
  if (!supabase) return local;
  const { data, error } = await supabase.from("shared_state").select("value")
    .eq("tenant_id", TENANT_ID).eq("key", POE_REVIEW_KEY).maybeSingle();
  if (error || !data?.value) return local;
  try {
    const fresh = JSON.parse(data.value) as PoeReviewMap;
    await writeFromCloud(POE_REVIEW_KEY, data.value);
    try { window.dispatchEvent(new StorageEvent("storage", { key: POE_REVIEW_KEY })); }
    catch { window.dispatchEvent(new Event("storage")); }
    return fresh;
  } catch {
    return local;
  }
}

export function usePoeReviews() {
  const [reviews, update] = useSharedState<PoeReviewMap>(POE_REVIEW_KEY, {});
  const setReview = useCallback(
    (reviewer: Profile, learnerId: string, itemId: string, status: PoeReviewStatus, note?: string) =>
      update((fresh) => ({
        ...fresh,
        [learnerId]: {
          ...fresh[learnerId],
          [itemId]: {
            ...fresh[learnerId]?.[itemId],
            versions: evidenceVersions(fresh[learnerId]?.[itemId]).map(version => version.role === "Assessor" && (version.doc.path ? version.doc.path === fresh[learnerId]?.[itemId]?.assessmentStamp?.path : version.doc.uploadedAt === fresh[learnerId]?.[itemId]?.assessmentStamp?.uploadedAt) ? { ...version, by: reviewer.name, note: note?.trim() } : version),
            moderation: undefined,
            moderationStamp: undefined,
            status,
            ...(note?.trim() ? { note: note.trim() } : {}),
            byId: reviewer.id,
            by: reviewer.name,
            at: new Date().toISOString(),
          },
        },
      })),
    [update]
  );
  const clearReview = useCallback(
    (learnerId: string, itemId: string) =>
      update((fresh) => {
        const forLearner = { ...fresh[learnerId] };
        const review = forLearner[itemId];
        if (review) forLearner[itemId] = { ...review, versions: evidenceVersions(review), status: undefined, moderation: undefined, moderationStamp: undefined };
        return { ...fresh, [learnerId]: forLearner };
      }),
    [update]
  );
  const setModeration = useCallback(
    (moderator: Profile, learnerId: string, itemId: string, status: "confirmed" | "returned", note?: string) =>
      update((fresh) => {
        const review = fresh[learnerId]?.[itemId];
        if (!review) return fresh;
        if (status === "confirmed" && !canUpholdPoeResult(review)) return fresh;
        return {
          ...fresh,
          [learnerId]: {
            ...fresh[learnerId],
            [itemId]: {
              ...review,
              versions: evidenceVersions(review).map(version => version.role === "Moderator" && (version.doc.path ? version.doc.path === review.moderationStamp?.path : version.doc.uploadedAt === review.moderationStamp?.uploadedAt) ? { ...version, note: note?.trim(), by: moderator.name } : version),
              moderation: {
                status,
                ...(note?.trim() ? { note: note.trim() } : {}),
                byId: moderator.id,
                by: moderator.name,
                at: new Date().toISOString(),
              },
            },
          },
        };
      }),
    [update]
  );
  const setStamp = useCallback(
    async (actor: Profile, learnerId: string, itemId: string, role: "Assessor" | "Moderator", doc: PoeDoc, source?: PoeDoc, documentKey = itemId) => {
      const next = update((fresh) => {
        const review = fresh[learnerId]?.[itemId];
        const base: PoeReview = review ?? { byId: actor.id, by: actor.name, at: new Date().toISOString() };
        return {
          ...fresh,
          [learnerId]: {
            ...fresh[learnerId],
            [itemId]: {
              ...base,
              at: doc.uploadedAt,
              evidence: documentKey === itemId ? base.evidence ?? source : base.evidence,
              evidenceFiles: source ? { ...base.evidenceFiles, [documentKey]: source } : base.evidenceFiles,
              stampDocumentKey: documentKey,
              versions: [...evidenceVersions(base, source, documentKey), { id: newId(), role, doc, by: actor.name, at: doc.uploadedAt, documentKey }],
              ...(role === "Assessor" ? { moderation: undefined, moderationStamp: undefined, correction: base.correction ? { ...base.correction, resolvedAt: doc.uploadedAt } : undefined } : {}),
              ...(role === "Moderator" ? { moderationStamp: doc } : { assessmentStamp: doc }),
            },
          },
        };
      });
      await flushKey(POE_REVIEW_KEY, !!supabase);
      return next;
    },
    [update]
  );
  const clearStamp = useCallback(
    async (learnerId: string, itemId: string, role: "Assessor" | "Moderator") => {
      const nextValue = update((fresh) => {
        const review = fresh[learnerId]?.[itemId];
        if (!review) return fresh;
        const next = { ...review, versions: evidenceVersions(review) };
        if (role === "Moderator") delete next.moderationStamp;
        else {
          delete next.assessmentStamp;
          delete next.moderationStamp;
        }
        return { ...fresh, [learnerId]: { ...fresh[learnerId], [itemId]: next } };
      });
      await flushKey(POE_REVIEW_KEY, !!supabase);
      return nextValue;
    },
    [update]
  );
  const clearModeration = useCallback(
    (learnerId: string, itemId: string) => update(fresh => {
      const review = fresh[learnerId]?.[itemId];
      if (!review?.moderation) return fresh;
      const { moderation: _removed, ...assessment } = review;
      return { ...fresh, [learnerId]: { ...fresh[learnerId], [itemId]: assessment } };
    }),
    [update]
  );
  const saveEvidenceVersion = useCallback(async (actor: Profile, learnerId: string, itemId: string, doc: PoeDoc, previous?: PoeDoc, documentKey = itemId) => {
    update(fresh => ({ ...fresh, [learnerId]: { ...fresh[learnerId], [itemId]: replaceEvidence(fresh[learnerId]?.[itemId], previous, doc, actor.name, documentKey) } }));
    await flushKey(POE_REVIEW_KEY, !!supabase);
  }, [update]);
  return { reviews, setReview, clearReview, setModeration, clearModeration, setStamp, clearStamp, saveEvidenceVersion };
}

/** Read POE reviews without subscribing (reports/exports). */
export function loadPoeReviews(): PoeReviewMap {
  return read<PoeReviewMap>(POE_REVIEW_KEY, {});
}

/* ---------- programme assessment / moderation workflow ---------- */

const DELIVERY_WORKFLOW_KEY = qualificationScopedKey("itss.delivery-workflow.shared");
const WORKFLOW_NOTIFICATIONS_KEY = qualificationScopedKey("itss.workflow-notifications.shared");

export type DeliveryWorkflowStatus =
  | "draft"
  | "awaiting-assessment"
  | "awaiting-moderation"
  | "returned"
  | "moderated";

export interface DeliveryWorkflowRecord {
  returnedTo?: "Facilitator" | "Assessor";
  learnerId: string;
  status: DeliveryWorkflowStatus;
  updatedAt: string;
  updatedById: string;
  updatedBy: string;
  archivedAt?: string;
  archivedById?: string;
  archivedBy?: string;
  assessorNote?: string;
  moderatorNote?: string;
  assessedAt?: string;
  assessedBy?: string;
  moderatedAt?: string;
  moderatedBy?: string;
  history: { status: DeliveryWorkflowStatus; at: string; byId: string; by: string; note?: string; returnedTo?: "Facilitator" | "Assessor" }[];
}

export interface WorkflowNotification {
  id: string;
  recipientIds: string[];
  title: string;
  body: string;
  learnerId?: string;
  courseId?: string;
  at: string;
  readBy: string[];
}

export function useDeliveryWorkflow() {
  const [records, updateRecords] = useSharedState<Record<string, DeliveryWorkflowRecord>>(DELIVERY_WORKFLOW_KEY, {});
  const [, updateNotifications] = useSharedState<WorkflowNotification[]>(WORKFLOW_NOTIFICATIONS_KEY, []);
  const [, updatePoeReviews] = useSharedState<PoeReviewMap>(POE_REVIEW_KEY, {});
  const refresh = useCallback(() => refreshSharedKeys([DELIVERY_WORKFLOW_KEY, WORKFLOW_NOTIFICATIONS_KEY, POE_REVIEW_KEY]), []);
  useEffect(() => {
    if (!supabase) return;
    const refreshQuietly = () => { void refresh().catch(() => { /* Retain local work while offline. */ }); };
    refreshQuietly();
    window.addEventListener("focus", refreshQuietly);
    const timer = window.setInterval(refreshQuietly, 30_000);
    return () => { window.removeEventListener("focus", refreshQuietly); window.clearInterval(timer); };
  }, [refresh]);
  const transition = useCallback((actor: Profile, learnerId: string, status: DeliveryWorkflowStatus, note: string | undefined,
    notifyIds: string[], title: string, body: string, options?: { preserveAssessmentDetails?: boolean; returnedTo?: "Facilitator" | "Assessor"; learnerAliases?: string[]; sourceDocs?: Record<string, PoeDoc> }) => {
    const now = new Date().toISOString();
    if (status === "returned") {
      if (!note?.trim()) throw new Error("Explain the corrections required before returning work.");
      const to = options?.returnedTo ?? "Assessor";
      updatePoeReviews(fresh => {
        const next = { ...fresh };
        const ids = [...new Set([learnerId, ...(options?.learnerAliases ?? [])])];
        for (const [documentKey, doc] of Object.entries(options?.sourceDocs ?? {})) {
          const itemId = documentKey.split("__")[0];
          const owner = ids.find(id => next[id]?.[itemId]) ?? learnerId;
          const review = next[owner]?.[itemId] ?? { byId: actor.id, by: actor.name, at: now };
          next[owner] = { ...next[owner], [itemId]: { ...review, evidenceFiles: { [documentKey]: doc, ...review.evidenceFiles }, versions: evidenceVersions(review, doc, documentKey) } };
        }
        const targeted = ids.flatMap(id => Object.values(next[id] ?? {})).some(review => to === "Assessor" ? review.moderation?.status === "returned" : review.status === "nyc");
        for (const id of ids) {
          if (!next[id]) continue;
          next[id] = Object.fromEntries(Object.entries(next[id]).map(([key, review]) => [key,
            !targeted || (to === "Assessor" ? review.moderation?.status === "returned" : review.status === "nyc") ? returnEvidence(review, to, now, note) : review]));
        }
        return next;
      });
    }
    updateRecords(fresh => {
      const current = fresh[learnerId];
      const next: DeliveryWorkflowRecord = {
        learnerId, status, updatedAt: now, updatedById: actor.id, updatedBy: actor.name,
        ...(status === "returned" ? { returnedTo: options?.returnedTo ?? "Assessor" } : {}),
        history: [...(current?.history ?? []), { status, at: now, byId: actor.id, by: actor.name, ...(status === "returned" ? { returnedTo: options?.returnedTo ?? "Assessor" } : {}), ...(note?.trim() ? { note: note.trim() } : {}) }],
        ...(current?.assessorNote ? { assessorNote: current.assessorNote } : {}),
        ...(current?.moderatorNote ? { moderatorNote: current.moderatorNote } : {}),
        ...(current?.assessedAt ? { assessedAt: current.assessedAt } : {}),
        ...(current?.assessedBy ? { assessedBy: current.assessedBy } : {}),
        ...(current?.moderatedAt ? { moderatedAt: current.moderatedAt } : {}),
        ...(current?.moderatedBy ? { moderatedBy: current.moderatedBy } : {}),
      };
      if (status === "awaiting-moderation" && !options?.preserveAssessmentDetails) Object.assign(next, { assessedAt: now, assessedBy: actor.name, assessorNote: note?.trim() || undefined });
      if (status === "returned" && options?.returnedTo === "Facilitator") Object.assign(next, { assessorNote: note?.trim() });
      else if (status === "moderated" || status === "returned") Object.assign(next, { moderatedAt: now, moderatedBy: actor.name, moderatorNote: note?.trim() || undefined });
      return { ...fresh, [learnerId]: next };
    });
    const recipients = [...new Set(notifyIds.filter(Boolean).filter(id => id !== actor.id))];
    if (recipients.length) updateNotifications(fresh => [{ id: newId(), recipientIds: recipients, title, body, learnerId, courseId: activeCourseId(), at: now, readBy: [] }, ...fresh].slice(0, 300));
  }, [updateNotifications, updateRecords, updatePoeReviews]);
  const notify = useCallback((actor: Profile, learnerId: string, notifyIds: string[], title: string, body: string) => {
    const recipients = [...new Set(notifyIds.filter(Boolean).filter(id => id !== actor.id))];
    if (!recipients.length) return;
    updateNotifications(fresh => [{ id: newId(), recipientIds: recipients, title, body, learnerId, courseId: activeCourseId(), at: new Date().toISOString(), readBy: [] }, ...fresh].slice(0, 300));
  }, [updateNotifications]);
  const reopenModeration = useCallback((actor: Profile, learnerId: string) => updateRecords(fresh => {
    const current = fresh[learnerId];
    if (!current || current.status === "awaiting-moderation") return fresh;
    if (actor.role !== "Super User") throw new Error("Only a Super User can reopen final moderation.");
    if (current.status !== "moderated") throw new Error("Only completed moderation can be reopened.");
    const now = new Date().toISOString();
    return { ...fresh, [learnerId]: {
      ...current,
      status: "awaiting-moderation",
      updatedAt: now,
      updatedById: actor.id,
      updatedBy: actor.name,
      archivedAt: undefined,
      archivedById: undefined,
      archivedBy: undefined,
      history: [...current.history, { status: "awaiting-moderation", at: now, byId: actor.id, by: actor.name, note: "Moderation decision reopened" }],
    } };
  }), [updateRecords]);
  const archiveCompleted = useCallback(async (actor: Profile, learnerIds: string[]) => {
    if (actor.role !== "Super User") throw new Error("Only a Super User can archive completed submissions.");
    const now = new Date().toISOString();
    updateRecords(fresh => {
      const next = { ...fresh };
      let archived = false;
      for (const id of new Set(learnerIds)) {
        const current = fresh[id];
        if (current?.status !== "moderated" || current.archivedAt) continue;
        next[id] = { ...current, archivedAt: now, archivedById: actor.id, archivedBy: actor.name };
        archived = true;
      }
      if (!archived) throw new Error("No unarchived completed submission was found.");
      return next;
    });
    await flushKey(DELIVERY_WORKFLOW_KEY, !!supabase);
  }, [updateRecords]);
  const resetWorkflow = useCallback(async (actor: Profile, learnerIds: string[]) => {
    if (actor.role !== "Super User") return;
    const learnerIdSet = new Set(learnerIds);
    const reviews = read<PoeReviewMap>(POE_REVIEW_KEY, {});
    const stampPaths = [...new Set([...learnerIdSet].flatMap(id =>
      Object.values(reviews[id] ?? [])
        .flatMap(review => [review.assessmentStamp?.path, review.moderationStamp?.path])
        .filter((path): path is string => !!path)
    ))];
    if (stampPaths.length && supabase) {
      const { error } = await supabase.storage.from("files").remove(stampPaths);
      if (error) throw new Error(`Stamped assessment PDFs could not be removed: ${error.message}`);
    }
    updatePoeReviews(fresh => {
      const next = { ...fresh };
      for (const id of learnerIdSet) delete next[id];
      return next;
    });
    updateRecords(fresh => {
      const next = { ...fresh };
      for (const id of learnerIdSet) delete next[id];
      return next;
    });
    const courseId = activeCourseId();
    updateNotifications(fresh => fresh.filter(item => item.courseId !== courseId || !item.learnerId || !learnerIdSet.has(item.learnerId)));
    await flushKey(POE_REVIEW_KEY, !!supabase);
    await flushKey(DELIVERY_WORKFLOW_KEY, !!supabase);
    await flushKey(WORKFLOW_NOTIFICATIONS_KEY, !!supabase);
  }, [updateNotifications, updateRecords, updatePoeReviews]);
  return { records, transition, notify, reopenModeration, archiveCompleted, resetWorkflow, refresh };
}

export function useWorkflowNotifications(profileId: string) {
  const [all, update] = useSharedState<WorkflowNotification[]>(WORKFLOW_NOTIFICATIONS_KEY, []);
  const [records] = useSharedState<Record<string, DeliveryWorkflowRecord>>(DELIVERY_WORKFLOW_KEY, {});
  const requiredStatus = (item: WorkflowNotification): DeliveryWorkflowStatus | undefined => {
    if (item.title === "Assessment ready") return "awaiting-assessment";
    if (item.title === "Moderation required") return "awaiting-moderation";
    if (item.title.startsWith("Moderation correction") || item.title === "Moderation returned for correction") return "returned";
    if (item.title === "Assessment returned for correction") return "returned";
    return undefined;
  };
  const isActive = (item: WorkflowNotification) => {
    const status = requiredStatus(item);
    if (status === "returned" && item.learnerId) {
      const to = records[item.learnerId]?.returnedTo ?? "Assessor";
      if ((item.title === "Assessment returned for correction") !== (to === "Facilitator")) return false;
    }
    return !!status && !!item.learnerId && records[item.learnerId]?.status === status;
  };
  // Action notifications remain visible until their workflow moves to the
  // next stage. Completed task alerts disappear automatically; ordinary
  // informational notifications retain the normal read/unread behaviour.
  const courseId = activeCourseId();
  const notifications = all.filter(item => {
    if ((item.courseId ?? "itss") !== courseId) return false;
    if (!item.recipientIds.includes(profileId)) return false;
    return requiredStatus(item) ? isActive(item) : true;
  });
  const isUnread = (item: WorkflowNotification) => isActive(item) || !item.readBy.includes(profileId);
  const markRead = useCallback((id: string) => update(fresh => fresh.map(item => item.id === id && !item.readBy.includes(profileId)
    ? { ...item, readBy: [...item.readBy, profileId] } : item)), [profileId, update]);
  const markAllRead = useCallback(() => update(fresh => fresh.map(item => (item.courseId ?? "itss") === courseId && item.recipientIds.includes(profileId) && !item.readBy.includes(profileId)
    ? { ...item, readBy: [...item.readBy, profileId] } : item)), [courseId, profileId, update]);
  return { notifications, unread: notifications.filter(isUnread).length, isUnread, markRead, markAllRead };
}

/* ---------- unit assessment outcomes (assessor records C / NYC) ---------- */

const OUTCOMES_KEY = courseScopedKey("itss.outcomes.shared");

export type OutcomeStatus = "C" | "NYC";

export interface UnitOutcome {
  status: OutcomeStatus;
  note?: string;
  byId: string;
  by: string;
  at: string;
}

/** learner profile id -> unit standard -> outcome */
export type OutcomeMap = Record<string, Record<string, UnitOutcome>>;

export function useOutcomes() {
  const [outcomes, update] = useSharedState<OutcomeMap>(OUTCOMES_KEY, {});
  const setOutcome = useCallback(
    (assessor: Profile, learnerId: string, us: string, status: OutcomeStatus, note?: string) =>
      update((fresh) => ({
        ...fresh,
        [learnerId]: {
          ...fresh[learnerId],
          [us]: {
            status,
            ...(note?.trim() ? { note: note.trim() } : {}),
            byId: assessor.id,
            by: assessor.name,
            at: new Date().toISOString(),
          },
        },
      })),
    [update]
  );
  const clearOutcome = useCallback(
    (learnerId: string, us: string) =>
      update((fresh) => {
        const forLearner = { ...fresh[learnerId] };
        delete forLearner[us];
        return { ...fresh, [learnerId]: forLearner };
      }),
    [update]
  );
  return { outcomes, setOutcome, clearOutcome };
}

/** Read outcomes without subscribing (reports/certificates). */
export function loadOutcomes(): OutcomeMap {
  return read<OutcomeMap>(OUTCOMES_KEY, {});
}

/** Read a profile's Appendix C checklist without subscribing. */
export function loadChecklistTicks(profileId: string): Record<string, ChecklistTick> {
  return read<Record<string, ChecklistTick>>(courseScopedKey(`itss.checklist.${profileId}`), {});
}

/* ---------- Appendix C checklist (per profile) ---------- */

export type ChecklistTick = "yes" | "no";

const checklistKey = (profileId: string) => courseScopedKey(`itss.checklist.${profileId}`);

export function useChecklist(profileId: string) {
  const [ticks, setTicks] = useState<Record<string, ChecklistTick>>(() =>
    read<Record<string, ChecklistTick>>(checklistKey(profileId), {})
  );

  useEffect(() => {
    setTicks(read<Record<string, ChecklistTick>>(checklistKey(profileId), {}));
  }, [profileId]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === checklistKey(profileId)) {
        setTicks(read<Record<string, ChecklistTick>>(checklistKey(profileId), {}));
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [profileId]);

  const setTick = useCallback(
    (itemId: string, value: ChecklistTick | null) => {
      const fresh = read<Record<string, ChecklistTick>>(checklistKey(profileId), {});
      const next = { ...fresh };
      if (value === null) delete next[itemId];
      else next[itemId] = value;
      write(checklistKey(profileId), next);
      setTicks(next);
    },
    [profileId]
  );

  return { ticks, setTick };
}

/* ---------- Section D: required evidence & declaration (per profile) ---------- */

const sectionDKey = (profileId: string) => courseScopedKey(`itss.sectiond.${profileId}`);

export function useSectionD(profileId: string) {
  const [fields, setFields] = useState<Record<string, string>>(() =>
    read<Record<string, string>>(sectionDKey(profileId), {})
  );

  useEffect(() => {
    setFields(read<Record<string, string>>(sectionDKey(profileId), {}));
  }, [profileId]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === sectionDKey(profileId)) {
        setFields(read<Record<string, string>>(sectionDKey(profileId), {}));
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [profileId]);

  const setField = useCallback(
    (id: string, value: string | null) => {
      const fresh = read<Record<string, string>>(sectionDKey(profileId), {});
      const next = { ...fresh };
      if (value === null || value === "") delete next[id];
      else next[id] = value;
      write(sectionDKey(profileId), next);
      setFields(next);
    },
    [profileId]
  );

  return { fields, setField };
}

/* ---------- POE documents (stored separately per profile) ---------- */

const poeKey = (profileId: string) => courseScopedKey(`itss.poe.${profileId}`);

/* POE checklist items -> the unit standards they evidence, parsed from labels
   like "Business reports written at work (US 8252)". */
const POE_ITEM_UNITS: Record<string, string[]> = (() => {
  const map: Record<string, string[]> = {};
  for (const s of POE_SECTIONS) {
    for (const it of s.items) {
      const units = [...it.label.matchAll(/US\s+(\d{4,6})/g)].map((m) => m[1]);
      if (units.length) map[it.id] = units;
    }
  }
  return map;
})();

/** Unit standards evidenced by an uploaded POE doc key ("we-reports" or "we-reports__2"). */
export function poeDocUnits(docKey: string): string[] {
  const base = docKey.split("__")[0];
  const mapped = POE_ITEM_UNITS[base];
  if (mapped && mapped.length) return mapped;
  // legacy "<us>__file" keys named the unit standard directly
  return /^\d{4,6}$/.test(base) ? [base] : [];
}

/** Set an activity flag when real evidence lands so completion reflects the
 *  work without the learner needing a separate manual tick. Safe no-op when
 *  the flag is already set. */
function creditActivityEvidence(profileId: string, us: string, activity: UnitActivity) {
  const key = progressKey(profileId);
  const prev = readProgress(profileId);
  const unit: UnitProgress = prev.units[us] ?? { activities: {} };
  if (unit.activities[activity]) return;
  const next: ProgressState = {
    ...prev,
    units: { ...prev.units, [us]: { ...unit, activities: { ...unit.activities, [activity]: true } } },
  };
  write(key, next);
  // let same-tab useProgress hooks re-read the fresh state
  try {
    window.dispatchEvent(new StorageEvent("storage", { key }));
  } catch {
    /* synthetic StorageEvent unsupported — cross-tab listeners still fire */
  }
}

export function usePoe(profileId: string) {
  const [loadedProfileId, setLoadedProfileId] = useState(profileId);
  const [docs, setDocs] = useState<Record<string, PoeDoc>>(() =>
    read<Record<string, PoeDoc>>(poeKey(profileId), {})
  );

  useEffect(() => {
    setDocs(read<Record<string, PoeDoc>>(poeKey(profileId), {}));
    setLoadedProfileId(profileId);
  }, [profileId]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === poeKey(profileId)) {
        setDocs(read<Record<string, PoeDoc>>(poeKey(profileId), {}));
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [profileId]);

  const saveDoc = useCallback(
    (itemId: string, doc: PoeDoc): boolean => {
      const fresh = read<Record<string, PoeDoc>>(poeKey(profileId), {});
      const next = { ...fresh, [itemId]: doc };
      try {
        write(poeKey(profileId), next);
      } catch {
        return false; // storage quota exceeded
      }
      setDocs(next);
      // uploading evidence credits the unit's "POE Evidence" activity
      for (const us of poeDocUnits(itemId)) {
        creditActivityEvidence(profileId, us, "POE Evidence");
      }
      return true;
    },
    [profileId]
  );

  const removeDoc = useCallback(
    (itemId: string) => {
      const fresh = read<Record<string, PoeDoc>>(poeKey(profileId), {});
      const doomed = fresh[itemId];
      const next = { ...fresh };
      delete next[itemId];
      write(poeKey(profileId), next);
      setDocs(next);
      if (doomed?.path) void import("./lib/files").then((m) => m.deleteFile(doomed.path));
    },
    [profileId]
  );

  // A profile switch must never render the previous learner's documents.
  const visibleDocs = loadedProfileId === profileId ? docs : read<Record<string, PoeDoc>>(poeKey(profileId), {});
  return { docs: visibleDocs, saveDoc, removeDoc };
}

/* ---------- facilitator-uploaded lesson-plan slides (shared per unit standard) ---------- */

const planSlidesKey = (us: string) => `itss.planslides.${courseScopedUnit(us)}`;

export function usePlanSlides(us: string) {
  const [slides, setSlides] = useState<PoeDoc[]>(() => read<PoeDoc[]>(planSlidesKey(us), []));

  useEffect(() => {
    setSlides(read<PoeDoc[]>(planSlidesKey(us), []));
  }, [us]);

  const addSlide = useCallback(
    (doc: PoeDoc): boolean => {
      const next = [...read<PoeDoc[]>(planSlidesKey(us), []), doc];
      try {
        write(planSlidesKey(us), next);
      } catch {
        return false; // storage quota exceeded
      }
      setSlides(next);
      return true;
    },
    [us]
  );

  const removeSlide = useCallback(
    (index: number) => {
      const fresh = read<PoeDoc[]>(planSlidesKey(us), []);
      const doomed = fresh[index];
      const next = fresh.filter((_, i) => i !== index);
      write(planSlidesKey(us), next);
      setSlides(next);
      if (doomed?.path) void import("./lib/files").then((m) => m.deleteFile(doomed.path));
    },
    [us]
  );

  const replaceSlide = useCallback((index: number, doc: PoeDoc): boolean => {
    const fresh = read<PoeDoc[]>(planSlidesKey(us), []);
    if (!fresh[index]) return false;
    const next = fresh.map((current, i) => i === index ? doc : current);
    try { write(planSlidesKey(us), next); } catch { return false; }
    setSlides(next);
    return true;
  }, [us]);

  return { slides, addSlide, removeSlide, replaceSlide };
}

/** Course-wide fallback material: every facilitator upload across all unit
 *  standards, deduped by name+size. Units without their own uploads show
 *  these shared decks so common files (course overview, learner manual)
 *  don't have to be re-uploaded on each unit standard. */
export function readCourseWideSlides(exceptUs?: string): PoeDoc[] {
  const out: PoeDoc[] = [];
  const seen = new Set<string>();
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith("itss.planslides.")) continue;
      const scopedPrefix = `itss.planslides.${courseScopedUnit("")}`;
      if (courseScopedUnit("") ? !key.startsWith(scopedPrefix) : key.startsWith("itss.planslides.custom-")) continue;
      if (exceptUs && key === planSlidesKey(exceptUs)) continue;
      for (const doc of read<PoeDoc[]>(key, [])) {
        if (!doc || !doc.name) continue;
        const id = `${doc.name}|${doc.size}`;
        if (seen.has(id)) continue;
        seen.add(id);
        out.push(doc);
      }
    }
  } catch {
    /* storage unavailable — no fallback material */
  }
  return out.sort((a, b) => (a.uploadedAt ?? "").localeCompare(b.uploadedAt ?? ""));
}

/* ---------- staff replacements for built-in lesson decks (shared) ---------- */

const deckOverridesKey = (us: string) => `itss.deckoverrides.${courseScopedUnit(us)}`;

/** Staff-uploaded replacements for the app's built-in slide decks, keyed by
 *  the built-in deck's static URL. Shared with every account. */
export function useDeckOverrides(us: string) {
  const [overrides, setOverrides] = useState<Record<string, PoeDoc>>(() =>
    read<Record<string, PoeDoc>>(deckOverridesKey(us), {})
  );

  useEffect(() => {
    setOverrides(read<Record<string, PoeDoc>>(deckOverridesKey(us), {}));
  }, [us]);

  const setOverride = useCallback(
    (deckUrl: string, doc: PoeDoc): boolean => {
      const next = { ...read<Record<string, PoeDoc>>(deckOverridesKey(us), {}), [deckUrl]: doc };
      try {
        write(deckOverridesKey(us), next);
      } catch {
        return false; // storage quota exceeded
      }
      setOverrides(next);
      return true;
    },
    [us]
  );

  const clearOverride = useCallback(
    (deckUrl: string) => {
      const fresh = read<Record<string, PoeDoc>>(deckOverridesKey(us), {});
      const doomed = fresh[deckUrl];
      const next = { ...fresh };
      delete next[deckUrl];
      write(deckOverridesKey(us), next);
      setOverrides(next);
      if (doomed?.path) void import("./lib/files").then((m) => m.deleteFile(doomed.path));
    },
    [us]
  );

  return { overrides, setOverride, clearOverride };
}

/* ---------- staff-uploaded lesson figures (shared per unit standard) ---------- */

export interface LessonFigureImage {
  /** data-URL of the uploaded picture (local-only mode / not yet migrated) */
  image?: string;
  /** Supabase Storage path of the uploaded picture (cloud mode) */
  path?: string;
  uploadedAt: string;
}

const lessonFigsKey = (us: string) => `itss.lessonfigs.${courseScopedUnit(us)}`;

/** signed-URL cache so figure images resolve once per path per session */
const figUrlCache = new Map<string, { url: string; exp: number }>();
const FIG_URL_TTL_S = 7 * 24 * 3600; // signed URL lifetime
const FIG_URL_FRESH_MS = 6 * 24 * 3600 * 1000; // renew a day before expiry

async function signedFigUrl(path: string): Promise<string | null> {
  const hit = figUrlCache.get(path);
  if (hit && hit.exp > Date.now()) return hit.url;
  if (!supabase) return null;
  const { data, error } = await supabase.storage.from("files").createSignedUrl(path, FIG_URL_TTL_S);
  if (error || !data) return null;
  figUrlCache.set(path, { url: data.signedUrl, exp: Date.now() + FIG_URL_FRESH_MS });
  return data.signedUrl;
}

/** Upload a figure data-URL to Supabase Storage; returns the storage path. */
async function uploadFigure(us: string, id: string, dataUrl: string): Promise<string> {
  if (!supabase) throw new Error("cloud sync not configured");
  const blob = await (await fetch(dataUrl)).blob();
  const ext = blob.type === "image/png" ? "png" : "jpg";
  // Object names start with the figure id so a lost map entry can be rebuilt
  // from the folder listing (see lookupFigureInStorage).
  const path = `${tenantFilePrefix(lessonFigureFolder(courseScopedUnit(us)))}/${safeFigureId(id)}-${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from("files")
    .upload(path, blob, { upsert: true, contentType: blob.type || "image/jpeg" });
  if (error) throw error;
  return path;
}

export type LessonFigureIssue =
  /** the slide names a figure that is in neither the figure map nor Storage */
  | "missing"
  /** the figure map points at a picture that no longer exists or cannot be read */
  | "unreadable"
  /** Storage could not be reached to check */
  | "unavailable";

export interface LessonFigureOptions {
  /** figure ids the current slide cannot render without; lost map entries are rebuilt from Storage */
  recoverIds?: readonly string[];
  /** write rebuilt entries back into the shared figure map (lesson editors only) */
  persistRepairs?: boolean;
}

type FigureLookup = { status: "found"; figure: LessonFigureImage & { path: string } } | { status: "missing" } | { status: "unavailable" };

const hasFigureSource = (figure?: LessonFigureImage): boolean => Boolean(figure?.path || figure?.image);

/** Folder listings used to rebuild lost figure-map entries: one request per unit per session. */
const figFolderCache = new Map<string, { listing: Promise<StoredFigureFile[] | null>; at: number }>();
/** A "fresh" listing younger than this is reused, so several broken pictures on one slide share one request. */
const FIG_LISTING_FRESH_MS = 5000;
const FIGURE_RETRY_MS = 15000;

async function listFigureFiles(us: string, fresh: boolean): Promise<StoredFigureFile[] | null> {
  if (!supabase) return null;
  const folder = tenantFilePrefix(lessonFigureFolder(courseScopedUnit(us)));
  let cached = figFolderCache.get(folder);
  if (cached && fresh && Date.now() - cached.at > FIG_LISTING_FRESH_MS) {
    figFolderCache.delete(folder);
    cached = undefined;
  }
  if (!cached) {
    const listing = supabase.storage
      .from("files")
      .list(folder, { limit: 1000, sortBy: { column: "created_at", order: "desc" } })
      .then(({ data, error }) => (error ? null : data ?? []))
      .catch(() => null);
    cached = { listing, at: Date.now() };
    figFolderCache.set(folder, cached);
    // a failed listing must not poison later attempts
    void listing.then((files) => {
      if (files === null && figFolderCache.get(folder)?.listing === listing) figFolderCache.delete(folder);
    });
  }
  return cached.listing;
}

/** Find the Storage object a slide's figure id refers to when the figure map cannot. */
async function lookupFigureInStorage(us: string, id: string, fresh: boolean): Promise<FigureLookup> {
  const files = await listFigureFiles(us, fresh);
  if (!files) return { status: "unavailable" };
  const match = matchFigureFile(id, files);
  if (!match) return { status: "missing" };
  return {
    status: "found",
    figure: {
      path: `${tenantFilePrefix(lessonFigureFolder(courseScopedUnit(us)))}/${match.name}`,
      uploadedAt: match.created_at ?? new Date().toISOString(),
    },
  };
}

export function useLessonFigures(us: string, priorityIds: readonly string[], options: LessonFigureOptions = {}) {
  const { recoverIds = [], persistRepairs = false } = options;
  const [figures, setFigures] = useState<Record<string, LessonFigureImage>>(() =>
    read<Record<string, LessonFigureImage>>(lessonFigsKey(us), {})
  );
  /** figure id -> resolved signed URL for path-based entries */
  const [figUrls, setFigUrls] = useState<Record<string, string>>({});
  /** entries rebuilt from Storage for this session only (not written to the shared map) */
  const [repaired, setRepaired] = useState<Record<string, LessonFigureImage>>({});
  const [issues, setIssues] = useState<Record<string, LessonFigureIssue>>({});
  /** lookups already made this session, so a picture that is truly gone is checked once */
  const lookedUp = useRef(new Set<string>());
  const [retry, setRetry] = useState(0);
  const unitRef = useRef(us);
  unitRef.current = us;
  const repairedRef = useRef(repaired);
  repairedRef.current = repaired;

  useEffect(() => {
    setFigures(read<Record<string, LessonFigureImage>>(lessonFigsKey(us), {}));
    setRepaired({});
    setIssues({});
    lookedUp.current = new Set();
  }, [us]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === lessonFigsKey(us)) {
        setFigures(read<Record<string, LessonFigureImage>>(lessonFigsKey(us), {}));
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [us]);

  // coming back online re-checks pictures that could not be resolved
  useEffect(() => {
    const onOnline = () => {
      lookedUp.current = new Set();
      setIssues({});
      setRetry((n) => n + 1);
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  const setIssue = useCallback((id: string, issue: LessonFigureIssue | null) => {
    setIssues((current) => {
      if (issue === null) {
        if (!(id in current)) return current;
        const { [id]: _cleared, ...rest } = current;
        return rest;
      }
      return current[id] === issue ? current : { ...current, [id]: issue };
    });
  }, []);

  /** A figure just saved or removed no longer needs a session repair or an issue. */
  const forgetRepair = useCallback(
    (id: string) => {
      lookedUp.current.delete(id);
      setRepaired((entries) => {
        if (!(id in entries)) return entries;
        const { [id]: _dropped, ...rest } = entries;
        return rest;
      });
      setIssue(id, null);
    },
    [setIssue]
  );

  /** Rebuild a figure the map cannot resolve from the unit's Storage folder. */
  const repair = useCallback(
    async (id: string, fallback: LessonFigureIssue, fresh = false): Promise<string | null> => {
      const found = await lookupFigureInStorage(us, id, fresh);
      // the learner has moved to another unit while Storage was answering
      if (unitRef.current !== us) return null;
      if (found.status !== "found") {
        setIssue(id, found.status === "missing" ? fallback : "unavailable");
        return null;
      }
      const current = read<Record<string, LessonFigureImage>>(lessonFigsKey(us), {});
      const known = current[id]?.path ?? repairedRef.current[id]?.path;
      if (known === found.figure.path) {
        // the map already points at this object, so it genuinely cannot be read
        setIssue(id, fallback);
        return null;
      }
      const url = await signedFigUrl(found.figure.path);
      if (unitRef.current !== us) return null;
      if (!url) {
        setIssue(id, "unavailable");
        return null;
      }
      let persisted = false;
      if (persistRepairs) {
        try {
          const next = { ...current, [id]: found.figure };
          write(lessonFigsKey(us), next);
          setFigures(next);
          persisted = true;
        } catch {
          /* browser storage full: keep the repair for this session only */
        }
      }
      if (!persisted) setRepaired((entries) => ({ ...entries, [id]: found.figure }));
      setFigUrls((urls) => ({ ...urls, [id]: url }));
      setIssue(id, null);
      return url;
    },
    [us, persistRepairs, setIssue]
  );

  // the shared map wins over a session repair unless its entry has no source at all
  const entries = useMemo(() => {
    const out: Record<string, LessonFigureImage> = { ...repaired };
    for (const [id, figure] of Object.entries(figures)) {
      if (hasFigureSource(figure) || !hasFigureSource(out[id])) out[id] = figure;
    }
    return out;
  }, [figures, repaired]);

  // resolve signed URLs for cloud-stored figures
  useEffect(() => {
    let alive = true;
    const need = Object.entries(entries).filter(([, f]) => f.path && !f.image);
    if (!need.length) return;
    const priority = new Set(priorityIds);
    const prioritized = need.filter(([id]) => priority.has(id));
    const remaining = need.filter(([id]) => !priority.has(id));
    void (async () => {
      const resolveGroup = async (group: [string, LessonFigureImage][]) => {
        await Promise.all(group.map(async ([id, figure]) => {
          const url = await signedFigUrl(figure.path!);
          if (!alive) return;
          if (url) {
            setFigUrls((urls) => (urls[id] === url ? urls : { ...urls, [id]: url }));
            setIssue(id, null);
            return;
          }
          // The stored path no longer resolves; another device may have
          // re-uploaded the picture under a new object name.
          const attempt = `${id}:${figure.path}`;
          if (lookedUp.current.has(attempt)) return;
          lookedUp.current.add(attempt);
          await repair(id, "unreadable", true);
        }));
      };
      await resolveGroup(prioritized);
      if (alive) await resolveGroup(remaining);
    })();
    return () => {
      alive = false;
    };
  }, [entries, priorityIds, repair, setIssue, retry]);

  // rebuild map entries the slide references but the figure map has lost
  const recoverKey = recoverIds.join("\n");
  useEffect(() => {
    const lost = recoverKey
      .split("\n")
      .filter((id) => id && !hasFigureSource(entries[id]) && !lookedUp.current.has(id));
    if (!lost.length) return;
    for (const id of lost) lookedUp.current.add(id);
    if (!supabase) {
      // local-only mode has no second copy to recover from
      for (const id of lost) setIssue(id, "missing");
      return;
    }
    void Promise.all(lost.map((id) => repair(id, "missing", true)));
  }, [recoverKey, entries, repair, setIssue, retry]);

  useEffect(() => {
    const retryable = recoverKey.split("\n").filter((id) => id && issues[id]);
    if (!supabase || !retryable.length) return;
    const timer = window.setTimeout(() => {
      for (const id of retryable) {
        for (const token of lookedUp.current) {
          if (token === id || token.startsWith(`${id}:`)) lookedUp.current.delete(token);
        }
      }
      setRetry((current) => current + 1);
    }, FIGURE_RETRY_MS);
    return () => window.clearTimeout(timer);
  }, [recoverKey, issues, retry]);

  /** figures with `image` always usable as an <img> src (data-URL or signed URL) */
  const merged = useMemo(() => {
    const out: Record<string, LessonFigureImage> = {};
    for (const [id, f] of Object.entries(entries)) {
      out[id] = f.image ? f : { ...f, image: figUrls[id] };
    }
    return out;
  }, [entries, figUrls]);

  const setFigure = useCallback(
    async (id: string, image: string): Promise<boolean> => {
      const fresh = read<Record<string, LessonFigureImage>>(lessonFigsKey(us), {});
      const uploadedAt = new Date().toISOString();
      if (supabase) {
        try {
          const path = await uploadFigure(us, id, image);
          const next: Record<string, LessonFigureImage> = { ...fresh, [id]: { path, uploadedAt } };
          // migrate any legacy inline data-URL figures of this unit to storage,
          // shrinking localStorage/shared-state far below the browser quota
          for (const [fid, f] of Object.entries(next)) {
            if (fid === id || !f.image || !f.image.startsWith("data:")) continue;
            try {
              const migrated = await uploadFigure(us, fid, f.image);
              next[fid] = { path: migrated, uploadedAt: f.uploadedAt };
            } catch {
              break; // keep remaining inline images; retry on a later upload
            }
          }
          write(lessonFigsKey(us), next);
          const oldPath = fresh[id]?.path;
          if (oldPath && oldPath !== path) {
            void supabase.storage.from("files").remove([oldPath]).catch(() => {});
          }
          // Keep a usable bitmap during the render between storing the path
          // and resolving its signed URL. Without this, rich-text hydration
          // temporarily emits an img with no src (a dark empty rectangle).
          setFigUrls((urls) => ({ ...urls, [id]: image }));
          setFigures(next);
          forgetRepair(id);
          return true;
        } catch (error) {
          const detail = error && typeof error === "object" && "message" in error ? String(error.message) : "Unknown storage error";
          throw new Error(`The picture could not be saved: ${detail}`);
        }
      }
      // local-only mode: keep the picture inline in localStorage
      const next = { ...fresh, [id]: { image, uploadedAt } };
      try {
        write(lessonFigsKey(us), next);
      } catch {
        throw new Error("The picture could not be saved because browser storage is full. Remove unused local files and try again.");
      }
      setFigures(next);
      forgetRepair(id);
      return true;
    },
    [us, forgetRepair]
  );

  const removeFigure = useCallback(
    (id: string) => {
      const fresh = read<Record<string, LessonFigureImage>>(lessonFigsKey(us), {});
      const doomed = fresh[id]?.path ?? repaired[id]?.path;
      if (doomed && supabase) {
        void supabase.storage.from("files").remove([doomed]).catch(() => {});
      }
      const next = { ...fresh };
      delete next[id];
      write(lessonFigsKey(us), next);
      setFigUrls((urls) => {
        if (!(id in urls)) return urls;
        const updated = { ...urls };
        delete updated[id];
        return updated;
      });
      setFigures(next);
      forgetRepair(id);
    },
    [us, repaired, forgetRepair]
  );

  /** Re-sign a figure whose picture failed to load; falls back to rebuilding it from Storage. */
  const refreshFigureUrl = useCallback(async (id: string): Promise<string | null> => {
    const path = entries[id]?.path;
    if (path) {
      figUrlCache.delete(path);
      const url = await signedFigUrl(path);
      if (url) {
        setFigUrls((urls) => ({ ...urls, [id]: url }));
        return url;
      }
    }
    return repair(id, path ? "unreadable" : "missing", true);
  }, [entries, repair]);

  return { figures: merged, setFigure, removeFigure, refreshFigureUrl, issues };
}

/* ---------- class memories photo wall (shared with everyone) ---------- */

export interface MemoryPhoto {
  id: string;
  /** Supabase Storage path (cloud mode) */
  path?: string;
  /** inline data-URL (local-only mode) */
  image?: string;
  /** uploader display name */
  by: string;
  /** uploader profile id — owners may remove their own photos */
  byId: string;
  uploadedAt: string;
}

const MEMORIES_KEY = courseScopedKey("itss.memories.shared");
const MEMORY_FOLDER = `${TENANT_ID}/shared/memories/${courseScopedUnit("photos")}`;
const MEMORIES_FOLDERS = courseScopedUnit("photos") === "photos" ? [`${TENANT_ID}/shared/memories`, ...(TENANT_ID === "investec" ? ["shared/memories"] : [])] : [MEMORY_FOLDER];

/** Rebuild entries whose shared list was lost while the image is still in Storage. */
async function recoverMemoryFiles(known: MemoryPhoto[]): Promise<MemoryPhoto[]> {
  if (!supabase) return known;
  const knownPaths = new Set(known.map(photo => photo.path).filter(Boolean));
  const knownIds = new Set(known.map(photo => photo.id));
  const recovered: MemoryPhoto[] = [];
  let recoveryFailed = false;
  for (const folder of MEMORIES_FOLDERS) for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.storage.from("files").list(folder, {
      limit: 1000, offset, sortBy: { column: "name", order: "asc" },
    }).catch(() => ({ data: null, error: true }));
    if (error) {
      recoveryFailed = true;
      break; // Other gallery folders may still be accessible.
    }
    if (!data) break;
    for (const file of data) {
      if (!/\.(?:jpe?g|png|webp|gif|avif)$/i.test(file.name)) continue;
      const path = `${folder}/${file.name}`;
      const id = file.name.replace(/\.[^.]+$/, "");
      if (knownPaths.has(path) || knownIds.has(id)) continue;
      knownPaths.add(path);
      knownIds.add(id);
      recovered.push({
        id, path,
        by: "Class memory", byId: "", uploadedAt: file.created_at ?? new Date().toISOString(),
      });
    }
    if (data.length < 1000) break;
  }
  const photos = known.concat(recovered);
  if (recoveryFailed && !photos.length) throw new Error("Gallery photos could not be loaded. Please retry.");
  return photos;
}

/** Fetch the freshest shared photo list from the cloud (null when offline/local). */
async function pullMemories(strict = false): Promise<MemoryPhoto[] | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from("shared_state")
      .select("value")
      .eq("tenant_id", TENANT_ID)
      .eq("key", MEMORIES_KEY)
      .maybeSingle();
    if (error) throw error;
    const parsed: unknown = data?.value ? JSON.parse(data.value) : [];
    const cloud = Array.isArray(parsed) ? parsed.filter((photo): photo is MemoryPhoto =>
      !!photo && typeof photo.id === "string" && typeof photo.uploadedAt === "string"
      && (typeof photo.path === "string" || typeof photo.image === "string")) : [];
    // A missing cloud row must not erase an older browser-only gallery.
    const local = !data ? read<MemoryPhoto[]>(MEMORIES_KEY, []).filter(photo => !!photo?.image) : [];
    const merged = [...cloud, ...local.filter(photo => !cloud.some(item => item.id === photo.id))];
    return await recoverMemoryFiles(merged);
  } catch (error) {
    if (strict) {
      // Reading the shared index can fail independently of Storage. Recover
      // visible files without writing a replacement index back to the cloud.
      const recovered = await recoverMemoryFiles([]);
      if (recovered.length) return recovered;
      throw error;
    }
    return null; // offline — caller falls back to the local copy
  }
}

export function useMemories() {
  const [photos, setPhotos] = useState<MemoryPhoto[]>(() => read<MemoryPhoto[]>(MEMORIES_KEY, []));
  const [loading, setLoading] = useState(cloudEnabled);
  const [loadError, setLoadError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const refreshPhotos = useCallback(() => setRefresh(value => value + 1), []);
  /** photo id -> resolved signed URL for cloud-stored photos */
  const [urls, setUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === MEMORIES_KEY) setPhotos(read<MemoryPhoto[]>(MEMORIES_KEY, []));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // freshen from the cloud on mount so classmates' photos appear without a re-login
  useEffect(() => {
    let alive = true;
    setLoading(cloudEnabled); setLoadError("");
    void (async () => {
      try {
        const cloud = await pullMemories(true);
        if (alive && cloud) {
          writeFromCloud(MEMORIES_KEY, JSON.stringify(cloud));
          setPhotos(cloud);
        }
      } catch {
        if (alive) setLoadError("Gallery photos could not be loaded. Check your connection and retry.");
      } finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [refresh]);

  // resolve signed URLs for cloud-stored photos
  useEffect(() => {
    let alive = true;
    const need = photos.filter((p) => p.path && !p.image);
    if (!need.length) return;
    void (async () => {
      const got: Record<string, string> = {};
      await Promise.all(
        need.map(async (p) => {
          const u = await signedFigUrl(p.path!);
          if (u) got[p.id] = u;
        })
      );
      if (alive && Object.keys(got).length) setUrls((x) => ({ ...x, ...got }));
    })();
    return () => {
      alive = false;
    };
  }, [photos]);

  const retryPhoto = useCallback(async (photo: MemoryPhoto) => {
    if (!photo.path) return;
    figUrlCache.delete(photo.path);
    setUrls(current => { const next = { ...current }; delete next[photo.id]; return next; });
    const url = await signedFigUrl(photo.path);
    if (url) setUrls(current => ({ ...current, [photo.id]: url }));
  }, []);

  const markPhotoMissing = useCallback((id: string) => {
    setUrls(current => { const next = { ...current }; delete next[id]; return next; });
  }, []);

  /** Add downscaled JPEG data-URLs; returns how many photos were saved. */
  const addPhotos = useCallback(async (who: Pick<Profile, "id" | "name">, images: string[]): Promise<number> => {
    // start from the freshest shared list so other devices' photos are kept
    const base = (await pullMemories()) ?? read<MemoryPhoto[]>(MEMORIES_KEY, []);
    const added: MemoryPhoto[] = [];
    for (const image of images) {
      const id = newId();
      const uploadedAt = new Date().toISOString();
      if (supabase) {
        try {
          const blob = await (await fetch(image)).blob();
          const ext = blob.type === "image/png" ? "png" : "jpg";
          const path = `${courseScopedUnit("photos") === "photos" ? `${TENANT_ID}/shared/memories` : MEMORY_FOLDER}/${id}.${ext}`;
          const { error } = await supabase.storage
            .from("files")
            .upload(path, blob, { upsert: true, contentType: blob.type || "image/jpeg" });
          if (error) throw error;
          added.push({ id, path, by: who.name, byId: who.id, uploadedAt });
        } catch {
          // skip this photo (offline / permissions) — count reflects successes
        }
        continue;
      }
      added.push({ id, image, by: who.name, byId: who.id, uploadedAt });
    }
    if (added.length) {
      const next = [...base, ...added];
      try {
        write(MEMORIES_KEY, next);
      } catch {
        return 0; // local-only quota exceeded
      }
      setPhotos(next);
      void flushKey(MEMORIES_KEY);
    }
    return added.length;
  }, []);

  const removePhoto = useCallback(async (id: string) => {
    const base = (await pullMemories()) ?? read<MemoryPhoto[]>(MEMORIES_KEY, []);
    const doomed = base.find((p) => p.id === id);
    if (doomed?.path && supabase) {
      const { error } = await supabase.storage.from("files").remove([doomed.path]);
      if (error) throw new Error(`The photo could not be removed from storage: ${error.message}`);
    }
    const next = base.filter((p) => p.id !== id);
    write(MEMORIES_KEY, next);
    setPhotos(next);
    void flushKey(MEMORIES_KEY);
  }, []);

  return { photos, urls, loading, loadError, refreshPhotos, addPhotos, removePhoto, retryPhoto, markPhotoMissing };
}

/* ---------- student onboarding packs (admin/facilitator uploads) ---------- */

/** A single file inside an onboarding pack. */
export interface OnboardingFile {
  id: string;
  name: string;
  /** Original location within the pack, independent of the cloud object path. */
  relativePath?: string;
  /** Original file modification time; older uploads use uploadedAt. */
  modifiedAt?: string;
  /** MIME type reported by the browser at upload time */
  type: string;
  size: number;
  /** data-URL of the file (local-only mode) */
  data?: string;
  /** Supabase Storage path (cloud mode) */
  path?: string;
  uploadedAt: string;
  by: string;
  byId: string;
}

/** A named folder of onboarding material shared with the whole cohort. */
export interface OnboardingPack {
  id: string;
  name: string;
  saqaId?: string;
  description?: string;
  bannerTitle?: string;
  bannerImage?: string;
  /** Distinguishes new custom uploads from the three retired text-bearing images. */
  bannerImageVersion?: number;
  createdAt: string;
  by: string;
  byId: string;
  /** Learner packs are public to the cohort; staff packs are hidden from learners. */
  audience?: "learners" | "staff";
  files: OnboardingFile[];
}

/** Fetch the freshest shared pack list from the cloud (null when offline/local). */
async function pullOnboarding(): Promise<OnboardingPack[] | null> {
  if (!supabase) return null;
  try {
    const { data } = await supabase
      .from("shared_state")
      .select("value")
      .eq("tenant_id", TENANT_ID)
      .eq("key", ONBOARDING_KEY)
      .maybeSingle();
    if (data?.value) {
      const list = JSON.parse(data.value) as OnboardingPack[];
      return Array.isArray(list) ? list.map((p) => ({ ...p, files: p.files ?? [] })) : [];
    }
    return [];
  } catch {
    return null; // offline — caller falls back to the local copy
  }
}

const readPacks = () =>
  read<OnboardingPack[]>(ONBOARDING_KEY, []).map((p) => ({ ...p, files: p.files ?? [] }));

export function useOnboardingPacks() {
  const [packs, setPacks] = useState<OnboardingPack[]>(readPacks);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === ONBOARDING_KEY) {
        void loadOnboardingPacks(readPacks()).then(setPacks);
      }
    };
    const onIndexedDb = () => {
      void loadOnboardingPacks(readPacks()).then(setPacks);
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("onboarding-packs-updated", onIndexedDb);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("onboarding-packs-updated", onIndexedDb);
    };
  }, []);

  // Load the quota-safe local copy, then freshen from the cloud so packs
  // uploaded elsewhere appear immediately.
  useEffect(() => {
    void (async () => {
      const local = await loadOnboardingPacks(readPacks());
      setPacks(local);
      const cloud = await pullOnboarding();
      if (cloud) {
        await persistOnboardingPacks(cloud);
        setPacks(cloud);
      }
    })();
  }, []);

  /** Merge a change into the freshest shared list so concurrent edits survive. */
  const commit = useCallback(async (mutate: (fresh: OnboardingPack[]) => OnboardingPack[]) => {
    const base = (await pullOnboarding()) ?? (await loadOnboardingPacksForUpdate(readPacks()));
    const next = mutate(base);
    let localError: unknown;
    try {
      await persistOnboardingPacks(next);
    } catch (error) {
      localError = error;
    }
    setPacks(next);
    if (supabase) {
      await flushValue(ONBOARDING_KEY, JSON.stringify(next), true);
    } else if (localError) {
      throw new Error("This browser could not store the onboarding pack. Check that browser storage is enabled and try again.");
    }
    return next;
  }, []);

  const createPack = useCallback(
    async (
      who: Pick<Profile, "id" | "name">,
      name: string,
      description?: string,
      audience: "learners" | "staff" = "learners",
      files: OnboardingFile[] = [],
      banner: Pick<OnboardingPack, "saqaId" | "bannerTitle" | "bannerImage" | "bannerImageVersion"> = {}
    ) => {
      const pack: OnboardingPack = {
        id: newId(),
        name: name.trim() || "Untitled pack",
        description: description?.trim() || undefined,
        createdAt: new Date().toISOString(),
        by: who.name,
        byId: who.id,
        audience,
        files,
        ...banner,
      };
      await commit((fresh) => [pack, ...fresh]);
      return pack;
    },
    [commit]
  );

  const renamePack = useCallback(
    (packId: string, name: string, description?: string, audience?: "learners" | "staff", banner: Pick<OnboardingPack, "saqaId" | "bannerTitle" | "bannerImage" | "bannerImageVersion"> = {}) =>
      commit((fresh) =>
        fresh.map((p) =>
          p.id === packId
            ? {
                ...p,
                name: name.trim() || p.name,
                description: description?.trim() || undefined,
                audience: audience ?? p.audience ?? "learners",
                ...banner,
              }
            : p
        )
      ),
    [commit]
  );

  const removePack = useCallback(
    async (packId: string) => {
      const doomed = (await loadOnboardingPacks(readPacks())).find((p) => p.id === packId);
      const paths = (doomed?.files ?? []).map((f) => f.path).filter((p): p is string => !!p);
      if (paths.length && supabase) {
        void supabase.storage.from("files").remove(paths).catch(() => {});
      }
      await commit((fresh) => fresh.filter((p) => p.id !== packId));
    },
    [commit]
  );

  /** Attach already-uploaded files to a pack. */
  const addFiles = useCallback(
    (packId: string, files: OnboardingFile[]) =>
      commit((fresh) =>
        fresh.map((p) => (p.id === packId ? { ...p, files: [...(p.files ?? []), ...files] } : p))
      ),
    [commit]
  );

  const removeFile = useCallback(
    async (packId: string, fileId: string) => {
      const doomed = (await loadOnboardingPacks(readPacks()))
        .find((p) => p.id === packId)
        ?.files.find((f) => f.id === fileId);
      if (doomed?.path && supabase) {
        void supabase.storage.from("files").remove([doomed.path]).catch(() => {});
      }
      await commit((fresh) =>
        fresh.map((p) =>
          p.id === packId ? { ...p, files: p.files.filter((f) => f.id !== fileId) } : p
        )
      );
    },
    [commit]
  );

  /** Apply a folder/file change to fresh metadata in a single saved update. */
  const updateFiles = useCallback(
    async (packId: string, mutate: (files: OnboardingFile[]) => OnboardingFile[]) => {
      let previousPaths: string[] = [];
      const next = await commit(fresh => {
        if (!fresh.some(pack => pack.id === packId)) throw new Error("This pack is no longer available.");
        previousPaths = fresh.find(pack => pack.id === packId)!.files.map(file => file.path).filter((path): path is string => !!path);
        return fresh.map(pack => pack.id === packId ? { ...pack, files: mutate(pack.files) } : pack);
      });
      // Remove unused objects only after the metadata has saved successfully.
      const referenced = new Set(next.flatMap(pack => pack.files.map(file => file.path)));
      const obsolete = previousPaths.filter(path => !referenced.has(path));
      if (obsolete.length && supabase) {
        void supabase.storage.from("files").remove(obsolete).catch(() => {});
      }
      return next;
    },
    [commit]
  );

  return { packs, createPack, renamePack, removePack, addFiles, removeFile, updateFiles };
}

/* ---------- super-user lesson edits (per unit, saved locally) ---------- */

export interface LessonEdits {
  activityOverrides?: import("./lib/activityOverrides").ActivityOverrides;
  /** Deleted slides retain their source indices so other slides' edits and learner answers stay attached. */
  deletedSections?: number[];
  /** Added figure ids whose slide index changed after splitting a slide. */
  figureSections?: Record<string, number>;
  /** External video links displayed on their lesson section. */
  videos?: Record<number, string[]>;
  /** Custom display titles keyed by canonical video id. */
  videoTitles?: Record<string, string>;
  /** Transcript-grounded, reviewed five-question assessments keyed by canonical video id. */
  videoQuizzes?: Record<string, import("./lib/videoLearning").VideoQuiz>;
  /** AI-generated quiz questions keyed by lesson section index. */
  generatedQuizzes?: Record<number, import("./types").QuizQuestion[]>;
  /** section index -> retries allowed after the first check; null means unlimited */
  quizRetries?: Record<number, number | null>;
  /** unit-wide retry setting applied to every slide quiz; null means unlimited */
  quizRetriesAll?: number | null;
  /** section index -> replacement heading */
  headings?: Record<number, string>;
  /** `${sectionIdx}:${paraIdx}` -> replacement paragraph text */
  paragraphs?: Record<string, string>;
  /** `${sectionIdx}:${bulletIdx}` -> replacement bullet text */
  bullets?: Record<string, string>;
  /** `${sectionIdx}:${cardIdx}:t` (title) / `:d` (text) -> replacement card content */
  cards?: Record<string, string>;
  /** `${sectionIdx}:${exIdx}:t` (title) / `${sectionIdx}:${exIdx}:${lineIdx}` -> example content */
  examples?: Record<string, string>;
  /** `${sectionIdx}:h:${colIdx}` (header) / `${sectionIdx}:${rowIdx}:${colIdx}` -> table cell */
  tableCells?: Record<string, string>;
  activityText?: Record<string, string>;
  /** section index -> full replacement body (pasted text formatted into
   *  paragraphs + numbered points; supersedes the indexed paragraph/bullet edits) */
  sectionBody?: Record<number, { paragraphs: string[]; bullets?: string[]; richHtml?: string }>;
  /** figure id -> replacement caption */
  captions?: Record<string, string>;
  /** section index -> ordered list of figure ids (unknown ids preserved after) */
  figureOrder?: Record<number, string[]>;
  /** figure id -> scale multiplier, 0.5..1.4 */
  figureScale?: Record<string, number>;
  /** figure id -> vertical crop position 0..100 (percent, 50 = centre) */
  figureOffsetY?: Record<string, number>;
  /** full replacement lesson plan edited inline on the Lesson plan tab */
  lessonPlan?: import("./types").LessonPlan;
  /** full replacement logbook structure edited inline on the Logbook tab */
  logbook?: import("./types").LogbookSpec;
}

const lessonEditsKey = (us: string) => `itss.lessonedits.${courseScopedUnit(us)}`;

export function useLessonEdits(us: string, temporary = false) {
  const key = lessonEditsKey(us);
  const [edits, setEditsState] = useState<LessonEdits>(() => cachedLessonEdits<LessonEdits>(key, {}));

  useEffect(() => {
    if (temporary) { setEditsState({}); return; }
    let active = true;
    setEditsState(cachedLessonEdits<LessonEdits>(key, {}));
    void loadLessonEdits<LessonEdits>(key, {}).then(loaded => {
      if (active) setEditsState(cachedLessonEdits<LessonEdits>(key, loaded));
    }).catch(() => { /* retain offline material */ });
    return () => { active = false; };
  }, [key, temporary]);

  useEffect(() => {
    if (temporary) return;
    const unsubscribe = subscribeLessonEdits(key, value => {
      try { setEditsState(JSON.parse(value) as LessonEdits); } catch { /* retain valid state */ }
    });
    const stopWatching = watchLessonEdits(key);
    return () => { unsubscribe(); stopWatching(); };
  }, [key, temporary]);

  const apply = useCallback(
    (mutate: (draft: LessonEdits) => LessonEdits) => {
      if (temporary) {
        setEditsState(current => mutate({ ...current }));
        return;
      }
      setEditsState(current => {
        const next = mutate({ ...current });
        queueLessonEdits(key, next);
        return next;
      });
    },
    [key, temporary]
  );

  const setHeading = useCallback(
    (sIdx: number, text: string) =>
      apply((d) => {
        const headings = { ...(d.headings ?? {}) };
        if (text.trim()) headings[sIdx] = text; else delete headings[sIdx];
        return { ...d, headings };
      }),
    [apply]
  );
  const deleteSection = useCallback(async (sIdx: number) => {
    const remove = (current: LessonEdits): LessonEdits => ({
      ...current, deletedSections: Array.from(new Set([...(current.deletedSections ?? []), sIdx])),
    });
    if (temporary) { setEditsState(remove); return; }
    const previous = cachedLessonEdits(key, edits);
    try {
      await flushLessonEdits(key, remove(previous));
    } catch (error) {
      receiveLessonEdits(key, JSON.stringify({ ...cachedLessonEdits(key, previous), deletedSections: previous.deletedSections }));
      throw error;
    }
  }, [key, temporary, edits]);
  const setGeneratedQuiz = useCallback((sIdx: number, questions: import("./types").QuizQuestion[]) =>
    apply((d) => ({ ...d, generatedQuizzes: { ...(d.generatedQuizzes ?? {}), [sIdx]: questions } })), [apply]);
  const setQuizRetries = useCallback((sIdx: number, retries: number | null) =>
    apply((d) => ({ ...d, quizRetries: { ...(d.quizRetries ?? {}), [sIdx]: retries } })), [apply]);
  const setAllQuizRetries = useCallback((retries: number | null) =>
    apply((d) => ({ ...d, quizRetriesAll: retries })), [apply]);
  const updateGeneratedQuizQuestion = useCallback((sIdx: number, qIdx: number, question: import("./types").QuizQuestion) =>
    apply((d) => {
      const current = (d.generatedQuizzes?.[sIdx] ?? []).slice();
      if (!current[qIdx]) return d;
      current[qIdx] = question;
      return { ...d, generatedQuizzes: { ...(d.generatedQuizzes ?? {}), [sIdx]: current } };
    }), [apply]);
  const removeGeneratedQuizQuestion = useCallback((sIdx: number, qIdx: number) =>
    apply((d) => {
      const current = (d.generatedQuizzes?.[sIdx] ?? []).filter((_, i) => i !== qIdx);
      return { ...d, generatedQuizzes: { ...(d.generatedQuizzes ?? {}), [sIdx]: current } };
    }), [apply]);
  const deleteGeneratedQuiz = useCallback((sIdx: number) =>
    apply((d) => {
      const generatedQuizzes = { ...(d.generatedQuizzes ?? {}) };
      delete generatedQuizzes[sIdx];
      return { ...d, generatedQuizzes };
    }), [apply]);

  const setParagraph = useCallback(
    (sIdx: number, pIdx: number, text: string) =>
      apply((d) => {
        const paragraphs = { ...(d.paragraphs ?? {}) };
        const key = `${sIdx}:${pIdx}`;
        if (text.trim()) paragraphs[key] = text; else delete paragraphs[key];
        return { ...d, paragraphs };
      }),
    [apply]
  );

  const setCaption = useCallback(
    (figId: string, text: string) =>
      apply((d) => {
        const captions = { ...(d.captions ?? {}) };
        if (text.trim()) captions[figId] = text; else delete captions[figId];
        return { ...d, captions };
      }),
    [apply]
  );

  /** generic keyed-text setter for bullets / cards / examples / table cells */
  const setKeyed = useCallback(
    (field: "bullets" | "cards" | "examples" | "tableCells" | "activityText", key: string, text: string) =>
      apply((d) => {
        const map = { ...(d[field] ?? {}) };
        if (text.trim()) map[key] = text; else delete map[key];
        return { ...d, [field]: map };
      }),
    [apply]
  );

  /** Replace a section's whole body (pasted paragraphs + points). Passing null reverts to the original. */
  const setSectionBody = useCallback(
    (sIdx: number, body: { paragraphs: string[]; bullets?: string[]; richHtml?: string } | null) =>
      apply((d) => {
        const sectionBody = { ...(d.sectionBody ?? {}) };
        if (body) sectionBody[sIdx] = body;
        else delete sectionBody[sIdx];
        // indexed edits referred to the replaced text — scrub them for this section
        const scrub = (map?: Record<string, string>) => {
          const next = { ...(map ?? {}) };
          for (const k of Object.keys(next)) if (k.startsWith(`${sIdx}:`)) delete next[k];
          return next;
        };
        return { ...d, sectionBody, paragraphs: scrub(d.paragraphs), bullets: scrub(d.bullets) };
      }),
    [apply]
  );

  /** Inline-edit one paragraph ("p") or numbered point ("b") of a replaced section body. */
  const setSectionBodyItem = useCallback(
    (sIdx: number, kind: "p" | "b", idx: number, text: string) =>
      apply((d) => {
        const cur = d.sectionBody?.[sIdx];
        if (!cur) return d;
        const sectionBody = { ...(d.sectionBody ?? {}) };
        if (kind === "p") {
          const paragraphs = cur.paragraphs.slice();
          paragraphs[idx] = text;
          sectionBody[sIdx] = { ...cur, paragraphs };
        } else {
          const bullets = (cur.bullets ?? []).slice();
          bullets[idx] = text;
          sectionBody[sIdx] = { ...cur, bullets };
        }
        return { ...d, sectionBody };
      }),
    [apply]
  );

  const moveFigure = useCallback(
    (sIdx: number, allIds: string[], figId: string, dir: -1 | 1) =>
      apply((d) => {
        const orders = { ...(d.figureOrder ?? {}) };
        const current = (orders[sIdx] && orders[sIdx].length ? orders[sIdx] : allIds).slice();
        // ensure every known id is present
        for (const id of allIds) if (!current.includes(id)) current.push(id);
        const idx = current.indexOf(figId);
        const swap = idx + dir;
        if (idx >= 0 && swap >= 0 && swap < current.length) {
          [current[idx], current[swap]] = [current[swap], current[idx]];
          orders[sIdx] = current;
        }
        return { ...d, figureOrder: orders };
      }),
    [apply]
  );

  const setScale = useCallback(
    (figId: string, scale: number) =>
      apply((d) => {
        const figureScale = { ...(d.figureScale ?? {}) };
        const clamped = Math.max(0.5, Math.min(1.4, Math.round(scale * 10) / 10));
        if (Math.abs(clamped - 1) < 0.001) delete figureScale[figId];
        else figureScale[figId] = clamped;
        return { ...d, figureScale };
      }),
    [apply]
  );

  const setOffsetY = useCallback(
    (figId: string, pct: number) =>
      apply((d) => {
        const figureOffsetY = { ...(d.figureOffsetY ?? {}) };
        const clamped = Math.max(0, Math.min(100, Math.round(pct)));
        if (clamped === 50) delete figureOffsetY[figId];
        else figureOffsetY[figId] = clamped;
        return { ...d, figureOffsetY };
      }),
    [apply]
  );

  const resetSection = useCallback(
    (sIdx: number, figIds: string[]) =>
      apply((d) => {
        const headings = { ...(d.headings ?? {}) };
        delete headings[sIdx];
        const scrub = (map?: Record<string, string>) => {
          const next = { ...(map ?? {}) };
          for (const k of Object.keys(next)) if (k.startsWith(`${sIdx}:`)) delete next[k];
          return next;
        };
        const paragraphs = scrub(d.paragraphs);
        const bullets = scrub(d.bullets);
        const cards = scrub(d.cards);
        const examples = scrub(d.examples);
        const tableCells = scrub(d.tableCells);
        const figureOrder = { ...(d.figureOrder ?? {}) };
        delete figureOrder[sIdx];
        const captions = { ...(d.captions ?? {}) };
        const figureScale = { ...(d.figureScale ?? {}) };
        for (const id of figIds) {
          delete captions[id];
          delete figureScale[id];
        }
        const figureOffsetY = { ...(d.figureOffsetY ?? {}) };
        for (const id of figIds) delete figureOffsetY[id];
        const sectionBody = { ...(d.sectionBody ?? {}) };
        delete sectionBody[sIdx];
        const videos = { ...(d.videos ?? {}) };
        delete videos[sIdx];
        return { ...d, headings, paragraphs, bullets, cards, examples, tableCells, figureOrder, captions, figureScale, figureOffsetY, sectionBody, videos };
      }),
    [apply]
  );

  /** Replace the whole lesson plan (inline table edits). Passing null reverts to the original. */
  const setLessonPlan = useCallback(
    (plan: import("./types").LessonPlan | null) =>
      apply((d) => {
        const next = { ...d };
        if (plan) next.lessonPlan = plan; else delete next.lessonPlan;
        return next;
      }),
    [apply]
  );

  /** Replace the whole logbook structure (inline edits). Passing null reverts to the original. */
  const setLogbook = useCallback(
    (spec: import("./types").LogbookSpec | null) =>
      apply((d) => {
        const next = { ...d };
        if (spec) next.logbook = spec; else delete next.logbook;
        return next;
      }),
    [apply]
  );

  return { edits, deleteSection, setHeading, setParagraph, setCaption, setKeyed, setSectionBody, setSectionBodyItem, setGeneratedQuiz, setQuizRetries, setAllQuizRetries, updateGeneratedQuizQuestion, removeGeneratedQuizQuestion, deleteGeneratedQuiz, moveFigure, setScale, setOffsetY, resetSection, setLessonPlan, setLogbook };
}

/* ---------- user-uploaded notes (stored separately per profile) ---------- */

export interface UserNote {
  us: string;
  title: string;
  /** data-URL of the image */
  image: string;
  uploadedAt: string;
}

const notesKey = (profileId: string) => courseScopedKey(`itss.notes.${profileId}`);
const noteOrderKey = (profileId: string) => courseScopedKey(`itss.noteorder.${profileId}`);
const noteTitlesKey = (profileId: string) => courseScopedKey(`itss.notetitles.${profileId}`);
const SHARED_NOTES_KEY = courseScopedKey("itss.notes.shared");

export function useNotes(profileId: string) {
  const [notes, setNotes] = useState<Record<string, UserNote>>(() =>
    read<Record<string, UserNote>>(notesKey(profileId), {})
  );
  const [order, setOrderState] = useState<Record<string, string[]>>(() =>
    read<Record<string, string[]>>(noteOrderKey(profileId), {})
  );
  const [titleOverrides, setTitleOverridesState] = useState<Record<string, string>>(() =>
    read<Record<string, string>>(noteTitlesKey(profileId), {})
  );
  const [sharedNotes, setSharedNotes] = useState<Record<string, UserNote>>(() =>
    read<Record<string, UserNote>>(SHARED_NOTES_KEY, {})
  );

  useEffect(() => {
    setNotes(read<Record<string, UserNote>>(notesKey(profileId), {}));
    setOrderState(read<Record<string, string[]>>(noteOrderKey(profileId), {}));
    setTitleOverridesState(read<Record<string, string>>(noteTitlesKey(profileId), {}));
  }, [profileId]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === notesKey(profileId)) {
        setNotes(read<Record<string, UserNote>>(notesKey(profileId), {}));
      }
      if (e.key === noteOrderKey(profileId)) {
        setOrderState(read<Record<string, string[]>>(noteOrderKey(profileId), {}));
      }
      if (e.key === noteTitlesKey(profileId)) {
        setTitleOverridesState(read<Record<string, string>>(noteTitlesKey(profileId), {}));
      }
      if (e.key === SHARED_NOTES_KEY) {
        setSharedNotes(read<Record<string, UserNote>>(SHARED_NOTES_KEY, {}));
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [profileId]);

  const setTitleOverride = useCallback(
    (id: string, title: string) => {
      const fresh = read<Record<string, string>>(noteTitlesKey(profileId), {});
      const next = { ...fresh, [id]: title };
      write(noteTitlesKey(profileId), next);
      setTitleOverridesState(next);
    },
    [profileId]
  );

  const setNoteOrder = useCallback(
    (us: string, ids: string[]) => {
      const fresh = read<Record<string, string[]>>(noteOrderKey(profileId), {});
      const next = { ...fresh, [us]: ids };
      write(noteOrderKey(profileId), next);
      setOrderState(next);
    },
    [profileId]
  );

  const addNote = useCallback(
    (id: string, note: UserNote): boolean => {
      const fresh = read<Record<string, UserNote>>(notesKey(profileId), {});
      const next = { ...fresh, [id]: note };
      try {
        write(notesKey(profileId), next);
      } catch {
        return false;
      }
      setNotes(next);
      return true;
    },
    [profileId]
  );

  const removeNote = useCallback(
    (id: string) => {
      const fresh = read<Record<string, UserNote>>(notesKey(profileId), {});
      const next = { ...fresh };
      delete next[id];
      write(notesKey(profileId), next);
      setNotes(next);
    },
    [profileId]
  );

  const renameNote = useCallback(
    (id: string, title: string) => {
      const fresh = read<Record<string, UserNote>>(notesKey(profileId), {});
      if (!fresh[id]) return;
      const next = { ...fresh, [id]: { ...fresh[id], title } };
      write(notesKey(profileId), next);
      setNotes(next);
    },
    [profileId]
  );

  const addSharedNote = useCallback((id: string, note: UserNote): boolean => {
    const fresh = read<Record<string, UserNote>>(SHARED_NOTES_KEY, {});
    const next = { ...fresh, [id]: note };
    try {
      write(SHARED_NOTES_KEY, next);
    } catch {
      return false;
    }
    setSharedNotes(next);
    return true;
  }, []);

  const removeSharedNote = useCallback((id: string) => {
    const fresh = read<Record<string, UserNote>>(SHARED_NOTES_KEY, {});
    const next = { ...fresh };
    delete next[id];
    write(SHARED_NOTES_KEY, next);
    setSharedNotes(next);
  }, []);

  const renameSharedNote = useCallback((id: string, title: string) => {
    const fresh = read<Record<string, UserNote>>(SHARED_NOTES_KEY, {});
    if (!fresh[id]) return;
    const next = { ...fresh, [id]: { ...fresh[id], title } };
    write(SHARED_NOTES_KEY, next);
    setSharedNotes(next);
  }, []);

  return {
    notes,
    sharedNotes,
    addNote,
    addSharedNote,
    removeNote,
    removeSharedNote,
    renameNote,
    renameSharedNote,
    order,
    setNoteOrder,
    titleOverrides,
    setTitleOverride,
  };
}

/* ---------- derived stats ---------- */

export function unitCompletion(state: ProgressState, us: string): number {
  return unitProgress(state, us);
}

/**
 * Like {@link unitCompletion} but also credits activities that have real
 * supporting evidence even when the learner never ticked the checkbox:
 *  • "Formative Assessment" — done if any quiz has been taken or any
 *     exercise / question session answered (quizzes are formative).
 *  • "Summative Assessment" — only counted when explicitly flagged (the
 *     formal summative event is recorded by staff, not by app evidence).
 *  • "POE Evidence" — done if any POE document has been uploaded for this
 *     unit standard.
 *  • "Lesson & Training Aids" — only counted when explicitly flagged
 *     (auto-set when the learner finishes the lesson slides).
 * Use this for staff-side progress views so a learner who has done all the
 * marked work but not clicked "Mark complete" no longer reads as 0%.
 */
export function unitProgress(
  state: ProgressState,
  us: string,
  poe: Record<string, PoeDoc> = {}
): number {
  const p = state.units[us];
  const activities = p?.activities ?? {};
  const formative = hasFormativeEvidence(p);
  const anyPoeForUnit = Object.keys(poe).some((k) => poeDocUnits(k).includes(us));
  const done = UNIT_ACTIVITIES.filter((a) => {
    if (activities[a]) return true;
    if (a === "Formative Assessment" && formative) return true;
    if (a === "POE Evidence" && anyPoeForUnit) return true;
    return false;
  }).length;
  return done / UNIT_ACTIVITIES.length;
}

export function unitStatus(state: ProgressState, us: string): "not-started" | "in-progress" | "completed" {
  const c = unitCompletion(state, us);
  if (c === 0) return savedWorkbookAnswers(state.units[us]).length ? "in-progress" : "not-started";
  if (c === 1) return "completed";
  return "in-progress";
}

export function moduleCompletion(state: ProgressState, moduleId: string): number {
  const mod = MODULES.find((m) => m.id === moduleId);
  if (!mod || mod.units.length === 0) return 0;
  const sum = mod.units.reduce((n, u) => n + unitCompletion(state, u.us), 0);
  return sum / mod.units.length;
}

export function overallStats(
  state: ProgressState,
  poe: Record<string, PoeDoc> = {},
  /** the learner's assessor-recorded unit outcomes — credits count ONLY for
   *  units an assessor has marked Competent ("C"); learners cannot award
   *  themselves credits by ticking their own activity stages. */
  assessed: Record<string, UnitOutcome> = {}
) {
  let unitsCompleted = 0;
  let unitsInProgress = 0;
  let creditsEarned = 0;
  let completionSum = 0;
  let total = 0;
  for (const m of MODULES) {
    for (const u of m.units) {
      total++;
      // "Progress" reflects real work done (quiz taken, POE uploaded, etc.)
      // even when the learner never ticked "Mark complete" — a friendlier
      // rollup for the staff-side compliance view.
      const p = unitProgress(state, u.us, poe);
      completionSum += p;
      const c = unitCompletion(state, u.us);
      if (c === 1) {
        unitsCompleted++;
      } else if (p > 0) {
        unitsInProgress++;
      }
      // SAQA credits accrue at exactly one auditable moment: a registered
      // assessor recording Competent for the unit on the learner's profile.
      if (assessed[u.us]?.status === "C") creditsEarned += u.credits;
    }
  }
  return {
    unitsCompleted,
    unitsInProgress,
    creditsEarned,
    overall: total ? completionSum / total : 0,
    modulesCompleted: MODULES.filter((m) => moduleCompletion(state, m.id) === 1).length,
  };
}
