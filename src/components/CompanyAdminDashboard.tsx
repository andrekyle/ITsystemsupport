import type { Profile, Route } from '../types';
import type { LearnerRow } from '../pages/Analytics';
import { activeCourseId, getCourses, setActiveCourse } from '../data/courses';
import { Select } from './Select';
import { Icon } from '../icons';
import { TENANT } from '../lib/tenant';
import './company-admin-dashboard.css';

export function CompanyAdminDashboard({ users, learners, loading, error, updated, onRefresh, navigate }: {
  users: Profile[]; learners: LearnerRow[]; loading: boolean; error: boolean; updated: Date | null;
  onRefresh: () => void; navigate: (route: Route) => void;
}) {
  const allLearners = users.filter(person => person.role === 'Learner');
  const cohorts = [...new Set(allLearners.map(person => person.cohortId?.trim() || 'Unassigned'))].sort((a,b) => a.localeCompare(b));
  const average = learners.length ? Math.round(learners.reduce((sum,row) => sum + row.completion, 0) / learners.length * 100) : null;
  const atRisk = learners.filter(row => row.atRisk).length;
  const tools = [
    { page: 'students', icon: 'people', title: 'Users and cohorts', detail: 'Enrolments, account access and staff assignments' },
    { page: 'progress', icon: 'trend', title: 'Cohort progress', detail: 'Learner activity and qualification progress' },
    { page: 'attendance', icon: 'clipboard', title: 'Attendance registers', detail: 'Review and manage recorded attendance' },
    { page: 'calendar', icon: 'calendar', title: 'Training calendar', detail: 'Programme dates and scheduled events' },
    { page: 'evidenceRegister', icon: 'briefcase', title: 'Client portal', detail: 'Client accounts, publications and shared evidence' },
    { page: 'trackerReport', icon: 'clock', title: 'Programme tracker', detail: 'Delivery records and follow-up reporting' },
    { page: 'reports', icon: 'chart', title: 'Reports assistant', detail: 'Prepare reports from available programme records' },
    { page: 'chat', icon: 'chat', title: 'Company chat', detail: 'Contact users and open the admin group' },
  ] as const;
  return <div className="company-admin-dashboard">
    <header className="company-admin-heading"><div><span>Company administration · {TENANT.name}</span><h1>Cohort overview</h1><p>Company-wide oversight without facilitation, assessment or moderation duties.</p></div><button type="button" disabled={loading} onClick={onRefresh}>{loading ? 'Refreshing…' : 'Refresh data'}</button></header>
    <div className="company-admin-qualification"><label htmlFor="company-admin-qualification">Progress qualification</label><Select id="company-admin-qualification" ariaLabel="Progress qualification" fitViewport value={activeCourseId()} options={getCourses().map(course => ({value: course.id, label: course.label}))} onChange={id => setActiveCourse(id, 'dashboard')} /></div>
    <p className="company-admin-data-note" role={error ? 'alert' : 'status'}>{error ? 'Cloud data could not be refreshed. Showing previously loaded or local records; totals may be incomplete.' : updated ? `Available company records · updated ${updated.toLocaleTimeString()}` : 'Loading available company records…'} All cohorts are listed; progress and attendance below relate to the selected qualification.</p>
    <div className="company-admin-metrics">{[
      ['Company cohorts', cohorts.length], ['Company learners', allLearners.length], ['Qualification completion', average === null ? '—' : `${average}%`], ['Learners needing follow-up', atRisk],
    ].map(([label,value], index) => <div key={label}><span className="company-admin-metric-orb" aria-hidden="true"><Icon name={['people','person','trend','bell'][index]} size={24}/></span><span>{label}</span><strong>{value}</strong></div>)}</div>
    <section className="company-admin-cohorts" aria-labelledby="company-cohorts-heading"><header><div><h2 id="company-cohorts-heading">All cohorts</h2><p>Current records across your company, including cohorts outside the selected qualification.</p></div><button type="button" onClick={() => navigate({page:'progress'})}>Open cohort progress</button></header>
      {cohorts.length ? <div className="company-admin-table-wrap"><table><thead><tr><th scope="col">Cohort</th><th scope="col">Company learners</th><th scope="col">In qualification</th><th scope="col">Completion</th><th scope="col">Attendance</th><th scope="col">Follow-up</th></tr></thead><tbody>{cohorts.map(cohort => {
        const belongs = (person: Profile) => (person.cohortId?.trim() || 'Unassigned') === cohort;
        const rows = learners.filter(row => belongs(row.profile));
        const attendance = rows.filter(row => row.attendanceRate !== null);
        const completion = rows.length ? Math.round(rows.reduce((sum,row) => sum + row.completion, 0) / rows.length * 100) : null;
        return <tr key={cohort}><th scope="row">{cohort}</th><td>{allLearners.filter(belongs).length}</td><td>{rows.length}</td><td>{completion === null ? '—' : `${completion}%`}</td><td>{attendance.length ? `${Math.round(attendance.reduce((sum,row) => sum + row.attendanceRate!, 0) / attendance.length * 100)}%` : 'Not recorded'}</td><td>{rows.length ? rows.filter(row => row.atRisk).length : '—'}</td></tr>;
      })}</tbody></table></div> : <p className="company-admin-empty">No learner cohorts are available yet. Open Users and cohorts to manage enrolments.</p>}
    </section>
    <section aria-labelledby="company-admin-tools-heading"><h2 id="company-admin-tools-heading">Administration tools</h2><div className="company-admin-tools">{tools.map(tool => <button type="button" key={tool.page} onClick={() => navigate({page:tool.page})}><span className="company-admin-tool-orb" aria-hidden="true"><Icon name={tool.icon} size={26}/></span><span><strong>{tool.title}</strong><small>{tool.detail}</small></span><Icon name="chevronRight" size={15}/></button>)}</div></section>
  </div>;
}
