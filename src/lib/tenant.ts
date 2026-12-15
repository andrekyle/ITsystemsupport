export type TenantId = "investec" | "discovery" | "mpact";

export interface TenantBrand {
  id: TenantId;
  name: string;
  location: string;
  appName: string;
  logo: string | null;
  logoDark?: string | null;
  accent: string;
  superUserName: string;
  superUserEmail: string;
}

export const TENANTS: Record<TenantId, TenantBrand> = {
  mpact: {
    id: "mpact",
    name: "Mpact",
    location: "South Africa",
    appName: "Mpact Client Portal",
    logo: "/logos/mpact.svg",
    accent: "#9dc434",
    superUserName: "Andre Snell",
    superUserEmail: "andresnell29@gmail.com",
  },
  investec: {
    id: "investec",
    name: "Investec",
    location: "Sandton",
    appName: "Eruditio eLearning",
    logo: "/logos/investec.svg",
    accent: "#007cc3",
    superUserName: "Andre Snell",
    superUserEmail: "andresnell29@gmail.com",
  },
  discovery: {
    id: "discovery",
    name: "Discovery",
    location: "Sandton",
    appName: "Discovery Learn",
    logo: "/discovery/FullLighmode.svg",
    logoDark: "/discovery/Full%20Darkmode%20Logo.svg",
    accent: "#e51b35",
    superUserName: "Andre Snell",
    superUserEmail: "ad4snell@gmail.com",
  },
};

function configuredTenant(): TenantId {
  // Presentation-only alias: keep the Investec client account/data scope while
  // exposing a Discovery-labelled URL for demonstrations.
  if (/^\/clients\/discovery-demo(?:\/|$)/.test(window.location.pathname)) return "investec";
  if (/^\/clients\/honor(?:\/|$)/.test(window.location.pathname)) return "mpact";
  const client = window.location.pathname.match(/^\/clients\/(investec|discovery|mpact)(?:\/|$)/)?.[1];
  if (client === "discovery" || client === "investec" || client === "mpact") return client;
  const env = String(import.meta.env.VITE_TENANT ?? "").toLowerCase();
  if (env === "discovery") return "discovery";
  if (env === "investec") return "investec";
  const host = window.location.hostname.toLowerCase();
  if (host.includes("discovery")) return "discovery";
  const query = new URLSearchParams(window.location.search).get("tenant")?.toLowerCase();
  return query === "discovery" ? "discovery" : "investec";
}

// HONOR is a presentation alias; authentication and records remain scoped to MPACT.
export const HONOR_BRAND: TenantBrand = {
  ...TENANTS.mpact, name: "HONOR", appName: "HONOR Client Portal",
  logo: "/logos/honor.svg", accent: "#111111",
};
export const TENANT_ID = configuredTenant();
export const TENANT = /^\/clients\/honor(?:\/|$)/.test(window.location.pathname)
  ? HONOR_BRAND : TENANTS[TENANT_ID];

export function authTenant(user: { app_metadata?: Record<string, unknown>; user_metadata?: Record<string, unknown> }): string | null {
  return String(user.app_metadata?.tenant_id ?? user.user_metadata?.tenant_id ?? "") || null;
}

