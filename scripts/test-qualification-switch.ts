import assert from "node:assert/strict";

const storage = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  get length() { return storage.size; },
  key: (index: number) => [...storage.keys()][index] ?? null,
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => storage.set(key, value),
} });

let currentUrl = new URL("https://example.test/learning?tenant=test#content");
let historyState: unknown;
let reloads = 0;
const overview = { page: "course" };
const location = {
  get href() { return currentUrl.href; },
  reload() {
    // These values must be correct before reload starts, as App reads them on boot.
    assert.deepEqual(JSON.parse(currentUrl.searchParams.get("itssRoute")!), overview);
    assert.deepEqual(JSON.parse(storage.get("itss.route")!), overview);
    assert.deepEqual(historyState, overview);
    reloads++;
  },
};
Object.defineProperty(globalThis, "location", { configurable: true, value: location });
Object.defineProperty(globalThis, "window", { configurable: true, value: {
  location,
  history: { replaceState(state: unknown, _title: string, url: string) {
    historyState = state;
    currentUrl = new URL(url, currentUrl);
  } },
} });

const { COURSES, activeCourseId, setActiveCourse, courseStorageKey } = await import("../src/data/courses");
const custom = { ...structuredClone(COURSES[0]), id: "custom-switch-test", modules: [] };
storage.set(courseStorageKey(custom.id), JSON.stringify(custom));

for (const previousRoute of [
  { page: "unit", unitId: "old-qualification-unit" },
  { page: "module", moduleId: "old-qualification-module" },
]) {
  storage.set("itss.activeCourse", COURSES[0].id);
  storage.set("itss.route", JSON.stringify(previousRoute));
  currentUrl.searchParams.set("itssRoute", JSON.stringify(previousRoute));
  setActiveCourse(custom.id);
  assert.equal(activeCourseId(), custom.id);
  assert.equal(currentUrl.pathname, "/learning");
  assert.equal(currentUrl.searchParams.get("tenant"), "test");
  assert.equal(currentUrl.hash, "#content");
}
assert.equal(reloads, 2);
// Reselecting the same qualification should leave the current lesson untouched.
const lesson = { page: "unit", unitId: "current-unit" };
storage.set("itss.route", JSON.stringify(lesson));
currentUrl.searchParams.set("itssRoute", JSON.stringify(lesson));
setActiveCourse(custom.id);
assert.equal(reloads, 2);
assert.deepEqual(JSON.parse(currentUrl.searchParams.get("itssRoute")!), lesson);
assert.deepEqual(JSON.parse(storage.get("itss.route")!), lesson);
console.log("Qualification switching clears stale unit/module routes before reload; same-course selection preserves the lesson.");
