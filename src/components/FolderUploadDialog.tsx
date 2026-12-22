import { useEffect, useRef, useState } from "react";
import { droppedFiles, selectedFiles, withoutUploadRoot, type UploadSelection } from "../lib/onboardingFiles";
import { Modal } from "./Modal";
import { Icon } from "../icons";
import "./folder-upload-dialog.css";

/** Folder contents are provided by drop, with review and consent inside the app. */
export function FolderUploadDialog({ title = "Upload folder", confirmLabel = "Upload files", stripRoot = false, maxBytes = Infinity, maxFileBytes = Infinity, onConfirm, onCancel }: {
  title?: string; confirmLabel?: string; stripRoot?: boolean; maxBytes?: number; maxFileBytes?: number;
  onConfirm: (files: UploadSelection[], folderName?: string) => void;
  onCancel: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<UploadSelection[]>([]);
  const [folderName, setFolderName] = useState("");
  const [loose, setLoose] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const choosing = useRef(false);
  const ignoreEscapeUntil = useRef(0);
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;
  const total = files.reduce((sum, item) => sum + item.file.size, 0);
  const tooLarge = total > maxBytes || files.some(item => item.file.size > maxFileBytes);
  const invalidName = loose && (!folderName.trim() || folderName.trim() === "." || folderName.trim() === ".." || /[\\/:*?"<>|\u0000-\u001f]/.test(folderName) || /[. ]$/.test(folderName));
  const size = (bytes: number) => bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    root.current?.querySelector<HTMLButtonElement>("[data-folder-initial-focus]")?.focus();
    const cancelled = (event: Event) => { event.stopPropagation(); choosing.current = false; ignoreEscapeUntil.current = Date.now() + 300; };
    const field = input.current;
    field?.addEventListener("cancel", cancelled);
    return () => { field?.removeEventListener("cancel", cancelled); if (opener?.isConnected) opener.focus(); };
  }, []);

  function accept(next: UploadSelection[], name?: string) {
    if (!next.length) { setError("This folder has no files. Choose files or drop a folder containing files."); return; }
    setFiles(next); setLoose(next.every(item => !item.relativePath.includes("/")));
    setFolderName(name || (next.every(item => item.relativePath.startsWith(`${next[0].relativePath.split('/')[0]}/`)) ? next[0].relativePath.split('/')[0] : ""));
    setError("");
  }

  return <div ref={root} onKeyDown={event => {
    if (event.key === "Escape") {
      event.stopPropagation(); event.preventDefault();
      if (!reading && !choosing.current && Date.now() >= ignoreEscapeUntil.current) cancelRef.current();
    }
    if (event.key === "Tab") {
      const controls = Array.from(root.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not([hidden]):not(:disabled), [tabindex="0"]') ?? []).filter(item => item.getClientRects().length);
      const first = controls[0], last = controls[controls.length - 1];
      if (!controls.length) event.preventDefault();
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  }}>
    <Modal title={title} className="folder-upload-dialog" onClose={onCancel} actions={<>
      <button type="button" className="btn ghost" disabled={reading} onClick={onCancel}>Cancel</button>
      <button type="button" className="btn solid" disabled={reading || !files.length || tooLarge || invalidName} onClick={() => {
        try {
          const selection = loose ? files.map(item => ({ ...item, relativePath: `${folderName.trim()}/${item.relativePath}` })) : files;
          onConfirm(stripRoot ? withoutUploadRoot(selection) : selection, folderName || undefined);
        } catch (e) { setError(e instanceof Error ? e.message : "Could not prepare this folder."); }
      }}>{confirmLabel}{files.length ? ` (${files.length})` : ""}</button>
    </>}>
      <p>Drag a folder from your computer into the area below. Its subfolders and file locations will be preserved.</p>
      <div className="folder-upload-drop" aria-label="Drop folder here" aria-busy={reading} onDragOver={event => event.preventDefault()} onDrop={async event => {
        event.preventDefault(); event.stopPropagation(); if (reading) return;
        setReading(true); setError("");
        try { const selected = await droppedFiles(event.dataTransfer); accept(selected.files, selected.folderName); }
        catch (e) { setError(e instanceof Error ? e.message : "Could not read the dropped folder."); }
        finally { setReading(false); }
      }}>
        <Icon name="folder" size={32} /><strong>{reading ? "Reading folder…" : "Drop your folder here"}</strong>
        <span>Or select individual files and give the folder a name.</span>
        <button type="button" className="btn ghost" data-folder-initial-focus disabled={reading} onClick={() => { choosing.current = true; input.current?.click(); }}>Choose files</button>
      </div>
      <input ref={input} type="file" multiple hidden aria-label="Choose folder contents" onChange={event => {
        choosing.current = false; ignoreEscapeUntil.current = Date.now() + 300;
        try { accept(selectedFiles(Array.from(event.target.files ?? []))); }
        catch (e) { setError(e instanceof Error ? e.message : "Could not read the selected files."); }
        event.target.value = "";
      }} />
      {loose && <label className="field"><span>Folder name</span><input required value={folderName} maxLength={200} onChange={event => setFolderName(event.target.value)} /><small>Use a name without slashes or special filename characters.</small></label>}
      {!!files.length && <section className="folder-upload-review" aria-label="Review folder files">
        <strong>{folderName || "Selected files"}</strong><p>{files.length} {files.length === 1 ? "file" : "files"} · {size(total)}</p>
        <ul aria-label="Selected file preview" tabIndex={0}>{files.slice(0, 8).map((item, index) => {
          const parts = item.relativePath.split("/");
          const filename = parts.pop();
          if (parts[0] === folderName) parts.shift();
          return <li key={index} title={item.relativePath}><span className="folder-upload-filename">{filename}</span>{!!parts.length && <span className="folder-upload-filepath">{parts.join(" / ")}</span>}</li>;
        })}</ul>
        {files.length > 8 && <p>And {files.length - 8} more files.</p>}
        <p>No files are uploaded until you confirm.</p>
      </section>}
      {tooLarge && <p role="alert" className="auth-error">{total > maxBytes ? `Choose a folder of ${size(maxBytes)} or less.` : `Each file must be ${size(maxFileBytes)} or less.`}</p>}
      {error && <p role="alert" className="auth-error">{error}</p>}
      {reading && <p role="status">Reading folder contents…</p>}
    </Modal>
  </div>;
}
