import { LoadingIndicator } from "../components/LoadingIndicator";
import "./tracker-compact.css";
import { Fragment, lazy, Suspense, useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { Icon } from "../icons";
import { Modal } from "../components/Modal";
import { PasswordInput } from "../components/PasswordInput";
import { Select } from "../components/Select";
import type { Profile } from "../types";
import { isAdminRole } from "../types";
import { activeCourse, activeCourseId, getCourses, setActiveCourse } from "../data/courses";
import { POE_SECTIONS } from "../data/course";
import { TENANT } from "../lib/tenant";
import {
  assignmentForCourse,
  canSeeCourse,
  isAssignedStaff,
  sameAssignedPerson,
  staffRolesForCohort,
  staffRolesForProfile,
  useAssignments,
} from "../lib/assignments";
import { isEnrolledInCourse } from "../lib/courseEnrolment";
import { bestPoeDocs, canonicalProfileId, cloudProfileIds, dedupeProfiles, fetchCloudLearnerData, mergeProfileWithCloud, remoteOnlyProfiles, type CloudLearnerData } from "../lib/directory";
import { makeHeadlessClient, supabase } from "../lib/supabase";
import { analyse } from "./Analytics";
import { loadProfiles, poeItemCount, useDeliveryWorkflow, usePoeReviews, verifyPassword } from "../store";
import type { DeliveryWorkflowStatus } from "../store";

const ASSESSOR_REPORT = new URL("../../ModDocs/AssessorReport.html", import.meta.url).href;
const MODERATOR_REPORT = new URL("../../ModDocs/ModeratorReport.html", import.meta.url).href;
const CLOSURE_REPORT = new URL("../../ModDocs/ProjectClosure.html", import.meta.url).href;
const statusLabel: Record<DeliveryWorkflowStatus, string> = { draft: "Not submitted", "awaiting-assessment": "Awaiting assessment", "awaiting-moderation": "Awaiting internal moderation", returned: "Returned for correction", moderated: "Internal moderation complete" };
const pct = (value: number | null) => value === null ? "—" : `${Math.round(value * 100)}%`;
const idsFor = (person: Profile) => [person.id, person.cloudUserId].filter(Boolean) as string[];
const LearnerEvidencePage = lazy(() => import("./Poe").then(module => ({ default: module.PoePage })));

export function TrackerReportPage({ profile, learnerId, compact = false, onOpenEvidence }: { profile: Profile; learnerId?: string; compact?: boolean; onOpenEvidence?: (learnerId: string) => void }) {
  const [evidenceFor, setEvidenceFor] = useState<string | null>(null);
  const assignments = useAssignments();
  const { reviews } = usePoeReviews();
  const { records, transition, archiveCompleted, resetWorkflow, refresh: refreshWorkflow } = useDeliveryWorkflow();
  const [query, setQuery] = useState("");
  const [cohort, setCohort] = useState("all");
  const [facilitator, setFacilitator] = useState("all");
  const [status, setStatus] = useState("all");
  const [queueTab, setQueueTab] = useState<"active" | "completed">("active");
  const [expanded, setExpanded] = useState<string | null>(learnerId ?? null);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [pendingAction, setPendingAction] = useState<DeliveryWorkflowStatus | null>(null);
  const [moderationConfirmationFor, setModerationConfirmationFor] = useState<string | null>(null);
  const [resetTarget, setResetTarget] = useState<{ learnerIds: string[]; name: string } | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState("");
  const [archiveTarget, setArchiveTarget] = useState<{ learnerIds: string[]; name: string } | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [archiveError, setArchiveError] = useState("");
  const [cloud, setCloud] = useState<CloudLearnerData | null>(null);
  const [loadingLearners, setLoadingLearners] = useState(true);
  const [refreshingWorkflow, setRefreshingWorkflow] = useState(false);
  const [workflowRefreshMessage, setWorkflowRefreshMessage] = useState("");
  useEffect(() => {
    let alive = true;
    void fetchCloudLearnerData().then(data => { if (alive) setCloud(data); })
      .finally(() => { if (alive) setLoadingLearners(false); });
    return () => { alive = false; };
  }, []);
  const course = activeCourse();
  const localProfiles = loadProfiles();
  const knownProfiles = [...localProfiles, ...(cloud?.profiles ?? [])];
  const courseRoles = staffRolesForProfile(profile, assignments, knownProfiles);
  const assessmentOnly = isAssignedStaff(profile) && !courseRoles.has("Facilitator");
  const hasQueueTabs = assessmentOnly || profile.role === "Super User";
  const queueTitle = courseRoles.has("Assessor") && courseRoles.has("Moderator") ? "Assessment and moderation queue"
    : courseRoles.has("Moderator") ? "Moderation queue" : "Assessment queue";
  const qualifications = getCourses().filter(item => canSeeCourse(profile, item.id, assignments, knownProfiles));
  const courseAllowed = canSeeCourse(profile, course.id, assignments, knownProfiles);
  useEffect(() => {
    if (!courseAllowed && qualifications.length) setActiveCourse(qualifications[0].id);
  }, [courseAllowed, qualifications.map(item => item.id).join("|")]);
  const profiles = dedupeProfiles([
    ...localProfiles.map(item => mergeProfileWithCloud(item, cloud)),
    ...remoteOnlyProfiles(localProfiles, cloud?.profiles ?? []),
  ]);
  const staff = profiles.filter(item => ["Facilitator", "Assessor", "Moderator", "Admin", "Super User"].includes(item.role));
  const viewerAssignment = assignmentForCourse(profile, assignments, course.id, knownProfiles);
  const learnerIds = (learner: Profile) => [...new Set([...cloudProfileIds(learner, cloud), ...idsFor(learner)])];
  const learners = profiles.filter(item => item.role === "Learner" && isEnrolledInCourse(item, course.id) && (
    isAdminRole(profile.role) || !isAssignedStaff(profile) || viewerAssignment.allCohorts === true || learnerIds(item).some(id => viewerAssignment.learnerIds.includes(id))
  ));
  const staffForLearner = (learner: Profile, role: Profile["role"]) => staff.filter(person => {
    const assignedRoles = staffRolesForCohort(person, learner.cohortId, assignments, knownProfiles, course.id);
    const roleMatches = assignedRoles.has(role) || (role === "Facilitator" && [...assignedRoles].some(isAdminRole));
    if (!roleMatches) return false;
    const assigned = assignmentForCourse(person, assignments, course.id, knownProfiles);
    return assigned.courseIds.includes(activeCourseId()) && (assigned.allCohorts === true || learnerIds(learner).some(id => assigned.learnerIds.includes(id)));
  });
  const learnerKey = learners.map(item => item.id).join("|");
  const allRows = useMemo(() => learners.map(learner => {
    const aliases = [...cloudProfileIds(learner, cloud)];
    const workflow = aliases.map(id => records[id]).filter(Boolean)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
    const reviewMap = Object.fromEntries(
      aliases.flatMap(id => Object.entries(reviews[id] ?? {}))
        .sort(([, a], [, b]) => Date.parse(a.at) - Date.parse(b.at))
    );
    const sourceDocs = { ...bestPoeDocs(learner, cloud), ...Object.fromEntries(Object.entries(reviewMap).flatMap(([key, review]) => [...(review.evidence ? [[key, review.evidence]] : []), ...Object.entries(review.evidenceFiles ?? {})])) };
    const uploadedItems = new Set(Object.keys(sourceDocs).map(key => key.split("__")[0]));
    const validItems = new Set(POE_SECTIONS.flatMap(section => section.items.map(item => item.id)));
    const reviewList = Object.entries(reviewMap).filter(([key]) => uploadedItems.has(key) && validItems.has(key)).map(([, review]) => review);
    return {
      learner,
      analytics: { ...analyse(learner, cloud), poeDone: poeItemCount(sourceDocs) },
      sourceDocs,
      workflow,
      workflowLearnerId: workflow?.learnerId ?? canonicalProfileId(learner, cloud),
      reviewList,
      facilitators: staffForLearner(learner, "Facilitator"),
      assessors: staffForLearner(learner, "Assessor"),
      moderators: staffForLearner(learner, "Moderator"),
    };
  }).map(row => ({ ...row, behind: row.analytics.atRisk })),
  [learnerKey, records, reviews, assignments, cloud, knownProfiles, course.id]);
  const rows = useMemo(() => allRows.filter(row => {
      const roles = staffRolesForCohort(profile, row.learner.cohortId, assignments, knownProfiles, course.id);
      const workflowStatus = row.workflow?.status ?? "";
      if (assessmentOnly) {
        if (!roles.has("Assessor") && !roles.has("Moderator")) return false;
        if (queueTab === "completed") {
          const completedForRole = roles.has("Moderator")
            ? workflowStatus === "moderated"
            : ["awaiting-moderation", "moderated"].includes(workflowStatus);
          return completedForRole && !row.workflow?.archivedAt;
        }
        return roles.has("Moderator")
          ? workflowStatus === "awaiting-moderation"
          : workflowStatus === "awaiting-assessment" || (workflowStatus === "returned" && row.workflow?.returnedTo !== "Facilitator");
      }
      if (profile.role === "Super User") {
        return queueTab === "completed"
          ? workflowStatus === "moderated" && !row.workflow?.archivedAt
          : workflowStatus !== "moderated";
      }
      if (isAdminRole(profile.role) || !isAssignedStaff(profile)) return true;
      if (roles.has("Facilitator")) return true;
      if (roles.has("Moderator")) return workflowStatus === "awaiting-moderation";
      if (roles.has("Assessor")) return workflowStatus === "awaiting-assessment" || (workflowStatus === "returned" && row.workflow?.returnedTo !== "Facilitator");
      return false;
    }),
  [allRows, assignments, knownProfiles, course.id, profile, assessmentOnly, queueTab]);
  const assessedCount = (row: typeof rows[number]) => row.reviewList.filter(review => !!review.status && !!review.assessmentStamp).length;
  const isAssessmentComplete = (row: typeof rows[number]) => row.analytics.poeDone > 0 && assessedCount(row) >= row.analytics.poeDone;
  const isModerationComplete = (row: typeof rows[number]) => isAssessmentComplete(row)
    && row.reviewList.filter(review => !!review.assessmentStamp
      && (review.status === "competent" || review.status === "nyc")
      && review.moderation?.status === "confirmed"
      && !!review.moderationStamp).length >= row.analytics.poeDone;
  const cohorts = [...new Set(rows.map(row => row.learner.cohortId || "Unassigned"))].sort();
  const visible = rows.filter(row => {
    const haystack = `${row.learner.name}${assessmentOnly ? "" : ` ${row.facilitators.map(item => item.name).join(" ")}`}`.toLowerCase();
    const rowStatus = row.workflow?.status ?? "draft";
    const needsAssessment = row.analytics.poeDone > row.reviewList.length;
    return (!query || haystack.includes(query.toLowerCase())) && (assessmentOnly || cohort === "all" || (row.learner.cohortId || "Unassigned") === cohort)
      && (facilitator === "all" || [...row.facilitators, ...row.assessors, ...row.moderators].some(item => item.id === facilitator))
      && (status === "all" || rowStatus === status || (status === "needs-assessment" && needsAssessment) || (status === "at-risk" && row.behind));
  });
  const displayRows = queueTab === "completed"
    ? [...visible].sort((a, b) => (a.learner.cohortId || "Unassigned").localeCompare(b.learner.cohortId || "Unassigned")
      || a.learner.name.localeCompare(b.learner.name))
    : visible;

  if (profile.role === "Learner") return <div className="card"><p>The Programme Delivery Tracker is available to delivery staff and administrators.</p></div>;
  if (!courseAllowed) return <div className="card"><p>{qualifications.length ? "Opening your assigned qualification…" : "No qualifications have been assigned to this account."}</p></div>;

  const assessed = allRows.filter(isAssessmentComplete).length;
  const moderated = allRows.filter(isModerationComplete).length;
  const waitingAssessment = allRows.filter(row => row.workflow?.status === "awaiting-assessment" && !isAssessmentComplete(row)).length;
  const waitingModeration = allRows.filter(row => row.workflow?.status === "awaiting-moderation" && !isModerationComplete(row)).length;
  const atRisk = allRows.filter(row => row.behind).length;
  const moderationConfirmationRow = rows.find(row => row.learner.id === moderationConfirmationFor);

  function exportExcel() {
    const data = visible.map(row => ({ Learner: row.learner.name, Cohort: row.learner.cohortId || "Unassigned", Client: TENANT.name,
      Qualification: course.meta.title, Facilitator: row.facilitators.map(item => item.name).join(", ") || "Unassigned",
      Assessor: row.assessors.map(item => item.name).join(", ") || "Unassigned", Moderator: row.moderators.map(item => item.name).join(", ") || "Unassigned",
      "Learning progress": pct(row.analytics.completion), Attendance: pct(row.analytics.attendanceRate), "POE items": row.analytics.poeDone,
      "Assessment reviews": row.reviewList.length, "Workflow status": statusLabel[row.workflow?.status ?? "draft"],
      "Delivery status": row.behind ? "At risk" : "On track (roll-out plan pending)", "Risk reasons": row.analytics.riskReasons.join(", ") }));
    const book = XLSX.utils.book_new(); const sheet = XLSX.utils.json_to_sheet(data);
    sheet["!cols"] = Object.keys(data[0] ?? { Learner: "" }).map(key => ({ wch: Math.max(14, key.length + 2) }));
    XLSX.utils.book_append_sheet(book, sheet, "Delivery tracker");
    XLSX.writeFile(book, `programme-delivery-tracker-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  function perform(row: typeof rows[number], next: DeliveryWorkflowStatus, actionNote = "") {
    const assignedAsAssessor = row.assessors.some(person => sameAssignedPerson(profile, person));
    const assignedAsModerator = row.moderators.some(person => sameAssignedPerson(profile, person));
    const assignedAsFacilitator = isAdminRole(profile.role) || row.facilitators.some(person => sameAssignedPerson(profile, person));
    const assessmentComplete = row.analytics.poeDone > 0
      && row.reviewList.filter(review => !!review.status && !!review.assessmentStamp).length >= row.analytics.poeDone;
    const moderationComplete = assessmentComplete && row.reviewList.filter(review => !!review.assessmentStamp
      && (review.status === "competent" || review.status === "nyc")
      && review.moderation?.status === "confirmed"
      && !!review.moderationStamp).length >= row.analytics.poeDone;
    const currentStatus = row.workflow?.status ?? "draft";
    const assessorTurn = currentStatus === "awaiting-assessment" || (currentStatus === "returned" && row.workflow?.returnedTo !== "Facilitator");
    const facilitatorTurn = currentStatus === "draft" || (currentStatus === "returned" && row.workflow?.returnedTo === "Facilitator");
    if (next === "awaiting-assessment" && (!assignedAsFacilitator || !facilitatorTurn || !row.assessors.length || !row.analytics.poeDone || row.reviewList.some(review => review.correction?.to === "Facilitator" && !review.correction.resolvedAt))) return;
    if (next === "awaiting-moderation" && !row.moderators.length) return;
    if (next === "awaiting-moderation" && (!assignedAsAssessor || !assessorTurn || !assessmentComplete)) return;
    const returnToFacilitator = next === "returned" && assignedAsAssessor && assessorTurn;
    if (next === "returned" && (!actionNote.trim() || (!returnToFacilitator && (!assignedAsModerator || currentStatus !== "awaiting-moderation")))) return;
    if (next === "moderated" && (!assignedAsModerator || currentStatus !== "awaiting-moderation")) return;
    if (next === "moderated" && !moderationComplete) return;
    const learnerName = row.learner.name; let recipients: Profile[] = []; let title = "Programme workflow updated"; let body = `${learnerName}'s workflow was updated.`;
    if (next === "awaiting-assessment") { recipients = row.assessors; title = "Assessment ready"; body = `${profile.name} submitted ${learnerName}'s work for assessment.`; }
    else if (next === "awaiting-moderation") {
      recipients = row.moderators; title = "Moderation required";
      body = assignedAsAssessor
        ? `${profile.name} completed ${learnerName}'s assessment for ${course.meta.title}. Review and moderate the submitted evidence.`
        : `${profile.name} resubmitted ${learnerName}'s work for internal moderation. Review the submitted evidence.`;
    }
    else if (next === "moderated") { recipients = [...row.assessors, ...row.facilitators]; title = "Internal moderation complete"; body = `${profile.name} confirmed the assessment results for ${learnerName}.`; }
    else if (next === "returned") { recipients = returnToFacilitator ? row.facilitators : row.assessors; title = returnToFacilitator ? "Assessment returned for correction" : "Moderation returned for correction"; body = `${profile.name} returned ${learnerName}'s work for correction: ${actionNote.trim()}`; }
    transition(profile, row.workflowLearnerId, next, actionNote, recipients.flatMap(idsFor), title, body, {
      preserveAssessmentDetails: next === "awaiting-moderation" && !assignedAsAssessor,
      returnedTo: returnToFacilitator ? "Facilitator" : "Assessor",
      learnerAliases: learnerIds(row.learner),
      sourceDocs: row.sourceDocs,
    });
    if (hasQueueTabs && (next === "moderated" || next === "awaiting-moderation")) {
      setQueueTab("completed");
      setStatus("all");
    }
    setNoteFor(null); setPendingAction(null); setNote("");
  }

  async function handleWorkflowRefresh() {
    if (refreshingWorkflow) return;
    setRefreshingWorkflow(true);
    setWorkflowRefreshMessage("");
    try {
      await refreshWorkflow();
      setWorkflowRefreshMessage("Workflow refreshed.");
    } catch (error) {
      setWorkflowRefreshMessage(error instanceof Error ? error.message : "Could not refresh workflow. Please try again.");
    } finally {
      setRefreshingWorkflow(false);
    }
  }

  function requestReset(row: typeof rows[number]) {
    if (profile.role !== "Super User") return;
    setResetTarget({
      learnerIds: [...new Set([row.workflowLearnerId, ...learnerIds(row.learner)])],
      name: row.learner.name,
    });
    setResetPassword("");
    setResetError("");
  }

  function requestArchive(row: typeof rows[number]) {
    if (profile.role !== "Super User" || row.workflow?.status !== "moderated" || row.workflow.archivedAt) return;
    setArchiveTarget({
      learnerIds: [...new Set([row.workflowLearnerId, ...learnerIds(row.learner)])],
      name: row.learner.name,
    });
    setArchiveError("");
  }

  async function confirmArchive() {
    if (!archiveTarget || archiveBusy || profile.role !== "Super User") return;
    setArchiveBusy(true);
    setArchiveError("");
    try {
      await archiveCompleted(profile, archiveTarget.learnerIds);
      setExpanded(null);
      setArchiveTarget(null);
    } catch (reason) {
      setArchiveError(reason instanceof Error ? reason.message : "The completed submission could not be archived.");
    } finally {
      setArchiveBusy(false);
    }
  }

  function closeReset() {
    if (resetBusy) return;
    setResetTarget(null);
    setResetPassword("");
    setResetError("");
  }

  async function confirmReset() {
    if (!resetTarget || !resetPassword || resetBusy || profile.role !== "Super User") return;
    setResetBusy(true);
    setResetError("");
    try {
      let verified = false;
      if (supabase) {
        const { data: userData, error: userError } = await supabase.auth.getUser();
        const email = userData.user?.email;
        if (userError || !email) throw new Error("Your signed-in Super User account could not be verified.");
        const verifier = makeHeadlessClient();
        if (!verifier) throw new Error("Secure password verification is unavailable.");
        const { data, error } = await verifier.auth.signInWithPassword({ email, password: resetPassword });
        verified = !error && data.user?.id === userData.user?.id;
      } else {
        verified = await verifyPassword(resetPassword, profile.passwordHash);
      }
      if (!verified) {
        setResetError("Incorrect Super User password. The workflow was not reset.");
        return;
      }
      await resetWorkflow(profile, resetTarget.learnerIds);
      setNoteFor(null); setPendingAction(null); setNote("");
      setExpanded(null);
      setQuery(""); setCohort("all"); setFacilitator("all"); setStatus("all");
      setResetTarget(null); setResetPassword("");
    } catch (reason) {
      setResetError(reason instanceof Error ? reason.message : "The password could not be verified. Try again.");
    } finally {
      setResetBusy(false);
    }
  }

  if (evidenceFor) return <>
    <button type="button" className="btn ghost sm" onClick={() => setEvidenceFor(null)}><Icon name="chevronLeft" size={16} />Back to delivery tracker</button>
    <Suspense fallback={<LoadingIndicator label="Loading learner evidence…" />}>
      <LearnerEvidencePage key={evidenceFor} profile={profile} initialLearnerId={evidenceFor} />
    </Suspense>
  </>;

  if (compact) {
    const row = allRows.find(item => item.learner.id === learnerId);
    if (!row) return null;
    const stage = row.workflow?.status ?? "draft";
    const facilitatorTurn = stage === "draft" || (stage === "returned" && row.workflow?.returnedTo === "Facilitator");
    const assessorTurn = stage === "awaiting-assessment" || (stage === "returned" && row.workflow?.returnedTo !== "Facilitator");
    const facilitator = isAdminRole(profile.role) || row.facilitators.some(person => sameAssignedPerson(profile, person));
    const assessor = row.assessors.some(person => sameAssignedPerson(profile, person));
    const moderator = row.moderators.some(person => sameAssignedPerson(profile, person));
    const correctionsPending = row.reviewList.some(review => review.correction?.to === "Facilitator" && !review.correction.resolvedAt);
    const returnNote = row.workflow?.returnedTo === "Facilitator" ? row.workflow.assessorNote : row.workflow?.moderatorNote;
    return <section className="card poe-workflow-card" aria-label="Evidence workflow">
      <strong>{stage === "returned" ? `Corrections required · ${row.workflow?.returnedTo ?? "Assessor"}` : statusLabel[stage]}</strong>
      {stage === "returned" && <p>{returnNote}</p>}
      <p>{facilitatorTurn ? stage === "draft" ? "Upload the evidence below, then send it for assessment." : "Upload the corrected documents below, then send them for assessment." : assessorTurn ? "Mark and stamp the current evidence, then send it for moderation. Previous versions remain available for comparison." : stage === "awaiting-moderation" ? "Review and stamp the current assessment, then uphold the results or return them with a correction note." : "Assessment and moderation are complete. Saved versions remain available below."}</p>
      <div className="delivery-actions">
        {facilitator && facilitatorTurn && <button className="btn primary" disabled={!row.assessors.length || !row.analytics.poeDone || correctionsPending} onClick={() => perform(row, "awaiting-assessment")}>{stage === "returned" ? "Resubmit to assessor" : "Send to assessor"}</button>}
        {assessor && assessorTurn && <><button className="btn primary" disabled={!isAssessmentComplete(row) || !row.moderators.length} onClick={() => perform(row, "awaiting-moderation")}>Send to moderator</button><button className="btn ghost" disabled={!row.facilitators.length} onClick={() => { setNoteFor(row.learner.id); setPendingAction("returned"); setNote(""); }}>Return to facilitator</button></>}
        {moderator && stage === "awaiting-moderation" && <><button className="btn primary" disabled={!isModerationComplete(row)} onClick={() => perform(row, "moderated")}>Complete moderation</button><button className="btn ghost" onClick={() => { setNoteFor(row.learner.id); setPendingAction("returned"); setNote(""); }}>Return to assessor</button></>}
      </div>
      {facilitator && facilitatorTurn && correctionsPending && <small>Upload a correction for each returned item before resubmitting.</small>}
      {assessor && assessorTurn && !isAssessmentComplete(row) && <small>Every current evidence item needs an assessment decision and an assessor stamp.</small>}
      {facilitator && facilitatorTurn && !row.assessors.length && <small>Assign an assessor to this learner before sending the work.</small>}
      {assessor && assessorTurn && !row.moderators.length && <small>Assign a moderator to this learner before sending the work.</small>}
      {assessor && assessorTurn && !row.facilitators.length && <small>Assign a facilitator before returning work for correction.</small>}
      {noteFor === row.learner.id && <div className="workflow-note"><label className="workflow-note-field">What needs correcting?<textarea value={note} onChange={event => setNote(event.target.value)} /></label><button className="btn primary" disabled={!note.trim()} onClick={() => { perform(row, "returned", note); }}>Return for correction</button><button className="btn ghost" onClick={() => setNoteFor(null)}>Cancel</button></div>}
    </section>;
  }
  return <div className={`delivery-tracker${assessmentOnly ? " assessment-queue" : ""}`}>
    <div className="delivery-head"><div className="delivery-title">{!assessmentOnly && <img className="delivery-heading-art" src="/images/learning-activities/cohort-progress.svg" alt="" width="80" height="80" />}<span className="eyebrow">{assessmentOnly ? queueTitle : "Programme monitoring"}</span><h1>{assessmentOnly ? queueTitle : "Programme Delivery Tracker"}</h1><p><strong>{course.meta.title}</strong>{!assessmentOnly && <span>SAQA {course.meta.saqaId} · NQF {course.meta.nqfLevel} · {TENANT.name} · Live LMS data</span>}</p></div>
      <div className="delivery-head-actions no-print"><Select className="delivery-qualification-select" ariaLabel="Select qualification" value={course.id} onChange={setActiveCourse} options={qualifications.map(item => ({ value: item.id, label: item.meta.title }))} />
      {assessmentOnly && <button type="button" className="delivery-refresh-btn" onClick={() => void handleWorkflowRefresh()} disabled={refreshingWorkflow}>
        <Icon name="refresh" size={16} /> {refreshingWorkflow ? "Refreshing…" : "Refresh workflow"}
      </button>}
      {!assessmentOnly && <div className="delivery-export no-print"><button className="btn ghost" onClick={exportExcel}><Icon name="download" size={16} /> Export Excel</button><button className="btn primary" onClick={() => window.print()}><Icon name="download" size={16} /> Export PDF</button></div>}</div>
    </div>
    {hasQueueTabs && <div className="tabs delivery-queue-tabs" role="group" aria-label="Submission status">
      <button type="button" className={`tab${queueTab === "active" ? " active" : ""}`} aria-pressed={queueTab === "active"} onClick={() => { setQueueTab("active"); setStatus("all"); }}>In progress</button>
      <button type="button" className={`tab${queueTab === "completed" ? " active" : ""}`} aria-pressed={queueTab === "completed"} onClick={() => { setQueueTab("completed"); setStatus("all"); }}>Completed</button>
    </div>}
    {assessmentOnly && workflowRefreshMessage && <span className="delivery-refresh-status" role="status" aria-live="polite">{workflowRefreshMessage}</span>}
    {!assessmentOnly && <>
      <div className="delivery-plan-banner"><img src="/images/learning-activities/training-calendar.svg" alt="" width="44" height="44" /><div><strong>Roll-out plan pending</strong><span>Add programme milestones later to calculate expected progress and deadline-based delays. Current risk uses live learner engagement.</span></div></div>
      <div className="delivery-kpis"><div><span>Learners</span><strong>{allRows.length}</strong></div><div><span>Awaiting assessment</span><strong>{waitingAssessment}</strong></div><div><span>Assessed</span><strong>{assessed}</strong></div><div><span>Awaiting internal moderation</span><strong>{waitingModeration}</strong></div><div><span>Internally moderated</span><strong>{moderated}</strong></div><div className={atRisk ? "risk" : ""}><span>At risk</span><strong>{atRisk}</strong></div></div>
    </>}
    <div className={`delivery-filters no-print${assessmentOnly ? " assessment-only" : ""}`}><input name="learner-search" autoComplete="off" value={query} onChange={e => setQuery(e.target.value)} placeholder={assessmentOnly ? "Search assigned learners" : "Search learner or facilitator"} />
      {!assessmentOnly && <>
      <Select className="delivery-filter-select" ariaLabel="Filter by cohort" value={cohort} onChange={setCohort} options={[{ value: "all", label: "All cohorts" }, ...cohorts.map(value => ({ value, label: value }))]} />
      <Select className="delivery-filter-select" ariaLabel="Filter by staff member" value={facilitator} onChange={setFacilitator} options={[{ value: "all", label: "All staff" }, ...staff.filter(item => {
        if (item.role === "Super User") return true;
        if (["Facilitator", "Assessor", "Moderator"].includes(item.role) || item.staffRoles?.some(role => ["Facilitator", "Assessor", "Moderator"].includes(role))) return true;
        const roles = staffRolesForProfile(item, assignments, knownProfiles);
        return roles.has("Facilitator") || roles.has("Assessor") || roles.has("Moderator");
      }).map(item => ({ value: item.id, label: item.name }))]} />
      <Select className="delivery-filter-select" ariaLabel="Filter by status" value={status} onChange={setStatus} options={[{ value: "all", label: "All statuses" }, { value: "needs-assessment", label: "Needs assessment" }, { value: "awaiting-assessment", label: "Awaiting assessment" }, { value: "awaiting-moderation", label: "Awaiting moderation" }, { value: "moderated", label: "Moderation complete" }, { value: "returned", label: "Returned" }, { value: "at-risk", label: "At risk" }]} />
      </>}
    </div>
    <div className="delivery-table-wrap"><table className="delivery-table"><thead><tr><th>Learner</th>{assessmentOnly ? <><th>Queue status</th><th></th></> : <><th>Delivery team</th><th>Progress</th><th>Assessment</th><th>Moderation</th><th>Programme status</th><th></th></>}</tr></thead><tbody>{displayRows.map((row, index) => {
      const workflowStatus = row.workflow?.status ?? "draft"; const open = expanded === row.learner.id;
      const cohortLabel = row.learner.cohortId || "Unassigned";
      const previousCohort = index > 0 ? displayRows[index - 1].learner.cohortId || "Unassigned" : "";
      const showCohortHeader = queueTab === "completed" && cohortLabel !== previousCohort;
      const canFacilitate = isAdminRole(profile.role) || row.facilitators.some(person => sameAssignedPerson(profile, person));
      const canAssess = row.assessors.some(person => sameAssignedPerson(profile, person));
      const canModerate = row.moderators.some(person => sameAssignedPerson(profile, person));
      const assessedItems = row.reviewList.filter(review => !!review.status && !!review.assessmentStamp);
      const moderatedItems = row.reviewList.filter(review => !!review.assessmentStamp
        && (review.status === "competent" || review.status === "nyc")
        && review.moderation?.status === "confirmed"
        && !!review.moderationStamp);
      const assessmentComplete = row.analytics.poeDone > 0 && assessedItems.length >= row.analytics.poeDone;
      const moderationComplete = assessmentComplete && moderatedItems.length >= row.analytics.poeDone;
      const canSubmitModeration = canAssess && (workflowStatus === "awaiting-assessment" || (workflowStatus === "returned" && row.workflow?.returnedTo !== "Facilitator"));
      const decisionsRemaining = Math.max(0, row.analytics.poeDone - assessedItems.length);
      const moderationLabel = !assessmentComplete ? "Not assessed" : !moderationComplete ? "Not moderated" : statusLabel[workflowStatus];
      const moderatorName = moderationComplete ? row.workflow?.moderatedBy : undefined;
      const lastAssessmentStamp = row.reviewList
        .filter(review => review.assessmentStamp)
        .map(review => ({ at: review.assessmentStamp!.uploadedAt, by: review.by }))
        .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
      const workflowEvents = [
        ...(row.workflow?.history ?? []).map((item, index) => ({ key: `workflow-${index}`, at: item.at, by: item.by, title: item.status === "returned" ? `Returned to ${(item.returnedTo ?? "Assessor").toLowerCase()}` : item.status === "awaiting-assessment" ? "Submitted for assessment" : item.status === "awaiting-moderation" ? "Submitted for moderation" : statusLabel[item.status], note: item.note })),
        ...row.reviewList.flatMap((review, index) => [
          ...(review.moderation ? [{ key: `moderation-decision-${index}`, at: review.moderation.at, by: review.moderation.by, title: review.moderation.status === "confirmed" ? "Moderation confirmed" : "Moderation referred", note: review.moderation.note }] : []),
          ...(review.moderationStamp ? [{ key: `moderation-stamp-${index}`, at: review.moderationStamp.uploadedAt, by: review.moderation?.by ?? "Moderator", title: "Moderation stamp saved", note: undefined }] : []),
        ]),
        ...(lastAssessmentStamp ? [{ key: "assessment-latest", at: lastAssessmentStamp.at, by: lastAssessmentStamp.by, title: "Assessment completed", note: undefined }] : []),
      ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
        .filter((item, index, events) => {
          if (item.title === "Internal moderation complete" || item.title === "Moderation confirmed" || item.title === "Moderation referred") {
            return events.findIndex(event => event.title === item.title) === index;
          }
          if (item.title === "Moderation stamp saved") {
            return events.findIndex(event => event.title === item.title) === index;
          }
          return true;
        });
      return <Fragment key={row.learner.id}>{showCohortHeader && <tr className="delivery-cohort-heading"><th colSpan={assessmentOnly ? 3 : 7} scope="rowgroup">{cohortLabel}</th></tr>}<tr className={open ? "open" : ""}>
        <td>
          <button
            type="button"
            className="delivery-learner-open"
            aria-expanded={open}
            aria-label={`${open ? "Hide" : "View"} details for ${row.learner.name}`}
            onClick={() => setExpanded(open ? null : row.learner.id)}
          >
            <strong>{row.learner.name}</strong>
          </button>
          {!assessmentOnly && <span>{row.learner.cohortId || "No cohort"}</span>}
          <button type="button" className="btn ghost sm" onClick={() => onOpenEvidence ? onOpenEvidence(row.learner.id) : setEvidenceFor(row.learner.id)}
            aria-label={`Open Assessment Instrument and Logbook for ${row.learner.name}`}>Assessment Instrument &amp; Logbook</button>
        </td>
        {assessmentOnly ? <>
          <td><span className={`workflow-chip ${workflowStatus}`}>{statusLabel[workflowStatus as DeliveryWorkflowStatus]}</span><span>{row.analytics.poeDone} evidence item{row.analytics.poeDone === 1 ? "" : "s"} · {assessedItems.length} assessed</span></td>
          <td><button className="icon-btn" onClick={() => setExpanded(open ? null : row.learner.id)} aria-label="View assessment workflow"><Icon name="chevronDown" size={17} /></button></td>
        </> : <>
          <td><div className="delivery-team-inline"><span><b>F:</b> {row.facilitators.map(item => item.name).join(", ") || "Unassigned"}</span><span><b>A:</b> {row.assessors.map(item => item.name).join(", ") || "Unassigned"}</span><span><b>M:</b> {row.moderators.map(item => item.name).join(", ") || "Unassigned"}</span></div></td>
          <td><strong>{pct(row.analytics.completion)}</strong><span>Attendance {pct(row.analytics.attendanceRate)} · POE {row.analytics.poeDone}</span></td><td><span className={`workflow-chip ${workflowStatus}${assessmentComplete ? " assessment-complete" : ""}`}>{assessmentComplete ? "Assessment complete" : assessedItems.length ? `${assessedItems.length} of ${row.analytics.poeDone} assessed` : "Not assessed"}</span><span>{decisionsRemaining ? `${decisionsRemaining} stamped decision${decisionsRemaining === 1 ? "" : "s"} remaining` : "All uploaded evidence assessed"}</span></td>
          <td><span className={`workflow-chip ${moderationComplete ? workflowStatus : "draft"}`}>{moderationLabel}</span><span>{moderatorName || "—"}</span></td><td><span className={`delivery-health ${row.behind ? "risk" : "pending"}`}>{row.behind ? "At risk" : "Plan pending"}</span><span>{row.analytics.riskReasons.join(" · ") || "No current risk signals"}</span></td><td><button className="icon-btn" onClick={() => setExpanded(open ? null : row.learner.id)} aria-label="View learner details"><Icon name="chevronDown" size={17} /></button></td>
        </>}
      </tr>{open && <tr className="delivery-detail"><td colSpan={assessmentOnly ? 3 : 7}><div className={`delivery-detail-grid${assessmentOnly ? " assessment-only" : ""}`}>{!assessmentOnly && <section className="delivery-detail-panel"><h3>Live learner progress</h3><table className="delivery-detail-table"><tbody>
        <tr><th scope="row">Learning completion</th><td>{pct(row.analytics.completion)}</td></tr>
        <tr><th scope="row">Attendance</th><td>{row.analytics.attendance}/{row.analytics.attendanceExpected}</td></tr>
        <tr><th scope="row">POE evidence</th><td>{row.analytics.poeDone}</td></tr>
        <tr><th scope="row">Assessor decisions</th><td>{row.reviewList.length}</td></tr>
        </tbody></table></section>}
        <section className="delivery-detail-panel"><h3>Workflow history</h3><table className="delivery-detail-table workflow-history-table"><thead><tr><th scope="col">Activity</th><th scope="col">Completed by</th><th scope="col">Date and time</th></tr></thead><tbody>{workflowEvents.length ? workflowEvents.map(item => <tr key={item.key}><td>{item.title}{item.note && <small>{item.note}</small>}</td><td>{item.by}</td><td>{new Date(item.at).toLocaleString()}</td></tr>) : <tr><td colSpan={3}>No workflow activity yet.</td></tr>}</tbody></table></section></div>
        <div className="delivery-actions no-print">{canFacilitate && (workflowStatus === "draft" || (workflowStatus === "returned" && row.workflow?.returnedTo === "Facilitator")) && <button className="btn primary" disabled={!row.assessors.length || !row.analytics.poeDone || row.reviewList.some(review => review.correction?.to === "Facilitator" && !review.correction.resolvedAt)} onClick={() => perform(row, "awaiting-assessment")}>{workflowStatus === "returned" ? "Resubmit for assessment" : "Submit for assessment"}</button>}{canSubmitModeration && <button className="btn primary" disabled={!assessmentComplete || !row.moderators.length} onClick={() => { setNote(""); setModerationConfirmationFor(row.learner.id); }}>{workflowStatus === "returned" ? "Resubmit for moderation" : "Submit for moderation"}</button>}{canSubmitModeration && <button className="btn ghost" disabled={!row.facilitators.length} onClick={() => { setNoteFor(row.learner.id); setPendingAction("returned"); }}>Return to facilitator</button>}{canModerate && workflowStatus === "awaiting-moderation" && <><button className="btn primary" disabled={!moderationComplete} data-app-tooltip={!moderationComplete ? "Confirm and stamp every evidence item before completing moderation." : undefined} onClick={() => { setNoteFor(row.learner.id); setPendingAction("moderated"); }}>Complete internal moderation</button><button className="btn ghost" onClick={() => { setNoteFor(row.learner.id); setPendingAction("returned"); }}>Return to assessor</button></>}{profile.role === "Super User" && workflowStatus === "moderated" && !row.workflow?.archivedAt && <button className="btn ghost" onClick={() => requestArchive(row)}>Remove from completed</button>}{profile.role === "Super User" && <button className="btn ghost" onClick={() => requestReset(row)}>Reset workflow</button>}{!row.assessors.length && ["draft", "returned"].includes(workflowStatus) && <span className="mini-note">Assign an assessor before submission.</span>}{canAssess && ["draft", "awaiting-assessment", "returned"].includes(workflowStatus) && decisionsRemaining > 0 && <span className="mini-note">Assess and stamp the remaining {decisionsRemaining} uploaded POE item{decisionsRemaining === 1 ? "" : "s"}.</span>}{canSubmitModeration && !assessmentComplete && <span className="mini-note">Complete assessment of all uploaded evidence before submitting for moderation.</span>}{canSubmitModeration && assessmentComplete && !row.moderators.length && <span className="mini-note">Assign a moderator before submitting for moderation.</span>}</div>
        {noteFor === row.learner.id && pendingAction && <div className="workflow-note">
          <label className="workflow-note-field">
            <span>{pendingAction === "returned" ? "Reason for return (required)" : "Comments (optional)"}</span>
            <textarea autoFocus value={note} onChange={e => setNote(e.target.value)} aria-required={pendingAction === "returned"} placeholder={pendingAction === "returned" ? "Explain what needs correcting" : "Add assessment or moderation comments"}/>
          </label>
          <div className="workflow-note-actions">
            <button className="btn primary" disabled={pendingAction === "returned" && !note.trim()} onClick={() => perform(row, pendingAction, note)}>Confirm</button>
            <button className="btn ghost" onClick={() => { setNoteFor(null); setPendingAction(null); }}>Cancel</button>
          </div>
        </div>}
      </td></tr>}</Fragment>;
    })}</tbody></table>{!visible.length && <div className="delivery-empty">{loadingLearners ? <LoadingIndicator label="Loading learner records…" /> : rows.length ? <><p>No learners match these filters.</p><button className="btn ghost" onClick={() => { setQuery(""); setCohort("all"); setFacilitator("all"); setStatus("all"); }}>Clear filters</button></> : queueTab === "completed" ? "No completed submissions to display." : staffRolesForProfile(profile, assignments, knownProfiles).has("Moderator") && !isAdminRole(profile.role) ? "No learners have been sent for moderation." : "No learner profiles are available for this account."}</div>}</div>
    {!assessmentOnly && <section className="delivery-documents" aria-labelledby="delivery-documents-title">
      <div className="delivery-documents-copy"><h2 id="delivery-documents-title">Workflow documents</h2><p>Open the programme reports and supporting documents.</p></div>
      <div className="delivery-document-links">
        <button type="button" className="delivery-refresh-btn" onClick={() => void handleWorkflowRefresh()} disabled={refreshingWorkflow}>
          <Icon name="refresh" size={16} /> {refreshingWorkflow ? "Refreshing…" : "Refresh workflow"}
        </button>
        <a href={ASSESSOR_REPORT} target="_blank" rel="noreferrer">Assessor report</a>
        <a href={MODERATOR_REPORT} target="_blank" rel="noreferrer">Moderator report</a>
        <a href={CLOSURE_REPORT} target="_blank" rel="noreferrer">Project closure report</a>
        {workflowRefreshMessage && <span className="delivery-refresh-status" role="status" aria-live="polite">{workflowRefreshMessage}</span>}
      </div>
    </section>}
    {moderationConfirmationRow && <Modal
      title="Confirm moderation submission"
      className="moderation-submit-confirm"
      onClose={() => { setModerationConfirmationFor(null); setNote(""); }}
      actions={<>
        <button type="button" className="btn ghost" onClick={() => { setModerationConfirmationFor(null); setNote(""); }}>Cancel</button>
        <button type="button" className="btn moderation-submit-danger" onClick={() => {
          setModerationConfirmationFor(null);
          perform(moderationConfirmationRow, "awaiting-moderation", note);
        }}>I confirm and submit</button>
      </>}
    >
      <p>Are you sure you want to submit <strong>{moderationConfirmationRow.learner.name}</strong>&apos;s work for moderation?</p>
      <p>Confirm that you have followed the required marking procedures, checked the submitted evidence, and completed every assessment decision.</p>
      <label className="workflow-note-field moderation-submit-note">
        <span>Comments (optional)</span>
        <textarea rows={3} value={note} onChange={event => setNote(event.target.value)} placeholder="Add assessment or moderation comments" />
      </label>
    </Modal>}
    {resetTarget && <Modal title="Reset learner workflow" onClose={closeReset} actions={<>
      <button type="button" className="btn ghost" disabled={resetBusy} onClick={closeReset}>Cancel</button>
      <button type="button" className="btn danger" disabled={resetBusy || !resetPassword} onClick={() => void confirmReset()}>{resetBusy ? "Verifying…" : "Verify and reset"}</button>
    </>}>
      <p>Reset the workflow for <strong>{resetTarget.name}</strong>?</p>
      <p>This clears assessment and moderation decisions, stamps and checkmarks, workflow history, and notifications. Uploaded evidence is kept so the assessment can be completed again.</p>
      <div className="field">
        <label htmlFor="workflow-reset-password">Super User password</label>
        <PasswordInput id="workflow-reset-password" value={resetPassword} onChange={setResetPassword} autoComplete="current-password" autoFocus required />
      </div>
      {resetError && <p className="auth-error" role="alert">{resetError}</p>}
    </Modal>}
    {archiveTarget && <Modal
      title="Remove completed submission?"
      onClose={() => { if (!archiveBusy) setArchiveTarget(null); }}
      actions={<>
        <button type="button" className="btn ghost" disabled={archiveBusy} onClick={() => setArchiveTarget(null)}>Cancel</button>
        <button type="button" className="btn primary" disabled={archiveBusy} onClick={() => void confirmArchive()}>{archiveBusy ? "Archiving…" : "Archive submission"}</button>
      </>}
    >
      <p>Remove <strong>{archiveTarget.name}</strong>&apos;s submission from the assessor and moderator completed tabs?</p>
      <p>The evidence, stamps, decisions and workflow history will be kept.</p>
      {archiveError && <p className="auth-error" role="alert">{archiveError}</p>}
    </Modal>}
  </div>;
}
