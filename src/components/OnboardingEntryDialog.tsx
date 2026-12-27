import { LoadingIndicator } from "./LoadingIndicator";
import { useEffect, useState } from "react";
import type { OnboardingFile, OnboardingPack } from "../store";
import { entryFiles, renameOnboardingEntry, type OnboardingEntry } from "../lib/onboardingFiles";
import { getFileBlob, uploadFile } from "../lib/files";
import { Modal } from "./Modal";
import { Icon } from "../icons";
import "./onboarding-entry-dialog.css";

export type EntryAction = { mode: "rename" | "delete" | "edit"; entry: OnboardingEntry };
export type UpdatePackFiles = (mutate: (files: OnboardingFile[]) => OnboardingFile[]) => Promise<void>;
const TEXT_EXTENSIONS = new Set(["txt", "md", "csv", "json", "html", "htm", "css", "xml", "yaml", "yml", "log"]);

export function OnboardingEntryDialog({ pack, action, onUpdate, onClose, onSaved }: {
  pack: OnboardingPack;
  action: EntryAction;
  onUpdate: UpdatePackFiles;
  onClose: () => void;
  onSaved: (newName?: string) => void;
}) {
  const files = entryFiles(pack.files, action.entry);
  const [file] = useState(() => "fileId" in action.entry ? files[0] : undefined);
  const originalName = "folder" in action.entry ? action.entry.folder.split("/").pop()! : file?.name ?? "";
  const [name, setName] = useState(originalName);
  const [text, setText] = useState("");
  const [replacement, setReplacement] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isText = !!file && TEXT_EXTENSIONS.has(file.name.split(".").pop()?.toLowerCase() ?? "") && file.size <= 2 * 1024 * 1024;

  useEffect(() => {
    if (action.mode !== "edit" || !file || !isText) return;
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const blob = await getFileBlob(file);
        if (!blob) throw new Error("The file could not be loaded. Check your connection and try again.");
        const contents = await blob.text();
        if (!cancelled) { setText(contents); setLoaded(true); }
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "The file could not be loaded.");
      } finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [action.mode, file, isText]);

  async function save() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (action.mode === "rename") {
        await onUpdate(current => renameOnboardingEntry(current, action.entry, name));
      } else if (action.mode === "delete") {
        await onUpdate(current => {
          const ids = new Set(entryFiles(current, action.entry).map(item => item.id));
          return current.filter(item => !ids.has(item.id));
        });
      } else if (file) {
        if (replacement && replacement.name.split(".").pop()?.toLowerCase() !== file.name.split(".").pop()?.toLowerCase()) {
          throw new Error("Choose a replacement with the same file extension to keep this document readable.");
        }
        const source = replacement ?? new File([text], file.name, { type: file.type || "text/plain" });
        if (source.size > 500 * 1024 * 1024) throw new Error("Choose a file smaller than 500 MB.");
        const uploaded = await uploadFile(`shared/onboarding/${pack.id}/${crypto.randomUUID()}`, source);
        await onUpdate(current => {
          const latest = current.find(item => item.id === file.id);
          if (!latest) throw new Error("This file has been removed. Close this dialog and refresh the pack.");
          if (latest.path !== file.path || latest.data !== file.data || latest.modifiedAt !== file.modifiedAt) {
            throw new Error("This file changed while you were editing. Close and reopen the editor to load the latest version.");
          }
          return current.map(item => item.id === file.id ? {
            ...item, path: uploaded.path, data: uploaded.data,
            type: uploaded.type, size: uploaded.size, modifiedAt: new Date().toISOString(),
          } : item);
        });
      }
      onSaved(action.mode === "rename" ? name.trim() : undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The change could not be saved. Please try again.");
    } finally { setBusy(false); }
  }

  const kind = "folder" in action.entry ? "folder" : "file";
  const title = `${action.mode === "delete" ? "Delete" : action.mode === "edit" ? "Edit" : "Rename"} ${kind}`;
  return <Modal title={title} className={action.mode === "edit" || action.mode === "rename" ? "ob-entry-editor" : undefined} onClose={onClose} actions={<>
    <button className="btn ghost" disabled={busy} onClick={onClose}>Cancel</button>
    <button className={`btn ${action.mode === "delete" ? "danger" : "solid"}`}
      disabled={busy || !files.length || (action.mode === "rename" && !name.trim()) ||
        (action.mode === "edit" && !replacement && (!isText || !loaded || loading))}
      onClick={() => void save()}>{busy ? "Saving…" : action.mode === "delete" ? `Delete ${kind}` : "Save changes"}</button>
  </>}>
    {action.mode === "rename" && <div className="field"><label htmlFor="ob-entry-name">Name</label>
      <input id="ob-entry-name" autoFocus value={name} disabled={busy} onChange={event => setName(event.target.value)}
        onKeyDown={event => { if (event.key === "Enter" && name.trim()) void save(); }} />
      {kind === "folder" && <small>All nested folders and files will keep their locations inside this folder.</small>}
    </div>}
    {action.mode === "delete" && <p>Delete “{originalName}”{kind === "folder" ? ` and all ${files.length} files inside it` : ""}? This removes access for everyone using this pack. This cannot be undone.</p>}
    {action.mode === "edit" && <>
      <p className="ob-edit-filename"><Icon name="document" size={18} /><span>{originalName}</span></p>
      {loading && <LoadingIndicator label="Loading file…" />}
      {isText && loaded && !replacement && <div className="field"><label htmlFor="ob-entry-content">File contents</label>
        <textarea id="ob-entry-content" value={text} disabled={busy} onChange={event => setText(event.target.value)} rows={18} spellCheck={false} />
      </div>}
      <div className="ob-file-picker" onDragOver={event => event.preventDefault()} onDrop={event => {
        event.preventDefault();
        if (!busy) setReplacement(event.dataTransfer.files[0] ?? null);
      }}>
        <label className="field">{isText ? "Drop or choose a replacement (optional)" : "Drop or choose an updated file"}
          <input type="file" disabled={busy} onChange={event => setReplacement(event.target.files?.[0] ?? null)} />
        </label>
        {replacement && <p role="status">Replace contents with {replacement.name}. <button className="btn ghost sm" disabled={busy} onClick={() => setReplacement(null)}>Clear</button></p>}
      </div>
    </>}
    {error && <p className="ob-error" role="alert">{error}</p>}
  </Modal>;
}
