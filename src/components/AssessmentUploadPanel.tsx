import type { UnitContent, UnitStandard } from "../types";
import { LearnerWorkbookUpload } from "./UnitBuilder";

/** Both assessment tabs use the same upload panel and generation workflow. */
export function AssessmentUploadPanel({ unit, content, hasAssessment, targetTab, hidden = false, actionsTarget, onPublished }: {
  unit: UnitStandard; content: UnitContent; hasAssessment: boolean;
  targetTab?: { id: string; title: string }; hidden?: boolean; actionsTarget?: HTMLElement | null;
  onPublished?: (content: UnitContent) => void;
}) {
  return <section className={`card unit-workbook-publish${!hasAssessment ? " assessment-empty-state assessment-upload-compact" : ""}${targetTab ? " custom-tab-assessment-upload" : ""}`} hidden={hidden}>
    <LearnerWorkbookUpload unit={unit} content={content} targetTab={targetTab} actionsTarget={actionsTarget} active={!hidden} uploadArea={!hasAssessment} onPublished={onPublished} />
  </section>;
}
