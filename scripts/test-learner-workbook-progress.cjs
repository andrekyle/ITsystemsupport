const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
function compile(file, dependencies) {
  const exports = {};
  const code = ts.transpile(fs.readFileSync(file, "utf8"), {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022});
  new Function("require", "exports", code)(id => dependencies[id], exports);
  return exports;
}
const {mergeProgressEvidence} = compile("src/lib/progressEvidence.ts", {});
const learner = {id: "seeded-learner", cloudUserId: "auth-learner", role: "Learner"};
const oldAnswer = "learner-workbook.so1.q1.answer", latestAnswer = "learner-workbook.so1.q2.answer";
const baseline = {units: {8252: {activities: {}, logbook: {[oldAnswer]: "Earlier completed answer"}}}};
let request;
let failed = false;
const connection = {supabase: {}};
const {loadLearnerWorkbookProgress} = compile("src/lib/learnerWorkbookProgress.ts", {
  "./supabase": connection,
  "./progressEvidence": {mergeProgressEvidence},
  "./directory": {
    bestProgress: () => baseline,
    cloudProfileIds: () => new Set([learner.id, "migrated-learner"]),
    resolveCloudLink: () => ({owner: "auth-learner", cloudId: "migrated-learner"}),
    fetchCloudProgress: async (...args) => {
      request = args;
      if (failed) throw new Error("Saved learner progress could not be loaded.");
      return {units: {8252: {activities: {}, logbook: {[latestAnswer]: "Latest completed answer"}}}};
    },
  },
});
(async () => {
  const progress = await loadLearnerWorkbookProgress(learner, {owners: {}});
  assert.equal(progress.units[8252].logbook[oldAnswer], "Earlier completed answer");
  assert.equal(progress.units[8252].logbook[latestAnswer], "Latest completed answer");
  assert.deepEqual(request, ["auth-learner", "migrated-learner", "seeded-learner", ["seeded-learner", "migrated-learner", "auth-learner"], true]);
  assert.equal(baseline.units[8252].logbook[latestAnswer], undefined, "Source learner answers remain untouched");
  failed = true;
  await assert.rejects(loadLearnerWorkbookProgress(learner, null), /could not be loaded/, "Cloud errors remain visible instead of presenting an empty workbook");
  connection.supabase = null;
  assert.equal(await loadLearnerWorkbookProgress(learner, null), baseline, "Local-only mode uses saved progress");
  console.log("PASS: Direct completed-workbook fetch, migrated identities, fresh answers merged with earlier work, source preservation, visible errors, local fallback.");
})().catch(error => {console.error(error); process.exitCode = 1;});
