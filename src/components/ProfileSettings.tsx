import { useEffect, useRef, useState } from "react";
import type { Profile } from "../types";
import { isAdminRole, profileRoleLabel } from "../types";
import { Avatar, fileToAvatar } from "./Avatar";
import { EMPTY_ENROLMENT } from "./EnrolmentForm";
import { Icon } from "../icons";
import { BusyLabel, useBusyAction } from "./BusyAction";
import "./profile-settings.css";

/** A private draft: photo and contact changes are committed together on save. */
export function ProfileSettings({ profile, onUpdateProfile }: {
  profile: Profile;
  onUpdateProfile: (patch: Partial<Profile>) => void;
}) {
  const [name, setName] = useState(profile.name);
  const [avatar, setAvatar] = useState(profile.avatar);
  const [cohort, setCohort] = useState(profile.cohortId ?? "");
  const canEditCohort = isAdminRole(profile.role);
  const [contact, setContact] = useState(() => ({
    employer: profile.enrolment?.employer ?? "",
    cellphone: profile.enrolment?.cellphone ?? "",
    email: profile.enrolment?.email ?? "",
  }));
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loadingPhoto, setLoadingPhoto] = useState(false);
  const saving = useBusyAction();
  const photoInput = useRef<HTMLInputElement>(null);
  const photoRequest = useRef(0);
  useEffect(() => setCohort(profile.cohortId ?? ""), [profile.cohortId]);
  useEffect(() => {
    setName(profile.name);
    setAvatar(profile.avatar);
    setContact({ employer: profile.enrolment?.employer ?? "", cellphone: profile.enrolment?.cellphone ?? "", email: profile.enrolment?.email ?? "" });
  }, [profile.name, profile.avatar, profile.enrolment?.employer, profile.enrolment?.cellphone, profile.enrolment?.email]);
  const dirty = name !== profile.name || avatar !== profile.avatar || (canEditCohort && cohort !== (profile.cohortId ?? "")) ||
    Object.entries(contact).some(([key, value]) => value !== (profile.enrolment?.[key as keyof typeof contact] ?? ""));


  function cancel() {
    photoRequest.current++;
    setLoadingPhoto(false);
    setName(profile.name);
    setAvatar(profile.avatar);
    setCohort(profile.cohortId ?? "");
    setContact({ employer: profile.enrolment?.employer ?? "", cellphone: profile.enrolment?.cellphone ?? "", email: profile.enrolment?.email ?? "" });
    setError("");
    setMessage("");
  }

  async function pickPhoto(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const request = ++photoRequest.current;
    setLoadingPhoto(true);
    setError("");
    setMessage("");
    try {
      const next = await fileToAvatar(file);
      if (request === photoRequest.current) setAvatar(next);
    } catch {
      if (request === photoRequest.current) setError("Could not load this photo. Try a JPG, PNG or WebP image.");
    } finally {
      if (request === photoRequest.current) setLoadingPhoto(false);
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) { setError("Enter your full name."); return; }
    const enrolment = { ...EMPTY_ENROLMENT, ...profile.enrolment, ...contact };
    if (name.trim() !== profile.name) {
      // Preserve an existing surname when possible, including multi-part surnames.
      const surname = enrolment.surname.trim();
      const suffix = surname ? ` ${surname}` : "";
      enrolment.firstNames = suffix && name.trim().endsWith(suffix) ? name.trim().slice(0, -suffix.length) : name.trim();
      enrolment.surname = suffix && name.trim().endsWith(suffix) ? surname : "";
    }
    await saving.run(async () => {
      await onUpdateProfile({ name: name.trim(), avatar, enrolment,
        ...(canEditCohort && cohort !== (profile.cohortId ?? "") ? { cohortId: cohort.trim() || undefined } : {}),
      });
      setName(name.trim());
      if (canEditCohort) setCohort(cohort.trim());
      setError("");
      setMessage("Profile changes saved.");
    });
  }

  return <form className="profile-settings" onSubmit={save}>
    <header className="profile-settings-heading profile-illustrated-heading">
      <img src="/images/learning-activities/profile-blue.svg" alt="" width="96" height="96" />
      <div><div className="eyebrow">Account settings</div><h2>Profile</h2><p>Manage your account identity.</p></div>

    </header>
    <fieldset className="profile-settings-fields profile-settings-fieldset" disabled={saving.busy}>
      <div className="profile-settings-row">
        <div className="profile-settings-label"><span id="profile-photo-label">Profile Photo</span><small>Shown alongside your activity.</small></div>
        <div className="profile-settings-photo" role="group" aria-labelledby="profile-photo-label">
          <Avatar profile={{ ...profile, name, avatar }} size={64} />
          <input hidden ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={pickPhoto} aria-label="Upload profile photo" />
          <button type="button" onClick={() => photoInput.current?.click()} disabled={loadingPhoto} aria-busy={loadingPhoto}><BusyLabel busy={loadingPhoto} label="Change" busyLabel="Processing…" icon="upload" /></button>
          <button type="button" disabled={!avatar || loadingPhoto} onClick={() => { setAvatar(undefined); setMessage(""); }}><Icon name="close" size={16} />Remove</button>
        </div>
      </div>
      <div className="profile-settings-row"><div className="profile-settings-label"><label htmlFor="profile-full-name">Full Name</label><small>Used across your account.</small></div><input id="profile-full-name" autoComplete="name" required value={name} onChange={event => { setName(event.target.value); setMessage(""); }} /></div>
      {([
        ["employer", "Company", "text", "organization"],
        ["email", "Email Address", "email", "email"],
        ["cellphone", "Phone Number", "tel", "tel"],
      ] as const).map(([key, label, type, autoComplete]) => <div className="profile-settings-row" key={key}>
        <div className="profile-settings-label"><label htmlFor={`profile-settings-${key}`}>{label}</label><small>{key === "email" ? "Your contact email address." : key === "employer" ? "Your workplace or organisation." : "Where you can be reached."}</small></div>
        <input id={`profile-settings-${key}`} type={type} autoComplete={autoComplete} value={contact[key]} onChange={event => { setContact(current => ({ ...current, [key]: event.target.value })); setMessage(""); }} />
      </div>)}
      <div className="profile-settings-row"><span>Role</span><div className="profile-settings-account-value"><span>{profileRoleLabel(profile)}</span><small>Your account access role.</small></div></div>
      <div className="profile-settings-row">
        {canEditCohort ? <><label htmlFor="profile-settings-cohort">Cohort</label><input id="profile-settings-cohort" value={cohort} placeholder="Enter cohort name" onChange={event => { setCohort(event.target.value); setMessage(""); }} /></>
          : <><span>Cohort</span><div className="profile-settings-account-value"><span>{profile.cohortId || "Not assigned"}</span><small>Assigned by your administrator.</small></div></>}
      </div>
      {(error || saving.error) && <p className="profile-settings-error" role="alert">{error || saving.error}</p>}
    </fieldset>
    <footer className="profile-settings-footer">
      <p role="status">{message || "Changes stay private until saved."}</p>
      <div><button type="button" onClick={cancel} disabled={saving.busy || (!dirty && !loadingPhoto)}><Icon name="undo" size={17} />Cancel</button>
        <button className="profile-settings-save" type="submit" disabled={saving.busy || !dirty || loadingPhoto} aria-busy={saving.busy}><BusyLabel busy={saving.busy} /></button></div>
    </footer>
  </form>;
}
