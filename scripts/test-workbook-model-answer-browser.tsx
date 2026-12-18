import { useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import handler from "../api/workbook-memo";
import { WorkbookTaskAnswer } from "../src/components/WorkbookTaskAnswer";
import type { Role } from "../src/types";
import { rememberUnitPack, storedUnitPacks } from "../src/lib/unitStorage";
import { generateWorkbookModelAnswer } from "../src/lib/workbookModelAnswer";

const task = { id: "wan", task: 3, text: "Explain wide area networks.", marks: 10, modelAnswer: "" };
const memo = { id: "networks", question: task.text, maxMarks: 10, tasks: [task],
  criteria: [{ id: "c1", taskId: task.id, text: "WANs connect networks over large geographical areas using carrier links.", marks: 10 }] };
const modelAnswer = "Wide area coverage — WANs connect networks over large geographical areas.\nCarrier links — WANs use carrier links to connect those networks.";
const root = createRoot(document.getElementById("fixture")!);
let calls = 0, fail = false;
let saved: Record<string, string | boolean> = { answer: "gggh", mark: JSON.stringify({ awarded: 0, maxMarks: 10, feedback: "Review WANs." }) };
function assert(value: unknown, message: string): asserts value { if (!value) throw Error(message); }
Object.assign(globalThis, { process: { env: { OPENAI_API_KEY: "test-only" } } });
globalThis.fetch = async (input, init) => {
  if (String(input) === "/api/workbook-memo") return handler(new Request("https://test.invalid/api/workbook-memo", init));
  assert(String(input) === "https://api.openai.com/v1/responses", "Only the AI service is mocked");
  calls++;
  const body = JSON.parse(String(init?.body));
  assert(JSON.stringify(body.input).includes(memo.criteria[0].text), "Uploaded memo criteria reach AI generation");
  assert(JSON.stringify(body.input).includes("Key point — explanation"), "AI receives the requested label and explanation format");
  assert(!JSON.stringify(body.input).includes("gggh"), "Generation does not use the learner response as source material");
  return Response.json({ output_text: JSON.stringify({ modelAnswer: fail ? "" : modelAnswer }) });
};
function Harness({ role = "Facilitator", answer = "" }: { role?: Role; answer?: string }) {
  const [values, setValues] = useState(saved);
  return <WorkbookTaskAnswer unitId="114046" profile={{ id: "test", name: "Test", role, createdAt: "2026-12-10" }}
    outcomeId={memo.id} task={task} memoItem={{ ...memo, tasks: [{ ...task, modelAnswer: answer }] }}
    valueKey="answer" markKey="mark" values={values} onChange={(key, value) => setValues(current => (saved = { ...current, [key]: value }))} />;
}
const toggle = () => document.querySelector<HTMLButtonElement>(".workbook-answer-toggle")!;
async function waitFor(check: () => boolean) {
  for (let i = 0; i < 100; i++) { if (check()) return; await new Promise(resolve => setTimeout(resolve, 20)); }
  throw Error(document.getElementById("fixture")?.textContent || "Timed out");
}
async function test() {
  rememberUnitPack("itss.workbookmemo.114046.shared", JSON.stringify({ items: [memo], model: "existing-model" }));
  rememberUnitPack("itss.workbookmemo.custom-other.114046.shared", JSON.stringify({ items: [] }));
  const before = calls;
  const unsupported = await handler(new Request("https://test.invalid/api/workbook-memo", { method: "POST",
    body: JSON.stringify({ mode: "model-answer", items: [{ ...memo, criteria: [] }] }) }));
  assert(unsupported.status === 400 && calls === before, "Missing reference material is rejected before calling AI");
  flushSync(() => root.render(<Harness />));
  assert(toggle().textContent === "View answers", "Marked tasks retain View answers when memo model answer is blank");
  toggle().click();
  await waitFor(() => document.querySelectorAll(".workbook-model-answer li").length === 2 && !toggle().disabled);
  assert(calls === 1 && saved["answer.model-answer"], "Generated answer is saved");
  const panel = document.querySelector<HTMLElement>(".workbook-model-answer")!;
  assert(panel.querySelector("h4")?.textContent === "Model answer", "Panel has the model answer heading");
  assert(panel.querySelectorAll("li").length === 2, "Each complete point occupies one checkmarked row");
  assert(panel.querySelectorAll("li svg").length === 2, "Every point has a check icon");
  assert(saved.answer === "gggh" && String(saved.mark).includes('"awarded":0'), "Revealing a model answer preserves the learner response and mark");
  flushSync(() => root.render(null));
  flushSync(() => root.render(<Harness />));
  toggle().click();
  await waitFor(() => !!document.querySelector(".workbook-model-answer"));
  assert(calls === 1, "Reopening uses the saved generated answer");
  const shared = (await storedUnitPacks()).find(([key]) => key === "itss.workbookmemo.114046.shared");
  assert(shared && Object.values(JSON.parse(shared[1]).generatedModelAnswers).includes(modelAnswer), "Model answer is durable shared workbook content");
  assert(JSON.parse(shared[1]).items[0].id === memo.id && JSON.parse(shared[1]).model === "existing-model", "Saving a model answer preserves the existing memo");
  saved = { answer: "Another person's response" };
  flushSync(() => root.render(null));
  flushSync(() => root.render(<Harness role="Assessor" />));
  toggle().click();
  await waitFor(() => document.querySelectorAll(".workbook-model-answer li").length === 2 && !toggle().disabled);
  assert(calls === 1, "A different staff member reuses the shared answer without an AI request or the first person's progress");
  assert(saved.answer === "Another person's response", "Sharing model answers preserves each person's response");
  flushSync(() => root.render(<Harness role="Learner" />));
  assert(!document.querySelector(".workbook-model-answer,.workbook-answer-toggle"), "Role switch hides the generated answer");
  flushSync(() => root.render(null));
  flushSync(() => root.render(<Harness answer={"- Official memo answer\n– - Cost: Keep wide-area connections and in-text dashes."} />));
  toggle().click();
  await waitFor(() => !!document.querySelector(".workbook-model-answer"));
  assert(document.querySelector(".workbook-model-answer")?.textContent?.includes("Official memo answer") && calls === 1, "Existing memo answers take precedence without an AI request");
  const officialPoints = [...document.querySelectorAll(".workbook-model-answer li span")].map(point => point.textContent);
  assert(officialPoints[0] === "Official memo answer" && officialPoints[1] === "Cost: Keep wide-area connections and in-text dashes.", "Leading dashes are removed while punctuation inside the answer is preserved");
  const paragraph = "Network standards ensure networks are reliable and efficient. There are two main types: de facto and de jure. De facto standards develop informally; an example is SNA. De jure standards are developed through formal research and regulation. (Learner Guide, pages 7-8) Computer networks can be classified by topology. Common topologies include bus, ring and star. (Learner Guide, pages 8-16)";
  flushSync(() => root.render(<Harness answer={paragraph} />));
  const paragraphPoints = [...document.querySelectorAll(".workbook-model-answer li span")].map(point => point.textContent);
  assert(paragraphPoints.length === 6, "A saved paragraph is displayed as six separate checkmarked points without regenerating it");
  assert(paragraphPoints[3]?.endsWith("(Learner Guide, pages 7-8)"), "Source citations stay with the preceding explanation");
  assert(paragraphPoints.join(" ") === paragraph, "Splitting a paragraph preserves every fact and citation in order");
  assert(document.querySelectorAll(".workbook-model-answer li svg").length === 6, "Each paragraph point receives its own checkmark");
  flushSync(() => root.render(<Harness answer={"Examples include e.g. Ethernet and Wi-Fi. Dr. Smith uses IEEE 802.3 (Ethernet). Visit https://example.com for details."} />));
  const technicalPoints = [...document.querySelectorAll(".workbook-model-answer li span")].map(point => point.textContent);
  assert(technicalPoints.length === 3, "Abbreviations, network standard numbers, parentheses and URLs stay intact");
  flushSync(() => root.render(<Harness answer={"Coverage — WANs span large areas. Carrier links connect them.\nStandards — Follow the official specifications."} />));
  assert(document.querySelectorAll(".workbook-model-answer li").length === 2, `Existing labelled points keep their supporting sentences together: ${document.querySelector(".workbook-model-answer")?.textContent}`);
  rememberUnitPack("itss.workbookmemo.114046.shared", JSON.stringify({ items: [] }));
  saved = { answer: "gggh" }; fail = true;
  flushSync(() => root.render(null));
  flushSync(() => root.render(<Harness />));
  toggle().click();
  await waitFor(() => !!document.querySelector('[role="alert"]'));
  assert(toggle().textContent === "View answers" && !toggle().disabled, "Unsupported generation can be retried");
  assert(!saved["answer.model-answer"], "Unsupported output is not saved");
  fail = false; toggle().click();
  await waitFor(() => document.querySelectorAll(".workbook-model-answer li").length === 2);
  const previousCalls = calls;
  await generateWorkbookModelAnswer("114046", memo.id, { ...task, text: "Explain WAN carrier links." }, memo.criteria);
  assert(calls === previousCalls + 1, "Changing the question generates a fresh model answer");
  localStorage.setItem("itss.activeCourse", "custom-other");
  await generateWorkbookModelAnswer("114046", memo.id, task, memo.criteria);
  assert(calls === previousCalls + 2, "Another qualification has independent model answers");
  localStorage.removeItem("itss.activeCourse");
  document.body.dataset.result = "passed";
  document.getElementById("result")!.textContent = "PASS: durable shared model answers, reuse by another staff member, memo preservation, question/qualification isolation, role guard and generation retry.";
}
test().catch(error => { document.body.dataset.result = "failed"; document.getElementById("result")!.textContent = String(error); });
