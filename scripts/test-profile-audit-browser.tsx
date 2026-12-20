import { createRoot } from "react-dom/client";
import { ProfilePage } from "../src/pages/People";
import { CompliancePage } from "../src/pages/Compliance";
import { ProfileAuditLog } from "../src/components/ProfileAuditLog";
import { auditCsv, logAudit } from "../src/lib/audit";
import type { Profile, Role } from "../src/types";
import "../src/styles.css";

const root = createRoot(document.getElementById("fixture")!);
const tick = () => new Promise(resolve => setTimeout(resolve, 60));
function assert(value: unknown, message: string): asserts value { if (!value) throw Error(message); }
const superUser: Profile = { id: "super", name: "Super User", role: "Super User", createdAt: "2026-01-01" };
const admin: Profile = { id: "admin", name: "Account Admin", role: "Admin", createdAt: "2026-01-01" };
async function renderProfile(profile: Profile) {
  root.render(<ProfilePage profile={profile} onUpdateProfile={() => {}} />); await tick();
}
async function input(value: string) {
  const field = document.querySelector<HTMLInputElement>('[aria-label="Search audit events"] input, input[aria-label="Search audit events"]')!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true })); await tick();
}
async function select(label: string, value: string) {
  const field = document.querySelector<HTMLButtonElement>(`[aria-label="Filter by ${label.toLowerCase()}"]`)!;
  field.click(); await tick();
  const text = value === "super" ? "Super User" : value === "admin" ? "Account Admin" : value;
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(option => option.textContent === text)!;
  assert(option, `${label} dropdown contains the requested option`);
  option.click(); await tick();
  assert(field.getAttribute("aria-expanded") === "false", "Selecting a filter closes the dropdown");
}
const rows = () => document.querySelectorAll(".profile-audit-table tbody tr");
async function test() {
  localStorage.clear();
  const canvas = document.createElement("canvas"); canvas.width = 28; canvas.height = 28;
  const photo = canvas.toDataURL("image/png");
  superUser.avatar = photo;
  logAudit(admin, "account.create", "Created learner account", { id: "learner", name: "New Learner" });
  logAudit(superUser, "auth.signin", "Signed in");
  for (const role of ["Learner", "Facilitator", "Assessor", "Moderator", "Admin"] satisfies Role[]) {
    const profile = { ...admin, role };
    await renderProfile(profile);
    assert(!document.getElementById("profile-tab-audit"), `${role} cannot see the Audit Log tab`);
    assert(!document.getElementById("profile-panel-audit"), `${role} cannot access the audit panel`);
    root.render(<ProfileAuditLog profile={profile} />); await tick();
    assert(!document.querySelector(".profile-audit-log"), `${role} cannot mount the audit component directly`);
    root.render(<CompliancePage profile={profile} progress={{ units: {} }} navigate={() => {}} />); await tick();
    assert(!document.getElementById("compliance-tab-audit") && !document.getElementById("compliance-panel-audit"), `${role} cannot access the log through Compliance`);
  }
  await renderProfile(superUser);
  document.getElementById("profile-tab-audit")!.click(); await tick();
  assert(rows().length === 2, "Super User can see actual recorded events");
  const actorImage = document.querySelector<HTMLImageElement>(".profile-audit-photo");
  assert(actorImage?.src === photo, "Audit rows display the saved actor profile photo");
  assert(document.querySelector(".profile-audit-initials"), "Actors without photos retain initials");
  actorImage.dispatchEvent(new Event("error")); await tick();
  assert(!document.querySelector(".profile-audit-photo"), "Unavailable photos fall back to initials");
  assert(document.querySelector('.profile-audit-summary [role="status"]')?.textContent?.includes("2 actors"), "Distinct actors are counted");
  await input("new learner");
  assert(rows().length === 1 && rows()[0].textContent?.includes("account.create"), "Search includes resource names");
  await input("not recorded");
  assert(document.querySelector(".profile-audit-empty")?.textContent?.includes("No events match"), "Filtered empty state is displayed");
  await input("");
  await select("Action", "auth.signin");
  assert(rows().length === 1 && rows()[0].textContent?.includes("auth.signin"), "Action filter works");
  await select("Actor", "admin");
  assert(rows().length === 0, "Action and actor filters combine");
  const clear = document.querySelector<HTMLButtonElement>(".profile-audit-clear")!; clear.click(); await tick();
  logAudit(admin, "account.role", "Changed learner role"); await tick();
  assert(rows().length === 3, "New events update immediately in the current tab");
  document.querySelector<HTMLButtonElement>(".profile-audit-table th button")!.click(); await tick();
  assert(document.querySelector("th[aria-sort=ascending]"), "Time sorting exposes accessible state");
  let downloaded: Blob | undefined;
  let filename = "";
  const originalCreate = URL.createObjectURL;
  const originalClick = HTMLAnchorElement.prototype.click;
  URL.createObjectURL = blob => { downloaded = blob as Blob; return "blob:test"; };
  HTMLAnchorElement.prototype.click = function () { filename = this.download; };
  try {
    await select("Actor", "super");
    document.querySelector<HTMLButtonElement>(".profile-audit-heading button")!.click(); await tick();
    assert(filename.startsWith("audit-log-") && downloaded, "Export downloads a CSV");
    const csv = await downloaded.text();
    assert(csv.includes("auth.signin") && !csv.includes("account.create"), "CSV contains only filtered records");
  } finally { URL.createObjectURL = originalCreate; HTMLAnchorElement.prototype.click = originalClick; }
  assert(auditCsv([]).startsWith("Timestamp,Actor"), "Empty CSV keeps a header");
  assert(document.documentElement.scrollWidth <= innerWidth, "Audit table scrolls within mobile viewport");
  await renderProfile(admin);
  assert(!document.querySelector(".profile-audit-log"), "Losing Super User access removes mounted audit data");
  localStorage.removeItem("itss.audit.shared");
  root.render(<ProfileAuditLog profile={superUser} />); await tick();
  assert(document.querySelector(".profile-audit-empty")?.textContent?.includes("No audit events yet"), "No events are invented for an empty log");
  logAudit({ id: "legacy-andre", name: "Andre", role: "Super User" }, "quiz.submit", "Historic quiz");
  logAudit({ ...superUser, name: "Andre Snell" }, "auth.signin", "Current account");
  root.render(<ProfileAuditLog profile={{ ...superUser, name: "Andre Snell" }} />); await tick();
  assert(document.querySelectorAll(".profile-audit-photo").length === 2, "Confirmed legacy actor uses the current profile photo");
  assert(document.querySelector('.profile-audit-summary [role="status"]')?.textContent?.includes("1 actor"), "Confirmed legacy actor counts as one person");
  assert([...document.querySelectorAll(".profile-audit-actor")].every(actor => actor.textContent?.includes("Andre Snell")), "Both records show the correct current name");
  assert(localStorage.getItem("itss.audit.shared")?.includes('"actorName":"Andre"'), "Original audit evidence is preserved");
  root.unmount();
  document.body.dataset.result = "passed";
  document.getElementById("result")!.textContent = "PASS: Super User-only profile audit, role changes, real events, search, combined filters, live updates, sorting, CSV export and responsive layout.";
}
test().catch(error => { document.body.dataset.result = "failed"; document.getElementById("result")!.textContent = String(error.stack ?? error); });
