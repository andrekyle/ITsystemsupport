import assert from 'node:assert/strict';
import { readQualificationDraft, packCourseDetails, type QualificationDraft } from '../src/lib/qualificationPack';
import { completeQualificationMetadata } from '../src/lib/completeQualificationMetadata';
import { createCourse, getCourses, courseStorageKey } from '../src/data/courses';
import { courseWithOccupationalHeadings } from '../src/lib/courseOccupationalHeadings';
import { occupationalHeadingKind } from '../src/lib/occupationalHeadings';
const unit = (kind: string, number = '01') => ({ us: `242101-000-00-${kind}-${number}`, title: `${kind} learning`, nqf: 5, credits: 5, description: 'Learning summary', outcomes: ['Apply the module skills'] });
const base: QualificationDraft = { qualification: { title: 'Consulting', saqaId: '118741', nqfLevel: 5, credits: 244, description: 'Consulting qualification' }, modules: [{ name: 'Knowledge Modules', description: 'Knowledge group', outcomes: ['Apply knowledge'], units: [unit('KM')], resourceFolders: [
  { name: 'Practical Skill Modules', sourcePath: 'Practical Skill Modules' }, { name: 'Work Experience Modules', sourcePath: 'Work Experience Modules' },
] }], issues: [] };
for (const name of ['Practical Skill Modules', 'Practical Skills Modules', 'PSM', '02 Practical Skills Modules (PSM)']) assert.equal(occupationalHeadingKind(name), 'PM');
for (const name of ['Work Experience Modules', 'WEM', 'Work Experience Modules (WEM)']) assert.equal(occupationalHeadingKind(name), 'WM');
assert.equal(occupationalHeadingKind('Practical Skills Modules Other'), undefined);
const draft = readQualificationDraft(structuredClone(base));
const folderModules = structuredClone(base);
folderModules.modules = ['KM', 'PM', 'WM'].flatMap(kind => Array.from({length: kind === 'KM' ? 20 : 7}, (_, index) => ({name: `${kind === 'WM' ? 'Work Experience Modules/' : ''}242101-000-00-${kind}-${String(index + 1).padStart(2, '0')}`, description: 'Folder materials', outcomes: [], units: [], resourceFolders: []})));
folderModules.modules.push({ name: 'Work Experience Modules', description: 'Heading', outcomes: [], units: [], resourceFolders: [] });
const recoveredFolders = readQualificationDraft(folderModules);
assert.deepEqual(recoveredFolders.modules.map(module => module.units.length), [20, 7, 7], '34 coded top-level folders normalize before heading limits');
assert.deepEqual(recoveredFolders.modules.map(module => module.occupationalKind), ['KM', 'PM', 'WM']);
assert.deepEqual(readQualificationDraft(structuredClone(recoveredFolders)), recoveredFolders, 'Recovered folder structure remains stable');
assert.deepEqual(draft.modules.map(module => module.occupationalKind), ['KM', 'PM', 'WM']);
assert.equal(draft.modules[1].name, 'Practical Skills Modules');
assert.equal(draft.modules[1].units.length, 0, 'Uncoded headings do not invent module codes');
assert.equal(draft.modules[1].resourceFolders?.[0].name, 'Module files', 'File uploads remain available within the heading');
assert.deepEqual(readQualificationDraft(structuredClone(draft)), draft, 'Heading grouping is idempotent');
const flat = structuredClone(base);
flat.modules[0].units.push(unit('PM'), unit('WM'));
const regrouped = readQualificationDraft(flat);
assert.deepEqual(regrouped.modules.map(module => module.units.map(unit => unit.us)), [['242101-000-00-KM-01'], ['242101-000-00-PM-01'], ['242101-000-00-WM-01']]);

const originalFetch = globalThis.fetch;
try {
  globalThis.fetch = async (url, init) => {
    assert.equal(url, '/api/occupational-metadata');
    assert.deepEqual(JSON.parse(String(init?.body)).includeKinds, ['PM', 'WM']);
    return Response.json({ qualification: base.qualification, sourceUrl: 'https://allqs.saqa.org.za/showQualification.php?id=118741', units: [unit('KM'), unit('PM'), unit('WM')].map(unit => ({ ...unit, sourceCode: unit.us })) });
  };
  const completed = await completeQualificationMetadata(draft, 'token', 'gpt-4.1-mini', () => {}, () => {}, true);
  assert.deepEqual(completed.modules.map(module => module.units.length), [1, 1, 1], 'SAQA fills each empty heading independently');
  const course = createCourse(packCourseDetails(completed), completed.modules);
  assert.deepEqual(course.modules.map(module => module.occupationalKind), ['KM', 'PM', 'WM']);

  const legacy = createCourse(packCourseDetails({ ...base, modules: [base.modules[0]] }), [base.modules[0]]);
  legacy.sourcePack = { id: 'pack', name: 'Pack' };
  legacy.modules[0].units.push({ ...unit('PM'), dates: '', time: '' }, { ...unit('WM'), dates: '', time: '' });
  const folder = legacy.modules[0].resourceFolders![0];
  folder.files.push({ id: 'evidence', name: 'Guide.pdf', path: 'tenant/shared/original.pdf', uploadedAt: '2026-12-22', size: 5, type: 'application/pdf' });
  const originalId = legacy.modules[0].id;
  const migrated = courseWithOccupationalHeadings(legacy);
  assert.equal(migrated.modules[0].id, originalId, 'Keep the existing knowledge heading identity');
  assert.deepEqual(migrated.modules.map(module => module.units.map(unit => unit.us)), course.modules.map(module => module.units.map(unit => unit.us)), 'Existing learning IDs and their progress references stay unchanged');
  assert.equal(migrated.modules[1].resourceFolders![0].files[0].path, 'tenant/shared/original.pdf');
  assert.deepEqual(courseWithOccupationalHeadings(migrated), migrated, 'Saved-course view migration is idempotent');
  assert.equal(legacy.modules.length, 1, 'Do not mutate the original saved record');
  const stored = JSON.stringify(legacy);
  const data = new Map([[courseStorageKey(legacy.id), stored]]);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { get length(){return data.size}, key:(index:number)=>[...data.keys()][index]??null, getItem:(key:string)=>data.get(key)??null, setItem:(key:string,value:string)=>data.set(key,value) } });
  assert.equal(getCourses().find(course => course.id === legacy.id)?.modules.length, 3, 'Existing saved courses show heading tiles on read');
  assert.equal(data.get(courseStorageKey(legacy.id)), stored, 'Reading does not silently write or sync a migration');
  console.log('PASS: PSM/WEM heading recognition, separate PM/WM tiles, SAQA heading population, stable learning IDs and preserved uploads in existing courses.');
} finally { globalThis.fetch = originalFetch; }
