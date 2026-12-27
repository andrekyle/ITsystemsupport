import { LoadingIndicator } from "./LoadingIndicator";
import { isAdminRole } from "../types";
import { useEffect, useState, type ReactNode } from "react";
import type { Profile } from "../types";
import { Icon } from "../icons";
import { cloudEnabled } from "../lib/supabase";
import { formSourceUrl, loadFormResponse, removeFormTemplate, saveFormResponse, useForms, type SavedForm } from "../lib/forms";
import { validateFormAnswers, readAnnotations, writeAnnotations, type FormAnswers } from "../lib/formSchema";
import { FormBuilder } from "./FormBuilder";
import { PaperForm } from "./PaperForm";
import { ConfirmModal, Modal } from "./Modal";
import { EditingTools } from "./EditingSidebar";
import { usePhoneView } from "./usePhoneView";
import "./form-builder.css";
import "./forms-library.css";

function printForm() {
  const source = document.querySelector<HTMLElement>(".paper-form-wrap, .srf-wrap");
  if (!source) return;
  const popup = window.open("", "_blank", "popup,width=1100,height=900");
  if (!popup) { window.print(); return; }
  const styles = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].map(link => `<link rel="stylesheet" href="${link.href}">`).join("");
  popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Form</title>${styles}<style>@page{size:A4;margin:8mm}body{margin:0;background:#fff}.srf-wrap,.paper-form-wrap{display:block!important;overflow:visible!important;max-width:none!important}.sheet-fit,.sheet-fit-mid,.sheet-fit-inner{width:auto!important;height:auto!important;transform:none!important;overflow:visible!important}.no-print{display:none!important}</style></head><body>${source.outerHTML}</body></html>`);
  popup.document.close();
  popup.addEventListener("load", () => { popup.focus(); popup.print(); popup.close(); });
}

export function FormLibrary({ profile, children }: { profile: Profile; children: ReactNode }) {
  const phone = usePhoneView();
  const { forms, loading, error, reload } = useForms();
  const [view, setView] = useState<"list" | "registration" | "builder" | SavedForm>("list");
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<SavedForm | null>(null);
  const [deleting, setDeleting] = useState(false);
  const canBuild = isAdminRole(profile.role) && !phone;
  const query = search.trim().toLowerCase();
  const visibleForms = forms.filter(form => `${form.title} ${form.source_name}`.toLowerCase().includes(query));
  const showRegistration = "student registration form".includes(query);

  const downloadSource = async (form: SavedForm) => {
    setActionError("");
    try {
      const url = await formSourceUrl(form);
      if (!url) throw new Error("The original document is only retained in cloud storage.");
      const link = document.createElement("a");
      link.href = url;
      link.download = form.source_name;
      link.click();
    } catch (error) { setActionError(error instanceof Error ? error.message : "The document could not be downloaded."); }
  };

  const deleteForm = async () => {
    if (!confirmDelete || deleting) return;
    setDeleting(true);
    setActionError("");
    try {
      await removeFormTemplate(confirmDelete);
      setNotice("Form deleted.");
      setConfirmDelete(null);
    } catch (error) { setActionError(error instanceof Error ? error.message : "The form could not be deleted."); }
    finally { setDeleting(false); }
  };

  return (
    <div className={`forms-library${view === "list" ? " forms-library-list" : view === "registration" ? " forms-registration-view" : ""}`}>
      {view === "registration" ? <button className="forms-back no-print" type="button" onClick={() => setView("list")}><Icon name="chevronLeft" size={15} />All forms</button> : <div className="eyebrow no-print"><Icon name="document" size={15} /> Learner forms</div>}
      {view === "registration" ? <header className="registration-image-heading no-print">
        <img src="/images/learning-activities/forms.svg" alt="" width="96" height="96" />
        <div><div className="eyebrow">Learner registration</div><h1 className="page-title">Student Registration Form</h1><p className="forms-registration-description">Complete your details and save your registration.</p></div>
      </header> : <h1 className="page-title no-print">Forms</h1>}
      {view === "list" && <p className="forms-library-description">Find and complete your learner forms.</p>}
      {!cloudEnabled && <p className="fb-field-note no-print">Local-only mode</p>}

      {view === "builder" && canBuild ? (
        <FormBuilder profile={profile} onCancel={() => setView("list")} onSaved={form => { setNotice(`Saved ${form.title}.`); setSearch(""); setView("list"); }} />
      ) : view === "registration" ? (
        <>{children}</>
      ) : typeof view === "object" ? (
        <SavedFormView key={`${view.id}:${profile.id}`} template={view} profile={profile} onClose={() => setView("list")} />
      ) : (
        <>
          <div className="fb-toolbar forms-library-toolbar no-print">
            <div className="field fb-filter"><label className="sr-only" htmlFor="form-search">Find a form</label><div className="forms-search"><Icon name="search" size={17} /><input id="form-search" placeholder="Search forms…" value={search} onChange={event => setSearch(event.target.value)} type="search" /></div></div>
            {canBuild && <button type="button" className="btn primary" onClick={() => { setNotice(""); setActionError(""); setView("builder"); }}><Icon name="document" size={16} /> Upload form</button>}
            <button type="button" className="btn fb-icon" onClick={reload} data-app-tooltip="Refresh forms" aria-label="Refresh forms" disabled={loading}><Icon name="refresh" size={16} /></button>
          </div>
          {notice && <p role="status" className="fb-field-note">{notice}</p>}
          {error && <p role="alert" className="auth-error">{error}</p>}
          {actionError && !confirmDelete && <p role="alert" className="auth-error">{actionError}</p>}
          {loading && <LoadingIndicator label="Loading forms…" />}
          <section className="forms-tile-section" aria-label="Available forms">
            <div className="forms-list-heading"><h2>Available forms</h2><span>{visibleForms.length + Number(showRegistration)} shown</span></div>
            <ul className="forms-image-grid">
              {showRegistration && <li className="forms-image-tile"><button type="button" className="forms-tile-open" onClick={() => setView("registration")}><img src="/images/learning-activities/forms.svg" alt="" width="84" height="84" /><span className="forms-tile-copy"><strong>Student Registration Form</strong><small>Built-in form ? Registration</small></span><Icon name="chevronRight" size={16} /></button></li>}
              {visibleForms.map(form => (
                <li key={form.id} className="forms-image-tile">
                  <button type="button" className="forms-tile-open" onClick={() => setView(form)}><img src="/images/learning-activities/forms.svg" alt="" width="84" height="84" /><span className="forms-tile-copy"><strong>{form.title}</strong><small>{form.source_name || "Custom form"}</small><small>{form.definition.sections.reduce((total, section) => total + section.fields.length, 0)} fields ? Added {new Date(form.created_at).toLocaleDateString()}</small></span><Icon name="chevronRight" size={16} /></button>
                  {canBuild && <div className="forms-tile-actions">
                    {form.source_path && <button type="button" className="btn ghost sm" aria-label={`Download original ${form.title}`} onClick={() => void downloadSource(form)}><Icon name="download" size={14} />Original</button>}
                    <button type="button" className="btn ghost sm" aria-label={`Delete ${form.title}`} onClick={() => { setActionError(""); setConfirmDelete(form); }}><Icon name="close" size={14} />Delete</button>
                  </div>}
                </li>
              ))}
            </ul>
            {!loading && !showRegistration && !visibleForms.length && <p className="mini-note">No forms match this search.</p>}
          </section>
        </>
      )}
      {!phone && confirmDelete && <Modal title="Delete form" onClose={() => { if (!deleting) setConfirmDelete(null); }} actions={<>
        <button type="button" className="btn ghost" disabled={deleting} onClick={() => setConfirmDelete(null)}>Cancel</button>
        <button type="button" className="btn danger" disabled={deleting} onClick={() => void deleteForm()}>{deleting ? "Deleting..." : "Delete form"}</button>
      </>}><p>Delete <strong>{confirmDelete.title}</strong> and all completed responses? This cannot be undone.</p>{actionError && <p className="auth-error" role="alert">{actionError}</p>}</Modal>}
    </div>
  );
}

function SavedFormView({ template, profile, onClose }: { template: SavedForm; profile: Profile; onClose: () => void }) {
  const [answers, setAnswers] = useState<FormAnswers>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [savedAt, setSavedAt] = useState("");
  const [dirty, setDirty] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    void loadFormResponse(template.id, profile.id).then(response => {
      if (!active) return;
      setAnswers(response?.answers ?? {});
      setSavedAt(response?.updated_at ?? "");
      setDirty(false);
    }).catch(error => { if (active) setLoadError(error instanceof Error ? error.message : "Your answers could not be loaded."); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [template.id, profile.id, revision]);
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);

  const save = async (): Promise<boolean> => {
    if (loading || saving || loadError) return false;
    const validation = validateFormAnswers(template.definition, answers);
    setFieldErrors(validation);
    if (Object.keys(validation).length) { setError("Complete the highlighted fields before saving."); return false; }
    setSaving(true);
    setError("");
    try {
      const response = await saveFormResponse(template.id, profile.id, answers);
      setSavedAt(response.updated_at);
      setDirty(false);
      return true;
    } catch (error) { setError(error instanceof Error ? error.message : "Your answers could not be saved."); return false; }
    finally { setSaving(false); }
  };

  const tools = <div className="fb-toolbar no-print">
        <button type="button" className="btn ghost" disabled={saving} onClick={() => dirty ? setConfirmLeave(true) : onClose()}><Icon name="chevronLeft" size={16} /> Forms</button>
        <button type="button" className="btn primary" disabled={loading || saving || !!loadError} onClick={() => void save()}><Icon name="check" size={16} /> {saving ? "Saving..." : "Save answers"}</button>
        <button type="button" className="btn ghost" disabled={loading || saving || !!loadError} onClick={async () => { if (await save()) printForm(); }}><Icon name="download" size={16} /> Print / PDF</button>
        {dirty ? <span className="fb-response-saved" role="status">Unsaved changes</span> : savedAt && <span className="fb-response-saved" role="status">Saved {new Date(savedAt).toLocaleString()}</span>}
      {error && <p role="alert" className="auth-error">{error}</p>}
      </div>;
  return (
    <>
      {dirty || saving ? <EditingTools active title={`${template.title} answers`}>{tools}</EditingTools> : tools}
      {loading && <LoadingIndicator label="Loading saved answers…" />}
      {loadError && <div className="fb-message"><p className="auth-error" role="alert">{loadError}</p><button type="button" className="btn" onClick={() => setRevision(value => value + 1)}>Retry</button></div>}
      <fieldset className="fb-response-controls" disabled={loading || saving || !!loadError}>
        <PaperForm definition={template.definition} answers={answers} disabled={loading || saving || !!loadError} errors={fieldErrors} annotations={readAnnotations(answers)} onAnnotationsChange={list => { setAnswers(current => writeAnnotations(current, list)); setDirty(true); }} onChange={(fieldId, value) => {
          setAnswers(current => ({ ...current, [fieldId]: value }));
          setDirty(true);
          setFieldErrors(current => { const next = { ...current }; delete next[fieldId]; return next; });
        }} />
      </fieldset>
      {confirmLeave && <ConfirmModal title="Unsaved answers" message="Leave this form without saving your changes?" confirmLabel="Discard changes" danger onConfirm={onClose} onCancel={() => setConfirmLeave(false)} />}
    </>
  );
}
