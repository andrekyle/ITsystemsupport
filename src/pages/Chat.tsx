import { LoadingIndicator } from "../components/LoadingIndicator";
import { canSeeCourse, canSeeProfile, useAssignments } from "../lib/assignments";
import "./chat-sidebar.css";
import { activeCourseId } from "../data/courses";
import { useEffect, useMemo, useRef, useState, Fragment } from "react";
import { Icon } from "../icons";
import type { Profile, Route } from "../types";
import { isStaff } from "../types";
import {
  broadcastChatMessage,
  deleteChatThread,
  loadProfiles,
  useChat,
  useChatThreads,
  type ChatMessage,
  type ChatThreadInfo,
} from "../store";
import { fetchChatPeers, fetchCloudDirectory, fetchSuperUserAuthId, getCachedDirectory, getCachedSuperUserAuthId } from "../lib/directory";
import type { CloudDirectory } from "../lib/directory";
import { Avatar, initials } from "../components/Avatar";
import { AlertModal, ConfirmModal, Modal } from "../components/Modal";
import { supabase } from "../lib/supabase";
import { logAudit } from "../lib/audit";
import { ensureNotifyPermission } from "../lib/notify";
import { autoGrowTextarea } from "../lib/autoGrow";
import { Em, emojiText } from "../lib/emoji";
import { ChatGroupSidebar, ChatGroupConversation } from '../components/ChatGroups';
import type { ChatGroup } from '../lib/chatGroups';
import { canViewActivity } from '../lib/activityVisibility';

/** quick-pick emojis for the composer — kept professional for a learning platform */
const COMPOSER_EMOJIS = [
  "😀", "😂", "😊", "😎", "🤔", "😢", "🥳",
  "👍", "🙏", "👏", "💪", "🤝", "👋", "⭐",
  "🎉", "✅", "❌", "☕", "📚", "💻", "🎓",
];

/**
 * Direct messages and private groups for authorized course contacts, with a
 * separate administrator room whose membership is enforced by the server.
 *
 * All identities are cloud identities: the sidebar lists every account that
 * has signed in to Supabase (via `cloud.profiles`) and the sender of every
 * message is resolved through their `sender_user_id` (auth uid) — the
 * canonical identity. Selectable contacts still come from authorized cloud
 * records; local profiles are used only as display aliases for historical
 * threads whose participants are no longer in the current contact filter.
 */
export function ChatPage({
  profile,
  route,
  navigate,
}: {
  profile: Profile;
  route: Route;
  navigate: (r: Route) => void;
}) {
  const assignments = useAssignments();
  const courseId = activeCourseId();
  const isSuper = profile.role === "Super User";
  const staff = isStaff(profile.role);

  // Seed from the cached directory so reopening the page never flashes
  // "unknown" profiles while the fresh copy loads.
  const [cloud, setCloud] = useState<CloudDirectory | null>(getCachedDirectory());
  const [superUid, setSuperUid] = useState<string | undefined>(getCachedSuperUserAuthId());
  const [classmates, setClassmates] = useState<Profile[]>([]);
  const [classmatesLoading, setClassmatesLoading] = useState(false);
  const [classmatesError, setClassmatesError] = useState("");
  // Bump every ~30s so the "online now" dots (derived from lastLogin) refresh.
  const [presenceTick, setPresenceTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = () => {
      void fetchCloudDirectory().then((d) => {
        if (alive && d) setCloud(d);
      });
    };
    load();
    void fetchSuperUserAuthId().then((uid) => {
      if (alive && uid) setSuperUid(uid);
    });
    const refresh = window.setInterval(() => {
      if (!alive) return;
      load();
      setPresenceTick((n) => n + 1);
    }, 30_000);
    return () => {
      alive = false;
      window.clearInterval(refresh);
    };
  }, []);

  useEffect(() => {
    if (profile.role !== "Learner") {
      setClassmates([]);
      setClassmatesLoading(false);
      setClassmatesError("");
      return;
    }
    let alive = true;
    setClassmates([]);
    setClassmatesLoading(true);
    setClassmatesError("");
    const chatCourseId = courseId === "itss" ? "itssinvestec2026" : courseId;
    void fetchChatPeers(chatCourseId)
      .then((peers) => {
        if (alive) setClassmates(peers);
      })
      .catch((error) => {
        console.error("Could not load same-cohort chat peers:", error);
        if (alive) setClassmatesError("Could not load classmates. Ask your administrator to check the chat setup.");
      })
      .finally(() => {
        if (alive) setClassmatesLoading(false);
      });
    return () => { alive = false; };
  }, [profile.id, profile.cloudUserId, profile.role, courseId]);

  // Someone is "online now" if their last-online stamp landed in the last 5
  // minutes (App.tsx re-touches it every 4 minutes while the app is open).
  const isOnline = (p: Profile): boolean => {
    if (!canViewActivity(profile, p, superUid, cloud?.owners[p.id])) return false;
    if (p.id === profile.id) return true; // you're always online in your own view
    if (!p.lastLogin) return false;
    return Date.now() - Date.parse(p.lastLogin) < 5 * 60_000;
  };
  // reference presenceTick so lint / memoization treats the closure as
  // depending on it — the value doesn't matter, only the re-render trigger
  void presenceTick;

  /** Chat contacts available to this viewer (excluding self). */
  const people = useMemo<Profile[]>(() => {
    const source = profile.role === "Learner"
      ? [...classmates, ...(cloud?.profiles ?? []).filter((p) => isStaff(p.role))]
      : cloud?.profiles ?? [];
    const all = source
      .filter((p) => p.id !== profile.id && canSeeProfile(profile, p, assignments))
      .filter((p) => p.role !== "Learner" || (canSeeCourse(p, courseId, assignments) && (p.cohortId ?? "default") === (profile.cohortId ?? "default")))
      // learners only see other learners and staff — never other learners' chats
      .filter((p) => (staff ? true : p.role === "Learner" || isStaff(p.role)))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
    return all;
  }, [classmates, cloud, profile.id, profile.role, staff, courseId, profile.cohortId, JSON.stringify(assignments)]);

  /** Index by profile id AND by that profile's Supabase auth uid so we can
   *  resolve senders no matter which identifier a message carries. */
  const basePeopleByAny = useMemo(() => {
    const m = new Map<string, Profile>();
    // Identity lookup must be broader than the selectable contact list.
    // Super User can review historical conversations with people who have
    // since changed course/cohort or are no longer eligible for a new chat.
    for (const p of [...loadProfiles(), ...(cloud?.profiles ?? []), ...people]) {
      m.set(p.id, p);
      const authId = p.cloudUserId ?? cloud?.owners[p.id];
      if (authId) m.set(authId, p);
    }
    // include the viewer so their own bubbles render with their own avatar
    m.set(profile.id, profile);
    if (profile.cloudUserId) m.set(profile.cloudUserId, profile);
    return m;
  }, [people, cloud, profile]);

  const threads = useChatThreads(profile.cohortId);
  const peopleByAny = useMemo(() => {
    const mapped = new Map(basePeopleByAny);
    for (const thread of threads) {
      for (const authId of [thread.aId, thread.bId]) {
        if (mapped.has(authId)) continue;
        const matched = thread.participantProfileIds[authId]
          ?.map((profileId) => basePeopleByAny.get(profileId))
          .find((person): person is Profile => !!person);
        if (matched) mapped.set(authId, matched);
      }
    }
    return mapped;
  }, [basePeopleByAny, threads]);
  const threadIdentityByProfile = useMemo(() => {
    const identities = new Map<string, { name: string; at: number }>();
    for (const thread of threads) {
      for (const [authId, name] of Object.entries(thread.participantNames)) {
        identities.set(authId, { name, at: Number.MAX_SAFE_INTEGER });
      }
      for (const message of thread.messages) {
        const previous = identities.get(message.byId);
        const at = Date.parse(message.at);
        if (!previous || at > previous.at) {
          const identity = { name: message.by, at };
          identities.set(message.byId, identity);
          identities.set(message.bySenderAuthId, identity);
        }
      }
    }
    return identities;
  }, [threads]);
  const nameFor = (id: string): string =>
    id === profile.id || id === profile.cloudUserId ? profile.name
      : peopleByAny.get(id)?.name ?? threadIdentityByProfile.get(id)?.name ?? "Unknown";
  const viewerIds = new Set([profile.id, profile.cloudUserId].filter((id): id is string => !!id));
  for (const thread of threads) {
    for (const authId of [thread.aId, thread.bId]) {
      if (peopleByAny.get(authId) === profile || thread.participantProfileIds[authId]?.includes(profile.id)) {
        viewerIds.add(authId);
      }
    }
  }
  const isViewerId = (id: string) => viewerIds.has(id);

  // Filter to conversations relevant to the viewer:
  // - super user sees every conversation (moderation view)
  // - everyone else only sees their own conversations
  const visibleThreads = useMemo(
    () => (isSuper ? threads : threads.filter((t) =>
      (isViewerId(t.aId) || isViewerId(t.bId)) &&
      peopleByAny.has(isViewerId(t.aId) ? t.bId : t.aId))),
    [threads, isSuper, profile.id, profile.cloudUserId, peopleByAny]
  );

  const [openWith, setOpenWith] = useState<string | null>(null);
  const safeOpenWith = openWith && peopleByAny.has(openWith) ? openWith : null;
  /** open a person's profile — learners may only view learner profiles */
  const openProfile = (id: string) => {
    if (!staff) return;
    const p = peopleByAny.get(id);
    if (!p) return;
    navigate({ page: "students", studentId: p.id });
  };
  /** thread key of a third-party conversation the super user is monitoring */
  const [monitorKey, setMonitorKey] = useState<string | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<ChatGroup | null>(null);
  useEffect(() => { setSelectedGroup(null); }, [courseId, profile.id]);
  const monitorThread = useMemo(
    () => (monitorKey ? visibleThreads.find((t) => t.key === monitorKey) ?? null : null),
    [monitorKey, visibleThreads]
  );
  const [broadcasting, setBroadcasting] = useState(false);
  const [broadcastResult, setBroadcastResult] = useState<string | null>(null);

  /** Learners the current viewer may broadcast to — must have a Supabase
   *  auth uid attached (either stamped on their profile or in the owners map)
   *  so the message can be addressed with RLS. */
  const broadcastRecipients = useMemo(() => {
    if (!cloud) return [] as { profileId: string; authUserId: string; name: string }[];
    const out: { profileId: string; authUserId: string; name: string }[] = [];
    for (const p of people) {
      if (p.role !== "Learner") continue;
      const authId = p.cloudUserId ?? cloud.owners[p.id];
      if (!authId) continue;
      out.push({ profileId: p.id, authUserId: authId, name: p.name });
    }
    return out;
  }, [cloud, people]);

  async function submitBroadcast(body: string): Promise<void> {
    const sb = supabase;
    if (!sb) {
      setBroadcastResult("Cloud not available — cannot broadcast.");
      return;
    }
    const { data } = await sb.auth.getUser();
    const myAuthId = data.user?.id;
    if (!myAuthId) {
      setBroadcastResult("You must be signed in to broadcast.");
      return;
    }
    const n = await broadcastChatMessage(profile, myAuthId, broadcastRecipients, body);
    logAudit(profile, "qa.post", `Broadcast to ${n} learner${n === 1 ? "" : "s"}`);
    setBroadcasting(false);
    setBroadcastResult(
      n === 0
        ? "No message was sent — no learners with a cloud sign-in were reachable."
        : `Message delivered to ${n} learner${n === 1 ? "" : "s"}.`
    );
  }

  // deep-linkable ?studentId (reused from the shared Route)
  useEffect(() => {
    if (route.studentId && route.studentId !== profile.id &&
      peopleByAny.has(route.studentId)) setOpenWith(route.studentId);
  }, [route.studentId, profile.id, peopleByAny]);

  // Ask once for system-notification permission so incoming messages can
  // alert the user (sound/vibration/badge work without it).
  useEffect(() => {
    void ensureNotifyPermission();
  }, []);

  /** WhatsApp-style mobile navigation: list OR conversation, never both. */
  const hasOpen = !!(selectedGroup || monitorThread || safeOpenWith);
  const activeThread = safeOpenWith
    ? visibleThreads.find((thread) =>
        (isViewerId(thread.aId) && peopleByAny.get(thread.bId) === peopleByAny.get(safeOpenWith)) ||
        (isViewerId(thread.bId) && peopleByAny.get(thread.aId) === peopleByAny.get(safeOpenWith)))
    : undefined;
  const peerAuthUserId = activeThread
    ? (isViewerId(activeThread.aId) ? activeThread.bId : activeThread.aId)
    : undefined;
  const closeThread = () => {
    setSelectedGroup(null);
    setMonitorKey(null);
    setOpenWith(null);
    navigate({ page: "chat" });
  };

  return (
    <div className={`chat-page${hasOpen ? " has-open" : ""}`}>
      <div className={`chat-layout${hasOpen ? " has-open" : ""}`}>
        <aside className="chat-side card">
          <ChatGroupSidebar me={profile} people={people} course={courseId} selectedId={selectedGroup?.id} onSelect={group => { setMonitorKey(null); setOpenWith(null); setSelectedGroup(group); }} />
          <ChatSidebar
            viewer={profile}
            people={people}
            peopleByAny={peopleByAny}
            threads={visibleThreads}
            nameFor={nameFor}
            isOnline={isOnline}
            openWith={safeOpenWith}
            monitorKey={monitorKey}
            onBroadcast={
              staff && broadcastRecipients.length > 0 ? () => setBroadcasting(true) : undefined
            }
            broadcastCount={broadcastRecipients.length}
            onSelect={(id) => {
              setSelectedGroup(null);
              setMonitorKey(null);
              setOpenWith(id);
              navigate({ page: "chat", studentId: id });
            }}
            onMonitor={(key) => {
              setSelectedGroup(null);
              setOpenWith(null);
              setMonitorKey(key);
            }}
            onOpenProfile={openProfile}
            canOpenProfile={staff}
            peopleLoading={profile.role === "Learner" && classmatesLoading}
            peopleError={profile.role === "Learner" ? classmatesError : ""}
          />
        </aside>
        <section className="chat-main card">
          {selectedGroup ? <ChatGroupConversation key={`${selectedGroup.id}:${profile.id}`} group={selectedGroup} me={profile} people={people} onBack={closeThread} /> : monitorThread ? (
            <MonitorThread thread={monitorThread} me={profile} nameFor={nameFor} peopleByAny={peopleByAny} onOpenProfile={openProfile} onBack={closeThread} />
          ) : safeOpenWith ? (
            <ChatThread
              me={profile}
              otherId={safeOpenWith}
              other={peopleByAny.get(safeOpenWith)}
              peopleByAny={peopleByAny}
              nameFor={nameFor}
              cloud={cloud}
              superUid={superUid}
              peerAuthUserId={peerAuthUserId}
              isOnline={isOnline}
              onOpenProfile={openProfile}
              canOpenProfile={staff}
              onBack={closeThread}
            />
          ) : (
            <div className="chat-empty">
              <Icon name="chat" size={28} />
              <p className="muted" style={{ marginTop: 10 }}>
                Choose someone from the left to start a conversation.
              </p>
            </div>
          )}
        </section>
      </div>
      {broadcasting && (
        <BroadcastModal
          recipientCount={broadcastRecipients.length}
          onCancel={() => setBroadcasting(false)}
          onSend={submitBroadcast}
        />
      )}
      {broadcastResult && (
        <AlertModal message={broadcastResult} onClose={() => setBroadcastResult(null)} />
      )}
    </div>
  );
}

function BroadcastModal({
  recipientCount,
  onCancel,
  onSend,
}: {
  recipientCount: number;
  onCancel: () => void;
  onSend: (body: string) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const canSend = text.trim().length > 0 && !sending;
  return (
    <Modal
      title={`Message all learners (${recipientCount})`}
      onClose={sending ? () => undefined : onCancel}
      actions={
        <>
          <button className="btn ghost" onClick={onCancel} disabled={sending}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={!canSend}
            onClick={async () => {
              setSending(true);
              await onSend(text.trim());
              setSending(false);
            }}
          >
            <Icon name="chevronRight" size={16} /> {sending ? "Sending…" : "Send to all"}
          </button>
        </>
      }
    >
      <p style={{ marginTop: 0 }}>
        The same message is delivered privately to every learner who has signed in with their
        cloud account. Each learner sees it in their own conversation with you.
      </p>
      <textarea
        ref={(el) => autoGrowTextarea(el)}
        rows={5}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onInput={(e) => autoGrowTextarea(e.currentTarget)}
        placeholder="Write a message to the class…"
        style={{ width: "100%", padding: 10, borderRadius: 6, border: "1px solid var(--border)", background: "var(--surface)", color: "var(--ink)", fontFamily: "inherit", fontSize: 13.5, resize: "none", overflowY: "hidden" }}
        autoFocus
      />
    </Modal>
  );
}

function ChatSidebar({
  viewer,
  people,
  peopleByAny,
  threads,
  nameFor,
  isOnline,
  openWith,
  monitorKey,
  onSelect,
  onMonitor,
  onOpenProfile,
  canOpenProfile,
  peopleLoading,
  peopleError,
  onBroadcast,
  broadcastCount = 0,
}: {
  viewer: Profile;
  people: Profile[];
  peopleByAny: Map<string, Profile>;
  threads: ChatThreadInfo[];
  nameFor: (id: string) => string;
  isOnline: (p: Profile) => boolean;
  openWith: string | null;
  monitorKey: string | null;
  onSelect: (otherId: string) => void;
  onMonitor: (threadKey: string) => void;
  onOpenProfile: (profileId: string) => void;
  canOpenProfile: boolean;
  peopleLoading: boolean;
  peopleError: string;
  onBroadcast?: () => void;
  broadcastCount?: number;
}) {
  const isSuper = viewer.role === "Super User";
  const [tab, setTab] = useState<"threads" | "people">("threads");
  const [query, setQuery] = useState("");
  const [deleting, setDeleting] = useState<ChatThreadInfo | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const q = query.trim().toLowerCase();
  const viewerIds = new Set([viewer.id, viewer.cloudUserId].filter((id): id is string => !!id));
  for (const thread of threads) {
    for (const authId of [thread.aId, thread.bId]) {
      if (thread.participantProfileIds[authId]?.includes(viewer.id)) viewerIds.add(authId);
    }
  }

  const threadRows = threads
    .map((t) => {
      const otherId = viewerIds.has(t.aId) ? t.bId : viewerIds.has(t.bId) ? t.aId : t.aId; // for super user viewing 3rd-party chats, show first party
      return { thread: t, otherId };
    })
    .filter((r) => {
      if (!q) return true;
      const a = nameFor(r.thread.aId).toLowerCase();
      const b = nameFor(r.thread.bId).toLowerCase();
      const body = r.thread.latest?.body.toLowerCase() ?? "";
      return a.includes(q) || b.includes(q) || body.includes(q);
    });

  const peopleRows = people.filter((p) => !q || p.name.toLowerCase().includes(q));

  return (
    <>
      <div className="chat-side-head">
        <div className="chat-tabs" role="group" aria-label="Chat views">
          <button
            className={`btn ghost sm${tab === "threads" ? " active" : ""}`}
            aria-pressed={tab === "threads"}
            onClick={() => setTab("threads")}
          >
            <Icon name="chat" size={14} /> {isSuper ? "All chats" : "Conversations"}
          </button>
          <button
            className={`btn ghost sm${tab === "people" ? " active" : ""}`}
            aria-pressed={tab === "people"}
            onClick={() => setTab("people")}
          >
            <Icon name="people" size={14} /> New chat
          </button>
          {onBroadcast && (
            <button
              className="btn ghost sm chat-broadcast-btn"
              onClick={onBroadcast}
              data-app-tooltip={`Send one message to every learner (${broadcastCount})`}
            >
              <Icon name="people" size={14} /> Message all ({broadcastCount})
            </button>
          )}
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <input
            value={query}
            aria-label={tab === "threads" ? "Search chats" : "Search people"}
            placeholder={tab === "threads" ? "Search chats…" : "Search people…"}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>
      <div className="chat-side-list">
        {tab === "threads" ? (
          threadRows.length === 0 ? (
            <p className="mini-note" style={{ padding: 12 }}>
              No conversations yet — open the New chat tab to start one.
            </p>
          ) : (
            threadRows.map(({ thread }) => (
              <ChatThreadRow
                key={thread.key}
                thread={thread}
                viewer={viewer}
                peopleByAny={peopleByAny}
                nameFor={nameFor}
                isOnline={isOnline}
                openWith={openWith}
                monitorKey={monitorKey}
                onSelect={onSelect}
                onMonitor={onMonitor}
                onDelete={isSuper ? () => setDeleting(thread) : undefined}
              />
            ))
          )
        ) : peopleRows.length === 0 ? (
          <p className="mini-note" style={{ padding: 12 }}>
            {q
              ? "No matching people."
              : peopleLoading
                ? <LoadingIndicator label="Loading classmates…" />
                : peopleError || (viewer.role === "Learner" ? "No classmates found in this cohort." : "No matching people.")}
          </p>
        ) : (
          peopleRows.map((p) => (
            <button
              key={p.id}
              className={`chat-row${openWith === p.id ? " active" : ""}`}
              onClick={() => onSelect(p.id)}
            >
              <span
                className={`chat-avatar${canOpenProfile ? " chat-avatar-link" : ""}`}
                data-app-tooltip={canOpenProfile ? `View ${p.name}'s profile` : undefined}
                onClick={canOpenProfile ? (e) => {
                    e.stopPropagation();
                    onOpenProfile(p.id);
                  } : undefined}
              >
                <Avatar profile={p} size={48} />
                {isOnline(p) && <span className="presence-dot" data-app-tooltip="Online now" />}
              </span>
              <span className="chat-row-name">
                <strong>{p.name}</strong>
                <span className="mini-note">
                  {isOnline(p) ? <span className="presence-label">Online now · </span> : null}
                  {p.role}
                </span>
              </span>
            </button>
          ))
        )}
      </div>
      {deleting && (
        <ConfirmModal
          title="Delete this conversation?"
          message={
            <>
              <p>
                All messages between <strong>{nameFor(deleting.aId)}</strong> and{" "}
                <strong>{nameFor(deleting.bId)}</strong> will be permanently removed for
                everyone.
              </p>
              <p style={{ marginTop: 8, fontSize: 13, color: "var(--ink-3)" }}>
                This cannot be undone.
              </p>
            </>
          }
          confirmLabel={deleteBusy ? "Deleting…" : "Delete conversation"}
          cancelLabel="Cancel"
          danger
          onCancel={() => (deleteBusy ? undefined : setDeleting(null))}
          onConfirm={async () => {
            if (deleteBusy) return;
            setDeleteBusy(true);
            const ok = await deleteChatThread(deleting.messages.map((m) => m.id));
            setDeleteBusy(false);
            if (ok) {
              logAudit(viewer, "qa.delete", `Deleted chat between ${nameFor(deleting.aId)} and ${nameFor(deleting.bId)}`);
              setDeleting(null);
            }
          }}
        />
      )}
    </>
  );
}

function ChatThreadRow({
  thread,
  viewer,
  peopleByAny,
  nameFor,
  isOnline,
  openWith,
  monitorKey,
  onSelect,
  onMonitor,
  onDelete,
}: {
  thread: ChatThreadInfo;
  viewer: Profile;
  peopleByAny: Map<string, Profile>;
  nameFor: (id: string) => string;
  isOnline: (p: Profile) => boolean;
  openWith: string | null;
  monitorKey: string | null;
  onSelect: (otherId: string) => void;
  onMonitor: (threadKey: string) => void;
  onDelete?: () => void;
}) {
  const isSuper = viewer.role === "Super User";
  const viewerIds = new Set([viewer.id, viewer.cloudUserId].filter((id): id is string => !!id));
  for (const authId of [thread.aId, thread.bId]) {
    if (thread.participantProfileIds[authId]?.includes(viewer.id)) viewerIds.add(authId);
  }
  const involves = viewerIds.has(thread.aId) || viewerIds.has(thread.bId);
  // For your own chats, the "other party" is the one that isn't you.
  // For super-user moderation view, clicking opens the read-only thread.
  const otherId = involves
    ? viewerIds.has(thread.aId)
      ? thread.bId
      : thread.aId
    : thread.aId;
  const bothLabel = `${nameFor(thread.aId)} · ${nameFor(thread.bId)}`;
  const viewerThreadId = [thread.aId, thread.bId].find((id) => viewerIds.has(id));
  const unread = involves ? thread.unreadFor(viewerThreadId ?? viewer.cloudUserId ?? viewer.id) : 0;
  const preview = thread.latest?.body ?? "";
  const otherProfile = peopleByAny.get(otherId) ?? thread.participantProfileIds[otherId]
    ?.map((profileId) => peopleByAny.get(profileId))
    .find((person): person is Profile => !!person);
  const otherOnline = otherProfile ? isOnline(otherProfile) : false;
  const active = involves ? openWith === otherId : monitorKey === thread.key;
  return (
    <div className="chat-row-wrap">
      <button
        className={`chat-row${active ? " active" : ""}${unread ? " has-unread" : ""}`}
        onClick={() => (involves ? onSelect(otherId) : onMonitor(thread.key))}
        data-app-tooltip={isSuper && !involves ? "Open read-only monitoring view" : undefined}
      >
        <span className="chat-avatar">
          {otherProfile ? (
            <Avatar profile={otherProfile} size={48} />
          ) : (
            <span className="avatar" style={{ width: 48, height: 48, fontSize: 19 }}>
              {initials(involves ? nameFor(otherId) : nameFor(thread.aId))}
            </span>
          )}
          {involves && otherOnline && <span className="presence-dot" data-app-tooltip="Online now" />}
        </span>
        <span className="chat-row-name">
          <strong>
            {involves ? nameFor(otherId) : bothLabel}
            {isSuper && !involves && (
              <span className="chat-mon-tag" data-app-tooltip="A conversation between two other people — you see it as the Super User">
                monitoring
              </span>
            )}
          </strong>
          <span className="mini-note chat-preview">
            {thread.latest ? (
              <>
                {thread.latest.by === viewer.name ? "You" : thread.latest.by}:{" "}
                {emojiText(preview, 15)}
              </>
            ) : (
              "No messages yet"
            )}
          </span>
        </span>
        <span className="chat-row-meta">
          <span className="mini-note">{thread.latest ? fmtListWhen(thread.latest.at) : ""}</span>
          {unread > 0 && <span className="chat-unread">{unread}</span>}
        </span>
      </button>
      {onDelete && (
        <button
          type="button"
          className="chat-row-delete"
          data-app-tooltip="Delete this conversation"
          aria-label="Delete this conversation"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
        >
          <Icon name="close" size={14} />
        </button>
      )}
    </div>
  );
}

function ChatThread({
  me,
  otherId,
  other,
  peopleByAny,
  nameFor,
  cloud,
  superUid,
  peerAuthUserId,
  isOnline,
  onOpenProfile,
  canOpenProfile,
  onBack,
}: {
  me: Profile;
  otherId: string;
  other?: Profile;
  peopleByAny: Map<string, Profile>;
  nameFor: (id: string) => string;
  cloud: CloudDirectory | null;
  superUid?: string;
  peerAuthUserId?: string;
  isOnline: (p: Profile) => boolean;
  onOpenProfile: (profileId: string) => void;
  canOpenProfile: boolean;
  /** mobile: return to the conversation list */
  onBack: () => void;
}) {
  // Cloud-only identity resolution: the other party's Supabase auth user id
  // is either stamped on their cloud profile (`cloudUserId`) or listed in the
  // `owners` map returned with `fetchCloudDirectory`. Super-user fallback
  // covers the case where their cloud row hasn't propagated yet.
  const otherAuthUserId = useMemo(() => {
    if (other?.cloudUserId) return other.cloudUserId;
    if (cloud && other) {
      const link = cloud.owners[other.id];
      if (link) return link;
    }
    if (cloud) {
      const link = cloud.owners[otherId];
      if (link) return link;
    }
    if (peerAuthUserId) return peerAuthUserId;
    // Only the super user is dependably reachable via the admins table.
    if (other?.role === "Super User" && superUid) return superUid;
    return undefined;
  }, [cloud, other, otherId, peerAuthUserId, superUid]);

  const { messages, send, markRead, edit, react } = useChat(me, {
    profileId: other?.id ?? otherId,
    authUserId: otherAuthUserId,
    displayName: other?.name ?? nameFor(otherId),
  });
  const [text, setText] = useState("");
  const [selectedMsgId, setSelectedMsgId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  /** which conversation the initial jump-to-newest has already run for */
  const jumpedRef = useRef<string | null>(null);
  const composeRef = useRef<HTMLTextAreaElement | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const emojiWrapRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!emojiOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (!emojiWrapRef.current?.contains(e.target as Node)) setEmojiOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [emojiOpen]);
  /** insert at the caret so an emoji can join a half-written sentence */
  const insertEmoji = (emoji: string) => {
    const ta = composeRef.current;
    const start = ta?.selectionStart ?? text.length;
    const end = ta?.selectionEnd ?? start;
    setText(text.slice(0, start) + emoji + text.slice(end));
    requestAnimationFrame(() => {
      if (!ta) return;
      ta.focus();
      const pos = start + emoji.length;
      ta.setSelectionRange(pos, pos);
    });
  };
  // Re-fit the box when the text changes programmatically (cleared after
  // send) — typing itself is already handled by the textarea's onInput.
  // Also keyed on the recipient resolving: the long "Waiting for the
  // recipient…" placeholder wraps to two lines, and the box must shrink
  // back once the short "Write a message…" placeholder replaces it.
  useEffect(() => {
    autoGrowTextarea(composeRef.current, 120);
  }, [text, otherAuthUserId]);

  useEffect(() => {
    // Jump (no animation) to the newest message once, when a conversation is
    // opened. After that the position never moves automatically — incoming
    // or polled messages must not drag the reader down while they scroll up.
    if (messages.length > 0 && jumpedRef.current !== otherId) {
      jumpedRef.current = otherId;
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
    }
    // mark unread incoming messages as read on the server
    if (messages.some((m) => m.byId !== me.id && !m.read)) {
      void markRead();
    }
  }, [messages, otherId, me.id, markRead]);

  function submit() {
    const t = text.trim();
    if (!t) return;
    void send(me, t);
    logAudit(me, "qa.post", `Messaged ${nameFor(otherId)}`);
    setText("");
    // show the message you just sent (user-initiated, not an automatic scroll)
    requestAnimationFrame(() =>
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
    );
  }

  const canSend = !!otherAuthUserId;

  const showActivity = canViewActivity(me, other, superUid, other ? cloud?.owners[other.id] : undefined);
  const otherOnline = showActivity && other ? isOnline(other) : false;

  return (
    <>
      <header className="chat-head">
        <button type="button" className="chat-back icon-btn" onClick={onBack} aria-label="Back to conversations" data-app-tooltip="Back to conversations">
          <Icon name="chevronLeft" size={19} />
        </button>
        <button
          type="button"
          className="chat-head-person"
          data-app-tooltip={canOpenProfile ? `View ${other?.name ?? nameFor(otherId)}'s profile` : undefined}
          aria-disabled={!canOpenProfile}
          onClick={canOpenProfile ? () => onOpenProfile(otherId) : undefined}
        >
          {other && (
            <span className="chat-avatar">
              <Avatar profile={other} size={30} />
              {otherOnline && <span className="presence-dot" data-app-tooltip="Online now" />}
            </span>
          )}
          <span>
            <strong>{other?.name ?? nameFor(otherId)}</strong>
            <div className="mini-note">
              {otherOnline ? (
                <span className="presence-label">Online now</span>
              ) : showActivity && other?.lastLogin ? (
                <>last seen {fmtLastSeen(other.lastLogin)}</>
              ) : (
                other?.role ?? "Unknown role"
              )}
            </div>
          </span>
        </button>
        <span className="chat-head-role">{other?.role ?? ""}</span>
      </header>
      <div
        className="chat-messages"
        ref={scrollRef}
        onClick={(e) => {
          // WhatsApp-style: tapping the wallpaper deselects the bubble
          if (!(e.target as HTMLElement).closest(".chat-bubble")) setSelectedMsgId(null);
        }}
      >
        {!canSend && messages.length === 0 ? (
          <p className="mini-note" style={{ padding: 16, textAlign: "center" }}>
            This person hasn't signed in with their own cloud account yet — you can send them a
            message once they do (or once their email is linked in Users → Add User).
          </p>
        ) : messages.length === 0 ? (
          <p className="mini-note" style={{ padding: 16, textAlign: "center" }}>
            No messages yet — say hello.
          </p>
        ) : (
          messages.map((m, i) => {
            // Auth uid is the canonical sender identity. The map indexes cloud
            // profiles by BOTH auth uid AND profile id, so this single lookup
            // always finds the sender if we have their cloud record.
            const sender =
              peopleByAny.get(m.bySenderAuthId) ?? peopleByAny.get(m.byId) ?? other;
            const newDay = i === 0 || dayKey(messages[i - 1].at) !== dayKey(m.at);
            return (
              <Fragment key={m.id}>
                {newDay && <div className="chat-day-chip">{fmtDayChip(m.at)}</div>}
                <ChatBubble
                  msg={m}
                  me={me}
                  sender={sender}
                  onEdit={edit}
                  onReact={react}
                  onOpenProfile={canOpenProfile ? onOpenProfile : undefined}
                  selected={selectedMsgId === m.id}
                  onToggleSelect={() => setSelectedMsgId((p) => (p === m.id ? null : m.id))}
                />
              </Fragment>
            );
          })
        )}
      </div>
      <div className="chat-compose">
        <div className="chat-compose-pill">
          <div className="chat-emoji-wrap" ref={emojiWrapRef}>
            <button
              type="button"
              className="chat-emoji-btn"
              disabled={!canSend}
              aria-label="Insert an emoji"
              aria-expanded={emojiOpen}
              data-app-tooltip="Insert an emoji"
              onClick={() => setEmojiOpen((v) => !v)}
            >
              <Icon name="smile" size={26} strokeWidth={1.5} />
            </button>
            {emojiOpen && (
              <div className="chat-emoji-pop" role="menu" aria-label="Emojis">
                {COMPOSER_EMOJIS.map((e) => (
                  <button
                    key={e}
                    type="button"
                    className="chat-emoji-item"
                    onClick={() => insertEmoji(e)}
                  >
                    <Em ch={e} size={26} />
                  </button>
                ))}
              </div>
            )}
          </div>
          <textarea
            ref={composeRef}
            aria-label="Message"
            placeholder={canSend ? "Type a message" : "Waiting for the recipient to activate their account…"}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onInput={(e) => autoGrowTextarea(e.currentTarget, 120)}
            rows={1}
            disabled={!canSend}
          />
          <button
            className="chat-send-button"
            type="button"
            onClick={submit}
            disabled={!text.trim() || !canSend}
            data-app-tooltip={canSend ? "Send" : "Waiting for the recipient's cloud account"}
            aria-label="Send"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path fill="currentColor" d="M3.4 3.5a.7.7 0 0 0-1 .8L5 11l8 1-8 1-2.6 6.7a.7.7 0 0 0 1 .8l18-8a.55.55 0 0 0 0-1z" />
            </svg>
          </button>
        </div>
      </div>
    </>
  );
}

/** Read-only view of a conversation between two OTHER people — Super User
 *  moderation. Messages come straight off the polled thread list; there is no
 *  composer and nothing is marked as read on the participants' behalf. */
function MonitorThread({
  thread,
  me,
  nameFor,
  peopleByAny,
  onOpenProfile,
  onBack,
}: {
  thread: ChatThreadInfo;
  me: Profile;
  nameFor: (id: string) => string;
  peopleByAny: Map<string, Profile>;
  onOpenProfile: (profileId: string) => void;
  /** mobile: return to the conversation list */
  onBack: () => void;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  /** which thread the initial jump-to-newest has already run for */
  const jumpedRef = useRef<string | null>(null);
  useEffect(() => {
    // one-time jump to the newest message when the monitored thread opens;
    // later messages never move the reader's position
    if (thread.messages.length > 0 && jumpedRef.current !== thread.key) {
      jumpedRef.current = thread.key;
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
    }
  }, [thread.key, thread.messages.length]);
  const noEdit = async () => false;
  return (
    <>
      <header className="chat-head">
        <button type="button" className="chat-back icon-btn" onClick={onBack} aria-label="Back to conversations" data-app-tooltip="Back to conversations">
          <Icon name="chevronLeft" size={19} />
        </button>
        <span>
          <strong>
            {nameFor(thread.aId)} · {nameFor(thread.bId)}
          </strong>
          <div className="mini-note">
            Read-only monitoring — you can see this conversation because you are the Super User.
          </div>
        </span>
      </header>
      <div className="chat-messages" ref={scrollRef}>
        {thread.messages.map((m, i) => {
          const sender = peopleByAny.get(m.bySenderAuthId) ?? peopleByAny.get(m.byId);
          const newDay = i === 0 || dayKey(thread.messages[i - 1].at) !== dayKey(m.at);
          return (
            <Fragment key={m.id}>
              {newDay && <div className="chat-day-chip">{fmtDayChip(m.at)}</div>}
              <ChatBubble msg={m} me={me} sender={sender} onEdit={noEdit} onOpenProfile={onOpenProfile} />
            </Fragment>
          );
        })}
      </div>
    </>
  );
}

function ChatBubble({
  msg,
  me,
  sender,
  onEdit,
  onReact,
  onOpenProfile,
  selected,
  onToggleSelect,
}: {
  msg: ChatMessage;
  me: Profile;
  sender?: Profile;
  onEdit: (msgId: string, newBody: string, broadcastId?: string) => Promise<boolean>;
  /** react to a received message (👍/❤️, null clears) — omit for read-only views */
  onReact?: (msgId: string, reaction: string | null) => Promise<boolean>;
  /** open the sender's profile when their avatar is clicked */
  onOpenProfile?: (profileId: string) => void;
  /** WhatsApp-style: the reaction bar only shows on the selected bubble */
  selected?: boolean;
  onToggleSelect?: () => void;
}) {
  const mine = msg.byId === me.id;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(msg.body);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [editWidth, setEditWidth] = useState<string>();
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (editing) {
      setDraft(msg.body);
      // focus + move caret to end, and fit the box to the restored draft
      requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (el) {
          el.focus();
          el.selectionStart = el.selectionEnd = el.value.length;
          autoGrowTextarea(el);
        }
      });
    }
  }, [editing, msg.body]);

  async function save() {
    if (saving) return;
    const next = draft.trim();
    if (!next || next === msg.body) {
      setEditing(false);
      return;
    }
    setSaving(true);
    setSaveFailed(false);
    const ok = await onEdit(msg.id, next, msg.broadcastId);
    setSaving(false);
    if (ok) {
      setEditing(false);
    } else {
      setSaveFailed(true);
    }
  }

  const avatarProfile: Profile =
    sender ?? ({ id: msg.byId, name: msg.by, role: msg.role, createdAt: msg.at } as Profile);
  const avatarEl = (
    <span
      className={`chat-bubble-avatar${onOpenProfile ? " chat-avatar-link" : ""}`}
      data-app-tooltip={onOpenProfile ? `View ${avatarProfile.name}'s profile` : undefined}
      onClick={onOpenProfile ? () => onOpenProfile(avatarProfile.id) : undefined}
    >
      <Avatar profile={avatarProfile} size={28} />
    </span>
  );

  return (
    <div className={`chat-bubble-row${mine ? " mine" : ""}${editing ? " is-editing" : ""}`}>
      {!mine && avatarEl}
      <div
        ref={bubbleRef}
        style={editing ? { width: editWidth } : undefined}
        className={`chat-bubble${mine ? " mine" : ""}${selected ? " selected" : ""}`}
        onClick={
          !mine && onReact && onToggleSelect
            ? (e) => {
                // taps on the reaction buttons themselves must not re-toggle
                if ((e.target as HTMLElement).closest("button, textarea, a")) return;
                onToggleSelect();
              }
            : undefined
        }
      >
        {!mine && <div className="chat-bubble-by">{msg.by}</div>}
        {editing ? (
          <div className="chat-bubble-edit">
            <textarea
              aria-label="Edit message"
              disabled={saving}
              ref={(el) => {
                textareaRef.current = el;
                autoGrowTextarea(el);
              }}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onInput={(e) => autoGrowTextarea(e.currentTarget)}
              rows={1}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || saving) return;
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void save();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setEditing(false);
                }
              }}
            />
            <div className="chat-bubble-edit-actions">
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setEditing(false)}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => void save()}
                disabled={saving || !draft.trim()}
              >
                <Icon name="checkCircle" size={14} /> {saving ? "Saving…" : "Save"}
              </button>
            </div>
            {msg.broadcastId && (
              <div className="mini-note" style={{ marginTop: 4 }}>
                Broadcast message — saving updates every learner's copy.
              </div>
            )}
            {saveFailed && (
              <div className="mini-note" style={{ color: "var(--red)", marginTop: 4 }}>
                Could not save the edit — the change was not accepted by the server. Ask the
                administrator to re-run the database setup (supabase/schema.sql) so message
                editing is allowed.
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="chat-bubble-body">{emojiText(msg.body, 19)}</div>
            <div className="chat-bubble-at mini-note">
              <span className="chat-at-text">
                {fmtBubbleTime(msg.at)}
                {msg.editedAt && <span data-app-tooltip={`Edited ${fmtWhen(msg.editedAt)}`}> · edited</span>}
              </span>
              {mine && (
                <span
                  className={`chat-tick${msg.read ? " read" : ""}`}
                  data-app-tooltip={msg.read ? "Read" : "Delivered"}
                  aria-label={msg.read ? "Read" : "Delivered"}
                >
                  <Icon name="doubleCheck" size={15} strokeWidth={2} />
                </span>
              )}
            </div>
            {msg.reaction && (
              <span
                className="chat-bubble-reaction"
                data-app-tooltip={mine ? "They reacted to your message" : "Your reaction"}
              >
                <Em ch={msg.reaction} size={14} />
              </span>
            )}
            {!mine && onReact && (
              <div className="chat-react-btns" role="group" aria-label="React to this message">
                {(["👍", "😊", "😂", "😎", "😢"] as const).map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    className={`chat-react-btn${msg.reaction === emoji ? " on" : ""}`}
                    data-app-tooltip={
                      msg.reaction === emoji
                        ? "Remove your reaction"
                        : {
                            "👍": "Like this message",
                            "😊": "Happy",
                            "😂": "Laughing",
                            "😎": "Cool",
                            "😢": "Sad",
                          }[emoji]
                    }
                    aria-pressed={msg.reaction === emoji}
                    onClick={() => void onReact(msg.id, msg.reaction === emoji ? null : emoji)}
                  >
                    <Em ch={emoji} size={17} />
                  </button>
                ))}
              </div>
            )}
            {mine && (
              <button
                type="button"
                className="chat-bubble-edit-btn"
                data-app-tooltip="Edit this message"
                aria-label="Edit this message"
                onClick={() => {
                  if (bubbleRef.current) setEditWidth(getComputedStyle(bubbleRef.current).width);
                  setSaveFailed(false);
                  setEditing(true);
                }}
              >
                <Icon name="design" size={12} />
              </button>
            )}
          </>
        )}
      </div>
      {mine && avatarEl}
    </div>
  );
}

function fmtWhen(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const time = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  if (sameDay) return time;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate();
  if (isYesterday) return `Yesterday · ${time}`;
  return `${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })} · ${time}`;
}

/** WhatsApp-style list timestamp: time today, “Yesterday”, weekday within a week, then a date. */
function fmtListWhen(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dayDiff = Math.round((startOfDay(now) - startOfDay(d)) / 86400000);
  if (dayDiff <= 0) return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  if (dayDiff === 1) return "Yesterday";
  if (dayDiff < 7) return d.toLocaleDateString(undefined, { weekday: "long" });
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** In-bubble timestamp — WhatsApp shows only the time (the day chip gives the date). */
function fmtBubbleTime(iso: string): string {
  return new Date(iso)
    .toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
    .toLowerCase();
}

/** WhatsApp-style last-seen stamp: “today at 10:43 am”, “yesterday at …”, then dates. */
function fmtLastSeen(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dayDiff = Math.round((startOfDay(now) - startOfDay(d)) / 86400000);
  const time = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }).toLowerCase();
  if (dayDiff <= 0) return `today at ${time}`;
  if (dayDiff === 1) return `yesterday at ${time}`;
  if (dayDiff < 7) return `${d.toLocaleDateString(undefined, { weekday: "long" })} at ${time}`;
  return `${d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })} at ${time}`;
}

/** Calendar-day grouping key for the date-divider chips. */
function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** Label on a date-divider chip: Today / Yesterday / weekday / full date. */
function fmtDayChip(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dayDiff = Math.round((startOfDay(now) - startOfDay(d)) / 86400000);
  if (dayDiff <= 0) return "Today";
  if (dayDiff === 1) return "Yesterday";
  if (dayDiff < 7) return d.toLocaleDateString(undefined, { weekday: "long" });
  return d.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
}
