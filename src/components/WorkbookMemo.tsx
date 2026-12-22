import "./memo-upload-tile.css";
import "./assessment-guide-upload.css";
import { formatWorkbookModelAnswer } from "../lib/workbookMarking";
import { isAdminRole } from "../types";
import { useRef, useState } from "react";
import { Icon } from "../icons";
import type { WorkbookMemoState } from "../store";
import { isStaff, type Profile } from "../types";
import { deleteFile, downloadDoc, getFileUrl, uploadFile } from "../lib/files";
import type { PracticalTaskDocument } from "../types";
import { workbookGuideContext } from "../lib/workbookGuideContext";

export interface WorkbookMemoBlueprint {
  id: string;
  question: string;
  maxMarks: number;
  tasks: { id?: string; task: number; text: string; marks: number; sourceLabel?: string; assessmentSection?: string }[];
}

type MemoApiResponse = { jobId?: string; status?: string; items?: WorkbookMemoState["items"]; model?: string; error?: string };

async function memoRequest(body: Record<string, unknown>, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(25_000);
  const response = await fetch("/api/workbook-memo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  const raw = await response.text();
  let parsed: MemoApiResponse;
  try { parsed = JSON.parse(raw) as MemoApiResponse; }
  catch { throw new Error(response.ok ? "The memo service returned an invalid response." : `The memo could not be processed (${response.status}). Please try again.`); }
  if (!response.ok && response.status !== 202) throw new Error(parsed.error || `The memo could not be processed (${response.status}). Please try again.`);
  return parsed;
}

const pause = (milliseconds: number) => new Promise(resolve => setTimeout(resolve, milliseconds));

/** Balance output work while keeping each outcome and its answer keys together. */
export function memoProcessingGroups(blueprint: WorkbookMemoBlueprint[]) {
  const groups: WorkbookMemoBlueprint[][] = Array.from({ length: Math.min(3, blueprint.length) }, () => []);
  const sizes = groups.map(() => 0);
  for (const outcome of [...blueprint].sort((a, b) => b.tasks.length - a.tasks.length)) {
    const index = sizes.indexOf(Math.min(...sizes));
    groups[index].push(outcome); sizes[index] += outcome.tasks.length;
  }
  return groups;
}

export function WorkbookMemo({ profile, unitId, blueprint, memo, onChange, learnerGuide }: { profile: Profile; unitId: string; blueprint: WorkbookMemoBlueprint[]; memo: WorkbookMemoState; onChange: (next: WorkbookMemoState) => void; learnerGuide?: PracticalTaskDocument }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [stage, setStage] = useState("");
  const [retryFile, setRetryFile] = useState<File>();
  const canManage = isAdminRole(profile.role);
  const hasUnscoredTasks = memo.items.some(item => item.tasks?.some(task => task.marks === 0));
  const hasUnresolvedTasks = memo.items.some(item => item.tasks?.some(task => !task.modelAnswer?.trim() || (task.marks > 0 && !item.criteria.some(criterion => criterion.taskId === task.id))));

  const pick = async (file?: File) => {
    if (!canManage || !file || busy) return;
    if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) { setError("Choose a PDF memo."); return; }
    if (file.size > 10 * 1024 * 1024) { setError("The memo must be 10 MB or smaller."); return; }
    setBusy(true); setError(""); setRetryFile(undefined); setProgress(0); setStage("Uploading memo PDF...");
    const processing = new AbortController();
    let processingTimer: number | undefined;
    let stored: Awaited<ReturnType<typeof uploadFile>> | undefined;
    try {
      stored = await uploadFile(`shared/workbook-memos/${unitId}`, file, pct => {
        setProgress(5 + Math.round(pct * .35));
        setStage(pct === 100 ? "File sent. Waiting for storage confirmation..." : `Uploading memo PDF: ${pct}%`);
      }, { signal: AbortSignal.timeout(45_000), onStage: stage => setStage(stage === "session" ? "Checking your sign-in before uploading..." : "Uploading memo PDF...") });
      if (!blueprint.length) {
        if (memo.file?.path && memo.file.path !== stored.path) void deleteFile(memo.file.path);
        onChange({ ...memo, file: stored, updatedAt: new Date().toISOString() });
        setProgress(100);
        return;
      }
      setStage("PDF uploaded. Reading the memo and learner guide...");
      processingTimer = window.setTimeout(() => processing.abort(), 240_000);
      const cancelled = new Promise<never>((_resolve, reject) => processing.signal.addEventListener("abort", () => reject(processing.signal.reason), { once: true }));
      const [guideContext, memoText] = await Promise.race([Promise.all([
        workbookGuideContext(unitId, learnerGuide),
        (async () => {
          try {
            const { importUnitSource } = await import("../lib/unitSourceImport");
            return await importUnitSource(file);
          } catch { return undefined; } // Scanned/mixed PDFs keep the complete PDF path.
        })(),
      ]), cancelled]);
      // Cloud uploads use a short-lived signed URL, avoiding Vercel's request
      // body limit. Local-only mode falls back to the data URL.
      const fileUrl = memoText ? undefined : await Promise.race([getFileUrl(stored), cancelled]);
      const fileData = fileUrl?.startsWith("data:") ? fileUrl : undefined;
      setProgress(45);
      const groups = memoProcessingGroups(blueprint);
      let completed = 0;
      setStage(`PDF uploaded. Preparing answers with the learner guide (0/${groups.length} groups complete)...`);
      // Bound the whole operation, including time spent waiting on status calls.
      const results = await Promise.all(groups.map(async group => {
        let parsed = await memoRequest({ mode: "extract", unitId, blueprint: group, filename: file.name,
          memoText, fileUrl: memoText || fileData ? undefined : fileUrl, fileData, ...guideContext }, processing.signal);
        while (!parsed.items?.length && parsed.jobId) {
          await pause(1_500);
          processing.signal.throwIfAborted();
          parsed = await memoRequest({ mode: "extract-status", jobId: parsed.jobId, blueprint: group }, processing.signal);
        }
        if (!parsed.items?.length) throw new Error(parsed.error || "No memo answers could be prepared. Please try again.");
        completed++;
        setProgress(45 + Math.round(40 * completed / groups.length));
        setStage(`PDF uploaded. Preparing answers with the learner guide (${completed}/${groups.length} groups complete)...`);
        return parsed;
      }));
      const extracted = results.flatMap(result => result.items ?? []);
      const items = blueprint.map(outcome => extracted.find(item => item.id === outcome.id));
      if (items.some(item => !item)) throw new Error("Some memo outcomes could not be prepared. Your previous memo is unchanged.");
      setProgress(90);
      setStage("Saving memo answers...");
      if (memo.file?.path && memo.file.path !== stored.path) void deleteFile(memo.file.path);
      // In local-only mode uploadFile returns the PDF as a large data URL.
      // It is needed for extraction, but must never be copied into localStorage.
      const persistedFile = stored.path
        ? stored
        : { name: stored.name, type: stored.type, size: stored.size, uploadedAt: stored.uploadedAt };
      onChange({ file: persistedFile, items: items as WorkbookMemoState["items"], model: results[0]?.model, updatedAt: new Date().toISOString() });
      setProgress(100);
    } catch (reason) {
      processing.abort();
      setRetryFile(file);
      if (stored?.path && stored.path !== memo.file?.path) void deleteFile(stored.path);
      setError(reason instanceof Error && (reason.name === "AbortError" || reason.name === "TimeoutError")
        ? stored ? "The PDF uploaded, but preparing the memo took too long. Your previous memo is unchanged. Please retry."
          : "The memo upload timed out while checking sign-in or transferring the file. Your previous memo is unchanged. Retry the upload."
        : reason instanceof Error ? reason.message : "The memo could not be saved.");
    }
    finally { window.clearTimeout(processingTimer); setBusy(false); setStage(""); }
  };

  if (!isStaff(profile.role)) return null;

  const empty = !memo.file && !memo.items.length;
  return <section className={`workbook-memo memo-settings${empty ? " memo-empty-state" : ""}`}>
    {canManage && <input ref={input} hidden type="file" accept="application/pdf,.pdf" aria-label="Upload memo PDF" disabled={busy} onChange={event => { const file=event.target.files?.[0]; event.target.value=""; void pick(file); }}/>}
    {empty && <div className="memo-empty-content memo-upload-compact">
      {!canManage && <div className="memo-upload-tile"><img src="/images/checklist/formative.svg" alt="" width="84" height="84" /><span className="memo-upload-copy"><strong>No memo has been uploaded</strong><small>The marking memo will appear here once it has been uploaded.</small></span></div>}
      {canManage && <button type="button" className="assessment-upload-area memo-upload-tile" disabled={busy} onClick={()=>input.current?.click()}
        onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();if(!busy)void pick(event.dataTransfer.files?.[0]);}}>
        <img src="/images/checklist/formative.svg" alt="" width="84" height="84" /><span className="memo-upload-copy"><strong>No memo has been uploaded</strong><small>Upload a PDF to add the marking memo for this unit.</small><small>Choose a PDF or drop it here. Up to 10 MB.</small></span><span className="memo-upload-action"><Icon name="upload" size={14}/>Upload memo</span>
      </button>}
    </div>}
    {!empty && <header className="workbook-memo-head">
      <img className="memo-heading-art" src="/images/checklist/formative.svg" alt="" width="56" height="56" />
      <div className="memo-heading-copy"><h2>Marking memo</h2>
      {memo.file?.name && <span className="memo-toolbar-file" title={memo.file.name}>{memo.file.name}</span>}</div>
      <div className="memo-settings-actions">
      {canManage && <><button className="btn" type="button" disabled={busy} onClick={()=>input.current?.click()}><Icon name="upload" size={16}/> {busy ? progress < 45 ? "Uploading memo PDF..." : "Preparing memo answers..." : memo.file ? "Replace PDF" : "Upload PDF"}</button></>}
      {memo.file && (memo.file.path || memo.file.data) && <button className="btn ghost" type="button" onClick={()=>void downloadDoc(memo.file!)}><Icon name="download" size={16}/> Download</button>}
      </div>
    </header>}
    {error && <p className="auth-error" role="alert">{error}</p>}
    {error && retryFile && <button type="button" className="btn" disabled={busy} onClick={() => void pick(retryFile)}>Retry memo upload</button>}
    {busy && <p role="status">{stage}</p>}
    {hasUnscoredTasks && <p role="status">Memo accepted. Some questions have no assigned marks. Their answers are saved, but a memo with stated marks is needed before they can receive a score.</p>}
    {hasUnresolvedTasks && <p role="status">Memo saved. Some questions still need a supported answer or marking criteria. Upload the matching learner guide and replace the memo to complete them.</p>}
    {!!memo.items.length && <div className="workbook-memo-ready"><Icon name="checkCircle" size={18}/><div><strong>{hasUnresolvedTasks ? "Memo uploaded — some answers need review" : hasUnscoredTasks ? "Memo uploaded — marks incomplete" : "Memo ready for marking"}</strong><span>{memo.items.length} activities · {memo.items.reduce((sum,item)=>sum+item.criteria.length,0)} marking criteria{memo.updatedAt ? ` · updated ${new Date(memo.updatedAt).toLocaleString()}` : ""}</span></div></div>}
    {!blueprint.length && memo.file && <div className="workbook-memo-ready"><Icon name="checkCircle" size={18}/><div><strong>Memo uploaded</strong><span>{memo.file.name}{memo.updatedAt ? ` · updated ${new Date(memo.updatedAt).toLocaleString()}` : ""}</span></div></div>}
    {!!memo.items.length && <div className="workbook-memo-list">{memo.items.map((item, index)=><details key={item.id}><summary><span className="memo-outcome-number">{index + 1}.</span><span>{item.question}</span><b>{item.maxMarks > 0 ? `${item.maxMarks} marks` : "Marks not specified"}</b></summary>{item.tasks?.length ? <table className="workbook-memo-table workbook-memo-reading"><thead><tr><th>Question and model answer</th><th>Marks</th></tr></thead><tbody>{[...item.tasks].sort((a,b)=>a.task-b.task).map(task=><tr key={task.id}><td><strong>Task {task.task}</strong><span>{task.text}</span><p style={{ whiteSpace: "pre-wrap" }}>{formatWorkbookModelAnswer(task.modelAnswer)}</p></td><td>{task.marks > 0 ? task.marks : "Not specified"}</td></tr>)}</tbody></table> : null}<h4>Marking criteria</h4><table className="workbook-memo-table"><thead><tr><th>Criterion</th><th>Marks</th></tr></thead><tbody>{item.criteria.map(criterion=><tr key={criterion.id}><td>{criterion.text}</td><td>{criterion.marks}</td></tr>)}</tbody></table></details>)}</div>}
  </section>;
}
