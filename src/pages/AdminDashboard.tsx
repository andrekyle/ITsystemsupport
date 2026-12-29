import { DashboardCockpit } from "../components/DashboardCockpit";
import { DashboardPlot } from "../components/DashboardPlot";
import { Icon } from "../icons";
import { isEnrolledInCourse } from "../lib/courseEnrolment";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Profile, Route } from "../types";
import { isCompanyAdministrator } from '../types';
import { CompanyAdminDashboard } from '../components/CompanyAdminDashboard';
import { loadProfiles } from "../store";
import { TENANT } from "../lib/tenant";
import { cloudEnabled } from "../lib/supabase";
import { dedupeProfiles, fetchCloudLearnerData, mergeProfileWithCloud, remoteOnlyProfiles, type CloudLearnerData } from "../lib/directory";
import { analyse } from "./Analytics";
import "./admin-dashboard.css";

const daysAgo = (date?: string) => date && Number.isFinite(Date.parse(date))
  ? Math.floor((Date.now() - Date.parse(date)) / 86_400_000) : null;
const percent = (value: number) => `${Math.round(value * 100)}%`;
const CLOUD_REFRESH_TIMEOUT_MS = 15_000;

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Cloud data request timed out.")), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function AdminDashboardPage({ profile, navigate }: { profile: Profile; navigate: (route: Route) => void }) {
  const companyAdmin = isCompanyAdministrator(profile);
  const [dashboardView, setDashboardView] = useState("overview");
  const [cloud, setCloud] = useState<CloudLearnerData | null>(null);
  const [loading, setLoading] = useState(cloudEnabled);
  const [error, setError] = useState(false);
  const [updated, setUpdated] = useState<Date | null>(null);
  const [revision, setRevision] = useState(0);
  const refreshId = useRef(0);

  const refresh = useCallback(async () => {
    if (!cloudEnabled) { setUpdated(new Date()); setRevision((n) => n + 1); return; }
    const requestId = ++refreshId.current;
    setLoading(true);
    setError(false);
    try {
      const result = await withTimeout(fetchCloudLearnerData(), CLOUD_REFRESH_TIMEOUT_MS);
      if (requestId !== refreshId.current) return;
      if (!result) throw new Error("Cloud learner data was unavailable.");
      setCloud(result);
      setUpdated(new Date());
      setRevision((n) => n + 1);
    } catch {
      if (requestId === refreshId.current) setError(true);
    } finally {
      if (requestId === refreshId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    return () => { refreshId.current += 1; };
  }, [refresh]);

  const users = useMemo(() => {
    const local = loadProfiles();
    return dedupeProfiles([
      ...local.map((p) => mergeProfileWithCloud(p, cloud)),
      ...remoteOnlyProfiles(local, cloud?.profiles ?? []),
    ]).filter(profile => companyAdmin || isEnrolledInCourse(profile));
  }, [cloud, revision, companyAdmin]);
  const learners = useMemo(() => users.filter((p) => p.role === "Learner" && isEnrolledInCourse(p)).map((p) => analyse(p, cloud)), [users, cloud]);
  const staff = users.length - learners.length;
  const active7 = users.filter((p) => { const d = daysAgo(p.lastLogin); return d !== null && d >= 0 && d < 7; }).length;
  const active30 = users.filter((p) => { const d = daysAgo(p.lastLogin); return d !== null && d >= 0 && d < 30; }).length;
  const never = users.filter((p) => !p.lastLogin).length;
  const atRisk = learners.filter((r) => r.atRisk).length;
  const average = learners.length ? learners.reduce((sum, r) => sum + r.completion, 0) / learners.length : 0;
  const completed = learners.filter((r) => r.completion >= 1).length;
  const quizRows = learners.filter((r) => r.quizAvg !== null);
  const quizAverage = quizRows.length ? quizRows.reduce((sum, r) => sum + (r.quizAvg ?? 0), 0) / quizRows.length : null;
  const attendanceRows = learners.filter((r) => r.attendanceRate !== null);
  const attendanceAverage = attendanceRows.length ? attendanceRows.reduce((sum, r) => sum + (r.attendanceRate ?? 0), 0) / attendanceRows.length : null;

  const roles = ["Learner", "Facilitator", "Assessor", "Moderator", "Admin", "Super User"].map((name) => ({ name, count: users.filter((p) => p.role === name).length }));
  const completion = [
    { name: "0–24%", count: learners.filter((r) => r.completion < .25).length },
    { name: "25–49%", count: learners.filter((r) => r.completion >= .25 && r.completion < .5).length },
    { name: "50–74%", count: learners.filter((r) => r.completion >= .5 && r.completion < .75).length },
    { name: "75–99%", count: learners.filter((r) => r.completion >= .75 && r.completion < 1).length },
    { name: "100%", count: completed },
  ];
  const signups = Array.from({ length: 6 }, (_, i) => {
    const date = new Date();
    date.setDate(1); date.setMonth(date.getMonth() - 5 + i);
    return { name: date.toLocaleDateString(undefined, { month: "short" }), count: users.filter((p) => {
      const created = new Date(p.createdAt);
      return created.getMonth() === date.getMonth() && created.getFullYear() === date.getFullYear();
    }).length };
  });

  const tiles = [
    { label: "Total users", value: users.length, detail: `${learners.length} learners · ${staff} staff`, icon: "people", page: "students" as const },
    { label: "Active in 7 days", value: active7, detail: `${active30} active in 30 days`, icon: "trend", page: "students" as const },
    { label: "Never signed in", value: never, detail: "Based on recorded profile logins", icon: "clock", page: "students" as const },
    { label: "Learners at risk", value: atRisk, detail: "Based on learning and attendance signals", icon: "shield", page: "trackerReport" as const },
    { label: "Average completion", value: percent(average), detail: `${completed} learners at 100%`, icon: "checklist", page: "trackerReport" as const },
    { label: "Average quiz score", value: quizAverage === null ? "—" : percent(quizAverage), detail: `${quizRows.length} learners with quiz results`, icon: "chart", page: "trackerReport" as const },
    { label: "Average attendance", value: attendanceAverage === null ? "—" : percent(attendanceAverage), detail: `${attendanceRows.length} learners with registers`, icon: "calendar", page: "attendance" as const },
    { label: "Evidence items", value: learners.reduce((sum, r) => sum + r.poeDone, 0), detail: "POE items across learners", icon: "folder", page: "trackerReport" as const },
  ];
  function downloadLearnerRegister() {
    const rows = [["Learner", "Role", "Email", "Created", "Last sign-in"], ...learners.map((r) => [r.profile.name, r.profile.role, r.profile.enrolment?.email ?? "", r.profile.createdAt, r.profile.lastLogin ?? ""])];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = "learner-register.csv"; a.click(); URL.revokeObjectURL(url);
  }

  function renderTile(tile: (typeof tiles)[number]) {
    return <button type="button" className="admin-tile" key={tile.label} onClick={() => navigate({ page: tile.page })}>
      <span className="dashboard-metric-icon" aria-hidden="true"><Icon name={tile.icon} size={19} /></span>
      <span className="dashboard-card-arrow" aria-hidden="true"><Icon name="arrowUp" size={16} style={{ transform: "rotate(45deg)" }} /></span>
      <span className="admin-tile-copy"><span className="admin-tile-label">{tile.label}</span><small>{tile.detail}</small></span>
      <strong className="admin-tile-value">{tile.value}</strong>
    </button>;
  }

  if (companyAdmin) return <CompanyAdminDashboard users={users} learners={learners} loading={loading} error={error} updated={updated} onRefresh={() => void refresh()} navigate={navigate} />;
  return <div className="admin-overview dashboard-surface">
    <div className="cockpit-page-heading"><div><span>Company workspace</span><h1>Welcome back, {profile.name.split(" ")[0]}</h1></div><button className="admin-refresh" onClick={()=>void refresh()} disabled={loading}>{loading ? "Refreshing…" : "Refresh data"}</button></div>
    <div className="admin-dashboard-tabs" role="tablist" aria-label="Dashboard sections">
      {[{id:"overview",label:"Overview"},{id:"learning",label:"Learning"},{id:"people",label:"People"}].map((tab, index, tabs) => <button
        key={tab.id} type="button" role="tab" id={`admin-tab-${tab.id}`} aria-controls={`admin-dashboard-${tab.id}`}
        aria-selected={dashboardView === tab.id} tabIndex={dashboardView === tab.id ? 0 : -1}
        onClick={() => setDashboardView(tab.id)} onKeyDown={event => {
          let next = index;
          if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
          else if (event.key === "ArrowLeft") next = (index + tabs.length - 1) % tabs.length;
          else if (event.key === "Home") next = 0;
          else if (event.key === "End") next = tabs.length - 1;
          else return;
          event.preventDefault(); setDashboardView(tabs[next].id);
          document.getElementById(`admin-tab-${tabs[next].id}`)?.focus();
        }}>{tab.label}</button>)}
    </div>
    <p className="admin-data-note" role={error ? "alert" : undefined}>{error ? "Cloud data could not be refreshed. Showing available local or previously loaded data." : cloudEnabled ? `Tenant data · ${updated ? `Updated ${updated.toLocaleTimeString()}` : "Loading cloud data…"}` : "Local data on this device"}</p>
    <div className="dashboard-workspace" hidden={dashboardView !== "overview"} role="tabpanel" id="admin-dashboard-overview" aria-labelledby="admin-tab-overview">
      <DashboardCockpit title={TENANT.name} subtitle={`${learners.length} enrolled learners · Selected qualification`} completion={learners.length ? average*100 : null} loading={loading}
        metrics={[{label:'Attendance',value:attendanceAverage === null ? '—' : percent(attendanceAverage),icon:'clipboard'},{label:'Quiz average',value:quizAverage === null ? '—' : percent(quizAverage),icon:'certificate'},{label:'Enrolled learners',value:learners.length,icon:'people'},{label:'Evidence items',value:learners.reduce((sum,row)=>sum+row.poeDone,0),icon:'folder'}]}
        actions={[{label:'Users',icon:'people',route:{page:'students'}},{label:'Registers',icon:'clipboard',route:{page:'attendance'}},{label:'Reports',icon:'chart',route:{page:'trackerReport'}}]}
        updates={users.filter(person=>person.lastLogin).sort((a,b)=>Date.parse(b.lastLogin!)-Date.parse(a.lastLogin!)).slice(0,6).map(person=>({title:person.name,detail:'Last recorded sign-in',meta:new Date(person.lastLogin!).toLocaleDateString()}))} navigate={navigate}
        chart={<DashboardPlot title="Learner progress" subtitle="Course completion" rows={completion.map(row=>({label:row.name,value:row.count}))} maximum={Math.max(1,...completion.map(row=>row.count))} action="View learning" onAction={()=>setDashboardView('learning')}/>}/>
    </div>
    <div className="cockpit-detail-metrics" hidden={dashboardView !== 'overview'}><span>Total users <strong>{users.length}</strong></span><span>Active in 7 days <strong>{active7}</strong></span><span>Never signed in <strong>{never}</strong></span><span>Need follow-up <strong>{atRisk}</strong></span></div>
    <div className="admin-charts" hidden={dashboardView !== "learning"} role="tabpanel" id="admin-dashboard-learning" aria-labelledby="admin-tab-learning">
      <Chart title="Users by role" subtitle="Current profiles" data={roles} />
      <Chart title="Learner completion" subtitle="Share of the course completed" data={completion} />
      <Chart title="New profiles" subtitle="Profiles created per month · last 6 months" data={signups} columns />
    </div>
    <div className="admin-panels" hidden={dashboardView !== "people"} role="tabpanel" id="admin-dashboard-people" aria-labelledby="admin-tab-people">
      <section className="admin-panel admin-attention-tile">
        <img className="admin-attention-art" src="/images/learning-activities/attention.svg" alt="" width="84" height="84" />
        <div className="admin-attention-content"><div className="admin-panel-head"><div><h2>Needs attention</h2><p>Learners with multiple risk signals</p></div><button type="button" onClick={() => navigate({ page: "trackerReport" })}>View programme tracker →</button></div>
        {learners.filter((r) => r.atRisk).sort((a, b) => a.completion - b.completion).slice(0, 6).map((r) => <button className="admin-user-row" type="button" key={r.profile.id} onClick={() => navigate({ page: "students", studentId: r.profile.id })}><span><strong>{r.profile.name}</strong><small>{r.riskReasons.join(" · ")}</small></span><b>{percent(r.completion)}</b></button>)}
        {!atRisk && <p className="admin-empty">No learners currently meet the at-risk criteria.</p>}
        </div>
      </section>
      <section className="admin-panel"><div className="admin-panel-head"><div><h2>Recent sign-ins</h2><p>Last recorded profile sign-in</p></div><button type="button" onClick={() => navigate({ page: "students" })}>View users →</button></div>
        {users.filter((p) => p.lastLogin).sort((a, b) => Date.parse(b.lastLogin!) - Date.parse(a.lastLogin!)).slice(0, 6).map((p) => <button className="admin-user-row" type="button" key={p.id} onClick={() => navigate({ page: "students", studentId: p.id })}><span><strong>{p.name}</strong><small>{p.role}</small></span><time>{new Date(p.lastLogin!).toLocaleDateString()}</time></button>)}
        {!users.some((p) => p.lastLogin) && <p className="admin-empty">No sign-ins have been recorded yet.</p>}
      </section>
    </div>
    <p className="admin-footnote">Activity uses recorded sign-ins, not live online presence. Metrics cover profiles available to this tenant; cloud figures depend on successful sync.</p>
  </div>;
}

function Chart({ title, subtitle, data, columns = false }: { title: string; subtitle: string; data: { name: string; count: number }[]; columns?: boolean }) {
  const max = Math.max(1, ...data.map((item) => item.count));
  return <section className={`admin-panel admin-chart${columns ? " admin-columns" : ""}`}><h2>{title}</h2><p>{subtitle}</p><div className="admin-bars" role="img" aria-label={`${title}: ${data.map((item) => `${item.name} ${item.count}`).join(", ")}`}>
    {data.map((item) => <div className="admin-bar-row" key={item.name}><span>{item.name}</span><div className="admin-bar-track"><div style={columns ? { height: `${item.count / max * 100}%` } : { width: `${item.count / max * 100}%` }} /></div><strong>{item.count}</strong></div>)}
  </div></section>;
}
