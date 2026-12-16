import { Component, type ErrorInfo, type ReactNode } from "react";
import { recoverFromStaleChunk } from "../lib/chunkRecovery";

interface Props {
  children: ReactNode;
}

interface State {
  failed: boolean;
  message?: string;
}

/** Change only the remembered destination; keep the session and saved work. */
export function prepareDashboardRecovery() {
  const route = { page: "dashboard" };
  const url = new URL(window.location.href);
  url.searchParams.set("itssRoute", JSON.stringify(route));
  window.history.replaceState(route, "", `${url.pathname}${url.search}${url.hash}`);
  try { localStorage.setItem("itss.route", JSON.stringify(route)); }
  catch { /* The URL still takes precedence when storage is unavailable. */ }
}

/** Last-resort startup guard: a render error should never leave a blank app. */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(error: unknown): State {
    return { failed: true, message: error instanceof Error ? error.message : String(error) };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("ITSS Learn could not render", error, info);
    recoverFromStaleChunk(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;

    return (
      <div className="gate">
        <div className="gate-card app-recovery-card" style={{ textAlign: "center" }}>
          <h1>Let's get you back in</h1>
          <p className="sub">
            The app could not open this screen. Your saved work is still safe.
          </p>
          <button className="btn block" type="button" onClick={() => window.location.reload()}>
            Reload the app
          </button>
          <button className="btn ghost block" type="button" onClick={() => {
            prepareDashboardRecovery();
            window.location.reload();
          }}>
            Open dashboard
          </button>
          {this.state.message && <details style={{ marginTop: 16, textAlign: "left" }}>
            <summary>Error details</summary>
            <p style={{ overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>{this.state.message}</p>
          </details>}
        </div>
      </div>
    );
  }
}
