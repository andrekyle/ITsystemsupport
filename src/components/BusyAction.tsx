import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Icon } from "../icons";

/** Yield before synchronous persistence so the browser can paint the busy state. */
export function useBusyAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  async function run(action: () => void | Promise<void>, immediate = false) {
    if (running.current) return;
    running.current = true;
    if (immediate) flushSync(() => setBusy(true));
    else setBusy(true);
    setError("");
    try {
      if (!immediate) await new Promise<void>(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
      await action();
      // Keep user-activated actions (such as opening a window) synchronous,
      // then let their feedback paint before clearing it.
      if (immediate) await new Promise<void>(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "This action could not be completed. Please try again.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { busy, error, run };
}

export function BusyLabel({ busy, label = "Save changes", busyLabel = "Saving…", icon = "save" }: {
  busy: boolean; label?: string; busyLabel?: string; icon?: string;
}) {
  return <>{busy ? <span className="action-spinner" aria-hidden="true" /> : <Icon name={icon} size={17} />}{busy ? busyLabel : label}</>;
}
