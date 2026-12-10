import { useEffect, useRef, useState } from 'react';
import type { Profile } from '../types';
import { instrument, instrumentAnswerKey, instrumentMarkKey } from '../lib/assessment8968';
import { supabase } from '../lib/supabase';
import { FitSheet } from './FitSheet';
import { Icon } from '../icons';
import './assessment-8968.css';

type Values = Record<string, string | boolean>;
type Mark = { awarded: number; maxMarks: number; feedback: string; answer: string; context: string };
export function Assessment8968({ profile, values, onChange, onSave }: { profile: Profile; values: Values; onChange: (key: string, value: string | boolean) => void; onSave: () => Promise<void> }) {
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [images, setImages] = useState<Record<number, string>>({});
  const latest = useRef(values); latest.current = values;
  const canAssess = ['Super User', 'Admin', 'Assessor', 'Moderator', 'Facilitator'].includes(profile.role);
  const pageInfo = instrument.pages[page-1];
  const questions = instrument.questions.filter(item => item.page === page);
  const value = (id: string) => String(values[instrumentAnswerKey(id)] ?? '');
  const set = (id: string, answer: string) => {
    latest.current = { ...latest.current, [instrumentAnswerKey(id)]: answer };
    onChange(instrumentAnswerKey(id), answer);
  };
  useEffect(() => {
    const controller = new AbortController();
    fetch(pageInfo.src, { signal: controller.signal }).then(response => { if (!response.ok) throw Error('The assessment page could not be loaded.'); return response.text(); }).then(svg => setImages(current => ({ ...current, [page]: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` }))).catch(reason => { if (reason.name !== 'AbortError') setError(reason.message); });
    return () => controller.abort();
  }, [page, pageInfo.src]);
  const answerFor = (question: typeof instrument.questions[number], data = values) => question.fieldIds.map(id => String(data[instrumentAnswerKey(id)] ?? '')).join('\n\n');
  const check = async (question: typeof instrument.questions[number]) => {
    if (busy) return;
    const answer = answerFor(question, latest.current);
    const context = String(latest.current[instrumentAnswerKey(`${question.id}-context`)] ?? '');
    setBusy(question.id); setError('');
    try {
      if (!answer.trim()) throw Error('Enter your answer first.');
      if (question.requiresContext && !context.trim()) throw Error('Add the speech or advertisement transcript first.');
      await onSave();
      const token = (await supabase?.auth.getSession())?.data.session?.access_token;
      const response = await fetch('/api/check-8968-assessment', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ qualification: '67465', unit: '8968', questionId: question.id, answer, context }), signal: AbortSignal.timeout(100_000) });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'Checking failed. Please retry.');
      if (answerFor(question, latest.current) !== answer || String(latest.current[instrumentAnswerKey(`${question.id}-context`)] ?? '') !== context) throw Error('Your answer changed during checking. Check the latest version again.');
      onChange(instrumentMarkKey(question.id), JSON.stringify({ ...result, answer, context }));
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Checking failed.'); }
    finally { setBusy(''); }
  };
  const download = async () => {
    setBusy('download'); setError('');
    try {
      const { downloadAssessment8968 } = await import('../lib/assessment8968Export');
      await downloadAssessment8968(latest.current, canAssess);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Download failed.'); }
    finally { setBusy(''); }
  };
  return <section className="instrument-8968">
    <header className="instrument-toolbar"><div><h2>Assessment Guide · 8968</h2><p>Original 20-page assessment instrument · Qualification 67465</p></div><div><button className="btn" disabled={!!busy} onClick={() => void download()}><Icon name="download" size={16}/>Editable HTML</button><button className="btn" onClick={() => void onSave().then(() => setNotice('Answers saved.')).catch(() => setError('Answers could not be saved. Please retry.'))}>Save answers</button></div></header>
    <nav className="instrument-navigation" aria-label="Assessment pages"><button className="btn" disabled={page===1} onClick={() => setPage(current => current-1)}>Previous</button><label>Page <select aria-label="Assessment page" value={page} onChange={event => setPage(Number(event.target.value))}>{instrument.pages.map(item => <option key={item.number} value={item.number}>{item.number} of 20</option>)}</select></label><button className="btn" disabled={page===20} onClick={() => setPage(current => current+1)}>Next</button></nav>
    {error&&<p className="auth-error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    <div className="instrument-workspace"><div className="instrument-paper-wrap"><FitSheet width={pageInfo.width}><div className="instrument-paper" style={{ width: pageInfo.width, height: pageInfo.height }} data-page={page}>
      {images[page] ? <img className="instrument-original" src={images[page]} alt={`Original assessment instrument, page ${page}`} /> : <p role="status">Loading page {page}...</p>}
      <div className="sr-only">{pageInfo.text}</div>
      {instrument.fields.filter(field => field.page===page).map(field => <textarea key={field.id} aria-label={field.label} readOnly={field.role==='assessor'&&!canAssess} value={value(field.id)} onChange={event => set(field.id,event.target.value)} style={{left:field.x,top:field.y,width:field.width,height:field.height}} className={`instrument-field ${field.role==='assessor'?'assessor-field':''}`} />)}
    </div></FitSheet></div>
    <aside className="instrument-answer-panel"><h3>Learner responses</h3><p>Answer fields and feedback are kept alongside the original page.</p>
      {questions.map(question => {
        let mark: Mark | undefined; try { mark = JSON.parse(String(values[instrumentMarkKey(question.id)] || '')); } catch { /* No mark yet. */ }
        const current = mark && mark.answer === answerFor(question) && mark.context === value(`${question.id}-context`);
        return <section className="instrument-response" key={question.id}><h4>{question.label} <span>{question.marks} marks</span></h4>
          {question.id==='a-q1'?<p>Complete all three Motivation cells on page 4. Include fact or opinion and your reason for each statement.</p>:<label>Your answer<textarea aria-label={`${question.label} answer`} rows={7} value={value(question.id)} onChange={event=>set(question.id,event.target.value)}/></label>}
          {question.requiresContext&&<label>Speech or advertisement transcript<textarea aria-label={`${question.label} transcript`} rows={4} value={value(`${question.id}-context`)} onChange={event=>set(`${question.id}-context`,event.target.value)}/></label>}
          <button className="btn" disabled={!!busy} onClick={()=>void check(question)}><Icon name="robot" size={16}/>{busy===question.id?'Checking...':'Check my answer'}</button>
          {current&&<div className="instrument-feedback" role="status"><strong>AI feedback: {mark!.awarded}/{mark!.maxMarks}</strong><p>{mark!.feedback}</p><small>Provisional mark · assessor review required</small></div>}
          {mark&&!current&&<p>Answer updated. Check again for current feedback.</p>}
        </section>;
      })}
      {[7,10,15].includes(page)&&<label>Practical task preparation and evidence notes<textarea rows={8} aria-label={`Page ${page} practical evidence notes`} value={value(`p${page}-practical-notes`)} onChange={event=>set(`p${page}-practical-notes`,event.target.value)}/></label>}
      {![1,2,3,4,5,6,14,20].includes(page)&&<p className="instrument-assessor-note">Role-play, debate, meeting participation and presentation delivery require the assessor’s observation. The original checklists and signatures remain for the assessor to complete.</p>}
      {questions.length===0&&<p>{page===1?'Complete your learner information on the cover.':'Read this page and complete any applicable fields.'}</p>}
    </aside></div>
  </section>;
}
