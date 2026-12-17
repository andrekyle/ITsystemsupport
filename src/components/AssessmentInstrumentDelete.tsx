import { useState } from "react";
import type { UnitContent } from "../types";
import { deleteAssessmentInstrument } from "../lib/useBuiltUnit";
import { ConfirmModal } from "./Modal";
import { Icon } from "../icons";

export function AssessmentInstrumentDelete({ us, content }: { us: string; content: UnitContent }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const remove = async () => {
    if (busy) return;
    setBusy(true); setError("");
    try {
      await deleteAssessmentInstrument(us, content);
      setConfirming(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The Assessment Instrument could not be deleted. Please try again.");
    } finally { setBusy(false); }
  };
  return <div className="no-print">
    <button type="button" className="btn danger" disabled={busy} onClick={() => setConfirming(true)}
      aria-label={busy ? "Deleting Assessment Instrument" : "Delete Assessment Instrument"}
      title="Delete Assessment Instrument" aria-busy={busy}>
      <Icon name="trash" size={16} />
    </button>
    {error && !confirming && <p role="alert" className="auth-error">{error}</p>}
    {confirming && <ConfirmModal title="Delete Assessment Instrument?"
      message={<><p>This removes the Assessment Instrument from this unit for all learners. Saved learner answers are kept. You can upload a replacement afterward.</p>{error && <p role="alert" className="auth-error">{error}</p>}</>}
      confirmLabel={busy ? "Deleting..." : "Delete"} danger busy={busy}
      onConfirm={() => void remove()} onCancel={() => { if (!busy) setConfirming(false); }} />}
  </div>;
}
