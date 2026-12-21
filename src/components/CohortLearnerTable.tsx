import { useState } from "react";
import { Avatar } from "./Avatar";
import { Icon } from "../icons";
import { profileRoleLabel, type Profile } from "../types";
import "./cohort-learner-table.css";

export interface CohortLearnerRow {
  profile: Profile;
  activity: { label: string; tone: string };
  evidenceCount?: number;
}
type SortColumn = "name" | "lastLogin" | "evidence" | "progress" | "status";

export function CohortLearnerTable({ rows, cohort, evidenceTotal, showEvidence, onOpen, personLabel = "Learner", peopleLabel = "learners", destinationLabel = "portfolio", compactHeader = false }: {
  rows: CohortLearnerRow[];
  cohort: string;
  evidenceTotal: number;
  showEvidence: boolean;
  onOpen: (profileId: string) => void;
  personLabel?: string;
  peopleLabel?: string;
  destinationLabel?: string;
  compactHeader?: boolean;
}) {
  const [sort, setSort] = useState<{column: SortColumn; descending: boolean}>({column:"name", descending:false});
  const [pageSize, setPageSize] = useState(20);
  const [requestedPage, setPage] = useState(0);
  const sorted = [...rows].sort((a, b) => {
    let result = 0;
    if (sort.column === "name") result = a.profile.name.localeCompare(b.profile.name, undefined, {sensitivity:"base", numeric:true});
    else if (sort.column === "lastLogin") result = (Date.parse(a.profile.lastLogin ?? "") || 0) - (Date.parse(b.profile.lastLogin ?? "") || 0);
    else if (sort.column === "status") result = a.activity.label.localeCompare(b.activity.label);
    else result = (a.evidenceCount ?? 0) - (b.evidenceCount ?? 0);
    return (sort.descending ? -result : result) || a.profile.name.localeCompare(b.profile.name);
  });
  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const page = Math.min(requestedPage, pageCount - 1);
  const start = page * pageSize;
  const visibleRows = sorted.slice(start, start + pageSize);
  const columns: {key:SortColumn; label:string}[] = [
    {key:"name", label:personLabel}, {key:"lastLogin", label:"Last sign-in"},
    ...(showEvidence ? [{key:"evidence" as const, label:"Evidence"}, {key:"progress" as const, label:"Portfolio progress"}] : []),
    {key:"status", label:"Status"},
  ];
  function sortBy(column: SortColumn) {
    setSort(previous => ({column, descending:previous.column === column ? !previous.descending : column !== "name" && column !== "status"}));
    setPage(0);
  }
  return <div className={`cohort-table-shell${showEvidence ? "" : " is-people-table"}`}>
    <div className="cohort-table-scroll" role="region" aria-label={`${cohort} ${peopleLabel} table`} tabIndex={0}>
      <table className="cohort-learners-table">
        <caption className="sr-only">{personLabel} directory: {cohort}</caption>
        <thead><tr>{columns.map(column => <th key={column.key} scope="col" aria-sort={sort.column === column.key ? sort.descending ? "descending" : "ascending" : "none"}>
          <button type="button" onClick={() => sortBy(column.key)}>{compactHeader && column.key === "name" ? cohort : column.label}
            {sort.column === column.key ? <Icon name={sort.descending ? "chevronDown" : "chevronUp"} size={13} />
              : <svg width="12" height="16" viewBox="0 0 12 16" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true"><path d="m3 6 3-3 3 3M3 10l3 3 3-3" /></svg>}
          </button>
        </th>)}<th scope="col">{compactHeader ? <button type="button" className="cohort-collapse" aria-label={`Collapse ${cohort}`} onClick={event => {
          const section = event.currentTarget.closest("details");
          if (section) { section.open = false; section.querySelector("summary")?.focus(); }
        }}><span>{rows.length}</span><Icon name="chevronUp" size={14} /></button> : <span className="sr-only">Open {destinationLabel}</span>}</th></tr></thead>
        <tbody>{visibleRows.map(({profile, activity, evidenceCount}) => {
          const completed = evidenceCount ?? 0;
          const percent = evidenceTotal > 0 ? Math.min(100, Math.max(0, Math.round(completed / evidenceTotal * 100))) : 0;
          const timestamp = Date.parse(profile.lastLogin ?? "");
          const lastSignIn = Number.isFinite(timestamp) ? new Date(timestamp) : null;
          return <tr key={profile.id}>
            <td><button type="button" className="cohort-learner-identity" onClick={() => onOpen(profile.id)}>
              <span className="cohort-avatar"><Avatar profile={profile} size={34} /><i className={`cohort-presence ${activity.tone}`} aria-hidden="true" /></span>
              <span><strong>{profile.name}</strong><small>{profileRoleLabel(profile)}</small></span>
            </button></td>
            <td><span className="cohort-cell-main">{lastSignIn ? lastSignIn.toLocaleDateString("en-ZA", {day:"numeric",month:"short",year:"numeric"}) : "No sign-in"}</span>
              <small>{lastSignIn ? lastSignIn.toLocaleTimeString("en-ZA", {hour:"2-digit",minute:"2-digit"}) : "Not recorded"}</small></td>
            {showEvidence && <>
              <td><span className="cohort-cell-main">{completed} / {evidenceTotal}</span><small>POE documents</small></td>
              <td><span className="cohort-cell-main">{percent === 100 ? "Complete" : percent > 0 ? "In progress" : "Not started"}</span>
                <span className="cohort-progress"><progress value={completed} max={Math.max(1, evidenceTotal)} aria-label={`${profile.name} portfolio progress`} /><small>{percent}%</small></span></td>
            </>}
            <td><span className={`cohort-status ${activity.tone}`}><i aria-hidden="true" />{activity.label}</span></td>
            <td><button type="button" className="cohort-open" aria-label={`Open ${profile.name}'s ${destinationLabel}`} onClick={() => onOpen(profile.id)}><Icon name="chevronRight" size={16} /></button></td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    <footer className="cohort-table-footer">
      <label>Rows per page <select aria-label={`${cohort} rows per page`} value={pageSize} onChange={event => {setPageSize(Number(event.target.value)); setPage(0);}}>{[5,10,20,50].map(size => <option key={size}>{size}</option>)}</select></label>
      <span className="cohort-page-range" aria-live="polite">{rows.length ? start + 1 : 0}–{Math.min(start + pageSize, rows.length)} of {rows.length} {peopleLabel}</span>
      <nav aria-label={`${cohort} ${peopleLabel} pages`}>
        <button type="button" aria-label={`Previous page of ${cohort}`} disabled={page === 0} onClick={() => setPage(page - 1)}><Icon name="chevronLeft" size={15} /></button>
        {Array.from({length:pageCount}, (_, index) => index).filter(index => Math.abs(index - page) <= 1).map(index => <button type="button" key={index} aria-label={`Page ${index + 1} of ${cohort}`} aria-current={index === page ? "page" : undefined} onClick={() => setPage(index)}>{index + 1}</button>)}
        <button type="button" aria-label={`Next page of ${cohort}`} disabled={page >= pageCount - 1} onClick={() => setPage(page + 1)}><Icon name="chevronRight" size={15} /></button>
      </nav>
    </footer>
  </div>;
}
