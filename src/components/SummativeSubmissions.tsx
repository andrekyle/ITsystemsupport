import { useEffect } from "react";
import type { Profile, ProgressState } from "../types";
import { MODULES } from "../data/course";
import { getContent } from "../data/content";
import { useBuiltUnit } from "../lib/useBuiltUnit";
import { UnitAssessmentDocument } from "./UnitAssessmentDocument";
import { useSummativeFeedback, useUnitTabLabels, useUnitTabLayout } from "../store";

/** Render saved learner responses inside the shared POE assessment workflow. */
export function SummativeAssessmentSource({ unitId, learner, progress, onReady }: { unitId: string; learner: Profile; progress: ProgressState; onReady: () => void }) {
  const built = useBuiltUnit(unitId);
  const content = built?.content ?? getContent(unitId);
  const [tabLayout] = useUnitTabLayout(unitId);
  const [tabLabels] = useUnitTabLabels(unitId);
  const feedback = useSummativeFeedback(learner.id, unitId);
  const unit = MODULES.flatMap(module => module.units).find(item => item.us === unitId);
  const documents = content?.editableDocuments?.filter(document => {
    const custom = tabLayout.custom.find(tab => tab.id === document.id);
    const tabId = custom ? document.id : `pdf-${document.id}`;
    return !tabLayout.hidden.includes(tabId) && /\bsummative\b/i.test(tabLabels[tabId] || custom?.title || document.title);
  }) ?? [];
  useEffect(() => {
    if (!unit || !documents.length) return;
    let secondFrame = 0;
    const firstFrame = requestAnimationFrame(() => { secondFrame = requestAnimationFrame(onReady); });
    return () => { cancelAnimationFrame(firstFrame); cancelAnimationFrame(secondFrame); };
  }, [unit, content, tabLayout, tabLabels, onReady, documents.length]);
  if (!unit || !documents.length) return <p role="status">No summative assessment document is available for this unit yet. A completed PDF can be uploaded to its evidence row.</p>;
  return <fieldset disabled className="learner-assessment-readonly" ref={element => {
    element?.querySelectorAll<HTMLElement>("[contenteditable]").forEach(node => { node.contentEditable = "false"; });
  }}>
    {documents.map(document => <UnitAssessmentDocument key={document.id} document={document} unit={unit} profile={learner}
      values={{ ...progress.units[unitId]?.logbook, ...feedback.fields }} summative
      customTab={tabLayout.custom.some(tab => tab.id === document.id)} onChange={() => {}} onSave={async () => {}} />)}
  </fieldset>;
}
