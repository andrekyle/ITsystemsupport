import { INDUCTION_CHECKLIST_ITEMS } from '../lib/inductionChecklist';
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { EMPLOYED_GROUP } from '../lib/regionalMap';
import { supabase } from '../lib/supabase';
import { MPACT_REGIONAL_FOLDERS as folders } from '../lib/mpactRegionalFolders';
import { CLIENT_CATEGORIES, downloadClientDocument, portalError, type ClientDocument, type ClientLearner } from '../lib/clientPortal';
import { Icon } from '../icons';
import { Select } from './Select';
import { isTemporaryUploadError, retryUpload } from '../lib/uploadRetry';
import './mpact-regional-documents.css';
const RegionalOperationsMap = lazy(() => import('./RegionalOperationsMap'));

export function MpactRegionalDocuments({ cohort = [], initialMap = false }: { cohort?: ClientLearner[]; initialMap?: boolean }) {
  const pickerOpen = useRef(false);
  const ignoreEscapeUntil = useRef(0);
  function finishFilePicker() { pickerOpen.current = false; ignoreEscapeUntil.current = Date.now() + 300; }
  const itemInput = useRef<HTMLInputElement>(null);
  const uploadItem = useRef('');
  const [expandedItem, setExpandedItem] = useState('');
  const [clearItem, setClearItem] = useState('');
  const [folderId, setFolderId] = useState(initialMap ? EMPLOYED_GROUP.id : '');
  const [selectedFolder, setSelectedFolder] = useState('');
  const drawer = useRef<HTMLDialogElement>(null);
  const [preview, setPreview] = useState<{ url: string; name: string; kind: 'pdf' | 'image' | 'other'; document: ClientDocument } | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [zipProgress, setZipProgress] = useState('');
  useEffect(() => { if (selectedFolder) drawer.current?.show(); else drawer.current?.close(); }, [selectedFolder]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);
  const [search, setSearch] = useState('');
  const [resultPage, setResultPage] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [resultType, setResultType] = useState('all');
  useEffect(() => { setResultPage(0); }, [search, folderId, pageSize, resultType]);
  const [documents, setDocuments] = useState<ClientDocument[]>([]);
  const [documentsReady, setDocumentsReady] = useState(false);
  const [operationView, setOperationView] = useState<'map' | 'folders'>('map');
  const [canUpload, setCanUpload] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && selectedFolder && !busy && !pickerOpen.current && Date.now() >= ignoreEscapeUntil.current) {
        if (preview) setPreview(null); else setSelectedFolder('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedFolder, preview, busy]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [category, setCategory] = useState('Evidence');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [pendingChecklist, setPendingChecklist] = useState<{ files: File[]; item: string } | null>(null);
  const uploadIds = useRef(new WeakMap<File, { target: string; id: string }>());
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const fields = [input.current, itemInput.current];
    const cancel = (event: Event) => { event.stopPropagation(); finishFilePicker(); };
    fields.forEach(field => field?.addEventListener('cancel', cancel));
    return () => fields.forEach(field => field?.removeEventListener('cancel', cancel));
  }, [selectedFolder, showUpload, canUpload]);
  const revision = useRef(0);
  const folder = folders.find(item => item.id === (selectedFolder || folderId));
  const children = folders.filter(item => item.parent === folderId);
  const matchingFolders = search.trim() ? folders.filter(item => item.name.toLowerCase().includes(search.trim().toLowerCase())) : children;
  const isGroup = (id: string) => folders.some(child => child.parent === id);
  const visibleFolders = matchingFolders.filter(item => resultType === 'all' || (resultType === 'groups' ? isGroup(item.id) : !isGroup(item.id)));
  const pageCount = Math.max(1, Math.ceil(visibleFolders.length / pageSize));
  const currentPage = Math.min(resultPage, pageCount - 1);
  const firstPageButton = Math.max(0, Math.min(currentPage - 2, pageCount - 5));
  const numberedPages = Array.from({ length: Math.min(5, pageCount) }, (_, index) => firstPageButton + index);
  const pageFolders = visibleFolders.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const learnerList = visibleFolders.length > 0 && visibleFolders.every(item => !folders.some(child => child.parent === item.id) && !/register/i.test(item.name));
  const prefix = `mpact/regional/${selectedFolder || folderId}/`;
  const visibleDocuments = documents.filter(doc => doc.storage_path.startsWith(prefix));
  const trail = [];
  for (let current = folder; current; current = folders.find(item => item.id === current?.parent)) trail.unshift(current);
  const uploadTarget = !!selectedFolder;

  const itemPath = (item: string) => `${prefix}checklist-${INDUCTION_CHECKLIST_ITEMS.indexOf(item)}/`;
  const itemDocuments = (item: string) => visibleDocuments.filter(doc => doc.storage_path.startsWith(itemPath(item)));
  function chooseItemFiles(item: string) {
    if (!canUpload || busy || pendingChecklist) return;
    uploadItem.current = item;
    pickerOpen.current = true;
    itemInput.current?.click();
  }
  async function clearItemFiles(item: string) {
    for (const document of itemDocuments(item)) {
      if (!await deleteDocument(document)) return;
    }
    setClearItem('');
  }
  async function refresh() {
    if (!supabase) { setLoading(false); setError('Enable cloud access to load and upload learner documents.'); return; }
    const current = ++revision.current;
    setLoading(true); setCanUpload(false); setError('');
    try {
      const permission = await supabase.rpc('can_manage_mpact_documents');
      if (permission.error) throw new Error(portalError(permission.error));
      const result = await supabase.from('client_portal_documents').select('*').eq('tenant_id', 'mpact').like('storage_path', 'mpact/regional/%').order('created_at', { ascending: false });
      if (result.error) throw new Error(portalError(result.error));
      if (current !== revision.current) return;
      setCanUpload(permission.data === true); setDocuments(result.data ?? []); setDocumentsReady(true);
    } catch (cause) { if (current === revision.current) setError(cause instanceof Error ? cause.message : 'Could not load regional documents.'); }
    finally { if (current === revision.current) setLoading(false); }
  }
  useEffect(() => { void refresh(); return () => { revision.current++; }; }, []);
  function navigate(id: string) {
    const leaf = !!id && !folders.some(item => item.parent === id);
    setSelectedFolder(leaf ? id : ''); setPreview(null); setShowUpload(false); setExpandedItem(''); setClearItem('');
    if (!leaf) setFolderId(id);
    setSearch(''); setSelectedFiles([]); setPendingChecklist(null); setNotice(''); setError('');
    if (input.current) input.current.value = '';
    setCategory(/register/i.test(folders.find(item => item.id === id)?.name ?? '') ? 'Registers' : 'Evidence');
  }
  async function upload(event: FormEvent) {
    event.preventDefault();
    await uploadFiles(selectedFiles);
  }
  async function uploadFiles(files: File[], item = '') {
    if (!supabase || !folder || !canUpload || busy || !files.length) return;
    if (files.some(file => file.size > 50 * 1024 * 1024)) { setError('Each document must be 50 MB or smaller.'); return; }
    setBusy(true); setError(''); setNotice('');
    let completed = 0;
    try {
      for (const file of files) {
        const target = item ? itemPath(item) : prefix;
        const previous = uploadIds.current.get(file);
        const id = previous?.target === target ? previous.id : crypto.randomUUID();
        uploadIds.current.set(file, { target, id });
        const path = `${target}${id}/${file.name.replace(/[^a-zA-Z0-9.\-_]/g, '_')}`;
        // Reuse this new, unique path if a gateway loses the upload response.
        const storage = supabase.storage.from('client-evidence');
        const stored = await retryUpload(() => storage.upload(path, file, { upsert: true }));
        if (stored.error) throw stored.error;
        const client = supabase;
        const saved = await retryUpload(async () => await client.from('client_portal_documents').upsert({ id, tenant_id: 'mpact', title: `${folder.name} - ${item ? `${item} - ` : ''}${file.name}`, category: item ? 'Evidence' : category, filename: file.name, storage_path: path, file_size: file.size, published: true }, { onConflict: 'id' }).select('*').single());
        if (saved.error) {
          // A gateway error can arrive after the database committed. Keep the
          // object and stable ID so retry can reconcile that uncertain result.
          if (!isTemporaryUploadError(saved.error)) await storage.remove([path]);
          throw saved.error;
        }
        setDocuments(current => [saved.data, ...current.filter(doc => doc.id !== saved.data.id)]);
        uploadIds.current.delete(file); completed++;
      }
      setNotice(`${completed} document${completed === 1 ? '' : 's'} uploaded and shared with this portal.`);
    } catch (cause) {
      const message = cause && typeof cause === 'object' && 'message' in cause ? portalError({ message: String(cause.message) }) : 'Upload failed.';
      setError(`${completed ? `${completed} uploaded. ` : ''}${isTemporaryUploadError(cause) ? 'The document service is temporarily unavailable. Keep this panel open and retry the remaining files.' : `${message} Remaining files can be retried.`}`);
    }
    finally {
      if (item) setPendingChecklist(completed < files.length ? { files: files.slice(completed), item } : null);
      else { setSelectedFiles(current => current.slice(completed)); if (input.current) input.current.value = ''; }
      setBusy(false);
    }
  }
  async function deleteDocument(document: ClientDocument) {
    if (!supabase || busy || !canUpload || !document.storage_path.startsWith(prefix)) return;
    setBusy(true); setError(''); setNotice('');
    let fileRemoved = false;
    try {
      const stored = await supabase.storage.from('client-evidence').remove([document.storage_path]);
      if (stored.error) throw new Error(portalError(stored.error));
      fileRemoved = true;
      const result = await supabase.from('client_portal_documents').delete().eq('id', document.id).eq('tenant_id', 'mpact').select('id').single();
      if (result.error) throw new Error(portalError(result.error));
      setDocuments(current => current.filter(item => item.id !== document.id));
      if (preview?.document.id === document.id) setPreview(null);
      setNotice(`${document.filename} deleted.`); return true;
    } catch (cause) {
      setError(`${fileRemoved ? 'The file was removed, but its listing could not be deleted. Retry to remove the listing. ' : ''}${cause instanceof Error ? cause.message : 'Could not delete document.'}`);
      return false;
    } finally { setBusy(false); }
  }
  async function downloadAll() {
    if (!supabase || busy || !visibleDocuments.length || !folder) return;
    setBusy(true); setError(''); setZipProgress('Preparing ZIP...');
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      for (const [index, document] of visibleDocuments.entries()) {
        setZipProgress(`Preparing ${index + 1} of ${visibleDocuments.length}...`);
        const result = await supabase.storage.from('client-evidence').download(document.storage_path);
        if (result.error || !result.data) throw new Error(`Could not download ${document.filename}. Please retry.`);
        const filename = document.filename.replace(/[\\/:*?"<>|]/g, '_');
        zip.file(`${String(index + 1).padStart(3, '0')}-${filename}`, await result.data.arrayBuffer());
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement('a');
      link.href = url; link.download = `${folder.name.replace(/[\\/:*?"<>|]/g, '_')}-documents.zip`;
      link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(`Downloaded ${visibleDocuments.length} documents in one ZIP file.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not create ZIP file.'); }
    finally { setBusy(false); setZipProgress(''); }
  }
  async function viewDocument(document: ClientDocument) {
    if (!supabase || busy) return;
    setBusy(true); setError('');
    try {
      const result = await supabase.storage.from('client-evidence').download(document.storage_path);
      if (result.error || !result.data) throw new Error('Could not open this document.');
      const mime = result.data.type.toLowerCase();
      const kind = mime === 'application/pdf' ? 'pdf' : ['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(mime) ? 'image' : 'other';
      setPreview({ url: URL.createObjectURL(result.data), name: document.filename, kind, document });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not open document.'); }
    finally { setBusy(false); }
  }
  const searchField = <input className="mpact-folder-search" type="search" aria-label="Find a learner or operation" placeholder="Find a learner or operation" value={search} disabled={busy} onChange={event => setSearch(event.target.value)} />;
  if (loading && !documentsReady) return <section className="client-panel mpact-regional-panel mpact-regional-loading" aria-label="Regional learner documents" aria-busy="true"><div role="status"><span className="mpact-regional-spinner" aria-hidden="true" />Loading learner documents…</div></section>;
  return <section className={`client-panel mpact-regional-panel${selectedFolder ? ' learner-open' : ''}${folderId === EMPLOYED_GROUP.id && operationView === 'map' && !search.trim() ? ' mpact-map-view' : ''}`} aria-label="Regional learner documents">
    <div className="mpact-regional-heading"><div><h2>{selectedFolder && learnerList ? 'Your cohort' : folders.find(item => item.id === folderId)?.name || 'Regional Groups'}</h2>{!selectedFolder && <p>Browse operations and learner folders to find their documents.</p>}</div><button type="button" disabled={busy || loading} onClick={() => void refresh()}>Refresh</button></div>
    <nav className="mpact-folder-trail" aria-label="Folder location"><button disabled={busy} onClick={() => navigate('')}>Regional groups</button>{trail.map(item => <span key={item.id}><span aria-hidden="true"> / </span><button disabled={busy} aria-current={item.id === folderId ? 'page' : undefined} onClick={() => navigate(item.id)}>{item.name}</button></span>)}</nav>
    <div className="mpact-results-toolbar"><label className="mpact-results-search"><Icon name="search" size={18} />{searchField}</label><div className="mpact-results-filter"><Select buttonLabel={<><Icon name="filter" size={15} /><span>{resultType === "all" ? "Type" : resultType === "groups" ? "Groups" : "Learners"}</span></>} className="mpact-type-select" ariaLabel="Filter result type" value={resultType} onChange={setResultType} options={[{value: "all", label: "All types"}, {value: "groups", label: "Groups & operations"}, {value: "learners", label: "Learners"}]} /></div><span className="mpact-results-count">{visibleFolders.length} results</span></div>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}{loading && <p role="status">Loading documents...</p>}
    {folderId === EMPLOYED_GROUP.id && operationView === 'folders' && <button type="button" className="btn mpact-map-toggle" disabled={busy} onClick={() => setOperationView('map')}><Icon name="globe" />Map view</button>}
    {folderId === EMPLOYED_GROUP.id && operationView === 'map' && !search.trim() ? <Suspense fallback={<p role="status">Loading regional map…</p>}><RegionalOperationsMap documents={documents} documentsReady={documentsReady} search={search} disabled={busy} onOpen={navigate} onFolderView={() => setOperationView('folders')} /></Suspense> : learnerList ? <div className="mpact-learner-table-wrap"><table className="mpact-learner-table"><thead><tr><th scope="col">No.</th><th>Learner</th><th>Programme</th><th>Period</th><th>Status</th></tr></thead><tbody>{pageFolders.map((item, index) => {
      const matches = cohort.filter(learner => learner.name.trim().toLowerCase() === item.name.trim().toLowerCase());
      const learner = matches.length === 1 ? matches[0] : undefined;
      return <tr key={item.id} className={selectedFolder === item.id ? 'selected' : ''}><td>{currentPage * pageSize + index + 1}</td><td><button type="button" className="mpact-learner-open" disabled={busy} onClick={() => navigate(item.id)}>{item.name}</button></td><td>{learner?.programme || 'Not assigned'}</td><td>{learner ? `${learner.start_date || 'Not recorded'} ? ${learner.end_date || 'Not recorded'}` : 'Not recorded'}</td><td>{learner?.status || 'Not recorded'}</td></tr>;
    })}</tbody></table></div> : <div className="mpact-results-table-wrap"><table className="mpact-results-table"><thead><tr><th scope="col">Name</th><th scope="col">Location</th><th scope="col">Type</th><th scope="col">Contents</th><th scope="col"><span className="mpact-sr-only">Open</span></th></tr></thead><tbody>{pageFolders.map(item => {
      const nested = folders.filter(child => child.parent === item.id);
      const count = documents.filter(doc => doc.storage_path.startsWith(`mpact/regional/${item.id}/`)).length;
      const group = nested.length > 0 || /register/i.test(item.name);
      return <tr key={item.id}><td><button type="button" className="mpact-result-name" disabled={busy} onClick={() => navigate(item.id)}><span className="mpact-result-icon"><Icon name={group ? 'folder' : 'person'} size={20} /></span><strong>{item.name}</strong></button></td><td><span className="mpact-result-location" title={item.path.split('/').slice(0, -1).join(' / ')}>{item.path.split('/').slice(0, -1).join(' / ') || 'Regional groups'}</span></td><td><span className="mpact-result-type">{group ? 'Group' : 'Learner'}</span></td><td>{nested.length ? `${nested.length} folders` : `${count} documents`}</td><td><button type="button" className="mpact-result-open" disabled={busy} aria-label={`Open ${item.name}`} data-app-tooltip={`Open ${item.name}`} onClick={() => navigate(item.id)}><Icon name="chevronRight" size={16} /></button></td></tr>;
    })}</tbody></table></div>}
    {!(folderId === EMPLOYED_GROUP.id && operationView === 'map' && !search.trim()) && <footer className="mpact-results-pagination"><label>Rows per page <Select className="mpact-page-size" ariaLabel="Rows per page" value={String(pageSize)} onChange={value => setPageSize(Number(value))} options={[5, 10, 25, 50].map(size => ({value: String(size), label: String(size)}))} /></label><span>{visibleFolders.length ? currentPage * pageSize + 1 : 0} - {Math.min((currentPage + 1) * pageSize, visibleFolders.length)} of {visibleFolders.length}</span><button type="button" aria-label="Previous page" disabled={!currentPage} onClick={() => setResultPage(currentPage - 1)}><Icon name="chevronLeft" size={14} /></button><nav className="mpact-page-numbers" aria-label="Result pages">{numberedPages.map(page => <button type="button" key={page} aria-label={`Page ${page + 1}`} aria-current={currentPage === page ? "page" : undefined} onClick={() => setResultPage(page)}>{page + 1}</button>)}</nav><button type="button" aria-label="Next page" disabled={currentPage + 1 >= pageCount} onClick={() => setResultPage(currentPage + 1)}><Icon name="chevronRight" size={14} /></button></footer>}
    {search && !visibleFolders.length && <p>No matching learners or operations.</p>}
    {selectedFolder && folder && <dialog ref={drawer} className={`mpact-learner-drawer${preview ? ' has-preview' : ''}`} aria-labelledby="mpact-learner-title" onCancel={event => { if (event.target !== event.currentTarget) return; event.preventDefault(); if (!busy && !pickerOpen.current && Date.now() >= ignoreEscapeUntil.current) { setSelectedFolder(''); setPreview(null); } }}><div className="mpact-document-sidebar"><header className="mpact-drawer-header"><h2>Learner documents</h2><button type="button" className="mpact-download-all-icon" disabled={busy || !visibleDocuments.length} aria-label="Download all (ZIP)" data-app-tooltip="Download all (ZIP)" onClick={() => void downloadAll()}><Icon name="download" size={18} /><span className="mpact-sr-only">Download all (ZIP)</span></button><button type="button" disabled={busy} onClick={() => { setSelectedFolder(''); setPreview(null); }}>Close</button></header><div className="mpact-candidate-name"><span>Candidate full name</span><h3 id="mpact-learner-title">{folder.name}</h3></div>{zipProgress && <p role="status">{zipProgress}</p>}{error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}<div className="mpact-doc-toolbar"><span>{visibleDocuments.length} document{visibleDocuments.length === 1 ? '' : 's'}</span>{canUpload && <button type="button" aria-expanded={showUpload} disabled={busy} onClick={() => setShowUpload(value => !value)}><Icon name="upload" size={16} />Upload documents</button>}</div>

      {canUpload && uploadTarget && showUpload && <form className="mpact-regional-upload" onSubmit={upload}>
        <fieldset disabled={busy || loading} aria-labelledby="mpact-upload-title">
          <h4 id="mpact-upload-title"><Icon name="upload" size={20} />Upload documents</h4>
          <div className="mpact-upload-fields">
            <div className="mpact-upload-field"><label htmlFor="mpact-upload-category">Category</label><Select id="mpact-upload-category" value={category} onChange={setCategory} disabled={busy || loading} ariaLabel="Document category" options={CLIENT_CATEGORIES.map(value => ({ value, label: value }))} /></div>
            <div className="mpact-upload-field"><span id="mpact-file-label">Documents</span>
              <div className="mpact-file-control"><button type="button" className="btn mpact-choose-files" aria-labelledby="mpact-file-label mpact-choose-label" onClick={() => { pickerOpen.current = true; input.current?.click(); }}><Icon name="folder" size={18} /><span id="mpact-choose-label">Choose documents</span></button><span className="mpact-file-count" role="status">{selectedFiles.length ? `${selectedFiles.length} selected` : 'No documents selected'}</span></div>
              <input type="file" multiple ref={input} hidden aria-label="Choose documents" onChange={event => { finishFilePicker(); setSelectedFiles(Array.from(event.target.files ?? [])); }} />
            </div>
          </div>
          <small>Up to 50 MB per file. Uploads are visible to this portal?s clients and administrators.</small>
          {selectedFiles.length > 0 && <ul className="mpact-selected-files">{selectedFiles.map((file, index) => <li key={`${file.name}-${index}`}><Icon name="document" size={18} /><span>{file.name}</span><button type="button" aria-label={`Remove ${file.name}`} onClick={() => { setSelectedFiles(current => current.filter((_, item) => item !== index)); if (input.current) input.current.value = ''; }}><Icon name="close" size={16} /></button></li>)}</ul>}
          <button className="btn mpact-upload-submit" type="submit" disabled={busy || loading || !selectedFiles.length}><Icon name="upload" size={16} />{busy ? 'Uploading...' : 'Upload files'}</button>
        </fieldset>
      </form>}
      <input type="file" ref={itemInput} hidden multiple aria-label="Upload checklist documents" onChange={event => { finishFilePicker(); const files = Array.from(event.target.files ?? []); event.target.value = ''; void uploadFiles(files, uploadItem.current); }} />
      {pendingChecklist && <div role="status"><p>{pendingChecklist.files.length} file{pendingChecklist.files.length === 1 ? '' : 's'} waiting to upload for {pendingChecklist.item}.</p><button type="button" disabled={busy || !canUpload} onClick={() => void uploadFiles(pendingChecklist.files, pendingChecklist.item)}>Retry remaining files</button></div>}
      <section className="mpact-induction-checklist" aria-label="Learner document checklist"><table><thead><tr><th>Document</th><th aria-label="Uploaded"><Icon name="check" size={14} /></th><th>View</th><th>Clear</th></tr></thead><tbody>{INDUCTION_CHECKLIST_ITEMS.map(item => {
        const files = itemDocuments(item);
        return <tr key={item}><td><button type="button" className="mpact-checklist-upload" disabled={!canUpload || busy || !!pendingChecklist} onClick={() => chooseItemFiles(item)}>{item}</button>
          {expandedItem === item && files.length > 1 && <div className="mpact-item-files">{files.map(file => <button type="button" key={file.id} disabled={busy} onClick={() => void viewDocument(file)}>{file.filename}</button>)}</div>}
          {clearItem === item && <div className="mpact-item-clear" role="alert"><span>Delete {files.length} file{files.length === 1 ? '' : 's'} for this item?</span><button type="button" disabled={busy} onClick={() => void clearItemFiles(item)}>Clear files</button><button type="button" disabled={busy} onClick={() => setClearItem('')}>Cancel</button></div>}
        </td><td className="mpact-item-uploaded" aria-label={files.length ? `${item} uploaded` : `${item} not uploaded`}>{files.length > 0 && <Icon name="check" size={16} />}</td><td><button type="button" className="mpact-checklist-icon" aria-label={`View ${item}`} disabled={busy || !files.length} onClick={() => files.length === 1 ? void viewDocument(files[0]) : setExpandedItem(expandedItem === item ? '' : item)}><Icon name="eye" size={16} /></button></td><td><button type="button" className="mpact-checklist-icon" aria-label={`Clear ${item}`} disabled={!canUpload || busy || !files.length} onClick={() => setClearItem(item)}><Icon name="close" size={16} /></button></td></tr>;
      })}</tbody></table></section>

      </div>{preview ? <section className="mpact-document-preview" aria-label="Document preview"><header><strong title={preview.name}>{preview.name}</strong><button type="button" onClick={() => void downloadClientDocument(preview.document).catch(cause => setError(cause.message))} aria-label="Download document"><Icon name="download" size={18} /></button><button type="button" onClick={() => setPreview(null)}>Close preview</button></header>{preview.kind === 'pdf' ? <iframe title={`Preview ${preview.name}`} src={`${preview.url}#view=FitH`} /> : preview.kind === 'image' ? <img src={preview.url} alt={preview.name} /> : <p>This file format cannot be previewed. Use Download to open it.</p>}</section> : null}
    </dialog>}
  </section>;
}
