import { LoadingIndicator } from "../components/LoadingIndicator";
import { AssessmentSubmissionStatus } from "../components/AssessmentSubmissionStatus";
import { SummativeFeedbackEditor } from "../components/SummativeFeedbackEditor";
import { SummativeAssessmentSource } from "../components/SummativeSubmissions";
import { UnitLogbookPreview } from "../components/UnitLogbookPreview";
import { handwrittenNoteImage } from "../lib/handwrittenNote";
import "./poe-layout.css";
import {
  assignmentForCourse,
  canSeeProfile,
  isAssignedStaff,
  staffRoleForCohort,
  staffRolesForCohort,
  staffRolesForProfile,
  useAssignments,
} from "../lib/assignments";
import { isAdminRole } from "../types";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import JSZip from "jszip";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { Icon } from "../icons";
import type { PoeDoc, Profile, ProgressState } from "../types";
import { loadLearnerWorkbookProgress } from "../lib/learnerWorkbookProgress";
import { supabase } from "../lib/supabase";
import { canUpholdPoeResult } from "../lib/poeModeration";
import { documentVersions } from "../lib/poeVersions";
import { TrackerReportPage } from "./TrackerReport";
import { MAX_POE_FILES, MODULES, POE_SECTIONS, POE_TOTAL } from "../data/course";
import { loadPoeDocs, loadProfiles, poeItemCount, refreshPoeReviews, useDeliveryWorkflow, usePoe, usePoeReviews } from "../store";
import { activeCourseId } from "../data/courses";
import { isEnrolledInCourse } from "../lib/courseEnrolment";
import { downloadDoc, getFileBlob, getFileUrl, uploadFile, userPrefix } from "../lib/files";
import {
  bestPoeDocs,
  bestProgress,
  canonicalProfileId,
  cloudProfileIds,
  fetchCloudLearnerData,
  remoteOnlyProfiles,
  resolveCloudLink,
  type CloudLearnerData,
} from "../lib/directory";
import { logAudit } from "../lib/audit";
import { Avatar } from "../components/Avatar";
import { FitSheet } from "../components/FitSheet";
import { Ring } from "../components/Ring";
import { Select } from "../components/Select";
import { VerdictSwitch } from "../components/VerdictSwitch";
import { ConfirmModal, Modal, PromptModal } from "../components/Modal";
import {
  PoePdfPreview,
  POE_MARK_COLORS,
  POE_MARK_PALETTE,
  type PoePdfComment,
  type PoeMarkColorId,
  type PoePdfMark,
} from "../components/PoePdfPreview";

const MAX_FILE_MB = 10;

/** Evidence uploads are limited to document / image / archive formats. */
const ALLOWED_EXTENSIONS = [
  "pdf", "xls", "xlsx", "ppt", "pptx",
  "png", "jpg", "jpeg", "webp", "heic", "gif",
  "txt", "csv", "zip",
];
const ACCEPT_ATTR = ALLOWED_EXTENSIONS.map((e) => `.${e}`).join(",");

async function previewUrl(doc: PoeDoc): Promise<string | null> {
  if (/\.pdf$/i.test(doc.name)) {
    const blob = await getFileBlob(doc);
    return blob ? URL.createObjectURL(blob) : null;
  }
  return getFileUrl(doc);
}

function fmtSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const AssessmentGuideReview = lazy(() => import("../components/LearnerAssessmentGuide").then(module => ({ default: module.LearnerAssessmentGuide })));

export function PoePage({ profile, logbookUnit, initialLearnerId, embedded = false }: { profile: Profile; logbookUnit?: string; initialLearnerId?: string; embedded?: boolean }) {
  const [evidenceUnit, setEvidenceUnit] = useState(logbookUnit ?? MODULES[0]?.units[0]?.us ?? "");
  const [guideRefresh, setGuideRefresh] = useState(0);
  const [feedbackEditorOpen, setFeedbackEditorOpen] = useState(false);
  const [reloadAnswersUnit, setReloadAnswersUnit] = useState<string | null>(null);
  const [workbookBusy, setWorkbookBusy] = useState(false);
  const [workbookProgress, setWorkbookProgress] = useState("");
  const workbookRef = useRef<HTMLDivElement>(null);
  const workbookRequest = useRef<AbortController | null>(null);
  const progressRequest = useRef(0);
  const [generatedEvidenceKind, setGeneratedEvidenceKind] = useState<"workbook" | "summative">("workbook");
  const [workbookSelection, setWorkbookSelection] = useState<string | null>(null);
  const [logbookPreviewUnit, setLogbookPreviewUnit] = useState<string | null>(null);
  const [pendingWorkbook, setPendingWorkbook] = useState(false);
  const replaceWorkbookSource = useRef(false);
  const [guideLoad, setGuideLoad] = useState<{ learnerId: string; progress: ProgressState; loading: boolean; error?: string } | null>(null);
  const workplaceSections = POE_SECTIONS.filter(section =>
    section.heading === "Unit logbooks" || /^\d+\.\s*Workplace evidence$/i.test(section.heading));
  const workplaceHeading = workplaceSections.find(section => section.heading !== "Unit logbooks")?.heading
    ?? workplaceSections[0]?.heading;
  const sections = logbookUnit
    ? POE_SECTIONS.filter(section => section.items.some(item => item.id === `unit-logbook-${logbookUnit}`))
      .map(section => ({ ...section, items: section.items.filter(item => item.id === `unit-logbook-${logbookUnit}`) }))
    : POE_SECTIONS
      .filter(section => (section.heading !== "Unit logbooks" || section.heading === workplaceHeading) && !/^\d+\.\s*(?:Knowledge assessments$|Formative assignments\b)/i.test(section.heading))
      .map(section => section.heading === workplaceHeading
        ? { ...section, heading: "Workplace Evidence", items: workplaceSections.flatMap(workplace => workplace.items) }
        : /^\d+\.\s*Summative\b/i.test(section.heading)
          ? { ...section, heading: "Summative Assessment" }
          : section);
  const [selectedSection, setSelectedSection] = useState(logbookUnit
    ? sections[0]?.heading ?? ""
    : sections.find(section => section.heading === "Summative Assessment")?.heading ?? sections[0]?.heading ?? "");
  const guideOpen = selectedSection === "Assessment Instrument";
  const assignments = useAssignments();
  const { records: deliveryRecords, transition: transitionDelivery, notify: notifyWorkflow, reopenModeration } = useDeliveryWorkflow();
  const isSuper = isAdminRole(profile.role);
  // Staff can browse assigned learners only after work reaches their workflow stage.
  const canBrowse = isSuper || isAssignedStaff(profile);
  // Cloud directory: students who sign in with their own accounts live in
  // other accounts' storage, so the browse dropdown must merge them in —
  // along with their POE document indexes — exactly like the People page.
  const [cloud, setCloud] = useState<CloudLearnerData | null>(null);
  const [directoryLoading, setDirectoryLoading] = useState(canBrowse && !!supabase);
  const [directoryError, setDirectoryError] = useState(false);
  useEffect(() => {
    if (!canBrowse || !supabase) { setDirectoryLoading(false); return; }
    let alive = true;
    setDirectoryLoading(true);
    setDirectoryError(false);
    void fetchCloudLearnerData().then((d) => {
      if (!alive) return;
      if (d) setCloud(d);
      else setDirectoryError(true);
    }).catch(() => {
      if (alive) setDirectoryError(true);
    }).finally(() => {
      if (alive) setDirectoryLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [canBrowse]);
  const localProfiles = loadProfiles();
  const remoteProfiles = canBrowse && cloud ? remoteOnlyProfiles(localProfiles, cloud.profiles) : [];
  const knownProfiles = [...localProfiles, ...(cloud?.profiles ?? [])];
  const courseRoles = staffRolesForProfile(profile, assignments, knownProfiles);
  const assessmentOnly = isAssignedStaff(profile) && !courseRoles.has("Facilitator");
  const staffAssignment = assignmentForCourse(profile, assignments, activeCourseId(), knownProfiles);
  const profileAliasesFor = (learner: Profile) => [...cloudProfileIds(learner, cloud)];
  const assignedToLearner = (learner: Profile) => {
    if (!isEnrolledInCourse(learner, activeCourseId())) return false;
    const ids = [...new Set([...profileAliasesFor(learner), learner.cloudUserId].filter((id): id is string => !!id))];
    return staffAssignment.courseIds.includes(activeCourseId()) &&
      (staffAssignment.allCohorts === true || ids.some(id => staffAssignment.learnerIds.includes(id)));
  };
  const profiles = [...localProfiles, ...remoteProfiles].filter(p => {
    // POEs belong to learners; administrator visibility must not add staff.
    if (p.role !== "Learner") return false;
    const ids = [...new Set([p.id, p.cloudUserId, ...profileAliasesFor(p)].filter((id): id is string => !!id))];
    const workflow = ids.map(id => deliveryRecords[id]).filter(Boolean)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
    const sentToRole = (role: string) => {
      if (!workflow || workflow.status === "draft") return false;
      if (role === "Assessor") return true;
      return workflow.status === "awaiting-moderation" || workflow.status === "moderated"
        || (workflow.status === "returned" && workflow.returnedTo !== "Facilitator")
        || workflow.history?.some(event => event.status === "awaiting-moderation");
    };
    if (!canSeeProfile(profile, p, assignments, knownProfiles) && !(p.role === "Learner" && assignedToLearner(p))) return false;
    if (isSuper || !isAssignedStaff(profile)) return true;
    if (p.role !== "Learner" || !assignedToLearner(p)) return false;
    if (staffAssignment.allCohorts === true) return true;
    const roles = staffRolesForCohort(profile, p.cohortId, assignments, knownProfiles);
    if (roles.has("Facilitator")) return true;
    if (roles.has("Moderator")) return sentToRole("Moderator");
    if (roles.has("Assessor")) return sentToRole("Assessor");
    return false;
  }).sort((a, b) =>
    a.id === profile.id
      ? -1
      : b.id === profile.id
        ? 1
        : a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
  );
  const [viewId, setViewId] = useState(initialLearnerId ?? profile.id);
  const safeViewId = profiles.some(p => p.id === viewId) ? viewId : profiles[0]?.id ?? profile.id;
  const viewing = profiles.find((p) => p.id === safeViewId) ?? profile;
  const canonicalViewId = canonicalProfileId(viewing, cloud);
  const profileAliases = profileAliasesFor(viewing);
  if (!profileAliases.includes(safeViewId)) profileAliases.push(safeViewId);
  const viewingIds = [...new Set([...profileAliases, viewing.cloudUserId].filter((id): id is string => !!id))];
  const assignedToViewing = (isAssignedStaff(profile) || isSuper) &&
    staffAssignment.courseIds.includes(activeCourseId()) &&
    (staffAssignment.allCohorts === true || viewingIds.some(id => staffAssignment.learnerIds.includes(id)));
  const viewingRoles = staffRolesForCohort(profile, viewing.cohortId, assignments, knownProfiles);
  const effectiveRole = viewing.role === "Learner" && assignedToViewing
    ? viewingRoles.has(profile.role) && (profile.role === "Assessor" || profile.role === "Moderator")
      ? profile.role
      : viewingRoles.has("Moderator")
      ? "Moderator"
      : viewingRoles.has("Assessor")
        ? "Assessor"
        : staffRoleForCohort(profile, viewing.cohortId, assignments, knownProfiles) ?? profile.role
    : profile.role;
  // Assigned assessors and moderators must be able to inspect the source evidence.
  const canDownload = safeViewId === profile.id || isSuper || assignedToViewing;

  const { docs: ownDocs, saveDoc, removeDoc } = usePoe(safeViewId);
  // Documents a cloud-account student uploaded under their own account are
  // not in this account's storage — pull them from the directory. Documents
  // stored locally win on key collisions; a locally-managed profile with its
  // own uploads keeps using the local copy (mirrors the People page).
  const sourceDocs: Record<string, PoeDoc> = { ...bestPoeDocs(viewing, cloud), ...ownDocs };
  const { reviews, setReview, clearReview, setModeration, clearModeration, setStamp, clearStamp, saveEvidenceVersion } = usePoeReviews();
  // Assessment decisions belong to the assessor. Moderators review the
  // completed assessment from the Programme Delivery Tracker.
  const assignedAssessor = viewingRoles.has("Assessor") && effectiveRole === "Assessor" && viewing.role === "Learner" &&
    assignedToViewing;
  const canModerate = viewingRoles.has("Moderator") && effectiveRole === "Moderator" &&
    viewing.role === "Learner" && assignedToViewing;
  const viewReviews = Object.fromEntries(
    profileAliases.flatMap(id => Object.entries(reviews[id] ?? {}))
      .sort(([, a], [, b]) => Date.parse(a.at) - Date.parse(b.at))
  );
  const reviewLearnerId = (itemId: string) =>
    profileAliases.filter(id => !!reviews[id]?.[itemId]).sort((a, b) => Date.parse(reviews[b][itemId].at) - Date.parse(reviews[a][itemId].at))[0] ?? canonicalViewId;
  const deliveryRecord = profileAliases.map(id => deliveryRecords[id]).filter(Boolean)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
  const workflowLearnerId = deliveryRecord?.learnerId ?? canonicalViewId;
  const needsCorrection = (itemId: string) => {
    const review = viewReviews[itemId];
    return deliveryRecord?.status === "returned" && !!review?.correction && !review.correction.resolvedAt;
  };
  const canReview = assignedAssessor && (deliveryRecord?.status === "awaiting-assessment" || (deliveryRecord?.status === "returned" && deliveryRecord.returnedTo !== "Facilitator"));
  const moderationEditable = canModerate && deliveryRecord?.status === "awaiting-moderation";
  const moderationStatusMessage = !canModerate
    ? "You are not assigned to moderate this learner in this cohort and qualification."
    : deliveryRecord?.status === "moderated"
      ? "Moderation is complete. These decisions are read-only."
      : deliveryRecord?.status === "returned" && deliveryRecord.returnedTo === "Assessor"
        ? "This submission was returned to the assessor for correction and must be resubmitted for moderation."
        : deliveryRecord?.status === "returned" && deliveryRecord.returnedTo === "Facilitator"
          ? "This submission was returned to the facilitator for correction and must be resubmitted for assessment."
          : "The assessor must submit this learner's assessment for moderation in the Programme Delivery Tracker first.";
  const facilitatorCorrection = (isSuper || (assignedToViewing && viewingRoles.has("Facilitator"))) && deliveryRecord?.status === "returned" && deliveryRecord.returnedTo === "Facilitator";
  const canEdit = facilitatorCorrection || ((safeViewId === profile.id || isSuper || (assignedToViewing && viewingRoles.has("Facilitator"))) && (!deliveryRecord || deliveryRecord.status === "draft"));
  const staffEvidenceUpload = canEdit && safeViewId !== profile.id;
  const canEditAssessmentFeedback = canReview || isSuper || (canEdit && assignedToViewing && viewingRoles.has("Facilitator"));
  const readOnly = !canEdit;
  useEffect(() => {
    if ((!guideOpen && selectedSection !== "Summative Assessment" && !logbookPreviewUnit) || viewing.role !== "Learner" || !(safeViewId === profile.id || isSuper || assignedToViewing)) return;
    let alive = true;
    const progressRequestId = ++progressRequest.current;
    const baseline = bestProgress(viewing, cloud);
    setGuideLoad({ learnerId: safeViewId, progress: baseline, loading: !!supabase });
    if (!supabase) return;
    // Fetch this learner directly rather than relying on the bulk directory's
    // row limit or the snapshot cached when the assessor first opened the page.
    void loadLearnerWorkbookProgress(viewing, cloud).then(saved => {
      if (alive && progressRequestId === progressRequest.current) setGuideLoad({ learnerId: safeViewId, progress: saved, loading: false });
    }).catch(error => {
      if (alive && progressRequestId === progressRequest.current) setGuideLoad({ learnerId: safeViewId, progress: baseline, loading: false,
        error: error instanceof Error ? error.message : "The learner's saved workbook could not be loaded." });
    });
    return () => { alive = false; };
  }, [guideOpen, selectedSection, logbookPreviewUnit, safeViewId, profile.id, cloud, isSuper, assignedToViewing, guideRefresh]);
  const docs: Record<string, PoeDoc> = { ...sourceDocs, ...Object.fromEntries(Object.entries(viewReviews).flatMap(([key, review]) => [...(review.evidence ? [[key, review.evidence]] : []), ...Object.entries(review.evidenceFiles ?? {})])) };
  const reviewedCount = Object.values(viewReviews).filter((r) => !!r.status).length;
  const competentCount = Object.values(viewReviews).filter((r) => r.status === "competent").length;
  const fileRef = useRef<HTMLInputElement>(null);
  const [pendingItem, setPendingItem] = useState<string | null>(null);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nycItem, setNycItem] = useState<string | null>(null);
  const [moderationNotes, setModerationNotes] = useState<Record<string, string>>({});
  const [pendingModeration, setPendingModeration] = useState<Record<string, "confirmed" | "returned" | null>>({});
  const [moderationSubmitConfirmOpen, setModerationSubmitConfirmOpen] = useState(false);
  const [preview, setPreview] = useState<{ doc: PoeDoc; originalDoc: PoeDoc; itemId: string; documentKey: string; url: string; historical?: boolean } | null>(null);
  const [stampedPreview, setStampedPreview] = useState<{ blob: Blob; url: string } | null>(null);
  const [placingCheckmark, setPlacingCheckmark] = useState(false);
  const [handwritingEnabled, setHandwritingEnabled] = useState(false);
  const [placingComment, setPlacingComment] = useState(false);
  const [commentComposerOpen, setCommentComposerOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState("");
  const [selectedMarkColor, setSelectedMarkColor] = useState<PoeMarkColorId>(
    effectiveRole === "Moderator" ? "swatchGreen" : "swatchRed"
  );
  useEffect(() => {
    setSelectedMarkColor(effectiveRole === "Moderator" ? "swatchGreen" : "swatchRed");
  }, [effectiveRole]);
  const [markActionFeedback, setMarkActionFeedback] = useState("");
  const markLabel = "checkmarks and crosses";
  const [pdfMarks, setPdfMarks] = useState<PoePdfMark[]>([]);
  const [markUndo, setMarkUndo] = useState<{ marks: PoePdfMark[]; comments: PoePdfComment[] }[]>([]);
  const [markRedo, setMarkRedo] = useState<{ marks: PoePdfMark[]; comments: PoePdfComment[] }[]>([]);
  function editMarks(next: PoePdfMark[]) {
    setAnnotationDirty(true);
    setMarkUndo(history => [...history, { marks: pdfMarks, comments: pdfComments }]);
    setMarkRedo([]);
    setPdfMarks(next);
  }
  const [pdfComments, setPdfComments] = useState<PoePdfComment[]>([]);
  function editComments(next: PoePdfComment[]) {
    setMarkUndo(history => [...history, {marks:pdfMarks, comments:pdfComments}]);
    setMarkRedo([]);
    setAnnotationDirty(true);
    setPdfComments(next);
  }
  const [gradeEarned, setGradeEarned] = useState("");
  const [gradePossible, setGradePossible] = useState("");
  const [removingMarks, setRemovingMarks] = useState(false);
  const [annotationDirty, setAnnotationDirty] = useState(false);
  const [annotationSource, setAnnotationSource] = useState<PoeDoc | null>(null);
  const [stampBusy, setStampBusy] = useState(false);
  const [confirmCohortDownload, setConfirmCohortDownload] = useState(false);
  const [cohortDownloadBusy, setCohortDownloadBusy] = useState(false);

  useEffect(() => {
    workbookRequest.current?.abort();
    setWorkbookBusy(false);
    setWorkbookProgress("");
    setPendingModeration({});
    setModerationSubmitConfirmOpen(false);
    setWorkbookSelection(null);
    setPendingWorkbook(false);
    setPreview(null);
  }, [viewing.id]);

  useEffect(() => () => workbookRequest.current?.abort(), []);

  function closeWorkbookPreview() {
    workbookRequest.current?.abort();
    setWorkbookBusy(false);
    setWorkbookProgress("");
    setPendingWorkbook(false);
    replaceWorkbookSource.current = false;
    setWorkbookSelection(null);
    setPreview(null);
  }

  function selectEvidenceSection(heading: string) {
    if (stampBusy || (annotationSource ? annotationDirty : pdfMarks.length || pdfComments.length)) {
      setError("Finish and save your annotations before switching evidence sections.");
      return;
    }
    closeWorkbookPreview();
    setLogbookPreviewUnit(null);
    setSelectedSection(heading);
  }

  useEffect(() => {
    if (!preview && !workbookSelection) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector('[role="dialog"]')) {
        closeWorkbookPreview();
        setStampedPreview(null);
        setPlacingCheckmark(false);
        setPlacingComment(false);
        setHandwritingEnabled(false);
        setCommentComposerOpen(false);
        setCommentDraft("");
        setMarkActionFeedback("");
        setPdfMarks([]);
        setMarkUndo([]);
        setMarkRedo([]);
        setPdfComments([]);
      }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [preview, workbookSelection]);

  useEffect(() => () => {
    if (stampedPreview) URL.revokeObjectURL(stampedPreview.url);
  }, [stampedPreview]);

  useEffect(() => {
    const url = preview?.url;
    return () => {
      if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
    };
  }, [preview?.url]);

  async function openWorkbookAssessment(replace = false) {
    const itemId = `unit-${generatedEvidenceKind}-${evidenceUnit}`;
    const existing = docs[itemId];
    if (existing && !replace) { await previewDoc(existing, itemId, undefined, itemId, false, workbookRequest.current?.signal); return; }
    if (!(canReview || (generatedEvidenceKind === "summative" && canEditAssessmentFeedback)) || !workbookRef.current || guideLoad?.loading || guideLoad?.error || guideLoad?.learnerId !== safeViewId) return;
    const request = workbookRequest.current ?? new AbortController();
    workbookRequest.current = request;
    const { signal } = request;
    if (signal.aborted) return;
    setWorkbookBusy(true); setError(null);
    try {
      const { workbookAssessmentPdf } = await import("../lib/workbookAssessmentPdf");
      signal.throwIfAborted();
      const source = workbookRef.current?.querySelector<HTMLElement>(".learner-assessment-readonly");
      if (!source) throw new Error("Wait for the completed workbook to load.");
      const file = await workbookAssessmentPdf(source, viewing.name, evidenceUnit, message => { if (!signal.aborted) setWorkbookProgress(message); }, signal, generatedEvidenceKind);
      signal.throwIfAborted();
      setWorkbookProgress("Uploading workbook PDF...");
      const doc = await uploadFile(`shared/poe-workbooks/${canonicalViewId}/${itemId}`, file, percent => { if (!signal.aborted) setWorkbookProgress(`Uploading workbook PDF... ${percent}%`); });
      signal.throwIfAborted();
      setWorkbookProgress("Saving workbook record...");
      await saveEvidenceVersion(profile, reviewLearnerId(itemId), itemId, doc, existing);
      logAudit(profile, "poe.upload", `Saved completed ${generatedEvidenceKind} assessment copy for US ${evidenceUnit}`, { id: viewing.id, name: viewing.name });
      if (!signal.aborted) await previewDoc(doc, itemId, undefined, itemId, true, signal);
    } catch (reason) {
      if (reason instanceof Error && reason.message === "The original workbook pages are not available yet. Refresh and try again.") return;
      if (!signal.aborted) setError(reason instanceof Error ? reason.message : "The workbook assessment copy could not be created.");
    } finally {
      if (workbookRequest.current === request) { setWorkbookBusy(false); setWorkbookProgress(""); }
    }
  }

  async function selectWorkbook(unitId: string, kind: "workbook" | "summative" = "workbook", regenerate = false) {
    if (stampBusy || workbookBusy) return;
    if (annotationSource ? annotationDirty : pdfMarks.length || pdfComments.length) {
      setError("Finish and save your annotations before opening another workbook."); return;
    }
    workbookRequest.current?.abort();
    const request = new AbortController();
    workbookRequest.current = request;
    setPendingWorkbook(false);
    setGeneratedEvidenceKind(kind);
    setEvidenceUnit(unitId); setWorkbookSelection(unitId); setPreview(null); setError(null);
    const itemId = `unit-${kind}-${unitId}`;
    // Check persisted evidence before deciding to build a copy: the table may
    // still have an older review snapshot after an upload or cloud refresh.
    const progressRequestId = ++progressRequest.current;
    setGuideLoad({ learnerId: safeViewId, progress: bestProgress(viewing, cloud), loading: true });
    let freshReviews: typeof reviews;
    try {
      const [latestReviews, latestProgress] = await Promise.all([
        refreshPoeReviews(), loadLearnerWorkbookProgress(viewing, cloud),
      ]);
      if (request.signal.aborted || progressRequestId !== progressRequest.current) return;
      freshReviews = latestReviews;
      setGuideLoad({ learnerId: safeViewId, progress: latestProgress, loading: false });
    } catch (reason) {
      if (request.signal.aborted || progressRequestId !== progressRequest.current) return;
      const message = reason instanceof Error ? reason.message : "The student's saved answers could not be loaded. Please try again.";
      setGuideLoad({ learnerId: safeViewId, progress: bestProgress(viewing, cloud), loading: false, error: message });
      setError(message);
      return;
    }
    if (request.signal.aborted) return;
    const saved = profileAliases.map(id => freshReviews[id]?.[itemId]).filter((value): value is NonNullable<typeof value> => !!value)
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).at(-1);
    const existing = saved?.evidenceFiles?.[itemId] ?? saved?.evidence ?? docs[itemId];
    // Upgrade unreviewed generated copies without changing signed evidence.
    const refreshCover = canReview && kind === "workbook" && !!existing && /-original-layout-v[23]\.pdf$/i.test(existing.name)
      && !saved?.status && !saved?.assessmentStamp && !saved?.moderationStamp;
    const refreshAnswers = kind === "summative" && !!existing && /-completed-summative-assessment-original-layout-v\d+\.pdf$/i.test(existing.name)
      && !saved?.status && !saved?.assessmentStamp && !saved?.moderationStamp;
    if (!regenerate && !refreshCover && !refreshAnswers && existing && (kind === "summative" || /-original-layout-v[234]\.pdf$/i.test(existing.name))) { setPendingWorkbook(false); await previewDoc(existing, itemId, undefined, itemId, false, request.signal); }
    else { replaceWorkbookSource.current = !!existing; setPreview(null); setPendingWorkbook(canReview || (kind === "summative" && canEditAssessmentFeedback)); }
  }

  async function previewDoc(doc: PoeDoc, itemId: string, versionDoc?: PoeDoc, documentKey = itemId, useNewSource = false, signal?: AbortSignal) {
    if (signal?.aborted) return;
    if (stampBusy) { setError("Wait for the current PDF to finish saving before opening another document."); return; }
    if (annotationSource ? annotationDirty : pdfMarks.length || pdfComments.length) {
      setError("Finish and save your annotations before switching versions.");
      return;
    }
    setError(null);
    const freshReviews = await refreshPoeReviews();
    if (signal?.aborted) return;
    const review = profileAliases.map(id => freshReviews[id]?.[itemId]).filter((value): value is NonNullable<typeof value> => !!value)
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).at(-1);
    const refreshedDoc = review?.evidenceFiles?.[documentKey] ?? (documentKey === itemId ? review?.evidence : undefined);
    const originalDoc = useNewSource || (itemId.startsWith("unit-workbook-") && /-original-layout-v[234]\.pdf$/i.test(doc.name) && !/-original-layout-v[234]\.pdf$/i.test(refreshedDoc?.name ?? ""))
      ? doc : refreshedDoc ?? doc;
    // Never reopen the retired text reconstruction as the current workbook,
    // including through cloud refreshes or generic evidence-view controls.
    if (!versionDoc && itemId.startsWith("unit-workbook-") && !/-original-layout-v[234]\.pdf$/i.test(originalDoc.name)) {
      setGeneratedEvidenceKind("workbook");
      setEvidenceUnit(itemId.slice("unit-workbook-".length));
      setWorkbookSelection(itemId.slice("unit-workbook-".length));
      replaceWorkbookSource.current = true;
      setPreview(null); setPendingWorkbook(canReview);
      return;
    }
    const matchingStamp = (review?.stampDocumentKey ?? itemId) === documentKey;
    const stampedDoc = !useNewSource && matchingStamp ? review?.moderationStamp ?? review?.assessmentStamp : undefined;
    const safeStampedDoc = itemId.startsWith("unit-workbook-") && stampedDoc && !/-original-layout-v[234]/i.test(stampedDoc.name) ? undefined : stampedDoc;
    const displayDoc = versionDoc ?? safeStampedDoc ?? originalDoc;
    let resolvedUrl: string | null;
    try {
      resolvedUrl = await previewUrl(displayDoc);
    } catch (reason) {
      if (!signal?.aborted) setError(reason instanceof Error ? reason.message : "The PDF could not be loaded.");
      return;
    }
    if (signal?.aborted) {
      if (resolvedUrl?.startsWith("blob:")) URL.revokeObjectURL(resolvedUrl);
      return;
    }
    if (!resolvedUrl) {
      setError(`Could not open ${doc.name}. Please try downloading it instead.`);
      return;
    }
    setStampedPreview(null);
    setPlacingCheckmark(false);
    setPlacingComment(false);
    setHandwritingEnabled(false);
    setCommentComposerOpen(false);
    setCommentDraft("");
    setMarkActionFeedback("");
    setPdfMarks([]);
    setMarkUndo([]);
    setMarkRedo([]);
    setPdfComments([]);
    setRemovingMarks(false);
    setAnnotationSource(null);
    const returnedGrade = !versionDoc && canReview && review?.correction?.to === "Assessor" && !review.correction.resolvedAt
      ? documentVersions(review, originalDoc, itemId, documentKey).filter(version => version.role === "Assessor" && version.doc.grade).at(-1)?.doc.grade
      : undefined;
    const workingGrade = displayDoc.grade ?? returnedGrade;
    setGradeEarned(workingGrade ? String(workingGrade.earned) : "");
    setGradePossible(workingGrade ? String(workingGrade.possible) : "");
    setPreview({ doc: displayDoc, originalDoc, itemId, documentKey, url: resolvedUrl, historical: !!versionDoc });
  }

  async function stampPreviewPdf(marksToStamp = pdfMarks, commentsToStamp = pdfComments, updateExistingStamp = false, keepEditing = false) {
    if (preview?.historical || !(canReview || moderationEditable)) return;
    if (!preview || !/\.pdf$/i.test(preview.doc.name)) {
      setError("Signature stamps can only be placed on PDF documents.");
      return;
    }
    const grade = (gradeEarned !== "" || gradePossible !== "")
      ? { earned: Number(gradeEarned), possible: Number(gradePossible) }
      : undefined;
    if (grade && (gradeEarned === "" || gradePossible === "" || !Number.isFinite(grade.earned) || !Number.isFinite(grade.possible) || grade.possible <= 0 || grade.earned < 0 || grade.earned > grade.possible)) {
      setError("Enter marks earned from 0 up to the total, and a total greater than 0.");
      return;
    }
    if (annotationSource || JSON.stringify(grade) !== JSON.stringify(preview.doc.grade)) updateExistingStamp = false;
    const rebuild = !updateExistingStamp && !annotationSource && previewHasCurrentStamp ? preview.doc.annotations : undefined;
    if (rebuild) {
      marksToStamp = [...rebuild.marks, ...marksToStamp];
      commentsToStamp = [...rebuild.comments, ...commentsToStamp];
    }
    setStampBusy(true);
    setMarkActionFeedback(updateExistingStamp ? "Saving annotations to the stamped PDF…" : "");
    setError(null);
    try {
      const freshReviews = await refreshPoeReviews();
      const stampLearnerId = profileAliases.filter(id => !!freshReviews[id]?.[preview.itemId]).sort((a, b) => Date.parse(freshReviews[b][preview.itemId].at) - Date.parse(freshReviews[a][preview.itemId].at))[0] ?? canonicalViewId;
      const review = profileAliases.map(id => freshReviews[id]?.[preview.itemId]).filter((value): value is NonNullable<typeof value> => !!value)
        .sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).at(-1);
      if (effectiveRole === "Moderator" && !review) throw new Error("The assessment decision is not available yet.");
      const registrationNumber = profile.registrationNumber?.trim();
      if (!registrationNumber) {
        throw new Error("Add your registration number to your profile before placing the stamp.");
      }
      if (effectiveRole === "Moderator" && (!review?.assessmentStamp || (review.stampDocumentKey ?? preview.itemId) !== preview.documentKey)) {
        throw new Error("The assessor stamp has not synchronized yet. Refresh and reopen this PDF before moderating it.");
      }
      if (preview.itemId.startsWith("unit-workbook-") && effectiveRole === "Moderator" && !/-original-layout-v[234]/i.test(review?.assessmentStamp?.name ?? "")) {
        throw new Error("The original workbook must be assessed before it can be stamped for moderation.");
      }
      const sourceDoc = annotationSource ?? rebuild?.source ?? (effectiveRole === "Moderator"
        ? review!.assessmentStamp!
        : preview.originalDoc);
      const source = updateExistingStamp && stampedPreview
        ? stampedPreview.blob
        : await getFileBlob(updateExistingStamp ? preview.doc : sourceDoc);
      if (!source) throw new Error("The PDF could not be loaded.");
      const pdf = await PDFDocument.load(await source.arrayBuffer());
      const pdfPages = pdf.getPages();
      const commentFont = await pdf.embedFont(StandardFonts.Helvetica);
      for (const comment of commentsToStamp) {
        const page = pdfPages[comment.pageNumber - 1];
        const color = POE_MARK_COLORS.find((option) => option.id === comment.colorId);
        if (!page) throw new Error("The marked PDF pages do not match. Reopen the document and try again.");
        if (!color) throw new Error("The selected comment colour is not available.");
        const [red, green, blue] = color.rgb;
        if (comment.handwritten) {
          const note = await handwrittenNoteImage(comment.text, color.hex, Math.max(40, Math.min(220, page.getWidth() - comment.x - 12)));
          const image = await pdf.embedPng(note.data);
          const height = Math.min(note.height, comment.y - 8);
          page.drawImage(image, {x:comment.x, y:comment.y - height, width:note.width, height});
          continue;
        }
        page.drawText(comment.text, {
          x: comment.x,
          y: comment.y,
          size: 11,
          font: commentFont,
          color: rgb(red, green, blue),
          maxWidth: Math.max(40, Math.min(220, page.getWidth() - comment.x - 12)),
          lineHeight: 14,
        });
      }
      for (const mark of marksToStamp) {
        const page = pdfPages[mark.pageNumber - 1];
        const color = POE_MARK_COLORS.find((option) => option.id === mark.colorId);
        if (!page) throw new Error("The marked PDF pages do not match. Reopen the document and try again.");
        if (!color) throw new Error("The selected annotation colour is not available.");
        const [red, green, blue] = color.rgb;
        for (let index = 1; index < mark.points.length; index += 1) {
          if (mark.kind === "cross" && index === 2) continue;
          page.drawLine({
            start: mark.points[index - 1],
            end: mark.points[index],
            thickness: mark.thickness,
            color: rgb(red, green, blue),
          });
        }
      }
      if (!updateExistingStamp) {
        const page = pdf.getPages()[pdf.getPageCount() - 1];
        const { width } = page.getSize();
        const isModeratorStamp = effectiveRole === "Moderator";
        const stampGap = 12;
        const stampWidth = Math.min(250, (width - 48 - stampGap) / 2);
        const stampHeight = 98;
        const assessorX = 24;
        const x = isModeratorStamp ? assessorX + stampWidth + stampGap : assessorX;
        const y = 24;
        const stampColor = isModeratorStamp ? rgb(0.08, 0.45, 0.22) : rgb(0.78, 0.08, 0.08);
        const stampHeading = isModeratorStamp ? "INTERNALLY MODERATED" : "ASSESSED AND VERIFIED";
        const stampRole = isModeratorStamp ? "Internal moderator signature" : "Assessor signature";
        const bodyFont = await pdf.embedFont(StandardFonts.Helvetica);
        const boldFont = await pdf.embedFont(StandardFonts.HelveticaBold);

        page.drawRectangle({ x, y, width: stampWidth, height: stampHeight, color: rgb(1, 1, 1), borderColor: stampColor, borderWidth: 1.4, opacity: 0.94 });
        page.drawText(stampHeading, { x: x + 12, y: y + 78, size: 10.5, font: boldFont, color: stampColor });

        if (profile.signatureImage) {
          const signatureBytes = await fetch(profile.signatureImage).then((response) => response.arrayBuffer());
          const signature = /^data:image\/jpe?g/i.test(profile.signatureImage)
            ? await pdf.embedJpg(signatureBytes)
            : await pdf.embedPng(signatureBytes);
          const scaled = signature.scaleToFit(108, 42);
          page.drawImage(signature, { x: x + 11, y: y + 27, width: scaled.width, height: scaled.height });
        } else {
          page.drawText(profile.name, { x: x + 12, y: y + 42, size: 14, font: boldFont, color: rgb(0.12, 0.12, 0.12), maxWidth: 105 });
        }

        const stampedAt = new Date();
        const stampDate = new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", day: "2-digit", month: "2-digit", year: "numeric" }).format(stampedAt);
        const stampTime = new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(stampedAt);
        page.drawText(`Signed by: ${profile.name}`, { x: x + 132, y: y + 54, size: 8, font: bodyFont, color: rgb(0.12, 0.12, 0.12), maxWidth: stampWidth - 142 });
        page.drawText(`Reg. No: ${registrationNumber}`, { x: x + 132, y: y + 40, size: 8, font: bodyFont, color: rgb(0.12, 0.12, 0.12), maxWidth: stampWidth - 142 });
        page.drawText(`Date: ${stampDate}`, { x: x + 132, y: y + 26, size: 8, font: bodyFont, color: rgb(0.12, 0.12, 0.12) });
        page.drawText(`Time: ${stampTime} SAST`, { x: x + 132, y: y + 12, size: 8, font: bodyFont, color: rgb(0.12, 0.12, 0.12) });
        if (grade) {
          const percentage = Math.round(grade.earned / grade.possible * 10000) / 100;
          page.drawText(`Grade: ${grade.earned}/${grade.possible} (${percentage}%)`, { x: x + 12, y: y + 64, size: 9, font: boldFont, color: stampColor });
        }
        page.drawText(stampRole, { x: x + 12, y: y + 10, size: 7, font: bodyFont, color: rgb(0.35, 0.35, 0.35) });
      }

      const bytes = await pdf.save();
      const output = new Uint8Array(bytes.byteLength);
      output.set(bytes);
      const blob = new Blob([output.buffer], { type: "application/pdf" });
      const stampedName = preview.originalDoc.name.replace(/\.pdf$/i, effectiveRole === "Moderator" ? "-moderated.pdf" : "-assessed.pdf");
      const sharedDoc = await uploadFile(
        `shared/poe-stamps/${canonicalViewId}/${preview.itemId}/${effectiveRole.toLowerCase()}`,
        new File([blob], stampedName, { type: "application/pdf" })
      );
      const previousAnnotations = updateExistingStamp ? preview.doc.annotations : undefined;
      sharedDoc.grade = grade;
      sharedDoc.annotations = {
        source: previousAnnotations?.source ?? (updateExistingStamp ? preview.doc : sourceDoc),
        marks: [...(previousAnnotations?.marks ?? []), ...marksToStamp],
        comments: [...(previousAnnotations?.comments ?? []), ...commentsToStamp],
      };
      await setStamp(profile, stampLearnerId, preview.itemId, effectiveRole === "Moderator" ? "Moderator" : "Assessor", sharedDoc, preview.originalDoc, preview.documentKey);
      setPreview(current => current ? { ...current, doc: sharedDoc } : current);
      setAnnotationDirty(false);
      if (keepEditing) {
        setMarkActionFeedback("Mark changes saved automatically.");
      } else {
        const url = URL.createObjectURL(blob);
        setStampedPreview({ blob, url });
        setPdfMarks([]);
        setMarkUndo([]);
        setMarkRedo([]);
        setPdfComments([]);
        setAnnotationSource(null);
        setRemovingMarks(false);
        setMarkActionFeedback(updateExistingStamp ? "Annotations saved to the stamped PDF." : "Stamp saved. The signed PDF is shown below.");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The PDF stamp could not be created.");
    } finally {
      setStampBusy(false);
    }
  }

  function downloadPreview() {
    if (!preview) return;
    if (!stampedPreview) {
      void downloadDoc(preview.doc);
      return;
    }
    const link = document.createElement("a");
    link.href = stampedPreview.url;
    link.download = preview.doc.name.replace(/\.pdf$/i, "-signed.pdf");
    link.click();
  }

  async function removePreviewStamp() {
    if (!preview || preview.historical || stampBusy || !(canReview || moderationEditable)) return;
    setStampBusy(true);
    setError(null);
    try {
      const role = effectiveRole === "Moderator" ? "Moderator" : "Assessor";
      await clearStamp(reviewLearnerId(preview.itemId), preview.itemId, role);
      const fallback = role === "Moderator"
        ? viewReviews[preview.itemId]?.assessmentStamp ?? preview.originalDoc
        : preview.originalDoc;
      const url = await previewUrl(fallback);
      if (!url) throw new Error("The PDF could not be loaded.");
      setStampedPreview(null);
      setPreview({ ...preview, doc: fallback, url });
      setMarkActionFeedback(`${role} stamp removed.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The PDF stamp could not be removed.");
    } finally {
      setStampBusy(false);
    }
  }

  const done = poeItemCount(docs);
  const finalItems = POE_SECTIONS.flatMap(section => section.items).filter(item =>
    Object.keys(docs).some(key => key === item.id || key.startsWith(`${item.id}__`))
  );
  const finalOutcome = deliveryRecord?.status === "moderated" && done > 0 && finalItems.length === done
    && finalItems.every(item => {
      const review = viewReviews[item.id];
      return !!review?.status
        && (review.status === "competent" || review.status === "nyc")
        && !!review.assessmentStamp
        && !!review.moderationStamp
        && review.moderation?.status === "confirmed";
    })
    ? finalItems.some(item => viewReviews[item.id]?.status === "nyc")
      ? "Not yet competent"
      : "Competent"
    : null;

  /** All files uploaded for an item, oldest key first (multi-file keys use "id__n"). */
  const filesFor = (itemId: string) =>
    Object.entries(docs)
      .filter(([k]) => k === itemId || k.startsWith(`${itemId}__`))
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
      .map(([key, doc]) => ({ key, doc }));

  function recordAssessmentDecision(itemId: string, status: "competent" | "nyc", note?: string) {
    if (!canReview) return;
    setReview(profile, reviewLearnerId(itemId), itemId, status, note);
  }

  function toggleItemModeration(itemId: string, status: "confirmed" | "returned") {
    if (!moderationEditable) return;
    if (status === "confirmed" && !canUpholdPoeResult(viewReviews[itemId])) return;
    const savedStatus = viewReviews[itemId]?.moderation?.status ?? null;
    setPendingModeration(current => {
      const hasPending = Object.prototype.hasOwnProperty.call(current, itemId);
      const selectedStatus = hasPending ? current[itemId] : savedStatus;
      const next = { ...current };
      if (selectedStatus === status) {
        if (hasPending && savedStatus !== status) delete next[itemId];
        else next[itemId] = null;
      } else {
        next[itemId] = status;
      }
      return next;
    });
    setError(null);
  }

  function openModerationSubmitConfirmation() {
    const changes = Object.entries(pendingModeration);
    if (!changes.length) return;
    const missingNote = changes.find(([itemId, status]) =>
      status === "returned" && !(moderationNotes[itemId]?.trim() ?? viewReviews[itemId]?.moderation?.note?.trim() ?? "")
    );
    if (missingNote) {
      const itemLabel = POE_SECTIONS.flatMap(section => section.items).find(item => item.id === missingNote[0])?.label ?? missingNote[0];
      setError(`Record the corrective action required for ${itemLabel} before submitting moderation.`);
      return;
    }
    setError(null);
    setModerationSubmitConfirmOpen(true);
  }

  function submitPendingModeration() {
    if (!moderationEditable || !Object.keys(pendingModeration).length) return;
    if (Object.entries(pendingModeration).some(([itemId, status]) => status === "confirmed" && !canUpholdPoeResult(viewReviews[itemId]))) {
      setError("Complete marking and save the assessor and moderator stamps before upholding a result.");
      setModerationSubmitConfirmOpen(false);
      return;
    }
    const completionRecipients = knownProfiles.filter(person => {
      const roles = staffRolesForCohort(person, viewing.cohortId, assignments, knownProfiles);
      if (!roles.has("Facilitator") && !roles.has("Assessor")) return false;
      const assigned = assignmentForCourse(person, assignments, activeCourseId(), knownProfiles);
      const ids = [person.id, person.cloudUserId].filter((id): id is string => !!id);
      return assigned.courseIds.includes(activeCourseId()) && (assigned.allCohorts === true || viewingIds.some(id => assigned.learnerIds.includes(id))) && ids.length > 0;
    });
    const recipients = [...new Set(completionRecipients.flatMap(person => [person.id, person.cloudUserId].filter((id): id is string => !!id)))];
    let clearedExistingDecision = false;
    const returnedNotes: string[] = [];
    for (const [itemId, status] of Object.entries(pendingModeration)) {
      if (status === null) {
        if (viewReviews[itemId]?.moderation) {
          clearModeration(reviewLearnerId(itemId), itemId);
          clearedExistingDecision = true;
        }
        continue;
      }
      const note = moderationNotes[itemId]?.trim() ?? viewReviews[itemId]?.moderation?.note?.trim() ?? "";
      const itemLabel = POE_SECTIONS.flatMap(section => section.items).find(item => item.id === itemId)?.label ?? itemId;
      setModeration(profile, reviewLearnerId(itemId), itemId, status, note || undefined);
      if (status === "returned") {
        notifyWorkflow(profile, canonicalViewId, recipients,
          `Moderation correction: ${itemLabel}`,
          `${profile.name} returned ${viewing.name}'s evidence item to the assessor: ${note}`);
        returnedNotes.push(`${itemLabel}: ${note}`);
      }
    }
    const assessedItemIds = POE_SECTIONS.flatMap(section => section.items)
      .filter(item => filesFor(item.id).length > 0 && !!viewReviews[item.id])
      .map(item => item.id);
    const outcomes = assessedItemIds.map(id => Object.prototype.hasOwnProperty.call(pendingModeration, id)
      ? pendingModeration[id]
      : viewReviews[id]?.moderation?.status);
    if (clearedExistingDecision) {
      reopenModeration(profile, workflowLearnerId);
    } else if (outcomes.includes("returned")) {
      transitionDelivery(profile, workflowLearnerId, "returned", returnedNotes.join("\n") || undefined, recipients,
        "Moderation returned for correction",
        `${profile.name} completed moderation for ${viewing.name}. One or more evidence items require correction.`, { learnerAliases: profileAliases });
    }
    setPendingModeration({});
    setModerationSubmitConfirmOpen(false);
    setError(null);
  }

  function saveModerationNote(itemId: string) {
    const moderation = viewReviews[itemId]?.moderation;
    if (!moderationEditable || !moderation) return;
    const note = moderationNotes[itemId]?.trim() ?? moderation.note ?? "";
    if (moderation.status === "returned" && !note) { setError("A corrective-action note is required for a referred result."); return; }
    setModeration(profile, reviewLearnerId(itemId), itemId, moderation.status, note || undefined);
    setError(null);
  }

  async function downloadAll() {
    const zip = new JSZip();
    const clean = (s: string) => s.replace(/[\\/:*?"<>|]/g, "-").trim();
    const learnerFolder = clean(viewing.name) || "Learner";
    for (const sec of POE_SECTIONS) {
      for (const item of sec.items) {
        const files = filesFor(item.id);
        let i = 0;
        for (const { doc } of files) {
          i++;
          const blob = await getFileBlob(doc);
          if (!blob) continue;
          const folder = clean(sec.heading);
          const suffix = files.length > 1 ? ` (${i})` : "";
          zip.file(`${learnerFolder}/${folder}/${clean(item.label).slice(0, 80)}${suffix} — ${clean(doc.name)}`, blob);
        }
      }
    }
    const blob = await zip.generateAsync({ type: "blob" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `POE — ${viewing.name}.zip`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const cohortLearners = profiles.filter((p) => p.role === "Learner");
  const cohortDocsFor = (learner: Profile): Record<string, PoeDoc> => {
    const local = loadPoeDocs(learner.id);
    const link = resolveCloudLink(learner, cloud);
    const remote = (link && cloud?.poe[link.cloudId]) || cloud?.poe[learner.id] || {};
    return { ...remote, ...local };
  };
  const cohortDocumentCount = cohortLearners.reduce(
    (total, learner) => total + Object.keys(cohortDocsFor(learner)).length,
    0
  );

  async function downloadCohortPoe() {
    setCohortDownloadBusy(true);
    setError(null);
    try {
      const zip = new JSZip();
      const clean = (value: string) => value.replace(/[\\/:*?"<>|]/g, "-").trim();
      let added = 0;
      for (const learner of cohortLearners) {
        const learnerDocs = cohortDocsFor(learner);
        for (const section of POE_SECTIONS) {
          for (const item of section.items) {
            const itemFiles = Object.entries(learnerDocs)
              .filter(([key]) => key === item.id || key.startsWith(`${item.id}__`))
              .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
            for (let index = 0; index < itemFiles.length; index++) {
              const doc = itemFiles[index][1];
              const blob = await getFileBlob(doc);
              if (!blob) continue;
              const suffix = itemFiles.length > 1 ? ` (${index + 1})` : "";
              zip.file(
                `${clean(learner.name) || "Learner"}/${clean(section.heading)}/${clean(item.label).slice(0, 80)}${suffix} — ${clean(doc.name)}`,
                blob
              );
              added++;
            }
          }
        }
      }
      if (!added) {
        setError("No learner POE documents were available to download.");
        return;
      }
      const archive = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(archive);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `Cohort POE — ${new Date().toISOString().slice(0, 10)}.zip`;
      anchor.click();
      URL.revokeObjectURL(url);
      logAudit(profile, "poe.cohort.download", `Downloaded ${added} POE documents for ${cohortLearners.length} learners`);
      setConfirmCohortDownload(false);
    } catch (failure) {
      console.error("Could not create cohort POE archive:", failure);
      setError("The cohort POE archive could not be created. Check your connection and try again.");
    } finally {
      setCohortDownloadBusy(false);
    }
  }

  function pickFor(itemId: string) {
    setPendingItem(itemId);
    fileRef.current?.click();
  }

  async function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !pendingItem) return;
    if (!canEdit) return;
    setError(null);
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if ((logbookUnit || pendingItem.startsWith("unit-logbook-")) && ext !== "pdf") {
      setError("Upload your completed logbook as a PDF.");
      setPendingItem(null);
      return;
    }
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setError(`"${file.name}" is not accepted. Word documents are not allowed in the POE; upload a PDF, spreadsheet, presentation, image, text or ZIP file.`);
      setPendingItem(null);
      return;
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setError(`"${file.name}" is too large — files must be ${MAX_FILE_MB} MB or smaller.`);
      setPendingItem(null);
      return;
    }
    setUploadPct(0);
    try {
      if (logbookUnit || pendingItem.startsWith("unit-logbook-")) {
        // Validate the document before storing it or replacing any evidence.
        try { await PDFDocument.load(await file.arrayBuffer()); }
        catch { setError("This PDF could not be read. Upload a valid PDF without password protection."); return; }
      }
      const prefix = staffEvidenceUpload ? "shared/poe-corrections" : await userPrefix();
      const doc: PoeDoc = await uploadFile(
        `${prefix}/poe/${safeViewId}/${pendingItem}`,
        file,
        setUploadPct
      );
      const existingDoc = docs[pendingItem];
      if (staffEvidenceUpload) {
        const itemId = pendingItem.split("__")[0];
        await saveEvidenceVersion(profile, reviewLearnerId(itemId), itemId, doc, existingDoc, pendingItem);
      } else if (!saveDoc(pendingItem, doc)) {
        setError("Storage is full — remove some documents and try again.");
      } else {
        logAudit(profile, "poe.upload", `Uploaded "${file.name}" for POE item ${pendingItem}`, {
          id: viewing.id,
          name: viewing.name,
        });
        if (logbookUnit) await previewDoc(doc, pendingItem);
      }
    } catch {
      setError("The file could not be uploaded — check your connection and try again.");
    }
    finally {
      setUploadPct(null);
      setPendingItem(null);
    }
  }

  const previewHasSavedStamp = !!preview && (viewReviews[preview.itemId]?.stampDocumentKey ?? preview.itemId) === preview.documentKey && !!(
    effectiveRole === "Moderator"
      ? viewReviews[preview.itemId]?.moderationStamp
      : viewReviews[preview.itemId]?.assessmentStamp
  );
  const previewHasCurrentStamp = !!stampedPreview || previewHasSavedStamp;
  const gradeChanged = (canReview || moderationEditable) && (
    gradeEarned !== (preview?.doc.grade ? String(preview.doc.grade.earned) : "") ||
    gradePossible !== (preview?.doc.grade ? String(preview.doc.grade.possible) : "")
  );

  if (canBrowse && profiles.length === 0) {
    if (directoryLoading) return <LoadingIndicator page label="Loading learner profiles…" />;
    if (directoryError) return <div className="card"><p role="alert">Learner profiles could not be loaded. Refresh the page to try again.</p></div>;
    const emptyMessage = isSuper
      ? "No learner profiles are available for this course."
      : courseRoles.has("Moderator") && !courseRoles.has("Assessor")
      ? "No learners have been sent for moderation."
      : assessmentOnly
        ? "No learners have been sent for assessment or returned for correction."
        : "No learners are available for your assigned role.";
    return <section className="card poe-learners-empty" aria-labelledby="poe-learners-empty-title">
      <img src="/images/learning-activities/cohorts.svg" alt="" width="80" height="80" />
      <div><h2 id="poe-learners-empty-title">{isSuper ? "No learners enrolled yet" : "No learners to display"}</h2>
        <p>{emptyMessage}</p>
        {isSuper && <p className="poe-learners-empty-hint">Enrol learners in this course from Users to view their portfolios and assessment evidence here.</p>}
      </div>
    </section>;
  }

  // Share the same toolbar during preparation and PDF review. Actions stay
  // disabled until the saved PDF is ready to receive marks.
  const annotationTools = (
    <>
      <button type="button" className="poe-toolbar-icon" aria-label="Handwritten note" aria-pressed={handwritingEnabled} data-tooltip="Handwritten note" disabled={!preview || stampBusy} onClick={async () => {
        if (!preview) return;
        if (!handwritingEnabled && previewHasCurrentStamp && preview.doc.annotations && !annotationSource) {
          try {
            const saved=preview.doc.annotations;
            const url=await previewUrl(saved.source);
            if (!url) throw new Error("The original PDF could not be loaded.");
            setAnnotationSource(saved.source); setAnnotationDirty(false);
            setStampedPreview(null); setPreview(current=>current?{...current,url}:current);
            setPdfMarks([...saved.marks,...pdfMarks]); setPdfComments([...saved.comments,...pdfComments]);
            setMarkUndo([]); setMarkRedo([]);
          } catch (error) {setError(error instanceof Error ? error.message : "Could not open notes.");return;}
        }
        setHandwritingEnabled(!handwritingEnabled); setPlacingCheckmark(false); setPlacingComment(false); setRemovingMarks(false); setCommentComposerOpen(false);
        setMarkActionFeedback("Click to write a note. Drag a placed note to move it.");
      }}><Icon name="pencil" size={16} /></button>
      <button type="button" className="poe-toolbar-icon" aria-label="Remove marks" aria-pressed={removingMarks} data-tooltip="Remove marks" disabled={!preview || stampBusy} onClick={async () => {
        if (!preview) return;
        if (removingMarks) { setRemovingMarks(false); return; }
        setPlacingCheckmark(false);
        setPlacingComment(false);
        setHandwritingEnabled(false);
        const prior = viewReviews[preview.itemId]?.correction?.to === effectiveRole && !viewReviews[preview.itemId]?.correction?.resolvedAt
          ? documentVersions(viewReviews[preview.itemId], preview.originalDoc, preview.itemId, preview.documentKey)
            .filter(version => version.role === effectiveRole && version.doc.annotations).at(-1)?.doc
          : undefined;
        const saved = (previewHasCurrentStamp ? preview.doc.annotations : undefined) ?? prior?.annotations;
        if (saved && !annotationSource) {
          try {
            const url = await previewUrl(saved.source);
            if (!url) throw new Error("The original PDF could not be loaded.");
            setAnnotationSource(saved.source);
            setAnnotationDirty(false);
            if (prior?.grade && gradeEarned === "" && gradePossible === "") {
              setGradeEarned(String(prior.grade.earned));
              setGradePossible(String(prior.grade.possible));
            }
            setStampedPreview(null);
            setPreview(current => current ? { ...current, url } : current);
            setPdfMarks([...saved.marks, ...pdfMarks]);
            setMarkUndo([]);
            setMarkRedo([]);
            setPdfComments([...saved.comments, ...pdfComments]);
          } catch (error) { setError(error instanceof Error ? error.message : "Could not open editable marks."); return; }
        }
        setRemovingMarks(true);
        setMarkActionFeedback("Click a checkmark or cross to remove it. Saved marks update automatically. Marks flattened into older PDFs cannot be selected.");
      }}><Icon name="eraser" size={16} /></button>
      {annotationSource && error && <button type="button" className="poe-toolbar-icon" aria-label="Retry saving mark corrections" data-tooltip="Retry saving mark corrections" disabled={!preview || stampBusy} onClick={() => void stampPreviewPdf(pdfMarks, pdfComments, false, true)}><Icon name="check" size={16} /></button>}
      <button type="button" className="poe-mark-kind" aria-label="Mark answers: left-click for a check, right-click for an X" data-tooltip="Left-click: check. Right-click: X" disabled={!preview || stampBusy} onClick={() => {
        setRemovingMarks(false);
        setPlacingCheckmark(true);
        setPlacingComment(false);
        setHandwritingEnabled(false);
        setCommentComposerOpen(false);
        setMarkActionFeedback("");
      }}><Icon name="check" size={16} /></button>
      <div className="poe-color-picker">
        <span className="poe-color-picker-label">Color</span>
      <div className="poe-mark-colors" role="group" aria-label="Annotation color">
        {POE_MARK_PALETTE.map((color) => (
          <button
            key={color.id}
            type="button"
            className={`poe-mark-color${selectedMarkColor === color.id ? " selected" : ""}`}
            style={{ backgroundColor: color.hex }}
            aria-pressed={selectedMarkColor === color.id}
            aria-label={placingCheckmark && selectedMarkColor === color.id ? `Finish ${color.label} ${markLabel} placement` : `Place ${color.label} ${markLabel}`}
            disabled={!preview || stampBusy}
            onClick={() => {
              const enabled = !placingCheckmark || selectedMarkColor !== color.id;
              setRemovingMarks(false);
              setSelectedMarkColor(color.id);
              setPlacingCheckmark(enabled);
              setPlacingComment(false);
              setHandwritingEnabled(false);
              setCommentComposerOpen(false);
              if (!enabled && previewHasCurrentStamp && (pdfMarks.length > 0 || pdfComments.length > 0)) {
                void stampPreviewPdf(pdfMarks, pdfComments, true);
              } else {
                setMarkActionFeedback(enabled ? `Left-click the PDF for a check mark; right-click for an X (${color.label.toLowerCase()}). Click the selected colour again to finish.` : "Placement mode finished.");
              }
            }}
          >
            {selectedMarkColor === color.id && <Icon name="check" size={15} style={{ color: color.checkColor }} />}
          </button>
        ))}
      </div>
      </div>
      <button
        type="button"
        className="poe-place-check-button"
        aria-pressed={commentComposerOpen || placingComment}
        aria-label={placingComment ? "Cancel comment placement" : "Add comment"}
        data-tooltip={placingComment ? "Cancel comment placement" : "Add comment"}
        disabled={!preview || stampBusy}
        onClick={() => {
          setRemovingMarks(false);
          if (placingComment) {
            setPlacingComment(false);
            setHandwritingEnabled(false);
            setCommentComposerOpen(true);
            return;
          }
          setCommentComposerOpen(true);
          setPlacingCheckmark(false);
          setMarkActionFeedback("");
        }}
      >
        <Icon name="chat" size={16} />
      </button>
      <button type="button" className="poe-toolbar-icon" aria-label="Undo last mark" data-tooltip="Undo annotation change" disabled={!preview || stampBusy || !markUndo.length} onClick={() => {
        setMarkRedo(history => [...history, { marks: pdfMarks, comments: pdfComments }]);
        setPdfMarks(markUndo[markUndo.length - 1].marks);
        setPdfComments(markUndo[markUndo.length - 1].comments);
        setMarkUndo(history => history.slice(0, -1));
        setAnnotationDirty(true);
        if (annotationSource) void stampPreviewPdf(markUndo[markUndo.length - 1].marks, markUndo[markUndo.length - 1].comments, false, true);
        else setMarkActionFeedback("Mark change undone.");
      }}><Icon name="undo" size={16} /></button>
      <button type="button" className="poe-toolbar-icon" aria-label="Redo last mark" data-tooltip="Redo annotation change" disabled={!preview || stampBusy || !markRedo.length} onClick={() => {
        setMarkUndo(history => [...history, { marks: pdfMarks, comments: pdfComments }]);
        setPdfMarks(markRedo[markRedo.length - 1].marks);
        setPdfComments(markRedo[markRedo.length - 1].comments);
        setMarkRedo(history => history.slice(0, -1));
        setAnnotationDirty(true);
        if (annotationSource) void stampPreviewPdf(markRedo[markRedo.length - 1].marks, markRedo[markRedo.length - 1].comments, false, true);
        else setMarkActionFeedback("Mark change restored.");
      }}><Icon name="redo" size={16} /></button>
      <button
        type="button"
        className={`poe-stamp-button ${effectiveRole === "Moderator" ? "moderator" : "assessor"}`}
        aria-label={stampBusy ? "Updating stamp" : previewHasCurrentStamp && !annotationSource && !gradeChanged ? `Remove ${effectiveRole.toLowerCase()} stamp` : `Add ${effectiveRole.toLowerCase()} stamp`}
        aria-pressed={previewHasCurrentStamp && !annotationSource && !gradeChanged}
        data-tooltip={stampBusy ? "Updating stamp" : previewHasCurrentStamp && !annotationSource && !gradeChanged ? `Remove ${effectiveRole.toLowerCase()} stamp` : `Add ${effectiveRole.toLowerCase()} stamp`}
        disabled={!preview || stampBusy}
        onClick={() => void (previewHasCurrentStamp && !annotationSource && !gradeChanged ? removePreviewStamp() : stampPreviewPdf())}
      >
        <svg width="16" height="16" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M22 10V2H6L2 6v24h15M2 6h4V2M5 18h13M5 22h9M5 26h8" />
          <circle cx="13" cy="10" r="4.5" />
          {previewHasCurrentStamp && !annotationSource && !gradeChanged
            ? <path d="m11.4 8.4 3.2 3.2m0-3.2-3.2 3.2" />
            : <path d="m10.8 10 1.5 1.6 3-3.3" />}
          <path d="M23 21c1-4 5-4 6-7 1-2-1-4-3-3-3 1-2 5-5 8M18 19c4 0 9 3 10 6l-2 4-12-6 2-3c.5-.8 1-1 2-1ZM14 25l11 5" />
        </svg>
      </button>
    </>
  );

  return (
    <div className="poe-page-content">
      {!embedded && <header className="poe-illustrated-heading">
      <img className="poe-heading-art" src="/images/learning-activities/qualification-packs-blue.svg" alt="" width="96" height="96" />
      <div className="poe-page-heading">
        <div>
          <h1 className="page-title">{logbookUnit ? "Completed logbook PDF" : "Portfolio of Evidence"}</h1>
          <p className="page-sub">{logbookUnit ? `Upload your completed logbook for unit ${logbookUnit}. Open the PDF to view it. Assigned assessors and moderators use the existing review stages to mark, sign and stamp it.` : "System Support NQF Level 5 Learnership · Investec Group"}</p>
        </div>
        {isSuper && (
          <button
            type="button"
            className="poe-cohort-download"
            disabled={!cohortDocumentCount || cohortDownloadBusy}
            onClick={() => setConfirmCohortDownload(true)}
          >
            <span className="poe-cohort-download-icon"><Icon name="download" size={18} /></span>
            <span><strong>Download cohort POE</strong><small>{cohortDocumentCount} documents · {cohortLearners.length} learners</small></span>
          </button>
        )}
      </div>

      </header>}
      {canBrowse && (
        <div className="poe-viewer card">
          <Icon name="shield" size={18} />
          <span>
            {effectiveRole} — {canEdit || canReview || moderationEditable ? "working on" : "viewing"} POE for
          </span>
          <Select
            value={safeViewId}
            onChange={setViewId}
            ariaLabel="Choose whose POE to view"
            options={profiles.map((p) => ({ value: p.id, label: p.name, hint: p.role }))}
          />
          {safeViewId !== profile.id && <Avatar profile={viewing} size={26} />}
        </div>
      )}

      {canBrowse && viewing.role === "Learner" && <TrackerReportPage key={safeViewId} profile={profile} learnerId={safeViewId} compact />}
      {profile.role === "Super User" && deliveryRecord?.status === "moderated" && (
        <div className="poe-moderation-bar">
          <div><strong>Moderation finalised</strong><span>Reopen for the assigned moderator to revise the result. Saved document versions are retained.</span></div>
          <button type="button" className="btn ghost sm" onClick={() => {
            try {
              reopenModeration(profile, workflowLearnerId);
              setError(null);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not reopen moderation.");
            }
          }}>Reopen moderation</button>
        </div>
      )}
      {finalOutcome && (
        <div className={`card poe-final-result${finalOutcome === "Competent" ? " ok" : " bad"}`} role="status">
          <strong>Final outcome: {finalOutcome}</strong>
          <span>{finalOutcome === "Competent"
            ? "The moderator has upheld the final assessment result."
            : "The moderator has confirmed the final result as not yet competent."}</span>
        </div>
      )}
      {!assessmentOnly && !logbookUnit && <div className="card poe-progress">
        <Ring value={done / POE_TOTAL} size={36} stroke={3} label={`${done} / ${POE_TOTAL}`} />
        <div className="poe-progress-details" style={{ flex: 1 }}>
          <div className="lbl">
            {done} of {POE_TOTAL} POE items uploaded
          </div>
          {reviewedCount > 0 && (
            <div className="poe-review-summary">
              <span className="status-chip ok">{competentCount} competent</span>
              {reviewedCount - competentCount > 0 && (
                <span className="status-chip bad">{reviewedCount - competentCount} not yet competent</span>
              )}
              <span className="mini-note">
                {reviewedCount} of {POE_TOTAL} items reviewed by an assessor
              </span>
            </div>
          )}
          <p className="poe-progress-help">Complete all portfolio sections before certification.</p>
        </div>
        {canDownload && (
          <div className="poe-download-all-wrap">
            <button
              className="btn ghost poe-upload"
              onClick={downloadAll}
              disabled={done === 0}
              data-tooltip={done === 0 ? `No documents uploaded for ${viewing.name}` : `Download all of ${viewing.name}'s POE documents as a ZIP`}
              aria-label={done === 0 ? `No documents uploaded for ${viewing.name}` : `Download all of ${viewing.name}'s POE documents as a ZIP`}
            >
              <Icon name="download" size={15} />
              Download all
            </button>
          </div>
        )}
      </div>}

      {canModerate && deliveryRecord?.status === "awaiting-moderation" && (
        <div className="poe-moderation-bar">
          <div><strong>Internal moderation required</strong><span>Confirm whether each assessment result can be upheld. Record the required corrective action when referring a result to the assessor.</span></div>
          <button
            type="button"
            className="btn primary poe-moderation-submit-trigger"
            disabled={!Object.keys(pendingModeration).length}
            onClick={openModerationSubmitConfirmation}
          >
            Submit moderation{Object.keys(pendingModeration).length ? ` (${Object.keys(pendingModeration).length})` : ""}
          </button>
        </div>
      )}

      {error && (
        <div className="callout poe-error">
          <span className="ico">
            <Icon name="info" size={19} />
          </span>
          <span>{error}</span>
        </div>
      )}

      {POE_SECTIONS.some(sec => sec.items.some(item => needsCorrection(item.id))) && (
        <div className="card poe-correction-summary">
          <strong>Submissions requiring correction</strong>
          <p>Select a submission to open its current working version. The saved feedback remains available under Document version.</p>
          {POE_SECTIONS.flatMap(sec => sec.items.filter(item => needsCorrection(item.id)).map(item => (
            <button key={item.id} className="btn ghost sm" onClick={() => {
              setSelectedSection(sec.heading);
              const file = filesFor(item.id)[0];
              if (file) void previewDoc(file.doc, item.id, undefined, file.key);
            }}>{item.label}</button>
          )))}
        </div>
      )}
      <div className="tabs poe-section-tabs" role="tablist" aria-label="Portfolio evidence sections">
        {sections.map((sec, index) => (
          <button
            key={sec.heading}
            type="button"
            role="tab"
            className={`tab poe-tooltip${selectedSection === sec.heading ? " active" : ""}`}
            data-tooltip={sec.heading}
            id={`poe-tab-${index}`}
            aria-controls={`poe-panel-${index}`}
            aria-selected={selectedSection === sec.heading}
            tabIndex={selectedSection === sec.heading ? 0 : -1}
            onClick={() => selectEvidenceSection(sec.heading)}
            onKeyDown={(event) => {
              let nextIndex = index;
              if (event.key === "ArrowRight") nextIndex = (index + 1) % sections.length;
              else if (event.key === "ArrowLeft") nextIndex = (index + sections.length - 1) % sections.length;
              else if (event.key === "Home") nextIndex = 0;
              else if (event.key === "End") nextIndex = sections.length - 1;
              else return;
              event.preventDefault();
              selectEvidenceSection(sections[nextIndex].heading);
              document.getElementById(`poe-tab-${nextIndex}`)?.focus();
            }}
          >
            <Icon name={sec.icon} size={14} />
            {sec.heading === "Assessment Instrument" ? "Assessment Instrument" : sec.heading === "Summative Assessment" ? "Summative Assessment" : sec.heading === "Workplace Evidence" ? "Workplace Evidence" : sec.heading === "Unit logbooks" ? "Logbooks" : sec.heading.replace(/^\d+\.\s*/, "").split(/\s+/)[0]}
            {sec.items.filter(item => filesFor(item.id).length > 0).length > 0 && (
              <span className="poe-tab-count poe-tooltip" data-tooltip={`${sec.items.filter(item => filesFor(item.id).length > 0).length} uploaded items in this section`}>
                {sec.items.filter(item => filesFor(item.id).length > 0).length}
              </span>
            )}
          </button>
        ))}
      </div>

      {guideOpen && <div className="workbook-list-heading">
        <p className="mini-note">Select an eye to open a completed workbook on the right.</p>
        <button type="button" className="btn ghost sm" disabled={workbookBusy || guideLoad?.loading} onClick={() => setGuideRefresh(value => value + 1)}>Refresh completed workbook</button>
      </div>}
      {guideOpen && guideLoad?.learnerId === safeViewId && guideLoad.error && <p role="alert">{guideLoad.error} Select Refresh completed workbook to try again.</p>}

      {sections.map((sec, index) => (
        <section key={sec.heading} role="tabpanel" id={`poe-panel-${index}`}
          aria-labelledby={`poe-tab-${index}`} hidden={selectedSection !== sec.heading}>
          <h2 className="section-title">
            <span className="ico">
              <Icon name={sec.icon} size={20} />
            </span>
            {sec.heading}
          </h2>
          <div className="card poe-table-card">
            <table className={`data poe-table${sec.items.some(item => /^unit-(workbook|summative)-/.test(item.id)) ? " poe-assessment-table" : ""}${effectiveRole === "Moderator" ? " moderator-view" : ""}`}>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Evidence</th>
                  {sec.items.some(item => /^unit-(workbook|summative)-/.test(item.id)) && <th scope="col" className="poe-submission-cell">Submission</th>}
                  {effectiveRole === "Moderator" && <th>Assessor decision</th>}
                  {effectiveRole === "Moderator" && <th>Moderation decision</th>}
                </tr>
              </thead>
              <tbody>
                {sec.items.map((item) => {
            const files = filesFor(item.id);
            const generated = /^unit-(workbook|summative)-(.+)$/.exec(item.id);
            const sourceSection = POE_SECTIONS.find(section => section.items.some(sourceItem => sourceItem.id === item.id));
            const max = sourceSection?.multi ? MAX_POE_FILES : 1;
            const uploadingThis =
              uploadPct !== null &&
              pendingItem !== null &&
              (pendingItem === item.id || pendingItem.startsWith(`${item.id}__`));
            const used = new Set(files.map((f) => f.key));
            let nextKey = item.id;
            for (let n = 2; used.has(nextKey); n++) nextKey = `${item.id}__${n}`;
            return (
              <tr key={item.id} className={[item.id === `unit-${generatedEvidenceKind}-${workbookSelection}` ? "workbook-selected-row" : "", item.id.startsWith("unit-logbook-") ? "poe-logbook-row" : ""].filter(Boolean).join(" ")}>
                <td className="poe-item-cell">
                <div className="poe-item">
                  <span className={`status ${files.length ? "done" : "none"}`}>
                    <Icon name={files.length ? "checkCircle" : "circle"} size={20} />
                  </span>
                  <span className="t">
                    {item.label}
                    {deliveryRecord?.status === "moderated" && viewReviews[item.id]?.moderation?.status === "confirmed" && viewReviews[item.id]?.moderationStamp?.grade && (() => {
                      const grade = viewReviews[item.id].moderationStamp!.grade!;
                      return <span className="poe-review-line"><strong>Final grade: {grade.earned}/{grade.possible} ({Math.round(grade.earned / grade.possible * 10000) / 100}%)</strong></span>;
                    })()}
                    {needsCorrection(item.id) && <span className="poe-moderator-feedback returned">
                      <strong>Correction required</strong>
                      <span>{viewReviews[item.id].correction?.note || "Review the feedback in the saved document version."}</span>
                    </span>}
                    {effectiveRole !== "Moderator" && (() => {
                      const rev = viewReviews[item.id];
                      if (!rev?.status) return null;
                      return (
                        <span className="poe-review-line">
                          <span
                            className={`status-chip poe-tooltip ${rev.status === "competent" ? "ok" : "bad"}`}
                            data-tooltip={`Reviewed by ${rev.by} on ${new Date(rev.at).toLocaleDateString()}`}
                          >
                            {rev.status === "competent" ? "Competent" : "Not yet competent"}
                          </span>
                          {rev.note && <span className="mini-note">“{rev.note}”</span>}
                          {effectiveRole === "Assessor" && rev.moderation && (
                            <span className={`poe-moderator-feedback ${rev.moderation.status}`}>
                              <strong>{rev.moderation.status === "returned" ? "Returned by moderator" : "Moderation complete"}</strong>
                              {rev.moderation.note && <span>{rev.moderation.note}</span>}
                            </span>
                          )}
                        </span>
                      );
                    })()}
                  </span>
                </div>
                </td>
                <td className="poe-doc-cell">
                <div className={`poe-doc${max > 1 ? " multi" : ""}${files.length > 1 ? " has-many-files" : ""}`}>
                  {files.map(({ key, doc }) => (
                    <div className="poe-doc-line" key={key}>
                      <Icon name="document" size={17} />
                      <span className="fileinfo">
                        <span className="poe-file poe-tooltip" data-tooltip={doc.name}>
                          {doc.name}
                        </span>
                        <span className="meta">
                          {new Date(doc.uploadedAt).toLocaleDateString(undefined, {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      </span>
                      <span className="poe-file-actions">
                      {canDownload && (
                        <button
                          className="poe-view"
                          onClick={() => generated && (generated[1] === "workbook" || /-completed-summative-assessment-original-layout-v\d+\.pdf$/i.test(doc.name)) ? void selectWorkbook(generated[2], generated[1] as "workbook" | "summative") : void previewDoc(doc, item.id, undefined, key)}
                          data-tooltip="View document"
                          aria-label={item.id.startsWith("unit-workbook-") ? `View workbook US ${item.id.slice("unit-workbook-".length)}` : `View ${doc.name}`}
                        >
                          <Icon name="eye" size={17} />
                        </button>
                      )}
                      {canDownload && (
                        <button
                          className="poe-dl"
                          onClick={() => void downloadDoc(doc)}
                          data-tooltip="Download"
                          aria-label={`Download ${doc.name}`}
                        >
                          <Icon name="download" size={17} />
                        </button>
                      )}
                      {/* cloud-account students' own uploads live in their account —
                          they can only be removed by the student, not from here */}
                      {canEdit && !viewReviews[item.id]?.versions?.length && ownDocs[key] !== undefined && (
                        <button
                          className="poe-remove"
                          onClick={() => {
                            removeDoc(key);
                            logAudit(profile, "poe.remove", `Removed "${doc.name}" from POE item ${item.id}`, {
                              id: viewing.id,
                              name: viewing.name,
                            });
                          }}
                          data-tooltip="Remove document"
                          aria-label={`Remove ${doc.name}`}
                        >
                          ✕
                        </button>
                      )}
                      </span>
                      {facilitatorCorrection && <button className="btn ghost sm" disabled={uploadPct !== null} onClick={() => pickFor(key)}>Upload correction</button>}
                      {canReview && needsCorrection(item.id) && <button className="btn ghost sm" onClick={() => void previewDoc(doc, item.id, undefined, key)}>Make corrections</button>}
                      {needsCorrection(item.id) && (() => {
                        const feedback = documentVersions(viewReviews[item.id], doc, item.id, key).filter(version => version.role === (viewReviews[item.id].correction?.to === "Assessor" ? "Moderator" : "Assessor")).at(-1);
                        return feedback ? <button className="btn ghost sm" onClick={() => void previewDoc(doc, item.id, feedback.doc, key)}>View feedback</button> : null;
                      })()}
                    </div>
                  ))}
                  {!item.id.startsWith("unit-workbook-") && canEdit && !readOnly && !facilitatorCorrection && files.length < max && (
                    uploadingThis ? (
                      <div className="upload-progress" role="progressbar" aria-valuenow={uploadPct}>
                        <div className="track">
                          <div className="fill" style={{ width: `${uploadPct}%` }} />
                        </div>
                        <span className="pct">{uploadPct}%</span>
                      </div>
                    ) : (
                      <button className="btn ghost poe-upload" onClick={() => pickFor(nextKey)}>
                        <Icon name="folder" size={15} />
                        {files.length === 0
                          ? logbookUnit || item.id.startsWith("unit-logbook-") ? "Upload PDF" : "Upload document"
                          : `Add another (${files.length}/${max})`}
                      </button>
                    )
                  )}
                  {files.length === 0 && generated && canDownload && <span className="poe-file-actions"><button type="button" className="poe-view"
                    disabled={workbookBusy || stampBusy || guideLoad?.loading}
                    aria-label={`View ${generated[1] === "summative" ? "summative assessment" : "workbook"} US ${generated[2]}`} data-tooltip="Open completed assessment"
                    onClick={() => void selectWorkbook(generated[2], generated[1] as "workbook" | "summative")}><Icon name="eye" size={17} /></button></span>}
                  {files.length === 0 && item.id.startsWith("unit-logbook-") && canDownload && <span className="poe-file-actions"><button type="button" className="poe-view" aria-label={`View logbook US ${item.id.slice("unit-logbook-".length)}`} data-tooltip="View unit logbook" onClick={() => setLogbookPreviewUnit(item.id.slice("unit-logbook-".length))}><Icon name="eye" size={17} /></button></span>}
                  {files.length > 0 && item.id.startsWith("unit-logbook-") && canDownload && <span className="poe-file-actions"><button type="button" className="poe-view" aria-label={`Open logbook form US ${item.id.slice("unit-logbook-".length)}`} data-tooltip="Open logbook form" onClick={() => setLogbookPreviewUnit(item.id.slice("unit-logbook-".length))}><Icon name="pencil" size={17} /></button></span>}
                  {files.length === 0 && !generated && !(item.id.startsWith("unit-logbook-") && canDownload) && !(canEdit && !readOnly) && (
                    <span className="muted">No document uploaded</span>
                  )}
                  {canReview && (files.length > 0 || !!generated) && (
                    <div className="poe-review-actions">
                      <VerdictSwitch
                        value={
                          viewReviews[item.id]?.status
                            ? viewReviews[item.id].status === "competent"
                              ? "yes"
                              : "no"
                            : null
                        }
                        yesLabel="Competent"
                        noLabel="Not yet"
                        yesTitle={viewReviews[item.id]?.assessmentStamp ? "Mark this evidence competent" : "Open and stamp this evidence before marking it competent"}
                        noTitle="Mark not yet competent — the learner sees your feedback"
                        yesDisabled={!viewReviews[item.id]?.assessmentStamp}
                        onYes={() => {
                          recordAssessmentDecision(item.id, "competent");
                          logAudit(profile, "poe.review", `Marked POE item ${item.id} competent`, {
                            id: viewing.id,
                            name: viewing.name,
                          });
                        }}
                        onNo={() => setNycItem(item.id)}
                        onClear={() => clearReview(reviewLearnerId(item.id), item.id)}
                      />
                    </div>
                  )}
                </div>
                </td>
                {sec.items.some(entry => /^unit-(workbook|summative)-/.test(entry.id)) && <td className="poe-submission-cell">
                  {generated && <AssessmentSubmissionStatus unitId={generated[2]} kind={generated[1]}
                    progress={guideLoad?.learnerId === safeViewId ? guideLoad.progress : { units: {} }}
                    loading={!guideLoad || guideLoad.learnerId !== safeViewId || guideLoad.loading}
                    error={guideLoad?.learnerId === safeViewId ? guideLoad.error : undefined} />}
                </td>}
                {effectiveRole === "Moderator" && <td className="poe-assessor-decision">{(() => {
                  const rev = viewReviews[item.id];
                  if (!rev?.status) return <span className="muted">Awaiting assessment</span>;
                  return <><span className={`status-chip ${rev.status === "competent" ? "ok" : "bad"}`}>{rev.status === "competent" ? "Competent" : "Not yet competent"}</span><small>{rev.by} · {new Date(rev.at).toLocaleString()}</small>{rev.note && <span className="mini-note">“{rev.note}”</span>}</>;
                })()}</td>}
                {effectiveRole === "Moderator" && <td className="poe-item-moderation">{(() => {
                  const rev = viewReviews[item.id];
                  if (!rev?.status) return <span className="muted">Awaiting assessment</span>;
                  const hasPendingDecision = Object.prototype.hasOwnProperty.call(pendingModeration, item.id);
                  const selectedModerationStatus = hasPendingDecision ? pendingModeration[item.id] : rev.moderation?.status;
                  if (deliveryRecord?.status === "moderated") return <div className="poe-item-moderation-panel">
                    <strong>{rev.moderation?.status === "confirmed" ? "Result upheld" : "Moderation complete"}</strong>
                    <small className="mini-note" role="status">Moderation is complete. These decisions are read-only.</small>
                    {rev.moderation?.note && <p className="mini-note">{rev.moderation.note}</p>}
                    {rev.moderation && <small className="poe-moderation-audit">{rev.moderation.by} · {new Date(rev.moderation.at).toLocaleString()}</small>}
                  </div>;
                  return <div className="poe-item-moderation-panel">
                    <div className="poe-item-moderation-actions" role="group" aria-label={`Moderation decision for ${item.label}`}>
                      <button aria-pressed={selectedModerationStatus === "confirmed"} disabled={!moderationEditable || !canUpholdPoeResult(rev)} data-app-tooltip={!canUpholdPoeResult(rev) ? "Complete marking and save the assessor and moderator stamps before upholding this result." : undefined} className={selectedModerationStatus === "confirmed" ? "selected uphold" : ""} onClick={() => toggleItemModeration(item.id, "confirmed")}>Uphold result</button>
                      <button aria-pressed={selectedModerationStatus === "returned"} disabled={!moderationEditable} className={selectedModerationStatus === "returned" ? "selected refer" : ""} onClick={() => toggleItemModeration(item.id, "returned")}>Refer for corrective action</button>
                    </div>
                    {moderationEditable && !canUpholdPoeResult(rev) && <small className="mini-note" role="status">Complete marking and save the assessor and moderator stamps before upholding this result.</small>}
                    {!moderationEditable && <small className="mini-note" role="status">{moderationStatusMessage}</small>}
                    <div className="poe-moderation-note-field">
                      <span>Moderator note {selectedModerationStatus === "returned" && <em>Required</em>}</span>
                      <textarea
                        value={moderationNotes[item.id] ?? rev.moderation?.note ?? ""}
                        onChange={event => setModerationNotes(current => ({ ...current, [item.id]: event.target.value }))}
                        placeholder="Record findings or corrective action for the assessor"
                        rows={2}
                        disabled={!moderationEditable}
                      />
                      {rev.moderation && moderationEditable && !hasPendingDecision && <button className="poe-save-moderation-note" onClick={() => saveModerationNote(item.id)}>Save note</button>}
                    </div>
                    {rev.moderation && !hasPendingDecision && <small className="poe-moderation-audit"><strong>{rev.moderation.status === "confirmed" ? "Result upheld" : "Referred to assessor"}</strong><span>{rev.moderation.by} · {new Date(rev.moderation.at).toLocaleString()}</span></small>}
                    {hasPendingDecision && <small className="mini-note" role="status">Decision pending submission.</small>}
                  </div>;
                })()}</td>}
              </tr>
            );
          })}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      <input ref={fileRef} type="file" aria-label={logbookUnit ? "Upload completed logbook PDF" : "Upload portfolio evidence"} accept={logbookUnit || pendingItem?.startsWith("unit-logbook-") ? ".pdf,application/pdf" : ACCEPT_ATTR} style={{ display: "none" }} onChange={onPickFile} />
      {reloadAnswersUnit && <ConfirmModal title="Load latest student answers"
        message="This creates a new assessment copy from the student's saved answers. Existing signed versions remain in Document version; the new copy will need to be assessed and stamped again."
        confirmLabel="Load latest answers" onCancel={() => setReloadAnswersUnit(null)} onConfirm={() => {
          const unitId = reloadAnswersUnit;
          setReloadAnswersUnit(null);
          void selectWorkbook(unitId, "summative", true);
        }} />}
      {feedbackEditorOpen && canEditAssessmentFeedback && preview && /^unit-summative-/.test(preview.itemId) && guideLoad?.learnerId === safeViewId && !guideLoad.loading && !guideLoad.error && <SummativeFeedbackEditor
        key={`${safeViewId}:${preview.itemId}`} learner={viewing} unitId={preview.itemId.replace(/^unit-summative-/, "")} progress={guideLoad.progress}
        onClose={() => setFeedbackEditorOpen(false)} onSaved={async () => {
          const unitId = preview.itemId.replace(/^unit-summative-/, "");
          setFeedbackEditorOpen(false);
          await selectWorkbook(unitId, "summative", true);
        }} />}

      {logbookPreviewUnit && <UnitLogbookPreview key={`${safeViewId}:${logbookPreviewUnit}`} unitId={logbookPreviewUnit} learner={viewing} actor={{ ...profile, role: effectiveRole }} editable={isSuper || canEdit || canReview} progress={guideLoad?.learnerId === safeViewId ? guideLoad.progress : undefined} loading={!guideLoad || guideLoad.learnerId !== safeViewId || guideLoad.loading} error={guideLoad?.learnerId === safeViewId ? guideLoad.error : undefined} onClose={() => setLogbookPreviewUnit(null)} />}
      {workbookSelection && !preview && viewing.role === "Learner" && (safeViewId === profile.id || isSuper || assignedToViewing) && <section className="poe-preview-panel learner-unit-evidence" aria-label="Completed workbook preview">
        <header><div><strong>US {evidenceUnit} - {generatedEvidenceKind === "summative" ? "Summative Assessment" : "Assessment Instrument"}</strong></div>
          <div className="poe-preview-actions">
            {(canReview || moderationEditable) && annotationTools}
            <button type="button" className="poe-preview-close" aria-label="Close workbook preview" onClick={closeWorkbookPreview}><Icon name="close" size={18} /></button>
          </div>
        </header>
        {(pendingWorkbook || workbookBusy || guideLoad?.loading) && <div className="poe-preparation-status"><LoadingIndicator label={workbookProgress || "Loading saved workbook..."} /><small>Marking and stamping will be available when the PDF is ready.</small></div>}
        {error && <div role="alert"><p>{error}</p>{canReview && !workbookBusy && <button type="button" className="btn ghost sm" onClick={() => void openWorkbookAssessment(true)}>Retry preparing assessment PDF</button>}</div>}
        {guideLoad?.learnerId === safeViewId && !guideLoad.loading && !guideLoad.error && <div className="poe-workbook-source" ref={workbookRef}><FitSheet width={980}><Suspense fallback={<LoadingIndicator label="Loading workbook…" />}>
          {generatedEvidenceKind === "summative"
            ? <SummativeAssessmentSource key={`${safeViewId}:${evidenceUnit}`} learner={viewing} progress={guideLoad.progress} unitId={evidenceUnit}
                onReady={() => { if (pendingWorkbook && !workbookBusy) { setPendingWorkbook(false); const replace = replaceWorkbookSource.current; replaceWorkbookSource.current = false; void openWorkbookAssessment(replace); } }} />
            : <AssessmentGuideReview key={`${safeViewId}:${evidenceUnit}`} learner={viewing} progress={guideLoad.progress} unitId={evidenceUnit}
                onReady={() => { if (pendingWorkbook && !workbookBusy) { setPendingWorkbook(false); const replace = replaceWorkbookSource.current; replaceWorkbookSource.current = false; void openWorkbookAssessment(replace); } }} />}
        </Suspense></FitSheet></div>}
      </section>}

      {preview && (
        <section
          className="poe-preview-panel"
          role="region"
          aria-label={`Preview ${preview.doc.name}`}
        >
            <header>
              <div>
                <strong>{preview.doc.name}</strong>
                <span>{fmtSize(preview.doc.size)}</span>
              </div>
              <div className="poe-preview-actions">
                {!preview.historical && canEditAssessmentFeedback && /^unit-summative-/.test(preview.itemId) && <button type="button" className="btn ghost sm poe-edit-feedback"
                  disabled={stampBusy || workbookBusy || !guideLoad || guideLoad.learnerId !== safeViewId || guideLoad.loading || !!guideLoad.error || (annotationSource ? annotationDirty : pdfMarks.length > 0 || pdfComments.length > 0)}
                  onClick={() => setFeedbackEditorOpen(true)}>Edit feedback report</button>}
                {!preview.historical && canEditAssessmentFeedback && /^unit-summative-/.test(preview.itemId) && <button type="button" className="btn ghost sm poe-edit-feedback"
                  disabled={stampBusy || workbookBusy || (annotationSource ? annotationDirty : pdfMarks.length > 0 || pdfComments.length > 0)}
                  onClick={() => setReloadAnswersUnit(preview.itemId.replace(/^unit-summative-/, ""))}>Load latest student answers</button>}
                {!preview.historical && (canReview || moderationEditable) && /\.pdf$/i.test(preview.doc.name) && (
                  annotationTools
                )}
                <button type="button" onClick={downloadPreview} data-tooltip={stampedPreview || previewHasSavedStamp ? "Download signed PDF" : "Download document"} aria-label={`Download ${preview.doc.name}`}>
                  <Icon name="download" size={17} />
                </button>
                <button
                  type="button"
                  className="poe-preview-close"
                  aria-label="Close PDF preview"
                  data-tooltip="Close"
                  onClick={() => {
                    closeWorkbookPreview();
                    setStampedPreview(null);
                    setPlacingCheckmark(false);
                    setPlacingComment(false);
                    setHandwritingEnabled(false);
                    setCommentComposerOpen(false);
                    setCommentDraft("");
                    setMarkActionFeedback("");
                    setPdfMarks([]);
                    setMarkUndo([]);
                    setMarkRedo([]);
                    setPdfComments([]);
                  }}
                ><Icon name="close" size={17} /></button>
              </div>
            </header>
            <div className="poe-version-switcher">
              <label htmlFor="poe-document-version">Version</label>
                <Select id="poe-document-version" ariaLabel="Document version" disabled={stampBusy || (annotationSource ? annotationDirty : pdfMarks.length > 0 || pdfComments.length > 0)}
                  value={preview.historical ? documentVersions(viewReviews[preview.itemId], preview.originalDoc, preview.itemId, preview.documentKey).find(version => version.doc.path ? version.doc.path === preview.doc.path : version.doc.uploadedAt === preview.doc.uploadedAt && version.doc.name === preview.doc.name)?.id ?? "current" : "current"}
                  onChange={value => {
                    const version = documentVersions(viewReviews[preview.itemId], preview.originalDoc, preview.itemId, preview.documentKey).find(item => item.id === value);
                    void previewDoc(preview.originalDoc, preview.itemId, version?.doc, preview.documentKey);
                  }}
                  options={[
                    { value: "current", label: "Current working version" },
                    ...documentVersions(viewReviews[preview.itemId], preview.originalDoc, preview.itemId, preview.documentKey).map((version, index, versions) => ({
                      value: version.id,
                      label: `${version.role} V${versions.slice(0, index + 1).filter(item => item.role === version.role).length}`,
                      hint: `${version.by} · ${new Date(version.at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })}`,
                    })),
                  ]}
                />
              {canReview && !preview.historical && preview.itemId.startsWith("unit-workbook-") && <button type="button" className="poe-version-edit"
                disabled={stampBusy || (annotationSource ? annotationDirty : pdfMarks.length > 0 || pdfComments.length > 0)}
                title="Create a fresh PDF from the saved workbook. Previous versions remain available."
                onClick={() => {
                  if ((previewHasSavedStamp || viewReviews[preview.itemId]?.status) && !window.confirm("Create a fresh workbook PDF? Existing marked versions will remain in the version list. The new copy will need a new assessment decision and stamp.")) return;
                  void selectWorkbook(preview.itemId.slice("unit-workbook-".length), "workbook", true);
                }}>Refresh workbook PDF</button>}
            {!preview.historical && (canReview || moderationEditable) && /\.pdf$/i.test(preview.doc.name) && <div className="poe-grade-editor">
              <label>Grade <input aria-label="Marks earned" type="number" min="0" max={gradePossible || undefined} step="any" value={gradeEarned} disabled={stampBusy} onChange={event => setGradeEarned(event.target.value)} /></label>
              <label>out of <input aria-label="Marks available" type="number" min="0.01" step="any" value={gradePossible} disabled={stampBusy} onChange={event => setGradePossible(event.target.value)} /></label>
              <output aria-label="Grade percentage">{gradeEarned !== "" && Number(gradePossible) > 0 && Number(gradeEarned) >= 0 && Number(gradeEarned) <= Number(gradePossible) ? `${Math.round(Number(gradeEarned) / Number(gradePossible) * 10000) / 100}%` : "?"}</output>
            </div>}
            {preview.doc.grade && (preview.historical || !(canReview || moderationEditable)) && <div className="poe-grade-editor">{!preview.historical && deliveryRecord?.status === "moderated" && viewReviews[preview.itemId]?.moderation?.status === "confirmed" ? "Final grade" : "Grade"}: {preview.doc.grade.earned}/{preview.doc.grade.possible} ? {Math.round(preview.doc.grade.earned / preview.doc.grade.possible * 10000) / 100}%</div>}
              {preview.historical && <div className="poe-version-actions">
                <small>read-only</small>
                {(canReview || moderationEditable) && <button type="button" className="poe-version-edit" aria-label="Edit current working version" onClick={() => void previewDoc(preview.originalDoc, preview.itemId, undefined, preview.documentKey)}>Edit current</button>}
              </div>}
              {viewReviews[preview.itemId]?.correction?.note && <p>Correction requested: {viewReviews[preview.itemId].correction!.note}</p>}
            </div>
            {commentComposerOpen && <div className="poe-comment-composer">
              <label htmlFor="poe-pdf-comment">Comment on this page <span>{commentDraft.length}/300</span></label>
              <textarea id="poe-pdf-comment" rows={3} maxLength={300} value={commentDraft} placeholder="Write feedback to place on the PDF…" onChange={(event) => setCommentDraft(event.target.value)} />
              <div className="poe-comment-composer-actions">
                <button type="button" className="poe-place-check-button" disabled={!commentDraft.trim()} onClick={() => {
                  setCommentComposerOpen(false);
                  setPlacingComment(true);
                  setPlacingCheckmark(false);
                  setMarkActionFeedback("");
                }} aria-label="Place comment on PDF" data-tooltip="Place comment on PDF"><Icon name="check" size={16} /></button>
                <button type="button" className="poe-remove-stamp poe-toolbar-icon" aria-label="Cancel comment" data-tooltip="Cancel comment" onClick={() => { setCommentComposerOpen(false); setCommentDraft(""); }}><Icon name="close" size={15} /></button>
              </div>
            </div>}
            {placingCheckmark && <p className="mini-note poe-mark-instructions" role="status">Left-click for a check mark; right-click for an X. Click the selected colour again to finish{previewHasCurrentStamp ? " and save them to the stamped PDF." : "; add the stamp to include them in the PDF."}</p>}
            {placingComment && <p className="mini-note poe-mark-instructions" role="status">Click the PDF where the {POE_MARK_COLORS.find((color) => color.id === selectedMarkColor)?.label.toLowerCase()} comment should appear.</p>}
            {markActionFeedback && <p className="mini-note poe-mark-feedback" role="status">{markActionFeedback}</p>}
            {/\.pdf$/i.test(preview.doc.name)
              ? <PoePdfPreview
                src={stampedPreview?.url ?? preview.url}
                placementEnabled={!preview.historical && (canReview || moderationEditable) && placingCheckmark && !stampBusy}
                commentPlacementEnabled={!preview.historical && (canReview || moderationEditable) && placingComment && !stampBusy}
                pendingComment={commentDraft}
                handwritingEnabled={!preview.historical && (canReview || moderationEditable) && handwritingEnabled && !stampBusy}
                marks={pdfMarks}
                comments={pdfComments}
                selectedColor={selectedMarkColor}
                onRemoveMark={!preview.historical && (canReview || moderationEditable) && removingMarks && !stampBusy ? mark => {
                  const next = pdfMarks.filter(item => item !== mark);
                  editMarks(next);
                  if (annotationSource) void stampPreviewPdf(next, pdfComments, false, true);
                  else setMarkActionFeedback("Mark removed.");
                } : undefined}
                onPlaceMark={(mark) => {
                  const nextMarks = [...pdfMarks, mark];
                  editMarks(nextMarks);
                  setMarkActionFeedback(previewHasCurrentStamp
                    ? `${POE_MARK_COLORS.find((color) => color.id === mark.colorId)?.label ?? "Selected"} ${mark.kind === "cross" ? "cross" : "checkmark"} added. Finish placement to save.`
                    : `${POE_MARK_COLORS.find((color) => color.id === mark.colorId)?.label ?? "Selected"} ${mark.kind === "cross" ? "cross" : "checkmark"} added.`);
                }}
                onRemoveComment={!preview.historical && (canReview || moderationEditable) && !stampBusy ? comment => {
                  const next=pdfComments.filter(item=>item!==comment);
                  editComments(next);
                  if (annotationSource) void stampPreviewPdf(pdfMarks,next,false,true);
                } : undefined}
                onMoveComment={!preview.historical && (canReview || moderationEditable) && !stampBusy ? (comment,next) => {
                  const comments=pdfComments.map(item=>item===comment?next:item);
                  editComments(comments);
                  if (annotationSource) void stampPreviewPdf(pdfMarks,comments,false,true);
                } : undefined}
                onPlaceComment={(comment) => {
                  const nextComments = [...pdfComments, comment];
                  editComments(nextComments);
                  setCommentDraft("");
                  setPlacingComment(false);
                  setHandwritingEnabled(false);
                  setMarkActionFeedback(`${POE_MARK_COLORS.find((color) => color.id === comment.colorId)?.label ?? "Selected"} comment added.`);
                  if (previewHasCurrentStamp) void stampPreviewPdf(pdfMarks, nextComments, true, !!annotationSource);
                }}
              />
              : <iframe src={preview.url} title={`Preview of ${preview.doc.name}`} />}
        </section>
      )}

      {moderationSubmitConfirmOpen && <Modal
        title="Submit moderation decisions?"
        className="poe-moderation-confirm"
        onClose={() => setModerationSubmitConfirmOpen(false)}
        actions={<>
          <button type="button" className="btn ghost" onClick={() => setModerationSubmitConfirmOpen(false)}>Cancel</button>
          <button type="button" className="btn poe-moderation-submit-confirm" onClick={submitPendingModeration}>Submit moderation</button>
        </>}
      >
        <p>Submit {Object.keys(pendingModeration).length} pending decision{Object.keys(pendingModeration).length === 1 ? "" : "s"} for <strong>{viewing.name}</strong>?</p>
        <p>Save your moderation decisions. Any referred items go back to the assessor for correction. Once all results are upheld and stamped, select Complete moderation above.</p>
      </Modal>}

      {confirmCohortDownload && (
        <ConfirmModal
          title="Download the complete cohort POE?"
          message={
            <div className="poe-cohort-confirm">
              <span><Icon name="folder" size={24} /></span>
              <div>
                <strong>This will package all available learner evidence into one ZIP file.</strong>
                <p>{cohortDocumentCount} documents from {cohortLearners.length} learners will be organised into learner and section folders.</p>
              </div>
            </div>
          }
          confirmLabel={cohortDownloadBusy ? "Preparing archive…" : "Yes, download everything"}
          cancelLabel="Not now"
          busy={cohortDownloadBusy}
          onConfirm={() => void downloadCohortPoe()}
          onCancel={() => setConfirmCohortDownload(false)}
        />
      )}

      {nycItem && (
        <PromptModal
          title="Not yet competent"
          message="Feedback for the learner (what must be fixed)?"
          confirmLabel="Record review"
          onSubmit={(note) => {
            recordAssessmentDecision(nycItem, "nyc", note.trim() || undefined);
            logAudit(profile, "poe.review", `Marked POE item ${nycItem} not yet competent`, {
              id: viewing.id,
              name: viewing.name,
            });
            setNycItem(null);
          }}
          onCancel={() => setNycItem(null)}
        />
      )}

      <div className="callout">
        <span className="ico">
          <Icon name="shield" size={19} />
        </span>
        <span>
          Documents are saved to {safeViewId === profile.id ? "your" : `${viewing.name}'s`} profile on
          this device and are only accessible from {safeViewId === profile.id ? "your" : "their"}{" "}
          account — and by administrators for moderation and verification.
        </span>
      </div>
    </div>
  );
}
