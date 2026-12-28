import { useEffect, useState } from "react";
import { Icon } from "../icons";
import type { Profile, Route } from "../types";
import { isAdminRole, isStaff, isCompanyAdministrator, profileRoleLabel, COMPANY_ADMIN_PAGES } from "../types";
import type { ProgressState } from "../types";
import { isInstalled, installHelpMessage, onInstallChange, promptInstall } from "../lib/install";
import { AlertModal } from "./Modal";
import { isAssignedStaff, staffRolesForProfile, useAssignments } from "../lib/assignments";
import "./sidebar-compact.css";

// Sentence case: first letter uppercased, subsequent words lowercased, but
// leave all-uppercase tokens (acronyms like LAN, SAQA, IT) untouched.
function toSentenceCase(s: string): string {
  const parts = s.split(/(\s+|[/&,\-])/);
  let seenFirst = false;
  return parts
    .map((tok) => {
      if (!tok.trim() || /^[/&,\-]$/.test(tok)) return tok;
      const isAcronym = tok.length > 1 && tok === tok.toUpperCase() && /[A-Z]/.test(tok);
      if (isAcronym) {
        seenFirst = true;
        return tok;
      }
      const lower = tok.toLowerCase();
      if (!seenFirst) {
        seenFirst = true;
        return lower.charAt(0).toUpperCase() + lower.slice(1);
      }
      return lower;
    })
    .join("");
}

interface Props {
  collapsed: boolean;
  route: Route;
  progress: ProgressState;
  profile: Profile;
  navigate: (r: Route) => void;
}

export function Sidebar({ collapsed, route, profile, navigate }: Props) {
  const isPrivileged = isStaff(profile.role);
  const assignments = useAssignments();
  const staffRoles = staffRolesForProfile(profile, assignments);
  const [installed, setInstalled] = useState(isInstalled);
  const [installMsg, setInstallMsg] = useState<string | null>(null);
  useEffect(() => onInstallChange(() => setInstalled(isInstalled())), []);

  async function onInstallClick() {
    if (await promptInstall()) return;
    setInstallMsg(installHelpMessage());
  }

  const learningNav = [
    { page: "attendance" as const, icon: "clipboard", label: "Attendance Register" },
    { page: "dashboard" as const, icon: "dashboard", label: "Dashboard" },
    ...(isAdminRole(profile.role) ? [{ page: "adminDashboard" as const, icon: "chart", label: "Admin Overview" }] : []),
    ...(isAdminRole(profile.role) ? [{ page: "evidenceRegister" as const, icon: "briefcase", label: "Client Portal" }] : []),
    { page: "course" as const, icon: "book", label: "My Course" },
    { page: "progress" as const, icon: "trend", label: isPrivileged ? "Cohort Progress" : "Progress" },
      { page: "community" as const, icon: "network", label: "Community & Support" },
      { page: "chat" as const, icon: "message", label: "Chat" },
      { page: "memories" as const, icon: "image", label: "Gallery" },
      { page: "poe" as const, icon: "folder", label: "Portfolio of Evidence" },
      { page: "onboarding" as const, icon: "certificate", label: "Qualification Packs" },
      { page: "checklist" as const, icon: "checklist", label: "Appendix C Checklist" },
      { page: "sectiond" as const, icon: "document", label: "Section D Declaration" },
      { page: "forms" as const, icon: "editSquare", label: "Forms" },
    ...(isPrivileged
      ? [
          {
            page: "students" as const,
            icon: "people",
            label: isAdminRole(profile.role) ? "Users" : "Students",
          },
        ]
      : [
          {
            page: "students" as const,
            icon: "people",
            label: "Enrolled Learners",
          },
        ]),
    ...(isPrivileged
      ? [
          { page: "trackerReport" as const, icon: "clock", label: "Programme Delivery Tracker" },
          ...(isAdminRole(profile.role) ? [
          { page: "reports" as const, icon: "robot", label: "AI Assistant" },
          ] : []),
        ]
      : []),
      { page: "calendar" as const, icon: "calendar", label: "Training Calendar" },
      { page: "voting" as const, icon: "checkCircle", label: "Voting Station" },
  ];
  const assessorNav = [
    { page: "progress" as const, icon: "trend", label: "Cohort Progress" },
    { page: "poe" as const, icon: "folder", label: "Portfolio of Evidence" },
    { page: "trackerReport" as const, icon: "clock", label: "Programme Delivery Tracker" },
  ];
  const moderatorNav = [
    { page: "progress" as const, icon: "trend", label: "Cohort Progress" },
    { page: "poe" as const, icon: "folder", label: "Portfolio of Evidence" },
    { page: "trackerReport" as const, icon: "clock", label: "Moderation Queue" },
  ];
  const navGroups = [
    ...(staffRoles.has("Facilitator") || isAdminRole(profile.role) ? [learningNav] : []),
    ...(staffRoles.has("Assessor") ? [assessorNav] : []),
    ...(staffRoles.has("Moderator") ? [moderatorNav] : []),
  ];
  const defaultNav = isAssignedStaff(profile) && navGroups.length
      ? navGroups.flat().filter((item, index, items) => items.findIndex(candidate => candidate.page === item.page) === index)
      : learningNav;
  const companyAdmin = isCompanyAdministrator(profile);
  const nav = companyAdmin ? learningNav.filter(item => COMPANY_ADMIN_PAGES.includes(item.page) && item.page !== 'adminDashboard').map(item => ({ ...item, label: item.page === 'students' ? 'Users and cohorts' : item.label })) : defaultNav;

  const navigationSections = [
    { label: "Workspace", pages: ["dashboard", "adminDashboard", ...(companyAdmin ? ['progress'] : []), "attendance", "calendar"] },
    { label: "Learning", pages: companyAdmin ? [] : ["course", "progress", "poe", "onboarding", "checklist", "sectiond", "forms"] },
    { label: "Connect", pages: ["community", "chat", "memories", "voting"] },
    { label: "Management", pages: ["students", "evidenceRegister", "trackerReport", "reports"] },
  ].map(section => ({ ...section, items: section.pages.flatMap(page => nav.filter(item => item.page === page)) }))
    .filter(section => section.items.length > 0);

  return (
    <nav className={`sidebar${collapsed ? " collapsed" : ""}`} aria-label="Main navigation">
      <div className="sidebar-scroll">
        {navigationSections.map(section => <div className="side-section" key={section.label}>
          {!collapsed && <div className="side-label">{section.label}</div>}
          {section.items.map((n) => (
            <button
              key={n.page}
              data-page={n.page}
              className={`side-item${route.page === n.page ? " active" : ""}`}
              aria-label={n.label}
              aria-current={route.page === n.page ? "page" : undefined}
              onClick={() => navigate({ page: n.page })}
              data-app-tooltip={n.label}
            >
              <span className="ico">
                <Icon name={n.icon} />
              </span>
              {!collapsed && <span className="txt">{n.label}</span>}
            </button>
          ))}
        </div>)}

      </div>

      <div className="sidebar-footer">
        {!installed && (
          <button
            className="side-item install-app"
            aria-label="Install App"
            data-app-tooltip="Install ITSS Learn on this device — works offline once installed"
            onClick={() => void onInstallClick()}
          >
            <span className="ico">
              <Icon name="cloudDownload" />
            </span>
            {!collapsed && <span className="txt">Install App</span>}
          </button>
        )}
        <button
          className={`side-item${route.page === "profile" ? " active" : ""}`}
          aria-label={`${profile.name}, view profile`}
          aria-current={route.page === "profile" ? "page" : undefined}
          data-app-tooltip={`${profile.name} · ${profileRoleLabel(profile)} — view profile`}
          onClick={() => navigate({ page: "profile" })}
        >
          <span className="ico">
            <Icon name="person" />
          </span>
          {!collapsed && <span className="txt">{profile.name}</span>}
          {!collapsed && <span className="badge">{profileRoleLabel(profile)}</span>}
        </button>
      </div>
      {installMsg && <AlertModal message={installMsg} onClose={() => setInstallMsg(null)} />}
    </nav>
  );
}
