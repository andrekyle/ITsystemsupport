import { createRoot } from "react-dom/client";
import { StudentsPage } from "../src/pages/People";
import { EditingProvider } from "../src/components/EditingSidebar";
import "../src/styles.css";
import "../src/design-system.css";

const viewer = { id: "cancel-viewer", name: "Owner", role: "Super User" as const, createdAt: "2026-01-01" };
const admin = { id: "cancel-admin", name: "Test Admin", role: "Admin" as const, createdAt: "2026-01-01" };
localStorage.setItem("itss.profiles", JSON.stringify([viewer, admin]));
const before = localStorage.getItem("itss.profiles");
createRoot(document.getElementById("fixture")!).render(<EditingProvider><main className="content"><StudentsPage profile={viewer} route={{ page: "students", studentId: admin.id }} navigate={() => {}} /></main></EditingProvider>);
const tick = () => new Promise(resolve => setTimeout(resolve, 100));
function assert(value: unknown, message: string): asserts value { if (!value) throw Error(message); }
async function test() {
  await tick(); await tick();
  document.querySelector<HTMLButtonElement>(".profile-edit")!.click(); await tick(); await tick();
  const input = document.querySelector<HTMLInputElement>("#en-employer")!;
  assert(input, "Admin form opens");
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Unsaved company");
  input.dispatchEvent(new Event("input", { bubbles: true })); await tick();
  const cancel = [...document.querySelectorAll<HTMLButtonElement>(".profile-edit-actions button")].find(button => button.textContent?.trim() === "Cancel");
  assert(cancel && cancel.getClientRects().length, "Cancel is visible at this viewport");
  cancel.scrollIntoView({ block: "center" });
  const rect = cancel.getBoundingClientRect();
  assert(cancel.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)), "Cancel receives pointer input");
  cancel.click();
  for (let i = 0; i < 40 && document.querySelector("#student-enrol-edit"); i++) await tick();
  assert(!document.querySelector("#student-enrol-edit"), "Cancel closes the editor");
  assert(document.querySelector<HTMLElement>(".editing-sidebar")?.hidden, "Cancel removes editing tools");
  assert(localStorage.getItem("itss.profiles") === before, "Cancel does not save changes");
  document.querySelector<HTMLButtonElement>(".profile-edit")!.click(); await tick();
  assert(document.querySelector<HTMLInputElement>("#en-employer")!.value === "", "Reopening discards the cancelled draft");
  document.body.dataset.result = "passed";
  document.getElementById("result")!.textContent = "PASS: admin Cancel closes editor, discards draft, preserves saved data and remains reachable.";
}
test().catch(error => { document.body.dataset.result = "failed"; document.getElementById("result")!.textContent = String(error); });
