import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Profile } from '../types';
import { Icon } from '../icons';
import { supabase } from '../lib/supabase';
import { createChatGroup, groupChatError, loadChatGroups, loadGroupMessages, openAdminChatGroup, sendGroupMessage, type ChatGroup, type GroupMessage } from '../lib/chatGroups';
import './chat-groups.css';

export function ChatGroupSidebar({ me, people, course, selectedId, onSelect }: {
  me: Profile; people: Profile[]; course: string; selectedId?: string; onSelect: (group: ChatGroup) => void;
}) {
  const [groups, setGroups] = useState<ChatGroup[]>([]);
  const [admin, setAdmin] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [openingAdmin, setOpeningAdmin] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let alive = true;
    let version = 0;
    setLoading(true); setGroups([]); setAdmin(false);
    const refresh = async () => {
      const request = ++version;
      try {
        const result = await loadChatGroups(course);
        if (alive && request === version) { setGroups(result.groups); setAdmin(result.admin); setError(''); }
      } catch (cause) { if (alive && request === version) { setGroups([]); setAdmin(false); setError(groupChatError(cause)); } }
      finally { if (alive && request === version) setLoading(false); }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 15000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [course, me.id, revision]);

  async function openAdmin() {
    setOpeningAdmin(true); setError('');
    try { const group = await openAdminChatGroup(); setRevision(value => value + 1); onSelect(group); }
    catch (cause) { setError(groupChatError(cause)); }
    finally { setOpeningAdmin(false); }
  }
  return <div className="chat-groups-sidebar">
    <div className="chat-groups-heading"><strong>Groups</strong><button type="button" disabled={loading} onClick={() => setCreating(true)}><Icon name="plus" size={14} />New group</button></div>
    {loading && <p role="status">Loading groups…</p>}
    {error && <div role="alert"><p>{error}</p><button type="button" onClick={() => setRevision(value => value + 1)}>Retry groups</button></div>}
    {!loading && !error && !groups.length && <p>Your group conversations will appear here.</p>}
    <div className="chat-groups-list">{groups.map(group => <button type="button" key={group.id} aria-pressed={selectedId === group.id} onClick={() => onSelect(group)}><Icon name={group.kind === 'admin' ? 'shield' : 'people'} size={18} /><span><strong>{group.name}</strong><small>{group.kind === 'admin' ? 'Administrators only' : 'Private group'}</small></span></button>)}</div>
    {admin && !groups.some(group => group.kind === 'admin') && <button type="button" className="chat-groups-admin" disabled={openingAdmin} onClick={() => void openAdmin()}><Icon name="shield" size={14} />{openingAdmin ? 'Opening…' : 'Create admin group'}</button>}
    {creating && <CreateGroupDialog me={me} people={people} course={course} onClose={() => setCreating(false)} onCreated={group => { setCreating(false); setRevision(value => value + 1); onSelect(group); }} />}
  </div>;
}

function CreateGroupDialog({ me, people, course, onClose, onCreated }: {
  me: Profile; people: Profile[]; course: string; onClose: () => void; onCreated: (group: ChatGroup) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [members, setMembers] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const contacts = [...new Map(people.filter(person => person.id !== me.id && person.cloudUserId && person.cloudUserId !== me.cloudUserId).map(person => [person.cloudUserId!, person])).values()];
  const matches = contacts.filter(person => `${person.name} ${person.role}`.toLowerCase().includes(query.trim().toLowerCase()));
  useEffect(() => { const target = dialog.current; target?.showModal(); return () => { target?.close(); }; }, []);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || !name.trim() || !members.length) return;
    setSaving(true); setError('');
    try { onCreated(await createChatGroup(name, course, members)); }
    catch (cause) { setError(groupChatError(cause)); setSaving(false); }
  }
  return <dialog ref={dialog} className="chat-group-dialog" aria-labelledby="chat-group-create-title" onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}>
    <form onSubmit={submit}>
      <header><h2 id="chat-group-create-title">Create a group</h2><p>Choose contacts who can chat together in this qualification. You are included automatically.</p></header>
      <label>Group name<input autoFocus required maxLength={80} value={name} disabled={saving} onChange={event => setName(event.target.value)} /></label>
      <label>Find members<input type="search" value={query} disabled={saving} onChange={event => setQuery(event.target.value)} placeholder="Search name or role" /></label>
      <p className="chat-group-count" role="status">{members.length} selected · up to 99 other members</p>
      <div className="chat-group-member-picker">{matches.map(person => <label key={person.cloudUserId}><input type="checkbox" checked={members.includes(person.cloudUserId!)} disabled={saving || members.length >= 99 && !members.includes(person.cloudUserId!)} onChange={event => setMembers(current => event.target.checked ? [...current, person.cloudUserId!] : current.filter(id => id !== person.cloudUserId))} /><span><strong>{person.name}</strong><small>{person.role}</small></span></label>)}{!matches.length && <p>{contacts.length ? 'No matching contacts.' : 'No eligible cloud contacts are available for this qualification.'}</p>}</div>
      {error && <p role="alert">{error}</p>}
      <footer><button type="button" disabled={saving} onClick={onClose}>Cancel</button><button type="submit" className="btn primary" disabled={saving || !name.trim() || !members.length}>{saving ? 'Creating…' : 'Create group'}</button></footer>
    </form>
  </dialog>;
}

export function ChatGroupConversation({ group, me, people, onBack }: { group: ChatGroup; me: Profile; people: Profile[]; onBack: () => void }) {
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [authId, setAuthId] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [limit, setLimit] = useState(100);
  const [reload, setReload] = useState(0);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { let alive = true; void supabase?.auth.getUser().then(({ data }) => { if (alive) setAuthId(data.user?.id ?? ''); }); return () => { alive = false; }; }, []);
  useEffect(() => {
    let alive = true; let version = 0;
    const refresh = async () => {
      const request = ++version;
      try { const result = await loadGroupMessages(group.id, limit); if (alive && request === version) { setMessages(result); setError(''); } }
      catch (cause) { if (alive && request === version) { setMessages([]); setError(groupChatError(cause)); } }
      finally { if (alive && request === version) setLoading(false); }
    };
    void refresh(); const timer = window.setInterval(() => void refresh(), 5000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [group.id, limit, reload]);
  const lastId = messages.at(-1)?.id;
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [lastId]);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (sending || !text.trim() || !authId) return;
    setSending(true); setError('');
    try { await sendGroupMessage(group.id, text); setText(''); setReload(value => value + 1); }
    catch (cause) { setError(groupChatError(cause)); }
    finally { setSending(false); }
  }
  return <div className="chat-group-conversation">
    <header><button type="button" aria-label="Back to chats" onClick={onBack}><Icon name="chevronLeft" size={18} /></button><Icon name={group.kind === 'admin' ? 'shield' : 'people'} size={22} /><div><h2>{group.name}</h2><p>{group.kind === 'admin' ? 'Only current administrators of your organisation can read and send messages.' : 'Private conversation for invited members of this qualification.'}</p></div></header>
    {error && <p className="chat-group-error" role="alert">{error}<button type="button" onClick={() => setReload(value => value + 1)}>Retry</button></p>}
    <div className="chat-group-messages" role="log" aria-label={`${group.name} messages`} aria-live="polite" aria-relevant="additions">
      {loading && <p role="status">Loading messages…</p>}
      {messages.length >= limit && <button type="button" className="chat-group-earlier" onClick={() => setLimit(value => value + 100)}>Load earlier messages</button>}
      {!loading && !messages.length && !error && <p className="chat-group-empty">No messages yet. Start the conversation.</p>}
      {messages.map(message => <article key={message.id} className={message.sender_user_id === authId ? 'is-mine' : ''}><strong>{message.sender_user_id === authId ? me.name : people.find(person => person.cloudUserId === message.sender_user_id)?.name ?? message.sender_name}</strong><p>{message.body}</p><time dateTime={message.sent_at}>{new Date(message.sent_at).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })}</time></article>)}<div ref={end} />
    </div>
    <form className="chat-group-compose" onSubmit={submit}><textarea aria-label={`Message ${group.name}`} placeholder="Type a message" maxLength={5000} rows={2} value={text} disabled={sending || !authId} onChange={event => setText(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} /><button type="submit" className="btn primary" disabled={sending || !authId || !text.trim()}><Icon name="chevronRight" size={18} />{sending ? 'Sending…' : 'Send'}</button></form>
  </div>;
}
