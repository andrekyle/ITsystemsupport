import type { Profile, ProgressState } from "../types";
import { useEffect } from "react";
import { findUnit } from "../data/course";
import { getContent } from "../data/content";
import { useBuiltUnit } from "../lib/useBuiltUnit";
import { PracticalTask } from "./PracticalTask";
import { TemplateLearnerWorkbook } from "./TemplateLearnerWorkbook";
import { GeneratedWorkbook } from "./GeneratedWorkbook";
import { LearnerWorkbook } from "./LearnerWorkbook";
import { Workbook114074 } from "./Workbook114074";
import { Workbook8252 } from "./Workbook8252";
import { workbooks } from "../lib/assessmentWorkbooks";

/** Display the selected learner's saved answers without writing to their progress. */
export function LearnerAssessmentGuide({ learner, progress, unitId, onReady }: { learner: Profile; progress: ProgressState; unitId: string; onReady?: () => void }) {
  const built = useBuiltUnit(unitId);
  useEffect(() => { onReady?.(); }, [unitId, progress, built, onReady]);
  const content = built?.content ?? getContent(unitId);
  const unit = findUnit(unitId)?.unit;
  const values = progress.units[unitId]?.logbook ?? {};
  const props = { profile: { ...learner, role: "Learner" as const }, values, onChange: () => {}, onSave: async () => {}, memoItems: [] };
  const uploaded = unitId === "114076" && content?.learnerWorkbook?.sourceName === "US-114076-Learner-Workbook.pdf" && !content.learnerWorkbook.replica ? undefined : content?.learnerWorkbook;
  const workbook = uploaded?.workbookTemplateBuilt ? content?.workbook : workbooks[unitId];
  let document;
  if (uploaded && !uploaded.workbookTemplateBuilt) document = <PracticalTask document={uploaded} unitId={unitId} storagePrefix="learner-workbook." presentation="workbook" {...props} />;
  else if (unitId === "114046" && !uploaded) document = <LearnerWorkbook {...props} />;
  else if (unitId === "114074" && !uploaded) document = <Workbook114074 {...props} />;
  else if (unitId === "8252" && !uploaded) document = <Workbook8252 {...props} />;
  else if (unit && workbook) document = <TemplateLearnerWorkbook workbook={workbook} unit={unit} source114076={unitId === "114076"} {...props} />;
  else if (unit && content?.workbook) document = <GeneratedWorkbook workbook={content.workbook} unit={unit} {...props} />;
  else document = <p>No assessment instrument is available for this unit.</p>;
  return <section className="learner-assessment-review" aria-label={`${learner.name}'s Assessment Instrument`}>
    <fieldset disabled className="learner-assessment-readonly" ref={element => {
      if (element) element.querySelectorAll<HTMLElement>('[contenteditable]').forEach(item => item.contentEditable = "false");
    }}>{document}</fieldset>
  </section>;
}
