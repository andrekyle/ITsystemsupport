const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
function compile(file, dependencies, expose = '') {
  const exports = {};
  const code = ts.transpile(fs.readFileSync(file, 'utf8'), { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX });
  new Function('require', 'exports', code + expose)(id => dependencies[id] ?? {}, exports);
  return exports;
}
const values = new Map();
global.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
global.window = { dispatchEvent() {} };
const types = compile('src/types.ts', {});
let courseId = 'itss';
const access = compile('src/lib/assignments.ts', {
  '../types': types, '../data/courses': { activeCourseId: () => courseId },
  './courseEnrolment': { isEnrolledInCourse: (person, course) => person.role !== 'Learner' || person.courseId === course },
});
const admin = { id: 'admin', role: 'Admin' };
const staff = { id: 'staff', cloudUserId: 'staff-auth', name: 'Staff', role: 'Facilitator', staffRoles: ['Facilitator'] };
const learner = { id: 'learner', role: 'Learner', courseId: 'itss', cohortId: 'Existing' };
const future = { ...learner, id: 'future', cohortId: 'Future' };
const assignment = { courseIds: ['itss'], learnerIds: ['learner'], courseAssignments: { itss: { learnerIds: ['learner'], cohortRoles: { Existing: ['Facilitator'] } } } };
access.saveStaffAssignment(admin, staff, assignment);
assert.equal(access.canSeeProfile(staff, future, access.readAssignments()), false);
access.saveStaffAssignment(admin, staff, { ...assignment, allCohorts: true });
let saved = access.readAssignments();
assert.equal(saved[staff.id].allCohorts, true);
assert.equal(saved[staff.cloudUserId].allCohorts, true);
assert.equal(access.canSeeProfile(staff, future, saved), true, 'Future cohort needs no additional learner assignment');
assert.equal(access.canSeeProfile(staff, { ...future, courseId: 'genman' }, saved), false, 'Qualification enrolment still required');
assert.equal(access.canSeeCourse(staff, 'genman', saved), false, 'No new qualification access');
assert.equal(access.staffRolesForCohort(staff, 'Future', saved).size, 0, 'Broad viewing grants no assessment duties');
assert.deepEqual([...access.staffRolesForCohort(staff, 'Existing', saved)], ['Facilitator']);
assert.equal(access.assignmentForCourse({ ...staff, role: 'Learner' }, saved, 'itss').allCohorts, undefined);
const aliasOnly = { unrelated: { ...assignment, allCohorts: true } };
assert.notEqual(access.assignmentForKnownProfiles(staff, aliasOnly, [{ ...staff, id: 'unrelated', cloudUserId: undefined }]).allCohorts, true, 'Display-name aliases cannot grant broad access');
assert.notEqual(access.assignmentForCourse(staff, { ...aliasOnly, [staff.id]: { courseIds: [], learnerIds: [], allCohorts: true } }, 'itss', [{ ...staff, id: 'unrelated', cloudUserId: undefined }]).allCohorts, true, 'Broad access requires a qualification assigned to this account');
saved[staff.cloudUserId].allCohorts = false;
assert.equal(access.canSeeProfile(staff, future, saved), false, 'Cloud revocation overrides stale local grant');
access.saveStaffAssignment(admin, staff, { ...assignment, allCohorts: false });
assert.equal(access.canSeeProfile(staff, future, access.readAssignments()), false);
assert.equal(access.canSeeProfile(staff, learner, access.readAssignments()), true, 'Turning off retains explicit assignments');
assert.throws(() => access.saveStaffAssignment(staff, staff, { ...assignment, allCohorts: true }), /Only administrators/);
values.set(access.ASSIGNMENTS_KEY, JSON.stringify({ [staff.id]: { ...assignment, allCohorts: 'true' } }));
assert.notEqual(access.readAssignments()[staff.id].allCohorts, true, 'Only a boolean enables the grant');
access.saveStaffAssignment(admin, staff, assignment);

let states = [], index = 0, patch;
const pending = [];
const jsx = (type, props) => ({ type, props });
const Select = () => null;
const forms = compile('src/pages/People.tsx', {
  react: { useEffect() {}, useState(initial) { const key = index++; if (!(key in states)) states[key] = typeof initial === 'function' ? initial() : initial; return [states[key], value => { states[key] = value; }]; } },
  'react/jsx-runtime': { jsx, jsxs: jsx }, '../types': types,
  '../lib/assignments': { ...access, useAssignments: access.readAssignments },
  '../components/Select': { Select }, '../lib/audit': { logAudit() {} },
  '../components/BusyAction': { useBusyAction: () => ({ busy: false, run(action) { const result = action(); pending.push(result); return result; } }) },
}, '\nexports.AdminPanel = AdminPanel;');
function all(node, predicate) {
  if (!node) return [];
  if (Array.isArray(node)) return node.flatMap(child => all(child, predicate));
  return [...(predicate(node) ? [node] : []), ...all(node.props?.children, predicate)];
}
const props = { student: staff, viewer: admin, onPatch: async value => { patch = value; return true; } };
const render = () => { index = 0; return forms.AdminPanel(props); };
const toggle = tree => all(tree, node => node.props?.id === 'ad-all-cohorts')[0];
const save = async tree => { all(tree, node => node.props?.id === 'admin-account-details')[0].props.onSubmit({ preventDefault() {} }); await Promise.all(pending.splice(0)); };
async function testForm() {
  let tree = render();
  assert.equal(toggle(tree).props.checked, false);
  toggle(tree).props.onChange({ target: { checked: true } }); await save(render());
  assert.equal(access.readAssignments()[staff.cloudUserId].allCohorts, true);
  assert.equal(patch.role, 'Facilitator');
  assert.deepEqual(patch.staffRoles, ['Facilitator']);
  states = []; tree = render(); assert.equal(toggle(tree).props.checked, true, 'Saved toggle survives remount');
  toggle(tree).props.onChange({ target: { checked: false } }); tree = render();
  all(tree, node => node.type === 'button' && node.props.children === 'Cancel')[0].props.onClick();
  assert.equal(toggle(render()).props.checked, true, 'Cancel restores saved setting');
  tree = render(); all(tree, node => node.type === Select)[0].props.onChange('Learner'); await save(render());
  assert.equal(access.readAssignments()[staff.cloudUserId].allCohorts, false, 'Changing to Learner removes the broad grant');
  console.log('PASS: all-cohort access, future cohorts, qualification scope, role separation, strict parsing, aliases, revocation, admin-only saves, and account toggle save/reload/cancel.');
}
testForm().catch(error => { console.error(error); process.exitCode = 1; });
