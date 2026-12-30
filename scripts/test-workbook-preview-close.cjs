const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

// Exercise the page's real handlers with deferred cloud/PDF responses.
const source = ts.createSourceFile('Poe.tsx', fs.readFileSync('src/pages/Poe.tsx', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function handler(name, context) {
  let found;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) found = node;
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert(found, `Handler ${name} exists`);
  const code = ts.transpileModule(found.getText(source), {compilerOptions: {target: ts.ScriptTarget.ES2022}}).outputText;
  return new Function('context', `with (context) { ${code}; return ${name}; }`)(context);
}
function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return {promise, resolve};
}
function fixture() {
  const state = {busy: true, selection: '8252', pending: true, progress: 'Preparing workbook page 1 of 14...', preview: {}};
  const context = {
    workbookRequest: {current: new AbortController()}, replaceWorkbookSource: {current: true},
    setWorkbookBusy: value => {state.busy = value;}, setWorkbookProgress: value => {state.progress = value;},
    setPendingWorkbook: value => {state.pending = value;}, setWorkbookSelection: value => {state.selection = value;},
    setPreview: value => {state.preview = value;}, setError: value => {state.error = value;},
    stampBusy: false, workbookBusy: false, annotationSource: null, annotationDirty: false, pdfMarks: [], pdfComments: [],
    setGeneratedEvidenceKind: () => {}, setEvidenceUnit: () => {}, profileAliases: [], docs: {}, canReview: true,
  };
  return {context, state, close: handler('closeWorkbookPreview', context)};
}

async function test() {
  let closeButton;
  function findCloseButton(node) {
    if (ts.isJsxOpeningElement(node) && node.tagName.getText(source) === 'button' && node.attributes.properties.some(attribute =>
      ts.isJsxAttribute(attribute) && attribute.name.getText(source) === 'aria-label' && attribute.initializer?.getText(source) === '"Close workbook preview"')) closeButton = node;
    ts.forEachChild(node, findCloseButton);
  }
  findCloseButton(source);
  assert(closeButton, 'Workbook has a close button');
  assert(!closeButton.attributes.properties.some(attribute => ts.isJsxAttribute(attribute) && attribute.name.getText(source) === 'disabled'), 'Workbook close button stays enabled during preparation');
  const close = fixture();
  close.close();
  assert(close.context.workbookRequest.current.signal.aborted, 'Closing aborts active PDF preparation');
  assert.deepEqual(close.state, {busy: false, selection: null, pending: false, progress: '', preview: null});

  const selection = fixture();
  const reviews = deferred();
  selection.context.refreshPoeReviews = () => reviews.promise;
  selection.context.previewDoc = () => {throw Error('Closed workbook must not reopen');};
  const selecting = handler('selectWorkbook', selection.context)('8252');
  selection.close();
  reviews.resolve({});
  await selecting;
  assert.equal(selection.state.pending, false, 'Late cloud response cannot restart PDF preparation');
  assert.equal(selection.state.selection, null);

  const summative = fixture();
  const savedSummative = {name: 'submitted-summative.pdf'};
  summative.context.docs = {'unit-summative-8252': savedSummative};
  summative.context.refreshPoeReviews = async () => ({});
  let opened;
  summative.context.previewDoc = (doc, itemId) => {opened = {doc, itemId};};
  await handler('selectWorkbook', summative.context)('8252', 'summative');
  assert.deepEqual(opened, {doc: savedSummative, itemId: 'unit-summative-8252'}, 'Saved summative evidence opens under its own assessment identity');

  const legacy = fixture();
  const oldCover = {name: 'US-10135-original-layout-v3.pdf'};
  legacy.context.docs = {'unit-workbook-10135': oldCover};
  legacy.context.refreshPoeReviews = async () => ({});
  legacy.context.previewDoc = () => {throw Error('Unreviewed legacy cover should be regenerated');};
  await handler('selectWorkbook', legacy.context)('10135');
  assert(legacy.state.pending && legacy.context.replaceWorkbookSource.current, 'Old unreviewed covers regenerate with corrected sizing');

  const signed = fixture();
  signed.context.profileAliases = ['learner'];
  signed.context.refreshPoeReviews = async () => ({learner: {'unit-workbook-10135': {evidence: oldCover, assessmentStamp: {name: 'signed.pdf'}, at: '2026-12-30'}}});
  signed.context.previewDoc = doc => {opened = doc;};
  await handler('selectWorkbook', signed.context)('10135');
  assert.equal(opened, oldCover, 'Existing assessed copies are preserved until explicitly refreshed');
  await handler('selectWorkbook', signed.context)('10135', 'workbook', true);
  assert(signed.state.pending, 'Explicit refresh can create a new copy of an already assessed workbook');

  const preview = fixture();
  const url = deferred();
  preview.context.refreshPoeReviews = async () => ({});
  preview.context.previewUrl = () => url.promise;
  const signal = preview.context.workbookRequest.current.signal;
  const loading = handler('previewDoc', preview.context)({name: 'US-8252-original-layout-v3.pdf'}, 'unit-workbook-8252', undefined, 'unit-workbook-8252', false, signal);
  await Promise.resolve();
  preview.close();
  url.resolve('blob:closed-workbook');
  await loading;
  assert.equal(preview.state.preview, null, 'Late PDF load cannot reopen a closed preview');

  const exports = {};
  const code = ts.transpileModule(fs.readFileSync('src/lib/workbookAssessmentPdf.ts', 'utf8'), {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}}).outputText;
  let removed = false;
  let captures = 0;
  const fonts = deferred();
  const stage = {style: {}, append() {}, remove() {removed = true;}};
  const clone = {removeAttribute() {}, querySelectorAll() {return [];}};
  const workbook = {closest() {return null;}, cloneNode() {return clone;}, querySelectorAll() {return [];}};
  const document = {createElement() {return stage;}, body: {append() {}}, fonts: {ready: fonts.promise}};
  new Function('require', 'exports', 'document', code)(id => id === 'html2canvas' ? {default: () => {captures++;}} : {}, exports, document);
  const abort = new AbortController();
  const preparing = exports.workbookAssessmentPdf(workbook, 'Learner', '8252', undefined, abort.signal);
  abort.abort();
  fonts.resolve();
  await assert.rejects(preparing, {name: 'AbortError'});
  assert(removed, 'Cancelled preparation removes its offscreen workbook');
  assert.equal(captures, 0, 'Cancelled preparation never starts capturing pages');
  console.log('PASS: close cancels busy workbook, late cloud/PDF responses stay closed, and cancelled PDF preparation cleans up');
}
test().catch(error => {console.error(error); process.exitCode = 1;});
