import { useEffect, useRef, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { MPACT_REGIONAL_FOLDERS as folders } from '../lib/mpactRegionalFolders';
import { CLIENT_CATEGORIES, downloadClientDocument, portalError, type ClientDocument } from '../lib/clientPortal';
import { Icon } from '../icons';
import { Select } from './Select';
import './mpact-regional-documents.css';

export function MpactRegionalDocuments() {
  const [folderId, setFolderId] = useState('');
  const [search, setSearch] = useState('');
  const [documents, setDocuments] = useState<ClientDocument[]>([]);
  const [canUpload, setCanUpload] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [category, setCategory] = useState('Evidence');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const revision = useRef(0);
  const folder = folders.find(item => item.id === folderId);
  const children = folders.filter(item => item.parent === folderId);
  const visibleFolders = search.trim() ? folders.filter(item => item.name.toLowerCase().includes(search.trim().toLowerCase())) : children;
  const prefix = `mpact/regional/${folderId}/`;
  const visibleDocuments = documents.filter(doc => doc.storage_path.startsWith(prefix));
  const trail = [];
  for (let current = folder; current; current = folders.find(item => item.id === current?.parent)) trail.unshift(current);
  const uploadTarget = !!folder && (children.length === 0 || /register/i.test(folder.name));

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
      setCanUpload(permission.data === true); setDocuments(result.data ?? []);
    } catch (cause) { if (current === revision.current) setError(cause instanceof Error ? cause.message : 'Could not load regional documents.'); }
    finally { if (current === revision.current) setLoading(false); }
  }
  useEffect(() => { void refresh(); return () => { revision.current++; }; }, []);
  function navigate(id: string) {
    setFolderId(id); setSearch(''); setSelectedFiles([]); setNotice(''); setError('');
    if (input.current) input.current.value = '';
    setCategory(/register/i.test(folders.find(item => item.id === id)?.name ?? '') ? 'Registers' : 'Evidence');
  }
  async function upload(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !folder || !canUpload || busy || !selectedFiles.length) return;
    if (selectedFiles.some(file => file.size > 50 * 1024 * 1024)) { setError('Each document must be 50 MB or smaller.'); return; }
    setBusy(true); setError(''); setNotice('');
    let completed = 0;
    try {
      for (const file of selectedFiles) {
        const path = `${prefix}${crypto.randomUUID()}/${file.name.replace(/[^a-zA-Z0-9.\-_]/g, '_')}`;
        const stored = await supabase.storage.from('client-evidence').upload(path, file);
        if (stored.error) throw new Error(portalError(stored.error));
        const saved = await supabase.from('client_portal_documents').insert({ tenant_id: 'mpact', title: `${folder.name} - ${file.name}`, category, filename: file.name, storage_path: path, file_size: file.size, published: false }).select('*').single();
        if (saved.error) { await supabase.storage.from('client-evidence').remove([path]); throw new Error(portalError(saved.error)); }
        setDocuments(current => [saved.data, ...current]); completed++;
      }
      setNotice(`${completed} document${completed === 1 ? '' : 's'} uploaded as drafts. Publish when ready to share.`);
    } catch (cause) { setError(`${completed ? `${completed} uploaded. ` : ''}${cause instanceof Error ? cause.message : 'Upload failed.'} Remaining files can be retried.`); }
    finally { setSelectedFiles(current => current.slice(completed)); if (input.current) input.current.value = ''; setBusy(false); }
  }
  async function toggle(document: ClientDocument) {
    if (!supabase || busy || !canUpload) return;
    setBusy(true); setError('');
    try {
      const result = await supabase.from('client_portal_documents').update({ published: !document.published }).eq('id', document.id).eq('tenant_id', 'mpact').select('id').single();
      if (result.error) throw new Error(portalError(result.error));
      setDocuments(current => current.map(item => item.id === document.id ? { ...item, published: !item.published } : item));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update document.'); }
    finally { setBusy(false); }
  }
  return <section className="client-panel mpact-regional-panel" aria-label="Regional learner documents">
    <div className="mpact-regional-heading"><div><h2>Regional learner documents</h2><p>Browse operations and learner folders to find their documents.</p></div><button type="button" disabled={busy || loading} onClick={() => void refresh()}>Refresh</button></div>
    <nav className="mpact-folder-trail" aria-label="Folder location"><button disabled={busy} onClick={() => navigate('')}>Regional groups</button>{trail.map(item => <span key={item.id}><span aria-hidden="true"> / </span><button disabled={busy} aria-current={item.id === folderId ? 'page' : undefined} onClick={() => navigate(item.id)}>{item.name}</button></span>)}</nav>
    <input className="mpact-folder-search" type="search" aria-label="Find a learner or operation" placeholder="Find a learner or operation" value={search} disabled={busy} onChange={event => setSearch(event.target.value)} />
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}{loading && <p role="status">Loading documents...</p>}
    <div className="mpact-folder-grid">{visibleFolders.map(item => {
      const nested = folders.filter(child => child.parent === item.id);
      const count = documents.filter(doc => doc.storage_path.startsWith(`mpact/regional/${item.id}/`)).length;
      return <button type="button" key={item.id} className="mpact-folder-tile" disabled={busy} onClick={() => navigate(item.id)}><Icon name={nested.length || /data|learner|register/i.test(item.name) ? 'folder' : 'person'} size={24} /><span>{item.name}</span><small>{search ? item.path.split('/').slice(0, -1).join(' / ') : nested.length ? `${nested.length} folders` : `${count} documents`}</small></button>;
    })}</div>
    {search && !visibleFolders.length && <p>No matching learners or operations.</p>}
    {!search && folder && <><h3 className="mpact-folder-heading"><Icon name={/register/i.test(folder.name) ? 'clipboard' : 'folder'} size={22} />{folder.name}</h3>{!children.length && !visibleDocuments.length && !loading && <p>No documents uploaded in this folder yet.</p>}
      {canUpload && uploadTarget && <form className="mpact-regional-upload" onSubmit={upload}>
        <fieldset disabled={busy || loading} aria-labelledby="mpact-upload-title">
          <h4 id="mpact-upload-title"><Icon name="upload" size={20} />Upload documents</h4>
          <div className="mpact-upload-fields">
            <div className="mpact-upload-field"><label htmlFor="mpact-upload-category">Category</label><Select id="mpact-upload-category" value={category} onChange={setCategory} disabled={busy || loading} ariaLabel="Document category" options={CLIENT_CATEGORIES.map(value => ({ value, label: value }))} /></div>
            <div className="mpact-upload-field"><span id="mpact-file-label">Documents</span>
              <div className="mpact-file-control"><button type="button" className="btn mpact-choose-files" aria-labelledby="mpact-file-label mpact-choose-label" onClick={() => input.current?.click()}><Icon name="folder" size={18} /><span id="mpact-choose-label">Choose documents</span></button><span className="mpact-file-count" role="status">{selectedFiles.length ? `${selectedFiles.length} selected` : 'No documents selected'}</span></div>
              <input type="file" multiple ref={input} hidden aria-label="Choose documents" onChange={event => setSelectedFiles(Array.from(event.target.files ?? []))} />
            </div>
          </div>
          <small>Up to 50 MB per file. New uploads remain private drafts until published.</small>
          {selectedFiles.length > 0 && <ul className="mpact-selected-files">{selectedFiles.map((file, index) => <li key={`${file.name}-${index}`}><Icon name="document" size={18} /><span>{file.name}</span><button type="button" aria-label={`Remove ${file.name}`} onClick={() => { setSelectedFiles(current => current.filter((_, item) => item !== index)); if (input.current) input.current.value = ''; }}><Icon name="close" size={16} /></button></li>)}</ul>}
          <button className="btn mpact-upload-submit" type="submit" disabled={busy || loading || !selectedFiles.length}><Icon name="upload" size={16} />{busy ? 'Uploading...' : 'Upload drafts'}</button>
        </fieldset>
      </form>}
      <ul className="mpact-regional-files">{visibleDocuments.map(document => <li key={document.id}><Icon name="document" /><div><strong>{document.filename}</strong><small>{document.category} · {Math.max(1, Math.round(document.file_size / 1024))} KB · {document.published ? 'Published' : 'Draft'}</small></div><button disabled={busy} onClick={() => void downloadClientDocument(document).catch(cause => setError(cause.message))}>Download</button>{canUpload && <button disabled={busy} onClick={() => void toggle(document)}>{document.published ? 'Unpublish' : 'Publish'}</button>}</li>)}</ul>
    </>}
  </section>;
}
