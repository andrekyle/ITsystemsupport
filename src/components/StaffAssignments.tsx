import { useState } from "react";
import { availableStaffRoles, type Profile } from "../types";
import { Avatar } from "./Avatar";
import { Select } from "./Select";
import { getCourses, activeCourseId } from "../data/courses";
import {
  assignmentFor,
  isAssignedStaff,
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

export function StaffAssignmentsPanel({ viewer, people }: { viewer: Profile; people: Profile[] }) {
  const assignments = useAssignments();
  const [selected, setSelected] = useState("");
  const [selectedCourse, setSelectedCourse] = useState(activeCourseId);
  const courses = getCourses();
  const course = courses.find(item => item.id === selectedCourse) ?? courses[0];
  const staffByAccount = new Map<string, Profile>();
  for (const profile of people.filter(isAssignedStaff)) {
    if (viewer.role === "Super User" &&
      (profile.id === viewer.id || (!!viewer.cloudUserId && profile.cloudUserId === viewer.cloudUserId))) continue;
    const accountId = profile.cloudUserId ?? profile.id;
    if (!staffByAccount.has(accountId)) staffByAccount.set(accountId, profile);
  }
  const staff = [...staffByAccount.values()];
  if (viewer.role === "Super User") staff.unshift(viewer);
  const person = staff.find(p => p.id === selected) ?? staff[0];
  const staffOptions = staff.map(profile => ({
    value: profile.id,
    ariaLabel: `${profile.name} (${profile.role})`,
    label: <StaffOption profile={profile} />,
  }));
  const hasOtherStaff = staff.some(profile => profile.id !== viewer.id);
  return <section className="card staff-assignments-card">
    <div className="staff-assignments-heading"><div><span className="eyebrow">Workload access</span><h2>Staff assignments</h2>
    <p>Assign staff to a qualification before learners enrol. Add cohort duties and learner assignments when they are available.</p></div></div>
    {staff.length ? <><div className="staff-picker"><label htmlFor="assignment-staff">Staff member</label>
      <Select
        id="assignment-staff"
        ariaLabel="Staff member"
        value={person?.id ?? ""}
        buttonLabel={person ? <StaffOption profile={person} /> : "Choose staff member"}
        options={staffOptions}
        onChange={setSelected}
      />
      </div>
      <div className="staff-picker"><label htmlFor="assignment-qualification">Qualification</label>
        <Select id="assignment-qualification" ariaLabel="Qualification" value={course.id}
          options={courses.map(item => ({ value: item.id, label: item.label }))}
          onChange={setSelectedCourse} />
      </div>
      {viewer.role === "Super User" && !hasOtherStaff && <p className="mini-note" style={{ marginTop: 8 }}>
        No other facilitator accounts are registered yet. Add them above with the Facilitator, Assessor, or Moderator role to include them here.
      </p>}
      {person && <AssignmentForm key={`${person.id}-${course.id}`}
        viewer={viewer} staff={person} people={people} current={assignmentFor(person, assignments)} courseId={course.id} />}
    </> : <p>No facilitators, assessors, or moderators are available yet.</p>}
  </section>;
}

function StaffOption({ profile }: { profile: Profile }) {
  return <span className="assignment-staff-option">
    <Avatar profile={profile} size={22} />
    <span>{profile.name} <small>({isAssignedStaff(profile) ? availableStaffRoles(profile).join(", ") : profile.role})</small></span>
  </span>;
}

function AssignmentForm({ viewer, staff, people, current, courseId }: {
  viewer: Profile; staff: Profile; people: Profile[]; current: StaffAssignment; courseId: string;
}) {
  const [courseAssigned, setCourseAssigned] = useState(current.courseIds.includes(courseId) || !!current.courseAssignments?.[courseId]);
  const currentCourse = current.courseAssignments?.[courseId];
  const [learnerIds, setLearnerIds] = useState(currentCourse?.learnerIds ?? []);
  const [cohortRoles, setCohortRoles] = useState(currentCourse?.cohortRoles ?? {});
  const [selectedCohort, setSelectedCohort] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const toggle = (values: string[], id: string, checked: boolean) => checked ? [...new Set([...values, id])] : values.filter(v => v !== id);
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
  return <form className="staff-assignment-form" onSubmit={async e => {
    e.preventDefault(); setBusy(true); setMessage("");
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
      const courseIds = courseAssigned
        ? [...new Set([...current.courseIds, courseId])]
        : current.courseIds.filter(id => id !== courseId);
      const courseAssignments = { ...(current.courseAssignments ?? {}) };
      const scopedCohortRoles = Object.fromEntries(Object.entries(cohortRoles).map(([cohort, roles]) => [cohort, roles.filter(role => availableRoles.includes(role))]));
      if (courseAssigned) courseAssignments[courseId] = { learnerIds, cohortRoles: scopedCohortRoles };
      else delete courseAssignments[courseId];
      saveStaffAssignment(viewer, staffToSave, { ...current, courseIds, courseAssignments });
      if (cloudEnabled) await flushKey(ASSIGNMENTS_KEY, true);
      setMessage("Assignments saved.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save assignments."); }
    finally { setBusy(false); }
  }}>
    <fieldset className="assignment-section" disabled={busy}><legend>Qualification access</legend>
      <label className={`assignment-course-option${courseAssigned ? " selected" : ""}`}>
        <input type="checkbox" checked={courseAssigned} onChange={event => setCourseAssigned(event.target.checked)} />
        <span>Assign to {getCourses().find(course => course.id === courseId)?.label}</span>
      </label>
      <p className="mini-note">Qualification access can be saved with no learners or cohorts. Choose a qualification above, check this box and save assignments.</p>
    </fieldset>
    <fieldset className="assignment-section" disabled={busy || !courseAssigned}><legend>Roles by cohort <span>select all that apply</span></legend>
      {cohorts.length > 0 ? <div className="assignment-cohort-roles">{cohorts.map(cohort => {
        const selected = (cohortRoles[cohort] ?? []).filter(role => availableRoles.includes(role));
        return <div className="assignment-cohort-role" key={cohort}>
          <strong>{cohort}</strong>
          <div className="assignment-role-options" role="group" aria-label={`Roles for ${staff.name} in ${cohort}`}>
            {STAFF_ASSIGNMENT_ROLES.filter(role => availableRoles.includes(role)).map(role => (
              <label key={role}>
                <input
                  type="checkbox"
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
          <input type="checkbox" checked={learnerIds.includes(key) || learnerIds.includes(p.id)} onChange={e => {
            const remaining = learnerIds.filter(id => id !== p.id && id !== key);
            setLearnerIds(e.target.checked ? [...new Set([...remaining, p.id, key])] : remaining);
          }} /><span className="assignment-learner-line"><strong>{p.name}</strong><small>{cohortLabel ? `(${cohortLabel})` : "(No cohort)"}</small></span>
        </label>;
      })}</div>
      {learners.length === 0 ? <p className="mini-note">No learners are enrolled in this qualification yet. Learner assignments are optional.</p>
        : cohorts.length === 0 && <p className="mini-note">No learners have an explicit cohort ID. Assign them individually or add cohort IDs first.</p>}
    </fieldset>
    <div className="assignment-save-bar"><button className="btn primary" type="submit" disabled={busy}>{busy ? "Saving..." : "Save assignments"}</button>
    {message && <p role="status">{message}</p>}</div>
  </form>;
}
