import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { WorkbookMarkedAnswer, type WorkbookAnswerMark } from "../src/components/WorkbookMarkedAnswer";
import "../src/styles.css";

const fixture = document.getElementById("fixture")!;
const root = createRoot(fixture);
function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
function check(answer: string, result: WorkbookAnswerMark, pairs: number) {
  flushSync(() => root.render(<WorkbookMarkedAnswer answer={answer} result={result} />));
  assert(fixture.textContent === answer, "Marking preserves the learner's exact answer");
  const ticks = fixture.querySelectorAll<HTMLElement>(".workbook-concept-ticks");
  assert(ticks.length === pairs, `Expected ${pairs} correct concept markers, received ${ticks.length}`);
  for (const tick of ticks) {
    assert(tick.querySelectorAll("svg").length === 2, "Every correct concept has exactly two ticks");
    assert(tick.getAttribute("aria-label") === "Correct concept", "Ticks have an accessible label");
    assert(getComputedStyle(tick).color === "rgb(16, 124, 16)", "Ticks are green");
    assert(getComputedStyle(tick.parentElement!).whiteSpace === "nowrap", "Ticks stay with their concept");
  }
  assert(!fixture.querySelector(".is-incorrect .workbook-concept-ticks"), "Incorrect concepts never receive green ticks");
}
try {
  const answer = "NAC restricts network access.\nCompliant devices can connect.\nAll attacks are impossible.";
  const result = { awarded: 4, maxMarks: 6, feedback: "", correctSegments: ["NAC restricts network access.", "Compliant devices can connect."], incorrectSegments: ["All attacks are impossible."] };
  check(answer, result, 2);
  check(answer, { ...result, correctSegments: [...result.correctSegments, result.correctSegments[0]] }, 2);
  check(answer, { ...result, correctSegments: [answer] }, 0);
  check("Correct definition.\nCorrect explanation.", { awarded: 5, maxMarks: 5, feedback: "" }, 2);
  check("Unclassified answer.", { awarded: 1, maxMarks: 5, feedback: "" }, 0);
  check("Unclassified answer.", { awarded: 0, maxMarks: 0, feedback: "" }, 0);
  check("Saved answer has changed.", { ...result }, 0);
  document.body.dataset.result = "passed";
  document.getElementById("result")!.textContent = "PASS: workbook double ticks, saved marks, incorrect concepts, overlaps, accessibility and responsive wrapping.";
} catch (error) {
  document.body.dataset.result = "failed";
  document.getElementById("result")!.textContent = String(error);
}
