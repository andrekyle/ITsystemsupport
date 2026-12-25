import assert from "node:assert/strict";
import { qctoSkillsProgrammeCode, validQualificationCode, saqaUnitStandardId } from "../src/lib/saqaCodes";
import { recogniseQctoProgramme } from "../src/lib/qctoProgrammes";
import { readQualificationDraft, packCourseDetails, type QualificationDraft } from "../src/lib/qualificationPack";
import { completeQualificationMetadata } from "../src/lib/completeQualificationMetadata";
import { validateCourseDetails, validateCourseModules } from "../src/lib/courseMetadata";

function draft(code: string): QualificationDraft {
  return { qualification: { title: "Conflict Management", saqaId: code, nqfLevel: 0, credits: -1, description: "Conflict management skills" }, modules: [{ name: "Knowledge component", description: "Knowledge topics", outcomes: ["Understand conflict"], units: [], resourceFolders: [{ name: "Sources of conflict", sourcePath: "Knowledge/Sources of conflict" }] }], issues: [] };
}
assert.equal(qctoSkillsProgrammeCode(" sp: 210409 "), "SP-210409");
for (const code of ["SP-210409", "SP-210502", "SP-2110010", "59201"]) assert.ok(validQualificationCode(code));
for (const code of ["SP-123", "SP-210409/other", "0", "SP-210409 extra"]) assert.equal(validQualificationCode(code), false);
assert.equal(saqaUnitStandardId("SP-210409"), null);
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => { throw new Error("QCTO programme must not be sent to SAQA lookup"); };
try {
  for (const code of ["SP-210409", "SP-210502", "210502"]) {
    const parsed = readQualificationDraft(draft(code));
    const complete = await completeQualificationMetadata(parsed, undefined, "gpt-4.1-mini", () => {}, () => {}, true);
    assert.equal(complete.qualification.saqaId, code === "210502" ? "SP-210502" : code);
    assert.equal(complete.qualification.nqfLevel, 5);
    assert.equal(complete.qualification.credits, 8);
    assert.equal(complete.modules[0].units.length, 0);
    assert.equal(complete.modules[0].resourceFolders?.length, 1);
    assert.ok(complete.sources?.length);
    const details = packCourseDetails(complete);
    validateCourseDetails(details, true);
    validateCourseModules(complete.modules, details.unitCounts, details);
  }
  const generic = draft("SP-250803");
  assert.ok(recogniseQctoProgramme(generic));
  assert.equal(generic.qualification.credits, -1, "Unknown programme facts require review");
  assert.throws(() => validateCourseDetails(packCourseDetails(generic), true), /valid NQF/);
  const legacy = draft("210502"); legacy.qualification.title = "Another qualification";
  assert.equal(recogniseQctoProgramme(legacy), false);
  assert.equal(legacy.qualification.saqaId, "210502");
} finally { globalThis.fetch = originalFetch; }
console.log("QCTO programme recognition tests passed");
