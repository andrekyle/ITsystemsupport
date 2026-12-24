import { Icon } from '../icons';
import './client-account-layout.css';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import type { ClientAccount, ClientDocument, ClientLearner } from '../lib/clientPortal';
import { fileToAvatar } from './Avatar';

type AccountTab = 'overview' | 'programmes' | 'documents' | 'settings' | 'support';

function splitName(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return { firstName: parts.shift() || '', lastName: parts.join(' ') };
}

export function ClientAccountPage({ account, learners, documents, onAccountUpdated }: {
  account: ClientAccount;
  learners: ClientLearner[];
  documents: ClientDocument[];
  onAccountUpdated?: (displayName: string) => void;
}) {
  const accountName = splitName(account.display_name);
  const [tab, setTab] = useState<AccountTab>('overview');
  const [firstName, setFirstName] = useState(accountName.firstName);
  const [lastName, setLastName] = useState(accountName.lastName);
  const [phone, setPhone] = useState('');
  const [saveStatus, setSaveStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const attachmentRef = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const [accountImage, setAccountImage] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [photoMessage, setPhotoMessage] = useState('');
  const programmes = [...new Set(learners.map(learner => learner.programme).filter(Boolean))];
  const tabs: Array<{ id: Exclude<AccountTab, 'support'>; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'programmes', label: 'Programme access' },
    { id: 'documents', label: 'Published documents' },
    { id: 'settings', label: 'Account settings' },
  ];

  useEffect(() => {
    let cancelled = false;
    setAccountImage('');
    if (!supabase) return;
    const client = supabase;
    void client.auth.getUser().then(async ({ data }) => {
      const metadata = data.user?.user_metadata;
      if (cancelled || !metadata) return;
      if (typeof metadata.first_name === 'string') setFirstName(metadata.first_name);
      if (typeof metadata.last_name === 'string') setLastName(metadata.last_name);
      if (typeof metadata.phone === 'string') setPhone(metadata.phone);
      const picture = await client.from('account_profile_images').select('image_data').eq('user_id', data.user!.id).maybeSingle();
      if (!cancelled && picture.data?.image_data) setAccountImage(picture.data.image_data);
    });
    return () => { cancelled = true; };
  }, [account.user_id]);

  async function uploadAccountImage(file?: File) {
    if (!file || photoBusy) return;
    setPhotoError(''); setPhotoMessage('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      setPhotoError('Choose a JPG, PNG or WebP image up to 10 MB.'); return;
    }
    setPhotoBusy(true);
    try {
      if (!supabase) throw new Error('Sign in to save your account picture.');
      const image = await fileToAvatar(file, 384);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Sign in to save your account picture.');
      const { error } = await supabase.from('account_profile_images').upsert({ user_id: user.id, image_data: image, updated_at: new Date().toISOString() });
      if (error) throw new Error('Your picture could not be saved. Please try again.');
      setAccountImage(image); setPhotoMessage('Account picture saved.');
    } catch (error) { setPhotoError(error instanceof Error ? error.message : 'Your picture could not be saved.'); }
    finally { setPhotoBusy(false); }
  }

  async function saveSettings(event: FormEvent) {
    event.preventDefault();
    if (!supabase || saving) return;
    const displayName = `${firstName.trim()} ${lastName.trim()}`.trim();
    if (!displayName) return setSaveStatus('Enter your name before saving.');
    setSaving(true); setSaveStatus('');
    const { error } = await supabase.auth.updateUser({ data: { first_name: firstName.trim(), last_name: lastName.trim(), full_name: displayName, phone: phone.trim() } });
    setSaving(false);
    if (error) return setSaveStatus(error.message || 'Your details could not be saved.');
    onAccountUpdated?.(displayName);
    setSaveStatus('Your personal information has been saved.');
  }

  function sendSupport(event: FormEvent) {
    event.preventDefault();
    const attachmentNote = attachmentName ? `\n\nAttachment to add: ${attachmentName}` : '';
    const body = `${message}${attachmentNote}\n\nFrom: ${account.display_name} (${account.email})`;
    window.location.href = `mailto:support@eruditio.co.za?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }

  return <section className="client-account-page" aria-label="My account">
    {tab !== 'support' && <>
      <header className="client-account-identity">
        <button type="button" className="client-account-photo-upload" disabled={photoBusy} aria-busy={photoBusy} aria-label={accountImage ? 'Change account picture' : 'Upload account picture'} title={photoBusy ? 'Saving picture…' : accountImage ? 'Change account picture' : 'Upload account picture'} onClick={() => photoInput.current?.click()}>
          <img className="client-account-heading-art" src={accountImage || '/images/learning-activities/profile-gold.svg'} alt="" width="96" height="96" />
          <span className="client-account-photo-badge" aria-hidden="true"><Icon name={photoBusy ? 'clock' : 'plus'} size={14} /></span>
        </button>
        <input ref={photoInput} hidden type="file" accept="image/jpeg,image/png,image/webp" disabled={photoBusy} aria-label="Upload account picture" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void uploadAccountImage(file); }} />
        <div><span className="client-account-eyebrow">My account</span><h1>{`${firstName} ${lastName}`.trim() || account.display_name}</h1><p>{account.email}</p></div>
      </header>
      {photoError && <p className="client-account-photo-message" role="alert">{photoError}</p>}
      {photoMessage && <p className="client-account-photo-message" role="status">{photoMessage}</p>}
      <div className="client-account-nav-row">
        <nav aria-label="Account sections">{tabs.map(item => <button type="button" key={item.id} className={tab === item.id ? 'active' : ''} aria-current={tab === item.id ? 'page' : undefined} onClick={() => setTab(item.id)}>{item.label}</button>)}</nav>
        <button type="button" className="client-account-support" onClick={() => setTab('support')}><Icon name="chat" />Contact Support Team</button>
      </div>
    </>}
    <div className={`client-account-content${tab === 'support' ? ' client-account-support-page' : ''}`}>
      {tab === 'overview' && <><div className="client-account-section-heading"><h2>Account overview</h2><p>Your organisation’s learners, programme access and shared records.</p></div><div className="client-account-overview-grid"><div><span className="client-account-metric-icon"><Icon name="people" size={20} /></span><span>Learners</span><strong>{learners.length}</strong><small>Published to your organisation</small></div><div><span className="client-account-metric-icon"><Icon name="book" size={20} /></span><span>Programmes</span><strong>{programmes.length}</strong><small>Active programme access</small></div><div><span className="client-account-metric-icon"><Icon name="document" size={20} /></span><span>Documents</span><strong>{documents.length}</strong><small>Published records available</small></div></div></>}
      {tab === 'programmes' && <>
        {!!programmes.length && <header className="client-account-tab-heading"><img src="/images/courses/learning-gold.svg" alt="" width="64" height="64" /><div><span>My account</span><h2>My programme access</h2><p>View the programmes shared with your organisation.</p></div></header>}
        <div className="client-account-list-panel">{programmes.length ? programmes.map(programme => { const count = learners.filter(learner => learner.programme === programme).length; return <article key={programme}><div className="client-account-list-icon"><Icon name="book" /></div><div><strong>{programme}</strong><span>{count} learner{count === 1 ? '' : 's'} · Client reporting access</span></div><span className="client-account-access">Active</span></article>; }) : <div className="client-account-empty client-programme-empty"><header className="client-account-tab-heading"><img src="/images/courses/learning-gold.svg" alt="" width="64" height="64" /><div><span>My programme access</span><h2>No programme access yet</h2><p>Your provider will publish programme access here.</p></div></header></div>}</div>
      </>}
      {tab === 'documents' && <><h2>Published documents</h2><div className="client-account-list-panel">{documents.length ? documents.slice(0, 12).map(document => <article key={document.id}><div className="client-account-list-icon"><Icon name="document" /></div><div><strong>{document.title}</strong><span>{document.category} · {document.filename}</span></div></article>) : <div className="client-account-empty"><strong>No documents published yet</strong></div>}</div></>}
      {tab === 'settings' && <section className="client-personal-settings" aria-labelledby="personal-information-title">
        <header className="client-personal-heading client-account-tab-heading"><img src="/images/learning-activities/profile-gold.svg" alt="" width="64" height="64" /><div><span>Account settings</span><h2 id="personal-information-title">Personal information</h2><p>Manage your name and contact details.</p></div></header>
        <form className="client-account-settings" onSubmit={saveSettings} onChange={() => setSaveStatus('')} aria-busy={saving}>
          <div className="client-personal-fields">
            <label><span>First name <small>(required)</small></span><input name="given-name" autoComplete="given-name" value={firstName} onChange={event => setFirstName(event.target.value)} required /></label>
            <label><span>Last name</span><input name="family-name" autoComplete="family-name" value={lastName} onChange={event => setLastName(event.target.value)} /></label>
            <label className="client-personal-phone"><span>Phone number <small>(optional)</small></span><input name="tel" type="tel" value={phone} onChange={event => setPhone(event.target.value)} autoComplete="tel" aria-describedby="personal-phone-help" /><small id="personal-phone-help">Include your country code, e.g. +27.</small></label>
          </div>
          <div className="client-account-save-row"><p role="status" aria-live="polite">{saveStatus}</p><button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button></div>
        </form>
      </section>}
      {tab === 'support' && <>
        <header className="client-account-support-title">
          <div className="client-support-heading-copy"><img src="/images/courses/it-support.svg" alt="" width="56" height="56" /><div><span className="client-account-eyebrow">We're here to help</span><h2>Contact support team</h2><p>Tell us what you need a hand with.</p></div></div>
          <button type="button" onClick={() => setTab('overview')}>Back to profile</button>
        </header>
        <form className="client-support-form" onSubmit={sendSupport}>
          <label className="client-support-field"><span>Subject</span><input name="subject" placeholder="What can we help you with?" value={subject} onChange={event => setSubject(event.target.value)} required /></label>
          <label className="client-support-field"><span>Message</span><textarea name="message" placeholder="Describe your question or issue..." value={message} onChange={event => setMessage(event.target.value)} required /></label>
          <div className="client-support-actions">
            <div className="client-support-attachment">
              <input ref={attachmentRef} type="file" hidden aria-label="Choose a support attachment" onChange={event => setAttachmentName(event.target.files?.[0]?.name || '')} />
              <button type="button" className="client-attach-button" title={attachmentName || 'Attach file'} onClick={() => attachmentRef.current?.click()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21 11-8.5 8.5a6 6 0 0 1-8.5-8.5l9-9a4 4 0 0 1 5.7 5.7l-9 9a2 2 0 0 1-2.8-2.8l8.5-8.5" /></svg><span>{attachmentName || 'Attach file'}</span></button>
              <small aria-live="polite">{attachmentName ? 'Add this file in your email app before sending.' : 'Your email app will open to send your message.'}</small>
            </div>
            <button type="submit" className="client-support-send">Send message<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg></button>
          </div>
        </form>
      </>}

    </div>
  </section>;
}
