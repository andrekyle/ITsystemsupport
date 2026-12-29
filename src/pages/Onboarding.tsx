import { isAdminRole } from "../types";
import { staffRolesForProfile, useAssignments } from "../lib/assignments";
import { Fragment, useMemo, useRef, useState } from "react";
import JSZip from "jszip";
import { Icon } from "../icons";
import type { Profile, Route } from "../types";
import {
  useOnboardingPacks,
  type OnboardingFile,
  type OnboardingPack,
} from "../store";
import { getFileBlob, getFileUrl, uploadFile } from "../lib/files";
import { ConfirmModal, Modal } from "../components/Modal";
import { OnboardingEntryDialog, type EntryAction, type UpdatePackFiles } from "../components/OnboardingEntryDialog";
import { Select } from "../components/Select";
import { CourseCreator } from "../components/CourseCreator";
import { QualificationPackUploadHelp } from "../components/QualificationPackUploadHelp";
import { FolderUploadDialog } from "../components/FolderUploadDialog";
import "./onboarding-upload.css";
import "./qualification-packs.css";
import "./pack-browser.css";
import { Button } from "@fluentui/react-components";
import {
  ArchiveRegular,
  DocumentRegular,
  ImageRegular,
} from "@fluentui/react-icons";
import { logAudit } from "../lib/audit";
import { qualificationPackCustomImage, qualificationTile } from "../lib/qualificationTile";
import { QualificationPackBanner } from "../components/QualificationPackBanner";
import { fileToImageDataUrl } from "../components/Avatar";
import {
  archiveFilePaths, fileTypeLabel, droppedFiles,
  onboardingFilePath, onboardingFolders, parentFolder, selectedFiles, withoutUploadRoot,
  type UploadSelection,
} from "../lib/onboardingFiles";
import windowsFolderUrl from "../../scripts/windows.svg?url";

/** Largest onboarding folder/batch accepted, in megabytes. */
const MAX_PACK_MB = 500;


interface FileGroup {
  id: string;
  label: string;
  icon: string;
  extensions: string[];
}

/** File-type summaries for pack cards and upload selections. */
const FILE_GROUPS: FileGroup[] = [
  { id: "documents", label: "Documents", icon: "document", extensions: ["doc", "docx", "rtf", "odt", "txt"] },
  { id: "pdfs", label: "PDFs", icon: "clipboard", extensions: ["pdf"] },
  { id: "presentations", label: "Presentations", icon: "presenter", extensions: ["ppt", "pptx", "odp"] },
  { id: "spreadsheets", label: "Spreadsheets", icon: "chart", extensions: ["xls", "xlsx", "csv", "ods"] },
  { id: "web", label: "Web pages", icon: "globe", extensions: ["html", "htm"] },
  { id: "images", label: "Images", icon: "image", extensions: ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"] },
  { id: "archives", label: "Archives", icon: "layers", extensions: ["zip", "rar", "7z"] },
];

const OTHER_GROUP: FileGroup = { id: "other", label: "Other files", icon: "folder", extensions: [] };

const extOf = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";

function groupOf(file: OnboardingFile): FileGroup {
  const ext = extOf(file.name);
  return FILE_GROUPS.find((g) => g.extensions.includes(ext)) ?? OTHER_GROUP;
}

/** Files that a browser can display directly in a new tab. */
const PREVIEWABLE = new Set(["pdf"]);

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** New-folder / rename dialog. */
function PackDialog({
  pack,
  busy,
  onSave,
  onCancel,
}: {
  pack: OnboardingPack | null;
  busy: boolean;
  onSave: (name: string, description: string, audience: "learners" | "staff", banner: Pick<OnboardingPack, "saqaId" | "bannerTitle" | "bannerImage" | "bannerImageVersion">) => void;
  onCancel: () => void;
}) {
  const initialTile = qualificationTile(pack?.name ?? "", pack?.saqaId);
  const [name, setName] = useState(initialTile.title);
  const [saqaId, setSaqaId] = useState(initialTile.saqaId ?? "");
  const [description, setDescription] = useState(pack?.description ?? "");
  const [audience, setAudience] = useState<"learners" | "staff">(pack?.audience ?? "learners");
  const [bannerTitle, setBannerTitle] = useState(pack?.bannerTitle ? qualificationTile(pack.bannerTitle).title : "");
  const initialImage = pack ? qualificationPackCustomImage(pack) : undefined;
  const [bannerImage, setBannerImage] = useState(initialImage ?? "");
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState("");
  const bannerInput = useRef<HTMLInputElement>(null);
  const [bannerFileName, setBannerFileName] = useState(initialImage ? "Custom image selected" : "");
  const tile = qualificationTile(name, saqaId);
  const validSaqaId = !saqaId.trim() || /^\d{1,9}$/.test(saqaId.trim());
  const valid = name.trim().length > 0 && validSaqaId && bannerTitle.trim().split(/\n/).length <= 2;
  return (
    <Modal
      title={pack ? "Edit qualification tile" : "New onboarding pack"}
      className="ob-pack-modal"
      onClose={() => {
        if (!busy) onCancel();
      }}
      actions={
        <>
          <button className="btn ghost" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
          <button
            className="btn solid"
            disabled={busy || imageBusy || !valid}
            onClick={() => onSave(tile.title, description, audience, { saqaId: saqaId.trim(), bannerTitle: bannerTitle.trim() ? qualificationTile(bannerTitle).title : undefined, bannerImage: bannerImage || undefined, bannerImageVersion: 1 })}
          >
            {pack ? "Save changes" : "Create pack"}
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="pack-name">Pack name</label>
        <input
          id="pack-name"
          autoFocus
          value={name}
          placeholder="e.g. Week 1 induction pack"
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="pack-saqa-id">SAQA ID (optional)</label>
        <input id="pack-saqa-id" value={saqaId} inputMode="numeric" maxLength={9}
          placeholder="e.g. 101321" disabled={busy} aria-invalid={!validSaqaId}
          aria-describedby="pack-saqa-help" onChange={event => setSaqaId(event.target.value)} />
        <small id="pack-saqa-help" className="pack-banner-help">{validSaqaId ? 'Shown above the title on the tile.' : 'Enter a numeric SAQA ID.'}</small>
      </div>
      <div className="field">
        <label htmlFor="pack-banner-title">Banner text</label>
        <textarea id="pack-banner-title" rows={2} maxLength={180} value={bannerTitle}
          placeholder={tile.title} disabled={busy}
          onChange={event => setBannerTitle(event.target.value)} />
        <small className="pack-banner-help">Use up to two lines. Leave blank to use the pack name.</small>
        {bannerTitle.trim().split(/\n/).length > 2 && <p role="alert">Use no more than two lines.</p>}
      </div>
      <div className="field">
        <label htmlFor="pack-banner-upload">Banner image</label>
        <div className="pack-banner-upload-row">
          <button id="pack-banner-upload" type="button" className="btn ghost sm pack-banner-upload-button" disabled={busy || imageBusy} aria-describedby="pack-banner-image-help" onClick={() => bannerInput.current?.click()}><Icon name="upload" size={16} />{imageBusy ? "Preparing image…" : bannerImage ? "Change image" : "Upload image"}</button>
          <span className="pack-banner-file-name" role="status" title={bannerFileName}>{bannerFileName || "No image selected"}</span>
        </div>
        <small id="pack-banner-image-help" className="pack-banner-help">PNG, JPEG or WebP · Up to 10 MB</small>
        <input ref={bannerInput} id="pack-banner-image" type="file" hidden aria-label="Choose banner image" accept="image/png,image/jpeg,image/webp" disabled={busy || imageBusy}
          onChange={async event => {
            const file = event.target.files?.[0]; event.target.value = '';
            if (!file) return;
            setImageError('');
            if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 10 * 1024 * 1024) {
              setImageError('Choose a PNG, JPEG or WebP image up to 10 MB.'); return;
            }
            setImageBusy(true);
            try { setBannerImage(await fileToImageDataUrl(file, 1600)); setBannerFileName(file.name); }
            catch { setImageError('The image could not be opened. Choose another image.'); }
            finally { setImageBusy(false); }
          }} />
        {bannerImage && <button type="button" className="btn ghost sm" disabled={busy || imageBusy} onClick={() => { setBannerImage(''); setBannerFileName(''); }}>Use default image</button>}
        {imageBusy && <p role="status">Preparing image…</p>}
        {imageError && <p role="alert">{imageError}</p>}
      </div>
      <div className="pack-banner-preview">
        <QualificationPackBanner title={bannerTitle.trim() ? qualificationTile(bannerTitle).title : tile.title} image={bannerImage || tile.image} label={tile.saqaId ? `SAQA ${tile.saqaId}` : 'Qualification pack'} />
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label htmlFor="pack-desc">Description (optional)</label>
        <input
          id="pack-desc"
          value={description}
          placeholder="What learners will find inside"
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Who can access this pack?</label>
        <Select
          value={audience}
          ariaLabel="Who can access this pack?"
          options={[
            { value: "learners", label: "Students and staff" },
            { value: "staff", label: "Facilitators and administrators only" },
          ]}
          onChange={(value) => setAudience(value as "learners" | "staff")}
        />
      </div>
    </Modal>
  );
}

function FileTypeIcon({ name }: { name: string }) {
  const ext = extOf(name);
  if (ext === "pdf") return <img className="ob-real-file-icon ob-real-file-pdf-image" src="/icons/pdf-file-icon.webp" alt="" aria-hidden="true" />;
  if (["doc", "docx", "rtf", "odt"].includes(ext)) return <img className="ob-real-file-icon ob-real-file-word-image" src="/icons/word-file-icon.webp" alt="" aria-hidden="true" />;
  if (["xls", "xlsx", "csv", "ods"].includes(ext)) return <img className="ob-real-file-icon ob-real-file-excel-image" src="/icons/excel-file-icon.webp" alt="" aria-hidden="true" />;
  const IconComponent = ["ppt", "pptx", "odp"].includes(ext) ? DocumentRegular
          : ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"].includes(ext) ? ImageRegular
            : ["zip", "rar", "7z"].includes(ext) ? ArchiveRegular : DocumentRegular;
  return <IconComponent className={`ob-real-file-icon ob-real-file-${ext || "generic"}`} aria-hidden="true" />;
}

function ExplorerFolderIcon({ open = false, name = '' }: { open?: boolean; name?: string }) {
  const label = name.split('/').pop()?.trim().toLowerCase() ?? '';
  if (/\.(docx?|rtf|odt)$/.test(label) || /^(?:microsoft\s+)?word(?:\s+(?:files|documents))?$/.test(label)) return <FileTypeIcon name="document.docx" />;
  if (/\.pdf$/.test(label) || /^pdfs?(?:\s+(?:files|documents))?$/.test(label)) return <FileTypeIcon name="document.pdf" />;
  return <img className={`ob-real-folder-icon${open ? " is-open" : ""}`} src={windowsFolderUrl} alt="" aria-hidden="true" />;
}

interface UploadProgress {
  totalFiles: number;
  completedFiles: number;
  failedFiles: number;
  totalBytes: number;
  transferredBytes: number;
  fileIndex: number;
  fileName: string;
  filePercent: number;
  stage: "uploading" | "saving" | "failed";
}

function uploadPercent(progress: UploadProgress) {
  const fraction = progress.totalBytes > 0 ? progress.transferredBytes / progress.totalBytes : progress.completedFiles / progress.totalFiles;
  return Math.min(100, Math.max(0, Math.floor(fraction * 100)));
}

function UploadStatus({ progress }: { progress: UploadProgress }) {
  const percent = uploadPercent(progress);
  return <div className="ob-upload-progress" aria-live="polite">
    <div className="ob-upload-progress-heading"><strong>{progress.stage === "saving" ? "Saving pack…" : progress.stage === "failed" ? "Upload interrupted" : "Uploading files"}</strong><strong>{percent}%</strong></div>
    <progress value={percent} max={100} aria-label="Overall upload progress" />
    <span>{progress.completedFiles} of {progress.totalFiles} files uploaded · {fmtSize(progress.transferredBytes)} of {fmtSize(progress.totalBytes)}</span>
    {progress.failedFiles > 0 && <span className="ob-error">{progress.failedFiles} {progress.failedFiles === 1 ? "file failed" : "files failed"}</span>}
    {progress.stage === "uploading" && <span className="ob-upload-current-file">File {progress.fileIndex} of {progress.totalFiles}: {progress.fileName} ({progress.filePercent}%)</span>}
  </div>;
}

/** Review the selected files in the app before uploading the qualification pack. */
function UploadPackDialog({
  busy,
  progress,
  error,
  onUpload,
  onCancel,
}: {
  busy: boolean;
  progress: UploadProgress | null;
  error: string | null;
  onUpload: (name: string, description: string, audience: "learners" | "staff", files: UploadSelection[], saqaId: string) => void;
  onCancel: () => void;
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [saqaId, setSaqaId] = useState<string>();
  const tile = qualificationTile(name, saqaId);
  const validSaqaId = !tile.saqaId || /^\d{1,9}$/.test(tile.saqaId);
  const [description, setDescription] = useState("");
  const [audience, setAudience] = useState<"learners" | "staff">("learners");
  const [folderMode, setFolderMode] = useState(true);
  const [files, setFiles] = useState<UploadSelection[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const totalBytes = useMemo(() => files.reduce((sum, item) => sum + item.file.size, 0), [files]);
  const isOverLimit = totalBytes > MAX_PACK_MB * 1024 * 1024;

  function acceptFiles(next: UploadSelection[], suggestedName?: string) {
    if (!next.length) return;
    setFiles(next);
    setSelectedFolder(suggestedName ?? null);
    setSelectionError(
      next.reduce((sum, item) => sum + item.file.size, 0) > MAX_PACK_MB * 1024 * 1024
        ? `This folder is larger than ${MAX_PACK_MB} MB. Remove files or choose a smaller folder.`
        : null
    );
    if (!name.trim() && suggestedName) setName(suggestedName);
  }

  function chooseFolder() {
    setFolderDialogOpen(true);
  }

  async function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (busy) return;
    try {
      const { files: dropped, folderName } = await droppedFiles(event.dataTransfer);
      acceptFiles(folderName ? withoutUploadRoot(dropped) : dropped, folderName);
    } catch (error) {
      setSelectionError(error instanceof Error ? error.message : "The dropped folder could not be read.");
    }
  }

  const groups = useMemo(() => {
    const counts = new Map<string, number>();
    files.forEach(({ file }) => {
      const group = FILE_GROUPS.find((item) => item.extensions.includes(extOf(file.name))) ?? OTHER_GROUP;
      counts.set(group.label, (counts.get(group.label) ?? 0) + 1);
    });
    return [...counts.entries()];
  }, [files]);

  return (
    <>
    <Modal
      title="Upload onboarding pack"
      className="ob-upload-modal"
      onClose={() => {
        if (!busy) onCancel();
      }}
      actions={
        <>
          {progress && <UploadStatus progress={progress} />}
          {error && <p className="ob-upload-error" role="alert">{error}</p>}
          <button className="btn ghost" disabled={busy} onClick={onCancel}>Cancel</button>
          <button
            className="btn solid"
            disabled={busy || !name.trim() || !validSaqaId || !files.length || isOverLimit}
            onClick={() => onUpload(tile.title, description, audience, files, tile.saqaId || '')}
          >
            {busy ? progress?.stage === "saving" ? "Saving pack…" : `Uploading ${progress ? uploadPercent(progress) : 0}%` : `Upload ${files.length || ""} file${files.length === 1 ? "" : "s"}`}
          </button>
        </>
      }
    >
      <p className="page-sub ob-upload-help">
        Select documents and other resources for this pack. Folder uploads keep their subfolders and original file locations.
      </p>
      <div className="field">
        <label htmlFor="upload-pack-name">Pack name</label>
        <input id="upload-pack-name" autoFocus value={name} placeholder="e.g. System Support Material" onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="upload-pack-saqa-id">SAQA ID (optional)</label>
        <input id="upload-pack-saqa-id" value={saqaId ?? tile.saqaId ?? ''} inputMode="numeric" maxLength={9}
          placeholder="e.g. 101321" disabled={busy} aria-invalid={!validSaqaId}
          aria-describedby="upload-pack-saqa-help" onChange={event => setSaqaId(event.target.value.trim())} />
        <small id="upload-pack-saqa-help" className="pack-banner-help">{validSaqaId ? 'Shown above the title on the tile.' : 'Enter a numeric SAQA ID.'}</small>
      </div>
      <div className="field">
        <label htmlFor="upload-pack-desc">Description (optional)</label>
        <input id="upload-pack-desc" value={description} placeholder="What learners will find inside" onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div className="field">
        <label>Who can access this pack?</label>
        <Select
          value={audience}
          ariaLabel="Who can access this pack?"
          options={[
            { value: "learners", label: "Students and staff" },
            { value: "staff", label: "Facilitators and administrators only" },
          ]}
          onChange={(value) => setAudience(value as "learners" | "staff")}
        />
      </div>
      <div
        className={`ob-file-picker${isOverLimit ? " invalid" : ""}`}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => void handleDrop(e)}
        onClick={() => {
          if (!busy) folderMode ? chooseFolder() : fileRef.current?.click();
        }}
      >
        <Icon name={folderMode ? "folder" : "document"} size={24} />
        <span>
          <strong>{files.length ? `${files.length} files · ${fmtSize(totalBytes)}` : `Drop or choose ${folderMode ? "a folder" : "files"}`}</strong>
          <small>Uploads may contain up to {MAX_PACK_MB} MB</small>
        </span>
        <span className="ob-upload-mode" onClick={(e) => e.stopPropagation()}>
          <span className={!folderMode ? "active" : ""}>Files</span>
          <button
            type="button"
            className="ob-mode-toggle"
            role="switch"
            aria-checked={folderMode}
            aria-label="Upload a folder instead of individual files"
            disabled={busy}
            onClick={() => setFolderMode((current) => !current)}
          >
            <span className="ob-mode-knob" />
          </button>
          <span className={folderMode ? "active" : ""}>Folder</span>
        </span>
      </div>
      <input
        ref={fileRef}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          acceptFiles(selectedFiles(Array.from(e.target.files ?? [])));
          e.target.value = "";
        }}
      />
      {selectionError && <div className="ob-selection-error" role="alert">{selectionError}</div>}
      {!!files.length && <section className="ob-upload-review" aria-label="Review selected files">
        <div className="ob-upload-review-heading">
          <div><strong>{selectedFolder ?? "Selected files"}</strong><span>{files.length} {files.length === 1 ? "file" : "files"} · {fmtSize(totalBytes)}</span></div>
          <button type="button" className="btn ghost sm" disabled={busy} onClick={() => { setFiles([]); setSelectedFolder(null); setSelectionError(null); }}>Clear selection</button>
        </div>
        <ul>{files.slice(0, 8).map(({ file, relativePath }, index) => <li key={`${relativePath}-${index}`}>{relativePath || file.name}</li>)}</ul>
        {files.length > 8 && <p>And {files.length - 8} more files</p>}
        <p>Review your selection, then choose Upload to add it to the pack.</p>
      </section>}
      {!!groups.length && (
        <div className="ob-selected-groups" aria-label="Selected file types">
          {groups.map(([label, count]) => <span key={label}>{label} · {count}</span>)}
        </div>
      )}
    </Modal>
    {folderDialogOpen && <FolderUploadDialog title="Choose pack folder" confirmLabel="Use selected files" stripRoot maxBytes={MAX_PACK_MB * 1024 * 1024}
      onCancel={() => setFolderDialogOpen(false)} onConfirm={(selection, folderName) => { acceptFiles(selection, folderName); setFolderDialogOpen(false); }} />}
    </>
  );
}

/** Details view with pack-relative folders and files grouped by type. */
export function PackExplorer({
  pack,
  canManage,
  profile,
  onBack,
  onCreateCourse,
  onUpload,
  onRemoveFile,
  onUpdateFiles,
}: {
  pack: OnboardingPack;
  canManage: boolean;
  profile: Profile;
  onBack: () => void;
  onCreateCourse?: () => void;
  onUpload: (files: UploadSelection[]) => void;
  onRemoveFile: (file: OnboardingFile) => void;
  onUpdateFiles?: UpdatePackFiles;
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const explorerRef = useRef<HTMLDivElement | null>(null);
  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState("");
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(() => new Set());
  const [folderPaneWidth, setFolderPaneWidth] = useState(() => {
    const saved = Number(localStorage.getItem("itss.onboarding.folderPaneWidth"));
    return Number.isFinite(saved) && saved >= 190 ? saved : 260;
  });
  const [sort, setSort] = useState<{ column: "name" | "modified" | "type" | "size"; descending: boolean }>({
    column: "type", descending: false,
  });
  const [opening, setOpening] = useState<string | null>(null);
  const [entryAction, setEntryAction] = useState<EntryAction | null>(null);
  const [preview, setPreview] = useState<{ file: OnboardingFile; url: string } | null>(null);
  const [previewWidth, setPreviewWidth] = useState(420);
  const [downloadingPack, setDownloadingPack] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const folders = useMemo(() => onboardingFolders(pack.files), [pack.files]);
  const currentFolder = folders.includes(folder) ? folder : "";
  const search = query.trim().toLowerCase();
  const searchScope = currentFolder ? `${currentFolder}/` : "";

  const filtered = useMemo(() => {
    const matches = pack.files.filter(file => {
      const path = onboardingFilePath(file);
      if (!search) return parentFolder(path) === currentFolder;
      if (searchScope && !path.startsWith(searchScope)) return false;
      return path.toLowerCase().includes(search) || file.name.toLowerCase().includes(search);
    });
    return matches.sort((a, b) => {
      let result = 0;
      if (sort.column === "size") result = a.size - b.size;
      else if (sort.column === "modified") {
        result = new Date(a.modifiedAt ?? a.uploadedAt).getTime() - new Date(b.modifiedAt ?? b.uploadedAt).getTime();
      } else {
        const aValue = sort.column === "type" ? fileTypeLabel(a.name) : a.name;
        const bValue = sort.column === "type" ? fileTypeLabel(b.name) : b.name;
        result = aValue.localeCompare(bValue, undefined, { numeric: true });
      }
      return (sort.descending ? -result : result) || onboardingFilePath(a).localeCompare(onboardingFilePath(b));
    });
  }, [pack.files, currentFolder, search, searchScope, sort]);
  const childFolders = folders.filter(path => parentFolder(path) === currentFolder &&
    (!search || path.toLowerCase().includes(search) ||
      filtered.some(file => onboardingFilePath(file).startsWith(`${path}/`))))
    .sort((a, b) => (sort.column === "name" && sort.descending ? -1 : 1) * a.localeCompare(b, undefined, { numeric: true }));
  const fileGroups = [...FILE_GROUPS, OTHER_GROUP]
    .map(group => ({ group, files: filtered.filter(file => groupOf(file).id === group.id) }))
    .filter(({ files }) => files.length > 0);
  const allFileTypeTotals = [...FILE_GROUPS, OTHER_GROUP]
    .map(group => ({ group, count: pack.files.filter(file => {
      const path = onboardingFilePath(file);
      return (!currentFolder || path.startsWith(`${currentFolder}/`)) && groupOf(file).id === group.id;
    }).length }))
    .filter(({ count }) => count > 0);
  const selectedFolderFiles = pack.files.filter(file => !currentFolder || onboardingFilePath(file).startsWith(`${currentFolder}/`));
  const selectedFolderCount = folders.filter(path => !currentFolder || path.startsWith(`${currentFolder}/`)).length;

  function navigateFolder(path: string) {
    setFolder(path);
    setQuery("");
    setError(null);
  }

  function selectFolder(path: string, hasChildren: boolean) {
    navigateFolder(path);
    if (!hasChildren) return;
    setExpandedFolders(current => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  function beginFolderPaneResize(event: React.PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const handle = event.currentTarget;
    const startX = event.clientX;
    const startWidth = folderPaneWidth;
    handle.setPointerCapture(event.pointerId);
    const move = (next: PointerEvent) => {
      const available = explorerRef.current?.clientWidth ?? 900;
      setFolderPaneWidth(Math.min(Math.max(startWidth + next.clientX - startX, 190), Math.max(190, available - 380)));
    };
    const stop = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", stop);
      handle.removeEventListener("pointercancel", stop);
      setFolderPaneWidth(width => {
        localStorage.setItem("itss.onboarding.folderPaneWidth", String(width));
        return width;
      });
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", stop);
    handle.addEventListener("pointercancel", stop);
  }

  function addSelection(files: File[], isFolder = false) {
    try {
      const selections = selectedFiles(files).map(item => ({
        ...item,
        relativePath: currentFolder ? `${currentFolder}/${item.relativePath}` : item.relativePath,
      }));
      if (selections.length) onUpload(selections);
    } catch (error) {
      setError(error instanceof Error ? error.message : `The selected ${isFolder ? "folder" : "files"} could not be read.`);
    }
  }

  async function downloadFile(file: OnboardingFile) {
    setError(null);
    try {
      const blob = await getFileBlob(file);
      if (!blob) throw new Error(`"${file.name}" could not be downloaded. Check your connection and try again.`);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = file.name;
      link.click();
      URL.revokeObjectURL(link.href);
      logAudit(profile, "onboarding.download", `Downloaded "${onboardingFilePath(file)}"`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "The file could not be downloaded.");
    }
  }

  async function openFile(file: OnboardingFile) {
    setError(null);
    if (!PREVIEWABLE.has(extOf(file.name))) {
      setError(`Preview is not available for "${file.name}". Use its download icon to save it.`);
      return;
    }
    setOpening(file.id);
    try {
      const url = await getFileUrl(file);
      if (!url) throw new Error(`"${file.name}" could not be opened. Check your connection and try again.`);
      setPreview({ file, url });
    } catch (error) {
      setError(error instanceof Error ? error.message : "The file could not be opened.");
    } finally { setOpening(null); }
  }

  async function downloadPack() {
    if (!pack.files.length || downloadingPack) return;
    setDownloadingPack(true);
    setError(null);
    try {
      const zip = new JSZip();
      const paths = archiveFilePaths(pack.files);
      for (const [index, file] of pack.files.entries()) {
        const blob = await getFileBlob(file);
        if (!blob) throw new Error(`"${file.name}" could not be downloaded. No ZIP was created; check your connection and try again.`);
        zip.file(paths[index], blob, { date: new Date(file.modifiedAt ?? file.uploadedAt) });
      }
      const archive = await zip.generateAsync({ type: "blob" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(archive);
      link.download = `${pack.name.replace(/[^a-z0-9._-]+/gi, "-").replace(/^-|-$/g, "") || "onboarding-pack"}.zip`;
      link.click();
      URL.revokeObjectURL(link.href);
      logAudit(profile, "onboarding.download", `Downloaded onboarding pack "${pack.name}"`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "The pack could not be downloaded.");
    } finally {
      setDownloadingPack(false);
    }
  }

  return (
    <div className="pack-browser">
      <nav className="ob-crumbs" aria-label="Pack location">
        <button className="ob-crumb-link" onClick={onBack}>
          <Icon name="arrowLeft" size={14} />
          All packs
        </button>
        <Icon name="chevronRight" size={14} />
        <button className="ob-crumb-link" aria-current={!currentFolder ? "page" : undefined} onClick={() => navigateFolder("")}>{pack.name}</button>
        {currentFolder.split("/").filter(Boolean).map((part, index, parts) => (
          <span className="ob-crumb-part" key={parts.slice(0, index + 1).join("/")}>
            <Icon name="chevronRight" size={14} />
            <button className="ob-crumb-link" aria-current={index === parts.length - 1 ? "page" : undefined} onClick={() => navigateFolder(parts.slice(0, index + 1).join("/"))}>{part}</button>
          </span>
        ))}
      </nav>

      <header className="ob-pack-detail-header">
        <div className="ob-pack-detail-identity">
          <img src="/images/learning-activities/qualification-packs-gold.svg" alt="" width="64" height="64" />
          <div className="ob-pack-detail-copy">
            <span className="ob-pack-detail-eyebrow">Qualification pack</span>
            <h1>{pack.name}</h1>
            <div className="ob-pack-detail-meta"><span className="ob-pack-file-count"><Icon name="document" size={14} />{pack.files.length} {pack.files.length === 1 ? "file" : "files"}</span><span>Added by {pack.by}</span><time dateTime={pack.createdAt}>{fmtDate(pack.createdAt)}</time></div>
            {pack.description?.trim() && pack.description.trim() !== pack.name.trim() && <p>{pack.description}</p>}
          </div>
        </div>
        {onCreateCourse && <button type="button" className="btn ob-pack-create-course" onClick={onCreateCourse}><Icon name="plus" size={16} />Create course</button>}
      </header>

      <div className="ob-toolbar ob-explorer-toolbar">
        <button className="btn ghost sm" disabled={!currentFolder} onClick={() => navigateFolder(parentFolder(currentFolder))}>
          <Icon name="arrowLeft" size={14} /> Up
        </button>
        <div className="ob-search">
          <Icon name="search" size={15} />
          <input
            value={query}
            placeholder="Search this folder…"
            aria-label="Search this folder"
            type="search"
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && <button className="ob-search-clear" type="button" aria-label="Clear search" onClick={() => setQuery("")}>×</button>}
        </div>
        {canManage && (
          <div className="ob-explorer-actions">
            <button className="btn solid sm" onClick={() => fileRef.current?.click()}>
              <Icon name="plus" size={14} /> Add files
            </button>
            <button className="btn ghost sm" onClick={() => setFolderDialogOpen(true)}>
              <Icon name="folder" size={14} /> Add folder
            </button>
          </div>
        )}
        <button
          className="btn ghost sm"
          disabled={!pack.files.length || downloadingPack}
          onClick={() => void downloadPack()}
        >
          <Icon name="download" size={14} />
          {downloadingPack ? "Preparing ZIP…" : "Download pack"}
        </button>
        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files?.length) addSelection(Array.from(e.target.files));
            e.target.value = "";
          }}
        />
      </div>

      {folderDialogOpen && <FolderUploadDialog title="Add folder to pack" maxBytes={MAX_PACK_MB * 1024 * 1024} onCancel={() => setFolderDialogOpen(false)}
        onConfirm={selection => { const files = selection.map(item => ({ ...item, relativePath: currentFolder ? `${currentFolder}/${item.relativePath}` : item.relativePath })); setFolderDialogOpen(false); onUpload(files); }} />}
      {error && <div className="ob-error" role="alert">{error}</div>}
      {entryAction && canManage && onUpdateFiles && <OnboardingEntryDialog pack={pack} action={entryAction}
        onUpdate={onUpdateFiles} onClose={() => setEntryAction(null)} onSaved={newName => {
          if (newName && "folder" in entryAction.entry) {
            const oldPath = entryAction.entry.folder;
            const newPath = parentFolder(oldPath) ? `${parentFolder(oldPath)}/${newName}` : newName;
            const remap = (path: string) => path === oldPath || path.startsWith(`${oldPath}/`) ? newPath + path.slice(oldPath.length) : path;
            setFolder(remap);
            setExpandedFolders(current => new Set([...current].map(remap)));
          }
          setPreview(null);
          logAudit(profile, `onboarding.entry.${entryAction.mode}`, `${entryAction.mode} ${"folder" in entryAction.entry ? entryAction.entry.folder : entryAction.entry.fileId}${newName ? ` to "${newName}"` : ""} in pack ${pack.id}`);
          setEntryAction(null);
        }} />}
      <div className={`ob-explorer${preview ? " has-preview" : ""}`} ref={explorerRef} style={{ "--ob-folder-pane": `${folderPaneWidth}px`, "--ob-preview-width": `${previewWidth}px` } as React.CSSProperties}>
        <nav className="ob-folder-nav" aria-label="Pack folders">
          <Button appearance="subtle" data-app-tooltip="" className={!currentFolder ? "active" : ""} aria-current={!currentFolder ? "location" : undefined}
            aria-expanded={folders.length ? expandedFolders.has("") : undefined}
            onClick={() => selectFolder("", folders.length > 0)}>
            {folders.length > 0 && <Icon name="chevronRight" size={13} className={`ob-folder-disclosure${expandedFolders.has("") ? " open" : ""}`} />}
            <ExplorerFolderIcon /><span className="ob-folder-label">{pack.name}</span>
          </Button>
          {folders.filter(path => {
            if (!expandedFolders.has("")) return false;
            const parts = path.split("/");
            return parts.slice(0, -1).every((_, index) => expandedFolders.has(parts.slice(0, index + 1).join("/")));
          }).map(path => {
            const hasChildren = folders.some(candidate => parentFolder(candidate) === path);
            const isExpanded = expandedFolders.has(path);
            return <Button appearance="subtle" key={path} data-app-tooltip="" aria-label={`Go to folder ${path}`}
              className={currentFolder === path ? "active" : ""}
              aria-current={currentFolder === path ? "location" : undefined}
              aria-expanded={hasChildren ? isExpanded : undefined}
              style={{ paddingLeft: 12 + path.split("/").length * 14 }}
              onClick={() => selectFolder(path, hasChildren)}>
              {hasChildren
                ? <Icon name="chevronRight" size={13} className={`ob-folder-disclosure${isExpanded ? " open" : ""}`} />
                : <span className="ob-folder-disclosure-placeholder" />}
              <ExplorerFolderIcon open={isExpanded} name={path} /><span className="ob-folder-label">{path.split("/").pop()}</span>
            </Button>;
          })}
        </nav>
        <div
          className="ob-folder-resizer"
          role="separator"
          aria-label="Resize folder navigation"
          aria-orientation="vertical"
          aria-valuemin={190}
          aria-valuemax={600}
          aria-valuenow={Math.round(folderPaneWidth)}
          tabIndex={0}
          onPointerDown={beginFolderPaneResize}
          onKeyDown={event => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            setFolderPaneWidth(width => {
              const next = Math.min(600, Math.max(190, width + (event.key === "ArrowRight" ? 16 : -16)));
              localStorage.setItem("itss.onboarding.folderPaneWidth", String(next));
              return next;
            });
          }}
        />
        <div className="ob-details-scroll">
          <table className="ob-details" aria-label={`Files in ${currentFolder || pack.name}`}>
            <thead><tr>
              {(["name", "modified", "type", "size"] as const).map(column => (
                <th key={column} scope="col" aria-sort={sort.column === column ? (sort.descending ? "descending" : "ascending") : "none"}>
                  <button onClick={() => setSort({ column, descending: sort.column === column && !sort.descending })}>
                    {{ name: "Name", modified: "Date modified", type: "Type", size: "Size" }[column]}
                    {sort.column === column && <span aria-hidden="true">{sort.descending ? " ↓" : " ↑"}</span>}
                  </button>
                </th>
              ))}
              <th scope="col"><span className="ob-actions-label">Actions</span></th>
            </tr></thead>
            <tbody>
              {childFolders.map(path => (
                <tr key={path} className="ob-folder-row">
                  <td><button className="ob-entry-name" onClick={() => navigateFolder(path)}>
                    <ExplorerFolderIcon open name={path} /><span>{path.split("/").pop()}</span>
                  </button></td>
                  <td>{new Date(Math.max(...pack.files
                    .filter(file => onboardingFilePath(file).startsWith(`${path}/`))
                    .map(file => new Date(file.modifiedAt ?? file.uploadedAt).getTime())))
                    .toLocaleString(undefined, { year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" })}</td>
                  <td>File folder</td>
                  <td />
                  <td>{canManage && onUpdateFiles && <div className="ob-file-actions">
                    <button className="ob-icon-btn" data-app-tooltip={`Rename ${path.split("/").pop()}`} aria-label={`Rename folder ${path}`}
                      onClick={() => setEntryAction({ mode: "rename", entry: { folder: path } })}><Icon name="pencil" size={15} /></button>
                    <button className="ob-icon-btn danger" data-app-tooltip={`Delete ${path.split("/").pop()}`} aria-label={`Delete folder ${path}`}
                      onClick={() => setEntryAction({ mode: "delete", entry: { folder: path } })}><Icon name="trash" size={15} /></button>
                  </div>}</td>
                </tr>
              ))}
              {fileGroups.map(({ group, files }) => (
                <Fragment key={group.id}>
                  {files.map((file) => {
                    const ext = extOf(file.name);
                    return <tr key={file.id} className="ob-details-file-row" data-file-id={file.id}>
                    <td><button className="ob-entry-name"
                      disabled={opening === file.id} onClick={() => void openFile(file)}>
                      <FileTypeIcon name={file.name} /><span>{file.name}</span>
                    </button>
                      <span className="ob-mobile-file-meta">{fmtSize(file.size)} · {fmtDate(file.modifiedAt ?? file.uploadedAt)}</span>
                      {search && parentFolder(onboardingFilePath(file)) !== currentFolder &&
                        <button className="ob-search-location" onClick={() => navigateFolder(parentFolder(onboardingFilePath(file)))}>
                          {parentFolder(onboardingFilePath(file)) || pack.name}
                        </button>}
                    </td>
                    <td>
                      {new Date(file.modifiedAt ?? file.uploadedAt).toLocaleString(undefined, {
                        year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit",
                      })}
                    </td>
                    <td>{fileTypeLabel(file.name)}</td>
                    <td className="ob-details-size">{fmtSize(file.size)}</td>
                    <td><div className="ob-file-actions">
                      {PREVIEWABLE.has(ext) && (
                        <button
                          className="ob-icon-btn"
                          data-app-tooltip={`Open ${file.name}`}
                          aria-label={`Open ${file.name}`}
                          disabled={opening === file.id}
                          onClick={() => void openFile(file)}
                        >
                          <Icon name="eye" size={15} />
                        </button>
                      ) || <span className="ob-action-placeholder" aria-hidden="true" />}
                      <button
                        className="ob-icon-btn"
                        data-app-tooltip={`Download ${file.name}`}
                        aria-label={`Download ${file.name}`}
                        onClick={() => void downloadFile(file)}
                      >
                        <Icon name="download" size={15} />
                      </button>
                      {canManage && (
                        <>
                        {onUpdateFiles && <>
                          <button className="ob-icon-btn" data-app-tooltip={`Edit ${file.name}`} aria-label={`Edit ${file.name}`}
                            onClick={() => setEntryAction({ mode: "edit", entry: { fileId: file.id } })}><Icon name="pencil" size={15} /></button>
                          <button className="ob-icon-btn" data-app-tooltip={`Rename ${file.name}`} aria-label={`Rename ${file.name}`}
                            onClick={() => setEntryAction({ mode: "rename", entry: { fileId: file.id } })}><span aria-hidden="true">Aa</span></button>
                        </>}
                        <button
                          className="ob-icon-btn danger"
                          data-app-tooltip={`Remove ${file.name}`}
                          aria-label={`Remove ${file.name}`}
                          onClick={() => onUpdateFiles ? setEntryAction({ mode: "delete", entry: { fileId: file.id } }) : onRemoveFile(file)}
                        >
                          <Icon name="trash" size={15} />
                        </button>
                        </>
                      )}
                    </div></td>
                  </tr>;
                  })}
                </Fragment>
              ))}
              {!filtered.length && !childFolders.length && <tr><td colSpan={5} className="ob-details-empty">
                {search ? `No files match “${query}” in this folder.` : "This folder is empty."}
              </td></tr>}
            </tbody>
          </table>
        </div>
        {preview && <>
          <div className="ob-preview-resizer" role="separator" aria-label="Resize preview" tabIndex={0}
            onPointerDown={event => {
              event.preventDefault();
              const startX = event.clientX;
              const startWidth = previewWidth;
              const move = (next: PointerEvent) => setPreviewWidth(Math.min(720, Math.max(300, startWidth + startX - next.clientX)));
              const stop = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", stop); };
              window.addEventListener("pointermove", move); window.addEventListener("pointerup", stop);
            }} />
          <aside className="ob-preview" aria-label={`Preview ${preview.file.name}`}>
            <div className="ob-preview-head"><div><strong>{preview.file.name}</strong><span>{fileTypeLabel(preview.file.name)}</span></div><button className="ob-preview-close" aria-label="Close preview" onClick={() => setPreview(null)}>×</button></div>
            <iframe title={`Preview of ${preview.file.name}`} src={preview.url} />
          </aside>
        </>}
      </div>
      <div className="ob-explorer-count ob-type-totals" aria-label="Pack totals">
        <span>{selectedFolderCount} folders</span>
        <span>{selectedFolderFiles.length} files</span>
        {allFileTypeTotals.map(({ group, count }) => <span key={group.id}>{group.label} {count}</span>)}
        {search && <span>{filtered.length} found here</span>}
      </div>
    </div>
  );
}

/**
 * Student onboarding packs — admins and facilitators upload folders of
 * induction material; every learner can browse and download them.
 */
export function OnboardingPage({
  profile,
  route,
  navigate,
}: {
  profile: Profile;
  route: Route;
  navigate: (r: Route) => void;
}) {
  const assignments = useAssignments();
  const staffRoles = staffRolesForProfile(profile, assignments);
  const canManage = isAdminRole(profile.role) || staffRoles.has("Facilitator");
  const { packs, createPack, renamePack, removePack, addFiles, removeFile, updateFiles } = useOnboardingPacks();

  const [dialog, setDialog] = useState<{ pack: OnboardingPack | null } | null>(null);
  const [uploadDialog, setUploadDialog] = useState(false);
  const [uploadGuideOpen, setUploadGuideOpen] = useState(false);
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [dialogBusy, setDialogBusy] = useState(false);
  const [confirmPack, setConfirmPack] = useState<OnboardingPack | null>(null);
  const [confirmFile, setConfirmFile] = useState<OnboardingFile | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canAccessStaffPacks = isAdminRole(profile.role) || staffRoles.has("Facilitator");
  const [packSearch, setPackSearch] = useState("");
  const visiblePacks = useMemo(
    () => packs.filter((pack) => pack.audience !== "staff" || canAccessStaffPacks),
    [packs, canAccessStaffPacks]
  );
  const open = route.packId ? visiblePacks.find((p) => p.id === route.packId) ?? null : null;
  const matchingPacks = visiblePacks.filter(pack => `${pack.name} ${pack.saqaId ?? ""} ${pack.description ?? ""}`.toLowerCase().includes(packSearch.trim().toLowerCase()));

  async function uploadDocuments(packId: string, files: UploadSelection[]): Promise<OnboardingFile[]> {
    setError(null);
    setUploadProgress(null);
    const totalBytes = files.reduce((sum, item) => sum + item.file.size, 0);
    if (totalBytes > MAX_PACK_MB * 1024 * 1024) {
      throw new Error(`This upload is ${fmtSize(totalBytes)}. Onboarding folders may be up to ${MAX_PACK_MB} MB.`);
    }
    if (!files.length) return [];

    const uploaded: OnboardingFile[] = [];
    const failures: string[] = [];
    let uploadedBytes = 0;
    for (let i = 0; i < files.length; i++) {
      const { file, relativePath } = files[i];
      const report = (percent: number, currentBytes = file.size * percent / 100) => setUploadProgress({
        totalFiles: files.length, completedFiles: uploaded.length, failedFiles: failures.length,
        totalBytes, transferredBytes: Math.min(totalBytes, uploadedBytes + currentBytes),
        fileIndex: i + 1, fileName: file.name, filePercent: percent, stage: "uploading",
      });
      report(0);
      setBusy(`Uploading ${i + 1} of ${files.length} — ${file.name}`);
      try {
        const doc = await uploadFile(`shared/onboarding/${packId}/${crypto.randomUUID()}`, file, percent => report(Math.min(100, Math.max(0, percent))));
        uploaded.push({
          ...doc,
          relativePath,
          modifiedAt: new Date(file.lastModified).toISOString(),
          id: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
          by: profile.name,
          byId: profile.id,
        });
        uploadedBytes += file.size;
        report(100, 0);
      } catch (uploadError) {
        failures.push(uploadError instanceof Error ? uploadError.message : `Could not upload ${file.name}`);
        report(0, 0);
      }
    }
    setBusy(null);

    if (!uploaded.length) {
      throw new Error(failures[0] || "None of the selected files could be uploaded.");
    }
    if (failures.length) {
      setError(`${failures.length} of ${files.length} files could not be uploaded. ${failures[0]}`);
    }
    setUploadProgress(current => current ? { ...current, stage: "saving" } : null);
    return uploaded;
  }

  async function handleUpload(packId: string, files: UploadSelection[]) {
    try {
      const uploaded = await uploadDocuments(packId, files);
      if (!uploaded.length) return;
      await addFiles(packId, uploaded);
      setUploadProgress(null);
      logAudit(profile, "onboarding.upload", `Uploaded ${uploaded.length} file(s) to onboarding pack ${packId}`);
    } catch (uploadError) {
      setBusy(null);
      setUploadProgress(current => current ? { ...current, stage: "failed" } : null);
      setError(uploadError instanceof Error ? uploadError.message : "The files could not be uploaded.");
    }
  }

  async function handlePackUpload(
    name: string,
    description: string,
    audience: "learners" | "staff",
    files: UploadSelection[],
    saqaId: string
  ) {
    if (!files.length || !name.trim()) return;
    setDialogBusy(true);
    const uploadId = `pack_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    try {
      const uploaded = await uploadDocuments(uploadId, files);
      const pack = await createPack(profile, name, description, audience, uploaded, { saqaId });
      logAudit(profile, "onboarding.pack.create", `Created onboarding pack "${pack.name}"`);
      logAudit(profile, "onboarding.upload", `Uploaded ${uploaded.length} file(s) to onboarding pack ${pack.id}`);
      setUploadDialog(false);
      setUploadProgress(null);
      navigate({ page: "onboarding", packId: pack.id });
    } catch (uploadError) {
      // A failed cloud save can still have a durable pending pack referencing
      // these objects. Keep them available for the next sync retry.
      setBusy(null);
      setUploadProgress(current => current ? { ...current, stage: "failed" } : null);
      setError(uploadError instanceof Error ? uploadError.message : "The pack could not be uploaded.");
    } finally {
      setDialogBusy(false);
    }
  }

  async function saveDialog(name: string, description: string, audience: "learners" | "staff", banner: Pick<OnboardingPack, "saqaId" | "bannerTitle" | "bannerImage" | "bannerImageVersion">) {
    setDialogBusy(true);
    try {
      if (dialog?.pack) {
        await renamePack(dialog.pack.id, name, description, audience, banner);
      } else {
        const pack = await createPack(profile, name, description, audience, [], banner);
        logAudit(profile, "onboarding.pack.create", `Created onboarding pack "${pack.name}"`);
      }
      setDialog(null);
    } catch {
      setError("The pack could not be saved — check your connection and try again.");
    }
    setDialogBusy(false);
  }

  return (
    <>
      {!open && (
        <div className="qualification-packs">
          <header className="qualification-packs-image-heading">
            <img src="/images/learning-activities/qualification-packs-gold.svg" alt="" width="96" height="96" />
            <div><div className="eyebrow">Qualification Packs</div>
              <h1 className="page-title">Qualification Packs</h1>
              <p className="page-sub">{canManage ? "Create packs of induction material ? documents, PDFs, presentations, spreadsheets, images and web pages." : "Download your induction material. Open a pack to browse documents, PDFs, presentations, spreadsheets and images."}</p>
            </div>
          </header>

          <div className="ob-toolbar">
            {canManage && (
              <div className="ob-toolbar-actions">
                <button className="btn solid sm" onClick={() => { setError(null); setUploadProgress(null); setUploadDialog(true); }}>
                  <Icon name="folder" size={14} />
                  Upload pack
                </button>
                <button type="button" className="btn sm ob-upload-guide-button" aria-haspopup="dialog" onClick={() => setUploadGuideOpen(true)}>How to upload a qualification pack</button>
                {isAdminRole(profile.role) && <button className="btn ghost sm" disabled={!packs.length} onClick={() => setCreatingCourse(true)}>
                  <Icon name="plus" size={14} /> Create course
                </button>}
              </div>
            )}
            <span className="ob-count">
              {visiblePacks.length} {visiblePacks.length === 1 ? "pack" : "packs"} available
            </span>
          </div>

          <div className="qualification-pack-search"><Icon name="search" size={17} /><input type="search" aria-label="Search qualification packs" placeholder="Search packs" value={packSearch} onChange={event => setPackSearch(event.target.value)} /></div>
          <h2 className="qualification-pack-list-title">{packSearch.trim() ? "Search results" : "Available packs"}</h2>
          {visiblePacks.length > 0 && !matchingPacks.length && <p className="muted">No packs match your search.</p>}
          {!visiblePacks.length ? (
            <div className="ob-empty card">
              <Icon name="folder" size={30} />
              <strong>No qualification packs yet</strong>
              <span>
                {canManage
                  ? "Create a pack to group the induction documents your learners need."
                  : "Your facilitator has not published any qualification packs yet."}
              </span>
            </div>
          ) : (
            <div className="ob-pack-grid">
              {matchingPacks.map((pack) => {
                const types = new Set(pack.files.map((f) => groupOf(f).label));
                const tile = qualificationTile(pack.name, pack.saqaId);
                return (
                  <div key={pack.id} className="ob-pack card">
                    <button
                      className="ob-pack-open"
                      onClick={() => navigate({ page: "onboarding", packId: pack.id })}
                    >
                      <QualificationPackBanner title={pack.bannerTitle ? qualificationTile(pack.bannerTitle).title : tile.title} image={qualificationPackCustomImage(pack) || tile.image} label={tile.saqaId ? `SAQA ${tile.saqaId}` : 'Qualification pack'} />
                      <span className="ob-pack-copy">
                        <span className="ob-pack-heading">
                          <Icon name={tile.icon} size={22} />
                          <strong>{tile.title.replace(/\b(Level)\s+(\d+)\b/gi, "$1\u00a0$2")}</strong>
                        </span>
                        {pack.description && <small className="qualification-pack-description">{pack.description}</small>}
                        <small>{`${pack.files.length} ${pack.files.length === 1 ? "file" : "files"}${types.size ? ` · ${[...types].join(", ")}` : ""}`}{pack.audience === "staff" ? " · Staff only" : ""}</small>
                      </span>
                    </button>
                    {canManage && (
                      <div className="ob-pack-actions">
                        <button
                          className="ob-icon-btn"
                          data-app-tooltip={`Edit image and text for ${pack.name}`}
                          aria-label={`Edit tile for ${pack.name}`}
                          onClick={() => setDialog({ pack })}
                        >
                          <Icon name="pencil" size={15} />
                        </button>
                        <button
                          className="ob-icon-btn danger"
                          data-app-tooltip={`Delete ${pack.name}`}
                          aria-label={`Delete ${pack.name}`}
                          onClick={() => setConfirmPack(pack)}
                        >
                          <Icon name="trash" size={15} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {open && (
        <PackExplorer
          key={open.id}
          pack={open}
          canManage={canManage}
          profile={profile}
          onBack={() => navigate({ page: "onboarding" })}
          onCreateCourse={isAdminRole(profile.role) ? () => setCreatingCourse(true) : undefined}
          onUpload={(files) => void handleUpload(open.id, files)}
          onRemoveFile={setConfirmFile}
          onUpdateFiles={async mutate => { await updateFiles(open.id, mutate); }}
        />
      )}

      {route.packId && !open && (
        <div className="ob-empty card">
          <Icon name="folder" size={30} />
          <strong>That pack is no longer available</strong>
          <span>It may have been removed.</span>
          <button className="btn ghost sm" onClick={() => navigate({ page: "onboarding" })}>
            Back to all packs
          </button>
        </div>
      )}

      {!uploadDialog && (busy || error || uploadProgress) && (
        <div className="ob-status" role="status">
          {uploadProgress && <UploadStatus progress={uploadProgress} />}
          {busy && <span className="ob-busy">{busy}</span>}
          {error && <span className="ob-error">{error}</span>}
        </div>
      )}

      {dialog && (
        <PackDialog
          pack={dialog.pack}
          busy={dialogBusy}
          onSave={(name, description, audience, banner) => void saveDialog(name, description, audience, banner)}
          onCancel={() => setDialog(null)}
        />
      )}

      {uploadGuideOpen && <QualificationPackUploadHelp onClose={() => setUploadGuideOpen(false)} />}
      {creatingCourse && isAdminRole(profile.role) && <CourseCreator initialPackId={open?.id} onClose={() => setCreatingCourse(false)} />}
      {uploadDialog && (
        <UploadPackDialog
          busy={dialogBusy}
          progress={uploadProgress}
          error={error}
          onUpload={(name, description, audience, files, saqaId) => void handlePackUpload(name, description, audience, files, saqaId)}
          onCancel={() => setUploadDialog(false)}
        />
      )}

      {confirmPack && (
        <ConfirmModal
          danger
          title="Delete this pack?"
          message={`"${confirmPack.name}" and its ${confirmPack.files.length} file(s) will be removed for every learner. This cannot be undone.`}
          confirmLabel="Delete pack"
          onCancel={() => setConfirmPack(null)}
          onConfirm={() => {
            const doomed = confirmPack;
            setConfirmPack(null);
            void (async () => {
              await removePack(doomed.id);
              logAudit(profile, "onboarding.pack.delete", `Deleted onboarding pack "${doomed.name}"`);
              if (route.packId === doomed.id) navigate({ page: "onboarding" });
            })();
          }}
        />
      )}

      {confirmFile && open && (
        <ConfirmModal
          danger
          title="Remove this file?"
          message={`"${confirmFile.name}" will no longer be available to learners.`}
          confirmLabel="Remove file"
          onCancel={() => setConfirmFile(null)}
          onConfirm={() => {
            const doomed = confirmFile;
            setConfirmFile(null);
            void (async () => {
              await removeFile(open.id, doomed.id);
              logAudit(profile, "onboarding.file.delete", `Removed "${doomed.name}" from an onboarding pack`);
            })();
          }}
        />
      )}
    </>
  );
}
