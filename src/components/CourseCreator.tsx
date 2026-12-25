import { useId, useState } from "react";
import { Modal } from "./Modal";
import { createCourse, courseStorageKey, saveCustomCourse, setActiveCourse } from "../data/courses";
import { useOnboardingPacks } from "../store";
import { flushKey } from "../lib/sync";
import { supabase } from "../lib/supabase";
import { loadContentModel } from "../lib/tokens";
import { ensureCourseCovers } from "../lib/courseCovers";
import { packCourseDetails, populateResourceFolders, readQualificationDraft, type QualificationDraft } from "../lib/qualificationPack";

import { completeQualificationMetadata } from "../lib/completeQualificationMetadata";
import { Select } from "./Select";
import { occupationalModuleCode, validQualificationCode, qctoSkillsProgrammeCode } from "../lib/saqaCodes";
import "./course-creator-progress.css";

export function CourseCreator({ onClose, initialPackId = "" }: { onClose: () => void; initialPackId?: string }) {
  const packSelectId = useId();
  const { packs } = useOnboardingPacks();
  const [packId, setPackId] = useState(initialPackId);
  const [draft, setDraft] = useState<QualificationDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const [percent, setPercent] = useState(0);
  const [pending, setPending] = useState<ReturnType<typeof createCourse> | null>(null);
  const pack = packs.find(item => item.id === packId);
  function change(update: (value: QualificationDraft) => void) {
    setDraft(current => { if (!current) return current; const next = structuredClone(current); update(next); return next; });
  }
  async function readPack() {
    setSaving(true); setError(""); setProgress("Reading qualification folder names..."); setPercent(0);
    try {
      if (!pack) throw new Error("Select an uploaded qualification pack.");
      const session = await supabase?.auth.getSession();
      const token = session?.data.session?.access_token;
      const response = await fetch("/api/qualification-pack", { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ packId, model: loadContentModel() }), signal: AbortSignal.timeout(290000) });
      const raw = await response.text();
      let result: { error?: string; draft?: unknown };
      try {
        result = JSON.parse(raw);
      } catch {
        throw new Error(response.status === 401
          ? "Your sign-in session could not be verified. Sign out and sign in again, then read the pack again."
          : response.status === 403
            ? "Your account does not have permission to read this pack. Ask your administrator to check your access."
            : response.ok
              ? "The qualification-pack service returned an unreadable response. Try again. If this continues, contact your administrator."
              : `The qualification-pack service is unavailable (${response.status}). Try again shortly. If this continues, contact your administrator.`);
      }
      if (!response.ok || result.error) throw new Error(result.error || "Could not read the qualification pack.");
      const extracted = readQualificationDraft(result.draft);
      setDraft(extracted); setPercent(15);
      const completed = await completeQualificationMetadata(extracted, token, loadContentModel(), setDraft, (message, done, total) => { setProgress(message); setPercent(15 + Math.round(85 * done / total)); }, true, true);
      setDraft(completed);
      setPercent(100); setProgress("Metadata ready for review.");
    } catch (e) {
      setError(e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")
        ? "Reading the qualification pack took too long and was stopped. Try again. If this repeats, upload a smaller qualification subfolder."
        : e instanceof TypeError
          ? "The connection to the qualification-pack service failed. Check your internet connection and try again. If this continues, contact your administrator."
          : e instanceof Error ? e.message : "The qualification pack could not be read for an unknown reason. Try again. If this continues, contact your administrator.");
      setProgress("");
    }
    finally { setSaving(false); }
  }
  async function save() {
    if (!draft || !pack) return;
    setSaving(true); setError(""); setPercent(0); setProgress("Checking course metadata...");
    try {
      let complete = draft;
      if (!pending) {
        if (!validQualificationCode(draft.qualification.saqaId) && !draft.modules.some(module => module.units.some(unit => occupationalModuleCode(unit.us)))) throw new Error("Enter a numeric SAQA ID or a QCTO programme code such as SP-210409. Folder tiles do not need US/KM codes.");
        complete = structuredClone(draft);
        complete.qualification.saqaId = complete.qualification.saqaId.trim();
        const session = await supabase?.auth.getSession();
        complete = await completeQualificationMetadata(complete, session?.data.session?.access_token, loadContentModel(), setDraft, (message, done, total) => { setProgress(message); setPercent(Math.round(15 * done / total)); });
        if (!validQualificationCode(complete.qualification.saqaId)) throw new Error("Enter a numeric SAQA ID or a QCTO programme code such as SP-210409. Folder tiles do not need US/KM codes.");
      }
      let course = pending ?? createCourse(packCourseDetails(complete), complete.modules);
      course.sourcePack = { id: pack.id, name: pack.name };
      populateResourceFolders(course, pack);
      course.modules.forEach(module => module.units.forEach(unit => { unit.metadataSource ||= `${qctoSkillsProgrammeCode(complete.qualification.saqaId) ? "QCTO curriculum details reviewed by administrator" : "SAQA registration metadata"}; qualification pack folders: ${pack.name}; AI-suggested descriptions/outcomes`; }));
      setPending(course);
      course = await ensureCourseCovers(course, null, setPending, (message, done, total) => { setProgress(message); if (total) setPercent(15 + Math.round(80 * (done ?? 0) / total)); });
      setPending(course);
      setPercent(95); setProgress("Saving course and tiles...");
      saveCustomCourse(course);
      await flushKey(courseStorageKey(course.id), !!supabase);
      setPercent(100); setProgress("Course created.");
      setActiveCourse(course.id);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save the course."); setProgress(""); setSaving(false); }
  }
  return <Modal className={`course-creator-modal${draft ? " is-reviewing" : ""}`} title="Create course from pack" onClose={onClose} showCloseButton={!saving} actions={<>
    <div className="course-creation-status" aria-live="polite">
      {saving && <div className="course-progress" role="progressbar" aria-label={progress} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><svg viewBox="0 0 44 44" aria-hidden="true"><circle className="course-progress-track" cx="22" cy="22" r="18" /><circle className="course-progress-value" cx="22" cy="22" r="18" pathLength="100" strokeDasharray={`${percent} 100`} /></svg><span>{percent}%</span></div>}
      {saving && <span role="status">{progress}</span>}
    </div>
    <button className="btn ghost" disabled={saving} onClick={onClose}>Cancel</button>
    {draft && !pending && <button className="btn ghost" disabled={saving} onClick={() => { setDraft(null); setError(""); setProgress(""); }}>Choose another pack</button>}
    <button className="btn ghost" disabled={saving || !pack} onClick={() => void (draft ? save() : readPack())}>{saving ? draft ? "Creating tiles..." : "Reading pack..." : pending ? "Retry save" : draft ? "Create course and tiles" : "Read qualification pack"}</button>
  </>}>
    {error && <div role="alert" className="course-creation-error"><strong>{draft ? "Course setup could not be completed" : "Qualification pack could not be read"}</strong><p>{error}</p></div>}
    {!draft ? <>
      <img className="course-pack-illustration" src="/images/learning-activities/qualification-packs-gold.svg" alt="" width="64" height="64" />
      <p className="course-pack-intro">Choose an uploaded qualification pack. AI will read its folder names and suggest course details for you to review.</p>
      <div className="field course-pack-field"><label htmlFor={packSelectId}>Qualification pack</label><Select
        id={packSelectId}
        value={packId}
        disabled={saving || !packs.length}
        placeholder="Select a qualification pack"
        ariaLabel="Qualification pack"
        options={packs.map(item => ({ value: item.id, label: item.name, hint: `${item.files.length} files` }))}
        onChange={value => { setPackId(value); setError(""); }}
      />
      {pack?.description?.trim() && pack.description.trim() !== pack.name.trim() && <p className="course-pack-description">{pack.description}</p>}
      </div>
      {!packs.length && <p role="status">No qualification packs are available. Upload one under Qualification Packs, then return here.</p>}
    </> : <section aria-label="Qualification pack review">
      <p>Read from {pack?.name}. Review the qualification, module assignments and unit metadata. Covers will be generated when you create the course.</p>
      {draft.issues.length > 0 && <div role="status"><strong>Review notes</strong><ul>{draft.issues.map((issue, i) => <li key={i}>{issue}</li>)}</ul></div>}
      {!!draft.sources?.length && <p>Sources: {draft.sources.map(source => <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a>)}</p>}
      <fieldset disabled={saving || !!pending} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        {([['title','Qualification name'],['saqaId','SAQA ID / QCTO programme code'],['nqfLevel','NQF level'],['credits','Credits'],['description','Description']] as const).map(([key,label]) => <label className="field" key={key}><span>{label}</span><input type={key === 'nqfLevel' || key === 'credits' ? 'number' : 'text'} value={typeof draft.qualification[key] === 'number' && Number(draft.qualification[key]) < (key === 'nqfLevel' ? 1 : 0) ? '' : draft.qualification[key]} onChange={event => change(value => { Object.assign(value.qualification, { [key]: key === 'nqfLevel' || key === 'credits' ? event.target.value === '' ? -1 : Number(event.target.value) : event.target.value }); })} /></label>)}
        <p>{draft.modules.length} modules, {draft.modules.reduce((total, module) => total + module.units.length, 0)} unit standards</p>
        {draft.modules.map((module, mi) => <details key={mi} open><summary>Module {mi + 1}: {module.name} ({module.units.length} unit standards)</summary>
          <label className="field"><span>Module {mi + 1}: name</span><input value={module.name} onChange={event => change(value => { value.modules[mi].name = event.target.value; })} /></label>
          <label className="field"><span>Module summary</span><textarea value={module.description} onChange={event => change(value => { value.modules[mi].description = event.target.value; })} /></label>
          <label className="field"><span>Module learning outcomes (one per line)</span><textarea value={module.outcomes.join("\n")} onChange={event => change(value => { value.modules[mi].outcomes = event.target.value.split("\n"); })} /></label>
          {module.units.map((unit, ui) => <details key={ui}><summary>{unit.us}: {unit.title}</summary>
            {([['us','Unit standard code'],['title','Unit title'],['nqf','Unit NQF level'],['credits','Unit credits'],['description','Unit summary']] as const).map(([key,label]) => <label className="field" key={key}><span>{label}</span><input type={key === 'nqf' || key === 'credits' ? 'number' : 'text'} value={typeof unit[key] === 'number' && Number(unit[key]) < (key === 'nqf' ? 1 : 0) ? '' : unit[key]} onChange={event => change(value => { Object.assign(value.modules[mi].units[ui], { [key]: key === 'nqf' || key === 'credits' ? event.target.value === '' ? -1 : Number(event.target.value) : event.target.value }); })} /></label>)}
            <label className="field"><span>Unit learning outcomes (one per line)</span><textarea value={unit.outcomes.join("\n")} onChange={event => change(value => { value.modules[mi].units[ui].outcomes = event.target.value.split("\n"); })} /></label>
          </details>)}
          {(module.resourceFolders ?? []).map((folder, fi) => <div key={fi}>
            <label className="field"><span>Folder tile name (no code needed)</span><input value={folder.name} onChange={event => change(value => { value.modules[mi].resourceFolders![fi].name = event.target.value; })} /></label>
            <p className="muted">{folder.sourcePath} — existing files will be available inside this tile. More files can be uploaded later.</p>
          </div>)}
        </details>)}
      </fieldset>
    </section>}
    {!saving && !error && progress && <p role="status">{progress}</p>}
  </Modal>;
}
