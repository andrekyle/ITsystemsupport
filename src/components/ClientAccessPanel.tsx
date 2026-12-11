import { useEffect, useRef, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { TENANT_ID, type TenantId } from '../lib/tenant';
import { latestIsoDate } from '../lib/learnerDates';
import { attendanceSignedDates } from '../lib/gamification';
import { CLIENT_CATEGORIES, portalError, type ClientAccount, type ClientDocument } from '../lib/clientPortal';
import { cloudProfileIds, type CloudLearnerData } from '../lib/directory';
import type { Profile } from '../types';
import { Select } from './Select';
import { ClientDocumentGroups } from './ClientDocumentGroups';
import '../pages/client-portal.css';

export function ClientAccessPanel({ learners, cloud }: { learners: Profile[]; cloud: CloudLearnerData | null }) {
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
  useEffect(() => { setAccounts([]); setDocuments([]); setReady(false); if (supabase) void run(refresh); }, [clientTenant]);
  async function refresh() {
    if (!supabase) return;
    const [users, files] = await Promise.all([
      supabase.from('client_portal_accounts').select('*').eq('tenant_id', clientTenant).order('display_name'),
      supabase.from('client_portal_documents').select('*').eq('tenant_id', clientTenant).order('created_at', { ascending: false }),
    ]);
    if (users.error || files.error) throw new Error(portalError(users.error || files.error));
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
  async function publishCohort() {
    await run(async () => {
      if (clientTenant !== TENANT_ID) throw new Error('Choose this organisation?s learner cohort before publishing.');
      if (!learners.length) throw new Error('No learners are available to publish.');
      if (start && end && start > end) throw new Error('The programme end date must follow its start date.');
      const cohort = learners.map(learner => {
        const firstRegisterDate = attendanceSignedDates(learner)[0];
        return {
          tenant_id: TENANT_ID, learner_ref: learner.id, name: learner.name, programme: 'IT Systems Support',
          progress_refs: [...cloudProfileIds(learner, cloud)],
          start_date: latestIsoDate(start, firstRegisterDate ?? learner.enrolment?.signedDate),
          end_date: end || null, status: 'Enrolled', published_at: new Date().toISOString(),
        };
      });
      const { error } = await supabase!.from('client_portal_learners').upsert(cohort, { onConflict: 'tenant_id,learner_ref' });
      if (error) throw new Error(portalError(error));
      setMessage(`${learners.length} learners published with linked progress profiles and their first qualifying signed register where available.`);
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
  const portalUrl = `${window.location.origin}/clients/${clientTenant}`;
  const mpactUrl = `${window.location.origin}/clients/mpact`;
  const discoveryDemoUrl = `${window.location.origin}/clients/discovery-demo`;
  return <details open className="client-admin-panel">
    <summary className="client-admin-trigger">
      <span className="client-admin-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M3 9h18M8 13h3m-3 3h7" /></svg>
      </span>
      <span className="client-admin-trigger-copy">
        <span className="client-admin-trigger-title">Client portal access and publishing</span>
        <span className="client-admin-trigger-description">Manage client accounts, learner cohorts and shared documents</span>
      </span>
      <svg className="client-admin-chevron" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
    </summary>
    <p>Clients can view published cohort details and download approved documents. They cannot edit learner records.</p><p>Client sign-in: <a href={portalUrl} target="_blank" rel="noopener">{portalUrl}</a></p><p>Mpact sign-in: <a href={mpactUrl} target="_blank" rel="noopener">{mpactUrl}</a></p><label>Client organisation<Select ariaLabel="Client organisation" value={clientTenant} disabled={busy} options={[{ value: TENANT_ID, label: TENANT_ID === "discovery" ? "Discovery" : TENANT_ID === "mpact" ? "Mpact" : "Investec" }, ...(TENANT_ID === "investec" ? [{ value: "mpact", label: "Mpact" }] : [])]} onChange={value => setClientTenant(value as TenantId)} /></label><p>Discovery demo: <a href={discoveryDemoUrl} target="_blank" rel="noopener">{discoveryDemoUrl}</a></p>{!supabase ? <p>Enable cloud access to invite clients and publish evidence.</p> : <>
    <div className="client-admin-status"><strong>{ready ? 'Portal database connected' : 'Checking portal setup...'}</strong><span>{accounts.length} client accounts / {documents.filter(document => document.published).length} published documents</span><button type="button" className="btn" disabled={busy} onClick={() => void run(refresh)}>Refresh</button></div>
    <h3>Client accounts</h3><form onSubmit={createClient}><label>Client name<input value={name} onChange={event => setName(event.target.value)} required maxLength={120} /></label><label>Email<input type="email" value={email} onChange={event => setEmail(event.target.value)} required /></label><label>Temporary password<input type="password" value={password} onChange={event => setPassword(event.target.value)} minLength={12} required /></label><button className="btn" disabled={busy || !ready || !setup?.serviceKeyReady}>Create client account</button></form>
    {accounts.length > 0 && <ul>{accounts.map(account => <li key={account.user_id}><span>{account.display_name} · {account.email} · {account.enabled ? 'Active' : 'Access disabled'}</span><button className="btn ghost" disabled={busy} onClick={() => void run(async () => { const result = await supabase!.from('client_portal_accounts').update({ enabled: !account.enabled }).eq('user_id', account.user_id).eq('tenant_id', clientTenant); if (result.error) throw new Error(portalError(result.error)); await refresh(); })}>{account.enabled ? 'Disable access' : 'Enable access'}</button></li>)}</ul>}
    <h3>Publish learner cohort</h3><div className="client-admin-row"><label>Programme start<input type="date" value={start} onChange={event => setStart(event.target.value)} /></label><label>Programme end<input type="date" value={end} min={start} onChange={event => setEnd(event.target.value)} /></label><button className="btn" disabled={busy || !learners.length || clientTenant !== TENANT_ID} onClick={() => void publishCohort()}>Publish cohort ({learners.length} learners)</button></div><p>Start dates use each learner’s first qualifying signed register when available; the enrolment form date is a fallback.</p>
    <h3>Evidence and compliance documents</h3><form onSubmit={upload}><label>Document title<input value={title} onChange={event => setTitle(event.target.value)} required maxLength={200} /></label><label>Category<Select value={category} ariaLabel="Document category" options={CLIENT_CATEGORIES.map(value => ({ value, label: value }))} onChange={setCategory} /></label><label className="client-file-field">File<button type="button" className="btn ghost client-file-picker" onClick={() => file.current?.click()} disabled={busy}>{fileName || 'Select document'}</button><input type="file" ref={file} hidden onChange={event => setFileName(event.target.files?.[0]?.name ?? '')} required /></label><button className="btn primary client-form-action" disabled={busy}>Upload draft</button></form>
    {documents.length > 0 && <ClientDocumentGroups documents={documents} busy={busy} onTogglePublished={document => void run(async () => {
      const result = await supabase!.from('client_portal_documents').update({ published: !document.published }).eq('id', document.id).eq('tenant_id', clientTenant);
      if (result.error) throw new Error(portalError(result.error));
      await refresh();
    })} />}
  </>}{busy && <p role="status">Working...</p>}{error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}</details>;
}
