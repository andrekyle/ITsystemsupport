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
    assert(document.querySelectorAll(".dashboard-stats .stat-card").length === 6, "All six learner metrics remain visible");
    assert(document.querySelectorAll(".dashboard-dot-column").length > 0, "Module chart uses actual modules");
    const featured = document.querySelector(".dashboard-stats .stat-card:nth-child(2)")!;
    const colorProbe = document.createElement("span");
    colorProbe.style.color = "var(--azure)"; document.body.append(colorProbe);
    assert(getComputedStyle(featured).backgroundColor === getComputedStyle(colorProbe).color, "Featured metric uses the app blue");
    colorProbe.remove();
    assert(getComputedStyle(document.querySelector("main.content")!).backgroundImage === "none", "Dashboard has a neutral background without pastel gradients");
    const surface = document.querySelector<HTMLElement>(".dashboard-surface")!;
    assert(surface.scrollWidth <= surface.clientWidth + 2, "Learner dashboard fits the viewport");
    click("Explore progress"); await tick();
    assert(!document.querySelector<HTMLElement>("#dashboard-panel-learning")!.hidden, "Progress action opens learning details");
    document.querySelector<HTMLElement>('.stat-card[role="button"]')!.dispatchEvent(new KeyboardEvent("keydown", {key:"Enter",bubbles:true}));
    assert(destination === "poe", "POE metric supports keyboard navigation");
    await render(true);
    assert(document.querySelector('.sidebar [data-page="adminDashboard"]'), "Admin retains management navigation");
    document.querySelector<HTMLButtonElement>('.sidebar [data-page="students"]')!.click();
    assert(destination === "students", "Grouped navigation opens the original destination");
    assert(document.querySelectorAll(".admin-tile").length === 8, "All eight admin metrics are retained");
    assert(document.querySelector(".admin-tiles .admin-tile-value")?.textContent === "2", "Admin user count uses saved profiles");
    assert(document.querySelector<HTMLElement>(".admin-overview")!.scrollWidth <= document.querySelector<HTMLElement>(".admin-overview")!.clientWidth + 2, "Admin dashboard fits the viewport");
    click("Explore learning"); await tick();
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
