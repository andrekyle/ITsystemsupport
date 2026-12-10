import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { WorkbookMarkedAnswer, type WorkbookAnswerMark } from "../src/components/WorkbookMarkedAnswer";
import "../src/styles.css";

const fixture = document.getElementById("fixture")!;
const root = createRoot(fixture);
function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
function check(answer: string, result: WorkbookAnswerMark, pairs: number, answerTick = true) {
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
  const credit = fixture.querySelector<HTMLElement>('.workbook-answer-ticks');
  assert(!!credit === answerTick, 'Answer marker reflects actual credited work');
  if (credit) {
    assert(getComputedStyle(credit).color === 'rgb(16, 124, 16)', 'Answer ticks are green');
    assert(credit.querySelectorAll('svg').length === 2, 'Credited answers display two clear ticks');
    const box = credit.getBoundingClientRect();
    const answerBox = fixture.querySelector('.workbook-marked-answer')!.getBoundingClientRect();
    assert(box.width > 0 && box.right <= answerBox.right, 'Ticks remain visible inside the answer on narrow screens');
  }
}
try {
  const answer = "NAC restricts network access.\nCompliant devices can connect.\nAll attacks are impossible.";
  const result = { awarded: 4, maxMarks: 6, feedback: "", correctSegments: ["NAC restricts network access.", "Compliant devices can connect."], incorrectSegments: ["All attacks are impossible."] };
  check(answer, result, 2);
  check(answer, { ...result, correctSegments: [...result.correctSegments, result.correctSegments[0]] }, 2);
  check(answer, { ...result, correctSegments: [answer] }, 2);
  check(answer, { ...result, awarded: 6, correctSegments: [] }, 2);
  check(answer, { ...result, correctSegments: [], awarded: 2 }, 0);
  check(answer, { ...result, incorrectSegments: [], correctSegments: [answer] }, 3);
  const auditLines = [
    'Criterion 1: Audit trails maintain a record of system activity by both system and application processes and by user activity of systems and applications.',
    'Criterion 2: An audit trail is a series of records of computer events, about an operating system, an application, or user activities.',
    'Criterion 3: Auditing is a review and analysis of management, operational, and technical controls.',
    'Criterion 4: Audit trails improve the auditability of the computer system.',
    'Criterion 5: Audit trails may be used as either a support for regular system operations or a kind of insurance policy or both.',
  ];
  const auditAnswer = auditLines.join('\n');
  const auditMark = { awarded: 5, maxMarks: 5, feedback: '', incorrectSegments: [auditLines[2].slice('Criterion 3: '.length)] };
  check(auditAnswer, auditMark, 4);
  check(auditAnswer, { ...auditMark, correctSegments: [auditAnswer] }, 4);
  check("Correct definition.\nCorrect explanation.", { awarded: 5, maxMarks: 5, feedback: "" }, 2);
  check("Unclassified answer.", { awarded: 1, maxMarks: 5, feedback: "" }, 0);
  check("Unclassified answer.", { awarded: 0, maxMarks: 0, feedback: "" }, 0, false);
  check("", { awarded: 2, maxMarks: 4, feedback: "Old saved mark" }, 0, false);
  check("Saved answer has changed.", { ...result }, 0, false);
  check("Supported learner answer.", { awarded: 0, maxMarks: 0, scored: false, feedback: "Checked against the learner guide", correctSegments: ["Supported learner answer."] }, 1);
  check("Incorrect learner answer.", { awarded: 0, maxMarks: 4, feedback: "Revise this answer", incorrectSegments: ["Incorrect learner answer."] }, 0, false);
  check("Different Values\nCompetition\nMisunderstandings\nFighting", { awarded: 0, maxMarks: 0, scored: false, feedback: "Checked",
    correctSegments: ["different values", "competition", "misunderstandings"], incorrectSegments: ["fighting"] }, 3);
  document.body.dataset.result = "passed";
  document.getElementById("result")!.textContent = "PASS: workbook double ticks, saved marks, incorrect concepts, overlaps, accessibility and responsive wrapping.";
} catch (error) {
  document.body.dataset.result = "failed";
  document.getElementById("result")!.textContent = String(error);
}
