import type { ReactNode } from "react";
import { Icon } from "../icons";
import { workbookSegmentRanges } from "../lib/workbookSegments";

export interface WorkbookAnswerMark {
  awarded: number;
  maxMarks: number;
  feedback: string;
  scored?: boolean;
  correctSegments?: string[];
  incorrectSegments?: string[];
}

/** Shared by every marked workbook layout, including saved marking results. */
export function WorkbookMarkedAnswer({ answer, result }: { answer: string; result: WorkbookAnswerMark }) {
  type Range = { start: number; end: number; kind: "correct" | "incorrect" };
  const ranges: Range[] = [];
  const locate = (segments: string[], kind: Range["kind"]): Range[] =>
    workbookSegmentRanges(answer, segments).map(range => ({ ...range, kind }));
  // Merge overlapping incorrect excerpts so no learner text is duplicated.
  for (const range of locate(result.incorrectSegments ?? [], "incorrect")) {
    const previous = ranges[ranges.length - 1];
    if (previous && range.start < previous.end) previous.end = Math.max(previous.end, range.end);
    else ranges.push({ ...range });
  }
  const incorrect = [...ranges];
  const correct = locate(result.correctSegments ?? [], "correct");
  // Legacy full-score marks sometimes stored only the incorrect excerpts.
  // Recover complete unflagged lines; never infer credit from a partial score.
  if (!result.correctSegments?.length && result.maxMarks > 0 && result.awarded >= result.maxMarks) {
    let start = 0;
    for (const line of answer.split("\n")) {
      const end = start + line.length;
      if (line.trim() && !incorrect.some(range => start < range.end && end > range.start)) {
        correct.push({ start, end, kind: "correct" });
      }
      start = end + 1;
    }
  }
  for (const range of correct) {
    // A returned excerpt may cover several concepts. Keep each line's marker
    // and subtract incorrect/duplicate intervals instead of dropping the lot.
    let start = range.start;
    for (const line of answer.slice(range.start, range.end).split("\n")) {
      let pieces = [{ start, end: start + line.length, kind: "correct" as const }];
      for (const occupied of ranges) {
        pieces = pieces.flatMap(piece => {
          if (piece.start >= occupied.end || piece.end <= occupied.start) return [piece];
          return [
            ...(piece.start < occupied.start ? [{ ...piece, end: occupied.start }] : []),
            ...(piece.end > occupied.end ? [{ ...piece, start: occupied.end }] : []),
          ];
        });
      }
      ranges.push(...pieces.filter(piece => {
        const text = answer.slice(piece.start, piece.end).trim();
        return /[\p{L}\p{N}]/u.test(text) && !/^Criterion\s+\d+\s*:\s*$/i.test(text);
      }));
      start += line.length + 1;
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
  const hasCorrectConcepts = ranges.some(range => range.kind === "correct");
  const hasLegacyCredit = !!answer.trim() && !result.correctSegments?.length && result.scored !== false && result.maxMarks > 0 && result.awarded > 0;
  const creditLabel = result.scored !== false && result.maxMarks > 0 && result.awarded >= result.maxMarks
    ? "Correct answer" : hasCorrectConcepts ? "Correct concepts identified" : "Answer earned marks";
  return <div className="workbook-marked-answer" aria-label="Marked answer">{nodes}
    {(hasCorrectConcepts || hasLegacyCredit) && <span className="workbook-answer-ticks" role="img" aria-label={creditLabel} title={creditLabel}>
      <Icon name="check" size={20} /><Icon name="check" size={20} />
    </span>}
  </div>;
}
