import { useEffect, useState } from "react";
import { cloudEnabled } from "./supabase";
import { refreshCourseCatalogue } from "./sync";

/** Recheck enrolment after administrators assign a course to an open session. */
export function useCourseCatalogue() {
  const [checked, setChecked] = useState(!cloudEnabled);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!cloudEnabled) return;
    let disposed = false;
    let refreshing = false;
    const refresh = async () => {
      if (refreshing) return;
      refreshing = true;
      try {
        await refreshCourseCatalogue();
        if (!disposed) { setChecked(true); setError(""); }
      } catch (cause) {
        if (!disposed) setError(cause instanceof Error ? cause.message : "Could not check course assignments.");
      } finally { refreshing = false; }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000);
    window.addEventListener("focus", refresh);
    return () => { disposed = true; window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);
  return { checked, error };
}
