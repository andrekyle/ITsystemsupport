import { LoadingIndicator } from "../components/LoadingIndicator";
import "./community-image-tiles.css";
import { canSeeProfile, useAssignments } from "../lib/assignments";
import { isAdminRole } from "../types";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../icons";
import { EditingTools } from "../components/EditingSidebar";
import type { Profile, Route } from "../types";
import { isStaff } from "../types";
import { MODULES } from "../data/course";
import {
  loadProfiles,
  useAnnouncements,
  useQaThreads,
  useSharedSettings,
} from "../store";
import { logAudit } from "../lib/audit";
import { leaderboard } from "../lib/gamification";
import {
  fetchCohortLeaderboard,
  type CohortLeaderboardEntry,
} from "../lib/directory";
import { mailtoLink, outlookComposeLink, teamsChatLink } from "../lib/integrations";
import { Avatar } from "../components/Avatar";
import { cloudEnabled } from "../lib/supabase";
import { autoGrowTextarea } from "../lib/autoGrow";
import "./question-composer.css";

const fmtWhen = (iso: string) => {
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / (24 * 3600 * 1000));
  if (days === 0) return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  if (days < 7) return `${days}d ago`;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

export function CommunityPage({ profile, navigate }: { profile: Profile; navigate: (r: Route) => void }) {
  const staff = isStaff(profile.role);
  const isSuper = isAdminRole(profile.role);
  const [settings, updateSettings] = useSharedSettings();

  return (
    <>
      <div className="eyebrow">
        <Icon name="chat" size={15} />
        Community
      </div>
      <h1 className="page-title">Community &amp; support</h1>
      <p className="page-sub">
        Announcements, questions and answers, class leaderboard and your collaboration tools.
      </p>

      <EngagementLinks profile={profile} isSuper={isSuper} settings={settings} updateSettings={updateSettings} />

      <div className="community-cols">
        <div>
          <Announcements profile={profile} staff={staff} isSuper={isSuper} />
          <QaBoard profile={profile} staff={staff} />
        </div>
        <div>
          <Leaderboard profile={profile} navigate={navigate} />
        </div>
      </div>
    </>
  );
}

/* ---------- collaboration / integration links ---------- */

function EngagementLinks({
  profile,
  isSuper,
  settings,
  updateSettings,
}: {
  profile: Profile;
  isSuper: boolean;
  settings: { waygroundUrl: string; teamsUrl: string; supportEmail: string };
  updateSettings: (patch: Partial<{ waygroundUrl: string; teamsUrl: string; supportEmail: string }>) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [wg, setWg] = useState(settings.waygroundUrl);
  const [teams, setTeams] = useState(settings.teamsUrl);
  const [email, setEmail] = useState(settings.supportEmail);

  const supportSubject = `ITSS Learn support — ${profile.name}`;

  return (
    <div className="card engage-card">
      {isSuper && !editing && <div className="engage-toolbar"><button type="button" className="btn ghost sm" onClick={() => setEditing(true)}><Icon name="settings" size={15} />Configure</button></div>}
      <div className="engage-image-grid">
        {[
          { name: "Wayground", image: "wayground.svg", description: "Live quizzes and practice", href: settings.waygroundUrl },
          { name: "Microsoft Teams", image: "teams.webp", description: "Your class team and discussions", href: settings.teamsUrl },
          { name: "Outlook", image: "outlook.webp", description: "Email your support team", href: settings.supportEmail ? outlookComposeLink(settings.supportEmail, supportSubject) : "" },
        ].map(service => {
          const content = <><span className="engage-brand-image"><img src={`/images/integrations/${service.image}`} alt="" width="48" height="48" /></span><span className="engage-service-copy"><strong>{service.name}</strong><small>{service.href ? service.description : "Not configured yet"}</small></span>{service.href && <Icon name="externalLink" size={14} />}</>;
          return service.href
            ? <a key={service.name} className="engage-service-tile" href={service.href} target="_blank" rel="noreferrer">{content}</a>
            : <div key={service.name} className="engage-service-tile is-unconfigured">{content}</div>;
        })}
      </div>
      {settings.supportEmail && <a className="engage-mail-alternative" href={mailtoLink(settings.supportEmail, supportSubject)}>Use your mail app instead</a>}

      <EditingTools active={isSuper && editing} title="Collaboration settings">
        <div className="engage-config">
          <div className="field">
            <label>Wayground (Quizizz) space URL</label>
            <input value={wg} onChange={(e) => setWg(e.target.value)} placeholder="https://wayground.com/admin/…" />
          </div>
          <div className="field">
            <label>Microsoft Teams team / channel link</label>
            <input value={teams} onChange={(e) => setTeams(e.target.value)} placeholder="https://teams.microsoft.com/l/team/…" />
          </div>
          <div className="field">
            <label>Support email</label>
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="support@example.co.za" />
          </div>
          <button
            className="btn sm"
            onClick={() => {
              updateSettings({
                waygroundUrl: wg.trim(),
                teamsUrl: teams.trim(),
                supportEmail: email.trim(),
              });
              setEditing(false);
            }}
          >
            <Icon name="checkCircle" size={15} /> Save
          </button>
          <button type="button" className="btn ghost sm" onClick={() => setEditing(false)}>Cancel</button>
        </div>
      </EditingTools>
    </div>
  );
}

/* ---------- announcements ---------- */

function Announcements({
  profile,
  staff,
  isSuper,
}: {
  profile: Profile;
  staff: boolean;
  isSuper: boolean;
}) {
  const { announcements, post, remove, togglePin } = useAnnouncements();
  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  function submit() {
    if (!title.trim() || !body.trim()) return;
    post(profile, title, body);
    logAudit(profile, "announce.post", `Posted announcement “${title.trim()}”`);
    setTitle("");
    setBody("");
    setComposing(false);
  }

  return (
    <section className="community-image-tile" aria-label="Announcements">
      <img className="community-tile-art" src="/images/learning-activities/announcements.svg" alt="" width="84" height="84" />
      <div className="community-tile-content">
      <h2 className="section-title">
        Announcements
        <span style={{ flex: 1 }} />
        {staff && (
          <button className="btn ghost sm" onClick={() => setComposing((c) => !c)}>
            {composing ? "Cancel" : "New announcement"}
          </button>
        )}
      </h2>

      {composing && (
        <div className="card compose-card">
          <div className="field">
            <label>Title</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
          </div>
          <div className="field">
            <label>Message</label>
            <textarea
              ref={(el) => autoGrowTextarea(el)}
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onInput={(e) => autoGrowTextarea(e.currentTarget)}
            />
          </div>
          <button className="btn sm" onClick={submit} disabled={!title.trim() || !body.trim()}>
            <Icon name="bell" size={15} /> Publish to everyone
          </button>
        </div>
      )}

      {announcements.length === 0 && !composing && (
        <div className="community-tile-empty">
          <p className="mini-note">No announcements yet.</p>
        </div>
      )}
      {announcements.map((a) => (
        <div className={`card announce-card${a.pinned ? " pinned" : ""}`} key={a.id}>
          <div className="announce-head">
            <span className="announce-title">
              <span className="announce-title-row">
                {a.pinned && <Icon name="bell" size={14} />}
                <strong>{a.title}</strong>
              </span>
              <span className="announce-meta">
                {a.by} ({a.role}) · {fmtWhen(a.at)}
              </span>
            </span>
            <span style={{ flex: 1 }} />
            {staff && (
              <button className="btn ghost sm" onClick={() => togglePin(a.id)}>
                {a.pinned ? "Unpin" : "Pin"}
              </button>
            )}
            {(isSuper || a.byId === profile.id) && (
              <button className="btn ghost sm danger" onClick={() => remove(a.id)}>
                Delete
              </button>
            )}
          </div>
          <p className="announce-body">{a.body}</p>
        </div>
      ))}
      </div>
    </section>
  );
}

/* ---------- Q&A support board ---------- */

function QaBoard({ profile, staff }: { profile: Profile; staff: boolean }) {
  const { threads, ask, reply, toggleResolved, editQuestion, editReply, remove } = useQaThreads();
  const isSuper = isAdminRole(profile.role);
  const [asking, setAsking] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [unit, setUnit] = useState("");
  const [replyFor, setReplyFor] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [showResolved, setShowResolved] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editUnit, setEditUnit] = useState("");
  // Reply editing — key is `${threadId}:${replyId}`; body is the in-flight draft
  const [editingReplyId, setEditingReplyId] = useState<string | null>(null);
  const [editReplyBody, setEditReplyBody] = useState("");

  /** Authors may edit their question for 24 hours after posting. */
  const EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;
  const canEditQuestion = (t: { byId: string; at: string }) =>
    t.byId === profile.id && Date.now() - new Date(t.at).getTime() < EDIT_WINDOW_MS;
  /** Reply author (or super user) may edit within the 24-hour window. Super
   *  users can edit anyone's reply — same rule as their moderation powers
   *  elsewhere. */
  const canEditReply = (r: { byId: string; at: string }) =>
    (r.byId === profile.id || isSuper) &&
    Date.now() - new Date(r.at).getTime() < EDIT_WINDOW_MS;

  const allUnits = MODULES.flatMap((m) => m.units);
  const [unitOpen, setUnitOpen] = useState(false);
  const unitDdRef = useRef<HTMLDivElement | null>(null);
  const selectedUnit = allUnits.find((u) => u.us === unit);

  useEffect(() => {
    if (!unitOpen) return;
    const onDown = (e: MouseEvent) => {
      if (unitDdRef.current && !unitDdRef.current.contains(e.target as Node)) setUnitOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setUnitOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [unitOpen]);
  const visible = threads.filter((t) => showResolved || !t.resolved);

  function submitAsk() {
    if (!title.trim()) return;
    ask(profile, title, body, unit || undefined);
    logAudit(profile, "qa.post", `Asked “${title.trim()}”${unit ? ` (US ${unit})` : ""}`);
    setTitle("");
    setBody("");
    setUnit("");
    setAsking(false);
  }

  function submitReply(threadId: string) {
    if (!replyText.trim()) return;
    reply(profile, threadId, replyText);
    logAudit(profile, "qa.post", "Replied to a question");
    setReplyText("");
    setReplyFor(null);
  }

  function submitEdit(threadId: string) {
    if (!editTitle.trim()) return;
    editQuestion(threadId, editTitle, editBody, editUnit || undefined);
    logAudit(profile, "qa.post", `Edited “${editTitle.trim()}”`);
    setEditingId(null);
  }

  function submitReplyEdit(threadId: string, replyId: string) {
    if (!editReplyBody.trim()) return;
    editReply(threadId, replyId, editReplyBody);
    logAudit(profile, "qa.post", "Edited a reply");
    setEditingReplyId(null);
    setEditReplyBody("");
  }

  return (
    <section className="community-image-tile" aria-label="Questions and answers">
      <img className="community-tile-art" src="/images/learning-activities/questions.svg" alt="" width="84" height="84" />
      <div className="community-tile-content">
      <h2 className="section-title qa-section-heading">
        Questions &amp; answers
        <span style={{ flex: 1 }} />
        <button className="btn ghost sm" onClick={() => setShowResolved((s) => !s)}>
          {showResolved ? "Hide resolved" : "Show resolved"}
        </button>
        <button className="btn ghost sm" onClick={() => setAsking((a) => !a)}>
          {asking ? "Cancel" : "Ask a question"}
        </button>
      </h2>

      {asking && (
        <div className="card compose-card qa-question-composer">
          <div className="field">
            <label htmlFor="qa-question-title">Question</label>
            <input
              id="qa-question-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. How do I upload my logbook project?"
              autoFocus
            />
          </div>
          <div className="field">
            <label htmlFor="qa-question-details">Details <span>(optional)</span></label>
            <textarea
              id="qa-question-details"
              placeholder="Add context to help others answer your question."
              ref={(el) => autoGrowTextarea(el)}
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onInput={(e) => autoGrowTextarea(e.currentTarget)}
            />
          </div>
          <div className="field">
            <label id="qa-question-unit-label">Related unit standard <span>(optional)</span></label>
            <div className="unit-dd" ref={unitDdRef}>
              <button
                type="button"
                className="unit-dd-btn"
                aria-labelledby="qa-question-unit-label"
                aria-haspopup="listbox"
                aria-expanded={unitOpen}
                onClick={() => setUnitOpen((o) => !o)}
              >
                {selectedUnit ? `US ${selectedUnit.us} — ${selectedUnit.title}` : "— none —"}
              </button>
              {unitOpen && (
                <div className="unit-dd-panel" role="listbox">
                  <table className="unit-dd-table">
                    <thead>
                      <tr>
                        <th>Unit standard</th>
                        <th>Title</th>
                        <th>Credits</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr
                        className={!unit ? "selected" : ""}
                        role="option"
                        aria-selected={!unit}
                        onClick={() => {
                          setUnit("");
                          setUnitOpen(false);
                        }}
                      >
                        <td>—</td>
                        <td>None</td>
                        <td />
                      </tr>
                      {allUnits.map((u) => (
                        <tr
                          key={u.us}
                          className={unit === u.us ? "selected" : ""}
                          role="option"
                          aria-selected={unit === u.us}
                          onClick={() => {
                            setUnit(u.us);
                            setUnitOpen(false);
                          }}
                        >
                          <td className="nowrap">US {u.us}</td>
                          <td>{u.title}</td>
                          <td>{u.credits}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
          <div className="qa-composer-footer">
          <button className="btn sm qa-post-question" onClick={submitAsk} disabled={!title.trim()}>
            <Icon name="chat" size={15} /> Post question
          </button>
          </div>
        </div>
      )}

      {visible.length === 0 && !asking && (
        <div className="community-tile-empty">
          <p className="mini-note">
            No open questions. Stuck on something? Ask here — your facilitator gets notified on
            their next visit.
          </p>
        </div>
      )}
      {visible.map((t) => (
        <div className={`card qa-card${t.resolved ? " resolved" : ""}`} key={t.id}>
          <div className="announce-head">
            <span className="announce-title">
              <span className="announce-title-row">
                <strong>{t.title}</strong>
                {t.unit && <span className="status-chip info">US {t.unit}</span>}
                {t.resolved && <span className="status-chip ok">Resolved</span>}
              </span>
              <span className="announce-meta">
                {t.by} · {fmtWhen(t.at)}
                {t.editedAt ? " · edited" : ""}
              </span>
            </span>
            <span style={{ flex: 1 }} />
            {canEditQuestion(t) && editingId !== t.id && (
              <button
                className="btn ghost sm"
                data-app-tooltip="You can edit your question for 24 hours after posting"
                onClick={() => {
                  setEditingId(t.id);
                  setEditTitle(t.title);
                  setEditBody(t.body);
                  setEditUnit(t.unit ?? "");
                }}
              >
                Edit
              </button>
            )}
            {(staff || t.byId === profile.id) && (
              <button className="btn ghost sm" onClick={() => toggleResolved(t.id)}>
                {t.resolved ? "Reopen" : "Mark resolved"}
              </button>
            )}
            {(isSuper || t.byId === profile.id) && (
              <button className="btn ghost sm danger" onClick={() => remove(t.id)}>
                Delete
              </button>
            )}
          </div>
          {editingId === t.id ? (
            <div className="qa-edit">
              <div className="field">
                <label>Question</label>
                <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} autoFocus />
              </div>
              <div className="field">
                <label>Details (optional)</label>
                <textarea
                  ref={(el) => autoGrowTextarea(el)}
                  rows={3}
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                  onInput={(e) => autoGrowTextarea(e.currentTarget)}
                />
              </div>
              <div className="field">
                <label>Related unit standard (optional)</label>
                <span className="select-chevron-wrap" style={{ width: "100%" }}>
                  <select
                    style={{ width: "100%" }}
                    value={editUnit}
                    onChange={(e) => setEditUnit(e.target.value)}
                  >
                    <option value="">— none —</option>
                    {allUnits.map((u) => (
                      <option key={u.us} value={u.us}>
                        US {u.us} — {u.title.slice(0, 60)}
                      </option>
                    ))}
                  </select>
                </span>
              </div>
              <EditingTools active={editingId === t.id} title="Question changes">
              <div style={{ display: "flex", gap: 8 }}>
                <button className="btn sm" onClick={() => submitEdit(t.id)} disabled={!editTitle.trim()}>
                  <Icon name="checkCircle" size={15} /> Save changes
                </button>
                <button className="btn ghost sm" onClick={() => setEditingId(null)}>
                  Cancel
                </button>
              </div>
              </EditingTools>
            </div>
          ) : (
            t.body && <p className="announce-body">{t.body}</p>
          )}
          {t.replies.map((r) => {
            const isEditingThis = editingReplyId === `${t.id}:${r.id}`;
            return (
              <div className={`qa-reply${isStaff(r.role) ? " staff" : ""}`} key={r.id}>
                <span className="qa-reply-by">
                  {r.by}
                  {isStaff(r.role) && <span className="status-chip info">{r.role}</span>}
                  <span className="mini-note">{fmtWhen(r.at)}{r.editedAt ? " · edited" : ""}</span>
                  {!isEditingThis && canEditReply(r) && (
                    <button
                      type="button"
                      className="linklike"
                      style={{ marginLeft: 8, fontSize: 12 }}
                      data-app-tooltip="You can edit this reply for 24 hours after posting"
                      onClick={() => {
                        setEditingReplyId(`${t.id}:${r.id}`);
                        setEditReplyBody(r.body);
                      }}
                    >
                      <Icon name="design" size={13} /> Edit
                    </button>
                  )}
                </span>
                {isEditingThis ? (
                  <div className="qa-replybox" style={{ marginTop: 4 }}>
                    <input
                      value={editReplyBody}
                      onChange={(e) => setEditReplyBody(e.target.value)}
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === "Enter") submitReplyEdit(t.id, r.id);
                        else if (e.key === "Escape") {
                          setEditingReplyId(null);
                          setEditReplyBody("");
                        }
                      }}
                    />
                    <EditingTools active={isEditingThis} title={`Reply by ${r.by}`}>
                    <button
                      className="btn sm"
                      onClick={() => submitReplyEdit(t.id, r.id)}
                      disabled={!editReplyBody.trim() || editReplyBody.trim() === r.body}
                    >
                      Save
                    </button>
                    <button
                      className="btn ghost sm"
                      onClick={() => {
                        setEditingReplyId(null);
                        setEditReplyBody("");
                      }}
                    >
                      Cancel
                    </button>
                    </EditingTools>
                  </div>
                ) : (
                  <span>{r.body}</span>
                )}
              </div>
            );
          })}
          {replyFor === t.id ? (
            <div className="qa-replybox">
              <input
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Write a reply…"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") submitReply(t.id);
                }}
              />
              <button className="btn sm" onClick={() => submitReply(t.id)} disabled={!replyText.trim()}>
                Reply
              </button>
            </div>
          ) : (
            <button className="btn ghost sm" onClick={() => { setReplyFor(t.id); setReplyText(""); }}>
              Reply
            </button>
          )}
        </div>
      ))}
      </div>
    </section>
  );
}

/* ---------- leaderboard ---------- */

function Leaderboard({ profile, navigate }: { profile: Profile; navigate: (r: Route) => void }) {
  const assignments = useAssignments();
  const [classScores, setClassScores] = useState<CohortLeaderboardEntry[] | null>(null);
  const [classScoresLoading, setClassScoresLoading] = useState(cloudEnabled);
  const [classScoresError, setClassScoresError] = useState("");
  useEffect(() => {
    if (!cloudEnabled) {
      setClassScores(null);
      setClassScoresLoading(false);
      setClassScoresError("");
      return;
    }
    let alive = true;
    setClassScores(null);
    const load = () => {
      setClassScoresLoading(true);
      setClassScoresError("");
      void fetchCohortLeaderboard()
        .then((scores) => {
          if (alive) setClassScores(scores);
        })
        .catch((error) => {
          console.error("Could not load leaderboard XP:", error);
          if (alive) setClassScoresError("Leaderboard scores could not be loaded. Ask your administrator to check the leaderboard setup.");
        })
        .finally(() => {
          if (alive) setClassScoresLoading(false);
        });
    };
    load();
    const refresh = window.setInterval(load, 60_000);
    return () => {
      alive = false;
      window.clearInterval(refresh);
    };
  }, [profile.id, profile.cloudUserId, profile.role]);

  type DisplayRow = {
    profile: Profile;
    xp: number;
  };
  const visibleRows: DisplayRow[] = cloudEnabled
    ? (classScores ?? []).map((entry) => {
        const isCurrent = entry.profile.id === profile.id ||
          (!!profile.cloudUserId && entry.profile.cloudUserId === profile.cloudUserId);
        return {
          profile: isCurrent ? profile : entry.profile,
          xp: entry.xp,
        };
      })
    : leaderboard(loadProfiles())
        .map(row => ({ profile: row.profile, xp: row.xp }));
  const rows = visibleRows.filter(row => canSeeProfile(profile, row.profile, assignments));
  const isCurrentRow = (row: DisplayRow) =>
    row.profile.id === profile.id || (!!profile.cloudUserId && row.profile.cloudUserId === profile.cloudUserId);
  const myIndex = rows.findIndex(isCurrentRow);

  return (
    <>
      <h2 className="section-title">
        <span className="ico">
          <Icon name="award" size={20} />
        </span>
        Class leaderboard
      </h2>
      <div className="card leaderboard-card">
        {classScoresError && <p className="auth-error" role="alert">{classScoresError}</p>}
        {rows.length === 0 ? (
          <p className="mini-note">
            {classScoresLoading
              ? <LoadingIndicator label="Loading class XP…" />
              : classScoresError
              ? "The leaderboard is unavailable right now."
              : "No learners yet — the leaderboard fills up as the class works."}
          </p>
        ) : (
          <ol className="leaderboard">
            {rows.map((r, i) => {
              const canView = isStaff(profile.role) || r.profile.role === "Learner";
              const isMe = isCurrentRow(r);
              return (
              <li
                key={r.profile.id}
                className={`${isMe ? "me" : ""}${canView ? " lb-clickable" : ""}`}
                data-app-tooltip={canView ? `View ${r.profile.name}'s profile` : undefined}
                onClick={canView && !isMe ? () => navigate({ page: "students", studentId: r.profile.id }) : undefined}
              >
                <span className={`rank r${i + 1}`}>{i + 1}</span>
                <Avatar profile={r.profile} size={30} />
                <span className="lb-name">
                  {r.profile.name}
                  <span className="mini-note">{isMe ? "You" : "Classmate"}</span>
                </span>
                <span className="lb-xp">{r.xp} XP</span>
              </li>
              );
            })}
          </ol>
        )}
        {myIndex >= 0 && !classScoresError && (
          <p className="mini-note">
            You are ranked #{myIndex + 1} of {rows.length} — keep going!
          </p>
        )}
        <p className="mini-note">
          XP comes from real recorded work only: quizzes at 80%+ (50, perfect 75 — halved when the
          pass needed retakes), marked written exercises (60–90), POE uploads (20), signed
          registers (15) and evidence-backed activities (25). Ticking stages by hand earns nothing.
        </p>
      </div>
    </>
  );
}
