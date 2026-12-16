import './reports-assistant.css';
import { isEnrolledInCourse } from "../lib/courseEnrolment";
import {
  containsProtectedLearnerInfoRequest,
  PRIVATE_LEARNER_INFO_REFUSAL,
} from "../lib/assistantPrivacy";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "../icons";
import type { Profile } from "../types";
import { loadProfiles } from "../store";
import { attendanceFilledRegisterDates } from "../lib/gamification";
import { autoGrowTextarea } from "../lib/autoGrow";
import { Modal } from "../components/Modal";
import { Select } from "../components/Select";
import {
  dedupeProfiles,
  fetchCloudLearnerData,
  mergeProfileWithCloud,
  remoteOnlyProfiles,
  type CloudLearnerData,
} from "../lib/directory";
import { analyse, type LearnerRow } from "./Analytics";
import {
  CUSTOM_KIND,
  REPORT_KINDS,
  buildReportData,
  fetchReportRegisterSessions,
  openReportDocument,
  requestReport,
  type ReportKind,
  type ReportScope,
} from "../lib/reports";
import { buildUploadedReport } from "../lib/uploadedReports";

const ERROR_TEXT: Record<string, string> = {
  service_unavailable: "The report service is temporarily unavailable. Please try again shortly.",
  http_503: "The report service is temporarily unavailable (503). Please try again shortly.",
  invalid_api_key: "The report service's OpenAI key is invalid or lacks access. An administrator must update the server configuration.",
  quota_exceeded: "The report service has reached its OpenAI credit or usage limit. An administrator must check the account's credits and limits.",
  rate_limited: "The report service is receiving too many AI requests. Wait a moment, then try again.",
  not_configured: "The AI service is not configured on this deployment (missing API key).",
  network: "Could not reach the AI service — check your connection and try again.",
  timeout: "The AI took too long to answer. Try again in a moment.",
  incomplete_all_learners: "The AI omitted one or more learners, so the incomplete report was not opened. Please retry.",
  unregistered_attendance_date: "The AI proposed attendance dates without filled registers, so the report was blocked. Only filled-register dates can have attendance statuses.",
  incomplete_month_dates: "The AI omitted one or more scheduled dates for the selected month, so the incomplete report was not opened. Please retry.",
};

/** Overlay narration per report kind — spoken to the user by name. */
const GEN_PHASES: Record<string, (n: string) => string[]> = {
  "data-analysis": (n) => [
    `Analysing the programme data for you, ${n}…`,
    "Comparing completion, attendance and assessment results…",
    "Calculating evidence, credits, unit status and risk indicators…",
    "Preparing thirteen data-driven graphs…",
    "Formatting the colourful programme analysis report…",
  ],
  progress: (n) => [
    `Pulling every learner's completion for you, ${n}…`,
    "Averaging quiz and exercise scores…",
    "Comparing units done across the cohort…",
    `Writing up the progress story, ${n}…`,
    `Almost there — formatting your progress report…`,
  ],
  attendance: (n) => [
    `Opening the attendance registers for you, ${n}…`,
    "Counting who signed on each session day…",
    "Working out each learner's attendance rate…",
    `Noting the patterns worth flagging, ${n}…`,
    `Almost there — formatting your attendance report…`,
  ],
  risk: (n) => [
    `Scanning the cohort for warning signs, ${n}…`,
    "Cross-checking completion, attendance and quiz scores…",
    "Listing who needs support — and why…",
    "Drafting practical interventions…",
    `Almost there, ${n} — formatting the at-risk report…`,
  ],
  outcomes: (n) => [
    `Fetching the assessor decisions for you, ${n}…`,
    "Tallying Competent and Not-yet-competent per unit…",
    "Checking progress towards certification…",
    `Writing the outcomes summary, ${n}…`,
    `Almost there — formatting your outcomes report…`,
  ],
  tracker: (n) => [
    `Building the tracker grid for you, ${n}…`,
    "Filling in each unit's submission status…",
    "Ticking off the attendance columns…",
    "Writing a comment for every learner…",
    `Almost there, ${n} — laying out your tracker…`,
  ],
  executive: (n) => [
    `Gathering the headline numbers for you, ${n}…`,
    "Picking out the wins and the risks…",
    "Summarising it for management…",
    `Almost there, ${n} — formatting your executive summary…`,
  ],
  custom: (n) => [
    `Reading your question, ${n}…`,
    "Pulling the data that answers it…",
    "Working out the answer…",
    `Writing your report around the answer, ${n}…`,
    `Almost there — formatting your document…`,
  ],
};

/** Seamlessly looping neon signal waves — a miniature flowing-lines screen shown while thinking. */
export function NeonWaves() {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let W = 0;
    let H = 0;
    let raf = 0;

    // wave bundles — all time terms use integer multiples of θ so the loop is perfectly seamless
    const groups = [
      { y: 0.5,  amps: [0.17, 0.09], freq: [1.5, 3.1], spd: [2, -1], lines: 7, gap: 2.0, stops: ["#ffffff", "#d4d4d8", "#a1a1aa"], alpha: 0.9,  pulse: 2, ph: 0 },
      { y: 0.46, amps: [0.2, 0.08],  freq: [1.1, 2.4], spd: [-1, 2], lines: 6, gap: 2.2, stops: ["#e4e4e7", "#a1a1aa", "#71717a"], alpha: 0.75, pulse: 1, ph: 2.1 },
      { y: 0.56, amps: [0.14, 0.07], freq: [2.0, 3.6], spd: [1, 1],  lines: 5, gap: 1.8, stops: ["#f4f4f5", "#bfbfc6", "#8b8b93"], alpha: 0.65, pulse: 2, ph: 4.2 },
    ].map((g) => ({ ...g, grad: null as CanvasGradient | null }));

    let fadeX: CanvasGradient | null = null;
    let fadeY: CanvasGradient | null = null;

    function resize() {
      const rect = canvas!.getBoundingClientRect();
      W = rect.width;
      H = rect.height;
      canvas!.width = Math.round(W * dpr);
      canvas!.height = Math.round(H * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const g of groups) {
        const grad = ctx!.createLinearGradient(0, 0, W, 0);
        grad.addColorStop(0, g.stops[0]);
        grad.addColorStop(0.5, g.stops[1]);
        grad.addColorStop(1, g.stops[2]);
        g.grad = grad;
      }
      // soft masks that melt the drawing away before it reaches the canvas edges
      fadeX = ctx!.createLinearGradient(0, 0, W, 0);
      fadeX.addColorStop(0, "rgba(0,0,0,0)");
      fadeX.addColorStop(0.2, "rgba(0,0,0,1)");
      fadeX.addColorStop(0.8, "rgba(0,0,0,1)");
      fadeX.addColorStop(1, "rgba(0,0,0,0)");
      fadeY = ctx!.createLinearGradient(0, 0, 0, H);
      fadeY.addColorStop(0, "rgba(0,0,0,0)");
      fadeY.addColorStop(0.3, "rgba(0,0,0,1)");
      fadeY.addColorStop(0.7, "rgba(0,0,0,1)");
      fadeY.addColorStop(1, "rgba(0,0,0,0)");
    }
    resize();
    window.addEventListener("resize", resize);

    const TWO_PI = Math.PI * 2;
    const LOOP_MS = 5200;
    const start = performance.now();

    function draw(now: number) {
      const th = (((now - start) % LOOP_MS) / LOOP_MS) * TWO_PI;
      ctx!.clearRect(0, 0, W, H);
      ctx!.globalCompositeOperation = "lighter";
      ctx!.lineCap = "round";

      for (const g of groups) {
        const glow = 0.72 + 0.28 * Math.sin(g.pulse * th + g.ph); // soft neon pulse
        const mid = (g.lines - 1) / 2;
        ctx!.strokeStyle = g.grad!;
        for (let i = 0; i < g.lines; i++) {
          const edge = Math.abs(i - mid) / (mid || 1); // 0 centre → 1 outer line
          ctx!.globalAlpha = g.alpha * glow * (1 - 0.55 * edge);
          ctx!.lineWidth = i === Math.round(mid) ? 1 : 0.55;
          ctx!.beginPath();
          for (let x = -3; x <= W + 3; x += 3) {
            const u = (x / W) * TWO_PI;
            // bundle gently pinches and fans out along its length
            const spread = 0.55 + 0.45 * Math.sin(u * 1.3 + g.spd[0] * th + g.ph + 1);
            const y =
              g.y * H +
              (i - mid) * g.gap * spread +
              H * g.amps[0] * Math.sin(u * g.freq[0] + g.spd[0] * th + g.ph) +
              H * g.amps[1] * Math.sin(u * g.freq[1] + g.spd[1] * th + g.ph * 2);
            if (x <= 0) ctx!.moveTo(x, y);
            else ctx!.lineTo(x, y);
          }
          ctx!.stroke();
          // wide faint pass over the centre line makes the brightest strand bloom
          if (i === Math.round(mid)) {
            ctx!.globalAlpha = g.alpha * glow * 0.3;
            ctx!.lineWidth = 3;
            ctx!.stroke();
          }
        }
      }

      // tiny particles drifting and twinkling — positions derive from the index, motion from θ
      for (let i = 0; i < 6; i++) {
        const x0 = (((i * 97) % 101) / 101) * W;
        const y0 = (0.22 + ((i * 53) % 56) / 100) * H;
        const x = x0 + 6 * Math.sin(th + i * 1.9);
        const y = y0 + 3 * Math.sin(2 * th + i * 2.6);
        const tw = 0.5 + 0.5 * Math.sin(2 * th + i * 1.7);
        const r = 0.7 + ((i * 29) % 13) / 16;
        ctx!.globalAlpha = 0.08 + 0.4 * tw;
        ctx!.fillStyle = "#d4d4d8";
        ctx!.beginPath();
        ctx!.arc(x, y, r * 2.4, 0, TWO_PI);
        ctx!.fill();
        ctx!.globalAlpha = 0.2 + 0.6 * tw;
        ctx!.fillStyle = "#ffffff";
        ctx!.beginPath();
        ctx!.arc(x, y, r, 0, TWO_PI);
        ctx!.fill();
      }

      // melt the edges away so nothing is clipped square
      ctx!.globalAlpha = 1;
      ctx!.globalCompositeOperation = "destination-in";
      if (fadeX) {
        ctx!.fillStyle = fadeX;
        ctx!.fillRect(0, 0, W, H);
      }
      if (fadeY) {
        ctx!.fillStyle = fadeY;
        ctx!.fillRect(0, 0, W, H);
      }
      ctx!.globalCompositeOperation = "source-over";
      raf = requestAnimationFrame(draw);
    }
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={ref} className="ai-wavescreen" aria-hidden="true" />;
}

type ChatMsg = { role: "user" | "assistant"; text: string };

function splitMarkdownTableRow(line: string): string[] | null {
  const cells: string[] = [];
  let cell = "";
  let hasSeparator = false;
  for (let i = 0; i < line.length; i++) {
    const character = line[i];
    if (character === "\\" && line[i + 1] === "|") {
      cell += "|";
      i++;
    } else if (character === "|") {
      cells.push(cell.trim());
      cell = "";
      hasSeparator = true;
    } else {
      cell += character;
    }
  }
  if (!hasSeparator) return null;
  cells.push(cell.trim());
  if (!cells[0]) cells.shift();
  if (!cells[cells.length - 1]) cells.pop();
  return cells;
}

function isMarkdownTableStart(lines: string[], index: number): boolean {
  const header = splitMarkdownTableRow(lines[index] ?? "");
  const separator = splitMarkdownTableRow(lines[index + 1] ?? "");
  return !!header?.length &&
    separator?.length === header.length &&
    separator.every((cell) => /^:?-{3,}:?$/.test(cell.replace(/\s/g, "")));
}

function renderChatAnswer(text: string): ReactNode {
  const lines = text.split(/\r?\n/);
  const content: ReactNode[] = [];
  let index = 0;
  let key = 0;

  while (index < lines.length) {
    if (!lines[index].trim()) {
      index++;
      continue;
    }
    if (isMarkdownTableStart(lines, index)) {
      const headers = splitMarkdownTableRow(lines[index]) ?? [];
      const rows: string[][] = [];
      index += 2;
      while (index < lines.length) {
        const row = splitMarkdownTableRow(lines[index]);
        if (!row) break;
        rows.push(Array.from({ length: headers.length }, (_, column) =>
          column === headers.length - 1
            ? row.slice(column).join(" | ")
            : row[column] ?? ""
        ));
        index++;
      }
      content.push(
        <div className="chat-answer-table-wrap" key={key++}>
          <table className="chat-answer-table">
            <thead><tr>{headers.map((header, i) => <th key={i} scope="col">{header}</th>)}</tr></thead>
            <tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody>
          </table>
        </div>
      );
      continue;
    }

    const paragraph = [lines[index++].trim()];
    while (index < lines.length && lines[index].trim() && !isMarkdownTableStart(lines, index)) {
      paragraph.push(lines[index++].trim());
    }
    content.push(<p className="chat-answer-paragraph" key={key++}>{paragraph.join(" ")}</p>);
  }

  return content;
}

interface SavedChat {
  msgs: ChatMsg[];
  question: string;
  promptHist: string[];
  wantReport: boolean;
  scope: ReportScope;
}

const CHAT_STORE_KEY = "itss.aiAssistant.v1";
const REPORT_BRIEF_HISTORY_KEY = "itss.reportBriefHistory.v1";
const REPORT_BRIEF_SUGGESTIONS = [
  "Include every learner by full name",
  "Add an individual summary for every learner",
  "Focus on attendance and missed sessions",
  "Show submission status for each unit standard",
  "Highlight learners who need intervention",
  "Highlight learners who are performing well",
  "Include quiz and exercise performance",
  "Include POE and evidence readiness",
  "Show credits earned and progress towards completion",
  "Compare current results with the previous month",
  "Summarise assessor outcomes and pending decisions",
  "Add practical recommendations for the facilitator",
  "Add management actions with responsible persons",
  "Use concise, formal comments for each learner",
  "Include an executive summary and key risks",
] as const;

function loadReportBriefHistory(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(REPORT_BRIEF_HISTORY_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").slice(0, 10) : [];
  } catch {
    return [];
  }
}

/** Route explicit natural-language tracker requests to the tracker renderer. */
function kindForPrompt(prompt: string): ReportKind {
  const text = prompt.toLowerCase();
  const byId = (id: string) => REPORT_KINDS.find((kind) => kind.id === id) ?? CUSTOM_KIND;
  const asksForTracker =
    /\b(learner|student|submission|attendance)\s+tracker\b/.test(text) ||
    /\btracker\s+report\b/.test(text);
  if (asksForTracker) return byId("tracker");
  if (/\battendance\s+(?:report|summary)\b|\b(?:report|summary)\s+(?:of|on|for)\s+attendance\b/i.test(text)) {
    return byId("attendance");
  }
  if (/\bdata\s+analysis\b|\bprogramme\s+analysis\s+report\b|\bprogram\s+analysis\s+report\b/.test(text)) return byId("data-analysis");
  if (/\bexecutive\s+(summary|report)\b/.test(text)) return byId("executive");
  if (/\b(learnership|learner)\s+progress\s+report\b|\bprogress\s+report\b/.test(text)) return byId("progress");
  return CUSTOM_KIND;
}

/** The conversation survives page switches (and reloads) within the session. */
function loadSavedChat(): SavedChat | null {
  try {
    const raw = sessionStorage.getItem(CHAT_STORE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<SavedChat>;
    return {
      msgs: Array.isArray(p.msgs)
        ? p.msgs.filter((m) => m && typeof m.text === "string").map((m) => ({
            role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
            text: m.text,
          }))
        : [],
      question: typeof p.question === "string" ? p.question : "",
      promptHist: Array.isArray(p.promptHist)
        ? p.promptHist.filter((s): s is string => typeof s === "string").slice(-6)
        : [],
      wantReport: p.wantReport === true,
      scope: p.scope === "all" ? "all" : "worked",
    };
  } catch {
    return null;
  }
}

export function ReportsPage({
  profile,
  presentation = "standard",
}: {
  profile: Profile;
  presentation?: "standard" | "client-portal";
}) {
  const firstName = profile.name.trim().split(/\s+/)[0] || profile.name;
  const portalPresentation = presentation === "client-portal";
  const registers = attendanceFilledRegisterDates().length;
  const [saved] = useState(loadSavedChat);
  const [cloud, setCloud] = useState<CloudLearnerData | null>(null);
  const [question, setQuestion] = useState(saved?.question ?? "");
  const [scope, setScope] = useState<ReportScope>(saved?.scope ?? "worked");
  const [wantReport, setWantReport] = useState(saved?.wantReport ?? false);
  const [modeMenu, setModeMenu] = useState(false);
  const [busy, setBusy] = useState<"kind" | "ask" | null>(null);
  const [msgs, setMsgs] = useState<ChatMsg[]>(saved?.msgs ?? []);
  const [genKind, setGenKind] = useState<ReportKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [phase, setPhase] = useState(0);
  const [generationProgress, setGenerationProgress] = useState(5);
  const endRef = useRef<HTMLDivElement | null>(null);
  const [promptHist, setPromptHist] = useState<string[]>(saved?.promptHist ?? []);
  const [histIdx, setHistIdx] = useState<number | null>(null);
  const draftRef = useRef("");
  const [briefKind, setBriefKind] = useState<ReportKind | null>(null);
  const [briefRange, setBriefRange] = useState<"full" | "month" | "custom">("month");
  const [briefText, setBriefText] = useState("");
  const [briefHistory, setBriefHistory] = useState<string[]>(loadReportBriefHistory);
  const [uploadedBusy, setUploadedBusy] = useState(false);
  const [uploadedMessage, setUploadedMessage] = useState<string | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadMenuOpen, setUploadMenuOpen] = useState(false);
  const uploadMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!uploadMenuOpen) return;
    uploadMenuRef.current?.querySelector<HTMLButtonElement>(".reports-upload-option")?.focus();
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !uploadMenuRef.current?.contains(event.target)) {
        setUploadMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [uploadMenuOpen]);

  function chooseUpload(accept: string) {
    const input = uploadInputRef.current;
    if (!input) return;
    input.accept = accept;
    setUploadMenuOpen(false);
    uploadMenuRef.current?.querySelector<HTMLButtonElement>(".reports-gpt-plus")?.focus();
    input.click();
  }

  function needsBrief(kind: ReportKind) {
    return kind.id === "tracker" || kind.id === "executive" || kind.id === "progress";
  }

  function openReportBrief(kind: ReportKind, initialText = "") {
    setBriefKind(kind);
    setBriefRange("month");
    setBriefText(initialText);
  }

  function submitAssistantPrompt() {
    if (!question.trim()) return;
    const kind = kindForPrompt(question);
    if (needsBrief(kind)) {
      openReportBrief(kind, question);
      return;
    }
    void generate(kind, question, "ask");
  }

  function generateFromBrief() {
    if (!briefKind) return;
    const range = briefRange === "full"
      ? "Cover the full programme and all available records."
      : briefRange === "month"
        ? "Cover this month only."
        : "Use the scope described in my instructions.";
    const instructions = briefText.trim() || "Use the standard approved content for this report type.";
    const prompt = `${range}\nSpecific report requirements: ${instructions}\nKeep the approved ${briefKind.name} layout. Include all learners by full name; do not omit anyone.`;
    const historyEntry = `${briefKind.name}: ${range} ${instructions}`;
    const nextHistory = [historyEntry, ...briefHistory.filter((item) => item !== historyEntry)].slice(0, 10);
    setBriefHistory(nextHistory);
    try { localStorage.setItem(REPORT_BRIEF_HISTORY_KEY, JSON.stringify(nextHistory)); } catch { /* optional history */ }
    const kind = briefKind;
    setBriefKind(null);
    setQuestion("");
    void generate(kind, prompt, "kind");
  }

  async function handleUploadedReport(file: File | undefined) {
    if (!file) return;
    setUploadedBusy(true);
    setUploadedMessage(null);
    const preview = window.open("", "_blank");
    try {
      const result = await buildUploadedReport(file, profile);
      if (!preview) {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([result.html], { type: "text/html" }));
        link.download = `${file.name.replace(/\.[^.]+$/, "")}${result.kind === "spreadsheet" ? "-Learner-Tracker" : "-Styled"}.html`;
        link.click();
        URL.revokeObjectURL(link.href);
      } else {
        const url = URL.createObjectURL(new Blob([result.html], { type: "text/html" }));
        preview.location.replace(url);
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
      setUploadedMessage(
        result.kind === "pdf"
          ? `PDF ready — ${result.pagesOrSheets} page${result.pagesOrSheets === 1 ? "" : "s"} preserved.`
          : `Learner tracker ready — ${result.pagesOrSheets} sheet${result.pagesOrSheets === 1 ? "" : "s"}, ${result.records} row${result.records === 1 ? "" : "s"} preserved.`
      );
    } catch (error) {
      preview?.close();
      setUploadedMessage(error instanceof Error ? error.message : "The uploaded file could not be processed.");
    } finally {
      setUploadedBusy(false);
    }
  }

  useEffect(() => {
    try {
      sessionStorage.setItem(
        CHAT_STORE_KEY,
        JSON.stringify({ msgs, question, promptHist, wantReport, scope })
      );
    } catch {
      /* storage full or unavailable — the chat just won't persist */
    }
  }, [msgs, question, promptHist, wantReport, scope]);

  const phases = (GEN_PHASES[genKind?.id ?? ""] ?? GEN_PHASES.progress)(firstName);

  useEffect(() => {
    // wait a frame so the new message has painted, then keep it above the docked composer
    const id = requestAnimationFrame(() =>
      endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" })
    );
    return () => cancelAnimationFrame(id);
  }, [msgs, busy]);

  useEffect(() => {
    if (!busy) return;
    setPhase(0);
    const t = setInterval(() => setPhase((p) => (p + 1) % phases.length), 2000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);

  useEffect(() => {
    if (!busy) return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      setGenerationProgress(current => current === 100 ? 100 : Math.min(95, Math.round(5 + 90 * (1 - Math.exp(-(Date.now() - started) / 18000)))));
    }, 500);
    return () => window.clearInterval(timer);
  }, [busy]);

  useEffect(() => {
    let alive = true;
    void fetchCloudLearnerData().then((d) => {
      if (alive && d) setCloud(d);
    });
    return () => {
      alive = false;
    };
  }, []);

  const rows: LearnerRow[] = useMemo(() => {
    const localList = loadProfiles();
    const localLearners = localList.filter((p) => p.role === "Learner");
    const remote = remoteOnlyProfiles(localList, cloud?.profiles ?? []).filter(
      (p) => p.role === "Learner"
    );
    const all = dedupeProfiles([
      ...localLearners.map((p) => mergeProfileWithCloud(p, cloud)),
      ...remote,
    ]);
    return all.filter(profile => isEnrolledInCourse(profile)).map((p) => analyse(p, cloud));
  }, [registers, cloud]);

  async function generate(
    k: ReportKind,
    q: string | undefined,
    source: "kind" | "ask",
    opts?: { skipAppend?: boolean; history?: { role: "user" | "assistant"; text: string }[]; forceAnswer?: boolean }
  ) {
    if (busy) return;
    if (q && containsProtectedLearnerInfoRequest(q)) {
      setError(null);
      setDone(null);
      if (source === "ask") {
        setMsgs((messages) => [
          ...messages,
          ...(!opts?.skipAppend ? [{ role: "user" as const, text: q }] : []),
          { role: "assistant", text: PRIVATE_LEARNER_INFO_REFUSAL },
        ]);
        setQuestion("");
        draftRef.current = "";
      } else {
        setError(PRIVATE_LEARNER_INFO_REFUSAL);
      }
      return;
    }
    const makingReport = source === "kind" || k.id === "tracker" || (wantReport && !opts?.forceAnswer);
    const history = opts?.history ?? msgs.slice(-12);
    if (source === "ask" && q && !opts?.skipAppend) {
      setMsgs((m) => [...m, { role: "user", text: q }]);
      setPromptHist((h) => [...h.filter((p) => p !== q), q].slice(-6));
      setHistIdx(null);
      draftRef.current = "";
      setQuestion("");
    }
    setGenKind(k);
    setGenerationProgress(5);
    setBusy(source);
    setError(null);
    setDone(null);
    try {
    const sharedRegisters = await fetchReportRegisterSessions(rows);
    const attendanceContext = [q ?? "", ...history.slice(-4).map((message) => message.text)]
      .some((text) => /\b(attendance|absen(?:t|ce|ces)?|missed|signed|sessions?)\b/i.test(text));
    const result = await requestReport(
      k,
      buildReportData(k.id, rows, registers, scope, sharedRegisters, q, attendanceContext),
      q,
      makingReport ? "report" : "answer",
      history
    );
    if (result.ok || result.error === "direct") {
      setGenerationProgress(100);
      await new Promise(resolve => window.setTimeout(resolve, 400));
    }
    if (!result.ok) {
      if (result.error === "offtopic" || result.error === "direct") {
        setMsgs((m) => [
          ...m,
          {
            role: "assistant",
            text:
              result.answer ||
              "I can only answer questions about the programme and its learners — no report was written.",
          },
        ]);
      } else {
        setError(ERROR_TEXT[result.error] ?? `The AI could not write the report (${result.error}).`);
      }
      return;
    }
    if (source === "ask") {
      setMsgs((m) => [
        ...m,
        { role: "assistant", text: `Your ${k.name.toLowerCase()} has opened in a new tab — print or save it as PDF.` },
      ]);
    } else {
      setDone(k.name);
    }
    openReportDocument(k, result, rows, registers, profile, q, scope, sharedRegisters);
    } catch {
      setError('The report could not be prepared. Please retry.');
    } finally {
      setBusy(null);
    }
  }

  const [copied, setCopied] = useState<number | null>(null);

  function copyMsg(i: number, text: string) {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(i);
      setTimeout(() => setCopied((c) => (c === i ? null : c)), 1600);
    });
  }

  function shareMsg(i: number, text: string) {
    const nav = navigator as Navigator & { share?: (d: { text: string; title?: string }) => Promise<void> };
    if (nav.share) {
      void nav.share({ title: "ITSS Learn — AI Assistant", text }).catch(() => undefined);
    } else {
      copyMsg(i, text);
    }
  }

  function regenerate(i: number) {
    if (busy) return;
    let j = -1;
    for (let x = i - 1; x >= 0; x--) {
      if (msgs[x].role === "user") {
        j = x;
        break;
      }
    }
    if (j < 0) return;
    const q = msgs[j].text;
    const hist = msgs.slice(0, j).slice(-12);
    setMsgs((m) => m.slice(0, j + 1)); // keep the question, drop the old answer
    void generate(CUSTOM_KIND, q, "ask", { skipAppend: true, history: hist, forceAnswer: true });
  }

  const status = (
    <>
      {error && (
        <span className="reports-error">
          <Icon name="info" size={15} /> {error}
        </span>
      )}
      {done && !busy && !error && (
        <span className="reports-done">
          <Icon name="checkCircle" size={15} /> {done} opened in a new tab — print or save it as
          PDF.
        </span>
      )}
    </>
  );

  const composer = (
    <>
    <div className="reports-gpt-pill">
      <div
        className="reports-upload-wrap"
        ref={uploadMenuRef}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            setUploadMenuOpen(false);
            uploadMenuRef.current?.querySelector<HTMLButtonElement>(".reports-gpt-plus")?.focus();
          }
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setUploadMenuOpen(false);
        }}
      >
      <button
        type="button"
        className="reports-gpt-plus"
        aria-label="Upload a PDF or spreadsheet to generate a report"
        aria-expanded={uploadMenuOpen}
        aria-controls="reports-upload-options"
        disabled={uploadedBusy}
        onClick={() => {
          setModeMenu(false);
          setUploadMenuOpen((open) => !open);
        }}
      >
        <Icon name="plus" size={21} />
      </button>
      {uploadMenuOpen && (
        <div id="reports-upload-options" className="reports-upload-options" role="group" aria-label="Choose what to upload">
          <button type="button" className="reports-upload-option" onClick={() => chooseUpload(".pdf,application/pdf")}>
            <Icon name="document" size={20} />
            <span>Upload PDF<small>Restyle a report as Eruditio slides</small></span>
          </button>
          <button type="button" className="reports-upload-option" onClick={() => chooseUpload(".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv")}>
            <Icon name="document" size={20} />
            <span>Upload spreadsheet<small>Create an editable learner tracker</small></span>
          </button>
        </div>
      )}
      </div>
      <input
        ref={uploadInputRef}
        type="file"
        hidden
        accept=".pdf,.xlsx,.xls,.csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
        disabled={uploadedBusy}
        onChange={(event) => {
          void handleUploadedReport(event.currentTarget.files?.[0]);
          event.currentTarget.value = "";
        }}
      />
      <textarea
        rows={1}
        value={question}
        placeholder={portalPresentation ? "Ask your programme assistant" : "Ask anything"}
        aria-label="Message the AI assistant"
        onChange={(e) => {
          setQuestion(e.target.value);
          setHistIdx(null);
        }}
        onInput={(e) => autoGrowTextarea(e.currentTarget, 140)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (question.trim() && !busy && rows.length > 0)
              submitAssistantPrompt();
            return;
          }
          // shell-style recall of the last 6 prompts
          const el = e.currentTarget;
          const recall = (idx: number | null) => {
            const text = idx === null ? draftRef.current : promptHist[idx];
            setHistIdx(idx);
            setQuestion(text);
            setTimeout(() => {
              autoGrowTextarea(el, 140);
              el.setSelectionRange(el.value.length, el.value.length);
            }, 0);
          };
          if (e.key === "ArrowUp" && promptHist.length > 0) {
            const atStart = el.selectionStart === 0 && el.selectionEnd === 0;
            if (histIdx !== null || question === "" || atStart) {
              e.preventDefault();
              if (histIdx === null) draftRef.current = question;
              recall(histIdx === null ? promptHist.length - 1 : Math.max(0, histIdx - 1));
            }
          } else if (e.key === "ArrowDown" && histIdx !== null) {
            e.preventDefault();
            const next = histIdx + 1;
            recall(next > promptHist.length - 1 ? null : next);
          }
        }}
      />
      <div className="reports-inst-wrap">
        <button
          type="button"
          className={`reports-inst${wantReport ? " on" : ""}`}
          aria-haspopup="menu"
          aria-expanded={modeMenu}
          onClick={() => setModeMenu((v) => !v)}
          data-app-tooltip="Choose how the AI replies"
        >
          {wantReport ? "Report" : "Answer"}
          <Icon name="chevronDown" size={15} />
        </button>
        {modeMenu && (
          <>
            <div className="reports-inst-backdrop" onClick={() => setModeMenu(false)} />
            <div className="reports-inst-menu" role="menu">
              <button
                type="button"
                role="menuitemradio"
                aria-checked={!wantReport}
                className="reports-inst-item"
                onClick={() => {
                  setWantReport(false);
                  setModeMenu(false);
                }}
              >
                <span className="mi">
                  Answer
                  <small>Quick reply here in the chat</small>
                </span>
                {!wantReport && <Icon name="check" size={16} />}
              </button>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={wantReport}
                className="reports-inst-item"
                onClick={() => {
                  setWantReport(true);
                  setModeMenu(false);
                }}
              >
                <span className="mi">
                  Report
                  <small>Full print-ready document</small>
                </span>
                {wantReport && <Icon name="check" size={16} />}
              </button>
            </div>
          </>
        )}
      </div>
      <button
        type="button"
        className="reports-gpt-send"
        disabled={!!busy || rows.length === 0}
        onClick={() => {
          submitAssistantPrompt();
        }}
        data-app-tooltip="Ask the AI"
        aria-label="Ask the AI"
      >
        <Icon name={question.trim() ? "arrowUp" : "wave"} size={21} strokeWidth={2.1} />
      </button>
    </div>
    {(uploadedBusy || uploadedMessage) && (
      <span className="reports-upload-message" role="status">
        {uploadedBusy ? "Preparing report…" : uploadedMessage}
      </span>
    )}
    </>
  );

  return (
    <>
      {busy && (busy === "kind" || wantReport) && (
        <div className="reports-genwrap" role="status" aria-live="polite">
          <div className="reports-gen">
            <img className="reports-mascot is-busy" src="/images/client-ai-mascot.png" alt="" width={96} height={96} />
            <div className="reports-gen-title">{`On it, ${firstName} — writing your ${(genKind ?? REPORT_KINDS[0]).name.toLowerCase()}`}</div>
            <div className="reports-gen-sub">{phases[phase % phases.length]}</div>
            <div className="reports-generation-progress" role="progressbar" aria-label="Estimated report preparation progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={generationProgress}>
              <div className="reports-generation-track"><div style={{ width: `${generationProgress}%` }} /></div>
              <span>{generationProgress}%</span>
            </div>
          </div>
        </div>
      )}
      {!portalPresentation && (
        <h2 className="section-title reports-assistant-heading">
          <span className="ico">
            <img className="reports-mascot-icon" src="/images/client-ai-mascot.png" alt="" width={28} height={28} />
          </span>
          AI Assistant
        </h2>
      )}

      <div className="reports-content-layout">
      {msgs.length > 0 && !wantReport ? (
        <div className="reports-chat">
          <div className="chat-top">
            <button
              type="button"
              className="chat-clear"
              disabled={!!busy}
              data-app-tooltip="Start a new chat"
              onClick={() => setMsgs([])}
            >
              New chat
            </button>
          </div>
          <div className="chat-scroll">
            {msgs.map((m, i) =>
              m.role === "user" ? (
                <div key={i} className="chat-user">
                  {m.text}
                </div>
              ) : (
                <div key={i} className="chat-msg">
                  <div className="chat-answer" role="status">{renderChatAnswer(m.text)}</div>
                  <div className="chat-actions">
                    <button
                      type="button"
                      data-app-tooltip={copied === i ? "Copied" : "Copy"}
                      aria-label="Copy answer"
                      onClick={() => copyMsg(i, m.text)}
                    >
                      <Icon name={copied === i ? "check" : "copy"} size={15} />
                    </button>
                    <button
                      type="button"
                      data-app-tooltip="Share"
                      aria-label="Share answer"
                      onClick={() => shareMsg(i, m.text)}
                    >
                      <Icon name="share" size={15} />
                    </button>
                    <button
                      type="button"
                      data-app-tooltip="Regenerate"
                      aria-label="Regenerate answer"
                      disabled={!!busy}
                      onClick={() => regenerate(i)}
                    >
                      <Icon name="refresh" size={15} />
                    </button>
                  </div>
                </div>
              )
            )}
            {busy === "ask" && !wantReport && <div className="reports-mascot-thinking" role="status"><img className="reports-mascot is-busy" src="/images/client-ai-mascot.png" alt="" width={56} height={56} /><span>Preparing your answer?</span></div>}
            {status}
            <div ref={endRef} className="chat-end" />
          </div>
          <div className="chat-composer">
            <p className="chat-note">
              The AI can make mistakes — it answers only from your live programme data.
            </p>
            {composer}
          </div>
        </div>
      ) : (
        <div className="reports-hero">
          <h1 className="reports-hero-title">
            {portalPresentation ? "Where should we begin?" : `How can I help, ${firstName}?`}
          </h1>

          {composer}

          {!question.trim() && (
            portalPresentation ? (
              <div className="reports-list reports-list-portal">
                {REPORT_KINDS.map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    className="reports-list-btn"
                    disabled={!!busy || rows.length === 0}
                    data-app-tooltip={k.desc}
                    onClick={() => needsBrief(k)
                      ? openReportBrief(k)
                      : generate(k, k.id === "attendance" ? "Cover the current calendar month only." : undefined, "kind")}
                  >
                    <Icon name={k.icon} size={18} />
                    <span>{k.name}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="reports-list">
                {REPORT_KINDS.map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    className="reports-list-btn"
                    disabled={!!busy || rows.length === 0}
                    data-app-tooltip={k.desc}
                    onClick={() => needsBrief(k)
                      ? openReportBrief(k)
                      : generate(k, k.id === "attendance" ? "Cover the current calendar month only." : undefined, "kind")}
                  >
                    <Icon name={k.icon} size={18} />
                    {k.name}
                  </button>
                ))}
                <button
                  type="button"
                  className="reports-list-btn"
                  role="switch"
                  aria-checked={scope === "all"}
                  data-app-tooltip="Click to switch which units reports and answers cover"
                  onClick={() => setScope((s) => (s === "worked" ? "all" : "worked"))}
                >
                  <Icon name="target" size={18} />
                  <span>Scope: {scope === "worked" ? "units we've worked on" : "whole programme"}</span>
                </button>
              </div>
            )
          )}

          {status}

          {!question.trim() && !portalPresentation && (
            <p className="mini-note reports-hero-note">
              Written from live data — {rows.length} learner{rows.length === 1 ? "" : "s"},{" "}
              {registers} attendance register{registers === 1 ? "" : "s"} — by the AI model chosen
              on the dashboard. Reports open print-ready in a new tab; nothing is stored.
            </p>
          )}
        </div>
      )}
      </div>
      {briefKind && (
        <Modal
          title={`What should be in your ${briefKind.name}?`}
          className="report-brief-modal"
          onClose={() => setBriefKind(null)}
          actions={
            <>
              <button type="button" className="btn ghost" onClick={() => setBriefKind(null)}>Cancel</button>
              <button type="button" className="btn report-brief-generate" onClick={generateFromBrief}>Generate report</button>
            </>
          }
        >
          <div className="report-brief">
            <p className="report-brief-intro">The approved report design will stay the same. Choose the reporting scope and tell the assistant what to emphasise.</p>
            <div className="report-brief-options">
              {(["month", "full", "custom"] as const).map((value) => (
                <button key={value} type="button" className={`btn ghost${briefRange === value ? " selected" : ""}`} onClick={() => setBriefRange(value)}>
                  {briefRange === value && <Icon name="check" size={14} />}
                  {value === "month" ? "This month" : value === "full" ? "Full report" : "Custom scope"}
                </button>
              ))}
            </div>
            <label htmlFor="report-brief-text">Anything specific you want included?</label>
            <div className="report-brief-pickers">
              <div className="report-brief-picker">
                <span>Suggested items</span>
                <Select
                  value=""
                  ariaLabel="Suggested report items"
                  placeholder="Choose from 15 suggestions…"
                  className="report-brief-select"
                  options={REPORT_BRIEF_SUGGESTIONS.map((item) => ({ value: item, label: item }))}
                  onChange={(item) => setBriefText((current) => current.trim() ? `${current.trim()}\n${item}.` : `${item}.`)}
                />
              </div>
              <div className="report-brief-picker">
                <span>Last 10 requests</span>
                <Select
                  value=""
                  ariaLabel="Previous report requests"
                  placeholder={briefHistory.length ? "Reuse a previous request…" : "No previous requests yet"}
                  disabled={briefHistory.length === 0}
                  className="report-brief-select"
                  options={briefHistory.map((item, index) => ({ value: `${index}`, label: item }))}
                  onChange={(index) => {
                    const item = briefHistory[Number(index)];
                    if (!item) return;
                    const separator = item.indexOf(": ");
                    setBriefText(separator >= 0 ? item.slice(separator + 2) : item);
                  }}
                />
              </div>
            </div>
            <div className="field report-brief-field">
              <textarea
                id="report-brief-text"
                rows={5}
                value={briefText}
                placeholder="For example: include every learner, summarise each learner, focus on attendance, and add recommendations."
                onChange={(e) => setBriefText(e.target.value)}
              />
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
