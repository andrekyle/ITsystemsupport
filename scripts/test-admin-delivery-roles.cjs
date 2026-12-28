const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
function compile(file, dependencies, expose = '') {
  const exports = {};
  const code = ts.transpile(fs.readFileSync(file, 'utf8'), { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX });
  new Function('require', 'exports', code.replaceAll('import.meta.url', '"file:///test/People.tsx"') + expose)(id => dependencies[id] ?? {}, exports);
  return exports;
}
const types = compile('src/types.ts', {});
let states = [], index = 0;
const react = { useEffect() {}, useState(initial) {
  const key = index++;
  if (!(key in states)) states[key] = typeof initial === 'function' ? initial() : initial;
  return [states[key], value => { states[key] = typeof value === 'function' ? value(states[key]) : value; }];
} };
const jsx = (type, props) => ({ type, props });
function all(node, predicate) {
  if (!node) return [];
  if (Array.isArray(node)) return node.flatMap(child => all(child, predicate));
  return [...(predicate(node) ? [node] : []), ...all(node.props?.children, predicate)];
}
function render(component, props) { index = 0; return component(props); }
const Select = () => null;
const pending = [];
let patch, created;
const fields = compile('src/components/StaffRoleFields.tsx', { '../types': types, 'react/jsx-runtime': { jsx, jsxs: jsx } });
const forms = compile('src/pages/People.tsx', {
  react, '../types': types, 'react/jsx-runtime': { jsx, jsxs: jsx }, '../components/Select': { Select },
  '../components/StaffRoleFields': fields,
  '../components/BusyAction': { useBusyAction: () => ({ busy: false, run(action) { const result = action(); pending.push(result); return result; } }) },
  '../lib/cohorts': { cohortIds: () => [] }, '../lib/directory': { fetchCloudDirectory: async () => null },
  '../lib/assignments': { useAssignments: () => ({}), assignmentFor: () => ({ courseIds: [], learnerIds: [] }) },
  '../lib/audit': { logAudit() {} }, '../store': {
    loadProfiles: () => [], assertNoDuplicateProfile() {},
    createProfile(name, role) { created = { id: 'created', name, role }; return created; },
    updateProfile(id, value) { patch = value; },
  },
}, '\nexports.AdminPanel = AdminPanel; exports.AddUser = AddUser;');

async function test() {
  for (const accountRole of ['Admin', 'Super User']) {
    states = [];
    const person = { id: accountRole, name: accountRole, role: accountRole, staffRoles: [] };
    const props = { viewer: { id: 'super', role: 'Super User' }, student: person, onPatch: async value => { patch = value; return true; } };
    let tree = render(forms.AdminPanel, props);
    const switches = () => all(tree, node => node.type === 'input' && types.DELIVERY_ROLES.includes(node.props['aria-label']));
    if (accountRole === 'Admin') {
      assert.equal(switches().length, 0, 'Company administrators do not see delivery-duty switches');
      const accountType = all(tree, node => node.type === Select && node.props.ariaLabel === 'Account type')[0];
      assert.equal(accountType.props.value, 'CompanyAdmin');
      accountType.props.onChange('Admin');
      tree = render(forms.AdminPanel, props);
    } else {
      assert.equal(switches().length, 3);
      assert(switches().every(node => !node.props.checked));
      for (const role of types.DELIVERY_ROLES) {
        switches().find(node => node.props['aria-label'] === role).props.onChange({ target: { checked: true } });
        tree = render(forms.AdminPanel, props);
      }
    }
    const save = async () => { all(tree, node => node.type === 'form' && node.props.id === 'admin-account-details')[0].props.onSubmit({ preventDefault() {} }); await Promise.all(pending.splice(0)); };
    await save();
    assert.equal(patch.role, accountRole, 'Enabling duties preserves administrator access');
    assert.deepEqual(patch.staffRoles, [...types.DELIVERY_ROLES]);
    for (const role of types.DELIVERY_ROLES) {
      const input = switches().find(node => node.props['aria-label'] === role);
      assert(!input.props.disabled, 'Administrators can disable their last delivery role');
      input.props.onChange({ target: { checked: false } }); tree = render(forms.AdminPanel, props);
    }
    await save(); assert.deepEqual(patch.staffRoles, []); assert.equal(patch.role, accountRole);
    states = []; tree = render(forms.AdminPanel, { ...props, student: { ...person, ...patch } });
    assert(all(tree, node => node.type === 'input' && node.props.role === 'switch').every(node => !node.props.checked), 'Administration-only setting survives reload');
  }
  states = [];
  const addProps = { viewer: { id: 'viewer', role: 'Super User' }, profiles: [], onAdded() {} };
  render(forms.AddUser, addProps).props.onClick();
  let tree = render(forms.AddUser, addProps);
  all(tree, node => node.props?.id === 'au-nm')[0].props.onChange({ target: { value: 'New Admin' } });
  all(tree, node => node.type === Select && node.props.ariaLabel === 'Account type')[0].props.onChange('CompanyAdmin');
  tree = render(forms.AddUser, addProps);
  assert.equal(all(tree, node => node.type === fields.StaffRoleFields).length, 0, 'Company admin creation hides delivery duties');
  await tree.props.onSubmit({ preventDefault() {} });
  assert.equal(created.role, 'Admin'); assert.deepEqual(patch.staffRoles, [], 'New admins start with no delivery duties');

  const values = new Map();
  global.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  global.window = { dispatchEvent() {} };
  const access = compile('src/lib/assignments.ts', { '../types': types, '../data/courses': { activeCourseId: () => 'itss' }, './courseEnrolment': { isEnrolledInCourse: () => true } });
  const admin = { id: 'admin', name: 'Admin', role: 'Admin', staffRoles: [...types.DELIVERY_ROLES] };
  access.saveStaffAssignment(admin, admin, { courseIds: ['itss'], learnerIds: [], courseAssignments: { itss: { learnerIds: ['learner'], cohortRoles: { A: ['Facilitator'], B: ['Assessor'], C: ['Moderator'] } } } });
  const assignments = access.readAssignments();
  for (const [cohort, role] of [['A', 'Facilitator'], ['B', 'Assessor'], ['C', 'Moderator']]) assert(access.staffRolesForCohort(admin, cohort, assignments).has(role));
  assert.equal(access.staffRolesForProfile({ ...admin, staffRoles: [] }, assignments).size, 0, 'Disabled roles suppress stale assignments');
  assert.equal(access.canSeeCourse({ ...admin, staffRoles: [] }, 'another-course', assignments), true, 'Admin access is independent of delivery duties');
  assert(types.isCompanyAdministrator({...admin,staffRoles:[]}));
  assert(!types.isCompanyAdministrator({...admin,staffRoles:undefined}), 'Existing unspecified-duty admins keep their workspace');
  assert.equal(types.profileRoleLabel({...admin,staffRoles:[]}), 'Company Administrator');
  for (const page of ['course','module','unit','poe','onboarding','checklist','sectiond','forms']) assert.equal(types.companyAdministratorRoute({page}).page,'dashboard');
  for (const page of types.COMPANY_ADMIN_PAGES) assert.equal(types.companyAdministratorRoute({page}).page,page);
  states = [];
  const panel = compile('src/components/StaffAssignments.tsx', {
    react, '../types': types, 'react/jsx-runtime': { jsx, jsxs: jsx }, './Select': { Select },
    '../lib/assignments': { ...access, useAssignments: () => assignments }, '../data/courses': { activeCourseId: () => 'itss' },
  });
  tree = render(panel.StaffAssignmentsPanel, { viewer: { id: 'super', name: 'Super', role: 'Super User', staffRoles: [] }, people: [{ ...admin, id: 'admin-only', staffRoles: [] }, admin, { id: 'learner', role: 'Learner' }] });
  const form = all(tree, node => node.props?.staffPicker)[0];
  const picker = all(form.props.staffPicker, node => node.type === Select)[0];
  assert(picker.props.options.some(option => option.value === admin.id), 'Staff assignment picker includes admins with delivery roles');
  assert(!picker.props.options.some(option => option.value === 'admin-only'), 'Administration-only admins are excluded');
  assert(!picker.props.options.some(option => option.value === 'super'), 'Administration-only Super Users are excluded');
  assert(!picker.props.options.some(option => option.value === 'learner'));
  console.log('PASS: Admin/Super User role switches, zero-role persistence, admin creation defaults, cohort duties and admin staff picker');
}
test().catch(error => { console.error(error); process.exitCode = 1; });
