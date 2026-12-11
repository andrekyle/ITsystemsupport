import type { WorkbookMemoItem, WorkbookMemoTask } from "../store";
import { workbookGuideContext } from "./workbookGuideContext";

export async function generateWorkbookModelAnswer(unitId: string | undefined, outcomeId: string, task: WorkbookMemoTask, criteria: WorkbookMemoItem["criteria"]) {
  const guideContext = unitId ? await workbookGuideContext(unitId) : {};
  const response = await fetch("/api/workbook-memo", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode: "model-answer", unitId, ...guideContext,
      items: [{ id: outcomeId, question: task.text, maxMarks: task.marks, tasks: [task], criteria }] }),
  });
  const data = await response.json() as { modelAnswer?: string; error?: string };
  if (!response.ok || !data.modelAnswer?.trim()) throw new Error(data.error || "The model answer could not be prepared. Try View answers again.");
  return data.modelAnswer.trim();
}
