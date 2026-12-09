import { TENANT } from "./tenant";

// The public domain changes presentation only; tenant IDs still scope account data.
const eruditioDomain = ["eruditioelearning.co.za", "www.eruditioelearning.co.za"]
  .includes(window.location.hostname.toLowerCase());
export const ERUDITIO_LOGIN = eruditioDomain && !/^\/clients(?:\/|$)/.test(window.location.pathname);

export const LOGIN_BRAND = ERUDITIO_LOGIN
  ? { name: "Eruditio", appName: "Eruditio eLearning", logo: "/logos/eruditio.svg" }
  : TENANT;

export const LOGIN_GATE_CLASS = ERUDITIO_LOGIN
  ? "eruditio-gate"
  : `${TENANT.id}-gate`;
