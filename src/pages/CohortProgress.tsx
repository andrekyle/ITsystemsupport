import { LoadingIndicator } from "../components/LoadingIndicator";
import { useEffect, useState } from 'react';
import type { Profile, Route } from '../types';
import { isAdminRole, isAssessmentRole } from '../types';
import { Icon } from '../icons';
import { Ring } from '../components/Ring';
import { Select } from '../components/Select';
import { COURSE_META, MODULES, TOTAL_UNITS } from '../data/course';
import { activeCourseId, getCourses, setActiveCourse } from '../data/courses';
import { canSeeCourse, useAssignments } from '../lib/assignments';
import { fetchCloudLearnerData, type CloudLearnerData } from '../lib/directory';
import { cloudEnabled } from '../lib/supabase';
import { loadProfiles, useOutcomes } from '../store';
import { aggregateCohortProgress, cohortProgressRecords } from '../lib/cohortProgress';
import './cohort-progress.css';

const percentage = (value: number) => `${Math.round(value * 100)}%`;
const shortUnitTitles: Record<string, string> = {
  '114055': 'IT ethics and professionalism in South Africa',
  '114050': 'Business principles and the role of IT',
  '114051': 'Technical practitioner meetings',
  '114059': 'Work estimation and late delivery',
};

export function CohortProgressPage({ profile, navigate }: { profile: Profile; navigate: (route: Route) => void }) {
  const assignments = useAssignments();
  const { outcomes } = useOutcomes();
  const [cloud, setCloud] = useState<CloudLearnerData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(cloudEnabled);
  const [refresh, setRefresh] = useState(0);
  const [, redraw] = useState(0);
  const [cohort, setCohort] = useState('all');
  const [moduleId, setModuleId] = useState(MODULES[0]?.id ?? '');
  useEffect(() => {
    let disposed = false;
    let pending = false;
    const load = async () => {
      if (pending) return;
      pending = true;
      setLoading(cloudEnabled);
      try {
        if (cloudEnabled) {
          const data = await fetchCloudLearnerData();
          if (!data) throw new Error('Learner records could not be loaded.');
          if (!disposed) setCloud(data);
        }
        if (!disposed) setError('');
      } catch {
        if (!disposed) setError('Could not refresh learner progress. Please retry.');
      } finally {
        pending = false;
        if (!disposed) { setLoading(false); redraw(value => value + 1); }
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 30_000);
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => { disposed = true; clearInterval(timer); window.removeEventListener('focus', onFocus); };
  }, [profile.id, refresh]);

  const local = loadProfiles();
  const known = [...local, ...(cloud?.profiles ?? [])];
  const qualifications = getCourses().filter(course => canSeeCourse(profile, course.id, assignments, known));
  const allowed = canSeeCourse(profile, activeCourseId(), assignments, known);
  const records = cohortProgressRecords(profile, local, cloud, assignments, outcomes);
  const cohorts = [...new Set(records.map(record => record.person.cohortId?.trim() || ''))].sort();
  // Prefix actual cohort IDs so names such as "all" cannot collide with filters.
  const selectedCohort = cohort === 'all' || cohorts.some(id => `cohort:${id}` === cohort) ? cohort : 'all';
  const visible = records.filter(record => selectedCohort === 'all' || `cohort:${record.person.cohortId?.trim() || ''}` === selectedCohort);
  const summary = aggregateCohortProgress(visible);
  const selectedModule = MODULES.find(module => module.id === moduleId) ?? MODULES[0];
  const unavailable = cloudEnabled && !cloud;

  return <div className="cohort-progress-page">
    <header className="cohort-progress-image-heading"><img src="/images/learning-activities/cohort-progress.svg" alt="" width="96" height="96" /><div>
    <div className="eyebrow">Progress tracking</div>
    <h1 className="page-title">Cohort progress</h1>
    <p className="page-sub">{COURSE_META.title} · SAQA ID {COURSE_META.saqaId}. {isAdminRole(profile.role)
      ? 'Learner progress across enrolled cohorts.' : 'Learner progress for your assigned cohorts and qualifications.'}</p>
    </div></header>
    <div className="cohort-progress-filters">
      <div className="field"><label htmlFor="progress-qualification">Qualification</label><Select id="progress-qualification" ariaLabel="Progress qualification"
        value={allowed ? activeCourseId() : ''} options={qualifications.map(course => ({ value: course.id, label: course.meta.title }))}
        placeholder="No assigned qualification" onChange={id => {
          if (qualifications.some(course => course.id === id)) setActiveCourse(id, 'progress');
        }} /></div>
      <div className="field"><label htmlFor="progress-cohort">Cohort</label><Select id="progress-cohort" ariaLabel="Progress cohort"
        value={selectedCohort} options={[{ value: 'all', label: 'All cohorts' }, ...cohorts.map(id => ({ value: `cohort:${id}`, label: id || 'Unassigned cohort' }))]}
        onChange={setCohort} disabled={!allowed || unavailable} /></div>
      <button type="button" className="btn cohort-progress-refresh" disabled={loading} aria-label={loading ? "Refreshing cohort progress" : "Refresh cohort progress"} aria-busy={loading} data-app-tooltip={loading ? "Refreshing cohort progress" : "Refresh cohort progress"} onClick={() => setRefresh(value => value + 1)}><Icon name="refresh" size={16} /></button>
    </div>
    {error && <p role="alert">{error}{cloud ? ' Showing the last loaded records.' : ''}</p>}
    {!allowed ? <div className="card">{qualifications.length ? 'Select an assigned qualification to view cohort progress.' : 'No qualifications have been assigned to this account.'}</div>
      : unavailable ? (error ? <p role="status">Cohort progress is unavailable until learner records can be loaded.</p> : <LoadingIndicator page label="Loading cohort progress…" />)
      : !visible.length ? <div className="cohort-progress-empty" role="status"><img src="/images/learning-activities/cohorts.svg" alt="" width="64" height="64" /><p>{isAdminRole(profile.role) ? 'No learners are enrolled in this qualification.' : 'No enrolled learners are assigned to you in this qualification.'}</p></div>
      : <>
        <div className="card cohort-progress-summary" aria-label="Cohort progress summary">
          <Ring value={summary.overall} size={110} stroke={9} showLabel />
          <div><div className="meta-row">
            <span className="pill"><Icon name="people" />{summary.count} learners</span>
            <span className="pill"><Icon name="checkCircle" />{summary.completed} / {TOTAL_UNITS * summary.count} unit completions</span>
            <span className="pill"><Icon name="clock" />{summary.inProgress} in progress</span>
            <span className="pill"><Icon name="award" />{summary.credits} / {COURSE_META.credits * summary.count} credits</span>
          </div><p className="muted">Average learner progress in the selected cohort. Unit totals count each learner separately. Credits reflect assessor-recorded competency.</p></div>
        </div>
        <div className="tabs" aria-label="Cohort module progress">{MODULES.map((module, index) => <button key={module.id}
          className={`tab${selectedModule?.id === module.id ? ' active' : ''}`} aria-pressed={selectedModule?.id === module.id}
          onClick={() => setModuleId(module.id)}><Icon name={module.icon} />Module {index + 1}</button>)}</div>
        {selectedModule && <section aria-label="Unit progress" className="cohort-learner-section cohort-unit-section">
          <header className="cohort-learner-heading"><img src="/images/learning-activities/formative.svg" alt="" width="48" height="48" /><div><h2>{selectedModule.name}</h2><p>Unit completion and average learner progress in this module.</p></div></header>
          <div className="cohort-progress-table" tabIndex={0} role="region" aria-label="Unit completion by learner count"><table className="data training-table">
            <thead><tr><th scope="col">US ID</th><th scope="col">Unit standard title</th><th scope="col">Completed</th><th scope="col">In progress</th><th scope="col">Not started</th><th scope="col">Average progress</th></tr></thead>
            <tbody>{selectedModule.units.filter(unit => unit.us !== 'HWSW' && unit.us !== 'HWSW2').map(unit => { const row = summary.units[unit.us]; return <tr key={unit.us}>
              <td>{isAssessmentRole(profile.role) ? unit.us : <button className="btn ghost sm" onClick={() => navigate({ page: 'unit', moduleId: selectedModule.id, unitId: unit.us })}>{unit.us}</button>}</td>
              <th scope="row"><span className="cohort-unit-title" title={unit.title}>{shortUnitTitles[unit.us] || unit.title}</span></th><td>{row.completed} <span className="cohort-learner-total">/ {summary.count}</span></td><td>{row.inProgress}</td><td>{row.notStarted}</td><td><div className="cohort-learner-meter"><progress value={row.average} max={1} aria-label={`${unit.us} average progress`} /><span>{percentage(row.average)}</span></div></td>
            </tr>; })}</tbody>
          </table></div>
        </section>}
        <section aria-label="Learner progress" className="cohort-learner-section">
          <header className="cohort-learner-heading"><img src="/images/learning-activities/cohorts.svg" alt="" width="48" height="48" /><div><h2>Learners <span>{visible.length}</span></h2><p>Progress and completed units for the selected cohort.</p></div></header>
          <div className="cohort-progress-table" tabIndex={0} role="region" aria-label="Learner progress details"><table className="data">
            <thead><tr><th scope="col">Learner</th><th scope="col">Cohort</th><th scope="col">Progress</th><th scope="col">Completed units</th><th scope="col">Credits</th></tr></thead>
            <tbody>{visible.map(record => <tr key={record.person.id}>
              <th scope="row"><div className="cohort-learner-identity">{isAssessmentRole(profile.role) ? record.person.name : <button className="btn ghost sm" onClick={() => navigate({ page: 'students', studentId: record.person.id })}>{record.person.name}</button>}</div></th>
              <td><span className="cohort-learner-cohort">{record.person.cohortId || 'Unassigned'}</span></td><td><div className="cohort-learner-meter"><progress value={record.stats.overall} max={1} aria-label={`${record.person.name} progress`} /><span>{percentage(record.stats.overall)}</span></div></td><td>{record.stats.unitsCompleted} <span className="cohort-learner-total">/ {TOTAL_UNITS}</span></td><td>{record.stats.creditsEarned} <span className="cohort-learner-total">/ {COURSE_META.credits}</span></td>
            </tr>)}</tbody>
          </table></div>
        </section>
      </>}
  </div>;
}
