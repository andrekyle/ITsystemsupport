const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

const values = new Map();
global.localStorage = {
  getItem: key => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
};
global.window = new EventTarget();
global.StorageEvent = class extends Event {
  constructor(type, options) { super(type); this.key = options.key; }
};
const dependencies = {
  "./supabase": { supabase: null },
  "./unitStorage": { isProgressKey: () => false, isLargeStateKey: () => false },
  "./syncPendingStorage": { pendingWrites: () => [] },
  "./tenant": { TENANT_ID: "investec" },
};
const sync = {};
const code = ts.transpile(fs.readFileSync("src/lib/sync.ts", "utf8"), {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
});
new Function("require", "exports", code)(id => dependencies[id] ?? {}, sync);

// A mounted access gate must observe data arriving after its first render.
const observed = [];
window.addEventListener("storage", event => {
  observed.push([event.key, localStorage.getItem(event.key)]);
});
const courseKey = "itss.course.custom-assigned.shared";
sync.writeFromCloud(courseKey, '{"id":"custom-assigned"}');
sync.writeFromCloud("itss.profiles", '[{"id":"staff"}]');
assert.deepEqual(observed, [
  [courseKey, '{"id":"custom-assigned"}'],
  ["itss.profiles", '[{"id":"staff"}]'],
], "Course and identity notifications must fire after the cache is updated");
let assignmentsChanged = false;
window.addEventListener("itss:staff-assignments", () => { assignmentsChanged = true; });
sync.writeFromCloud("itss.staff-assignments.shared", "{}");
assert.equal(assignmentsChanged, true, "Assignment subscriptions remain notified");
console.log("PASS: late course, profile and assignment hydration notifies mounted consumers.");
