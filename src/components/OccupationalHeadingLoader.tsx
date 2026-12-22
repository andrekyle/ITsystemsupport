import { useEffect, useRef, useState } from "react";
import { activeCourse, saveCourseEdits, courseStorageKey, type CourseData } from "../data/courses";
import { completeOccupationalMetadata } from "../lib/completeOccupationalMetadata";
import { ensureCourseCovers } from "../lib/courseCovers";
import { supabase } from "../lib/supabase";
import { loadContentModel } from "../lib/tokens";
import { flushKey } from "../lib/sync";
import type { QualificationDraft } from "../lib/qualificationPack";

/** Populate heading tiles in courses created before heading imports existed. */
export function OccupationalHeadingLoader() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState<{ original: CourseData; next: CourseData } | null>(null);
  const started = useRef(false);
  useEffect(() => {
    if (!started.current) { started.current = true; void populate(); }
  }, []);
  async function populate() {
    setBusy(true); setError("");
    try {
      let plan = pending;
      if (!plan) {
        const original = activeCourse();
        const draft: QualificationDraft = {
          qualification: { title: original.meta.title, saqaId: original.meta.saqaId, nqfLevel: original.meta.nqfLevel, credits: original.meta.credits, description: original.blurb }, issues: [],
          modules: original.modules.map(module => ({ name: module.name, occupationalKind: module.occupationalKind, description: module.description || module.name, outcomes: module.outcomes || [],
            units: module.units.map(unit => ({ ...unit, description: unit.description || "", outcomes: [...(unit.outcomes || [])] })),
          })),
        };
        const session = await supabase?.auth.getSession();
        await completeOccupationalMetadata(draft, session?.data.session?.access_token, loadContentModel(), () => {}, message => setStatus(message), false);
        const next = structuredClone(original);
        next.modules.forEach((module, index) => {
          if (module.occupationalKind && !module.units.length) {
            if (draft.modules[index].units.length > 30) throw new Error("This heading has more than 30 modules. Review its curriculum grouping before saving.");
            module.units = draft.modules[index].units.map(unit => ({ ...unit, dates: "", time: original.meta.time }));
          }
        });
        plan = { original, next }; setPending(plan);
      }
      const baseline = plan.original;
      const covered = await ensureCourseCovers(plan.next, baseline, next => setPending({ original: baseline, next }), message => setStatus(message));
      const saved = saveCourseEdits(baseline, covered);
      await flushKey(courseStorageKey(saved.id), !!supabase);
      location.reload();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load the module tiles."); setBusy(false); setStatus(""); }
  }
  return <section className="card">
    <p>Preparing this heading’s learning modules from the qualification’s SAQA record.</p>
    <button type="button" className="btn ghost" disabled={busy} onClick={() => void populate()}>{busy ? "Loading module tiles…" : pending ? "Retry saving module tiles" : "Retry loading module tiles"}</button>
    {status && <p role="status">{status}</p>}{error && <p role="alert" className="auth-error">{error}</p>}
  </section>;
}
