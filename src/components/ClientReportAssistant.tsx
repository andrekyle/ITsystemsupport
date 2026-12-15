import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import type { ClientDashboardData, ClientLearner } from '../lib/clientPortal';
import { buildClientReportData } from '../lib/clientReportData';
import { CUSTOM_KIND, requestReport, type AiReport } from '../lib/reports';
import { containsProtectedLearnerInfoRequest, PRIVATE_LEARNER_INFO_REFUSAL } from '../lib/assistantPrivacy';
import './ClientReportAssistant.css';
import { ClientReportView, clientReportTopic, type ClientReportTopic } from './ClientReportView';
import reportStyles from './ClientReportView.css?inline';

type Message = { role: 'user' | 'assistant'; text: string; report?: AiReport; topic?: ClientReportTopic };

export function ClientReportAssistant({ client, learners, dashboard, displayName, actionsTarget }: {
  actionsTarget?: HTMLElement | null;
  client: string;
  displayName?: string;
  learners: ClientLearner[];
  dashboard: ClientDashboardData | null;
}) {
  const data = useMemo(() => buildClientReportData(client, learners, dashboard), [client, learners, dashboard]);
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  const revision = useRef(0);
  const composer = useRef<HTMLTextAreaElement>(null);
  const conversation = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!busy) return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      setProgress(Math.min(95, Math.round(5 + 90 * (1 - Math.exp(-(Date.now() - started) / 18000)))));
    }, 500);
    return () => window.clearInterval(timer);
  }, [busy]);
  useEffect(() => {
    if (busy || progress !== 100) return;
    const timer = window.setTimeout(() => setProgress(null), 1800);
    return () => window.clearTimeout(timer);
  }, [busy, progress]);
  useEffect(() => {
    conversation.current?.scrollTo({ top: conversation.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);
  useEffect(() => {
    if (composer.current) {
      composer.current.style.height = 'auto';
      composer.current.style.height = `${Math.min(composer.current.scrollHeight, 160)}px`;
    }
  }, [question]);
  function newChat() {
    revision.current++;
    setProgress(null);
    setMessages([]); setQuestion(''); setError(''); setBusy(false);
    composer.current?.focus();
  }
  // A changed publication invalidates earlier answers and in-flight responses.
  useEffect(() => {
    revision.current++;
    setProgress(null);
    setMessages([]); setQuestion(''); setError(''); setBusy(false);
    return () => { revision.current++; };
  }, [data]);

  async function ask(event: FormEvent) {
    event.preventDefault();
    if (busy || !question.trim() || !data.totalLearners) return;
    const prompt = question.trim();
    const current = revision.current;
    setError(''); setQuestion(''); setProgress(null);
    if (containsProtectedLearnerInfoRequest(prompt)) {
      setMessages(previous => [...previous, { role: 'user', text: prompt }, { role: 'assistant', text: PRIVATE_LEARNER_INFO_REFUSAL }]);
      return;
    }
    setProgress(5); setBusy(true);
    const history = messages.slice(-12).map(({ role, text }) => ({ role, text }));
    setMessages(previous => [...previous, { role: 'user', text: prompt }]);
    try {
      const result = await requestReport({ ...CUSTOM_KIND, id: 'client-portal' }, data, prompt, 'report', history);
      if (revision.current !== current) return;
      let answer: string | undefined;
      if (!result.ok) answer = result.answer;
      else if (result.report) answer = [result.report.intro, ...result.report.sections.flatMap(section => [section.heading, ...section.paragraphs, ...(section.bullets ?? [])]), ...result.report.recommendations].join('\n\n');
      else if (result.deck) answer = result.deck.slides.map(slide => [slide.headline, slide.kicker, slide.callout?.statement, slide.callout?.body, slide.panel?.note, slide.note, ...(slide.items ?? []).map(item => [item.title, item.text].filter(Boolean).join(': '))].filter(Boolean).join('\n')).join('\n\n');
      if (answer) {
        setProgress(100);
        setMessages(previous => [...previous, { role: 'assistant', text: answer!, report: result.ok ? result.report : undefined, topic: result.ok ? clientReportTopic(prompt) : undefined }]);
      } else {
        setProgress(null);
        setError('The client report could not be prepared. Please retry.');
      }
    } catch {
      if (revision.current === current) {
        setProgress(null);
        setError('The client report service could not be reached. Please retry.');
      }
    } finally { if (revision.current === current) setBusy(false); }
  }

  function printReport(source: HTMLElement | null) {
    if (!source) return;
    const preview = window.open('', '_blank');
    if (!preview) return setError('Allow pop-ups to print this report.');
    preview.document.title = `${client} programme report`;
    const heading = preview.document.createElement('h1'); heading.textContent = preview.document.title;
    const content = preview.document.importNode(source, true);
    const style = preview.document.createElement('style'); style.textContent = reportStyles;
    preview.document.head.appendChild(style);
    preview.document.body.style.cssText = 'font:16px/1.6 Arial,sans-serif;max-width:900px;margin:48px auto;padding:0 24px;';
    preview.document.body.append(heading, content);
    preview.document.close(); preview.focus(); preview.print();
  }

  return <section className={`client-panel client-report-assistant${messages.length ? ' has-messages' : ''}`} aria-label={`${client} AI reports`}>
    <header className="client-chat-header"><span className="client-chat-identity"><img className="client-ai-avatar" src="/images/client-ai-mascot.png" alt="" width={32} height={32} />{client} <strong>AI assistant</strong></span>{!actionsTarget && <button type="button" onClick={newChat} aria-label="Start a new chat">New chat</button>}</header>
    {actionsTarget && createPortal(<button type="button" onClick={newChat} aria-label="Start a new chat">New chat</button>, actionsTarget)}
    {!data.totalLearners ? <div className="client-chat-welcome"><img className="client-ai-mascot" src="/images/client-ai-mascot.png" alt="AI assistant cloud mascot" width={96} height={96} /><h2>Your programme assistant</h2><p role="status">No learners have been published for {client}. AI learner reports will be available after its cohort is loaded.</p></div> : <>
      {!messages.length && <div className="client-chat-welcome"><img className="client-ai-mascot" src="/images/client-ai-mascot.png" alt="AI assistant cloud mascot" width={96} height={96} /><h2>How can I help{displayName?.trim() ? `, ${displayName.trim().split(/\s+/)[0]}` : ''}?</h2></div>}
      <div className="client-chat-conversation" ref={conversation} role="log" aria-label="Conversation" aria-live="polite">
        {messages.map((message, index) => <article key={index} className={`client-report-message ${message.role}`} aria-label={message.role === 'user' ? 'You' : 'Programme assistant'}>
          {message.role === 'assistant' ? <ClientReportView text={message.text} report={message.report} topic={message.topic} data={message.topic ? data : undefined} /> : <p>{message.text}</p>}
          {message.role === 'assistant' && <button className="client-chat-print" type="button" onClick={event => printReport(event.currentTarget.parentElement?.querySelector<HTMLElement>('.client-formatted-report') ?? null)}>Print / save report</button>}
        </article>)}
        {progress !== null && <div className={`client-chat-thinking${busy ? ' is-busy' : ''}`}>
          <img src="/images/client-ai-mascot.png" alt="" width={56} height={56} />
          <div className="client-chat-progress-copy">
            <div role="status">{busy ? 'Preparing your answer…' : 'Answer ready'}</div>
            <div className="client-chat-progress-track" role="progressbar" aria-label={busy ? 'Estimated answer progress' : 'Answer complete'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-valuetext={`${progress}%${busy ? ' estimated' : ' complete'}`}><div style={{ width: `${progress}%` }} /></div>
            <small>{progress}%{busy ? '' : ' · complete'}</small>
          </div>
        </div>}
      </div>
      <div className="client-chat-bottom">
        {error && <p className="client-chat-error" role="alert">{error}</p>}
        <form onSubmit={ask} className="client-chat-composer">
          <textarea ref={composer} aria-label="Message the client AI assistant" placeholder="Ask anything about your cohort" rows={1} maxLength={1200} value={question} onChange={event => setQuestion(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} required />
          <div className="client-chat-composer-tools"><span>Answer</span><button type="submit" aria-label="Send message" disabled={busy || !question.trim()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 11 6-6 6 6M12 5v14" /></svg></button></div>
        </form>
        <p className="client-chat-footnote">Uses only the {data.totalLearners} published learner{data.totalLearners === 1 ? '' : 's'} for {client}. Check important details in your records.</p>
      </div>
      {!messages.length && <nav className="client-chat-suggestions" aria-label="Client report suggestions">{[
        ['Published cohort snapshot', 'Summarise our published learner cohort, grouping learners by programme and enrolment status.', 'M4 19h16M7 15V9M12 15V5M17 15v-4'],
        ['Programme dates report', 'Summarise the recorded start and end dates for our programmes. Identify missing dates without inferring milestones.', 'M5 5h14v15H5zM8 3v4M16 3v4M5 10h14'],
        ['Learning activity summary', 'Summarise recorded learning activities for our published cohort. Clearly distinguish incomplete activities from missing records.', 'M5 6h14M5 12h14M5 18h14'],
        ['Learner participation brief', 'Summarise recorded quiz and exercise participation. Use attempt counts only and do not infer scores or competence.', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0'],
        ['Records needing attention', 'Identify missing programme dates and unavailable progress records in our published cohort. Do not treat missing data as zero or failure.', 'M12 3 2 21h20L12 3ZM12 9v5M12 17v1'],
        ['Client meeting briefing', 'Prepare a short client meeting briefing using only the published cohort and dashboard records, including recorded attendance where available. Do not infer absences from missing signatures or registers. Include questions to follow up with the provider.', 'M4 5h16v12H9l-5 4V5ZM8 9h8M8 13h5'],
      ].map(([title, prompt, path]) => <button type="button" key={title} onClick={() => { setQuestion(prompt); composer.current?.focus(); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={path} /></svg><span>{title}</span></button>)}</nav>}
    </>}
  </section>;
}
