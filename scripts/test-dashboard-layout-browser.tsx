import { createRoot } from "react-dom/client";
import { Sidebar } from "../src/components/Sidebar";
import { Header } from "../src/components/Header";
import { Dashboard } from "../src/pages/Dashboard";
import { AdminDashboardPage } from "../src/pages/AdminDashboard";
import { activeCourse, saveCourse } from "../src/data/courses";
import type { Profile } from "../src/types";
import "../src/styles.css";
import "../src/pages/dashboard-appearance.css";
import "../src/design-system.css";
import '../src/pages/dashboard-cockpit.css';

const root = createRoot(document.getElementById("fixture")!);
const tick = () => new Promise(resolve => setTimeout(resolve, 120));
function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
function click(label: string) {
  const button = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(button => button.textContent?.trim() === label);
  assert(button, `Button exists: ${label}`); button.click();
}
const learner: Profile = { id: "design-learner", name: "Alex Learner", role: "Learner", createdAt: "2026-12-01" };
const admin: Profile = { id: "design-admin", name: "Morgan Admin", role: "Admin", createdAt: "2026-12-01" };
let destination = "";
async function render(isAdmin: boolean, collapsed = innerWidth <= 860) {
  const profile = isAdmin ? admin : learner;
  const route = { page: isAdmin ? "adminDashboard" as const : "dashboard" as const };
  root.render(<div className="app"><Header profile={profile} route={route} theme={document.documentElement.dataset.theme as "light" | "dark"}
    onToggleTheme={() => {}} onToggleSidebar={() => void render(isAdmin, !collapsed)} onSignOut={() => {}} onUpdateProfile={() => {}} onOpenProfile={() => {}} />
    <div className="body"><Sidebar collapsed={collapsed} route={route} progress={{units:{}}} profile={profile} navigate={next => { destination = next.page; }} />
    <main className="content"><div className="content-inner">{isAdmin
    ? <AdminDashboardPage profile={admin} navigate={route => { destination = route.page; }} />
    : <Dashboard profile={learner} progress={{units:{}}} navigate={route => { destination = route.page; }} />
  }</div></main></div></div>);
  await tick(); await tick();
}
async function test() {
  localStorage.setItem("itss.profiles", JSON.stringify([learner, admin]));
  saveCourse({...activeCourse(), learnerIds:[learner.id]});
  for (const theme of ["light", "dark"]) {
    document.documentElement.dataset.theme = theme;
    await render(false);
    assert(!document.querySelector('.sidebar [data-page="adminDashboard"]'), "Learners cannot see admin navigation");
    assert(document.querySelector('.sidebar [aria-current="page"]')?.getAttribute("data-page") === "dashboard", "Current navigation is exposed accessibly");
    assert([...document.querySelectorAll('.sidebar button')].every(button => button.getAttribute('aria-label')), "Collapsed navigation has accessible names");
    assert(document.querySelector('[role=progressbar][aria-label="Overall completion"]'), 'Overall completion is accessible');
    assert(document.querySelector('.cockpit-detail-metrics')?.textContent?.includes('Modules completed'), 'Module counts remain available');
    assert(document.querySelectorAll(".dashboard-dot-column").length > 0, "Module chart uses actual modules");
    assert(document.querySelectorAll('.cockpit-metric').length === 4, 'All four summary metrics are visible');
    assert(!document.querySelector('.dashboard-dot-stack'), 'Progress uses labelled bars instead of decorative dots');
    assert(getComputedStyle(document.querySelector('.cockpit-metric')!).backgroundImage === 'none', 'Metrics use neutral surfaces');
    const surface = document.querySelector<HTMLElement>(".dashboard-surface")!;
    assert(surface.scrollWidth <= surface.clientWidth + 2, "Learner dashboard fits the viewport");
    click("View progress"); await tick();
    assert(!document.querySelector<HTMLElement>("#dashboard-panel-learning")!.hidden, "Progress action opens learning details");
    document.querySelector<HTMLButtonElement>('.cockpit-actions button:nth-child(2)')!.click();
    assert(destination === "poe", "POE metric supports keyboard navigation");
    await render(true);
    assert(document.querySelector('.sidebar [data-page="adminDashboard"]'), "Admin retains management navigation");
    document.querySelector<HTMLButtonElement>('.sidebar [data-page="students"]')!.click();
    assert(destination === "students", "Grouped navigation opens the original destination");
    assert(document.querySelector('.portal-cockpit'), 'Admin has the compact dashboard layout');
    const refreshButton=document.querySelector<HTMLElement>('.cockpit-page-heading .admin-refresh')!;
    assert(refreshButton.getBoundingClientRect().top >= document.querySelector('.cockpit-page-heading')!.getBoundingClientRect().top, 'Refresh stays inside the dashboard heading');
    assert(document.querySelector('.cockpit-detail-metrics')?.textContent?.includes('Total users 2'), 'Admin user count uses saved profiles');
    assert(document.querySelector<HTMLElement>(".admin-overview")!.scrollWidth <= document.querySelector<HTMLElement>(".admin-overview")!.clientWidth + 2, "Admin dashboard fits the viewport");
    click("View learning"); await tick();
    assert(!document.querySelector<HTMLElement>("#admin-dashboard-learning")!.hidden, "Learning charts open");
    assert(document.querySelector<HTMLElement>("#admin-dashboard-overview")!.hidden, "Overview is hidden in the learning view");
    click("People"); await tick();
    assert(!document.querySelector<HTMLElement>("#admin-dashboard-people")!.hidden, "People panel opens");
    click("Overview"); await tick();
    document.querySelector<HTMLElement>("#admin-tab-overview")!.dispatchEvent(new KeyboardEvent("keydown", {key:"ArrowRight",bubbles:true})); await tick();
    assert(document.activeElement?.id === "admin-tab-learning", "Arrow keys move and activate admin tabs");
    click("Overview"); await tick();
  }
  document.documentElement.dataset.theme = "light";
  await tick(); await tick();
  document.body.dataset.result = "passed";
  document.getElementById("result")!.textContent = "PASS: learner and admin cards, saved counts, charts, tabs, keyboard navigation, both themes and viewport fit.";
}
test().catch(error => { document.body.dataset.result = "failed"; document.getElementById("result")!.textContent = String(error.stack ?? error); });
