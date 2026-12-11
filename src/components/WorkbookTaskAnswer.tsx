import { useEffect, useRef, useState } from "react";
import type { WorkbookMemoItem, WorkbookMemoTask } from "../store";
import { isStaff, type Profile } from "../types";
import { Icon } from "../icons";
import { WorkbookMarkedAnswer } from "./WorkbookMarkedAnswer";
import { EditingTools } from "./EditingSidebar";
import { formatWorkbookModelAnswer, learnerWorkbookFeedback, resolveWorkbookTask, workbookMarkFingerprint } from "../lib/workbookMarking";
import { workbookGuideContext } from "../lib/workbookGuideContext";
import { generateWorkbookModelAnswer } from "../lib/workbookModelAnswer";

type Values = Record<string, string | boolean>;
type Save = (key: string, value: string | boolean) => void;

interface TaskMark {
  awarded: number;
  maxMarks: number;
  scored?: boolean;
  feedback: string;
  correctSegments?: string[];
  incorrectSegments?: string[];
  answerHash?: string;
}

export function WorkbookTaskAnswer({ profile, outcomeId, task, memoItem, valueKey, markKey, values, onChange, legacyAnswer = "", revealAnswer = false, unitId }: {
  profile: Profile;
  outcomeId: string;
  task: WorkbookMemoTask;
  memoItem?: WorkbookMemoItem;
  valueKey: string;
  markKey: string;
  values: Values;
  onChange: Save;
  legacyAnswer?: string;
  revealAnswer?: boolean;
  unitId?: string;
}) {
  const savedAnswer = String(values[valueKey] ?? legacyAnswer);
  const [answer, setAnswer] = useState(savedAnswer);
  const latestAnswer = useRef(savedAnswer);
  const unsavedDraft = useRef(false);
  const [marking, setMarking] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [showAnswer, setShowAnswer] = useState(revealAnswer);
  const [generatingAnswer, setGeneratingAnswer] = useState(false);
  // Progress is hydrated from IndexedDB/cloud after the workbook first
  // renders. Reflect that late-arriving value instead of leaving the input at
  // the empty snapshot it saw on mount.
  useEffect(() => {
    if (unsavedDraft.current) return;
    latestAnswer.current = savedAnswer;
    setAnswer(savedAnswer);
  }, [savedAnswer]);
  useEffect(() => setShowAnswer(revealAnswer), [revealAnswer]);
  let result: TaskMark | undefined;
  try {
    result = JSON.parse(String(values[markKey] ?? "")) as TaskMark;
  } catch {
    result = undefined;
  }
  const { task: rubricTask, criteria } = resolveWorkbookTask(task, memoItem);
  const hasScoringRubric = rubricTask.marks > 0 && criteria.length > 0
    && Math.abs(criteria.reduce((sum, criterion) => sum + criterion.marks, 0) - rubricTask.marks) < 0.001;
  const modelAnswerKey = `${valueKey}.model-answer`;
  const modelAnswerSource = workbookMarkFingerprint(task.text, { unitId, task: rubricTask, criteria });
  let generatedAnswer = "";
  try {
    const cached = JSON.parse(String(values[modelAnswerKey] ?? ""));
    if (cached.source === modelAnswerSource) generatedAnswer = String(cached.answer ?? "");
  } catch { /* No generated answer for this version of the memo. */ }
  const modelAnswer = rubricTask.modelAnswer?.trim() || task.modelAnswer?.trim() || generatedAnswer;
  const toggleModelAnswer = async () => {
    if (!isStaff(profile.role) || generatingAnswer) return;
    if (showAnswer) { setShowAnswer(false); return; }
    setShowAnswer(true);
    if (rubricTask.modelAnswer?.trim() || task.modelAnswer?.trim()) return;
    setGeneratingAnswer(true);
    setError("");
    try {
      const answer = await generateWorkbookModelAnswer(unitId, outcomeId, rubricTask, criteria);
      onChange(modelAnswerKey, JSON.stringify({ source: modelAnswerSource, answer }));
    } catch (reason) {
      setShowAnswer(false);
      setError(reason instanceof Error ? reason.message : "The model answer could not be prepared.");
    } finally { setGeneratingAnswer(false); }
  };
  const updateAnswer = (next: string) => {
    unsavedDraft.current = true;
    latestAnswer.current = next;
    setAnswer(next);
    try {
      onChange(valueKey, next);
      unsavedDraft.current = false;
      if (error === "This answer could not be saved. Free some browser storage and try again.") setError("");
    } catch {
      setError("This answer could not be saved. Free some browser storage and try again.");
    }
  };
  const mark = async () => {
    if (marking) return;
    if (!answer.trim()) { setError("Enter an answer before marking."); return; }
    setMarking(true);
    setError("");
    try {
      const submittedAnswer = answer;
      onChange(valueKey, submittedAnswer);
      const guideContext = unitId ? await workbookGuideContext(unitId) : {};
      const response = await fetch("/api/workbook-memo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: hasScoringRubric ? "mark" : "check",
          unitId,
          ...guideContext,
          items: [{ id: outcomeId, question: task.text, maxMarks: rubricTask.marks, tasks: [rubricTask], criteria: hasScoringRubric ? criteria : [] }],
          answers: [{ id: outcomeId, answer: submittedAnswer.trim() }],
        }),
      });
      const data = await response.json() as { results?: Array<TaskMark & { id: string }>; error?: string };
      const next = data.results?.[0];
      if (!response.ok || !next) throw new Error(data.error || "The answer could not be marked.");
      if (latestAnswer.current !== submittedAnswer) {
        throw new Error("Your answer changed while it was being marked. Your latest work has been kept. Check your answer again for updated feedback.");
      }
      onChange(markKey, JSON.stringify({ ...next, answerHash: workbookMarkFingerprint(submittedAnswer, { task: rubricTask, criteria, guideContext }) }));
      setEditing(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The answer could not be marked.");
    } finally {
      setMarking(false);
    }
  };
  return <div className="workbook-task-response">
    {result
      ? <WorkbookMarkedAnswer answer={answer} result={result} />
      : <textarea
          aria-label={`Task ${task.task}: ${task.text}`}
          value={answer}
          onChange={event => updateAnswer(event.target.value)}
          onBlur={() => updateAnswer(answer)}
        />}
    <div className="workbook-task-mark-row">
      <EditingTools active={editing} title={`Task ${task.task} answer`}>
        <button type="button" className="btn ghost sm" disabled={marking} onClick={() => void mark()}>
          <Icon name="robot" size={15} /> {marking ? "Checking..." : "Check my answer"}
        </button>
        <button type="button" className="btn ghost sm" disabled={marking} onClick={() => setEditing(false)}>
          Done editing
        </button>
      </EditingTools>
      <span
        hidden={editing}
        className="workbook-task-mark-wrap no-print"
        data-tooltip={hasScoringRubric ? "Mark this answer with AI" : "Check this answer against the learner guide"}
      >
        <button
          type="button"
          className="workbook-task-mark"
          disabled={marking}
          aria-label="Check my answer with AI"
          onClick={() => void mark()}
        >
          <Icon name="robot" size={15} />
          {marking ? "Checking…" : "Check my answer"}
        </button>
      </span>
      {result && <button type="button" className="workbook-task-edit no-print" onClick={() => { onChange(markKey, ""); setEditing(true); }}>Edit answer</button>}
      {isStaff(profile.role) && <button type="button" className="workbook-answer-toggle no-print" aria-expanded={showAnswer} disabled={generatingAnswer} onClick={() => void toggleModelAnswer()}><Icon name={showAnswer ? "eyeOff" : "checkCircle"} size={15} />{generatingAnswer ? "Preparing answers…" : showAnswer ? "Hide answers" : "View answers"}</button>}
      {result && <span className="workbook-task-score">{result.scored === false ? "Answer checked" : `${result.awarded}/${result.maxMarks}`} — {isStaff(profile.role) ? result.feedback : learnerWorkbookFeedback(result)}</span>}
      {error && <span className="workbook-task-notice" role="alert">{error}</span>}
    </div>
    {isStaff(profile.role) && showAnswer && <div className="workbook-model-answer no-print"><strong><Icon name="document" size={15} /> Model answer</strong>{modelAnswer ? <ul>{formatWorkbookModelAnswer(modelAnswer).split(/\n+/).map((line, index) => <li key={index}><Icon name="checkCircle" size={16} /><span>{line}</span></li>)}</ul> : <p role="status">Preparing a model answer from the memo and learner guide…</p>}</div>}
  </div>;
}
