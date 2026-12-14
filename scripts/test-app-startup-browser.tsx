import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import App from "../src/App";
import { AppErrorBoundary, prepareDashboardRecovery } from "../src/components/AppErrorBoundary";
import type { Route } from "../src/types";
import { unitPackSnapshot } from "../src/lib/unitStorage";

const root = createRoot(document.getElementById("fixture")!);
const errors: string[] = [];
const originalError = console.error;
console.error = (...args) => {
  if (args[0] === "ITSS Learn could not render") errors.push(String(args[1]));
  originalError(...args);
};
const tick = () => new Promise(resolve => setTimeout(resolve, 50));
async function test() {
  localStorage.setItem("itss.profiles", JSON.stringify([{ id: "startup-admin", name: "Startup Admin", role: "Super User", createdAt: "2026-12-11" }]));
  localStorage.setItem("itss.session", "startup-admin");
  for (const route of [
    { page: "dashboard" }, { page: "course" }, { page: "unit", unitId: "114046" },
    { page: "unit", unitId: "114074" }, { page: "unit", unitId: "deleted-unit" },
    { page: "students" }, { page: "reports" },
  ] as Route[]) {
    localStorage.setItem("itss.route", JSON.stringify(route));
    const url = new URL(window.location.href);
    url.searchParams.set("itssRoute", JSON.stringify(route));
    window.history.replaceState(route, "", url);
    flushSync(() => root.render(<StrictMode><AppErrorBoundary><App /></AppErrorBoundary></StrictMode>));
    for (let i = 0; i < 30; i++) {
      await tick();
      if (errors.length) throw Error(`${JSON.stringify(route)}: ${errors.join("; ")}`);
      if (document.querySelector(".app-shell") || document.querySelector(".sidebar")) break;
    }
    if (document.body.textContent?.includes("Let's get you back in")) throw Error(`Startup failed: ${JSON.stringify(route)}`);
    flushSync(() => root.render(null));
  }
  const preserved = {
    session: localStorage.getItem("itss.session"),
    profiles: localStorage.getItem("itss.profiles"),
  };
  localStorage.setItem("itss.progress.startup-admin", '{"units":{},"test":"preserve"}');
  function BrokenScreen(): never { throw Error("Saved screen failed during startup"); }
  flushSync(() => root.render(<AppErrorBoundary><BrokenScreen /></AppErrorBoundary>));
  if (!document.querySelector("details")?.textContent?.includes("Saved screen failed during startup")) throw Error("Crash details must be available");
  if (![...document.querySelectorAll("button")].some(button => button.textContent === "Open dashboard")) throw Error("A safe dashboard recovery must be available");
  prepareDashboardRecovery();
  const route = JSON.parse(new URLSearchParams(location.search).get("itssRoute")!);
  if (route.page !== "dashboard" || JSON.parse(localStorage.getItem("itss.route")!).page !== "dashboard") throw Error("Both startup route sources must recover");
  if (localStorage.getItem("itss.session") !== preserved.session || localStorage.getItem("itss.profiles") !== preserved.profiles
    || !unitPackSnapshot("itss.progress.startup-admin")?.includes("preserve")) throw Error("Recovery must preserve the session, profiles and saved work");
  flushSync(() => root.render(null));
  flushSync(() => root.render(<AppErrorBoundary><App /></AppErrorBoundary>));
  await tick(); await tick();
  if (document.body.textContent?.includes("Let's get you back in")) throw Error("The dashboard must reopen after recovery");
  flushSync(() => root.render(null));
  document.body.dataset.result = "passed";
  document.getElementById("result")!.textContent = "PASS: restored admin startup across saved pages, crash details, dashboard recovery, preservation of session and saved work.";
}
test().catch(error => { document.body.dataset.result = "failed"; document.getElementById("result")!.textContent = String(error); });
