import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AssessmentSubmissionStatus } from "../src/components/AssessmentSubmissionStatus";
import { WORKBOOK_8252 } from "../src/data/workbook8252";
import type { ProgressState } from "../src/types";
import "../src/styles.css";
import "../src/design-system.css";
import "../src/pages/poe-layout.css";

const root = createRoot(document.getElementById("fixture")!);
function assert(value: unknown, message: string) { if (!value) throw new Error(message); }
function render(progress: ProgressState, loading = false) {
  flushSync(() => root.render(<div className="poe-page-content"><div className="card poe-table-card">
    <table className="data poe-table poe-assessment-table"><thead><tr><th>Item</th><th>Evidence</th><th className="poe-submission-cell">Submission</th></tr></thead>
      <tbody><tr><td>Completed workbook (US 8252) — Writing business reports in Retail/Wholesale practices</td><td className="poe-doc-cell">View assessment</td>
        <td className="poe-submission-cell"><AssessmentSubmissionStatus unitId="8252" kind="workbook" progress={progress} loading={loading} /></td></tr></tbody></table>
  </div></div>));
}
try {
  localStorage.clear();
  document.documentElement.dataset.theme = "light";
  render({ units: {} });
  assert(document.querySelector(".poe-submission-status")?.textContent === "Not submitted", "Opening a blank assessment cannot submit it");
  const answers = Object.fromEntries(WORKBOOK_8252.outcomes.flatMap(outcome => outcome.questions.map(question => [`learner-workbook.${outcome.id}.${question.id}.answer`, "Student answer"])));
  const progress = { units: { "8252": { activities: {}, logbook: answers } } };
  render(progress);
  assert(document.querySelector(".poe-submission-status")?.textContent === "Submitted", "All saved learner answers submit the assessment without a PDF preview");
  const cell = document.querySelector<HTMLElement>("tbody .poe-submission-cell")!;
  const status = cell.querySelector<HTMLElement>(".poe-submission-status")!;
  assert(parseFloat(getComputedStyle(cell).paddingLeft) >= 20, `Status has horizontal breathing room: ${getComputedStyle(cell).paddingLeft}, theme=${document.documentElement.dataset.theme}`);
  assert(status.getBoundingClientRect().right <= cell.getBoundingClientRect().right - 10, "Status fits inside its column");
  assert(document.documentElement.scrollWidth <= window.innerWidth, "Narrow tables scroll within the card");
  const last = Object.keys(answers).at(-1)!;
  render({ units: { "8252": { activities: {}, logbook: { ...answers, [last]: " " } } } });
  assert(status.textContent === "Not submitted", "A missing answer prevents submission");
  render(progress, true);
  assert(status.textContent === "Checking…", "Loading answers cannot appear submitted");
  document.body.dataset.result = "passed";
  document.getElementById("result")!.textContent = "PASS: blank, complete, incomplete, loading; padded status and contained table scrolling";
} catch (error) {
  document.body.dataset.result = "failed";
  document.getElementById("result")!.textContent = String(error);
}
