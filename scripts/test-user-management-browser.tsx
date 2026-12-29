import { createRoot } from "react-dom/client";
import { StudentsPage } from "../src/pages/People";
import { enrolCourseLearners } from "../src/lib/courseEnrolment";
import { availableStaffRoles, companyAdministratorRoute, isCompanyAdministrator, isDeliveryAdmin, profileRoleLabel, type Profile } from '../src/types';
import "../src/styles.css";
import "../src/design-system.css";

document.documentElement.dataset.theme = "light";

localStorage.setItem('itss.profiles', JSON.stringify([
  { id: 'management-admin', name: 'Administrator', role: 'Super User', createdAt: '2026-01-01' },
  { id: 'management-learner', name: 'Test Learner', role: 'Learner', cohortId: '2026', createdAt: '2026-01-01' },
]));
enrolCourseLearners([{ id: 'management-learner', name: 'Test Learner', role: 'Learner', cohortId: '2026', createdAt: '2026-01-01' }]);
const root = createRoot(document.getElementById('fixture')!);
root.render(<StudentsPage
  profile={{ id: 'management-admin', name: 'Administrator', role: 'Super User', createdAt: '2026-01-01' }}
  route={{ page: 'students' }} navigate={() => {}} />);
const tick = () => new Promise(resolve => setTimeout(resolve, 80));
function assert(value: unknown, message: string) { if (!value) throw Error(message); }
async function test() {
  await tick();
  document.getElementById('people-tab-management')!.click(); await tick();
  const actions = Array.from(document.querySelectorAll<HTMLButtonElement>('.management-setting-action'));
  assert(actions.length === 4, 'All four management actions must be present');
  actions[0].click(); await tick();
  const input = document.getElementById('au-nm') as HTMLInputElement;
  assert(input, 'Setup must open account creation');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Draft learner');
  input.dispatchEvent(new Event('input', { bubbles: true })); await tick();
  actions[0].click(); await tick();
  assert(actions[0].getAttribute('aria-expanded') === 'false', 'Close must collapse the form');
  actions[0].click(); await tick();
  assert((document.getElementById('au-nm') as HTMLInputElement).value === 'Draft learner', 'Reopening must preserve draft');
  actions[0].click(); await tick();
  for (const action of actions.slice(1)) {
    action.click(); await tick();
    assert(action.getAttribute('aria-expanded') === 'true', 'Setup must expand the action');
    if (action === actions[2]) {
      const switches = Array.from(document.querySelectorAll<HTMLInputElement>('.assignment-course-grid input[role="switch"]'));
      assert(switches.length > 0, 'Qualification access switches must be present');
      const initial = switches[0].checked;
      switches[0].click(); await tick();
      assert(switches[0].checked !== initial, 'Qualification switch must update access draft');
      switches[0].click(); await tick();
      for (const toggle of switches) {
        const row = toggle.closest('label')!.getBoundingClientRect();
        assert(toggle.getBoundingClientRect().left > row.left + row.width / 2, 'Switches must align on the right');
      }
      assert(document.documentElement.scrollWidth <= window.innerWidth, 'Expanded staff assignments must fit viewport');
    }
    action.click(); await tick();
  }
  assert(document.documentElement.scrollWidth <= window.innerWidth, 'Management panel must fit viewport');
  assert(!document.getElementById('people-tab-summary'), 'Summary tab must be removed');
  document.getElementById('people-tab-online')!.click(); await tick();
  assert(document.querySelector('#people-panel-online .online-person-copy')?.textContent?.includes('Administrator'), 'Online activity must show the current user');
  assert(document.documentElement.scrollWidth <= window.innerWidth, 'Online activity must fit viewport');
  document.getElementById('people-tab-management')!.click(); await tick();
  actions[0].click(); await tick();
  const accountType = document.querySelector<HTMLButtonElement>('[role="combobox"][aria-label="Account type"]')!;
  accountType.click(); await tick();
  const adminOption = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(option => option.textContent?.includes('Admin (managers, owners and finance)'));
  assert(adminOption, 'Delivery business Admin must be selectable');
  adminOption!.click(); await tick();
  assert(!document.querySelector('#au-cohort'), 'Business Admin does not require a learner cohort');
  assert(!document.querySelector('.add-user-form .assignment-role-options'), 'Business Admin does not require assessment duties');
  const adminName = document.getElementById('au-nm') as HTMLInputElement;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(adminName, 'Finance manager');
  adminName.dispatchEvent(new Event('input', {bubbles:true})); await tick();
  document.querySelector<HTMLButtonElement>('[aria-label="Create user"]')!.click(); await tick(); await tick();
  const manager = (JSON.parse(localStorage.getItem('itss.profiles')!) as Profile[]).find(person => person.name === 'Finance manager')!;
  assert(manager && isDeliveryAdmin(manager), 'Created profile retains its delivery kind');
  assert(profileRoleLabel(manager) === 'Admin', 'Business profile is labelled Admin');
  assert(isCompanyAdministrator(manager) && availableStaffRoles(manager).length === 0, 'Management workspace has no assessment or teaching duties');
  assert(companyAdministratorRoute({page:'course'}).page === 'dashboard', 'Management workspace cannot enter the course editor');
  document.getElementById('people-tab-directory')!.click(); await tick();
  assert(document.querySelector('details[aria-label="Delivery"]')?.textContent?.includes('Finance manager'), 'Business Admin appears in Delivery');
  assert(!document.querySelector('details[aria-label="Administrators"]')?.textContent?.includes('Finance manager'), 'Business Admin stays out of administrator directory');
  root.render(<StudentsPage profile={{id:'management-admin',name:'Administrator',role:'Super User',createdAt:'2026-01-01'}} route={{page:'students',studentId:manager.id}} navigate={()=>{}}/>); await tick();
  [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(button=>button.textContent?.includes('Account settings'))!.click(); await tick();
  const editAccountType = document.querySelector<HTMLButtonElement>('[role="combobox"][aria-label="Account type"]')!;
  assert(editAccountType.textContent?.includes('Admin (managers, owners and finance)'), 'Editing preserves the distinct business profile');
  editAccountType.click(); await tick();
  [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(option=>option.textContent?.trim()==='Company Administrator')!.click(); await tick();
  document.querySelector<HTMLFormElement>('#admin-account-details')!.requestSubmit(); await tick(); await tick();
  const changed = (JSON.parse(localStorage.getItem('itss.profiles')!) as Profile[]).find(person=>person.id===manager.id)!;
  assert(!isDeliveryAdmin(changed) && profileRoleLabel(changed)==='Company Administrator', 'Changing account type clears the previous delivery classification');
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: management actions, responsive layout, business Admin creation, delivery grouping and focused access.';
}
test().catch(error => { document.body.dataset.result = 'failed'; document.getElementById('result')!.textContent = String(error); });
