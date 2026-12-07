import type { ReactNode } from "react";
import { Icon } from "../icons";

export interface WorkbookAnswerMark {
  awarded: number;
  maxMarks: number;
  feedback: string;
  correctSegments?: string[];
  incorrectSegments?: string[];
}

/** Shared by every marked workbook layout, including saved marking results. */
export function WorkbookMarkedAnswer({ answer, result }: { answer: string; result: WorkbookAnswerMark }) {
  const ranges: Array<{ start: number; end: number; kind: "correct" | "incorrect" }> = [];
  const incorrect = result.incorrectSegments ?? [];
  // Older full-credit results may predate the segment annotations. Preserve
  // their confirmed result without treating a partial score as full credit.
  const correct = result.correctSegments?.length ? result.correctSegments
    : result.maxMarks > 0 && result.awarded >= result.maxMarks && !incorrect.length
      ? answer.split(/\n+/).map(line => line.trim()).filter(Boolean) : [];
  // Incorrect annotations take precedence if a stored result has overlaps.
  for (const [kind, segments] of [["incorrect", incorrect], ["correct", correct]] as const) {
    for (const segment of segments) {
      let from = 0;
      while (segment && from < answer.length) {
        const start = answer.indexOf(segment, from);
        if (start < 0) break;
        const end = start + segment.length;
        if (!ranges.some(range => start < range.end && end > range.start)) ranges.push({ start, end, kind });
        from = end;
      }
    }
  }
  ranges.sort((a, b) => a.start - b.start);
  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const range of ranges) {
    if (range.start > cursor) nodes.push(answer.slice(cursor, range.start));
    const text = answer.slice(range.start, range.end);
    // Keep each pair of ticks with the final word of its concept when wrapping.
    const tail = range.kind === "correct" ? text.match(/\S+\s*$/) : null;
    nodes.push(<mark className={`is-${range.kind}`} key={`${range.start}-${range.end}`}>
      {tail ? <>{text.slice(0, tail.index)}<span className="workbook-concept-tail">{tail[0]}<span className="workbook-concept-ticks" role="img" aria-label="Correct concept" title="Correct concept"><Icon name="check" size={15} /><Icon name="check" size={15} /></span></span></> : text}
    </mark>);
    cursor = range.end;
  }
  if (cursor < answer.length) nodes.push(answer.slice(cursor));
  return <div className="workbook-marked-answer" aria-label="Marked answer">{nodes}</div>;
}
