const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function compile(source, dependencies = {}) {
  const exports = {};
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  new Function('require', 'exports', code)(id => dependencies[id] ?? require(id), exports);
  return exports;
}

const page = ts.createSourceFile('People.tsx', fs.readFileSync('src/pages/People.tsx', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const component = page.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'AcademicRecord');
assert(component, 'Test renders the actual AcademicRecord implementation');
const student = { id: 'learner', name: 'Enrolled learner', role: 'Learner' };
const support = { id: 'support', label: 'IT Systems Support', learnerIds: ['learner'], modules: [{ units: [{ us: 'SUPPORT-01', title: 'IT support unit' }] }] };
const unrelated = { id: 'consulting', label: 'Business consulting', learnerIds: [], modules: [{ units: [{ us: '242101-000-00-PM-04', title: 'PROVIDE STRATEGIC AND OPERATIONAL CONSULTING SERVICE' }] }] };
const progress = { units: {
  'SUPPORT-01': { logbook: { answers: [{ key: 'answer-a', question: 'IT support question', answer: 'Learner support answer' }] } },
  '242101-000-00-PM-04': { logbook: { answers: [{ key: 'answer-b', question: 'Unrelated consulting question', answer: 'Unrelated course answer' }] } },
} };
let selected = support;
let allowed = true;
let loadCount = 0;
let queriedIds;
const bindings = {
  useState: React.useState, useEffect: React.useEffect,
  useAssignments: () => ({}), useWorkbookMemo: () => [{ items: [] }],
  activeCourse: () => selected,
  isEnrolledInCourse: person => selected.learnerIds.includes(person.id),
  canSeeCourse: () => allowed,
  cloudProfileIds: () => new Set(['learner']),
  loadProgress: () => { loadCount++; return progress; },
  useSavedLessonQuizzes: ids => { queriedIds = [...ids]; return { lessons: {}, loading: false, error: '' }; },
  getContent: () => ({ quizzes: [], quiz: [], exercises: [], lesson: [] }),
  savedWorkbookAnswers: unit => unit?.logbook?.answers ?? [],
  savedLessonAnswers: () => [], savedLessonQuizResults: () => [], hasSavedAcademicWork: () => true,
  WORKBOOK_SPECS: {}, Icon: () => null, usLabel: value => value,
};
const moduleCode = ts.transpileModule(`export ${component.getText(page)}`, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
const recordModule = {};
new Function(...Object.keys(bindings), 'require', 'exports', moduleCode)(...Object.values(bindings), require, recordModule);
const render = (person = student, extra = {}) => renderToStaticMarkup(React.createElement(recordModule.AcademicRecord, { student: person, viewer: { role: 'Admin' }, ...extra }));
let html = render();
assert(html.includes('IT support unit') && html.includes('Learner support answer'), 'Enrolled course and actual saved answers remain visible');
assert(!html.includes('242101-000-00-PM-04') && !html.includes('Unrelated course answer'), 'Unrelated course titles and saved answers are excluded');
assert(html.includes('1 workbook answers'), 'Totals count only units in the learner qualification');
assert.deepEqual(queriedIds, ['learner']);
selected = unrelated;
const previousLoads = loadCount;
html = render();
assert(html.includes('not enrolled in the selected qualification'), 'Unenrolled qualification has a clear empty state');
assert(!html.includes('CONSULTING SERVICE') && !html.includes('Learner support answer'), 'Unenrolled qualifications do not render course units or prior answers');
assert.equal(loadCount, previousLoads, 'No progress lookup for an unenrolled qualification');
assert.deepEqual(queriedIds, [], 'No lesson-query identities for an unenrolled qualification');
selected = support;
html = render({ ...student, id: 'migrated-learner' });
assert(html.includes('Learner support answer'), 'Verified learner profile aliases preserve enrolment access');
allowed = false;
assert(render().includes('not available for this qualification'), 'Viewer authorization remains enforced');
assert.equal(progress.units['242101-000-00-PM-04'].logbook.answers[0].answer, 'Unrelated course answer', 'Filtering never deletes stored evidence');

// Exercise the real hook through a course switch with the same learner IDs.
let activeCourse = 'support';
let state, previousDeps, pendingEffect, cleanup;
const requests = [];
const hook = compile(fs.readFileSync('src/lib/useSavedLessonQuizzes.ts', 'utf8'), {
  react: {
    useState(initial) { if (state === undefined) state = initial(); return [state, next => { state = typeof next === 'function' ? next(state) : next; }]; },
    useEffect(effect, deps) { if (!previousDeps || deps.some((value, index) => value !== previousDeps[index])) { cleanup?.(); pendingEffect = effect; previousDeps = deps; } },
  },
  '../data/courses': { activeCourseId: () => activeCourse },
  './supabase': { cloudEnabled: true },
  './academicEvidence': { localLessonQuizEvidence: () => ({}), combineLessonQuizEvidence: (...sources) => Object.assign({}, ...sources) },
  './directory': { fetchCloudLessonQuizzes(ids, receive) { return new Promise(resolve => requests.push({ ids, receive, resolve })); } },
});
function renderHook(ids = ['learner']) { const result = hook.useSavedLessonQuizzes(ids); if (pendingEffect) { const effect = pendingEffect; pendingEffect = undefined; cleanup = effect(); } return result; }
const flush = () => new Promise(resolve => setImmediate(resolve));
async function main() {
  renderHook(); requests[0].resolve({ support: ['saved-support-answer'] }); await flush();
  assert(renderHook().lessons.support, 'Original course answers load');
  activeCourse = 'consulting';
  assert.deepEqual(renderHook().lessons, {}, 'Changing course hides prior answers immediately');
  requests[0].receive({ support: ['late-answer'] });
  requests[1].resolve({ consulting: ['saved-consulting-answer'] }); await flush();
  assert.deepEqual(renderHook().lessons, { consulting: ['saved-consulting-answer'] }, 'Late prior-course responses cannot leak across courses');
  renderHook([]);
  assert.deepEqual(renderHook([]).lessons, {}, 'Removing enrolment clears visible lesson data');
  assert.equal(requests.length, 2, 'Empty identity sets do not fetch lessons');
  console.log('PASS: enrolled qualification only, unrelated units/answers excluded, accurate totals, profile aliases, viewer access, preserved evidence and course-switch isolation.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
