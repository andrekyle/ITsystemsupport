import { useId, useRef, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import type { ClientDocument } from '../lib/clientPortal';
import { Icon } from '../icons';
import { AppDatePicker } from './AppDatePicker';
import './client-register-metadata.css';

export function ClientRegisterMetadata({ document, tenantId, canEdit, onSaved }: {
  document: ClientDocument; tenantId: string; canEdit: boolean; onSaved: (document: ClientDocument) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(document.title);
  const [date, setDate] = useState(document.register_date ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const dateHintId = useId();
  const dateInputId = useId();
  if (document.category !== 'Registers') return null;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !canEdit || saving) return;
    const title = name.trim();
    if (!title) { setError('Enter a register name.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      const result = await supabase.from('client_portal_documents')
        .update({ title, register_date: date || null })
        .eq('tenant_id', tenantId).eq('id', document.id).eq('category', 'Registers').select('*').single();
      if (result.error) throw result.error;
      if (!result.data) throw new Error('This register could not be updated. Refresh and retry.');
      onSaved(result.data); setEditing(false); setNotice('Register details saved.');
      requestAnimationFrame(() => trigger.current?.focus());
    } catch (cause) {
      const message = (cause as { message?: string })?.message || 'Could not save register details. Please retry.';
      setError(/register_date|schema cache|could not find.*column/i.test(message)
        ? 'Apply the register metadata database migration, then retry.' : message);
    } finally { setSaving(false); }
  }
  return <div className="client-register-metadata">
    {document.register_date && <time dateTime={document.register_date}>Register date: {new Date(`${document.register_date}T12:00:00`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' })}</time>}
    {canEdit && !editing && <button type="button" ref={trigger} className="client-register-edit" aria-label={`Edit register ${document.title}`} onClick={() => {
      setName(document.title); setDate(document.register_date ?? ''); setError(''); setNotice(''); setEditing(true);
    }}><Icon name="pencil" size={12} />Edit register</button>}
    {canEdit && editing && <form className="client-register-form" aria-label="Edit register details" onSubmit={save} onKeyDown={event => {
      if (event.key === 'Escape' && !saving) { event.preventDefault(); event.stopPropagation(); setEditing(false); requestAnimationFrame(() => trigger.current?.focus()); }
    }}>
      <label>Register name<input autoFocus type="text" value={name} maxLength={200} required disabled={saving} onChange={event => setName(event.target.value)} /></label>
      <div className="client-register-date-field"><label htmlFor={dateInputId}>Register date</label><AppDatePicker id={dateInputId} describedBy={dateHintId} value={date} disabled={saving} onChange={setDate} /></div>
      <p id={dateHintId} className="client-register-hint">Attendance date is optional. Clear it to remove the saved date.</p>
      {error && <p role="alert">{error}</p>}
      <div><button type="submit" disabled={saving || !name.trim()}>{saving ? 'Saving…' : 'Save details'}</button><button type="button" disabled={saving} onClick={() => { setEditing(false); setError(''); requestAnimationFrame(() => trigger.current?.focus()); }}>Cancel</button></div>
    </form>}
    {notice && <p role="status">{notice}</p>}
  </div>;
}
