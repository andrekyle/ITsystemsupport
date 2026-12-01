import { useState } from "react";
import type { Profile } from "../types";
import { Avatar } from "./Avatar";
import { Select } from "./Select";
import { getCourses } from "../data/courses";
import {
  assignmentFor,
  isAssignedStaff,
  isStaffAssignmentRole,
  saveStaffAssignment,
  staffRolesAreCompatible,
  STAFF_ASSIGNMENT_ROLES,
  useAssignments,
  type StaffAssignment,
  type StaffAssignmentRole,
} from "../lib/assignments";
import { flushKey } from "../lib/sync";
import { ASSIGNMENTS_KEY } from "../lib/assignments";
import { cloudEnabled, supabase } from "../lib/supabase";

export function StaffAssignmentsPanel({ viewer, people }: { viewer: Profile; people: Profile[] }) {
  const assignments = useAssignments();
  const [selected, setSelected] = useState("");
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
    <p>Choose a staff member, then assign their courses and learners.</p></div></div>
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
      {viewer.role === "Super User" && !hasOtherStaff && <p className="mini-note" style={{ marginTop: 8 }}>
        No other facilitator accounts are registered yet. Add them above with the Facilitator, Assessor, or Moderator role to include them here.
      </p>}
      {person && <AssignmentForm key={person.id}
        viewer={viewer} staff={person} people={people} current={assignmentFor(person, assignments)} />}
    </> : <p>No facilitators, assessors, or moderators are available yet.</p>}
  </section>;
}

function StaffOption({ profile }: { profile: Profile }) {
  return <span className="assignment-staff-option">
    <Avatar profile={profile} size={22} />
    <span>{profile.name} <small>({profile.role})</small></span>
  </span>;
}

function AssignmentForm({ viewer, staff, people, current }: {
  viewer: Profile; staff: Profile; people: Profile[]; current: StaffAssignment;
}) {
  const [courseIds, setCourseIds] = useState(current.courseIds);
  const [learnerIds, setLearnerIds] = useState(current.learnerIds);
  const [cohortRoles, setCohortRoles] = useState(current.cohortRoles ?? {});
  const [selectedCohort, setSelectedCohort] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const toggle = (values: string[], id: string, checked: boolean) => checked ? [...new Set([...values, id])] : values.filter(v => v !== id);
  const learners = people.filter(p => p.role === "Learner");
  const cohorts = [...new Set(learners.map(p => p.cohortId?.trim()).filter((id): id is string => !!id))].sort();
  const defaultRole: StaffAssignmentRole = isStaffAssignmentRole(staff.role) ? staff.role : "Facilitator";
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
      saveStaffAssignment(viewer, staffToSave, { courseIds, learnerIds, cohortRoles });
      if (cloudEnabled) await flushKey(ASSIGNMENTS_KEY, true);
      setMessage("Assignments saved.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save assignments."); }
    finally { setBusy(false); }
  }}>
    <fieldset className="assignment-section" disabled={busy}><legend>Assigned courses <span>{courseIds.length} selected</span></legend>
      <div className="assignment-course-grid">{getCourses().map(course => <label key={course.id} className={courseIds.includes(course.id) ? "selected" : ""}>
        <input type="checkbox" checked={courseIds.includes(course.id)} onChange={e => setCourseIds(toggle(courseIds, course.id, e.target.checked))} /><span>{course.label}</span>
      </label>)}</div>
    </fieldset>
    <fieldset className="assignment-section" disabled={busy}><legend>Roles by cohort <span>select all that apply</span></legend>
      {cohorts.length > 0 ? <div className="assignment-cohort-roles">{cohorts.map(cohort => {
        const selected = cohortRoles[cohort] ?? [defaultRole];
        return <div className="assignment-cohort-role" key={cohort}>
          <strong>{cohort}</strong>
          <div className="assignment-role-options" role="group" aria-label={`Roles for ${staff.name} in ${cohort}`}>
            {STAFF_ASSIGNMENT_ROLES.map(role => (
              <label key={role}>
                <input
                  type="checkbox"
                  checked={selected.includes(role)}
                  disabled={!selected.includes(role) && !staffRolesAreCompatible([...selected, role])}
                  onChange={event => setCohortRoles(roles => {
                    const current = roles[cohort] ?? [defaultRole];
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
      })}</div> : <p className="mini-note">Add cohort IDs to learners before assigning staff roles by cohort.</p>}
      {cohorts.length > 0 && <p className="mini-note">A staff member can be a Facilitator and Assessor in the same cohort, but cannot be both an Assessor and Moderator.</p>}
    </fieldset>
    <fieldset className="assignment-section" disabled={busy}><legend>Assigned learners <span>{learners.filter(p => learnerIds.includes(p.id) || (!!p.cloudUserId && learnerIds.includes(p.cloudUserId))).length} of {learners.length}</span></legend>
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
      {cohorts.length === 0 && <p className="mini-note">No learners have an explicit cohort ID. Assign them individually or add cohort IDs first.</p>}
    </fieldset>
    <div className="assignment-save-bar"><button className="btn primary" type="submit" disabled={busy}>{busy ? "Saving..." : "Save assignments"}</button>
    {message && <p role="status">{message}</p>}</div>
  </form>;
}
