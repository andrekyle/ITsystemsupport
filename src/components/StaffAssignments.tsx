import { useState, type ReactNode, type SetStateAction } from "react";
import { availableStaffRoles, isAdminRole, type Profile } from "../types";
import { Avatar } from "./Avatar";
import { Select } from "./Select";
import { Icon } from "../icons";
import { getCourses, activeCourseId } from "../data/courses";
import {
  assignmentFor,
  saveStaffAssignment,
  staffRolesAreCompatible,
  STAFF_ASSIGNMENT_ROLES,
  useAssignments,
  type StaffAssignment,
} from "../lib/assignments";
import { flushKey } from "../lib/sync";
import { ASSIGNMENTS_KEY } from "../lib/assignments";
import { cloudEnabled, supabase } from "../lib/supabase";
import { isEnrolledInCourse } from "../lib/courseEnrolment";
import "./StaffAssignments.css";

const QUALIFICATION_ART: Record<string, string> = {
  "48573": "it-support",
  "59201": "management",
  "57712": "leadership",
  "61591": "end-user-computing",
  "67465": "business-administration",
  "118741": "business-consulting",
};

export function StaffAssignmentsPanel({ viewer, people }: { viewer: Profile; people: Profile[] }) {
  const assignments = useAssignments();
  const [selected, setSelected] = useState("");
  const staffByAccount = new Map<string, Profile>();
  for (const profile of people.filter(person => availableStaffRoles(person).length > 0)) {
    if (viewer.role === "Super User" &&
      (profile.id === viewer.id || (!!viewer.cloudUserId && profile.cloudUserId === viewer.cloudUserId))) continue;
    const accountId = profile.cloudUserId ?? profile.id;
    if (!staffByAccount.has(accountId)) staffByAccount.set(accountId, profile);
  }
  const staff = [...staffByAccount.values()];
  if (viewer.role === "Super User" && availableStaffRoles(viewer).length > 0) staff.unshift(viewer);
  const person = staff.find(p => p.id === selected) ?? staff[0];
  const staffOptions = staff.map(profile => ({
    value: profile.id,
    ariaLabel: `${profile.name} (${profile.role})`,
    label: <StaffOption profile={profile} />,
  }));
  const hasOtherStaff = staff.some(profile => profile.id !== viewer.id);
  return <section className="card staff-assignments-card">
    <div className="staff-assignments-heading"><div><span className="eyebrow">Workload access</span><h2>Staff assignments</h2>
    <p>Select all qualifications for this staff member, then manage their cohort duties and learners.</p></div></div>
    {staff.length ? <>
      {person && <AssignmentForm key={person.id}
        viewer={viewer} staff={person} people={people} current={assignmentFor(person, assignments)} courseId={activeCourseId()}
        staffPicker={<div className="staff-picker"><label htmlFor="assignment-staff">Staff member</label>
      <Select
        id="assignment-staff"
        ariaLabel="Staff member"
        value={person?.id ?? ""}
        buttonLabel={person ? <StaffOption profile={person} /> : "Choose staff member"}
        options={staffOptions}
        onChange={setSelected}
      />
      </div>} />}
      {viewer.role === "Super User" && !hasOtherStaff && <p className="mini-note" style={{ marginTop: 8 }}>
        No other accounts have delivery roles enabled. Enable a facilitator, assessor or moderator role in their account settings to include them here.
      </p>}
    </> : <p>No accounts have facilitator, assessor or moderator roles enabled.</p>}
  </section>;
}

function StaffOption({ profile }: { profile: Profile }) {
  return <span className="assignment-staff-option">
    <Avatar profile={profile} size={22} />
    <span>{profile.name} <small>({isAdminRole(profile.role) ? `${profile.role}${availableStaffRoles(profile).length ? `; ${availableStaffRoles(profile).join(", ")}` : '; administration only'}` : availableStaffRoles(profile).join(", ")})</small></span>
  </span>;
}

function AssignmentForm({ viewer, staff, people, current, courseId: initialCourseId, staffPicker }: {
  viewer: Profile; staff: Profile; people: Profile[]; current: StaffAssignment; courseId: string; staffPicker?: ReactNode;
}) {
  const courses = getCourses();
  const [courseId, setCourseId] = useState(courses.some(course => course.id === initialCourseId) ? initialCourseId : courses[0]?.id ?? initialCourseId);
  const [courseIds, setCourseIds] = useState([...new Set([...current.courseIds, ...Object.keys(current.courseAssignments ?? {})])]);
  const [courseAssignments, setCourseAssignments] = useState(current.courseAssignments ?? {});
  const courseAssigned = courseIds.includes(courseId);
  const learnerIds = courseAssignments[courseId]?.learnerIds ?? [];
  const cohortRoles = courseAssignments[courseId]?.cohortRoles ?? {};
  const updateLearnerIds = (value: SetStateAction<string[]>) => setCourseAssignments(previous => ({
    ...previous, [courseId]: { ...previous[courseId], learnerIds: typeof value === "function" ? value(previous[courseId]?.learnerIds ?? []) : value },
  }));
  const updateCohortRoles = (value: SetStateAction<NonNullable<StaffAssignment["cohortRoles"]>>) => setCourseAssignments(previous => ({
    ...previous, [courseId]: { ...previous[courseId], learnerIds: previous[courseId]?.learnerIds ?? [], cohortRoles: typeof value === "function" ? value(previous[courseId]?.cohortRoles ?? {}) : value },
  }));
  const [selectedCohort, setSelectedCohort] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const setLearnerIds = (value: SetStateAction<string[]>) => { updateLearnerIds(value); setMessage(""); };
  const setCohortRoles = (value: SetStateAction<NonNullable<StaffAssignment["cohortRoles"]>>) => { updateCohortRoles(value); setMessage(""); };
  const learners = people.filter(p => p.role === "Learner" && isEnrolledInCourse(p, courseId));
  const cohorts = [...new Set(learners.map(p => p.cohortId?.trim()).filter((id): id is string => !!id))].sort();
  const availableRoles = availableStaffRoles(staff);
  const cohortLearners = learners.filter(p => p.cohortId?.trim() === selectedCohort);
  const cohortProfileIds = () => cohortLearners.flatMap(p => [p.id, p.cloudUserId].filter((id): id is string => !!id));
  const allLearnerProfileIds = learners.flatMap(p => [p.id, p.cloudUserId].filter((id): id is string => !!id));
  const addCohort = () => setLearnerIds(ids => [...new Set([...ids, ...cohortProfileIds()])]);
  const removeCohort = () => {
    const cohortIds = new Set(cohortProfileIds());
    setLearnerIds(ids => ids.filter(id => !cohortIds.has(id)));
  };
  const saveButton = <button className={`btn primary assignment-save${message === "Assignments saved." ? " saved" : ""}`} type="submit" disabled={busy} aria-busy={busy}>
    <span className="assignment-save-symbol" aria-hidden="true">{busy ? null : <Icon name={message === "Assignments saved." ? "checkCircle" : "save"} size={17} />}</span>
    {busy ? "Saving..." : message === "Assignments saved." ? "Saved" : "Save assignments"}
  </button>;
  return <form className="staff-assignment-form" onSubmit={async e => {
    e.preventDefault(); if (busy) return; setBusy(true); setMessage("");
    try {
      let staffToSave = staff;
      if (cloudEnabled && !staffToSave.cloudUserId && staff.id === viewer.id && staff.role === "Super User") {
        if (!supabase) throw new Error("Cloud assignments are unavailable.");
        const { data, error } = await supabase.auth.getUser();
        if (error) throw new Error(`Could not identify your sign-in account: ${error.message}`);
        if (!data.user) throw new Error("Sign in again before saving assignments.");
        staffToSave = { ...staff, cloudUserId: data.user.id };
      }
      if (cloudEnabled && !staffToSave.cloudUserId) throw new Error("Link this staff member to a sign-in account before saving cloud assignments.");
      const savedCourses = Object.fromEntries(courseIds
        .filter(id => courseAssignments[id] || !current.courseIds.includes(id))
        .map(id => [id, courseAssignments[id] ?? { learnerIds: [], cohortRoles: {} }]));
      saveStaffAssignment(viewer, staffToSave, { ...current, courseIds, courseAssignments: savedCourses });
      if (cloudEnabled) await flushKey(ASSIGNMENTS_KEY, true);
      setMessage("Assignments saved.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save assignments."); }
    finally { setBusy(false); }
  }}>
    <div className="assignment-selectors">
      {staffPicker}
      <div className="staff-picker"><label htmlFor="assignment-qualification">Qualification details</label>
        <Select id="assignment-qualification" ariaLabel="Qualification details" value={courseId} disabled={busy}
          options={courses.map(course => ({ value: course.id, label: course.label, hint: courseIds.includes(course.id) ? "Assigned" : "Not assigned" }))}
          onChange={id => { setCourseId(id); setSelectedCohort(""); }} />
      </div>
    </div>
    <fieldset className="assignment-section" disabled={busy}><legend>Qualification access <span>{courseIds.length} assigned</span></legend>
      <p className="mini-note">Select all that apply. Learners and cohorts can be added later.</p>
      <div className="assignment-course-grid">{courses.map(course => <label key={course.id} className={courseIds.includes(course.id) ? "selected" : ""}>
        <span className="assignment-setting-icon" aria-hidden="true"><img src={QUALIFICATION_ART[String(course.meta.saqaId)] ? `/images/courses/${QUALIFICATION_ART[String(course.meta.saqaId)]}.svg` : "/images/learning-activities/lesson.svg"} alt="" width="36" height="36" /></span>
        <input type="checkbox" role="switch" checked={courseIds.includes(course.id)} onChange={event => {
          const checked = event.target.checked;
          setCourseIds(ids => checked ? [...new Set([...ids, course.id])] : ids.filter(id => id !== course.id));
          setMessage("");
        }} />
        <span className="assignment-setting-copy"><strong>{course.label}</strong><small>{courseIds.includes(course.id) ? "Qualification access enabled" : "Enable access to this qualification"}</small></span>
      </label>)}</div>
    </fieldset>
    <div className="assignment-save-bar">{saveButton}{message && <p role="status">{message}</p>}</div>
    <h3 className="assignment-details-title">{courses.find(course => course.id === courseId)?.label}</h3>
    {!courseAssigned && <p className="mini-note">Select this qualification above to assign cohort duties and learners.</p>}
    <fieldset className="assignment-section" disabled={busy || !courseAssigned}><legend>Roles by cohort <span>select all that apply</span></legend>
      {!availableRoles.length && <p className="mini-note">No delivery roles enabled. Enable roles under this person's Manage account settings to assign delivery duties.</p>}
      {cohorts.length > 0 ? <div className="assignment-cohort-roles">{cohorts.map(cohort => {
        const selected = (cohortRoles[cohort] ?? []).filter(role => availableRoles.includes(role));
        return <div className="assignment-cohort-role" key={cohort}>
          <strong>{cohort}</strong>
          <div className="assignment-role-options" role="group" aria-label={`Roles for ${staff.name} in ${cohort}`}>
            {STAFF_ASSIGNMENT_ROLES.filter(role => availableRoles.includes(role)).map(role => (
              <label key={role}>
                <input
                  type="checkbox"
                  role="switch"
                  checked={selected.includes(role)}
                  disabled={!selected.includes(role) && !staffRolesAreCompatible([...selected, role])}
                  onChange={event => setCohortRoles(roles => {
                    const current = (roles[cohort] ?? []).filter(item => availableRoles.includes(item));
                    return {
                      ...roles,
                      [cohort]: event.target.checked
                        ? [...new Set([...current, role])]
                        : current.filter(item => item !== role),
                    };
                  })}
                />
                <span>{role}</span>
              </label>
            ))}
          </div>
        </div>;
      })}</div> : <p className="mini-note">No cohorts are available yet. You can save qualification access now and assign cohort duties later.</p>}
      {cohorts.length > 0 && <p className="mini-note">Enabled account roles are available here; only selected cohort roles apply. A staff member can be a Facilitator and Assessor in the same cohort, but cannot be both an Assessor and Moderator.</p>}
    </fieldset>
    <fieldset className="assignment-section" disabled={busy || !courseAssigned}><legend>Assigned learners <span>{learners.filter(p => learnerIds.includes(p.id) || (!!p.cloudUserId && learnerIds.includes(p.cloudUserId))).length} of {learners.length}</span></legend>
      <div className="assignment-quick-actions"><button className="btn ghost sm" type="button" disabled={learners.length === 0} onClick={() => setLearnerIds(ids => [...new Set([...ids, ...allLearnerProfileIds])])}>
        Select all listed learners ({learners.length})
      </button><button className="btn ghost sm" type="button" disabled={!learnerIds.length} onClick={() => setLearnerIds([])}>Clear selection</button></div>
      {cohorts.length > 0 && <div className="assignment-cohort-bar">
        <label htmlFor="assignment-cohort">Assign by cohort</label>
        <Select id="assignment-cohort" className="assignment-cohort-select" ariaLabel="Assign by cohort"
          value={selectedCohort} placeholder="Choose a cohort"
          options={cohorts.map(cohort => ({ value: cohort, label: cohort }))}
          onChange={setSelectedCohort} />
        <div className="assignment-cohort-actions">
          <button className="btn ghost sm" type="button" disabled={!selectedCohort || cohortLearners.length === 0} onClick={addCohort}>
            Add all {cohortLearners.length} learners in cohort
          </button>
          <button className="btn ghost sm" type="button" disabled={!selectedCohort || cohortLearners.length === 0} onClick={removeCohort}>
            Remove cohort learners
          </button>
        </div>
      </div>}
      <div className="assignment-learner-grid">{learners.map(p => {
        const key = p.cloudUserId ?? p.id;
        const cohortLabel = p.cohortId?.trim();
        const checked = learnerIds.includes(key) || learnerIds.includes(p.id);
        return <label key={p.id} className={checked ? "selected" : ""}>
          <input type="checkbox" role="switch" checked={learnerIds.includes(key) || learnerIds.includes(p.id)} onChange={e => {
            const remaining = learnerIds.filter(id => id !== p.id && id !== key);
            setLearnerIds(e.target.checked ? [...new Set([...remaining, p.id, key])] : remaining);
          }} /><span className="assignment-learner-line"><strong>{p.name}</strong><small>{cohortLabel ? `(${cohortLabel})` : "(No cohort)"}</small></span>
        </label>;
      })}</div>
      {learners.length === 0 ? <p className="mini-note">No learners are enrolled in this qualification yet. Learner assignments are optional.</p>
        : cohorts.length === 0 && <p className="mini-note">No learners have an explicit cohort ID. Assign them individually or add cohort IDs first.</p>}
    </fieldset>
    <div className="assignment-save-bar assignment-save-footer">{saveButton}</div>
  </form>;
}
