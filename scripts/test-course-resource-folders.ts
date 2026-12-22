import assert from "node:assert/strict";
import { createCourse } from "../src/data/courses";
import { readQualificationDraft, packCourseDetails, populateResourceFolders, type QualificationDraft } from "../src/lib/qualificationPack";
import { completeQualificationMetadata } from "../src/lib/completeQualificationMetadata";
import type { OnboardingPack } from "../src/store";

const draft: QualificationDraft = {
  qualification: { title: "Occupational course", saqaId: "12345", nqfLevel: 4, credits: 120, description: "Course summary" },
  modules: [{ name: "Learning resources", description: "Module resources", outcomes: ["Apply the learning"], units: [], resourceFolders: [
    { name: "Shared resources", sourcePath: "Resources/Shared resources" },
    { name: "Reference documents", sourcePath: "Resources/Reference documents" },
  ] }], issues: [],
};
const reviewed = readQualificationDraft(structuredClone(draft));
const course = createCourse(packCourseDetails(reviewed), reviewed.modules);
assert.equal(course.modules[0].units.length, 0, "Folders do not create assessed learning units");
assert.equal(course.modules[0].resourceFolders?.length, 2);
assert.notEqual(course.modules[0].resourceFolders![0].id, course.modules[0].resourceFolders![1].id);
const file = (id: string, relativePath: string) => ({ id, relativePath, name: "guide.pdf", type: "application/pdf", size: 10, path: `tenant/${id}`, uploadedAt: "2026-12-22", by: "Admin", byId: "admin" });
const pack: OnboardingPack = { id: "pack", name: "Pack", files: [
  file("one", "Resources/Shared resources/guide.pdf"),
  file("two", "Resources/Shared resources/Subfolder/guide.pdf"),
  file("three", "Resources/Reference documents/guide.pdf"),
  file("four", "Resources/Shared resources Other/guide.pdf"),
] } as OnboardingPack;
populateResourceFolders(course, pack);
assert.deepEqual(course.modules[0].resourceFolders![0].files.map(file => file.relativePath), ["guide.pdf", "Subfolder/guide.pdf"]);
assert.deepEqual(course.modules[0].resourceFolders![1].files.map(file => file.id), ["three"]);
assert.equal(course.modules[0].resourceFolders![0].files[0].path, "tenant/one", "Existing storage references are reused");
populateResourceFolders(course, pack);
assert.equal(course.modules[0].resourceFolders![0].files.length, 2, "Retries do not duplicate files");
assert.equal(pack.files[0].relativePath, "Resources/Shared resources/guide.pdf");
const invalid = structuredClone(draft);
invalid.modules[0].resourceFolders![0].sourcePath = "../other";
assert.throws(() => readQualificationDraft(invalid), /invalid resource folders/);
const empty = structuredClone(draft); empty.modules[0].resourceFolders = [];
assert.throws(() => readQualificationDraft(empty), /incomplete module-to-unit/);
const missing = createCourse(packCourseDetails(draft), draft.modules);
assert.throws(() => populateResourceFolders(missing, { ...pack, files: [] }), /not found/);

const occupational = structuredClone(draft);
const misclassified = structuredClone(draft);
misclassified.modules[0].resourceFolders!.push(...Array.from({ length: 20 }, (_, index) => {
  const name = `242101-000-00-KM-${String(index + 1).padStart(2, '0')}`;
  return { name, sourcePath: `Knowledge Modules/${name}` };
}));
misclassified.modules[0].resourceFolders!.push({ name: 'Practical learning', sourcePath: 'Knowledge Modules/242101-000-00-PM-01 Practical learning' });
misclassified.issues = ['No unit standards with specific codes and titles were found; modules contain only resource folders.', 'All coded folders are included as resourceFolders under Knowledge Modules.'];
const corrected = readQualificationDraft(misclassified);
assert.equal(corrected.modules[0].units.length, 20, 'Knowledge codes stay separate from practical codes');
assert.equal(corrected.modules[0].units[0].us, '242101-000-00-KM-01');
assert.equal(corrected.modules[0].units[19].us, '242101-000-00-KM-20');
assert.equal(corrected.modules.find(module => module.occupationalKind === 'PM')?.units[0].title, 'Practical learning');
assert.equal(corrected.modules[0].units[0].nqf, 0, 'Do not guess curriculum metadata');
assert.equal(corrected.modules[0].units[0].credits, -1);
assert.equal(corrected.modules[0].resourceFolders!.length, 2, 'Uncoded practical/workplace folders stay resource tiles');
assert.equal(corrected.issues.length, 1, 'Replace contradictory classification notes');
assert.equal(readQualificationDraft(corrected).modules[0].units.length, 20, 'Reading a corrected draft twice does not duplicate units');
const duplicate = structuredClone(draft);
duplicate.modules[0].units.push({ us: '242101-000-00-WM-01', title: 'Existing workplace module', nqf: 4, credits: 10, description: 'Summary', outcomes: ['Apply skills'] });
duplicate.modules[0].resourceFolders!.push({ name: '242101-000-00-WM-01', sourcePath: 'Workplace/242101-000-00-WM-01' });
const deduplicated = readQualificationDraft(duplicate);
assert.equal(deduplicated.modules.find(module => module.occupationalKind === 'WM')?.units.length, 1);
assert.equal(deduplicated.modules[0].resourceFolders!.length, 2);
occupational.modules[0].units.push({ us: "242101-000-00-KM-20", title: "Knowledge module", nqf: 4, credits: 10, description: "Module summary", outcomes: ["Apply knowledge"] });
createCourse(packCourseDetails(occupational), occupational.modules);
const oldFetch = globalThis.fetch;
try {
  globalThis.fetch = async (url) => {
    assert.equal(url, '/api/occupational-metadata', 'KM codes use parent qualification research, never numeric unit lookups');
    return Response.json({ qualification: { saqaId: '12345', title: 'Occupational course', nqfLevel: 4, credits: 120, description: 'Verified course summary' },
      units: [{ ...occupational.modules[0].units[0], sourceCode: '242101-000-00-KM-20' }], sourceUrl: 'https://allqs.saqa.org.za/showQualification.php?id=12345' });
  };
  await completeQualificationMetadata(draft, "token", "test", () => {}, () => {}, true);
  const completed = await completeQualificationMetadata(occupational, "token", "test", () => {}, () => {}, true);
  assert.match(completed.issues[0], /read from the parent SAQA qualification/);
  assert.equal(completed.modules[0].units[0].metadataSource, 'https://allqs.saqa.org.za/showQualification.php?id=12345');
} finally { globalThis.fetch = oldFetch; }
console.log("PASS: uncoded folder creation, pack file mapping, nested paths, retry, invalid paths and KM lookup handling.");
