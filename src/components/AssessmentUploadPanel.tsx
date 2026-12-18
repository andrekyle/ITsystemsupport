import type { UnitContent, UnitStandard } from "../types";
import { LearnerWorkbookUpload } from "./UnitBuilder";

/** Both assessment tabs use the same upload panel and generation workflow. */
export function AssessmentUploadPanel({ unit, content, hasAssessment, targetTab, hidden = false }: {
  unit: UnitStandard; content: UnitContent; hasAssessment: boolean;
  targetTab?: { id: string; title: string }; hidden?: boolean;
}) {
  return <section className={`card unit-workbook-publish${targetTab ? " custom-tab-assessment-upload" : ""}`} hidden={hidden}>
    <div className="assessment-upload-heading">
      <h2>{hasAssessment ? "Replace" : "Create"} {targetTab?.title ?? "Assessment Instrument"}</h2>
    </div>
    <LearnerWorkbookUpload unit={unit} content={content} targetTab={targetTab} />
  </section>;
}
