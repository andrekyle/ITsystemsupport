import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Profile, ProgressState, UnitStandard } from "../types";
import { MODULES } from "../data/course";
import { getContent } from "../data/content";
import { useBuiltUnit } from "../lib/useBuiltUnit";
import { Icon } from "../icons";
import { FitSheet } from "./FitSheet";
import { UnitAssessmentDocument } from "./UnitAssessmentDocument";
import { useSummativeFeedback, useUnitTabLabels, useUnitTabLayout } from "../store";


function UnitSummative({ unit, learner, progress, open, onOpen, onClose, editable }: { unit: UnitStandard; learner: Profile; progress: ProgressState; open: boolean; onOpen: () => void; onClose: () => void; editable: boolean }) {
  const built = useBuiltUnit(unit.us);
  const content = built?.content ?? getContent(unit.us);
  const [tabLayout] = useUnitTabLayout(unit.us);
  const [tabLabels] = useUnitTabLabels(unit.us);
  const feedback = useSummativeFeedback(learner.id, unit.us);
  const [saveStatus, setSaveStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const saveFeedback = async () => {
    if (saving) return;
    setSaving(true);
    setSaveStatus("Saving…");
    try { await feedback.save(); setSaveStatus("Feedback saved."); }
    catch (error) { setSaveStatus(error instanceof Error ? error.message : "Feedback could not be saved."); }
    finally { setSaving(false); }
  };
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape" && !saving) onClose(); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open, onClose, saving]);
  const documents = content?.editableDocuments?.filter(document => {
    const custom = tabLayout.custom.find(tab => tab.id === document.id);
    const tabId = custom ? document.id : `pdf-${document.id}`;
    const title = tabLabels[tabId] || custom?.title || document.title;
    return !tabLayout.hidden.includes(tabId) && /\bsummative\b/i.test(title);
  }) ?? [];
  const values = { ...progress.units[unit.us]?.logbook, ...feedback.fields };
  const editFeedback = (key: string, value: string | boolean) => {
    if (!editable || !/\.learner-workbook\.(facilitator-feedback|requirements-met|actions|learner-feedback|facilitator-declaration-name)$/.test(key)) return;
    feedback.update(current => ({ ...current, [key]: value }));
    setSaveStatus("Unsaved changes");
  };
  if (!documents.length) return null;
  const hasAnswers = documents.some(document => Object.entries(progress.units[unit.us]?.logbook ?? {}).some(([key, value]) =>
    key.startsWith(`editable-document.${document.id}.`) && (typeof value === "string" ? value.trim().length > 0 : value === true)));
  return <>
    <tr><td className="poe-item-cell"><div className="poe-item"><span className={`status ${hasAnswers ? "done" : "none"}`} aria-label={hasAnswers ? "Saved responses" : "No saved responses"}><Icon name={hasAnswers ? "checkCircle" : "circle"} size={20} /></span><span className="t">Completed summative assessment (US {unit.us}) &mdash; {unit.title}</span></div></td><td className="summative-saved-status">{hasAnswers ? "Saved" : "Not saved"}</td><td className="poe-doc-cell"><span className="poe-file-actions">
      <button type="button" className="poe-view summative-view" aria-label={`View summative assessment for US ${unit.us}`} onClick={onOpen}><Icon name="eye" size={17} /></button>
    </span></td></tr>
    {open && createPortal(<section className="poe-preview-panel workbook-preview learner-unit-evidence summative-preview" aria-label="Summative assessment preview">
      <header><strong>US {unit.us} &mdash; Summative Assessment</strong><div className="summative-preview-actions">
        {editable && <><span className="summative-save-status" role="status">{saveStatus}</span><button type="button" className="summative-save-button" disabled={saving} onClick={() => void saveFeedback()}><Icon name="save" size={14} />{saving ? "Saving…" : "Save feedback"}</button></>}
        <button type="button" className="poe-preview-close" aria-label="Close summative assessment" disabled={saving} onClick={onClose}><Icon name="close" size={18} /></button>
      </div></header>
      <div className="summative-preview-body">
        <div className="summative-document-heading"><img src="/images/checklist/summative.svg" alt="" width="48" height="48" /><div><small>Unit standard {unit.us}</small><strong>Summative Assessment</strong><p>View summative assessment for this unit standard.</p></div></div>
        <FitSheet width={980}><fieldset className="learner-assessment-readonly" ref={element => {
          element?.querySelectorAll<HTMLElement>("[contenteditable]").forEach(item => { item.contentEditable = "false"; });
          element?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLButtonElement>("input, textarea, select, button").forEach(control => {
            const label = control.getAttribute("aria-label") ?? "";
            const judgment = control instanceof HTMLInputElement && control.type === "checkbox" && control.closest("label")?.textContent?.includes("Requirements met");
            control.disabled = saving || !editable || (!judgment && !["Facilitator feedback", "Actions required", "Learner feedback", "Facilitator name"].includes(label));
          });
        }}>
        {documents.map(document => <UnitAssessmentDocument key={document.id} document={document} unit={unit} profile={learner} values={values}
          summative customTab={tabLayout.custom.some(tab => tab.id === document.id)} onChange={editFeedback} onSave={saveFeedback} />)}
      </fieldset></FitSheet></div>
    </section>, document.body)}
  </>;
}

export function SummativeSubmissions({ learner, progress, editable = false }: { learner: Profile; progress: ProgressState; editable?: boolean }) {
  const [selectedUnit, setSelectedUnit] = useState<string | null>(null);
  const units = [...new Map(MODULES.flatMap(module => module.units).map(unit => [unit.us, unit])).values()];
  return <div className="card poe-table-card summative-submissions"><table className="data poe-table"><thead><tr><th>Item</th><th className="summative-saved-status">Status</th><th>Evidence</th></tr></thead>
    <tbody>{units.map(unit => <UnitSummative key={`${learner.id}:${unit.us}`} unit={unit} learner={learner} progress={progress} editable={editable} open={selectedUnit === unit.us} onOpen={() => setSelectedUnit(unit.us)} onClose={() => setSelectedUnit(null)} />)}</tbody>
  </table></div>;
}
