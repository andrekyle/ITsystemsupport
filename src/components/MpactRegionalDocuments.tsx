import { LoadingIndicator } from "./LoadingIndicator";
import { INDUCTION_CHECKLIST_ITEMS } from '../lib/inductionChecklist';
import { isRegionalLearnerFolder, resolveRegionalLearnerFolder } from '../lib/regionalLearnerFolder';
import { regionalDeletionTargets, selectedRegionalDeletionTargets } from '../lib/regionalDeletionTargets';
import { regionalMoveSelection, regionalMoveFilePath } from '../lib/regionalMove';
import { inductionDocumentIndex, inductionDocumentPath } from '../lib/inductionDocumentMatch';
import { scanInductionDocument, type InductionScan } from '../lib/scanInductionDocument';
import './regional-toolbar.css';
import { Fragment, lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { EMPLOYED_GROUP, regionalFolderLocation, isRegionalMapGroup } from '../lib/regionalMap';
import { searchRegionalLocations, type RegionalLocation } from '../lib/regionalLocationSearch';
import { supabase } from '../lib/supabase';
import { readClientDocument } from '../lib/clientDocumentRead';
import { MPACT_REGIONAL_FOLDERS, type RegionalFolder } from '../lib/mpactRegionalFolders';
import { CLIENT_CATEGORIES, downloadClientDocument, portalError, type ClientDocument, type ClientLearner } from '../lib/clientPortal';
import { Icon } from '../icons';
import { Select } from './Select';
import { SearchableSelect } from './SearchableSelect';
import { FolderUploadDialog } from './FolderUploadDialog';
import { planRegionalFolderUpload, validRegionalName, type RegionalUploadFile } from '../lib/regionalFolderUpload';
import { isTemporaryUploadError, retryUpload } from '../lib/uploadRetry';
import './mpact-regional-documents.css';
const RegionalOperationsMap = lazy(() => import('./RegionalOperationsMap'));
const RegionalLocationPreview = lazy(() => import('./RegionalLocationPreview'));

export function MpactRegionalDocuments({ cohort = [], initialMap = false, onDocumentPublished }: { cohort?: ClientLearner[]; initialMap?: boolean; onDocumentPublished?: (document: ClientDocument) => void }) {
  const [folders, setFolders] = useState<RegionalFolder[]>(MPACT_REGIONAL_FOLDERS);
  const [foldersReady, setFoldersReady] = useState(false);
  const [newKind, setNewKind] = useState<'region' | 'folder' | ''>('');
  const [newName, setNewName] = useState('');
  const [folderProgress, setFolderProgress] = useState('');
  const [pendingFolder, setPendingFolder] = useState<ReturnType<typeof planRegionalFolderUpload> | null>(null);
  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const pickerOpen = useRef(false);
  const ignoreEscapeUntil = useRef(0);
  function finishFilePicker() { pickerOpen.current = false; ignoreEscapeUntil.current = Date.now() + 300; }
  const itemInput = useRef<HTMLInputElement>(null);
  const uploadItem = useRef('');
  const [expandedItem, setExpandedItem] = useState('');
  const [assigningFile, setAssigningFile] = useState('');
  useEffect(() => {
    if (assigningFile) document.getElementById(`mpact-category-${assigningFile}`)?.focus();
  }, [assigningFile]);
  const [clearItem, setClearItem] = useState('');
  const [deleteMode, setDeleteMode] = useState<'files' | 'folder' | 'selected' | ''>('');
  const [removeLocation, setRemoveLocation] = useState<RegionalFolder | null>(null);
  const [deletionSelection, setDeletionSelection] = useState<string[]>([]);
  const [moveSelection, setMoveSelection] = useState<string[] | null>(null);
  const [moveDestination, setMoveDestination] = useState('');
  const [moveError, setMoveError] = useState('');
  const [moveProgress, setMoveProgress] = useState('');
  const [locationQuery, setLocationQuery] = useState('');
  const [locationResults, setLocationResults] = useState<RegionalLocation[]>([]);
  const [locationSearching, setLocationSearching] = useState(false);
  const [newLocation, setNewLocation] = useState<{ id: string; location: RegionalLocation } | null>(null);
  const [locationGroup, setLocationGroup] = useState('');
  const [locationRegionName, setLocationRegionName] = useState('');
  const locationSearchVersion = useRef(0);
  function startMove(selection: string[]) {
    setMoveSelection([...selection]); setMoveDestination(''); setMoveError(''); setDeleteMode('');
    setLocationQuery(''); setLocationResults([]); setNewLocation(null); locationSearchVersion.current++;
    let group = folder;
    const visited = new Set<string>();
    while (group?.parent && !visited.has(group.id)) { visited.add(group.id); group = folders.find(entry => entry.id === group!.parent); }
    setLocationGroup(group?.id ?? availableMapGroup?.id ?? '');
  }
  function toggleDeletion(key: string) {
    setDeleteMode('');
    setDeletionSelection(current => current.includes(key) ? current.filter(item => item !== key) : [...current, key]);
  }
  function folderCheckbox(id: string, name: string) {
    return canUpload && <input className="mpact-delete-checkbox" type="checkbox" aria-label={`Select folder ${name}`} checked={deletionSelection.includes(`folder:${id}`)} disabled={busy || loading || !foldersReady || !documentsReady} onChange={() => toggleDeletion(`folder:${id}`)} />;
  }
  const [folderId, setFolderId] = useState(initialMap ? EMPLOYED_GROUP.id : '');
  const [selectedFolder, setSelectedFolder] = useState('');
  useEffect(() => { setDeleteMode(''); setDeletionSelection([]); setMoveSelection(null); }, [folderId, selectedFolder]);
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
  const [mapOperationId, setMapOperationId] = useState('');
  const [operationView, setOperationView] = useState<'map' | 'folders'>('map');
  const [canUpload, setCanUpload] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && selectedFolder && !folderDialogOpen && !busy && !pickerOpen.current && Date.now() >= ignoreEscapeUntil.current) {
        if (preview) setPreview(null); else setSelectedFolder('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedFolder, folderDialogOpen, preview, busy]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [category, setCategory] = useState('Evidence');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [pendingChecklist, setPendingChecklist] = useState<{ files: File[]; item: string } | null>(null);
  const scanResults = useRef(new WeakMap<File, Promise<InductionScan>>());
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
  const mapGroup = folders.find(entry => entry.id === folderId && isRegionalMapGroup(entry, folders));
  const availableMapGroup = mapGroup ?? folders.find(entry => isRegionalMapGroup(entry, folders));
  const showMap = !!mapGroup && operationView === 'map' && !search.trim();
  const children = folders.filter(item => item.parent === folderId || (!folderId && !!item.parent && !folders.some(parent => parent.id === item.parent)));
  const matchingFolders = search.trim() ? folders.filter(item => item.name.toLowerCase().includes(search.trim().toLowerCase())) : children;
  const isGroup = (id: string) => folders.find(item => item.id === id)?.kind === 'region' || folders.some(child => child.parent === id);
  const isFolder = (item: RegionalFolder) => !resolveRegionalLearnerFolder(item.id, folders, documents);
  const showLearnerChecklist = isRegionalLearnerFolder(folder, folders);
  const visibleFolders = matchingFolders.filter(item => resultType === 'all' || (resultType === 'groups' ? isFolder(item) : !isFolder(item)));
  const pageCount = Math.max(1, Math.ceil(visibleFolders.length / pageSize));
  const currentPage = Math.min(resultPage, pageCount - 1);
  const firstPageButton = Math.max(0, Math.min(currentPage - 2, pageCount - 5));
  const numberedPages = Array.from({ length: Math.min(5, pageCount) }, (_, index) => firstPageButton + index);
  const pageFolders = visibleFolders.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const learnerList = visibleFolders.length > 0 && visibleFolders.every(item => !isFolder(item));
  const prefix = `mpact/regional/${selectedFolder || folderId}/`;
  const visibleDocuments = documents.filter(doc => doc.storage_path.startsWith(prefix));
  const trail = [];
  const trailIds = new Set<string>();
  for (let current = folder; current && !trailIds.has(current.id); current = folders.find(item => item.id === current?.parent)) { trailIds.add(current.id); trail.unshift(current); }
  const uploadTarget = !!selectedFolder;

  const itemPath = (item: string) => `${prefix}checklist-${INDUCTION_CHECKLIST_ITEMS.indexOf(item)}/`;
  const itemDocuments = (item: string) => visibleDocuments.filter(doc => inductionDocumentIndex(doc.storage_path, prefix) === INDUCTION_CHECKLIST_ITEMS.indexOf(item));
  const unassignedDocuments = visibleDocuments.filter(doc => inductionDocumentIndex(doc.storage_path, prefix) < 0);
  function scanFile(file: File) {
    let result = scanResults.current.get(file);
    if (!result) { result = scanInductionDocument(file); scanResults.current.set(file, result); }
    return result;
  }
  async function assignDocument(doc: ClientDocument, index: number) {
    if (!supabase || !canUpload || busy || !folder || !doc.storage_path.startsWith(prefix)) return;
    if (inductionDocumentIndex(doc.storage_path, prefix) === index) return;
    setBusy(true); setError(''); setNotice('');
    const storage = supabase.storage.from('client-evidence');
    try {
      const path = inductionDocumentPath(prefix, index, crypto.randomUUID(), doc.filename);
      // Copy first so a failed listing update never breaks the existing file.
      const copied = await storage.copy(doc.storage_path, path);
      if (copied.error) throw copied.error;
      const saved = await supabase.from('client_portal_documents').update({ storage_path: path,
        title: `${folder.name} - ${index < 0 ? '' : `${INDUCTION_CHECKLIST_ITEMS[index]} - `}${doc.filename}`,
      }).eq('id', doc.id).eq('tenant_id', 'mpact').eq('storage_path', doc.storage_path).select('*').single();
      if (saved.error) throw saved.error;
      setDocuments(current => current.map(item => item.id === doc.id ? saved.data : item));
      if (preview?.document.id === doc.id) setPreview(current => current ? { ...current, document: saved.data } : null);
      await storage.remove([doc.storage_path]).catch(() => undefined);
      setAssigningFile('');
      window.document.getElementById(`mpact-assign-${doc.id}`)?.focus();
      setNotice(`${doc.filename} ${index < 0 ? 'moved to Unassigned documents' : `assigned to ${INDUCTION_CHECKLIST_ITEMS[index]}`}.`);
    } catch (cause) {
      setError(`Could not save the assignment. Refresh and retry. ${portalError({ message: String((cause as { message?: string })?.message || cause) })}`);
    } finally { setBusy(false); }
  }
  async function publishRegister(doc: ClientDocument) {
    if (!supabase || !canUpload || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await supabase.from('client_portal_documents')
        .update({ category: 'Registers', published: true }).eq('tenant_id', 'mpact').eq('id', doc.id).select('*').single();
      if (result.error) throw result.error;
      if (!result.data) throw new Error('The register could not be published. Refresh and retry.');
      setDocuments(current => current.map(entry => entry.id === doc.id ? result.data : entry));
      onDocumentPublished?.(result.data);
      setNotice(`${doc.filename} is now available in Evidence and reports → Registers.`);
    } catch (cause) {
      setError(`Could not publish the register. ${(cause as { message?: string })?.message || 'Please retry.'}`);
    } finally { setBusy(false); }
  }
  function documentFileRow(doc: ClientDocument) {
    const assigning = assigningFile === doc.id;
    return <div className="mpact-assignment-file" key={doc.id}>
      <div className="mpact-assignment-identity">
        {!showLearnerChecklist && <span className="mpact-folder-file-icon" aria-hidden="true"><Icon name="document" size={22} /></span>}
        {canUpload && <input className="mpact-delete-checkbox" type="checkbox" aria-label={`Select file ${doc.filename}`} checked={deletionSelection.includes(`file:${doc.id}`)} disabled={busy} onChange={() => toggleDeletion(`file:${doc.id}`)} />}
        <button type="button" className="mpact-assignment-name" disabled={busy} onClick={() => void viewDocument(doc)} title={doc.filename}>{doc.filename}</button>
      </div>
      <div className="mpact-assignment-actions" role="group" aria-label={`Actions for ${doc.filename}`}>
        {canUpload && (doc.category === 'Registers' && doc.published
          ? <span className="mpact-file-published"><Icon name="checkCircle" size={12} />Published in Registers</span>
          : <button type="button" className="mpact-file-action" disabled={busy} onClick={() => void publishRegister(doc)} aria-label={`Publish ${doc.filename} to Registers`}>Publish to Registers</button>)}
        {canUpload && <button type="button" className="mpact-file-action mpact-file-location" disabled={busy || loading || !foldersReady || !documentsReady} onClick={() => startMove([`file:${doc.id}`])} aria-label={`Assign location for ${doc.filename}`} title="Assign location"><Icon name="folder" size={13} />Move</button>}
        {canUpload && showLearnerChecklist && <button type="button" id={`mpact-assign-${doc.id}`} className="mpact-assign-toggle" disabled={busy} aria-label={`Assign ${doc.filename}`} aria-expanded={assigning} onClick={() => setAssigningFile(assigning ? '' : doc.id)}>Assign</button>}
        <button type="button" className="mpact-checklist-icon" aria-label={`View ${doc.filename}`} data-app-tooltip={`View ${doc.filename}`} disabled={busy} onClick={() => void viewDocument(doc)}><Icon name="eye" size={16} />{!showLearnerChecklist && <span>Preview</span>}</button>
        <button type="button" className="mpact-checklist-icon" aria-label={`Download ${doc.filename}`} disabled={busy} onClick={() => void downloadClientDocument(doc).catch(cause => setError(cause.message))}><Icon name="download" size={15} />{!showLearnerChecklist && <span>Download</span>}</button>
      </div>
      {canUpload && showLearnerChecklist && assigning && <div className="mpact-assignment-field" onKeyDown={event => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        if (!event.defaultPrevented) { setAssigningFile(''); window.document.getElementById(`mpact-assign-${doc.id}`)?.focus(); }
      }}>
        <Select id={`mpact-category-${doc.id}`} fitViewport ariaLabel={`Category for ${doc.filename}`} disabled={busy}
          value={String(inductionDocumentIndex(doc.storage_path, prefix))} onChange={value => void assignDocument(doc, Number(value))}
          options={[{ value: '-1', label: 'Unassigned' }, ...INDUCTION_CHECKLIST_ITEMS.map((item, index) => ({ value: String(index), label: item }))]} />
      </div>}
    </div>;
  }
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
    setLoading(true); setCanUpload(false); setFoldersReady(false); setError('');
    try {
      const permission = await supabase.rpc('can_manage_mpact_documents');
      if (permission.error) throw new Error(portalError(permission.error));
      const allDocuments: ClientDocument[] = [];
      for (let offset = 0; ; offset += 500) {
        const result = await supabase.from('client_portal_documents').select('*').eq('tenant_id', 'mpact').like('storage_path', 'mpact/regional/%').order('id').range(offset, offset + 499);
        if (result.error) throw new Error(portalError(result.error));
        allDocuments.push(...(result.data ?? []));
        if ((result.data?.length ?? 0) < 500) break;
      }
      allDocuments.sort((a, b) => b.created_at.localeCompare(a.created_at));
      if (current !== revision.current) return;
      const allFolders: RegionalFolder[] = [];
      for (let offset = 0; ; offset += 500) {
        const savedFolders = await supabase.from('mpact_regional_folders').select('*').order('path').order('id').range(offset, offset + 499);
        if (savedFolders.error) throw new Error('Regional folder management is unavailable. Apply the regional folders database migration and refresh.');
        allFolders.push(...(savedFolders.data ?? []));
        if ((savedFolders.data?.length ?? 0) < 500) break;
      }
      if (current !== revision.current) return;
      setDocuments(allDocuments); setDocumentsReady(true); setCanUpload(permission.data === true);
      setFolders(allFolders); setFoldersReady(true);
      setFolderId(currentId => allFolders.some(entry => entry.id === currentId) ? currentId : initialMap ? allFolders.find(entry => isRegionalMapGroup(entry, allFolders))?.id ?? '' : '');
      setSelectedFolder(currentId => allFolders.some(entry => entry.id === currentId) ? currentId : '');
    } catch (cause) { if (current === revision.current) setError(cause instanceof Error ? cause.message : 'Could not load regional documents.'); }
    finally { if (current === revision.current) setLoading(false); }
  }
  useEffect(() => { void refresh(); return () => { revision.current++; }; }, []);
  function navigate(id: string) {
    if (folders.some(entry => entry.id === id && isRegionalMapGroup(entry, folders))) { setOperationView('map'); setMapOperationId(''); }
    const destination = resolveRegionalLearnerFolder(id, folders, documents)?.id ?? id;
    const leaf = !!destination && !isGroup(destination);
    setSelectedFolder(leaf ? destination : ''); setPreview(null); setShowUpload(false); setExpandedItem(''); setAssigningFile(''); setClearItem('');
    if (!leaf) setFolderId(destination);
    setNewKind(''); setNewName('');
    setSearch(''); setSelectedFiles([]); setPendingChecklist(null); setNotice(''); setError('');
    if (input.current) input.current.value = '';
    setCategory(/register/i.test(folders.find(item => item.id === id)?.name ?? '') ? 'Registers' : 'Evidence');
  }
  function learnerOperation(item: RegionalFolder) {
    const visited = new Set<string>();
    let ancestor: RegionalFolder | undefined = item;
    let region: RegionalFolder | undefined;
    while (ancestor && !visited.has(ancestor.id)) {
      visited.add(ancestor.id);
      if (!region && ancestor.kind === 'region') region = ancestor;
      if (folders.some(entry => entry.id === ancestor?.parent && isRegionalMapGroup(entry, folders)) && regionalFolderLocation(ancestor)) return ancestor;
      ancestor = folders.find(candidate => candidate.id === ancestor?.parent);
    }
    return region;
  }
  function showOperationOnMap(operation: RegionalFolder) {
    navigate(operation.parent);
    setResultType('all'); setOperationView('map'); setMapOperationId(operation.id);
  }
  async function confirmRemoveLocation() {
    if (!supabase || !canUpload || busy || !removeLocation) return;
    const target = removeLocation;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await supabase.rpc('remove_mpact_regional_location', { location_id: target.id });
      if (result.error) throw result.error;
      setFolders(current => current.filter(entry => entry.id !== target.id));
      if (folderId === target.id) { setFolderId(target.parent); setSelectedFolder(''); }
      setRemoveLocation(null); setDeletionSelection([]);
      setNotice(`${target.name} location removed.`);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : (cause as { message?: string })?.message || 'Could not remove location.';
      setError(/schema cache|could not find.*function/i.test(message) ? 'Apply the regional location deletion database migration, then retry.' : message);
    } finally { setBusy(false); }
  }
  async function createFolder(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !canUpload || !foldersReady || busy || !newKind) return;
    const name = newName.trim();
    const parent = selectedFolder || folderId;
    if (!validRegionalName(name)) { setError('Enter a name of 1-200 characters without slashes.'); return; }
    if (folders.some(item => item.parent === parent && item.name.toLowerCase() === name.toLowerCase())) { setError('A folder with this name already exists here.'); return; }
    const ancestor = folders.find(item => item.id === parent);
    const entry: RegionalFolder = { id: crypto.randomUUID(), parent, name, path: ancestor ? `${ancestor.path}/${name}` : name, kind: newKind };
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await supabase.from('mpact_regional_folders').insert(entry).select('*').single();
      if (result.error) throw result.error;
      setFolders(current => [...current, result.data]);
      setNewKind(''); setNewName(''); setOperationView('folders');
      if (selectedFolder) { setFolderId(selectedFolder); setSelectedFolder(''); }
      setNotice(`${name} created.`);
    } catch (cause) { setError(portalError({ message: cause instanceof Error ? cause.message : String((cause as { message?: string })?.message || 'Could not create folder.') })); }
    finally { setBusy(false); }
  }
  async function importFolder(plan: ReturnType<typeof planRegionalFolderUpload>) {
    if (!supabase || !canUpload || !foldersReady || busy) return;
    setBusy(true); setError(''); setNotice(''); setPendingFolder(plan);
    let remainingFolders = plan.folders;
    let remainingFiles = plan.uploads;
    try {
      // Parents are saved first; IDs stay stable across interrupted attempts.
      for (const entry of plan.folders) {
        setFolderProgress(`Preparing ${entry.name}...`);
        const saved = await retryUpload(async () => await supabase!.from('mpact_regional_folders').upsert(entry, { onConflict: 'id' }));
        if (saved.error) throw saved.error;
        setFolders(current => [...current.filter(item => item.id !== entry.id), entry]);
        remainingFolders = remainingFolders.slice(1);
      }
      let needsReview = 0;
      for (const [index, upload] of plan.uploads.entries()) {
        let scan: InductionScan | undefined;
        if (isRegionalLearnerFolder(upload.folder, [...folders, ...plan.folders])) {
          setFolderProgress(`Checking page 1 (top half), ${index + 1} of ${plan.uploads.length}: ${upload.file.name}`);
          scan = await scanFile(upload.file);
          if (scan.warning) needsReview++;
        }
        setFolderProgress(`Uploading ${index + 1} of ${plan.uploads.length}: ${upload.file.name}`);
        await saveFolderFile(upload, scan?.index ?? -1);
        remainingFiles = remainingFiles.slice(1);
      }
      setPendingFolder(null); setNotice(`${plan.uploads.length} files uploaded. Matching documents were assigned to the checklist; other files are listed below it.${needsReview ? ` ${needsReview} could not be identified from the top half of page 1; assign them below.` : ''}`);
    } catch (cause) {
      setPendingFolder({ folders: remainingFolders, uploads: remainingFiles });
      setError(`${portalError({ message: String((cause as { message?: string })?.message || 'Folder upload failed.') })} Retry the remaining files below.`);
    } finally { setBusy(false); setFolderProgress(''); setOperationView('folders'); setResultType('all'); setSearch(''); setResultPage(0); }
  }
  async function saveFolderFile({ file, folder: target, id }: RegionalUploadFile, checklistIndex = -1) {
    const storage = supabase!.storage.from('client-evidence');
    const path = inductionDocumentPath(`mpact/regional/${target.id}/`, checklistIndex, id, file.name);
    const stored = await retryUpload(() => storage.upload(path, file, { upsert: true }));
    if (stored.error) throw stored.error;
    const result = await retryUpload(async () => await supabase!.from('client_portal_documents').upsert({ id, tenant_id: 'mpact', title: `${target.name} - ${file.name}`, category: 'Evidence', filename: file.name, storage_path: path, file_size: file.size, published: true }, { onConflict: 'id' }).select('*').single());
    if (result.error) {
      if (!isTemporaryUploadError(result.error)) await storage.remove([path]);
      throw result.error;
    }
    setDocuments(current => [result.data, ...current.filter(doc => doc.id !== id)]);
  }
  const moveItems = regionalMoveSelection(moveSelection ?? [], folders, documents);
  const moveDestinations = folders.filter(entry => !moveItems.excluded.has(entry.id)).sort((a, b) => a.path.localeCompare(b.path));
  const locationGroups = moveDestinations.filter(entry => !entry.parent || isRegionalMapGroup(entry, folders));
  async function findMoveLocation(query = locationQuery) {
    if (locationSearching || busy || query.trim().length < 2) return;
    const version = ++locationSearchVersion.current;
    setLocationSearching(true); setMoveError(''); setLocationResults([]); setNewLocation(null);
    try {
      const results = await searchRegionalLocations(query.trim());
      if (version !== locationSearchVersion.current) return;
      setLocationResults(results);
      if (!results.length) setMoveError('No map locations found. Try the town, province and country.');
    } catch (cause) { if (version === locationSearchVersion.current) setMoveError(cause instanceof Error ? cause.message : 'Location search failed.'); }
    finally { setLocationSearching(false); }
  }
  async function moveSelectedItems(event: FormEvent) {
    event.preventDefault();
    if (!supabase || busy || locationSearching || !canUpload || !moveSelection || (!moveDestination && !newLocation)) return;
    const group = locationGroups.find(entry => entry.id === locationGroup);
    if (newLocation && (!group || !validRegionalName(locationRegionName.trim()))) { setMoveError('Choose a regional group and a valid region name.'); return; }
    const destination: RegionalFolder | undefined = newLocation && group
      ? { id: newLocation.id, parent: group.id, name: locationRegionName.trim(), path: `${group.path}/${locationRegionName.trim()}`, kind: 'region' }
      : folders.find(entry => entry.id === moveDestination);
    if (!destination) return;
    const roots = moveItems.folders.filter(entry => entry.parent !== destination.id);
    const files = moveItems.files.filter(doc => !doc.storage_path.startsWith(`mpact/regional/${destination.id}/`));
    if (!roots.length && !files.length) { setMoveError('These items are already at this destination.'); return; }
    if (moveItems.excluded.has(destination.id)) { setMoveError('Choose a destination outside the selected folders.'); return; }
    if (roots.some(root => folders.some(entry => entry.parent === destination.id && entry.name.toLowerCase() === root.name.toLowerCase() && entry.id !== root.id))
      || new Set(roots.map(root => root.name.toLowerCase())).size !== roots.length) {
      setMoveError('The destination would contain duplicate folder names. Move these folders separately or choose another destination.'); return;
    }
    setBusy(true); setMoveError(''); setError(''); setNotice('');
    const storage = supabase.storage.from('client-evidence');
    const moves: { id: string; from_path: string; to_path: string }[] = [];
    try {
      // Check migration availability before copying any objects.
      // An empty transaction also validates destination and current permissions.
      const locationArgs = newLocation ? { parent_id: destination.parent, location: { ...newLocation.location, name: destination.name } } : null;
      const ready = locationArgs
        ? await supabase.rpc('move_mpact_regional_items_to_location', { destination_id: destination.id, ...locationArgs, folder_ids: roots.map(entry => entry.id), file_moves: [], check_only: true })
        : await supabase.rpc('move_mpact_regional_items', { destination_id: destination.id, folder_ids: [], file_moves: [] });
      if (ready.error) throw ready.error;
      for (const [index, doc] of files.entries()) {
        setMoveProgress(`Preparing file ${index + 1} of ${files.length}: ${doc.filename}`);
        const path = regionalMoveFilePath(doc.storage_path, destination.id, crypto.randomUUID());
        const copied = await storage.copy(doc.storage_path, path);
        if (copied.error) throw copied.error;
        moves.push({ id: doc.id, from_path: doc.storage_path, to_path: path });
      }
      setMoveProgress('Saving new location…');
      const saved = await supabase.rpc(locationArgs ? 'move_mpact_regional_items_to_location' : 'move_mpact_regional_items', {
        destination_id: destination.id, folder_ids: roots.map(entry => entry.id), file_moves: moves,
        ...(locationArgs ? { ...locationArgs, check_only: false } : {}),
      });
      if (saved.error) throw saved.error;
      // Only remove old objects after the database confirms the new links.
      // Leave prepared copies on uncertain failures so committed files stay readable.
      for (const move of moves) await storage.remove([move.from_path]).catch(() => undefined);
      setMoveSelection(null); setDeletionSelection([]); setPreview(null);
      await refresh();
      if (newLocation) { setFolderId(destination.parent); setSelectedFolder(''); setSearch(''); setOperationView('map'); setMapOperationId(destination.id); }
      setNotice(`${newLocation ? 'Created the region on the map. ' : ''}Moved ${roots.length + files.length} item${roots.length + files.length === 1 ? '' : 's'} to ${destination.path}. Folder contents moved with them.`);
    } catch (cause) {
      const message = String((cause as { message?: string })?.message || cause);
      setMoveError(/move_mpact_regional_items|schema cache|could not find/i.test(message)
        ? 'Moving is not configured yet. Apply the regional move and regional locations database migrations, then retry.'
        : `${message} Refresh before retrying if the connection was interrupted.`);
    } finally { setBusy(false); setMoveProgress(''); }
  }
  const openFolderDocuments = !selectedFolder && folderId && (canUpload || visibleDocuments.length > 0) && <button type="button" className="mpact-open-folder-documents" aria-label="Open documents in this folder" disabled={busy} onClick={() => setSelectedFolder(folderId)}><Icon name="document" size={12} />Documents</button>;
  const folderControls = canUpload && <div className="mpact-folder-management">
    <div className="mpact-folder-actions">
      {selectedFolder && <button type="button" className="mpact-document-upload-action" aria-expanded={showUpload} disabled={busy} onClick={() => setShowUpload(value => !value)}><Icon name={showUpload ? 'close' : 'upload'} size={12} />{showUpload ? 'Cancel' : 'Add files'}</button>}
      <details className="mpact-folder-menu" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) event.currentTarget.open = false; }} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus(); } }}>
        <summary aria-disabled={busy || loading || !foldersReady || !!pendingFolder} onClick={event => { if (busy || loading || !foldersReady || pendingFolder) event.preventDefault(); }}><Icon name="folder" size={12} />Folders<Icon name="chevronDown" size={12} /></summary>
        <div className="mpact-folder-menu-panel" onClick={event => { if ((event.target as HTMLElement).closest('button:not(:disabled)')) event.currentTarget.closest('details')?.removeAttribute('open'); }}>
          {!selectedFolder && (!folderId || folderId === EMPLOYED_GROUP.id) && <button type="button" disabled={busy || loading || !foldersReady || !!pendingFolder} onClick={() => { setNewKind('region'); setNewName(''); }}><Icon name="globe" size={12} />New region</button>}
          <button type="button" disabled={busy || loading || !foldersReady || !!pendingFolder} onClick={() => { setNewKind('folder'); setNewName(''); }}><Icon name="folder" size={12} />New folder</button>
          <button type="button" title="Checks only the top half of page 1 for checklist assignment. Maximum 50 MB per file." disabled={busy || loading || !foldersReady || !!pendingFolder} onClick={() => setFolderDialogOpen(true)}><Icon name="upload" size={12} />Upload folder</button>
          {folder && <button type="button" disabled={busy || loading || !foldersReady || !documentsReady || !!pendingFolder} onClick={() => startMove([`folder:${folder.id}`])}>Move {showLearnerChecklist ? 'learner' : 'folder'} to region</button>}
          {folder && <><button type="button" disabled={busy || loading || !documentsReady || !!pendingFolder} onClick={() => setDeleteMode('files')}>Delete all files</button><button type="button" disabled={busy || loading || !documentsReady || !!pendingFolder} onClick={() => setDeleteMode('folder')}>Delete folder</button></>}
        </div>
      </details>
      {openFolderDocuments}
      {folder?.kind === 'region' && <button type="button" disabled={busy || loading || !foldersReady || !documentsReady} onClick={() => setRemoveLocation(folder)}>Remove location</button>}
      {deletionSelection.length > 0 && <button type="button" disabled={busy || loading || !foldersReady || !documentsReady || !!pendingFolder} onClick={() => startMove(deletionSelection)}>Move selected to region</button>}
      {(selectedFolder ? visibleDocuments.length > 0 : pageFolders.length > 0) && <button type="button" disabled={busy || loading || !foldersReady || !documentsReady} onClick={() => {
        const keys = selectedFolder ? visibleDocuments.map(doc => `file:${doc.id}`) : pageFolders.map(entry => `folder:${entry.id}`);
        setDeletionSelection(current => [...new Set([...current, ...keys])]); setDeleteMode('');
      }}>{selectedFolder ? 'Select all files' : 'Select page'}</button>}
      {deletionSelection.length > 0 && <><span role="status">{deletionSelection.length} selected</span><button type="button" disabled={busy || loading || !foldersReady || !documentsReady || !!pendingFolder} onClick={() => setDeleteMode('selected')}>Delete selected</button><button type="button" disabled={busy} onClick={() => { setDeletionSelection([]); setDeleteMode(''); }}>Clear selection</button></>}
      {selectedFolder && <span className="mpact-toolbar-count">{visibleDocuments.length} document{visibleDocuments.length === 1 ? '' : 's'}</span>}
    </div>
    {deleteMode && (folder || deleteMode === 'selected') && <div className="mpact-delete-confirmation" role="alert" aria-label="Confirm deletion"><div><strong>{deleteMode === 'selected' ? 'Delete selected items' : `${deleteMode === 'folder' ? 'Delete folder' : 'Delete all files'}: ${folder?.name}`}?</strong><p>This permanently deletes {deletionTargets().files.length} files{deleteMode !== 'files' ? ` and ${deletionTargets().folders.length} folders` : ''}, including contents of subfolders.{deleteMode === 'files' ? ' The folders will remain.' : ''}</p></div><div className="mpact-delete-actions"><button type="button" disabled={busy} onClick={() => setDeleteMode('')}>Cancel</button><button type="button" className="mpact-delete-confirm" disabled={busy} onClick={() => void deleteFolderContents()}>{busy ? 'Deleting…' : deleteMode === 'folder' ? 'Delete folder' : deleteMode === 'selected' ? 'Delete selected' : 'Delete all files'}</button></div></div>}
    {folderDialogOpen && <FolderUploadDialog multipleFolders title="Upload regional folders" description={folder && selectedFolder && showLearnerChecklist ? "Only the top half of page 1 of each PDF or image will be checked for assignment to the learner checklist. Unmatched files will appear below the checklist, where you can assign them manually." : undefined} maxFileBytes={50 * 1024 * 1024} onCancel={() => setFolderDialogOpen(false)} onConfirm={selection => {
      const plan = planRegionalFolderUpload(selection, selectedFolder || folderId, folders, folder && selectedFolder && showLearnerChecklist ? folder : undefined);
      setFolderDialogOpen(false); void importFolder(plan);
    }} />}
    {moveSelection && <form className="mpact-move-form" onSubmit={moveSelectedItems} aria-labelledby="mpact-move-title" onKeyDown={event => {
      if (event.key === 'Escape') { event.stopPropagation(); if (!busy) setMoveSelection(null); }
    }}>
      <strong id="mpact-move-title">{moveItems.folders.length ? 'Move to region' : 'Assign document location'}</strong>
      <p hidden={!moveItems.folders.length}>{moveItems.folders.length} folder{moveItems.folders.length === 1 ? '' : 's'} / learner{moveItems.folders.length === 1 ? '' : 's'}, {moveItems.files.length} separate file{moveItems.files.length === 1 ? '' : 's'}. All contents of selected folders move with them.</p>
      {!moveItems.folders.length && <p>{moveItems.files.map(file => file.filename).join(', ')}</p>}
      <label htmlFor="mpact-move-destination">Choose a region, folder or learner</label>
      <SearchableSelect id="mpact-move-destination" autoFocus autoSearch required={!newLocation} disabled={busy || locationSearching} value={moveDestination}
        options={moveDestinations.map(entry => ({ value: entry.id, label: entry.path }))}
        onQueryChange={query => { setLocationQuery(query); setNewLocation(null); setLocationResults([]); locationSearchVersion.current++; }}
        onSearch={query => void findMoveLocation(query)}
        emptyMessage={locationQuery.trim().length < 2 ? 'Type at least two letters to find a location.' : 'No saved match. Looking up this place on the map…'}
        onChange={value => { setMoveDestination(value); setMoveError(''); if (value) { setNewLocation(null); setLocationResults([]); } }} />
      {locationQuery.trim().length >= 2 && !moveDestination && <button type="button" disabled={busy || locationSearching} onClick={() => void findMoveLocation()}>{locationSearching ? 'Finding location…' : 'Find location on map'}</button>}
      {locationResults.length > 0 && <fieldset className="mpact-location-results"><legend>Choose the correct map location</legend>{locationResults.map((location, index) => <label key={`${location.lat}-${location.lng}-${index}`}>
        <input type="radio" name="mpact-map-location" checked={newLocation?.location === location} disabled={busy} onChange={() => {
          setNewLocation({ id: crypto.randomUUID(), location }); setLocationRegionName(location.name.replace(/[\\/\x00-\x1f]/g, ' ').trim().slice(0, 200)); setMoveDestination(''); setMoveError('');
        }} /><span>{location.label}</span>
      </label>)}</fieldset>}
      {newLocation && <>
        <label htmlFor="mpact-location-group">Create region in</label><Select id="mpact-location-group" ariaLabel="Create region in" fitViewport disabled={busy} value={locationGroup} onChange={setLocationGroup} options={locationGroups.map(entry => ({ value: entry.id, label: entry.path }))} placeholder="Choose a regional group" />
        <label htmlFor="mpact-location-name">New region name</label><input id="mpact-location-name" value={locationRegionName} maxLength={200} disabled={busy} required onChange={event => setLocationRegionName(event.target.value)} />
        <Suspense fallback={<p role="status">Loading location preview…</p>}><RegionalLocationPreview location={newLocation.location} /></Suspense>
        <p>{newLocation.location.label} · {newLocation.location.lat.toFixed(4)}, {newLocation.location.lng.toFixed(4)}</p>
      </>}
      {locationResults.length > 0 && <small>Location search: Photon · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a></small>}
      {moveError && <p role="alert">{moveError}</p>}
      {moveProgress && <p role="status">{moveProgress}</p>}
      <div className="mpact-folder-actions"><button type="submit" disabled={busy || locationSearching || (!moveDestination && !(newLocation && locationGroup && validRegionalName(locationRegionName.trim())))}>{busy ? 'Moving…' : newLocation ? 'Create region and move here' : 'Move here'}</button><button type="button" disabled={busy} onClick={() => { locationSearchVersion.current++; setMoveSelection(null); }}>Cancel</button></div>
    </form>}
    {newKind && <form onSubmit={createFolder} className="mpact-folder-create">
      <label htmlFor="mpact-new-folder">{newKind === 'region' ? 'Region name' : 'Folder name'}</label>
      <input id="mpact-new-folder" autoFocus required maxLength={200} value={newName} disabled={busy} onChange={event => setNewName(event.target.value)} />
      <button type="submit" disabled={busy || !newName.trim()}>Create {newKind}</button>
      <button type="button" disabled={busy} onClick={() => setNewKind('')}>Cancel</button>
    </form>}
    {folderProgress && <p role="status">{folderProgress}</p>}
    {pendingFolder && !busy && <div role="status"><p>{pendingFolder.uploads.length} files remaining.</p><button type="button" onClick={() => void importFolder(pendingFolder)}>Retry folder upload</button><button type="button" onClick={() => { setPendingFolder(null); setError(''); }}>Stop upload</button></div>}
  </div>;
  async function upload(event: FormEvent) {
    event.preventDefault();
    await uploadFiles(selectedFiles);
  }
  async function uploadFiles(files: File[], item = '') {
    if (!supabase || !folder || !canUpload || busy || !files.length) return;
    if (files.some(file => file.size > 50 * 1024 * 1024)) { setError('Each document must be 50 MB or smaller.'); return; }
    setBusy(true); setError(''); setNotice('');
    let completed = 0;
    let needsReview = 0;
    try {
      for (const file of files) {
        let matchedItem = item;
        if (!item && showLearnerChecklist) {
          setFolderProgress(`Checking page 1 (top half), ${completed + 1} of ${files.length}: ${file.name}`);
          const scan = await scanFile(file);
          matchedItem = INDUCTION_CHECKLIST_ITEMS[scan.index] ?? '';
          if (scan.warning) needsReview++;
        }
        const target = matchedItem ? itemPath(matchedItem) : prefix;
        const previous = uploadIds.current.get(file);
        const id = previous?.target === target ? previous.id : crypto.randomUUID();
        uploadIds.current.set(file, { target, id });
        const path = `${target}${id}/${file.name.replace(/[^a-zA-Z0-9.\-_]/g, '_')}`;
        // Reuse this new, unique path if a gateway loses the upload response.
        const storage = supabase.storage.from('client-evidence');
        const stored = await retryUpload(() => storage.upload(path, file, { upsert: true }));
        if (stored.error) throw stored.error;
        const client = supabase;
        const saved = await retryUpload(async () => await client.from('client_portal_documents').upsert({ id, tenant_id: 'mpact', title: `${folder.name} - ${matchedItem ? `${matchedItem} - ` : ''}${file.name}`, category: matchedItem ? 'Evidence' : category, filename: file.name, storage_path: path, file_size: file.size, published: true }, { onConflict: 'id' }).select('*').single());
        if (saved.error) {
          // A gateway error can arrive after the database committed. Keep the
          // object and stable ID so retry can reconcile that uncertain result.
          if (!isTemporaryUploadError(saved.error)) await storage.remove([path]);
          throw saved.error;
        }
        setDocuments(current => [saved.data, ...current.filter(doc => doc.id !== saved.data.id)]);
        uploadIds.current.delete(file); completed++;
      }
      setNotice(`${completed} document${completed === 1 ? '' : 's'} uploaded.${needsReview ? ` ${needsReview} could not be identified from the top half of page 1; assign them below.` : ''}`);
    } catch (cause) {
      const message = cause && typeof cause === 'object' && 'message' in cause ? portalError({ message: String(cause.message) }) : 'Upload failed.';
      setError(`${completed ? `${completed} uploaded. ` : ''}${isTemporaryUploadError(cause) ? 'The document service is temporarily unavailable. Keep this panel open and retry the remaining files.' : `${message} Remaining files can be retried.`}`);
    }
    finally {
      if (item) setPendingChecklist(completed < files.length ? { files: files.slice(completed), item } : null);
      else { setSelectedFiles(current => current.slice(completed)); if (input.current) input.current.value = ''; }
      setBusy(false); setFolderProgress('');
    }
  }
  function deletionTargets() {
    if (deleteMode === 'selected') {
      return selectedRegionalDeletionTargets(deletionSelection, folders, documents);
    }
    return regionalDeletionTargets(folder?.id ?? '', folders, documents);
  }
  async function deleteFolderContents() {
    if (!supabase || busy || !canUpload || (!folder && deleteMode !== 'selected') || !deleteMode || !foldersReady || !documentsReady || pendingFolder) return;
    const target = folder;
    const mode = deleteMode;
    const targets = deletionTargets();
    setBusy(true); setError(''); setNotice('');
    let deleted = 0;
    try {
      for (const doc of targets.files) {
        const stored = await supabase.storage.from('client-evidence').remove([doc.storage_path]);
        if (stored.error) throw new Error(portalError(stored.error));
        const result = await supabase.from('client_portal_documents').delete().eq('tenant_id', 'mpact').eq('id', doc.id).select('id').single();
        if (result.error) throw new Error(portalError(result.error));
        deleted++;
        setDocuments(current => current.filter(entry => entry.id !== doc.id));
        if (preview?.document.id === doc.id) setPreview(null);
      }
      if ((mode === 'folder' || mode === 'selected') && targets.folders.length) {
        const result = await supabase.from('mpact_regional_folders').delete().in('id', targets.folders.map(entry => entry.id)).select('id');
        if (result.error) throw new Error(portalError(result.error));
        const removed = new Set(result.data.map(entry => entry.id));
        setFolders(current => current.filter(entry => !removed.has(entry.id)));
        if (removed.size !== targets.folders.length) throw new Error('Some folders could not be deleted. Check folder deletion permissions and retry.');
        if (target && removed.has(target.id)) { setSelectedFolder(''); setFolderId(target.parent); setPreview(null); }
      }
      setDeleteMode(''); setDeletionSelection([]); setNotice(mode === 'selected' ? `${deleted} files and ${targets.folders.length} folders deleted.` : mode === 'folder' ? `${target?.name} and its contents deleted.` : `${deleted} files deleted. Folders kept.`);
    } catch (cause) { setError(`${deleted} files deleted. ${cause instanceof Error ? cause.message : 'Deletion failed.'} Retry to remove the remaining items.`); }
    finally { setBusy(false); }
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
        const data = await readClientDocument(supabase, document.storage_path);
        const filename = document.filename.replace(/[\\/:*?"<>|]/g, '_');
        zip.file(`${String(index + 1).padStart(3, '0')}-${filename}`, await data.arrayBuffer());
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
      const data = await readClientDocument(supabase, document.storage_path);
      const mime = data.type.toLowerCase();
      const kind = mime === 'application/pdf' ? 'pdf' : ['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(mime) ? 'image' : 'other';
      setPreview({ url: URL.createObjectURL(data), name: document.filename, kind, document });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not open document.'); }
    finally { setBusy(false); }
  }
  const searchField = <input className="mpact-folder-search" type="search" aria-label="Find a learner or operation" placeholder="Find a learner or operation" value={search} disabled={busy} onChange={event => setSearch(event.target.value)} />;
  if (loading && !documentsReady) return <LoadingIndicator page label="Loading learner documents…" />;
  return <section className={`client-panel mpact-regional-panel${selectedFolder ? ' learner-open' : ''}${showMap ? ' mpact-map-view' : ''}`} aria-label="Regional learner documents">
    <div className="mpact-regional-heading"><img className="mpact-cohort-heading-art" src="/images/learning-activities/cohorts-beige.svg" alt="" width="64" height="64" /><div><h2>{selectedFolder && learnerList ? 'Your cohort' : folders.find(item => item.id === folderId)?.name || 'Regional Groups'}</h2>{!selectedFolder && <p>Browse operations and learner folders to find their documents.</p>}</div><button type="button" disabled={busy || loading} onClick={() => void refresh()}>Refresh</button></div>
    {!folderId && <header className="regional-groups-image-heading"><img src="/images/learning-activities/qualification-packs-gold.svg" alt="" width="64" height="64" /><div><span>Learner documents</span><h2>Regional groups</h2><p>Browse groups, operations and learner folders.</p></div></header>}
    <nav className="mpact-folder-trail" aria-label="Folder location"><button disabled={busy} onClick={() => navigate('')}>Regional groups</button>{trail.map(item => <span key={item.id}><span aria-hidden="true"> / </span><button disabled={busy} aria-current={item.id === folderId ? 'page' : undefined} onClick={() => navigate(item.id)}>{item.name}</button></span>)}</nav>
    <div className="mpact-results-toolbar"><label className="mpact-results-search"><Icon name="search" size={18} />{searchField}</label><div className="mpact-results-filter"><Select buttonLabel={<><Icon name="filter" size={15} /><span>{resultType === "all" ? "Type" : resultType === "groups" ? "Groups" : "Learners"}</span></>} className="mpact-type-select" ariaLabel="Filter result type" value={resultType} onChange={setResultType} options={[{value: "all", label: "All types"}, {value: "groups", label: "Groups & operations"}, {value: "learners", label: "Learners"}]} /></div><span className="mpact-results-count">{visibleFolders.length} results</span></div>
    {!selectedFolder && availableMapGroup && <div className="mpact-folder-actions mpact-view-switch" aria-label="Regional view"><button type="button" disabled={busy || loading} aria-pressed={showMap} onClick={() => { navigate(availableMapGroup.id); setSearch(''); setOperationView('map'); }}>Map view</button>{mapGroup && <button type="button" disabled={busy || loading} aria-pressed={!showMap} onClick={() => setOperationView('folders')}>Folder view</button>}</div>}
    {!selectedFolder && folderControls}
    {canUpload && removeLocation && <div className="mpact-delete-confirmation" role="alert" aria-label="Confirm location removal"><div><strong>Remove location: {removeLocation.name}?</strong><p>Move any learners, folders and files elsewhere first. Only empty locations can be removed.</p></div><div className="mpact-delete-actions"><button type="button" disabled={busy} onClick={() => setRemoveLocation(null)}>Cancel</button><button type="button" className="mpact-delete-confirm" disabled={busy} onClick={() => void confirmRemoveLocation()}>{busy ? 'Removing…' : 'Confirm removal'}</button></div></div>}
    {!canUpload && openFolderDocuments && <div className="mpact-folder-documents-toolbar">{openFolderDocuments}</div>}
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}{loading && <LoadingIndicator label="Loading documents…" />}
    {folderId === EMPLOYED_GROUP.id && operationView === 'folders' && <button type="button" className="btn mpact-map-toggle" disabled={busy} onClick={() => setOperationView('map')}><Icon name="globe" />Map view</button>}
    {showMap ? <Suspense fallback={<LoadingIndicator label="Loading regional map…" />}><RegionalOperationsMap groupId={folderId} initialOperationId={mapOperationId} folders={folders} documents={documents} documentsReady={documentsReady} search={search} disabled={busy} onOpen={navigate} onRemove={canUpload ? id => { const target = folders.find(entry => entry.id === id); if (target) setRemoveLocation(target); } : undefined} onFolderView={() => setOperationView('folders')} /></Suspense> : learnerList ? <div className="mpact-learner-table-wrap"><table className="mpact-learner-table"><thead><tr>{canUpload && <th scope="col" className="mpact-selection-column"><span className="mpact-sr-only">Select learner</span></th>}<th scope="col" className="mpact-row-number">No.</th><th className="mpact-learner-column">Learner</th><th scope="col">Location</th><th>Programme</th><th>Period</th><th>Status</th></tr></thead><tbody>{pageFolders.map((item, index) => {
      const matches = cohort.filter(learner => learner.name.trim().toLowerCase() === item.name.trim().toLowerCase());
      const learner = matches.length === 1 ? matches[0] : undefined;
      const operation = learnerOperation(item);
      return <tr key={item.id} className={selectedFolder === (resolveRegionalLearnerFolder(item.id, folders, documents)?.id ?? item.id) ? 'selected' : ''}>{canUpload && <td className="mpact-selection-column">{folderCheckbox(item.id, item.name)}</td>}<td className="mpact-row-number">{currentPage * pageSize + index + 1}</td><td><button type="button" className="mpact-learner-open" disabled={busy} onClick={() => navigate(item.id)}>{item.name}</button></td><td>{operation && regionalFolderLocation(operation) ? <button type="button" className="mpact-learner-location" disabled={busy} aria-label={`View ${operation.name} on the map`} onClick={() => showOperationOnMap(operation)}>{operation.name}</button> : operation?.name || 'Not recorded'}</td><td>{learner?.programme || 'Not assigned'}</td><td>{learner ? `${learner.start_date || 'Not recorded'} ? ${learner.end_date || 'Not recorded'}` : 'Not recorded'}</td><td>{learner?.status || 'Not recorded'}</td></tr>;
    })}</tbody></table></div> : <div className="mpact-results-table-wrap"><table className="mpact-results-table"><thead><tr><th scope="col">Name</th><th scope="col">Location</th><th scope="col">Type</th><th scope="col">Contents</th><th scope="col"><span className="mpact-sr-only">Open</span></th></tr></thead><tbody>{pageFolders.map(item => {
      const nested = folders.filter(child => child.parent === item.id);
      const learnerFolder = resolveRegionalLearnerFolder(item.id, folders, documents);
      const count = documents.filter(doc => doc.storage_path.startsWith(`mpact/regional/${learnerFolder?.id ?? item.id}/`)).length;
      const group = !learnerFolder;
      return <tr key={item.id}><td><div className="mpact-selectable-folder">{folderCheckbox(item.id, item.name)}<button type="button" className="mpact-result-name" disabled={busy} onClick={() => navigate(item.id)}><span className="mpact-result-icon"><Icon name={group ? 'folder' : 'person'} size={20} /></span><strong>{item.name}</strong></button></div></td><td><span className="mpact-result-location" title={item.path.split('/').slice(0, -1).join(' / ')}>{item.path.split('/').slice(0, -1).join(' / ') || 'Regional groups'}</span></td><td><span className="mpact-result-type">{item.kind === 'region' ? 'Region' : group ? 'Group' : 'Learner'}</span></td><td>{group && nested.length ? `${nested.length} folders` : `${count} documents`}</td><td><button type="button" className="mpact-result-open" disabled={busy} aria-label={`Open ${item.name}`} data-app-tooltip={`Open ${item.name}`} onClick={() => navigate(item.id)}><Icon name="chevronRight" size={16} /></button></td></tr>;
    })}</tbody></table></div>}
    {!(showMap) && <footer className="mpact-results-pagination"><label>Rows per page <Select className="mpact-page-size" ariaLabel="Rows per page" value={String(pageSize)} onChange={value => setPageSize(Number(value))} options={[5, 10, 25, 50].map(size => ({value: String(size), label: String(size)}))} /></label><span>{visibleFolders.length ? currentPage * pageSize + 1 : 0} - {Math.min((currentPage + 1) * pageSize, visibleFolders.length)} of {visibleFolders.length}</span><button type="button" aria-label="Previous page" disabled={!currentPage} onClick={() => setResultPage(currentPage - 1)}><Icon name="chevronLeft" size={14} /></button><nav className="mpact-page-numbers" aria-label="Result pages">{numberedPages.map(page => <button type="button" key={page} aria-label={`Page ${page + 1}`} aria-current={currentPage === page ? "page" : undefined} onClick={() => setResultPage(page)}>{page + 1}</button>)}</nav><button type="button" aria-label="Next page" disabled={currentPage + 1 >= pageCount} onClick={() => setResultPage(currentPage + 1)}><Icon name="chevronRight" size={14} /></button></footer>}
    {search && !visibleFolders.length && <p>No matching learners or operations.</p>}
    {selectedFolder && folder && <dialog ref={drawer} className={`mpact-learner-drawer${!showLearnerChecklist ? ' mpact-folder-detail' : ''}${preview ? ' has-preview' : ''}`} aria-labelledby="mpact-learner-title" onCancel={event => { if (event.target !== event.currentTarget) return; event.preventDefault(); if (!busy && !pickerOpen.current && Date.now() >= ignoreEscapeUntil.current) { setSelectedFolder(''); setPreview(null); } }}><div className="mpact-document-sidebar"><header className="mpact-drawer-header"><h2>{showLearnerChecklist ? 'Learner documents' : 'Folder documents'}</h2><button type="button" className="mpact-download-all-icon" disabled={busy || !visibleDocuments.length} aria-label="Download all (ZIP)" data-app-tooltip="Download all (ZIP)" onClick={() => void downloadAll()}><Icon name="download" size={18} /><span className="mpact-sr-only">Download all (ZIP)</span></button><button type="button" disabled={busy} onClick={() => { setSelectedFolder(''); setPreview(null); }}>Close</button></header><div className="mpact-candidate-name"><img src={showLearnerChecklist ? "/images/learning-activities/profile-gold.svg" : "/images/learning-activities/qualification-packs-gold.svg"} alt="" width="64" height="64" /><div className="mpact-candidate-copy"><span>{showLearnerChecklist ? 'Candidate full name' : 'Document folder'}</span><h3 id="mpact-learner-title">{folder.name}</h3></div></div>{folderControls}{zipProgress && <p role="status">{zipProgress}</p>}{error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}{!canUpload && <div className="mpact-doc-toolbar"><span>{visibleDocuments.length} document{visibleDocuments.length === 1 ? '' : 's'}</span></div>}

      {canUpload && uploadTarget && showUpload && <form className="mpact-regional-upload" onSubmit={upload}>
        <fieldset disabled={busy || loading} aria-label="Upload documents">
          <div className="mpact-upload-fields">
            <div className="mpact-upload-field"><label htmlFor="mpact-upload-category">Category</label><Select id="mpact-upload-category" value={category} onChange={setCategory} disabled={busy || loading} ariaLabel="Document category" options={CLIENT_CATEGORIES.map(value => ({ value, label: value }))} /></div>
            <div className="mpact-upload-field"><span id="mpact-file-label">Documents</span>
              <div className="mpact-file-control"><button type="button" className="mpact-choose-files" aria-labelledby="mpact-file-label mpact-choose-label" onClick={() => { pickerOpen.current = true; input.current?.click(); }}><Icon name="folder" size={12} /><span id="mpact-choose-label">Choose files</span></button><span className="mpact-file-count" role="status">{selectedFiles.length ? `${selectedFiles.length} selected` : ''}</span></div>
              <input type="file" multiple ref={input} hidden aria-label="Choose documents" aria-describedby="mpact-upload-help" onChange={event => { finishFilePicker(); setSelectedFiles(Array.from(event.target.files ?? [])); }} />
            </div>
          </div>
          <small id="mpact-upload-help">Up to 50 MB per file · Shared with this portal</small>
          {selectedFiles.length > 0 && <ul className="mpact-selected-files">{selectedFiles.map((file, index) => <li key={`${file.name}-${index}`}><Icon name="document" size={18} /><span>{file.name}</span><button type="button" aria-label={`Remove ${file.name}`} onClick={() => { setSelectedFiles(current => current.filter((_, item) => item !== index)); if (input.current) input.current.value = ''; }}><Icon name="close" size={16} /></button></li>)}</ul>}
          <button className="mpact-upload-submit" type="submit" disabled={busy || loading || !selectedFiles.length}><Icon name="upload" size={12} />{busy ? 'Uploading...' : 'Upload'}</button>
        </fieldset>
      </form>}
      <input type="file" ref={itemInput} hidden multiple aria-label="Upload checklist documents" onChange={event => { finishFilePicker(); const files = Array.from(event.target.files ?? []); event.target.value = ''; void uploadFiles(files, uploadItem.current); }} />
      {pendingChecklist && <div role="status"><p>{pendingChecklist.files.length} file{pendingChecklist.files.length === 1 ? '' : 's'} waiting to upload for {pendingChecklist.item}.</p><button type="button" disabled={busy || !canUpload} onClick={() => void uploadFiles(pendingChecklist.files, pendingChecklist.item)}>Retry remaining files</button></div>}
      {showLearnerChecklist && <section className="mpact-induction-checklist" aria-label="Learner document checklist"><table><thead><tr><th>Document</th><th aria-label="Uploaded"><Icon name="check" size={14} /></th><th>View</th><th>Clear</th></tr></thead><tbody>{INDUCTION_CHECKLIST_ITEMS.map(item => {
        const files = itemDocuments(item);
        const expanded = expandedItem === item;
        const detailsId = `mpact-checklist-files-${INDUCTION_CHECKLIST_ITEMS.indexOf(item)}`;
        return <Fragment key={item}>
          <tr className={expanded ? "mpact-checklist-expanded" : undefined}>
            <td><div className="mpact-checklist-heading">
              <button type="button" className="mpact-checklist-upload" disabled={!canUpload || busy || !!pendingChecklist} onClick={() => chooseItemFiles(item)}>{item}</button>
              {files.length > 0 && <button type="button" className="mpact-manage-assignment" aria-label={`${expanded ? 'Hide' : 'Show'} files for ${item}`} aria-expanded={expanded} aria-controls={detailsId} disabled={busy} onClick={() => setExpandedItem(expanded ? '' : item)}>{files.length} {files.length === 1 ? 'file' : 'files'}<Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={12} /></button>}
            </div></td>
            <td className="mpact-item-uploaded" aria-label={files.length ? `${item} uploaded` : `${item} not uploaded`}>{files.length > 0 && <Icon name="check" size={16} />}</td>
            <td>{!expanded && <button type="button" className="mpact-checklist-icon" aria-label={`View ${item}`} disabled={busy || !files.length} onClick={() => files.length === 1 ? void viewDocument(files[0]) : setExpandedItem(item)}><Icon name="eye" size={16} /></button>}</td>
            <td><button type="button" className="mpact-checklist-icon" aria-label={`Clear ${item}`} disabled={!canUpload || busy || !files.length} onClick={() => setClearItem(item)}><Icon name="close" size={16} /></button></td>
          </tr>
          {expanded && files.length > 0 && <tr className="mpact-checklist-detail"><td colSpan={4}><div id={detailsId} className="mpact-assignment-files">{files.map(documentFileRow)}</div></td></tr>}
          {clearItem === item && <tr className="mpact-checklist-detail"><td colSpan={4}><div className="mpact-item-clear" role="alert"><span>Delete {files.length} file{files.length === 1 ? '' : 's'} for this item?</span><button type="button" disabled={busy} onClick={() => void clearItemFiles(item)}>Clear files</button><button type="button" disabled={busy} onClick={() => setClearItem('')}>Cancel</button></div></td></tr>}
        </Fragment>;
      })}</tbody></table></section>}
      {(showLearnerChecklist ? unassignedDocuments : visibleDocuments).length > 0 && <section className="mpact-unassigned-documents" aria-label={showLearnerChecklist ? 'Unassigned documents' : 'Documents'}>
        <h3>{showLearnerChecklist ? 'Unassigned documents' : 'Documents'} <span>({(showLearnerChecklist ? unassignedDocuments : visibleDocuments).length})</span></h3>
        {showLearnerChecklist && <p>These files have no checklist category. Choose a category to assign them.</p>}
        {(showLearnerChecklist ? unassignedDocuments : visibleDocuments).map(documentFileRow)}
      </section>}

      </div>{preview ? <section className="mpact-document-preview" aria-label="Document preview"><header><strong title={preview.name}>{preview.name}</strong><button type="button" onClick={() => void downloadClientDocument(preview.document).catch(cause => setError(cause.message))} aria-label="Download document"><Icon name="download" size={18} /></button><button type="button" onClick={() => setPreview(null)}>Close preview</button></header>{preview.kind === 'pdf' ? <iframe title={`Preview ${preview.name}`} src={`${preview.url}#view=FitH`} /> : preview.kind === 'image' ? <img src={preview.url} alt={preview.name} /> : <p>This file format cannot be previewed. Use Download to open it.</p>}</section> : null}
    </dialog>}
  </section>;
}
