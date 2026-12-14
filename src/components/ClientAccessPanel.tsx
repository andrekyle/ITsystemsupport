import { useEffect, useRef, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { TENANTS, TENANT_ID, type TenantId } from '../lib/tenant';
import { latestIsoDate } from '../lib/learnerDates';
import { attendanceSignedDates } from '../lib/gamification';
import { CLIENT_CATEGORIES, portalError, type ClientAccount, type ClientDocument } from '../lib/clientPortal';
import { cloudProfileIds, type CloudLearnerData } from '../lib/directory';
import type { Profile } from '../types';
import { Select } from './Select';
import { Icon } from '../icons';
import { getCourses } from '../data/courses';
import { ClientDocumentGroups } from './ClientDocumentGroups';
import { ClientOrganisationTiles } from './ClientOrganisationTiles';
import '../pages/client-portal.css';

export function ClientAccessPanel({ learners, cloud }: { learners: Profile[]; cloud: CloudLearnerData | null }) {
  const [activeDialog, setActiveDialog] = useState<'management' | 'accounts' | 'cohort' | 'documents' | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (activeDialog) dialog.current?.showModal();
    else dialog.current?.close();
  }, [activeDialog]);
  function closeDialog() {
    if (busy) return;
    dialog.current?.close();
    setActiveDialog(null);
  }
  function openDialog(section: 'management' | 'accounts' | 'cohort' | 'documents') {
    setError(''); setMessage(''); setFileName(''); setActiveDialog(section);
  }
  const [qualificationId, setQualificationId] = useState('');
  const [qualificationError, setQualificationError] = useState('');
  const courses = getCourses().filter(course => Array.isArray(course.modules) && course.meta?.title);
  const qualification = courses.find(course => course.id === qualificationId);
  const qualifiedLearners = qualification ? learners.filter(learner => [...cloudProfileIds(learner, cloud), learner.id].some(id => qualification.learnerIds?.includes(id))) : [];
  const [accounts, setAccounts] = useState<ClientAccount[]>([]);
  const [documents, setDocuments] = useState<ClientDocument[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Evidence');
  const [start, setStart] = useState('2026-07-17');
  const [end, setEnd] = useState('2027-07-30');
  const file = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [setup, setSetup] = useState<{ invitationsReady: boolean; serviceKeyReady: boolean; portalUrlReady: boolean } | null>(null);
  const [ready, setReady] = useState(false);
  const [clientTenant, setClientTenant] = useState<TenantId>(TENANT_ID);
  useEffect(() => { setAccounts([]); setDocuments([]); setReady(false); setQualificationId(''); setQualificationError(''); if (supabase) void run(refresh); }, [clientTenant]);
  async function refresh() {
    if (!supabase) return;
    const [users, files, assignment] = await Promise.all([
      supabase.from('client_portal_accounts').select('*').eq('tenant_id', clientTenant).order('display_name'),
      supabase.from('client_portal_documents').select('*').eq('tenant_id', clientTenant).order('created_at', { ascending: false }),
      supabase.from('client_portal_qualifications').select('course_id').eq('tenant_id', clientTenant).maybeSingle(),
    ]);
    if (users.error || files.error) throw new Error(portalError(users.error || files.error));
    setQualificationId(assignment.data?.course_id ?? '');
    setQualificationError(assignment.error ? 'Apply the client qualification migration before assigning a qualification.' : '');
    setAccounts(users.data ?? []); setDocuments(files.data ?? []); setReady(true);
    const { data } = await supabase.auth.getSession();
    if (data.session) {
      try {
        const status = await fetch('/api/client-portal-status', { headers: { Authorization: `Bearer ${data.session.access_token}` } });
        if (status.ok) setSetup(await status.json());
      } catch { setSetup(null); }
    }
  }
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(''); setMessage('');
    try { await action(); } catch (failure) { setError(failure instanceof Error ? failure.message : 'The client action failed.'); }
    finally { setBusy(false); }
  }
  async function createClient(event: FormEvent) {
    event.preventDefault();
    await run(async () => {
      const { data } = await supabase!.auth.getSession();
      if (!data.session) throw new Error('Sign in to create client accounts.');
      const response = await fetch('/api/create-client', { method: 'POST', headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ name, email, password, tenantId: clientTenant }) });
      const result = await response.json().catch(() => ({ error: 'The client account service is unavailable.' })); if (!response.ok) throw new Error(result.error || 'Could not create the client account.');
      setMessage('Client account created.'); setName(''); setEmail(''); setPassword(''); await refresh();
    });
  }
  async function saveQualification() {
    if (!qualification) throw new Error('Choose a qualification for this client.');
    const result = await supabase!.from('client_portal_qualifications').upsert({
      tenant_id: clientTenant, source_tenant_id: TENANT_ID, course_id: qualification.id,
      title: qualification.meta.title,
      modules: qualification.modules.map(module => ({ id: module.id, name: module.name, units: module.units.map(unit => ({ us: unit.us })) })),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'tenant_id' });
    if (result.error) throw new Error(portalError(result.error));
    setMessage(`Qualification assigned to ${TENANTS[clientTenant].name}.`);
  }
  async function publishCohort() {
    await run(async () => {
      if (clientTenant !== TENANT_ID) throw new Error('Choose this organisation?s learner cohort before publishing.');
      if (!qualification || !qualifiedLearners.length) throw new Error('No learners are enrolled in the selected qualification.');
      if (start && end && start > end) throw new Error('The programme end date must follow its start date.');
      await saveQualification();
      const cohort = qualifiedLearners.map(learner => {
        const firstRegisterDate = attendanceSignedDates(learner)[0];
        return {
          tenant_id: TENANT_ID, learner_ref: learner.id, name: learner.name, programme: qualification.meta.title,
          progress_refs: [...cloudProfileIds(learner, cloud)],
          start_date: latestIsoDate(start, firstRegisterDate ?? learner.enrolment?.signedDate),
          end_date: end || null, status: 'Enrolled', published_at: new Date().toISOString(),
        };
      });
      const { error } = await supabase!.from('client_portal_learners').upsert(cohort, { onConflict: 'tenant_id,learner_ref' });
      if (error) throw new Error(portalError(error));
      setMessage(`${qualifiedLearners.length} learners published with linked progress profiles and their first qualifying signed register where available.`);
    });
  }
  async function upload(event: FormEvent) {
    event.preventDefault(); const selected = file.current?.files?.[0]; if (!selected) return;
    await run(async () => {
      if (selected.size > 50 * 1024 * 1024) throw new Error('Client files must be 50 MB or smaller.');
      const path = `${clientTenant}/${crypto.randomUUID()}/${selected.name.replace(/[^a-zA-Z0-9.\-_]/g, '_')}`;
      const result = await supabase!.storage.from('client-evidence').upload(path, selected);
      if (result.error) throw new Error('Could not upload the client document. Check the storage setup.');
      const record = await supabase!.from('client_portal_documents').insert({ tenant_id: clientTenant, title: title.trim(), category, filename: selected.name, storage_path: path, file_size: selected.size, published: false });
      if (record.error) { await supabase!.storage.from('client-evidence').remove([path]); throw new Error(portalError(record.error)); }
      setTitle(''); setFileName(''); if (file.current) file.current.value = ''; await refresh(); setMessage('Document uploaded as a draft. Publish it below when ready for the client.');
    });
  }
  return <section className="client-admin-panel" aria-label="Client portal management">
    <p>Choose a client to manage their portal. Clients can view published cohorts and download approved documents.</p>
    {!supabase ? <><ClientOrganisationTiles value={clientTenant} disabled={busy} onChange={setClientTenant} /><p>Enable cloud access to invite clients and publish evidence.</p></> : <>
    <div className="client-management-layout">
      <div className="client-management-overview">
        <ClientOrganisationTiles value={clientTenant} disabled={busy} onChange={setClientTenant} />
    <div className="client-admin-status"><strong>{ready ? 'Portal database connected' : 'Checking portal setup...'}</strong><span>{accounts.length} client accounts / {documents.filter(document => document.published).length} published documents</span><button type="button" className="btn" disabled={busy} onClick={() => void run(refresh)}>Refresh</button></div>
    </div>
    </div>
    <footer className="client-management-footer"><button type="button" className="btn" aria-haspopup="dialog" disabled={busy} onClick={() => openDialog('management')}>Portal management</button></footer>
    {activeDialog && <dialog ref={dialog} className="client-management-dialog" aria-labelledby="client-dialog-title" onCancel={event => { event.preventDefault(); closeDialog(); }} onClose={() => setActiveDialog(null)}>
      <header className="client-dialog-header"><div><small>{TENANTS[clientTenant].name}</small><h2 id="client-dialog-title">{activeDialog === 'management' ? 'Portal management' : activeDialog === 'accounts' ? 'Client accounts' : activeDialog === 'cohort' ? 'Qualification and cohort' : 'Evidence and compliance documents'}</h2></div><button type="button" className="btn" disabled={busy} onClick={closeDialog} aria-label="Close dialog">Close</button></header>
      {activeDialog === 'management' ? <>
      <aside className="client-management-sidebar" aria-label="Client portal actions">
        <h3>Portal management</h3><p>{TENANTS[clientTenant].name}</p>
        <button type="button" className="btn" aria-haspopup="dialog" disabled={busy} onClick={() => openDialog('accounts')}><Icon name="person" size={24} /><span className="client-action-label">Client accounts</span><span className="client-action-count" aria-label={`${accounts.length} accounts`}>{accounts.length}</span></button>
        <button type="button" className="btn" aria-haspopup="dialog" disabled={busy} onClick={() => openDialog('cohort')}><Icon name="people" size={24} /><span className="client-action-label">Qualification and cohort</span></button>
        <button type="button" className="btn" aria-haspopup="dialog" disabled={busy} onClick={() => openDialog('documents')}><Icon name="folder" size={24} /><span className="client-action-label">Evidence and compliance</span><span className="client-action-count" aria-label={`${documents.length} documents`}>{documents.length}</span></button>
      </aside>
      </> : <button type="button" className="btn client-management-back" disabled={busy} onClick={() => openDialog('management')}>Back to portal management</button>}
      <fieldset disabled={busy} className="client-dialog-fields">
    {activeDialog === 'accounts' && <><form onSubmit={createClient}><label>Client name<input value={name} onChange={event => setName(event.target.value)} required maxLength={120} /></label><label>Email<input type="email" value={email} onChange={event => setEmail(event.target.value)} required /></label><label>Temporary password<input type="password" value={password} onChange={event => setPassword(event.target.value)} minLength={12} required /></label><button className="btn client-create-account-action" disabled={busy || !ready || !setup?.serviceKeyReady}>Create client account</button></form>
    {accounts.length > 0 && <ul>{accounts.map(account => <li key={account.user_id}><span>{account.display_name} · {account.email} · {account.enabled ? 'Active' : 'Access disabled'}</span><button className="btn ghost" disabled={busy} onClick={() => void run(async () => { const result = await supabase!.from('client_portal_accounts').update({ enabled: !account.enabled }).eq('user_id', account.user_id).eq('tenant_id', clientTenant); if (result.error) throw new Error(portalError(result.error)); await refresh(); })}>{account.enabled ? 'Disable access' : 'Enable access'}</button>{clientTenant === 'mpact' && <button type="button" className="btn ghost" disabled={busy} onClick={() => void run(async () => {
      const result = await supabase!.from('client_portal_accounts').update({ can_upload_documents: !account.can_upload_documents }).eq('user_id', account.user_id).eq('tenant_id', 'mpact');
      if (result.error) throw new Error(portalError(result.error));
      await refresh();
    })}>{account.can_upload_documents ? 'Remove upload permission' : 'Allow learner uploads'}</button>}</li>)}</ul>}
    </>}
    {activeDialog === 'cohort' && <>
      <div className="client-admin-row"><label>Client qualification<Select ariaLabel="Client qualification" value={qualificationId} placeholder="Choose a qualification" disabled={busy} options={courses.map(course => ({ value: course.id, label: course.meta.title }))} onChange={setQualificationId} /></label><button type="button" className="btn" disabled={busy || !qualification || !!qualificationError} onClick={() => void run(saveQualification)}>Save qualification</button></div>
      {qualificationError && <p role="alert">{qualificationError}</p>}
      <p>The client dashboard uses this qualification's modules and unit standards.</p>
      <div className="client-admin-row"><label>Programme start<input type="date" value={start} onChange={event => setStart(event.target.value)} /></label><label>Programme end<input type="date" value={end} min={start} onChange={event => setEnd(event.target.value)} /></label><button className="btn" disabled={busy || !qualifiedLearners.length || !!qualificationError || clientTenant !== TENANT_ID} onClick={() => void publishCohort()}>Publish cohort ({qualifiedLearners.length} learners)</button></div><p>Start dates use each learner’s first qualifying signed register when available; the enrolment form date is a fallback.</p>
    </>}
    {activeDialog === 'documents' && <><form onSubmit={upload}><label>Document title<input value={title} onChange={event => setTitle(event.target.value)} required maxLength={200} /></label><label>Category<Select disabled={busy} value={category} ariaLabel="Document category" options={CLIENT_CATEGORIES.map(value => ({ value, label: value }))} onChange={setCategory} /></label><label className="client-file-field">File<button type="button" className="btn ghost client-file-picker" onClick={() => file.current?.click()} disabled={busy}>{fileName || 'Select document'}</button><input type="file" ref={file} className="client-dialog-file-input" onChange={event => setFileName(event.target.files?.[0]?.name ?? '')} required /></label><button className="btn primary client-form-action" disabled={busy}>Upload draft</button></form>
    {documents.length > 0 && <ClientDocumentGroups documents={documents} busy={busy} onTogglePublished={document => void run(async () => {
      const result = await supabase!.from('client_portal_documents').update({ published: !document.published }).eq('id', document.id).eq('tenant_id', clientTenant);
      if (result.error) throw new Error(portalError(result.error));
      await refresh();
    })} />}
    </>}
      </fieldset>
      {busy && <p role="status">Working...</p>}{error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
    </dialog>}
  </>}{!activeDialog && busy && <p role="status">Working...</p>}{!activeDialog && error && <p role="alert">{error}</p>}{!activeDialog && message && <p role="status">{message}</p>}</section>;
}
