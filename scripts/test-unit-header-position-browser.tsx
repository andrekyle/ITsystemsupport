import { createRoot } from "react-dom/client";
import { UnitPage } from "../src/pages/Course";
import "../src/styles.css";
const tick = () => new Promise(resolve => setTimeout(resolve, 100));
function assert(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(message); }
async function test() {
  createRoot(document.getElementById("fixture")!).render(<UnitPage unitId="8252" profile={{ id: "header-test", name: "Test", role: "Super User" } as any} progress={{ units: {} }} toggleActivity={() => {}} saveQuizResult={() => {}} setLogbookField={() => {}} saveExerciseResult={() => {}} navigate={() => {}} />);
  await tick(); await tick();
  const video = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find(el => el.textContent?.trim() === "Video");
  assert(video, "Video tab exists"); video.click(); await tick(); await tick();
  assert(!document.querySelector(".unit-header-toggle"), "Redundant unit/video toggle is removed");
  const panel = document.querySelector<HTMLDetailsElement>("#unit-header-panel");
  assert(panel?.open, "Navigation stays expanded on the Video tab");
  const learning = document.querySelector<HTMLButtonElement>('#unit-nav-trigger-Learning');
  assert(learning && learning.getBoundingClientRect().height > 0, "Learning navigation remains visible");

}
test().then(() => { document.body.dataset.result = "passed"; document.getElementById("result")!.textContent = "PASS: redundant video toggle removed; unit navigation remains visible"; }).catch(error => { document.body.dataset.result = "failed"; document.getElementById("result")!.textContent = String(error.stack || error); });
