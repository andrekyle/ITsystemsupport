import { LoadingIndicator } from '../components/LoadingIndicator';
import { canViewActivity } from '../lib/activityVisibility';
import { CohortLearnerTable } from "../components/CohortLearnerTable";
import { isEnrolledInCourse, enrolCourseLearners } from "../lib/courseEnrolment";
import "./users-directory.css";
import { rememberDeletedProfiles } from '../lib/deletedProfiles';
import { activeCourse, activeCourseId, getCourses } from "../data/courses";
import { combineLessonQuizEvidence, hasSavedAcademicWork, localLessonQuizEvidence, quizEvidenceLabel, savedAcademicWorkHtml, savedLessonAnswers, savedLessonQuizResults, savedWorkbookAnswers, type LessonQuizEvidence } from "../lib/academicEvidence";
import { useSavedLessonQuizzes } from "../lib/useSavedLessonQuizzes";
import type { SavedLessonAnswer } from "../lib/academicEvidence";
import { WORKBOOK_SPECS } from "../data/workbookSpecs";
import { ASSIGNMENTS_KEY, assignmentFor, readAssignments, saveStaffAssignment, canSeeCourse, canSeeProfile, staffRolesForCohort, staffRolesForProfile, useAssignments } from "../lib/assignments";
import { flushKey } from '../lib/sync';
import { StaffAssignmentsPanel } from "../components/StaffAssignments";
import { StaffRoleFields } from "../components/StaffRoleFields";
import { availableStaffRoles, DELIVERY_ROLES, isAdminRole, isCompanyAdministrator, isDeliveryAdmin, profileRoleLabel, type DeliveryRole } from "../types";
import { cohortIds } from "../lib/cohorts";
import { useEffect, useRef, useState } from "react";
import JSZip from "jszip";
import { Icon } from "../icons";
import { EditingTools } from "../components/EditingSidebar";
import { usePhoneView } from "../components/usePhoneView";
import type { EnrolmentInfo, PoeDoc, Profile, ProgressState, Role, Route } from "../types";
import { Select } from "../components/Select";
import { isStaff } from "../types";
import { COURSE_META, MODULES, POE_SECTIONS, POE_TOTAL, usLabel } from "../data/course";
import { getContent } from "../data/content";
import { WORKBOOK_114074 } from "../data/workbook114074";
import {
  assertNoDuplicateProfile,
  createProfile,
  deleteProfile,
  DuplicateProfileError,
  hashPassword,
  loadPoeDocs,
  loadProfiles,
  loadProgress,
  poeItemCount,
  unitCompletion,
  unitProgress,
  updateProfile,
  useOutcomes,
  usePoe,
  useSharedSettings,
  useWorkbookMemo,
} from "../store";
import { logAudit } from "../lib/audit";
import { openOnboardingPack } from "../lib/onboarding";
import { mailtoLink, outlookComposeLink, teamsChatLink } from "../lib/integrations";
import { VerdictSwitch } from "../components/VerdictSwitch";
import { Avatar, fileToAvatar } from "../components/Avatar";
import { DocumentSignature } from "../components/DocumentSignature";
import { ProfilePortfolio } from "../components/ProfilePortfolio";
import { ProfileSettings } from "../components/ProfileSettings";
import { ProfileAuditLog } from "../components/ProfileAuditLog";
import { BusyLabel, useBusyAction } from "../components/BusyAction";
import { ManagementSetting } from "../components/ManagementSetting";
import { EMPTY_ENROLMENT, EnrolmentDetails, EnrolmentForm } from "../components/EnrolmentForm";
import { AlertModal, ConfirmModal, PromptModal } from "../components/Modal";
import { downloadDoc, getFileBlob } from "../lib/files";
import { cloudEnabled, makeHeadlessClient, supabase } from "../lib/supabase";
import { TENANT_ID } from "../lib/tenant";
import { updateRegisterSignatures } from "./Attendance";
import {
  fetchCloudDirectory,
  fetchCloudLearnerData,
  fetchCloudProgress,
  fetchCloudLessonQuizzes,
  bestProgress,
  cloudProfileIds,
  identityKeys,
  mergeProfileWithCloud,
  purgeOwnProfileCopy,
  resolveCloudLink,
  updateCloudProfile,
  type CloudDirectory,
  type CloudLearnerData,
} from "../lib/directory";
import { fetchPresence, type PresenceEntry } from "../lib/presence";
import { mergeProgressEvidence } from "../lib/progressEvidence";

async function saveLocalAdministratorAccess(profileId: string) {
  if (!cloudEnabled || !supabase) return;
  await flushKey('itss.profiles', true);
  const session = await supabase.auth.getSession();
  const owner = session.data.session?.user.id;
  if (!owner) throw new Error('Sign in again before assigning administrator access.');
  const result = await supabase.rpc('sync_qualification_administrator', { profile_owner: owner, profile_id: profileId });
  if (result.error) throw new Error(`Administrator access could not be saved: ${result.error.message}`);
}

function fmtSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** True when `a` is a strictly newer ISO login timestamp than `b`. */
function newerLogin(a: string | undefined, b: string | undefined): boolean {
  if (!a) return false;
  if (!b) return true;
  return Date.parse(a) > Date.parse(b);
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

type LastOnlineKey = "onlineNow" | "today" | "yesterday" | "thisWeek" | "inactive" | "never";

function lastOnlineState(lastLogin?: string): { key: LastOnlineKey; label: string; tone: "done" | "progress" | "none" } {
  if (!lastLogin) return { key: "never", label: "Never", tone: "none" };
  const t = Date.parse(lastLogin);
  if (!Number.isFinite(t)) return { key: "never", label: "Never", tone: "none" };
  const now = new Date();
  if (now.getTime() - t <= 10 * 60 * 1000) return { key: "onlineNow", label: "Online now", tone: "done" };
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (t >= startOfToday) return { key: "today", label: "Active today", tone: "progress" };
  if (t >= startOfToday - 24 * 60 * 60 * 1000) return { key: "yesterday", label: "Active yesterday", tone: "progress" };
  if (now.getTime() - t <= 7 * 24 * 60 * 60 * 1000) return { key: "thisWeek", label: "Active this week", tone: "progress" };
  return { key: "inactive", label: "Inactive", tone: "none" };
}

/** Everyone (learners included) can see who is currently online. */
function OnlineNow({ people, viewer }: { people: Profile[]; viewer: Profile }) {
  // Re-render every 30s so the "online now" 10-minute window rolls forward
  // even if the cloud directory hasn't refreshed yet.
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setTick((n) => n + 1), 30 * 1000);
    return () => window.clearInterval(t);
  }, []);
  // the signed-in viewer is online by definition, even if their stored
  // lastLogin timestamp has aged past the online-now window
  const everyone = (people.some((p) => p.id === viewer.id) ? people : [viewer, ...people]).filter(person => canViewActivity(viewer, person));
  const states = everyone.map((p) => ({
    p,
    state:
      p.id === viewer.id
        ? ({ key: "onlineNow", label: "Online now", tone: "done" } as const)
        : lastOnlineState(p.lastLogin),
  }));
  const online = states.filter((s) => s.state.key === "onlineNow");
  const footParts = [
    { count: states.filter((s) => s.state.key === "today").length, text: "active earlier today" },
    { count: states.filter((s) => s.state.key === "yesterday").length, text: "active yesterday" },
    { count: states.filter((s) => s.state.key === "thisWeek").length, text: "active this week" },
  ]
    .filter((p) => p.count > 0)
    .map((p) => `${p.count} ${p.text}`);
  return (
    <div className="card online-now">
      <div className="online-now-head">
        <span className="online-dot" aria-hidden="true" />
        Who's online
        <span className="online-count">{online.length} online now</span>
      </div>
      <div className="online-people" role="list" aria-label="People online now">
        {online.map(({ p }) => (
          <div key={p.id} className="online-person" role="listitem">
            <Avatar profile={p} size={38} />
            <span className="online-person-copy"><strong>{p.name}{p.id === viewer.id ? " (you)" : ""}</strong><small>{profileRoleLabel(p)}</small></span>
            <span className="online-person-status"><span className="online-dot" aria-hidden="true" />Online</span>
          </div>
        ))}
      </div>
      {footParts.length > 0 && <div className="online-now-foot">{footParts.join(" · ")}</div>}
    </div>
  );
}

function ProfileHead({
  profile,
  hasOwnCloudAccount,
  passwordSet = !!profile.passwordHash,
  onAvatarChange,
}: {
  profile: Profile;
  hasOwnCloudAccount?: boolean;
  passwordSet?: boolean;
  onAvatarChange?: (avatar: string | undefined) => void | Promise<void>;
}) {
  const avatarInput = useRef<HTMLInputElement>(null);
  const [avatarError, setAvatarError] = useState("");
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarMessage, setAvatarMessage] = useState("");
  const avatarSaving = useRef(false);

  async function saveAvatar(file?: File) {
    if (!onAvatarChange || avatarSaving.current) return;
    avatarSaving.current = true;
    setAvatarBusy(true);
    setAvatarError("");
    setAvatarMessage("");
    try {
      if (file && !/^image\/(jpeg|png|webp|gif)$/.test(file.type)) {
        throw new Error("Choose a JPG, PNG, WebP or GIF image.");
      }
      if (file && file.size > 10 * 1024 * 1024) {
        throw new Error("Choose an image smaller than 10 MB.");
      }
      await onAvatarChange(file ? await fileToAvatar(file) : undefined);
      setAvatarMessage(file ? "Profile picture saved." : "Profile picture removed.");
    } catch (error) {
      setAvatarError(error instanceof Error ? error.message : "Could not save this picture. Please try again.");
    } finally {
      avatarSaving.current = false;
      setAvatarBusy(false);
    }
  }

  async function pickAvatar(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !onAvatarChange) return;
    await saveAvatar(file);
  }

  return (
    <div className="card profile-head">
      {onAvatarChange ? (
        <div className="profile-avatar-editor" aria-busy={avatarBusy}>
          <button type="button" disabled={avatarBusy} onClick={() => avatarInput.current?.click()} aria-label={profile.avatar ? "Change profile picture" : "Add profile picture"}>
            <Avatar profile={profile} size={96} />
            <span>{avatarBusy ? "Saving…" : profile.avatar ? "Change" : "Add picture"}</span>
          </button>
          <input ref={avatarInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={avatarBusy} aria-label="Upload profile picture" onChange={pickAvatar} />
          {profile.avatar && <button type="button" className="profile-avatar-remove btn ghost sm" disabled={avatarBusy} onClick={() => void saveAvatar()}>Remove</button>}
          {avatarError && <small role="alert">{avatarError}</small>}
          {avatarMessage && <small role="status">{avatarMessage}</small>}
        </div>
      ) : <Avatar profile={profile} size={96} />}
      <div>
        <div className="nm">{profile.name}</div>
        <div className="rl">
          {profile.role === "Super User" && <Icon name="shield" size={14} />}
          {profileRoleLabel(profile)} · joined {fmtDate(profile.createdAt)}
          {hasOwnCloudAccount ? " · own sign-in account" : ""}
          {passwordSet ? " · password set" : ""}
        </div>
      </div>
    </div>
  );
}

/* ---------- My profile ---------- */

function enrolmentDraftFor(profile: Profile): EnrolmentInfo {
  return {
    ...EMPTY_ENROLMENT,
    ...profile.enrolment,
    firstNames: profile.enrolment?.firstNames?.trim() || profile.name.trim(),
  };
}

export function ProfilePage({
  profile,
  onUpdateProfile,
}: {
  profile: Profile;
  onUpdateProfile: (patch: Partial<Profile>) => void;
}) {
  const assignments = useAssignments();
  const staffRoles = staffRolesForProfile(profile, assignments);
  const [editing, setEditing] = useState(false);
  const [profileTab, setProfileTab] = useState("details");
  const profileTabs = [
    { id: "details", label: "Profile", icon: "person" },
    ...(profile.role === "Learner" ? [{ id: "content", label: "Learning & achievements", icon: "certificate" }] : []),
    { id: "signature", label: "Signature", icon: "pencil" },
    { id: "security", label: "Security", icon: "shield" },
    ...(profile.role === "Super User" ? [{ id: "audit", label: "Audit Log", icon: "eye" }] : []),
  ];
  const activeProfileTab = profileTabs.some(tab => tab.id === profileTab) ? profileTab : "details";
  const [sharedSettings] = useSharedSettings();
  const [draft, setDraft] = useState<EnrolmentInfo>(() => enrolmentDraftFor(profile));
  const [enrolmentMessage, setEnrolmentMessage] = useState("");
  const enrolmentSave = useBusyAction();
  const openingPack = useBusyAction();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    // If the learner filled in first names + surname, keep the top-level
    // profile name in sync so avatars, sidebars, chats and lists match.
    const nextEnrol = { ...draft, signedDate: new Date().toISOString() };
    const derived = [nextEnrol.firstNames?.trim(), nextEnrol.surname?.trim()]
      .filter(Boolean)
      .join(" ");
    const patch: Partial<Profile> = { enrolment: nextEnrol };
    if (derived && derived !== profile.name) patch.name = derived;
    await enrolmentSave.run(async () => {
    await onUpdateProfile(patch);
    logAudit(profile, "enrolment.saved", "Updated own biographical enrolment information");
    setEditing(false);
    setEnrolmentMessage("Enrolment information saved.");
    });
  }

  return (
    <div className="profile-settings-page">
      <div className="tabs" role="tablist" aria-label="Profile settings">
        {profileTabs.map((tab, index) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`profile-tab-${tab.id}`}
            aria-controls={`profile-panel-${tab.id}`}
            aria-selected={activeProfileTab === tab.id}
            tabIndex={activeProfileTab === tab.id ? 0 : -1}
            className={`tab${activeProfileTab === tab.id ? " active" : ""}`}
            onClick={() => setProfileTab(tab.id)}
            onKeyDown={(event) => {
              let nextIndex = index;
              if (event.key === "ArrowRight") nextIndex = (index + 1) % profileTabs.length;
              else if (event.key === "ArrowLeft") nextIndex = (index + profileTabs.length - 1) % profileTabs.length;
              else if (event.key === "Home") nextIndex = 0;
              else if (event.key === "End") nextIndex = profileTabs.length - 1;
              else return;
              event.preventDefault();
              setProfileTab(profileTabs[nextIndex].id);
              document.getElementById(`profile-tab-${profileTabs[nextIndex].id}`)?.focus();
            }}
          >
            <Icon name={tab.icon} size={19} />{tab.label}
          </button>
        ))}
      </div>

      <section role="tabpanel" id="profile-panel-details" aria-labelledby="profile-tab-details"
        hidden={activeProfileTab !== "details"}>
      <ProfileSettings key={profile.id} profile={profile} onUpdateProfile={onUpdateProfile} />
      <div className="profile-settings profile-enrolment-settings">
      <header className="profile-settings-heading"><div>
        <h2>Biographical enrolment information</h2>
        <p>Personal details for your learnership registration.</p>
      </div></header>

      {editing ? (
        <form id="profile-enrol-edit" onSubmit={save}>
          <fieldset className="profile-settings-fields profile-settings-fieldset" disabled={enrolmentSave.busy}>
          <EnrolmentForm value={draft} onChange={setDraft} required={profile.role === "Learner"} />
          {enrolmentSave.error && <p role="alert" className="profile-settings-error">{enrolmentSave.error}</p>}
          </fieldset>
          <footer className="profile-settings-footer">
          <p>Changes stay private until saved.</p>
          <div>
            <button
              type="button"
              disabled={enrolmentSave.busy}
              onClick={() => {
                setDraft(enrolmentDraftFor(profile));
                setEditing(false);
              }}
            >
              <Icon name="undo" size={17} />Cancel
            </button>
            <button className="profile-settings-save" type="submit" disabled={enrolmentSave.busy} aria-busy={enrolmentSave.busy}>
              <BusyLabel busy={enrolmentSave.busy} />
            </button>
          </div>
          </footer>
        </form>
      ) : profile.enrolment ? (
        <div className="profile-enrolment-summary">
        <EnrolmentDetails enrolment={profile.enrolment} />
        </div>
      ) : (
        <div className="callout">
          <span className="ico">
            <Icon name="info" size={19} />
          </span>
          <span>
            No biographical enrolment information on record yet. Select “Complete now” to fill in
            the enrolment form — this is required for registration on the learnership.
          </span>
        </div>
      )}
      {!editing && <footer className="profile-settings-footer">
        <p role="status">{enrolmentMessage || "Keep your registration details up to date."}</p>
        <div><button type="button" className="profile-settings-save" onClick={() => { setDraft(enrolmentDraftFor(profile)); setEnrolmentMessage(""); setEditing(true); }}>
          <Icon name="pencil" size={17} />{profile.enrolment ? "Edit details" : "Complete now"}
        </button></div>
      </footer>}
      </div>

      <div className="profile-settings">
        <header className="profile-settings-heading"><div><h2>Onboarding pack</h2><p>Your learnership essentials, together.</p></div></header>
        <div className="profile-settings-fields">
        <p>Your welcome letter, calendar, document checklist and POE guide in one printable pack.</p>
        </div>
        <footer className="profile-settings-footer"><p role="status">{openingPack.error || "Open a printable copy of your pack."}</p><div>
        <button
          type="button"
          className="profile-settings-save"
          disabled={openingPack.busy}
          aria-busy={openingPack.busy}
          onClick={() => void openingPack.run(() => {
            openOnboardingPack(profile, {
              supportEmail: sharedSettings.supportEmail,
              teamsUrl: sharedSettings.teamsUrl,
            });
          }, true)}
        >
          <BusyLabel busy={openingPack.busy} icon="document" label="Open onboarding pack" busyLabel="Opening…" />
        </button>
        </div></footer>
      </div>
      </section>

      {profile.role === "Learner" && (
        <section role="tabpanel" id="profile-panel-content" aria-labelledby="profile-tab-content"
          hidden={activeProfileTab !== "content"}>
          <ProfilePortfolio profile={profile} onUpdateProfile={onUpdateProfile} />
        </section>
      )}

      <section role="tabpanel" id="profile-panel-signature" aria-labelledby="profile-tab-signature"
        hidden={activeProfileTab !== "signature"}>
      {(staffRoles.has("Assessor") || staffRoles.has("Moderator")) && (
        <StaffRegistrationEditor profile={profile} onUpdateProfile={onUpdateProfile} />
      )}
      <SignatureEditor profile={profile} onUpdateProfile={onUpdateProfile} />
      </section>

      <section role="tabpanel" id="profile-panel-security" aria-labelledby="profile-tab-security"
        hidden={activeProfileTab !== "security"}>
      <PasswordEditor
        hasPassword={!!profile.passwordHash}
        onSet={(hash) => onUpdateProfile({ passwordHash: hash })}
        onClear={() => onUpdateProfile({ passwordHash: undefined })}
      />
      </section>
      {profile.role === "Super User" && <section role="tabpanel" id="profile-panel-audit" aria-labelledby="profile-tab-audit" hidden={activeProfileTab !== "audit"}>
        {activeProfileTab === "audit" && <ProfileAuditLog profile={profile} />}
      </section>}
    </div>
  );
}

/** Draw, upload, or replace the handwritten signature — can be redone any number of times. */
function StaffRegistrationEditor({
  profile,
  onUpdateProfile,
}: {
  profile: Profile;
  onUpdateProfile: (patch: Partial<Profile>) => void;
}) {
  const [registrationNumber, setRegistrationNumber] = useState(profile.registrationNumber ?? "");
  const [saved, setSaved] = useState(false);
  const saving = useBusyAction();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const value = registrationNumber.trim();
    if (!value) return;
    await saving.run(async () => {
    await onUpdateProfile({ registrationNumber: value });
    setRegistrationNumber(value);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
    });
  }

  return (
    <form className="profile-settings" onSubmit={save}>
      <header className="profile-settings-heading"><div><h2>Professional registration</h2><p>Your assessor or moderator credentials.</p></div></header>
      <div className="profile-settings-fields">
        <div className="profile-settings-row">
          <label htmlFor="staff-registration-number">Registration number</label>
          <input
            id="staff-registration-number"
            disabled={saving.busy}
            value={registrationNumber}
            onChange={(event) => {
              setRegistrationNumber(event.target.value);
              setSaved(false);
            }}
            placeholder="e.g. DMAC638830020"
            autoComplete="off"
          />
        </div>
      </div>
      <footer className="profile-settings-footer"><p role="status">
        {saving.error || (saved ? "Registration number saved." : "This number is printed on your assessor or moderator PDF stamp.")}
      </p><div>
        <button type="button" disabled={saving.busy || registrationNumber === (profile.registrationNumber ?? "")} onClick={() => { setRegistrationNumber(profile.registrationNumber ?? ""); setSaved(false); }}><Icon name="undo" size={17} />Cancel</button>
        <button className="profile-settings-save" type="submit" disabled={saving.busy || !registrationNumber.trim() || registrationNumber.trim() === profile.registrationNumber} aria-busy={saving.busy}>
          <BusyLabel busy={saving.busy} />
        </button>
      </div></footer>
    </form>
  );
}

function SignatureEditor({
  profile,
  onUpdateProfile,
}: {
  profile: Profile;
  onUpdateProfile: (patch: Partial<Profile>) => void;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const saving = useBusyAction();

  async function save() {
    if (!preview) return;
    await saving.run(async () => {
    await onUpdateProfile({ signatureImage: preview, signatureAsked: true });
    // pull the new signature through to every register this learner signed
    await updateRegisterSignatures(profile.id, preview);
    setPreview(null);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
    });
  }

  return (
    <div className="profile-settings">
      <header className="profile-settings-heading profile-illustrated-heading"><img src="/images/learning-activities/signature-blue.svg" alt="" width="96" height="96" /><div><div className="eyebrow">Account settings</div><h2>My signature</h2><p>Your signature for documents and attendance registers.</p></div></header>
      <div className="profile-settings-fields">
      <div className="profile-settings-row profile-settings-signature-row">
      <span>Saved signature</span><div>
      {profile.signatureImage && !preview ? (
        <div className="sig-current">
          <img src={profile.signatureImage} alt="Your signature" />
        </div>
      ) : !preview ? (
        <p className="muted" style={{ margin: "0 0 10px" }}>
          No signature on record yet. Draw your usual signature below or use the upload control to
          add a clear photo. It can be reused on documents and attendance registers.
        </p>
      ) : null}
      </div></div>

      <div className="profile-settings-row profile-settings-signature-row">
        <span>{preview ? "New signature" : "Draw or upload"}</span>
        <DocumentSignature
          className="profile-signature-pad"
          showActionLabels
          editable={!saving.busy}
          value={preview ?? ""}
          label="Your signature"
          onChange={value => {
            setPreview(value.startsWith("data:image/") ? value : null);
            setSaved(false);
          }}
        />
      </div>
      </div>
      <footer className="profile-settings-footer">
        <p role="status">{saving.error || (saving.busy ? "Saving signature and updating registers…" : saved ? "Signature saved." : "Changes stay private until saved.")}</p>
        <div>
          <button type="button" disabled={saving.busy || !preview} onClick={() => { setPreview(null); setSaved(false); }}><Icon name="undo" size={17} />Cancel</button>
          <button className="profile-settings-save" type="button" disabled={saving.busy || !preview} aria-busy={saving.busy} onClick={save}><BusyLabel busy={saving.busy} /></button>
        </div>
      </footer>
    </div>
  );
}

function PasswordEditor({
  hasPassword,
  onSet,
  onClear,
}: {
  hasPassword: boolean;
  onSet: (hash: string) => void;
  onClear: () => void;
}) {
  const [pw, setPw] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!pw || busy) return;
    setError("");
    setSaved(false);
    if (pw !== confirmation) { setError("Passwords do not match."); return; }
    setBusy(true);
    try {
      if (cloudEnabled && supabase) {
        const { error: authError } = await supabase.auth.updateUser({ password: pw });
        if (authError) throw authError;
      } else {
        onSet(await hashPassword(pw));
      }
      setPw("");
      setConfirmation("");
      setSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your password. Please try again.");
    } finally { setBusy(false); }
  }

  return (
    <form className="profile-settings" onSubmit={save}>
      <header className="profile-settings-heading profile-illustrated-heading"><img src="/images/learning-activities/security-blue.svg" alt="" width="96" height="96" /><div><div className="eyebrow">Account settings</div><h2>Security</h2><p>Manage your sign-in password.</p></div></header>
      <div className="profile-settings-fields">
        <div className="profile-settings-row">
          <label htmlFor="set-pw">New password</label>
          <input
            id="set-pw"
            type="password"
            value={pw}
            onChange={(e) => { setPw(e.target.value); setSaved(false); setError(""); }}
            placeholder="At least 8 characters"
            autoComplete="new-password"
            minLength={8}
            required
            disabled={busy}
          />
        </div>
        <div className="profile-settings-row"><label htmlFor="confirm-pw">Confirm password</label>
          <input id="confirm-pw" type="password" autoComplete="new-password" required disabled={busy} value={confirmation} onChange={event => { setConfirmation(event.target.value); setSaved(false); setError(""); }} />
        </div>
        {hasPassword && !cloudEnabled && (
          <div className="profile-settings-row"><span>Local sign-in</span><div><button type="button" disabled={busy} onClick={() => { onClear(); setSaved(false); }}>
            <Icon name="close" size={17} />Remove password
          </button>
          </div></div>
        )}
        {error && <p className="profile-settings-error" role="alert">{error}</p>}
      </div>
      <footer className="profile-settings-footer"><p role="status">{saved ? "Password saved." : "Changes stay private until saved."}</p><div>
        <button type="button" disabled={busy || (!pw && !confirmation)} onClick={() => { setPw(""); setConfirmation(""); setError(""); setSaved(false); }}><Icon name="undo" size={17} />Cancel</button>
        <button className="profile-settings-save" type="submit" disabled={busy || !pw || !confirmation} aria-busy={busy}><BusyLabel busy={busy} /></button>
      </div></footer>
    </form>
  );
}

/* ---------- Students (facilitators & super users) ---------- */

export function StudentsPage({
  profile,
  route,
  navigate,
}: {
  profile: Profile;
  route: Route;
  navigate: (r: Route) => void;
}) {
  const assignments = useAssignments();
  const isSuper = isAdminRole(profile.role);
  const isPrivileged = isStaff(profile.role);
  const [peopleTab, setPeopleTab] = useState("directory");
  const peopleTabs = [
    { id: "directory", label: "Directory", icon: "people" },
    { id: "online", label: "Online activity", icon: "clock" },
    ...(isSuper ? [{ id: "management", label: "Management", icon: "settings" }] : []),
  ];
  const activePeopleTab = peopleTabs.some(tab => tab.id === peopleTab) ? peopleTab : "directory";
  const [rev, setRev] = useState(0);
  const refresh = () => setRev((r) => r + 1);
  const [cloud, setCloud] = useState<CloudLearnerData | null>(null);
  const [directoryLoaded, setDirectoryLoaded] = useState(!cloudEnabled);
  const [directoryLoadPercent, setDirectoryLoadPercent] = useState(0);
  const [directoryViewer, setDirectoryViewer] = useState(cloudEnabled ? '' : profile.id);
  const [directoryError, setDirectoryError] = useState(false);
  const [presence, setPresence] = useState<PresenceEntry[]>([]);
  useEffect(() => {
    let alive = true;
    let timer: number | undefined;
    let latestRequest = 0;
    const load = () => {
      const request = ++latestRequest;
      void fetchCloudLearnerData(percent => {
        if (alive && request === latestRequest) setDirectoryLoadPercent(percent);
      }).then((d) => {
        if (!alive || request !== latestRequest) return;
        if (d) setCloud(d);
        setDirectoryError(cloudEnabled && !d);
      }).catch(() => {
        if (alive && request === latestRequest) setDirectoryError(true);
      }).finally(() => {
        if (alive && request === latestRequest) { setDirectoryLoaded(true); setDirectoryViewer(profile.id); }
      });
      void fetchPresence().then((live) => {
        if (alive && live) setPresence(live);
      }).catch(() => { /* Presence must not block opening a student profile. */ });
    };
    load();
    // Refresh periodically so that other learners' lastLogin timestamps stay
    // fresh — otherwise a user who signs in *after* this page opened would
    // still appear offline until the viewer navigated away and back.
    timer = window.setInterval(load, 30 * 1000);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      alive = false;
      if (timer !== undefined) window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [rev, profile.id]);
  const localRaw = loadProfiles();
  const cloudProfiles = cloud?.profiles ?? [];
  // Build a cloud-side lookup for cross-account status. A learner's own
  // account stamps `lastLogin` in *its* cloud row; without merging, the
  // super-user's local copy of the same profile (which never gets stamped)
  // would win and the learner would keep showing as "Never". Index by every
  // identity token because the local and cloud copies may have different
  // enrolment completeness (e.g. no ID number locally).
  const cloudById = new Map(cloudProfiles.map((p) => [p.id, p] as const));
  const cloudByKey = new Map<string, Profile>();
  for (const p of cloudProfiles) {
    for (const key of identityKeys(p)) {
      const cur = cloudByKey.get(key);
      const canonical = !!p.cloudUserId && cloud?.owners[p.id] === p.cloudUserId;
      const currentCanonical = !!cur?.cloudUserId && cloud?.owners[cur.id] === cur.cloudUserId;
      if (!cur || (canonical && !currentCanonical) ||
        (canonical === currentCanonical && newerLogin(p.lastLogin, cur.lastLogin))) cloudByKey.set(key, p);
    }
  }
  const findCloudMatch = (p: Profile): Profile | undefined => {
    const byId = cloudById.get(p.id);
    if (byId?.cloudUserId && cloud?.owners[byId.id] === byId.cloudUserId) return byId;
    for (const key of identityKeys(p)) {
      const hit = cloudByKey.get(key);
      if (hit) return hit;
    }
    return byId;
  };
  const mergeFromCloud = (p: Profile): Profile => {
    const match = findCloudMatch(p);
    if (!match) return p;
    const patch: Partial<Profile> = {};
    // An account owner's saved role supersedes an older directory snapshot.
    if (p.id !== profile.id && match.cloudUserId && cloud?.owners[match.id] === match.cloudUserId) {
      patch.role = match.role;
      patch.staffRoles = match.staffRoles;
    }
    if (newerLogin(match.lastLogin, p.lastLogin)) patch.lastLogin = match.lastLogin;
    if (!p.avatar && match.avatar) patch.avatar = match.avatar;
    if (!p.cloudUserId && match.cloudUserId) patch.cloudUserId = match.cloudUserId;
    return Object.keys(patch).length ? { ...p, ...patch } : p;
  };
  const local = localRaw.filter(p => {
    if (p.id === profile.id) return true;
    const match = findCloudMatch(p);
    // Retired/recreated accounts can share an email but have different profile
    // IDs. Let the canonical cloud profile appear as a remote, editable account.
    return !match?.cloudUserId || cloud?.owners[match.id] !== match.cloudUserId || match.id === p.id;
  }).map(mergeFromCloud);
  const localIds = new Set(local.map((p) => p.id));
  // Filter out cloud copies that already appear locally (by id or any
  // identity token) so the same person doesn't show as two rows.
  const localKeys = new Set<string>();
  for (const p of local) for (const k of identityKeys(p)) localKeys.add(k);
  const remote = cloudProfiles.filter(
    (p) => !localIds.has(p.id) && !identityKeys(p).some((k) => localKeys.has(k))
  );
  // Collapse duplicate cloud entries (same identity, different ids) — keep
  // the one with the newest lastLogin so learners who accidentally signed
  // up twice show as a single "Active today" row instead of two.
  const dedupedRemote: Profile[] = [];
  const remoteChosen = new Map<string, Profile>();
  for (const p of remote) {
    const keys = identityKeys(p);
    const existingKey = keys.find((k) => remoteChosen.has(k));
    if (!existingKey) {
      for (const k of keys) remoteChosen.set(k, p);
      dedupedRemote.push(p);
    } else {
      const cur = remoteChosen.get(existingKey)!;
      if (newerLogin(p.lastLogin, cur.lastLogin)) {
        const idx = dedupedRemote.indexOf(cur);
        if (idx >= 0) dedupedRemote[idx] = p;
        for (const k of identityKeys(cur)) if (remoteChosen.get(k) === cur) remoteChosen.delete(k);
        for (const k of keys) remoteChosen.set(k, p);
      }
    }
  }
  const remoteIds = new Set(dedupedRemote.map((p) => p.id));
  const isPresent = (p: Profile) => {
    const keys = new Set(identityKeys(p));
    return presence.find((live) =>
      live.profileId === p.id ||
      identityKeys({
        id: live.profileId,
        name: live.name,
        role: "Learner",
        createdAt: live.seenAt,
        enrolment: { email: live.email ?? "", idNumber: live.idNumber ?? "" } as EnrolmentInfo,
      }).some((key) => keys.has(key))
    );
  };
  const all = [...local, ...dedupedRemote].map((p) => {
    const live = isPresent(p);
    return live ? { ...p, lastLogin: live.seenAt } : p;
  });
  // Super Users manage every account; facilitators see their learners;
  // learners see the enrolled learner list (read-only)
  const people = (
    isSuper
      ? all.filter((p) => p.id !== profile.id && isEnrolledInCourse(p))
      : all.filter((p) => p.role === "Learner" && canSeeProfile(profile, p, assignments))
  ).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  const directoryLearners = people.filter(person => person.role === "Learner");
  const directoryStaff = people.filter(person => person.role !== "Learner" && (!isAdminRole(person.role) || isDeliveryAdmin(person)));
  const directoryAdmins = people.filter(person => isAdminRole(person.role) && !isDeliveryAdmin(person));
  const learnerCohorts = [
    ...cohortIds(directoryLearners),
    ...(directoryLearners.some(person => !person.cohortId?.trim()) ? ["Unassigned"] : []),
  ];
  const directoryPersonData = (person: Profile) => {
    const isRemote = remoteIds.has(person.id);
    const link = resolveCloudLink(person, cloud);
    const cloudId = link?.cloudId ?? person.id;
    const displayed = mergeProfileWithCloud(person, cloud);
    const localCount = isRemote ? 0 : poeItemCount(loadPoeDocs(person.id));
    const cloudCount = poeItemCount(cloud?.poe[cloudId] ?? {});
    const docs = isRemote ? cloudCount : localCount || cloudCount;
    const online = lastOnlineState(displayed.lastLogin);
    return {displayed, docs, online};
  };
  const renderDirectoryPerson = (person: Profile) => {
    const {displayed, docs, online} = directoryPersonData(person);
    return (
      <button
        key={person.id}
        className={`profile-row people-directory-row${isPrivileged && displayed.role === "Learner" ? " has-docs-column" : ""}`}
        onClick={() => navigate({ page: "students", studentId: person.id })}
      >
        <span className="directory-identity">
          <Avatar profile={displayed} />
          <span className="profile-info">
            <span className="nm">{displayed.name}</span>
            <span className="rl">
              {profileRoleLabel(displayed)}
              {isPrivileged && displayed.role === "Learner" && !displayed.enrolment ? " · enrolment form outstanding" : ""}
            </span>
          </span>
        </span>
        {canViewActivity(profile, displayed) && <span className="directory-cell directory-activity">
          <span className={`chip ${online.tone}`}>{online.label}</span>
          <span className="directory-caption">
            {displayed.lastLogin ? fmtDateTime(displayed.lastLogin) : "No sign-in recorded"}
          </span>
        </span>}
        {isPrivileged && displayed.role === "Learner" && (
          <span className="directory-cell directory-docs">
            <span className="directory-value">
              {displayed.role === "Learner" ? `${docs} / ${POE_TOTAL}` : "—"}
            </span>
            <span className="directory-caption">POE documents</span>
          </span>
        )}
        <span className="chev">
          <Icon name="chevronRight" size={16} />
        </span>
      </button>
    );
  };
  const student = route.studentId ? people.find((p) => p.id === route.studentId) : undefined;

  if (!directoryLoaded || directoryViewer !== profile.id) return <div className="people-page" aria-busy="true"><LoadingIndicator page label="Loading current user directory…" /></div>;

  if (route.studentId && !student && !directoryLoaded) return <LoadingIndicator page label="Loading student profile…" />;
  if (route.studentId && !student && directoryError) return <div className="card"><h1>Unable to load student profile</h1><p>Please try loading the student profile again.</p><button className="btn" onClick={refresh}>Try again</button></div>;
  if (route.studentId && !student) return <div className="card"><h1>Student unavailable</h1><p>This student is not assigned to you or is no longer available.</p><button className="btn" onClick={() => navigate({ page: "students" })}>Back to students</button></div>;

  if (student && (isPrivileged || student.role === "Learner")) {
    // Identity-aware link so a locally-seeded profile still finds its owner
    // in the cloud even when the local seed id differs from the cloud id.
    const link = resolveCloudLink(student, cloud);
    const isRemote = remoteIds.has(student.id);
    const cloudProfileId = link?.cloudId ?? student.id;
    return (
      <StudentDetail
        student={student}
        viewer={profile}
        navigate={navigate}
        onChanged={refresh}
        remote={isRemote}
        owner={link?.owner ?? cloud?.owners[student.id]}
        passwordSet={!!mergeProfileWithCloud(student, cloud).passwordHash}
        cloudProfileId={cloudProfileId}
        cloudDocs={cloud?.poe[cloudProfileId]}
        cloudProgress={cloud?.progress}
        cloud={cloud}
      />
    );
  }

  return (
    <div className={`people-page${isSuper && activePeopleTab === "directory" ? " people-page-directory" : ""}`}>
      <header className="people-image-heading">
      <img src="/images/learning-activities/accounts.svg" alt="" width="80" height="80" />
      <div>
      <div className="eyebrow">
        {isSuper ? "User management" : isPrivileged ? "Students" : "Enrolled learners"}
      </div>
      <h1 className="page-title">
        {isSuper ? "Users" : isPrivileged ? "Students" : "Enrolled Learners"}
      </h1>
      {!isSuper && <p className="page-sub">
        {isPrivileged
          ? "All learner profiles on this device and in the cloud — select a student to view their enrolment information and uploaded documents."
          : "Everyone enrolled on this learnership. Personal contact details are kept private."}
      </p>}
      </div>
      </header>
      <div className={`people-tabs-page${isSuper ? " user-management-settings" : ""}`}>
      <div className="tabs" role="tablist" aria-label="People sections">
        {peopleTabs.map((tab, index) => (
          <button key={tab.id} type="button" role="tab" id={`people-tab-${tab.id}`}
            aria-controls={`people-panel-${tab.id}`} aria-selected={activePeopleTab === tab.id}
            tabIndex={activePeopleTab === tab.id ? 0 : -1}
            className={`tab${activePeopleTab === tab.id ? " active" : ""}`}
            onClick={() => setPeopleTab(tab.id)}
            onKeyDown={event => {
              let next = index;
              if (event.key === "ArrowRight") next = (index + 1) % peopleTabs.length;
              else if (event.key === "ArrowLeft") next = (index + peopleTabs.length - 1) % peopleTabs.length;
              else if (event.key === "Home") next = 0;
              else if (event.key === "End") next = peopleTabs.length - 1;
              else return;
              event.preventDefault();
              setPeopleTab(peopleTabs[next].id);
              document.getElementById(`people-tab-${peopleTabs[next].id}`)?.focus();
            }}>
            <Icon name={tab.icon} size={15} /> {tab.label}
          </button>
        ))}
      </div>
      <section role="tabpanel" id="people-panel-directory" aria-labelledby="people-tab-directory" hidden={activePeopleTab !== "directory"}>
      <h2 className="section-title">User directory <span className="muted">({people.length})</span></h2>
      {isSuper && <p className="management-section-description">Browse learner cohorts, delivery staff and administrators.</p>}

      {people.length === 0 && (
        <div className="callout">
          <span className="ico">
            <Icon name="info" size={19} />
          </span>
          <span>No {isSuper ? "other user" : "learner"} profiles exist yet.</span>
        </div>
      )}

      <div className="people-directory-tiles directory-overview-table">
        <div className="directory-overview-header" aria-hidden="true"><span>Directory</span><span>Members</span><span /></div>
      {directoryLearners.length > 0 && (
        <details className="people-directory-group directory-learners" aria-label="Learners by cohort">
          <summary className="people-directory-group-title directory-image-summary"><img className="directory-summary-art" src="/images/learning-activities/cohorts.svg" alt="" width="84" height="84" /><span className="directory-tile-copy"><strong>Learners by Cohort</strong></span><span className="directory-tile-count">{directoryLearners.length}</span></summary>
          {learnerCohorts.map(cohort => {
            const cohortLearners = directoryLearners.filter(person =>
              cohort === "Unassigned" ? !person.cohortId?.trim() : person.cohortId?.trim() === cohort
            );
            return (
              <details className="people-directory-cohort" key={cohort} aria-label={`${cohort} learners`}>
                <summary className="people-directory-cohort-title"><span>{cohort}</span><span className="directory-tile-count">{cohortLearners.length}</span></summary>
                <CohortLearnerTable cohort={cohort} evidenceTotal={POE_TOTAL} showEvidence={isPrivileged} compactHeader
                  rows={cohortLearners.map(person => {
                    const {displayed, docs, online} = directoryPersonData(person);
                    return {profile:{...displayed, id:person.id}, evidenceCount:isPrivileged ? docs : undefined, activity:online};
                  })}
                  onOpen={studentId => navigate({ page:"students", studentId })} />
              </details>
            );
          })}
        </details>
      )}
      {directoryStaff.length > 0 && (
        <details className="people-directory-group" aria-label="Delivery">
          <summary className="people-directory-group-title"><span className="directory-tile-icon"><Icon name="person" size={22} /></span><span className="directory-tile-copy"><strong>Delivery</strong><small>Teaching, assessment, managers, owners and finance</small></span><span className="directory-tile-count">{directoryStaff.length}</span></summary>
          {directoryStaff.map(renderDirectoryPerson)}
        </details>
      )}
      {directoryAdmins.length > 0 && (
        <details className="people-directory-group directory-admins" aria-label="Administrators">
          <summary className="people-directory-group-title directory-image-summary"><img className="directory-summary-art" src="/images/learning-activities/admins.svg" alt="" width="84" height="84" /><span className="directory-tile-copy"><strong>Administrators</strong></span><span className="directory-tile-count">{directoryAdmins.length}</span></summary>
          <CohortLearnerTable cohort="Administrators" personLabel="Administrator" peopleLabel="administrators" destinationLabel="profile" compactHeader
            evidenceTotal={0} showEvidence={false}
            rows={directoryAdmins.map(person => {
              const {displayed, online} = directoryPersonData(person);
              return {profile:{...displayed, id:person.id}, activity:online};
            })}
            onOpen={studentId => navigate({page:"students", studentId})} />
        </details>
      )}
      </div>
      </section>
      <section role="tabpanel" id="people-panel-online" aria-labelledby="people-tab-online" hidden={activePeopleTab !== "online"}>
        <header className="people-online-heading"><img src="/images/learning-activities/cohorts.svg" alt="" width="56" height="56" /><div><h2 className="section-title">Online activity</h2><p>See who’s online and recently active.</p></div></header>
        {people.length > 0 ? <OnlineNow people={people} viewer={profile} /> : <p className="muted">No profiles available.</p>}
      </section>
      {isSuper && (
        <section role="tabpanel" id="people-panel-management" aria-labelledby="people-tab-management" hidden={activePeopleTab !== "management"}>
          <h2 className="section-title">Accounts and submissions</h2>
          <p className="management-section-description">Manage user accounts, cohort membership and qualification access.</p>
          <div className="management-settings-list">
          <ManagementSetting image="/images/learning-activities/accounts.svg" title="Create user accounts" description="Add learners, delivery staff and administrators to your platform." icon="person">
            <AddUser viewer={profile} profiles={all} onAdded={refresh} initiallyOpen />
          </ManagementSetting>
          <ManagementSetting image="/images/learning-activities/cohorts.svg" title="Assign learners to cohorts" description="Group learners into the right intake or training cohort." icon="people">
            <BulkCohortAssignment viewer={profile} people={all} cloud={cloud} onChanged={refresh} />
          </ManagementSetting>
          <ManagementSetting image="/images/learning-activities/admins.svg" title="Manage staff assignments" description="Set qualification access, cohort duties and assigned learners." icon="shield">
            <StaffAssignmentsPanel viewer={profile} people={all.map(p => ({ ...p, cloudUserId: p.cloudUserId ?? resolveCloudLink(p, cloud)?.owner }))} />
          </ManagementSetting>
          <ManagementSetting image="/images/learning-activities/exports.svg" title="Export learner submissions" description="Prepare a combined download of completed learner assignments." icon="document">
            <DownloadAllAssignments learners={people.filter(p => p.role === "Learner")}
            remoteIds={remoteIds} owners={cloud?.owners ?? {}} cloudProfiles={cloud?.profiles ?? []} />
          </ManagementSetting>
          </div>
        </section>
      )}
      </div>
    </div>
  );
}

function BulkCohortAssignment({ viewer, people, cloud, onChanged }: {
  viewer: Profile; people: Profile[]; cloud: CloudLearnerData | null; onChanged: () => void;
}) {
  const learners = people.filter(person => person.role === "Learner").sort((a, b) => a.name.localeCompare(b.name));
  const [selected, setSelected] = useState<string[]>([]);
  const [cohort, setCohort] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const visible = learners.filter(person => person.name.toLowerCase().includes(search.toLowerCase()));
  const visibleIds = visible.map(person => person.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every(id => selected.includes(id));

  async function applyCohort() {
    const value = cohort.trim();
    if (!value || !selected.length) return;
    setBusy(true); setMessage("");
    try {
      const localIds = new Set(loadProfiles().map(person => person.id));
      const targets = learners.filter(person => selected.includes(person.id));
      const failures: string[] = [];
      for (const learner of targets) {
        if (localIds.has(learner.id)) updateProfile(learner.id, { cohortId: value });
        const link = resolveCloudLink(learner, cloud);
        if (link) {
          const error = await updateCloudProfile(link.owner, link.cloudId, { cohortId: value });
          if (error) failures.push(`${learner.name}: ${error}`);
        }
        logAudit(viewer, "account.cohort", `Assigned learner to cohort ${value}`, { id: learner.id, name: learner.name });
      }
      enrolCourseLearners(targets);
      if (failures.length) throw new Error(`Some learners could not be updated. ${failures[0]}`);
      setMessage(`${targets.length} learner${targets.length === 1 ? "" : "s"} assigned to ${value}.`);
      setSelected([]);
      onChanged();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not assign the cohort."); }
    finally { setBusy(false); }
  }

  return <section className="card bulk-cohort-card" style={{ padding: 20, marginTop: 20 }}>
    <div className="bulk-cohort-head"><div><h2>Bulk cohort assignment</h2><p>Select a list of learners and assign the same cohort in one action.</p></div><span className="status-chip">{selected.length} selected</span></div>
    <div className="bulk-cohort-controls">
      <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search learners" aria-label="Search learners" />
      <input value={cohort} onChange={event => setCohort(event.target.value)} placeholder="Cohort name, e.g. Mpact-GM5-2026" aria-label="Cohort name" />
      <button type="button" className="btn primary" disabled={busy || !cohort.trim() || !selected.length} onClick={() => void applyCohort()}>{busy ? "Assigning…" : "Assign cohort"}</button>
    </div>
    <label className="bulk-cohort-select-all"><input type="checkbox" checked={allVisibleSelected} onChange={event => setSelected(current => event.target.checked ? [...new Set([...current, ...visibleIds])] : current.filter(id => !visibleIds.includes(id)))} /> Select all visible learners</label>
    <div className="bulk-cohort-list">{visible.map(learner => <label key={learner.id}><input type="checkbox" checked={selected.includes(learner.id)} onChange={event => setSelected(current => event.target.checked ? [...current, learner.id] : current.filter(id => id !== learner.id))} /><span><strong>{learner.name}</strong><small>{learner.cohortId ? `Current cohort: ${learner.cohortId}` : "No cohort assigned"}</small></span></label>)}</div>
    {message && <p role="status" className="mini-note" style={{ marginTop: 10 }}>{message}</p>}
  </section>;
}

function AddUser({ viewer, profiles, onAdded, initiallyOpen = false }: { viewer: Profile; profiles: Profile[]; onAdded: () => void; initiallyOpen?: boolean }) {
  const NEW_COHORT_OPTION = "__new_cohort__";
  const [open, setOpen] = useState(initiallyOpen);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("Learner");
  const [adminProfile, setAdminProfile] = useState<Profile['adminProfile']>(null);
  const [staffRoles, setStaffRoles] = useState<DeliveryRole[]>([...DELIVERY_ROLES]);
  const [cohortId, setCohortId] = useState("");
  const [creatingCohort, setCreatingCohort] = useState(false);
  const [pw, setPw] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const cohorts = cohortIds(profiles);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    if (role === "Learner" && !cohortId.trim()) {
      setError("Assign the learner to a cohort before creating the account.");
      return;
    }
    if (cloudEnabled && !pw.trim()) {
      setError("Set an initial password so the new account can sign in.");
      return;
    }
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const trimmedEmail = email.trim().toLowerCase();
      const enrolment = trimmedEmail
        ? ({ ...EMPTY_ENROLMENT, email: trimmedEmail } as EnrolmentInfo)
        : undefined;
      // Duplicate check against local + cloud so a second copy of a real
      // learner never gets created here.
      const local = loadProfiles();
      let candidates: Profile[] = local;
      try {
        const dir = await fetchCloudDirectory();
        if (dir) {
          const seen = new Set(local.map((p) => p.id));
          candidates = [...local, ...dir.profiles.filter((p) => !seen.has(p.id))];
        }
      } catch {
        /* offline / RLS: local check still enforced */
      }
      try {
        assertNoDuplicateProfile(candidates, { name, enrolment });
      } catch (err) {
        if (err instanceof DuplicateProfileError) {
          setError(err.message);
          return;
        }
        throw err;
      }

      // Provision a real Supabase auth account so the new user can sign in
      // with the credentials set by the administrator from any device.
      // A headless client keeps the admin's own session untouched.
      let cloudNotice = "";
      let cloudUserId: string | undefined;
      if (cloudEnabled && trimmedEmail) {
        const headless = makeHeadlessClient();
        if (!headless) {
          setError("Could not initialize cloud account creation. Check the Supabase configuration and try again.");
          return;
        }
        const { data, error: signUpErr } = await headless.auth.signUp({
          email: trimmedEmail,
          password: pw.trim(),
          options: { data: { tenant_id: TENANT_ID } },
        });
        if (signUpErr) {
          const msg = signUpErr.message.toLowerCase();
          if (msg.includes("already registered") || msg.includes("already been registered")) {
            setError(`A sign-in account already exists for ${trimmedEmail}. Ask the account holder to sign in or use Forgot password; no new profile was created.`);
          } else {
            setError(`Could not create the Supabase account: ${signUpErr.message}`);
          }
          return;
        }
        if (!data.user) {
          setError("Supabase did not return the new account. No profile was created; try again.");
          return;
        }
        if (data.user.identities?.length === 0) {
          setError(`A sign-in account already exists for ${trimmedEmail}. Ask the account holder to sign in or use Forgot password; no new profile was created.`);
          return;
        }
        cloudUserId = data.user.id;
        if (!data.session) {
          cloudNotice =
            ` Confirmation email sent to ${trimmedEmail}. The account holder must confirm it before signing in.`;
        } else {
          cloudNotice = ` Sign-in account created for ${trimmedEmail}. Give the account holder the initial password you set.`;
        }
      }

      const created = createProfile(
        name,
        role,
        enrolment,
        pw ? await hashPassword(pw) : undefined,
        role === "Learner" ? cohortId : undefined
      );
      if (role === "Learner") enrolCourseLearners([{ ...created, cloudUserId }]);
      // stamp the resolved auth uid on the profile so chat can address them
      // immediately even before they sign in for the first time
      updateProfile(created.id, {
        ...(adminProfile === 'delivery' ? { adminProfile } : {}),
        ...(cloudUserId ? { cloudUserId } : {}),
        ...(DELIVERY_ROLES.some(item => item === role) ? { role: staffRoles[0], staffRoles } : isAdminRole(role) ? { staffRoles } : {}),
      });
      if (isAdminRole(role)) await saveLocalAdministratorAccess(created.id);
      logAudit(viewer, "account.create", `Added ${role} account via People → Add User`, {
        id: created.id,
        name: created.name,
      });

      setName("");
      setEmail("");
      setRole("Learner");
      setAdminProfile(null);
      setStaffRoles([...DELIVERY_ROLES]);
      setCohortId("");
      setCreatingCohort(false);
      setPw("");
      if (cloudNotice) setNotice(cloudNotice.trim());
      else setOpen(false);
      onAdded();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The account could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  if (!open)
    return (
      <button className="btn ghost" style={{ marginBottom: 14 }} onClick={() => setOpen(true)}>
        <Icon name="person" size={15} />
        Add user
      </button>
    );

  return (
    <form className="card profile-enrol-card add-user-form" style={{ marginBottom: 14 }} onSubmit={submit}>
      <div className="pw-row">
        <div className="field" style={{ flex: 2, marginBottom: 0 }}>
          <label htmlFor="au-nm">Full name</label>
          <input id="au-nm" value={name} onChange={(e) => setName(e.target.value)} autoFocus required />
        </div>
        <div className="field" style={{ flex: 2, marginBottom: 0 }}>
          <label htmlFor="au-em">Email address</label>
          <input
            id="au-em"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={cloudEnabled ? "learner@example.co.za" : "(cloud not configured)"}
            required={cloudEnabled}
            disabled={!cloudEnabled}
          />
        </div>
        <div className="field" style={{ flex: 1, marginBottom: 0 }}>
          <label htmlFor="au-rl">Account type</label>
          <Select
            value={role === 'Admin' && !staffRoles.length ? adminProfile === 'delivery' ? 'DeliveryAdmin' : 'CompanyAdmin' : DELIVERY_ROLES.some(item => item === role) ? "Facilitator" : role}
            onChange={v => {
              setRole(v === 'CompanyAdmin' || v === 'DeliveryAdmin' ? 'Admin' : v as Role);
              setAdminProfile(v === 'DeliveryAdmin' ? 'delivery' : null);
              if (v === 'CompanyAdmin' || v === 'DeliveryAdmin') setStaffRoles([]);
              else if (isAdminRole(v as Role)) setStaffRoles([...DELIVERY_ROLES]);
              else if (v === "Facilitator" && !staffRoles.length) setStaffRoles([...DELIVERY_ROLES]);
            }}
            ariaLabel="Account type"
            options={[
              { value: "Learner", label: "Learner" },
              { value: "Facilitator", label: "Delivery staff" },
              ...(!isCompanyAdministrator(viewer) ? [
                { value: "DeliveryAdmin", label: "Admin (managers, owners and finance)" },
                { value: "Admin", label: "Administrator with delivery duties" },
                { value: "CompanyAdmin", label: "Company Administrator" },
              ] : []),
            ]}
          />
        </div>
        {role === "Learner" && (
          <div className="field" style={{ flex: 2, marginBottom: 0 }}>
            <label htmlFor="au-cohort">Cohort / intake</label>
            {cohorts.length > 0 && <Select
              id="au-cohort"
              ariaLabel="Cohort or intake"
              value={creatingCohort ? NEW_COHORT_OPTION : cohortId}
              placeholder="Choose a cohort"
              required={!creatingCohort}
              options={[
                ...cohorts.map(cohort => ({ value: cohort, label: cohort })),
                { value: NEW_COHORT_OPTION, label: "Enter a new cohort…" },
              ]}
              onChange={value => {
                const isNew = value === NEW_COHORT_OPTION;
                setCreatingCohort(isNew);
                setCohortId(isNew ? "" : value);
              }}
            />}
            {(creatingCohort || cohorts.length === 0) && <input
              id={cohorts.length > 0 ? "au-new-cohort" : "au-cohort"}
              aria-label={cohorts.length > 0 ? "New cohort or intake" : undefined}
              value={cohortId}
              onChange={(e) => setCohortId(e.target.value)}
              placeholder="e.g. ITSS-2026"
              required
            />}
          </div>
        )}
        <div className="field" style={{ flex: 1, marginBottom: 0 }}>
          <label htmlFor="au-pw">{cloudEnabled ? "Initial password" : "Password (optional)"}</label>
          <input id="au-pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} required={cloudEnabled} minLength={cloudEnabled ? 6 : undefined} />
        </div>
        <div className="add-user-actions">
        <button className="btn add-user-icon" type="submit" disabled={busy} aria-busy={busy} aria-label={busy ? "Creating user" : "Create user"} title={busy ? "Creating user…" : "Create user"}>
          {busy ? <span className="action-spinner" aria-hidden="true" /> : <Icon name="check" size={17} />}
        </button>
        <button className="btn ghost add-user-icon" type="button" onClick={() => setOpen(false)} disabled={busy} aria-label="Cancel creating user" title="Cancel">
          <Icon name="close" size={20} />
        </button>
        </div>
      </div>
      {role === 'Admin' && !staffRoles.length && <p className="mini-note">{adminProfile === 'delivery' ? 'Delivery Admin for managers, owners and finance. View delivery and reports, and manage learners, cohorts and attendance.' : 'Company-wide cohort oversight and administration. No facilitator, assessor or moderator duties.'}</p>}
      {(DELIVERY_ROLES.some(item => item === role) || isAdminRole(role)) && !(role === 'Admin' && !staffRoles.length) && <StaffRoleFields value={staffRoles} onChange={setStaffRoles} allowEmpty={isAdminRole(role)} />}
      <p className="muted" style={{ margin: "8px 0 0" }}>
        {cloudEnabled
          ? "A sign-in account is created with this email and initial password. Give the password to the account holder; email confirmation may be required."
          : "Learners added here can complete their biographical enrolment form from “My profile” after their first sign-in."}
      </p>
      {error && <p className="auth-error" style={{ marginTop: 8 }}>{error}</p>}
      {notice && (
        <div className="callout" style={{ marginTop: 8 }}>
          <span className="ico">
            <Icon name="info" size={19} />
          </span>
          <span>{notice}</span>
        </div>
      )}
    </form>
  );
}

function AdminPanel({
  student,
  viewer,
  accountOwner,
  onPatch,
  onLogin,
  onDelete,
  onRemoveLocal,
}: {
  student: Profile;
  viewer: Profile;
  accountOwner?: string;
  onPatch: (patch: Partial<Profile>) => Promise<boolean>;
  onLogin: (change: { email?: string; password?: string }) => Promise<boolean>;
  onDelete: () => void;
  /** present when this device holds a local copy — removes only that copy */
  onRemoveLocal?: () => void;
}) {
  const [name, setName] = useState(student.name);
  const [role, setRole] = useState<Role>(student.role);
  const [adminProfile, setAdminProfile] = useState<Profile['adminProfile']>(student.adminProfile ?? null);
  const [staffRoles, setStaffRoles] = useState<DeliveryRole[]>(() => availableStaffRoles(student));
  const assignments = useAssignments();
  const assignmentProfile = { ...student, cloudUserId: accountOwner ?? student.cloudUserId };
  const currentAssignment = assignmentFor(assignmentProfile, assignments);
  const [allCohorts, setAllCohorts] = useState(currentAssignment.allCohorts === true);
  useEffect(() => { setAllCohorts(currentAssignment.allCohorts === true); }, [student.id, currentAssignment.allCohorts]);
  const [pw, setPw] = useState("");
  const [email, setEmail] = useState(student.enrolment?.email ?? "");
  const [msg, setMsg] = useState("");
  const detailsAction = useBusyAction();
  const emailAction = useBusyAction();
  const passwordAction = useBusyAction();
  const busy = detailsAction.busy || emailAction.busy || passwordAction.busy;
  const deliveryStaff = DELIVERY_ROLES.some(item => item === role);
  const resetDraft = () => {
    setName(student.name);
    setRole(student.role);
    setAdminProfile(student.adminProfile ?? null);
    setStaffRoles(availableStaffRoles(student));
    setAllCohorts(currentAssignment.allCohorts === true);
    setEmail(student.enrolment?.email ?? "");
    setPw("");
    setMsg("");
  };
  const row = (icon: string, title: string, description: string, control: React.ReactNode, htmlFor?: string) => (
    <div className="account-setting-row">
      <span className="account-setting-icon"><Icon name={icon} size={22} /></span>
      <div className="account-setting-copy">
        {htmlFor ? <label htmlFor={htmlFor}>{title}</label> : <strong>{title}</strong>}
        <p>{description}</p>
      </div>
      <div className="account-setting-control">{control}</div>
    </div>
  );
  return (
    <section className="account-settings-panel" aria-label="Manage account">
      <header className="account-settings-heading">
        <h2>Manage account</h2>
        <p>Manage this user's identity, access and sign-in settings.</p>
      </header>
      <div className="account-settings-rows">
        <form id="admin-account-details" onSubmit={e => {
          e.preventDefault();
          if (busy || !name.trim() || (deliveryStaff && !staffRoles.length)) return;
          void detailsAction.run(async () => {
            setMsg("");
            const grantAllCohorts = role !== 'Learner' && allCohorts;
            const accessChanged = grantAllCohorts !== (currentAssignment.allCohorts === true);
            if (accessChanged && cloudEnabled && !assignmentProfile.cloudUserId) throw new Error('Link this user to a sign-in account before changing cohort access.');
            if (!await onPatch({ name: name.trim(), role: deliveryStaff ? staffRoles[0] : role, staffRoles: deliveryStaff || isAdminRole(role) ? staffRoles : undefined, ...(!isCompanyAdministrator(viewer) ? { adminProfile } : {}) })) return;
            if (accessChanged) {
              saveStaffAssignment(viewer, assignmentProfile, { ...assignmentFor(assignmentProfile, readAssignments()), allCohorts: grantAllCohorts });
            }
            if (cloudEnabled && (accessChanged || currentAssignment.allCohorts !== undefined)) await flushKey(ASSIGNMENTS_KEY, true);
            if (accessChanged) {
              logAudit(viewer, 'account.cohort', grantAllCohorts ? 'Enabled access to all cohorts in assigned qualifications' : 'Restored assigned-cohort access', { id: student.id, name: student.name });
            }
            setMsg("Account changes saved.");
          });
        }}>
          {row("person", "Full name", "The name displayed on this user's profile.",
            <input id="ad-nm" value={name} onChange={e => setName(e.target.value)} required disabled={busy} />, "ad-nm")}
          {row("shield", "Account type", "Choose the level of access for this account.",
            <Select disabled={busy} value={role === 'Admin' && !staffRoles.length ? adminProfile === 'delivery' ? 'DeliveryAdmin' : 'CompanyAdmin' : deliveryStaff ? "Facilitator" : role} onChange={v => {
              if (busy) return;
              setRole(v === 'CompanyAdmin' || v === 'DeliveryAdmin' ? 'Admin' : v as Role);
              setAdminProfile(v === 'DeliveryAdmin' ? 'delivery' : null);
              if (v === 'CompanyAdmin' || v === 'DeliveryAdmin') setStaffRoles([]);
              else if (v === 'Admin' && !staffRoles.length) setStaffRoles([...DELIVERY_ROLES]);
              if (v === "Facilitator" && !staffRoles.length) setStaffRoles([...DELIVERY_ROLES]);
            }} ariaLabel="Account type" options={[
              { value: "Learner", label: "Learner" },
              { value: "Facilitator", label: "Delivery staff" },
              ...(!isCompanyAdministrator(viewer) ? [
                { value: "DeliveryAdmin", label: "Admin (managers, owners and finance)" },
                { value: "Admin", label: "Administrator with delivery duties" },
                { value: "CompanyAdmin", label: "Company Administrator" },
              ] : []),
              ...(student.role === "Super User" ? [{ value: "Super User", label: "Super User" }] : []),
            ]} />)}
          {role === 'Admin' && !staffRoles.length && <p className="mini-note">{adminProfile === 'delivery' ? 'Delivery Admin for managers, owners and finance. View delivery and reports, and manage learners, cohorts and attendance.' : 'Company Administrator: access to all company cohorts, with a focused administration dashboard. No facilitation, assessment or moderation duties.'}</p>}
          {(deliveryStaff || isAdminRole(role)) && !(role === 'Admin' && !staffRoles.length) && row('people', 'Access all cohorts', 'Allow access to all current and future cohorts in assigned qualifications. Delivery duties still follow staff assignments.',
            <input id="ad-all-cohorts" className="account-role-switch" type="checkbox" role="switch" aria-label="Access all cohorts" checked={allCohorts} disabled={busy} onChange={event => setAllCohorts(event.target.checked)} />, 'ad-all-cohorts')}
          {(deliveryStaff || isAdminRole(role)) && !(role === 'Admin' && !staffRoles.length) && DELIVERY_ROLES.map(staffRole => <div key={staffRole}>
            {row("shield", staffRole, {
              Facilitator: "Enable facilitation duties for assigned qualifications and cohorts.",
              Assessor: "Enable assessment duties for assigned qualifications and cohorts.",
              Moderator: "Enable moderation duties for assigned qualifications and cohorts.",
            }[staffRole], <input className="account-role-switch" type="checkbox" role="switch"
              aria-label={staffRole} checked={staffRoles.includes(staffRole)}
              disabled={busy || (!isAdminRole(role) && staffRoles.length === 1 && staffRoles.includes(staffRole))}
              onChange={e => setStaffRoles(e.target.checked ? [...staffRoles, staffRole] : staffRoles.filter(item => item !== staffRole))} />)}
          </div>)}
          {isAdminRole(role) && !(role === 'Admin' && !staffRoles.length) && <p className="mini-note">Admin access stays enabled. Turn off all delivery roles for administration only; assign enabled duties by qualification and cohort in Staff assignments.</p>}
        </form>
        {cloudEnabled && <form onSubmit={e => {
          e.preventDefault();
          if (busy) return;
          void emailAction.run(async () => {
            setMsg("");
            if (await onLogin({ email: email.trim() })) setMsg("Login email updated.");
          });
        }}>
          {row("outlook", "Login email", "Update the email address used to sign in.", <>
            <input id="ad-email" type="email" required value={email} disabled={busy} onChange={e => setEmail(e.target.value)} />
            <button className="btn ghost sm" type="submit" disabled={busy} aria-busy={emailAction.busy}>
              <BusyLabel busy={emailAction.busy} label="Save email" />
            </button>
          </>, "ad-email")}
        </form>}
        <form onSubmit={e => {
          e.preventDefault();
          if (busy || !pw || (cloudEnabled && pw.length < 8)) return;
          void passwordAction.run(async () => {
            setMsg("");
            if (await (cloudEnabled ? onLogin({ password: pw }) : onPatch({ passwordHash: await hashPassword(pw) }))) {
              setPw(""); setMsg("Password updated.");
            }
          });
        }}>
          {row("lock", "Password", "Set a new password for this account.", <>
            <input id="ad-pw" type="password" value={pw} disabled={busy} onChange={e => setPw(e.target.value)}
              placeholder={cloudEnabled ? "At least 8 characters" : "New password"} autoComplete="new-password" />
            <button className="btn ghost sm" type="submit" disabled={busy || !pw || (cloudEnabled && pw.length < 8)} aria-busy={passwordAction.busy}>
              <BusyLabel busy={passwordAction.busy} label="Set password" />
            </button>
          </>, "ad-pw")}
        </form>
        {!cloudEnabled && student.passwordHash && row("lock", "Remove password", "Allow sign-in without the current local password.",
          <button className="btn ghost sm" disabled={busy} onClick={() => void passwordAction.run(async () => {
            if (await onPatch({ passwordHash: undefined })) setMsg("Password removed.");
          })}>Remove password</button>)}
        {onRemoveLocal && row("person", "Local copy", "Remove this account from this device only.",
          <button className="btn ghost sm" disabled={busy} onClick={onRemoveLocal}>Remove copy</button>)}
        {row("shield", "Delete user", "Permanently remove this user account.",
          <button className="btn danger sm" type="button" disabled={busy} onClick={onDelete}>Delete user</button>)}
      </div>
      {(msg || detailsAction.error || emailAction.error || passwordAction.error) && <p className="account-settings-message" role="status">
        {detailsAction.error || emailAction.error || passwordAction.error || msg}
      </p>}
      <footer className="account-settings-footer">
        <button className="btn ghost sm" type="button" disabled={busy} onClick={resetDraft}>Cancel</button>
        <button className="btn sm" type="submit" form="admin-account-details" disabled={busy || !name.trim()} aria-busy={detailsAction.busy}>
          <BusyLabel busy={detailsAction.busy} />
        </button>
      </footer>
    </section>
  );
}

/* ---------- summary table (staff) ---------- */

/** All units that carry quizzes or marked exercises. */
function assessedUnits() {
  return MODULES.flatMap((m) =>
    m.units.map((u) => ({ unit: u, content: getContent(u.us) }))
  ).filter(
    (x) =>
      x.content &&
      (x.content.quiz.length ||
        x.content.quizzes?.length ||
        x.content.exercises.some((e) => e.checks))
  );
}

/* ---------- assignment export (single learner and whole cohort) ---------- */

const escHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const ASSIGNMENT_DOC_CSS = `
  body{font-family:Segoe UI,Arial,sans-serif;max-width:820px;margin:32px auto;padding:0 20px;color:#444}
  h1{margin-bottom:2px} .sub{color:#5f6368;margin-top:0}
  section{margin-top:30px;border-top:2px solid #d8dee6;padding-top:12px}
  h2{font-size:17px} h3{margin:18px 0 2px;font-size:15px}
  .marks{color:#5f6368;margin:2px 0 10px;font-size:13px}
  .q{margin:0 0 12px}
  .q-head{font-size:12px;color:#5f6368;text-transform:uppercase;letter-spacing:.4px}
  .q-text{font-weight:600;margin:2px 0 4px}
  .answer{white-space:pre-wrap;background:#f4f6f8;padding:8px 12px;border-radius:4px}
  .answer.ok{background:#f0f8f2}
  .learner-head{margin-top:48px;padding-top:20px;border-top:3px solid #999}
  .learner-head h1{font-size:22px}
  .learner-head:first-of-type{margin-top:20px;padding-top:0;border-top:none}
  @media print{
    body{margin:10mm auto}
    .learner-head{break-before:page;border-top:none}
    .learner-head:first-of-type{break-before:auto}
  }
`;

/* side navigation for the all-learners export */
const ASSIGNMENT_NAV_CSS = `
  body{padding-left:210px}
  .learner-nav{position:fixed;left:0;top:0;bottom:0;width:200px;background:#fafafa;border-right:1px solid #d8dee6;padding:16px 10px 16px 14px;overflow-y:auto}
  .learner-nav .nav-title{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#5f6368;margin:0 0 10px 6px}
  .learner-nav a{display:block;font-size:12.5px;font-weight:600;color:#479ef5;text-decoration:none;border-radius:6px;padding:7px 10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .learner-nav a:hover{background:#eef1f4}
  .learner-nav a.empty{color:#9aa5b1;font-weight:500}
  .learner-head{scroll-margin-top:16px}
  @media(max-width:900px){body{padding-left:0}.learner-nav{display:none}}
  @media print{body{padding-left:0}.learner-nav{display:none}}
`;

/** Every exercise/assignment a learner has worked on — typed answers with
 *  marks — as printable HTML section blocks (one per unit standard). */
function assignmentUnitBlocks(prog: ProgressState, lessons: LessonQuizEvidence = {}): string[] {
  const unitBlocks: string[] = [];
  const knownUnits = MODULES.flatMap(module => module.units);
  const ids = new Set([...knownUnits.map(unit => unit.us), ...Object.keys(prog.units), ...Object.keys(lessons)]);
  for (const id of ids) {
    const unit = knownUnits.find(candidate => candidate.us === id) ?? { us: id, title: "Saved learner work" };
    const content = getContent(id);
    const up = prog.units[unit.us];
    const lb = up?.logbook ?? {};
    const exBlocks: string[] = [];
    for (const ex of content?.exercises ?? []) {
      if (!ex.checks?.length) continue;
      const answers = ex.steps
        .map((step, i) => ({
          step,
          text: String(lb[`exq.${ex.id}.${i}`] ?? "").trim(),
          ok: lb[`exq.${ex.id}.${i}.ok`] === true,
          check: ex.checks?.[i],
        }))
        .filter((a) => a.check);
      const res = up?.exercises?.[ex.id];
      if (!res && answers.every((a) => !a.text)) continue; // not started
      const qHtml = answers
        .map(
          (a, i) => `
        <div class="q">
          <div class="q-head">Question ${i + 1} — ${a.ok ? "✓ correct" : "not yet correct"}</div>
          <div class="q-text">${escHtml(a.step)}</div>
          <div class="answer${a.ok ? " ok" : ""}">${a.text ? escHtml(a.text) : "<em>No answer typed</em>"}</div>
        </div>`
        )
        .join("");
      exBlocks.push(`
      <div class="exercise">
        <h3>${escHtml(ex.title)}</h3>
        <p class="marks">${
          res
            ? `Best ${res.best}/${res.total} marks · last attempt ${res.last}/${res.total} · ${res.attempts} attempt${res.attempts === 1 ? "" : "s"} of 3`
            : "Saved answers — not yet submitted for marking"
        }</p>${qHtml}
      </div>`);
    }
    const additionalWork = savedAcademicWorkHtml(up, content?.workbook ?? WORKBOOK_SPECS[unit.us], lessons[unit.us]);
    if (additionalWork) exBlocks.push(additionalWork);
    if (exBlocks.length)
      unitBlocks.push(`
    <section>
      <h2>${escHtml(usLabel(unit.us))} — ${escHtml(unit.title)}</h2>${exBlocks.join("")}
    </section>`);
  }
  return unitBlocks;
}

function exportTimestamp(): string {
  return new Date().toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function downloadHtmlFile(filename: string, html: string) {
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Super-user bulk export: every learner's completed assignments in one file. */
function DownloadAllAssignments({
  learners,
  remoteIds,
  owners,
  cloudProfiles,
}: {
  learners: Profile[];
  remoteIds: Set<string>;
  owners: Record<string, string>;
  cloudProfiles: Profile[];
}) {
  const [busy, setBusy] = useState(false);
  const [progressMsg, setProgressMsg] = useState("");
  const [exportError, setExportError] = useState("");

  async function downloadAll() {
    setBusy(true);
    setExportError("");
    try {
      const sections: string[] = [];
      const navLinks: string[] = [];
      let withWork = 0;
      for (let i = 0; i < learners.length; i++) {
        const s = learners[i];
        setProgressMsg(`Preparing… ${i + 1}/${learners.length}`);
        const link = resolveCloudLink(s, { profiles: cloudProfiles, poe: {}, owners });
        if (remoteIds.has(s.id) && !link) throw new Error(`The cloud account for ${s.name} could not be resolved.`);
        const ids = cloudProfileIds(s, { profiles: cloudProfiles, poe: {}, owners });
        const local = loadProgress(s.id);
        const remoteProgress = link ? await fetchCloudProgress(link.owner, link.cloudId, s.id, [...ids], true) : null;
        const prog = remoteProgress ? mergeProgressEvidence(local, remoteProgress) : local;
        const lessons = combineLessonQuizEvidence(localLessonQuizEvidence(ids), await fetchCloudLessonQuizzes(ids));
        const blocks = assignmentUnitBlocks(prog, lessons);
        if (blocks.length) withWork++;
        navLinks.push(
          `<a href="#learner-${i}"${blocks.length ? "" : ' class="empty" title="No saved answers yet"'}>${escHtml(s.name)}</a>`
        );
        sections.push(`
  <div class="learner-head" id="learner-${i}"><h1>${escHtml(s.name)}</h1></div>
  ${blocks.length ? blocks.join("") : `<p><em>${prog ? "No saved assignment, workbook or quiz evidence was found in the available records." : "Saved answers could not be fetched from the cloud."}</em></p>`}`);
      }
      const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>Completed assignments — all learners</title>
<style>${ASSIGNMENT_DOC_CSS}${ASSIGNMENT_NAV_CSS}</style></head><body>
<nav class="learner-nav" aria-label="Jump to learner"><div class="nav-title">Learners</div>
${navLinks.join("\n")}
</nav>
<h1>Completed assignments — all learners</h1>
<p class="sub">System Support NQF Level 5 Learnership · ${learners.length} learners (${withWork} with saved answers) · exported ${escHtml(exportTimestamp())} by the super user</p>
${sections.join("")}
</body></html>`;
      downloadHtmlFile("Assignments — all learners.html", html);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Saved work could not be loaded for export.");
    } finally {
      setBusy(false);
      setProgressMsg("");
    }
  }

  return (
    <><button
      className="btn ghost"
      style={{ margin: "0 0 14px" }}
      onClick={() => void downloadAll()}
      disabled={busy || learners.length === 0}
      data-app-tooltip="Download every learner's completed assignment and exercise answers as one printable file"
    >
      <Icon name="download" size={15} />
      {busy ? progressMsg || "Preparing…" : "Download all assignments"}
    </button>{exportError && <p role="alert">{exportError}</p>}</>
  );
}

interface QuizStats {
  quizCount: number;
  quizAttempted: number;
  quizCompetent: number;
  questionsBest: number;
  questionsTotal: number;
  overallPct: number;
}

/** Overall quiz totals for a student across the whole programme. */
function quizStats(progress: ProgressState): QuizStats {
  let quizCount = 0;
  let quizAttempted = 0;
  let quizCompetent = 0;
  let questionsBest = 0;
  let questionsTotal = 0;
  for (const { unit, content } of assessedUnits()) {
    const prog = progress.units[unit.us];
    const named = content?.quizzes ?? [];
    if (named.length) {
      for (const qz of named) {
        quizCount++;
        questionsTotal += qz.questions.length;
        const r = prog?.quizzes?.[qz.id];
        if (r) {
          quizAttempted++;
          questionsBest += r.best;
          if (r.best / r.total >= 0.8) quizCompetent++;
        }
      }
    } else if (content?.quiz.length) {
      quizCount++;
      questionsTotal += content.quiz.length;
      const r = prog?.quiz;
      if (r) {
        quizAttempted++;
        questionsBest += r.best;
        if (r.best / r.total >= 0.8) quizCompetent++;
      }
    }
  }
  const overallPct = questionsTotal ? Math.round((questionsBest / questionsTotal) * 100) : 0;
  return { quizCount, quizAttempted, quizCompetent, questionsBest, questionsTotal, overallPct };
}

interface SummaryCol {
  id: string;
  label: string;
  learnerOnly?: boolean;
  cell: (ctx: SummaryRowCtx) => React.ReactNode;
  /** value used when sorting by this column — null sorts last */
  sort: (ctx: SummaryRowCtx) => string | number | null;
}

interface SummaryRowCtx {
  p: Profile;
  docs: number;
  stats: QuizStats | null; // null while cloud scores are loading
}

const SUMMARY_COLS: SummaryCol[] = [
  { id: "name", label: "Name", cell: ({ p }) => <span className="summary-person">
    <Avatar profile={p} size={38} />
    <span className="summary-cell-stack"><strong>{p.name}</strong><small>{p.cohortId || "No cohort assigned"}</small></span>
  </span>, sort: ({ p }) => p.name },
  { id: "role", label: "Role", cell: ({ p }) => p.role, sort: ({ p }) => p.role },
  {
    id: "idNumber",
    label: "ID number",
    cell: ({ p }) => p.enrolment?.idNumber || "—",
    sort: ({ p }) => p.enrolment?.idNumber || null,
  },
  {
    id: "qualification",
    label: "Highest qualification",
    cell: ({ p }) => p.enrolment?.highestQualification || "—",
    sort: ({ p }) => p.enrolment?.highestQualification || null,
  },
  {
    id: "email",
    label: "Email",
    cell: ({ p }) => p.enrolment?.email || "—",
    sort: ({ p }) => p.enrolment?.email || null,
  },
  {
    id: "cellphone",
    label: "Cellphone",
    cell: ({ p }) => p.enrolment?.cellphone || "—",
    sort: ({ p }) => p.enrolment?.cellphone || null,
  },
  {
    id: "gender",
    label: "Gender",
    cell: ({ p }) => p.enrolment?.gender || "—",
    sort: ({ p }) => p.enrolment?.gender || null,
  },
  {
    id: "age",
    label: "Age",
    cell: ({ p }) => p.enrolment?.age || "—",
    sort: ({ p }) => (p.enrolment?.age ? Number(p.enrolment.age) : null),
  },
  {
    id: "language",
    label: "Home language",
    cell: ({ p }) => p.enrolment?.homeLanguage || "—",
    sort: ({ p }) => p.enrolment?.homeLanguage || null,
  },
  {
    id: "employer",
    label: "Employer",
    cell: ({ p }) => p.enrolment?.employer || "—",
    sort: ({ p }) => p.enrolment?.employer || null,
  },
  {
    id: "docs",
    label: "POE documents",
    learnerOnly: true,
    cell: ({ p, docs }) => (p.role === "Learner" ? `${docs} / ${POE_TOTAL}` : "—"),
    sort: ({ p, docs }) => (p.role === "Learner" ? docs : null),
  },
  {
    id: "quizScore",
    label: "Quiz score",
    learnerOnly: true,
    cell: ({ p, stats }) =>
      p.role !== "Learner"
        ? "—"
        : !stats
          ? "…"
          : <span className="summary-cell-stack"><span>{stats.overallPct}%</span><small>{stats.questionsBest} / {stats.questionsTotal} points</small></span>,
    sort: ({ p, stats }) => (p.role !== "Learner" || !stats ? null : stats.overallPct),
  },
  {
    id: "quizzes",
    label: "Quizzes competent",
    learnerOnly: true,
    cell: ({ p, stats }) =>
      p.role !== "Learner"
        ? "—"
        : !stats
          ? "…"
          : <span className="summary-cell-stack"><span>{stats.quizCompetent} of {stats.quizCount}</span><small>{stats.quizAttempted} attempted</small></span>,
    sort: ({ p, stats }) => (p.role !== "Learner" || !stats ? null : stats.quizCompetent),
  },
  {
    id: "lastLogin",
    label: "Last login",
    cell: ({ p }) => {
      const state = lastOnlineState(p.lastLogin);
      return (
        <span className="summary-login-cell">
          <span className={`chip ${state.tone}`}>{state.label}</span>
          <span className="summary-login-time">{p.lastLogin ? fmtDateTime(p.lastLogin) : "No sign-in yet"}</span>
        </span>
      );
    },
    sort: ({ p }) => (p.lastLogin ? Date.parse(p.lastLogin) : null),
  },
  {
    id: "joined",
    label: "Joined",
    cell: ({ p }) => fmtDate(p.createdAt),
    sort: ({ p }) => Date.parse(p.createdAt),
  },
];

const SUMMARY_COLS_KEY = "itss.summaryCols";
const DEFAULT_SUMMARY_COLS = ["name", "role", "qualification", "quizScore", "quizzes"];

function loadSummaryCols(): string[] {
  try {
    const raw = localStorage.getItem(SUMMARY_COLS_KEY);
    if (raw) {
      const arr = JSON.parse(raw) as string[];
      const valid = arr.filter((id) => SUMMARY_COLS.some((c) => c.id === id));
      if (valid.length) return valid;
    }
  } catch {
    /* corrupted — fall back to defaults */
  }
  return DEFAULT_SUMMARY_COLS;
}

/** Staff-only summary table of everyone, with a pick-your-columns control. */
function PeopleSummary({
  people,
  viewer,
  cloud,
  remoteIds,
  navigate,
}: {
  people: Profile[];
  viewer: Profile;
  cloud: CloudDirectory | null;
  remoteIds: Set<string>;
  navigate: (r: Route) => void;
}) {
  const [cols, setCols] = useState<string[]>(loadSummaryCols);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [cloudStats, setCloudStats] = useState<Record<string, QuizStats>>({});
  const [sortBy, setSortBy] = useState<{ col: string; dir: 1 | -1 } | null>(null);
  const [roleFilter, setRoleFilter] = useState<Role | "all">("Learner");

  const hasLearners = (roleFilter === "all" || roleFilter === "Learner")
    && people.some(person => person.role === "Learner");
  const availableCols = SUMMARY_COLS.filter(column => !column.learnerOnly || hasLearners);
  const needScores = hasLearners && (cols.includes("quizScore") || cols.includes("quizzes"));

  useEffect(() => {
    if (!needScores) return;
    let alive = true;
    for (const p of people) {
      if (p.role !== "Learner" || cloudStats[p.id]) continue;
      const isRemote = remoteIds.has(p.id);
      if (!isRemote && Object.keys(loadProgress(p.id).units).length > 0) continue;
      const link = resolveCloudLink(p, cloud);
      const owner = link?.owner ?? cloud?.owners[p.id];
      const cloudId = link?.cloudId ?? p.id;
      if (!owner) {
        if (isRemote) setCloudStats((s) => ({ ...s, [p.id]: quizStats({ units: {} }) }));
        continue;
      }
      void fetchCloudProgress(owner, cloudId).then((prog) => {
        if (alive)
          setCloudStats((s) => ({ ...s, [p.id]: quizStats(prog ?? { units: {} }) }));
      });
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needScores, people, cloud, remoteIds]);

  function toggleCol(id: string) {
    setCols((prev) => {
      const next = prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id];
      localStorage.setItem(SUMMARY_COLS_KEY, JSON.stringify(next));
      return next;
    });
  }

  const active = availableCols.filter((c) => cols.includes(c.id));
  const hasActiveFilters = roleFilter !== "Learner";

  function genderBucket(p: Profile): "male" | "female" | "other" | "notSet" {
    const raw = p.enrolment?.gender?.trim().toLowerCase();
    if (!raw) return "notSet";
    if (raw === "male") return "male";
    if (raw === "female") return "female";
    return "other";
  }

  const filteredPeople = people.filter((p) => {
    if (roleFilter !== "all" && p.role !== roleFilter) return false;
    return true;
  });

  // build row contexts once so we can sort by any column's value
  const rows: SummaryRowCtx[] = filteredPeople.map((p) => {
    const isRemote = remoteIds.has(p.id);
    const link = resolveCloudLink(p, cloud);
    const cloudId = link?.cloudId ?? p.id;
    const localDocs = isRemote ? {} : loadPoeDocs(p.id);
    const docs = isRemote
      ? poeItemCount(cloud?.poe[cloudId] ?? {})
      : poeItemCount(
          Object.keys(localDocs).length > 0 ? localDocs : (cloud?.poe[cloudId] ?? localDocs)
        );
    const localProg = isRemote ? null : loadProgress(p.id);
    const stats =
      p.role !== "Learner" || !needScores
        ? null
        : isRemote
          ? (cloudStats[p.id] ?? null)
          : localProg && Object.keys(localProg.units).length > 0
            ? quizStats(localProg)
            : (cloudStats[p.id] ?? quizStats(localProg ?? { units: {} }));
    return { p, docs, stats };
  });

  const sortCol = sortBy ? active.find((c) => c.id === sortBy.col) : undefined;
  if (sortBy && sortCol) {
    rows.sort((a, b) => {
      const va = sortCol.sort(a);
      const vb = sortCol.sort(b);
      if (va === null && vb === null) return 0;
      if (va === null) return 1; // missing values always last
      if (vb === null) return -1;
      const cmp =
        typeof va === "number" && typeof vb === "number"
          ? va - vb
          : String(va).localeCompare(String(vb), undefined, { sensitivity: "base", numeric: true });
      return cmp * sortBy.dir;
    });
  }

  function clickHeader(id: string) {
    setSortBy((prev) =>
      prev?.col === id ? { col: id, dir: prev.dir === 1 ? -1 : 1 } : { col: id, dir: 1 }
    );
  }

  const selectedIds = new Set(active.map((c) => c.id));
  const learnerRows = rows.filter((ctx) => ctx.p.role === "Learner");
  const learnerCount = learnerRows.length;
  const staffCount = rows.length - learnerCount;
  const maleCount = rows.filter((ctx) => genderBucket(ctx.p) === "male").length;
  const femaleCount = rows.filter((ctx) => genderBucket(ctx.p) === "female").length;
  const otherGenderCount = rows.filter((ctx) => genderBucket(ctx.p) === "other").length;
  const noGenderCount = rows.filter((ctx) => genderBucket(ctx.p) === "notSet").length;
  const ageValues = rows
    .map((ctx) => Number(ctx.p.enrolment?.age))
    .filter((n) => Number.isFinite(n) && n > 0);
  const docsValues = learnerRows.map((ctx) => ctx.docs);
  const scoreValues = learnerRows
    .map((ctx) => ctx.stats?.overallPct)
    .filter((v): v is number => typeof v === "number");
  const quizCompetenceRates = learnerRows
    .map((ctx) => {
      if (!ctx.stats || !ctx.stats.quizCount) return null;
      return Math.round((ctx.stats.quizCompetent / ctx.stats.quizCount) * 100);
    })
    .filter((v): v is number => typeof v === "number");
  // Online states count everyone (viewer included, always online) regardless
  // of the role filter — "who is online" is a live stat of the whole system,
  // not a property of the filtered set.
  const everyone = people.some((p) => p.id === viewer.id) ? people : [viewer, ...people];
  const onlineStateCounts = everyone.reduce(
    (acc, p) => {
      const state = p.id === viewer.id ? "onlineNow" : lastOnlineState(p.lastLogin).key;
      acc[state] += 1;
      return acc;
    },
    { onlineNow: 0, today: 0, yesterday: 0, thisWeek: 0, inactive: 0, never: 0 } as Record<LastOnlineKey, number>
  );
  const joinedTimes = rows.map((ctx) => Date.parse(ctx.p.createdAt)).filter((t) => Number.isFinite(t));

  const textFieldWidgets: Array<{ id: string; label: string; getter: (ctx: SummaryRowCtx) => string }> = [
    { id: "idNumber", label: "ID numbers on record", getter: (ctx) => ctx.p.enrolment?.idNumber ?? "" },
    {
      id: "qualification",
      label: "Qualifications on record",
      getter: (ctx) => ctx.p.enrolment?.highestQualification ?? "",
    },
    { id: "email", label: "Emails on record", getter: (ctx) => ctx.p.enrolment?.email ?? "" },
    { id: "cellphone", label: "Cellphones on record", getter: (ctx) => ctx.p.enrolment?.cellphone ?? "" },
    { id: "language", label: "Home languages on record", getter: (ctx) => ctx.p.enrolment?.homeLanguage ?? "" },
    { id: "employer", label: "Employers on record", getter: (ctx) => ctx.p.enrolment?.employer ?? "" },
  ];

  const widgets: Array<{ key: string; value: string | number; label: string; icon: string }> = [
    {
      key: "visible-users",
      value: rows.length,
      label: `Visible users (${learnerCount} learners)`,
      icon: "people",
    },
  ];

  if (selectedIds.has("role")) {
    widgets.push(
      { key: "learners", value: learnerCount, label: "Learners", icon: "person" },
      { key: "staff", value: staffCount, label: "Staff roles", icon: "shield" }
    );
  }
  if (selectedIds.has("gender")) {
    widgets.push(
      { key: "male", value: maleCount, label: "Male", icon: "person" },
      { key: "female", value: femaleCount, label: "Female", icon: "person" },
      {
        key: "other-gender",
        value: otherGenderCount + noGenderCount,
        label: "Other / not set",
        icon: "person",
      }
    );
  }
  if (selectedIds.has("age")) {
    widgets.push(
      {
        key: "youngest-age",
        value: ageValues.length ? `${Math.min(...ageValues)}` : "—",
        label: "Youngest age",
        icon: "calendar",
      },
      {
        key: "oldest-age",
        value: ageValues.length ? `${Math.max(...ageValues)}` : "—",
        label: "Oldest age",
        icon: "calendar",
      }
    );
  }
  if (selectedIds.has("docs")) {
    const avgDocs = docsValues.length ? (docsValues.reduce((a, b) => a + b, 0) / docsValues.length).toFixed(1) : "0";
    const fullDocs = docsValues.filter((d) => d >= POE_TOTAL).length;
    widgets.push(
      { key: "avg-docs", value: avgDocs, label: "Avg POE docs per learner", icon: "folder" },
      { key: "full-docs", value: fullDocs, label: `Learners with all ${POE_TOTAL} docs`, icon: "checkCircle" }
    );
  }
  if (selectedIds.has("quizScore")) {
    const avgScore = scoreValues.length
      ? `${Math.round(scoreValues.reduce((a, b) => a + b, 0) / scoreValues.length)}%`
      : "—";
    widgets.push({ key: "avg-quiz-score", value: avgScore, label: "Average quiz score", icon: "chart" });
  }
  if (selectedIds.has("quizzes")) {
    const avgCompetence = quizCompetenceRates.length
      ? `${Math.round(quizCompetenceRates.reduce((a, b) => a + b, 0) / quizCompetenceRates.length)}%`
      : "—";
    widgets.push({
      key: "avg-quiz-competence",
      value: avgCompetence,
      label: "Average quiz competence",
      icon: "award",
    });
  }
  widgets.push(
    { key: "online-now", value: onlineStateCounts.onlineNow, label: "Online now", icon: "clock" },
    { key: "active-today", value: onlineStateCounts.today, label: "Active today", icon: "clock" },
    { key: "active-yesterday", value: onlineStateCounts.yesterday, label: "Active yesterday", icon: "clock" },
    { key: "active-week", value: onlineStateCounts.thisWeek, label: "Active this week", icon: "clock" },
    { key: "inactive", value: onlineStateCounts.inactive, label: "Inactive", icon: "clock" },
    { key: "never-login", value: onlineStateCounts.never, label: "Never logged in", icon: "clock" }
  );
  if (selectedIds.has("joined")) {
    const newest = joinedTimes.length ? fmtDate(new Date(Math.max(...joinedTimes)).toISOString()) : "—";
    const oldest = joinedTimes.length ? fmtDate(new Date(Math.min(...joinedTimes)).toISOString()) : "—";
    widgets.push(
      { key: "newest-join", value: newest, label: "Newest join date", icon: "calendar" },
      { key: "oldest-join", value: oldest, label: "Oldest join date", icon: "calendar" }
    );
  }
  for (const field of textFieldWidgets) {
    if (!selectedIds.has(field.id)) continue;
    const filled = rows.filter((ctx) => field.getter(ctx).trim()).length;
    widgets.push({
      key: `filled-${field.id}`,
      value: `${filled} / ${rows.length}`,
      label: field.label,
      icon: "checkCircle",
    });
  }

  return (
    <div className="card summary-card" style={{ marginBottom: 14 }}>
      <div className="summary-toolbar">
        <div className="task-label" style={{ margin: 0 }}>
          Summary — {rows.length} of {people.length} {people.length === 1 ? "person" : "people"}
        </div>
        <span style={{ flex: 1 }} />
        <button className="btn ghost summary-btn" onClick={() => setPickerOpen((v) => !v)}>
          <Icon name="settings" size={15} />
          Choose fields ({active.length})
        </button>
      </div>

      <div className="summary-filters">
        <div className="summary-filter">
          <span>Role</span>
          <Select
            value={roleFilter}
            onChange={(v) => setRoleFilter(v as Role | "all")}
            ariaLabel="Filter by role"
            options={[
              { value: "all", label: "All roles" },
              { value: "Learner", label: "Learner" },
              { value: "Facilitator", label: "Facilitator" },
              { value: "Assessor", label: "Assessor" },
              { value: "Moderator", label: "Moderator" },
              { value: "Admin", label: "Admin" },
              { value: "Super User", label: "Super User" },
            ]}
          />
        </div>
        {hasActiveFilters && (
          <button
            className="btn ghost sm summary-btn summary-clear"
            type="button"
            onClick={() => {
              setRoleFilter("Learner");
            }}
          >
            <Icon name="filter" size={15} />
            Clear filters
          </button>
        )}
      </div>

      <div className="summary-widgets">
        {widgets.map((w) => (
          <div key={w.key} className="card stat-card summary-widget">
            <span className="ico">
              <Icon name={w.icon} size={20} />
            </span>
            <div>
              <div className="num">{w.value}</div>
              <div className="lbl">{w.label}</div>
            </div>
          </div>
        ))}
      </div>

      {pickerOpen && (
        <div className="summary-fields">
          {availableCols.map((c) => (
            <label key={c.id} className="summary-field">
              <input
                type="checkbox"
                checked={cols.includes(c.id)}
                onChange={() => toggleCol(c.id)}
              />
              {c.label}
            </label>
          ))}
        </div>
      )}

      {active.length === 0 ? (
        <p className="muted" style={{ margin: "10px 0 0" }}>
          No fields selected — choose at least one field above.
        </p>
      ) : rows.length === 0 ? (
        <p className="muted" style={{ margin: "10px 0 0" }}>
          No users match the selected filters.
        </p>
      ) : (
        <div className="summary-scroll">
          <table className="data">
            <thead>
              <tr>
                {active.map((c) => (
                  <th
                    key={c.id}
                    className="sortable"
                    data-app-tooltip={`Sort by ${c.label.toLowerCase()}`}
                    aria-sort={
                      sortBy?.col === c.id
                        ? sortBy.dir === 1
                          ? "ascending"
                          : "descending"
                        : undefined
                    }
                    onClick={() => clickHeader(c.id)}
                  >
                    {c.label}
                    {sortBy?.col === c.id && (
                      <span className="sort-arrow">{sortBy.dir === 1 ? "▲" : "▼"}</span>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((ctx) => (
                <tr
                  key={ctx.p.id}
                  className="summary-row"
                  onClick={() => navigate({ page: "students", studentId: ctx.p.id })}
                >
                  {active.map((c) => (
                    <td key={c.id}>{c.cell(ctx)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Full academic record — every quiz and marked exercise with the student's scores. */
function AcademicRecord({
  student,
  viewer,
  remote,
  owner,
  cloudProfileId,
  cloudProgress,
  cloud,
  canDownload,
}: {
  student: Profile;
  viewer: Profile;
  remote?: boolean;
  owner?: string;
  /** identity-matched profile id in the owner's cloud account */
  cloudProfileId?: string;
  cloudProgress?: Record<string, ProgressState>;
  /** complete directory used to reconcile migrated/duplicate profile ids */
  cloud?: CloudLearnerData | null;
  /** super user only — shows the completed-assignments download */
  canDownload?: boolean;
}) {
  const assignments = useAssignments();
  const [workbook114074Memo] = useWorkbookMemo("114074");
  const course = activeCourse();
  const lessonIds = cloudProfileIds(student, cloud);
  if (cloudProfileId) lessonIds.add(cloudProfileId);
  const enrolled = isEnrolledInCourse(student, course.id) || [...lessonIds].some(id => course.learnerIds?.includes(id));
  const canViewRecord = enrolled && canSeeCourse(viewer, course.id, assignments);
  const [progress, setProgress] = useState<ProgressState>(() =>
    remote || !canViewRecord ? { units: {} } : loadProgress(student.id)
  );
  const [lessonRefresh, setLessonRefresh] = useState(0);
  const { lessons: lessonQuizzes, loading: lessonLoading, error: lessonError } = useSavedLessonQuizzes(canViewRecord ? lessonIds : [], lessonRefresh);
  const [progressLoading, setProgressLoading] = useState(!!owner);
  const [progressError, setProgressError] = useState("");
  useEffect(() => {
    if (!canViewRecord) { setProgress({ units: {} }); setProgressLoading(false); setProgressError(''); return; }
    setProgressLoading(!!owner); setProgressError("");
    const local = remote ? { units: {} } : loadProgress(student.id);
    const identityIds = cloudProfileIds(student, cloud);
    const cloudSnapshots = [...identityIds].map((id) => cloudProgress?.[id])
      .filter((p): p is ProgressState => Boolean(p));
    const mergedCloud = cloudSnapshots.reduce<ProgressState | null>(
      (merged, snapshot) => merged ? mergeProgressEvidence(merged, snapshot) : snapshot,
      null
    );
    // bestProgress also includes every identity-matched cloud profile. This is
    // important for learners whose evidence is split across a seeded profile
    // id and a later sign-in profile id.
    const identityProgress = cloud ? bestProgress(student, cloud) : null;
    const baseline = identityProgress
      ? mergeProgressEvidence(local, identityProgress)
      : mergedCloud
        ? mergeProgressEvidence(local, mergedCloud)
        : local;
    // Never leave a remote learner's record behind a blocking spinner. The
    // direct query below can enrich this baseline when the directory snapshot
    // has not arrived yet or when a profile was linked to a stale owner copy.
    setProgress(baseline);
    if (!owner) {
      return;
    }
    let alive = true;
    void fetchCloudProgress(owner, cloudProfileId ?? student.id, student.id, [...identityIds], true).then((p) => {
      if (!alive) return;
      // Always enrich the bulk snapshot. Previously this query was skipped as
      // soon as any cloud row existed, leaving newer/duplicate evidence out.
      if (p) setProgress((current) => mergeProgressEvidence(current, p));
    }).catch(error => {
      if (alive) setProgressError(error instanceof Error ? error.message : "Saved learner progress could not be loaded.");
    }).finally(() => { if (alive) setProgressLoading(false); });
    return () => {
      alive = false;
    };
  }, [student, remote, owner, cloudProfileId, cloudProgress, cloud, lessonRefresh, course.id, canViewRecord]);

  const knownUnits = canViewRecord ? course.modules.flatMap(module => module.units) : [];
  const unitIds = new Set(knownUnits.map(unit => unit.us));
  const units = [...unitIds].map(id => ({ unit: knownUnits.find(unit => unit.us === id) ?? { us: id, title: "Saved learner work" }, content: getContent(id) }));
  const visibleProgress = { ...progress, units: Object.fromEntries(Object.entries(progress.units).filter(([id]) => unitIds.has(id))) };
  const visibleLessons = Object.fromEntries(Object.entries(lessonQuizzes).filter(([id]) => unitIds.has(id)));


  /** Export every exercise/assignment the learner has worked on — their typed
   *  answers with marks — as a single printable HTML file. */
  function downloadAssignments(prog: ProgressState) {
    const unitBlocks = assignmentUnitBlocks({ ...prog, units: visibleProgress.units }, visibleLessons);
    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>Completed assignments — ${escHtml(student.name)}</title>
<style>${ASSIGNMENT_DOC_CSS}</style></head><body>
<h1>Completed assignments — ${escHtml(student.name)}</h1>
<p class="sub">${escHtml(course.label)} · exported ${escHtml(exportTimestamp())} by the super user</p>
${unitBlocks.length ? unitBlocks.join("") : "<p><em>No saved assignment, workbook or quiz evidence was found in the available records.</em></p>"}
</body></html>`;
    downloadHtmlFile(`Assignments — ${student.name}.html`, html);
  }

  const hasWork = hasSavedAcademicWork(visibleProgress, visibleLessons);

  const heading = (
    <h2 className="section-title">
      <span className="ico">
        <Icon name="chart" size={20} />
      </span>
      Academic record — quizzes, exercises &amp; scores
      {canDownload && progress && (
        <button
          className="btn ghost profile-edit"
          onClick={() => downloadAssignments(progress)}
          disabled={!hasWork || lessonLoading || progressLoading || !!lessonError || !!progressError}
          data-app-tooltip={
            hasWork
              ? "Download saved workbook answers, exercise marks and quiz evidence"
              : "No saved academic work is available"
          }
        >
          <Icon name="download" size={15} />
          {lessonLoading || progressLoading ? "Loading saved work..." : "Download saved assignments and quizzes"}
        </button>
      )}
    </h2>
  );

  const workbookAnswerCount = Object.values(visibleProgress.units).reduce((sum, unit) => sum + savedWorkbookAnswers(unit).length, 0);
  const lessonAnswerCount = Object.values(visibleLessons).reduce((sum, states) => sum + savedLessonAnswers(states).length, 0);
  const completedLessonQuizzes = Object.values(visibleLessons).flatMap(states => savedLessonQuizResults(states)).filter(result => result.completed).length;
  const recordedQuizResults = Object.values(visibleProgress.units).flatMap(unit => [...(unit.quiz ? [unit.quiz] : []), ...Object.values(unit.quizzes ?? {})]);
  const questionsBest = recordedQuizResults.reduce((sum, result) => sum + result.best, 0);
  const questionsTotal = recordedQuizResults.reduce((sum, result) => sum + result.total, 0);

  if (!canViewRecord) return <><h2 className="section-title">Academic record</h2><p role="status">{enrolled ? 'Academic records are not available for this qualification.' : 'This learner is not enrolled in the selected qualification.'}</p></>;

  return (
    <>
      {heading}
      <p className="mini-note">Qualification: {course.label}</p>
      {progressError && <p role="alert">{progressError} <button className="btn ghost sm" onClick={() => setLessonRefresh(value => value + 1)}>Retry</button></p>}
      {lessonError && <p role="alert">{lessonError} <button className="btn ghost sm" onClick={() => setLessonRefresh(value => value + 1)}>Retry</button></p>}
      <div className="card attempts-card">
        <div className="task-label" style={{ marginTop: 0 }}>Saved academic work</div>
        <div className="attempt-row"><span>{workbookAnswerCount} workbook answers</span><span>{lessonError ? "Lesson-quiz records unavailable" : lessonLoading ? "Loading lesson quizzes..." : `${lessonAnswerCount} lesson-quiz answers`}</span></div>
        {!lessonLoading && !lessonError && <p className="chip done">{completedLessonQuizzes} lesson quizzes completed</p>}
        {recordedQuizResults.length > 0 && <div className="attempt-row"><span>{recordedQuizResults.length} recorded knowledge/video quiz results</span><span>{questionsBest}/{questionsTotal} questions correct in recorded best attempts</span></div>}
      </div>

      {units.map(({ unit, content }) => {
        const prog = progress.units[unit.us];
        const named = content?.quizzes ?? [];
        const quizRows = named.length
          ? named.map((qz) => ({
              key: qz.id,
              label: qz.title,
              totalQuestions: qz.questions.length,
              result: prog?.quizzes?.[qz.id],
            }))
          : content?.quiz.length
            ? [
                {
                  key: "quiz",
                  label: "Knowledge check",
                  totalQuestions: content.quiz.length,
                  result: prog?.quiz,
                },
              ]
            : [];
        if (prog?.quiz && !quizRows.some(row => row.key === "quiz")) {
          quizRows.push({ key: "quiz", label: "Saved knowledge check", totalQuestions: prog.quiz.total, result: prog.quiz });
        }
        for (const [id, result] of Object.entries(prog?.quizzes ?? {})) {
          if (!quizRows.some(row => row.key === id)) quizRows.push({ key: id, label: id.startsWith("video:") ? "Video quiz" : "Saved unit quiz", totalQuestions: result.total, result });
        }
        const exercises = (content?.exercises ?? []).filter((e) => e.checks);
        const savedWorkbook = savedWorkbookAnswers(prog, content?.workbook ?? WORKBOOK_SPECS[unit.us]);
        const savedLessons = savedLessonAnswers(lessonQuizzes[unit.us]);
        const lessonResults = savedLessonQuizResults(lessonQuizzes[unit.us], (content?.lesson ?? []).map(section => ({ heading: section.heading, questions: section.slideQuiz ?? [] })));
        const reviewedAnswers = new Map(lessonResults.flatMap(result => result.answers).map(answer => [answer.key, answer]));
        const savedLessonGroups = new Map<string, SavedLessonAnswer[]>();
        for (const answer of savedLessons) {
          const group = savedLessonGroups.get(answer.heading) ?? [];
          group.push(reviewedAnswers.get(answer.key) ?? answer);
          savedLessonGroups.set(answer.heading, group);
        }
        const workbookAnswers = canDownload && unit.us === "114074"
          ? WORKBOOK_114074.outcomes.map((outcome) => {
              const task = outcome.questions[0];
              const answer = String(prog?.logbook?.[`built-workbook.${outcome.id}.${task.id}`] ?? "").trim();
              const memoTask = workbook114074Memo.items.find((item) => item.id === outcome.id)?.tasks?.find((item) => item.id === task.id || item.task === task.task);
              const modelAnswer = memoTask?.modelAnswer?.trim() ?? "";
              let mark: { awarded: number; maxMarks: number; feedback: string } | null = null;
              try { mark = JSON.parse(String(prog?.logbook?.[`built-workbook.mark.${outcome.id}`] ?? "")); } catch { /* Not marked yet. */ }
              return { outcome, task, answer, modelAnswer, mark };
            }).filter((row) => row.answer || row.mark)
          : [];
        // Logbook project upload (stored as a JSON PoeDoc under project.upload)
        let logbookDoc: PoeDoc | null = null;
        {
          const raw = prog?.logbook?.["project.upload"];
          if (typeof raw === "string" && raw) {
            try {
              const parsed = JSON.parse(raw) as PoeDoc;
              if (parsed && parsed.name) logbookDoc = parsed;
            } catch {
              /* older/corrupt value — ignore */
            }
          }
        }
        return (
          <div className="card attempts-card" key={unit.us}>
            <div className="task-label" style={{ marginTop: 0 }}>
              {usLabel(unit.us)} — {unit.title}
            </div>
            {(savedWorkbook.length > 0 || savedLessons.length > 0) && <p className="mini-note">
              Recorded work: {savedWorkbook.length} workbook answers. {lessonLoading ? "Loading saved lesson-quiz answers…" : lessonError ? "Lesson-quiz records unavailable; retry above." : `${lessonResults.filter(result => result.completed).length} lesson quizzes completed · ${savedLessons.length} saved lesson-quiz answers.`}
              {" "}Expand the saved records below to review the learner’s answers.
            </p>}
            {lessonResults.map(result => <details className="exercise-answers" key={`lesson.${result.key}`}>
              <summary className="attempt-row acad">
                <Icon name={result.completed ? "checkCircle" : "clipboard"} size={17} color={result.completed ? "var(--green)" : "var(--ink-3)"} />
                <span className="sc">Lesson quiz — {result.title.replace(/^(?:lesson quiz\s*[—–-]\s*)+/i, "")}</span>
                <span className="cell"><span className={`chip ${result.completed ? "done" : "progress"}`}>
                  {result.completed ? "Completed" : "In progress"} — score not recorded
                </span></span>
                <span className="cell">{result.attempts ? <span className="chip progress">{result.attempts} attempt{result.attempts === 1 ? "" : "s"}</span> : null}</span>
                <span className="dt">{result.total} questions</span>
              </summary>
              <LessonQuizReview answers={result.answers} />
            </details>)}
            {quizRows.map((row) => {
              const r = row.result;
              const pct = r ? Math.round((r.best / r.total) * 100) : null;
              const latest = r?.history?.[0]?.date;
              // Look up the quiz's question set so we can render it below.
              const quiz =
                row.key === "quiz"
                  ? content?.quiz
                  : content?.quizzes?.find((q) => q.id === row.key)?.questions;
              return (
                <details className="exercise-answers" key={row.key}>
                  <summary className="attempt-row acad">
                    <Icon
                      name={pct !== null && pct >= 80 ? "checkCircle" : "clipboard"}
                      size={17}
                      color={pct !== null && pct >= 80 ? "var(--green)" : "var(--ink-3)"}
                    />
                    <span className="sc">{row.label}</span>
                    <span className="cell">
                      {r ? (
                        <span className={`chip ${pct !== null && pct >= 80 ? "done" : "none"}`}>
                          Completed · {r.best}/{r.total} · {pct}%
                        </span>
                      ) : (
                        <span className="chip none">{quizEvidenceLabel(r, prog?.logbook?.[`quiz.${row.key}.picks`], progressLoading || lessonLoading)}</span>
                      )}
                    </span>
                    <span className="cell">
                      {r ? (
                        <span className="chip progress">
                          {r.attempts} attempt{r.attempts === 1 ? "" : "s"}
                        </span>
                      ) : null}
                    </span>
                    <span className="dt">{latest ? fmtDateTime(latest) : `${row.totalQuestions} questions`}</span>
                  </summary>
                  <QuizAnswers
                    questions={quiz ?? []}
                    result={r}
                    picks={prog?.logbook?.[`quiz.${row.key}.picks`]}
                  />
                </details>
              );
            })}
            {exercises.map((ex) => {
              const r = prog?.exercises?.[ex.id];
              const pct = r ? Math.round((r.best / r.total) * 100) : null;
              const lb = prog?.logbook ?? {};
              const typedAny = ex.checks?.some((_, i) => String(lb[`exq.${ex.id}.${i}`] ?? "").trim());
              return (
                <details key={ex.id} className="exercise-answers">
                  <summary className="attempt-row acad">
                    <Icon
                      name={pct !== null && pct >= 80 ? "checkCircle" : "design"}
                      size={17}
                      color={pct !== null && pct >= 80 ? "var(--green)" : "var(--ink-3)"}
                    />
                    <span className="sc">Exercise — {ex.title}</span>
                    <span className="cell">
                      {r ? (
                        <span className={`chip ${pct !== null && pct >= 80 ? "done" : "none"}`}>
                          {r.best}/{r.total} marks · {pct}%
                        </span>
                      ) : (
                        <span className="chip none">{progressLoading ? "Checking saved records…" : typedAny ? "Answer saved · unmarked" : "No saved result linked to this exercise"}</span>
                      )}
                    </span>
                    <span className="cell">
                      {r ? (
                        <span className="chip progress">
                          {r.attempts} attempt{r.attempts === 1 ? "" : "s"}
                        </span>
                      ) : null}
                    </span>
                    <span className="dt">
                      {r ? `last score ${r.last}/${r.total}` : typedAny ? "draft in logbook" : ""}
                    </span>
                  </summary>
                  <ExerciseAnswers exercise={ex} logbook={lb} />
                </details>
              );
            })}
            {savedWorkbook.length > 0 && <details className="exercise-answers">
              <summary className="attempt-row acad saved-answer-summary"><Icon name="book" size={17} /><span className="sc">Saved assessment instrument</span><span className="chip done">{savedWorkbook.length} answers</span></summary>
              {savedWorkbook.map(row => <section className="workbook-learner-answer" key={row.key}>
                <strong>{row.question}</strong><div className="workbook-learner-answer-text">{row.answer}</div>
                {row.mark ? <p>Saved mark: {row.mark.awarded}/{row.mark.maxMarks} ? {row.mark.feedback}</p> : <p>No mark recorded.</p>}
              </section>)}
            </details>}
            {savedLessons.length > 0 && <details className="exercise-answers">
              <summary className="attempt-row acad saved-answer-summary"><Icon name="clipboard" size={17} /><span className="sc">Saved lesson quizzes</span><span className="chip done">{savedLessons.length} answers</span></summary>
              {[...savedLessonGroups].map(([heading, answers]) => <details className="exercise-answers" key={heading}>
                <summary className="attempt-row"><span>{heading}</span><span className="mini-note">{answers.length} saved answers</span></summary>
                <LessonQuizReview answers={answers} />
              </details>)}
            </details>}
            {logbookDoc && (
              <div className="attempt-row acad">
                <Icon name="folder" size={17} color="var(--green)" />
                <span className="sc">Logbook project — uploaded report</span>
                <span className="cell">
                  <button
                    type="button"
                    className="linklike"
                    onClick={() => void downloadDoc(logbookDoc!)}
                    data-app-tooltip="Download this learner's uploaded logbook report"
                  >
                    <Icon name="download" size={13} /> {logbookDoc.name}
                  </button>
                </span>
                <span className="cell">
                  <span className="chip done">submitted</span>
                </span>
                <span className="dt">{logbookDoc.uploadedAt ? fmtDateTime(logbookDoc.uploadedAt) : ""}</span>
              </div>
            )}
            {workbookAnswers.length > 0 && <details className="exercise-answers">
              <summary className="attempt-row acad"><Icon name="book" size={17} /><span className="sc">Assessment Instrument answers and model answers</span><span className="cell"><span className="chip done">{workbookAnswers.length} activities</span></span></summary>
              <div className="workbook-learner-answer-list">{workbookAnswers.map(({ outcome, task, answer, modelAnswer, mark }) => <section className="workbook-learner-answer" key={outcome.id}>
                <strong>Activity {task.task}: {task.text}</strong>
                <div className="workbook-learner-answer-caption">Learner answer</div>
                <div className="workbook-learner-answer-text">{answer || "No answer saved."}</div>
                <div className="workbook-learner-answer-caption">Model answer</div>
                <div className="workbook-learner-answer-text">{modelAnswer || "No model answer is available in the current marking memo."}</div>
                {mark && <p>AI mark: {mark.awarded}/{mark.maxMarks} — {mark.feedback}</p>}
              </section>)}</div>
            </details>}
            {quizRows.length === 0 && exercises.length === 0 && !logbookDoc && workbookAnswers.length === 0 && savedWorkbook.length === 0 && savedLessons.length === 0 && (
              <p className="muted" style={{ margin: 0 }}>
                {progressLoading || lessonLoading ? "Loading saved work…" : progressError || lessonError ? "Some saved records could not be loaded. Retry above." : "No saved learner submissions were found for this unit."}
              </p>
            )}
          </div>
        );
      })}
    </>
  );
}

/** Inline view of a quiz's questions with the correct answer(s), the
 *  learner's picks (when available), and attempt history. Persisted picks
 *  come from `progress.units[us].logbook['quiz.<id>.picks']` — for older
 *  attempts made before we saved picks, only questions + correct answers
 *  are shown. */
function LessonQuizReview({ answers }: { answers: SavedLessonAnswer[] }) {
  return answers.every(answer => answer.options?.length) ? <QuizAnswers
    questions={answers.map(answer => ({ q: answer.question, options: answer.options!, answer: answer.options!.indexOf(answer.correctAnswer ?? ""), explain: answer.explanation ?? "" }))}
    picks={JSON.stringify(Object.fromEntries(answers.map((answer, index) => [index, { kind: "choice", picks: [answer.options!.indexOf(answer.answer)] }])))}
  /> : <div className="exercise-answer-list">
    <p className="mini-note" role="status"><strong>Answer text unavailable.</strong> This record retains {answers.length} saved selections, but the original questions and choices must be recovered before the answers can be reviewed. The completion record is preserved.</p>
  </div>;
}

function QuizAnswers({
  questions,
  result,
  picks,
}: {
  questions: import("../types").QuizQuestion[];
  result?: { best: number; total: number; attempts?: number; history?: { score: number; total: number; date: string }[] };
  picks?: unknown;
}) {
  let parsedPicks: Record<number, { kind: string; picks?: number[]; disp?: number[] }> | null = null;
  if (typeof picks === "string") {
    try {
      const raw = JSON.parse(picks);
      if (raw && typeof raw === "object") {
        parsedPicks = raw as Record<number, { kind: string; picks?: number[]; disp?: number[] }>;
      }
    } catch {
      parsedPicks = null;
    }
  }
  if (questions.length === 0) {
    return (
      <p className="muted" style={{ margin: "6px 0 0 32px", fontSize: 12.5 }}>
        Quiz questions are not available.
      </p>
    );
  }
  return (
    <div className="exercise-answer-list">
      <p className="mini-note" style={{ margin: 0 }}>
        {parsedPicks ? "Saved learner selections are labelled below. Where available, green ticks indicate the saved answer key." :
          result ? "A score is saved, but learner selections are unavailable. The questions and green ticks below are the current answer key." :
            "Reference questions and answer key only. No learner submission is linked to these questions; green ticks are not evidence of the learner’s answers."}
      </p>
      {result?.history && result.history.length > 0 && (
        <div className="quiz-history">
          <span className="mini-note">Attempt history: </span>
          {result.history.map((h, i) => (
            <span className="chip progress" key={i} style={{ marginRight: 6 }}>
              {new Date(h.date).toLocaleDateString()} · {h.score}/{h.total}
            </span>
          ))}
        </div>
      )}
      {questions.map((q, qi) => {
        const correct = q.answers ?? [q.answer];
        const hasAnswerKey = correct.some(index => index >= 0 && index < q.options.length);
        const pick = parsedPicks ? parsedPicks[qi] : undefined;
        const chosen: number[] =
          pick && pick.kind === "choice" && Array.isArray(pick.picks) ? pick.picks : [];
        // replay the exact on-screen order when the attempt captured it
        const disp =
          pick && Array.isArray(pick.disp) && pick.disp.length === q.options.length
            ? pick.disp
            : q.options.map((_, i) => i);
        return (
          <div className="exercise-answer" key={qi}>
            <div className="exercise-answer-head">
              <span className="mini-note">Question {qi + 1}</span>
            </div>
            <div className="exercise-answer-q">{q.q}</div>
            {q.kind === "choice" || !q.kind ? (
              <div className="quiz-options">
                {disp.map((oi, pos) => {
                  const opt = q.options[oi];
                  const isCorrect = correct.includes(oi);
                  const isPicked = chosen.includes(oi);
                  let cls = "quiz-option";
                  if (isCorrect) cls += " correct";
                  if (isPicked && !isCorrect && hasAnswerKey) cls += " wrong-pick";
                  if (isPicked && isCorrect) cls += " right-pick";
                  return (
                    <div className={cls} key={oi}>
                      <span className="quiz-mark">
                        {isCorrect ? "✓" : isPicked && hasAnswerKey ? "✗" : ""}
                      </span>
                      {String.fromCharCode(65 + pos)}. {opt}
                      {isPicked && (
                        <span className="mini-note" style={{ marginLeft: 6 }}>
                          (learner's pick)
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mini-note" style={{ marginTop: 4 }}>
                {q.kind === "order" ? "Ordering question" : "Matching question"} — see quiz for
                full detail.
              </p>
            )}
            {q.explain && (
              <p className="mini-note" style={{ marginTop: 6 }}>
                {q.explain}
              </p>
            )}
          </div>
        );
      })}
      {!parsedPicks && result && (
        <p className="mini-note" style={{ marginLeft: 12 }}>
          Only the overall score is available for this attempt — the learner's individual picks
          were not recorded on that attempt.
        </p>
      )}
    </div>
  );
}

/** Inline view of a learner's typed answers to an exercise's questions,
 *  with the marker's verdict pulled straight from their logbook. Used inside
 *  the AcademicRecord expandable row so staff can drill into any exercise
 *  without leaving the profile page. */
function ExerciseAnswers({
  exercise,
  logbook,
}: {
  exercise: { id: string; title: string; steps: string[]; checks?: unknown[] };
  logbook: Record<string, unknown>;
}) {
  const rows = (exercise.checks ?? []).map((_, i) => {
    const key = `exq.${exercise.id}.${i}`;
    const text = String(logbook[key] ?? "").trim();
    const ok = logbook[`${key}.ok`] === true;
    return { i, step: exercise.steps[i] ?? "", text, ok };
  });
  const anyTyped = rows.some((r) => r.text);
  if (!anyTyped) {
    return (
      <p className="muted" style={{ margin: "6px 0 0 32px", fontSize: 12.5 }}>
        No answers typed yet.
      </p>
    );
  }
  return (
    <div className="exercise-answer-list">
      {rows.map((r) => (
        <div className="exercise-answer" key={r.i}>
          <div className="exercise-answer-head">
            <span className={`chip ${r.ok ? "done" : "none"}`}>
              {r.ok ? "✓ correct" : r.text ? "not yet" : "no answer"}
            </span>
            <span className="mini-note">Question {r.i + 1}</span>
          </div>
          <div className="exercise-answer-q">{r.step}</div>
          {r.text ? (
            <div className={`exercise-answer-body${r.ok ? " ok" : ""}`}>{r.text}</div>
          ) : (
            <div className="mini-note" style={{ marginTop: 4 }}>
              No answer typed
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function StudentEnrolmentEditor({
  student,
  onSave,
  onCancel,
}: {
  student: Profile;
  onSave: (patch: Partial<Profile>) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<EnrolmentInfo>(() => enrolmentDraftFor(student));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const phone = usePhoneView();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setSaveError("");
    const nextEnrol = { ...draft, signedDate: new Date().toISOString() };
    const derived = [nextEnrol.firstNames?.trim(), nextEnrol.surname?.trim()]
      .filter(Boolean)
      .join(" ");
    const patch: Partial<Profile> = { enrolment: nextEnrol };
    if (derived && derived !== student.name) patch.name = derived;
    try {
      if (await onSave(patch)) onCancel();
      else setSaveError("Could not save profile details. Please retry.");
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not save profile details.");
    } finally { setSaving(false); }
  }

  const actions = (
    <div className="profile-edit-actions">
      <button className="btn profile-save-action" type="submit" form="student-enrol-edit" disabled={saving} aria-busy={saving}>
        <BusyLabel busy={saving} label="Save" />
      </button>
      <button className="btn ghost" type="button" disabled={saving} onClick={onCancel}>Cancel</button>
    </div>
  );
  return (<>
    <form id="student-enrol-edit" className="card profile-enrol-card" onSubmit={save}>
      <EnrolmentForm value={draft} onChange={setDraft} required={student.role === "Learner"} />
      {phone && actions}
      {phone && saveError && <p role="alert">{saveError}</p>}
    </form>
      <EditingTools
        active
        title={student.role === "Learner" ? "Student enrolment" : `${student.role} profile details`}
      >
        {actions}
        {saveError && <p role="alert">{saveError}</p>}
      </EditingTools>
    </>
  );
}

function CohortEditor({
  value,
  onSave,
}: {
  value: string;
  onSave: (cohortId?: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(value);

  return (
    <div className="card user-cohort-editor" style={{ marginTop: 14, padding: 16 }}>
      <label className="field" style={{ margin: 0 }}>
        <span>Chat cohort / intake</span>
        <input value={draft} placeholder="e.g. 2026-january" onChange={event => setDraft(event.target.value)} />
      </label>
      <button className="btn ghost sm" style={{ marginTop: 10 }} onClick={() => void onSave(draft.trim() || undefined)}>Save cohort</button>
      <p className="mini-note" style={{ margin: "8px 0 0" }}>Learners with the same course and cohort can see one another’s chat. Leave blank to use the default cohort.</p>
    </div>
  );
}

function StudentDetail({
  student,
  viewer,
  navigate,
  onChanged,
  remote,
  owner,
  passwordSet,
  cloudProfileId,
  cloudDocs,
  cloudProgress,
  cloud,
}: {
  student: Profile;
  viewer: Profile;
  navigate: (r: Route) => void;
  onChanged: () => void;
  /** profile belongs to another sign-in account — edits are written to their cloud rows */
  remote?: boolean;
  owner?: string;
  passwordSet?: boolean;
  /** identity-matched profile id in the owner's cloud account (may differ from student.id) */
  cloudProfileId?: string;
  cloudDocs?: Record<string, PoeDoc>;
  cloudProgress?: Record<string, ProgressState>;
  cloud?: CloudLearnerData | null;
}) {
  const isSuper = isAdminRole(viewer.role);
  const staffViewer = isStaff(viewer.role);
  const assignments = useAssignments();
  const cohortRoles = staffRolesForCohort(viewer, student.cohortId, assignments, [...loadProfiles(), ...(cloud?.profiles ?? [])]);
  const canRecordOutcomes = !isCompanyAdministrator(viewer) &&
    (isSuper || cohortRoles.has("Assessor") || cohortRoles.has("Moderator"));
  const [sharedSettings] = useSharedSettings();
  const { docs: localDocs } = usePoe(student.id);
  // For remote profiles cloudDocs is authoritative; for locally-seeded copies
  // that also have an owning cloud account we fall back to cloud when local
  // is empty, so uploaded documents show up in the profile view.
  const hasLocalDocs = Object.keys(localDocs).length > 0;
  const docs = remote
    ? (cloudDocs ?? {})
    : hasLocalDocs
      ? localDocs
      : (cloudDocs ?? localDocs);
  const canManage = isSuper;
  const [detailTab, setDetailTab] = useState("enrolment");
  const detailTabs = [
    { id: "enrolment", label: student.role === "Learner" ? "Enrolment" : "Profile details" },
    ...(staffViewer && !isCompanyAdministrator(viewer) && student.role === "Learner" ? [{ id: "academic", label: "Academic record" }] : []),
    ...(student.role === "Learner" && canRecordOutcomes ? [{ id: "outcomes", label: "Assessment outcomes" }] : []),
    ...(staffViewer && student.role === "Learner" ? [{ id: "documents", label: "Documents" }] : []),
    ...(canManage ? [{ id: "account", label: "Account settings" }] : []),
  ];
  const activeDetailTab = detailTabs.some(t => t.id === detailTab) ? detailTab : "enrolment";
  const [editingEnrol, setEditingEnrol] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmLocal, setConfirmLocal] = useState(false);
  const [alertMsg, setAlertMsg] = useState("");
  const [zipping, setZipping] = useState(false);
  const uploaded = POE_SECTIONS.flatMap((sec) =>
    sec.items.flatMap((item) =>
      Object.entries(docs)
        .filter(([k]) => k === item.id || k.startsWith(`${item.id}__`))
        .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
        .map(([key, doc]) => ({ sec, item, key, doc }))
    )
  );

  /** Bundle every uploaded POE document into a learner folder, then by section. */
  async function downloadPortfolio() {
    setZipping(true);
    try {
      const zip = new JSZip();
      const clean = (s: string) => s.replace(/[\\/:*?"<>|]/g, "-").trim();
      const learnerFolder = clean(student.name) || "Learner";
      const perItem = new Map<string, number>();
      let added = 0;
      for (const { sec, item, doc } of uploaded) {
        const blob = await getFileBlob(doc);
        if (!blob) continue;
        const n = (perItem.get(item.id) ?? 0) + 1;
        perItem.set(item.id, n);
        const suffix = n > 1 ? ` (${n})` : "";
        zip.file(
          `${learnerFolder}/${clean(sec.heading)}/${clean(item.label).slice(0, 80)}${suffix} — ${clean(doc.name)}`,
          blob
        );
        added++;
      }
      if (!added) {
        setAlertMsg("None of the documents could be fetched — check your connection and try again.");
        return;
      }
      const blob = await zip.generateAsync({ type: "blob" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `POE — ${student.name}.zip`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch {
      setAlertMsg("The portfolio could not be downloaded — check your connection and try again.");
    } finally {
      setZipping(false);
    }
  }

  /** Routes profile changes to the local store, or to the owning account's cloud rows. */
  async function updateLogin(change: { email?: string; password?: string }): Promise<boolean> {
    try {
      if (!supabase || !owner) throw new Error("This profile has no saved cloud account link. Refresh the user list and try again.");
      const { data, error } = await supabase.auth.getSession();
      if (error || !data.session) throw new Error("Sign in again before changing login details.");
      const response = await fetch("/api/update-user-login", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ owner, profileId: cloudProfileId ?? student.id, ...change }),
      });
      const result = await response.json().catch(() => ({ error: "Login management is unavailable on this server." }));
      if (!response.ok || result.ok !== true) throw new Error(result.error || "The login details could not be updated.");
      const patch: Partial<Profile> = change.email
        ? { enrolment: { ...student.enrolment, email: change.email.trim().toLowerCase() } as EnrolmentInfo }
        : { passwordHash: await hashPassword(change.password!) };
      const saveError = await updateCloudProfile(owner, cloudProfileId ?? student.id, patch);
      if (saveError) throw new Error("The login was updated, but its profile copy could not be saved. " + saveError);
      if (!remote) updateProfile(student.id, patch);
      logAudit(viewer, change.password ? "account.password" : "enrolment.saved", change.password ? "Updated login password" : "Updated login email", { id: student.id, name: student.name });
      onChanged();
      return true;
    } catch (error) {
      setAlertMsg(error instanceof Error ? error.message : "Could not update login details.");
      return false;
    }
  }

  async function patchStudent(patch: Partial<Profile>): Promise<boolean> {
    // A seeded local profile may also belong to another person's cloud
    // account. Save to that owning account as well as the local copy so an
    // administrator's edits appear when that person opens their own profile.
    if (owner) {
      const err = await updateCloudProfile(owner, cloudProfileId ?? student.id, patch);
      if (err) {
        setAlertMsg(err);
        return false;
      }
    } else if (remote) {
      setAlertMsg("This profile has no linked cloud account, so the changes could not be saved.");
      return false;
    }
    if (!remote) {
      const updated = updateProfile(student.id, patch);
      if (!updated) {
        setAlertMsg("The local profile could not be found. Refresh the user list and try again.");
        return false;
      }
      if (!owner && !isCompanyAdministrator(viewer) && (patch.role !== undefined || patch.staffRoles !== undefined)) {
        try { await saveLocalAdministratorAccess(student.id); }
        catch (cause) {
          setAlertMsg(cause instanceof Error ? cause.message : 'Administrator access could not be saved.');
          return false;
        }
      }
    }
    // audit trail for account administration
    const target = { id: student.id, name: student.name };
    if (patch.role && patch.role !== student.role) {
      logAudit(viewer, "account.role", `Changed role from ${student.role} to ${patch.role}`, target);
    }
    if (patch.adminProfile !== undefined && (patch.adminProfile ?? null) !== (student.adminProfile ?? null)) {
      logAudit(viewer, 'account.role', patch.adminProfile === 'delivery' ? 'Assigned Delivery Admin profile (managers, owners and finance)' : 'Removed Delivery Admin profile', target);
    }
    if (patch.staffRoles && JSON.stringify(patch.staffRoles) !== JSON.stringify(student.staffRoles)) {
      logAudit(viewer, "account.role", patch.staffRoles.length ? `Enabled staff roles: ${patch.staffRoles.join(", ")}` : 'Disabled all delivery duties (administration only)', target);
    }
    if ("passwordHash" in patch) {
      logAudit(
        viewer,
        "account.password",
        patch.passwordHash ? "Set a new password" : "Removed the password",
        target
      );
    }
    if (patch.enrolment) {
      logAudit(viewer, "enrolment.saved", "Updated biographical enrolment information", target);
    }
    onChanged();
    return true;
  }

  /** Local-only removal: deletes this device's copy of the profile and its
   *  data. Never touches the person's own cloud account rows, so their real
   *  profile stays intact. */
  async function removeLocalCopy() {
    setConfirmLocal(false);
    // 1. wipe local storage first
    deleteProfile(student.id);
    // 2. purge directly from *this* account's cloud snapshot — bypasses the
    //    600ms debounce so the removal cannot lose a race against navigation.
    const err = await purgeOwnProfileCopy(student.id);
    if (err) {
      setAlertMsg(
        `Removed from this device, but the cloud sync failed: ${err} — the profile may reappear on the next sign-in.`
      );
      return;
    }
    logAudit(viewer, "account.delete", "Removed the local copy of this profile from this device", {
      id: student.id,
      name: student.name,
    });
    navigate({ page: "students" });
    onChanged();
  }

  async function removeUser() {
    setConfirmDelete(false);
    try {
      let deletedIds = new Set([student.id]);
      let deletedUserId: string | undefined;
      let warning: string | undefined;
      if (supabase) {
        const { data, error } = await supabase.auth.getSession();
        if (error || !data.session) throw new Error("Sign in again before deleting a user.");
        const link = resolveCloudLink(student, cloud);
        const response = await fetch("/api/delete-user", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
          body: JSON.stringify({ owner: owner ?? link?.owner ?? data.session.user.id, profileId: cloudProfileId ?? link?.cloudId ?? student.id }),
        });
        const result = await response.json().catch(() => ({ error: "User deletion is unavailable on this server." }));
        if (!response.ok || result.ok !== true) throw new Error(result.error || "The Supabase account could not be deleted.");
        deletedIds = new Set([student.id, ...(result.deletedProfileIds ?? [])]);
        rememberDeletedProfiles([...deletedIds]);
        deletedUserId = result.deletedUserId;
        warning = result.warning;
      }
      for (const p of loadProfiles()) {
        if (deletedIds.has(p.id) || (deletedUserId && p.cloudUserId === deletedUserId)) deleteProfile(p.id);
      }
      logAudit(viewer, "account.delete", supabase ? "Deleted Supabase login, private files and saved profile copies" : "Deleted local user", { id: student.id, name: student.name });
      if (warning) {
        setAlertMsg(warning);
        onChanged();
        return;
      }
      navigate({ page: "students" });
      onChanged();
    } catch (error) {
      setAlertMsg(error instanceof Error ? error.message : "The user could not be deleted. Please retry.");
    }
  }

  return (
    <div className="user-detail-settings">
      <button className="btn ghost" onClick={() => navigate({ page: "students" })}>
        <Icon name="arrowLeft" size={15} />
        {isSuper ? "All users" : "All students"}
      </button>

      <h1 className="page-title" style={{ marginTop: 14 }}>
        {student.name}
      </h1>
      <p className="page-sub">
        {student.role} profile · System Support NQF Level 5 Learnership
      </p>

      <ProfileHead key={student.id} profile={student} hasOwnCloudAccount={!!owner || remote} passwordSet={passwordSet}
        onAvatarChange={viewer.role === "Super User" ? async avatar => {
          if (!await patchStudent({ avatar })) throw new Error("The profile picture could not be saved. Please retry.");
        } : undefined} />

      {staffViewer && student.role === "Learner" && (
        <div className="contact-row">
          <button
            className="btn ghost sm"
            data-app-tooltip="Printable onboarding pack — welcome letter, calendar, document checklist, POE guide"
            onClick={() => {
              openOnboardingPack(student, {
                supportEmail: sharedSettings.supportEmail,
                teamsUrl: sharedSettings.teamsUrl,
              });
            }}
          >
            <Icon name="document" size={15} /> Onboarding pack
          </button>
          {student.enrolment?.email && (
            <>
              <a
                className="btn ghost sm"
                href={mailtoLink(
                  student.enrolment.email,
                  `${COURSE_META.title} — message from ${viewer.name}`
                )}
                data-app-tooltip={`Email ${student.enrolment.email} with your default mail app`}
              >
                <Icon name="document" size={15} /> Email
              </a>
              <a
                className="btn ghost sm"
                href={outlookComposeLink(
                  student.enrolment.email,
                  `${COURSE_META.title} — message from ${viewer.name}`
                )}
                target="_blank"
                rel="noreferrer"
                data-app-tooltip={`Email ${student.enrolment.email} via Outlook on the web (needs a signed-in Microsoft 365 account with a mailbox)`}
              >
                <Icon name="globe" size={15} /> Email (Outlook web)
              </a>
              <a
                className="btn ghost sm"
                href={teamsChatLink(student.enrolment.email)}
                target="_blank"
                rel="noreferrer"
                data-app-tooltip="Open a Microsoft Teams chat"
              >
                <Icon name="chat" size={15} /> Teams chat
              </a>
            </>
          )}
        </div>
      )}

      {remote && staffViewer && (
        <div className="callout">
          <span className="ico">
            <Icon name="info" size={19} />
          </span>
          <span>
            This user signs in with their own account — changes you save here are written to their
            cloud storage and reach them the next time the app loads on their device.
          </span>
        </div>
      )}

      <div className="tabs student-detail-tabs" role="tablist" aria-label={`${student.role} profile sections`}>
        {detailTabs.map((tab, index) => (
          <button key={tab.id} id={`student-detail-tab-${tab.id}`}
            className={`tab${activeDetailTab === tab.id ? " active" : ""}`}
            role="tab" aria-selected={activeDetailTab === tab.id}
            aria-controls={`student-detail-panel-${tab.id}`}
            tabIndex={activeDetailTab === tab.id ? 0 : -1}
            onClick={() => setDetailTab(tab.id)}
            onKeyDown={e => {
              let next = index;
              if (e.key === "ArrowRight") next = (index + 1) % detailTabs.length;
              else if (e.key === "ArrowLeft") next = (index - 1 + detailTabs.length) % detailTabs.length;
              else if (e.key === "Home") next = 0;
              else if (e.key === "End") next = detailTabs.length - 1;
              else return;
              e.preventDefault();
              setDetailTab(detailTabs[next].id);
              document.getElementById(`student-detail-tab-${detailTabs[next].id}`)?.focus();
            }}>
            {tab.label}
          </button>
        ))}
      </div>

      {canManage && (
        <section role="tabpanel" id="student-detail-panel-account"
          aria-labelledby="student-detail-tab-account" hidden={activeDetailTab !== "account"}>
        <AdminPanel
          key={student.id}
          student={student}
          viewer={viewer}
          accountOwner={owner}
          onPatch={patchStudent}
          onLogin={updateLogin}
          onDelete={() => setConfirmDelete(true)}
          onRemoveLocal={!remote ? () => setConfirmLocal(true) : undefined}
        />
        </section>
      )}

      <section role="tabpanel" id="student-detail-panel-enrolment"
        aria-labelledby="student-detail-tab-enrolment" hidden={activeDetailTab !== "enrolment"}>
      <h2 className="section-title">
        <span className="ico">
          <Icon name="clipboard" size={20} />
        </span>
        {student.role === "Learner" ? "Biographical enrolment information" : `${student.role} profile details`}
        {canManage && !editingEnrol && (
          <button
            className="btn ghost profile-edit"
            style={{ marginRight: 23 }} /* align with the Delete user button inside the card above */
            onClick={() => setEditingEnrol(true)}
          >
            <Icon name="design" size={15} />
            {student.enrolment ? "Edit" : student.role === "Learner" ? "Complete on their behalf" : "Add details"}
          </button>
        )}
      </h2>
      {editingEnrol ? (
        <StudentEnrolmentEditor
          key={`enrolment-${student.id}`}
          student={student}
          onSave={patchStudent}
          onCancel={() => setEditingEnrol(false)}
        />
      ) : student.enrolment ? (
        <EnrolmentDetails enrolment={student.enrolment} redact={!staffViewer} />
      ) : (
        <div className="callout">
          <span className="ico">
            <Icon name="info" size={19} />
          </span>
          <span>This {student.role === "Learner" ? "student" : "user"} has not completed the biographical enrolment form yet.</span>
        </div>
      )}
      {canManage && <CohortEditor
        key={`cohort-${student.id}`}
        value={student.cohortId ?? ""}
        onSave={cohortId => patchStudent({ cohortId })}
      />}

      </section>

      {staffViewer && (
        <>
          <section role="tabpanel" id="student-detail-panel-academic"
            aria-labelledby="student-detail-tab-academic" hidden={activeDetailTab !== "academic"}>
          <AcademicRecord
            key={`${student.id}:${activeCourseId()}`}
            viewer={viewer}
            student={student}
            remote={remote}
            owner={owner}
            cloudProfileId={cloudProfileId}
            cloudProgress={cloudProgress}
            cloud={cloud}
            canDownload={staffViewer}
          />
          </section>
          {student.role === "Learner" && canRecordOutcomes && (
            <section role="tabpanel" id="student-detail-panel-outcomes"
              aria-labelledby="student-detail-tab-outcomes" hidden={activeDetailTab !== "outcomes"}>
            <OutcomesPanel
              student={student}
              viewer={viewer}
              remote={remote}
              owner={owner}
              cloudProfileId={cloudProfileId}
              cloudDocs={cloudDocs}
              cloudProgress={cloudProgress}
              cloud={cloud}
            />
            </section>
          )}
          <section role="tabpanel" id="student-detail-panel-documents"
            aria-labelledby="student-detail-tab-documents" hidden={activeDetailTab !== "documents"}>
          <h2 className="section-title">
            <span className="ico">
              <Icon name="folder" size={20} />
            </span>
            Uploaded documents — {poeItemCount(docs)} / {POE_TOTAL} items · {uploaded.length}{" "}
            {uploaded.length === 1 ? "file" : "files"}
            {staffViewer && uploaded.length > 0 && (
              <button
                className="btn ghost profile-edit"
                onClick={() => void downloadPortfolio()}
                disabled={zipping}
                data-app-tooltip="Download every uploaded document as a single ZIP"
              >
                <Icon name="download" size={15} />
                {zipping ? "Preparing ZIP…" : "Download portfolio (ZIP)"}
              </button>
            )}
          </h2>
          {uploaded.length === 0 ? (
            <div className="callout">
              <span className="ico">
                <Icon name="info" size={19} />
              </span>
              <span>No documents uploaded yet.</span>
            </div>
          ) : (
            uploaded.map(({ sec, item, key, doc }) => (
              <div className="plan-upload-row" key={key}>
                <Icon name="document" size={17} />
                <span className="fileinfo">
                  <span className="poe-file" data-app-tooltip={doc.name}>
                    {doc.name}
                  </span>
                  <span className="meta">
                    {sec.heading} · {item.label} · {fmtSize(doc.size)} · {fmtDate(doc.uploadedAt)}
                  </span>
                </span>
                {staffViewer && (
                  <button className="poe-dl" onClick={() => void downloadDoc(doc)} data-app-tooltip="Download">
                    <Icon name="download" size={17} />
                  </button>
                )}
              </div>
            ))
          )}
          </section>
        </>
      )}

      {confirmLocal && (
        <ConfirmModal
          title="Remove from this device?"
          message={
            <>
              Remove the copy of <strong>{student.name}</strong> stored on this device (profile,
              progress, documents and notes kept under your account)? Their own cloud account and
              real profile are <strong>not</strong> affected.
            </>
          }
          confirmLabel="Remove local copy"
          onConfirm={() => void removeLocalCopy()}
          onCancel={() => setConfirmLocal(false)}
        />
      )}
      {confirmDelete && (
        <ConfirmModal
          title="Delete this user?"
          message={
            <>
              Delete <strong>{student.name}</strong>'s Supabase login, private files and saved account data across all qualifications? They will no longer be able to sign in. This cannot be undone.
            </>
          }
          confirmLabel="Delete user"
          danger
          onConfirm={() => void removeUser()}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
      {alertMsg && <AlertModal message={alertMsg} onClose={() => setAlertMsg("")} />}
    </div>
  );
}

/* ---------- unit assessment outcomes (assessor / moderator / super user) ---------- */

function OutcomesPanel({
  student,
  viewer,
  remote,
  owner,
  cloudProfileId,
  cloudDocs,
  cloudProgress,
  cloud,
}: {
  student: Profile;
  viewer: Profile;
  /** profile belongs to another sign-in account — progress lives in their cloud rows */
  remote?: boolean;
  owner?: string;
  /** identity-matched profile id in the owner's cloud account */
  cloudProfileId?: string;
  /** POE docs for this learner from the cloud directory (staff-side view) */
  cloudDocs?: Record<string, PoeDoc>;
  cloudProgress?: Record<string, ProgressState>;
  cloud?: CloudLearnerData | null;
}) {
  const { outcomes, setOutcome, clearOutcome } = useOutcomes();
  const [progress, setProgress] = useState<ProgressState>(() =>
    remote ? { units: {} } : loadProgress(student.id)
  );
  useEffect(() => {
    const local = remote ? { units: {} } : loadProgress(student.id);
    const identityIds = cloudProfileIds(student, cloud);
    const cloudSnapshots = [...identityIds].map((id) => cloudProgress?.[id])
      .filter((p): p is ProgressState => Boolean(p));
    const mergedCloud = cloudSnapshots.reduce<ProgressState | null>(
      (merged, snapshot) => merged ? mergeProgressEvidence(merged, snapshot) : snapshot,
      null
    );
    const identityProgress = cloud ? bestProgress(student, cloud) : null;
    setProgress(identityProgress
      ? mergeProgressEvidence(local, identityProgress)
      : mergedCloud
        ? mergeProgressEvidence(local, mergedCloud)
        : local);
    if (!owner) return;
    let alive = true;
    void fetchCloudProgress(owner, cloudProfileId ?? student.id, student.id, [...identityIds]).then((p) => {
      if (alive && p) setProgress((current) => mergeProgressEvidence(current, p));
    });
    return () => {
      alive = false;
    };
  }, [student, remote, owner, cloudProfileId, cloudProgress, cloud]);
  // POE docs — cloud copy for remote students, local for people on this device.
  const poe = remote ? (cloudDocs ?? {}) : loadPoeDocs(student.id);
  const forLearner = outcomes[student.id] ?? {};
  const recorded = Object.keys(forLearner).length;
  const competent = Object.values(forLearner).filter((o) => o.status === "C").length;
  const [nycUnit, setNycUnit] = useState<string | null>(null);

  return (
    <>
      <h2 className="section-title">
        <span className="ico">
          <Icon name="award" size={20} />
        </span>
        Assessment outcomes — {recorded} recorded, {competent} competent
      </h2>
      <div className="card" style={{ overflowX: "auto" }}>
        <p className="muted" style={{ margin: "0 0 10px", fontSize: 15 }}>
          Record the formal assessor decision per unit standard. Learners see their outcome on the
          Compliance page; outcomes feed the statement of results and certification checks.
        </p>
        <table className="data outcome-table">
          <thead>
            <tr>
              <th>Unit standard</th>
              <th>Progress</th>
              <th>Outcome</th>
              <th>Recorded by</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {MODULES.flatMap((m) => m.units).map((u) => {
              const o = forLearner[u.us];
              const pct = Math.round(unitProgress(progress, u.us, poe) * 100);
              return (
                <tr key={u.us}>
                  <td>
                    <strong>{usLabel(u.us)}</strong>
                    <div className="mini-note">{u.title.slice(0, 70)}</div>
                  </td>
                  <td>{pct}%</td>
                  <td>
                    {o ? (
                      <span className={`status-chip ${o.status === "C" ? "ok" : "bad"}`}>
                        {o.status === "C" ? "Competent" : "Not yet competent"}
                      </span>
                    ) : (
                      <span className="status-chip info">Pending</span>
                    )}
                    {o?.note && <div className="mini-note">“{o.note}”</div>}
                  </td>
                  <td>
                    {o ? (
                      <>
                        {o.by}
                        <div className="mini-note">{new Date(o.at).toLocaleDateString()}</div>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>
                    <VerdictSwitch
                      value={o ? (o.status === "C" ? "yes" : "no") : null}
                      yesLabel="Competent"
                      noLabel="Not yet"
                      yesTitle="Record this unit as Competent"
                      noTitle="Record as Not Yet Competent — you can add feedback for the learner"
                      onYes={() => {
                        setOutcome(viewer, student.id, u.us, "C");
                        logAudit(viewer, "outcome.set", `Recorded US ${u.us} outcome: Competent`, {
                          id: student.id,
                          name: student.name,
                        });
                      }}
                      onNo={() => setNycUnit(u.us)}
                      onClear={() => clearOutcome(student.id, u.us)}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {nycUnit && (
        <PromptModal
          title="Not yet competent"
          message="Feedback / remediation required (optional)?"
          confirmLabel="Record outcome"
          onSubmit={(note) => {
            setOutcome(viewer, student.id, nycUnit, "NYC", note.trim() || undefined);
            logAudit(viewer, "outcome.set", `Recorded US ${nycUnit} outcome: Not Yet Competent`, {
              id: student.id,
              name: student.name,
            });
            setNycUnit(null);
          }}
          onCancel={() => setNycUnit(null)}
        />
      )}
    </>
  );
}
