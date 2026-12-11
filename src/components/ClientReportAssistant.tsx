import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { ClientDashboardData, ClientLearner } from '../lib/clientPortal';
import { buildClientReportData } from '../lib/clientReportData';
import { CUSTOM_KIND, requestReport } from '../lib/reports';
import { containsProtectedLearnerInfoRequest, PRIVATE_LEARNER_INFO_REFUSAL } from '../lib/assistantPrivacy';
import './ClientReportAssistant.css';

type Message = { role: 'user' | 'assistant'; text: string };

export function ClientReportAssistant({ client, learners, dashboard }: {
  client: string;
  learners: ClientLearner[];
  dashboard: ClientDashboardData | null;
}) {
  const data = useMemo(() => buildClientReportData(client, learners, dashboard), [client, learners, dashboard]);
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const revision = useRef(0);
  // A changed publication invalidates earlier answers and in-flight responses.
  useEffect(() => {
    revision.current++;
    setMessages([]); setQuestion(''); setError(''); setBusy(false);
    return () => { revision.current++; };
  }, [data]);

  async function ask(event: FormEvent) {
    event.preventDefault();
    if (busy || !question.trim() || !data.totalLearners) return;
    const prompt = question.trim();
    const current = revision.current;
    setError(''); setQuestion('');
    if (containsProtectedLearnerInfoRequest(prompt)) {
      setMessages(previous => [...previous, { role: 'user', text: prompt }, { role: 'assistant', text: PRIVATE_LEARNER_INFO_REFUSAL }]);
      return;
    }
    setBusy(true);
    const history = messages.slice(-12);
    setMessages(previous => [...previous, { role: 'user', text: prompt }]);
    try {
      const result = await requestReport(CUSTOM_KIND, data, prompt, 'answer', history);
      if (revision.current !== current) return;
      let answer: string | undefined;
      if (!result.ok) answer = result.answer;
      else if (result.report) answer = [result.report.intro, ...result.report.sections.flatMap(section => [section.heading, ...section.paragraphs, ...(section.bullets ?? [])]), ...result.report.recommendations].join('\n\n');
      else if (result.deck) answer = result.deck.slides.map(slide => [slide.headline, slide.kicker, slide.callout?.statement, slide.callout?.body, slide.panel?.note, slide.note, ...(slide.items ?? []).map(item => [item.title, item.text].filter(Boolean).join(': '))].filter(Boolean).join('\n')).join('\n\n');
      if (answer) setMessages(previous => [...previous, { role: 'assistant', text: answer! }]);
      else setError('The client report could not be prepared. Please retry.');
    } catch {
      if (revision.current === current) setError('The client report service could not be reached. Please retry.');
    } finally { if (revision.current === current) setBusy(false); }
  }

  function printReport(text: string) {
    const preview = window.open('', '_blank');
    if (!preview) return setError('Allow pop-ups to print this report.');
    preview.document.title = `${client} programme report`;
    const heading = preview.document.createElement('h1'); heading.textContent = preview.document.title;
    const content = preview.document.createElement('div'); content.textContent = text; content.style.whiteSpace = 'pre-wrap';
    preview.document.body.style.cssText = 'font:16px/1.6 Arial,sans-serif;max-width:900px;margin:48px auto;padding:0 24px;';
    preview.document.body.append(heading, content);
    preview.document.close(); preview.focus(); preview.print();
  }

  return <section className="client-panel client-report-assistant" aria-label={`${client} AI reports`}>
    <h2>{client} AI reports</h2>
    {!data.totalLearners ? <p role="status">No learners have been published for {client}. AI learner reports will be available after its cohort is loaded.</p> : <>
      <p>Reports use only the {data.totalLearners} learner{data.totalLearners === 1 ? '' : 's'} published for {client}.</p>
      <div aria-live="polite">{messages.map((message, index) => <article key={index} className={`client-report-message ${message.role}`}>
        <strong>{message.role === 'user' ? 'You' : `${client} programme assistant`}</strong>
        <p style={{ whiteSpace: 'pre-wrap' }}>{message.text}</p>
        {message.role === 'assistant' && <button type="button" onClick={() => printReport(message.text)}>Print / save report</button>}
      </article>)}</div>
      <form onSubmit={ask}>
        <label>Ask about {client}’s published cohort<textarea aria-label="Message the client AI assistant" rows={3} maxLength={1200} value={question} onChange={event => setQuestion(event.target.value)} required /></label>
        <button type="submit" className="client-primary" disabled={busy || !question.trim()}>{busy ? 'Preparing report...' : 'Ask programme assistant'}</button>
      </form>
      {error && <p role="alert">{error}</p>}
    </>}
  </section>;
}
