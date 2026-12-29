import type { ReactNode } from 'react';
import { Icon } from '../icons';
import { LoadingIndicator } from './LoadingIndicator';
import type { Route } from '../types';
export type CockpitMetric = { label: string; value: ReactNode; icon: string };
export function DashboardCockpit({ title, subtitle, completion, metrics, actions, updates, chart, navigate, loading = false }: {
  title: string; subtitle: string; completion: number | null; metrics: CockpitMetric[];
  actions: { label: string; icon: string; route: Route }[];
  updates: { title: string; detail: string; meta?: string; avatar?: string }[];
  chart: ReactNode; navigate: (route: Route) => void; loading?: boolean;
}) {
  const value = completion === null ? null : Math.max(0, Math.min(100, completion));
  return <section className="portal-cockpit" aria-label="Dashboard overview" aria-busy={loading}>
    <header className="cockpit-overview">
      <div className="cockpit-overview-copy"><span className="cockpit-eyebrow">Programme overview</span><h2>{title}</h2><p>{subtitle}</p></div>
      <div className="cockpit-completion"><div><span>Overall completion</span><strong>{loading ? <LoadingIndicator compact label="Loading overall completion" /> : value === null ? <span aria-label="Unavailable">&mdash;</span> : `${Math.round(value)}%`}</strong></div><div className="cockpit-completion-track" role="progressbar" aria-label="Overall completion" aria-valuemin={0} aria-valuemax={100} aria-valuenow={loading || value === null ? undefined : Math.round(value)} aria-valuetext={loading ? 'Loading' : value === null ? 'Unavailable' : undefined}><span style={{width:`${value ?? 0}%`}} /></div></div>
    </header>
    <div className="cockpit-metrics">{metrics.map(metric=><section className="cockpit-metric" key={metric.label}><div><span>{metric.label}</span><Icon name={metric.icon} size={18}/></div><strong>{loading ? <LoadingIndicator compact label={`Loading ${metric.label.toLowerCase()}`} /> : metric.value}</strong></section>)}</div>
    <nav className="cockpit-actions" aria-label="Dashboard shortcuts">{actions.map(action=><button type="button" key={action.label} onClick={()=>navigate(action.route)}><Icon name={action.icon} size={16}/><span>{action.label}</span><Icon name="chevronRight" size={13}/></button>)}</nav>
    <div className="cockpit-main"><div className="cockpit-chart">{chart}</div>
      <aside className="cockpit-updates" aria-label="Recent activity"><header><h2>Recent activity</h2><Icon name="clock" size={17}/></header>{updates.length ? updates.slice(0,5).map((update,index)=><article key={`${update.title}-${index}`}><span className="cockpit-avatar" aria-hidden="true">{update.title.split(/\s+/).slice(0,2).map(word=>word[0]).join('')}{update.avatar && <img src={update.avatar} alt="" width={28} height={28} loading="lazy" onError={event => { event.currentTarget.style.display = 'none'; }} />}</span><div><strong>{update.title}</strong><p>{update.detail}{update.meta && <small>{update.meta}</small>}</p></div></article>) : <div className="cockpit-no-updates"><Icon name="message" size={23}/><p>No recent activity</p><small>Recorded updates will appear here.</small></div>}<button className="cockpit-chat-link" type="button" onClick={()=>navigate({page:'chat'})}>Open chat<Icon name="chevronRight" size={14}/></button></aside>
    </div>
  </section>;
}
