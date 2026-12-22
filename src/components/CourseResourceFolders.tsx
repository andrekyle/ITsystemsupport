import { useState } from "react";
import { activeCourse, courseStorageKey, saveCourseEdits, type CourseData } from "../data/courses";
import type { CourseModule, CourseResourceFolder } from "../types";
import { uploadFile, downloadDoc } from "../lib/files";
import { flushKey } from "../lib/sync";
import { supabase } from "../lib/supabase";
import { Modal } from "./Modal";
import { Icon } from "../icons";
import "./course-resource-folders.css";

export function CourseResourceFolders({ course, module, editing, canManage, disabled, onChange }: {
  course: CourseData; module: CourseModule; editing: boolean; canManage: boolean; disabled: boolean;
  onChange: (update: (draft: CourseData) => void) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [files, setFiles] = useState<CourseResourceFolder["files"]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const folder = module.resourceFolders?.find(item => item.id === selected);

  async function addFiles(chosen: File[]) {
    if (!folder || !canManage || busy || !chosen.length) return;
    setBusy(true); setError("");
    try {
      if (chosen.some(file => file.size > 50 * 1024 * 1024)) throw new Error("Choose files of 50 MB or less each.");
      for (const [index, file] of chosen.entries()) {
        setStatus(`Uploading ${index + 1} of ${chosen.length}: ${file.name}`);
        const doc = await uploadFile(`shared/course-resources/${course.id}/${module.id}/${folder.id}/${crypto.randomUUID()}`, file,
          percent => setStatus(`Uploading ${index + 1} of ${chosen.length}: ${file.name} (${percent}%)`));
        const latest = activeCourse();
        if (latest.id !== course.id) throw new Error("The active course changed. Reopen this folder before uploading.");
        const next = structuredClone(latest);
        const target = next.modules.find(item => item.id === module.id)?.resourceFolders?.find(item => item.id === folder.id);
        if (!target) throw new Error("This folder was removed. Refresh the course.");
        target.files.push({ ...doc, id: crypto.randomUUID(), relativePath: file.webkitRelativePath || file.name });
        saveCourseEdits(latest, next);
        setFiles([...target.files]);
        const savedFiles = [...target.files];
        onChange(draft => { const item = draft.modules.find(item => item.id === module.id)?.resourceFolders?.find(item => item.id === folder.id); if (item) item.files = savedFiles; });
        await flushKey(courseStorageKey(course.id), !!supabase);
      }
      setStatus("Files uploaded.");
    } catch (e) { setStatus(""); setError(e instanceof Error ? e.message : "Could not upload files."); }
    finally { setBusy(false); }
  }

  async function sync() {
    setBusy(true); setError("");
    try { await flushKey(courseStorageKey(course.id), !!supabase); setStatus("Folder files saved."); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not sync folder files."); }
    finally { setBusy(false); }
  }

  return <>
    {(module.resourceFolders ?? []).map(item => <div className="module-unit-item resource-folder-item" key={item.id}>
      <button type="button" className="resource-folder-tile" disabled={editing || disabled} onClick={() => {
        setSelected(item.id); setFiles(item.files); setStatus(""); setError("");
      }}>
        <Icon name="folder" size={40} />
        <span className="module-unit-code">Folder</span>
        <strong>{item.name}</strong>
        <span>{item.files.length} {item.files.length === 1 ? "file" : "files"}</span>
        <span>Open files <Icon name="chevronRight" size={15} /></span>
      </button>
      {editing && <label className="field"><span>Folder name</span><input value={item.name} disabled={disabled} onChange={event => onChange(draft => {
        const target = draft.modules.find(candidate => candidate.id === module.id)?.resourceFolders?.find(candidate => candidate.id === item.id);
        if (target) target.name = event.target.value;
      })} /></label>}
    </div>)}
    {folder && <Modal title={folder.name} onClose={() => { if (!busy) setSelected(null); }} actions={
      <button type="button" className="btn ghost" disabled={busy} onClick={() => setSelected(null)}>Close</button>
    }>
      <div className="resource-folder-content" aria-busy={busy}>
        <p>Files for {folder.name}.</p>
        {canManage && <label className="field"><span>Upload files</span><input type="file" multiple disabled={busy} onChange={event => {
          const chosen = Array.from(event.target.files ?? []); event.target.value = ""; void addFiles(chosen);
        }} /><small>Choose one or more files, up to 50 MB each.</small></label>}
        {!files.length && <p className="muted">No files yet.{canManage ? " Upload this folder’s documents here." : " Files will appear here when uploaded."}</p>}
        <ul className="resource-folder-files">{files.map(file => <li key={file.id}>
          <Icon name="document" size={18} /><span>{file.relativePath || file.name}</span>
          <button type="button" className="btn ghost sm" disabled={busy} aria-label={`Download ${file.name}`} onClick={async () => {
            setError(""); try { await downloadDoc(file); } catch (e) { setError(e instanceof Error ? e.message : "Could not download this file."); }
          }}>Download</button>
        </li>)}</ul>
        {status && <p role="status">{status}</p>}
        {error && <div role="alert"><p className="auth-error">{error}</p>{canManage && <button type="button" className="btn ghost sm" disabled={busy} onClick={() => void sync()}>Retry saving files</button>}</div>}
      </div>
    </Modal>}
  </>;
}
