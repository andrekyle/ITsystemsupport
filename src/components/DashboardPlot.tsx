import { Icon } from "../icons";
import { LoadingCircle } from './LoadingCircle';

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
      <span><span className="dashboard-live-dot" />Current</span>
    </header>
    <p className="dashboard-plot-subtitle">{subtitle}</p>
    {loadingProgress !== undefined ? <div className="dashboard-plot-empty"><LoadingCircle value={loadingProgress} label="Loading learner module progress" /></div> : unavailable ? <p className="dashboard-plot-empty" role="status">{unavailable}</p> : <div className="dashboard-dot-chart">
      {rows.map((row, index) => {
        const filled = Math.round(Math.max(0, Math.min(1, row.value / Math.max(1, maximum))) * 20);
        return <div className="dashboard-dot-column" key={row.label} title={row.detail ?? row.label}
          aria-label={`${row.detail ?? row.label}: ${row.value}${suffix}`}>
          <strong>{row.value}{suffix}</strong>
          <div className={`dashboard-dot-stack tone-${index % 3}`} aria-hidden="true">
            {Array.from({ length: 60 }, (_, dot) => <i key={dot} className={Math.floor(dot / 3) >= 20 - filled ? "is-filled" : undefined} />)}
          </div>
          <span>{row.label}</span>
        </div>;
      })}
    </div>}
    <footer className="dashboard-plot-footer">
      <span><Icon name="info" size={15} />Based on saved records</span>
      <button type="button" onClick={onAction}>{action}<Icon name="chevronRight" size={14} /></button>
    </footer>
  </section>;
}
