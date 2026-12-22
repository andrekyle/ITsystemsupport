import { useEffect, useRef, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { HONOR_BRAND, TENANTS, TENANT_ID, type TenantId } from '../lib/tenant';
import { latestIsoDate } from '../lib/learnerDates';
import { attendanceSignedDates } from '../lib/gamification';
import { CLIENT_CATEGORIES, portalError, type ClientAccount, type ClientDocument } from '../lib/clientPortal';
import { cloudProfileIds, type CloudLearnerData } from '../lib/directory';
import type { Profile } from '../types';
import { Select } from './Select';
import { Icon } from '../icons';
import { getCourses } from '../data/courses';
import { ClientDocumentGroups } from './ClientDocumentGroups';
import { ClientOrganisationTiles, type ClientTileStats } from './ClientOrganisationTiles';
import '../pages/client-portal.css';
import './client-access-compact.css';

export function ClientAccessPanel({ learners, cloud }: { learners: Profile[]; cloud: CloudLearnerData | null }) {
  const [activeDialog, setActiveDialog] = useState<'management' | 'accounts' | 'cohort' | 'documents' | null>(null);
  const [managementSearch, setManagementSearch] = useState('');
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
    setError(''); setMessage(''); setFileName(''); setManagementSearch(''); setActiveDialog(section);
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
  const [selectedPortal, setSelectedPortal] = useState<string>(TENANT_ID);
  const [tileStats, setTileStats] = useState<Partial<Record<TenantId, ClientTileStats>>>({});
  const statsRevision = useRef(0);
  useEffect(() => () => { statsRevision.current++; }, []);
  async function refreshTileStats() {
    if (!supabase) return;
    const revision = ++statsRevision.current;
    const tenants = [...new Set<TenantId>([TENANT_ID, 'mpact', 'discovery'])].filter(id => id === TENANT_ID || TENANT_ID === 'investec');
    setTileStats(Object.fromEntries(tenants.map(id => [id, { learners: null, accounts: null, documents: null, loading: true }])));
    const results = await Promise.all(tenants.map(async id => {
      const counts = await Promise.allSettled([
        supabase!.from('client_portal_learners').select('*', { count: 'exact', head: true }).eq('tenant_id', id),
        supabase!.from('client_portal_accounts').select('*', { count: 'exact', head: true }).eq('tenant_id', id),
        supabase!.from('client_portal_documents').select('*', { count: 'exact', head: true }).eq('tenant_id', id).eq('published', true),
      ]);
      const [learners, accounts, documents] = counts.map(result => result.status === 'fulfilled' && !result.value.error ? result.value.count : null);
      return [id, { learners, accounts, documents }] as const;
    }));
    if (revision === statsRevision.current) setTileStats(Object.fromEntries(results));
  }
  const selectedBrand = selectedPortal === 'honor' ? HONOR_BRAND : TENANTS[clientTenant];
  function selectClient(id: TenantId, portal: string) { setClientTenant(id); setSelectedPortal(portal); }
  useEffect(() => { setAccounts([]); setDocuments([]); setReady(false); setQualificationId(''); setQualificationError(''); if (supabase) void run(refresh); }, [clientTenant]);
  async function refresh() {
    if (!supabase) return;
    const [users, files, assignment] = await Promise.all([
      supabase.from('client_portal_accounts').select('*').eq('tenant_id', clientTenant).order('display_name'),
      supabase.from('client_portal_documents').select('*').eq('tenant_id', clientTenant).order('created_at', { ascending: false }),
      supabase.from('client_portal_qualifications').select('course_id').eq('tenant_id', clientTenant).maybeSingle(),
      refreshTileStats(),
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
      await refreshTileStats();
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
      const record = await supabase!.from('client_portal_documents').insert({ tenant_id: clientTenant, title: title.trim(), category, filename: selected.name, storage_path: path, file_size: selected.size, published: true });
      if (record.error) { await supabase!.storage.from('client-evidence').remove([path]); throw new Error(portalError(record.error)); }
      setTitle(''); setFileName(''); if (file.current) file.current.value = ''; await refresh(); setMessage('Document uploaded and shared with this portal.');
    });
  }
  const portalActions = [
    { id: 'accounts', icon: 'person', title: 'Client accounts', description: 'Invite clients and manage portal access.', count: accounts.length },
    { id: 'cohort', icon: 'people', title: 'Qualification and cohort', description: 'Assign qualifications and publish learners.' },
    { id: 'documents', icon: 'folder', title: 'Evidence and compliance', description: 'Upload and manage portal documents.', count: documents.length },
  ] as const;
  const filteredPortalActions = portalActions.filter(action => `${action.title} ${action.description}`.toLowerCase().includes(managementSearch.trim().toLowerCase()));
  return <section className="client-admin-panel" aria-label="Client portal management">
    <header className="client-selector-heading"><img src="/images/learning-activities/client-portals.svg" alt="" width="80" height="80" /><div><div className="eyebrow">Client management</div><h2>Client portals</h2><p>Select a client to manage access, publish cohorts and share documents.</p></div></header>
      {!supabase ? <><ClientOrganisationTiles value={clientTenant} selectedPortal={selectedPortal} disabled={busy} onChange={selectClient} /><p>Enable cloud access to invite clients and publish evidence.</p></> : <>
    <div className="client-management-layout">
      <div className="client-management-overview">
          <ClientOrganisationTiles value={clientTenant} selectedPortal={selectedPortal} disabled={busy} onChange={selectClient} statistics={tileStats} />
    </div>
    </div>
    <footer className="client-management-footer client-selector-footer" data-brand={selectedPortal}>
      <img className="client-selector-summary-art" src={`/images/learning-activities/client-portals-${['investec', 'discovery', 'mpact', 'honor'].includes(selectedPortal) ? selectedPortal : 'investec'}.svg`} alt="" width="48" height="48" />
      <div className="client-selector-context"><strong>{selectedBrand.name}</strong><span className={`client-selector-connection${ready ? ' is-connected' : ''}`} role="status"><Icon name={ready ? 'checkCircle' : 'clock'} size={15} />{ready ? 'Portal connected' : 'Checking connection…'}</span></div>
      <div className="client-selector-counts"><span><Icon name="people" size={16} /><strong>{accounts.length}</strong> client accounts</span><span><Icon name="document" size={16} /><strong>{documents.filter(document => document.published).length}</strong> published documents</span></div>
      <div className="client-selector-footer-actions"><button type="button" className="btn ghost" disabled={busy} aria-label="Refresh client portal" onClick={() => void run(refresh)}><Icon name="refresh" />Refresh</button><button type="button" className="btn" aria-haspopup="dialog" disabled={busy} onClick={() => openDialog('management')}><Icon name="settings" />Manage portal</button></div>
    </footer>
    {activeDialog && <dialog ref={dialog} className="client-management-dialog" aria-labelledby="client-dialog-title" onCancel={event => { event.preventDefault(); closeDialog(); }} onClose={() => setActiveDialog(null)}>
      <header className="client-dialog-header"><div><small>{selectedBrand.name}</small><h2 id="client-dialog-title">{activeDialog === 'management' ? 'Portal management' : activeDialog === 'accounts' ? 'Client accounts' : activeDialog === 'cohort' ? 'Qualification and cohort' : 'Evidence and compliance documents'}</h2></div><button type="button" className="btn client-dialog-close" disabled={busy} onClick={closeDialog} aria-label="Close dialog"><Icon name="close" size={20} /></button></header>
      <div className="client-dialog-body">
      {activeDialog === 'management' ? <>
        <label className="client-management-search">
          <Icon name="search" size={17} />
          <input type="search" aria-label="Search portal tools" placeholder="Search portal tools" value={managementSearch} onChange={event => setManagementSearch(event.target.value)} />
        </label>
        <h3 className="client-management-section-title">Manage portal</h3>
        <nav className="client-management-sidebar" aria-label="Client portal actions">
          {filteredPortalActions.map(action =>
            <button key={action.id} type="button" className="btn" disabled={busy} onClick={() => openDialog(action.id)}>
              <span className="client-action-icon"><Icon name={action.icon} size={18} /></span>
              <span className="client-action-copy">
                <span className="client-action-label">{action.title}{'count' in action && <span className="client-action-count">{action.count}</span>}</span>
                <span className="client-action-description">{action.description}</span>
              </span>
            </button>
          )}
        </nav>
        {filteredPortalActions.length === 0 && <p className="client-management-empty" role="status">No matching tools. Try accounts, cohort, or documents.</p>}
      </> : <button type="button" className="btn client-management-back" disabled={busy} onClick={() => openDialog('management')}><span aria-hidden="true">&#8592;</span> Portal management</button>}
      <fieldset disabled={busy} className="client-dialog-fields">
    {activeDialog === 'accounts' && <>
      <div className="client-account-intro">
        <span className="client-account-intro-icon"><Icon name="person" size={20} /></span>
        <div><h3>New client account</h3><p>Give a client access to the {TENANTS[clientTenant].name} portal.</p></div>
      </div>
      <form className="client-account-form" onSubmit={createClient}>
        <label>Client name<input name="client-name" autoComplete="name" placeholder="Enter client name" value={name} onChange={event => setName(event.target.value)} required maxLength={120} /></label>
        <label>Email address<input name="client-email" autoComplete="off" type="email" placeholder="name@company.com" value={email} onChange={event => setEmail(event.target.value)} required /></label>
        <label>Temporary password<input name="client-password" autoComplete="new-password" type="password" placeholder="Create a temporary password" aria-describedby="client-password-hint" value={password} onChange={event => setPassword(event.target.value)} minLength={12} required /><small id="client-password-hint">Use at least 12 characters.</small></label>
        <button className="btn client-create-account-action" disabled={busy || !ready || !setup?.serviceKeyReady}>{busy ? 'Creating account...' : 'Create client account'}</button>
      </form>
    {accounts.length > 0 && <ul>{accounts.map(account => <li key={account.user_id}><span>{account.display_name} · {account.email} · {account.enabled ? 'Active' : 'Access disabled'}</span><button className="btn ghost" disabled={busy} onClick={() => void run(async () => { const result = await supabase!.from('client_portal_accounts').update({ enabled: !account.enabled }).eq('user_id', account.user_id).eq('tenant_id', clientTenant); if (result.error) throw new Error(portalError(result.error)); await refresh(); })}>{account.enabled ? 'Disable access' : 'Enable access'}</button>{clientTenant === 'mpact' && <button type="button" className="btn ghost" disabled={busy} onClick={() => void run(async () => {
      const result = await supabase!.from('client_portal_accounts').update({ can_upload_documents: !account.can_upload_documents }).eq('user_id', account.user_id).eq('tenant_id', 'mpact');
      if (result.error) throw new Error(portalError(result.error));
      await refresh();
    })}>{account.can_upload_documents ? 'Remove upload permission' : 'Allow learner uploads'}</button>}</li>)}</ul>}
    </>}
    {activeDialog === 'cohort' && <div className="client-cohort-editor">
      <section className="client-cohort-section" aria-labelledby="client-qualification-heading">
        <header><span className="client-cohort-step">01</span><div><h3 id="client-qualification-heading">Qualification</h3><p>Choose the modules and unit standards shown in the client portal.</p></div></header>
        <div className="client-admin-row">
          <label>Client qualification<Select ariaLabel="Client qualification" value={qualificationId} placeholder="Choose a qualification" disabled={busy} options={courses.map(course => ({ value: course.id, label: course.meta.title }))} onChange={setQualificationId} /></label>
          <button type="button" className="btn client-cohort-save" disabled={busy || !qualification || !!qualificationError} onClick={() => void run(saveQualification)}>Save qualification</button>
        </div>
        {qualificationError && <p role="alert">{qualificationError}</p>}
      </section>
      <section className="client-cohort-section" aria-labelledby="client-programme-heading">
        <header><span className="client-cohort-step">02</span><div><h3 id="client-programme-heading">Programme dates</h3><p>Set the programme period before publishing the cohort.</p></div></header>
        <div className="client-admin-row">
          <div className="client-cohort-dates">
            <label>Start date<input aria-label="Programme start" type="date" value={start} onChange={event => setStart(event.target.value)} /></label>
            <label>End date<input aria-label="Programme end" type="date" value={end} min={start} onChange={event => setEnd(event.target.value)} /></label>
          </div>
          <div className="client-cohort-summary"><Icon name="people" size={18} /><span>Cohort learners</span><strong>{qualifiedLearners.length}</strong></div>
          <p className="client-cohort-note">Learner start dates use their first qualifying signed register, or their enrolment date when no register is available.</p>
          <button type="button" className="btn" disabled={busy || !qualifiedLearners.length || !!qualificationError || clientTenant !== TENANT_ID} onClick={() => void publishCohort()}>Publish cohort</button>
        </div>
      </section>
    </div>}
    {activeDialog === 'documents' && <><form onSubmit={upload}><label>Document title<input value={title} onChange={event => setTitle(event.target.value)} required maxLength={200} /></label><label>Category<Select disabled={busy} value={category} ariaLabel="Document category" options={CLIENT_CATEGORIES.map(value => ({ value, label: value }))} onChange={setCategory} /></label><label className="client-file-field">File<button type="button" className="btn ghost client-file-picker" onClick={() => file.current?.click()} disabled={busy}>{fileName || 'Select document'}</button><input type="file" ref={file} className="client-dialog-file-input" onChange={event => setFileName(event.target.files?.[0]?.name ?? '')} required /></label><button className="btn primary client-form-action" disabled={busy}>Upload document</button></form>
    {documents.length > 0 && <ClientDocumentGroups documents={documents} busy={busy} />}
    </>}
      </fieldset>
      {busy && <p role="status">Working...</p>}{error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
      </div>
      {activeDialog === 'management' && <footer className="client-dialog-footer"><a href={`/clients/${clientTenant}`} target="_blank" rel="noopener noreferrer"><Icon name="folder" size={17} />Open client portal<span aria-hidden="true">?</span></a><span>{TENANTS[clientTenant].name}</span></footer>}
    </dialog>}
  </>}{!activeDialog && busy && <p role="status">Working...</p>}{!activeDialog && error && <p role="alert">{error}</p>}{!activeDialog && message && <p role="status">{message}</p>}</section>;
}
