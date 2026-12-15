import type { AiReport } from '../lib/reports';
import type { buildClientReportData } from '../lib/clientReportData';
import './ClientReportView.css';

type Data = ReturnType<typeof buildClientReportData>;
export type ClientReportTopic = 'activity' | 'attendance' | 'participation' | 'cohort';
export function clientReportTopic(question: string): ClientReportTopic {
  if (/attendance|register|signature|absen/i.test(question)) return 'attendance';
  if (/participation|quiz|exercise|attempt/i.test(question)) return 'participation';
  if (/activit|progress|record|attention|complet/i.test(question)) return 'activity';
  return 'cohort';
}

export function clientActivityRows(data: Data) {
  const fields = [...new Set(data.learners.flatMap(l => (l.unitProgress ?? []).flatMap(u => Object.keys(u.activities))))];
  return fields.map(label => {
    let complete = 0, incomplete = 0, missing = 0;
    for (const learner of data.learners) for (const unit of learner.unitProgress ?? []) {
      if (unit.activities[label] === true) complete++;
      else if (unit.activities[label] === false) incomplete++;
      else missing++;
    }
    return { label, complete, incomplete, missing };
  });
}

export function ClientReportView({ text, report, data, topic }: { text: string; report?: AiReport; data?: Data; topic?: ClientReportTopic }) {
  const activity = data ? clientActivityRows(data) : [];
  const bars = !data ? [] : topic === 'activity' ? activity.map(r => ({ label: r.label, value: r.complete }))
    : topic === 'attendance' ? data.attendance.map(r => ({ label: r.date, value: r.signedLearners.length }))
    : topic === 'participation' ? data.learners.filter(l => l.unitProgress?.length).map(l => ({ label: l.name, value: l.unitProgress!.reduce((n,u) => n + u.quizAttempts + u.exerciseAttempts, 0) }))
    : [...new Set(data.learners.map(l => l.programme || 'Not recorded'))].map(label => ({ label, value: data.learners.filter(l => (l.programme || 'Not recorded') === label).length }));
  const max = Math.max(1, ...bars.map(b => b.value));
  const chartTitle = topic === 'activity' ? 'Recorded completed activities' : topic === 'attendance' ? 'Recorded signatures by register date' : topic === 'participation' ? 'Recorded quiz and exercise attempts' : 'Learners by programme';
  return <div className="client-formatted-report">
    <h3>Summary</h3>
    {(report?.intro || text).split(/\n\s*\n/).filter(Boolean).map((p,i) => <p key={i}>{p}</p>)}
    {data && <>
      <figure><figcaption>{chartTitle}</figcaption>
        {bars.length ? <div className="client-report-bars">{bars.map((bar,i) => <div className="client-report-bar" key={i}><span>{bar.label}</span><svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="10" fill="#eef2f6" rx="2" /><rect width={bar.value / max * 100} height="10" fill="#1674cd" rx="2" /></svg><strong>{bar.value}</strong></div>)}</div> : <p>No records available for this chart.</p>}
      </figure>
      <div className="client-report-table" role="region" aria-label="Report data" tabIndex={0}><table>
        <caption>{topic === 'activity' ? 'Activity records across recorded learner units' : topic === 'attendance' ? 'Available attendance registers' : topic === 'participation' ? 'Learner participation records' : 'Published cohort details'}</caption>
        <thead><tr>{(topic === 'activity' ? ['Activity', 'Complete', 'Incomplete', 'Not recorded'] : topic === 'attendance' ? ['Register date', 'Recorded signatures'] : topic === 'participation' ? ['Learner', 'Quiz attempts', 'Exercise attempts'] : ['Learner', 'Programme', 'Status', 'Start', 'End']).map(h => <th scope="col" key={h}>{h}</th>)}</tr></thead>
        <tbody>{topic === 'activity' ? activity.map(r => <tr key={r.label}><th scope="row">{r.label}</th><td>{r.complete}</td><td>{r.incomplete}</td><td>{r.missing}</td></tr>) : topic === 'attendance' ? data.attendance.map((r,i) => <tr key={i}><th scope="row">{r.date}</th><td>{r.signedLearners.length}</td></tr>) : data.learners.map((l,i) => <tr key={i}><th scope="row">{l.name}</th>{topic === 'participation' ? <><td>{l.unitProgress?.length ? l.unitProgress.reduce((n,u) => n + u.quizAttempts,0) : 'Not recorded'}</td><td>{l.unitProgress?.length ? l.unitProgress.reduce((n,u) => n + u.exerciseAttempts,0) : 'Not recorded'}</td></> : <><td>{l.programme || 'Not recorded'}</td><td>{l.status || 'Not recorded'}</td><td>{l.startDate || 'Not recorded'}</td><td>{l.endDate || 'Not recorded'}</td></>}</tr>)}</tbody>
      </table></div>
      <p className="client-report-data-note">{topic === 'activity' ? `Counts cover only units present in the supplied records. ${data.learners.filter(l => !l.unitProgress?.length).length} learners have no unit records. Missing whole units and activities absent from every record cannot be counted.` : topic === 'attendance' ? 'Only available registers are shown. Missing signatures or register dates do not establish absence.' : topic === 'participation' ? 'Attempts indicate participation, not assessment scores or competence.' : 'Only this portal’s published learners are included.'}</p>
    </>}
    {report?.sections.map((section,i) => <section key={i}><h3>{section.heading}</h3>{section.paragraphs.map((p,j) => <p key={j}>{p}</p>)}{!!section.bullets?.length && <ul>{section.bullets.map((b,j) => <li key={j}>{b}</li>)}</ul>}</section>)}
    {!!report?.recommendations.length && <section><h3>Recommended actions</h3><ol>{report.recommendations.map((r,i) => <li key={i}>{r}</li>)}</ol></section>}
  </div>;
}
