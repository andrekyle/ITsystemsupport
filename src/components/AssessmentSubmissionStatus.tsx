import type { ProgressState } from "../types";
import { getContent } from "../data/content";
import { outcomes } from "../data/workbook114046Outcomes";
import { useBuiltUnit } from "../lib/useBuiltUnit";
import { workbooks } from "../lib/assessmentWorkbooks";
import { documentCompletion, workbookCompletion } from "../lib/assessmentCompletion";
import { useUnitTabLabels, useUnitTabLayout } from "../store";
import { Icon } from "../icons";

export function AssessmentSubmissionStatus({ unitId, kind, progress, loading, error }: {
  unitId: string; kind: string; progress: ProgressState; loading: boolean; error?: string;
}) {
  const built = useBuiltUnit(unitId);
  const content = built?.content ?? getContent(unitId);
  const [layout] = useUnitTabLayout(unitId);
  const [labels] = useUnitTabLabels(unitId);
  const values = progress.units[unitId]?.logbook ?? {};
  let completion = { answered: 0, total: 0 };
  let definitionsComplete = true;
  if (kind === "summative") {
    const documents = content?.editableDocuments?.filter(document => {
      const custom = layout.custom.find(tab => tab.id === document.id);
      const id = custom ? document.id : `pdf-${document.id}`;
      return !layout.hidden.includes(id) && /\bsummative\b/i.test(labels[id] || custom?.title || document.title);
    }) ?? [];
    completion = documents.reduce((sum, document) => {
      const prefix = `editable-document.${document.id}.`;
      const next = layout.custom.some(tab => tab.id === document.id) && document.workbook
        ? workbookCompletion(document.workbook, values, prefix) : documentCompletion(document.document, values, prefix);
      if (!next.total) definitionsComplete = false;
      return { answered: sum.answered + next.answered, total: sum.total + next.total };
    }, completion);
  } else {
    const uploaded = unitId === "114076" && content?.learnerWorkbook?.sourceName === "US-114076-Learner-Workbook.pdf" && !content.learnerWorkbook.replica ? undefined : content?.learnerWorkbook;
    if (uploaded && !uploaded.workbookTemplateBuilt) completion = documentCompletion(uploaded, values, "learner-workbook.");
    else if (unitId === "114046" && !uploaded) {
      const answers = outcomes.flatMap(outcome => outcome.questions.map(question =>
        String(values[`learner-workbook.outcome-${outcome.no}.${question.id}.answer`] ?? "").trim()));
      completion = { answered: answers.filter(Boolean).length, total: answers.length };
    } else {
      const workbook = uploaded?.workbookTemplateBuilt ? content?.workbook : workbooks[unitId] ?? content?.workbook;
      const generated = (unitId === "114074" && !uploaded) || (!workbooks[unitId] && !uploaded?.workbookTemplateBuilt);
      completion = workbookCompletion(workbook, values, "", generated);
    }
  }
  const submitted = !loading && !error && definitionsComplete && completion.total > 0 && completion.answered === completion.total;
  const label = loading ? "Checking…" : error ? "Unable to verify" : submitted ? "Submitted" : "Not submitted";
  return <span className={`poe-submission-status${submitted ? " submitted" : ""}`}
    title={loading ? "Loading saved learner answers" : error || `${completion.answered} of ${completion.total} answers completed. All answers must be completed before assessment.`}>
    <Icon name={submitted ? "checkCircle" : "circle"} size={14} />
    <span>{label}</span>
  </span>;
}
