import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import type { Profile, ProgressState } from "../types";
import { getContent } from "../data/content";
import { useBuiltUnit } from "../lib/useBuiltUnit";
import { getFileBlob } from "../lib/files";
import { Logbook } from "./Logbook";
import { FitSheet } from "./FitSheet";
import { Icon } from "../icons";
import { LoadingIndicator } from "./LoadingIndicator";
import { PoePdfPreview } from "./PoePdfPreview";
import { useUnitLogbookEntries } from "../store";

export function UnitLogbookPreview({ unitId, learner, actor, editable, progress, loading, error, onClose }: { unitId: string; learner: Profile; actor: Profile; editable: boolean; progress?: ProgressState; loading: boolean; error?: string; onClose: () => void }) {
  const built = useBuiltUnit(unitId);
  const content = built?.content ?? getContent(unitId);
  const [source, setSource] = useState<{ url?: string; error?: string }>({});
  const entries = useUnitLogbookEntries(learner.id, unitId);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState("");
  const values = { ...progress?.units[unitId]?.logbook, ...entries.fields };
  const change = (key: string, value: string | boolean) => {
    if (!editable || loading || saving || error) return;
    entries.update(current => ({ ...current, [key]: value }));
    setSaveStatus("Changes pending save");
  };
  const save = async () => {
    if (!editable || saving) return;
    setSaving(true); setSaveStatus("Saving…");
    try { await entries.save(); setSaveStatus("Logbook saved"); }
    catch (reason) { setSaveStatus(reason instanceof Error ? reason.message : "The logbook could not be saved."); }
    finally { setSaving(false); }
  };
  const file = built?.files.logbook;
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving && !document.querySelector(".dtp-panel")) onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose, saving]);
  useEffect(() => {
    if (content?.logbook || !file) return;
    let active = true;
    let url: string | undefined;
    setSource({});
    void getFileBlob(file).then(blob => {
      if (!blob) throw new Error("The unit logbook could not be loaded.");
      if (active) { url = URL.createObjectURL(blob); setSource({ url }); }
    }).catch(reason => { if (active) setSource({ error: reason instanceof Error ? reason.message : "Could not load logbook." }); });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [content?.logbook, file]);
  return createPortal(<section className="poe-preview-panel workbook-preview learner-unit-evidence summative-preview logbook-preview" aria-label="Unit logbook preview">
    <header><strong>US {unitId} — Logbook</strong><div className="summative-preview-actions"><span className="summative-save-status" role="status">{saveStatus}</span>
      {editable && content?.logbook && <button type="button" className="summative-save-button" disabled={saving || loading || !!error} onClick={() => void save()}><Icon name="save" size={14} />{saving ? "Saving…" : "Save logbook"}</button>}
      <button type="button" className="poe-preview-close" aria-label="Close logbook" disabled={saving} onClick={onClose}><Icon name="close" size={18} /></button></div></header>
    <div className="summative-preview-body">
      {loading ? <LoadingIndicator label="Loading saved logbook…" /> : error ? <p role="alert">{error}</p> : content?.logbook && progress
        ? <FitSheet width={980}><fieldset disabled={!editable || saving} className="learner-assessment-readonly"><Logbook spec={content.logbook} profile={actor} values={values} onChange={change} /></fieldset></FitSheet>
        : source.error ? <p role="alert">{source.error}</p> : source.url
          ? <PoePdfPreview src={source.url} placementEnabled={false} commentPlacementEnabled={false} pendingComment="" marks={[]} comments={[]} selectedColor="qmsLearner" onPlaceMark={() => {}} onPlaceComment={() => {}} />
          : file ? <LoadingIndicator label="Loading logbook PDF…" /> : <p role="status">No logbook document is available for this unit yet. Upload the completed PDF to view it here.</p>}
    </div>
  </section>, document.body);
}
