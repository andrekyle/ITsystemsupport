import { useState } from "react";
import { Icon } from "../icons";
import type { UnitContent, UnitStandard } from "../types";
import { readBuiltUnit } from "../lib/builtUnits";
import { saveBuiltUnit } from "../lib/useBuiltUnit";
import { importUnitPdf } from "../lib/unitPdfImport";
import { AssessmentUploadPanel } from "./AssessmentUploadPanel";
import { ConfirmModal } from "./Modal";

export const isCustomAssessmentTab = (title: string, hasWorkbook = false) => /\bsummative\b/i.test(title) || hasWorkbook;

export function CustomTabPdfUpload({ unit, tabId, title, content, actionsTarget, active = true }: {
  unit: UnitStandard; tabId: string; title: string; content: UnitContent; actionsTarget?: HTMLElement | null; active?: boolean;
}) {
  const unitId = unit.us;
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const existing = content.editableDocuments?.find(item => item.id === tabId);
  async function removePdf() {
    if (busy) return;
    setError(""); setMessage(""); setBusy("Deleting PDF...");
    try {
      const current = readBuiltUnit(unitId);
      const next = structuredClone(current?.content ?? content);
      next.editableDocuments = (next.editableDocuments ?? []).filter(item => item.id !== tabId);
      await saveBuiltUnit(unitId, {
        revision: crypto.randomUUID(), createdAt: new Date().toISOString(),
        source: current?.source ?? "", content: next, files: current?.files ?? {},
        aiUsed: current?.aiUsed ?? false, planSource: current?.planSource,
      });
      setConfirmDelete(false);
      setMessage("PDF deleted. You can upload another PDF to this tab.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The PDF could not be deleted. Try again.");
    } finally { setBusy(""); }
  }
  async function upload(file?: File) {
    if (!file || busy) return;
    setError(""); setMessage("");
    if (!/\.pdf$/i.test(file.name) || file.type && file.type !== "application/pdf") {
      setError("Choose a PDF document."); return;
    }
    if (!file.size || file.size > 20 * 1024 * 1024) {
      setError("Choose a non-empty PDF up to 20 MB."); return;
    }
    setBusy("Reading PDF...");
    try {
      const document = await importUnitPdf(file, title,
        (done, total) => setBusy(`Preparing tab content: ${done}/${total} pages...`),
        (done, total) => setBusy(`Reading PDF: ${done}/${total} pages...`));
      setBusy("Saving tab content...");
      const current = readBuiltUnit(unitId);
      const next = structuredClone(current?.content ?? content);
      const entry = { id: tabId, title, sourceName: file.name, document };
      next.editableDocuments = [...(next.editableDocuments ?? []).filter(item => item.id !== tabId), entry];
      await saveBuiltUnit(unitId, {
        revision: crypto.randomUUID(), createdAt: new Date().toISOString(),
        source: current?.source ?? "", content: next, files: current?.files ?? {},
        aiUsed: true, planSource: current?.planSource,
      });
      setMessage("PDF content saved to this tab.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The PDF could not be added. Try again.");
    } finally { setBusy(""); }
  }
  if (isCustomAssessmentTab(title, !!existing?.workbook)) return <AssessmentUploadPanel
    unit={unit} content={content} hasAssessment={!!existing} targetTab={{id: tabId, title}} actionsTarget={actionsTarget} hidden={!active} />;
  return <div className="custom-tab-pdf-upload no-print" aria-busy={!!busy}>
    <label className="unit-import-button"><Icon name="upload" size={16} />
      <span>{existing ? "Replace tab PDF" : "Upload tab PDF"}</span>
      <input type="file" accept="application/pdf,.pdf" aria-label={`Upload PDF for ${title}`}
        disabled={!!busy} onChange={event => {
          const file = event.target.files?.[0]; event.target.value = ""; void upload(file);
        }} />
    </label>
    {existing && <button type="button" className="btn ghost sm danger-text" disabled={!!busy}
      onClick={() => { setError(""); setConfirmDelete(true); }}><Icon name="trash" size={16} />Delete PDF</button>}
    <p className="mini-note">{existing?.sourceName ?? "Choose a PDF up to 20 MB to add its content to this tab."}</p>
    {(busy || message) && <p role="status">{busy || message}</p>}
    {error && <p role="alert" className="auth-error">{error}</p>}
    {confirmDelete && <ConfirmModal title={`Delete ${title} PDF?`} danger confirmLabel="Delete" busy={!!busy}
      message={<><p>Remove the uploaded PDF and its content from this tab? The tab and saved learner answers will be kept. The previous document remains in unit version history.</p>{error && <p className="auth-error" role="alert">{error}</p>}</>}
      onConfirm={() => void removePdf()} onCancel={() => setConfirmDelete(false)} />}
  </div>;
}
