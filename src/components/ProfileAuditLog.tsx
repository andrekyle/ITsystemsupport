import { useEffect, useState } from "react";
import type { Profile } from "../types";
import { auditCsv, downloadText, useAudit } from "../lib/audit";
import { initials } from "./Avatar";
import { Icon } from "../icons";
import { Select } from "./Select";
import { loadProfiles } from "../store";
import { fetchCloudDirectory } from "../lib/directory";
import "./profile-audit-log.css";

/** Mount the audit subscription only for the signed-in Super User. */
export function ProfileAuditLog({ profile }: { profile: Profile }) {
  return profile.role === "Super User" ? <AuditEvents profile={profile} /> : null;
}

function ActorPhoto({ name, src }: { name: string; src?: string }) {
  const [failed, setFailed] = useState(false);
  return src && !failed
    ? <img className="profile-audit-photo" src={src} alt="" onError={() => setFailed(true)} />
    : <span className="avatar profile-audit-initials" aria-hidden="true">{initials(name)}</span>;
}

function AuditEvents({ profile }: { profile: Profile }) {
  const events = useAudit();
  const [profiles, setProfiles] = useState(loadProfiles);
  const [cloudProfiles, setCloudProfiles] = useState<Profile[]>([]);
  useEffect(() => {
    let cancelled = false;
    const refresh = () => setProfiles(loadProfiles());
    window.addEventListener("storage", refresh);
    void fetchCloudDirectory().then(directory => {
      if (!cancelled) setCloudProfiles(directory?.profiles ?? []);
    }).catch(() => { /* Saved local photos remain available when offline. */ });
    return () => { cancelled = true; window.removeEventListener("storage", refresh); };
  }, []);
  const actorPhotos = new Map(profiles.map(person => [person.id, person.avatar]));
  for (const person of cloudProfiles) {
    if (person.avatar) actorPhotos.set(person.id, person.avatar);
  }
  actorPhotos.set(profile.id, profile.avatar);
  const actorProfiles = new Map([...profiles, ...cloudProfiles, profile].map(person => [person.id, person]));
  // The account owner confirmed that historical "Andre" events belong to
  // the current Andre Snell profile. Keep the stored audit evidence intact.
  const actorIdentity = (event: typeof events[number]) => {
    const confirmedLegacyActor = profile.name.trim().toLowerCase() === "andre snell" &&
      event.actorRole === "Super User" && ["andre", "andre snell"].includes(event.actorName.trim().toLowerCase());
    const person = confirmedLegacyActor ? profile : actorProfiles.get(event.actorId);
    return { id: person?.id ?? event.actorId, name: person?.name ?? event.actorName };
  };
  const [query, setQuery] = useState("");
  const [action, setAction] = useState("");
  const [actor, setActor] = useState("");
  const [oldestFirst, setOldestFirst] = useState(false);
  const [limit, setLimit] = useState(50);
  const actors = [...new Map(events.map(event => { const person = actorIdentity(event); return [person.id, person.name] as const; })).entries()]
    .sort((a, b) => a[1].localeCompare(b[1]));
  const actions = [...new Set(events.map(event => event.type))].sort();
  const search = query.trim().toLowerCase();
  const filtered = events.filter(event => (!action || event.type === action) && (!actor || actorIdentity(event).id === actor) &&
    (!search || [actorIdentity(event).name, event.actorName, event.actorRole, event.type, event.detail, event.targetName, event.targetId]
      .some(value => value?.toLowerCase().includes(search))))
    .sort((a, b) => (oldestFirst ? 1 : -1) * (Date.parse(a.at) - Date.parse(b.at)));
  const resetLimit = () => setLimit(50);
  const filteredActors = new Set(filtered.map(event => actorIdentity(event).id)).size;

  return <div className="profile-audit-log">
    <header className="profile-audit-heading profile-audit-illustrated-heading">
      <img src="/images/learning-activities/audit-blue.svg" alt="" width="96" height="96" />
      <div><div className="eyebrow">Account settings</div><h2>Audit Log</h2><p>Recorded activity across the platform. Visible only to Super Users.</p></div>
      <button type="button" className="btn ghost" disabled={!filtered.length} onClick={() =>
        downloadText(`audit-log-${new Date().toISOString().slice(0, 10)}.csv`, auditCsv(filtered))}>
        <Icon name="download" size={17} />Export CSV
      </button>
    </header>
    <div className="profile-audit-events">
      <div className="profile-audit-summary"><h3>Events</h3><p role="status">{filtered.length} {filtered.length === 1 ? "event" : "events"} · {filteredActors} {filteredActors === 1 ? "actor" : "actors"}</p></div>
      <div className="profile-audit-filters" role="search" aria-label="Search audit events">
        <label className="profile-audit-search"><Icon name="search" size={18} /><input type="search" aria-label="Search audit events" placeholder="Search actors, actions, resources…" value={query} onChange={event => { setQuery(event.target.value); resetLimit(); }} /></label>
        <div className="profile-audit-filter"><Select ariaLabel="Filter by action" value={action} onChange={value => { setAction(value); resetLimit(); }} options={[{ value: "", label: "All actions" }, ...actions.map(value => ({ value, label: value }))]} /></div>
        <div className="profile-audit-filter"><Select ariaLabel="Filter by actor" value={actor} onChange={value => { setActor(value); resetLimit(); }} options={[{ value: "", label: "All actors" }, ...actors.map(([value, label]) => ({ value, label }))]} /></div>
        <button type="button" className="btn ghost profile-audit-clear" disabled={!query && !action && !actor} onClick={() => { setQuery(""); setAction(""); setActor(""); resetLimit(); }}><Icon name="close" size={16} />Clear filters</button>
      </div>
      {filtered.length ? <>
        <div className="profile-audit-table-scroll" role="region" aria-label="Audit events" tabIndex={0}>
          <table className="profile-audit-table">
            <caption className="sr-only">Recorded platform activity</caption>
            <thead><tr><th scope="col" aria-sort={oldestFirst ? "ascending" : "descending"}><button type="button" onClick={() => setOldestFirst(value => !value)}>Time <span aria-hidden="true">{oldestFirst ? "↑" : "↓"}</span></button></th><th scope="col">Actor</th><th scope="col">Action</th><th scope="col">Resource</th><th scope="col">Details</th></tr></thead>
            <tbody>{filtered.slice(0, limit).map(event => <tr key={event.id}>
              <td><time dateTime={event.at}>{new Date(event.at).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time></td>
              <td><div className="profile-audit-actor"><ActorPhoto key={actorPhotos.get(actorIdentity(event).id) || "initials"} name={actorIdentity(event).name} src={actorPhotos.get(actorIdentity(event).id)} /><span>{actorIdentity(event).name}<small>{event.actorRole}</small></span></div></td>
              <td><code>{event.type}</code></td><td>{event.targetName || event.targetId || "—"}</td><td>{event.detail}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <footer className="profile-audit-footer"><span>Showing {Math.min(limit, filtered.length)} of {filtered.length} events</span>{filtered.length > limit && <button className="btn ghost" type="button" onClick={() => setLimit(value => value + 50)}>Show more</button>}</footer>
      </> : <p className="profile-audit-empty">{events.length ? "No events match your filters." : "No audit events yet. Sign-ins, uploads and account changes will appear here."}</p>}
    </div>
  </div>;
}
