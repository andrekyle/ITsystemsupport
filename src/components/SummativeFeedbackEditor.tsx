import { useState } from "react";
import type { Profile, ProgressState } from "../types";
import { getContent } from "../data/content";
import { useBuiltUnit } from "../lib/useBuiltUnit";
import { useSummativeFeedback, useUnitTabLabels, useUnitTabLayout } from "../store";
import { Modal } from "./Modal";

const reportFields = [
  ["facilitator-feedback", "Facilitator feedback & remarks"],
  ["actions", "Actions required"],
  ["learner-feedback", "Learner feedback & comments"],
  ["facilitator-declaration-name", "Facilitator name"],
] as const;

/** Staff report entries are saved separately from the student's assessment answers. */
export function SummativeFeedbackEditor({ learner, unitId, progress, onSaved, onClose }: {
  learner: Profile; unitId: string; progress: ProgressState;
  onSaved: () => Promise<void>; onClose: () => void;
}) {
  const built = useBuiltUnit(unitId);
  const content = built?.content ?? getContent(unitId);
  const [layout] = useUnitTabLayout(unitId);
  const [labels] = useUnitTabLabels(unitId);
  const feedback = useSummativeFeedback(learner.id, unitId);
  const [draft, setDraft] = useState<Record<string, string | boolean>>(() => ({ ...progress.units[unitId]?.logbook, ...feedback.fields }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const documents = content?.editableDocuments?.filter(document => {
    const custom = layout.custom.find(tab => tab.id === document.id);
    const tabId = custom ? document.id : `pdf-${document.id}`;
    return !!document.workbook && !!custom && !layout.hidden.includes(tabId)
      && /\bsummative\b/i.test(labels[tabId] || custom.title || document.title);
  }) ?? [];
  const change = (key: string, value: string | boolean) => setDraft(current => ({ ...current, [key]: value }));
  const save = async () => {
    if (saving || !documents.length) return;
    setSaving(true); setError("");
    try {
      const changes: Record<string, string | boolean> = {};
      for (const document of documents) {
        const prefix = `editable-document.${document.id}.learner-workbook.`;
        for (const [id] of reportFields) changes[`${prefix}${id}`] = draft[`${prefix}${id}`] ?? "";
        changes[`${prefix}requirements-met`] = draft[`${prefix}requirements-met`] === true;
      }
      feedback.update(current => ({ ...current, ...changes }));
      await feedback.save();
      await onSaved();
      onClose();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The feedback report could not be saved."); }
    finally { setSaving(false); }
  };
  return <Modal title="Edit assessment feedback report" className="assessment-feedback-editor" onClose={onClose}
    actions={<><button type="button" className="btn ghost" disabled={saving} onClick={onClose}>Cancel</button>
      <button type="button" className="btn" disabled={saving || !documents.length} onClick={() => void save()}>{saving ? "Saving…" : "Save feedback report"}</button></>}>
    <p>{learner.name} · US {unitId}</p>
    {!documents.length && <p role="status">This assessment does not contain an editable feedback report.</p>}
    {documents.map(document => {
      const prefix = `editable-document.${document.id}.learner-workbook.`;
      return <fieldset key={document.id} disabled={saving}>
        <legend>{document.title}</legend>
        {reportFields.map(([id, label]) => <label className="field" key={id}><span>{label}</span>
          {id === "facilitator-declaration-name"
            ? <input aria-label={label} value={String(draft[`${prefix}${id}`] ?? "")} onChange={event => change(`${prefix}${id}`, event.target.value)} />
            : <textarea aria-label={label} rows={4} value={String(draft[`${prefix}${id}`] ?? "")} onChange={event => change(`${prefix}${id}`, event.target.value)} />}
        </label>)}
        <label className="assessment-feedback-judgment"><input type="checkbox" checked={draft[`${prefix}requirements-met`] === true}
          onChange={event => change(`${prefix}requirements-met`, event.target.checked)} />Requirements met</label>
      </fieldset>;
    })}
    {error && <p role="alert">{error}</p>}
  </Modal>;
}
