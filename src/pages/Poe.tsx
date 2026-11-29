import { assignmentFor, canSeeProfile, isAssignedStaff, useAssignments } from "../lib/assignments";
import { isAdminRole } from "../types";
import { useEffect, useRef, useState } from "react";
import JSZip from "jszip";
import { Icon } from "../icons";
import type { PoeDoc, Profile } from "../types";
import { MAX_POE_FILES, POE_SECTIONS, POE_TOTAL } from "../data/course";
import { loadPoeDocs, loadProfiles, poeItemCount, useDeliveryWorkflow, usePoe, usePoeReviews } from "../store";
import { activeCourseId } from "../data/courses";
import { downloadDoc, getFileBlob, getFileUrl, uploadFile, userPrefix } from "../lib/files";
import {
  fetchCloudDirectory,
  remoteOnlyProfiles,
  resolveCloudLink,
  type CloudDirectory,
} from "../lib/directory";
import { logAudit } from "../lib/audit";
import { Avatar } from "../components/Avatar";
import { Ring } from "../components/Ring";
import { Select } from "../components/Select";
import { VerdictSwitch } from "../components/VerdictSwitch";
import { ConfirmModal, PromptModal } from "../components/Modal";

const MAX_FILE_MB = 10;

/** Evidence uploads are limited to document / image / archive formats. */
const ALLOWED_EXTENSIONS = [
  "pdf", "xls", "xlsx", "ppt", "pptx",
  "png", "jpg", "jpeg", "webp", "heic", "gif",
  "txt", "csv", "zip",
];
const ACCEPT_ATTR = ALLOWED_EXTENSIONS.map((e) => `.${e}`).join(",");

function fmtSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function PoePage({ profile }: { profile: Profile }) {
  const [selectedSection, setSelectedSection] = useState(POE_SECTIONS[0]?.heading ?? "");
  const assignments = useAssignments();
  const isSuper = isAdminRole(profile.role);
  // assessors and moderators may open any learner's POE (read-only); the super user may also manage it
  const canBrowse = isSuper || isAssignedStaff(profile);
  // Cloud directory: students who sign in with their own accounts live in
  // other accounts' storage, so the browse dropdown must merge them in —
  // along with their POE document indexes — exactly like the People page.
  const [cloud, setCloud] = useState<CloudDirectory | null>(null);
  useEffect(() => {
    if (!canBrowse) return;
    let alive = true;
    void fetchCloudDirectory().then((d) => {
      if (alive && d) setCloud(d);
    });
    return () => {
      alive = false;
    };
  }, [canBrowse]);
  const localProfiles = loadProfiles();
  const remoteProfiles = canBrowse && cloud ? remoteOnlyProfiles(localProfiles, cloud.profiles) : [];
  const profiles = [...localProfiles, ...remoteProfiles].filter(p => canSeeProfile(profile, p, assignments)).sort((a, b) =>
    a.id === profile.id
      ? -1
      : b.id === profile.id
        ? 1
        : a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
  );
  const [viewId, setViewId] = useState(profile.id);
  const safeViewId = profiles.some(p => p.id === viewId) ? viewId : profile.id;
  const viewing = profiles.find((p) => p.id === safeViewId) ?? profile;
  const staffAssignment = assignmentFor(profile, assignments);
  const viewingIds = [viewing.id, viewing.cloudUserId].filter((id): id is string => !!id);
  const assignedToViewing = isAssignedStaff(profile) && staffAssignment.courseIds.includes(activeCourseId()) &&
    viewingIds.some(id => staffAssignment.learnerIds.includes(id));
  const readOnly = safeViewId !== profile.id && !isSuper;
  const canEdit = safeViewId === profile.id || isSuper;
  // Assigned assessors and moderators must be able to inspect the source evidence.
  const canDownload = safeViewId === profile.id || isSuper || assignedToViewing;

  const { docs: ownDocs, saveDoc, removeDoc } = usePoe(safeViewId);
  // Documents a cloud-account student uploaded under their own account are
  // not in this account's storage — pull them from the directory. Documents
  // stored locally win on key collisions; a locally-managed profile with its
  // own uploads keeps using the local copy (mirrors the People page).
  const isRemoteProfile = !localProfiles.some((p) => p.id === safeViewId);
  const cloudLink = resolveCloudLink(viewing, cloud);
  const cloudDocs = (cloudLink && cloud?.poe[cloudLink.cloudId]) || cloud?.poe[safeViewId];
  const docs: Record<string, PoeDoc> =
    cloudDocs && (isRemoteProfile || Object.keys(ownDocs).length === 0)
      ? { ...cloudDocs, ...ownDocs }
      : ownDocs;
  const { reviews, setReview, clearReview } = usePoeReviews();
  const { records: deliveryRecords, transition: transitionDelivery } = useDeliveryWorkflow();
  // Assessment decisions belong to the assessor. Moderators review the
  // completed assessment from the Programme Delivery Tracker.
  const canReview = profile.role === "Assessor" && viewing.role === "Learner" &&
    assignedToViewing;
  const canModerate = profile.role === "Moderator" && viewing.role === "Learner" && assignedToViewing;
  const viewReviews = reviews[safeViewId] ?? {};
  const reviewedCount = Object.keys(viewReviews).length;
  const competentCount = Object.values(viewReviews).filter((r) => r.status === "competent").length;
  const fileRef = useRef<HTMLInputElement>(null);
  const [pendingItem, setPendingItem] = useState<string | null>(null);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nycItem, setNycItem] = useState<string | null>(null);
  const [moderationAction, setModerationAction] = useState<"moderated" | "returned" | null>(null);
  const [preview, setPreview] = useState<{ doc: PoeDoc; url: string } | null>(null);
  const [confirmCohortDownload, setConfirmCohortDownload] = useState(false);
  const [cohortDownloadBusy, setCohortDownloadBusy] = useState(false);

  useEffect(() => {
    if (!preview) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPreview(null);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [preview]);

  async function previewDoc(doc: PoeDoc) {
    setError(null);
    const url = await getFileUrl(doc);
    if (!url) {
      setError(`Could not open ${doc.name}. Please try downloading it instead.`);
      return;
    }
    setPreview({ doc, url });
  }

  const done = poeItemCount(docs);

  /** All files uploaded for an item, oldest key first (multi-file keys use "id__n"). */
  const filesFor = (itemId: string) =>
    Object.entries(docs)
      .filter(([k]) => k === itemId || k.startsWith(`${itemId}__`))
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
      .map(([key, doc]) => ({ key, doc }));

  function recordAssessmentDecision(itemId: string, status: "competent" | "nyc", note?: string) {
    setReview(profile, safeViewId, itemId, status, note);
  }

  function recordModeration(status: "moderated" | "returned", note: string) {
    if (!canModerate || deliveryRecords[safeViewId]?.status !== "awaiting-moderation") return;
    if (status === "returned" && !note.trim()) { setError("Add a correction reason before returning the assessment."); return; }
    const assessors = localProfiles.filter(person => person.role === "Assessor" && (() => {
      const assigned = assignmentFor(person, assignments);
      const ids = [person.id, person.cloudUserId].filter((id): id is string => !!id);
      return assigned.courseIds.includes(activeCourseId()) && viewingIds.some(id => assigned.learnerIds.includes(id)) && ids.length > 0;
    })());
    const recipients = assessors.flatMap(person => [person.id, person.cloudUserId].filter((id): id is string => !!id));
    transitionDelivery(profile, safeViewId, status, note.trim() || undefined, recipients,
      status === "returned" ? "Moderation returned for correction" : "Internal moderation complete",
      status === "returned"
        ? `${profile.name} returned ${viewing.name}'s assessment for correction: ${note.trim()}`
        : `${profile.name} confirmed the assessment results for ${viewing.name}.`);
    setModerationAction(null);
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
    setError(null);
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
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
      const prefix = await userPrefix();
      const doc: PoeDoc = await uploadFile(
        `${prefix}/poe/${safeViewId}/${pendingItem}`,
        file,
        setUploadPct
      );
      if (!saveDoc(pendingItem, doc)) {
        setError("Storage is full — remove some documents and try again.");
      } else {
        logAudit(profile, "poe.upload", `Uploaded "${file.name}" for POE item ${pendingItem}`, {
          id: viewing.id,
          name: viewing.name,
        });
      }
    } catch {
      setError("The file could not be uploaded — check your connection and try again.");
    }
    setUploadPct(null);
    setPendingItem(null);
  }

  return (
    <>
      <div className="eyebrow">
        <Icon name="folder" size={15} />
        Portfolio of Evidence
      </div>
      <div className="poe-page-heading">
        <div>
          <h1 className="page-title">Portfolio of Evidence</h1>
          <p className="page-sub">System Support NQF Level 5 Learnership · Investec Group</p>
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

      {canBrowse && (
        <div className="poe-viewer card">
          <Icon name="shield" size={18} />
          <span>
            {profile.role} — {isSuper ? "viewing and managing" : "viewing (read-only)"} POE for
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

      <div className="card poe-progress">
        <Ring value={done / POE_TOTAL} size={110} stroke={9} label={`${done} / ${POE_TOTAL}`} />
        <div style={{ flex: 1 }}>
          <div className="lbl">
            {done} POE item{done === 1 ? "" : "s"} uploaded across all sections — the full Portfolio of Evidence must be complete before certification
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
        </div>
        {canDownload && (
          <div className="poe-download-all-wrap">
            <span className="poe-download-owner">{viewing.name}&apos;s POE</span>
            <button
              className="btn ghost poe-upload"
              onClick={downloadAll}
              disabled={done === 0}
              title={done === 0 ? `No documents uploaded for ${viewing.name}` : `Download all of ${viewing.name}'s POE documents as a ZIP`}
            >
              <Icon name="download" size={15} />
              Download all
            </button>
          </div>
        )}
      </div>

      {canModerate && deliveryRecords[safeViewId]?.status === "awaiting-moderation" && (
        <div className="poe-moderation-bar">
          <div><strong>Internal moderation required</strong><span>Review the uploaded evidence and the assessor decisions below.</span></div>
          <div><button className="btn primary" onClick={() => setModerationAction("moderated")}>Complete internal moderation</button><button className="btn ghost" onClick={() => setModerationAction("returned")}>Return to assessor</button></div>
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

      <div className="tabs poe-section-tabs" role="tablist" aria-label="Portfolio evidence sections">
        {POE_SECTIONS.map((sec, index) => (
          <button
            key={sec.heading}
            type="button"
            role="tab"
            title={sec.heading}
            id={`poe-tab-${index}`}
            aria-controls={`poe-panel-${index}`}
            aria-selected={selectedSection === sec.heading}
            tabIndex={selectedSection === sec.heading ? 0 : -1}
            className={`tab${selectedSection === sec.heading ? " active" : ""}`}
            onClick={() => setSelectedSection(sec.heading)}
            onKeyDown={(event) => {
              let nextIndex = index;
              if (event.key === "ArrowRight") nextIndex = (index + 1) % POE_SECTIONS.length;
              else if (event.key === "ArrowLeft") nextIndex = (index + POE_SECTIONS.length - 1) % POE_SECTIONS.length;
              else if (event.key === "Home") nextIndex = 0;
              else if (event.key === "End") nextIndex = POE_SECTIONS.length - 1;
              else return;
              event.preventDefault();
              setSelectedSection(POE_SECTIONS[nextIndex].heading);
              document.getElementById(`poe-tab-${nextIndex}`)?.focus();
            }}
          >
            <Icon name={sec.icon} size={14} />
            {sec.heading.replace(/^\d+\.\s*/, "").split(/\s+/)[0]}
            {sec.items.filter(item => filesFor(item.id).length > 0).length > 0 && (
              <span className="poe-tab-count" title={`${sec.items.filter(item => filesFor(item.id).length > 0).length} uploaded items in this section`}>
                {sec.items.filter(item => filesFor(item.id).length > 0).length}
              </span>
            )}
          </button>
        ))}
      </div>

      {POE_SECTIONS.map((sec, index) => (
        <section key={sec.heading} role="tabpanel" id={`poe-panel-${index}`}
          aria-labelledby={`poe-tab-${index}`} hidden={selectedSection !== sec.heading}>
          <h2 className="section-title">
            <span className="ico">
              <Icon name={sec.icon} size={20} />
            </span>
            {sec.heading}
          </h2>
          <div className="card poe-table-card">
            <table className={`data poe-table${profile.role === "Moderator" ? " moderator-view" : ""}`}>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Evidence</th>
                  {profile.role === "Moderator" && <th>Assessor decision</th>}
                </tr>
              </thead>
              <tbody>
                {sec.items.map((item) => {
            const files = filesFor(item.id);
            const max = sec.multi ? MAX_POE_FILES : 1;
            const uploadingThis =
              uploadPct !== null &&
              pendingItem !== null &&
              (pendingItem === item.id || pendingItem.startsWith(`${item.id}__`));
            const used = new Set(files.map((f) => f.key));
            let nextKey = item.id;
            for (let n = 2; used.has(nextKey); n++) nextKey = `${item.id}__${n}`;
            return (
              <tr key={item.id}>
                <td className="poe-item-cell">
                <div className="poe-item">
                  <span className={`status ${files.length ? "done" : "none"}`}>
                    <Icon name={files.length ? "checkCircle" : "circle"} size={20} />
                  </span>
                  <span className="t">
                    {item.label}
                    {profile.role !== "Moderator" && (() => {
                      const rev = viewReviews[item.id];
                      if (!rev) return null;
                      return (
                        <span className="poe-review-line">
                          <span
                            className={`status-chip ${rev.status === "competent" ? "ok" : "bad"}`}
                            title={`Reviewed by ${rev.by} on ${new Date(rev.at).toLocaleDateString()}`}
                          >
                            {rev.status === "competent" ? "Competent" : "Not yet competent"}
                          </span>
                          {rev.note && <span className="mini-note">“{rev.note}”</span>}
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
                        <span className="poe-file" title={doc.name}>
                          {doc.name}
                        </span>
                        <span className="meta">
                          {fmtSize(doc.size)} ·{" "}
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
                          onClick={() => void previewDoc(doc)}
                          title="View document"
                          aria-label={`View ${doc.name}`}
                        >
                          <Icon name="eye" size={17} />
                        </button>
                      )}
                      {canDownload && (
                        <button
                          className="poe-dl"
                          onClick={() => void downloadDoc(doc)}
                          title="Download"
                          aria-label={`Download ${doc.name}`}
                        >
                          <Icon name="download" size={17} />
                        </button>
                      )}
                      {/* cloud-account students' own uploads live in their account —
                          they can only be removed by the student, not from here */}
                      {canEdit && ownDocs[key] !== undefined && (
                        <button
                          className="poe-remove"
                          onClick={() => {
                            removeDoc(key);
                            logAudit(profile, "poe.remove", `Removed "${doc.name}" from POE item ${item.id}`, {
                              id: viewing.id,
                              name: viewing.name,
                            });
                          }}
                          title="Remove document"
                          aria-label={`Remove ${doc.name}`}
                        >
                          ✕
                        </button>
                      )}
                      </span>
                    </div>
                  ))}
                  {canEdit && !readOnly && files.length < max && (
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
                          ? "Upload document"
                          : `Add another (${files.length}/${max})`}
                      </button>
                    )
                  )}
                  {files.length === 0 && !(canEdit && !readOnly) && (
                    <span className="muted">No document uploaded</span>
                  )}
                  {canReview && files.length > 0 && (
                    <div className="poe-review-actions">
                      <VerdictSwitch
                        value={
                          viewReviews[item.id]
                            ? viewReviews[item.id].status === "competent"
                              ? "yes"
                              : "no"
                            : null
                        }
                        yesLabel="Competent"
                        noLabel="Not yet"
                        yesTitle="Mark this evidence competent"
                        noTitle="Mark not yet competent — the learner sees your feedback"
                        onYes={() => {
                          recordAssessmentDecision(item.id, "competent");
                          logAudit(profile, "poe.review", `Marked POE item ${item.id} competent`, {
                            id: viewing.id,
                            name: viewing.name,
                          });
                        }}
                        onNo={() => setNycItem(item.id)}
                        onClear={() => clearReview(safeViewId, item.id)}
                      />
                    </div>
                  )}
                </div>
                </td>
                {profile.role === "Moderator" && <td className="poe-assessor-decision">{(() => {
                  const rev = viewReviews[item.id];
                  if (!rev) return <span className="muted">Not assessed</span>;
                  return <><span className={`status-chip ${rev.status === "competent" ? "ok" : "bad"}`}>{rev.status === "competent" ? "Competent" : "Not yet competent"}</span><small>{rev.by} · {new Date(rev.at).toLocaleString()}</small>{rev.note && <span className="mini-note">“{rev.note}”</span>}</>;
                })()}</td>}
              </tr>
            );
          })}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      <input ref={fileRef} type="file" accept={ACCEPT_ATTR} style={{ display: "none" }} onChange={onPickFile} />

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
                <button type="button" onClick={() => void downloadDoc(preview.doc)} title="Download document" aria-label={`Download ${preview.doc.name}`}>
                  <Icon name="download" size={17} />
                </button>
                <button type="button" onClick={() => setPreview(null)}>Close</button>
              </div>
            </header>
            <iframe src={preview.url} title={`Preview of ${preview.doc.name}`} />
        </section>
      )}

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

      {moderationAction && (
        <PromptModal
          title={moderationAction === "returned" ? "Return assessment to assessor" : "Complete internal moderation"}
          message={moderationAction === "returned" ? "Explain exactly what the assessor must correct." : "Add the moderator's report reference or comments (optional)."}
          confirmLabel={moderationAction === "returned" ? "Return to assessor" : "Confirm moderation"}
          onSubmit={(note) => recordModeration(moderationAction, note)}
          onCancel={() => setModerationAction(null)}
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
    </>
  );
}
