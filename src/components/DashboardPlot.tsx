import { Icon } from "../icons";
import { LoadingIndicator } from './LoadingIndicator';

export function DashboardPlot({ title, subtitle, rows, maximum, suffix = "", action, onAction, unavailable, loadingProgress }: {
  title: string;
  subtitle: string;
  rows: { label: string; value: number; detail?: string }[];
  maximum: number;
  suffix?: string;
  action: string;
  onAction: () => void;
  unavailable?: string;
  loadingProgress?: number;
}) {
  return <section className="dashboard-plot" aria-label={title}>
    <header className="dashboard-plot-head">
      <h2>{title}</h2>
      <span>Saved progress</span>
    </header>
    <p className="dashboard-plot-subtitle">{subtitle}</p>
    {loadingProgress !== undefined ? <LoadingIndicator page label="Loading learner module progress…" /> : unavailable ? <p className="dashboard-plot-empty" role="status">{unavailable}</p> : !rows.length ? <p className="dashboard-plot-empty" role="status">No progress records available.</p> : <div className="dashboard-progress-chart">
      {rows.map(row => {
        const filled = Math.max(0, Math.min(100, row.value / Math.max(1, maximum) * 100));
        return <div className="dashboard-progress-row dashboard-dot-column" key={row.label} title={row.detail ?? row.label}
          aria-label={`${row.detail ?? row.label}: ${row.value}${suffix}`}>
          <div className="dashboard-progress-label"><span>{row.detail ?? row.label}</span><strong>{row.value}{suffix}</strong></div>
          <div className="dashboard-progress-track" aria-hidden="true"><span style={{width: `${filled}%`}} /></div>
        </div>;
      })}
    </div>}
    <footer className="dashboard-plot-footer">
      <span><Icon name="info" size={15} />Based on saved records</span>
      <button type="button" onClick={onAction}>{action}<Icon name="chevronRight" size={14} /></button>
    </footer>
  </section>;
}
