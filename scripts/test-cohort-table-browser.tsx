import { createRoot } from "react-dom/client";
import { CohortLearnerTable, type CohortLearnerRow } from "../src/components/CohortLearnerTable";
import { StudentsPage } from "../src/pages/People";
import { enrolCourseLearners } from "../src/lib/courseEnrolment";
import type { Profile } from "../src/types";
import "../src/styles.css";
import "../src/design-system.css";

const root = createRoot(document.getElementById("fixture")!);
const tick = () => new Promise(resolve => setTimeout(resolve, 100));
function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
function button(label: string) {
  const found = document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  assert(found, `Button exists: ${label}`); return found;
}
const rows: CohortLearnerRow[] = Array.from({length:7}, (_, index) => ({
  profile:{id:`learner-${index}`,name:`Learner ${index + 1}`,role:"Learner",cohortId:"ITSS-2026",createdAt:"2026-12-01",lastLogin:`2026-12-${String(index + 10).padStart(2,"0")}T10:00:00Z`},
  evidenceCount:index + 1, activity:{label:index === 0 ? "Online now" : "Active this week",tone:index === 0 ? "done" : "progress"},
}));
let opened = "";
async function render(data = rows, showEvidence = true) {
  root.render(<CohortLearnerTable cohort="ITSS-2026" rows={data} showEvidence={showEvidence} evidenceTotal={10} onOpen={id => { opened = id; }} />);
  await tick();
}
async function test() {
  for (const theme of ["light","dark"]) {
    document.documentElement.dataset.theme = theme;
    root.render(<div />); await tick(); await render();
    assert(document.querySelectorAll("tbody tr").length === 5, "Default page shows five learners");
    assert(document.querySelector(".cohort-page-range")?.textContent === "1–5 of 7 learners", "Footer shows the actual range and total");
    button("Next page of ITSS-2026").click(); await tick();
    assert(document.querySelectorAll("tbody tr").length === 2, "Final page shows remaining learners");
    assert(button("Next page of ITSS-2026").disabled, "Next is disabled on the last page");
    button("Previous page of ITSS-2026").click(); await tick();
    const size = document.querySelector<HTMLSelectElement>("select")!;
    size.value = "10"; size.dispatchEvent(new Event("change", {bubbles:true})); await tick();
    assert(document.querySelectorAll("tbody tr").length === 7, "Page size updates the visible count");
    const evidenceSort = Array.from(document.querySelectorAll<HTMLButtonElement>("th button")).find(el => el.textContent?.trim() === "Evidence")!;
    evidenceSort.click(); await tick();
    assert(document.querySelector("tbody tr")?.textContent?.includes("Learner 7"), "Evidence sorts descending on first click");
    evidenceSort.click(); await tick();
    assert(document.querySelector("tbody tr")?.textContent?.includes("Learner 1"), "Evidence sort reverses");
    const progress = document.querySelector<HTMLProgressElement>("progress")!;
    assert(progress.value === 1 && progress.max === 10, "Progress reflects the supplied document count and total");
    button("Open Learner 1's portfolio").click();
    assert(opened === "learner-0", "Portfolio action opens the correct learner");
    const shell = document.querySelector<HTMLElement>(".cohort-table-shell")!;
    assert(shell.getBoundingClientRect().right <= innerWidth + 1, "Table container stays within the viewport");
    if (innerWidth < 600) assert(document.querySelector<HTMLElement>(".cohort-table-scroll")!.scrollWidth > shell.clientWidth, "Mobile table scrolls horizontally");
    await render(rows,false);
    assert(!document.querySelector("progress"), "Portfolio progress is hidden without staff evidence access");
    assert(!Array.from(document.querySelectorAll("th")).some(el => el.textContent?.includes("Evidence")), "Restricted evidence column is omitted");
  }
  // Verify the table is connected to the real cohort directory.
  const admin:Profile = {id:"cohort-admin",name:"Admin",role:"Super User",createdAt:"2026-12-01"};
  const otherAdmin:Profile = {id:"other-admin",name:"Sam Administrator",role:"Admin",createdAt:"2026-12-01"};
  localStorage.setItem("itss.profiles", JSON.stringify([admin,otherAdmin,...rows.map(row=>row.profile)]));
  enrolCourseLearners(rows.map(row=>row.profile));
  document.documentElement.dataset.theme = "light";
  root.render(<StudentsPage profile={admin} route={{page:"students"}} navigate={route=>{opened=route.studentId ?? "";}} />);
  await tick(); await tick();
  const group = document.querySelector<HTMLDetailsElement>('.people-directory-group[aria-label="Learners by cohort"]');
  assert(group, "Learner directory group exists"); group.open=true;
  const cohort=document.querySelector<HTMLDetailsElement>('.people-directory-cohort[aria-label="ITSS-2026 learners"]');
  assert(cohort, "Real cohort exists"); cohort.open=true; await tick();
  assert(cohort.querySelectorAll("tbody tr").length === 5, "Real cohort renders the paginated table");
  assert(cohort.querySelector("th button")?.textContent?.trim() === "ITSS-2026", "Cohort name shares the learner column header row");
  button("Open Learner 1's portfolio").click();
  assert(opened === "learner-0", "Integrated table preserves student navigation");
  button("Collapse ITSS-2026").click(); await tick();
  assert(!cohort.open, "Combined cohort header can collapse the cohort");
  cohort.querySelector<HTMLElement>("summary")!.click(); await tick();
  assert(cohort.open, "Cohort can reopen after collapsing from its table header");
  const admins = document.querySelector<HTMLDetailsElement>('.people-directory-group[aria-label="Admins"]');
  assert(admins, "Admin directory exists"); admins.open = true; await tick();
  assert(admins.querySelector("th button")?.textContent?.trim() === "Admins", "Admin title shares the column header row");
  assert(admins.querySelector(".cohort-page-range")?.textContent?.includes("administrators"), "Admin pagination uses correct labels");
  assert(!admins.querySelector("progress"), "Admin table omits learner evidence columns");
  button("Open Sam Administrator's profile").click();
  assert(opened === "other-admin", "Admin table opens the correct administrator profile");
  button("Collapse Admins").click(); await tick();
  assert(!admins.open, "Combined admin header can collapse the section");
  admins.querySelector<HTMLElement>("summary")!.click(); await tick();
  assert(admins.open, "Admin section can reopen after collapsing from the table header");
  document.body.dataset.result = "passed";
  document.getElementById("result")!.textContent = "PASS: sorting, page size, pagination, progress counts, staff-only evidence, profile navigation, cohort integration and responsive scrolling in both themes.";
}
test().catch(error=>{document.body.dataset.result="failed";document.getElementById("result")!.textContent=String(error.stack ?? error);});
