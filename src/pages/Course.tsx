import "./unit-assessment-empty.css";
import "./notes-upload-tile.css";
import "./lesson-evaluation.css";
import { DocumentActionsTargetContext } from "../components/DocumentActions";
import { restore9533Summative } from "../lib/assessmentSections";
import { Assessment8968 } from "../components/Assessment8968";
import { usesAssessment8968 } from "../lib/assessment8968";
import { isAdminRole } from "../types";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import React from "react";
import { flushSync } from "react-dom";
import JSZip from "jszip";
import { Icon } from "../icons";
import type { Exercise, ExerciseCheck, LessonFigure, LessonPlan, LessonPlanRow, LessonSection, LogbookSpec, PoeDoc, ProgressState, Profile, QuizQuestion, Role, Route, UnitActivity, UnitContent, UnitStandard } from "../types";
import { UNIT_ACTIVITIES, isStaff } from "../types";
import { hasFormativeEvidence } from "../lib/academicEvidence";
import { COURSE_BLURB, COURSE_META, MODULES, MODULE_FLOW, PROGRAMME_ABOUT, PROGRAMME_PURPOSE, TOTAL_UNITS, WHAT_YOULL_LEARN, findModule, findUnit, isSaqaUnit, usLabel } from "../data/course";
import { activeCourse, activeCourseId, courseStorageKey, deleteCustomCourse, type CourseData } from "../data/courses";
import { STANDARD_UNIT_TABS } from "../lib/unitTabs";
import { PresentationEmptyState, PresentationPanel } from "../components/PresentationPanel";
import { assessmentGuideLabel } from "../lib/assessmentGuideLabel";
import { unitRequiresLogbook } from "../lib/logbookRequirements";
import { UnitTabButton } from "../components/UnitTabButton";
import { useUnitTabLabels, useUnitTabLayout } from "../store";
import { UnitCardBanner } from "../components/UnitCardBanner";
import { UnitCardHeading } from "../components/UnitCardHeading";
import { ModuleTileGenerator } from "../components/ModuleTileGenerator";
import { UnitLiveActions } from "../components/ModuleUnitsLive";
import { CourseCreator } from "../components/CourseCreator";
import { useInlineCourse } from "../components/useInlineCourse";
import { courseScopedKey, courseScopedUnit } from "../lib/courseScope";
import { createLessonStorage } from "../lib/lessonStorage";
import { flushValue } from "../lib/sync";
import { TENANT_ID } from "../lib/tenant";
import { Select } from "../components/Select";
import { GLOSSARY, getContent } from "../data/content";
import { FIGURE_DEFAULTS as BASE_FIGURE_DEFAULTS } from "../data/figureDefaults";
import { HWSW_SLIDE_FIGURES } from "../data/hwswSlideFigures";
const FIGURE_DEFAULTS = { ...BASE_FIGURE_DEFAULTS, ...HWSW_SLIDE_FIGURES };
import { flushProgress, loadProgress, moduleCompletion, unitCompletion, readCourseWideSlides, useDeckOverrides, useLessonEdits, useLessonFigures, useNotes, usePlanSlides, useSharedSettings, useWorkbookMemo } from "../store";
import { Bar, Ring } from "../components/Ring";
import { Quiz, seededQuizOptionOrder, seededShuffle } from "../components/Quiz";
import { Logbook } from "../components/Logbook";
import { ConfirmModal, Modal } from "../components/Modal";
import { SlideEditableText } from "../components/SlideEditableText";
import { SlideTextToolbar } from "../components/SlideTextToolbar";
import { LessonVideoEditor, LessonVideos } from "../components/LessonVideos";
import { videoEngagementKey, videoQuizId } from "../lib/videoLearning";
import { fiveResearchSelfAssessment } from "../lib/selfAssessment114076";
import { isRichText, richTextHtml, saveRichText, plainSlideText, sanitizeSlideHtml, hydrateSlideImages, normalizeSlideDocument, inlineFigureReferences } from "../lib/slideRichText";
import { SlideViewer } from "../components/SlideViewer";
import { UnitBuilder, BuiltUnitDownloads, LessonPlanBuilder, LogbookBuilder, LearnerGuideUpload, effectiveBuiltContent } from "../components/UnitBuilder";
import { CourseResourceFolders } from "../components/CourseResourceFolders";
import { OccupationalHeadingLoader } from "../components/OccupationalHeadingLoader";
import { AssessmentInstrumentDelete } from "../components/AssessmentInstrumentDelete";
import { CustomTabPdfUpload, isCustomAssessmentTab } from "../components/CustomTabPdfUpload";
import { AssessmentUploadPanel } from "../components/AssessmentUploadPanel";
import { lessonEditsAfterInsert, lessonEditsAfterSplit } from "../lib/lessonSectionEdits";
import { InlineText, InlineIconBtn } from "../components/InlineText";
import { ActivityQuestionEditor } from "../components/ActivityQuestionEditor";
import { applyActivityOverrides } from "../lib/activityOverrides";
import { UnitContentEditor } from "../components/UnitContentEditor";
import { PracticalTask } from "../components/PracticalTask";
import { LearnerWorkbook, WORKBOOK_114046_BLUEPRINT } from "../components/LearnerWorkbook";
import { TemplateLearnerWorkbook } from "../components/TemplateLearnerWorkbook";
import { WORKBOOK_MEMO_114076 } from "../data/workbookMemo114076";
import { WORKBOOK_114076 } from "../data/workbook114076";
import { Workbook114074 } from "../components/Workbook114074";
import { WORKBOOK_114074 } from "../data/workbook114074";
import { WORKBOOK_10135 } from "../data/workbook10135";
import { WORKBOOK_MEMO_10135 } from "../data/workbookMemo10135";
import { WORKBOOK_114055 } from "../data/workbook114055";
import { WORKBOOK_MEMO_114055 } from "../data/workbookMemo114055";
import { WORKBOOK_114050 } from "../data/workbook114050";
import { WORKBOOK_MEMO_114050 } from "../data/workbookMemo114050";
import { WORKBOOK_114051 } from "../data/workbook114051";
import { WORKBOOK_MEMO_114051 } from "../data/workbookMemo114051";
import { WORKBOOK_114059 } from "../data/workbook114059";
import { WORKBOOK_MEMO_114059 } from "../data/workbookMemo114059";
import { WORKBOOK_114183 } from "../data/workbook114183";
import { WORKBOOK_MEMO_114183 } from "../data/workbookMemo114183";
import { WORKBOOK_114058 } from "../data/workbook114058";
import { WORKBOOK_MEMO_114058 } from "../data/workbookMemo114058";
import { Workbook8252 } from "../components/Workbook8252";
import { WORKBOOK_8252 } from "../data/workbook8252";
import { WORKBOOK_MEMO_8252 } from "../data/workbookMemo8252";
import { GeneratedWorkbook } from "../components/GeneratedWorkbook";
import { LearnerGuide } from "../components/LearnerGuide";
import { LearnerGuide114074 } from "../components/LearnerGuide114074";
import { LearnerGuide114046 } from "../components/LearnerGuide114046";
import { LearnerGuide114076 } from "../components/LearnerGuide114076";
import { WorkbookMemo } from "../components/WorkbookMemo";
import { practicalTaskForUnit } from "../data/practicalTasks";
import { supabase } from "../lib/supabase";
import { flushKey } from "../lib/sync";
import { GeneratedQuizEditor } from "../components/GeneratedQuizEditor";
import { saveBuiltUnit, useBuiltUnit } from "../lib/useBuiltUnit";
import { cachedLessonEdits, flushLessonEdits } from "../lib/lessonEditStore";
import { EditableActivityText } from "../components/EditableActivityText";
import { fileToImageDataUrl } from "../components/Avatar";
import { downloadDoc, getFileUrl, uploadFile } from "../lib/files";
import { requestSemanticReview } from "../lib/llm";
import { loadContentModel, recordTokenUsage } from "../lib/tokens";
import { ImageDownload } from "../components/ImageDownload";
import { checkSpelling, type SpellIssue } from "../lib/spellcheck";
import { autoGrowTextarea } from "../lib/autoGrow";
import { insertLessonPlanDay, lessonPlanDayCount, removeLessonPlanDay, startLessonPlanDay } from "../lib/lessonPlanDays";
import { isLessonBulletListLead, isLessonListLead, isLessonListPoint, isLessonNumberedListLead, isLessonSubheading, lessonListItemText } from "../lib/lessonSubsections";
import { clearInlineDraft, loadInlineDraft, saveInlineDraft } from "../lib/inlineDraftStorage";
import { resolvedSlideQuizAnswer } from "../lib/slideQuiz";
import { parseLessonQuizState, reconcileLessonQuiz, recordLessonQuiz, type LessonQuizState } from "../lib/lessonQuizProgress";
import { EditingTools } from "../components/EditingSidebar";
import { InfoSectionTabs } from "../components/InfoSectionTabs";
import { usePhoneView } from "../components/usePhoneView";

const GLOSS_RE = new RegExp(`\\b(${Object.keys(GLOSSARY).join("|")})\\b`, "gi");

const PlanText = InlineText;
const LogbookPdfPage = React.lazy(() => import("./Poe").then(module => ({ default: module.PoePage })));
const PlanIconBtn = InlineIconBtn;

function CourseEditingTools({ active, title, children }: { active: boolean; title: string; children: React.ReactNode }) {
  const phone = usePhoneView();
  if (phone) return null;
  return active ? <EditingTools active title={title}>{children}</EditingTools> : <>{children}</>;
}

const newPlanRow = (): LessonPlanRow => ({ time: "10 minutes", title: "New activity", text: [""], resources: [] });

/** Safe file name for a downloaded note, keeping the image's own extension
 *  (data-URL mime type or the path's suffix). */
function noteFileName(title: string, image: string): string {
  const base = title.replace(/[\\/:*?"<>|]/g, "-").trim().slice(0, 80) || "note";
  const mime = /^data:image\/([a-z0-9.+-]+)/i.exec(image)?.[1];
  const ext = mime ? (mime === "jpeg" ? "jpg" : mime === "svg+xml" ? "svg" : mime) : (/\.([a-z0-9]+)(?:[?#]|$)/i.exec(image)?.[1] ?? "png");
  return `${base}.${ext}`;
}

/** Bundle every note of a unit into one ZIP download. */
async function downloadNotesZip(
  unitLabel: string,
  notes: { title: string; image: string }[]
): Promise<void> {
  const zip = new JSZip();
  const used = new Set<string>();
  let n = 0;
  for (const note of notes) {
    try {
      const blob = await (await fetch(note.image)).blob();
      let name = `${String(++n).padStart(2, "0")} ${noteFileName(note.title, note.image)}`;
      while (used.has(name)) name = `_${name}`;
      used.add(name);
      zip.file(name, blob);
    } catch {
      /* unreadable image — leave it out of the bundle */
    }
  }
  const blob = await zip.generateAsync({ type: "blob" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `Notes — ${unitLabel.replace(/[\\/:*?"<>|]/g, "-")}.zip`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Maximum marked attempts per exercise / question session. */
const EX_MAX_ATTEMPTS = 3;
/** Maximum times a learner may CHECK a single activity question. */
const EXQ_MAX_CHECKS = 2;
/** Maximum saved answer size accepted by activity submission and AI marking. */
const MAX_ACTIVITY_ANSWER_CHARS = 4000;
const URL_RE = /(https?:\/\/[^\s)]+)/g;
const BOLD_RE = /\*\*([^*]+)\*\*/g;

const markedToHtml = richTextHtml;
const htmlToMarked = saveRichText;

/** Renders text with an explanatory bubble on any glossary term; bare URLs become links.
 *  Text starting "5. …" / "5 · …" gets a hanging indent — wrapped lines align under the
 *  words, not the number — and the middot separator is dropped. */
export function Gloss({ text }: { text: string }) {
  if (isRichText(text)) return <span className="slide-rich-text" dangerouslySetInnerHTML={{ __html: richTextHtml(text) }} />;
  const hang = /^(\d+)[.·)]\s+([\s\S]*)$/.exec(text);
  if (hang) {
    return (
      <>
        <span className="hang-num">{`${hang[1]}. `}</span>
        <span className="hang-text">
          <Gloss text={hang[2]} />
        </span>
      </>
    );
  }
  const bold = text.split(BOLD_RE);
  if (bold.length > 1) {
    return (
      <>
        {bold.map((seg, i) =>
          i % 2 === 1 ? (
            <b key={i}>
              <Gloss text={seg} />
            </b>
          ) : seg ? (
            <Gloss key={i} text={seg} />
          ) : null
        )}
      </>
    );
  }
  const parts = text.split(GLOSS_RE);
  const place = (e: React.SyntheticEvent<HTMLSpanElement>) => {
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const half = 170; // half bubble width + margin
    const x = Math.min(Math.max(r.left + r.width / 2, half), window.innerWidth - half);
    const below = r.top < 300;
    el.dataset.pos = below ? "below" : "above";
    el.style.setProperty("--bx", `${x}px`);
    el.style.setProperty("--by", below ? `${r.bottom + 10}px` : `${r.top - 10}px`);
  };
  return (
    <>
      {parts.map((part, i) => {
        const entry = GLOSSARY[part.toLowerCase()];
        if (!entry)
          return part.split(URL_RE).map((seg, j) =>
            /^https?:\/\//.test(seg) ? (
              <a key={`${i}.${j}`} className="lesson-link" href={seg} target="_blank" rel="noopener noreferrer">
                {seg.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")} ↗
              </a>
            ) : (
              seg
            )
          );
        return (
          <span
            className="term"
            tabIndex={0}
            key={i}
            onMouseEnter={place}
            onFocus={place}
          >
            {part}
            <span className="bubble" role="tooltip">
              <strong>{part}</strong>
              {entry.def}
              {entry.link && (
                <a
                  className="bubble-link"
                  href={entry.link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {entry.link.label} ↗
                </a>
              )}
            </span>
          </span>
        );
      })}
    </>
  );
}

/** Format pasted plain text into the lesson's standard structure: blank lines
 *  separate paragraphs (wrapped lines are re-joined); lines starting with a
 *  bullet marker (-, •, *, 1., 1)) become numbered points. When the paste has
 *  no blank lines, every line is treated as its own paragraph. */
function parsePastedLessonText(text: string): { paragraphs: string[]; bullets: string[] } {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\t/g, " ").split("\n");
  const BULLET_RE = /^\s*(?:[-–—•*·▪◦]|\d{1,3}[.)])\s+/;
  const inner = lines.slice(
    lines.findIndex((l) => l.trim() !== ""),
    lines.length
  );
  const hasBlank = inner.some((l, i) => !l.trim() && i > 0 && i < inner.length - 1);
  const paragraphs: string[] = [];
  const bullets: string[] = [];
  let buf: string[] = [];
  const flush = () => {
    if (!buf.length) return;
    paragraphs.push(buf.join(" ").replace(/\s{2,}/g, " ").trim());
    buf = [];
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    if (BULLET_RE.test(line)) {
      flush();
      bullets.push(line.replace(BULLET_RE, "").trim());
      continue;
    }
    if (hasBlank) buf.push(line);
    else paragraphs.push(line);
  }
  flush();
  return { paragraphs: paragraphs.filter(Boolean), bullets: bullets.filter(Boolean) };
}

/** Lesson bullet: bolds the lead-in term of "Term — description" bullets;
 *  leading clause numbers like "5.1" are stripped from display. */
function LessonBullet({ text }: { text: string }) {
  if (isRichText(text)) return <Gloss text={text} />;
  const num = text.match(/^(\d+\.\d+)\s+(.*)$/s);
  if (num) text = num[2];
  const m = text.match(/^(.{1,60}?) — (.*)$/s);
  if (!m) return <Gloss text={text} />;
  // single-letter leads (S/M/A/R/T…): hang wrapped lines under the descriptor
  if (m[1].length <= 2) {
    return (
      <span className="lb-hang">
        <strong className="lb-lead">{m[1]} —</strong>
        <span className="lb-rest">
          <Gloss text={m[2]} />
        </span>
      </span>
    );
  }
  return (
    <>
      <strong>{m[1]}</strong> — <Gloss text={m[2]} />
    </>
  );
}

/** Pick a content-aware icon for a lesson bullet — adds visual variety to long
 *  bullet lists (e.g. the code-of-practice clauses) instead of a plain chevron. */
function pickBulletIcon(text: string): React.ComponentProps<typeof Icon>["name"] {
  const low = text.toLowerCase();
  if (/impartial|moral|ethic|objectivity|fair/.test(low)) return "shield";
  if (/plan, monitor|plan and|report on|review objectives|monitor/.test(low)) return "clipboard";
  if (/document|documentation|standard procedures|records/.test(low)) return "document";
  if (/client|customer|user|stakeholder/.test(low)) return "people";
  if (/test|prove the system|detect errors/.test(low)) return "checkCircle";
  if (/security|confidential|protect|privacy|risk|life, data/.test(low)) return "lock";
  if (/train|training|equal opportunity|subordinate/.test(low)) return "gradcap";
  if (/communicat|liaison|channels|enquiries/.test(low)) return "chat";
  if (/data|files|restore|delete|database|backup/.test(low)) return "database";
  if (/time|deadline|schedule|completion date|late/.test(low)) return "clock";
  if (/cost|budget|economic|resources/.test(low)) return "trend";
  if (/design|input and output|jargon|plain language/.test(low)) return "design";
  if (/technology|technical|system|software|program/.test(low)) return "chip";
  if (/contract|tender|legal|law/.test(low)) return "briefcase";
  if (/competen|expertise|skill|limitations/.test(low)) return "award";
  if (/task|objective|goal|specify/.test(low)) return "target";
  return "chevronRight";
}

/** Pick an inline icon for a lesson paragraph, based on its content.
 *  Adds visual variety without moving text. Returns null when no
 *  strong signal is present so the paragraph renders plain. */
function pickParagraphIcon(text: string): React.ComponentProps<typeof Icon>["name"] | null {
  const t = text.trim();
  const low = t.toLowerCase();
  // direct-quote paragraph (used a lot in "Find the agenda")
  if (/^["'"]/u.test(t) && t.length < 220) {
    if (/take credit|credit for/.test(low)) return "award";
    if (/associate with|some of its members/.test(low)) return "people";
    if (/steppingstone|stepping stone|better things/.test(low)) return "trend";
    if (/not here to work/.test(low)) return "eyeOff";
    return "chat";
  }
  // "in their hearts, they are saying" intro
  if (/in their hearts|they are saying/.test(low)) return "chat";
  // "good soldiers" opening
  if (/good soldiers/.test(low)) return "shield";
  // "leery" / distrust warning
  if (/leery|no honest intention/.test(low)) return "eye";
  // ---- Ethics section paragraph cues ----
  // "messing with the money or the stuff" / smoking gun / disciplinary
  if (/smoking gun|disciplinary action|termination|asset abuse|messing with the money/.test(low))
    return "lock";
  // becoming too attached / desensitized / casual with records
  if (/desensitized|too attached|casual manner|hitting the computer|kicking the copier/.test(low))
    return "eyeOff";
  // detach / learn to care / who paid / moral connection
  if (/who paid for this|moral connection|thoughtful consideration|boundaries for appropriate|detach themselves/.test(low))
    return "shield";
  // hidden agenda / covert careerism
  if (/hidden agenda|covert careerism/.test(low)) return "eyeOff";
  // trust / building trust / cards on the table
  if (/build trust|cards on the table|light of day/.test(low)) return "shield";
  // colon-ending intro line ("...often very honourable:")
  if (/:$/.test(t) && t.length < 260) return "clipboard";
  // hypothetical team / Doug / Sarah / Miller / John analysis
  if (/hypothetical team|our team/.test(low)) return "people";
  if (/\bdoug\b|\bsarah\b|\bmiller\b|\bjohn\b/.test(low) && t.length < 900) return "person";
  // "who is to say..." rhetorical
  if (/^who is to say|deep down, most of us/.test(low)) return "info";
  // closing wisdom
  if (/the sooner|early on|corollary team goals/.test(low)) return "clock";
  return null;
}

/** Model-answer bullet: bolds a short "Label:" lead-in when present. */
function AnswerBullet({ text }: { text: string }) {
  const m = text.match(/^([^:]{2,40}):\s(.*)$/s);
  if (!m) return <Gloss text={text} />;
  return (
    <>
      <strong>{m[1]}:</strong> <Gloss text={m[2]} />
    </>
  );
}

/** Table inside a model-answer block, with an optional caption line. */
function ModelAnswerTable({
  table,
}: {
  table: { headers: string[]; rows: string[][]; caption?: string };
}) {
  return (
    <>
      <table className="data card-table" style={{ marginTop: 10 }}>
        <thead>
          <tr>
            {table.headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, ri) => (
            <tr key={ri}>
              {row.map((cell, ci) => (
                <td key={ci}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {table.caption && (
        <p className="muted" style={{ fontSize: 12.5, marginTop: 6 }}>
          {table.caption}
        </p>
      )}
    </>
  );
}

/**
 * Worked-example line. Lines shaped "LABEL — body" (model reports) render as a
 * Word-style document: centred title page, bold headings, plain indented lines
 * (no bullet markers in front of numbered points).
 */
const DOC_LINE_RE = /^((?:\d+\. )?[A-Z][A-Za-z0-9 &/'-]{2,}?) — (.*)$/s;

function titleCase(s: string) {
  return s.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
}

function ExampleLine({ text, doc = true }: { text: string; doc?: boolean }) {
  const m = doc ? text.match(DOC_LINE_RE) : null;
  if (!m)
    return (
      <p className="lesson-p">
        <AnswerBullet text={text} />
      </p>
    );
  const label = m[1];
  const rest = m[2];

  if (label.startsWith("TITLE PAGE")) {
    const parts = rest.split(" · ");
    const title = parts[0].replace(/^'/, "").replace(/'$/, "");
    return (
      <div className="ex-cover">
        <div className="ex-cover-title">{title}</div>
        <div className="ex-cover-meta">
          {parts.slice(1).map((p) => {
            const clean = p.replace(/\.$/, "");
            const mm = clean.match(/^([^:]+):\s*(.*)$/s) ?? clean.match(/^(Version)\s+(.*)$/);
            const k = mm ? mm[1] : "";
            const v = mm ? mm[2] : clean;
            return (
              <React.Fragment key={p}>
                <span className="k">{k}</span>
                <span className="c">:</span>
                <span className="v">{v}</span>
              </React.Fragment>
            );
          })}
        </div>
      </div>
    );
  }

  if (label.startsWith("SIGNED")) {
    return <p className="ex-signed">Signed — {rest}</p>;
  }

  const subs = rest.split(/ (?=\d+\.\d+ )/);
  let items: string[] | null = rest.includes(" · ")
    ? rest.split(" · ")
    : subs.length > 1
      ? subs
      : null;
  if (!items) {
    const intro = rest.split(/ (?=(?:Purpose|Scope|Method): )/);
    if (intro.length > 1) items = intro;
  }
  return (
    <div className="ex-sec">
      <div className="ex-label">{titleCase(label)}</div>
      {items ? (
        items.map((it, i) => {
          const clean = it.replace(/\s*·\s*$/, "");
          const sm = clean.match(/^(\d+\.\d+)\s+(.*)$/s);
          return sm ? (
            <p key={i} className="ex-line hang">
              <span className="num">{sm[1]}</span>
              <span>
                <AnswerBullet text={sm[2]} />
              </span>
            </p>
          ) : (
            <p key={i} className="ex-line">
              <AnswerBullet text={clean} />
            </p>
          );
        })
      ) : (
        <p className="ex-line">
          <Gloss text={rest} />
        </p>
      )}
    </div>
  );
}

/** Exercise step: hangs wrapped text after the "Label:" colon. Multi-line steps
 *  (\n-separated) render as a titled block with highlighted cue labels. */
function StepText({ text }: { text: string }) {
  if (text.includes("\n")) {
    const lines = text.split("\n").filter((l) => l.trim());
    return (
      <span className="step-multi">
        {lines.map((l, i) => {
          if (i === 0) {
            return (
              <span key={i} className="step-role">
                {l}
              </span>
            );
          }
          const cue = l.match(/^([A-Za-z][^:“”]{0,48}):\s*(.*)$/s);
          return (
            <span key={i} className={`step-line${l.startsWith("“") || cue?.[2].startsWith("“") ? " quote" : ""}`}>
              {cue ? (
                <>
                  <span className="cue">{cue[1]}</span> <Gloss text={cue[2]} />
                </>
              ) : (
                <Gloss text={l} />
              )}
            </span>
          );
        })}
      </span>
    );
  }
  const m = text.match(/^([^:]{2,28}):\s(.*)$/s);
  if (!m) return <Gloss text={text} />;
  const items = m[2].split(" · ");
  return (
    <span className="step-flex">
      <span className="step-label">{m[1]}:</span>
      {items.length > 2 ? (
        <span className="step-stack">
          {items.map((it, i) => (
            <span key={i}>{it.replace(/\.$/, "")}</span>
          ))}
        </span>
      ) : (
        <span className="step-body">
          <Gloss text={m[2]} />
        </span>
      )}
    </span>
  );
}

/* ---------- typed exercise answers with semantic checking ---------- */

/** Tokenize free text into lowercase word stems so different word forms still match. */
function answerTokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z']+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => {
      let x = w.replace(/'.*$/, "");
      x = x.replace(/ies$/, "y");
      if (x.length > 4) {
        x = x.replace(/(ations|ation|ings|ing|ed|ly)$/, "");
        // plural stripping: "-es" only after sibilants ("boxes" → "box"),
        // otherwise a plain "-s" ("tubes" → "tube", never "tub")
        if (/(ses|xes|zes|ches|shes)$/.test(x)) x = x.slice(0, -2);
        else if (x.endsWith("s") && !x.endsWith("ss")) x = x.slice(0, -1);
      }
      return x;
    });
}

/** Optimal-string-alignment edit distance, capped early — tolerates small typos. */
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) d[i][0] = i;
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1); // transposition ("commuincate")
      }
    }
  }
  return d[a.length][b.length];
}

/** Two stems match when equal, one is a prefix of the other (≥4 chars),
 *  or they differ only by a small typo (≥6 chars: 1 edit; ≥9 chars: 2 edits). */
function tokenMatches(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a))) return true;
  const min = Math.min(a.length, b.length);
  if (min >= 6) {
    const maxD = min >= 9 ? 2 : 1;
    if (editDistance(a, b, maxD) <= maxD) return true;
  }
  return false;
}

/** A concept phrase matches when every word of the phrase appears in the
 *  answer. Single-word phrases match anywhere; multi-word phrases must
 *  appear roughly in order and reasonably close together (within a small
 *  window of tokens) so unrelated words scattered across a sentence can't
 *  accidentally satisfy a phrase like "approved channels". */
function phraseMatches(phrase: string, tokens: string[]): boolean {
  const phraseTokens = answerTokens(phrase);
  if (phraseTokens.length === 0) return false;
  if (phraseTokens.length === 1) {
    return tokens.some((t) => tokenMatches(t, phraseTokens[0]));
  }
  // Multi-word phrase: require in-order occurrence within a small window.
  // The window is the phrase length + a couple of gap tokens, so common
  // filler between adjacent phrase words ("in the classified document" or
  // "need to actually know") still matches.
  const maxSpan = phraseTokens.length + 3;
  for (let start = 0; start <= tokens.length - phraseTokens.length; start++) {
    let pi = 0;
    for (let j = start; j < tokens.length && j - start < maxSpan; j++) {
      if (tokenMatches(tokens[j], phraseTokens[pi])) {
        pi++;
        if (pi === phraseTokens.length) return true;
      }
    }
  }
  return false;
}

/** True when the concept group has at least one phrase whose words all
 *  appear in `sentenceTokens`. Used to detect the keyword hit *inside a
 *  specific sentence*, not just anywhere in the answer. */
function conceptInSentence(group: string[], sentenceTokens: string[]): boolean {
  return group.some((p) => phraseMatches(p, sentenceTokens));
}

/** Reject a sentence when the concept is stated and then followed by a
 *  meaningless tail that is unrelated to the lesson content. This catches
 *  cases like "... authorised channels in dog hello world" where the final
 *  words add no real explanation. A single benign closing word (e.g. "…no
 *  partners involved") is tolerated — real junk tails run several words. */
function hasTrailingNoise(sentence: string, target: Set<string>): boolean {
  const tokens = answerTokens(sentence);
  if (tokens.length < 2) return false;
  const relevant = new Set<string>();
  target.forEach((stem) => {
    if (stem.length > 2 && !STOP_WORDS.has(stem)) relevant.add(stem);
  });
  let lastRelevant = -1;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (relevant.has(t) || [...relevant].some((rt) => tokenMatches(t, rt))) {
      lastRelevant = i;
    }
  }
  if (lastRelevant < 0 || lastRelevant >= tokens.length - 1) return false;
  const tail = tokens.slice(lastRelevant + 1).filter((t) => t.length > 2 && !STOP_WORDS.has(t));
  if (tail.length < 2) return false;
  return tail.every((t) => ![...relevant].some((rt) => tokenMatches(t, rt)));
}

/* ---- Marker: stopword-aware content stems (used by scoring and feedback) ---- */
const STOP_WORDS = new Set(
  "the a an and or but of to in on for with is are was were be been being it its this that these those you your yours we our ours they their them theirs he she his her him i me my mine as at by from not no nor do does did done don doesn didn have has had having will would shall should can could may might must when while if then than so too also there here where what which who whom whose why how all each every both few many more most other others some such any only own same very just like unto up down out off about into onto over under again further once".split(
    " "
  )
);

/** Salient (non-stopword) stems of a piece of text. */
function contentStems(s: string): Set<string> {
  return new Set(answerTokens(s).filter((t) => t.length > 2 && !STOP_WORDS.has(t)));
}

/** Semantic-overlap similarity between two stem sets. Symmetric, in [0..1]. */
function stemOverlap(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let overlap = 0;
  a.forEach((t) => {
    for (const tt of b) {
      if (tokenMatches(t, tt)) {
        overlap++;
        break;
      }
    }
  });
  return overlap / Math.min(a.size, b.size);
}

/** Minimum explanation length (in words) that must accompany a key‑idea's
 *  keyword or synonym before the idea earns its 2 marks. Keyword alone is
 *  not enough — the learner must actually explain it in their own words. */
const MIN_EXPLANATION_WORDS = 10;
/** Minimum overall answer length (in words) required before any marks can be
 *  awarded at all. Kept equal to the per-idea minimum for consistency. */
const MIN_ANSWER_WORDS = MIN_EXPLANATION_WORDS;

/** Semantic-similarity threshold above which a sentence is treated as
 *  covering the meaning of a concept even without exact-keyword overlap. */
const SEMANTIC_THRESHOLD = 0.35;

/** Explanation-overlap required when the sentence ALREADY names the concept
 *  keyword. Deliberately lower than {@link SEMANTIC_THRESHOLD}: a learner who
 *  names the idea and writes a genuine ≥10-word definition in their own words
 *  must earn the marks even when their wording shares few stems with the
 *  model answer. Bare keyword drops still score ~0 and stay rejected. */
const KEYWORD_EXPLANATION_THRESHOLD = 0.2;

/**
 * Decide which concept groups have earned their 2 marks.
 *
 * A concept earns credit ONLY when at least one of the learner's sentences
 * meets **all** of these conditions:
 *   • the sentence is at least {@link MIN_EXPLANATION_WORDS} words long, and
 *   • the sentence contains the concept keyword or a clear synonym of it —
 *     either directly, via one of the concept's keyword phrases (stem/typo
 *     tolerant, so "communicating" ≈ "communicate"), or via a strong
 *     content-stem overlap with the concept phrases + its lesson line
 *     (recognises synonyms and paraphrased wording), and
 *   • that same sentence is semantically on-topic (satisfied automatically by
 *     the semantic overlap; enforced by a minimum overlap for the
 *     keyword-only path so a single-word bullet like "Incident/investigation
 *     reports." on its own cannot earn credit — the sentence still has to be
 *     an actual explanation, not just a keyword drop).
 *
 * There is deliberately no "whole-answer surplus" fallback: keyword drops in
 * short bullet lines do not earn marks, no matter how many words the rest of
 * the paragraph contains. Learners must both name and explain each idea.
 */
function creditedConceptIndexes(
  text: string,
  check: ExerciseCheck,
  extras?: ReadonlySet<number>
): number[] {
  return creditConcepts(text, check, extras).credited;
}

/** Resolve the lesson-answer line that carries concept `gi`.
 *  Checks are authored with `answer[i]` describing `concepts[i]`, so when the
 *  arrays are the same length the aligned line wins — this stops a keyword
 *  that also appears incidentally in another line (e.g. "service performance"
 *  at the end of the Progress-reports line) from binding the concept to the
 *  wrong line and mis-directing both scoring and tick placement. Falls back
 *  to first-keyword-hit for non-aligned checks. */
function lessonLineFor(check: ExerciseCheck, gi: number): string | undefined {
  const g = check.concepts[gi];
  if (check.answer.length === check.concepts.length) {
    const aligned = check.answer[gi];
    if (aligned && g.some((p) => phraseMatches(p, answerTokens(aligned)))) return aligned;
  }
  return check.answer.find((a) => {
    const at = answerTokens(a);
    return g.some((p) => phraseMatches(p, at));
  });
}

/** MARKING STANDARD — statement splitting used by the scorer, the feedback
 *  and the tick renderer alike. A statement ends at . ! ? or a line break;
 *  semicolon/comma lists remain part of ONE statement, exactly as a human
 *  marker reads them. Dots that belong to abbreviations (e.g., i.e., a.m.,
 *  p.m., vs., Mr. Smith, etc. mid-sentence) or decimals (2.5) do NOT end a
 *  statement. Ticks are always placed at the END of the statement that
 *  earned the idea, never mid-sentence. */
const ABBREV_DOT = "\u0001";
function maskAbbrevDots(text: string): string {
  return text
    .replace(/\b(e\.g\.|i\.e\.|a\.m\.|p\.m\.|vs\.)/gi, (m) => m.replace(/\./g, ABBREV_DOT))
    .replace(/\b(Mr|Mrs|Ms|Dr)\.(?=\s+[A-Z])/g, (m) => m.replace(/\./g, ABBREV_DOT))
    .replace(/\betc\.(?=\s*[a-z0-9(,;:—–-])/gi, (m) => m.replace(/\./g, ABBREV_DOT))
    .replace(/(\d)\.(?=\d)/g, `$1${ABBREV_DOT}`);
}
function unmaskAbbrevDots(text: string): string {
  return text.replace(/\u0001/g, ".");
}
function splitStatements(text: string): string[] {
  return (maskAbbrevDots(text).match(/[^.!?\n]+[.!?\n]*/g) ?? [text])
    .map((s) => unmaskAbbrevDots(s).trim())
    .filter(Boolean);
}

/** BOX RULE — the marking unit. One answer box = one line of the answer
 *  text; a line earns at most ONE key idea (one ✓✓ pair or nothing), placed
 *  at the very end of the line's text. */
function splitLines(text: string): string[] {
  return text
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Test hook for the marking harnesses — not used by the app itself. */
export const __markingInternals = {
  answerTokens,
  contentStems,
  tokenMatches,
  phraseMatches,
  conceptInSentence,
  lessonLineFor,
  hasTrailingNoise,
  stemOverlap,
  splitStatements,
  splitLines,
};

/**
 * Core credit engine — BOX RULE: the marking unit is the LINE (one answer box
 * = one line of the answer text). A line earns AT MOST one key idea — one ✓✓
 * pair or nothing — and each key idea is earned by at most one line. When
 * `semanticReview` is provided, it is the authoritative set of concepts
 * approved by OpenAI. Returns
 * the credited concept indexes AND, for every credited concept, the exact
 * line that earned it (`earnedBy`, trimmed) plus its line index
 * (`earnedLine`) — so tick placement mirrors the scoring exactly. Approved
 * concepts in `extras` are pinned to a FREE line with the
 * strongest distinctive-stem overlap; when every line has already earned an
 * idea the promotion is dropped — a box strictly never carries two pairs.
 * Exported for the marking test harnesses.
 */
export function creditConcepts(
  text: string,
  check: ExerciseCheck,
  extras?: ReadonlySet<number>,
  semanticReview?: ReadonlySet<number>
): { credited: number[]; earnedBy: Map<number, string>; earnedLine: Map<number, number> } {
  const earnedBy = new Map<number, string>();
  const earnedLine = new Map<number, number>();
  const tokens = answerTokens(text);
  if (tokens.length < MIN_ANSWER_WORDS) {
    return { credited: [], earnedBy, earnedLine };
  }
  const sentences = splitLines(text);
  const sentenceTokens = sentences.map((s) => answerTokens(s));
  const sentenceStems = sentences.map((s) => contentStems(s));

  // Precompute two stem sets per concept:
  //   fullTarget       — the concept keywords + the lesson line stems.
  //                      Used for the semantic-only path (no keyword hit).
  //   explanationTarget — the lesson line stems MINUS the concept's own
  //                      keywords AND MINUS any stems that appear in more
  //                      than half of the model-answer bullets (cross-idea
  //                      filler like "reports" when every bullet is a report
  //                      type). This is what a real *distinctive* explanation
  //                      of the idea looks like, so a keyword drop wrapped
  //                      in filler can't score.
  const filler = new Set<string>();
  {
    const perLineStems = check.answer.map((a) => contentStems(a));
    const counts = new Map<string, number>();
    for (const line of perLineStems) {
      line.forEach((s) => counts.set(s, (counts.get(s) ?? 0) + 1));
    }
    const half = Math.max(check.answer.length / 2, 1); // single-line answers have no cross-idea filler
    for (const [stem, n] of counts) {
      if (n > half) filler.add(stem);
    }
  }
  const conceptData = check.concepts.map((g, gi) => {
    const keywordStems = new Set(answerTokens(g.join(" ")));
    const lessonLine = lessonLineFor(check, gi);
    const fullTarget = contentStems(`${g.join(" ")} ${lessonLine ?? ""}`);
    const explanationTarget = new Set<string>();
    contentStems(lessonLine ?? "").forEach((s) => {
      if (!keywordStems.has(s) && !filler.has(s)) explanationTarget.add(s);
    });
    return { keywordStems, fullTarget, explanationTarget };
  });

  /** How much the non-keyword content of `sentenceStems` overlaps with the
   *  non-keyword content of the lesson wording. Prevents the keyword itself
   *  from inflating the score. */
  const explanationOverlap = (sSet: Set<string>, keywordStems: Set<string>, target: Set<string>): number => {
    if (!target.size) return 0;
    const withoutKw = new Set<string>();
    sSet.forEach((s) => {
      if (!keywordStems.has(s) && s.length > 2 && !STOP_WORDS.has(s)) withoutKw.add(s);
    });
    return stemOverlap(withoutKw, target);
  };

  const credited = new Set<number>();

  // Junk-tail detection target: the WHOLE check's content (every model line,
  // concept phrase and label). A sentence tail made of on-topic words — even
  // words belonging to another key idea or general question context like
  // "before the meeting starts" — is a natural ending, not noise; only
  // genuinely off-topic tails ("in dog hello world") stay rejected.
  const checkWideTarget = contentStems(
    `${check.answer.join(" ")} ${check.concepts.flat().join(" ")} ${(check.labels ?? []).join(" ")}`
  );

  // Score every eligible (concept, line) pair. A line (= one answer box)
  // needs ≥ 10 words AND either keyword hit + a real explanation supporting
  // it, or strong semantic overlap on its own (a paraphrase / clear synonym).
  // MARKING STANDARD: a statement that reproduces the concept's model-answer
  // line (≥ 80% of the line's content stems) ALWAYS earns the idea, even
  // when that line is shorter than the usual explanation minimum — the model
  // answer can never fail its own marking.
  // Keyword-path scores start at 2 and grow with the number of distinct
  // concept phrases matched plus the explanation overlap, so a sentence that
  // IS the model line outranks one that merely shares a keyword.
  const candidates: { gi: number; si: number; score: number }[] = [];
  for (let gi = 0; gi < check.concepts.length; gi++) {
    if (semanticReview && !semanticReview.has(gi)) continue;
    const group = check.concepts[gi];
    const { keywordStems, fullTarget, explanationTarget } = conceptData[gi];
    const lessonLine = lessonLineFor(check, gi);
    // MARKING STANDARD: reproduction targets are the model line's individual
    // statements that carry this concept — a model "line" may contain two
    // sentences serving different ideas, and quoting the relevant one is
    // enough. Whole-line stems remain a target for one-sentence lines.
    const reproductionTargets = splitStatements(lessonLine ?? "")
      .filter((st) => conceptInSentence(group, answerTokens(st)))
      .map((st) => contentStems(st))
      .filter((t) => t.size >= 3);
    {
      const whole = contentStems(lessonLine ?? "");
      if (whole.size >= 3) reproductionTargets.push(whole);
    }
    for (let si = 0; si < sentences.length; si++) {
      if (hasTrailingNoise(sentences[si], checkWideTarget)) continue;
      // model-line reproduction: the statement carries (nearly) all of the
      // target's own content words
      let reproduced = 0;
      for (const target of reproductionTargets) {
        let hit = 0;
        target.forEach((t) => {
          for (const s of sentenceStems[si]) {
            if (tokenMatches(s, t)) {
              hit++;
              break;
            }
          }
        });
        const ratio = hit / target.size;
        if (ratio >= 0.8 && ratio > reproduced) reproduced = ratio;
      }
      if (reproduced > 0) {
        candidates.push({ gi, si, score: 10 + reproduced });
        continue;
      }
      if (sentenceTokens[si].length < MIN_EXPLANATION_WORDS) continue;
      const keywordHit = conceptInSentence(group, sentenceTokens[si]);
      if (keywordHit) {
        // Sentence must actually explain the idea — its non-keyword content
        // has to resemble the lesson line's non-keyword content. When the
        // model line is nothing but the keywords (empty explanation target),
        // judge the whole sentence against keywords + lesson line instead.
        const overlap = explanationTarget.size
          ? explanationOverlap(sentenceStems[si], keywordStems, explanationTarget)
          : stemOverlap(sentenceStems[si], fullTarget);
        const nonKeywordWords = [...sentenceStems[si]].filter(
          (s) => !keywordStems.has(s) && s.length > 2 && !STOP_WORDS.has(s)
        );
        if (overlap >= KEYWORD_EXPLANATION_THRESHOLD && nonKeywordWords.length >= 2) {
          const phrasesMatched = group.filter((p) => phraseMatches(p, sentenceTokens[si])).length;
          candidates.push({ gi, si, score: 2 + phrasesMatched + overlap });
        }
      } else {
        const semanticMatch = stemOverlap(sentenceStems[si], fullTarget);
        const nonKeywordWords = [...sentenceStems[si]].filter(
          (s) => s.length > 2 && !STOP_WORDS.has(s)
        );
        if (semanticMatch >= SEMANTIC_THRESHOLD + 0.15 && nonKeywordWords.length >= 2) {
          // No keyword — synonym / paraphrase must be strong to earn credit.
          candidates.push({ gi, si, score: semanticMatch });
        }
      }
    }
  }

  // Phase 1 — BOX RULE assignment: one key idea per line and one line per
  // key idea, strongest matches first, so each box credits the model answer
  // it matches BEST. A box that covers two ideas still earns only one pair —
  // the learner is guided to write one idea per box.
  candidates.sort((a, b) => b.score - a.score || a.si - b.si || a.gi - b.gi);
  const usedSentence = new Set<number>();
  for (const c of candidates) {
    if (credited.has(c.gi) || usedSentence.has(c.si)) continue;
    credited.add(c.gi);
    usedSentence.add(c.si);
    earnedBy.set(c.gi, sentences[c.si]);
    earnedLine.set(c.gi, c.si);
  }

  // OpenAI-approved ideas without a deterministic match are pinned to the
  // FREE line with the strongest overlap on the idea's DISTINCTIVE
  // vocabulary (stems shared with other key ideas are ignored, so a line
  // about another idea can't attract the pair). No free line — no credit.
  if (extras && extras.size > 0) {
    for (const gi of [...extras].sort((a, b) => a - b)) {
      if (gi < 0 || gi >= check.concepts.length || credited.has(gi)) continue;
      if (semanticReview && !semanticReview.has(gi)) continue;
      const group = check.concepts[gi];
      const lessonLine = lessonLineFor(check, gi);
      const otherStems = new Set<string>();
      check.concepts.forEach((og, ogi) => {
        if (ogi === gi) return;
        contentStems(`${og.join(" ")} ${lessonLineFor(check, ogi) ?? ""}`).forEach((s) =>
          otherStems.add(s)
        );
      });
      const rawTarget = contentStems(`${group.join(" ")} ${lessonLine ?? ""}`);
      const distinct = new Set([...rawTarget].filter((s) => !otherStems.has(s)));
      const target = distinct.size >= 2 ? distinct : rawTarget;
      let bestLi = -1;
      let bestOverlap = -1;
      for (let li = 0; li < sentences.length; li++) {
        if (usedSentence.has(li)) continue;
        if (hasTrailingNoise(sentences[li], checkWideTarget)) continue;
        const overlap = stemOverlap(sentenceStems[li], target);
        if (overlap > bestOverlap) {
          bestOverlap = overlap;
          bestLi = li;
        }
      }
      if (bestLi >= 0) {
        credited.add(gi);
        usedSentence.add(bestLi);
        earnedBy.set(gi, sentences[bestLi]);
        earnedLine.set(gi, bestLi);
      }
    }
  }

  return { credited: [...credited].sort((a, b) => a - b), earnedBy, earnedLine };
}

/** Score a learner's answer against the concept groups of the answer key.
 *  Each key idea (concept group) is worth 2 marks. A key idea only earns
 *  its 2 marks when the learner has written at least
 *  {@link MIN_EXPLANATION_WORDS} words explaining it — the keyword alone
 *  is not enough. `extras` contains concepts approved by OpenAI. */
function scoreAnswer(
  text: string,
  check: ExerciseCheck,
  extras?: ReadonlySet<number>,
  semanticReview?: ReadonlySet<number>
) {
  const tokens = answerTokens(text);
  const credited = creditConcepts(text, check, extras, semanticReview).credited;
  const need = check.min ?? Math.ceil(check.concepts.length / 2);
  const short = tokens.length < MIN_ANSWER_WORDS;
  const matched = credited.length;
  return {
    ok: !short && matched >= need,
    matched,
    need,
    short,
    words: tokens.length,
    minWords: MIN_ANSWER_WORDS,
    marks: matched * 2,
    maxMarks: check.concepts.length * 2,
  };
}

function questionMaxMarks(exercise: Exercise, index: number): number {
  const configured = exercise.questionMarks?.[index];
  if (Number.isInteger(configured) && configured! > 0) return configured!;
  return (exercise.checks?.[index]?.concepts.length ?? 0) * 2;
}

/* ---- marker feedback: explains WHY a key idea's marks were not awarded ---- */

interface IdeaFeedback {
  /** short name of the key idea */
  label: string;
  awarded: boolean;
  /** the lesson line that carries this idea */
  lessonLine?: string;
  /** the learner's line that came closest to the idea (only when not awarded) */
  closest?: string;
  /** the idea IS expressed, but inside a box that already earned another idea */
  spentBox?: string;
  /** example phrases that would have earned the idea */
  examples: string[];
}

/** Explain, per key idea, whether its 2 marks were awarded — and if not, why:
 *  quotes the lesson's point, finds the learner's semantically closest line
 *  (stem-overlap similarity) and shows what was missing. BOX RULE: when the
 *  idea is actually named inside a box that already earned a different
 *  idea, the feedback says so — the learner must give the idea its own box.
 *  `semanticReview` is the OpenAI-approved concept set, keeping feedback in
 *  sync with the score. */
function explainCheck(
  text: string,
  check: ExerciseCheck,
  extras?: ReadonlySet<number>,
  semanticReview?: ReadonlySet<number>
): IdeaFeedback[] {
  const lines = splitLines(text);
  // Which concept groups actually earned their 2 marks under the box rule.
  // Feedback must line up with what the score says — otherwise learners see
  // contradictory guidance.
  const { credited: creditedList, earnedBy } = creditConcepts(text, check, extras, semanticReview);
  const credited = new Set(creditedList);
  // lines that already earned ticks are never quoted as "wrong"…
  const earningLines = new Set(earnedBy.values());
  const candidates = lines.filter((s) => !earningLines.has(s));
  return check.concepts.map((g, gi) => {
    const awarded = credited.has(gi);
    const label = check.labels?.[gi] ?? g[0];
    const lessonLine = lessonLineFor(check, gi);
    let closest: string | undefined;
    let spentBox: string | undefined;
    if (!awarded) {
      if (candidates.length) {
        const target = contentStems(`${lessonLine ?? ""} ${g.join(" ")}`);
        let best = 0;
        for (const s of candidates) {
          const sim = stemOverlap(contentStems(s), target);
          if (sim > best) {
            best = sim;
            closest = s;
          }
        }
        if (best < 0.2) closest = undefined;
      }
      // …but when a spent box NAMES this idea, tell the learner exactly what
      // happened: the box already earned its one pair for another idea.
      if (!closest) {
        spentBox = [...earningLines].find((s) => conceptInSentence(g, answerTokens(s)));
      }
    }
    return { label, awarded, lessonLine, closest, spentBox, examples: g.slice(0, 2) };
  });
}

/** Two green ticks — shown after a correct answer (each point is worth 2 marks). */
function DoubleTick() {
  return (
    <span className="exq-ticks" data-app-tooltip="2 marks">
      <Icon name="check" size={15} />
      <Icon name="check" size={15} />
    </span>
  );
}

/** Split a piece of text into (head, tail) where tail is the final
 *  non-whitespace chunk plus any trailing whitespace. Used so the marker
 *  glyph after a segment can be glued to the last word — that word + glyph
 *  wrap together as one unit and the glyph is never orphaned on its own
 *  line below the sentence. */
function splitTail(seg: string): { head: string; tail: string } {
  const m = seg.match(/^([\s\S]*?)(\S+\s*)$/);
  if (!m) return { head: "", tail: seg };
  return { head: m[1], tail: m[2] };
}

/** The learner's own answer rendered with two green ticks inserted after each
 *  line (box) that earned a key idea's 2 marks. BOX RULE: a line shows
 *  exactly ONE ✓✓ pair — at the very end of its text — or none at all.
 *  `semanticReview` limits credit to concepts approved by OpenAI; approved
 *  concepts are assigned to free answer lines by the credit engine. */
export function MarkedAnswer({
  text,
  check,
  ok,
  extras,
  semanticReview,
  pending = false,
}: {
  text: string;
  check: ExerciseCheck;
  ok: boolean;
  extras?: ReadonlySet<number>;
  semanticReview?: ReadonlySet<number>;
  pending?: boolean;
}) {
  const segments = (text.match(/[^\n]+\n*/g) ?? [text]).filter((s) => s.trim());
  if (pending) {
    return (
      <div className="exq-marked">
        {segments.map((seg, i) => <span key={i} className="exq-seg">{seg}</span>)}
      </div>
    );
  }
  // Use the same credit engine as the scorer so ticks always match the score
  // at the bottom of the box — including WHICH line earned each concept.
  const { credited: creditedIdx, earnedLine } = creditConcepts(text, check, extras, semanticReview);
  // every key idea earned: nothing is missing, so per-line crosses would only mislead
  const fullCoverage = creditedIdx.length >= check.concepts.length;
  // BOX RULE: segments are the answer's lines — exactly the learner's boxes —
  // with trailing whitespace kept so the answer renders byte-for-byte.
  // Map segment index -> credited concept (at most one, engine-guaranteed).
  // The engine indexes lines after trimming/blank-filtering in the same
  // order, so the i-th non-blank segment is the engine's line i.
  const perSeg: number[][] = segments.map(() => []);
  for (const gi of creditedIdx) {
    const li = earnedLine.get(gi);
    if (li !== undefined && li >= 0 && li < perSeg.length) perSeg[li].push(gi);
  }
  // A ✗ is only shown on a line that NAMES a still-missing key idea but
  // failed to earn it. Lines that continue / support an already-earned idea
  // and neutral lines get no mark at all instead of a misleading cross.
  const uncreditedGroups = check.concepts.filter((_, gi) => !creditedIdx.includes(gi));
  const namesMissingIdea = (si: number): boolean =>
    uncreditedGroups.some((g) => conceptInSentence(g, answerTokens(segments[si])));
  return (
    <div className={`exq-marked${ok ? " ok" : ""}`}>
      {segments.map((seg, i) => {
        const earned = perSeg[i].length > 0;
        const showX = !earned && !fullCoverage && namesMissingIdea(i);
        if (!earned && !showX) {
          return <span key={i} className="exq-seg">{seg}</span>;
        }
        // BOX RULE: the single pair the line earned sits at its END, glued to
        // the last word — never mid-text, never stacked.
        const { head, tail } = splitTail(seg);
        return (
          <span key={i} className="exq-seg">
            {head}
            <span className="exq-tail">
              {tail}
              {earned && <DoubleTick />}
              {showX && (
                <span className="exq-x" data-app-tooltip="No marks for this line" aria-label="No marks">
                  <Icon name="close" size={14} />
                </span>
              )}
            </span>
          </span>
        );
      })}
    </div>
  );
}

/** ANSWER GUIDE: the typed-answer area is split into one box per key idea —
 *  marks ÷ 2 boxes (8 marks → 4 boxes, 4 marks → 2, 10 marks → 5 …) — so the
 *  learner can see exactly where to type each point. Each box becomes one
 *  line of the answer text, which is exactly one statement under the marking
 *  standard, so the existing marker is fed unchanged. */
function splitIntoParts(text: string, n: number): string[] {
  const lines = text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const parts =
    lines.length > n ? [...lines.slice(0, n - 1), lines.slice(n - 1).join("\n")] : lines;
  while (parts.length < n) parts.push("");
  return parts;
}

/** Join the per-idea boxes back into the single answer text the marker sees. */
function joinParts(parts: string[]): string {
  return parts
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
    .join("\n");
}

/** Typed answer block under an exercise question: the learner's answer is checked
 *  semantically against key ideas from the lesson; the correct answer is revealed
 *  only once the learner's own answer covers enough of those ideas. */
export function ExerciseQuestion({
  check,
  maxMarks,
  saved,
  savedOk,
  savedTries,
  onSave,
  onTries,
  canReveal,
  unitUs,
}: {
  check: ExerciseCheck;
  /** facilitator-defined maximum; defaults to two marks per generated key idea */
  maxMarks?: number;
  saved: string;
  savedOk: boolean;
  /** how many of the allowed checks the learner has already used */
  savedTries: number;
  onSave: (text: string, ok: boolean, marks?: number) => void;
  /** persists the number of checks used */
  onTries: (n: number) => void;
  /** super user only — allows revealing the answer without a correct attempt */
  canReveal?: boolean;
  /** unit standard code — lets the LLM review log its token usage per unit */
  unitUs?: string;
}) {
  // ANSWER GUIDE: one box per key idea (marks ÷ 2 boxes). `parts` holds the
  // per-box text; `val` — the joined answer, one line per box — feeds the
  // existing marker, LLM review, spell checker and save path unchanged.
  const nParts = check.concepts.length;
  const [parts, setParts] = useState<string[]>(() => splitIntoParts(saved, check.concepts.length));
  const [editingAnswer, setEditingAnswer] = useState(false);
  const val = useMemo(() => joinParts(parts), [parts]);
  // Auto-grow each answer box to fit its content (see autoGrowTextarea) —
  // re-run whenever the boxes' text changes, including programmatic changes
  // (initial load, reveal, reset) that don't go through the onChange handler.
  const partRefs = useRef<(HTMLTextAreaElement | null)[]>([]);
  useEffect(() => {
    partRefs.current.forEach((el) => autoGrowTextarea(el));
  }, [parts]);
  // Re-measure on viewport/orientation changes too: rotating a phone changes
  // the box's width, which reflows the text and can change how tall it needs
  // to be even though the text itself didn't change.
  useEffect(() => {
    const onResize = () => partRefs.current.forEach((el) => autoGrowTextarea(el));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const [result, setResult] = useState<ReturnType<typeof scoreAnswer> | null>(
    () => savedOk || savedTries >= EXQ_MAX_CHECKS ? scoreAnswer(saved, check) : null
  );
  const [revealed, setRevealed] = useState(false);
  // which box the learner is typing in (Word-style: its trailing in-progress
  // word is not spell-reviewed until they leave the field)
  const [focusPart, setFocusPart] = useState<number | null>(null);
  // CHECK LIMIT: a learner may check this question EXQ_MAX_CHECKS times.
  // Super users are exempt. With no checks left the answer locks: the last
  // marked answer is shown and the recorded marks stand.
  const [tries, setTries] = useState(savedTries);
  const checksLeft = Math.max(0, EXQ_MAX_CHECKS - tries);
  // OpenAI's meaning review is authoritative for every concept. `extras`
  // contains only concepts it approved for this exact answer.
  const [extras, setExtras] = useState<Set<number>>(new Set());
  const [reviewing, setReviewing] = useState(false);
  const [reviewedText, setReviewedText] = useState<string | null>(null);
  const [reviewAttempt, setReviewAttempt] = useState(0);
  const [reviewStatus, setReviewStatus] = useState<
    | { kind: "idle" }
    | { kind: "ran"; approved: number; reason: string }
    | { kind: "unavailable"; error?: string }
  >({ kind: "idle" });

  const meaningVerified = reviewStatus.kind === "ran" && reviewedText === val;
  const reviewPending =
    !!result && !result.short && !meaningVerified && reviewStatus.kind !== "unavailable";
  // Deterministic keyword matches are provisional only. Marks and correctness
  // are shown only after OpenAI has reviewed this exact answer.
  const generatedMaxMarks = check.concepts.length * 2;
  const availableMarks = Number.isInteger(maxMarks) && maxMarks! > 0 ? maxMarks! : generatedMaxMarks;
  const withConfiguredMarks = (scored: ReturnType<typeof scoreAnswer>) => ({
    ...scored,
    marks: generatedMaxMarks ? Math.round((scored.marks / generatedMaxMarks) * availableMarks) : 0,
    maxMarks: availableMarks,
  });
  const effectiveResult = result
    ? withConfiguredMarks(scoreAnswer(val, check, extras, meaningVerified ? extras : new Set()))
    : null;
  const ok = meaningVerified && (effectiveResult?.ok ?? false);
  // Submission validation happens after per-question checking. If an older or
  // pasted answer is oversized, always reopen its fields even when it was
  // previously marked correct or has no checks left, so the learner can fix it.
  const overSubmitLimit = val.length > MAX_ACTIVITY_ANSWER_CHARS;
  // no checks left and still not correct: the answer locks with its marks
  const locked = !canReveal && !ok && tries >= EXQ_MAX_CHECKS && !reviewPending;
  const feedback =
    meaningVerified && (ok || result || locked)
      ? explainCheck(val, check, extras, extras)
      : null;
  const missed = feedback?.filter((f) => !f.awarded) ?? [];

  // OpenAI reviews every concept, including deterministic matches, before any
  // marks can be awarded. This prevents keywords in an incoherent answer from
  // earning credit. Saved correct answers are rechecked under this standard.
  useEffect(() => {
    if (!result || result.short || reviewing) return;
    if (reviewedText === val) return; // already reviewed this exact text
    const concepts = check.concepts.map((g, gi) => {
      const label = check.labels?.[gi] ?? g[0];
      const lessonLine = lessonLineFor(check, gi);
      return {
        id: `c${gi}`,
        label,
        lessonLine: lessonLine ?? label,
      };
    });

    setReviewing(true);
    let alive = true;
    void requestSemanticReview(val, concepts, [], unitUs, []).then((res) => {
      if (!alive) return;
      setReviewing(false);
      if (!res.ran) {
        setReviewedText(val);
        setReviewStatus({ kind: "unavailable", error: res.error });
        return;
      }
      const approved = new Set<number>();
      for (const id of res.credited) {
        const gi = Number(id.replace(/^c/, ""));
        if (Number.isInteger(gi) && gi >= 0 && gi < check.concepts.length) approved.add(gi);
      }
      setExtras(approved);
      setReviewedText(val);
      setReviewStatus({ kind: "ran", approved: approved.size, reason: res.reason });
      const rNow = withConfiguredMarks(scoreAnswer(val, check, approved, approved));
      onSave(val, rNow.ok, rNow.marks);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, val, reviewAttempt, reviewedText]);

  // Words drawn from the lesson's answer key so lesson‑specific vocabulary is
  // never flagged as a spelling mistake by the built‑in checker. Learners can
  // also ignore a flagged word (their own name, a brand …) — Word-style.
  const [ignoredWords, setIgnoredWords] = useState<string[]>([]);
  const lessonWords = useMemo(
    () => [...check.answer, ...check.concepts.flat(), ...(check.labels ?? []), ...ignoredWords],
    [check, ignoredWords],
  );
  // Word behaviour: while the learner is typing, the trailing in-progress
  // word of the focused box is not reviewed; the full text is checked once
  // they leave the field.
  const reviewText = useMemo(() => {
    if (focusPart === null) return val;
    return joinParts(
      parts.map((p, i) => (i === focusPart ? p.replace(/[A-Za-z'’-]+$/, "") : p)),
    );
  }, [val, parts, focusPart]);
  const spell = useMemo(() => checkSpelling(reviewText, lessonWords), [reviewText, lessonWords]);
  const misspellings: SpellIssue[] = spell.unique;

  return (
    <div className="exq">
      <div className="exq-marks-hint" aria-label="Marks available for this question">
        <span>
          Marks available: <strong>{availableMarks}</strong>
          {" "}({check.concepts.length} key idea{check.concepts.length === 1 ? "" : "s"})
          {!(ok || result || locked) && (
            <>
              {" "}—{" "}
              {nParts === 1
                ? "write your answer in the box below."
                : "write one key idea in each box below."}
            </>
          )}
        </span>
      </div>
      {!overSubmitLimit && (ok || result || locked) ? (
        <MarkedAnswer
          text={val}
          check={check}
          ok={ok}
          extras={extras}
          semanticReview={meaningVerified ? extras : new Set()}
          pending={reviewPending}
        />
      ) : (
        <>
          <div className="exq-parts" role="group" aria-label="Answer boxes — one key idea per box">
            {parts.map((p, i) => (
              <div className="exq-part" key={i}>
                <div className="exq-part-label" aria-hidden="true">
                  <span className="exq-part-num">{i + 1}</span>
                  <span>
                    {nParts === 1 ? "Your answer" : `Key idea ${i + 1} of ${nParts}`}
                  </span>
                  <span className="exq-part-marks">{availableMarks} total marks</span>
                </div>
                <textarea
                  ref={(el) => {
                    partRefs.current[i] = el;
                    autoGrowTextarea(el);
                  }}
                  className="exq-input exq-part-input"
                  rows={nParts === 1 ? 3 : 2}
                  spellCheck
                  lang="en"
                  autoCorrect="on"
                  autoCapitalize="sentences"
                  aria-label={`Key idea ${i + 1} of ${nParts} — ${availableMarks} total marks available`}
                  placeholder={
                    nParts === 1
                      ? `Type your answer here (at least ${MIN_ANSWER_WORDS} words — explain in your own words), then check it…`
                      : undefined
                  }
                  value={p}
                  onFocus={() => setFocusPart(i)}
                  onInput={(e) => autoGrowTextarea(e.currentTarget)}
                  onChange={(e) => {
                    const next = e.target.value;
                    const nextParts = parts.map((q, j) => j === i ? next : q);
                    setParts(nextParts);
                    onSave(joinParts(nextParts), false);
                    if (result) setResult(null);
                    if (reviewing) setReviewing(false);
                    if (extras.size) setExtras(new Set());
                    if (reviewedText) setReviewedText(null);
                    if (reviewStatus.kind !== "idle") setReviewStatus({ kind: "idle" });
                  }}
                  onBlur={() => {
                    setFocusPart(null);
                    if (!ok) onSave(val, false);
                  }}
                />
              </div>
            ))}
          </div>
          <div className={`exq-character-count${overSubmitLimit ? " over-limit" : ""}`} role={overSubmitLimit ? "alert" : undefined}>
            {val.length.toLocaleString()} / {MAX_ACTIVITY_ANSWER_CHARS.toLocaleString()} characters
            {overSubmitLimit && " — shorten this answer before submitting."}
          </div>
          {val.trim().length > 0 && (
            <CourseEditingTools active={editingAnswer} title={`${check.labels?.[0] ?? "Activity answer"}: spelling`}>
            <div
              className={`exq-spell ${misspellings.length ? "has-issues" : "clean"}`}
              aria-live="polite"
            >
              {misspellings.length === 0 ? (
                <div className="exq-spell-head">
                  <Icon name="checkCircle" size={14} />
                  <span>Spelling looks good.</span>
                </div>
              ) : (
                <>
                  <div className="exq-spell-head">
                    <span className="exq-spell-ico">
                      <Icon name="document" size={13} />
                    </span>
                    <span>Spelling</span>
                    <span className="exq-spell-count">{misspellings.length}</span>
                    <span className="exq-spell-hint">Select a suggestion to correct your answer</span>
                  </div>
                  <ul className="exq-spell-list">
                    {misspellings.map((m) => (
                      <li key={m.start} className="exq-spell-item">
                        <span className="spell-bad">{m.word}</span>
                        {m.suggestions.length > 0 && (
                          <span className="exq-spell-sugg">
                            <span className="exq-spell-arrow" aria-hidden="true">
                              <Icon name="chevronRight" size={13} />
                            </span>
                            {m.suggestions.map((s) => (
                              <button
                                key={s}
                                type="button"
                                className="spell-fix"
                                data-app-tooltip={`Replace “${m.word}” with “${s}”`}
                                onClick={() => {
                                  const re = new RegExp(
                                    `\\b${m.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
                                    "g",
                                  );
                                  const replacement =
                                    /^[A-Z]/.test(m.word) && s.length > 0
                                      ? s[0].toUpperCase() + s.slice(1)
                                      : s;
                                  setParts((prev) => prev.map((p) => p.replace(re, replacement)));
                                  setResult(null);
                                  if (reviewing) setReviewing(false);
                                  setExtras(new Set());
                                  setReviewedText(null);
                                  setReviewStatus({ kind: "idle" });
                                }}
                              >
                                {s}
                              </button>
                            ))}
                          </span>
                        )}
                        <button
                          type="button"
                          className="spell-ignore"
                          data-app-tooltip={`Treat “${m.word}” as correctly spelled`}
                          onClick={() => setIgnoredWords((w) => [...w, m.word])}
                        >
                          Ignore
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            </CourseEditingTools>
          )}
        </>
      )}
      {!ok && (
        <CourseEditingTools active={editingAnswer} title={`${check.labels?.[0] ?? "Activity answer"}: editing`}>
        <div className="exq-check">
          {editingAnswer && <button type="button" className="btn ghost sm" onClick={() => setEditingAnswer(false)}>Done editing answer</button>}
          {locked && !result ? (
            <span className="exq-status wrong">
              No checks left — you have used your {EXQ_MAX_CHECKS} checks for this question, so
              this answer is final: {effectiveResult?.marks ?? 0} of{" "}
              {effectiveResult?.maxMarks ?? check.concepts.length * 2} marks. Submitting the activity records
              your marks; “Try again” starts a fresh attempt with new checks.
            </span>
          ) : result && !locked ? (
            <button
              className="btn ghost"
              onClick={() => {
                setEditingAnswer(true);
                setResult(null);
                setReviewing(false);
                setExtras(new Set());
                setReviewedText(null);
                setReviewStatus({ kind: "idle" });
              }}
            >
              <Icon name="design" size={15} />
              Edit my answer
            </button>
          ) : !result && !locked ? (
            <>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  const r = scoreAnswer(val, check);
                  // a too-short answer is bounced by validation, not marked —
                  // it does not use up one of the learner's checks
                  if (!canReveal && !r.short) {
                    const next = tries + 1;
                    setTries(next);
                    onTries(next);
                  }
                  setResult(r);
                  setEditingAnswer(false);
                  setReviewing(false);
                  setExtras(new Set());
                  setReviewedText(null);
                  setReviewStatus({ kind: "idle" });
                  onSave(val, false);
                }}
              >
                <Icon name="checkCircle" size={15} />
                Check my answer
              </button>
              {!canReveal && (
                <span
                  className="exq-checks-note"
                  data-app-tooltip={`Each question allows ${EXQ_MAX_CHECKS} checks — make your answer as complete as you can before checking`}
                >
                  {tries === 0
                    ? `You can check your answer ${EXQ_MAX_CHECKS} times.`
                    : `Last check — you have used ${tries} of ${EXQ_MAX_CHECKS}.`}
                </span>
              )}
            </>
          ) : null}
          {canReveal && (
            <button className="btn ghost" onClick={() => setRevealed((r) => !r)}>
              <Icon name={revealed ? "eyeOff" : "eye"} size={15} />
              {revealed ? "Hide answer" : "Show answer — super user"}
            </button>
          )}
          {reviewPending && (
            <span className="exq-status reviewing" role="status">
              <span className="exq-spinner" aria-hidden="true" />
              OpenAI is checking your answer for meaning…
            </span>
          )}
          {effectiveResult && !effectiveResult.ok && (meaningVerified || effectiveResult.short) && (
            <span className={`exq-status ${effectiveResult.short ? "short" : "wrong"}`}>
              {effectiveResult.short
                ? `Answer too short — you wrote ${effectiveResult.words} word${effectiveResult.words === 1 ? "" : "s"}. Please explain your answer in your own words — a minimum of ${effectiveResult.minWords} words is required before any marks can be awarded.`
                : `Not quite yet — your answer covers ${effectiveResult.matched} of ${check.concepts.length} key ideas (${effectiveResult.marks}/${effectiveResult.maxMarks} marks). Write ONE key idea per box — a box can earn at most one set of marks — and explain each idea in ≥${MIN_EXPLANATION_WORDS} words, mentioning the concept or a clear synonym. Revisit the lesson and try again.`}
              {!canReveal &&
                (checksLeft > 0
                  ? ` You have ${checksLeft} check${checksLeft === 1 ? "" : "s"} left.`
                  : ` You have used your ${EXQ_MAX_CHECKS} checks — this result is final.`)}
              {reviewStatus.kind === "ran" && (
                <> (OpenAI checked meaning and approved {reviewStatus.approved} of {check.concepts.length} key ideas.)</>
              )}
            </span>
          )}
          {reviewStatus.kind === "unavailable" && (
            <span className="exq-status wrong" role="alert">
              OpenAI could not check this answer for meaning
              {reviewStatus.error ? ` (${reviewStatus.error})` : ""}. No marks are awarded until
              the meaning check succeeds.
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => {
                  setReviewedText(null);
                  setReviewStatus({ kind: "idle" });
                  setReviewAttempt((attempt) => attempt + 1);
                }}
              >
                Retry meaning check
              </button>
            </span>
          )}
        </div>
        </CourseEditingTools>
      )}
      {ok && (
        <div className="exq-status ok">
          <Icon name="checkCircle" size={15} />
          <span className="exq-ok-text">
            Correct — {effectiveResult?.marks ?? 0} of {effectiveResult?.maxMarks ?? availableMarks} marks.
            <DoubleTick />
            <span className="exq-reviewed" data-app-tooltip="OpenAI reviewed each key idea for meaning">
              · Meaning checked by OpenAI
            </span>
          </span>
          {(canReveal || checksLeft > 0) && (
            <button
              type="button"
              className="btn ghost sm"
              style={{ marginLeft: "auto" }}
              data-app-tooltip="Improve your answer to earn more marks"
              onClick={() => {
                setEditingAnswer(true);
                setResult(null);
                setReviewing(false);
                setExtras(new Set());
                setReviewedText(null);
                setReviewStatus({ kind: "idle" });
                onSave(val, false);
              }}
            >
              <Icon name="design" size={14} />
              Edit my answer
            </button>
          )}
        </div>
      )}
      {feedback && missed.length > 0 && (
        <div className="exq-feedback">
          <div className="exq-answer-title">
            <Icon name="info" size={14} />
            Marker's feedback — why marks were not awarded
          </div>
          {missed.map((f) => (
            <div className="exq-miss" key={f.label}>
              <div className="exq-miss-head">
                <span className="exq-cross" aria-label="Not awarded">
                  <Icon name="close" size={14} />
                </span>
                {f.label} — marks not awarded
              </div>
              <p className="exq-miss-p">
                {f.spentBox ? (
                  <>
                    Your box “{f.spentBox}” mentions this idea, but that box already earned its 2
                    marks for another key idea — a box can only earn one pair of ticks. Write
                    “{f.label.toLowerCase()}” in its own box.
                  </>
                ) : f.closest ? (
                  <>
                    Your box “{f.closest}” was not awarded these marks — it says something
                    different and does not express “{f.label.toLowerCase()}”.
                  </>
                ) : (
                  <>Nothing in your answer speaks to this point, so its 2 marks could not be awarded.</>
                )}
              </p>
            </div>
          ))}
        </div>
      )}
      {(ok || revealed) && (
        <div className="exq-answer">
          <div className="exq-answer-title">
            <Icon name="book" size={14} />
            Correct answer — from the lesson
          </div>
          <ul className="duty-list">
            {check.answer.map((a) => (
              <li key={a}>
                <span className="ico">
                  <Icon name="checkCircle" size={16} />
                </span>
                <span>
                  <AnswerBullet text={a} />
                  {ok && <DoubleTick />}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ---------- unit availability: learners see a unit only from its start day ---------- */

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

/** Parse the start time from a unit's `time` field (e.g. "12h00 - 16h00" or "09:00 - 14:00").
 *  Returns [hour, minute]; defaults to 08:30 if the field is missing or unrecognised. */
function parseUnitStartHM(time: string | undefined): [number, number] {
  if (!time) return [8, 30];
  const m = time.match(/(\d{1,2})\s*[h:]\s*(\d{2})/i);
  if (!m) return [8, 30];
  const h = Math.max(0, Math.min(23, Number(m[1])));
  const min = Math.max(0, Math.min(59, Number(m[2])));
  return [h, min];
}

/** First session date from a unit's dates string (e.g. "24, 31 Jul 2026"), at its start time. */
export function unitUnlockTime(u: UnitStandard): Date | null {
  const day = u.dates.match(/\b(\d{1,2})\b/);
  const mon = u.dates.match(/jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec/i);
  const yr = u.dates.match(/\b(20\d{2})\b/);
  if (!day || !mon || !yr) return null;
  const [h, min] = parseUnitStartHM(u.time);
  return new Date(Number(yr[1]), MONTHS[mon[0].toLowerCase()], Number(day[1]), h, min, 0, 0);
}

/** Learners may only open a unit from its first session day at its start time; staff always can. */
function unitLocked(u: UnitStandard, role: Role): boolean {
  if (isStaff(role)) return false;
  const t = unitUnlockTime(u);
  return !!t && Date.now() < t.getTime();
}

function fmtUnlock(t: Date): string {
  const hh = String(t.getHours()).padStart(2, "0");
  const mm = String(t.getMinutes()).padStart(2, "0");
  return `${t.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}, ${hh}:${mm}`;
}

const ACTIVITY_LABELS: Record<UnitActivity, string> = {
  "Lesson & Training Aids": "Lesson & training aids",
  "Formative Assessment": "Formative assessment",
  "Summative Assessment": "Summative assessment",
  "POE Evidence": "POE evidence",
};

const ACTIVITY_DETAILS: Record<UnitActivity, { icon: string; description: string }> = {
  "Lesson & Training Aids": { icon: "presenter", description: "Work through the lesson and supporting materials." },
  "Formative Assessment": { icon: "clipboard", description: "Practise what you have learned and check your understanding." },
  "Summative Assessment": { icon: "certificate", description: "Complete the assessment to demonstrate your skills." },
  "POE Evidence": { icon: "folder", description: "Gather your workplace evidence for your portfolio." },
};

export function CoursePage({
  progress,
  navigate,
  profile,
}: {
  progress: ProgressState;
  navigate: (r: Route) => void;
  profile: Profile;
}) {
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [programmeTab, setProgrammeTab] = useState("flow");
  const phone = usePhoneView();
  const programmeTabs = [
    { id: "flow", label: "How modules work" },
    { id: "about", label: "About the programme" },
    { id: "purpose", label: "Purpose & rationale" },
    { id: "learning", label: "What you'll learn" },
  ];
  const inline = useInlineCourse(isAdminRole(profile.role));
  const { meta: COURSE_META, blurb: COURSE_BLURB, modules: MODULES, moduleFlow: MODULE_FLOW, programmeAbout: PROGRAMME_ABOUT, programmePurpose: PROGRAMME_PURPOSE, whatYoullLearn: WHAT_YOULL_LEARN } = inline.course;
  const [deletingCourse, setDeletingCourse] = useState(false);
  const [selectedCourseId] = useState(activeCourseId);
  const [courseDeleteBusy, setCourseDeleteBusy] = useState(false);
  const [courseDeleteError, setCourseDeleteError] = useState("");
  const canDeleteCourse = !phone && isAdminRole(profile.role) && selectedCourseId.startsWith("custom-");
  const removeCourse = async () => {
    if (!canDeleteCourse || courseDeleteBusy) return;
    setCourseDeleteBusy(true);
    setCourseDeleteError("");
    try {
      deleteCustomCourse(selectedCourseId);
      await flushKey(courseStorageKey(selectedCourseId), !!supabase);
      localStorage.setItem("itss.activeCourse", "itss");
      location.reload();
    } catch (error) {
      setCourseDeleteError(error instanceof Error ? error.message : "Could not delete the course. Please try again.");
      setCourseDeleteBusy(false);
    }
  };
  return (
    <>
      <header className="course-page-heading">
      <img className="course-page-heading-art" src="/images/courses/learning-charcoal.svg" alt="" width="80" height="80" />
      <div className="course-page-heading-copy">
      <div className="eyebrow">
        <Icon name="book" size={15} />
        Course
      </div>
      <h1 className="page-title">{inline.text(COURSE_META.title, (d, v) => { d.meta.title = v; }, "title")}</h1>
      <p className="page-sub">{inline.text(COURSE_BLURB, (d, v) => { d.blurb = v; }, "blurb")}</p>
      </div>
      <div className="course-switch">
        {!phone && isAdminRole(profile.role) && <button className="btn ghost sm" onClick={() => setCreatingCourse(true)}><Icon name="plus" size={15} /> Add course</button>}
        {inline.controls}
        {canDeleteCourse && <button className="btn ghost sm danger-text" onClick={() => setDeletingCourse(true)}><Icon name="trash" size={15} /> Delete course</button>}
      </div>
      </header>
      {!phone && creatingCourse && <CourseCreator onClose={() => setCreatingCourse(false)} />}
      {!phone && deletingCourse && <ConfirmModal
        title="Delete course?"
        message={<>
          <p>Delete “{inline.text(COURSE_META.title, (d, v) => { d.meta.title = v; }, "title")}”? This removes the custom course from the shared course list for everyone. Existing learner records and uploaded files are kept.</p>
          {courseDeleteError && <p role="alert" className="auth-error">{courseDeleteError}</p>}
        </>}
        confirmLabel={courseDeleteBusy ? "Deleting…" : "Delete course"}
        busy={courseDeleteBusy}
        danger
        onCancel={() => setDeletingCourse(false)}
        onConfirm={() => void removeCourse()}
      />}
      <div className="meta-row" style={{ display: "none" }}>
        <a
          className="pill"
          href={`https://allqs.saqa.org.za/showQualification.php?id=${COURSE_META.saqaId}`}
          target="_blank"
          rel="noopener noreferrer"
          data-app-tooltip="View the registered qualification on SAQA"
        >
          <span className="ico">
            <Icon name="certificate" size={15} />
          </span>
          SAQA ID {inline.text(COURSE_META.saqaId, (d, v) => { d.meta.saqaId = v; }, "saqaId")}
        </a>
        <span className="pill">
          <span className="ico">
            <Icon name="trend" size={15} />
          </span>
          NQF Level {inline.text(COURSE_META.nqfLevel, (d, v) => { d.meta.nqfLevel = Number(v); }, "nqfLevel")}
        </span>
        <span className="pill">
          <span className="ico">
            <Icon name="award" size={15} />
          </span>
          {inline.text(COURSE_META.credits, (d, v) => { d.meta.credits = Number(v); }, "credits")} Credits
        </span>
        <span className="pill">
          <span className="ico">
            <Icon name="book" size={15} />
          </span>
          {MODULES.length} Modules · {TOTAL_UNITS} Unit Standards
        </span>
        <span className="pill">
          <span className="ico">
            <Icon name="clock" size={15} />
          </span>
          {inline.text(COURSE_META.time, (d, v) => { d.meta.time = v; }, "time")}
        </span>
        <span className="pill">
          <span className="ico">
            <Icon name="shield" size={15} />
          </span>
          {inline.text(COURSE_META.qualityAssurance, (d, v) => { d.meta.qualityAssurance = v; }, "Text")}
        </span>
      </div>

      <h2 className="section-title">
        <span className="ico">
          <Icon name="dashboard" size={20} />
        </span>
        Modules
      </h2>
      {inline.editing && <button type="button" className="btn ghost sm" disabled={inline.busy} onClick={() => inline.change(d => { d.modules.push({ id: `module-${crypto.randomUUID()}`, name: "New module", icon: "book", activities: 0, units: [] }); })}><Icon name="plus" size={15} />Add module</button>}
      <div className="card-grid modules-grid">
        {MODULES.map((m, i) => {
          const c = moduleCompletion(progress, m.id);
          const credits = m.units.reduce((n, u) => n + u.credits, 0);
          return (
            <div
              key={m.id}
              className="card clickable module-card"
              role={inline.editing ? undefined : "button"}
              tabIndex={inline.editing ? undefined : 0}
              onKeyDown={e => { if (!inline.editing && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); navigate({ page: "module", moduleId: m.id }); } }}
              onClick={() => { if (!inline.editing) navigate({ page: "module", moduleId: m.id }); }}
            >
              <div className="module-banner-container">
              {inline.editing ? <label className={`module-hero module-image-live${m.image ? "" : " module-image-empty"}`} data-app-tooltip="Click to upload a banner image">
                {m.image ? <img src={m.image} alt={`Module ${i + 1} banner`} /> : <span>Upload banner image</span>}
                <span className="module-image-hint"><Icon name="upload" size={16} />{m.image ? "Replace image" : "Upload image"}</span>
                <input type="file" className="module-image-input" aria-label={`Upload Module ${i + 1} banner image`} accept="image/png,image/jpeg,image/webp" disabled={inline.busy}
                  onChange={async event => {
                    const input = event.currentTarget;
                    const file = input.files?.[0];
                    if (!file) return;
                    input.setCustomValidity("");
                    try {
                      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Choose a PNG, JPEG or WebP image.");
                      const image = await fileToImageDataUrl(file);
                      inline.change(d => { d.modules[i].image = image; });
                      input.value = "";
                    } catch (error) { input.setCustomValidity(error instanceof Error ? error.message : "Could not read image."); input.reportValidity(); }
                  }} />
              </label> : m.image && <span className="module-hero"><img src={m.image} alt="" loading="lazy" /></span>}
              {inline.editing && m.image && <ImageDownload src={m.image} name={`Module-${i + 1}-${m.name}`} />}
              </div>
              <div className="head">
                <span className="ico">
                  <Icon name={m.icon} size={22} />
                </span>
                <div>
                  <h3>
                    Module {i + 1}: {inline.text(m.name, (d, v) => { d.modules[i].name = v; }, "Module name")}
                  </h3>
                </div>
              </div>
              <span className="sub module-sub">
                {m.units.length} {m.occupationalKind ? "learning modules" : "unit standards"} · {credits} credits · {inline.text(m.activities, (d, v) => { d.modules[i].activities = Number(v); }, "Activities")} activities
              </span>
              {inline.editing && <>
                <button type="button" className="btn ghost sm danger-text" disabled={inline.busy} onClick={event => { event.stopPropagation(); inline.change(d => { d.modules = d.modules.filter(item => item.id !== m.id); }); }}><Icon name="trash" size={14} />Delete module</button>
              </>}
              <div className="bar-row">
                <Bar value={c} green={c === 1} />
                <span className="pct">{Math.round(c * 100)}%</span>
              </div>

            </div>
          );
        })}
      </div>

      <div hidden>
      <div className="tabs" role="tablist" aria-label="Programme information">
        {programmeTabs.map((tab, index) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`programme-tab-${tab.id}`}
            aria-controls={`programme-panel-${tab.id}`}
            aria-selected={programmeTab === tab.id}
            tabIndex={programmeTab === tab.id ? 0 : -1}
            className={`tab${programmeTab === tab.id ? " active" : ""}`}
            onClick={() => setProgrammeTab(tab.id)}
            onKeyDown={(event) => {
              let nextIndex = index;
              if (event.key === "ArrowRight") nextIndex = (index + 1) % programmeTabs.length;
              else if (event.key === "ArrowLeft") nextIndex = (index + programmeTabs.length - 1) % programmeTabs.length;
              else if (event.key === "Home") nextIndex = 0;
              else if (event.key === "End") nextIndex = programmeTabs.length - 1;
              else return;
              event.preventDefault();
              setProgrammeTab(programmeTabs[nextIndex].id);
              document.getElementById(`programme-tab-${programmeTabs[nextIndex].id}`)?.focus();
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <section role="tabpanel" id="programme-panel-flow" aria-labelledby="programme-tab-flow"
        hidden={programmeTab !== "flow"}>
      <h2 className="section-title module-flow-block">
        <span className="ico">
          <Icon name="target" size={20} />
        </span>
        How each module works
      </h2>
      <div className="card about-card module-flow-block">
        <div className="flow-steps">
          {MODULE_FLOW.steps.map((s, i) => (
            <div className="flow-step" key={i}>
              <span className={`num${i === MODULE_FLOW.steps.length - 1 ? " last" : ""}`}>
                {i + 1}
              </span>
              <span className="nm">{inline.text(s.name!, (d, v) => { d.moduleFlow.steps[i].name = v; }, "name")}</span>
              <span className="ds">
                {inline.text(s.desc!, (d, v) => { d.moduleFlow.steps[i].desc = v; }, "desc")}
              </span>
            </div>
          ))}
        </div>
        <div className="flow-after">
          <Icon name="award" size={22} />
          <span>
            After all modules: <strong>Remedials</strong> (if needed) →{" "}
            <strong>
              <Gloss text="FISA" />
            </strong>{" "}
            → <strong>Logbook sign-off</strong> → Certification ({inline.text(COURSE_META.credits, (d, v) => { d.meta.credits = Number(v); }, "credits")} credits)
          </span>
        </div>
      </div>

      </section>

      <section role="tabpanel" id="programme-panel-about" aria-labelledby="programme-tab-about"
        hidden={programmeTab !== "about"}>
      <h2 className="section-title">
        <span className="ico">
          <Icon name="info" size={20} />
        </span>
        About this programme
      </h2>
      <div className="card about-card">
        <p className="about-intro">{inline.text(PROGRAMME_ABOUT.intro, (d, v) => { d.programmeAbout.intro = v; }, "intro")}</p>
        <p className="lesson-p">{inline.text(PROGRAMME_ABOUT.lead, (d, v) => { d.programmeAbout.lead = v; }, "lead")}</p>
        <div className="about-grid">
          {PROGRAMME_ABOUT.outcomes.map((o, i) => (
            <div className="about-item" key={i}>
              <Icon name={o.icon} size={22} />
              <span>{inline.text(o.text!, (d, v) => { d.programmeAbout.outcomes[i].text = v; }, "text")}</span>
            </div>
          ))}
        </div>
        <a
          className="about-link"
          href={PROGRAMME_ABOUT.saqaLink.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          {PROGRAMME_ABOUT.saqaLink.label} ↗
        </a>
      </div>
      </section>

      <section role="tabpanel" id="programme-panel-purpose" aria-labelledby="programme-tab-purpose"
        hidden={programmeTab !== "purpose"}>
      <h2 className="section-title">
        <span className="ico">
          <Icon name="certificate" size={20} />
        </span>
        Purpose and rationale of the qualification
      </h2>
      <div className="card about-card">
        <p className="about-intro">{inline.text(PROGRAMME_PURPOSE.intro, (d, v) => { d.programmePurpose.intro = v; }, "intro")}</p>

        <div className="about-label">Your qualification pathway</div>
        <div className="path-row">
          {PROGRAMME_PURPOSE.pathway.map((p, i) => (
            <React.Fragment key={i}>
              {i > 0 && (
                <span className="path-arrow">
                  <Icon name="chevronRight" size={18} />
                </span>
              )}
              <div className={`path-card${p.current ? " current" : ""}`}>
                <Icon name={p.icon} size={26} />
                <div className="t">{inline.text(p.title!, (d, v) => { d.programmePurpose.pathway[i].title = v; }, "title")}</div>
                <div className="d">
                  {inline.text(p.desc!, (d, v) => { d.programmePurpose.pathway[i].desc = v; }, "desc")}
                </div>
              </div>
            </React.Fragment>
          ))}
        </div>
        <p className="lesson-p">{inline.text(PROGRAMME_PURPOSE.pathwayNote, (d, v) => { d.programmePurpose.pathwayNote = v; }, "pathwayNote")}</p>

        <div className="about-label">The qualification is designed to</div>
        <div className="about-grid four">
          {PROGRAMME_PURPOSE.designedTo.map((o, i) => (
            <div className="about-item" key={i}>
              <Icon name={o.icon} size={22} />
              <span>
                {inline.text(o.text!, (d, v) => { d.programmePurpose.designedTo[i].text = v; }, "text")}
              </span>
            </div>
          ))}
        </div>

        <div className="about-label">To qualify, you must demonstrate competence in 13 areas</div>
        <div className="about-grid">
          {PROGRAMME_PURPOSE.competencies.map((o, i) => (
            <div className="about-item" key={i}>
              <Icon name={o.icon} size={22} />
              <span>{inline.text(o.text!, (d, v) => { d.programmePurpose.competencies[i].text = v; }, "text")}</span>
            </div>
          ))}
        </div>
        <p className="lesson-p">
          <strong>NB:</strong> {inline.text(PROGRAMME_PURPOSE.nb, (d, v) => { d.programmePurpose.nb = v; }, "Text")}
        </p>

        <div className="about-label">Rationale</div>
        <p className="lesson-p" style={{ marginBottom: 2 }}>
          <span className="rationale-p">
            {inline.text(PROGRAMME_PURPOSE.rationaleLead, (d, v) => { d.programmePurpose.rationaleLead = v; }, "Text")}
          </span>{" "}
          {inline.text(PROGRAMME_PURPOSE.rationale, (d, v) => { d.programmePurpose.rationale = v; }, "Text")}
        </p>
      </div>
      </section>

      <section role="tabpanel" id="programme-panel-learning" aria-labelledby="programme-tab-learning"
        hidden={programmeTab !== "learning"}>
      <h2 className="section-title">
        <span className="ico">
          <Icon name="book" size={20} />
        </span>
        What you'll learn
      </h2>
      <div className="about-grid four" style={{ maxWidth: 1200 }}>
        {WHAT_YOULL_LEARN.areas.map((a, i) => (
          <div className="about-item" key={i}>
            <Icon name={a.icon} size={22} />
            <span className="area-body">
              <span className="area-t">{inline.text(a.text!, (d, v) => { d.whatYoullLearn.areas[i].text = v; }, "text")}</span>
              <span className="area-d">{inline.text(a.desc!, (d, v) => { d.whatYoullLearn.areas[i].desc = v; }, "desc")}</span>
            </span>
          </div>
        ))}
      </div>
      <div className="fact-grid">
        {WHAT_YOULL_LEARN.facts.map((f, i) => (
          <div className="fact-card" key={i}>
            <Icon name={f.icon} size={28} />
            <div className="lbl">{inline.text(f.label!, (d, v) => { d.whatYoullLearn.facts[i].label = v; }, "label")}</div>
            {f.value && <div className="val">{inline.text(f.value!, (d, v) => { d.whatYoullLearn.facts[i].value = v; }, "value")}</div>}
            {f.detail && <div className="det">{inline.text(f.detail!, (d, v) => { d.whatYoullLearn.facts[i].detail = v; }, "detail")}</div>}
            {f.pills && (
              <div className="fact-pills">
                {f.pills.map((p) => (
                  <span className="fact-pill" key={p}>
                    {p}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      </section>
      </div>
    </>
  );
}

const UNIT_TILE_BANNER_TITLES: Record<string, string> = {
  "8252": "Business Reports",
  "10135": "Project Teamwork",
  "HWSW": "Hardware & Software",
  "HWSW2": "Hardware Illustrated",
  "114055": "Ethics & Professionalism",
  "114050": "Business & IT",
  "114051": "Technical Meetings",
  "114059": "Work Planning & Delivery",
  "114074": "Network Architecture",
  "114046": "LAN Management",
  "114076": "Computer Research",
  "114183": "OS Troubleshooting",
  "114058": "Multi-User Systems",
};

const UNIT_TILE_PHOTOS: Record<string, { src: string; alt: string; credit?: string; referenceHeader?: boolean }> = {
  "8252": { src: "/figures/unit-8252-reference-header.webp", alt: "US 8252, Business Reports, Module 1: Personal Development. A laptop displaying charts beside a report being written.", referenceHeader: true },
  "10135": { src: "/figures/unit-10135-reference-header.webp", alt: "US 10135, Project Teamwork, Module 1: Personal Development. A project team collaborating around a laptop.", referenceHeader: true },
  "HWSW": { src: "/figures/unit-HWSW-reference-header.webp", alt: "HWSW, Hardware and Software, Module 1: Personal Development. Close-up of a processor and motherboard.", referenceHeader: true },
  "HWSW2": { src: "/figures/unit-HWSW2-reference-header.webp", alt: "HWSW2, Hardware Illustrated, Module 1: Personal Development. Computer components and an illustrated hardware guide.", referenceHeader: true },
  "114055": { src: "/figures/unit-114055-reference-header.webp", alt: "US 114055, Ethics and Professionalism, Module 1: Personal Development. A presenter discussing integrity, respect and responsibility.", referenceHeader: true },
  "114050": { src: "/figures/unit-114050-reference-header.webp", alt: "US 114050, Business and IT, Module 1: Personal Development. A screen illustrating the relationship between business and information technology.", referenceHeader: true },
  "114051": { src: "/figures/unit-114051-reference-header.webp", alt: "US 114051, Technical Meetings, Module 1: Personal Development. A presenter explaining a technical diagram to colleagues.", referenceHeader: true },
  "114059": { src: "/figures/unit-114059-reference-header.webp", alt: "Work Planning and Delivery, Module 1: Personal Development. A notebook with a plan, schedule, execute and deliver checklist.", referenceHeader: true },
  "114074": { src: "/figures/unit-114074-reference-header.webp", alt: "US 114074, Network Architecture, Module 2: Client Server Networking. Computers, routers and servers connected with blue network cables.", referenceHeader: true },
  "114046": { src: "/figures/unit-114046-reference-header.webp", alt: "US 114046, LAN Management, Module 2: Client Server Networking. A network switch and blue Ethernet cables in a computer lab.", referenceHeader: true },
  "114076": { src: "/figures/unit-114076-reference-header.webp", alt: "US 114076, Computer Research, Module 2: Client Server Networking. Research books, a laptop and an open notebook.", referenceHeader: true },
  "114183": { src: "/figures/unit-114183-reference-header.webp", alt: "US 114183, OS Troubleshooting, Module 2: Client Server Networking. A technician repairing a computer beside a troubleshooting screen.", referenceHeader: true },
  "114058": { src: "/figures/unit-114058-reference-header.webp", alt: "US 114058, Multi-User Systems, Module 2: Client Server Networking. Three user workstations beside server racks.", referenceHeader: true },
};

export function ModulePage({
  moduleId,
  profile,
  progress,
  navigate,
}: {
  moduleId: string;
  profile: Profile;
  progress: ProgressState;
  navigate: (r: Route) => void;
}) {
  const [activeUnit, setActiveUnit] = useState<number | null>(null);
  const inline = useInlineCourse(isAdminRole(profile.role));
  const mod = inline.course.modules.find(m => m.id === moduleId);
  useEffect(() => {
    // Course generation can replace module IDs while an older module route is
    // still stored in the browser. Return to the populated course overview
    // instead of presenting a misleading empty-course error.
    if (!mod) navigate({ page: "course" });
  }, [mod, navigate]);
  if (!mod) return null;
  const idx = inline.course.modules.indexOf(mod);
  const credits = mod.units.reduce((n, u) => n + u.credits, 0);
  const c = moduleCompletion(progress, mod.id);

  return (
    <>
      <header className="module-summary">
      <div className="module-summary-top">
      <div className="crumbs">
        <button onClick={() => navigate({ page: "course" })}>My Course</button>
        <Icon name="chevronRight" size={13} />
        <span>Module {idx + 1}</span>
      </div>
      </div>
      <div className="module-summary-heading">
      <img className="module-summary-art" src={/\bLAN\b|\bWAN\b|network/i.test(mod.name) ? "/images/learning-activities/network-blue.svg" : /server|database|computer/i.test(`${mod.icon} ${mod.name}`) ? "/images/learning-activities/server-blue.svg" : "/images/courses/learning-charcoal.svg"} alt="" width="96" height="96" />
      <div className="module-summary-title-copy">
      <div className="eyebrow">Module {idx + 1} of {inline.course.modules.length}</div>
      <h1 className="page-title">{inline.text(mod.name, (d, v) => { d.modules[idx].name = v; }, "Module name")}</h1>
      </div>
      {inline.controls}
      </div>
      <div className="module-summary-stats">
      <div className="meta-row">
        <span className="pill">
          <span className="ico">
            <Icon name="book" size={15} />
          </span>
          {mod.units.length} {mod.occupationalKind ? "learning modules" : "unit standards"}
        </span>
        <span className="pill">
          <span className="ico">
            <Icon name="award" size={15} />
          </span>
          {credits} credits
        </span>
        <span className="pill">
          <span className="ico">
            <Icon name="exercise" size={15} />
          </span>
          {mod.activities} activities
        </span>
        <span className="pill">
          <span className="ico">
            <Icon name="target" size={15} />
          </span>
          {Math.round(c * 100)}% complete
        </span>
      </div>
      <div className="module-summary-progress">
        <Bar value={c} green={c === 1} />
      </div>
      </div>
      </header>

      {mod.occupationalKind && !mod.units.length && isAdminRole(profile.role) && !inline.editing && <OccupationalHeadingLoader />}
      {inline.editing && <div className="module-edit-actions"><button type="button" className="btn ghost sm" disabled={inline.busy} onClick={() => {
        setActiveUnit(mod.units.length);
        inline.change(d => { d.modules[idx].units.push({ us: `new-${crypto.randomUUID().slice(0, 8)}`, title: "New unit standard", nqf: 5, credits: 0, dates: "", time: "" }); });
      }}><Icon name="plus" size={15} />Add unit standard</button>
      <button type="button" className="btn ghost sm" disabled={inline.busy} onClick={() => inline.change(d => {
        (d.modules[idx].resourceFolders ??= []).push({ id: crypto.randomUUID(), name: "New folder", files: [] });
      })}><Icon name="folder" size={15} />Add folder</button></div>}
      {inline.editing && <ModuleTileGenerator key={mod.id} module={mod} courseId={inline.course.id} caption={`Module ${idx + 1} · ${mod.name}`} disabled={inline.busy} onBusyChange={inline.metadataBusy}
        onImage={(us, image) => inline.saveUnitImage(mod.id, us, image)} />}
      {inline.editing && <div className="unit-heading-layout-help">
        <span>Drag Move or Resize below a tile to adjust its heading. Layout changes apply to all unit cards in this course.</span>
        <button type="button" className="btn ghost sm" disabled={inline.busy} onClick={() => inline.change(d => { delete d.unitCardLayout; })}>Reset heading layout</button>
      </div>}
      <div className={`module-unit-grid${activeCourseId() === "itss" && mod.id === "m1" ? " personal-development-grid" : ""}`}>
      <CourseResourceFolders course={inline.course} module={mod} editing={inline.editing} canManage={isAdminRole(profile.role)} disabled={inline.busy} onChange={inline.change} />
      {mod.units.map((u, ui) => {
        const locked = unitLocked(u, profile.role);
        const defaultPhoto = UNIT_TILE_PHOTOS[u.us];
        const photo = u.image ? { src: u.image, alt: u.title, referenceHeader: !!u.imageIncludesText } : defaultPhoto;
        const credit = photo?.credit ? BASE_FIGURE_DEFAULTS[photo.credit] : undefined;
        return (
          <div className="module-unit-item" key={u.us}>
          <div
            className={`unit-row module-unit-card has-photo${photo?.referenceHeader ? " has-reference-header" : ""}${locked ? " locked" : ""}`}
            role={inline.editing ? undefined : "button"}
            tabIndex={locked || inline.editing ? undefined : 0}
            onKeyDown={e => { if (!locked && !inline.editing && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); navigate({ page: "unit", moduleId: mod.id, unitId: u.us }); } }}
            onClick={() => !locked && !inline.editing && navigate({ page: "unit", moduleId: mod.id, unitId: u.us })}
          >
            <span className="module-unit-media">
              <UnitCardBanner src={photo?.src} alt={photo?.alt ?? u.title} referenceHeader={photo?.referenceHeader}
                code={usLabel(u.us)} title={UNIT_TILE_BANNER_TITLES[u.us] ?? u.title} caption={`Module ${idx + 1} · ${mod.name}`}
                editable={inline.editing && activeUnit === ui} disabled={inline.busy} onBusyChange={inline.metadataBusy} toolsTargetId={`unit-heading-tools-${ui}`}
                onUpload={(image, includesText = false) => inline.change(d => { const unit = d.modules[idx].units.find(item => item.us === u.us); if (unit) { unit.image = image; unit.imageIncludesText = includesText; } })} />
              {credit && !u.image && <a className="module-unit-photo-credit" href={credit.sourceUrl}
                target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
                {credit.author} {"\u00b7"} {credit.license}
              </a>}
            </span>
            <div className="main">
              <UnitCardHeading layout={inline.course.unitCardLayout} editable={inline.editing && !inline.busy} toolsTargetId={`unit-heading-tools-${ui}`}
                onChange={layout => inline.change(d => { d.unitCardLayout = layout; })}>
                <span className="module-unit-code">{inline.editing && activeUnit === ui ? <>US {inline.text(u.us, (d, v) => { d.modules[idx].units[ui].us = v; }, "Unit standard code")}</> : usLabel(u.us)}</span>
                <span className="t">
                  {inline.text(u.title, (d, v) => { d.modules[idx].units[ui].title = v; }, "title", activeUnit === ui)}
                </span>
              </UnitCardHeading>

            </div>
            <span className="chev">
              <Icon name={locked ? "lock" : "chevronRight"} size={17} />
            </span>
          </div>
          {inline.editing && <div id={`unit-heading-tools-${ui}`} className="unit-heading-tools" aria-label="Tile heading tools" />}
          {inline.editing && <UnitLiveActions module={mod} index={ui} editing={activeUnit === ui} onEdit={active => setActiveUnit(active ? ui : null)} disabled={inline.busy} onBusyChange={inline.metadataBusy}
            onChange={update => inline.change(d => { const target = d.modules.find(item => item.id === mod.id); if (target) update(target); })} />}
          </div>
        );
      })}
      </div>
    </>
  );
}

const MAX_SLIDE_MB = 10;

function fmtSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type UnitTab = "overview" | "lesson" | "material" | "notes" | "exercises" | "questions" | "assignments" | "practical" | "workbook" | "memo" | "guide" | "logbook" | "quiz" | "selfassessment" | "evaluation" | "plan" | `custom-${string}` | `pdf-${string}`;

/** Built-in lesson decks shipped with the app (public/downloads), per unit
 *  standard — always shown on the Course material tab ahead of uploads. */
const BUILTIN_DECKS: Record<string, { name: string; url: string }[]> = {
  "114050": [
    { name: "Principles of Business", url: "/downloads/US-114050-Principles-of-Business.pdf" },
    { name: "Lesson 2 — Systems Theory", url: "/downloads/US-114050-L2-Systems-Theory.pdf" },
    { name: "Lesson 3 — IT in Business", url: "/downloads/US-114050-L3-IT-in-Business.pdf" },
    { name: "Lesson 4 — Business Information Needs", url: "/downloads/US-114050-L4-Business-Information-Needs.pdf" },
  ],
  "114051": [
    { name: "Knowledge of Technical Meetings", url: "/downloads/US-114051-L1-Knowledge-of-Meetings.pdf" },
    { name: "Lesson 2 — Preparing the Meeting", url: "/downloads/US-114051-L2-Preparing-the-Meeting.pdf" },
    { name: "Lesson 3 — Chairing the Meeting", url: "/downloads/US-114051-L3-Chairing-the-Meeting.pdf" },
    { name: "Lesson 4 — Post-Meeting Follow-Up", url: "/downloads/US-114051-L4-Post-Meeting-Follow-Up.pdf" },
  ],
  "252034": [
    { name: "Monitor & Evaluate Team Members — Lesson Slides", url: "/downloads/US-252034-Monitor-Evaluate-Performance.pdf" },
  ],
};

const UNIT_TAB_KEY = "itss.unittab";
const lessonStorage = createLessonStorage(() => localStorage, () => sessionStorage, TENANT_ID);
const UNIT_TAB_US_KEY = "itss.unittab.us";
const UNIT_TABS: UnitTab[] = ["overview", "lesson", "material", "notes", "exercises", "questions", "assignments", "practical", "workbook", "memo", "guide", "logbook", "quiz", "selfassessment", "evaluation", "plan"];

/** Restore the saved tab only for the same unit standard — opening another US always starts on Overview. */
function loadUnitTab(unitId: string): UnitTab {
  const savedFor = lessonStorage.read(UNIT_TAB_US_KEY);
  const saved = lessonStorage.read(UNIT_TAB_KEY) as UnitTab | null;
  return savedFor === unitId && saved && (UNIT_TABS.includes(saved) || /^(custom-|pdf-)/.test(saved)) ? saved : "overview";
}

/* Per-learner lesson state under itss.* keys so it cloud-syncs with the account
   and never leaks between profiles sharing a device. */
const lessonStepKey = (profileId: string, unitId: string) => courseScopedKey(`itss.lessonstep.${profileId}.${unitId}`);
const lessonQuizKey = (profileId: string, unitId: string) => courseScopedKey(`itss.lessonquiz.${profileId}.${unitId}`);

function loadLessonStep(profileId: string, unitId: string): number {
  const raw =
    lessonStorage.read(lessonStepKey(profileId, unitId)) ??
    lessonStorage.read(`lessonStep:${unitId}`); // legacy device-wide key
  const n = raw ? Number(raw) : 0;
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function loadLessonQuizState(profileId: string, unitId: string): LessonQuizState {
  const raw = lessonStorage.read(lessonQuizKey(profileId, unitId));
  return raw === null ? { answers: {}, checked: {}, attempts: {} } : parseLessonQuizState(raw);
}

export function UnitPage(props: Omit<React.ComponentProps<typeof UnitPageContent>, "course" | "found">) {
  const [course, setCourse] = useState(activeCourse);
  useEffect(() => {
    const refresh = () => setCourse(activeCourse());
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === "itss.activeCourse" || event.key === courseStorageKey(activeCourseId())) refresh();
    };
    refresh();
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const mod = course.modules.find(module => module.units.some(unit => unit.us === props.unitId));
  const unit = mod?.units.find(unit => unit.us === props.unitId);
  useEffect(() => {
    if (!unit) props.navigate({ page: "course" });
  }, [unit, props.navigate]);
  // Resolve the unit before mounting its hooks, including after catalogue updates.
  if (!mod || !unit) return null;
  return <UnitPageContent key={`${course.id}:${props.profile.id}:${props.unitId}`} {...props} course={course} found={{ module: mod, unit }} />;
}

function UnitPageContent({
  course,
  found,
  unitId,
  profile,
  progress,
  toggleActivity,
  saveQuizResult,
  setLogbookField,
  setLogbookFields,
  saveExerciseResult,
  navigate,
}: {
  course: CourseData;
  found: NonNullable<ReturnType<typeof findUnit>>;
  unitId: string;
  profile: Profile;
  progress: ProgressState;
  toggleActivity: (us: string, a: UnitActivity) => void;
  saveQuizResult: (us: string, score: number, total: number, quizId?: string, attempt?: unknown) => void;
  setLogbookField: (us: string, key: string, value: string | boolean) => void;
  setLogbookFields: (us: string, fields: Record<string, string | boolean>) => void;
  saveExerciseResult: (us: string, exId: string, score: number, total: number) => void;
  navigate: (r: Route) => void;
}) {
  const MODULES = course.modules;
  const COURSE_META = course.meta;
  const [tab, setTab] = useState<UnitTab>(() => loadUnitTab(unitId));
  const [tabLabels, updateTabLabels] = useUnitTabLabels(unitId);
  const [tabLayout, persistTabLayout] = useUnitTabLayout(unitId);
  const [addingTab, setAddingTab] = useState(false);
  const [tabManagerOpen, setTabManagerOpen] = useState(false);
  const [legacyLogbookOpen, setLegacyLogbookOpen] = useState(false);
  const [newTabName, setNewTabName] = useState("");
  const [savingTab, setSavingTab] = useState(false);
  const [tabSaveError, setTabSaveError] = useState("");
  const updateTabLayout = async (updater: Parameters<typeof persistTabLayout>[0]) => {
    try { return await persistTabLayout(updater); }
    catch (error) {
      setTabSaveError(error instanceof Error ? `The tab could not be saved. ${error.message}` : "The tab could not be saved. Please try again.");
      return undefined;
    }
  };
  const phone = usePhoneView();
  const builtUnit = useBuiltUnit(unitId);
  const [unitBuilderOpen, setUnitBuilderOpen] = useState(false);
  const unitBuilderDialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => { setUnitBuilderOpen(false); }, [unitId]);
  useEffect(() => {
    const dialog = unitBuilderDialogRef.current;
    if (!dialog) return;
    if (unitBuilderOpen && !dialog.open) dialog.showModal();
    else if (!unitBuilderOpen && dialog.open) dialog.close();
  }, [unitBuilderOpen]);
  const [inlineUnit, setInlineUnit] = useState<UnitContent | undefined>(() => loadInlineDraft(profile.id, unitId));
  const inlineDraftOwner = `${profile.id}:${unitId}`;
  const inlineDraftOwnerRef = useRef(inlineDraftOwner);
  useEffect(() => {
    if (inlineDraftOwnerRef.current !== inlineDraftOwner) return;
    if (inlineUnit) saveInlineDraft(profile.id, unitId, inlineUnit);
    else clearInlineDraft(profile.id, unitId);
  }, [inlineDraftOwner, inlineUnit, profile.id, unitId]);
  useEffect(() => {
    if (inlineDraftOwnerRef.current === inlineDraftOwner) return;
    inlineDraftOwnerRef.current = inlineDraftOwner;
    setInlineUnit(loadInlineDraft(profile.id, unitId));
  }, [inlineDraftOwner, profile.id, unitId]);
  // Keep the selected tab's group visible when navigating between sections.
  const tabsRef = useRef<HTMLDivElement>(null);
  const [openNavGroup, setOpenNavGroup] = useState<string | null>(null);
  useEffect(() => setOpenNavGroup(null), [unitId]);
  useEffect(() => {
    tabsRef.current
      ?.querySelector(".tab.active")
      ?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [tab]);
  const [noteId, setNoteId] = useState<string | null>(null);
  /** selected titled quiz on the Quiz tab (null = quiz chooser) */
  const [quizId, setQuizId] = useState<string | null>(null);
  /** super-user-only ideal answers open per exercise */
  const [idealOpen, setIdealOpen] = useState<Record<string, boolean>>({});
  /** bumped per exercise on "Try again" so the answer blocks remount empty */
  const [exReset, setExReset] = useState<Record<string, number>>({});
  const [activityEditor, setActivityEditor] = useState<{ kind: "exercises" | "questionSessions"; index: number | null; value: Exercise } | null>(null);
  const [activitySaving, setActivitySaving] = useState(false);
  const [selfAssessmentDraft, setSelfAssessmentDraft] = useState<UnitContent["selfAssessment"]>();
  const [selfAssessmentSaving, setSelfAssessmentSaving] = useState(false);
  const [selfAssessmentError, setSelfAssessmentError] = useState("");
  useEffect(() => { setSelfAssessmentDraft(undefined); setSelfAssessmentError(""); }, [unitId]);
  const [markingActivity, setMarkingActivity] = useState<string | null>(null);
  const markingActivityRef = useRef(false);
  const [activityMarkError, setActivityMarkError] = useState<Record<string, string>>({});
  const [activityEditError, setActivityEditError] = useState("");
  /** edX-style lesson wizard — index of the section currently on screen */
  const [lessonStep, setLessonStep] = useState<number>(() => loadLessonStep(profile.id, unitId));
  /** lesson-view per-slide quiz answers, keyed by section index — persisted per learner */
  const [savedLessonQuiz, setSavedLessonQuiz] = useState<LessonQuizState>(
    () => loadLessonQuizState(profile.id, unitId)
  );
  /** staff-only toggle: reveal correct answer on every slide quiz */
  const [showAnswers, setShowAnswers] = useState(false);
  /** clicked lesson figure shown fullscreen in a lightbox (null = closed) */
  type LightboxItem = { src: string; caption: string; credit?: string; creditUrl?: string };
  const [lightbox, setLightbox] = useState<{ items: LightboxItem[]; index: number } | null>(null);
  const lightboxRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const toggleFullscreen = () => {
    const el = lightboxRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {});
    }
  };
  useEffect(() => {
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);
  useEffect(() => {
    if (!lightbox && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  }, [lightbox]);
  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        setLightbox((lb) => (lb ? { ...lb, index: (lb.index - 1 + lb.items.length) % lb.items.length } : lb));
      } else if (e.key === "ArrowRight") {
        setLightbox((lb) => (lb ? { ...lb, index: (lb.index + 1) % lb.items.length } : lb));
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightbox]);

  /** Presenter mode: walk through every figure in every section of the current lesson. */
  type PresenterImageSlide = {
    kind: "image";
    src: string;
    caption: string;
    sectionTitle: string;
    sectionIndex: number;
    figureId?: string;
    bullets?: string[];
    note?: string;
  };
  type PresenterQuizSlide = {
    kind: "quiz";
    sectionTitle: string;
    questions: { q: string; options: string[]; answer: number; explain?: string }[];
  };
  type PresenterSlide = PresenterImageSlide | PresenterQuizSlide;
  /** Acronyms that appear on HWSW2 slides — used to render a glossary below the presenter notes. */
  const ACRONYM_GLOSSARY: Record<string, string> = {
    CPU: "Central Processing Unit",
    GPU: "Graphics Processing Unit",
    APU: "Accelerated Processing Unit",
    NPU: "Neural Processing Unit",
    TPU: "Tensor Processing Unit",
    DPU: "Data Processing Unit",
    RAM: "Random Access Memory",
    ROM: "Read-Only Memory",
    DIMM: "Dual In-line Memory Module",
    SODIMM: "Small Outline DIMM",
    DDR: "Double Data Rate",
    DDR4: "Double Data Rate 4",
    DDR5: "Double Data Rate 5",
    SSD: "Solid State Drive",
    HDD: "Hard Disk Drive",
    NVMe: "Non-Volatile Memory Express",
    "M.2": "M.2 form factor (successor to mSATA)",
    SATA: "Serial Advanced Technology Attachment",
    PCIe: "Peripheral Component Interconnect Express",
    PSU: "Power Supply Unit",
    VRM: "Voltage Regulator Module",
    BIOS: "Basic Input/Output System",
    UEFI: "Unified Extensible Firmware Interface",
    CMOS: "Complementary Metal-Oxide Semiconductor",
    IO: "Input/Output",
    USB: "Universal Serial Bus",
    HDMI: "High-Definition Multimedia Interface",
    DP: "DisplayPort",
    VGA: "Video Graphics Array",
    DVI: "Digital Visual Interface",
    LAN: "Local Area Network",
    WAN: "Wide Area Network",
    WLAN: "Wireless Local Area Network",
    "Wi-Fi": "Wireless Fidelity (IEEE 802.11 wireless networking)",
    NIC: "Network Interface Card",
    MAC: "Media Access Control (address)",
    IP: "Internet Protocol",
    DNS: "Domain Name System",
    DHCP: "Dynamic Host Configuration Protocol",
    LGA: "Land Grid Array (CPU socket)",
    PGA: "Pin Grid Array (CPU socket)",
    BGA: "Ball Grid Array (surface-mount chip)",
    AIO: "All-In-One (liquid cooler)",
    LED: "Light-Emitting Diode",
    OLED: "Organic Light-Emitting Diode",
    LCD: "Liquid Crystal Display",
    VR: "Virtual Reality",
    AR: "Augmented Reality",
    AI: "Artificial Intelligence",
    ML: "Machine Learning",
    OS: "Operating System",
    API: "Application Programming Interface",
    SDK: "Software Development Kit",
    IDE: "Integrated Development Environment",
    SQL: "Structured Query Language",
    HTML: "HyperText Markup Language",
    CSS: "Cascading Style Sheets",
    JS: "JavaScript",
    HTTP: "HyperText Transfer Protocol",
    HTTPS: "HyperText Transfer Protocol Secure",
    URL: "Uniform Resource Locator",
    VPN: "Virtual Private Network",
    VM: "Virtual Machine",
    IoT: "Internet of Things",
    SaaS: "Software as a Service",
    PaaS: "Platform as a Service",
    IaaS: "Infrastructure as a Service",
    POST: "Power-On Self-Test",
    MBR: "Master Boot Record",
    GPT: "GUID Partition Table",
    GUID: "Globally Unique Identifier",
    TPM: "Trusted Platform Module",
    GUI: "Graphical User Interface",
    CLI: "Command-Line Interface",
    SPI: "Serial Peripheral Interface",
    NOR: "NOR Flash (Not-OR non-volatile memory)",
    NAND: "NAND Flash (Not-AND non-volatile memory)",
    FAT: "File Allocation Table",
    FAT32: "File Allocation Table (32-bit)",
    NTFS: "New Technology File System",
    exFAT: "Extended File Allocation Table",
    SOIC: "Small Outline Integrated Circuit",
    WSON: "Wettable-flank Small Outline No-lead",
    DFN: "Dual Flat No-lead",
    QFN: "Quad Flat No-lead",
    DIP: "Dual In-line Package",
    AMI: "American Megatrends Inc. (BIOS/UEFI vendor)",
    EFI: "Extensible Firmware Interface",
    ACPI: "Advanced Configuration and Power Interface",
    SMBIOS: "System Management BIOS",
    ECC: "Error-Correcting Code (memory)",
    XMP: "Extreme Memory Profile",
    EXPO: "AMD Extended Profiles for Overclocking",
    TDP: "Thermal Design Power",
    PWM: "Pulse-Width Modulation",
    RGB: "Red Green Blue (lighting/colour)",
    SMART: "Self-Monitoring, Analysis and Reporting Technology",
    RAID: "Redundant Array of Independent Disks",
    LBA: "Logical Block Addressing",
    ATA: "Advanced Technology Attachment",
    PATA: "Parallel Advanced Technology Attachment",
    eSATA: "External Serial Advanced Technology Attachment",
    mSATA: "mini-SATA",
    AHCI: "Advanced Host Controller Interface",
    TRIM: "TRIM command (SSD block clean-up)",
    SLC: "Single-Level Cell (flash)",
    MLC: "Multi-Level Cell (flash)",
    TLC: "Triple-Level Cell (flash)",
    QLC: "Quad-Level Cell (flash)",
    MHz: "Megahertz",
    GHz: "Gigahertz",
    Gbps: "Gigabits per second",
    Mbps: "Megabits per second",
    MB: "Megabyte",
    GB: "Gigabyte",
    TB: "Terabyte",
    Mbit: "Megabit",
    Gbit: "Gigabit",
    ATX: "Advanced Technology Extended (motherboard form factor)",
    ITX: "Information Technology Extended (small form factor)",
    mATX: "micro-ATX",
    "Mini-ITX": "Mini Information Technology Extended",
    OEM: "Original Equipment Manufacturer",
    SoC: "System on a Chip",
    ARM: "Advanced RISC Machine",
    RISC: "Reduced Instruction Set Computer",
    x86: "x86 instruction set architecture",
    x64: "64-bit x86 architecture (also called AMD64/x86-64)",
    ADT: "Advanced Digital Technology",
    ESD: "Electrostatic Discharge",
    PoE: "Power over Ethernet",
    NAS: "Network Attached Storage",
    SAN: "Storage Area Network",
    iSCSI: "Internet Small Computer Systems Interface",
    KVM: "Keyboard, Video and Mouse (switch)",
    IPMI: "Intelligent Platform Management Interface",
    iDRAC: "Integrated Dell Remote Access Controller",
    iLO: "Integrated Lights-Out (HPE remote management)",
    ISP: "Internet Service Provider",
    SSID: "Service Set Identifier",
    TCP: "Transmission Control Protocol",
    UDP: "User Datagram Protocol",
    ICMP: "Internet Control Message Protocol",
    TLS: "Transport Layer Security",
    SSL: "Secure Sockets Layer",
    UPS: "Uninterruptible Power Supply",
    ADC: "Analog-to-Digital Converter",
    DAC: "Digital-to-Analog Converter",
    EMI: "Electromagnetic Interference",
    EDR: "Endpoint Detection and Response",
    MDM: "Mobile Device Management",
    WSUS: "Windows Server Update Services",
  };
  /**
   * Per-figure supplement: acronyms that appear on the slide image itself but
   * may not be present in the caption/bullets. Keys are figure ids from
   * content.ts; values are acronyms to force-include in the glossary.
   */
  const SLIDE_EXTRA_ACRONYMS: Record<string, string[]> = {
    "hwsw2-bios-uefi": [
      "BIOS", "UEFI", "OS", "POST", "CMOS", "MBR", "GPT", "TPM", "GUI",
      "PCIe", "SPI", "NOR", "FAT32", "SOIC", "WSON", "DFN", "AMI",
    ],
  };
  /** Find every acronym from the glossary that appears in the given text (case-sensitive word match). */
  const findAcronyms = (text: string): { term: string; expansion: string }[] => {
    const seen = new Set<string>();
    const found: { term: string; expansion: string }[] = [];
    for (const term of Object.keys(ACRONYM_GLOSSARY)) {
      // Escape regex metacharacters (e.g., "." in "M.2", "-" in "Wi-Fi")
      const safe = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(?:^|[^A-Za-z0-9])(${safe})(?:$|[^A-Za-z0-9])`);
      if (re.test(text) && !seen.has(term)) {
        seen.add(term);
        found.push({ term, expansion: ACRONYM_GLOSSARY[term] });
      }
    }
    return found;
  };
  const [presenter, setPresenter] = useState<{ slides: PresenterSlide[]; index: number } | null>(null);
  const [presenterAnswers, setPresenterAnswers] = useState<Record<number, number>>({});
  const [presenterChecked, setPresenterChecked] = useState(false);
  const [presenterPassed, setPresenterPassed] = useState(false);
  const presenterRef = useRef<HTMLDivElement | null>(null);
  const closePresenter = () => {
    setPresenter(null);
    setPresenterAnswers({});
    setPresenterChecked(false);
    setPresenterPassed(false);
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  };
  useEffect(() => {
    if (!presenter) return;
    const nextKeys = ["ArrowRight", "ArrowDown", "PageDown", " ", "Enter", "n", "N"];
    const prevKeys = ["ArrowLeft", "ArrowUp", "PageUp", "Backspace", "p", "P"];
    const onKey = (e: KeyboardEvent) => {
      const cur = presenter.slides[presenter.index];
      const onQuiz = cur && cur.kind === "quiz";
      if (e.key === "Escape") {
        return;
      }
      // While on quiz slide (before passing), block navigation keys
      if (onQuiz && !presenterPassed) return;
      if (nextKeys.includes(e.key)) {
        e.preventDefault();
        setPresenter((p) => (p ? { ...p, index: Math.min(p.index + 1, p.slides.length - 1) } : p));
      } else if (prevKeys.includes(e.key)) {
        e.preventDefault();
        setPresenter((p) => (p ? { ...p, index: Math.max(0, p.index - 1) } : p));
      } else if (e.key === "Home") {
        e.preventDefault();
        setPresenter((p) => (p ? { ...p, index: 0 } : p));
      } else if (e.key === "End") {
        e.preventDefault();
        setPresenter((p) => (p ? { ...p, index: p.slides.length - 1 } : p));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presenter, presenterPassed]);
  // Detect exit-fullscreen while presenter is open → close presenter (unless quiz not passed).
  useEffect(() => {
    if (!presenter) return;
    const onFs = () => {
      const cur = presenter.slides[presenter.index];
      if (cur && cur.kind === "quiz" && !presenterPassed) {
        // re-enter fullscreen to keep student on the quiz until they pass
        presenterRef.current?.requestFullscreen?.().catch(() => {});
        return;
      }
      if (!document.fullscreenElement) setPresenter(null);
    };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, [presenter, presenterPassed]);

  // switching to a different unit standard always lands on its Overview tab
  useEffect(() => {
    setTab(loadUnitTab(unitId));
    setQuizId(null);
    setLessonStep(loadLessonStep(profile.id, unitId));
  }, [unitId, profile.id]);

  useEffect(() => {
    void lessonStorage.save(UNIT_TAB_KEY, tab);
    void lessonStorage.save(UNIT_TAB_US_KEY, unitId);
  }, [tab, unitId]);
  const [lessonSaveNotice, setLessonSaveNotice] = useState("");
  const saveLessonState = useCallback(async (key: string, value: string) => {
    const result = await lessonStorage.save(key, value, (savedKey, savedValue) => flushValue(savedKey, savedValue, true));
    if (result === "session") setLessonSaveNotice("Browser storage is full. Your latest lesson changes are kept in this tab, but cloud saving could not be confirmed. Keep this tab open and reconnect before leaving.");
    if (result === "memory") setLessonSaveNotice("Your latest lesson changes could not be saved. Keep this page open and check browser storage and your connection before leaving.");
  }, []);
  useEffect(() => {
    void saveLessonState(lessonStepKey(profile.id, unitId), String(lessonStep));
  }, [lessonStep, unitId, profile.id, saveLessonState]);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [zipping, setZipping] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const dragIdRef = useRef<string | null>(null);
  const [editNoteId, setEditNoteId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const noteFileRef = useRef<HTMLInputElement>(null);
  const { notes: userNotes, sharedNotes, addNote, addSharedNote, removeNote, removeSharedNote, renameNote, renameSharedNote, order, setNoteOrder, titleOverrides, setTitleOverride } = useNotes(profile.id);
  const planFileRef = useRef<HTMLInputElement>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [planUploadPct, setPlanUploadPct] = useState<number | null>(null);
  const { slides: planSlides, addSlide: addPlanSlide, replaceSlide: replacePlanSlide } = usePlanSlides(unitId);
  const { overrides: deckOverrides, setOverride: setDeckOverride } = useDeckOverrides(unitId);
  const deckReplaceRef = useRef<HTMLInputElement>(null);
  const [deckReplacePct, setDeckReplacePct] = useState<number | null>(null);
  const [deckReplaceError, setDeckReplaceError] = useState<string | null>(null);
  const failedFigureRefreshes = useRef(new Set<string>());
  const { edits: lessonEdits, deleteSection: editDeleteSection, setHeading: editHeading, setParagraph: editParagraph, setCaption: editCaption, setKeyed: editKeyed, setSectionBody: editSetSectionBody, setSectionBodyItem: editSetSectionBodyItem, setGeneratedQuiz: editGeneratedQuiz, setAllQuizRetries: editAllQuizRetries, updateGeneratedQuizQuestion: editGeneratedQuizQuestion, removeGeneratedQuizQuestion: editRemoveGeneratedQuizQuestion, deleteGeneratedQuiz: editDeleteGeneratedQuiz, moveFigure: editMoveFig, setScale: editSetScale, setOffsetY: editSetOffsetY, resetSection: editResetSection, setLessonPlan: editSetLessonPlan, setLogbook: editSetLogbook } = useLessonEdits(builtUnit ? `${unitId}.built-${builtUnit.revision}` : unitId, !!inlineUnit);
  const { figurePriorityIds, inlineFigureRefs } = useMemo(() => {
    const none = { figurePriorityIds: [] as string[], inlineFigureRefs: [] as ReturnType<typeof inlineFigureReferences> };
    const source = inlineUnit ?? builtUnit?.content ?? getContent(unitId);
    if (!source?.lesson.length) return none;
    const visible = source.lesson.flatMap((_, index) => lessonEdits.deletedSections?.includes(index) ? [] : [index]);
    const activeIndex = visible.includes(lessonStep)
      ? lessonStep
      : visible.find(index => index >= lessonStep) ?? visible.at(-1);
    if (activeIndex === undefined) return none;
    const section = source.lesson[activeIndex];
    const figureOrder = lessonEdits.figureOrder?.[activeIndex] ?? [];
    const orderedFigures = [...(section.figures ?? [])].sort((a, b) => {
      const aIndex = figureOrder.indexOf(a.id);
      const bIndex = figureOrder.indexOf(b.id);
      return (aIndex < 0 ? Number.MAX_SAFE_INTEGER : aIndex) - (bIndex < 0 ? Number.MAX_SAFE_INTEGER : bIndex);
    });
    const inlineFigureRefs = inlineFigureReferences(lessonEdits.sectionBody?.[activeIndex]?.richHtml);
    const cardFigureIds = section.cards?.flatMap(card => card.figId ? [card.figId] : []) ?? [];
    return {
      figurePriorityIds: Array.from(new Set([...orderedFigures.map(figure => figure.id), ...cardFigureIds, ...inlineFigureRefs.map(ref => ref.id)])),
      inlineFigureRefs,
    };
  }, [builtUnit, inlineUnit, lessonEdits.deletedSections, lessonEdits.figureOrder, lessonEdits.sectionBody, lessonStep, unitId]);
  const inlineFigureIds = useMemo(() => inlineFigureRefs.map(ref => ref.id), [inlineFigureRefs]);
  const figureRecoveryIds = useMemo(
    () => Array.from(new Set([...inlineFigureIds, ...figurePriorityIds.filter(id => !FIGURE_DEFAULTS[id])])),
    [figurePriorityIds, inlineFigureIds]
  );
  const { figures: figureImages, setFigure, removeFigure, refreshFigureUrl, issues: figureIssues } = useLessonFigures(unitId, figurePriorityIds, {
    recoverIds: figureRecoveryIds,
    persistRepairs: isStaff(profile.role),
  });
  const migratingInlineImages = useRef(new Set<string>());
  useEffect(() => {
    if (inlineUnit || !isAdminRole(profile.role)) return;
    const candidates = Object.entries(lessonEdits.sectionBody ?? {}).filter(([, body]) => /<img\b[^>]*src=["']data:image\//i.test(body.richHtml ?? ""));
    if (!candidates.length) return;
    void (async () => {
      for (const [sectionKey, body] of candidates) {
        const migrationKey = `${unitId}:${sectionKey}:${body.richHtml?.length ?? 0}`;
        if (migratingInlineImages.current.has(migrationKey)) continue;
        migratingInlineImages.current.add(migrationKey);
        const root = document.createElement("div");
        root.innerHTML = body.richHtml ?? "";
        let changed = false;
        for (const image of Array.from(root.querySelectorAll<HTMLImageElement>('img[src^="data:image/"]:not([data-figure-id])'))) {
          const id = `lesson-inline-${sectionKey}-${crypto.randomUUID()}`;
          try {
            await setFigure(id, image.src);
          } catch (error) {
            setFigError(error instanceof Error ? error.message : "A lesson image could not be saved.");
            continue;
          }
          image.dataset.figureId = id;
          image.removeAttribute("src");
          changed = true;
        }
        if (changed) {
          const compact = sanitizeSlideHtml(root.innerHTML);
          const compactRoot = document.createElement("div");
          compactRoot.innerHTML = compact;
          editSetSectionBody(Number(sectionKey), { ...body, paragraphs: [saveRichText(compactRoot)], richHtml: compact });
        }
      }
    })();
  }, [editSetSectionBody, inlineUnit, lessonEdits.sectionBody, profile.role, setFigure, unitId]);
  const [generatingQuiz, setGeneratingQuiz] = useState<number | null>(null);
  const [generatingAllQuizzes, setGeneratingAllQuizzes] = useState<{ done: number; total: number } | null>(null);
  const [quizQuestionCount, setQuizQuestionCount] = useState(5);
  const [quizGenerationError, setQuizGenerationError] = useState<string | null>(null);
  const [generatingUnitQuiz, setGeneratingUnitQuiz] = useState(false);
  const [unitQuizCount, setUnitQuizCount] = useState(10);
  const [lessonSplitError, setLessonSplitError] = useState<string | null>(null);
  const [proofreadingSlide, setProofreadingSlide] = useState<number | null>(null);
  const [proofreadStatus, setProofreadStatus] = useState<"" | "done" | "partial" | "error">("");
  const [proofreadError, setProofreadError] = useState("");
  const [proofreadNotice, setProofreadNotice] = useState("");
  const [addingSlide, setAddingSlide] = useState(false);
  const [deletingSlide, setDeletingSlide] = useState(false);
  const [deleteSlideError, setDeleteSlideError] = useState("");
  useEffect(() => { setDeleteSlideError(""); }, [unitId]);
  const [requestedEditMode, setEditMode] = useState(false);
  const editMode = !phone && requestedEditMode;
  const [slideEditOpen, setSlideEditOpen] = useState(false);
  const [assessmentActionsTarget, setAssessmentActionsTarget] = useState<HTMLSpanElement | null>(null);
  const [inlineActionsTarget, setInlineActionsTarget] = useState<HTMLDivElement | null>(null);
  useEffect(() => { setSlideEditOpen(false); }, [unitId, tab, lessonStep]);
  const [tableConfirm, setTableConfirm] = useState<{
    title: string;
    message: React.ReactNode;
    confirmLabel: string;
    action: () => void;
  } | null>(null);
  useEffect(() => { setTableConfirm(null); }, [unitId]);
  const [savingLesson, setSavingLesson] = useState(false);
  const [lessonSaveStatus, setLessonSaveStatus] = useState<"" | "saved" | "error">("");
  const [lessonSaveError, setLessonSaveError] = useState("");
  useEffect(() => { setLessonSaveStatus(""); setLessonSaveError(""); }, [unitId, lessonEdits]);
  const saveLessonToCloud = async (rethrow = false) => {
    if (savingLesson) return;
    if (inlineUnit) { setLessonSaveError("Use Save inline changes and update files in the editing sidebar to save this unit."); setLessonSaveStatus("error"); return; }
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused.isContentEditable) {
      flushSync(() => focused.dispatchEvent(new Event("input", { bubbles: true })));
      focused.blur();
    }
    setSavingLesson(true);
    setLessonSaveStatus("");
    try {
      const editId = builtUnit ? `${unitId}.built-${builtUnit.revision}` : unitId;
      const key = `itss.lessonedits.${courseScopedUnit(editId)}`;
      await flushLessonEdits(key, cachedLessonEdits(key, lessonEdits));
      setLessonSaveStatus("saved");
      setSlideEditOpen(false);
      setEditMode(false);
    } catch (error) {
      setLessonSaveStatus("error");
      setLessonSaveError(error instanceof Error ? error.message : "Cloud save failed. Please retry.");
      if (rethrow) throw error;
    } finally {
      setSavingLesson(false);
    }
  };
  useEffect(() => { setEditMode(!!inlineUnit); }, [unitId, tab, !!inlineUnit]);
  // per-slide "paste text" editor (super user): heading + free-text body
  const [pasteEditor, setPasteEditor] = useState<{ si: number; heading: string; text: string } | null>(null);
  const figFileRef = useRef<HTMLInputElement>(null);
  const pendingFigId = useRef<string | null>(null);
  const [figError, setFigError] = useState<string | null>(null);
  const [figUploading, setFigUploading] = useState(false);
  const [copiedFigure, setCopiedFigure] = useState<string | null>(null);
  const [copyingFigure, setCopyingFigure] = useState(false);
  const [deckId, setDeckId] = useState<string | null>(null);
  const { module: mod, unit: u } = found;
  const idx = MODULES.indexOf(mod);
  const acts = { ...progress.units[u.us]?.activities };
  if (hasFormativeEvidence(progress.units[u.us])) acts["Formative Assessment"] = true;
  const completedActivities = UNIT_ACTIVITIES.filter(activity => acts[activity]).length;
  const baseContent: UnitContent = applyActivityOverrides(builtUnit?.content ?? getContent(u.us) ?? { lesson: [], exercises: [], assignments: [], quiz: [] }, lessonEdits.activityOverrides);
  const selectedContent = inlineUnit ?? baseContent;
  const content = COURSE_META.saqaId === "67465" && unitId === "9533" && selectedContent.workbook
    ? { ...selectedContent, workbook: restore9533Summative(selectedContent.workbook) }
    : selectedContent;
  const slideQuizDefinitions = useMemo(() => content?.lesson.map((section, si) => ({
    heading: section.heading,
    questions: lessonEdits.generatedQuizzes?.[si] ?? section.slideQuiz ?? [],
  })) ?? [], [content?.lesson, lessonEdits.generatedQuizzes]);
  const lessonQuiz = useMemo(() => reconcileLessonQuiz(savedLessonQuiz, slideQuizDefinitions),
    [savedLessonQuiz, slideQuizDefinitions]);
  if (!savedLessonQuiz.identities && lessonQuiz.identities) setSavedLessonQuiz(lessonQuiz);
  const { answers: lessonQuizAnswers, checked: lessonQuizChecked, attempts: lessonQuizAttempts } = lessonQuiz;
  useEffect(() => {
    if (!slideQuizDefinitions.length) return;
    void saveLessonState(lessonQuizKey(profile.id, unitId), JSON.stringify(lessonQuiz));
  }, [lessonQuiz, slideQuizDefinitions, unitId, profile.id, saveLessonState]);
  const originalAssessment8968 = usesAssessment8968(COURSE_META.saqaId, unitId) && !content.assessmentInstrumentDeleted && !content.learnerWorkbook?.workbookTemplateBuilt;
  const workbookDocument = unitId === "114076" && content?.learnerWorkbook?.sourceName === "US-114076-Learner-Workbook.pdf" && !content.learnerWorkbook.replica && !content.learnerWorkbook.workbookTemplateBuilt
    ? undefined
    : content?.learnerWorkbook;
  const visibleLessonIndices = content?.lesson.flatMap((_, si) => lessonEdits.deletedSections?.includes(si) ? [] : [si]) ?? [];
  const activeLessonIndex = visibleLessonIndices.includes(lessonStep) ? lessonStep
    : visibleLessonIndices.find(si => si >= lessonStep) ?? visibleLessonIndices.at(-1);
  const hasPublishedPdfDocuments = !!(content?.learnerWorkbook?.replica || content?.learnerGuide?.replica || content?.practicalTask?.replica);
  const practicalTask = u.us === "114076" ? undefined : content?.practicalTask ?? (hasPublishedPdfDocuments ? undefined : practicalTaskForUnit(u.us));
  // A workbook tab is available whenever the unit supplies one (including
  // uploaded learner-workbook PDFs). Do not hide it for a specific unit.
  const workbookEnabled = !content.assessmentInstrumentDeleted;
  // The lesson plan shown on the tab: inline table edits (shared, cloud-synced) win over the generated plan.
  const planData: LessonPlan | undefined = content?.lessonPlan ? (lessonEdits.lessonPlan ?? content.lessonPlan) : undefined;
  const updatePlan = (mutate: (draft: LessonPlan) => void) => {
    if (!planData) return;
    const draft = structuredClone(planData);
    mutate(draft);
    editSetLessonPlan(draft);
  };
  // The logbook shown on the tab: inline structure edits (shared, cloud-synced) win over the generated logbook.
  const logbookData: LogbookSpec | undefined = content?.logbook ? (lessonEdits.logbook ?? content.logbook) : undefined;
  const quizResult = progress.units[u.us]?.quiz;
  const namedQuizzes = content?.quizzes ?? [];
  const namedQuizResults = progress.units[u.us]?.quizzes ?? {};
  const quizzesCompetent = namedQuizzes.filter((qz) => {
    const r = namedQuizResults[qz.id];
    return r && r.best / r.total >= 0.8;
  }).length;
  const isPrivileged = isStaff(profile.role);
  const isSuperUser = isAdminRole(profile.role) && !phone;
  // Pictures the slide embeds that neither the figure map nor Storage can
  // supply. Editors are told how to repair them; learners only that they are
  // unavailable, since a learner cannot re-insert a picture.
  const unresolvedFigureMessage = useMemo(() => {
    const unresolved = inlineFigureRefs.filter((ref) => figureIssues[ref.id]);
    if (!unresolved.length) return null;
    const names = unresolved.map((ref, index) => `"${ref.alt || `Picture ${index + 1}`}"`);
    const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
    const plural = names.length > 1;
    if (unresolved.some((ref) => figureIssues[ref.id] === "unavailable")) {
      return `The picture${plural ? "s" : ""} ${list} could not be loaded. Check your connection and try again.`;
    }
    if (isPrivileged) {
      return `The picture${plural ? "s" : ""} ${list} could not be found in storage. Delete ${plural ? "them" : "it"} from the slide and use "Insert image at cursor" to add ${plural ? "them" : "it"} again.`;
    }
    return `The picture${plural ? "s" : ""} ${list} ${plural ? "are" : "is"} currently unavailable.`;
  }, [figureIssues, inlineFigureRefs, isPrivileged]);
  // A remembered staff-only tab must never remain open after switching to a
  // learner profile. Learners return to their workbook, while AI marking in
  // the workbook remains available without exposing the memo screen.
  useEffect(() => {
    if (!isPrivileged && tab === "memo") setTab(workbookEnabled ? "workbook" : "overview");
  }, [isPrivileged, tab, workbookEnabled]);
  const unitText = (value: string, update: (draft: UnitContent, text: string) => void, label = "Content") => <InlineText value={value} editable={isSuperUser && !!inlineUnit} multiline placeholder={label} onSave={text => setInlineUnit(current => { if (!current) return current; const next = structuredClone(current); update(next, text); return next; })} />;
  const deleteLessonSlide = async (si: number) => {
    if (!isSuperUser || deletingSlide) return;
    setDeletingSlide(true);
    setDeleteSlideError("");
    try {
      await editDeleteSection(si);
      setLessonStep(visibleLessonIndices.find(index => index > si) ?? visibleLessonIndices.filter(index => index < si).at(-1) ?? 0);
      setPasteEditor(null);
      setEditMode(!!inlineUnit);
      setSlideEditOpen(!!inlineUnit);
    } catch (error) {
      setDeleteSlideError(error instanceof Error ? error.message : "The slide could not be deleted. Please retry.");
    } finally {
      setDeletingSlide(false);
    }
  };

  const blankBuiltActivity = (): Exercise => ({
    id: `manual-activity-${crypto.randomUUID()}`,
    title: "New activity",
    task: "Time: 45 minutes - Activity: Self & Group",
    scenario: [],
    steps: [""],
    questionMarks: [2],
  });
  const saveBuiltContent = async (nextContent: UnitContent) => {
    if (!builtUnit) return;
    if (unitId === "114076" && nextContent.selfAssessment)
      nextContent = { ...nextContent, selfAssessment: fiveResearchSelfAssessment(nextContent.selfAssessment) };
    // Keep the revision stable so lesson edits remain attached when an
    // activity or quiz changes.
    await saveBuiltUnit(unitId, { revision: builtUnit.revision, createdAt: new Date().toISOString(), source: builtUnit.source, content: nextContent, files: builtUnit.files, aiUsed: builtUnit.aiUsed, planSource: builtUnit.planSource });
  };
  const saveSelfAssessment = async () => {
    if (!builtUnit || !isSuperUser || !selfAssessmentDraft || selfAssessmentSaving) return;
    setSelfAssessmentSaving(true);
    setSelfAssessmentError("");
    try {
      if (!selfAssessmentDraft.items.length || selfAssessmentDraft.items.some(item => !item.trim())) {
        throw new Error("Enter at least one checklist item and fill in any empty items.");
      }
      await saveBuiltContent({ ...structuredClone(builtUnit.content), selfAssessment: unitId === "114076" ? fiveResearchSelfAssessment(selfAssessmentDraft) : structuredClone(selfAssessmentDraft) });
      setSelfAssessmentDraft(undefined);
    } catch (error) {
      setSelfAssessmentError(error instanceof Error ? error.message : "The self assessment could not be saved.");
    } finally {
      setSelfAssessmentSaving(false);
    }
  };
  const splitBuiltLessonAtCursor = async (si: number) => {
    setLessonSplitError(null);
    if (!builtUnit || !content) {
      setLessonSplitError("This slide can only be split after the unit has been built.");
      return;
    }
    const editor = document.querySelector<HTMLElement>(`[data-lesson-editor="${si}"]`);
    const selection = window.getSelection();
    if (!editor || !selection || selection.rangeCount === 0) {
      setLessonSplitError("Place your cursor inside the slide text, then click Split slide here.");
      return;
    }
    const caret = selection.getRangeAt(0);
    if (!editor.contains(caret.startContainer)) {
      setLessonSplitError("Place your cursor inside the slide text, then click Split slide here.");
      return;
    }
    const beforeRange = document.createRange();
    beforeRange.selectNodeContents(editor);
    beforeRange.setEnd(caret.startContainer, caret.startOffset);
    const afterRange = document.createRange();
    afterRange.selectNodeContents(editor);
    afterRange.setStart(caret.startContainer, caret.startOffset);
    const beforeWrap = document.createElement("div");
    const afterWrap = document.createElement("div");
    beforeWrap.appendChild(beforeRange.cloneContents());
    afterWrap.appendChild(afterRange.cloneContents());
    const cleanPart = (wrap: HTMLElement) => {
      const heading = wrap.querySelector(':scope > [data-slide-title="true"]');
      const title = heading ? htmlToMarked(heading as HTMLElement) : "";
      heading?.remove();
      const html = sanitizeSlideHtml(wrap.innerHTML);
      const probe = document.createElement("div");
      probe.innerHTML = html;
      return { title, html, text: (probe.textContent ?? "").trim() };
    };
    const before = cleanPart(beforeWrap);
    const after = cleanPart(afterWrap);
    if (!before.text || !after.text) {
      setLessonSplitError("The cursor must leave text on both slides.");
      return;
    }
    const nextContent = structuredClone(builtUnit.content) as UnitContent;
    const original = nextContent.lesson[si];
    const baseHeading = plainSlideText(lessonEdits.headings?.[si] ?? original.heading).trim() || original.heading;
    const current: LessonSection = {
      ...original,
      heading: before.title ? plainSlideText(before.title) : baseHeading,
      paragraphs: [htmlToMarked(beforeWrap)],
      bullets: undefined,
      table: undefined,
      cards: undefined,
      example: undefined,
      examples: undefined,
      slideQuiz: undefined,
    };
    const moved: LessonSection = {
      ...original,
      heading: `${baseHeading} (continued)`,
      paragraphs: [htmlToMarked(afterWrap)],
      bullets: undefined,
      table: undefined,
      cards: undefined,
      example: undefined,
      examples: undefined,
      figures: undefined,
      slideQuiz: original.slideQuiz,
    };
    nextContent.lesson.splice(si, 1, current, moved);
    const revision = crypto.randomUUID();
    const editKey = `itss.lessonedits.${courseScopedUnit(`${unitId}.built-${builtUnit.revision}`)}`;
    const shiftedEdits = lessonEditsAfterSplit(cachedLessonEdits(editKey, lessonEdits), si,
      Object.keys(figureImages).filter(id => /^lesson-added-\d+-/.test(id)));
    await flushLessonEdits(`itss.lessonedits.${courseScopedUnit(`${unitId}.built-${revision}`)}`, shiftedEdits);
    await saveBuiltUnit(unitId, { ...builtUnit, revision, content: nextContent, createdAt: new Date().toISOString() });
    setLessonStep(si + 1);
    setEditMode(true);
  };
  const proofreadLessonSlide = async (si: number) => {
    if (proofreadingSlide !== null) return;
    const editor = document.querySelector<HTMLElement>(`[data-lesson-editor="${si}"]`);
    if (!editor) { setProofreadStatus("error"); setProofreadError("Open the slide text editor before using AI proofreading."); return; }
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      if (node.data.trim()) nodes.push(node);
    }
    if (!nodes.length) { setProofreadStatus("error"); setProofreadError("This slide has no text to proofread."); return; }
    setProofreadingSlide(si);
    setProofreadStatus("");
    setProofreadError("");
    setProofreadNotice("");
    try {
      const response = await fetch("/api/proofread-slide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ segments: nodes.map(node => node.data), model: loadContentModel() }),
        signal: AbortSignal.timeout(65_000),
      });
      const rawResponse = await response.text();
      let data: { segments?: string[]; unchangedSegments?: number; error?: string; usage?: { input_tokens?: number; output_tokens?: number; prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }; model?: string };
      try {
        data = JSON.parse(rawResponse) as typeof data;
      } catch {
        throw new Error(response.ok ? "The proofreading service returned an empty or invalid response. Please retry." : `AI proofreading failed (${response.status}). Please retry.`);
      }
      if (!response.ok || !data.segments || data.segments.length !== nodes.length) throw new Error(data.error ?? "AI proofreading returned incomplete text.");
      const unchangedSegments = data.unchangedSegments ?? 0;
      if (data.usage) void recordTokenUsage({ us: unitId, model: data.model ?? loadContentModel(), promptTokens: data.usage.input_tokens ?? data.usage.prompt_tokens ?? 0, completionTokens: data.usage.output_tokens ?? data.usage.completion_tokens ?? 0, totalTokens: data.usage.total_tokens ?? 0 });
      if (unchangedSegments >= nodes.length) {
        setProofreadStatus("error");
        setProofreadError("AI suggestions could not be validated safely. No slide text was changed. Please retry or edit the text manually.");
        return;
      }
      data.segments.forEach((text, index) => { nodes[index].data = text; });
      editor.dispatchEvent(new Event("input", { bubbles: true }));
      if (unchangedSegments) {
        setProofreadNotice(`${unchangedSegments} text fragment${unchangedSegments === 1 ? " was" : "s were"} left unchanged because the returned edit could not be checked safely.`);
        setProofreadStatus("partial");
      } else {
        setProofreadStatus("done");
      }
    } catch (error) {
      setProofreadStatus("error");
      setProofreadError(error instanceof Error ? error.message : "AI proofreading failed. Please retry.");
    } finally {
      setProofreadingSlide(null);
    }
  };
  const startFirstLessonSlide = () => {
    if (!content || !isSuperUser || addingSlide || visibleLessonIndices.length) return;
    const next = effectiveBuiltContent(content, lessonEdits);
    const si = next.lesson.length;
    next.lesson.push({ heading: u.title, icon: "book", paragraphs: [""] });
    // Use the existing recoverable draft and sidebar save/cancel flow.
    setInlineUnit(next);
    setLessonStep(si);
    setLessonSaveStatus("");
    setEditMode(true);
    setSlideEditOpen(true);
  };
  const addBuiltLessonSlide = async (si: number) => {
    setLessonSplitError(null);
    if (!builtUnit || !content || addingSlide) {
      if (!builtUnit) setLessonSplitError("New slides can be added after the unit has been built.");
      return;
    }
    setAddingSlide(true);
    try {
      const nextContent = structuredClone(builtUnit.content) as UnitContent;
      const newSlide: LessonSection = {
        heading: "",
        icon: "book",
        paragraphs: [],
      };
      nextContent.lesson.splice(si + 1, 0, newSlide);
      const revision = crypto.randomUUID();
      const editKey = `itss.lessonedits.${courseScopedUnit(`${unitId}.built-${builtUnit.revision}`)}`;
      const shiftedEdits = lessonEditsAfterInsert(
        cachedLessonEdits(editKey, lessonEdits),
        si,
        Object.keys(figureImages).filter(id => /^lesson-added-\d+-/.test(id)),
      );
      await flushLessonEdits(`itss.lessonedits.${courseScopedUnit(`${unitId}.built-${revision}`)}`, shiftedEdits);
      await saveBuiltUnit(unitId, { ...builtUnit, revision, content: nextContent, createdAt: new Date().toISOString() });
      setLessonStep(si + 1);
      setEditMode(true);
      setSlideEditOpen(true);
    } catch (error) {
      setLessonSplitError(error instanceof Error ? error.message : "The slide could not be added. Please retry.");
    } finally {
      setAddingSlide(false);
    }
  };
  const updateBuiltActivityList = async (kind: "exercises" | "questionSessions", updater: (items: Exercise[]) => Exercise[]) => {
    const editId = builtUnit ? `${unitId}.built-${builtUnit.revision}` : unitId;
    const key = `itss.lessonedits.${courseScopedUnit(editId)}`;
    const latest = cachedLessonEdits<import("../store").LessonEdits>(key, lessonEdits);
    const currentContent = applyActivityOverrides(builtUnit?.content ?? getContent(unitId) ?? { lesson: [], exercises: [], assignments: [], quiz: [] }, latest.activityOverrides);
    const before = currentContent[kind] ?? [];
    const after = updater([...before]);
    const activityOverrides = { ...latest.activityOverrides };
    for (const item of before) if (!after.some(next => next.id === item.id)) activityOverrides[`${kind}:${item.id}`] = null;
    for (const item of after) if (JSON.stringify(item) !== JSON.stringify(before.find(previous => previous.id === item.id))) activityOverrides[`${kind}:${item.id}`] = item;
    await flushLessonEdits(key, { ...latest, activityOverrides });
  };
  const addBuiltActivity = () => {
    try {
      setActivityEditError("");
      setActivityEditor({ kind: "exercises", index: null, value: blankBuiltActivity() });
      setTab("exercises");
    }
    catch (error) { setActivityEditError(error instanceof Error ? error.message : "The activity could not be added."); }
  };
  const removeBuiltActivity = async (kind: "exercises" | "questionSessions", index: number) => {
    try { await updateBuiltActivityList(kind, items => items.filter((_, i) => i !== index)); if (activityEditor?.kind === kind && activityEditor.index === index) setActivityEditor(null); }
    catch (error) { setActivityEditError(error instanceof Error ? error.message : "The activity could not be removed."); }
  };
  const saveActivityEditor = async () => {
    if (!activityEditor || activitySaving) return;
    setActivitySaving(true);
    try {
      setActivityEditError("");
      const value = { ...activityEditor.value, steps: activityEditor.value.steps.map(q => q.trim()), questionMarks: activityEditor.value.steps.map((_, index) => Number(activityEditor.value.questionMarks?.[index] ?? 2)) };
      if (!value.title.trim() || !value.steps.length || value.steps.some(q => !q)) throw new Error("Enter a heading and fill in each question.");
      if (value.questionMarks.some(mark => !Number.isInteger(mark) || mark < 1 || mark > 100)) throw new Error("Enter whole-number marks from 1 to 100 for every question.");
      const token = (await supabase?.auth.getSession())?.data.session?.access_token;
      const response = await fetch("/api/generate-activity-answers", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ title: value.title, questions: value.steps, model: loadContentModel(), source: plainSlideText([...(value.scenario ?? []), JSON.stringify(content?.lesson ?? [])].join("\n")).slice(0, 60_000) }),
        signal: AbortSignal.timeout(55_000),
      });
      const generated = await response.json();
      if (!response.ok) throw new Error(generated.error || "Model answers could not be generated. Please retry.");
      if (!Array.isArray(generated.checks) || generated.checks.length !== value.steps.length) throw new Error("Incomplete model answers received. Please retry.");
      value.checks = generated.checks;
      value.task = generated.task || value.task;
      value.modelAnswer = value.checks!.map((check, i) => ({ heading: value.steps[i], bullets: check.answer }));
      await updateBuiltActivityList(activityEditor.kind, items => activityEditor.index === null
        ? [...items, value]
        : items.map(item => item.id === value.id ? value : item));
      setActivityEditor(null);
    }
    catch (error) { setActivityEditError(error instanceof Error ? error.message : "The activity could not be saved."); }
    finally { setActivitySaving(false); }
  };
  const submitActivityAnswers = async (ex: Exercise) => {
    if (markingActivityRef.current || !ex.checks?.length) return;
    markingActivityRef.current = true;
    setMarkingActivity(ex.id);
    setActivityMarkError(previous => ({ ...previous, [ex.id]: "" }));
    try {
      // The component prop can be one render behind the last textarea input.
      // Read the latest persisted pack so submit never marks an older snapshot.
      const latestProgress = loadProgress(profile.id);
      const latestLogbook = latestProgress.units[u.us]?.logbook ?? {};
      const answers = ex.checks.map((_, i) => String(latestLogbook[`exq.${ex.id}.${i}`] ?? ""));
      if (answers.some(answer => !answer.trim())) throw new Error("Answer each question before submitting.");
      if (answers.some(answer => answer.length > MAX_ACTIVITY_ANSWER_CHARS)) throw new Error("Keep each question's answer under 4,000 characters before submitting.");
      let score = 0;
      for (let i = 0; i < ex.checks.length; i++) {
        const check = ex.checks[i];
        const answerKey = `exq.${ex.id}.${i}`;
        const reviewedText = String(latestLogbook[`${answerKey}.reviewedText`] ?? "");
        const reviewedMarks = Number(latestLogbook[`${answerKey}.marks`]);
        if (reviewedText === answers[i] && Number.isFinite(reviewedMarks) && reviewedMarks >= 0) {
          score += Math.min(reviewedMarks, questionMaxMarks(ex, i));
          continue;
        }
        const concepts = check.concepts.map((group, gi) => ({ id: `c${gi}`, label: check.labels?.[gi] ?? group[0], lessonLine: lessonLineFor(check, gi) ?? check.answer.join("\n") }));
        const result = await requestSemanticReview(answers[i], concepts, [], u.us);
        if (!result.ran || result.error) throw new Error("AI marking is unavailable. Your answers are kept; please submit again. No attempt was used.");
        const credited = new Set(result.credited.filter(id => concepts.some(c => c.id === id))).size;
        score += Math.round((credited / check.concepts.length) * questionMaxMarks(ex, i));
      }
      saveExerciseResult(u.us, ex.id, score, ex.checks.reduce((total, _check, index) => total + questionMaxMarks(ex, index), 0));
      // Make the answer text and result durable before navigation or a closed
      // cloud-sync debounce can interrupt the save.
      await flushProgress(profile.id);
    } catch (error) {
      setActivityMarkError(previous => ({ ...previous, [ex.id]: error instanceof Error ? error.message : "Could not mark answers. Please retry." }));
    } finally {
      markingActivityRef.current = false;
      setMarkingActivity(null);
    }
  };
  const isEmptyGeneratedBuiltActivity = (ex: Exercise) =>
    /^Questioning\s+[-–—]\s+Prepare a (?:time|cost) estimate for an element of work$/i.test(ex.title)
    || (ex.title === "New activity" && ex.steps?.[0] === "Add the first learner question.")
    || (ex.title === "Activity 1" && ex.steps?.[0] === "Add the first learner question.");
  const visibleActivities = content
    ? [
        ...content.exercises.map((ex, index) => ({ ex, kind: "exercises" as const, index })),
        ...(content.questionSessions ?? []).map((ex, index) => ({ ex, kind: "questionSessions" as const, index })),
      ].filter(({ ex }) => !builtUnit || ex.id.startsWith("manual-") || !isEmptyGeneratedBuiltActivity(ex))
    : [];
  const slideQuizSource = (si: number) => {
    if (!content) return "";
    const section = content.lesson[si];
    const body = lessonEdits.sectionBody?.[si];
    const paragraphs = body ? body.paragraphs : section.paragraphs.map((value, index) => lessonEdits.paragraphs?.[`${si}:${index}`] ?? value);
    const bullets = body ? body.bullets ?? [] : (section.bullets ?? []).map((value, index) => lessonEdits.bullets?.[`${si}:${index}`] ?? value);
    const lines = [
      lessonEdits.headings?.[si] ?? section.heading,
      ...paragraphs,
      ...bullets,
      ...(section.cards ?? []).flatMap((card, index) => [
        lessonEdits.cards?.[`${si}:${index}:t`] ?? card.title,
        lessonEdits.cards?.[`${si}:${index}:d`] ?? card.text,
        ...(card.table ? [...card.table.headers, ...card.table.rows.flat()] : []),
      ]),
      ...(section.table ? [
        ...section.table.headers.map((cell, column) => lessonEdits.tableCells?.[`${si}:h:${column}`] ?? cell),
        ...section.table.rows.flatMap((row, rowIndex) => row.map((cell, column) => lessonEdits.tableCells?.[`${si}:${rowIndex}:${column}`] ?? cell)),
      ] : []),
      ...(section.example ? [section.example.title, ...section.example.lines] : []),
      ...(section.examples ?? []).flatMap(example => [example.title, ...example.lines]),
      ...sectionFigures(si, section.figures).flatMap(figure => [
        `Figure: ${lessonEdits.captions?.[figure.id] ?? figure.caption}`,
        ...(figure.hint ? [`Figure description: ${figure.hint}`] : []),
        ...(figure.note ? [`Figure note: ${figure.note}`] : []),
        ...(figure.bullets ?? []),
      ]),
    ];
    return lines.map(plainSlideText).map(line => line.trim()).filter(Boolean).join("\n");
  };
  const slideQuizImages = (si: number) => {
    if (!content) return [];
    const section = content.lesson[si];
    const ids = [
      ...sectionFigures(si, section.figures).map(figure => figure.id),
      ...(section.cards ?? []).flatMap(card => card.figId ? [card.figId] : []),
    ];
    return Array.from(new Set(ids)).flatMap(id => {
      const source = figureImages[id]?.image ?? FIGURE_DEFAULTS[id]?.src;
      if (!source) return [];
      if (/^(?:https?:\/\/|data:image\/)/i.test(source)) return [source];
      return [new URL(source, window.location.origin).href];
    }).slice(0, 4);
  };
  const generateSlideQuiz = async (si: number) => {
    if (!content) return;
    setGeneratingQuiz(si); setQuizGenerationError(null);
    const source = slideQuizSource(si);
    try {
      const response = await fetch("/api/generate-slide-quiz", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slideText: source, slideImages: slideQuizImages(si), count: quizQuestionCount, model: loadContentModel() }) });
      const data = await response.json() as { questions?: QuizQuestion[]; error?: string };
      if (!response.ok || !data.questions?.length) throw new Error(data.error ?? "No questions were returned.");
      editGeneratedQuiz(si, data.questions);
    } catch (error) { setQuizGenerationError(error instanceof Error ? error.message : "Quiz generation failed."); }
    finally { setGeneratingQuiz(null); }
  };
  const generateQuizzesForEverySlide = async () => {
    if (!content || generatingAllQuizzes || generatingQuiz !== null) return;
    const slides = visibleLessonIndices;
    setGeneratingAllQuizzes({ done: 0, total: slides.length });
    setQuizGenerationError(null);
    try {
      for (let index = 0; index < slides.length; index += 1) {
        const si = slides[index];
        const source = slideQuizSource(si);
        const response = await fetch("/api/generate-slide-quiz", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slideText: source, slideImages: slideQuizImages(si), count: quizQuestionCount, model: loadContentModel() }) });
        const data = await response.json() as { questions?: QuizQuestion[]; error?: string };
        if (!response.ok || !data.questions?.length) throw new Error(data.error ?? `Quiz generation failed on slide ${index + 1}.`);
        editGeneratedQuiz(si, data.questions);
        setGeneratingAllQuizzes({ done: index + 1, total: slides.length });
      }
    } catch (error) {
      setQuizGenerationError(error instanceof Error ? error.message : "Quiz generation failed.");
    } finally {
      setGeneratingAllQuizzes(null);
    }
  };

  const generateUnitQuiz = async () => {
    if (!content || !builtUnit || generatingUnitQuiz) return;
    setGeneratingUnitQuiz(true);
    setQuizGenerationError(null);
    const source = effectiveBuiltContent(content, lessonEdits).lesson.map((section, index) => [
      `Lesson ${index + 1}: ${plainSlideText(section.heading)}`,
      ...section.paragraphs,
      ...(section.bullets ?? []),
      ...(section.cards ?? []).flatMap(card => [card.title, card.text, ...(card.table?.rows.flat() ?? [])]),
      ...(section.table?.rows.flat() ?? []),
      ...(section.example ? [section.example.title, ...section.example.lines] : []),
      ...(section.examples ?? []).flatMap(example => [example.title, ...example.lines]),
    ].join("\n")).join("\n\n");
    try {
      const response = await fetch("/api/generate-slide-quiz", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slideText: source, count: unitQuizCount, model: loadContentModel() }) });
      const data = await response.json() as { questions?: QuizQuestion[]; error?: string };
      if (!response.ok || !data.questions?.length) throw new Error(data.error ?? "No questions were returned.");
      const existing = content.quizzes?.length
        ? content.quizzes
        : (content.quiz.length ? [{ id: "knowledge-check", title: "Knowledge check", questions: content.quiz }] : []);
      const next = structuredClone(content);
      const generated = { id: `unit-quiz-${crypto.randomUUID()}`, title: `Whole unit quiz ${existing.length + 1}`, questions: data.questions };
      next.quizzes = [...existing, generated];
      await saveBuiltContent(next);
      setQuizId(generated.id);
    } catch (error) {
      setQuizGenerationError(error instanceof Error ? error.message : "Quiz generation failed.");
    } finally {
      setGeneratingUnitQuiz(false);
    }
  };

  // Reaching the final lesson slide with its gate passed IS the evidence of
  // working through the training material — credit "Lesson & Training Aids"
  // automatically so lessons count toward progress without a manual tick.
  useEffect(() => {
    if (!content || !visibleLessonIndices.length) return;
    if (acts["Lesson & Training Aids"]) return;
    const lastIdx = visibleLessonIndices[visibleLessonIndices.length - 1];
    if (activeLessonIndex !== lastIdx) return;
    const lastQuiz = slideQuizDefinitions[lastIdx].questions;
    const answers = lessonQuizAnswers[lastIdx] ?? [];
    const passed =
      lastQuiz.length === 0 ||
      (answers.length >= lastQuiz.length && lastQuiz.every((q, i) =>
        answers[i] === resolvedSlideQuizAnswer(q, content.lesson[lastIdx].heading)
      ));
    if (passed) toggleActivity(u.us, "Lesson & Training Aids");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessonStep, lessonQuizAnswers, content, u.us, lessonEdits.deletedSections, activeLessonIndex, slideQuizDefinitions]);

  // Record each passed slide gate in the unit's progress logbook so it counts
  // toward the learner's XP (see computeGamification) and staff results views.
  useEffect(() => {
    if (!content) return;
    const logbook = progress.units[u.us]?.logbook ?? {};
    content.lesson.forEach((sec, si) => {
      const quiz = slideQuizDefinitions[si].questions;
      if (lessonEdits.deletedSections?.includes(si)) return;
      if (!quiz.length) return;
      const key = `slidegate.${si}`;
      if (logbook[key] === true) return;
      const ans = lessonQuizAnswers[si];
      if (ans && quiz.every((q, i) => ans[i] === resolvedSlideQuizAnswer(q, sec.heading))) {
        setLogbookField(u.us, key, true);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessonQuizAnswers, content, u.us, lessonEdits.deletedSections, slideQuizDefinitions]);

  /** Added images share the existing per-unit figure storage, including cloud sync. */
  const sectionFigures = (si: number, originals: LessonFigure[] = []): LessonFigure[] => [
    ...originals,
    ...Object.keys(figureImages)
      .filter((id) => {
        const original = id.match(/^lesson-added-(\d+)-/);
        return original && (lessonEdits.figureSections?.[id] ?? Number(original[1])) === si;
      })
      .sort()
      .map((id, index) => ({
        id,
        caption: lessonEdits.captions?.[id] ?? `Image ${index + 1}`,
      })),
  ];

  /** Collect every figure across every lesson section that has a resolvable image. */
  const buildPresenterSlides = (): PresenterSlide[] => {
    if (!content) return [];
    const out: PresenterSlide[] = [];
    content.lesson.forEach((sec, si) => {
      if (lessonEdits.deletedSections?.includes(si)) return;
      sectionFigures(si, sec.figures).forEach((fig) => {
        const up = figureImages[fig.id];
        const def = FIGURE_DEFAULTS[fig.id];
        const src = up?.image ?? def?.src;
        if (!src) return;
        const bodyOv = lessonEdits.sectionBody?.[si];
        const fallbackBullets = (bodyOv ? bodyOv.paragraphs : sec.paragraphs ?? [])
          .map((p) => p.replace(/^[•\-\u2022]\s*/, "").trim())
          .filter(Boolean);
        out.push({
          kind: "image",
          src,
          caption: lessonEdits.captions?.[fig.id] ?? fig.caption,
          sectionTitle: lessonEdits.headings?.[si] ?? sec.heading,
          sectionIndex: si,
          figureId: fig.id,
          bullets: (fig.bullets && fig.bullets.length ? fig.bullets : fallbackBullets),
          note: fig.note,
        });
      });
    });
    return out;
  };
  /** Open the per-slide paste editor pre-filled with the slide's current text. */
  const openPasteEditor = (si: number) => {
    if (!content) return;
    const sec = content.lesson[si];
    const bodyOv = lessonEdits.sectionBody?.[si];
    const paras = bodyOv
      ? bodyOv.paragraphs
      : sec.paragraphs.map((p, pi) => lessonEdits.paragraphs?.[`${si}:${pi}`] ?? p);
    const points = bodyOv
      ? bodyOv.bullets ?? []
      : (sec.bullets ?? []).map((b, bi) => lessonEdits.bullets?.[`${si}:${bi}`] ?? b);
    const text =
      paras.map(plainSlideText).join("\n\n") + (points.length ? "\n\n" + points.map((b) => `- ${plainSlideText(b)}`).join("\n") : "");
    setPasteEditor({ si, heading: plainSlideText(lessonEdits.headings?.[si] ?? sec.heading), text: text.trim() });
  };

  /** Format the pasted text into paragraphs + numbered points and save it as the slide body. */
  const savePasteEditor = () => {
    if (!pasteEditor) return;
    const { si, heading, text } = pasteEditor;
    const { paragraphs, bullets } = parsePastedLessonText(text);
    if (paragraphs.length || bullets.length) {
      editHeading(si, heading);
      editSetSectionBody(si, { paragraphs, bullets: bullets.length ? bullets : undefined });
    }
    setPasteEditor(null);
  };

  const [sharedSettings, updateSharedSettings] = useSharedSettings();
  const [workbookMemo, setWorkbookMemo] = useWorkbookMemo(unitId);
  const effectiveWorkbookMemo = unitId === "10135" ? WORKBOOK_MEMO_10135 : unitId === "114050" ? WORKBOOK_MEMO_114050 : unitId === "114051" ? WORKBOOK_MEMO_114051 : unitId === "114055" ? WORKBOOK_MEMO_114055 : unitId === "114058" ? WORKBOOK_MEMO_114058 : unitId === "114059" ? WORKBOOK_MEMO_114059 : unitId === "114183" ? WORKBOOK_MEMO_114183 : unitId === "8252" ? WORKBOOK_MEMO_8252 : unitId === "114076" && !workbookMemo.items.length ? WORKBOOK_MEMO_114076 : workbookMemo;
  /** super user's draft of the evaluation form link */
  const [evalDraft, setEvalDraft] = useState<string | null>(null);
  /** transient "Saved" flash on the Self assessment tab, keyed by unit id */
  const [saJustSaved, setSaJustSaved] = useState<string | null>(null);
  /** pending in-app confirmation on the Self assessment tab */
  const [saConfirm, setSaConfirm] = useState<"save" | "unlock" | null>(null);
  // shared/staff-uploaded content may only be downloaded by the super user,
  // unless the super user has explicitly allowed it for everyone
  const canDownloadShared = isAdminRole(profile.role) || sharedSettings.allowSharedDownloads;

  const isPdfDoc = (s: PoeDoc) => /\.pdf$/i.test(s.name) || s.type.includes("pdf");
  // Units without their own material fall back to decks shared across the
  // course (e.g. the course overview deck and learner manual), so every unit
  // standard offers the Course material tab. Units with built-in lesson
  // decks or own uploads show only those.
  const hasBuiltinDecks = (BUILTIN_DECKS[u.us] ?? []).length > 0;
  const deckSource = useMemo(() => {
    const own = planSlides.filter(isPdfDoc);
    if (own.length || hasBuiltinDecks) return own;
    return readCourseWideSlides(unitId).filter(isPdfDoc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planSlides, unitId, hasBuiltinDecks]);
  const decks: { id: string; name: string; doc?: PoeDoc; url?: string; builtinUrl?: string }[] = [
    ...(BUILTIN_DECKS[u.us] ?? []).map((d) => {
      const replacement = deckOverrides[d.url];
      return replacement
        ? { id: `builtin-${d.url}`, name: d.name, doc: replacement, builtinUrl: d.url }
        : { id: `builtin-${d.url}`, name: d.name, url: d.url, builtinUrl: d.url };
    }),
    ...deckSource.map((s) => ({
      id: `upload-${s.uploadedAt}-${s.name}`,
      name: s.name.replace(/\.pdf$/i, ""),
      doc: s,
    })),
  ];
  const activeDeck = decks.find((d) => d.id === deckId) ?? decks[0];
  const [deckUrl, setDeckUrl] = useState<string | null>(null);
  const [deckError, setDeckError] = useState("");
  const activeDeckId = activeDeck?.id;
  const activeDeckSource = activeDeck?.url ?? activeDeck?.doc?.uploadedAt;
  useEffect(() => {
    let cancelled = false;
    setDeckUrl(null);
    setDeckError("");
    const active = decks.find((d) => d.id === activeDeckId);
    if (active?.url) {
      setDeckUrl(active.url); // built-in decks are served statically
    } else if (active?.doc) {
      void getFileUrl(active.doc).then((url) => {
        if (!cancelled) { setDeckUrl(url); if (!url) setDeckError("The presentation file is unavailable."); }
      }).catch(error => { if (!cancelled) setDeckError(error instanceof Error ? error.message : "The presentation could not be opened."); });
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDeckId, activeDeckSource]);

  // learners may only open a unit from its start day at 12:00
  if (unitLocked(u, profile.role)) {
    const unlockAt = unitUnlockTime(u);
    return (
      <>
        <div className="crumbs">
          <button onClick={() => navigate({ page: "course" })}>My Course</button>
          <Icon name="chevronRight" size={13} />
          <button onClick={() => navigate({ page: "module", moduleId: mod.id })}>
            Module {idx + 1}: {mod.name}
          </button>
          <Icon name="chevronRight" size={13} />
          <span>{usLabel(u.us)}</span>
        </div>
        <h1 className="page-title" style={{ marginTop: 14 }}>
          {u.title}
        </h1>
        <div className="unit-locked-card">
          <span className="ico">
            <Icon name="lock" size={28} />
          </span>
          <span>
            This unit standard opens on <strong>{unlockAt ? fmtUnlock(unlockAt) : "its session day at the scheduled start time"}</strong>.
            Its lesson, exercises and materials become available then — see the{" "}
            <button className="text-link" onClick={() => navigate({ page: "calendar" })}>
              Training Calendar
            </button>{" "}
            for your full schedule.
          </span>
        </div>
      </>
    );
  }

  async function onPickPlanFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPlanError(null);
    if (!/\.pdf$/i.test(file.name) && !file.type.includes("pdf")) {
      setPlanError("Please upload a PDF — in PowerPoint use File › Save As › PDF, then upload that file. It will display exactly as designed.");
      return;
    }
    if (file.size > MAX_SLIDE_MB * 1024 * 1024) {
      setPlanError(`"${file.name}" is too large — files must be ${MAX_SLIDE_MB} MB or smaller.`);
      return;
    }
    setPlanUploadPct(0);
    try {
      const doc: PoeDoc = await uploadFile(`shared/planslides/${u.us}`, file, setPlanUploadPct);
      const currentIndex = activeDeck?.doc ? planSlides.indexOf(activeDeck.doc) : -1;
      if (!(currentIndex >= 0 ? replacePlanSlide(currentIndex, doc) : addPlanSlide(doc))) {
        setPlanError("Storage is full — remove some uploaded files and try again.");
      } else setDeckId(`upload-${doc.uploadedAt}-${doc.name}`);
    } catch {
      setPlanError("The file could not be uploaded — check your connection and try again.");
    }
    setPlanUploadPct(null);
  }

  /** Staff replacement of a built-in deck with an edited version (PDF export). */
  async function onPickDeckReplacement(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    const target = activeDeck?.builtinUrl;
    if (!file || !target) return;
    setDeckReplaceError(null);
    if (!/\.pdf$/i.test(file.name) && !file.type.includes("pdf")) {
      setDeckReplaceError(
        "Please upload a PDF — edit the .pptx in PowerPoint, use File › Save As › PDF, then upload that file. It will display exactly as designed."
      );
      return;
    }
    if (file.size > MAX_SLIDE_MB * 1024 * 1024) {
      setDeckReplaceError(`"${file.name}" is too large — files must be ${MAX_SLIDE_MB} MB or smaller.`);
      return;
    }
    setDeckReplacePct(0);
    try {
      const doc: PoeDoc = await uploadFile(`shared/planslides/${u.us}`, file, setDeckReplacePct);
      if (!setDeckOverride(target, doc)) {
        setDeckReplaceError("Storage is full — remove some uploaded files and try again.");
      }
    } catch {
      setDeckReplaceError("The file could not be uploaded — check your connection and try again.");
    }
    setDeckReplacePct(null);
  }

  async function onPickFigureFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    const figId = pendingFigId.current;
    pendingFigId.current = null;
    if (!file || !figId || !isPrivileged || phone || figUploading) return;
    setFigError(null);
    if (!file.type.startsWith("image/")) {
      setFigError("Choose an image file, such as JPG, PNG or WebP.");
      return;
    }
    setFigUploading(true);
    try {
      const dataUrl = await fileToImageDataUrl(file, 1400);
      await setFigure(figId, dataUrl);
    } catch (error) {
      setFigError(error instanceof Error ? error.message : "Could not read or save that image. Try a JPG or PNG file.");
    } finally {
      setFigUploading(false);
    }
  }

  function retryBrokenFigure(image: HTMLImageElement, id: string) {
    if (failedFigureRefreshes.current.has(id)) {
      image.hidden = true;
      return;
    }
    failedFigureRefreshes.current.add(id);
    const failedSource = image.currentSrc || image.src;
    void refreshFigureUrl(id).then(url => {
      const section = image.closest(".lesson-section");
      const relatedImages = section
        ? Array.from(section.querySelectorAll("img")).filter(candidate => (candidate.currentSrc || candidate.src) === failedSource)
        : [image];
      if (!url) {
        relatedImages.forEach(candidate => { candidate.hidden = true; });
        setFigError("A lesson image could not be loaded. Check your connection and try again.");
        return;
      }
      relatedImages.forEach(candidate => {
        candidate.hidden = false;
        candidate.src = url;
      });
    }).catch(() => {
      image.hidden = true;
      setFigError("A lesson image could not be loaded. Check your connection and try again.");
    });
  }

  function clearFigureRetry(image: HTMLImageElement, id: string) {
    image.hidden = false;
    failedFigureRefreshes.current.delete(id);
  }

  async function copySlideFigure(src: string) {
    setFigError(null);
    setCopyingFigure(true);
    try {
      const response = await fetch(src);
      if (!response.ok) throw new Error("The slide image could not be loaded for copying.");
      const blob = await response.blob();
      if (!blob.type.startsWith("image/")) throw new Error("The slide image could not be copied.");
      const dataUrl = await fileToImageDataUrl(new File([blob], "slide-image", { type: blob.type }), 1400);
      setCopiedFigure(dataUrl);
    } catch (error) {
      setFigError(error instanceof Error ? error.message : "The slide image could not be copied.");
    } finally {
      setCopyingFigure(false);
    }
  }

  async function pasteSlideFigure(figId: string) {
    if (!copiedFigure || figUploading) return;
    setFigError(null);
    setFigUploading(true);
    try {
      await setFigure(figId, copiedFigure);
    } catch (error) {
      setFigError(error instanceof Error ? error.message : "The copied image could not be pasted.");
    } finally {
      setFigUploading(false);
    }
  }

  const tabs: { id: UnitTab; label: string; icon: string; show: boolean }[] = [
    ...STANDARD_UNIT_TABS.map(item => ({ ...item, label: assessmentGuideLabel(tabLabels[item.id] || item.label),
      show: item.id === "logbook" ? unitRequiresLogbook(activeCourseId(), unitId, content) : item.id !== "memo" || isPrivileged })),
    ...(content?.editableDocuments ?? []).filter(item => !tabLayout.custom.some(custom => custom.id === item.id)).map(item => ({ id: `pdf-${item.id}` as UnitTab, label: tabLabels[`pdf-${item.id}`] || item.title, icon: "document", show: true })),
    ...(content?.customTabs ?? []).map(item => ({ id: item.id as UnitTab, label: tabLabels[item.id] || item.title, icon: "document", show: true })),
    ...tabLayout.custom.map(item => ({ id: item.id as UnitTab, label: tabLabels[item.id] || item.title, icon: "document", show: true })),
  ];
  const visibleTabs = tabs.filter(item => item.show && !tabLayout.hidden.includes(item.id));
  const tabArtwork: Record<string, string> = {
    overview: "/images/learning-activities/formative.svg", lesson: "/images/learning-activities/lesson.svg",
    material: "/images/learning-activities/presentation.svg", notes: "/images/checklist/sum-pn.svg",
    guide: "/images/checklist/learner-guide.svg", logbook: "/images/checklist/sum-log.svg",
    plan: "/images/learning-activities/forms.svg", workbook: "/images/checklist/summative.svg",
    memo: "/images/checklist/formative.svg", quiz: "/images/checklist/quiz.svg",
    selfassessment: "/images/checklist/self-assessment.svg", evaluation: "/images/learning-activities/questions.svg",
  };
  const activeTabLabel = tabs.find(item => item.id === tab)?.label ?? "Unit content";
  const activeTabArtwork = tabArtwork[tab] ?? "/images/learning-activities/forms.svg";
  const tabGroups = [
    { label: "Learning", ids: ["overview", "lesson", "material"] },
    { label: "Resources", ids: ["notes", "guide", "logbook", "plan"] },
    { label: "Assessment", ids: ["workbook", "quiz", "selfassessment", "evaluation", "memo"] },
  ];
  const standardIds = new Set(tabGroups.flatMap(group => group.ids));
  const isExtraAssessmentTab = (item: typeof visibleTabs[number]) =>
    !standardIds.has(item.id) && /assessment|summative|formative|practical|quiz|exam|memo|evaluation/i.test(item.label);
  const groupedTabs = tabGroups.map(group => ({ label: group.label, tabs: visibleTabs.filter(item =>
    group.ids.includes(item.id)
    || (group.label === "Assessment" && isExtraAssessmentTab(item))
    || (group.label === "Resources" && !standardIds.has(item.id) && !isExtraAssessmentTab(item))) }));
  const visibleTabIds = visibleTabs.map(item => item.id).join(",");
  useEffect(() => {
    if (!visibleTabs.some(item => item.id === tab) && visibleTabs.length) setTab(visibleTabs[0].id);
  }, [tab, visibleTabIds]);

  const hasBuiltInWorkbook = ["10135", "114046", "114074", "114076", "8252", "114055", "114050", "114051", "114059", "114183", "114058"].includes(unitId);
  const memoWorkbook = unitId === "10135" ? WORKBOOK_10135 : unitId === "114074" ? WORKBOOK_114074 : unitId === "114076" ? WORKBOOK_114076 : unitId === "8252" ? WORKBOOK_8252 : content?.workbook;
  const memoBlueprint = unitId === "114046"
    ? WORKBOOK_114046_BLUEPRINT
    : memoWorkbook?.outcomes.map(outcome => ({ id: outcome.id, question: outcome.title, maxMarks: outcome.questions.reduce((total, question) => total + question.marks, 0), tasks: outcome.questions.map(question => ({ id: question.id, task: question.task, text: question.text, marks: question.marks, sourceLabel: question.sourceLabel, assessmentSection: question.assessmentSection ?? outcome.assessmentSection })) })) ?? [];
  const missingTabContent: Partial<Record<UnitTab, boolean>> = {
    lesson: visibleLessonIndices.length === 0,
    material: !builtUnit && decks.length === 0,
    exercises: visibleActivities.length === 0,
    workbook: !workbookEnabled || (!originalAssessment8968 && !hasBuiltInWorkbook && !workbookDocument && !content?.workbook?.outcomes.length),
    memo: false,
    guide: !["114074", "114076", "114046"].includes(unitId) && !content?.learnerGuide,
    logbook: false,
    selfassessment: !content?.selfAssessment,
    plan: !planData,
  };

  return (
    <DocumentActionsTargetContext.Provider value={assessmentActionsTarget}>
      {lessonSaveNotice && <p className="notes-error" role="alert">{lessonSaveNotice}</p>}


      <div className={`unit-header-area${tab === "lesson" ? " is-lesson" : ""}${tab === "lesson" && isPrivileged && !phone ? " has-slide-edit" : ""}`}>
      <details id="unit-header-panel" className="unit-page-dropdown" open>
        <summary hidden>
          <span>{usLabel(u.us)} · {tabs.find(item => item.id === tab)?.label ?? "Learning activities"}</span>
          <Icon name="chevronDown" size={18} />
        </summary>
      <div className="tabs unit-section-navigation" role="navigation" aria-label="Unit sections" ref={tabsRef}>
        <div className="unit-nav-folders">
          <div className="unit-nav-folder-switch">
          {groupedTabs.map(group => (
            <button type="button" className="unit-nav-folder" key={group.label}
              id={`unit-nav-trigger-${group.label}`}
              aria-expanded={openNavGroup === group.label}
              aria-controls={`unit-nav-panel-${group.label}`}
              onClick={() => setOpenNavGroup(current => current === group.label ? null : group.label)}>
              <Icon name="folder" size={18} />
              <span>{group.label}</span>
              <Icon name={openNavGroup === group.label ? "chevronDown" : "chevronRight"} size={14} />
            </button>
          ))}
          </div>
      {((isAdminRole(profile.role) && !phone) || (isSuperUser && !inlineUnit) || (tab === "lesson" && isPrivileged && !phone)) && <div className="unit-management-toolbar">
        <div className="unit-management-actions">
        <span className="assessment-upload-action-host" ref={setAssessmentActionsTarget} />
        {isAdminRole(profile.role) && !phone && <button type="button" className="btn ghost sm unit-tab-manager-toggle"
          aria-label="Manage tabs" title="Manage tabs" aria-expanded={tabManagerOpen} aria-controls="unit-tab-manager-panel"
          onClick={() => setTabManagerOpen(open => !open)}>
          <Icon name="layers" size={14} />Tabs<Icon name="chevronDown" size={12} />
        </button>}
        {isSuperUser && !inlineUnit && <>
          <button type="button" className="btn ghost sm unit-builder-toggle" aria-haspopup="dialog"
            aria-label="Open Unit Builder" title="Open Unit Builder" aria-expanded={unitBuilderOpen} aria-controls="unit-builder-dialog"
            onClick={() => setUnitBuilderOpen(true)}>
            <Icon name="editSquare" size={14} />Builder
          </button>
          {tab === "workbook" && !missingTabContent.workbook && <div className="unit-management-delete">
            <AssessmentInstrumentDelete key={unitId} us={unitId} content={content} />
          </div>}
        </>}
      {tab === "lesson" && isPrivileged && !phone && (
        <button type="button" className="btn ghost sm lesson-header-edit"
          aria-label="Edit slide text" title="Edit slide text" data-app-tooltip="Edit slide text"
          aria-expanded={slideEditOpen} aria-controls="editing-sidebar-groups"
          onClick={() => {
            if (!visibleLessonIndices.length && isSuperUser) {
              startFirstLessonSlide();
              return;
            }
            setSlideEditOpen(open => !open);
            setLessonSaveStatus("");
            setEditMode(true);
          }}>
          <Icon name="pencil" size={16} />
        </button>
      )}
        </div>
      {isAdminRole(profile.role) && !phone && <div className="unit-tab-manager">
        {tabManagerOpen && <div id="unit-tab-manager-panel" className="unit-tab-manager-panel" role="region" aria-label="Manage unit tabs"
          onKeyDown={event => {
            if (event.key !== "Escape") return;
            event.stopPropagation(); setTabManagerOpen(false);
            document.querySelector<HTMLButtonElement>(".unit-tab-manager-toggle")?.focus();
          }}>
        <div className="unit-tab-manager-actions">
          <button type="button" className="btn ghost sm unit-tab-manager-close" title="Close" aria-label="Close Manage tabs" onClick={() => {
            setTabManagerOpen(false); setAddingTab(false); setNewTabName("");
            document.querySelector<HTMLButtonElement>(".unit-tab-manager-toggle")?.focus();
          }}><Icon name="close" size={15} /></button>
          <button type="button" className="btn ghost sm" onClick={() => setAddingTab(true)}><Icon name="plus" size={15} />Add tab</button>
          <button type="button" className="btn ghost sm" title="Hide the current tab for everyone; saved work is kept" disabled={visibleTabs.length <= 1}
            onClick={() => updateTabLayout(fresh => ({ ...fresh, hidden: [...new Set([...fresh.hidden, tab])] }))}><Icon name="eyeOff" size={15} />Hide tab</button>
        </div>

        {addingTab && <form className="unit-tab-add-form" onSubmit={async event => {
          event.preventDefault();
          const title = newTabName.replace(/\s+/g, " ").trim();
          if (!title || !isAdminRole(profile.role) || savingTab) return;
          setSavingTab(true); setTabSaveError("");
          try {
            const id = `custom-${crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}` as UnitTab;
            const saved = await updateTabLayout(fresh => ({ ...fresh, custom: [...fresh.custom, { id, title, text: "" }] }));
            if (!saved) return;
            setTab(id); setNewTabName(""); setAddingTab(false); setTabManagerOpen(false);
          } catch (error) {
            setTabSaveError(error instanceof Error ? `The tab could not be saved. ${error.message}` : "The tab could not be saved. Please try again.");
          } finally { setSavingTab(false); }
        }}>
          <label>Tab name <input autoFocus aria-label="New tab name" value={newTabName} maxLength={80} required onChange={event => setNewTabName(event.target.value)} /></label>
          <button type="submit" className="btn ghost sm" disabled={!newTabName.trim() || savingTab}>{savingTab ? "Creating tab..." : "Create tab"}</button>
          <button type="button" className="btn ghost sm" onClick={() => { setAddingTab(false); setNewTabName(""); }}>Cancel</button>
        </form>}
        {tabSaveError && <p role="alert" className="auth-error">{tabSaveError}</p>}
        {tabs.filter(item => item.show && tabLayout.hidden.includes(item.id)).map(item => <button key={item.id} type="button" className="btn ghost sm"
          onClick={() => updateTabLayout(fresh => ({ ...fresh, hidden: fresh.hidden.filter(id => id !== item.id) }))}>Restore {item.label}</button>)}
        </div>}
      </div>}
      </div>}
        </div>
        {groupedTabs.map(group => (
          <div className="unit-nav-group unit-assessment-nav" key={group.label}
            id={`unit-nav-panel-${group.label}`} hidden={openNavGroup !== group.label}
            onKeyDown={event => {
              if (event.key !== "Escape") return;
              setOpenNavGroup(null);
              document.getElementById(`unit-nav-trigger-${group.label}`)?.focus();
            }}>
            <div className="unit-nav-group-tabs" role="tablist" aria-label={group.label}>
              {group.tabs.map((t) => (
                <UnitTabButton
                  key={t.id}
                  label={t.label}
                  icon={t.icon}
                  image={({ overview: "/images/learning-activities/formative.svg", lesson: "/images/learning-activities/lesson.svg", material: "/images/learning-activities/presentation.svg", notes: "/images/checklist/sum-pn.svg", guide: "/images/checklist/learner-guide.svg", logbook: "/images/checklist/sum-log.svg", plan: "/images/learning-activities/forms.svg", workbook: "/images/checklist/summative.svg", memo: "/images/checklist/formative.svg", quiz: "/images/checklist/quiz.svg", selfassessment: "/images/checklist/self-assessment.svg", evaluation: "/images/learning-activities/questions.svg" } as Record<string, string>)[t.id] || "/images/learning-activities/forms.svg"}
                  selected={tab === t.id}
                  editable={isAdminRole(profile.role) && !phone}
                  onRename={label => {
                    if (!isAdminRole(profile.role)) return;
                    updateTabLabels(fresh => ({ ...fresh, [t.id]: label }));
                  }}
                  onSelect={() => {
                    setTab(t.id);
                  }}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      </details>
      </div>



      {isSuperUser && !inlineUnit && <>
        <dialog id="unit-builder-dialog" ref={unitBuilderDialogRef} className="unit-edit-dialog"
          aria-labelledby="unit-builder-dialog-title" onClose={() => setUnitBuilderOpen(false)}>
          <header className="unit-edit-dialog-header">
            <div className="unit-edit-dialog-heading">
              <span className="unit-edit-dialog-eyebrow">Unit standard {u.us}</span>
              <h2 id="unit-builder-dialog-title">Unit Builder</h2>
            </div>
            <button type="button" className="unit-edit-dialog-close"
              onClick={() => unitBuilderDialogRef.current?.close()} aria-label="Close Unit Builder">
              <Icon name="close" size={16} />
              <span>Close</span>
            </button>
          </header>
          <div className="unit-edit-dialog-body">
            <UnitBuilder key={`unit-builder-${unitId}`} unit={u} content={content} edits={lessonEdits}
              profileId={profile.id} open={unitBuilderOpen}
              onCancelInline={() => setUnitBuilderOpen(false)}
              onSaved={() => { setLessonSaveStatus(""); setLessonSaveError(""); }} />
          </div>
        </dialog>
      </>}

      {isSuperUser && inlineUnit && <div hidden>
        <UnitBuilder key={unitId} unit={u} content={content} edits={lessonEdits} profileId={profile.id}
          inlineDraft={inlineUnit} inlineActionsTarget={inlineActionsTarget}
          onCancelInline={() => { setInlineUnit(undefined); setEditMode(false); }}
          onSaved={() => { setInlineUnit(undefined); setEditMode(false); setLessonSaveStatus("saved"); }} />
      </div>}

      {tab !== "material" && <header className="unit-content-heading">
        <img src={activeTabArtwork} alt="" width="64" height="64" />
        <div><span>Unit standard {unitId}</span><h2>{activeTabLabel}</h2><p>{({ overview: "Explore the learning activities for this unit standard.", lesson: "Watch the video content for this unit standard.", notes: "Keep your study notes for this unit standard.", guide: "Read the learner guide for this unit standard.", workbook: "Complete the assessment instrument for this unit standard.", memo: "Review the marking memo for this unit standard.", logbook: "Record your learning and practical experience.", quiz: "Check your understanding of this unit standard.", selfassessment: "Reflect on your knowledge and progress.", evaluation: "Share feedback on your learning experience.", plan: "Review the lesson plan for this unit standard." } as Record<string, string>)[tab] ?? `View ${activeTabLabel.toLowerCase()} for this unit standard.`}</p></div>
      </header>}

      {missingTabContent[tab] && !["selfassessment", "lesson", "plan", "guide", "material"].includes(tab) && !((tab === "workbook" || tab === "guide") && isSuperUser) && <section className="card unit-tab-empty" role={tab === "guide" && isSuperUser ? undefined : "status"}>
        <img src={activeTabArtwork} alt="" width="180" height="180" />
        <h2>{tabs.find(item => item.id === tab)?.label}</h2>
        <p>{tab === "workbook" ? "No assessment instrument has been uploaded." : <>This unit's {tabs.find(item => item.id === tab)?.label.toLowerCase()} content has not been added yet.</>}</p>
      </section>}

      {missingTabContent[tab] && (tab === "lesson" || tab === "plan" || tab === "guide" && !isSuperUser) && (
        <section className={`unit-assessment-empty${tab === "lesson" ? " unit-video-empty" : ""}`}><div className="unit-assessment-empty-tile">
          <img src={tab === "guide" ? "/images/checklist/learner-guide.svg" : `/images/learning-activities/${tab === "lesson" ? "lesson" : "forms"}.svg`} alt="" width="84" height="84" />
          <div className="unit-assessment-empty-copy"><h2>{tab === "lesson" ? "No video content yet" : tab === "plan" ? "No lesson plan yet" : "No learner guide yet"}</h2><p>{tab === "lesson" ? "Video content has not been added to this unit." : tab === "plan" ? "The lesson plan has not been added to this unit." : "The learner guide has not been uploaded yet."}</p></div>
          {isSuperUser && <button type="button" className="btn ghost sm" onClick={() => setUnitBuilderOpen(true)}><Icon name="plus" size={14} />{tab === "lesson" ? "Add video content" : "Add lesson plan"}</button>}
        </div></section>
      )}
      {isSuperUser && <section className={`unit-guide-publish${missingTabContent.guide ? " card assessment-empty-state assessment-upload-compact" : " unit-guide-replace-toolbar"}`} hidden={tab !== "guide"}>
        <LearnerGuideUpload key={unitId} unit={u} content={content} uploadArea={!!missingTabContent.guide} iconOnly={!missingTabContent.guide} actionsTarget={tab === "guide" ? assessmentActionsTarget : null}
          onPublished={published => setInlineUnit(current => current ? { ...current, learnerGuide: published.learnerGuide } : current)} />
      </section>}

      {isSuperUser && <AssessmentUploadPanel key={unitId} unit={u} content={content}
        hasAssessment={!missingTabContent.workbook} hidden={tab !== "workbook"} actionsTarget={assessmentActionsTarget}
        onPublished={published => setInlineUnit(current => current ? { ...current, learnerWorkbook: published.learnerWorkbook, workbook: published.workbook, assessmentInstrumentDeleted: published.assessmentInstrumentDeleted } : current)} />}

      {tab === "overview" && (
        <section className="unit-activity-checklist" aria-labelledby="activity-checklist-title">
          <div className="activity-checklist-header">
          <h2 id="activity-checklist-title" className="section-title">Learning activities</h2>
          <div className="activity-checklist-progress" aria-live="polite">
            {completedActivities}/{UNIT_ACTIVITIES.length} complete
          </div>
          </div>
          <ul className="activity-steps">
          {UNIT_ACTIVITIES.map(a => {
            const done = !!acts[a];
            const details = ACTIVITY_DETAILS[a];
            const activityId = `activity-${UNIT_ACTIVITIES.indexOf(a)}`;
            return (
              <li key={a} className={`activity-step${done ? " is-complete" : ""}`}>
              <label className="activity-step-label">
                <span className="activity-step-art" aria-hidden="true"><img src={`/images/learning-activities/${["lesson", "formative", "summative", "evidence"][UNIT_ACTIVITIES.indexOf(a)]}.svg`} alt="" width="480" height="240" /></span>
                <span className="activity-step-icon" aria-hidden="true"><Icon name={details.icon} size={20} /></span>
                <span className="activity-step-copy">
                  <strong id={`${activityId}-title`}>{ACTIVITY_LABELS[a]}</strong>
                  <small id={`${activityId}-description`}>{details.description}</small>
                </span>
                <input type="checkbox" checked={done} aria-labelledby={`${activityId}-title`} aria-describedby={`${activityId}-description`} onChange={() => toggleActivity(u.us, a)} />
              </label>
              </li>
            );
          })}
          </ul>
        </section>
      )}

      {tab === "lesson" && content && (
        <>
          <div style={{ marginTop: 18 }} />
          {unitId === "HWSW2" && (
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
              <a
                className="btn"
                href="/downloads/HWSW2-Illustrated-Slide-Deck.pdf"
                download="HWSW2-Illustrated-Slide-Deck.pdf"
                target="_blank"
                rel="noopener noreferrer"
                data-app-tooltip="Download the full slide deck as a PDF (image only, one slide per page)"
              >
                <Icon name="download" size={16} />
                Download slide deck (PDF)
              </a>
            </div>
          )}
          {isPrivileged && (
            <input
              ref={figFileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => void onPickFigureFile(e)}
            />
          )}
          {figUploading && <p role="status">Saving image...</p>}
          {figError && <p className="auth-error" role="alert">{figError}</p>}
          {unresolvedFigureMessage && <p className="auth-error" role="alert">{unresolvedFigureMessage}</p>}
          {deleteSlideError && <p className="auth-error" role="alert">{deleteSlideError}</p>}
          {!visibleLessonIndices.length && !missingTabContent.lesson && <p role="status">No slides remain in this lesson.{isSuperUser && " Use the slide edit icon to create the first slide."}</p>}
          {inlineUnit && isSuperUser && <EditingTools active title="Save lesson draft" order={5}
            description="Publish the draft, including removed slides, or cancel its changes.">
            <div className="unit-editor-actions" ref={setInlineActionsTarget} />
          </EditingTools>}
          {content.lesson.map((originalSection, si) => {
            const sec = { ...originalSection, figures: sectionFigures(si, originalSection.figures) };
            // edX-style wizard: only render the section that is currently on screen
            if (si !== activeLessonIndex) return null;
            const total = visibleLessonIndices.length;
            const position = visibleLessonIndices.indexOf(si);
            const isFirst = position === 0;
            const isLast = position === total - 1;
            const go = (next: number) => {
              setLessonStep(next);
              document.querySelector(".content")?.scrollTo({ top: 0, behavior: "smooth" });
            };
            const secHeading = lessonEdits.headings?.[si] ?? sec.heading;
            // a pasted body replaces the section's original paragraphs/bullets
            const bodyOverride = lessonEdits.sectionBody?.[si];
            const effParagraphs = bodyOverride ? bodyOverride.paragraphs : sec.paragraphs;
            const effBullets = bodyOverride
              ? bodyOverride.bullets && bodyOverride.bullets.length
                ? bodyOverride.bullets
                : undefined
              : sec.bullets;
            const paraText = (pi: number) =>
              bodyOverride ? bodyOverride.paragraphs[pi] ?? "" : lessonEdits.paragraphs?.[`${si}:${pi}`] ?? sec.paragraphs[pi];
            const bulletText = (bi: number) =>
              bodyOverride
                ? bodyOverride.bullets?.[bi] ?? ""
                : lessonEdits.bullets?.[`${si}:${bi}`] ?? sec.bullets?.[bi] ?? "";
            // Match the read-only list's emphasized lead-in while keeping the
            // entire numbered list on one editable surface.
            const bulletEditText = (bi: number) => {
              const value = bulletText(bi);
              const lead = /^(.{1,60}?)\s+—\s+/.exec(value);
              return lead ? `**${lead[1]}** — ${value.slice(lead[0].length)}` : value;
            };
            const cardText = (ci: number, field: "t" | "d", original: string) =>
              lessonEdits.cards?.[`${si}:${ci}:${field}`] ?? original;
            const exText = (xi: number, part: string, original: string) =>
              lessonEdits.examples?.[`${si}:${xi}:${part}`] ?? original;
            const cellText = (r: number | "h", ci: number, original: string) =>
              lessonEdits.tableCells?.[`${si}:${r}:${ci}`] ?? original;
            const capOf = (id: string, original: string) => lessonEdits.captions?.[id] ?? original;
            const scaleOf = (id: string) => lessonEdits.figureScale?.[id] ?? 1;
            const offsetYOf = (id: string) => lessonEdits.figureOffsetY?.[id] ?? 50;
            const orderedFigures: LessonFigure[] = (() => {
              if (!sec.figures) return [];
              const order = lessonEdits.figureOrder?.[si];
              if (!order || !order.length) return sec.figures;
              const map = new Map(sec.figures.map((f) => [f.id, f] as const));
              const seen = new Set<string>();
              const result: LessonFigure[] = [];
              for (const id of order) {
                const f = map.get(id);
                if (f) {
                  result.push(f);
                  seen.add(id);
                }
              }
              for (const f of sec.figures) if (!seen.has(f.id)) result.push(f);
              return result;
            })();
            const allFigIds = sec.figures?.map((f) => f.id) ?? [];
            const editable = editMode && isSuperUser;
            const figControls = (fig: LessonFigure) => (
              <EditingTools active={editable} title={`Slide ${position + 1}: ${plainSlideText(capOf(fig.id, fig.caption)) || "Image"}`}>
              <div className="fig-edit" style={{ position: "static", maxWidth: "100%" }} onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  data-app-tooltip="Move earlier in this section"
                  onClick={() => editMoveFig(si, allFigIds, fig.id, -1)}
                >
                  <Icon name="chevronLeft" size={13} />
                </button>
                <button
                  type="button"
                  data-app-tooltip="Move later in this section"
                  onClick={() => editMoveFig(si, allFigIds, fig.id, 1)}
                >
                  <Icon name="chevronRight" size={13} />
                </button>
                <span className="fig-edit-sep" aria-hidden="true" />
                <button
                  type="button"
                  data-app-tooltip="Show more of the top (move picture down)"
                  onClick={() => editSetOffsetY(fig.id, offsetYOf(fig.id) - 10)}
                >
                  <Icon name="chevronUp" size={13} />
                </button>
                <span className="fig-edit-scale">{offsetYOf(fig.id)}%</span>
                <button
                  type="button"
                  data-app-tooltip="Show more of the bottom (move picture up)"
                  onClick={() => editSetOffsetY(fig.id, offsetYOf(fig.id) + 10)}
                >
                  <Icon name="chevronDown" size={13} />
                </button>
                <span className="fig-edit-sep" aria-hidden="true" />
                <button
                  type="button"
                  data-app-tooltip="Shrink"
                  onClick={() => editSetScale(fig.id, scaleOf(fig.id) - 0.1)}
                >
                  −
                </button>
                <span className="fig-edit-scale">{Math.round(scaleOf(fig.id) * 100)}%</span>
                <button
                  type="button"
                  data-app-tooltip="Enlarge"
                  onClick={() => editSetScale(fig.id, scaleOf(fig.id) + 0.1)}
                >
                  +
                </button>
              </div>
              </EditingTools>
            );
            // First real (uploaded or default) figure in the effective order becomes the hero.
            const heroFig = orderedFigures.find((f) => figureImages[f.id]?.image || FIGURE_DEFAULTS[f.id]);
            const openLightboxFor = (f: { id: string; caption: string }) => {
              const items: LightboxItem[] = [];
              let hitIndex = 0;
              for (const g of orderedFigures) {
                const up = figureImages[g.id];
                const def = FIGURE_DEFAULTS[g.id];
                const cap = capOf(g.id, g.caption);
                let item: LightboxItem | null = null;
                if (up?.image) item = { src: up.image, caption: cap };
                else if (def)
                  item = {
                    src: def.src,
                    caption: cap,
                    credit: `${def.author} · ${def.license} · Wikimedia Commons`,
                    creditUrl: def.sourceUrl,
                  };
                if (item) {
                  if (g.id === f.id) hitIndex = items.length;
                  items.push(item);
                }
              }
              if (items.length) setLightbox({ items, index: hitIndex });
            };
            const isSlide =
              !!sec.flat &&
              orderedFigures.length === 1 &&
              !!heroFig &&
              !sec.quizGate &&
              !sec.table &&
              !sec.cards &&
              !sec.example &&
              !sec.examples?.length &&
              !effBullets;
            const hero = heroFig && !isSlide
              ? (() => {
                  const up = figureImages[heroFig.id];
                  const def = FIGURE_DEFAULTS[heroFig.id];
                  const src = up?.image ?? def?.src;
                  const heroScale = scaleOf(heroFig.id);
                  const heroCap = capOf(heroFig.id, heroFig.caption);
                  const HeroTag: "button" | "div" = editable ? "div" : "button";
                  return (
                    <div className={`lesson-hero-wrap${editable ? " editable" : ""}`}>
                      <HeroTag
                        {...(editable ? {} : { type: "button" as const })}
                        className="lesson-hero"
                        onClick={() => !editable && openLightboxFor({ id: heroFig.id, caption: heroCap })}
                        title={editable ? "Editing" : "Click to enlarge"}
                        style={{ maxHeight: `${Math.round(420 * heroScale)}px`, minHeight: `${Math.round(240 * Math.min(1, heroScale))}px` }}
                      >
                        <img className="lesson-hero-bg" src={src} alt="" aria-hidden="true" loading="eager" decoding="async" fetchPriority="high" onError={event => retryBrokenFigure(event.currentTarget, heroFig.id)} onLoad={event => clearFigureRetry(event.currentTarget, heroFig.id)} style={{ objectPosition: `center ${offsetYOf(heroFig.id)}%` }} />
                        <img className="lesson-hero-img" src={src} alt={plainSlideText(heroCap)} loading="eager" decoding="async" fetchPriority="high" onError={event => retryBrokenFigure(event.currentTarget, heroFig.id)} onLoad={event => clearFigureRetry(event.currentTarget, heroFig.id)} style={{ objectPosition: `center ${offsetYOf(heroFig.id)}%` }} />
                        <div className="lesson-hero-shade" />
                        <div className="lesson-hero-body">
                          <div className="lesson-hero-eyebrow">Section {position + 1}</div>
                          <SlideEditableText as="div"
                            className="lesson-hero-title"
                            contentEditable={editable}
                            onClick={(e) => editable && e.stopPropagation()}
                            onSave={(element) => editable && editHeading(si, htmlToMarked(element))}
                          html={markedToHtml(secHeading)}
                          />
                          <SlideEditableText as="div"
                            className="lesson-hero-cap"
                            contentEditable={editable}
                            onClick={(e) => editable && e.stopPropagation()}
                            onSave={(element) => editCaption(heroFig.id, htmlToMarked(element))}
                          html={markedToHtml(heroCap)}
                          />
                        </div>
                        {!editable && (
                          <span className="lesson-hero-zoom" aria-hidden="true">
                            <Icon name="image" size={16} />
                            Click to enlarge
                          </span>
                        )}
                      </HeroTag>
                      {isPrivileged && !phone && !editable && (
                        <div className="lesson-hero-tools">
                          <button
                            type="button"
                            className="hero-tool"
                            data-app-tooltip="Upload a different picture for this section"
                            onClick={() => {
                              pendingFigId.current = heroFig.id;
                              figFileRef.current?.click();
                            }}
                          >
                            <Icon name="image" size={13} />
                            Replace picture
                          </button>
                          <button type="button" className="hero-tool" disabled={copyingFigure || figUploading}
                            data-app-tooltip="Copy this picture so you can paste it onto another slide"
                            onClick={() => void copySlideFigure(src)}>
                            <Icon name="copy" size={13} />
                            {copyingFigure ? "Copying..." : "Copy image"}
                          </button>
                          <button type="button" className="hero-tool" disabled={!copiedFigure || figUploading}
                            data-app-tooltip="Paste the copied picture onto this slide"
                            onClick={() => void pasteSlideFigure(heroFig.id)}>
                            <Icon name="clipboard" size={13} />
                            Paste image
                          </button>
                          {up && (
                            <button
                              type="button"
                              className="hero-tool"
                              data-app-tooltip={FIGURE_DEFAULTS[heroFig.id] ? "Remove the uploaded picture (revert to the built-in one)" : "Remove the uploaded picture"}
                              onClick={() => removeFigure(heroFig.id)}
                            >
                              <Icon name="close" size={13} />
                            </button>
                          )}
                        </div>
                      )}
                      {editable && figControls(heroFig)}
                    </div>
                  );
                })()
              : null;
            const slideQuiz = lessonEdits.generatedQuizzes?.[si] ?? sec.slideQuiz ?? [];
            const configuredRetries = Object.prototype.hasOwnProperty.call(lessonEdits, "quizRetriesAll")
              ? lessonEdits.quizRetriesAll
              : lessonEdits.quizRetries && Object.prototype.hasOwnProperty.call(lessonEdits.quizRetries, si)
              ? lessonEdits.quizRetries[si]
              : sec.quizRetries;
            const maxQuizAttempts = configuredRetries == null ? null : configuredRetries + 1;
            const quizAttempts = lessonQuizAttempts[si] ?? 0;
            const generatedQuiz = Boolean(lessonEdits.generatedQuizzes?.[si]);
            const editingQuiz = editMode && isSuperUser && generatedQuiz;
            const hasSlideQuiz = slideQuiz.length > 0;
            const correctQuizAnswers = slideQuiz.map(q => resolvedSlideQuizAnswer(q, sec.heading));
            const qAnswers = hasSlideQuiz
              ? (lessonQuizAnswers[si]?.length === slideQuiz.length
                  ? lessonQuizAnswers[si]
                  : slideQuiz.map((_, i) => lessonQuizAnswers[si]?.[i] ?? -1))
              : [];
            const qChecked = !!lessonQuizChecked[si];
            const qAllAnswered = hasSlideQuiz && qAnswers.every((a) => a >= 0);
            const qAllCorrect =
              hasSlideQuiz && qAllAnswered && qAnswers.every((a, i) => a === correctQuizAnswers[i]);
            const quizAttemptsExhausted = maxQuizAttempts !== null && quizAttempts >= maxQuizAttempts && !qAllCorrect;
            const setAnswer = (qi: number, oi: number) => {
              setSavedLessonQuiz((previous) => {
                const current = reconcileLessonQuiz(previous, slideQuizDefinitions);
                const cur = current.answers[si]?.slice() ?? slideQuiz.map(() => -1);
                cur[qi] = oi;
                return recordLessonQuiz({
                  ...current,
                  answers: { ...current.answers, [si]: cur },
                  checked: { ...current.checked, [si]: false },
                }, slideQuizDefinitions);
              });
            };
            const quizBlock = hasSlideQuiz ? (
              <div className="lesson-slide-quiz">
                <div className="lesson-slide-quiz-title">
                  <Icon name="checkCircle" size={16} />
                  {editingQuiz ? "Edit questions" : "Practise the questions — you can move to the next slide at any time"}
                  {isPrivileged && !editingQuiz && (
                    <button
                      type="button"
                      className={`btn ghost lesson-quiz-reveal${showAnswers ? " on" : ""}`}
                      onClick={() => setShowAnswers((v) => !v)}
                      data-app-tooltip="Staff only"
                    >
                      <Icon name={showAnswers ? "eyeOff" : "eye"} size={14} />
                      {showAnswers ? "Hide answers" : "Show answers"}
                    </button>
                  )}
                  {editMode && isSuperUser && generatedQuiz && (
                    <EditingTools active title={`Slide ${position + 1}: generated quiz`}>
                    <button type="button" className="btn ghost lesson-quiz-reveal" onClick={() => editDeleteGeneratedQuiz(si)} data-app-tooltip="Delete the entire generated quiz">
                      <Icon name="trash" size={14} /> Delete quiz
                    </button>
                    </EditingTools>
                  )}
                </div>
                <div className="lesson-quiz-list">
                  {slideQuiz.map((q, qi) => {
                    const picked = qAnswers[qi];
                    const correctAnswer = correctQuizAnswers[qi];
                    const correct = picked === correctAnswer;
                    return (
                      <div key={qi} className={`quiz-q${editingQuiz ? " quiz-q-editing" : ""}`}>
                        {editingQuiz ? <GeneratedQuizEditor question={q} number={qi+1}
                          onChange={question=>editGeneratedQuizQuestion(si,qi,question)}
                          onRemove={()=>editRemoveGeneratedQuizQuestion(si,qi)}/>:<>
                        <div className="qt">
                          <span className="qn">{qi + 1}</span>
                          {q.q}
                        </div>
                        <div className="lesson-quiz-options">
                          {seededQuizOptionOrder(q.options.length, correctAnswer, si * 977 + qi * 131 + q.q.length * 7 + 3).map((oi, displayPos) => {
                            const opt = q.options[oi];
                            const isPicked = picked === oi;
                            const showCorrect = qChecked && oi === correctAnswer;
                            const showWrong = qChecked && isPicked && oi !== correctAnswer;
                            const staffAnswer = isPrivileged && showAnswers && oi === correctAnswer && !qChecked;
                            let cls = "opt";
                            if (isPicked && !qChecked && !staffAnswer) cls += " selected";
                            if (showCorrect || staffAnswer) cls += " correct";
                            if (showWrong) cls += " wrong";
                            return (
                              <button
                                type="button"
                                key={oi}
                                className={cls}
                                disabled={quizAttemptsExhausted}
                                onClick={() => setAnswer(qi, oi)}
                              >
                                <span className="mark">
                                  {showCorrect || staffAnswer ? (
                                    <Icon name="checkCircle" size={17} />
                                  ) : showWrong ? (
                                    <Icon name="info" size={17} />
                                  ) : (
                                    <Icon name={isPicked ? "checkCircle" : "circle"} size={17} />
                                  )}
                                </span>
                                <span className="opt-letter">{String.fromCharCode(65 + displayPos)}</span>
                                {opt}
                                {staffAnswer && (
                                  <span className="lesson-quiz-answer-badge" aria-hidden="true">
                                    <Icon name="checkCircle" size={14} />
                                    Answer
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                        {qChecked && !correct && q.explain && (
                          <div className="lesson-quiz-explain"><Gloss text={q.explain} /></div>
                        )}
                        </>}
                      </div>
                    );
                  })}
                </div>
                {!editingQuiz && <div className="lesson-quiz-actions">
                  <button
                        type="button"
                    className="btn"
                    disabled={!qAllAnswered || quizAttemptsExhausted}
                    onClick={() => {
                      setSavedLessonQuiz(previous => {
                        const current = reconcileLessonQuiz(previous, slideQuizDefinitions);
                        return recordLessonQuiz({
                          ...current,
                          checked: { ...current.checked, [si]: true },
                          attempts: { ...current.attempts, [si]: (current.attempts[si] ?? 0) + 1 },
                        }, slideQuizDefinitions);
                      });
                    }}
                  >
                    Check answers
                  </button>
                  <span className="muted lesson-quiz-attempts">
                    {maxQuizAttempts === null
                      ? `${quizAttempts} attempt${quizAttempts === 1 ? "" : "s"} used · unlimited retries`
                      : quizAttempts === 0
                        ? `${maxQuizAttempts} attempt${maxQuizAttempts === 1 ? "" : "s"} available`
                        : `${quizAttempts} of ${maxQuizAttempts} attempts used · ${Math.max(0, maxQuizAttempts - quizAttempts)} remaining`}
                  </span>
                  {qChecked && (
                    <span className={`lesson-quiz-status${qAllCorrect ? " ok" : " bad"}`}>
                      {qAllCorrect
                        ? `All ${slideQuiz.length} correct.`
                        : quizAttemptsExhausted
                          ? `${qAnswers.filter((a, i) => a === correctQuizAnswers[i]).length} / ${slideQuiz.length} correct — you can continue to the next slide.`
                          : `${qAnswers.filter((a, i) => a === correctQuizAnswers[i]).length} / ${slideQuiz.length} correct — try again or continue to the next slide.`}
                    </span>
                  )}
                  {quizAttemptsExhausted && <span className="lesson-quiz-status bad">No retries remaining. You can still continue.</span>}
                </div>}
              </div>
            ) : null;
            const tableHtml = (table: {headers:string[];rows:string[][]}) => `<div class="lesson-table-scroll"><table class="data lesson-table"><thead><tr>${table.headers.map(h=>`<th scope="col">${markedToHtml(h)}</th>`).join("")}</tr></thead><tbody>${table.rows.map(row=>`<tr>${row.map(c=>`<td>${markedToHtml(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
            const paragraphBodyHtml = (() => {
              if (!sec.paragraphFormats || sec.paragraphFormats.length !== effParagraphs.length) return effParagraphs.map((_,pi)=>{ const html=markedToHtml(paraText(pi)); return isRichText(paraText(pi)) && /<(?:p|div|ol|ul|table)\b/i.test(html) ? html : `<p class="lesson-p">${html}</p>`; }).join("");
              const html: string[] = [];
              for (let pi = 0; pi < effParagraphs.length;) {
                const format = sec.paragraphFormats[pi];
                if (format === "numbered" || format === "bullet") {
                  const tag = format === "numbered" ? "ol" : "ul";
                  const items: string[] = [];
                  while (pi < effParagraphs.length && sec.paragraphFormats[pi] === format) items.push(`<li>${markedToHtml(lessonListItemText(paraText(pi++)))}</li>`);
                  html.push(`<${tag} class="lesson-inferred-list">${items.join("")}</${tag}>`);
                } else if (format === "subheading") {
                  html.push(`<p class="lesson-p">${markedToHtml(paraText(pi++))}</p>`);
                } else {
                  html.push(`<p class="lesson-p">${markedToHtml(paraText(pi++))}</p>`);
                }
              }
              return html.join("");
            })();
            const initialBodyHtml = paragraphBodyHtml
              + (effBullets?.length ? `<ol class="lesson-numlist">${effBullets.map((_,bi)=>`<li>${markedToHtml(bulletEditText(bi))}</li>`).join("")}</ol>` : "")
              + (sec.table ? tableHtml({headers:sec.table.headers.map((h,i)=>cellText("h",i,h)),rows:sec.table.rows.map((r,ri)=>r.map((c,ci)=>cellText(ri,ci,c)))}) : "")
              + (sec.cards?.length ? `<div class="card-grid lesson-cards">${sec.cards.map((c,ci)=>`<div class="card lesson-card"><div class="t">${markedToHtml(cardText(ci,"t",c.title))}</div><div class="d">${markedToHtml(cardText(ci,"d",c.text))}</div>${c.table?tableHtml(c.table):""}</div>`).join("")}</div>` : "")
              + [sec.example,...(sec.examples??[])].map((e,xi)=>e?`<div class="lesson-example"><h3>${markedToHtml(exText(xi,"t",e.title))}</h3>${e.lines.map((line,li)=>`<p class="lesson-p">${markedToHtml(exText(xi,String(li),line))}</p>`).join("")}</div>`:"").join("");
            const groupedBodyHtml = normalizeSlideDocument(bodyOverride?.richHtml ?? initialBodyHtml);
            const unifiedText = true;
            const hasSavedTitle = /data-slide-title="true"/.test(groupedBodyHtml);
            const unifiedHtml = `${secHeading && !hasSavedTitle ? `<p class="lesson-p" data-slide-title="true">${markedToHtml(secHeading)}</p>` : ""}${groupedBodyHtml}`;
            const body = (
              <div className="saqa-body lesson-section">
                {unifiedText ? <SlideEditableText as="div" className="slide-whole-editor" contentEditable={editable}
                  data-lesson-editor={si}
                  aria-label="Slide text" html={sanitizeSlideHtml(hydrateSlideImages(unifiedHtml, Object.fromEntries(Object.entries(figureImages).map(([id, figure]) => [id, figure.image]))))}
                  onErrorCapture={event => {
                    const image = event.target;
                    if (!(image instanceof HTMLImageElement) || !image.dataset.figureId) return;
                    const imageElement = image;
                    const id = image.dataset.figureId;
                    if (failedFigureRefreshes.current.has(id)) return;
                    failedFigureRefreshes.current.add(id);
                    void refreshFigureUrl(id).then(url => {
                      if (url) imageElement.src = url;
                      // Nothing resolvable: drop the dead URL so the picture
                      // renders as the unresolved placeholder, and let the
                      // per-figure message explain what happened.
                      else imageElement.removeAttribute("src");
                    }).catch(() => {
                      setFigError("A lesson image could not be loaded. Check your connection and try again.");
                    });
                  }}
                  onLoadCapture={event => {
                    const image = event.target;
                    if (image instanceof HTMLImageElement && image.dataset.figureId) failedFigureRefreshes.current.delete(image.dataset.figureId);
                  }}
                  onKeyDown={e=>{
                    if (e.key === "Tab") {
                      const selection = window.getSelection();
                      const anchor = selection?.anchorNode;
                      const anchorElement = anchor instanceof Element ? anchor : anchor?.parentElement;
                      const cell = anchorElement?.closest<HTMLTableCellElement>("td,th");
                      if (cell && e.currentTarget.contains(cell)) {
                        const table = cell.closest("table");
                        const cells = table ? Array.from(table.querySelectorAll<HTMLTableCellElement>("th,td")) : [];
                        const index = cells.indexOf(cell);
                        const target = cells[index + (e.shiftKey ? -1 : 1)];
                        if (target) {
                          e.preventDefault();
                          const caret = document.createRange();
                          caret.selectNodeContents(target);
                          caret.collapse(!e.shiftKey);
                          selection?.removeAllRanges();
                          selection?.addRange(caret);
                        }
                        return;
                      }
                    }
                    if ((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="a") {
                      e.preventDefault();const selection=window.getSelection();const range=document.createRange();
                      range.selectNodeContents(e.currentTarget);selection?.removeAllRanges();selection?.addRange(range);
                    }
                  }}
                  onSave={element=>{
                    const clone=element.cloneNode(true) as HTMLElement;
                    // Inline pictures live in the lesson-figure store. Keep
                    // only their compact ids in lesson edits so Base64 image
                    // data can never exhaust localStorage.
                    clone.querySelectorAll<HTMLImageElement>("img[data-figure-id]").forEach(image => image.removeAttribute("src"));
                    const heading=clone.querySelector(':scope > [data-slide-title="true"]');
                    editHeading(si,heading?htmlToMarked(heading as HTMLElement):"");
                    const richHtml=sanitizeSlideHtml(clone.innerHTML);
                    heading?.remove();
                    editSetSectionBody(si,{paragraphs:[htmlToMarked(clone)],richHtml});
                  }}/>:<>
                {(() => {
                  const renderParagraphs = (start: number, end: number, heading: string): React.ReactNode[] => {
                  const els: React.ReactNode[] = [];
                  const isPoint = (value: string) => isLessonListPoint(plainSlideText(value));
                  const renderList = (points: string[], key: string, ordered: boolean) => {
                    const items = points.map(lessonListItemText).filter(text => text.trim());
                    return ordered
                      ? <ol className="lesson-inferred-list" key={key}>{items.map((point,index)=><li key={index}><Gloss text={point}/></li>)}</ol>
                      : <ul className="lesson-inferred-list" key={key}>{items.map((point,index)=><li key={index}><Gloss text={point}/></li>)}</ul>;
                  };
                  let i = start;
                  if (isLessonListLead(plainSlideText(heading))) {
                    const points: string[] = [];
                    while (i < end && isPoint(paraText(i))) points.push(paraText(i++));
                    if (points.length) els.push(renderList(points, `heading-points-${start}`, isLessonNumberedListLead(plainSlideText(heading))));
                  }
                  while (i < end) {
                    const text = paraText(i);
                    const visibleText = plainSlideText(text).trim();
                    if (isLessonListLead(visibleText) && i + 1 < end && isPoint(paraText(i + 1))) {
                      const points: string[] = [];
                      let j = i + 1;
                      while (j < end && isPoint(paraText(j))) { points.push(paraText(j)); j++; }
                      els.push(<div className="lesson-point-group" key={`points-${i}`}>
                        <p className="lesson-p lesson-point-lead"><Gloss text={text} /></p>
                        {renderList(points, `points-list-${i}`, !isLessonBulletListLead(visibleText))}
                      </div>);
                      i = j;
                      continue;
                    }
                    if (isLessonSubheading(plainSlideText(text))) {
                      // Keep a subheading and its explanatory paragraphs in one reading block.
                      let j = i + 1;
                      while (j < end && !isLessonSubheading(plainSlideText(paraText(j)))) {
                        j++;
                      }
                      els.push(<div className="lesson-subsection" key={`subsection-${i}`}>
                        <h3 className="lesson-subheading"><Gloss text={text} /></h3>
                        {renderParagraphs(i + 1, j, text)}
                      </div>);
                      i = j;
                      continue;
                    }
                    const paragraphIndex = i;
                    const paraIcon = pickParagraphIcon(text);
                    els.push(
                      editable ? (
                        <SlideEditableText as="p"
                          key={i}
                          className="lesson-p editable"
                          contentEditable
                          onSave={(element) =>
                            bodyOverride
                              ? editSetSectionBodyItem(si, "p", paragraphIndex, htmlToMarked(element))
                              : editParagraph(si, paragraphIndex, htmlToMarked(element))
                          }
                          html={markedToHtml(text)}
                        />
                    ) : (
                        <p key={i} className={paraIcon ? "lesson-p lesson-p-iconed" : "lesson-p"}>
                          {paraIcon && (
                            <span className="lesson-p-ico">
                              <Icon name={paraIcon} size={15} />
                            </span>
                          )}
                          <Gloss text={text} />
                        </p>
                      )
                    );
                    i++;
                  }
                  return els;
                  };
                  return renderParagraphs(0, effParagraphs.length, secHeading);
                })()}
                {effBullets && (
                  editable ? (
                    <SlideEditableText
                      as="div"
                      className="lesson-numlist lesson-numlist-editor"
                      contentEditable
                      onSave={(element) => {
                        const lines = Array.from(element.querySelectorAll<HTMLElement>(":scope > div, :scope > p, :scope > li"));
                        const values = (lines.length ? lines : [element]).map((line) => htmlToMarked(line).replace(/^\s*\d+[.)]\s*/, "").trim()).filter(Boolean);
                        if (bodyOverride) editSetSectionBody(si, { paragraphs: bodyOverride.paragraphs, bullets: values });
                        else values.forEach((value, index) => editKeyed("bullets", `${si}:${index}`, value));
                      }}
                      html={effBullets.map((b, bi) => `<div><span class="num">${bi + 1}</span> ${markedToHtml(bulletEditText(bi))}</div>`).join("")}
                    />
                  ) : (
                    <ol className="lesson-numlist">
                      {effBullets.map((b, bi) => (
                        <li key={bi}><span className="num">{bi + 1}</span><span><LessonBullet text={bulletText(bi)} /></span></li>
                      ))}
                    </ol>
                  )
                )}
                {sec.table && (() => {
                  const isDemo =
                    sec.table.headers.length === 2 &&
                    /ways to demonstrate/i.test(sec.table.headers[0]);
                  if (!isDemo) {
                    return (
                      <table className="data lesson-table" style={{ marginTop: 10 }}>
                        <thead>
                          <tr>
                            {sec.table.headers.map((h, ci) =>
                              editable ? (
                                <SlideEditableText as="th"
                                  key={ci}
                                  className="editable-inline"
                                  contentEditable
                                  onSave={(element) => editKeyed("tableCells", `${si}:h:${ci}`, htmlToMarked(element))}
                          html={markedToHtml(cellText("h", ci, h))}
                                />
                              ) : (
                                <th key={ci}>
                                  <Gloss text={cellText("h", ci, h)} />
                                </th>
                              )
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {sec.table.rows.map((row, ri) => {
                            const so = /^SO\b/.test(row[0]);
                            return (
                              <tr key={ri} className={so ? "so-row" : sec.table!.rows.some((r) => /^SO\b/.test(r[0])) ? "ac-row" : undefined}>
                                {row.map((cell, ci) => {
                                  const cv = cellText(ri, ci, cell);
                                  return editable ? (
                                    <SlideEditableText as="td"
                                      key={ci}
                                      className="editable-inline"
                                      contentEditable
                                      onSave={(element) => editKeyed("tableCells", `${si}:${ri}:${ci}`, htmlToMarked(element))}
                          html={markedToHtml(cv)}
                                    />
                                  ) : (
                                    <td key={ci}>
                                      {ci === 0 || so ? (
                                        <strong>
                                          <Gloss text={cv} />
                                        </strong>
                                      ) : (
                                        <Gloss text={cv} />
                                      )}
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    );
                  }
                  // Demonstrate / Develop pattern → icon-badged bullet cards
                  const splitCell = (cell: string): { title: string; bullets: string[] } => {
                    const parts = cell.split(/\s*·\s*/).map((p) => p.trim()).filter(Boolean);
                    const [first, ...rest] = parts;
                    return { title: first ?? "", bullets: rest };
                  };
                  const waysTitleIcons: Array<React.ComponentProps<typeof Icon>["name"]> = [
                    "target", "people", "shield", "presenter", "award", "checklist",
                  ];
                  const devTitleIcons: Array<React.ComponentProps<typeof Icon>["name"]> = [
                    "briefcase", "wrench", "gradcap", "chat", "network", "book",
                  ];
                  const waysBulletIcons: Array<React.ComponentProps<typeof Icon>["name"]> = [
                    "checkCircle", "target", "checklist", "people", "chat", "shield", "award", "presenter",
                  ];
                  const devBulletIcons: Array<React.ComponentProps<typeof Icon>["name"]> = [
                    "briefcase", "wrench", "chat", "chevronRight", "gradcap", "presenter", "book", "download",
                  ];
                  return (
                    <div className="demo-grid" style={{ marginTop: 12 }}>
                      <div className="demo-header">
                        <div className="demo-col-title">
                          <Icon name="checkCircle" size={16} />
                          <span>{sec.table.headers[0]}</span>
                        </div>
                        <div className="demo-col-title">
                          <Icon name="wrench" size={16} />
                          <span>{sec.table.headers[1]}</span>
                        </div>
                      </div>
                      {sec.table.rows.map((row, ri) => {
                        const left = splitCell(row[0] ?? "");
                        const right = splitCell(row[1] ?? "");
                        const waysTitle = waysTitleIcons[ri % waysTitleIcons.length];
                        const devTitle = devTitleIcons[ri % devTitleIcons.length];
                        return (
                          <div className="demo-row" key={ri}>
                            <div className="demo-cell demo-ways">
                              <div className="demo-cell-title">
                                <span className="demo-ico ways"><Icon name={waysTitle} size={14} /></span>
                                <Gloss text={left.title} />
                              </div>
                              {left.bullets.length > 0 && (
                                <ul className="demo-bullets">
                                  {left.bullets.map((b, bi) => (
                                    <li key={bi}>
                                      <span className="demo-ico ways"><Icon name={waysBulletIcons[bi % waysBulletIcons.length]} size={13} /></span>
                                      <span><Gloss text={b} /></span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                            <div className="demo-cell demo-dev">
                              <div className="demo-cell-title">
                                <span className="demo-ico dev"><Icon name={devTitle} size={14} /></span>
                                <Gloss text={right.title} />
                              </div>
                              {right.bullets.length > 0 && (
                                <ul className="demo-bullets">
                                  {right.bullets.map((b, bi) => (
                                    <li key={bi}>
                                      <span className="demo-ico dev"><Icon name={devBulletIcons[bi % devBulletIcons.length]} size={13} /></span>
                                      <span><Gloss text={b} /></span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
                {sec.cards && (
                  <div className="card-grid lesson-cards">
                    {sec.cards.map((c, ci) => {
                      const cardFigSrc = c.figId
                        ? figureImages[c.figId]?.image ?? FIGURE_DEFAULTS[c.figId]?.src
                        : undefined;
                      const cardTitle = cardText(ci, "t", c.title);
                      return (
                      <div className="card lesson-card" key={ci}>
                        {c.figId && cardFigSrc && (
                          <div className="lesson-card-imgwrap">
                            <button
                              type="button"
                              className="lesson-card-img"
                              data-app-tooltip="Click to enlarge"
                              onClick={() =>
                                setLightbox({ items: [{ src: cardFigSrc, caption: cardTitle }], index: 0 })
                              }
                            >
                              <img src={cardFigSrc} alt={cardTitle} loading="lazy" onError={event => retryBrokenFigure(event.currentTarget, c.figId!)} onLoad={event => clearFigureRetry(event.currentTarget, c.figId!)} />
                            </button>
                            {isPrivileged && !phone && (
                              <div className="lesson-hero-tools lesson-card-tools">
                                <button
                                  type="button"
                                  className="hero-tool"
                                  data-app-tooltip="Upload a different picture"
                                  onClick={() => {
                                    pendingFigId.current = c.figId!;
                                    figFileRef.current?.click();
                                  }}
                                >
                                  <Icon name="image" size={13} />
                                </button>
                                {figureImages[c.figId] && (
                                  <button
                                    type="button"
                                    className="hero-tool"
                                    data-app-tooltip="Remove the uploaded picture"
                                    onClick={() => removeFigure(c.figId!)}
                                  >
                                    <Icon name="close" size={13} />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                        {c.figId && !cardFigSrc && isPrivileged && !phone && (
                          <button
                            type="button"
                            className="lesson-card-imgdrop"
                            onClick={() => {
                              pendingFigId.current = c.figId!;
                              figFileRef.current?.click();
                            }}
                          >
                            <Icon name="image" size={20} />
                            Upload picture
                          </button>
                        )}
                        <span className="ico">
                          <Icon name={c.icon} size={22} />
                        </span>
                        <div
                          className={editable ? "t editable-inline" : "t"}
                          contentEditable={editable}
                          suppressContentEditableWarning
                          onBlur={(e) => editable && editKeyed("cards", `${si}:${ci}:t`, e.currentTarget.textContent ?? "")}
                        >
                          {(() => {
                            const t = cardText(ci, "t", c.title);
                            if (editable) return t;
                            // hanging indent: wrapped lines align under the words, not the number
                            const m = /^(\d+)\s*·\s*(.*)$/.exec(t);
                            if (!m) return t;
                            return (
                              <>
                                <span className="t-num">{`${m[1]}. `}</span>
                                <span className="t-text">{m[2]}</span>
                              </>
                            );
                          })()}
                        </div>
                        {editable ? (
                          <SlideEditableText as="div"
                            className="d editable-inline"
                            contentEditable
                            onSave={(element) => editKeyed("cards", `${si}:${ci}:d`, htmlToMarked(element))}
                          html={markedToHtml(cardText(ci, "d", c.text))}
                          />
                        ) : (
                          <div className="d">
                            <Gloss text={cardText(ci, "d", c.text)} />
                          </div>
                        )}
                        {c.table && (
                          <table className="data card-table">
                            <thead>
                              <tr>
                                {c.table.headers.map((h) => (
                                  <th key={h}>{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {c.table.rows.map((row, ri) => (
                                <tr key={ri}>
                                  {row.map((cell, ci) => (
                                    <td key={ci}>{cell}</td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                      );
                    })}
                  </div>
                )}
                {sec.example && (
                  <div className="lesson-example">
                    <div className="ex-title">
                      <Icon name="info" size={15} />
                      <span
                        contentEditable={editable}
                        suppressContentEditableWarning
                        className={editable ? "editable-inline" : undefined}
                        onBlur={(e) => editable && editKeyed("examples", `${si}:0:t`, e.currentTarget.textContent ?? "")}
                      >
                        {exText(0, "t", sec.example.title)}
                      </span>
                    </div>
                    {(() => {
                      // consistent block: bold doc-style labels only when EVERY line fits
                      const docBlock = sec.example.lines.every((l, i) =>
                        DOC_LINE_RE.test(exText(0, String(i), l))
                      );
                      return sec.example.lines.map((l, i) =>
                        editable ? (
                          <p
                            key={i}
                            className="lesson-p editable"
                            contentEditable
                            suppressContentEditableWarning
                            onBlur={(e) => editKeyed("examples", `${si}:0:${i}`, e.currentTarget.textContent ?? "")}
                          >
                            {exText(0, String(i), l)}
                          </p>
                        ) : (
                          <ExampleLine key={i} text={exText(0, String(i), l)} doc={docBlock} />
                        )
                      );
                    })()}
                  </div>
                )}
                {sec.examples?.map((ex, xi) => (
                  <div className="lesson-example" key={`x-${xi}`}>
                    <div className="ex-title">
                      <Icon name="info" size={15} />
                      <span
                        contentEditable={editable}
                        suppressContentEditableWarning
                        className={editable ? "editable-inline" : undefined}
                        onBlur={(e) => editable && editKeyed("examples", `${si}:${xi + 1}:t`, e.currentTarget.textContent ?? "")}
                      >
                        {exText(xi + 1, "t", ex.title)}
                      </span>
                    </div>
                    {(() => {
                      const docBlock = ex.lines.every((l, i) =>
                        DOC_LINE_RE.test(exText(xi + 1, String(i), l))
                      );
                      return ex.lines.map((l, i) =>
                        editable ? (
                          <p
                            key={i}
                            className="lesson-p editable"
                            contentEditable
                            suppressContentEditableWarning
                            onBlur={(e) => editKeyed("examples", `${si}:${xi + 1}:${i}`, e.currentTarget.textContent ?? "")}
                          >
                            {exText(xi + 1, String(i), l)}
                          </p>
                        ) : (
                          <ExampleLine key={i} text={exText(xi + 1, String(i), l)} doc={docBlock} />
                        )
                      );
                    })()}
                  </div>
                ))}
                </>}
                {unifiedText && sec.cards?.filter(c=>c.figId).map(c=>{
                  const src=figureImages[c.figId!]?.image ?? FIGURE_DEFAULTS[c.figId!]?.src;
                  return src?<img key={c.figId} src={src} alt={c.title} loading="eager" decoding="async" fetchPriority="high" onError={event => retryBrokenFigure(event.currentTarget, c.figId!)} onLoad={event => clearFigureRetry(event.currentTarget, c.figId!)} style={{maxWidth:"100%"}}/>:null;
                })}
                {sec.figures && (
                  <div className="figure-grid">
                    {orderedFigures.filter((f) => f.id !== heroFig?.id).map((f) => {
                      const scale = scaleOf(f.id);
                      const cap = capOf(f.id, f.caption);
                      const figStyle: React.CSSProperties = scale !== 1 ? { maxWidth: `${Math.round(scale * 100)}%` } : {};
                      const imgStyle: React.CSSProperties = { objectPosition: `center ${offsetYOf(f.id)}%` };
                      const editableCap = (extra?: React.ReactNode) =>
                        editable ? (
                          <figcaption>
                            <span
                              contentEditable
                              suppressContentEditableWarning
                              className="editable-inline"
                              onClick={(e) => e.stopPropagation()}
                              onBlur={(e) => editCaption(f.id, e.currentTarget.textContent ?? "")}
                            >
                              {cap}
                            </span>
                            {extra}
                          </figcaption>
                        ) : (
                          <figcaption>
                            {cap}
                            {extra}
                          </figcaption>
                        );
                      const up = figureImages[f.id];
                      if (up?.image)
                        return (
                          <figure key={f.id} className={`lesson-figure${editable ? " editable" : ""}`} style={figStyle}>
                            <button
                              type="button"
                              className="fig-open"
                              onClick={() => !editable && openLightboxFor({ id: f.id, caption: cap })}
                              data-app-tooltip={editable ? "Editing" : "Click to enlarge"}
                            >
                              <img src={up.image} alt={cap} loading={figurePriorityIds.includes(f.id) ? "eager" : "lazy"} decoding="async" fetchPriority={figurePriorityIds.includes(f.id) ? "high" : "auto"} onError={event => retryBrokenFigure(event.currentTarget, f.id)} onLoad={event => clearFigureRetry(event.currentTarget, f.id)} style={imgStyle} />
                            </button>
                            {editableCap()}
                            {editable && figControls(f)}
                            {isPrivileged && !phone && !editable && (
                              <button
                                type="button"
                                className="fig-remove"
                                data-app-tooltip="Remove this picture"
                                onClick={() => removeFigure(f.id)}
                              >
                                <Icon name="close" size={13} />
                              </button>
                            )}
                          </figure>
                        );
                      const def = FIGURE_DEFAULTS[f.id];
                      if (def)
                        return (
                          <figure key={f.id} className={`lesson-figure${editable ? " editable" : ""}`} style={figStyle}>
                            <button
                              type="button"
                              className="fig-open"
                              onClick={() => !editable && openLightboxFor({ id: f.id, caption: cap })}
                              data-app-tooltip={editable ? "Editing" : "Click to enlarge"}
                            >
                              <img src={def.src} alt={cap} loading={figurePriorityIds.includes(f.id) ? "eager" : "lazy"} decoding="async" fetchPriority={figurePriorityIds.includes(f.id) ? "high" : "auto"} onError={event => retryBrokenFigure(event.currentTarget, f.id)} onLoad={event => clearFigureRetry(event.currentTarget, f.id)} style={imgStyle} />
                            </button>
                            {editableCap(
                              <a
                                className="fig-credit"
                                href={def.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                data-app-tooltip={`${def.author} · ${def.license} · Wikimedia Commons`}
                              >
                                {def.license}
                              </a>
                            )}
                            {editable && figControls(f)}
                            {isPrivileged && !phone && !editable && (
                              <button
                                type="button"
                                className="fig-remove"
                                data-app-tooltip="Replace with your own picture"
                                onClick={() => {
                                  pendingFigId.current = f.id;
                                  figFileRef.current?.click();
                                }}
                              >
                                <Icon name="image" size={13} />
                              </button>
                            )}
                          </figure>
                        );
                      return (
                        <figure key={f.id} className={`lesson-figure placeholder${editable ? " editable" : ""}`} style={figStyle}>
                          <button
                            type="button"
                            className="fig-drop"
                            disabled={!isPrivileged}
                            onClick={() => {
                              pendingFigId.current = f.id;
                              figFileRef.current?.click();
                            }}
                          >
                            <Icon name="image" size={30} />
                            <span className="fig-cap">{cap}</span>
                            <span className="fig-hint">
                              {isPrivileged
                                ? `Click to upload — ${f.hint ?? "add a suitable picture"}`
                                : "Picture coming soon"}
                            </span>
                          </button>
                          {editable && figControls(f)}
                        </figure>
                      );
                    })}
                  </div>
                )}
                {sec.modelAnswer && isPrivileged && (
                  <details className="saqa-details lesson-acc model-answer">
                    <summary>
                      <Icon name="shield" size={17} />
                      Model answers — staff only
                      <span className="chev">
                        <Icon name="chevronDown" size={15} />
                      </span>
                    </summary>
                    <div className="saqa-body ma-body">
                      {sec.modelAnswer.map((blk, bi) => (
                        <div className="ma-block" key={bi}>
                          {blk.heading && <div className="ma-heading">{blk.heading}</div>}
                          {blk.paragraphs?.map((p, pi) => (
                            <p
                              key={pi}
                              className={`lesson-p${p.startsWith("\"") ? " ma-quote" : ""}`}
                            >
                              {p}
                            </p>
                          ))}
                          {blk.table && <ModelAnswerTable table={blk.table} />}
                          {blk.bullets && (
                            <ul className="duty-list">
                              {blk.bullets.map((b) => (
                                <li key={b}>
                                  <span className="ico">
                                    <Icon name="checkCircle" size={16} />
                                  </span>
                                  <span>
                                    <AnswerBullet text={b} />
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            );
            const stepper = (
              <div className="lesson-stepper">
                {editMode && isSuperUser && <SlideTextToolbar key={`${unitId}:${lessonStep}`} enabled onStoreImage={async dataUrl => {
                  const id = `lesson-inline-${si}-${crypto.randomUUID()}`;
                  setFigError(null);
                  setFigUploading(true);
                  try {
                    await setFigure(id, dataUrl);
                    return { id, src: dataUrl };
                  } catch (error) {
                    setFigError(error instanceof Error ? error.message : "The picture could not be saved.");
                    return null;
                  } finally {
                    setFigUploading(false);
                  }
                }} />}
                <div className="lesson-stepper-top">
                  <span className="lesson-section-ring" role="progressbar"
                    aria-label="Lesson section progress" aria-valuemin={0} aria-valuemax={100}
                    aria-valuenow={Math.round(((position + 1) / total) * 100)}
                    aria-valuetext={`Section ${position + 1} of ${total}`}
                    data-app-tooltip={`Section ${position + 1} of ${total}: ${plainSlideText(secHeading)}`}>
                    <Ring value={(position + 1) / total} size={48} stroke={4} showLabel />
                  </span>
                  {isSuperUser && !slideEditOpen && !editable && lessonSaveStatus === "saved" && (
                    <span className="lesson-save-status" role="status">Saved to cloud</span>
                  )}
                  <span className="lesson-top-nav">
                    <button
                      type="button"
                      className="btn ghost sm"
                      disabled={isFirst}
                      onClick={() => go(visibleLessonIndices[position - 1])}
                      data-app-tooltip="Previous section"
                    >
                      <Icon name="chevronLeft" size={14} />
                      Previous
                    </button>
                    <button
                      type="button"
                      className="btn ghost sm"
                      disabled={isLast}
                      onClick={() => { if (!isLast) go(visibleLessonIndices[position + 1]); }}
                      data-app-tooltip={
                        isLast
                          ? "This is the last section"
                          : "Next section"
                      }
                    >
                      Next
                      <Icon name="chevronRight" size={14} />
                    </button>
                  </span>
                  {isSuperUser && <button type="button" className="btn ghost sm"
                    disabled={deletingSlide || savingLesson || figUploading}
                    onClick={() => setTableConfirm({
                      title: "Delete slide?",
                      message: `Delete slide ${position + 1}: ${plainSlideText(secHeading)}? Its text, images, videos and questions will no longer appear in the lesson.`,
                      confirmLabel: "Delete slide",
                      action: () => { void deleteLessonSlide(si); },
                    })}>
                    <Icon name="trash" size={14} />{deletingSlide ? "Deleting slide..." : "Delete slide"}
                  </button>}
                  {isPrivileged && (
                    <>
                      <EditingTools active={slideEditOpen || editable} title={`Slide ${position + 1} · Finish editing`} order={0}
                        description="Changes save automatically. Finish editing to close the slide tools.">
                        <button type="button" className="btn ghost sm slide-tool-action" disabled={savingLesson || !!inlineUnit}
                          onClick={() => {
                            if (editable && isSuperUser) void saveLessonToCloud();
                            else { setSlideEditOpen(false); setEditMode(false); }
                          }}>
                          <Icon name="checkCircle" size={16} />{editable ? "Done editing slide" : "Close slide tools"}
                        </button>
                      </EditingTools>
                      <EditingTools active={slideEditOpen || editable} title="Videos and questions" order={30}
                        description="Add a video, then open its question setup to paste a transcript and generate five questions.">
                        <LessonVideoEditor key={`${unitId}:${si}`} links={lessonEdits.videos?.[si] ?? []}
                          quizzes={lessonEdits.videoQuizzes}
                          titles={lessonEdits.videoTitles}
                          onSaveTitle={async (link, title) => {
                            const editId = builtUnit ? `${unitId}.built-${builtUnit.revision}` : unitId;
                            await flushLessonEdits(`itss.lessonedits.${courseScopedUnit(editId)}`, {
                              ...lessonEdits, videoTitles: { ...lessonEdits.videoTitles, [videoQuizId(link)]: title },
                            });
                          }}
                          onSaveQuiz={async (link, quiz) => {
                            const editId = builtUnit ? `${unitId}.built-${builtUnit.revision}` : unitId;
                            await flushLessonEdits(`itss.lessonedits.${courseScopedUnit(editId)}`, {
                              ...lessonEdits, videoQuizzes: { ...lessonEdits.videoQuizzes, [videoQuizId(link)]: quiz },
                            });
                          }}
                          disabled={!!inlineUnit || savingLesson}
                          onSave={async links => {
                            const editId = builtUnit ? `${unitId}.built-${builtUnit.revision}` : unitId;
                            await flushLessonEdits(`itss.lessonedits.${courseScopedUnit(editId)}`, {
                              ...lessonEdits, videos: { ...lessonEdits.videos, [si]: links },
                            });
                          }} />
                      </EditingTools>
                      <EditingTools active={slideEditOpen || editable} title="Slide content and images" order={10}
                        description="Edit the slide text or add an image. Select slide text to use the formatting tools.">
                  {isPrivileged && (
                    <button
                      type="button"
                      className="btn ghost sm slide-tool-action"
                      disabled={figUploading}
                      onClick={() => {
                        pendingFigId.current = `lesson-added-${si}-${Date.now()}-${crypto.randomUUID()}`;
                        figFileRef.current?.click();
                      }}
                    >
                      <Icon name="image" size={13} />
                      {figUploading ? "Saving image..." : "Add image"}
                    </button>
                  )}
                  {isSuperUser && (
                    <>
                      {editMode && <>
                          <button type="button" className="btn ghost sm slide-tool-action" onClick={() => openPasteEditor(si)}
                            data-app-tooltip="Replace this slide's text with pasted paragraphs">
                            <Icon name="pencil" size={13} />Replace slide text
                          </button>
                          <button type="button" className="btn ghost sm slide-tool-action proofread-action"
                            disabled={proofreadingSlide !== null || savingLesson}
                            onClick={() => void proofreadLessonSlide(si)}
                            data-app-tooltip="Use AI to correct spelling and grammar on this slide">
                            <Icon name="sparkles" size={13} />{proofreadingSlide === si ? "AI is proofreading..." : "AI fix spelling & grammar"}
                          </button>
                          {proofreadStatus === "done" && <p role="status">AI proofreading complete. Review the changes, then save to cloud.</p>}
                          {proofreadStatus === "partial" && <p role="status">AI proofreading made safe corrections. {proofreadNotice} Review the changes, then save to cloud.</p>}
                          {proofreadStatus === "error" && <p className="auth-error" role="alert">{proofreadError}</p>}
                          {builtUnit && <>
                            <button type="button" className="btn ghost sm slide-tool-action"
                              disabled={addingSlide || savingLesson || deletingSlide}
                              onClick={() => void addBuiltLessonSlide(si)}
                              data-app-tooltip="Insert a blank slide after this slide">
                              <Icon name="editSquare" size={13} />{addingSlide ? "Adding slide..." : "Add slide after this"}
                            </button>
                            <p className="editing-tool-description">To split a slide, place the cursor in its text. Everything after the cursor moves to a new slide.</p>
                            <button type="button" className="btn ghost sm slide-tool-action" onMouseDown={event => event.preventDefault()}
                              disabled={!!inlineUnit || savingLesson || deletingSlide}
                              data-app-tooltip={inlineUnit ? "Save the inline draft before splitting slides" : undefined}
                              onClick={() => void splitBuiltLessonAtCursor(si).catch(error => setLessonSplitError(error instanceof Error ? error.message : "The slide could not be split. Please retry."))}>
                              <Icon name="chevronRight" size={13} />Split slide at cursor
                            </button>
                          </>}
                      </>}
                    </>
                  )}
                      {isSuperUser && lessonSplitError && <p className="auth-error" role="alert">{lessonSplitError}</p>}
                      {isSuperUser && lessonSaveStatus === "saved" && <p role="status">Saved to cloud.</p>}
                      {isSuperUser && lessonSaveStatus === "error" && <p className="auth-error" role="alert">{lessonSaveError}</p>}
                      </EditingTools>
                      {isSuperUser && editMode && (
                        <EditingTools active={slideEditOpen || editable} title="Slide quiz settings" order={40} defaultOpen={false}
                          description="These questions assess the slide text. Video questions are configured separately under Videos and questions.">
                          <label className="slide-quiz-count" data-app-tooltip="Number of questions to generate">
                            Questions
                            <Select
                              ariaLabel="Number of quiz questions"
                              className="slide-question-select"
                              value={String(quizQuestionCount)}
                              disabled={generatingQuiz === si}
                              options={Array.from({ length: 8 }, (_, i) => i + 3).map((count) => ({ value: String(count), label: String(count) }))}
                              onChange={(value) => setQuizQuestionCount(Number(value))}
                            />
                          </label>
                          <label className="slide-quiz-count" data-app-tooltip="How many times a learner may redo every slide quiz in this unit after the first check">
                            Retakes (all quizzes)
                            <Select
                              ariaLabel="Allowed retakes for all slide quizzes"
                              className="slide-question-select"
                              value={String(Object.prototype.hasOwnProperty.call(lessonEdits, "quizRetriesAll") ? (lessonEdits.quizRetriesAll ?? "unlimited") : (sec.quizRetries ?? "unlimited"))}
                              options={[{ value: "unlimited", label: "Unlimited" }, ...Array.from({ length: 11 }, (_, count) => ({ value: String(count), label: String(count) }))]}
                              onChange={(value) => editAllQuizRetries(value === "unlimited" ? null : Number(value))}
                            />
                          </label>
                          <button type="button" className="btn ghost sm" onClick={() => void generateSlideQuiz(si)} disabled={generatingQuiz === si} data-app-tooltip={`Use OpenAI to generate ${quizQuestionCount} questions from this slide`}>
                            <Icon name="clipboard" size={13} />
                            {generatingQuiz === si ? "Generating quiz…" : "Generate quiz"}
                          </button>
                          <button type="button" className="btn ghost sm" onClick={() => void generateQuizzesForEverySlide()} disabled={!!generatingAllQuizzes || generatingQuiz !== null} data-app-tooltip="Generate a quiz for every lesson slide">
                            <Icon name="clipboard" size={13} />
                            {generatingAllQuizzes ? `Adding quizzes… ${generatingAllQuizzes.done}/${generatingAllQuizzes.total}` : "Add quiz to every slide"}
                          </button>
                          {generatingAllQuizzes && <progress className="slide-quiz-generation-progress" max={generatingAllQuizzes.total} value={generatingAllQuizzes.done} aria-label="Quiz generation progress" />}
                          {quizGenerationError && <p className="auth-error" role="alert">{quizGenerationError}</p>}
                        </EditingTools>
                      )}
                      {isSuperUser && editMode && (
                        <EditingTools active={slideEditOpen || editable} title="Reset slide edits" order={90} defaultOpen={false}
                          description="Discard your changes to this section and restore its original content.">
                          <button
                            type="button"
                            className="btn ghost sm"
                            onClick={() => editResetSection(si, allFigIds)}
                            data-app-tooltip="Discard my edits on this section"
                          >
                            Reset section edits
                          </button>
                        </EditingTools>
                      )}
                    </>
                  )}
                </div>
                {isSuperUser && !slideEditOpen && !editable && lessonSaveStatus === "error" && <p className="auth-error lesson-toolbar-error" role="alert">{lessonSaveError}</p>}
              </div>
            );
            const nav = (
              <div className="lesson-nav">
                <button
                  className="btn ghost"
                  disabled={isFirst}
                  onClick={() => go(visibleLessonIndices[position - 1])}
                >
                  <Icon name="chevronLeft" size={16} />
                  Previous
                </button>
                <span className="lesson-nav-dots">
                  <span className="lesson-nav-count">
                    Slide {position + 1} of {total}
                  </span>
                  {visibleLessonIndices.map((i, dotIndex) => {
                    const s = content.lesson[i];
                    const hasVideo = (lessonEdits.videos?.[i] ?? []).length > 0;
                    const lessonLabel = s.lessonStart ? ` (start of lesson ${s.lessonStart.n})` : "";
                    return (
                    <button
                      key={i}
                      type="button"
                      className={`lesson-dot${i === si ? " active" : ""}${i < si ? " done" : ""}${s.lessonStart && i > 0 ? " lesson-start" : ""}${hasVideo ? " has-video" : ""}`}
                      aria-label={`Go to section ${dotIndex + 1}${lessonLabel}${hasVideo ? " (has video)" : ""}`}
                      data-tooltip={hasVideo ? "Video included" : undefined}
                      onMouseDown={event => event.preventDefault()}
                      onClick={() => go(i)}
                    >
                      {hasVideo && <Icon name="videoCamera" size={11} className="lesson-dot-video" />}
                    </button>
                  ); })}
                </span>
                <button className="btn" onClick={() => { if (!isLast) go(visibleLessonIndices[position + 1]); }} disabled={isLast}
                  data-app-tooltip={isLast ? "This is the last section" : undefined}>
                  Next
                  <Icon name="chevronRight" size={16} />
                </button>
              </div>
            );
            return (
              <div key={sec.heading} className="lesson-screen">
                {stepper}
                <LessonVideos
                  links={lessonEdits.videos?.[si] ?? []}
                  titles={lessonEdits.videoTitles}
                  quizzes={lessonEdits.videoQuizzes}
                  completedVideoIds={Object.entries(progress.units[u.us]?.quizzes ?? {})
                    .filter(([id, result]) => id.startsWith("video:") && result.best === 5 && result.total === 5)
                    .map(([id]) => id)}
                  learnerName={profile.name}
                  learnerProfile={profile}
                  logbook={progress.units[u.us]?.logbook}
                  onLike={(link, liked) => {
                    setLogbookField(u.us, videoEngagementKey(link, "liked"), liked);
                    if (liked) setLogbookField(u.us, videoEngagementKey(link, "likeXp"), true);
                  }}
                  onComment={(link) => {
                    setLogbookField(u.us, videoEngagementKey(link, "commentXp"), true);
                  }}
                  onWatchProgress={(link, seconds) => {
                    const key = videoEngagementKey(link, "watchSeconds");
                    const previous = Number(progress.units[u.us]?.logbook?.[key] ?? 0);
                    if (seconds > previous) setLogbookField(u.us, key, String(Math.floor(seconds)));
                  }}
                  onViewCount={(link, views) => {
                    setLogbookField(u.us, videoEngagementKey(link, "viewCount"), String(views));
                  }}
                  onComplete={(link, answers) => {
                    const id = videoQuizId(link);
                    const previous = progress.units[u.us]?.quizzes?.[id];
                    if (previous?.best === 5 && previous.total === 5) return;
                    saveQuizResult(u.us, 5, 5, id, { answers, watchedFully: true });
                  }}
                />
                {isSlide && heroFig ? (() => {
                  const up = figureImages[heroFig.id];
                  const def = FIGURE_DEFAULTS[heroFig.id];
                  const src = up?.image ?? def?.src;
                  const slideCap = capOf(heroFig.id, heroFig.caption);
                  return (
                    <div className="lesson-slide">
                      <button
                        type="button"
                        className="lesson-slide-figure"
                        onClick={() => openLightboxFor({ id: heroFig.id, caption: slideCap })}
                        data-app-tooltip="Click to enlarge"
                      >
                        <img src={src} alt={slideCap} onError={event => retryBrokenFigure(event.currentTarget, heroFig.id)} onLoad={event => clearFigureRetry(event.currentTarget, heroFig.id)} />
                        <span className="lesson-slide-zoom" aria-hidden="true">
                          <Icon name="image" size={14} />
                          Click to enlarge
                        </span>
                      </button>
                      {isPrivileged && (
                        <div className="lesson-hero-tools lesson-slide-tools">
                          <button
                            type="button"
                            className="hero-tool"
                            data-app-tooltip="Upload a different picture for this slide"
                            onClick={() => {
                              pendingFigId.current = heroFig.id;
                              figFileRef.current?.click();
                            }}
                          >
                            <Icon name="image" size={13} />
                            Replace picture
                          </button>
                          {up && (
                            <button
                              type="button"
                              className="hero-tool"
                              data-app-tooltip={def ? "Remove the uploaded picture (revert to the built-in one)" : "Remove the uploaded picture"}
                              onClick={() => removeFigure(heroFig.id)}
                            >
                              <Icon name="close" size={13} />
                            </button>
                          )}
                        </div>
                      )}
                      {body}
                      {quizBlock}
                    </div>
                  );
                })() : (
                  <>
                    {hero}
                    <div className="lesson-flat">
                      {!hero && !unifiedText && (
                        <h2 className="section-title">
                          <span className="ico">
                            <Icon name={sec.icon} size={20} />
                          </span>
                          {editable ? (
                            <SlideEditableText as="span"
                              contentEditable
                              className="editable-inline"
                              onSave={(element) => editHeading(si, htmlToMarked(element))}
                            html={markedToHtml(secHeading)}
                            />
                          ) : (
                            <Gloss text={secHeading} />
                          )}
                        </h2>
                      )}
                      {body}
                      {quizBlock}
                    </div>
                  </>
                )}
                {nav}
                {isLast && (
                  <section className="lesson-complete-notice" aria-label="Lesson complete">
                    <img src="/images/checklist/self-assessment.svg" alt="" width="48" height="48" />
                    <div><h3><Icon name="checkCircle" size={14} />Lesson complete</h3>
                      <p>Your Lesson &amp; Training Aids progress is saved automatically. Continue with the exercises and quiz.</p>
                    </div>
                  </section>
                )}
              </div>
            );
          })}
          {pasteEditor && (
            <section aria-label="Edit slide text">
              <div className="paste-editor">
                <h3>
                  <Icon name="pencil" size={16} />
                  Edit slide text — section {pasteEditor.si + 1}
                </h3>
                <label className="paste-editor-label" htmlFor="paste-heading">
                  Slide heading
                </label>
                <input
                  id="paste-heading"
                  className="cal-edit"
                  value={pasteEditor.heading}
                  onChange={(e) => setPasteEditor((p) => (p ? { ...p, heading: e.target.value } : p))}
                />
                <label className="paste-editor-label" htmlFor="paste-body">
                  Slide text — type or paste paragraphs
                </label>
                <textarea
                  id="paste-body"
                  className="paste-editor-text"
                  value={pasteEditor.text}
                  onChange={(e) => setPasteEditor((p) => (p ? { ...p, text: e.target.value } : p))}
                  placeholder={"Paste your paragraphs here.\n\nSeparate paragraphs with a blank line.\nStart a line with - or 1. to make it a numbered point."}
                  autoFocus
                />
                <p className="paste-editor-hint">
                  A blank line starts a new paragraph · lines starting with “-”, “•” or “1.” become
                  numbered points — the text is formatted in the lesson’s standard style automatically.
                  Use **double stars** for bold.
                </p>
                <EditingTools active={isSuperUser} title={`Slide ${pasteEditor.si + 1}: replace text`}>
                <div className="paste-editor-actions">
                  <button className="btn" onClick={savePasteEditor}>
                    <Icon name="check" size={15} />
                    Format &amp; save
                  </button>
                  <button className="btn ghost" onClick={() => setPasteEditor(null)}>
                    Cancel
                  </button>
                </div>
                </EditingTools>
              </div>
            </section>
          )}
        </>
      )}

      {tab === "notes" && (
        <>
          <div style={{ marginTop: 18 }} />
          {content?.studyNotes?.map((note, index) => <article className="card" key={index}><h3>{note.title}</h3><div style={{ whiteSpace: "pre-wrap" }}><Gloss text={note.text} /></div></article>)}
          {unitId === "114055" && (
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
              <a
                className="btn"
                href="/downloads/Music-Piracy.pdf"
                download="Music-Piracy.pdf"
                target="_blank"
                rel="noopener noreferrer"
                data-app-tooltip="Music Piracy — a learner reader on music, software and online piracy (PDF)"
              >
                <Icon name="download" size={16} />
                Music Piracy (PDF)
              </a>
            </div>
          )}
          {(() => {
            const builtIn = content?.notes ?? [];
            const shared = Object.entries(sharedNotes)
              .filter(([, n]) => n.us === u.us)
              .sort((a, b) => a[1].uploadedAt.localeCompare(b[1].uploadedAt));
            const mine = Object.entries(userNotes)
              .filter(([, n]) => n.us === u.us)
              .sort((a, b) => a[1].uploadedAt.localeCompare(b[1].uploadedAt));
            const all = [
              ...builtIn.map((n) => ({ id: n.id, title: titleOverrides[n.id] ?? n.title, image: n.image, caption: n.caption, mine: false, shared: false, date: undefined as string | undefined })),
              ...shared.map(([id, n]) => ({ id, title: n.title, image: n.image, caption: undefined as string | undefined, mine: false, shared: true, date: n.uploadedAt })),
              ...mine.map(([id, n]) => ({ id, title: n.title, image: n.image, caption: undefined as string | undefined, mine: true, shared: false, date: n.uploadedAt })),
            ];
            // apply saved order; unknown ids keep insertion order at the end
            const savedOrder = order[u.us] ?? [];
            all.sort((a, b) => {
              const ia = savedOrder.indexOf(a.id);
              const ib = savedOrder.indexOf(b.id);
              if (ia === -1 && ib === -1) return 0;
              if (ia === -1) return 1;
              if (ib === -1) return -1;
              return ia - ib;
            });
            const active = all.find((n) => n.id === noteId) ?? all[0];
            const reorder = (targetId: string) => {
              const dragging = dragIdRef.current;
              if (!dragging || dragging === targetId) return;
              const ids = all.map((n) => n.id);
              const from = ids.indexOf(dragging);
              const to = ids.indexOf(targetId);
              if (from === -1 || to === -1) return;
              ids.splice(to, 0, ids.splice(from, 1)[0]);
              setNoteOrder(u.us, ids);
            };
            const emptyNotes = all.length === 0 && !content?.studyNotes?.length;
            return (
              <div className={`notes-layout${emptyNotes ? " notes-empty-state" : ""}`}>
                <div className="notes-list">
                  {!emptyNotes && <div className="notes-tools">
                    <button className="btn ghost sm" onClick={() => noteFileRef.current?.click()}>
                      <Icon name="download" size={15} style={{ transform: "rotate(180deg)" }} />
                      Upload note
                    </button>
                    {all.length > 1 && (
                      <button
                        className="btn ghost sm"
                        disabled={zipping}
                        onClick={async () => {
                          setZipping(true);
                          try {
                            await downloadNotesZip(usLabel(u.us), all);
                          } finally {
                            setZipping(false);
                          }
                        }}
                        data-app-tooltip="Download every note for this unit as one ZIP file"
                      >
                        <Icon name="download" size={15} />
                        {zipping ? "Preparing ZIP…" : `Download all (${all.length})`}
                      </button>
                    )}
                  </div>}
                  <input
                    ref={noteFileRef}
                    type="file"
                    accept="image/*"
                    aria-label="Upload note image"
                    style={{ display: "none" }}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      setNoteError(null);
                      try {
                        const image = await fileToImageDataUrl(file);
                        const id = `un_${Date.now().toString(36)}`;
                        const title = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");
                        const note = {
                          us: u.us,
                          title,
                          image,
                          uploadedAt: new Date().toISOString(),
                        };
                        const ok = isPrivileged ? addSharedNote(id, note) : addNote(id, note);
                        if (ok) {
                          setNoteId(id);
                        } else {
                          setNoteError("Storage is full — remove some notes and try again.");
                        }
                      } catch {
                        setNoteError("That file could not be read as an image.");
                      }
                    }}
                  />
                  {noteError && <div className="notes-error">{noteError}</div>}
                  {emptyNotes && <div className="notes-empty-content notes-empty-compact">
                    <button type="button" className="assessment-upload-area notes-upload-tile" onClick={()=>noteFileRef.current?.click()}
                      onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();if(noteFileRef.current){noteFileRef.current.files=event.dataTransfer.files;noteFileRef.current.dispatchEvent(new Event("change",{bubbles:true}));}}}>
                      <img src="/images/checklist/sum-pn.svg" alt="" width="84" height="84" /><span className="notes-upload-copy"><strong>No notes uploaded</strong><small>Choose an image or drop it here to add a note.</small></span><span className="notes-upload-action"><Icon name="upload" size={14} />Upload note</span>
                    </button>
                  </div>}
                  {all.map((n) => (
                    <div
                      key={n.id}
                      className={`notes-item${n.id === active?.id ? " active" : ""}${n.id === dragId ? " dragging" : ""}`}
                      draggable
                      onDragStart={(e) => {
                        dragIdRef.current = n.id;
                        setDragId(n.id);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        reorder(n.id);
                      }}
                      onDragEnd={() => {
                        dragIdRef.current = null;
                        setDragId(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        dragIdRef.current = null;
                        setDragId(null);
                      }}
                    >
                      <span className="notes-grip" data-app-tooltip="Drag to reorder">
                        <Icon name="menu" size={13} />
                      </span>
                      {editNoteId === n.id ? (
                        <>
                        <input
                          className="notes-rename"
                          value={editTitle}
                          autoFocus
                          onChange={(e) => setEditTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              if (editTitle.trim()) {
                                if (n.mine) renameNote(n.id, editTitle.trim());
                                else if (n.shared) renameSharedNote(n.id, editTitle.trim());
                                else setTitleOverride(n.id, editTitle.trim());
                              }
                              setEditNoteId(null);
                            }
                            if (e.key === "Escape") setEditNoteId(null);
                          }}
                          onBlur={(event) => {
                            if ((event.relatedTarget as HTMLElement | null)?.closest("[data-note-rename-tools]")?.getAttribute("data-note-rename-tools") === n.id) return;
                            if (editTitle.trim()) {
                              if (n.mine) renameNote(n.id, editTitle.trim());
                              else if (n.shared) renameSharedNote(n.id, editTitle.trim());
                              else setTitleOverride(n.id, editTitle.trim());
                            }
                            setEditNoteId(null);
                          }}
                        />
                        <EditingTools active title={`Rename note: ${n.title}`}>
                          <div data-note-rename-tools={n.id}>
                          <button type="button" className="btn sm" onMouseDown={event => event.preventDefault()} onClick={() => {
                            if (editTitle.trim()) {
                              if (n.mine) renameNote(n.id, editTitle.trim());
                              else if (n.shared) renameSharedNote(n.id, editTitle.trim());
                              else setTitleOverride(n.id, editTitle.trim());
                            }
                            setEditNoteId(null);
                          }}>Save name</button>
                          <button type="button" className="btn ghost sm" onMouseDown={event => event.preventDefault()} onClick={() => setEditNoteId(null)}>Cancel</button>
                          <p className="muted">Enter saves the name. Escape cancels.</p>
                          </div>
                        </EditingTools>
                        </>
                      ) : (
                        <button className="notes-select" onClick={() => setNoteId(n.id)}>
                          <span className="nt">{n.title}</span>
                          {n.shared && (
                            <span className="nd">
                              Shared by facilitator
                              {n.date &&
                                ` · ${new Date(n.date).toLocaleDateString(undefined, {
                                  day: "numeric",
                                  month: "short",
                                  year: "numeric",
                                })}`}
                            </span>
                          )}
                          {!n.shared && n.date && (
                            <span className="nd">
                              Added{" "}
                              {new Date(n.date).toLocaleDateString(undefined, {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                              })}
                            </span>
                          )}
                          {!n.shared && !n.date && <span className="nd">Course material</span>}
                        </button>
                      )}
                      {editNoteId !== n.id && (n.mine || !n.shared || isPrivileged) && (
                        <span className="notes-actions">
                          {(n.mine || (n.shared ? isPrivileged : true)) && (
                            <button
                              className="notes-action"
                              data-app-tooltip="Rename note"
                              onClick={() => {
                                setEditNoteId(n.id);
                                setEditTitle(n.title);
                              }}
                            >
                              <Icon name="design" size={14} />
                            </button>
                          )}
                          {(n.mine || (n.shared && isPrivileged)) && (
                            <button
                              className="notes-action danger"
                              data-app-tooltip="Delete note"
                              onClick={() => {
                                if (n.shared) removeSharedNote(n.id);
                                else removeNote(n.id);
                                if (noteId === n.id) setNoteId(null);
                              }}
                            >
                              ✕
                            </button>
                          )}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
                {active && (
                  <div className="notes-viewer card">
                    <div className="notes-viewer-head">
                      <span className="notes-viewer-title">{active.title}</span>
                      <a
                        className="btn ghost sm"
                        href={active.image}
                        download={noteFileName(active.title, active.image)}
                        data-app-tooltip="Save this note to your device"
                      >
                        <Icon name="download" size={15} />
                        Download
                      </a>
                    </div>
                    <img
                      src={active.image}
                      alt={active.title}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = "none";
                        const next = e.currentTarget.nextElementSibling as HTMLElement | null;
                        if (next) next.style.display = "flex";
                      }}
                    />
                    <div className="notes-missing" style={{ display: "none" }}>
                      <Icon name="document" size={28} />
                      <span>
                        Image not found — place the file at <code>public{active.image}</code>
                      </span>
                    </div>
                    {active.caption && <p className="notes-caption">{active.caption}</p>}
                  </div>
                )}
              </div>
            );
          })()}
        </>
      )}

      {(tab === "exercises" || tab === "questions") && content && (
        <>
          <p className="muted" style={{ marginTop: 14 }}>
            Formative classroom/self-study exercises. Keep your written answers — they form part of
            your workplace evidence.
          </p>
          <div className="callout" style={{ marginTop: 10, marginBottom: 14 }}>
            <span className="ico">
              <Icon name="info" size={19} />
            </span>
            <span>
              <strong>Answer in your own words — one key idea per box.</strong> Each key idea
              earns marks only when
              the learner mentions the concept (either by keyword or a clear synonym) <em>and</em>{" "}
              gives an explanation of at least <strong>{MIN_EXPLANATION_WORDS} words</strong> that is
              semantically correct. A box can earn at most one pair of ticks, placed at the end
              of its text.
            </span>
          </div>
          {builtUnit && isSuperUser && <div className="activity-edit-bar"><button type="button" className="btn ghost sm" disabled={!!activityEditor || !!inlineUnit} onClick={addBuiltActivity}><Icon name="plus" size={14} /> Add activity</button>{!activityEditor && activityEditError && <span role="alert" className="auth-error">{activityEditError}</span>}</div>}
          {activityEditor && builtUnit && isSuperUser && <div className="card activity-editor-card">
            <div className="activity-editor-card-header"><div><span>ACTIVITY BUILDER</span><h3>{activityEditor.index === null ? "Create an activity" : "Edit activity"}</h3></div><span className="activity-editor-draft">Draft</span></div>
            <fieldset disabled={activitySaving} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}><ActivityQuestionEditor key={activityEditor.value.id} value={activityEditor.value} onChange={value => setActivityEditor({ ...activityEditor, value })}/></fieldset>
            <div className="activity-editor-footer">
              <button type="button" className="btn ghost" disabled={activitySaving} onClick={() => { setActivityEditor(null); setActivityEditError(""); }}>Cancel</button>
              <button type="button" className="btn" disabled={activitySaving} onClick={() => void saveActivityEditor()}>{activitySaving ? "Generating model answers…" : "Save activity"}</button>
            </div>
            {activityEditError && <p role="alert" className="auth-error">{activityEditError}</p>}
          </div>}
          {(tab === "questions" ? (content.questionSessions ?? []).map((ex, index) => ({ ex, kind: "questionSessions" as const, index })) : visibleActivities).map(({ex, kind, index}) => {
            const exRes = progress.units[u.us]?.exercises?.[ex.id];
            const hasChecks = !!ex.checks && ex.checks.length > 0;
            const exTotalMarks = ex.checks?.reduce((t, _c, questionIndex) => t + questionMaxMarks(ex, questionIndex), 0) ?? 0;
            const canEditScript = isSuperUser && (!!inlineUnit || ex.id === "rp114051");
            const activityText = (part: string, original: string) =>
              inlineUnit ? original : lessonEdits.activityText?.[`${ex.id}:${part}`] ?? original;
            const saveActivityText = (part: string, original: string, text: string) => {
              if (inlineUnit) setInlineUnit(current => { if (!current) return current; const next = structuredClone(current); const [field, number] = part.split(":"); const activity = next[kind]![index]; if (field === "scenario") activity.scenario![Number(number)] = text; else activity.steps[Number(number)] = text; return next; });
              else editKeyed("activityText", `${ex.id}:${part}`, text === original ? "" : text);
            };
            return (
            <details key={ex.id} className="saqa-details lesson-acc">
              <summary>
                <Icon name="exercise" size={17} />
                <span className="ex-title">{unitText(ex.title, (d, v) => { d[kind]![index].title = v; }, "Activity title")}</span>
                <span className="ex-meta">
                  {hasChecks && (
                    <span className="ex-marks-inline" data-app-tooltip={`${exTotalMarks} marks available in total`}>
                      <span className="ex-full">Marks available: {exTotalMarks}</span>
                      <span className="ex-short">/{exTotalMarks}</span>
                    </span>
                  )}
                  {exRes ? (
                    <span className="ex-status done">
                      <Icon name="checkCircle" size={13} />
                      <span className="ex-full">
                        Submitted — best {exRes.total ? Math.round((exRes.best / exRes.total) * 100) : 0}% · attempt {exRes.attempts} of {EX_MAX_ATTEMPTS}
                      </span>
                      <span className="ex-short">
                        {exRes.total ? Math.round((exRes.best / exRes.total) * 100) : 0}% · {exRes.attempts}/{EX_MAX_ATTEMPTS}
                      </span>
                    </span>
                  ) : (
                    hasChecks && <span className="ex-status todo">Not submitted</span>
                  )}
                  <span className="chev">
                    <Icon name="chevronDown" size={15} />
                  </span>
                </span>
              </summary>
              <div className="saqa-body">
                {builtUnit && isSuperUser && <CourseEditingTools active={!!activityEditor || !!inlineUnit} title={`Activity: ${ex.title}`}><div className="activity-edit-bar"><button type="button" className="activity-remove-icon" aria-label="Remove activity" data-app-tooltip="Remove activity" disabled={!!activityEditor} onClick={() => setTableConfirm({ title: "Remove activity?", message: <>Remove <strong>“{ex.title}”</strong>? This cannot be undone.</>, confirmLabel: "Remove activity", action: () => void removeBuiltActivity(kind, index) })}><Icon name="trash" size={15} /></button></div></CourseEditingTools>}
                <p className="lesson-p" style={{ marginTop: 10 }}>
                  {inlineUnit ? unitText(ex.task, (d, v) => { d[kind]![index].task = v; }, "Activity instructions") : <Gloss text={ex.task} />}
                </p>
                {hasChecks && (
                  <p className="ex-marks-total">
                    <Icon name="clipboard" size={14} />
                    <span>
                      This {tab === "questions" ? "activity" : "exercise"} is out of{" "}
                      <strong>{exTotalMarks} marks</strong> across {ex.checks!.length} question
                      {ex.checks!.length === 1 ? "" : "s"}.
                    </span>
                  </p>
                )}
                {ex.scenario?.map((s, si) => (
                  <EditableActivityText
                    key={si}
                    label={`Scenario paragraph ${si + 1}`}
                    text={activityText(`scenario:${si}`, s)}
                    original={s}
                    editable={canEditScript}
                    inline={!!inlineUnit}
                    onSave={(text) => saveActivityText(`scenario:${si}`, s, text)}
                  >
                    <p className="lesson-p">
                      <LessonBullet text={activityText(`scenario:${si}`, s)} />
                    </p>
                  </EditableActivityText>
                ))}
                <ol className="step-list">
                  {ex.steps.map((s, i) => {
                    const check = ex.checks?.[i];
                    const lb = progress.units[u.us]?.logbook ?? {};
                    return (
                      <li key={i}>
                        <EditableActivityText
                          label={`Scene ${i + 1}`}
                          text={activityText(`step:${i}`, s)}
                          original={s}
                          editable={canEditScript}
                    inline={!!inlineUnit}
                          onSave={(text) => saveActivityText(`step:${i}`, s, text)}
                        >
                          <StepText text={activityText(`step:${i}`, s)} />
                        </EditableActivityText>
                        {check && (<fieldset disabled={markingActivity !== null} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
                          <ExerciseQuestion
                            key={`${u.us}.${ex.id}.${i}.${exReset[ex.id] ?? 0}`}
                            check={check}
                            maxMarks={questionMaxMarks(ex, i)}
                            saved={String(lb[`exq.${ex.id}.${i}`] ?? "")}
                            savedOk={lb[`exq.${ex.id}.${i}.ok`] === true}
                            savedTries={Number(lb[`exq.${ex.id}.${i}.tries`] ?? 0) || 0}
                            canReveal={isSuperUser}
                            unitUs={u.us}
                            onSave={(text, okNow, marks) => setLogbookFields(u.us, {
                              [`exq.${ex.id}.${i}`]: text,
                              [`exq.${ex.id}.${i}.ok`]: okNow,
                              [`exq.${ex.id}.${i}.reviewedText`]: marks === undefined ? "" : text,
                              [`exq.${ex.id}.${i}.marks`]: marks === undefined ? "" : String(marks),
                            })}
                            onTries={(n) => {
                              setLogbookField(u.us, `exq.${ex.id}.${i}.tries`, String(n));
                            }}
                          />
                        </fieldset>)}
                      </li>
                    );
                  })}
                </ol>
                {isSuperUser && ex.idealAnswer && (
                  <div style={{ margin: "14px 0 4px" }}>
                    <button
                      className="btn ghost"
                      onClick={() => setIdealOpen((m) => ({ ...m, [ex.id]: !m[ex.id] }))}
                    >
                      <Icon name={idealOpen[ex.id] ? "eyeOff" : "eye"} size={15} />
                      {idealOpen[ex.id] ? "Hide ideal answers" : "Show ideal answers — super user"}
                    </button>
                    {idealOpen[ex.id] && (
                      <div className="exq-answer" style={{ marginTop: 10 }}>
                        <div className="exq-answer-title">
                          <Icon name="shield" size={14} />
                          Ideal answers — super user only
                        </div>
                        {ex.idealAnswer.map((blk, bi) => (
                          <div className="ma-block" key={bi}>
                            {blk.heading && <div className="ma-heading">{blk.heading}</div>}
                            {blk.paragraphs?.map((p, pi) => (
                              <p key={pi} className="lesson-p">
                                {p}
                              </p>
                            ))}
                            {blk.table && <ModelAnswerTable table={blk.table} />}
                            {blk.bullets && (
                              <ul className="duty-list">
                                {blk.bullets.map((b) => (
                                  <li key={b}>
                                    <span className="ico">
                                      <Icon name="checkCircle" size={16} />
                                    </span>
                                    <span>
                                      <AnswerBullet text={b} />
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {ex.checks && ex.checks.length > 0 && (() => {
                  const checks = ex.checks;
                  const res = progress.units[u.us]?.exercises?.[ex.id];
                  const attempts = res?.attempts ?? 0;
                  const total = checks.reduce((t, _c, questionIndex) => t + questionMaxMarks(ex, questionIndex), 0);
                  return (
                    <div className="exq-submit">
                      {activityMarkError[ex.id] && <p role="alert" className="auth-error">{activityMarkError[ex.id]}</p>}
                      {attempts < EX_MAX_ATTEMPTS && (
                        <button
                          type="button"
                          className="btn"
                          disabled={markingActivity !== null}
                          onClick={() => void submitActivityAnswers(ex)}
                        >
                          <Icon name="clipboard" size={15} />
                          {markingActivity === ex.id ? "Marking answers..." : "Submit answers for marking"}
                        </button>
                      )}
                      {res && attempts < EX_MAX_ATTEMPTS && (
                        <button
                          type="button"
                          className="btn ghost"
                          disabled={markingActivity !== null}
                          onClick={() => {
                            checks.forEach((_, i) => {
                              setLogbookField(u.us, `exq.${ex.id}.${i}`, "");
                              setLogbookField(u.us, `exq.${ex.id}.${i}.ok`, false);
                              setLogbookField(u.us, `exq.${ex.id}.${i}.tries`, "");
                            });
                            setExReset((m) => ({ ...m, [ex.id]: (m[ex.id] ?? 0) + 1 }));
                          }}
                        >
                          <Icon name="play" size={15} />
                          Try again
                        </button>
                      )}
                      {res && (
                        <span className="exq-score">
                          <Icon name="award" size={15} />
                          Last attempt: {res.last}/{res.total} · Best out of {EX_MAX_ATTEMPTS}: {res.best}/
                          {res.total} · Attempt {res.attempts} of {EX_MAX_ATTEMPTS}
                          {attempts >= EX_MAX_ATTEMPTS && " — no attempts remaining"}
                        </span>
                      )}
                      {!res && (
                        <span className="exq-score muted-score">
                          {total} marks available. Best of {EX_MAX_ATTEMPTS}{" "}
                          attempts is recorded on your profile.
                        </span>
                      )}
                    </div>
                  );
                })()}
                {ex.download && (
                  <button
                    className="btn ghost dl-sample"
                    onClick={() => {
                      // \uFEFF BOM so Excel reads the file as UTF-8
                      const blob = new Blob(["\uFEFF" + ex.download!.content], {
                        type: `${ex.download!.mime ?? "text/plain"};charset=utf-8`,
                      });
                      const a = document.createElement("a");
                      a.href = URL.createObjectURL(blob);
                      a.download = ex.download!.filename;
                      a.click();
                      URL.revokeObjectURL(a.href);
                    }}
                  >
                    <Icon name="download" size={15} />
                    {ex.download.label}
                  </button>
                )}
              </div>
            </details>
            );
          })}

        </>
      )}

      {tab === "assignments" && content && (
        <>
          <p className="muted" style={{ marginTop: 14 }}>
            Assessed assignments. Submissions are assessed against the ASD for SAQA ID 48573 and
            filed in your Portfolio of Evidence.
          </p>
          <div className="callout" style={{ marginTop: 10, marginBottom: 14 }}>
            <span className="ico">
              <Icon name="info" size={19} />
            </span>
            <span>
              <strong>Answer in your own words — one key idea per box.</strong> Each key idea
              earns 2 marks only when
              the learner mentions the concept (either by keyword or a clear synonym) <em>and</em>{" "}
              gives an explanation of at least <strong>{MIN_EXPLANATION_WORDS} words</strong> that is
              semantically correct. A box can earn at most one pair of ticks, placed at the end
              of its text.
            </span>
          </div>
          {content.assignments.map((as, ai) => (
            <details key={as.id} className="saqa-details lesson-acc">
              <summary>
                <Icon name="folder" size={17} />
                {unitText(as.title, (d, v) => { d.assignments[ai].title = v; })}
                <span className="chev">
                  <Icon name="chevronDown" size={15} />
                </span>
              </summary>
              <div className="saqa-body">
                <p className="lesson-p" style={{ marginTop: 10 }}>
                  {inlineUnit ? unitText(as.brief, (d, v) => { d.assignments[ai].brief = v; }) : <Gloss text={as.brief} />}
                </p>
                <div className="task-label">Requirements</div>
                <ul className="duty-list">
                  {as.requirements.map((r, ri) => (
                    <li key={r}>
                      <span className="ico">
                        <Icon name="checkCircle" size={16} />
                      </span>
                      <span>
                        {inlineUnit ? unitText(r, (d, v) => { d.assignments[ai].requirements[ri] = v; }) : <Gloss text={r} />}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="task-label">Evidence & submission</div>
                <p className="lesson-p" style={{ marginBottom: 10 }}>
                  {inlineUnit ? unitText(as.evidence, (d, v) => { d.assignments[ai].evidence = v; }) : <Gloss text={as.evidence} />}
                </p>
              </div>
            </details>
          ))}
        </>
      )}

      {tab === "logbook" && (
        <>
          <React.Suspense fallback={<p role="status">Loading logbook PDF tools…</p>}>
            <LogbookPdfPage key={`logbook-pdf-${unitId}`} profile={profile} logbookUnit={unitId} embedded />
          </React.Suspense>
          {content?.logbook && <div className="logbook-legacy-entries">
          <button type="button" className="btn ghost sm" aria-expanded={legacyLogbookOpen}
            aria-controls="legacy-logbook-content" onClick={() => setLegacyLogbookOpen(open => !open)}>
            <Icon name={legacyLogbookOpen ? "chevronUp" : "chevronDown"} size={14} />Previous logbook entries
          </button>
          {legacyLogbookOpen && <div id="legacy-logbook-content">
          {isSuperUser && <LogbookBuilder unit={u} content={content} />}
          {content?.logbook && logbookData && <>
          {isSuperUser && (
            <CourseEditingTools active={editMode} title="Logbook editing">
            <div className="plan-edit-bar">
              <button
                type="button"
                className={`btn ghost sm${editMode ? " active" : ""}`}
                disabled={savingLesson}
                onClick={() => { if (editMode) void saveLessonToCloud(); else { setLessonSaveStatus(""); setEditMode(true); } }}
              >
                <Icon name={editMode ? "checkCircle" : "pencil"} size={14} />
                {savingLesson ? "Saving to cloud..." : editMode ? "Save logbook to cloud" : "Edit logbook"}
              </button>
              {editMode && (
                <button type="button" className="btn ghost sm" disabled={savingLesson} onClick={() => setEditMode(false)}>
                  Done
                </button>
              )}
              {lessonEdits.logbook && (
                <button
                  type="button"
                  className="btn ghost sm"
                  disabled={savingLesson}
                  data-app-tooltip="Discard all inline logbook edits and show the original structure"
                  onClick={() => setTableConfirm({ title: "Reset logbook?", message: "Discard every inline edit to this logbook and restore the original structure?", confirmLabel: "Reset logbook", action: () => editSetLogbook(null) })}
                >
                  <Icon name="refresh" size={14} />
                  Reset to original
                </button>
              )}
              {editMode && (
                <span className="muted plan-edit-hint">
                  Click any heading, row or note to type. Enter saves, Escape cancels. Use the row buttons to add, move or delete rows; click a mark to set its default.
                </span>
              )}
              {lessonSaveStatus === "saved" && <span className="muted">Saved to cloud — everyone now sees this version.</span>}
              {lessonSaveStatus === "error" && <span className="auth-error">{lessonSaveError}</span>}
            </div>
            </CourseEditingTools>
          )}
          <Logbook
            spec={logbookData}
            profile={profile}
            values={progress.units[u.us]?.logbook ?? {}}
            onChange={(key, value) => setLogbookField(u.us, key, value)}
            editable={isSuperUser && editMode}
            onSpecChange={(spec) => editSetLogbook(spec)}
          />
          </>}
          </div>}
          </div>}
        </>
      )}

      {tab === "quiz" && content && builtUnit && isSuperUser && (
        <CourseEditingTools active={!!inlineUnit} title="Whole-unit quiz generation">
        <div className="activity-edit-bar">
          <label className="slide-quiz-count">
            Whole-unit questions
            <Select ariaLabel="Number of whole-unit quiz questions" className="slide-question-select" value={String(unitQuizCount)} disabled={generatingUnitQuiz} options={Array.from({ length: 8 }, (_, i) => i + 3).map(count => ({ value: String(count), label: String(count) }))} onChange={value => setUnitQuizCount(Number(value))} />
          </label>
          <button type="button" className="btn ghost sm" disabled={generatingUnitQuiz} onClick={() => void generateUnitQuiz()}>
            <Icon name="clipboard" size={14} /> {generatingUnitQuiz ? "Generating whole-unit quiz…" : "Generate whole-unit quiz"}
          </button>
          {quizGenerationError && <span role="alert" className="auth-error">{quizGenerationError}</span>}
        </div>
        </CourseEditingTools>
      )}

      {tab === "quiz" && content && content.quizzes && content.quizzes.length > 0 && (() => {
        const active = content.quizzes.find((qz) => qz.id === quizId) ?? null;
        const results = progress.units[u.us]?.quizzes ?? {};
        const attempted = content.quizzes.filter((qz) => results[qz.id]);
        const competent = content.quizzes.filter((qz) => {
          const r = results[qz.id];
          return r && r.best / r.total >= 0.8;
        });
        if (!active)
          return (
            <>
              <h2 className="section-title">
                <span className="ico">
                  <Icon name="clipboard" size={20} />
                </span>
                Knowledge quizzes — choose one to start
              </h2>
              <p className="muted" style={{ marginTop: -6, marginBottom: 16, fontSize: 15.5 }}>
                Your best score for each quiz is saved to your profile. 80%+ is considered
                competent.
              </p>
              {content.quizzes.map((qz) => {
                const res = results[qz.id];
                const pct = res ? Math.round((res.best / res.total) * 100) : null;
                return (
                  <button key={qz.id} className="profile-row" onClick={() => setQuizId(qz.id)}>
                    <span
                      className={`status ${pct !== null && pct >= 80 ? "done" : pct !== null ? "progress" : "none"}`}
                      style={{ display: "inline-flex", color: pct !== null && pct >= 80 ? "var(--green)" : undefined }}
                    >
                      <Icon name={pct !== null && pct >= 80 ? "checkCircle" : "clipboard"} size={22} />
                    </span>
                    <span>
                      <span className="nm" onClick={event => { if (inlineUnit) event.stopPropagation(); }}>
                        {inlineUnit ? unitText(qz.title, (draft, value) => {
                          const quiz = draft.quizzes?.find(item => item.id === qz.id);
                          if (quiz) quiz.title = value || qz.title;
                        }, "Quiz title") : qz.title}
                      </span>
                      <br />
                      <span className="rl">
                        {qz.questions.length} questions
                        {res
                          ? ` · best ${res.best}/${res.total} (${pct}%) · ${res.attempts} attempt${res.attempts === 1 ? "" : "s"}`
                          : " · no saved result linked to this quiz"}
                      </span>
                    </span>
                    <span className="chev" style={{ marginLeft: "auto" }}>
                      <Icon name="chevronRight" size={16} />
                    </span>
                  </button>
                );
              })}
              {attempted.length > 0 && (() => {
                const totalQuestions = content.quizzes.reduce((n, qz) => n + qz.questions.length, 0);
                const bestSum = content.quizzes.reduce((n, qz) => n + (results[qz.id]?.best ?? 0), 0);
                const overallPct = Math.round((bestSum / totalQuestions) * 100);
                const allCompetent = competent.length === content.quizzes.length;
                return (
                  <div className="card attempts-card" style={{ marginTop: 18 }}>
                    <div className="task-label" style={{ marginTop: 0 }}>
                      Overall — across all {content.quizzes.length} quizzes
                    </div>
                    <div className="attempt-row">
                      <span className="col-left">
                        <Icon
                          name={allCompetent ? "checkCircle" : "clipboard"}
                          size={17}
                          color={allCompetent ? "var(--green)" : "var(--ink-3)"}
                        />
                        <span className="sc">
                          {bestSum} / {totalQuestions} questions
                        </span>
                        <span className={`chip ${overallPct >= 80 ? "done" : "none"}`}>
                          {overallPct}%
                        </span>
                        <span className={`chip ${allCompetent ? "done" : "progress"}`}>
                          {competent.length} of {content.quizzes.length} quizzes competent
                        </span>
                      </span>
                      <span className="dt">
                        {attempted.length} of {content.quizzes.length} attempted
                      </span>
                    </div>
                  </div>
                );
              })()}
            </>
          );
        const qNo = content.quizzes.indexOf(active) + 1;
        return (
          <>
            <button className="btn ghost" style={{ marginTop: 14 }} onClick={() => setQuizId(null)}>
              <Icon name="arrowLeft" size={15} />
              All quizzes
            </button>
            <h2 className="section-title">
              <span className="ico">
                <Icon name="clipboard" size={20} />
              </span>
              Question {qNo} — {inlineUnit ? unitText(active.title, (draft, value) => {
                const quiz = draft.quizzes?.find(item => item.id === active.id);
                if (quiz) quiz.title = value || active.title;
              }, "Quiz title") : active.title}
            </h2>
            <div className="exam-instruction">
              <p>
                Various options are provided as possible answers to the following questions.
                Choose the answer and select only the letter (A–D) next to the question numbers
                (1 to {active.questions.length}). Only ONE answer per question is allowed.
              </p>
            </div>
            <Quiz
              key={active.id}
              questions={active.questions}
              draftKey={isPrivileged ? undefined : `itss.quizdraft.${profile.id}.${courseScopedUnit(u.us)}.${active.id}`}
              onEdit={inlineUnit ? questions => setInlineUnit(current => current ? { ...current, quizzes: current.quizzes?.map(q => q.id === active.id ? { ...q, questions } : q) } : current) : undefined}
              previous={results[active.id]}
              onSubmit={(score, total, attempt) => saveQuizResult(u.us, score, total, active.id, attempt)}
              showAnswers={isPrivileged}
            />
          </>
        );
      })()}

      {tab === "quiz" && content && !content.quizzes?.length && content.quiz.length > 0 && (
        <>
          <h2 className="section-title">
            <span className="ico">
              <Icon name="clipboard" size={20} />
            </span>
            Question 1 — Knowledge check
          </h2>
          <div className="exam-instruction">
            <p>
              Various options are provided as possible answers to the following questions.
              Choose the answer and select only the letter (A–D) next to the question numbers
              (1 to {content.quiz.length}). Only ONE answer per question is allowed.
            </p>
          </div>
          <Quiz
            key={`${courseScopedUnit(u.us)}-knowledge-check`}
            questions={content.quiz}
            draftKey={isPrivileged ? undefined : `itss.quizdraft.${profile.id}.${courseScopedUnit(u.us)}.knowledge-check`}
            onEdit={inlineUnit ? quiz => setInlineUnit(current => current ? { ...current, quiz } : current) : undefined}
            previous={quizResult}
            onSubmit={(score, total, attempt) => saveQuizResult(u.us, score, total, undefined, attempt)}
            showAnswers={isPrivileged}
          />
        </>
      )}

      {tab === "quiz" && !content?.quizzes?.length && !content?.quiz?.length && (
        <section className="unit-assessment-empty">
          <div className="unit-assessment-empty-tile">
            <img src="/images/checklist/quiz.svg" alt="" width="84" height="84" />
            <div className="unit-assessment-empty-copy"><h2>No unit quiz yet</h2><p>{isSuperUser && builtUnit ? "Choose the number of questions above, then generate a quiz from the lesson content." : "A unit quiz has not been added yet."}</p></div>
            {isSuperUser && builtUnit && <button type="button" className="btn ghost sm" disabled={generatingUnitQuiz} onClick={() => void generateUnitQuiz()}><Icon name="plus" size={14} />{generatingUnitQuiz ? "Generating?" : "Generate quiz"}</button>}
          </div>
        </section>
      )}
      {tab === "selfassessment" && !content?.selfAssessment && (
        <section className="unit-assessment-empty">
          <div className="unit-assessment-empty-tile">
            <img src="/images/checklist/self-assessment.svg" alt="" width="84" height="84" />
            <div className="unit-assessment-empty-copy"><h2>No self assessment yet</h2><p>{isSuperUser ? "Add the self assessment for this unit in Unit Builder." : "A self assessment has not been added yet."}</p></div>
            {isSuperUser && <button type="button" className="btn ghost sm" onClick={() => setUnitBuilderOpen(true)}><Icon name="plus" size={14} />Add self assessment</button>}
          </div>
        </section>
      )}

      {tab === "selfassessment" && content?.selfAssessment && (() => {
        const sa = unitId === "114076" ? fiveResearchSelfAssessment(content.selfAssessment) : content.selfAssessment;
        const values = progress.units[u.us]?.logbook ?? {};
        const total = sa.items.length;
        const ticked = sa.items.reduce((n, _, i) => n + (values[`selfassess-${i}`] === true ? 1 : 0), 0);
        const savedAtRaw = values["selfassess.savedAt"];
        const savedAt = typeof savedAtRaw === "string" ? savedAtRaw : null;
        // Saving records progress without freezing the checklist. Learners can
        // return later and tick outcomes as their competence develops.
        const locked = false;
        const justSaved = saJustSaved === u.us;
        const confirmSave = () => {
          if (locked) return;
          setSaConfirm("save");
        };
        const doSave = () => {
          setSaConfirm(null);
          if (locked) return;
          setLogbookField(u.us, "selfassess.savedAt", new Date().toISOString());
          setSaJustSaved(u.us);
          window.setTimeout(() => {
            setSaJustSaved((cur) => (cur === u.us ? null : cur));
          }, 2500);
        };
        const superUserReset = () => setSaConfirm("unlock");
        const doUnlock = () => {
          setSaConfirm(null);
          setLogbookField(u.us, "selfassess.savedAt", "");
        };
        return (
          <>
            <h2 className="section-title">
              <span className="ico">
                <Icon name="checkCircle" size={20} />
              </span>
              Self assessment
            </h2>
            {builtUnit && isSuperUser && !inlineUnit && <div className="activity-edit-bar">
              <button type="button" className="btn ghost sm" disabled={!!selfAssessmentDraft || !!inlineUnit} onClick={() => { setInlineUnit(structuredClone(content)); setEditMode(true); }}>Edit self assessment inline</button>
            </div>}
            {builtUnit && isSuperUser && selfAssessmentDraft && <div className="card self-assessment-editor">
              <h3>Edit self assessment</h3>
              <fieldset disabled={selfAssessmentSaving} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
                <UnitContentEditor name="Introduction" value={selfAssessmentDraft.intro} onChange={value => setSelfAssessmentDraft({ ...selfAssessmentDraft, intro: value as string[] })} />
                <UnitContentEditor name="Checklist items" value={selfAssessmentDraft.items} onChange={value => setSelfAssessmentDraft({ ...selfAssessmentDraft, items: unitId === "114076" ? (value as string[]).slice(0, 5) : value as string[] })} />
                <UnitContentEditor name="Closing instructions" value={selfAssessmentDraft.outro ?? []} onChange={value => setSelfAssessmentDraft({ ...selfAssessmentDraft, outro: value as string[] })} />
              </fieldset>
                <EditingTools active title="Self assessment editing">
                {selfAssessmentError && <p className="auth-error" role="alert">{selfAssessmentError}</p>}
                <div className="unit-editor-actions">
                  <button type="button" className="btn" disabled={selfAssessmentSaving} onClick={() => void saveSelfAssessment()}>{selfAssessmentSaving ? "Saving..." : "Save changes"}</button>
                  <button type="button" className="btn ghost" disabled={selfAssessmentSaving} onClick={() => { setSelfAssessmentDraft(undefined); setSelfAssessmentError(""); }}>Cancel</button>
                </div>
                </EditingTools>
            </div>}
            {sa.intro.map((p, pi) => (
              <p key={p} className="lesson-p" style={{ maxWidth: 720 }}>
                {inlineUnit ? unitText(p, (d, v) => { d.selfAssessment!.intro[pi] = v; }) : <Gloss text={p} />}
              </p>
            ))}
            {locked && (
              <div className="callout self-assess-locked" style={{ maxWidth: 720 }}>
                <span className="ico">
                  <Icon name="lock" size={18} />
                </span>
                <span>
                  <strong>This self assessment is locked.</strong> You saved it on{" "}
                  {new Date(savedAt!).toLocaleString(undefined, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}{" "}
                  — <strong>{ticked} of {total} items ticked</strong>. Your answers can no longer
                  be changed.
                </span>
              </div>
            )}
            <div className={`self-assess-list${locked ? " locked" : ""}`}>
              {sa.items.map((item, i) => {
                const key = `selfassess-${i}`;
                const isTicked = values[key] === true;
                return (
                  <div className="self-assess-row" key={key}>
                    <label
                      className={`self-assess-item${isTicked ? " ticked" : ""}${locked ? " locked" : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={isTicked}
                        disabled={locked}
                        onChange={(e) => {
                          if (locked) return;
                          setLogbookField(u.us, key, e.target.checked);
                        }}
                      />
                      <span>
                        {inlineUnit ? unitText(item, (d, v) => { d.selfAssessment!.items[i] = v; }) : <Gloss text={item} />}
                      </span>
                    </label>
                    {isSuperUser && inlineUnit && <button
                      type="button"
                      className="activity-remove-icon self-assess-remove"
                      aria-label={`Delete self assessment option ${i + 1}`}
                      data-app-tooltip="Delete self assessment option"
                      onClick={() => setInlineUnit(current => {
                        if (!current?.selfAssessment) return current;
                        const next = structuredClone(current);
                        next.selfAssessment!.items.splice(i, 1);
                        return next;
                      })}
                    ><Icon name="trash" size={15} /></button>}
                  </div>
                );
              })}
            </div>
            <div className="self-assess-save">
              {locked ? (
                <button className="btn" disabled data-app-tooltip="This self assessment has been saved and is locked">
                  <Icon name="lock" size={15} />
                  Saved and locked
                </button>
              ) : (
                <button className="btn solid" onClick={confirmSave}>
                  <Icon name="checkCircle" size={15} />
                  Save self assessment
                </button>
              )}
              <span className="self-assess-status">
                {justSaved ? (
                  <span className="ok">
                    <Icon name="checkCircle" size={14} />
                    Saved — {ticked} of {total} ticked
                  </span>
                ) : savedAt ? (
                  <span className="muted">
                    Last saved{" "}
                    {new Date(savedAt).toLocaleString(undefined, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                    {" · "}
                    {ticked} of {total} ticked · you can continue editing
                  </span>
                ) : (
                  <span className="muted">
                    Not saved yet — {ticked} of {total} ticked.
                  </span>
                )}
              </span>
              {locked && isSuperUser && (
                <button
                  className="btn ghost sm"
                  onClick={superUserReset}
                  data-app-tooltip="Super user only — unlocks this learner's self assessment for editing"
                >
                  <Icon name="design" size={14} />
                  Unlock — super user
                </button>
              )}
            </div>
            {sa.outro.map((p, pi) => (
              <p key={p} className="lesson-p muted" style={{ maxWidth: 720 }}>
                {inlineUnit ? unitText(p, (d, v) => { d.selfAssessment!.outro[pi] = v; }) : <Gloss text={p} />}
              </p>
            ))}
            {saConfirm === "save" && (
              <ConfirmModal
                title="Save self assessment"
                message={
                  <>
                    <p style={{ margin: "0 0 8px" }}>
                      <strong>{ticked} of {total}</strong> items ticked.
                    </p>
                    <p style={{ margin: 0 }}>
                      You can return later and update these answers.
                    </p>
                  </>
                }
                confirmLabel="Save and lock"
                onConfirm={doSave}
                onCancel={() => setSaConfirm(null)}
              />
            )}
            {saConfirm === "unlock" && (
              <ConfirmModal
                title="Unlock self assessment"
                message="Super user override: unlock this learner's self assessment so it can be edited again?"
                confirmLabel="Unlock"
                danger
                onConfirm={doUnlock}
                onCancel={() => setSaConfirm(null)}
              />
            )}
          </>
        );
      })()}

      {content?.customTabs?.filter(item => item.id === tab).map(item => <section className="card" key={item.id}><h2>{unitText(item.title, (d, v) => { d.customTabs!.find(t => t.id === item.id)!.title = v; })}</h2><div style={{ whiteSpace: "pre-wrap" }}>{unitText(item.text, (d, v) => { d.customTabs!.find(t => t.id === item.id)!.text = v; })}</div></section>)}
      {tabLayout.custom.map(item => {
        const assessmentTab = isCustomAssessmentTab(tabLabels[item.id] || item.title, !!content.editableDocuments?.find(document => document.id === item.id)?.workbook);
        return <section className={assessmentTab ? "unit-custom-assessment-tab" : "card"} key={item.id} hidden={item.id !== tab} style={item.id !== tab ? { display: "none" } : undefined}>
        {!assessmentTab && <h2>{tabLabels[item.id] || item.title}</h2>}
        {isSuperUser && <CustomTabPdfUpload unit={u} tabId={item.id} title={tabLabels[item.id] || item.title} content={content} actionsTarget={assessmentActionsTarget} active={tab === item.id} />}
        {!!item.text.trim() && <InlineText as="div" className="unit-custom-tab-content" value={item.text} multiline
          editable={isAdminRole(profile.role) && !phone}
          onSave={text => {
            if (!isAdminRole(profile.role)) return;
            updateTabLayout(fresh => ({ ...fresh, custom: fresh.custom.map(entry => entry.id === item.id ? { ...entry, text } : entry) }));
          }} />}
        {content.editableDocuments?.filter(document => document.id === item.id).map(document => document.workbook ? <TemplateLearnerWorkbook key={document.id}
          workbook={document.workbook} unit={u} profile={profile} memoItems={workbookMemo.items} summative={/\bsummative\b/i.test(item.title)}
          values={Object.fromEntries(Object.entries(progress.units[u.us]?.logbook ?? {}).filter(([key]) => key.startsWith(`editable-document.${document.id}.`)).map(([key, value]) => [key.slice(`editable-document.${document.id}.`.length), value]))}
          onChange={(key, value) => setLogbookField(u.us, `editable-document.${document.id}.${key}`, value)}
          onSave={() => flushProgress(profile.id)} /> : <PracticalTask key={document.id}
          document={document.document} unitId={u.us} storagePrefix={`editable-document.${document.id}.`} profile={profile}
          values={progress.units[u.us]?.logbook ?? {}} onChange={(key, value) => setLogbookField(u.us, key, value)}
          onSave={() => flushProgress(profile.id)} />)}
      </section>})}
      {tab === "practical" && practicalTask && <PracticalTask document={practicalTask} unitId={u.us} profile={profile} values={progress.units[u.us]?.logbook ?? {}} onChange={(key, value) => setLogbookField(u.us, key, value)} onSave={() => flushProgress(profile.id)} />}
      <DocumentActionsTargetContext.Provider value={tab === "workbook" ? assessmentActionsTarget : null}>
      {tab === "workbook" && originalAssessment8968 && <Assessment8968 key={`${COURSE_META.saqaId}-${unitId}`} profile={profile} values={progress.units[u.us]?.logbook ?? {}} onChange={(key, value) => setLogbookField(u.us, key, value)} onSave={() => flushProgress(profile.id)} />}
      {workbookEnabled && tab === "workbook" && unitId === "114074" && !workbookDocument && <Workbook114074 profile={profile} memoItems={effectiveWorkbookMemo.items} values={progress.units[u.us]?.logbook ?? {}} onChange={(key, value) => setLogbookField(u.us, key, value)} onSave={() => flushProgress(profile.id)} />}
      {workbookEnabled && tab === "workbook" && unitId === "10135" && !workbookDocument && <TemplateLearnerWorkbook workbook={WORKBOOK_10135} unit={u} profile={profile} memoItems={WORKBOOK_MEMO_10135.items} values={progress.units[u.us]?.logbook ?? {}} onChange={(key, value) => setLogbookField(u.us, key, value)} onSave={() => flushProgress(profile.id)} />}
      {workbookEnabled && tab === "workbook" && unitId === "114055" && !workbookDocument && <TemplateLearnerWorkbook workbook={WORKBOOK_114055} unit={u} profile={profile} memoItems={WORKBOOK_MEMO_114055.items} values={progress.units[u.us]?.logbook ?? {}} onChange={(key, value) => setLogbookField(u.us, key, value)} onSave={() => flushProgress(profile.id)} />}
      {workbookEnabled && tab === "workbook" && unitId === "114050" && !workbookDocument && <TemplateLearnerWorkbook workbook={WORKBOOK_114050} unit={u} profile={profile} memoItems={WORKBOOK_MEMO_114050.items} values={progress.units[u.us]?.logbook ?? {}} onChange={(key, value) => setLogbookField(u.us, key, value)} onSave={() => flushProgress(profile.id)} />}
      {workbookEnabled && tab === "workbook" && unitId === "114051" && !workbookDocument && <TemplateLearnerWorkbook workbook={WORKBOOK_114051} unit={u} profile={profile} memoItems={WORKBOOK_MEMO_114051.items} values={progress.units[u.us]?.logbook ?? {}} onChange={(key, value) => setLogbookField(u.us, key, value)} onSave={() => flushProgress(profile.id)} />}
      {workbookEnabled && tab === "workbook" && unitId === "114059" && !workbookDocument && <TemplateLearnerWorkbook workbook={WORKBOOK_114059} unit={u} profile={profile} memoItems={WORKBOOK_MEMO_114059.items} values={progress.units[u.us]?.logbook ?? {}} onChange={(key, value) => setLogbookField(u.us, key, value)} onSave={() => flushProgress(profile.id)} />}
      {workbookEnabled && tab === "workbook" && unitId === "114183" && !workbookDocument && <TemplateLearnerWorkbook workbook={WORKBOOK_114183} unit={u} profile={profile} memoItems={WORKBOOK_MEMO_114183.items} values={progress.units[u.us]?.logbook ?? {}} onChange={(key, value) => setLogbookField(u.us, key, value)} onSave={() => flushProgress(profile.id)} />}
      {workbookEnabled && tab === "workbook" && unitId === "114058" && !workbookDocument && <TemplateLearnerWorkbook workbook={WORKBOOK_114058} unit={u} profile={profile} memoItems={WORKBOOK_MEMO_114058.items} values={progress.units[u.us]?.logbook ?? {}} onChange={(key, value) => setLogbookField(u.us, key, value)} onSave={() => flushProgress(profile.id)} />}
      {workbookEnabled && tab === "workbook" && !originalAssessment8968 && workbookDocument?.workbookTemplateBuilt && content?.workbook && <TemplateLearnerWorkbook workbook={content.workbook} unit={u} profile={profile} memoItems={workbookMemo.items} values={progress.units[u.us]?.logbook ?? {}} onChange={(key, value) => setLogbookField(u.us, key, value)} onSave={() => flushProgress(profile.id)} />}
      {workbookEnabled && tab === "workbook" && !originalAssessment8968 && workbookDocument && !workbookDocument.workbookTemplateBuilt && <PracticalTask document={workbookDocument} unitId={u.us} profile={profile} presentation="workbook" memoItems={effectiveWorkbookMemo.items} storagePrefix="learner-workbook." values={progress.units[u.us]?.logbook ?? {}} onChange={(key, value) => setLogbookField(u.us, key, value)} onSave={() => flushProgress(profile.id)} />}
      {workbookEnabled && tab === "workbook" && !content?.learnerWorkbook && unitId === "114046" && <LearnerWorkbook profile={profile} memoItems={workbookMemo.items} values={progress.units[u.us]?.logbook ?? {}} onChange={(key, value) => setLogbookField(u.us, key, value)} onSave={() => flushProgress(profile.id)} />}
      {workbookEnabled && tab === "workbook" && !originalAssessment8968 && !workbookDocument && unitId !== "114046" && unitId !== "114074" && unitId !== "114076" && unitId !== "8252" && content?.workbook && <GeneratedWorkbook workbook={content.workbook} unit={u} profile={profile} memoItems={workbookMemo.items} values={progress.units[u.us]?.logbook ?? {}} onChange={(key, value) => setLogbookField(u.us, key, value)} onSave={() => flushProgress(profile.id)} />}
      {workbookEnabled && tab === "workbook" && unitId === "114076" && !workbookDocument && <TemplateLearnerWorkbook source114076 workbook={WORKBOOK_114076} unit={u} profile={profile} memoItems={WORKBOOK_MEMO_114076.items} values={progress.units[u.us]?.logbook ?? {}} onChange={(key, value) => setLogbookField(u.us, key, value)} onSave={() => flushProgress(profile.id)} />}
      {workbookEnabled && tab === "workbook" && unitId === "8252" && !workbookDocument && <Workbook8252 profile={profile} memoItems={effectiveWorkbookMemo.items} values={progress.units[u.us]?.logbook ?? {}} onChange={(key, value) => setLogbookField(u.us, key, value)} onSave={() => flushProgress(profile.id)} />}
      </DocumentActionsTargetContext.Provider>
      {tab === "memo" && isPrivileged && <WorkbookMemo learnerGuide={content.learnerGuide} profile={profile} unitId={unitId} blueprint={memoBlueprint} memo={unitId === "10135" ? (workbookMemo.items.length ? workbookMemo : WORKBOOK_MEMO_10135) : unitId === "114076" ? workbookMemo : effectiveWorkbookMemo} onChange={next=>setWorkbookMemo(()=>next)} />}
      {tab === "guide" && !content?.learnerGuide && unitId === "114074" && <LearnerGuide114074 values={progress.units[u.us]?.logbook ?? {}} onChange={(key, value) => setLogbookField(u.us, key, value)} onSave={() => flushProgress(profile.id)} />}
      {tab === "guide" && content?.learnerGuide && <DocumentActionsTargetContext.Provider value={assessmentActionsTarget}><PracticalTask document={content.learnerGuide} unitId={u.us} profile={profile} storagePrefix="learner-guide." values={progress.units[u.us]?.logbook ?? {}} onChange={(key, value) => setLogbookField(u.us, key, value)} onSave={() => flushProgress(profile.id)} /></DocumentActionsTargetContext.Provider>}
      {tab === "guide" && !content?.learnerGuide && unitId === "114076" && <LearnerGuide114076 values={progress.units[u.us]?.logbook ?? {}} onChange={(key, value) => setLogbookField(u.us, key, value)} onSave={() => flushProgress(profile.id)} />}
      {tab === "guide" && !content?.learnerGuide && unitId === "114046" && <LearnerGuide114046 values={progress.units[u.us]?.logbook ?? {}} onChange={(key, value) => setLogbookField(u.us, key, value)} onSave={() => flushProgress(profile.id)} />}
      {content?.editableDocuments?.filter(item => `pdf-${item.id}` === tab).map(item => <PracticalTask key={item.id} document={item.document} unitId={u.us} presentation={/workbook/i.test(item.title) ? "workbook" : undefined} storagePrefix={`editable-document.${item.id}.`} profile={profile} values={progress.units[u.us]?.logbook ?? {}} onChange={(key,value)=>setLogbookField(u.us,key,value)} onSave={() => flushProgress(profile.id)} />)}
      {tab === "evaluation" && content?.evaluation && <section className="unit-evaluation"><h2>Lesson evaluation</h2><p>{unitText(content.evaluation.intro, (d, v) => { d.evaluation!.intro = v; })}</p>{content.evaluation.questions.map((question, i) => <label className="field" key={`${builtUnit?.revision}:${i}`}>{unitText(question, (d, v) => { d.evaluation!.questions[i] = v; })}<textarea rows={3} defaultValue={String(progress.units[u.us]?.logbook?.[`unit-evaluation.${builtUnit?.revision}.${i}`] ?? "")} onBlur={e => setLogbookField(u.us, `unit-evaluation.${builtUnit?.revision}.${i}`, e.target.value)} /></label>)}<p className="muted">Your responses save when you leave each field.</p></section>}
      {tab === "evaluation" && !content?.evaluation && (
        <section className="lesson-evaluation-panel">
          <div className="lesson-evaluation-tile">
            <img src="/images/learning-activities/questions.svg" alt="" width="84" height="84" />
            <div className="lesson-evaluation-copy">
              <h2>Lesson evaluation</h2>
              <p>Share honest feedback about this lesson to help improve the training.</p>
              {sharedSettings.evaluationUrl ? <a className="btn ghost sm" href={sharedSettings.evaluationUrl} target="_blank" rel="noopener noreferrer"><Icon name="externalLink" size={14} />Open evaluation form</a> : <p className="lesson-evaluation-status">{isSuperUser ? "Add the evaluation form link below." : "The evaluation link is not available yet. Please check back after the session."}</p>}
            </div>
          </div>
          {isSuperUser && (
            <div className="lesson-evaluation-editor">
              <div className="field">
                <label htmlFor="eval-url">Evaluation form link</label>
                <input id="eval-url" type="url" placeholder="https://?" value={evalDraft ?? sharedSettings.evaluationUrl} onChange={(e) => setEvalDraft(e.target.value)} />
              </div>
              <button className="btn ghost sm" onClick={() => {
                updateSharedSettings({ evaluationUrl: (evalDraft ?? sharedSettings.evaluationUrl).trim() });
                setEvalDraft(null);
              }}><Icon name="checkCircle" size={14} />Save link</button>
              <p>The link is shared with every account and is available from any unit standard.</p>
            </div>
          )}
        </section>
      )}

      {tab === "material" && builtUnit && <BuiltUnitDownloads us={unitId} staff={isPrivileged} onSaveChanges={() => saveLessonToCloud(true)} savingChanges={savingLesson} />}
      {tab === "material" && !builtUnit && <PresentationPanel unitCode={unitId} title={activeDeck?.name}
        actions={isPrivileged && <button type="button" className="presentation-upload-button" disabled={planUploadPct !== null || deckReplacePct !== null} onClick={() => activeDeck?.builtinUrl ? deckReplaceRef.current?.click() : planFileRef.current?.click()}>
          <Icon name="upload" size={16} />{activeDeck ? "Replace presentation" : "Upload presentation (.pdf)"}
        </button>}
        toolbar={<>
          {decks.length > 1 && <Select ariaLabel="Choose presentation" value={activeDeck?.id ?? ""} options={decks.map(deck => ({ value: deck.id, label: deck.name }))} onChange={setDeckId} />}
          {canDownloadShared && activeDeck?.doc && <button type="button" className="btn ghost sm" onClick={() => void downloadDoc(activeDeck.doc!).catch(() => setPlanError("The presentation could not be downloaded. Please retry."))}><Icon name="download" size={15} />Download PDF</button>}
          {canDownloadShared && activeDeck?.url && <a className="btn ghost sm" href={activeDeck.url} download><Icon name="download" size={15} />Download PDF</a>}
          {isPrivileged && activeDeck?.builtinUrl && <a className="btn ghost sm" href={activeDeck.builtinUrl.replace(/\.pdf$/i, ".pptx")} download><Icon name="download" size={15} />PowerPoint source</a>}
        </>}>
        <input ref={planFileRef} type="file" accept=".pdf,application/pdf" hidden onChange={onPickPlanFile} />
        <input ref={deckReplaceRef} type="file" accept=".pdf,application/pdf" hidden onChange={onPickDeckReplacement} />
        {(planUploadPct !== null || deckReplacePct !== null) && <div className="upload-progress plan-upload-progress" role="progressbar" aria-label="Presentation upload" aria-valuemin={0} aria-valuemax={100} aria-valuenow={planUploadPct ?? deckReplacePct ?? 0}>
          <div className="track"><div className="fill" style={{ width: `${planUploadPct ?? deckReplacePct ?? 0}%` }} /></div><span className="pct">Uploading {planUploadPct ?? deckReplacePct ?? 0}%</span>
        </div>}
        {planError && <p role="alert" className="auth-error">{planError}</p>}
        {deckReplaceError && <p role="alert" className="auth-error">{deckReplaceError}</p>}
        {activeDeck ? (deckUrl ? <SlideViewer key={activeDeck.id} src={deckUrl} allowDownload={canDownloadShared} /> : deckError ? <p role="alert">{deckError}</p> : <p role="status">Loading presentation...</p>) : <PresentationEmptyState staff={isPrivileged} />}
      </PresentationPanel>}

      {tab === "plan" && content?.lessonPlan && planData && (
        <>
          <div className="lesson-plan-actions">
          {isSuperUser && (
            <CourseEditingTools active={editMode} title="Lesson plan editing">
            <div className="plan-edit-bar">
              <button
                type="button"
                className={`btn ghost sm${editMode ? " active" : ""}`}
                disabled={savingLesson}
                onClick={() => { if (editMode) void saveLessonToCloud(); else { setLessonSaveStatus(""); setEditMode(true); } }}
              >
                <Icon name={editMode ? "checkCircle" : "pencil"} size={14} />
                {savingLesson ? "Saving to cloud..." : editMode ? "Save table to cloud" : "Edit table"}
              </button>
              {editMode && (
                <button type="button" className="btn ghost sm" disabled={savingLesson} onClick={() => setEditMode(false)}>
                  Done
                </button>
              )}
              {lessonEdits.lessonPlan && (
                <button
                  type="button"
                  className="btn ghost sm"
                  disabled={savingLesson}
                  data-app-tooltip="Discard all inline table edits and show the original plan"
                  onClick={() => setTableConfirm({ title: "Reset lesson plan?", message: "Discard every inline edit to this lesson plan table and restore the original?", confirmLabel: "Reset lesson plan", action: () => editSetLessonPlan(null) })}
                >
                  <Icon name="refresh" size={14} />
                  Reset to original
                </button>
              )}
              {editMode && (
                <span className="muted plan-edit-hint">
                  Click any cell to type. Enter saves a cell, Escape cancels. Use “Add day here” between activities to start a new day with Day 1’s introduction and closing activities, then adjust its day start time.
                </span>
              )}
              {lessonSaveStatus === "saved" && <span className="muted">Saved to cloud — everyone now sees this version.</span>}
              {lessonSaveStatus === "error" && <span className="auth-error">{lessonSaveError}</span>}
            </div>
            </CourseEditingTools>
          )}
          {isSuperUser && <LessonPlanBuilder unit={u} content={content} />}
          </div>
          <div className={`card plan-card${isSuperUser && editMode ? " plan-editing" : ""}`}>
            {(() => {
              const pe = isSuperUser && editMode;
              return (
                <>
                  {(planData.details?.length || pe) && (
                    <div className="plan-meta">
                      {(planData.details ?? []).map((d, di) => (
                        <div className="plan-meta-item" key={di}>
                          <Icon name={d.icon} size={17} />
                          <div>
                            <PlanText as="div" className="k" value={d.label} editable={pe} placeholder="Label" onSave={(t) => updatePlan((x) => { x.details![di].label = t; })} />
                            <PlanText as="div" className="v" value={d.value} editable={pe} placeholder="Value" onSave={(t) => updatePlan((x) => { x.details![di].value = t; })} />
                          </div>
                          {pe && <EditingTools active title={`Plan detail ${di + 1}: ${d.label}`}><PlanIconBtn title="Remove detail" icon="close" danger onClick={() => updatePlan((x) => { x.details!.splice(di, 1); })} /></EditingTools>}
                        </div>
                      ))}
                      {pe && (
                        <EditingTools active title="Lesson plan details">
                        <button type="button" className="btn ghost sm plan-add" onClick={() => updatePlan((x) => { (x.details ??= []).push({ icon: "info", label: "Detail", value: "Value" }); })}>
                          <Icon name="plus" size={13} /> Add detail
                        </button>
                        </EditingTools>
                      )}
                    </div>
                  )}
                  {pe && (
                    <EditingTools active title="Lesson plan timing">
                    <div className="plan-start" style={{ flexWrap: "wrap" }}>
                      <Icon name="clock" size={15} />
                      <span>Session starts at</span>
                      <PlanText value={planData.startTime ?? "09:00"} editable placeholder="09:00" onSave={(t) => updatePlan((x) => { x.startTime = /^\d{1,2}:\d{2}$/.test(t) ? t : x.startTime; })} />
                      <span className="muted">(HH:MM — drives the clock column)</span>
                    </div>
                    </EditingTools>
                  )}
                  <ul className="duty-list plan-prep">
                    {planData.prep.map((p, pi) => (
                      <li key={pi}>
                        <span className="ico">
                          <Icon name="checkCircle" size={16} />
                        </span>
                        <PlanText value={p} editable={pe} multiline placeholder="Preparation note" onSave={(t) => updatePlan((x) => { x.prep[pi] = t; })} />
                        {pe && <EditingTools active title={`Preparation note ${pi + 1}`}><PlanIconBtn title="Remove preparation note" icon="close" danger onClick={() => updatePlan((x) => { x.prep.splice(pi, 1); })} /></EditingTools>}
                      </li>
                    ))}
                    {pe && (
                      <li>
                        <EditingTools active title="Lesson plan preparation">
                        <button type="button" className="btn ghost sm plan-add" onClick={() => updatePlan((x) => { x.prep.push("New preparation note"); })}>
                          <Icon name="plus" size={13} /> Add preparation note
                        </button>
                        </EditingTools>
                      </li>
                    )}
                  </ul>
                </>
              );
            })()}
            <table className="data plan-table">
              <thead>
                <tr>
                  <th className="plan-time"><span className="th-ico"><Icon name="clock" size={14} /></span>Time</th>
                  <th><span className="th-ico"><Icon name="clipboard" size={14} /></span>Activity</th>
                  <th className="plan-res"><span className="th-ico"><Icon name="folder" size={14} /></span>Resources</th>
                  {isSuperUser && editMode && <th className="plan-ctls-h" aria-label="Row actions" />}
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const lp = planData;
                  const pe = isSuperUser && editMode;
                  const cols = pe ? 4 : 3;
                  const [sh, sm] = (lp.startTime ?? "09:00").split(":").map(Number);
                  let clock = sh * 60 + sm;
                  let day = 1;
                  const fmt = (t: number) =>
                    `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
                  const rowCtls = (si: number, ri: number, r: LessonPlanRow) => pe ? (
                    <td className="plan-ctls">
                      <EditingTools active title={`Section ${si + 1}, row ${ri + 1}: ${r.title}`}>
                      <PlanIconBtn title="Move row up" icon="chevronUp" onClick={() => updatePlan((x) => { const rows = x.sections[si].rows; if (ri > 0) [rows[ri - 1], rows[ri]] = [rows[ri], rows[ri - 1]]; })} />
                      <PlanIconBtn title="Move row down" icon="chevronDown" onClick={() => updatePlan((x) => { const rows = x.sections[si].rows; if (ri < rows.length - 1) [rows[ri + 1], rows[ri]] = [rows[ri], rows[ri + 1]]; })} />
                      <PlanIconBtn title="Insert row below" icon="plus" onClick={() => updatePlan((x) => { x.sections[si].rows.splice(ri + 1, 0, newPlanRow()); })} />
                      <PlanIconBtn title={r.break ? "Change to a normal activity row" : "Change to a break row"} icon="halfCircle" onClick={() => updatePlan((x) => { const row = x.sections[si].rows[ri]; row.break = !row.break; if (row.break) { delete row.text; delete row.bullets; delete row.resources; } })} />
                      <PlanIconBtn title="Delete row" icon="trash" danger onClick={() => setTableConfirm({ title: "Delete row?", message: `Delete “${r.title}” from the lesson plan?`, confirmLabel: "Delete row", action: () => updatePlan((x) => { x.sections[si].rows.splice(ri, 1); }) })} />
                      {!r.break && <>
                        <div className="plan-cell-adds">
                          <button type="button" className="btn ghost sm plan-add" onClick={() => updatePlan((x) => { (x.sections[si].rows[ri].text ??= []).push("New paragraph"); })}><Icon name="plus" size={12} /> Paragraph</button>
                          <button type="button" className="btn ghost sm plan-add" onClick={() => updatePlan((x) => { (x.sections[si].rows[ri].bullets ??= []).push("New bullet point"); })}><Icon name="plus" size={12} /> Bullet</button>
                          <button type="button" className="btn ghost sm plan-add" onClick={() => updatePlan((x) => { (x.sections[si].rows[ri].resources ??= []).push("LM p"); })}><Icon name="plus" size={12} /> Resource</button>
                        </div>
                        {r.text?.map((_, ti) => <button key={`p-${ti}`} type="button" className="btn ghost sm" onClick={() => updatePlan((x) => { const row = x.sections[si].rows[ri]; row.text!.splice(ti, 1); if (!row.text!.length) delete row.text; })}>Remove paragraph {ti + 1}</button>)}
                        {r.bullets?.map((_, bi) => <button key={`b-${bi}`} type="button" className="btn ghost sm" onClick={() => updatePlan((x) => { const row = x.sections[si].rows[ri]; row.bullets!.splice(bi, 1); if (!row.bullets!.length) delete row.bullets; })}>Remove bullet {bi + 1}</button>)}
                        {r.resources?.map((_, xi) => <button key={`r-${xi}`} type="button" className="btn ghost sm" onClick={() => updatePlan((x) => { const row = x.sections[si].rows[ri]; row.resources!.splice(xi, 1); if (!row.resources!.length) delete row.resources; })}>Remove resource {xi + 1}</button>)}
                      </>}
                      </EditingTools>
                    </td>
                  ) : null;
                  return lp.sections.map((sec, si) => {
                    if (si > 0 && sec.startTime) day++;
                    if (sec.startTime) {
                      const [h, m] = sec.startTime.split(":").map(Number);
                      clock = h * 60 + m;
                    }
                    return (
                    <React.Fragment key={si}>
                      {(sec.heading || sec.startTime || si === 0 || pe) && (
                        <tr className="plan-sec">
                          <td colSpan={cols}>
                            <span className="plan-sec-ico"><Icon name="calendar" size={14} /></span>
                            {(si === 0 || sec.startTime) && <strong>Day {day} · {sec.startTime ?? lp.startTime ?? "09:00"} </strong>}
                            <PlanText value={sec.heading ?? ""} editable={pe} placeholder="Section heading (optional)" onSave={(t) => updatePlan((x) => { x.sections[si].heading = t || undefined; })} />
                            {pe && (
                              <EditingTools active title={`Plan section ${si + 1}: ${sec.heading || "Actions"}`}>
                              <span className="plan-sec-ctls" style={{ flexWrap: "wrap", marginLeft: 0 }}>
                                <span className="plan-sec-start">
                                  Day start
                                  <PlanText value={sec.startTime ?? ""} editable placeholder="HH:MM" onSave={(t) => updatePlan((x) => { x.sections[si].startTime = /^\d{1,2}:\d{2}$/.test(t) ? t : undefined; })} />
                                </span>
                                {si > 0 && sec.startTime && (
                                  <button type="button" className="btn ghost sm plan-add" onClick={() => updatePlan((x) => removeLessonPlanDay(x, si))}>
                                    Continue previous day
                                  </button>
                                )}
                                <PlanIconBtn title="Move section up" icon="chevronUp" onClick={() => updatePlan((x) => { if (si > 0) [x.sections[si - 1], x.sections[si]] = [x.sections[si], x.sections[si - 1]]; })} />
                                <PlanIconBtn title="Move section down" icon="chevronDown" onClick={() => updatePlan((x) => { if (si < x.sections.length - 1) [x.sections[si + 1], x.sections[si]] = [x.sections[si], x.sections[si + 1]]; })} />
                                <PlanIconBtn title="Add row at top of this section" icon="plus" onClick={() => updatePlan((x) => { x.sections[si].rows.unshift(newPlanRow()); })} />
                                <PlanIconBtn title="Add a new section below" icon="layers" onClick={() => updatePlan((x) => { x.sections.splice(si + 1, 0, { heading: "New section", rows: [newPlanRow()] }); })} />
                                {si > 0 && sec.startTime ? (
                                  <PlanIconBtn title="Remove day and keep activities" icon="trash" danger onClick={() => setTableConfirm({ title: "Remove day?", message: "Continue these activities on the previous day. Only introduction and closing rows automatically copied for this day will be removed.", confirmLabel: "Remove day", action: () => updatePlan((x) => removeLessonPlanDay(x, si)) })} />
                                ) : (
                                  <PlanIconBtn title="Delete this section and all its rows" icon="trash" danger onClick={() => setTableConfirm({ title: "Delete section?", message: "Delete this whole section and all of its rows?", confirmLabel: "Delete section", action: () => updatePlan((x) => { x.sections.splice(si, 1); }) })} />
                                )}
                              </span>
                              </EditingTools>
                            )}
                          </td>
                        </tr>
                      )}
                      {sec.rows.map((r, ri) => {
                        const dayInsert = pe && (ri > 0 || (si > 0 && !sec.startTime)) ? (
                          <tr className="plan-add-row">
                            <td colSpan={cols}>
                              <EditingTools active title={`Section ${si + 1}, row ${ri + 1}: new day`}>
                              <button
                                type="button"
                                className="btn ghost sm plan-add"
                                data-app-tooltip={`Start a new day before ${r.title}`}
                                onClick={() => updatePlan((x) => startLessonPlanDay(x, si, ri))}
                              >
                                <Icon name="calendar" size={13} /> Add day here
                              </button>
                              </EditingTools>
                            </td>
                          </tr>
                        ) : null;
                        const mins = parseInt(r.time ?? "", 10) || 0;
                        const range = mins ? `${fmt(clock)} – ${fmt(clock + mins)}` : "";
                        clock += mins;
                        const timeCell = (
                          <td className="plan-time">
                            {range && <div className="plan-clock">{range}</div>}
                            {(r.time || pe) && (
                              <PlanText as="div" className="plan-mins" value={r.time ?? ""} editable={pe} placeholder="e.g. 20 minutes" onSave={(t) => updatePlan((x) => { x.sections[si].rows[ri].time = t || undefined; })} />
                            )}
                          </td>
                        );
                        if (r.break)
                          return (
                            <React.Fragment key={ri}>
                            {dayInsert}
                            <tr className="plan-break">
                              {timeCell}
                              <td colSpan={2}>
                                <span className="plan-title-ico"><Icon name="halfCircle" size={13} /></span>
                                <PlanText value={r.title} editable={pe} placeholder="Break" onSave={(t) => updatePlan((x) => { x.sections[si].rows[ri].title = t || "Break"; })} />
                              </td>
                              {rowCtls(si, ri, r)}
                            </tr>
                            </React.Fragment>
                          );
                        // pick a contextual icon based on the activity title
                        const pickActivityIcon = (title: string): React.ComponentProps<typeof Icon>["name"] => {
                          const t = title.toLowerCase();
                          if (/quiz|assess|test|exam/.test(t)) return "checklist";
                          if (/read|manual|book|chapter|index/.test(t)) return "book";
                          if (/team|group|class|learners|facilitator/.test(t)) return "people";
                          if (/discuss|feedback|debrief|conversation/.test(t)) return "chat";
                          if (/present|slide|deck|demo/.test(t)) return "presenter";
                          if (/write|report|note|record/.test(t)) return "document";
                          if (/plan|schedule|agenda|prep/.test(t)) return "clipboard";
                          if (/exercise|activity|practice|task/.test(t)) return "exercise";
                          if (/network|internet|connect/.test(t)) return "network";
                          if (/data|database|storage/.test(t)) return "database";
                          if (/security|risk|safe/.test(t)) return "shield";
                          if (/goal|objective|outcome|criteria/.test(t)) return "target";
                          if (/summary|close|conclude|wrap/.test(t)) return "award";
                          if (/build|fix|repair|configure/.test(t)) return "wrench";
                          return "chevronRight";
                        };
                        const actIcon = pickActivityIcon(r.title);
                        return (
                          <React.Fragment key={ri}>
                          {dayInsert}
                          <tr>
                            {timeCell}
                            <td>
                              <div className="plan-title">
                                <span className="plan-title-ico"><Icon name={actIcon} size={14} /></span>
                                <PlanText value={r.title} editable={pe} placeholder="Activity title" onSave={(t) => updatePlan((x) => { x.sections[si].rows[ri].title = t || "Facilitated activity"; })} />
                              </div>
                              {r.text?.map((t, ti) => (
                                <p key={ti} className="plan-p">
                                  {pe ? (
                                    <>
                                      <PlanText value={t} editable multiline placeholder="Paragraph" onSave={(v) => updatePlan((x) => { x.sections[si].rows[ri].text![ti] = v; })} />
                                    </>
                                  ) : (
                                    <Gloss text={t} />
                                  )}
                                </p>
                              ))}
                              {(r.bullets?.length || 0) > 0 && (
                                <ul className="plan-bullets">
                                  {r.bullets!.map((b, bi) => (
                                    <li key={bi}>
                                      {pe ? (
                                        <>
                                          <PlanText value={b} editable multiline placeholder="Bullet point" onSave={(v) => updatePlan((x) => { x.sections[si].rows[ri].bullets![bi] = v; })} />
                                        </>
                                      ) : (
                                        <span><Gloss text={b} /></span>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </td>
                            <td className="plan-res">
                              {r.resources?.map((x, xi) => (
                                <div key={xi} className="plan-res-item">
                                  <span className="plan-res-ico"><Icon name="folder" size={12} /></span>
                                  <PlanText value={x} editable={pe} placeholder="e.g. LM p4" onSave={(v) => updatePlan((d) => { d.sections[si].rows[ri].resources![xi] = v; })} />
                                </div>
                              ))}
                            </td>
                            {rowCtls(si, ri, r)}
                          </tr>
                          </React.Fragment>
                        );
                      })}
                      {pe && (
                        <tr className="plan-add-row">
                          <td colSpan={cols}>
                            <EditingTools active title={`Plan section ${si + 1}: add rows and days`}>
                            <button type="button" className="btn ghost sm plan-add" onClick={() => updatePlan((x) => { x.sections[si].rows.push(newPlanRow()); })}>
                              <Icon name="plus" size={13} /> Add row{sec.heading ? ` to “${sec.heading}”` : ""}
                            </button>
                            <button type="button" className="btn ghost sm plan-add" onClick={() => updatePlan((x) => {
                              insertLessonPlanDay(x, si + 1, newPlanRow());
                            })}>
                              <Icon name="calendar" size={13} /> Add day here
                            </button>
                            </EditingTools>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                    );
                  });
                })()}
                {isSuperUser && editMode && (
                  <tr className="plan-add-row plan-add-section">
                    <td colSpan={4}>
                      <EditingTools active title="Lesson plan structure">
                      <button type="button" className="btn ghost sm plan-add" onClick={() => updatePlan((x) => { x.sections.push({ heading: "New section", rows: [newPlanRow()] }); })}>
                        <Icon name="layers" size={13} /> Add section
                      </button>
                      <button type="button" className="btn ghost sm plan-add" onClick={() => updatePlan((x) => insertLessonPlanDay(x, x.sections.length, newPlanRow()))}>
                        <Icon name="calendar" size={13} /> Add next day
                      </button>
                      </EditingTools>
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                {(() => {
                  const rows = planData.sections.flatMap((s) => s.rows);
                  const days = lessonPlanDayCount(planData);
                  const mins = rows.reduce((sum, r) => sum + (parseInt(r.time ?? "", 10) || 0), 0);
                  const brk = rows
                    .filter((r) => r.break)
                    .reduce((sum, r) => sum + (parseInt(r.time ?? "", 10) || 0), 0);
                  const h = Math.floor(mins / 60);
                  const m = mins % 60;
                  return (
                    <tr className="plan-total">
                      <td className="plan-time">{mins} minutes</td>
                      <td colSpan={isSuperUser && editMode ? 3 : 2}>
                        Total {days > 1 ? `facilitation time over ${days} days` : "session time"} — {h} h{m ? ` ${m} min` : ""}
                        {brk ? ` (incl. ${brk} min break)` : ""}
                      </td>
                    </tr>
                  );
                })()}
              </tfoot>
            </table>
          </div>
        </>
      )}

      {tableConfirm && (
        <ConfirmModal
          title={tableConfirm.title}
          message={tableConfirm.message}
          confirmLabel={tableConfirm.confirmLabel}
          danger
          onCancel={() => setTableConfirm(null)}
          onConfirm={() => {
            tableConfirm.action();
            setTableConfirm(null);
          }}
        />
      )}

      {lightbox && (() => {
        const cur = lightbox.items[lightbox.index];
        const total = lightbox.items.length;
        const prev = () => setLightbox((lb) => (lb ? { ...lb, index: (lb.index - 1 + lb.items.length) % lb.items.length } : lb));
        const next = () => setLightbox((lb) => (lb ? { ...lb, index: (lb.index + 1) % lb.items.length } : lb));
        return (
          <div
            ref={lightboxRef}
            className={`lightbox${isFullscreen ? " fullscreen" : ""}`}
            role="dialog"
            aria-modal="true"
          >
            <button
              type="button"
              className="lightbox-fullscreen"
              aria-label={isFullscreen ? "Exit full screen (F)" : "Full screen (F)"}
              data-app-tooltip={isFullscreen ? "Exit full screen (F)" : "Full screen (F)"}
              onClick={(e) => {
                e.stopPropagation();
                toggleFullscreen();
              }}
            >
              <Icon name={isFullscreen ? "collapse" : "expand"} size={20} />
            </button>
            <button
              type="button"
              className="lightbox-close"
              aria-label="Close"
              onClick={(e) => {
                e.stopPropagation();
                setLightbox(null);
              }}
            >
              <Icon name="close" size={20} />
            </button>
            {total > 1 && (
              <button
                type="button"
                className="lightbox-nav lightbox-prev"
                aria-label="Previous picture"
                onClick={(e) => { e.stopPropagation(); prev(); }}
              >
                <Icon name="chevronLeft" size={22} />
              </button>
            )}
            <figure className="lightbox-figure" onClick={(e) => e.stopPropagation()}>
              <img src={cur.src} alt={plainSlideText(cur.caption)} />
              <figcaption>
                <span><Gloss text={cur.caption} /></span>
                {cur.credit && (
                  <a
                    className="fig-credit"
                    href={cur.creditUrl}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {cur.credit}
                  </a>
                )}
                {total > 1 && (
                  <span className="lightbox-count">
                    {lightbox.index + 1} / {total}
                  </span>
                )}
              </figcaption>
            </figure>
            {total > 1 && (
              <button
                type="button"
                className="lightbox-nav lightbox-next"
                aria-label="Next picture"
                onClick={(e) => { e.stopPropagation(); next(); }}
              >
                <Icon name="chevronRight" size={22} />
              </button>
            )}
          </div>
        );
      })()}

      {presenter && (() => {
        const cur = presenter.slides[presenter.index];
        const total = presenter.slides.length;
        const onQuiz = cur.kind === "quiz";
        const canAdvance = !onQuiz || presenterPassed;
        const canGoBack = !onQuiz || presenterPassed;
        const prev = () => {
          if (!canGoBack) return;
          setPresenter((p) => (p ? { ...p, index: Math.max(0, p.index - 1) } : p));
        };
        const next = () => {
          if (!canAdvance) return;
          setPresenter((p) => (p ? { ...p, index: Math.min(p.slides.length - 1, p.index + 1) } : p));
        };
        const checkQuiz = () => {
          if (cur.kind !== "quiz") return;
          setPresenterChecked(true);
          const allCorrect = cur.questions.every((q, i) => presenterAnswers[i] === q.answer);
          setPresenterPassed(allCorrect);
        };
        const resetQuiz = () => {
          setPresenterAnswers({});
          setPresenterChecked(false);
          setPresenterPassed(false);
        };
        return (
          <div ref={presenterRef} className="presenter-overlay" role="dialog" aria-modal="true">
            {cur.kind === "image" ? (
              <div className="presenter-body">
                <img className="presenter-slide" src={cur.src} alt={plainSlideText(cur.caption)} />
                {(cur.bullets?.length || cur.note) && (
                  <aside className="presenter-notes">
                    <h3 className="presenter-notes-title"><Gloss text={cur.caption} /></h3>
                    {cur.bullets && cur.bullets.length > 0 ? (
                      <ol className="presenter-bullets presenter-numbered">
                        {cur.bullets.map((b, i) => (
                          <li key={i}><Gloss text={b} /></li>
                        ))}
                      </ol>
                    ) : cur.note ? (
                      <p className="presenter-note"><Gloss text={cur.note} /></p>
                    ) : null}
                    {(() => {
                      const text = [cur.caption, ...(cur.bullets ?? []), cur.note ?? ""].map(plainSlideText).join(" ");
                      const auto = findAcronyms(text);
                      const seen = new Set(auto.map((a) => a.term));
                      const extras = (cur.figureId && SLIDE_EXTRA_ACRONYMS[cur.figureId]) || [];
                      for (const term of extras) {
                        if (seen.has(term)) continue;
                        const expansion = ACRONYM_GLOSSARY[term];
                        if (!expansion) continue;
                        seen.add(term);
                        auto.push({ term, expansion });
                      }
                      auto.sort((a, b) => a.term.localeCompare(b.term));
                      if (!auto.length) return null;
                      return (
                        <div className="presenter-glossary">
                          <h4 className="presenter-glossary-title">Acronyms</h4>
                          <dl className="presenter-glossary-list">
                            {auto.map((a) => (
                              <div key={a.term} className="presenter-glossary-row">
                                <dt>{a.term}</dt>
                                <dd>{a.expansion}</dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      );
                    })()}
                  </aside>
                )}
              </div>
            ) : (
              <div className="presenter-quiz">
                <h2 className="presenter-quiz-title">Final quiz</h2>
                <p className="presenter-quiz-sub">
                  {presenterPassed
                    ? "All correct — well done. You may now exit."
                    : presenterChecked
                    ? `Some answers were wrong. Review and try again — you must get all ${cur.questions.length} correct to finish.`
                    : `Answer all ${cur.questions.length} questions. You must get all ${cur.questions.length} correct before you can leave the presentation.`}
                </p>
                <ol className="presenter-quiz-list">
                  {cur.questions.map((q, qi) => {
                    const chosen = presenterAnswers[qi];
                    const isCorrect = presenterChecked && chosen === q.answer;
                    const isWrong = presenterChecked && chosen !== q.answer;
                    return (
                      <li key={qi} className={`presenter-quiz-q${isCorrect ? " ok" : ""}${isWrong ? " bad" : ""}`}>
                        <div className="presenter-quiz-question">
                          <span className="pq-num">{qi + 1}</span>
                          <Gloss text={q.q} />
                        </div>
                        <div className="presenter-quiz-options">
                          {seededQuizOptionOrder(q.options.length, q.answer, qi * 419 + q.q.length * 11 + 5).map((oi, displayPos) => {
                            const opt = q.options[oi];
                            return (
                              <button
                                type="button"
                                key={oi}
                                className={`presenter-quiz-opt${chosen === oi ? " chosen" : ""}`}
                                disabled={presenterPassed}
                                onClick={() => {
                                  setPresenterAnswers((a) => ({ ...a, [qi]: oi }));
                                  if (presenterChecked) setPresenterChecked(false);
                                }}
                              >
                                <span className="mark">
                                  <Icon name={chosen === oi ? "checkCircle" : "circle"} size={17} />
                                </span>
                                <span className="opt-letter">{String.fromCharCode(65 + displayPos)}</span>
                                <Gloss text={opt} />
                              </button>
                            );
                          })}
                        </div>
                        {presenterChecked && isWrong && q.explain && (
                          <div className="presenter-quiz-explain"><Gloss text={q.explain} /></div>
                        )}
                      </li>
                    );
                  })}
                </ol>
                <div className="presenter-quiz-actions">
                  {!presenterPassed ? (
                    <>
                      <button
                        type="button"
                        className="btn primary"
                        onClick={checkQuiz}
                        disabled={Object.keys(presenterAnswers).length !== cur.questions.length}
                      >
                        Check answers
                      </button>
                      <button type="button" className="btn ghost" onClick={resetQuiz}>
                        Reset
                      </button>
                    </>
                  ) : (
                    <button type="button" className="btn primary" onClick={closePresenter}>
                      Finish and exit
                    </button>
                  )}
                </div>
              </div>
            )}
            <div className="presenter-caption">
              {cur.kind === "image" ? (
                <span className="presenter-figcap"><Gloss text={cur.caption} /></span>
              ) : (
                <span className="presenter-section"><Gloss text={cur.sectionTitle} /></span>
              )}
            </div>
            <div className="presenter-controls">
              <button
                type="button"
                className="presenter-btn"
                onClick={prev}
                disabled={presenter.index === 0 || !canGoBack}
                aria-label="Previous slide"
                data-app-tooltip="Previous (←)"
              >
                <Icon name="chevronLeft" size={22} />
              </button>
              <span className="presenter-count">
                {presenter.index + 1} / {total}
              </span>
              <button
                type="button"
                className="presenter-btn"
                onClick={next}
                disabled={presenter.index === total - 1 || !canAdvance}
                aria-label="Next slide"
                data-app-tooltip="Next (→ or Space)"
              >
                <Icon name="chevronRight" size={22} />
              </button>
            </div>
            {canGoBack && (
              <div
                className="presenter-hit presenter-hit-left"
                onClick={prev}
                aria-hidden="true"
              />
            )}
            {canAdvance && (
              <div
                className="presenter-hit presenter-hit-right"
                onClick={next}
                aria-hidden="true"
              />
            )}
          </div>
        );
      })()}
    </DocumentActionsTargetContext.Provider>
  );
}
