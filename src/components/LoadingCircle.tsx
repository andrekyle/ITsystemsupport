export function LoadingCircle({ value, label = 'Loading learner data' }: { value: number; label?: string }) {
  const percent = Math.round(Math.max(0, Math.min(100, value)));
  return <div className="dashboard-loading-circle" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${percent}% of loading stages complete`}>
    <span className="dashboard-loading-ring"><svg viewBox="0 0 48 48" aria-hidden="true"><circle className="loading-ring-track" cx="24" cy="24" r="20" /><circle className="loading-ring-value" cx="24" cy="24" r="20" pathLength="100" strokeDasharray="100" strokeDashoffset={100 - percent} /></svg><span>{percent}%</span></span>
    <small>{label}</small>
  </div>;
}
