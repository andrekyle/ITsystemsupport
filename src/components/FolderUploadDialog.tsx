import { useEffect, useRef, useState } from "react";
import { droppedFiles, selectedFiles, withoutUploadRoot, filesFromDirectoryHandle, type DirectoryHandleLike, type UploadSelection } from "../lib/onboardingFiles";
import { Modal } from "./Modal";
import { Icon } from "../icons";
import "./folder-upload-dialog.css";

/** Folder contents are provided by drop, with review and consent inside the app. */
export function FolderUploadDialog({ title = "Upload folder", confirmLabel = "Upload files", stripRoot = false, dropOnly = false, multipleFolders = false, description = "Drag a folder from your computer into the area below. Its subfolders and file locations will be preserved.", maxBytes = Infinity, maxFileBytes = Infinity, onConfirm, onCancel }: {
  title?: string; confirmLabel?: string; stripRoot?: boolean; dropOnly?: boolean; multipleFolders?: boolean; description?: string; maxBytes?: number; maxFileBytes?: number;
  onConfirm: (files: UploadSelection[], folderName?: string) => void;
  onCancel: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<UploadSelection[]>([]);
  const [folderName, setFolderName] = useState("");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const choosing = useRef(false);
  const ignoreEscapeUntil = useRef(0);
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;
  const total = files.reduce((sum, item) => sum + item.file.size, 0);
  const folderNames = [...new Set(files.map(item => item.relativePath.split('/')[0]))];
  const reviewName = multipleFolders ? (folderNames.length === 1 ? folderNames[0] : '') : folderName;
  const tooLarge = total > maxBytes || files.some(item => item.file.size > maxFileBytes);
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
    if (!next.length) { setError("This folder has no files. Choose a folder containing files."); return; }
    if (next.some(item => !item.relativePath.includes("/"))) { setError("Choose or drop a folder, rather than individual files."); return; }
    setFiles(current => multipleFolders ? [...new Map([...current, ...next].map(item => [item.relativePath, item])).values()] : next);
    setFolderName(name || (next.every(item => item.relativePath.startsWith(`${next[0].relativePath.split('/')[0]}/`)) ? next[0].relativePath.split('/')[0] : ""));
    setError("");
  }

  async function chooseFolder() {
    const picker = (window as unknown as { showDirectoryPicker?: (options: { mode: 'read' }) => Promise<DirectoryHandleLike> }).showDirectoryPicker;
    choosing.current = true;
    if (!multipleFolders || !picker) { input.current?.click(); return; }
    try {
      const directory = await picker.call(window, { mode: 'read' });
      setReading(true); setError('');
      accept(await filesFromDirectoryHandle(directory), directory.name);
    } catch (cause) {
      if ((cause as { name?: string })?.name !== 'AbortError') setError(cause instanceof Error ? cause.message : 'Could not read this folder. Try dragging it into the upload area.');
    } finally {
      choosing.current = false; ignoreEscapeUntil.current = Date.now() + 300; setReading(false);
    }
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
      <button type="button" className="btn ghost" data-folder-initial-focus={dropOnly ? true : undefined} disabled={reading} onClick={onCancel}>Cancel</button>
      <button type="button" className="btn solid" disabled={reading || !files.length || tooLarge} onClick={() => {
        try {
          const selection = files;
          onConfirm(stripRoot ? withoutUploadRoot(selection) : selection, reviewName || undefined);
        } catch (e) { setError(e instanceof Error ? e.message : "Could not prepare this folder."); }
      }}>{confirmLabel}{files.length ? ` (${files.length})` : ""}</button>
    </>}>
      <p>{description}</p>
      <div className="folder-upload-drop" aria-label="Drop folder here" aria-busy={reading} onDragOver={event => event.preventDefault()} onDrop={async event => {
        event.preventDefault(); event.stopPropagation(); if (reading) return;
        setReading(true); setError("");
        try { const selected = await droppedFiles(event.dataTransfer); accept(selected.files, selected.folderName); }
        catch (e) { setError(e instanceof Error ? e.message : "Could not read the dropped folder."); }
        finally { setReading(false); }
      }}>
        <Icon name="folder" size={32} /><strong>{reading ? "Reading folder…" : multipleFolders ? "Drop your folders here" : "Drop your folder here"}</strong>
        <span>{multipleFolders ? 'Choose a folder or drop several at once. Add more folders before uploading.' : dropOnly ? 'Drag a folder from File Explorer, then review and confirm below.' : 'Or choose a folder from your computer.'}</span>
        {!dropOnly && <button type="button" className="btn ghost" data-folder-initial-focus disabled={reading} onClick={() => void chooseFolder()}>{multipleFolders && files.length ? 'Add another folder' : 'Choose folder'}</button>}
      </div>
      {!dropOnly && <input ref={input} type="file" {...{ webkitdirectory: "", directory: "" }} multiple hidden aria-label="Choose folder contents" onChange={event => {
        choosing.current = false; ignoreEscapeUntil.current = Date.now() + 300;
        try { accept(selectedFiles(Array.from(event.target.files ?? []))); }
        catch (e) { setError(e instanceof Error ? e.message : "Could not read the selected folder."); }
        event.target.value = "";
      }} />}
      {!!files.length && <section className="folder-upload-review" aria-label="Review folder files">
        <strong>{reviewName || (multipleFolders ? `${folderNames.length} folders selected` : "Selected files")}</strong><p>{files.length} {files.length === 1 ? "file" : "files"} · {size(total)}</p>
        {multipleFolders && <ul aria-label="Selected folders">{folderNames.map(name => <li key={name}><span>{name}</span><button type="button" className="btn ghost" disabled={reading} aria-label={`Remove folder ${name}`} onClick={() => setFiles(current => current.filter(item => item.relativePath.split('/')[0] !== name))}>Remove</button></li>)}</ul>}
        <ul aria-label="Selected file preview" tabIndex={0}>{files.slice(0, 8).map((item, index) => {
          const parts = item.relativePath.split("/");
          const filename = parts.pop();
          if (parts[0] === reviewName) parts.shift();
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
