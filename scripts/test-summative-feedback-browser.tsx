import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { SummativeFeedbackEditor } from "../src/components/SummativeFeedbackEditor";
import { SummativeAssessmentSource } from "../src/components/SummativeSubmissions";
import { useSummativeFeedback } from "../src/store";
import { builtUnitKey } from "../src/lib/builtUnits";
import { rememberUnitPack } from "../src/lib/unitStorage";
import { courseScopedUnit } from "../src/lib/courseScope";
import type { Profile, ProgressState } from "../src/types";
import "../src/styles.css";
import "../src/design-system.css";
import "../src/pages/poe-layout.css";

const learner: Profile = { id: "feedback-learner", name: "Feedback Learner", role: "Learner", createdAt: "2026-12-30" };
const prefix = "editable-document.summative.learner-workbook.";
const progress: ProgressState = { units: { "8252": { activities: {}, logbook: { [`${prefix}so1.q1.answer`]: "Original student answer", [`${prefix}facilitator-feedback`]: "Earlier remarks" } } } };
const tick = () => new Promise(resolve => setTimeout(resolve, 100));
function assert(value: unknown, message: string) { if (!value) throw new Error(message); }
let saved = 0, closed = 0;
let feedback: ReturnType<typeof useSummativeFeedback>;
function Editor() {
  feedback = useSummativeFeedback(learner.id, "8252");
  return <SummativeFeedbackEditor learner={learner} unitId="8252" progress={progress} onSaved={async () => { saved++; }} onClose={() => { closed++; }} />;
}
const root = createRoot(document.getElementById("fixture")!);
async function test() {
  localStorage.clear();
  rememberUnitPack(builtUnitKey("8252"), JSON.stringify({ revision: "feedback-fixture", files: {}, content: {
    lesson: [], exercises: [], assignments: [], quiz: [], editableDocuments: [{ id: "summative", title: "Summative Assessment", document: { title: "Summative", sections: [] },
      workbook: { title: "Summative Assessment", outcomes: [{ id: "so1", title: "Reports", specificOutcome: 1, learningOutcomes: [], questions: [{ id: "q1", task: 1, text: "Explain reports", marks: 5 }] }] } }],
  } }));
  rememberUnitPack(`itss.unittablayout.${courseScopedUnit("8252")}.shared`, JSON.stringify({ hidden: [], custom: [{ id: "summative", title: "Summative Assessment", text: "" }] }));
  flushSync(() => root.render(<Editor />));
  await tick();
  const change = (label: string, value: string) => {
    const input = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[aria-label="${label}"]`)!;
    assert(input && !input.disabled, `${label} is editable`);
    const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  change("Facilitator feedback & remarks", "Clear and complete evidence");
  change("Actions required", "Attach the final report");
  change("Learner feedback & comments", "Feedback understood");
  change("Facilitator name", "Assigned Facilitator");
  document.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
  await tick();
  [...document.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent === "Save feedback report")!.click();
  await tick(); await tick();
  assert(saved === 1 && closed === 1, "Saving persists before refreshing the PDF and closing");
  assert(feedback.fields[`${prefix}facilitator-feedback`] === "Clear and complete evidence", "Remarks persisted");
  assert(feedback.fields[`${prefix}actions`] === "Attach the final report", "Actions persisted");
  assert(feedback.fields[`${prefix}learner-feedback`] === "Feedback understood", "Learner comments persisted");
  assert(feedback.fields[`${prefix}facilitator-declaration-name`] === "Assigned Facilitator", "Declaration name persisted");
  assert(feedback.fields[`${prefix}requirements-met`] === true, "Assessment judgment persisted");
  assert(feedback.fields[`${prefix}so1.q1.answer`] === undefined, "Student answers are never overwritten by staff feedback");
  flushSync(() => root.render(<SummativeAssessmentSource learner={learner} progress={progress} unitId="8252" onReady={() => {}} />));
  await tick();
  assert(document.querySelector<HTMLTextAreaElement>('[aria-label="Facilitator feedback"]')?.value === "Clear and complete evidence", "PDF source includes updated feedback");
  assert([...document.querySelectorAll("textarea")].some(input => input.value === "Original student answer"), "Original learner response remains intact");
  flushSync(() => root.render(<Editor />));
  await tick();
  change("Actions required", "Discard this draft");
  [...document.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent === "Cancel")!.click();
  assert(feedback.fields[`${prefix}actions`] === "Attach the final report", "Cancel preserves saved feedback");
  document.documentElement.dataset.theme = "light";
  for (const width of [930, 600, 360]) {
    flushSync(() => root.render(<section className="poe-preview-panel" style={{ width, maxWidth: "100vw", left: 0, right: "auto" }}>
      <header><div><strong>US-10135-completed-summative-assessment-original-layout-v4.pdf</strong><span>1.5 MB</span></div>
        <div className="poe-preview-actions"><button className="btn ghost sm poe-edit-feedback">Edit feedback report</button>
          <button className="btn ghost sm poe-edit-feedback">Load latest student answers</button>
          {Array.from({ length: 12 }, (_, i) => <button key={i} aria-label={`Tool ${i}`}>✓</button>)}
        </div></header></section>));
    const header = document.querySelector("header")!;
    const title = header.querySelector("strong")!.getBoundingClientRect();
    const buttons = [...header.querySelectorAll("button")];
    const edit = buttons[0];
    assert(edit.scrollWidth <= edit.clientWidth + 1, "Feedback label fits inside its button");
    assert(edit.getBoundingClientRect().top >= title.bottom, "Actions sit below the filename");
    for (let i = 0; i < buttons.length; i++) {
      const a = buttons[i].getBoundingClientRect();
      assert(a.right <= header.getBoundingClientRect().right + 1, "Toolbar stays within the preview");
      for (const next of buttons.slice(i + 1)) {
        const b = next.getBoundingClientRect();
        assert(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, "Toolbar buttons do not overlap");
      }
    }
  }
  document.body.dataset.result = "passed";
  document.getElementById("result")!.textContent = "PASS: feedback, judgment, actions, learner comments and declaration editing; persistence; PDF source refresh; student answers preserved; cancel";
}
test().catch(error => { document.body.dataset.result = "failed"; document.getElementById("result")!.textContent = String(error.stack || error); });
