import { Icon } from "../icons";
import { formatWorkbookModelAnswer } from "../lib/workbookMarking";

export function WorkbookModelAnswer({ answer }: { answer: string }) {
  const points = formatWorkbookModelAnswer(answer).split(/\n+/)
    .map(line => line.trim().replace(/^(?:[-*•]\s+|\d+[.)]\s+)/, "").replace(/\*\*([^*]+)\*\*/g, "$1"))
    .filter(Boolean);
  return <div className="workbook-model-answer no-print">
    <h4><Icon name="document" size={18} />Model answer</h4>
    {points.length ? <ul>{points.map((point, index) => <li key={index}>
      <Icon name="checkCircle" size={20} /><span>{point}</span>
    </li>)}</ul> : <p role="status">Preparing a model answer from the memo and learner guide…</p>}
  </div>;
}
