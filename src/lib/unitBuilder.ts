import type { UnitContent, UnitStandard, LessonSection, LessonPlan, LessonPlanRow } from "../types";
import { getContent } from "../data/content";
import { lessonTableMarkdown, parseLessonTextBlocks } from "./lessonTables";
import { layoutLessonSections, normalizeLessonParagraphs, paginateLesson } from "./lessonLayout";
import { fiveResearchSelfAssessment } from "./selfAssessment114076";

export const MAX_SOURCE_LENGTH = 120_000;
export const MAX_LESSON_PLAN_LENGTH = 40_000;
export type BuildOptions = { minutes: number };
export type UnitTopic = { heading: string; paragraphs: string[]; paragraphFormats?: ("paragraph" | "subheading" | "numbered" | "bullet")[] };
const normal = (text: string) => text.replace(/\r\n?/g, "\n").replace(/\u0000/g, "").trim();

/** Join extraction artifacts such as a standalone "2." or "a)" to its text. */
function repairOrphanedParagraphs(paragraphs: string[]): string[] {
  const repaired: string[] = [];
  const append = (text: string) => {
    // Imported manuals commonly encode a definition heading and its body as
    // one long paragraph: "Medium - Medium is a means ...". Preserve both
    // text parts while turning the separator into real document structure.
    const definition = text.match(/^([^\n.!?]{2,100}?)\s+[-\u2013\u2014]\s+(.{30,})$/s);
    if (definition && /\b(?:is|are|means|refers? to|describes?)\b/i.test(definition[2].slice(0, 140))) {
      repaired.push(definition[1].trim(), definition[2].trim());
    } else repaired.push(text);
  };
  for (let index = 0; index < paragraphs.length; index++) {
    const text = paragraphs[index].trim();
    if (!text) continue;
    const markerOnly = /^(?:\d+(?:\.\d+)*[.)]?|[A-Za-z][.)]|[\u2022\u00b7*-])$/.test(text);
    const next = paragraphs[index + 1]?.trim();
    if (markerOnly && next) {
      append(`${text} ${next}`);
      index++;
      continue;
    }
    // PDF extraction can strand punctuation on its own line. Keep it with the
    // preceding paragraph without changing any substantive wording.
    if (/^[,;:!?)]$/.test(text) && repaired.length) repaired[repaired.length - 1] += text;
    else append(text);
  }
  return repaired;
}

/** Preserve the supplied words. Headings and paragraph boundaries drive structure. */
export function parseUnitSource(source: string): UnitTopic[] {
  const text = normal(source);
  if (text.length < 100) throw new Error("Add at least 100 characters of teaching content before building.");
  if (text.length > MAX_SOURCE_LENGTH) throw new Error("Split this source into a smaller document (maximum 120,000 characters).");
  const topics: UnitTopic[] = [];
  let current: UnitTopic = { heading: "Introduction", paragraphs: [] };
  const flush = () => { if (current.paragraphs.length) topics.push(current); };
  for (const block of text.split(/\n\s*\n/)) {
    const lines = block.split("\n");
    const first = lines[0].trim();
    const heading = /^(?:#{1,6}\s+|(?:lesson|section|topic|module)\s+\d+[\s:.-])/i.test(first) || (first.length < 100 && /:$/.test(first));
    if (heading) {
      flush();
      current = { heading: first.replace(/^#+\s*/, "").replace(/:$/, ""), paragraphs: [] };
      if (lines.length > 1) current.paragraphs.push(lines.slice(1).join("\n").trim());
    } else current.paragraphs.push(block.trim());
  }
  flush();
  if (!topics.length) throw new Error("No teaching paragraphs were found. Include text below each heading.");
  // Normalize, classify, measure and paginate before the renderer sees content.
  const result: UnitTopic[] = [];
  for (const topic of topics) {
    const tableAwareParagraphs = parseLessonTextBlocks(topic.paragraphs).map(block =>
      block.kind === "table" ? lessonTableMarkdown(block) : block.text
    );
    const parts = repairOrphanedParagraphs(normalizeLessonParagraphs(tableAwareParagraphs));
    result.push(...paginateLesson(topic.heading, parts));
  }
  if (result.length > 80) throw new Error("This source produces more than 80 lesson sections. Split it into smaller units.");
  return result;
}

export type UnitContentEnhancement = {
  lessonLayout?: { sectionIndex: number; paragraphStart: number; paragraphEnd: number; paragraphFormats?: ("paragraph" | "subheading" | "numbered" | "bullet")[] }[];
  logbook?: UnitContent["logbook"];
  evaluation?: UnitContent["evaluation"];
  selfAssessment?: UnitContent["selfAssessment"];
  lessonPlan?: UnitContent["lessonPlan"];
  exercises?: UnitContent["exercises"];
  questionSessions?: UnitContent["questionSessions"];
  assignments?: UnitContent["assignments"];
  quiz?: UnitContent["quiz"];
  workbook?: UnitContent["workbook"];
};

/** Apply a compact AI layout plan while copying every original paragraph verbatim. */
function lessonsFromLayout(source: LessonSection[], layout: UnitContentEnhancement["lessonLayout"]): LessonSection[] | undefined {
  if (!Array.isArray(layout) || !layout.length) return undefined;
  const slides: LessonSection[] = [];
  const nextParagraph = source.map(() => 0);
  const continuation = source.map(() => 0);
  let previousSection = -1;
  for (const item of layout) {
    if (!item || !Number.isInteger(item.sectionIndex) || !Number.isInteger(item.paragraphStart) || !Number.isInteger(item.paragraphEnd)) return undefined;
    const section = source[item.sectionIndex];
    if (!section || item.sectionIndex < previousSection || item.paragraphStart !== nextParagraph[item.sectionIndex] || item.paragraphEnd <= item.paragraphStart || item.paragraphEnd > section.paragraphs.length) return undefined;
    const part = continuation[item.sectionIndex]++;
    slides.push({
      ...section,
      heading: part ? `${section.heading} (continued ${part + 1})` : section.heading,
      paragraphs: section.paragraphs.slice(item.paragraphStart, item.paragraphEnd),
      paragraphFormats: Array.isArray(item.paragraphFormats) && item.paragraphFormats.length === item.paragraphEnd - item.paragraphStart
        ? item.paragraphFormats
        : undefined,
      flat: true,
    });
    nextParagraph[item.sectionIndex] = item.paragraphEnd;
    previousSection = item.sectionIndex;
  }
  if (source.some((section, index) => nextParagraph[index] !== section.paragraphs.length)) return undefined;
  return slides;
}

const nonemptyString = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const nonemptyArray = <T,>(value: unknown): value is T[] => Array.isArray(value) && value.length > 0;

function stableId(prefix: string, title: string, index: number): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 56);
  return `${prefix}-${index + 1}-${slug || "activity"}`;
}

function normalizeActivities<T extends { id: string; title: string; steps?: string[]; checks?: unknown[] }>(items: T[] | undefined, prefix: string): T[] | undefined {
  if (!items?.length) return items;
  return items.map((item, index) => ({ ...item, id: stableId(prefix, item.title, index) }));
}

export const STANDARD_LOGBOOK_DETAIL_FIELDS = [
  "Learner Name",
  "Qualification",
  "Group / Class",
  "Workplace Name",
  "Supervisor / Mentor",
  "Start & Completion Date",
];
export const KNOWLEDGE_MARKS = [true, false, false, true, false, false];
export const PRACTICAL_MARKS = [false, true, false, false, true, false];
export const PROJECT_MARKS = [true, true, true, true, true, true];

function evenlySpaced<T>(items: T[], limit: number): T[] {
  if (items.length <= limit) return items;
  if (limit <= 1) return items.slice(0, limit);
  return Array.from({ length: limit }, (_, index) => items[Math.round(index * (items.length - 1) / (limit - 1))]);
}

/** Build the same evidence-led logbook structure used by the authored Module 1 units. */
function logbookFromTopics(unit: UnitStandard, topics: UnitTopic[]): NonNullable<UnitContent["logbook"]> {
  const headings = [...new Set(topics.map(topic => topic.heading.trim()).filter(Boolean))];
  const knowledge = evenlySpaced(headings, 12).map(heading => ({
    text: `The learner explains ${heading.toLowerCase()} and its relevance to the unit standard.`,
    marks: KNOWLEDGE_MARKS.slice(),
  }));
  const practical = evenlySpaced(headings, Math.min(6, Math.max(1, Math.ceil(headings.length / 2)))).map(heading => ({
    text: `Apply ${heading.toLowerCase()} in a realistic workplace task and produce evidence of the completed work.`,
    marks: PRACTICAL_MARKS.slice(),
  }));
  const workplaceActivities = practical.map(row => row.text.replace(/ and produce evidence of the completed work\.$/, "."));
  const projectTitle = "Project — Workplace evidence portfolio";
  const projectText = `Complete a workplace project that demonstrates ${unit.title.toLowerCase()}. Include the work product, supporting records and a short explanation of how the requirements were met. Attach the portfolio here and mark it ${unit.us}.`;
  return normalizeLogbookSpec(unit, {
    assignmentTitle: "Assignment One",
    programme: "Information Technology — Systems Support",
    unitLabel: `${unit.us} — ${unit.title}`,
    detailFields: STANDARD_LOGBOOK_DETAIL_FIELDS,
    project: { time: "Own time", title: projectTitle, text: projectText, resource: "Logbook" },
    knowledgeQuestions: knowledge,
    practicalActivities: practical,
    workplaceActivities,
    workplaceEvidenceNote: "The workplace completes this section after observing the learner having complied with and completed the activities listed below.",
    otherActivities: [{ activity: workplaceActivities[0] ?? `Apply ${unit.title.toLowerCase()} in the workplace.`, evidence: `${projectTitle}: ${projectText}` }],
    otherEvidenceNote: "Learner evidence and experience is recorded here. Make reference to the equipment, tools, materials or systems used in these processes.",
    projectChecklist: [{ no: "1", name: unit.us }],
  })!;
}

function generatedLogbookIsUsable(logbook: UnitContent["logbook"], lesson: LessonSection[]): boolean {
  if (!logbook || !logbook.knowledgeQuestions?.length || !logbook.workplaceActivities?.length || !logbook.otherActivities?.length) return false;
  const rows = [...logbook.knowledgeQuestions, ...(logbook.practicalActivities ?? [])];
  if (rows.length > 36 || rows.some(row => !nonemptyString(row.text) || row.text.length > 360)) return false;
  if (!nonemptyString(logbook.project?.text) || logbook.project.text.length > 900) return false;
  const lessonParagraphs = lesson.flatMap(section => section.paragraphs).map(text => text.replace(/\s+/g, " ").trim()).filter(text => text.length > 180);
  const generatedText = [logbook.project.text, ...rows.map(row => row.text), ...logbook.workplaceActivities].map(text => text.replace(/\s+/g, " ").trim());
  return !generatedText.some(text => lessonParagraphs.some(paragraph => text.includes(paragraph) || paragraph.includes(text) && text.length > 180));
}

function normalizeMarks(value: unknown, fallback: boolean[]): boolean[] {
  const marks = Array.isArray(value) ? value.slice(0, 6).map(Boolean) : [];
  while (marks.length < 6) marks.push(fallback[marks.length] ?? false);
  return marks;
}

export function normalizeLogbookSpec(unit: UnitStandard, logbook: UnitContent["logbook"], options: { keepStructure?: boolean } = {}): UnitContent["logbook"] {
  if (!logbook) return logbook;
  const projectName = unit.us || logbook.unitLabel || unit.title;
  // A logbook read from the facilitator's own form keeps its detail fields and
  // project checklist; AI output is normalised to the standard layout.
  const keep = options.keepStructure === true;
  return {
    ...logbook,
    assignmentTitle: logbook.assignmentTitle?.trim() || "Assignment One",
    programme: logbook.programme?.trim() || "Information Technology - Systems Support",
    unitLabel: logbook.unitLabel?.trim() || `${unit.us} - ${unit.title}`,
    detailFields: keep && logbook.detailFields?.length ? logbook.detailFields : STANDARD_LOGBOOK_DETAIL_FIELDS,
    project: {
      time: logbook.project?.time?.trim() || "30 minutes",
      title: logbook.project?.title?.trim() || "Project",
      text: logbook.project?.text?.trim() || "Complete the workplace project and attach the evidence to this logbook.",
      resource: logbook.project?.resource?.trim() || "Logbook",
    },
    knowledgeQuestions: (logbook.knowledgeQuestions ?? []).map(row => ({
      text: row.text,
      marks: normalizeMarks(row.marks, KNOWLEDGE_MARKS),
    })),
    practicalActivities: (logbook.practicalActivities ?? []).map((row, index, rows) => ({
      text: row.text,
      marks: normalizeMarks(row.marks, rows.length === 1 ? PROJECT_MARKS : PRACTICAL_MARKS),
    })),
    workplaceActivities: logbook.workplaceActivities?.length ? logbook.workplaceActivities : (logbook.practicalActivities ?? []).map(row => row.text),
    workplaceEvidenceNote: logbook.workplaceEvidenceNote?.trim() || "The workplace completes this section after observing the learner having complied to and completed all the activities as mentioned below.",
    otherActivities: logbook.otherActivities?.length ? logbook.otherActivities : [{ activity: logbook.project?.title || "Workplace project", evidence: logbook.project?.text || "Attach the completed workplace evidence." }],
    otherEvidenceNote: logbook.otherEvidenceNote?.trim() || "Learner evidence and experience is recorded here. Make reference to equipment, tools, materials or systems that were used in these processes.",
    projectChecklist: keep && logbook.projectChecklist?.length ? logbook.projectChecklist : [{ no: "1", name: projectName }],
  };
}

function selfAssessmentFromTemplate(items: string[], us?: string): UnitContent["selfAssessment"] {
  const template = getContent("8252")?.selfAssessment;
  const assessment = {
    intro: [...(template?.intro ?? [
      "You are now ready to go through a check list. Be honest with yourself.",
      "Tick the box with either a √ or an X to indicate your response.",
    ])],
    items,
    outro: [...(template?.outro ?? [
      "You must think about any point you could not tick. Write this down as a goal.",
      "Decide on a plan of action to achieve these goals. Regularly review these goals.",
    ])],
  };
  return us === "114076" ? fiveResearchSelfAssessment(assessment) : assessment;
}

const DEFAULT_PLAN_TITLE = "Facilitator Preparation";
const DEFAULT_PLAN_START = "09:00";
const DEFAULT_PLAN_DETAILS: NonNullable<LessonPlan["details"]> = [
  { icon: "calendar", label: "Date", value: "Friday, 17 July 2026" },
  { icon: "clock", label: "Time", value: "09:00 – 14:00 · lunch 12:00 – 13:00" },
  { icon: "globe", label: "Venue", value: "Investec, Sandton, Johannesburg" },
  { icon: "presenter", label: "Facilitator", value: "Andre Snell" },
];
const DEFAULT_PLAN_PREP = [
  "Study the notes in this lesson plan carefully to ensure preparation is done before the start of classes.",
  "Study the learner materials so that you are familiar with the topics that will be covered in this part of the course.",
];
const PLAN_DETAIL_ICONS: [RegExp, string][] = [
  [/date|day/i, "calendar"],
  [/time|duration/i, "clock"],
  [/venue|location|room|site/i, "globe"],
  [/facilitator|trainer|assessor|presenter/i, "presenter"],
  [/group|class|learner|delegate/i, "people"],
  [/programme|program|course|module|unit/i, "book"],
];
const PLAN_DETAIL_KEYS = /^(date|day|time|session time|venue|location|room|facilitator|trainer|assessor|group|class|learners|duration|programme|program|course|module|unit standard)$/;
const planDetailIcon = (label: string) => PLAN_DETAIL_ICONS.find(([pattern]) => pattern.test(label))?.[1] ?? "document";
const isBreakTitle = (title: string) => /^(break|tea|coffee|comfort|lunch|refreshment)/i.test(title.trim());
const planClock = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

type PlanRowDraft = LessonPlanRow & { clock?: number };
type PlanSectionDraft = { heading?: string; startTime?: string; rows: PlanRowDraft[] };

/** Read "20 min | Meet & Greet", "09:00 – 09:20 Meet & Greet" or "09:00 Meet & Greet". */
function planRowFromHeader(line: string): PlanRowDraft | undefined {
  const range = line.match(/^(\d{1,2}):(\d{2})\s*(?:[–—-]|to)\s*(\d{1,2}):(\d{2})\s*(?:[|:–—-]\s*)?(.*)$/);
  if (range) {
    const start = Number(range[1]) * 60 + Number(range[2]);
    const minutes = Number(range[3]) * 60 + Number(range[4]) - start;
    return { clock: start, time: minutes > 0 ? `${minutes} minutes` : undefined, title: range[5].trim() };
  }
  const clock = line.match(/^(\d{1,2}):(\d{2})\s*(?:[|:–—-]\s*)?(\S.*)$/);
  if (clock) return { clock: Number(clock[1]) * 60 + Number(clock[2]), title: clock[3].trim() };
  const duration = line.match(/^(\d{1,3})\s*(min|mins|minute|minutes|hr|hrs|hour|hours)\b\s*(?:[|:–—-]\s*)?(.*)$/i);
  if (duration) {
    const minutes = /^h/i.test(duration[2]) ? Number(duration[1]) * 60 : Number(duration[1]);
    return { time: `${minutes} minutes`, title: duration[3].trim() };
  }
  return undefined;
}

const PLAN_RESOURCE_HINT = /^(?:lm|lg|learner manual|learner guide|facilitator guide|white ?board|flip ?chart|class register|register|logbook|log book|projector|data ?projector|laptop|handouts?|slides?|deck|training aids?|pp?t)\b/i;
/** Word tables put the resource cell on its own short line ("LM p4-6", "White Board"). */
const looksLikeResource = (line: string) => line.length <= 60 && (PLAN_RESOURCE_HINT.test(line) || /^p+\.?\s*\d/i.test(line));
const looksLikeTitle = (line: string) => line.length <= 90 && !/[.!?;:,]$/.test(line);

/**
 * Word and PDF lesson plans wrap inside table cells and mark cells bold. Re-join
 * lines with an unclosed bold marker ("**20" + "minutes**", or a wrapped title)
 * and drop the emphasis markers, keeping single "*" bullets intact.
 */
function normalizePlanLines(source: string): string[] {
  const merged: string[] = [];
  for (const raw of normal(source).replace(/\u00a0/g, " ").split("\n")) {
    const line = raw.trim();
    const previous = merged[merged.length - 1];
    const unclosed = previous !== undefined && ((previous.match(/\*\*/g)?.length ?? 0) % 2 === 1);
    if (unclosed && line) merged[merged.length - 1] = `${previous} ${line}`;
    else merged.push(line);
  }
  return merged.map(line => line.replace(/\*\*+/g, "").replace(/__/g, "").replace(/\s+/g, " ").trim());
}

/** Split one Markdown pipe-table row into cells, unescaping `\|` and turning `<br>` into newlines. */
export function pipeRowCells(line: string): string[] {
  const value = line.trim();
  const result: string[] = [];
  let cell = "";
  for (let index = 0; index < value.length; index++) {
    const character = value[index];
    if (character === "\\" && /[\\|]/.test(value[index + 1] ?? "")) cell += value[++index];
    else if (character === "|") { result.push(cell); cell = ""; }
    else cell += character;
  }
  result.push(cell);
  if (value.startsWith("|")) result.shift();
  if (value.endsWith("|")) result.pop();
  return result.map(text => text.replace(/\s*<br\s*\/?>\s*/gi, "\n").replace(/\*\*+/g, "").replace(/__/g, "").trim());
}

const PLAN_TABLE_HEADER = /^(?:time|times|timing|duration|minutes|mins|activity|activities|content|activity\s*\/\s*content|activity\s*&\s*content|method|methodology|facilitation|resources?|materials?|training aids?|learning materials?|notes?|lm|comments?)$/i;
/** The document's own title line ("Facilitator Preparation", "Lesson plan") names the plan. */
const PLAN_TITLE_LINE = /^(?:facilitator (?:preparation|guide|notes)|lesson plan|facilitation plan|session plan)\b/i;
export const isPlanTime = (cell: string) => {
  const flat = cell.replace(/\s+/g, " ").trim();
  return flat.length <= 40 && (/^\d{1,3}\s*(?:min|mins|minute|minutes|hr|hrs|hour|hours)\.?$/i.test(flat) || /^\d{1,2}:\d{2}(?:\s*(?:[–—-]|to)\s*\d{1,2}:\d{2})?$/.test(flat));
};
const isPlanResourceCell = (cell: string) => {
  const lines = cell.split("\n").map(line => line.trim()).filter(Boolean);
  return lines.length > 0 && lines.every(looksLikeResource);
};

/**
 * Imported Word/PowerPoint schedules arrive as Markdown pipe tables (one line per
 * row, `<br>` between cell paragraphs). Expand every schedule row back into the
 * line format the parser reads: "time | title", body lines, "Resources: …".
 * Rows spanning the table become "# " section headings; header rows are dropped.
 */
function expandPlanTables(source: string): string {
  const lines = normal(source).split("\n");
  const isTableRow = (line: string) => /^\|.*\|$/.test(line.trim());
  const isSchedule = (block: string[][]) => block.some(cells => cells.some(isPlanTime));
  const parseBlock = (start: number): { block: string[][]; end: number } => {
    const block: string[][] = [];
    let end = start;
    while (end < lines.length && isTableRow(lines[end])) {
      const cells = pipeRowCells(lines[end]);
      if (!cells.every(cell => !cell || /^:?-{2,}:?$/.test(cell))) block.push(cells);
      end++;
    }
    return { block, end };
  };
  // A Word facilitator guide carries its schedule in tables; the prose around them
  // (cover page, headers) is not part of the plan. Keep only labelled lines then.
  let hasScheduleTable = false;
  for (let index = 0; index < lines.length;) {
    if (!isTableRow(lines[index])) { index++; continue; }
    const { block, end } = parseBlock(index);
    if (isSchedule(block)) { hasScheduleTable = true; break; }
    index = end;
  }
  const keepProse = (line: string) => !hasScheduleTable
    || !line
    || /^#{1,6}\s*\S/.test(line)
    || /^[-*•·]\s/.test(line)
    || /^[A-Za-z][A-Za-z /&]{1,28}:\s*\S/.test(line)
    || (PLAN_TITLE_LINE.test(line) && line.length <= 60);
  const out: string[] = [];
  let index = 0;
  while (index < lines.length) {
    if (!isTableRow(lines[index])) {
      const line = lines[index].replace(/\*\*+/g, "").replace(/__/g, "").trim();
      if (keepProse(line)) out.push(lines[index]);
      index++;
      continue;
    }
    const { block, end } = parseBlock(index);
    index = end;
    // Only rows of a table that carries times are a schedule.
    if (!isSchedule(block)) continue;
    const roles = planColumnRoles(block);
    for (const cells of block) {
      const filled = cells.filter(Boolean);
      if (!filled.length) continue;
      if (filled.every(cell => PLAN_TABLE_HEADER.test(cell.replace(/\s+/g, " ")))) continue;
      if (filled.length === 1 && !filled[0].includes("\n") && filled[0].length <= 90 && !isPlanTime(filled[0])) {
        out.push("", `# ${filled[0]}`, "");
        continue;
      }
      // Column position decides the role; content only fills gaps (a row whose
      // time sits in another cell, or a table without a resources column).
      const timeIndex = roles.time >= 0 && isPlanTime(cells[roles.time] ?? "") ? roles.time : cells.findIndex(isPlanTime);
      const time = timeIndex >= 0 ? cells[timeIndex].replace(/\s+/g, " ").trim() : undefined;
      const rest = cells.map((cell, position) => ({ cell, position })).filter(item => item.cell && item.position !== timeIndex);
      const resources = rest.filter(item => roles.resources.includes(item.position)
        || (!roles.resources.length && isPlanResourceCell(item.cell) && item.cell.length <= 120));
      const bodies = rest.filter(item => !resources.includes(item));
      const activity = bodies.find(item => item.position === roles.activity)
        ?? (bodies.length ? bodies.reduce((best, item) => item.cell.length > best.cell.length ? item : best) : undefined);
      const activityLines = (activity?.cell ?? "").split("\n").map(text => text.trim()).filter(Boolean);
      // Other columns ("Method", "Notes") join the activity as labelled bullets so a
      // short value such as "Discussion" is never mistaken for a new activity title.
      const extraLines = bodies.filter(item => item !== activity).flatMap(item => item.cell.split("\n").map(text => text.trim()).filter(Boolean)
        .map(text => `- ${roles.labels[item.position] ? `${roles.labels[item.position]}: ` : ""}${text.replace(/^[-*•·]\s*/, "")}`));
      const resourceItems = resources.flatMap(item => item.cell.split("\n").map(text => text.trim()).filter(Boolean));
      // Two-column schedules put the resource as the last line of the activity cell.
      while (!resources.length && activityLines.length > 1 && looksLikeResource(activityLines[activityLines.length - 1])) resourceItems.unshift(activityLines.pop()!);
      const [title = "Facilitated activity", ...body] = activityLines;
      out.push("", time ? `${time} | ${title}` : title);
      [...body, ...extraLines].forEach((text, position) => {
        // Bullets attach directly; every later plain paragraph is separated by a
        // blank line so the parser keeps it as its own paragraph instead of
        // re-joining it to the line above.
        if (position > 0 && !/^[-*•·]\s/.test(text)) out.push("");
        out.push(text);
      });
      if (resourceItems.length) out.push(`Resources: ${resourceItems.join("; ")}`);
      out.push("");
    }
  }
  return out.join("\n");
}

/**
 * Which column of an imported schedule table holds the time, the activity and the
 * resources. A header row ("Time | Activity | Resources") decides when present;
 * otherwise the column that mostly holds durations is the time, the column that
 * mostly holds materials ("LM p4-6", "White Board") — or, failing that, the last
 * column — is the resources, and the widest remaining column is the activity.
 */
function planColumnRoles(block: string[][]): { time: number; activity: number; resources: number[]; labels: Record<number, string> } {
  const width = Math.max(...block.map(cells => cells.length));
  const columns = Array.from({ length: width }, (_, column) => block.map(cells => (cells[column] ?? "").trim()));
  const header = block.find(cells => {
    const filled = cells.filter(Boolean);
    return filled.length >= 2 && filled.every(cell => PLAN_TABLE_HEADER.test(cell.replace(/\s+/g, " ")));
  });
  let time = -1;
  let resources: number[] = [];
  let activity = -1;
  const labels: Record<number, string> = {};
  if (header) {
    header.forEach((cell, column) => {
      const name = cell.replace(/\s+/g, " ").trim();
      if (!name) return;
      labels[column] = name;
      if (/^(?:time|times|timing|duration|minutes|mins)$/i.test(name)) time = column;
      else if (/^(?:resources?|materials?|training aids?|learning materials?|lm)$/i.test(name)) resources.push(column);
      else if (/^(?:activity|activities|content|activity\s*\/\s*content|activity\s*&\s*content|method|methodology|facilitation)$/i.test(name) && activity < 0) activity = column;
    });
  }
  const count = (column: number, test: (cell: string) => boolean) => columns[column].filter(cell => cell && test(cell)).length;
  if (time < 0) {
    const scores = columns.map((_, column) => count(column, isPlanTime));
    const best = Math.max(...scores);
    if (best > 0) time = scores.indexOf(best);
  }
  // Rows spanning the table (section headings) leave trailing empty cells, so only
  // count columns that actually carry text somewhere.
  const textual = columns.map((_, column) => column !== time && columns[column].some(Boolean));
  if (!resources.length) {
    const scores = columns.map((_, column) => textual[column] ? count(column, cell => isPlanResourceCell(cell) && cell.length <= 120) : 0);
    const best = Math.max(...scores);
    if (best > 0) resources = [scores.indexOf(best)];
    else {
      const candidates = columns.map((_, column) => column).filter(column => textual[column]);
      if (candidates.length >= 2) resources = [candidates[candidates.length - 1]];
    }
  }
  if (activity < 0) {
    const scores = columns.map((_, column) => textual[column] && !resources.includes(column) ? columns[column].reduce((total, cell) => total + cell.length, 0) : -1);
    activity = scores.indexOf(Math.max(...scores));
  }
  return { time, activity, resources, labels };
}

/**
 * Turn pasted facilitator notes into lesson plan sections. Times may be given as
 * durations or clock times, "# " starts a new section, "-", "*" and "·" lines are
 * bullets, and short trailing lines such as "Resources: LM p4" or "LM p4-6" list
 * the materials for the activity above. Hard-wrapped lines rejoin the entry above.
 */
function parseLessonPlanContent(source: string): { title?: string; startTime?: string; details: NonNullable<LessonPlan["details"]>; prep: string[]; sections: PlanSectionDraft[] } {
  const details: NonNullable<LessonPlan["details"]> = [];
  const prep: string[] = [];
  const sections: PlanSectionDraft[] = [];
  let title: string | undefined;
  let startTime: string | undefined;
  let section: PlanSectionDraft | undefined;
  let row: PlanRowDraft | undefined;
  let prepMode = false;
  let blankBefore = false;
  let lastKind: "title" | "text" | "bullet" | "resource" | undefined;
  const openSection = (heading?: string, sectionStart?: string) => {
    section = { heading, startTime: sectionStart, rows: [] };
    sections.push(section);
    row = undefined;
    prepMode = false;
  };
  const openRow = (draft: PlanRowDraft) => {
    if (!section) openSection();
    row = draft;
    section!.rows.push(row);
    prepMode = false;
    lastKind = draft.title ? "title" : undefined;
  };

  for (const line of normalizePlanLines(expandPlanTables(source))) {
    if (!line) { blankBefore = true; continue; }
    const afterBlank = blankBefore;
    blankBefore = false;

    const heading = line.match(/^#{1,6}\s*(.+)$/);
    if (heading) {
      const value = heading[1].trim();
      const clock = value.match(/[(@]\s*(\d{1,2}:\d{2})\s*\)?$/);
      openSection(value.replace(/[(@]\s*\d{1,2}:\d{2}\s*\)?$/, "").replace(/[-–—\s]+$/, "").trim() || undefined, clock?.[1]);
      continue;
    }

    const meta = !sections.length && line.match(/^([A-Za-z][A-Za-z /&]{1,28}):\s*(.*)$/);
    if (meta) {
      const key = meta[1].trim().toLowerCase();
      const value = meta[2].trim();
      if (/^(prep|preparation|facilitator preparation|before the session)$/.test(key)) { prepMode = true; if (value) prep.push(value); continue; }
      if (/^(title|plan title|lesson plan)$/.test(key)) { if (value) title = value; continue; }
      if (/^start(\s*time)?$/.test(key)) { startTime = value.match(/\d{1,2}:\d{2}/)?.[0] ?? startTime; continue; }
      if (PLAN_DETAIL_KEYS.test(key) && value) { details.push({ icon: planDetailIcon(key), label: meta[1].trim(), value }); prepMode = false; continue; }
    }

    const bullet = line.match(/^[-*•·]\s*(.*)$/);
    const body = bullet ? bullet[1].trim() : line;
    if (bullet) {
      if (prepMode && !sections.length) { if (body) prep.push(body); lastKind = "bullet"; continue; }
      if (row) { row.bullets = [...(row.bullets ?? []), body]; lastKind = "bullet"; continue; }
      if (!body) { lastKind = undefined; continue; }
    }

    const listed = body.match(/^(?:resources?|materials?|training aids?)\s*:\s*(.+)$/i);
    if (listed && row) {
      row.resources = [...(row.resources ?? []), ...listed[1].split(/[;,]/).map(item => item.trim()).filter(Boolean)];
      lastKind = "resource";
      continue;
    }

    // A standalone "Unit Standard 1234" line before any activity is the document's own
    // cover heading (Word exports it bold on its own row); the section already gets this
    // heading automatically, so drop the line instead of turning it into a spurious row.
    if (!row && !sections.length && /^unit standard\s+\S/i.test(body)) { continue; }
    // The document's own title line ("Facilitator Preparation", "Lesson plan") names the plan;
    // further cover lines of that kind are dropped rather than becoming activities.
    if (!row && !sections.length && PLAN_TITLE_LINE.test(body) && body.length <= 60) { title ??= body; continue; }

    const header = planRowFromHeader(body);
    if (header) { openRow(header); continue; }
    if (prepMode && !sections.length) { prep.push(body); lastKind = "text"; continue; }
    if (!row) { openRow({ title: body }); continue; }

    // A line that is not separated by a blank continues the entry it follows.
    if (!afterBlank && lastKind === "bullet" && row.bullets?.length) {
      row.bullets[row.bullets.length - 1] = `${row.bullets[row.bullets.length - 1]} ${body}`.trim();
      continue;
    }
    if (!afterBlank && lastKind === "text" && row.text?.length) {
      row.text[row.text.length - 1] = `${row.text[row.text.length - 1]} ${body}`.trim();
      continue;
    }
    if (!row.title) { row.title = body; lastKind = "title"; continue; }
    if (afterBlank && looksLikeResource(body)) { row.resources = [...(row.resources ?? []), body]; lastKind = "resource"; continue; }
    if (afterBlank && (row.text?.length || row.bullets?.length || row.resources?.length) && looksLikeTitle(body)) { openRow({ title: body }); continue; }
    row.text = [...(row.text ?? []), body];
    lastKind = "text";
  }

  const cleaned: PlanSectionDraft[] = [];
  for (const [index, draft] of sections.entries()) {
    // Word bullets arrive as a marker line followed by the wrapped text, so an
    // empty bullet only survives when the cell itself was empty.
    for (const item of draft.rows) {
      item.bullets = item.bullets?.map(entry => entry.trim()).filter(Boolean);
      item.text = item.text?.map(entry => entry.trim()).filter(Boolean);
      if (!item.bullets?.length) delete item.bullets;
      if (!item.text?.length) delete item.text;
    }
    const rows = draft.rows.filter(item => item.title.trim() || item.text?.length || item.bullets?.length);
    if (!rows.length) continue;
    rows.forEach((item, position) => {
      const next = rows[position + 1];
      if (!item.time && item.clock !== undefined && next?.clock !== undefined && next.clock > item.clock) item.time = `${next.clock - item.clock} minutes`;
    });
    if (rows[0].clock !== undefined) {
      const value = planClock(rows[0].clock);
      if (!index) startTime ??= value;
      else draft.startTime ??= value;
    }
    cleaned.push({
      heading: draft.heading,
      startTime: draft.startTime,
      rows: rows.map(({ clock: _clock, ...item }) => ({
        ...item,
        title: item.title.trim() || "Facilitated activity",
        ...(item.break || isBreakTitle(item.title) ? { break: true } : {}),
      })),
    });
  }
  return { title, startTime, details, prep, sections: cleaned };
}

/** Build the lesson plan tab from administrator-supplied facilitator notes. */
export function lessonPlanFromSource(unit: UnitStandard, source: string): LessonPlan | undefined {
  const parsed = parseLessonPlanContent(source);
  if (!parsed.sections.length) return undefined;
  const template = getContent("8252")?.lessonPlan;
  return {
    title: parsed.title ?? template?.title ?? DEFAULT_PLAN_TITLE,
    startTime: parsed.startTime ?? template?.startTime ?? DEFAULT_PLAN_START,
    details: parsed.details.length ? parsed.details : structuredClone(template?.details ?? DEFAULT_PLAN_DETAILS),
    prep: parsed.prep.length ? parsed.prep : structuredClone(template?.prep ?? DEFAULT_PLAN_PREP),
    sections: parsed.sections.map(section => ({
      ...section,
      heading: section.heading ?? (parsed.sections.length === 1 ? `Unit Standard ${unit.us}` : undefined),
    })),
  };
}

/** Keep an AI-written lesson plan when it has usable rows, otherwise fall back to the template. */
function lessonPlanFromEnhancement(plan: UnitContent["lessonPlan"], unit: UnitStandard): LessonPlan | undefined {
  const sections = (plan?.sections ?? [])
    .filter(section => Array.isArray(section?.rows))
    .map(section => ({
      heading: nonemptyString(section.heading) ? section.heading.trim() : undefined,
      startTime: nonemptyString(section.startTime) && /^\d{1,2}:\d{2}$/.test(section.startTime.trim()) ? section.startTime.trim() : undefined,
      rows: section.rows.filter(row => nonemptyString(row?.title)).map(row => {
        const text = (row.text ?? []).filter(nonemptyString).map(item => item.trim());
        const bullets = (row.bullets ?? []).filter(nonemptyString).map(item => item.trim());
        const resources = (row.resources ?? []).filter(nonemptyString).map(item => item.trim());
        return {
          ...(nonemptyString(row.time) ? { time: row.time.trim() } : {}),
          title: row.title.trim(),
          ...(row.break === true || isBreakTitle(row.title) ? { break: true } : {}),
          ...(text.length ? { text } : {}),
          ...(bullets.length ? { bullets } : {}),
          ...(resources.length ? { resources } : {}),
        };
      }),
    }))
    .filter(section => section.rows.length);
  if (sections.reduce((count, section) => count + section.rows.length, 0) < 3) return undefined;
  // A lesson plan is a concise facilitation schedule, not a second copy of the
  // learner manual. Reject verbose AI plans so the compact local template is
  // used instead of pouring lesson paragraphs into schedule cells.
  const instructionalRows = sections.flatMap(section => section.rows).filter(row => !row.break);
  const isVerbose = instructionalRows.some(row => {
    const items = [...(row.text ?? []), ...(row.bullets ?? [])];
    const administrative = /room set|meet|greet|alignment|register|welcome/i.test(row.title);
    return (!administrative && (row.text?.length ?? 0) > 0)
      || items.length > 3
      || items.some(item => item.length > 280)
      || items.join(" ").length > 500;
  });
  if (isVerbose || instructionalRows.length > 12 || JSON.stringify(sections).length > 6000) return undefined;
  const template = getContent("8252")?.lessonPlan;
  const details = (plan?.details ?? [])
    .filter(detail => nonemptyString(detail?.label) && nonemptyString(detail?.value))
    .map(detail => ({ icon: planDetailIcon(detail.label), label: detail.label.trim(), value: detail.value.trim() }));
  const prep = (plan?.prep ?? []).filter(nonemptyString).map(item => item.trim());
  return {
    title: nonemptyString(plan?.title) ? plan!.title.trim() : template?.title ?? DEFAULT_PLAN_TITLE,
    startTime: nonemptyString(plan?.startTime) && /^\d{1,2}:\d{2}$/.test(plan!.startTime!.trim()) ? plan!.startTime!.trim() : template?.startTime ?? DEFAULT_PLAN_START,
    details: details.length ? details : structuredClone(template?.details ?? DEFAULT_PLAN_DETAILS),
    prep: prep.length ? prep : structuredClone(template?.prep ?? DEFAULT_PLAN_PREP),
    sections: sections.map((section, index) => ({
      ...section,
      heading: section.heading ?? (index === sections.length - 1 && sections.length > 1 ? `Unit Standard ${unit.us}` : undefined),
    })),
  };
}

function lessonPlanFromTemplate(unit: UnitStandard, topics: UnitTopic[], minutes: number): UnitContent["lessonPlan"] {
  const template = getContent("8252")?.lessonPlan;
  const headings = [...new Set(topics.map(topic => topic.heading.replace(/\s*(?:—|\(|-)\s*continued(?:\s+\d+)?\)?$/i, "").trim()))];
  // Pagination must not turn one manual topic into dozens of schedule rows.
  const groupSize = Math.max(1, Math.ceil(headings.length / 8));
  const groups = Array.from({ length: Math.ceil(headings.length / groupSize) }, (_, index) => headings.slice(index * groupSize, (index + 1) * groupSize));
  const breakMinutes = minutes >= 180 ? 10 : 0;
  const lunchMinutes = minutes >= 300 ? 45 : 0;
  const teachingMinutes = minutes - 25 - breakMinutes - lunchMinutes;
  const topicMinutes = Math.floor(teachingMinutes / groups.length);
  const topicRows = groups.map((group, index) => {
    const heading = group.length === 1 ? group[0] : `Topics ${index * groupSize + 1}-${index * groupSize + group.length}`;
    return {
      time: `${topicMinutes + (index < teachingMinutes % groups.length ? 1 : 0)} minutes`,
      title: `${heading} — Facilitator & Class`,
      bullets: [
        "Explain key ideas with a workplace example.",
        "Invite questions and check understanding.",
      ],
      resources: [`Learner manual - ${group.length === 1 ? heading : `sections ${index * groupSize + 1}-${index * groupSize + group.length}`}`],
    };
  });
  const startTime = template?.startTime ?? DEFAULT_PLAN_START;
  const [hour, minute] = startTime.split(":").map(Number);
  const timeSummary = minutes < 1440
    ? `${startTime} - ${planClock(hour * 60 + minute + minutes)} (${minutes} minutes)`
    : `${minutes} minutes, starting ${startTime}`;
  return {
    title: template?.title ?? DEFAULT_PLAN_TITLE,
    startTime,
    details: structuredClone(template?.details ?? DEFAULT_PLAN_DETAILS).map(detail =>
      /^time$/i.test(detail.label) ? { ...detail, value: timeSummary }
        : /^duration$/i.test(detail.label) ? { ...detail, value: `${minutes} minutes` } : detail),
    prep: structuredClone(template?.prep ?? DEFAULT_PLAN_PREP),
    sections: [
      { rows: [
        { title: "Room Set Up", text: ["Check venue, equipment and learning materials."] },
        { time: "10 minutes", title: "Meet, Greet & Seat", bullets: ["Take attendance and introduce the session."], resources: ["Class register"] },
      ] },
      {
        heading: `Unit Standard ${unit.us}`,
        rows: [
          {
            time: "5 minutes",
            title: "Index & Unit Standard Alignment — Facilitator",
            bullets: ["Confirm outcomes, evidence requirements and the session agenda."],
            resources: ["Unit standard", "Learner manual"],
          },
          ...topicRows.slice(0, Math.max(1, Math.ceil(topicRows.length / 2))),
          ...(breakMinutes ? [{ time: `${breakMinutes} minutes`, title: "Break", break: true }] : []),
          ...topicRows.slice(Math.max(1, Math.ceil(topicRows.length / 2))),
          ...(lunchMinutes ? [{ time: `${lunchMinutes} minutes`, title: "Lunch", break: true }] : []),
          {
            time: "5 minutes",
            title: "Self-Assessment — Learners individually",
            bullets: [
              "Complete the competence checklist and identify support needs.",
            ],
            resources: ["Self assessment"],
          },
          {
            time: "3 minutes",
            title: "Parking Bay — Facilitator",
            bullets: [
              "Resolve outstanding questions.",
            ],
            resources: ["White Board"],
          },
          {
            time: "2 minutes",
            title: "Closing — Facilitator",
            bullets: [
              "Confirm evidence submissions and next steps.",
            ],
          },
        ],
      },
    ],
  };
}

export function mergeUnitContentEnhancement(base: UnitContent, enhancement: UnitContentEnhancement, unit: UnitStandard): UnitContent {
  const next = structuredClone(base);
  const generatedLessons = lessonsFromLayout(next.lesson, enhancement.lessonLayout);
  if (generatedLessons) next.lesson = layoutLessonSections(generatedLessons);
  if (generatedLogbookIsUsable(enhancement.logbook, next.lesson)) next.logbook = normalizeLogbookSpec(unit, enhancement.logbook);
  next.evaluation = undefined;
  if (enhancement.selfAssessment?.items?.length) next.selfAssessment = selfAssessmentFromTemplate(enhancement.selfAssessment.items, unit.us);
  if (enhancement.lessonPlan?.sections?.length) {
    const generatedPlan = lessonPlanFromEnhancement(enhancement.lessonPlan, unit);
    if (generatedPlan) next.lessonPlan = generatedPlan;
  }
  if (nonemptyArray(enhancement.exercises)) next.exercises = enhancement.exercises;
  if (nonemptyArray(enhancement.questionSessions)) next.questionSessions = enhancement.questionSessions;
  if (nonemptyArray(enhancement.assignments)) next.assignments = enhancement.assignments;
  if (nonemptyArray(enhancement.quiz)) next.quiz = enhancement.quiz;
  if (!next.learnerWorkbook && enhancement.workbook?.outcomes?.length) next.workbook = enhancement.workbook;
  next.lesson = next.lesson.map(section => ({ ...section, slideQuiz: undefined, quizGate: undefined }));
  validateUnitContent(next);
  return next;
}
export function buildUnitContent(unit: UnitStandard, source: string, options: BuildOptions): UnitContent {
  const topics = parseUnitSource(source);
  // Use the same section-title/lesson-flat layout as the completed report unit.
  // A source topic is a section, not a new lesson with a repeated banner.
  const lesson: LessonSection[] = topics.map(topic => ({ ...topic, icon: "presenter", flat: true }));
  const goals = topics.map(t => `Explain and apply ${t.heading.toLowerCase()}, using examples from the supplied material.`);
  const workbookOutcomes = topics.slice(0, 8).map((topic, index) => ({
    id: `outcome-${index + 1}`,
    specificOutcome: index + 1,
    title: topic.heading,
    learningOutcomes: [`Explain and apply ${topic.heading.toLowerCase()}.`],
    questions: [{
      id: `task-${index + 1}`,
      task: index + 1,
      text: `Explain and apply ${topic.heading.toLowerCase()} using the supplied learning material.`,
      marks: 5,
    }],
  }));
  const exercises = topics.slice(0, 8).map((topic, index) => ({
    id: stableId("generated-activity", topic.heading, index),
    title: topic.heading,
    task: `Complete the activity on ${topic.heading.toLowerCase()}.`,
    scenario: topic.paragraphs.slice(0, 1),
    steps: [`Explain ${topic.heading.toLowerCase()} and show how it applies in the workplace.`],
  }));
  const quiz = topics.slice(0, Math.min(5, topics.length)).map((topic, index) => {
    const distractors = topics.filter((_, topicIndex) => topicIndex !== index).map(item => item.heading).slice(0, 3);
    while (distractors.length < 3) distractors.push(["A topic not covered by this unit", "An unrelated administrative process", "A separate qualification requirement"][distractors.length]);
    const answer = index % 4;
    const options = [...distractors];
    options.splice(answer, 0, topic.heading);
    const evidence = topic.paragraphs[0]?.replace(/\s+/g, " ").trim();
    return { q: `Which unit topic best matches this description: ${evidence?.slice(0, 180) || topic.heading}?`, options, answer, explain: `The description is taken from the ${topic.heading} section of the supplied material.` };
  });
  return {
    lesson, exercises,
    questionSessions: [],
    assignments: [{ id: "built-workplace-project", title: `Workplace project: ${unit.title}`, brief: "Choose a realistic unit of work relevant to this learning material. Prepare a practical plan and explain your decisions using the source.", requirements: goals.concat(["Document assumptions, resources, dependencies and delivery risks.", "Submit your plan, supporting evidence and a short reflection on the result."]), evidence: "A completed workplace plan, supporting calculations or records, and a reflection reviewed by your facilitator." }],
    quiz,
    logbook: logbookFromTopics(unit, topics),
    selfAssessment: selfAssessmentFromTemplate(goals.map(g => `I am able to ${g.charAt(0).toLowerCase()}${g.slice(1)}`), unit.us),
    lessonPlan: lessonPlanFromTemplate(unit, topics, options.minutes),
    workbook: { title: "Assessment Instrument", outcomes: workbookOutcomes },
  };
}

/** Validate the editable pack before replacing any saved content. */
export function validateUnitContent(content: UnitContent, requireComplete = true): void {
  const nonempty = (s: unknown) => typeof s === "string" && s.trim().length > 0;
  const hasOriginalPdf=[content.learnerGuide,content.learnerWorkbook,content.practicalTask,...(content.editableDocuments??[]).map(item=>item.document)].some(document=>document?.replica?.pages.length);
  if(hasOriginalPdf)requireComplete=false;
  if (requireComplete && (!content.lesson?.length || !content.assignments?.length)) throw new Error("Keep at least one lesson and assignment.");
  for (const s of content.lesson) if (!nonempty(s.heading) || !s.paragraphs?.some(nonempty)) throw new Error("Every lesson needs a title and teaching text.");
  for (const q of [...content.quiz, ...content.lesson.flatMap(s => s.slideQuiz ?? []), ...(content.quizzes ?? []).flatMap(q => q.questions)]) {
    if (!nonempty(q.q) || q.options?.length < 2 || !q.options.every(nonempty) || !Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length || !nonempty(q.explain)) throw new Error("Every quiz question needs text, answer options, a valid correct answer and an explanation.");
  }
  for (const list of [content.exercises, content.assignments, content.questionSessions ?? [], content.quizzes ?? []]) {
    const ids = list.map(item => item.id);
    if (ids.some(id => !nonempty(id)) || new Set(ids).size !== ids.length) throw new Error("Activities and quizzes must have unique IDs.");
  }
  if (requireComplete && (!content.logbook || !content.lessonPlan?.sections.length || !content.selfAssessment?.items.length)) throw new Error("Logbook, lesson plan and self assessment must all have content.");
  if (content.workbook) {
    if (!nonempty(content.workbook.title) || !content.workbook.outcomes.length) throw new Error("The assessment instrument needs a title and at least one specific outcome.");
    const outcomeIds = content.workbook.outcomes.map(outcome => outcome.id);
    if (outcomeIds.some(id => !nonempty(id)) || new Set(outcomeIds).size !== outcomeIds.length) throw new Error("Workbook outcomes need unique IDs.");
    const taskNumbers = content.workbook.outcomes.flatMap(outcome => outcome.questions.map(question => question.task));
    if (new Set(taskNumbers).size !== taskNumbers.length) {
      const repeated=[...new Set(taskNumbers.filter((task,index)=>taskNumbers.indexOf(task)!==index))];
      throw new Error(`The PDF repeats task number${repeated.length===1?"":"s"} ${repeated.join(", ")} in more than one outcome. Generate the workbook again so each activity can receive a unique internal number.`);
    }
    for (const outcome of content.workbook.outcomes) {
      if (!Number.isInteger(outcome.specificOutcome) || outcome.specificOutcome < 1 || !nonempty(outcome.title) || !outcome.questions.length) throw new Error("Every workbook outcome needs a number, title and question.");
      const questionIds = outcome.questions.map(question => question.id);
      if (questionIds.some(id => !nonempty(id)) || new Set(questionIds).size !== questionIds.length) throw new Error("Workbook questions need unique IDs within each outcome.");
      for (const question of outcome.questions) {
        if (!Number.isInteger(question.task) || question.task < 1 || !nonempty(question.text) || !Number.isFinite(question.marks) || question.marks < 0) throw new Error("Every workbook question needs a task number, text and a non-negative mark.");
      }
    }
  }
  const customTabs = content.customTabs ?? [];
  if (customTabs.some(tab => !nonempty(tab.id) || !nonempty(tab.title)) || new Set(customTabs.map(tab => tab.id)).size !== customTabs.length) throw new Error("Each custom tab needs a title and a unique ID.");
  const documents = [content.practicalTask, content.learnerWorkbook, content.learnerGuide, ...(content.editableDocuments ?? []).map(item => item.document)].filter(document => document !== undefined);
  for (const document of documents) {
    if (document.replica) {
      const replica=document.replica;
      if (!nonempty(document.title) || !replica.pages.length || replica.pages.length !== document.sourcePageCount) throw new Error("Every converted PDF must preserve all source pages.");
      if (replica.pages.some(page => !nonempty(page.src) || page.width <= 0 || page.height <= 0 || (replica.display === "digital" && !page.layer?.text.length))) throw new Error("A converted PDF page is missing its source or HTML text.");
      const fields=replica.sections.flatMap(section=>section.fields);
      if (new Set(fields.map(field=>field.id)).size!==fields.length) throw new Error("PDF fields need unique IDs.");
      for (const field of fields) {
        const placement=field.placement;
        if (!placement || !Number.isInteger(placement.page) || placement.page<1 || placement.page>replica.pages.length) throw new Error("A PDF field is not on an original page.");
        for (const box of [placement.box,...placement.options]) {
          if (box && (![box.x,box.y,box.w,box.h].every(Number.isFinite) || box.x<0 || box.y<0 || box.w<=0 || box.h<=0 || box.x+box.w>1.001 || box.y+box.h>1.001)) throw new Error("A PDF field lies outside its original page.");
        }
      }
      continue;
    }
    if (!nonempty(document.title) || !document.sections?.length) throw new Error("Every uploaded document needs a title and at least one section.");
    const sectionIds = document.sections.map(section => section.id);
    if (sectionIds.some(id => !nonempty(id)) || new Set(sectionIds).size !== sectionIds.length) throw new Error("Practical-task sections need unique IDs.");
    for (const section of document.sections) {
      if (!nonempty(section.title)) throw new Error("Every practical-task section needs a title.");
      const ids = [...(section.fields ?? []).map(field => field.id), ...(section.items ?? []).map(item => item.id), ...(section.blocks ?? []).flatMap(block =>
        block.kind === "field" ? [block.field.id] : block.kind === "item" ? [block.item.id] : block.kind === "table" ? [block.id] : []
      )];
      if (ids.some(id => !nonempty(id)) || new Set(ids).size !== ids.length) throw new Error("Practical-task fields need unique IDs within each section.");
      if (document.sourceText !== undefined && !section.blocks?.length) throw new Error("Every source-document section needs ordered content.");
      for (const block of section.blocks ?? []) {
        if (block.kind === "field" && !nonempty(block.field.label)) throw new Error("An uploaded document field needs its source label.");
        if (block.kind === "item" && !nonempty(block.item.text)) throw new Error("An uploaded document paragraph is missing.");
        if (block.kind === "page" && (!Number.isInteger(block.number) || block.number < 1)) throw new Error("Source page numbers must be positive integers.");
        if (block.kind === "table" && (!nonempty(block.id) || !block.headers.length || !block.rows.length || block.rows.some(row => row.length !== block.headers.length))) throw new Error("An uploaded document table has incomplete rows or columns.");
      }
    }
    if (document.sourcePageCount !== undefined) {
      const pages = document.sections.flatMap(section => section.blocks ?? []).filter(block => block.kind === "page");
      if (pages.length !== document.sourcePageCount || pages.some((page, index) => page.number !== index + 1)) throw new Error("The converted document does not contain every source page in order.");
    }
  }
  const editableDocuments = content.editableDocuments ?? [];
  if (new Set(editableDocuments.map(document => document.id)).size !== editableDocuments.length) throw new Error("Editable PDF tabs need unique IDs.");
  for (const editable of editableDocuments) {
    if (!nonempty(editable.id) || !nonempty(editable.title) || !nonempty(editable.sourceName)) throw new Error("Every editable PDF tab needs a title and source file name.");
    if (!editable.document?.sections?.length) throw new Error(`The editable ${editable.title} tab needs at least one section.`);
  }
}
