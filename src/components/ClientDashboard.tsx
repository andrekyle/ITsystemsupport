import { Icon } from '../icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MIN_ATTENDANCE_REGISTER_LEARNERS } from '../lib/attendanceEvidence';
import { clientLearnerAttendanceStartDate, clientLearnerEnrolledForRegister, clientLearnerSigned } from '../lib/clientPortalAttendance';
import { UNIT_ACTIVITIES } from '../types';
import type { ClientAttendanceRegister, ClientCurriculum, ClientDashboardData, ClientLearner } from '../lib/clientPortal';

type Detail = 'attendance' | 'progress' | null;

type DashboardUnit = NonNullable<ClientDashboardData['learners'][number]['progress']['units']>[string];

function unitCompletion(unit: DashboardUnit | undefined) {
  if (!unit) return 0;
  const activities = unit.activities ?? {};
  const done = UNIT_ACTIVITIES.filter(activity => activities[activity] === true).length;
  return done / UNIT_ACTIVITIES.length;
}

export function ClientDashboard({ data, cohort, curriculum = null, curriculumError = '' }: { data: ClientDashboardData | null; cohort: ClientLearner[]; curriculum?: ClientCurriculum | null; curriculumError?: string }) {
  const modules = curriculum?.modules ?? [];
  const progressAvailable = modules.some(module => module.units.length > 0);
  const [detail, setDetail] = useState<Detail>(null);
  const [teamSearch, setTeamSearch] = useState('');
  const [monthOpen, setMonthOpen] = useState(false);
  const monthMenu = useRef<HTMLDivElement>(null);
  const currentMonth = new Date();
  currentMonth.setDate(1);
  const monthKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  const [selectedMonth, setSelectedMonth] = useState(monthKey(currentMonth));
  const earliestStart = cohort.map(learner => learner.start_date).filter((date): date is string => !!date).sort()[0];
  const programmeMonths: string[] = [];
  const monthCursor = earliestStart ? new Date(`${earliestStart.slice(0, 7)}-01T00:00:00`) : new Date(currentMonth);
  while (monthCursor <= currentMonth && programmeMonths.length < 120) {
    programmeMonths.push(monthKey(monthCursor));
    monthCursor.setMonth(monthCursor.getMonth() + 1);
  }
  const monthOptions = [...new Set([monthKey(currentMonth), ...programmeMonths, ...(data?.attendance ?? []).map(register => register.date.slice(0, 7))])]
    .filter(key => key <= monthKey(currentMonth))
    .sort((a, b) => b.localeCompare(a))
    .map(key => ({
      key,
      label: new Date(`${key}-01T00:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
      registerCount: (data?.attendance ?? []).filter(register => register.date.startsWith(key) && register.signer_count >= MIN_ATTENDANCE_REGISTER_LEARNERS).length,
    }));
  const attendanceStartDates = useMemo(() => new Map(cohort.map(learner => [
    learner.learner_ref,
    clientLearnerAttendanceStartDate(learner, data?.attendance ?? []),
  ])), [cohort, data]);
  const isEnrolledForRegister = (register: ClientAttendanceRegister, learner: ClientLearner) =>
    clientLearnerEnrolledForRegister(register.date, learner, attendanceStartDates.get(learner.learner_ref) ?? learner.start_date);
  const monthLabel = monthOptions.find(option => option.key === selectedMonth)?.label ?? monthOptions[0].label;
  useEffect(() => {
    if (!monthOpen) return;
    const close = (event: MouseEvent) => { if (!monthMenu.current?.contains(event.target as Node)) setMonthOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setMonthOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', escape); };
  }, [monthOpen]);
  const registers = (data?.attendance ?? []).filter(register =>
    register.date.startsWith(selectedMonth) && register.signer_count >= MIN_ATTENDANCE_REGISTER_LEARNERS
  );
  const feedAvailable = data !== null;
  const attendanceRows = registers.flatMap(register => cohort
    .filter(learner => isEnrolledForRegister(register, learner))
    .map(learner => ({ register, learner, present: clientLearnerSigned(register, learner) })));
  const presentCount = attendanceRows.filter(row => row.present).length;
  const absentCount = attendanceRows.length - presentCount;
  const attendanceRate = attendanceRows.length ? presentCount / attendanceRows.length : null;
  const attendancePercentage = attendanceRate === null ? null : Math.round(attendanceRate * 100);
  const attendanceRingCircumference = 2 * Math.PI * 28;
  const attendanceRingOffset = attendanceRingCircumference * (1 - (attendanceRate ?? 0));
  const learnerProgress = useMemo(() => cohort.map(learner => {
    const record = curriculum?.learners.find(item => item.learner_ref === learner.learner_ref);
    const units = [...new Map(modules.flatMap(module => module.units).map(unit => [unit.us, unit])).values()];
    const completions = units.map(unit => unitCompletion(record?.progress.units?.[unit.us]));
    const actual = completions.length ? completions.reduce((sum, value) => sum + value, 0) / completions.length : 0;
    const start = learner.start_date ? new Date(`${learner.start_date}T00:00:00`) : null;
    const end = learner.end_date ? new Date(`${learner.end_date}T23:59:59`) : null;
    const now = new Date();
    const expected = start && end && end > start ? Math.max(0, Math.min(1, (now.getTime() - start.getTime()) / (end.getTime() - start.getTime()))) : null;
    const recorded = units.some(unit => record?.progress.units?.[unit.us]);
    const status = !progressAvailable || !recorded || expected === null ? 'Not enough data' : actual >= expected ? 'On track' : 'Behind';
    return { learner, actual, expected, status, recorded, completed: Math.round(actual * units.length * UNIT_ACTIVITIES.length), total: units.length * UNIT_ACTIVITIES.length, onTrack: status === 'On track' };
  }), [cohort, curriculum]);
  const onTrack = learnerProgress.filter(item => item.onTrack).length;
  const behind = learnerProgress.filter(item => item.status === 'Behind').length;
  const unclassified = learnerProgress.length - onTrack - behind;
  const onTrackRate = progressAvailable && onTrack + behind ? onTrack / (onTrack + behind) : null;
  const onTrackPercentage = onTrackRate === null ? null : Math.round(onTrackRate * 100);
  const progressRingOffset = attendanceRingCircumference * (1 - (onTrackRate ?? 0));
  const visibleTeam = cohort.filter(learner => `${learner.name} ${learner.programme}`.toLowerCase().includes(teamSearch.trim().toLowerCase()));
  const qualifications = [...new Set(visibleTeam.map(learner => learner.programme || 'Qualification not assigned'))].sort();

  return <section className="client-dashboard" aria-label="Programme dashboard">
    <header className="client-dashboard-heading"><div><h2>Programme dashboard</h2><p>Attendance, learner results and module progress</p></div><span><Icon name="people" size={14} />{cohort.length} member{cohort.length === 1 ? '' : 's'}</span></header>
    <section className="client-team-dashboard" aria-label="Team">
      <header><div><h2>Team</h2></div><label className="client-team-search"><Icon name="search" /><input type="search" aria-label="Search team by name or programme" placeholder="Search name or programme" value={teamSearch} onChange={event => setTeamSearch(event.target.value)} /></label></header>
      {!visibleTeam.length && <div className="client-dashboard-empty client-team-empty" role="status"><Icon name={cohort.length ? 'search' : 'people'} size={20} /><div><strong>{cohort.length ? 'No matching team members' : 'No team members yet'}</strong><p>{cohort.length ? 'Try a different name or programme.' : 'Your provider has not published any team members yet.'}</p></div>{teamSearch && <button type="button" onClick={() => setTeamSearch('')}>Clear search</button>}</div>}
      <div className="client-team-qualifications">{qualifications.map(qualification => { const members = visibleTeam.filter(learner => (learner.programme || 'Qualification not assigned') === qualification); return <details key={qualification}><summary><span><small>Qualification</small><strong>{qualification}</strong></span><span>{members.length} learner{members.length === 1 ? '' : 's'} <Icon name="chevronDown" /></span></summary><div className="client-team-table-wrap"><table><thead><tr><th>Member</th><th>Role</th><th>Progress</th></tr></thead><tbody>{members.map(learner => { const progress = learnerProgress.find(item => item.learner.learner_ref === learner.learner_ref); return <tr key={learner.learner_ref}><td><span className="client-team-avatar">{learner.name.split(/\s+/).slice(0,2).map(part => part[0]).join('').toUpperCase()}</span><span><strong>{learner.name}</strong><small>{learner.learner_ref}</small></span></td><td>Learner</td><td><button type="button" onClick={() => setDetail('progress')}>↗ {progressAvailable && progress?.recorded ? `${Math.round(progress.actual * 100)}%` : 'Not available'}</button></td></tr>; })}</tbody></table></div></details>; })}</div>
    </section>
    <div className="client-dashboard-grid">
      <article className="client-dashboard-card client-chart-card client-attendance-card">
        <div className="client-tile-heading"><h3>Team attendance</h3><span className="client-tile-info" data-app-tooltip="Attendance across qualifying registers">i</span></div>
        <div className="client-month-switch" ref={monthMenu}><span>Month</span><button type="button" className="client-month-trigger" aria-label={`Attendance month: ${monthLabel}`} aria-haspopup="listbox" aria-expanded={monthOpen} onClick={() => setMonthOpen(open => !open)}><span>{monthLabel}</span><Icon name="chevronDown" /></button>{monthOpen && <div className="client-month-menu" role="listbox" aria-label="Attendance month">{monthOptions.map(option => <button type="button" role="option" aria-selected={selectedMonth === option.key} key={option.key} onClick={() => { setSelectedMonth(option.key); setMonthOpen(false); }}><span><strong>{option.label}</strong><small>{option.registerCount ? `${option.registerCount} qualifying register${option.registerCount === 1 ? '' : 's'}` : 'No qualifying registers'}</small></span>{selectedMonth === option.key && <Icon name="check" />}</button>)}</div>}</div>
        {attendancePercentage !== null ? <div className="client-tile-metric"><button type="button" className="client-donut" onClick={() => setDetail('attendance')} aria-haspopup="dialog" aria-label={`View ${monthLabel} absenteeism`}><svg viewBox="0 0 64 64" aria-hidden="true"><circle className="client-donut-track" cx="32" cy="32" r="28" /><circle className="client-donut-value" cx="32" cy="32" r="28" strokeDasharray={attendanceRingCircumference} strokeDashoffset={attendanceRingOffset} /></svg><strong>{attendancePercentage === null ? '\u2014' : `${attendancePercentage}%`}</strong></button><div className="client-tile-legend"><span><i className="is-complete" />Present <strong>{attendancePercentage === null ? '—' : `${attendancePercentage}%`}</strong></span><span><i className="is-behind" />Absent <strong>{attendancePercentage === null ? '—' : `${100 - attendancePercentage}%`}</strong></span><span><i className="is-neutral" />Registers <strong>{registers.length}</strong></span></div></div> : <div className="client-dashboard-empty client-metric-empty"><strong>{!feedAvailable ? 'Attendance unavailable' : registers.length ? 'No learner attendance yet' : 'No attendance recorded'}</strong><p>{!feedAvailable ? 'Published attendance will appear when the feed is available.' : registers.length ? 'Attendance is shown for published team members.' : 'No registers recorded for '+monthLabel+'.'}</p></div>}
        <button type="button" className="client-tile-link" onClick={() => setDetail('attendance')}>{registers.length ? 'View '+monthLabel+' absenteeism' : 'View attendance'}<Icon name="chevronRight" size={13} /></button>
      </article>
      <article className="client-dashboard-card client-module-card">
        <div className="client-tile-heading"><h3>Module overview</h3></div>
        {curriculum?.title && <p className="client-qualification-title">{curriculum.title}</p>}
        {(curriculumError || !curriculum || !progressAvailable || !cohort.length) && <div className="client-dashboard-empty client-metric-empty" role="status"><strong>{curriculumError ? 'Module overview unavailable' : !curriculum ? 'No qualification assigned' : !progressAvailable ? 'No modules yet' : 'No learner progress yet'}</strong><p>{curriculumError || (!curriculum ? 'Your provider will assign a qualification to this client.' : !progressAvailable ? 'Modules will appear once added to this qualification.' : 'Published learners will appear in the module progress.')}</p></div>}
        <div className="client-module-list">{modules.map(module => {
          const records = cohort.map(learner => curriculum?.learners.find(record => record.learner_ref === learner.learner_ref));
          const averages = module.units.map(unit => records.length ? records.reduce((sum, record) => sum + unitCompletion(record?.progress.units?.[unit.us]), 0) / records.length : 0);
          const current = averages.findIndex(value => value < 1);
          const position = current < 0 ? module.units.length : current + 1;
          const progress = averages.length ? averages.reduce((sum, value) => sum + value, 0) / averages.length : 0;
          return <div key={module.id}><div><strong>{module.name}</strong><span>{records.length && module.units.length ? `Unit standard ${position} of ${module.units.length}` : `${module.units.length} unit standards`}</span></div><progress value={progress} max={1} aria-label={`${module.name} ${Math.round(progress * 100)}% complete`} /><small>{records.length && module.units.length ? `${Math.round(progress * 100)}%` : '?'}</small></div>;
        })}</div>
      </article>
      <article className="client-dashboard-card client-chart-card client-progress-card">
        <div className="client-tile-heading"><h3>Learner results</h3><span className="client-tile-info" data-app-tooltip="Learners on track against programme progress">i</span></div>
        {onTrackPercentage !== null ? <div className="client-tile-metric"><button type="button" className="client-donut client-progress-donut" onClick={() => setDetail('progress')} aria-haspopup="dialog" aria-label="View learner submission progress"><svg viewBox="0 0 64 64" aria-hidden="true"><circle className="client-donut-track" cx="32" cy="32" r="28" /><circle className="client-donut-value" cx="32" cy="32" r="28" strokeDasharray={attendanceRingCircumference} strokeDashoffset={progressRingOffset} /></svg><strong>{onTrackPercentage === null ? '—' : `${onTrackPercentage}%`}</strong></button><div className="client-tile-legend"><span><i className="is-complete" />On track <strong>{progressAvailable ? onTrack : '?'}</strong></span><span><i className="is-behind" />Behind <strong>{progressAvailable ? behind : '?'}</strong></span><span><i className="is-neutral" />Not enough data <strong>{unclassified}</strong></span><span><i className="is-neutral" />Learners <strong>{learnerProgress.length}</strong></span></div></div> : <div className="client-dashboard-empty client-metric-empty"><strong>{!cohort.length ? 'No learner results yet' : !progressAvailable ? 'No qualification assigned' : 'Progress not available yet'}</strong><p>{!cohort.length ? 'Results will appear when your provider publishes the team.' : !progressAvailable ? 'An assigned qualification with modules is needed to calculate progress.' : 'Recorded activities and programme dates are needed to show learners on track.'}</p></div>}
        <button type="button" className="client-tile-link" onClick={() => setDetail('progress')}>View submission status<Icon name="chevronRight" size={13} /></button>
      </article>
    </div>
    {detail && <div className="client-dashboard-modal" role="dialog" aria-modal="true" aria-labelledby="client-detail-title"><div>
      <header><div><span className="client-card-kicker">{detail === 'attendance' ? 'Attendance register' : 'Dashboard detail'}</span><h2 id="client-detail-title">{detail === 'attendance' ? `${monthLabel} attendance register` : 'Learner submission progress'}</h2></div><button type="button" onClick={() => setDetail(null)}>Close</button></header>
      {detail === 'attendance' ? (registers.length ? <>
        <div className="client-attendance-summary" aria-label="Attendance summary">
          <div><span>Attendance rate</span><strong>{attendanceRate === null ? '—' : `${(attendanceRate * 100).toFixed(2)}%`}</strong></div>
          <div><span>Absent</span><strong>{absentCount}</strong></div>
        </div>
        <div className="client-table-wrap" role="region" aria-label="Attendance register learners" tabIndex={0}><table><thead><tr><th>Learner</th>{registers.map(register => <th key={register.date}>{new Date(`${register.date}T00:00:00`).toLocaleDateString(undefined, { day: '2-digit', month: 'short' })}</th>)}<th>Rate</th></tr></thead><tbody>{cohort.filter(learner => registers.some(register => isEnrolledForRegister(register, learner))).map(learner => {
          const eligible = registers.filter(register => isEnrolledForRegister(register, learner));
          const attended = eligible.filter(register => clientLearnerSigned(register, learner)).length;
          const rate = eligible.length ? attended / eligible.length : null;
          return <tr key={learner.learner_ref}>
            <td><strong>{learner.name}</strong></td>
            {registers.map(register => {
              const enrolled = isEnrolledForRegister(register, learner);
              const present = enrolled && clientLearnerSigned(register, learner);
              return <td key={register.date}>{enrolled ? <span className={present ? 'client-status-present' : 'client-status-absent'}>{present ? 'Present' : 'Absent'}</span> : <span aria-label="Not enrolled">—</span>}</td>;
            })}
            <td className={rate !== null && rate < 1 ? 'client-attendance-rate-low' : undefined}>{rate === null ? '—' : `${Math.round(rate * 100)}%`}</td>
          </tr>;
        })}</tbody></table></div>
      </> : <p>{feedAvailable ? `No attendance registers have been recorded for ${monthLabel}.` : 'The attendance feed is not available. Apply the latest Supabase migration, then refresh the portal.'}</p>) : !progressAvailable ? <p>Assign a qualification with modules to view learner progress.</p> : <div className="client-progress-groups"><p className="client-progress-method">Completion counts activities explicitly marked complete across the assigned qualification. Unrecorded activities are not counted as complete. The target is based on elapsed programme dates, not scheduled lessons or assessment results.</p>{(['On track', 'Behind', 'Not enough data'] as const).map(group => { const grouped = learnerProgress.filter(item => item.status === group); return <section key={group}><h3>{group} <span>{grouped.length}</span></h3>{grouped.length ? grouped.map(item => <div key={item.learner.learner_ref}><strong>{item.learner.name}</strong><span>{item.recorded ? `${Math.round(item.actual * 100)}% - ${item.completed}/${item.total} activities` : 'No progress records'} | {item.expected === null ? 'Programme dates missing' : `${Math.round(item.expected * 100)}% time-based target`}</span></div>) : <p>No learners</p>}</section>; })}</div>}
    </div></div>}
  </section>;
}
