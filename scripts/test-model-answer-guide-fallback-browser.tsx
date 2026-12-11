import { useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import handler from "../api/workbook-memo";
import { WorkbookTaskAnswer } from "../src/components/WorkbookTaskAnswer";
import { persistUnitPack, rememberUnitPack, storedUnitPacks } from "../src/lib/unitStorage";

const unitId = "guide-only-model-answer";
const guideText = "Page 7\nA WAN connects networks over large geographical areas using carrier links.";
const answer = "Wide area coverage — A WAN connects networks over large geographical areas (Learner Guide, page 7).";
const task = { id: "wan", task: 1, text: "Explain a WAN.", marks: 0 };
let calls = 0;
function assert(value: unknown, message: string): asserts value {
  if (!value) {
    document.body.dataset.result = "failed";
    document.getElementById("result")!.textContent = message;
    throw Error(message);
  }
}
Object.assign(globalThis, { process: { env: { OPENAI_API_KEY: "test-only" } } });
globalThis.fetch = async (input, init) => {
  if (String(input) === "/api/workbook-memo") {
    const body = JSON.parse(String(init?.body));
    assert(body.items[0].criteria.length === 0, "No memo criteria are supplied");
    assert(!body.items[0].tasks[0].modelAnswer, "No memo model answer is supplied");
    assert(body.learnerGuideText === guideText, "Uploaded guide hydrates before the request");
    return handler(new Request("https://test.invalid/api/workbook-memo", init));
  }
  assert(String(input) === "https://api.openai.com/v1/responses", "Only the upstream AI service is mocked");
  calls++;
  const aiInput = JSON.parse(String(init?.body)).input;
  const inputText = JSON.stringify(aiInput);
  const reference = aiInput[1].content.find((part: { text?: string }) => part.text?.includes("Learner guide ground truth"));
  assert(reference && JSON.parse(reference.text).text === guideText, "Guide content reaches the AI");
  assert(inputText.includes("a memo is not required"), "AI is explicitly instructed to answer from the guide without a memo");
  return Response.json({ output_text: JSON.stringify({ modelAnswer: answer }) });
};
const root = createRoot(document.getElementById("fixture")!);
function Harness() {
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  return <WorkbookTaskAnswer unitId={unitId} profile={{ id: "staff", name: "Staff", role: "Facilitator", createdAt: "2026-12-11" }}
    outcomeId="network" task={task} values={values} valueKey="answer" markKey="mark"
    onChange={(key, value) => setValues(previous => ({ ...previous, [key]: value }))} />;
}
async function reveal() {
  flushSync(() => root.render(<Harness />));
  document.querySelector<HTMLButtonElement>(".workbook-answer-toggle")!.click();
  for (let i = 0; i < 150; i++) {
    if (document.querySelector(".workbook-model-answer")?.textContent?.includes(answer)
      && !document.querySelector<HTMLButtonElement>(".workbook-answer-toggle")!.disabled) return;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw Error(document.getElementById("fixture")!.textContent || "Answer was not displayed");
}
async function test() {
  rememberUnitPack(`itss.workbookmemo.${unitId}.shared`, JSON.stringify({ items: [] }));
  // Persist without priming the in-memory cache, as on a fresh page load.
  await persistUnitPack(`itss.unitbuilder.${unitId}.shared`, JSON.stringify({ revision: "guide-test", files: {},
    content: { lesson: [], exercises: [], assignments: [], quiz: [], learnerGuide: { title: "Uploaded Learner Guide", sourceText: guideText, sections: [] } } }));
  await reveal();
  assert(calls === 1, "A model answer is generated without a memo");
  const shared = (await storedUnitPacks()).find(([key]) => key === `itss.workbookmemo.${unitId}.shared`);
  assert(shared && Object.values(JSON.parse(shared[1]).generatedModelAnswers).includes(answer), "Guide-derived model answer is saved in shared storage");
  flushSync(() => root.render(null));
  await reveal();
  assert(calls === 1, "Reopening reuses the saved guide-derived answer");
  document.body.dataset.result = "passed";
  document.getElementById("result")!.textContent = "PASS: uploaded guide hydration, no-memo model-answer generation, source citation, shared saving and reuse.";
}
test().catch(error => { document.body.dataset.result = "failed"; document.getElementById("result")!.textContent = String(error); });
