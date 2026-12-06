import { useEffect, useRef, useState } from "react";
import { downloadDoc, uploadFile, userPrefix } from "../lib/files";
import { loadProfiles, usePoe } from "../store";
import { isAdminRole, type PoeDoc, type Profile } from "../types";
import { Select } from "../components/Select";
import { cloudProfileIds, fetchCloudLearnerData, mergeProfileWithCloud, remoteOnlyProfiles, type CloudLearnerData } from "../lib/directory";
import { Icon } from "../icons";
import { Modal } from "../components/Modal";
import { ClientAccessPanel } from "../components/ClientAccessPanel";
import { useSkillsPortfolio } from "../lib/skillsPortfolio";
import { SKILLS_PORTFOLIO, profilePortfolioDefaults, validatePortfolioImport } from "../lib/skillsPortfolioContent";
import "./admin-dashboard.css";
import "./evidence-register.css";

const existingItems = ["EEA1", "Certified ID copy", "Signed class register", "Certificate of completion", "Signed learnership + employment contract", "Invoice + proof of payment", "12-month payroll summary", "First, middle and last payslip", "EMP201 for measured period", "Proof of payment for first and last EMP201", "SETA registration", "WSP / ATR / Pivotal report", "Proof of submission to SETA", "SETA approval", "Eruditio accreditation proof"];
const oldKey = (text: string) => "sde-" + text.toLowerCase().replace(/[^a-z0-9]+/g, "-");
function filename(label: string, original: string, learner: string) {
  const clean = (text: string, max: number) => text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, max).replace(/-$/, "");
  return `${clean(label, 42) || "Evidence"}-${clean(learner, 32) || "Learner"}${original.match(/\.[a-z0-9]{1,10}$/i)?.[0] ?? ""}`;
}
function formatPortfolioReviewDate(value?: string) {
  if (!value || Number.isNaN(Date.parse(value))) return "Date not recorded";
  return new Intl.DateTimeFormat("en-ZA", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Johannesburg",
  }).format(new Date(value));
}
function downloadText(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a"); link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function EvidenceRegisterPage({ profile }: { profile: Profile }) {
  return isAdminRole(profile.role) ? <SkillsRegister profile={profile} /> : <div className="card"><h1>Administrator access required</h1></div>;
}
function SkillsRegister({ profile }: { profile: Profile }) {
  const [cloud, setCloud] = useState<CloudLearnerData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    void fetchCloudLearnerData().then(data => { if (alive) setCloud(data); })
      .catch(() => { if (alive) setError("Could not load learners. Please retry."); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [refresh]);
  const local = loadProfiles();
  const learners = [...local.map(p => mergeProfileWithCloud(p, cloud)), ...(cloud ? remoteOnlyProfiles(local, cloud.profiles) : [])].filter(p => p.role === "Learner").sort((a, b) => a.name.localeCompare(b.name));
  const [learnerId, setLearnerId] = useState("");
  const learner = learners.find(p => p.id === learnerId) ?? learners[0];
  const record = useSkillsPortfolio(learner?.id ?? "");
  const { docs: localDocs, saveDoc } = usePoe(learner?.id ?? "");
  const cloudDocs = learner ? Object.assign({}, ...[...cloudProfileIds(learner, cloud)].map(id => cloud?.poe[id] ?? {})) as Record<string, PoeDoc> : {};
  const docs = { ...cloudDocs, ...localDocs };
  const existingDocuments = [...Object.entries(docs), ...Object.entries(record.values).flatMap(([key, value]) =>
    value && typeof value === "object" && !Array.isArray(value) ? [[key, value.doc] as [string, PoeDoc]] : [])]
    .filter(([, doc], index, all) => all.findIndex(([, other]) => (other.path || other.data || other.name) === (doc.path || doc.data || doc.name)) === index);
  const linkedDocuments: typeof record.values = {};
  const administration = SKILLS_PORTFOLIO.find(item => item.id === "section-3");
  administration?.blocks.forEach(block => {
    if (block.kind !== "table") return;
    block.rows.forEach((row, index) => {
      const label = row[0]?.text ?? "";
      const keys = /Identity document/i.test(label) ? ["id-copy", "gm-id-copy", oldKey("Certified ID copy")]
        : /Learnership agreement/i.test(label) ? ["agreement", "gm-agreement", oldKey("Signed learnership + employment contract")]
        : /SETA enrolment/i.test(label) ? [oldKey("SETA registration")] : [];
      const found = keys.map(key => docs[key]).find(Boolean);
      if (found) linkedDocuments[`doc.section-3.${block.id}-${index}`] = { doc: found };
    });
  });
  const values = { ...(learner ? profilePortfolioDefaults(learner) : {}), ...linkedDocuments, ...record.values };
  const [registerTab, setRegisterTab] = useState<"evidence" | "client">("evidence");
  const [upload, setUpload] = useState<{ id: string; label: string; oldId?: string } | null>(null);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [review, setReview] = useState<{ id: string; label: string; fallback?: PoeDoc; oldId?: string } | null>(null);
  const [existingTarget, setExistingTarget] = useState<{ id: string; label: string } | null>(null);
  const [existingKey, setExistingKey] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const disabled = !learner || record.loading || record.saving || !!record.error || uploadPct !== null;
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (record.dirty || uploadPct !== null) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [record.dirty, uploadPct]);
  async function uploadEvidence(file: File) {
    if (!learner || !upload) return;
    const target = upload;
    setError("");
    if (file.size > 10 * 1024 * 1024) { setError("Files must be 10 MB or smaller."); return; }
    setUploadPct(0);
    try {
      const prefix = await userPrefix();
      const doc = await uploadFile(`${prefix}/poe/${learner.id}/${target.oldId ?? target.id.replace(/\./g, "-")}`, file, setUploadPct);
      const named = { ...doc, name: filename(target.label, file.name, learner.name) };
      if (!saveDoc(target.oldId ?? target.id.replace(/\./g, "-"), named)) throw new Error("Could not retain the document. Free storage space and try again.");
      record.update(target.id, { doc: named });
    } catch (e) { setError(e instanceof Error ? e.message : "Upload failed."); }
    finally { setUpload(null); setUploadPct(null); }
  }
  function attachmentRecord(id: string, fallback?: PoeDoc) {
    const value = values[id];
    if (value === false) return undefined;
    return value && typeof value === "object" && !Array.isArray(value) ? value : fallback ? { doc: fallback } : undefined;
  }
  const reviewItem = review ? attachmentRecord(review.id, review.fallback) : undefined;
  function attachment(id: string, label: string, fallback?: PoeDoc, oldId?: string) {
    const item = attachmentRecord(id, fallback);
    return <div className={`portfolio-evidence${item ? " has-document" : " is-empty"}`} key={id}>
      {item && <div className="portfolio-attachment-name" title={item.doc.name}><Icon name="upload" size={16} /><span>{item.doc.name}</span></div>}
      {item ? <div className="portfolio-review-line">
        <span className={`portfolio-evidence-status${item.status === 'Verified' ? ' verified' : ''}`}>{item.status ?? 'Pending verification'}</span>
        <button type="button" className="btn ghost" aria-label={`Manage evidence: ${label}`} onClick={() => setReview({ id, label, fallback, oldId })}>Manage</button>
      </div> : <button type="button" className="btn ghost evidence-icon-action" aria-label="Upload evidence" title={`Upload evidence: ${label}`} disabled={disabled} onClick={() => { setUpload({ id, label, oldId }); fileInput.current?.click(); }}>{upload?.id === id && uploadPct !== null ? <span>{uploadPct}%</span> : <Icon name="upload" size={16} />}</button>}
      {!item && <span className="evidence-missing-label">Not uploaded</span>}
      {!item && existingDocuments.length > 0 && <button type="button" className="btn ghost evidence-icon-action" aria-label="Use existing document" title={`Use existing document: ${label}`} disabled={disabled} onClick={() => { setExistingKey(""); setExistingTarget({ id, label }); }}><Icon name="folder" size={16} /></button>}
    </div>;
  }
  async function importData(file: File) {
    if (!learner) return;
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error("Choose an export smaller than 5 MB.");
      for (const [key, value] of Object.entries(validatePortfolioImport(JSON.parse(await file.text()), learner.id))) record.update(key, value);
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Import failed."); }
  }
  const learnerInitials = learner?.name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase() ?? "LD";
  return <div className="admin-overview evidence-register-page">
    <header className="evidence-register-banner">
      <div><span>LEARNING &amp; DEVELOPMENT</span><h1>Skills Development evidence register</h1></div>
    </header>
    <div className="evidence-register-shell">
    <section className="evidence-register-profile" aria-label="Selected learner">
      <div className="evidence-register-avatar" aria-hidden="true">{learnerInitials}</div>
      <div><h2>{learner?.name ?? "Learner portfolio"}</h2>{learner?.enrolment?.email && <p>{learner.enrolment.email}</p>}</div>
    </section>
    <h2 className="evidence-register-section-heading">Profile</h2>
    <div className={`card evidence-register-toolbar${record.dirty ? " has-unsaved-changes" : ""}`}>
      <div className="evidence-learner-picker"><strong>Learner portfolio</strong><Select value={learner?.id ?? ""} ariaLabel="Choose learner portfolio" disabled={uploadPct !== null || record.saving || !learners.length}
        placeholder={loading ? "Loading learners…" : "No learners available"} options={learners.map(p => ({ value: p.id, label: p.name, hint: p.enrolment?.email }))}
        onChange={async id => { if (record.dirty && !await record.save()) return; setReview(null); setExistingTarget(null); setLearnerId(id); setError(""); }} /></div>
      <div className="portfolio-actions">
        <button type="button" className="btn primary" disabled={disabled} onClick={() => void record.save()}>{record.saving ? "Saving…" : "Save changes"}</button>
        <button type="button" className="btn ghost" disabled={disabled} onClick={() => learner && downloadText(filename("Skills-Evidence", ".json", learner.name), JSON.stringify({ format: "itss-skills-portfolio-v1", learnerId: learner.id, learner: learner.name, exportedAt: new Date().toISOString(), values }, null, 2), "application/json")}>Export data</button>
        <button type="button" className="btn ghost" disabled={disabled} onClick={() => importInput.current?.click()}>Import data</button>
      </div>
      <p role="status" aria-live="polite">{record.loading ? "Loading portfolio…" : record.saving ? "Saving changes…" : record.dirty ? "Unsaved changes — draft retained on this device." : "All changes saved."}</p>
    </div>
    {(error || record.error) && <div className="card" role="alert"><p>{error || record.error}</p><button type="button" className="btn" onClick={() => { setError(""); record.refresh(); setRefresh(value => value + 1); }}>Retry</button></div>}
    <nav className="evidence-register-tabs" aria-label="Evidence register views">
      <button type="button" className={`btn ${registerTab === "evidence" ? "primary" : "ghost"}`} onClick={() => setRegisterTab("evidence")}>Skills evidence</button>
      <button type="button" className={`btn ${registerTab === "client" ? "primary" : "ghost"}`} onClick={() => setRegisterTab("client")}>Client portal</button>
    </nav>
    {registerTab === "client" ? <ClientAccessPanel learners={learners} cloud={cloud} /> : <>
    {!loading && !learners.length && <p className="card">No learners are available.</p>}
    {learner && <div className="portfolio-layout">
      <section className="card portfolio-content" aria-label="Evidence checklist" aria-busy={record.loading}>
        <div className="evidence-checklist-heading"><h2>Evidence checklist</h2><p>Upload or link each required document, then review its verification status.</p></div><div className="evidence-checklist-grid">{existingItems.map(label => { const key = oldKey(label); return <div className="portfolio-legacy-item" key={key}><h3><Icon name="file" size={18} />{label}</h3>{attachment(`doc.existing.${key}`, label, docs[key] ?? (label === "Certified ID copy" ? docs["id-copy"] ?? docs["gm-id-copy"] : undefined), key)}</div>; })}</div>
      </section>
    </div>}
    </>}
    <input ref={fileInput} type="file" aria-label="Upload portfolio evidence file" hidden onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void uploadEvidence(file); }} />
    {review && reviewItem && <Modal className="portfolio-review-modal" title="Manage evidence" onClose={() => setReview(null)} actions={<button type="button" className="btn primary" onClick={() => setReview(null)}>Done</button>}>
      <div className="portfolio-review-document"><span className="portfolio-review-context">{review.label}</span><div className="portfolio-review-file"><Icon name="file" size={18} /><p className="portfolio-review-filename">{reviewItem.doc.name}</p></div></div>
      <div className="portfolio-actions">
        {existingDocuments.length > 0 && <button type="button" className="btn ghost" disabled={disabled} onClick={() => { setExistingKey(""); setExistingTarget({ id: review.id, label: review.label }); setReview(null); }}>Use existing document</button>}
        <button type="button" className="btn ghost" disabled={disabled} onClick={() => {
          record.update(review.id, false);
          setReview(null);
        }} data-action="remove">Remove document</button>
        <button type="button" className="btn ghost" disabled={disabled} onClick={() => { setUpload({ id: review.id, label: review.label, oldId: review.oldId }); fileInput.current?.click(); }}>Replace evidence</button>
        <button type="button" className="btn ghost" onClick={() => void downloadDoc({ ...reviewItem.doc, name: filename(review.label, reviewItem.doc.name, learner?.name ?? 'Learner') }).catch(() => setError('Could not download evidence. Please retry.'))}>Download</button>
      </div>
      <label className="portfolio-field">Verification status<Select ariaLabel={`Verification: ${review.label}`} value={reviewItem.status ?? 'Pending verification'} disabled={disabled} options={['Pending verification','Verified','Needs correction','Not applicable'].map(value => ({value,label:value}))} onChange={status => record.update(review.id, { ...reviewItem, status, reviewer: profile.name, reviewedAt: new Date().toISOString() })} /></label>
      <p className="portfolio-review-audit">{reviewItem.status ?? 'Pending verification'}{reviewItem.reviewer ? ` by ${reviewItem.reviewer} · ${formatPortfolioReviewDate(reviewItem.reviewedAt)}` : ''}</p>
      <label className="portfolio-field">Verification notes<textarea aria-label={`Verification notes: ${review.label}`} value={reviewItem.note ?? ''} disabled={disabled} onChange={event => record.update(review.id, { ...reviewItem, note: event.target.value })} /></label>
    </Modal>}
    {existingTarget && <Modal className="portfolio-existing-document-modal" title={`Use existing document - ${existingTarget.label}`} onClose={() => setExistingTarget(null)} actions={<>
      <button type="button" className="btn ghost" onClick={() => setExistingTarget(null)}>Cancel</button>
      <button type="button" className="btn primary" disabled={disabled || !existingKey} onClick={() => {
        const selected = existingDocuments.find(([key]) => key === existingKey);
        if (!selected) return;
        record.update(existingTarget.id, { doc: selected[1] });
        setExistingTarget(null);
      }}>Link document</button>
    </>}>
      <p>Choose a document already uploaded for {learner?.name}.</p>
      <Select ariaLabel="Existing uploaded document" value={existingKey} placeholder="Choose an uploaded document" options={existingDocuments.map(([key, doc]) => ({ value: key, label: doc.name, hint: key }))} onChange={setExistingKey} />
      <p>Reuses the existing file. Verification is recorded separately for this portfolio entry.</p>
    </Modal>}
    <input ref={importInput} type="file" hidden accept=".json,application/json" onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void importData(file); }} />
    </div>
  </div>;
}
