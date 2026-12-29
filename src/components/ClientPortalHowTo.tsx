import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../icons';
import { availablePortalGuides, type PortalGuide } from '../lib/clientPortalGuides';
import './client-portal-howto.css';

export function ClientPortalHowTo({ visible, regional, canManage, assistant, onNavigate }: {
  visible: boolean;
  regional: boolean;
  canManage: boolean;
  assistant: boolean;
  onNavigate: (tab: string) => void;
}) {
  const guides = availablePortalGuides(regional, canManage, assistant);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('All tasks');
  const [selectedId, setSelectedId] = useState('');
  const [followingId, setFollowingId] = useState('');
  const [step, setStep] = useState(0);
  const [minimized, setMinimized] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const selected = guides.find(guide => guide.id === selectedId);
  const following = guides.find(guide => guide.id === followingId);
  const groups = ['All tasks', ...new Set(guides.map(guide => guide.group))];
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = guides.filter(guide => (group === 'All tasks' || group === guide.group) &&
    terms.every(term => `${guide.title} ${guide.summary} ${guide.steps.join(' ')} ${guide.note ?? ''}`.toLowerCase().includes(term)));

  useEffect(() => { if (visible && selectedId) heading.current?.focus(); }, [visible, selectedId]);
  useEffect(() => {
    if (followingId) document.querySelector<HTMLButtonElement>('.client-howto-dock-toggle')?.focus();
  }, [followingId]);

  function start(guide: PortalGuide) {
    setFollowingId(guide.id); setStep(0); setMinimized(false); onNavigate(guide.tab);
  }
  function backToGuide() {
    setSelectedId(followingId); setFollowingId(''); onNavigate('help');
  }

  return <>
    {visible && <section className="client-howto-page" aria-labelledby="client-howto-title">
      <header className="client-howto-header">
        <div className="client-howto-header-icon"><Icon name="book" size={25} /></div>
        <div><span>YOUR PORTAL HANDBOOK</span><h1 id="client-howto-title">A little guidance. A lot easier.</h1><p>Find the answer, follow the steps, and get back to your day.</p></div>
      </header>
      {selected ? <article className="client-howto-article">
        <button type="button" className="client-howto-back" onClick={() => { setSelectedId(''); requestAnimationFrame(() => document.getElementById('client-howto-search')?.focus()); }}><Icon name="chevronLeft" size={15} />All guides</button>
        <span className="client-howto-eyebrow">{selected.group}{selected.management ? ' · Document managers' : ''}</span>
        <h2 ref={heading} tabIndex={-1}>{selected.title}</h2><p>{selected.summary}</p>
        <button type="button" className="client-howto-primary" onClick={() => start(selected)}>Follow in the portal<Icon name="chevronRight" size={15} /></button>
        <ol className="client-howto-steps">{selected.steps.map((text, index) => <li key={text}><span aria-hidden="true">{index + 1}</span><p>{text}</p></li>)}</ol>
        {selected.note && <aside className="client-howto-note"><strong>Good to know</strong><p>{selected.note}</p></aside>}
        <p className="client-howto-footnote">“Follow in the portal” opens the relevant section and keeps these instructions beside your work. You complete each action yourself.</p>
      </article> : <>
        <div className="client-howto-search-panel"><label className="client-howto-search" htmlFor="client-howto-search"><Icon name="search" size={18} /><input id="client-howto-search" aria-label="Search how-to guides" type="search" placeholder="Search a task, topic or keyword..." value={query} onChange={event => setQuery(event.target.value)} /></label><span>Simple steps for everyday tasks</span></div>
        <div className="client-howto-library">
        <nav className="client-howto-categories" aria-label="Guide topics"><span className="client-howto-topics-label">BROWSE BY TOPIC</span>{groups.map(item => <button type="button" key={item} aria-pressed={group === item} onClick={() => setGroup(item)}><span>{item}</span><span className="client-howto-count">{item === 'All tasks' ? guides.length : guides.filter(guide => guide.group === item).length}</span></button>)}</nav>
        <div className="client-howto-list">
        <div className="client-howto-results"><h2>{query.trim() ? 'Search results' : group === 'All tasks' ? 'Explore the guides' : group}</h2><span role="status" aria-atomic="true">{matches.length} {matches.length === 1 ? 'guide' : 'guides'} available</span></div>
        <div className="client-howto-grid">{matches.map(guide => <button type="button" key={guide.id} className="client-howto-task" onClick={() => setSelectedId(guide.id)}>
          <span className="client-howto-card-top"><span className="client-howto-eyebrow">{guide.group}</span><Icon name="book" size={18} /></span><strong>{guide.title}</strong><span className="client-howto-summary">{guide.summary}</span>{guide.management && <span className="client-howto-access">Document managers</span>}<small><span>{guide.steps.length} steps</span><span className="client-howto-read">Read guide<Icon name="chevronRight" size={14} /></span></small>
        </button>)}</div>
        {!matches.length && <div className="client-howto-empty"><h2>No matching guides</h2><p>Try a task such as “register”, “upload” or “password”, or choose another topic.</p><button type="button" onClick={() => { setQuery(''); setGroup('All tasks'); }}>Show all guides</button></div>}
        </div></div>
        <p className="client-howto-footnote">Guides reflect the features available to your account. For missing records or access, open My account → Contact Support Team.</p>
      </>}
    </section>}
    {following && createPortal(<aside className="client-howto-dock" aria-label="Task guide">
      <header><button type="button" className="client-howto-dock-toggle" aria-expanded={!minimized} onClick={() => setMinimized(value => !value)}><Icon name="book" size={16} /><span>Task guide · {step + 1} of {following.steps.length}</span><Icon name={minimized ? 'chevronUp' : 'chevronDown'} size={14} /></button><button type="button" className="client-howto-close" aria-label="Close task guide" onClick={() => { setFollowingId(''); document.querySelector<HTMLButtonElement>('[data-client-help-nav]')?.focus(); }}><Icon name="close" size={16} /></button></header>
      {!minimized && <div className="client-howto-dock-content"><strong>{following.title}</strong><p role="status" aria-live="polite" aria-atomic="true">{following.steps[step]}</p>
        <div className="client-howto-dock-actions"><button type="button" disabled={step === 0} onClick={() => setStep(value => value - 1)}>Previous</button>{step < following.steps.length - 1 ? <button type="button" className="client-howto-primary" onClick={() => setStep(value => value + 1)}>Next step<Icon name="chevronRight" size={14} /></button> : <button type="button" className="client-howto-primary" onClick={backToGuide}>Finish guide</button>}</div>
        <button type="button" className="client-howto-all-steps" onClick={backToGuide}>View all steps</button>
      </div>}
    </aside>, document.body)}
  </>;
}
