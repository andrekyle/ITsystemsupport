const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

function compile(file, dependencies, expose = "") {
  const exports = {};
  const code = ts.transpile(fs.readFileSync(file, "utf8"), {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  });
  new Function("require", "exports", code.replaceAll("import.meta.url", '"file:///test/TrackerReport.tsx"') + expose)(id => dependencies[id] ?? {}, exports);
  return exports;
}
const values = new Map();
global.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
global.window = { dispatchEvent() {} };
const types = compile("src/types.ts", {});
let courseId = "itss";
const access = compile("src/lib/assignments.ts", {
  "../types": types, "../data/courses": { activeCourseId: () => courseId },
  "./courseEnrolment": { isEnrolledInCourse: () => true },
});
const admin = { id: "admin", role: "Admin" };
const person = { id: "staff", cloudUserId: "staff-auth", name: "One person", role: "Moderator", staffRoles: [...types.DELIVERY_ROLES] };
const assignment = {
  courseIds: ["itss", "genman"], learnerIds: [],
  courseAssignments: {
    itss: { learnerIds: ["learner-a", "learner-b", "learner-c"], cohortRoles: { A: ["Facilitator"], B: ["Assessor"], C: ["Moderator"] } },
    genman: { learnerIds: ["learner-d"], cohortRoles: { A: ["Moderator"] } },
  },
};
access.saveStaffAssignment(admin, person, assignment);
const saved = access.readAssignments();
for (const [cohort, role] of [["A", "Facilitator"], ["B", "Assessor"], ["C", "Moderator"]]) {
  assert.deepEqual([...access.staffRolesForCohort(person, cohort, saved)], [role]);
  assert.deepEqual([...access.staffRolesForCohort({ ...person, id: "signed-in-copy" }, cohort, saved)], [role]);
}
assert.equal(access.staffRolesForCohort(person, "unknown", saved).size, 0);
assert.equal(access.staffRolesForProfile(person, {}).size, 0, "Account roles alone grant no duties");
assert.deepEqual([...access.staffRolesForProfile(person, saved)], [...types.DELIVERY_ROLES]);
assert.deepEqual([...access.staffRolesForCohort(person, "A", saved, [], "genman")], ["Moderator"], "Same cohort ID in another qualification has separate duties");
assert.deepEqual([...access.staffRolesForProfile(person, {
  [person.id]: { courseIds: ["itss"], learnerIds: [], courseAssignments: { itss: { learnerIds: [], cohortRoles: { A: ["Assessor"] } } } },
})], ["Assessor"], "Primary account role does not become a cohort duty");
const restricted = { ...person, staffRoles: ["Facilitator"] };
assert.equal(access.staffRolesForCohort(restricted, "B", saved).size, 0, "Disabled account roles cannot perform stale assigned duties");
access.saveStaffAssignment(admin, restricted, assignment);
assert.deepEqual(access.readAssignments()[person.id].courseAssignments.genman.cohortRoles.A, [], "Saving removes disabled duties across qualifications");
assert.throws(() => access.saveStaffAssignment(person, person, assignment), /Only administrators/);
assert.throws(() => access.saveStaffAssignment(admin, person, {
  courseIds: ["itss"], learnerIds: [], courseAssignments: { itss: { learnerIds: [], cohortRoles: { A: ["Assessor", "Moderator"] } } },
}), /both an assessor and moderator/);
assert.deepEqual(types.availableStaffRoles({ role: "Assessor" }), [...types.DELIVERY_ROLES], "Existing staff retain cohort assignment options");
assert.deepEqual(types.availableStaffRoles({ role: "Learner", staffRoles: [...types.DELIVERY_ROLES] }), []);
courseId = "unassigned";
assert.equal(access.staffRolesForProfile(person, saved).size, 0);
courseId = "itss";
console.log("Cohort role checks passed: one account, separate cohort/qualification duties, identity aliases, revocation, and administrator-only assignments.");

const jsx = (type, props) => ({ type, props });
let states = [], hookIndex = 0;
const react = { useState(initial) {
  const index = hookIndex++;
  if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
  return [states[index], next => { states[index] = typeof next === "function" ? next(states[index]) : next; }];
} };
function render(component, props) { hookIndex = 0; return component(props); }
function all(node, predicate) {
  if (!node) return [];
  if (Array.isArray(node)) return node.flatMap(item => all(item, predicate));
  return [...(predicate(node) ? [node] : []), ...all(node.props?.children, predicate)];
}
const fields = compile("src/components/StaffRoleFields.tsx", { "../types": types, "react/jsx-runtime": { jsx, jsxs: jsx } });
let changed;
const fieldTree = fields.StaffRoleFields({ value: [...types.DELIVERY_ROLES], onChange: next => { changed = next; } });
const checkboxes = all(fieldTree, node => node.type === "input");
assert.equal(checkboxes.length, 3);
assert(checkboxes.every(node => node.props.checked), "All three roles can be enabled together");
checkboxes[1].props.onChange({ target: { checked: false } });
assert.deepEqual(changed, ["Facilitator", "Moderator"]);
assert(all(fields.StaffRoleFields({ value: ["Assessor"], onChange() {} }), node => node.type === "input")[1].props.disabled, "At least one role is required");

const Select = () => null;
let created, profilePatch;
const forms = compile("src/pages/People.tsx", {
  "../types": types, react: { ...react, useEffect() {} }, "react/jsx-runtime": { jsx, jsxs: jsx },
  "../lib/assignments": { ...access, useAssignments: () => saved },
  "../components/BusyAction": { useBusyAction: () => ({ busy: false, run: action => action() }) },
  "../components/Select": { Select }, "../components/StaffRoleFields": fields,
  "../lib/cohorts": { cohortIds: () => [] }, "../lib/directory": { fetchCloudDirectory: async () => null },
  "../lib/audit": { logAudit() {} }, "../store": {
    loadProfiles: () => [], assertNoDuplicateProfile() {},
    createProfile(name, role) { created = { id: "created", name, role }; return created; },
    updateProfile(id, patch) { profilePatch = patch; },
  },
}, "\nexports.TestAdminPanel = AdminPanel; exports.TestAddUser = AddUser;");
async function testForms() {
  const props = { student: person, viewer: admin, onPatch: async patch => { profilePatch = patch; return true; } };
  states = [];
  const edit = render(forms.TestAdminPanel, props);
  const roleSwitches = tree => all(tree, node => node.type === 'input' && types.DELIVERY_ROLES.includes(node.props['aria-label']));
  assert.deepEqual(roleSwitches(edit).filter(node => node.props.checked).map(node => node.props['aria-label']), [...types.DELIVERY_ROLES]);
  await all(edit, node => node.type === "form")[0].props.onSubmit({ preventDefault() {} });
  assert.deepEqual(profilePatch.staffRoles, [...types.DELIVERY_ROLES], "Edit saves all three roles on one profile");
  for (const role of ['Facilitator','Assessor']) {
    roleSwitches(render(forms.TestAdminPanel, props)).find(node => node.props['aria-label'] === role).props.onChange({ target: { checked: false } });
  }
  await all(render(forms.TestAdminPanel, props), node => node.type === "form")[0].props.onSubmit({ preventDefault() {} });
  assert.equal(profilePatch.role, "Moderator");
  assert.deepEqual(profilePatch.staffRoles, ["Moderator"]);
  states = [];
  const addProps = { viewer: admin, profiles: [], onAdded() {} };
  render(forms.TestAddUser, addProps).props.onClick();
  let add = render(forms.TestAddUser, addProps);
  all(add, node => node.props?.id === "au-nm")[0].props.onChange({ target: { value: "New staff" } });
  all(add, node => node.type === Select && node.props.ariaLabel === "Account type")[0].props.onChange("Facilitator");
  add = render(forms.TestAddUser, addProps);
  assert.deepEqual(all(add, node => node.type === fields.StaffRoleFields)[0].props.value, [...types.DELIVERY_ROLES]);
  await add.props.onSubmit({ preventDefault() {} });
  assert.equal(created.name, "New staff");
  assert.deepEqual(profilePatch.staffRoles, [...types.DELIVERY_ROLES], "Create saves all roles on the same account");
  console.log("Account form checks passed: select all three roles, edit existing roles, and create a single staff account.");
}
function testTracker() {
  const learners = ["A", "B", "C"].map(cohortId => ({ id: `learner-${cohortId.toLowerCase()}`, name: `Learner ${cohortId}`, role: "Learner", cohortId }));
  const course = { id: "itss", meta: { title: "Test qualification" } };
  const records = Object.fromEntries(learners.map((learner, index) => [learner.id, {
    learnerId: learner.id, status: ["draft", "awaiting-assessment", "awaiting-moderation"][index], updatedAt: "2026-12-07", history: [],
  }]));
  let currentAssignments = saved;
  const tracker = compile("src/pages/TrackerReport.tsx", {
    "../types": types, "react/jsx-runtime": { jsx, jsxs: jsx },
    react: { ...react, useMemo: callback => callback(), useEffect() {}, lazy: () => function LazyComponent() {}, Suspense: "Suspense" },
    "../lib/assignments": { ...access, useAssignments: () => currentAssignments },
    "../data/courses": { activeCourse: () => course, activeCourseId: () => course.id, getCourses: () => [course] },
    "../data/course": { POE_SECTIONS: [] }, "../lib/tenant": { TENANT: { name: "Test" } },
    "../lib/courseEnrolment": { isEnrolledInCourse: () => true },
    "../lib/directory": {
      dedupeProfiles: profiles => profiles, mergeProfileWithCloud: profile => profile, remoteOnlyProfiles: () => [],
      cloudProfileIds: profile => new Set([profile.id]), bestPoeDocs: () => ({}), canonicalProfileId: profile => profile.id,
    },
    "../store": { loadProfiles: () => [person, ...learners], poeItemCount: () => 0, usePoeReviews: () => ({ reviews: {} }), useDeliveryWorkflow: () => ({ records }) },
    "./Analytics": { analyse: () => ({ atRisk: false, riskReasons: [], completion: 0, attendanceRate: null }) },
  }).TrackerReportPage;
  states = [];
  let tree = render(tracker, { profile: person });
  const visibleLearners = () => all(tree, node => node.props?.className === "delivery-learner-open").map(node => node.props["aria-label"]);
  assert.deepEqual(visibleLearners(), ["View details for Learner A", "View details for Learner B", "View details for Learner C"], "A primary Moderator account still sees its facilitator and assessor cohorts");
  currentAssignments = { [person.id]: { ...assignment, courseAssignments: { itss: {
    learnerIds: learners.map(learner => learner.id), cohortRoles: { A: [], B: ["Assessor"], C: ["Moderator"] },
  } } } };
  states = [];
  tree = render(tracker, { profile: { ...person, role: "Facilitator" } });
  assert.deepEqual(visibleLearners(), ["View details for Learner B", "View details for Learner C"], "A primary Facilitator account sees both assigned assessment queues");
  const completed = all(tree, node => node.type === "button" && node.props.children === "Completed")[0];
  completed.props.onClick();
  records["learner-b"].status = "awaiting-moderation";
  records["learner-c"].status = "moderated";
  tree = render(tracker, { profile: { ...person, role: "Facilitator" } });
  assert.deepEqual(visibleLearners(), ["View details for Learner B", "View details for Learner C"], "Completed assessment and moderation use each cohort's assigned role");
  console.log("Tracker checks passed: mixed cohort duties and active/completed queues follow assigned roles instead of the original account role.");
}
async function testEmptyQualification() {
  const component = compile('src/components/StaffAssignments.tsx', {
    '../types': types, react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    '../data/courses': { getCourses: () => ['empty', 'second', 'itss', 'genman'].map(id => ({ id, label: `${id} qualification`, meta: { saqaId: id } })) },
    './Select': { Select },
    '../lib/assignments': access,
    '../lib/courseEnrolment': { isEnrolledInCourse: (profile, id) => profile.qualificationId === id },
    '../lib/supabase': { cloudEnabled: false },
  }, '\nexports.TestAssignmentForm = AssignmentForm;');
  states = [];
  const props = { viewer: admin, staff: person, people: [], current: assignment, courseId: 'empty' };
  let tree = render(component.TestAssignmentForm, props);
  all(tree, node => node.type === 'input' && node.props.type === 'checkbox')[0].props.onChange({ target: { checked: true } });
  tree = render(component.TestAssignmentForm, props);
  assert.equal(all(tree, node => node.type === 'button' && node.props.type === 'submit')[0].props.disabled, false);
  await tree.props.onSubmit({ preventDefault() {} });
  const updated = access.readAssignments();
  assert.deepEqual(updated[person.id].courseAssignments.empty, { learnerIds: [], cohortRoles: {} });
  assert.equal(access.canSeeCourse(person, 'empty', updated), true);
  assert.deepEqual(updated[person.id].courseAssignments.itss, assignment.courseAssignments.itss);
  console.log('Empty qualification assignment saves and grants access without changing existing assignments.');
  props.people = [{ id: 'second-learner', name: 'Second learner', role: 'Learner', qualificationId: 'second', cohortId: 'New cohort' }];
  const chooseDetails = id => {
    all(tree, node => node.type === Select && node.props.ariaLabel === 'Qualification details')[0].props.onChange(id);
    tree = render(component.TestAssignmentForm, props);
  };
  chooseDetails('second');
  all(tree, node => node.type === 'input' && node.props.type === 'checkbox')[1].props.onChange({ target: { checked: true } });
  tree = render(component.TestAssignmentForm, props);
  const learnerCheckbox = () => all(tree, node => node.type === 'div' && node.props.className === 'assignment-learner-grid')[0].props.children[0].props.children[0];
  learnerCheckbox().props.onChange({ target: { checked: true } });
  tree = render(component.TestAssignmentForm, props);
  chooseDetails('empty');
  chooseDetails('second');
  assert.equal(learnerCheckbox().props.checked, true, 'Switching qualification details retains unsaved learner choices');
  all(tree, node => node.type === 'input' && node.props.type === 'checkbox')[3].props.onChange({ target: { checked: false } });
  tree = render(component.TestAssignmentForm, props);
  await tree.props.onSubmit({ preventDefault() {} });
  const multiple = access.readAssignments();
  assert.deepEqual(multiple[person.id].courseIds.sort(), ['empty', 'itss', 'second']);
  assert.deepEqual(multiple[person.id].courseAssignments.second.learnerIds, ['second-learner']);
  assert.deepEqual(multiple[person.id].courseAssignments.itss, assignment.courseAssignments.itss);
  assert.equal(multiple[person.id].courseAssignments.genman, undefined);
  assert.equal(access.canSeeCourse(person, 'genman', multiple), false);
  console.log('Multiple qualification selections save together, preserve draft learners across switches, retain other duties, and revoke unchecked access.');
}
testForms().then(testTracker).then(testEmptyQualification).catch(error => { console.error(error); process.exitCode = 1; });
