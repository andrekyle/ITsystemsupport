import { canSeeCourse, staffRolesForProfile, useAssignments } from "../lib/assignments";
import "./profile-qualification-select.css";
import "./profile-menu.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../icons";
import { profileRoleLabel, isCompanyAdministrator, type Profile, type Route } from "../types";
import { getContent } from "../data/content";
import { MODULES, usLabel } from "../data/course";
import { loadProfiles, useChatThreads, useWorkflowNotifications } from "../store";
import { notifyIncoming, syncUnreadBadge } from "../lib/notify";
import { Avatar, fileToAvatar } from "./Avatar";
import { TENANT } from "../lib/tenant";
import { activeCourseId, getCourses, setActiveCourse } from "../data/courses";
import { Select } from "./Select";

/** Session schedule derived from the US 8252 lesson plan (starts 09:00). */
const PLAN = getContent("8252")?.lessonPlan;
/** The date the session takes place, from the lesson plan details. */
const SESSION_DATE =
  PLAN?.details?.find((d) => d.label === "Date")?.value.replace(/^\w+,\s*/, "") ?? "17 July 2026";
const SCHEDULE = (() => {
  const plan = PLAN;
  if (!plan) return [] as { start: number; end: number; title: string }[];
  const [sh, sm] = (plan.startTime ?? "09:00").split(":").map(Number);
  let clock = sh * 60 + sm;
  const out: { start: number; end: number; title: string }[] = [];
  for (const sec of plan.sections) {
    for (const r of sec.rows) {
      const mins = parseInt(r.time ?? "", 10) || 0;
      if (!mins) continue;
      out.push({ start: clock, end: clock + mins, title: r.title.split(" — ")[0] });
      clock += mins;
    }
  }
  return out;
})();

/** Every scheduled session across the course (from the unit standard dates), sorted. */
const ALL_SESSIONS = (() => {
  const MON: Record<string, number> = {
    jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
    jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
  };
  const out: { start: Date; end: Date; us: string }[] = [];
  for (const m of MODULES) {
    for (const u of m.units) {
      const year = u.dates.match(/\b20\d{2}\b/);
      if (!year) continue;
      const tm = u.time.match(/(\d{1,2})h(\d{2})\s*-\s*(\d{1,2})h(\d{2})/);
      const [sh, sm, eh, em] = tm ? [+tm[1], +tm[2], +tm[3], +tm[4]] : [9, 0, 14, 0];
      for (const seg of u.dates.matchAll(
        /(\d{1,2}(?:\s*,\s*\d{1,2})*)\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/gi
      )) {
        const mon = MON[seg[2].toLowerCase()];
        for (const d of seg[1].split(/\s*,\s*/)) {
          out.push({
            start: new Date(+year[0], mon, +d, sh, sm),
            end: new Date(+year[0], mon, +d, eh, em),
            us: u.us,
          });
        }
      }
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
})();

function fmtSession(d: Date): string {
  const day = d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  return `${day}, ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** Live clock (real time) describing the current lesson-plan session — the session starts at 09:00. */
function SessionClock({ onOpenUnit }: { onOpenUnit?: (us: string) => void }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const sessionDay = new Date(`${SESSION_DATE} 00:00`);
  const isSessionDay =
    now.getFullYear() === sessionDay.getFullYear() &&
    now.getMonth() === sessionDay.getMonth() &&
    now.getDate() === sessionDay.getDate();

  const simMin = (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) / 60;
  let label = "";
  let usRef: string | null = null; // clickable unit-standard reference shown after the label
  let ends: number | null = null; // end of the current session, minutes since midnight

  const currentSession = ALL_SESSIONS.find((s) => now >= s.start && now <= s.end);
  const nextSession = ALL_SESSIONS.find((s) => s.start.getTime() > now.getTime());

  if (isSessionDay && SCHEDULE.length) {
    // US 8252 session day: show the live lesson-plan activity
    const current = SCHEDULE.find((s) => simMin >= s.start && simMin < s.end);
    if (current) {
      label = current.title;
      ends = current.end;
    } else if (simMin < SCHEDULE[0].start) label = "Session starts at 09:00";
    else if (nextSession) {
      label = `Session complete — next session ${fmtSession(nextSession.start)} ·`;
      usRef = nextSession.us;
    } else {
      label = "Session complete — well done";
    }
  } else if (currentSession) {
    label = "Session in progress —";
    usRef = currentSession.us;
    ends = currentSession.end.getHours() * 60 + currentSession.end.getMinutes();
  } else if (nextSession) {
    label = `Next session: ${fmtSession(nextSession.start)} ·`;
    usRef = nextSession.us;
  } else {
    label = "All sessions concluded";
  }

  const today = now.toLocaleDateString(undefined, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  const endLabel =
    ends !== null
      ? `ends ${String(Math.floor(ends / 60)).padStart(2, "0")}:${String(ends % 60).padStart(2, "0")}`
      : "";

  return (
    <div
      className="header-clock"
      data-app-tooltip={`Session clock — the session starts at 09:00 on ${SESSION_DATE}`}
    >
      <Icon name="clock" size={16} />
      <span className="date">{today}</span>
      <span className="time">
        {hh}:{mm}:{ss}
      </span>
      {label && <span className="session">{label}</span>}
      {usRef && (
        <button
          className="session-us"
          onClick={() => onOpenUnit?.(usRef!)}
          data-app-tooltip={`Open unit standard ${usRef}`}
        >
          US {usRef}
        </button>
      )}
      {endLabel && <span className="ends">{endLabel}</span>}
    </div>
  );
}

interface Props {
  profile: Profile;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onToggleSidebar: () => void;
  onSignOut: () => void;
  onUpdateProfile: (patch: Partial<Profile>) => void;
  onOpenProfile: () => void;
  onOpenUnit?: (us: string) => void;
  navigate?: (r: Route) => void;
  route?: Route;
}

export function Header({
  profile,
  theme,
  onToggleTheme,
  onToggleSidebar,
  onSignOut,
  onUpdateProfile,
  onOpenProfile,
  onOpenUnit,
  navigate,
  route,
}: Props) {
  const assignments = useAssignments();
  const staffRoles = staffRolesForProfile(profile, assignments);
  const hideLearningHeader = isCompanyAdministrator(profile) || (!staffRoles.has("Facilitator") &&
    (staffRoles.has("Assessor") || staffRoles.has("Moderator")));
  const headerCourse = getCourses().find(course => course.id === activeCourseId());
  const headerModuleIndex = route?.page === "unit"
    ? headerCourse?.modules.findIndex(module => module.units.some(unit => unit.us === route.unitId)) ?? -1
    : -1;
  const headerModule = headerModuleIndex >= 0 ? headerCourse?.modules[headerModuleIndex] : undefined;
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [avatarError, setAvatarError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const profileTriggerRef = useRef<HTMLButtonElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  // Live-updating list of chat threads. The dropdown shows every conversation
  // with unread messages PLUS the two most recent conversations (read or not),
  // so the panel is never empty once you've chatted with anyone.
  const chatThreads = useChatThreads(profile.cohortId);
  const workflowNotices = useWorkflowNotifications(profile.id);
  const activeTaskCount = (matches: (title: string) => boolean) => new Set(
    workflowNotices.notifications
      .filter(item => matches(item.title))
      .map(item => item.learnerId ?? item.id)
  ).size;
  const firstActiveTaskLearner = (matches: (title: string) => boolean) => workflowNotices.notifications
    .find(item => matches(item.title) && item.learnerId)?.learnerId;
  const openTaskQueue = (matches: (title: string) => boolean) => {
    navigate?.({ page: "trackerReport", studentId: firstActiveTaskLearner(matches) });
  };
  const assessmentTask = (title: string) => title === "Assessment ready" || title.startsWith("Moderation correction") || title === "Moderation returned for correction";
  const moderationTask = (title: string) => title === "Moderation required";
  const assessmentCount = staffRoles.has("Assessor")
    ? activeTaskCount(assessmentTask)
    : 0;
  const moderationCount = staffRoles.has("Moderator")
    ? activeTaskCount(moderationTask)
    : 0;
  const notifs = useMemo(() => {
    const viewerIds = new Set([profile.id, profile.cloudUserId].filter((id): id is string => !!id));
    const profiles = loadProfiles();
    for (const thread of chatThreads) {
      for (const authId of [thread.aId, thread.bId]) {
        if (thread.participantProfileIds[authId]?.includes(profile.id)) viewerIds.add(authId);
      }
    }
    const rows = chatThreads
      .filter((t) => viewerIds.has(t.aId) || viewerIds.has(t.bId))
      .map((t) => {
        const otherId = viewerIds.has(t.aId) ? t.bId : t.aId;
        const viewerThreadId = [t.aId, t.bId].find((id) => viewerIds.has(id));
        const unread = t.unreadFor(viewerThreadId ?? profile.cloudUserId ?? profile.id);
        // The other person's name: every chat message stores its sender's
        // display name, so read it off their most recent message. Fall back
        // to the local profile list, then a generic label.
        const fromMsgs = [...t.messages].reverse().find((m) => (m.bySenderAuthId === otherId || m.byId === otherId) && m.by)?.by;
        const otherName =
          fromMsgs ||
          profiles.find((p) =>
            p.id === otherId || p.cloudUserId === otherId || t.participantProfileIds[otherId]?.includes(p.id))?.name ||
          t.participantNames[otherId] ||
          "Someone";
        return { threadKey: t.key, otherId, otherName, unread, latest: t.latest };
      })
      .sort((a, b) => (b.latest?.at ?? "").localeCompare(a.latest?.at ?? ""));
    const merged = rows.filter((n) => n.unread > 0);
    for (const r of rows.slice(0, 2)) {
      if (!merged.some((m) => m.threadKey === r.threadKey)) merged.push(r);
    }
    return merged.sort((a, b) => (b.latest?.at ?? "").localeCompare(a.latest?.at ?? ""));
  }, [chatThreads, profile.id, profile.cloudUserId]);
  const chatUnread = notifs.reduce((n, x) => n + x.unread, 0);
  const unreadCount = chatUnread + workflowNotices.unread;

  // WhatsApp-style alerts: when the unread total RISES, play the message
  // tone, vibrate and (with the tab hidden) raise a system notification.
  // The app-icon badge and tab title mirror the count on every change.
  const prevUnread = useRef(unreadCount);
  useEffect(() => {
    if (unreadCount > prevUnread.current) {
      const top = notifs.find((n) => n.unread > 0);
      notifyIncoming({
        from: top?.otherName ?? "New message",
        preview: top?.latest?.body ?? "You have a new chat message.",
        unread: unreadCount,
      });
    } else {
      syncUnreadBadge(unreadCount);
    }
    prevUnread.current = unreadCount;
  }, [unreadCount, notifs]);

  useEffect(() => {
    if (!menuOpen) return;
    menuRef.current?.querySelector<HTMLButtonElement>('.pm-item')?.focus();
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menuOpen]);

  useEffect(() => {
    if (!notifOpen) return;
    const close = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [notifOpen]);

  async function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setAvatarError("");
    try {
      const avatar = await fileToAvatar(file);
      onUpdateProfile({ avatar });
    } catch (error) {
      console.error("Could not save profile picture:", error);
      setAvatarError("Could not save this picture. Try another image or a smaller file.");
    }
  }

  return (
    <header className="header">
      <button className="icon-btn" onClick={onToggleSidebar} data-app-tooltip="Toggle navigation" aria-label="Toggle navigation">
        <Icon name="menu" size={19} />
      </button>
      {!hideLearningHeader && <>
        <div className="brand">
          {TENANT.id !== "discovery" && <span className="brand-name">{TENANT.appName}</span>}
          {headerModule && route?.page === "unit" && route.unitId && <nav className="crumbs header-unit-crumbs" aria-label="Course breadcrumbs">
            <button onClick={() => navigate?.({ page: "course" })}><Icon name="folder" size={16} />My Course</button>
            <Icon name="chevronRight" size={13} />
            <button onClick={() => navigate?.({ page: "module", moduleId: headerModule.id })} title={headerModule.name}><Icon name="folder" size={16} /><span>Module {headerModuleIndex + 1}: {headerModule.name}</span></button>
            <Icon name="chevronRight" size={13} />
            <span aria-current="page">{usLabel(route.unitId)}</span>
          </nav>}
        </div>
        <SessionClock onOpenUnit={onOpenUnit} />
      </>}
      <div className="header-right">
        {assessmentCount > 0 && (
          <div className="header-task-banner assessment" role="status">
            <span className="header-task-copy"><strong>Assessment</strong><small>Outstanding</small></span>
            <span className="header-task-count" aria-label={`${assessmentCount} outstanding`}>{assessmentCount > 99 ? "99+" : assessmentCount}</span>
            <button className="header-task-view" onClick={() => openTaskQueue(assessmentTask)} aria-label="View outstanding assessments">View</button>
          </div>
        )}
        {moderationCount > 0 && (
          <div className="header-task-banner moderation" role="status">
            <span className="header-task-copy"><strong>Moderation</strong><small>Outstanding</small></span>
            <span className="header-task-count" aria-label={`${moderationCount} outstanding`}>{moderationCount > 99 ? "99+" : moderationCount}</span>
            <button className="header-task-view" onClick={() => openTaskQueue(moderationTask)} aria-label="View outstanding moderation">View</button>
          </div>
        )}
        <div className="notif-wrap" ref={notifRef}>
          <button
            className={`icon-btn${unreadCount > 0 ? " has-unread" : ""}`}
            data-app-tooltip={unreadCount > 0 ? `${unreadCount} unread message${unreadCount === 1 ? "" : "s"}` : "No new notifications"}
            aria-label="Notifications"
            aria-expanded={notifOpen}
            onClick={() => setNotifOpen((o) => !o)}
          >
            <Icon name="bell" size={19} />
            {unreadCount > 0 && (
              <span className="notif-badge">{unreadCount > 9 ? "9+" : unreadCount}</span>
            )}
          </button>
          {notifOpen && (
            <div className="notif-menu" role="menu">
              <div className="notif-head">Notifications</div>
              {notifs.length === 0 && workflowNotices.notifications.length === 0 ? (
                <div className="notif-empty">
                  <Icon name="bell" size={20} />
                  <p className="mini-note">You're all caught up.</p>
                </div>
              ) : (
                <>
                  {workflowNotices.notifications.slice(0, 6).map((item) => (
                    <button key={item.id} className={`notif-item${workflowNotices.isUnread(item) ? " unread" : ""}`}
                      onClick={() => { workflowNotices.markRead(item.id); setNotifOpen(false); navigate?.({ page: "trackerReport", studentId: item.learnerId }); }}>
                      <span className="notif-item-title"><Icon name="checklist" size={14} /> <strong>{item.title}</strong></span>
                      <span className="notif-item-preview mini-note">{item.body}</span>
                      {workflowNotices.isUnread(item) && <span className="notif-item-badge">1</span>}
                    </button>
                  ))}
                  {notifs.map((n) => (
                    <button
                      key={n.threadKey}
                      className="notif-item"
                      onClick={() => {
                        setNotifOpen(false);
                        navigate?.({ page: "chat", studentId: n.otherId });
                      }}
                    >
                      <span className="notif-item-title">
                        <Icon name="chat" size={14} /> <strong>{n.otherName}</strong>
                      </span>
                      {n.latest && (
                        <span className="notif-item-preview mini-note">"{n.latest.body}"</span>
                      )}
                      {n.unread > 0 && <span className="notif-item-badge">{n.unread}</span>}
                    </button>
                  ))}
                  <button
                    className="notif-foot btn ghost sm"
                    onClick={() => {
                      workflowNotices.markAllRead();
                      setNotifOpen(false);
                      navigate?.({ page: workflowNotices.notifications.length ? "trackerReport" : "chat" });
                    }}
                  >
                    {workflowNotices.notifications.length ? "Open programme tracker" : "Open all conversations"}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
        {profile.role === "Super User" && <button
          className="icon-btn"
          onClick={onToggleTheme}
          data-app-tooltip={theme === "dark" ? "Switch to light mode" : "Switch to night mode"}
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to night mode"}
        >
          <Icon name={theme === "dark" ? "sun" : "moon"} size={19} />
        </button>}
        <div className="profile-menu-wrap" ref={menuRef}>
          <button
            ref={profileTriggerRef}
            type="button"
            className="profile-chip"
            data-app-tooltip="Profile"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-haspopup="dialog"
            aria-label="Open account menu"
          >
            <Avatar profile={profile} />
            <span className="who">
              <span className="nm">{profile.name}</span>
              <br />
              <span className="rl">{profileRoleLabel(profile)}</span>
            </span>
          </button>
          {menuOpen && (
            <div className="profile-menu" role="dialog" aria-label="Account menu" onKeyDown={event => {
              if (event.key === 'Escape' && !event.defaultPrevented) {
                event.preventDefault();
                setMenuOpen(false);
                profileTriggerRef.current?.focus();
              }
            }}>
              <div className="pm-head">
                <Avatar profile={profile} size={32} />
                <div>
                  <div className="nm">{profile.name}</div>
                  <div className="rl">
                    {profile.role === "Super User" && <Icon name="shield" size={13} />}
                    {profileRoleLabel(profile)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="pm-item"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenProfile();
                }}
              >
                <Icon name="person" size={17} />
                View profile
              </button>
              <button type="button" className="pm-item" onClick={() => fileRef.current?.click()}>
                <Icon name="image" size={17} />
                {profile.avatar ? "Change profile picture" : "Add profile picture"}
              </button>
              {avatarError && <p className="mini-note" role="alert" style={{ padding: "0 14px" }}>{avatarError}</p>}
              {profile.avatar && (
                <button
                  type="button"
                  className="pm-item"
                  onClick={() => onUpdateProfile({ avatar: undefined })}
                >
                  <Icon name="trash" size={17} />
                  Remove picture
                </button>
              )}
              <div className="pm-qualification">
                <span className="pm-qualification-label">Qualification</span>
                <Select
                  ariaLabel="Selected qualification"
                  className="profile-qualification-select"
                  fitViewport
                  value={activeCourseId()}
                  options={getCourses().filter(course => canSeeCourse(profile, course.id, assignments)).map((course) => ({ value: course.id, label: course.label }))}
                  disabled={profile.role === "Learner"}
                  onChange={(id) => {
                    if (profile.role !== "Learner" && canSeeCourse(profile, id, assignments)) setActiveCourse(id);
                  }}
                />
              </div>
              <div className="pm-footer">
                <button type="button" className="pm-item pm-signout" onClick={onSignOut}>
                  <Icon name="signout" size={17} />
                  Sign out
                </button>
              </div>
            </div>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            onChange={onPickFile}
          />
        </div>
      </div>
    </header>
  );
}
