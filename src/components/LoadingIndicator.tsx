import './loading-indicator.css';

export function LoadingIndicator({ label = 'Loading learner data…', page = false, compact = false }: { label?: string; page?: boolean; compact?: boolean }) {
  return <span className={`loading-indicator${page ? ' loading-indicator-page' : ''}${compact ? ' loading-indicator-compact' : ''}`} role="status" aria-label={compact ? label : undefined}>
    <span className="loading-indicator-dots" aria-hidden="true"><span /><span /><span /></span>
    {!compact && <span>{label}</span>}
  </span>;
}
