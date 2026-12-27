import { LoadingIndicator } from "../components/LoadingIndicator";
import { canSeeProfile, useAssignments } from "../lib/assignments";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "../icons";
import type { Profile, ProgressState, Route } from "../types";
import { isStaff } from "../types";
import { COURSE_META, MODULES, POE_TOTAL, PROGRAMME_MILESTONES } from "../data/course";
import {
  loadChecklistTicks,
  loadPoeDocs,
  loadPoeReviews,
  loadProfiles,
  loadProgress,
  overallStats,
  poeItemCount,
  unitCompletion,
  useOutcomes,
  useSharedSettings,
  type UnitOutcome,
} from "../store";
import { auditCsv, downloadText, useAudit } from "../lib/audit";
import type { AuditEvent } from "../lib/audit";
import { attendanceExpectedCount, attendanceRegisterCount, attendanceSignedCount } from "../lib/gamification";
import { downloadIcs, outlookEventLink, parseSessionDates } from "../lib/integrations";
import type { IcsEvent } from "../lib/integrations";
import { openCertificate, openStatementOfResults } from "../lib/certificates";
import {
  bestChecklist,
  bestPoeDocs,
  bestProgress,
  fetchCloudLearnerData,
  mergeProfileWithCloud,
  remoteOnlyProfiles,
  type CloudLearnerData,
} from "../lib/directory";
import { supabase } from "../lib/supabase";
import { CHECKLIST_TOTAL, checklistIncludedCount } from "./Checklist";
import { Avatar } from "../components/Avatar";
import { Select } from "../components/Select";

/* ---------- deadline model ---------- */

type DeadlineStatus = "done" | "overdue" | "due-soon" | "upcoming" | "open";

interface Deadline {
  name: string;
  detail: string;
  date: Date | null;
  end: Date | null;
  status: DeadlineStatus;
  icon: string;
  us?: string;
}

const DUE_SOON_DAYS = 14;

function statusFor(end: Date | null, complete: boolean): DeadlineStatus {
  if (complete) return "done";
  if (!end) return "open";
  const now = Date.now();
  if (now > end.getTime()) return "overdue";
  if (end.getTime() - now < DUE_SOON_DAYS * 24 * 3600 * 1000) return "due-soon";
  return "upcoming";
}

function buildDeadlines(progress: ProgressState): Deadline[] {
  const out: Deadline[] = [];
  for (const m of MODULES) {
    for (const u of m.units) {
      const sessions = parseSessionDates(u.dates, u.time);
      const first = sessions[0]?.start ?? null;
      const last = sessions.length ? sessions[sessions.length - 1].end : null;
      out.push({
        name: `US ${u.us} — ${u.title}`,
        detail: `${u.dates} · ${u.time} · records due 5 working days after the last session`,
        date: first,
        end: last,
        status: statusFor(last, unitCompletion(progress, u.us) === 1),
        icon: "book",
        us: u.us,
      });
    }
  }
  for (const ms of PROGRAMME_MILESTONES) {
    const sessions = parseSessionDates(ms.dates, ms.time);
    const first = sessions[0]?.start ?? null;
    const last = sessions.length ? sessions[sessions.length - 1].end : null;
    out.push({
      name: ms.name,
      detail: `${ms.dates} · ${ms.time}`,
      date: first,
      end: last,
      status: statusFor(last, false),
      icon: ms.icon,
    });
  }
  return out.sort((a, b) => (a.date?.getTime() ?? 0) - (b.date?.getTime() ?? 0));
}

const STATUS_META: Record<DeadlineStatus, { label: string; cls: string }> = {
  done: { label: "Complete", cls: "ok" },
  overdue: { label: "Overdue", cls: "bad" },
  "due-soon": { label: "Due soon", cls: "warn" },
  upcoming: { label: "Upcoming", cls: "info" },
  open: { label: "Open", cls: "info" },
};

const fmtDate = (d: Date | null) =>
  d ? d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—";

/* ---------- per-learner compliance record ---------- */

interface ComplianceRecord {
  profile: Profile;
  enrolmentSigned: boolean;
  signatureOnFile: boolean;
  checklistDone: number;
  poeDone: number;
  poeCompetent: number;
  poeNyc: number;
  attendanceSigned: number;
  attendanceExpected: number;
  overall: number;
  creditsEarned: number;
  unitsCompleted: number;
  outcomesC: number;
  outcomesNyc: number;
}

function complianceFor(
  p: Profile,
  outcomes: Record<string, Record<string, UnitOutcome>>,
  reviews: Record<string, Record<string, { status?: string }>>,
  /** data from the owning cloud account — used for learners who sign in on their own devices */
  cloud?: CloudLearnerData
): ComplianceRecord {
  // Pull the learner's work from wherever it actually lives — the local seed
  // has empty data while their real progress may sit in their own cloud
  // account under a different profile id.
  const progress = bestProgress(p, cloud);
  const ticks = bestChecklist(p, cloud);
  const docs = bestPoeDocs(p, cloud);
  // Feed POE into overallStats so a learner who uploaded evidence for a unit
  // gets credit for that activity even when they never ticked "Mark complete".
  // Credits come exclusively from assessor-recorded Competent outcomes.
  const s = overallStats(progress, docs, outcomes[p.id] ?? {});
  const myReviews = Object.values(reviews[p.id] ?? {});
  const myOutcomes = Object.values(outcomes[p.id] ?? {});
  return {
    profile: p,
    enrolmentSigned: !!p.enrolment?.signature && !!p.enrolment?.signedDate,
    signatureOnFile: !!p.signatureImage,
    checklistDone: checklistIncludedCount(ticks),
    poeDone: poeItemCount(docs),
    poeCompetent: myReviews.filter((r) => r.status === "competent").length,
    poeNyc: myReviews.filter((r) => r.status === "nyc").length,
    attendanceSigned: attendanceSignedCount(p),
    attendanceExpected: attendanceExpectedCount(p),
    overall: s.overall,
    creditsEarned: s.creditsEarned,
    unitsCompleted: s.unitsCompleted,
    outcomesC: myOutcomes.filter((o) => o.status === "C").length,
    outcomesNyc: myOutcomes.filter((o) => o.status === "NYC").length,
  };
}

function recordCsv(records: ComplianceRecord[]): string {
  const header =
    "Learner,Enrolment signed,Signature on file,Appendix C docs,POE items,POE competent,POE NYC,Attendance,Overall %,Credits,Units completed,Outcomes C,Outcomes NYC";
  const cell = (s: string | number | boolean) => `"${String(s).replace(/"/g, '""')}"`;
  const rows = records.map((r) =>
    [
      cell(r.profile.name),
      cell(r.enrolmentSigned ? "Yes" : "No"),
      cell(r.signatureOnFile ? "Yes" : "No"),
      cell(`${r.checklistDone}/${CHECKLIST_TOTAL}`),
      cell(`${r.poeDone}/${POE_TOTAL}`),
      cell(r.poeCompetent),
      cell(r.poeNyc),
      cell(`${r.attendanceSigned}/${r.attendanceExpected}`),
      cell(Math.round(r.overall * 100)),
      cell(r.creditsEarned),
      cell(r.unitsCompleted),
      cell(r.outcomesC),
      cell(r.outcomesNyc),
    ].join(",")
  );
  return [header, ...rows].join("\r\n");
}

/* ---------- page ---------- */

export function CompliancePage({
  profile,
  progress,
  navigate,
}: {
  profile: Profile;
  progress: ProgressState;
  navigate: (r: Route) => void;
}) {
  const assignments = useAssignments();
  const staff = isStaff(profile.role);
  const { outcomes } = useOutcomes();
  const reviews = loadPoeReviews();
  const [settings] = useSharedSettings();
  const profiles = loadProfiles().filter(p => canSeeProfile(profile, p, assignments));
  const learners = profiles.filter((p) => p.role === "Learner");
  const registers = attendanceRegisterCount();

  // learners who sign in with their own accounts live in the cloud, not in
  // this device's local profile list — staff pull them in for reporting
  const [cloud, setCloud] = useState<CloudLearnerData | null>(null);
  useEffect(() => {
    if (!staff) return;
    let alive = true;
    void fetchCloudLearnerData().then((d) => {
      if (alive && d) setCloud(d);
    });
    return () => {
      alive = false;
    };
  }, [staff]);

  // learners see their own record; staff see every learner (local + cloud)
  const records = useMemo(() => {
    if (!staff) return [complianceFor(profile, outcomes, reviews)];
    const remoteLearners = remoteOnlyProfiles(profiles, cloud?.profiles ?? []).filter(
      (p) => p.role === "Learner" && canSeeProfile(profile, p, assignments)
    );
    // enrich seeded local copies with cloud-only visuals (avatar, lastLogin,
    // signature) so the compliance list looks the same as the People page
    const mergedLearners = learners.map((p) => mergeProfileWithCloud(p, cloud));
    return [
      ...mergedLearners.map((p) => complianceFor(p, outcomes, reviews, cloud ?? undefined)),
      ...remoteLearners.map((p) => complianceFor(p, outcomes, reviews, cloud ?? undefined)),
    ].sort((a, b) =>
      a.profile.name.localeCompare(b.profile.name, undefined, { sensitivity: "base" })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staff, profile.id, outcomes, profiles.length, cloud, JSON.stringify(assignments)]);

  const deadlines = useMemo(() => buildDeadlines(progress), [progress]);
  const overdue = deadlines.filter((d) => d.status === "overdue").length;
  const dueSoon = deadlines.filter((d) => d.status === "due-soon").length;
  const [showAllDeadlines, setShowAllDeadlines] = useState(false);
  const [selectedTab, setSelectedTab] = useState("deadlines");
  const complianceTabs = [
    { id: "deadlines", label: "Deadlines & key dates", icon: "calendar" },
    { id: "records", label: staff ? "Learner records" : "My compliance record", icon: "checklist" },
    ...(profile.role === "Super User" ? [{ id: "audit", label: "Audit trail", icon: "eye" }] : []),
  ];
  const activeTab = complianceTabs.some(item => item.id === selectedTab) ? selectedTab : "deadlines";
  const visibleDeadlines = showAllDeadlines
    ? deadlines
    : deadlines.filter((d) => d.status !== "done").slice(0, 10);

  function exportDeadlinesIcs() {
    const events: IcsEvent[] = [];
    for (const m of MODULES)
      for (const u of m.units)
        for (const s of parseSessionDates(u.dates, u.time))
          events.push({
            title: `US ${u.us} — ${u.title}`,
            start: s.start,
            end: s.end,
            description: `${COURSE_META.title} training session`,
          });
    for (const ms of PROGRAMME_MILESTONES)
      for (const s of parseSessionDates(ms.dates, ms.time))
        events.push({ title: ms.name, start: s.start, end: s.end, description: COURSE_META.title });
    downloadIcs("ITSS-training-calendar", events, "ITSS Learn training calendar");
  }

  return (
    <section className="assessments-page compliance-page">
      <div className="eyebrow">
        <Icon name="shield" size={15} />
        Compliance
      </div>
      <h1 className="page-title">Compliance &amp; certification</h1>
      <p className="page-sub">
        Deadlines, audit records and certification tracking · {COURSE_META.title} · SAQA ID{" "}
        {COURSE_META.saqaId}
      </p>

      <div className="card-grid">
        <div className="card stat-card">
          <span className="ico">
            <Icon name="clock" size={26} />
          </span>
          <div>
            <div className="num">{dueSoon}</div>
            <div className="lbl">Deadlines due in {DUE_SOON_DAYS} days</div>
          </div>
        </div>
        <div className="card stat-card">
          <span className="ico">
            <Icon name="bell" size={26} />
          </span>
          <div>
            <div className="num">{overdue}</div>
            <div className="lbl">Overdue items</div>
          </div>
        </div>
        <div className="card stat-card">
          <span className="ico">
            <Icon name="clipboard" size={26} />
          </span>
          <div>
            <div className="num">{registers}</div>
            <div className="lbl">Attendance registers held</div>
          </div>
        </div>
        {staff && (
          <div className="card stat-card">
            <span className="ico">
              <Icon name="people" size={26} />
            </span>
            <div>
              <div className="num">{learners.length}</div>
              <div className="lbl">Learners tracked</div>
            </div>
          </div>
        )}
      </div>

      <div className="tabs assessment-tabs compliance-tabs" role="tablist" aria-label="Compliance sections">
        {complianceTabs.map((item, index) => (
          <button key={item.id} type="button" role="tab" id={`compliance-tab-${item.id}`}
            aria-controls={`compliance-panel-${item.id}`} aria-selected={activeTab === item.id}
            tabIndex={activeTab === item.id ? 0 : -1}
            className={`tab${activeTab === item.id ? " active" : ""}`}
            onClick={() => setSelectedTab(item.id)}
            onKeyDown={event => {
              let next = index;
              if (event.key === "ArrowRight") next = (index + 1) % complianceTabs.length;
              else if (event.key === "ArrowLeft") next = (index + complianceTabs.length - 1) % complianceTabs.length;
              else if (event.key === "Home") next = 0;
              else if (event.key === "End") next = complianceTabs.length - 1;
              else return;
              event.preventDefault();
              setSelectedTab(complianceTabs[next].id);
              document.getElementById(`compliance-tab-${complianceTabs[next].id}`)?.focus();
            }}>
            <Icon name={item.icon} size={15} /> {item.label}
          </button>
        ))}
      </div>

      <section role="tabpanel" id="compliance-panel-deadlines"
        aria-labelledby="compliance-tab-deadlines" hidden={activeTab !== "deadlines"}>
      <h2 className="section-title">
        <span className="ico">
          <Icon name="calendar" size={20} />
        </span>
        Deadlines &amp; key dates
        <span style={{ flex: 1 }} />
        <button className="btn ghost sm" onClick={exportDeadlinesIcs}>
          <Icon name="download" size={15} /> Calendar (.ics)
        </button>
      </h2>
      <div className="card" style={{ overflowX: "auto" }}>
        <table className="data deadline-table">
          <thead>
            <tr>
              <th>Item</th>
              <th>First session</th>
              <th>Records due</th>
              <th>Status</th>
              <th aria-label="calendar" />
            </tr>
          </thead>
          <tbody>
            {visibleDeadlines.map((d) => (
              <tr key={d.name}>
                <td>
                  {d.us ? (
                    <span className="deadline-item-title">
                      <span>US {d.us}</span>
                      <span className="deadline-item-name">{d.name.replace(/^US\s+\S+\s+[—–-]\s+/, "")}</span>
                    </span>
                  ) : <span className="deadline-item-title plain">{d.name}</span>}
                </td>
                <td>{fmtDate(d.date)}</td>
                <td>{fmtDate(d.end)}</td>
                <td>
                  <span className={`status-chip ${STATUS_META[d.status].cls}`}>
                    {STATUS_META[d.status].label}
                  </span>
                </td>
                <td>
                  {d.date && d.end && (
                    <a
                      className="table-icon-link"
                      href={outlookEventLink({ title: d.name, start: d.date, end: d.end })}
                      target="_blank"
                      rel="noreferrer"
                      data-app-tooltip="Add to Outlook calendar"
                      aria-label={`Add “${d.name}” to Outlook calendar`}
                    >
                      <Icon name="calendar" size={18} />
                    </a>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button className="btn ghost sm" onClick={() => setShowAllDeadlines((s) => !s)}>
          {showAllDeadlines ? "Show open items only" : `Show all ${deadlines.length} items`}
        </button>
      </div>

      </section>

      <section role="tabpanel" id="compliance-panel-records"
        aria-labelledby="compliance-tab-records" hidden={activeTab !== "records"}>
      <h2 className="section-title">
        <span className="ico">
          <Icon name="checklist" size={20} />
        </span>
        {staff ? "Learner compliance records" : "My compliance record"}
        <span style={{ flex: 1 }} />
        {staff && records.length > 0 && (
          <button
            className="btn ghost sm"
            onClick={() =>
              downloadText(
                `compliance-records-${new Date().toISOString().slice(0, 10)}.csv`,
                recordCsv(records)
              )
            }
          >
            <Icon name="download" size={15} /> Export CSV
          </button>
        )}
      </h2>
      <div className="card" style={{ overflowX: "auto" }}>
        {records.length === 0 ? (
          <p className="mini-note">
            {staff && supabase && !cloud ? <LoadingIndicator label="Loading learners from the cloud…" /> : "No learners enrolled yet."}
          </p>
        ) : (
          <table className="data compliance-table">
            <thead>
              <tr>
                <th>Learner</th>
                <th>Enrolment</th>
                <th>Signature</th>
                <th>Appendix C</th>
                <th>POE</th>
                <th>POE reviews</th>
                <th>Attendance</th>
                <th>Completion</th>
                <th>Credits</th>
                <th>Outcomes</th>
                <th>Certification</th>
              </tr>
            </thead>
            <tbody>
              {records.map((r) => {
                const certReady =
                  r.overall >= 1 && r.outcomesNyc === 0 && r.poeNyc === 0;
                return (
                  <tr key={r.profile.id}>
                    <td>
                      {staff ? (
                        <button
                          className="cell-person cell-person-link"
                          data-app-tooltip={`Open ${r.profile.name}'s profile`}
                          onClick={() => navigate({ page: "students", studentId: r.profile.id })}
                        >
                          <Avatar profile={r.profile} size={22} />
                          {r.profile.name}
                        </button>
                      ) : (
                        <span className="cell-person">
                          <Avatar profile={r.profile} size={22} />
                          {r.profile.name}
                        </span>
                      )}
                    </td>
                    <td>
                      <span className={`status-chip ${r.enrolmentSigned ? "ok" : "warn"}`}>
                        {r.enrolmentSigned ? "Signed" : "Incomplete"}
                      </span>
                    </td>
                    <td>
                      <span className={`status-chip ${r.signatureOnFile ? "ok" : "warn"}`}>
                        {r.signatureOnFile ? "On file" : "Missing"}
                      </span>
                    </td>
                    <td>
                      {r.checklistDone}/{CHECKLIST_TOTAL}
                    </td>
                    <td>
                      {r.poeDone}/{POE_TOTAL}
                    </td>
                    <td>
                      <span className="status-chip ok">{r.poeCompetent} C</span>{" "}
                      {r.poeNyc > 0 && <span className="status-chip bad">{r.poeNyc} NYC</span>}
                    </td>
                    <td>
                      {r.attendanceSigned}/{r.attendanceExpected}
                    </td>
                    <td>{Math.round(r.overall * 100)}%</td>
                    <td>
                      {r.creditsEarned}/{COURSE_META.credits}
                    </td>
                    <td>
                      <span className="status-chip ok">{r.outcomesC} C</span>{" "}
                      {r.outcomesNyc > 0 && (
                        <span className="status-chip bad">{r.outcomesNyc} NYC</span>
                      )}
                    </td>
                    <td>
                      <span className="cell-actions">
                        <button
                          className="btn ghost sm"
                          data-app-tooltip="Statement of results (print / PDF)"
                          onClick={() =>
                            openStatementOfResults(
                              r.profile,
                              bestProgress(r.profile, cloud),
                              outcomes
                            )
                          }
                        >
                          <Icon name="document" size={14} /> Results
                        </button>
                        <button
                          className="btn ghost sm"
                          disabled={!certReady && !staff}
                          data-app-tooltip={
                            certReady
                              ? "Certificate of competence (print / PDF)"
                              : staff
                                ? "Certificate of competence (print / PDF) — learner has not yet completed all units"
                                : "Available once every unit is complete with no NYC outcomes"
                          }
                          onClick={() => openCertificate(r.profile, r.creditsEarned)}
                        >
                          <Icon name="certificate" size={14} /> Certificate
                        </button>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="mini-note">
          Enrolment, signature, Appendix C, POE evidence and attendance make up the learner's
          compliance file. Assessment outcomes are recorded by the assessor
          {settings.supportEmail ? ` — queries: ${settings.supportEmail}` : ""}.
        </p>
      </div>

      </section>

      {profile.role === "Super User" && <section role="tabpanel" id="compliance-panel-audit"
        aria-labelledby="compliance-tab-audit" hidden={activeTab !== "audit"}>
        <AuditTrail />
      </section>}
    </section>
  );
}

/* ---------- audit trail (staff only) ---------- */

const AUDIT_TYPE_LABELS: Record<string, string> = {
  "auth.signin": "Sign-in",
  "auth.signout": "Sign-out",
  "account.create": "Account created",
  "account.password": "Password changed",
  "account.role": "Role changed",
  "account.delete": "Account deleted",
  "enrolment.saved": "Enrolment saved",
  "quiz.submit": "Quiz submitted",
  "exercise.submit": "Exercise marked",
  "poe.upload": "POE upload",
  "poe.remove": "POE removed",
  "poe.review": "POE reviewed",
  "outcome.set": "Outcome recorded",
  "attendance.sign": "Attendance signed",
  "announce.post": "Announcement",
  "qa.post": "Q&A activity",
};

function AuditTrail() {
  const events = useAudit();
  const [typeFilter, setTypeFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(50);

  const types = useMemo(() => [...new Set(events.map((e) => e.type))], [events]);
  const filtered = events.filter((e: AuditEvent) => {
    if (typeFilter !== "all" && e.type !== typeFilter) return false;
    if (query) {
      const q = query.toLowerCase();
      return (
        e.actorName.toLowerCase().includes(q) ||
        e.detail.toLowerCase().includes(q) ||
        (e.targetName ?? "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <>
      <h2 className="section-title">
        <span className="ico">
          <Icon name="eye" size={20} />
        </span>
        Audit trail
        <span style={{ flex: 1 }} />
        <button
          className="btn ghost sm"
          disabled={filtered.length === 0}
          onClick={() =>
            downloadText(
              `audit-trail-${new Date().toISOString().slice(0, 10)}.csv`,
              auditCsv(filtered)
            )
          }
        >
          <Icon name="download" size={15} /> Export CSV
        </button>
      </h2>
      <div className="card">
        <div className="audit-filters">
          <Select
            value={typeFilter}
            onChange={setTypeFilter}
            ariaLabel="Filter by event type"
            options={[
              { value: "all", label: `All events (${events.length})` },
              ...types.map((t) => ({ value: t, label: AUDIT_TYPE_LABELS[t] ?? t })),
            ]}
          />
          <input
            placeholder="Search person or detail…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {filtered.length === 0 ? (
          <p className="mini-note">
            No audit events yet — sign-ins, uploads, marks and reviews will appear here.
          </p>
        ) : (
          <table className="data audit-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Who</th>
                <th>Event</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, limit).map((e) => (
                <tr key={e.id}>
                  <td className="nowrap">{new Date(e.at).toLocaleString()}</td>
                  <td>
                    {e.actorName} <span className="mini-note">({e.actorRole})</span>
                  </td>
                  <td>
                    <span className="status-chip info">{AUDIT_TYPE_LABELS[e.type] ?? e.type}</span>
                  </td>
                  <td>
                    {e.detail}
                    {e.targetName ? <span className="mini-note"> → {e.targetName}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {filtered.length > limit && (
          <button className="btn ghost sm" onClick={() => setLimit((l) => l + 100)}>
            Show more ({filtered.length - limit} older events)
          </button>
        )}
      </div>
    </>
  );
}
