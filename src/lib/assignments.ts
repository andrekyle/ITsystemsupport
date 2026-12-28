import { isEnrolledInCourse } from "./courseEnrolment";
import { activeCourseId } from "../data/courses";
import { useSyncExternalStore } from "react";
import { availableStaffRoles, DELIVERY_ROLES, isAdminRole, type Profile } from "../types";
import { supabase } from "./supabase";
import { TENANT_ID } from "./tenant";
import { hasPendingCloudWrite, writeFromCloud } from "./sync";

export const ASSIGNMENTS_KEY = "itss.staff-assignments.shared";
const CHANGE_EVENT = "itss:staff-assignments";
export const STAFF_ASSIGNMENT_ROLES = DELIVERY_ROLES;
export type StaffAssignmentRole = typeof STAFF_ASSIGNMENT_ROLES[number];
export interface StaffAssignment {
  /** All current and future cohorts within explicitly assigned qualifications. */
  allCohorts?: boolean;
  courseIds: string[];
  learnerIds: string[];
  cohortRoles?: Record<string, StaffAssignmentRole[]>;
  courseAssignments?: Record<string, { learnerIds: string[]; cohortRoles?: Record<string, StaffAssignmentRole[]> }>;
}
export type StaffAssignments = Record<string, StaffAssignment>;
export const isAssignedStaff = (profile: Profile) =>
  ["Facilitator", "Assessor", "Moderator"].includes(profile.role);

export function isStaffAssignmentRole(role: unknown): role is StaffAssignmentRole {
  return STAFF_ASSIGNMENT_ROLES.some(candidate => candidate === role);
}

export function staffRolesAreCompatible(roles: readonly StaffAssignmentRole[]): boolean {
  return !(roles.includes("Assessor") && roles.includes("Moderator"));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function parseAssignments(value: string): StaffAssignments {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!isRecord(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).flatMap(([id, raw]) => {
      if (!isRecord(raw) || !Array.isArray(raw.courseIds) ||
        !raw.courseIds.every((courseId: unknown) => typeof courseId === "string") ||
        !Array.isArray(raw.learnerIds) ||
        !raw.learnerIds.every((learnerId: unknown) => typeof learnerId === "string")) return [];
      const rawCohortRoles = raw.cohortRoles;
      const cohortRoles = isRecord(rawCohortRoles) &&
        Object.values(rawCohortRoles).every(value =>
          isStaffAssignmentRole(value) ||
          (Array.isArray(value) && value.every(isStaffAssignmentRole) && staffRolesAreCompatible(value))
        )
        ? Object.fromEntries(Object.entries(rawCohortRoles).map(([cohort, value]) => [
          cohort,
          Array.isArray(value) ? [...new Set(value)] : [value],
        ])) as Record<string, StaffAssignmentRole[]>
        : undefined;
      const courseAssignments = isRecord(raw.courseAssignments)
        ? Object.fromEntries(Object.entries(raw.courseAssignments).flatMap(([courseId, value]) => {
          if (!isRecord(value) || !Array.isArray(value.learnerIds) || !value.learnerIds.every((id: unknown) => typeof id === "string")) return [];
          const roles = value.cohortRoles;
          const validRoles = isRecord(roles) && Object.values(roles).every(items =>
            Array.isArray(items) && items.every(isStaffAssignmentRole) && staffRolesAreCompatible(items)
          ) ? roles as Record<string, StaffAssignmentRole[]> : undefined;
          return [[courseId, { learnerIds: value.learnerIds as string[], ...(validRoles ? { cohortRoles: validRoles } : {}) }]];
        }))
        : undefined;
      return [[id, {
        ...(typeof raw.allCohorts === 'boolean' ? { allCohorts: raw.allCohorts } : {}),
        courseIds: raw.courseIds as string[],
        learnerIds: raw.learnerIds as string[],
        ...(cohortRoles ? { cohortRoles } : {}),
        ...(courseAssignments ? { courseAssignments } : {}),
      }]];
    }));
  } catch { return {}; }
}

export function readAssignments(): StaffAssignments {
  try { return parseAssignments(localStorage.getItem(ASSIGNMENTS_KEY) ?? "{}"); }
  catch { return {}; }
}

export function assignmentFor(viewer: Profile, assignments: StaffAssignments): StaffAssignment {
  // A signed-in staff member can have both a seeded/local profile ID and a
  // cloud user ID. Merge both records so a stale empty alias cannot hide a
  // valid assignment stored against the other identity.
  const local = assignments[viewer.id];
  const cloud = viewer.cloudUserId ? assignments[viewer.cloudUserId] : undefined;
  if (!local && !cloud) return { courseIds: [], learnerIds: [] };
  return {
    ...((cloud?.allCohorts ?? local?.allCohorts) !== undefined ? { allCohorts: cloud?.allCohorts ?? local?.allCohorts } : {}),
    courseIds: [...new Set([...(local?.courseIds ?? []), ...(cloud?.courseIds ?? [])])],
    learnerIds: [...new Set([...(local?.learnerIds ?? []), ...(cloud?.learnerIds ?? [])])],
    cohortRoles: { ...(local?.cohortRoles ?? {}), ...(cloud?.cohortRoles ?? {}) },
    courseAssignments: mergeCourseAssignments(local?.courseAssignments, cloud?.courseAssignments),
  };
}

function mergeCourseAssignments(
  ...sources: Array<StaffAssignment["courseAssignments"]>
): StaffAssignment["courseAssignments"] {
  const merged: NonNullable<StaffAssignment["courseAssignments"]> = {};
  for (const source of sources) {
    for (const [courseId, scoped] of Object.entries(source ?? {})) {
      const existing = merged[courseId];
      const cohortRoles = { ...(existing?.cohortRoles ?? {}) };
      for (const [cohortId, roles] of Object.entries(scoped.cohortRoles ?? {})) {
        const combined = [...new Set([...(cohortRoles[cohortId] ?? []), ...roles])];
        if (staffRolesAreCompatible(combined)) cohortRoles[cohortId] = combined;
      }
      merged[courseId] = {
        learnerIds: [...new Set([...(existing?.learnerIds ?? []), ...scoped.learnerIds])],
        cohortRoles,
      };
    }
  }
  return merged;
}

/** Match duplicate/relinked profile records that represent the same person. */
export function sameAssignedPerson(a: Profile, b: Profile): boolean {
  const directA = [a.id, a.cloudUserId].filter((id): id is string => !!id);
  const directB = new Set([b.id, b.cloudUserId].filter((id): id is string => !!id));
  if (directA.some(id => directB.has(id))) return true;
  const normalized = (value?: string) => value?.trim().toLowerCase() ?? "";
  const aId = normalized(a.enrolment?.idNumber);
  const bId = normalized(b.enrolment?.idNumber);
  if (aId && bId && aId === bId) return true;
  const aEmail = normalized(a.enrolment?.email);
  const bEmail = normalized(b.enrolment?.email);
  if (aEmail && bEmail && aEmail === bEmail) return true;
  return !!normalized(a.name) && normalized(a.name) === normalized(b.name);
}

/** Merge assignments stored against any known profile alias for one person. */
export function assignmentForKnownProfiles(
  viewer: Profile,
  assignments: StaffAssignments,
  knownProfiles: Profile[]
): StaffAssignment {
  const aliases = [viewer, ...knownProfiles.filter(candidate => sameAssignedPerson(viewer, candidate))];
  const direct = assignmentFor(viewer, assignments);
  const resolved = aliases.map(alias => assignmentFor(alias, assignments));
  const cohortRoles: Record<string, StaffAssignmentRole[]> = {};
  for (const assignment of resolved) {
    for (const [cohortId, roles] of Object.entries(assignment.cohortRoles ?? {})) {
      const mergedRoles = [...new Set([...(cohortRoles[cohortId] ?? []), ...roles])];
      if (staffRolesAreCompatible(mergedRoles)) cohortRoles[cohortId] = mergedRoles;
    }
  }
  return {
    // Broad access uses account identifiers, never display-name aliases.
    ...(direct.allCohorts !== undefined ? { allCohorts: direct.allCohorts } : {}),
    courseIds: [...new Set(resolved.flatMap(item => item.courseIds))],
    learnerIds: [...new Set(resolved.flatMap(item => item.learnerIds))],
    cohortRoles,
    courseAssignments: mergeCourseAssignments(...resolved.map(item => item.courseAssignments)),
  };
}

export function assignmentForCourse(
  viewer: Profile,
  assignments: StaffAssignments,
  courseId: string,
  knownProfiles: Profile[] = []
): StaffAssignment {
  const assignment = assignmentForKnownProfiles(viewer, assignments, knownProfiles);
  const scoped = assignment.courseAssignments?.[courseId];
  const direct = assignmentFor(viewer, assignments);
  if (scoped) return {
    ...(viewer.role !== 'Learner' && direct.allCohorts === true && direct.courseAssignments?.[courseId] ? { allCohorts: true } : {}),
    courseIds: [courseId], learnerIds: scoped.learnerIds, cohortRoles: scoped.cohortRoles ?? {}, courseAssignments: assignment.courseAssignments,
  };
  // Legacy global assignments cannot be safely mapped to one qualification.
  // Require an explicit per-course assignment to avoid carrying learners or
  // cohort roles across qualifications.
  return { courseIds: [], learnerIds: [], cohortRoles: {}, courseAssignments: assignment.courseAssignments };
}

export function staffRolesForCohort(
  staff: Profile,
  cohortId: string | undefined,
  assignments: StaffAssignments,
  knownProfiles: Profile[] = [],
  courseId = activeCourseId()
): Set<Profile["role"]> {
  const cohortRoles = assignmentForCourse(staff, assignments, courseId, knownProfiles).cohortRoles ?? {};
  const normalizedCohortId = cohortId?.trim();
  const cohortEntry = normalizedCohortId && Object.prototype.hasOwnProperty.call(cohortRoles, normalizedCohortId)
    ? cohortRoles[normalizedCohortId]
    : normalizedCohortId
      ? Object.entries(cohortRoles).find(([assignedCohortId]) => assignedCohortId.trim() === normalizedCohortId)?.[1]
      : undefined;
  if (cohortEntry !== undefined) return new Set(cohortEntry.filter(role => availableStaffRoles(staff).includes(role)));
  return new Set();
}

export function staffRoleForCohort(
  staff: Profile,
  cohortId: string | undefined,
  assignments: StaffAssignments,
  knownProfiles: Profile[] = [],
  courseId = activeCourseId()
): Profile["role"] | undefined {
  const roles = staffRolesForCohort(staff, cohortId, assignments, knownProfiles, courseId);
  return roles.has(staff.role) ? staff.role : roles.values().next().value;
}

export function staffRolesForProfile(
  staff: Profile,
  assignments: StaffAssignments,
  knownProfiles: Profile[] = []
): Set<StaffAssignmentRole> {
  const roles = new Set<StaffAssignmentRole>();
  const assignment = assignmentForCourse(staff, assignments, activeCourseId(), knownProfiles);
  for (const cohortRoleSet of Object.values(assignment.cohortRoles ?? {})) {
    for (const role of cohortRoleSet) if (availableStaffRoles(staff).includes(role)) roles.add(role);
  }
  return roles;
}

export function canSeeCourse(viewer: Profile, courseId: string, assignments: StaffAssignments, knownProfiles: Profile[] = []): boolean {
  if (viewer.role === "Learner" && !isEnrolledInCourse(viewer, courseId)) return false;
  return !isAssignedStaff(viewer) || assignmentForCourse(viewer, assignments, courseId, knownProfiles).courseIds.includes(courseId);
}

export function canSeeProfile(viewer: Profile, target: Profile, assignments: StaffAssignments, knownProfiles: Profile[] = []): boolean {
  const courseId = activeCourseId();
  if (!isEnrolledInCourse(target, courseId)) return false;
  if (isAdminRole(viewer.role) || viewer.id === target.id ||
    (!!viewer.cloudUserId && viewer.cloudUserId === target.cloudUserId)) return true;
  if (viewer.role === "Learner") {
    if (target.role === "Learner") return true;
    if (target.role !== "Facilitator") return false;
    const facilitatorAssignment = assignmentForCourse(target, assignments, courseId, knownProfiles);
    const viewerIds = [viewer.id, viewer.cloudUserId].filter((id): id is string => !!id);
    return facilitatorAssignment.courseIds.includes(courseId) &&
      (facilitatorAssignment.allCohorts === true || viewerIds.some(id => facilitatorAssignment.learnerIds.includes(id)));
  }
  if (!isAssignedStaff(viewer)) return target.role === "Learner";
  const viewerAssignment = assignmentForCourse(viewer, assignments, courseId, knownProfiles);
  if (target.role === 'Learner' && viewerAssignment.allCohorts === true) return true;
  if (isAssignedStaff(target)) {
    const targetAssignment = assignmentForCourse(target, assignments, courseId, knownProfiles);
    const sharesCourse = viewerAssignment.courseIds.includes(courseId) &&
      targetAssignment.courseIds.includes(courseId);
    const viewerLearners = new Set(viewerAssignment.learnerIds);
    return sharesCourse && (viewerAssignment.allCohorts === true || targetAssignment.allCohorts === true || targetAssignment.learnerIds.some(id => viewerLearners.has(id)));
  }
  const ids = viewerAssignment.learnerIds;
  return target.role === "Learner" && (ids.includes(target.id) || (!!target.cloudUserId && ids.includes(target.cloudUserId)));
}

const listeners = new Set<() => void>();
let refreshTimer: ReturnType<typeof setInterval> | undefined;
let refreshing = false;
async function refreshAssignments() {
  if (!supabase || refreshing || hasPendingCloudWrite(ASSIGNMENTS_KEY)) return;
  refreshing = true;
  try {
    const { data: auth } = await supabase.auth.getSession();
    if (!auth.session) return;
    const { data, error } = await supabase.from("shared_state").select("value")
      .eq("tenant_id", TENANT_ID).eq("key", ASSIGNMENTS_KEY).maybeSingle();
    if (!error) await writeFromCloud(ASSIGNMENTS_KEY, data?.value ?? "{}");
  } catch { /* Keep the last synced assignments while offline. */ }
  finally { refreshing = false; }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    void refreshAssignments();
    refreshTimer = setInterval(() => { void refreshAssignments(); }, 30_000);
    window.addEventListener("focus", refreshAssignments);
  }
  const onStorage = (event: StorageEvent) => { if (!event.key || event.key === ASSIGNMENTS_KEY) listener(); };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGE_EVENT, listener);
  return () => {
    window.removeEventListener("storage", onStorage); window.removeEventListener(CHANGE_EVENT, listener);
    listeners.delete(listener);
    if (!listeners.size) { clearInterval(refreshTimer); window.removeEventListener("focus", refreshAssignments); }
  };
}
const snapshot = () => localStorage.getItem(ASSIGNMENTS_KEY) ?? "{}";
export function useAssignments(): StaffAssignments {
  const value = useSyncExternalStore(subscribe, snapshot, () => "{}");
  return parseAssignments(value);
}

export function saveStaffAssignment(viewer: Profile, staff: Profile, assignment: StaffAssignment) {
  if (!isAdminRole(viewer.role)) throw new Error("Only administrators can change assignments.");
  // Remove duties that were disabled on the account, including in other
  // qualifications, so stale assignments cannot block editing this one.
  const enabled = availableStaffRoles(staff);
  const enabledCohortRoles = (roles: StaffAssignment["cohortRoles"]) =>
    roles && Object.fromEntries(Object.entries(roles).map(([cohort, items]) => [cohort, items.filter(role => enabled.includes(role))]));
  assignment = {
    ...assignment,
    cohortRoles: enabledCohortRoles(assignment.cohortRoles),
    courseAssignments: assignment.courseAssignments && Object.fromEntries(Object.entries(assignment.courseAssignments).map(([course, scoped]) => [
      course, { ...scoped, cohortRoles: enabledCohortRoles(scoped.cohortRoles) },
    ])),
  };
  for (const [cohortId, roles] of Object.entries(assignment.cohortRoles ?? {})) {
    if (!staffRolesAreCompatible(roles)) {
      throw new Error(`A staff member cannot be both an assessor and moderator for ${cohortId}.`);
    }
  }
  for (const [courseId, scoped] of Object.entries(assignment.courseAssignments ?? {})) {
    for (const [cohortId, roles] of Object.entries(scoped.cohortRoles ?? {})) {
      if (!staffRolesAreCompatible(roles)) throw new Error(`A staff member cannot be both an assessor and moderator for ${cohortId} in ${courseId}.`);
    }
  }
  const next = readAssignments();
  // Retain both identifiers so seeded and signed-in copies resolve consistently.
  next[staff.id] = assignment;
  if (staff.cloudUserId) next[staff.cloudUserId] = assignment;
  localStorage.setItem(ASSIGNMENTS_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
