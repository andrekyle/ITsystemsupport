import { createRoot } from "react-dom/client";
import { UnitPage } from "../src/pages/Course";
import "../src/styles.css";
import "../src/design-system.css";
import { readBuiltUnit } from "../src/lib/builtUnits";
import { clearUnitPacks, loadUnitPack, unitPackSnapshot, rememberUnitPack } from "../src/lib/unitStorage";
import { builtUnitKey } from "../src/lib/builtUnits";

const tick = () => new Promise(resolve => setTimeout(resolve, 70));
function assert(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(message); }
const root = createRoot(document.getElementById("fixture")!);
async function render(unitId = "114059", role = "Super User") {
  root.render(<UnitPage unitId={unitId} profile={{id: role, name: "Test", role} as any}
    progress={{units: {}}} toggleActivity={() => {}} saveQuizResult={() => {}}
    setLogbookField={() => {}} setLogbookFields={() => {}} saveExerciseResult={() => {}} navigate={() => {}} />);
  await tick(); await tick();
}
let stage = "initial";
function tab(label: string) {
  const button = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find(el => el.textContent?.trim() === label);
  assert(button, `${stage}: Tab exists: ${label}; tabs: ${Array.from(document.querySelectorAll('[role="tab"]')).map(el => el.textContent).join(", ")}`); return button;
}
async function click(label: string) {
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>("button"));
  const button = buttons.find(el => el.getAttribute("role") === "tab" && el.textContent?.trim() === label)
    ?? buttons.find(el => (el.getAttribute("aria-label") || el.textContent?.trim()) === label);
  assert(button && !button.disabled, `Enabled button: ${label}`);
  button.click(); await tick(); await tick();
}
async function edit(label: string, value: string, key = "Enter") {
  tab(label).dispatchEvent(new MouseEvent("dblclick", {bubbles: true})); await tick();
  const input = document.querySelector<HTMLInputElement>(".unit-tab-name-input");
  assert(input, "Inline editor opens");
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", {bubbles: true})); await tick();
  input.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true})); await tick();
}
async function test() {
  await render();
  assert(!Array.from(document.querySelectorAll('[role="tab"]')).some(el => el.textContent?.trim() === "Activity"), "Activity tab is hidden");
  stage = "Enter save";
  await edit("Notes", "Classwork"); assert(tab("Classwork"), "Enter saves rename");
  tab("Classwork").click(); await tick(); assert(tab("Classwork").getAttribute("aria-selected") === "true", "Renamed tab still navigates");
  await edit("Classwork", "Cancelled", "Escape"); assert(tab("Classwork"), "Escape cancels");
  await edit("Classwork", "   "); assert(tab("Classwork"), "Blank label rejected");
  stage = "remount";
  root.render(<div />); await tick(); await render();
  assert(tab("Classwork"), "Saved label survives remount from storage");
  await render("114051"); assert(tab("Notes"), "Another unit keeps its default label");
  await render("114059", "Learner"); assert(tab("Classwork"), "Learner sees shared renamed label");
  tab("Classwork").dispatchEvent(new MouseEvent("dblclick", {bubbles: true})); await tick();
  assert(!document.querySelector(".unit-tab-name-input"), "Learner cannot rename tabs");
  await render("114059", "Admin");
  await edit("Classwork", "Admin classwork");
  assert(tab("Admin classwork"), "Admin can rename tabs");
  await edit("Admin classwork", "Classwork");
  assert(!document.querySelector(".unit-tab-manager-panel"), "App dropdown starts closed");
  await click("Manage tabs");
  assert(document.querySelector('.unit-tab-manager-toggle[aria-expanded="true"]'), "App dropdown opens accessibly");
  await click("Close Manage tabs");
  assert(!document.querySelector('.unit-tab-manager-panel'), "Close dismisses Manage tabs");
  assert(document.activeElement?.classList.contains('unit-tab-manager-toggle'), "Close restores focus to Manage tabs");
  await click("Manage tabs");
  await click("Add tab");
  const name = document.querySelector<HTMLInputElement>('[aria-label="New tab name"]')!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(name, "Resources");
  name.dispatchEvent(new Event("input", {bubbles: true})); await tick();
  await click("Create tab");
  assert(tab("Resources").getAttribute("aria-selected") === "true", "New tab opens");
  assert(!document.querySelector('.unit-tab-manager-panel'), "Creating a tab closes Manage tabs");
  // Existing tab text remains editable; new PDF tabs have no empty text editor.
  const layoutKey='itss.unittablayout.114059.shared';
  const savedLayout=JSON.parse(unitPackSnapshot(layoutKey)!);
  savedLayout.custom.find((item:any)=>item.title==='Resources').text='Existing tab text';
  rememberUnitPack(layoutKey,JSON.stringify(savedLayout)); await tick();
  const body = document.querySelector<HTMLElement>(".unit-custom-tab-content")!;
  body.innerText = "Shared resources for this unit";
  body.dispatchEvent(new FocusEvent("focusout", {bubbles: true})); await tick();
  const pdfInput = document.querySelector<HTMLInputElement>('[aria-label="Upload PDF for Resources"]');
  assert(pdfInput, "New tab offers a PDF upload");
  const transfer = new DataTransfer(); transfer.items.add(new File(['%PDF-fixture'], 'resources.pdf', {type:'application/pdf'}));
  pdfInput.files = transfer.files; pdfInput.dispatchEvent(new Event('change', {bubbles:true})); await tick();
  assert(pdfInput.disabled, "PDF input is disabled while converting");
  tab('Classwork').click(); await tick();
  assert(pdfInput.isConnected, "Conversion remains mounted when switching tabs");
  (globalThis as any).finishTabPdf();
  for (let i = 0; i < 100 && !readBuiltUnit('114059')?.content.editableDocuments?.length; i++) await tick();
  await click('Resources');
  assert(document.body.textContent?.includes('Network resource material from the PDF'), "Uploaded PDF content renders in the selected custom tab");
  assert(document.querySelectorAll('[role="tab"]').length === new Set([...document.querySelectorAll('[role="tab"]')].map(item => item.textContent)).size, "Upload does not create a duplicate tab");
  assert(document.querySelector('.custom-tab-pdf-upload')?.textContent?.includes('resources.pdf'), "Current PDF filename is shown");
  const failed = new DataTransfer(); failed.items.add(new File(['%PDF-fixture'], 'broken.pdf', {type:'application/pdf'}));
  pdfInput.files = failed.files; pdfInput.dispatchEvent(new Event('change', {bubbles:true})); await tick();
  (globalThis as any).finishTabPdf(); await tick();
  assert(document.querySelector('.custom-tab-pdf-upload [role="alert"]'), "Conversion errors are reported");
  assert(readBuiltUnit('114059')?.content.editableDocuments?.[0].sourceName === 'resources.pdf', "Failed replacement preserves published content");
  await click('Delete PDF'); await click('Cancel');
  assert(readBuiltUnit('114059')?.content.editableDocuments?.[0].sourceName === 'resources.pdf', 'Cancelling deletion keeps the PDF');
  await click('Delete PDF');
  (globalThis as any).contentDatabaseError='Delete rejected';
  await click('Delete');
  assert(document.querySelector('[role="dialog"]')?.textContent?.includes('Delete rejected'), 'Database deletion errors remain visible in the dialog');
  assert(readBuiltUnit('114059')?.content.editableDocuments?.[0].sourceName === 'resources.pdf', 'A rejected database save preserves the PDF');
  (globalThis as any).contentDatabaseError=null;
  await click('Delete');
  assert(!readBuiltUnit('114059')?.content.editableDocuments?.some(item=>item.id), 'Confirmed deletion removes the uploaded document');
  assert(tab('Resources') && document.querySelector('.unit-custom-tab-content')?.textContent==='Shared resources for this unit', 'Deleting the PDF keeps its tab and text content');
  assert(!document.querySelector('[role="dialog"]') && !document.body.textContent?.includes('Network resource material from the PDF'), 'Deleted PDF disappears after the database accepts deletion');
  assert(readBuiltUnit('114059')?.history?.some(version=>version.content.editableDocuments?.some(item=>item.sourceName==='resources.pdf')), 'The deleted PDF remains restorable from unit version history');
  const replace = new DataTransfer(); replace.items.add(new File(['%PDF-fixture'],'resources.pdf',{type:'application/pdf'}));
  pdfInput.files=replace.files; pdfInput.dispatchEvent(new Event('change',{bubbles:true})); await tick();
  (globalThis as any).finishTabPdf();
  for(let i=0;i<100&&!readBuiltUnit('114059')?.content.editableDocuments?.length;i++) await tick();
  assert(readBuiltUnit('114059')?.content.editableDocuments?.[0].sourceName==='resources.pdf','A replacement can be uploaded after deletion');
  await click('Manage tabs');
  await click("Hide tab");
  assert(!Array.from(document.querySelectorAll('[role="tab"]')).some(el => el.textContent === "Resources"), "Removed tab disappears");
  assert(document.querySelector('[role="tab"][aria-selected="true"]'), "Removal selects a remaining tab");
  await click("Restore Resources"); await click("Resources");
  assert(document.querySelector(".unit-custom-tab-content")?.textContent === "Shared resources for this unit", "Restore preserves tab content");
  root.render(<div />); await tick(); await render("114059", "Learner");
  await click("Resources");
  assert(document.querySelector(".unit-custom-tab-content")?.textContent === "Shared resources for this unit", "Learners see saved custom content");
  assert(document.body.textContent?.includes('Network resource material from the PDF'), "Learners see saved PDF content after remount");
  assert(!document.querySelector('.custom-tab-pdf-upload'), "Learners cannot replace tab PDFs");
  assert(!document.querySelector(".unit-tab-manager"), "Learners cannot manage tabs");
  assert(!document.querySelector('.unit-custom-tab-content[contenteditable]'), "Learners cannot edit custom content");
  await render("114051", "Admin");
  assert(!Array.from(document.querySelectorAll('[role="tab"]')).some(el => el.textContent === "Resources"), "New tabs are specific to the unit");
  for (const role of ["Facilitator", "Assessor", "Moderator"]) {
    await render("114059", role);
    const button = tab("Classwork");
    button.dispatchEvent(new MouseEvent("dblclick", {bubbles: true})); await tick();
    button.dispatchEvent(new KeyboardEvent("keydown", {key: "F2", bubbles: true})); await tick();
    assert(!document.querySelector(".unit-tab-name-input"), `${role} cannot rename tabs`);
    assert(!document.querySelector(".unit-tab-rename-hint"), `${role} has no rename hint`);
    assert(!document.querySelector(".unit-tab-manager"), `${role} cannot manage tabs`);
  }
  await render('114059', 'Admin');
  await click('Manage tabs'); await click('Add tab');
  const quotaName = document.querySelector<HTMLInputElement>('[aria-label="New tab name"]')!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(quotaName,'Summative Assessment');
  quotaName.dispatchEvent(new Event('input',{bubbles:true})); await tick();
  const originalSet = Storage.prototype.setItem;
  const uuidDescriptor = Object.getOwnPropertyDescriptor(crypto,'randomUUID');
  Object.defineProperty(crypto,'randomUUID',{value:undefined,configurable:true});
  Storage.prototype.setItem = function(key,value) {
    if (key.startsWith('itss.unittablayout.')) throw new DOMException('Browser storage is full','QuotaExceededError');
    return originalSet.call(this,key,value);
  };
  try {
    await click('Create tab');
    for(let i=0;i<100&&!Array.from(document.querySelectorAll('[role="tab"]')).some(item=>item.textContent==='Summative Assessment');i++)await tick();
    assert(tab('Summative Assessment').getAttribute('aria-selected')==='true','Creating a tab works when localStorage cannot accept tab records');
  } finally {
    Storage.prototype.setItem = originalSet;
    if(uuidDescriptor)Object.defineProperty(crypto,'randomUUID',uuidDescriptor);else delete (crypto as any).randomUUID;
  }
  root.render(<div/>); await tick(); await render('114059','Learner');
  assert(tab('Summative Assessment'),'The new assessment tab survives remount');
  await render('114059','Admin');
  await click('Manage tabs'); await click('Add tab');
  const retryName = document.querySelector<HTMLInputElement>('[aria-label="New tab name"]')!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(retryName,'Retry assessment');
  retryName.dispatchEvent(new Event('input',{bubbles:true}));await tick();
  (globalThis as any).contentDatabaseError='Database unavailable';
  try {
    await click('Create tab');
    assert(document.querySelector('[role="alert"]')?.textContent?.includes('Database unavailable'),'Database errors are visible instead of failing silently');
    assert(document.querySelector<HTMLInputElement>('[aria-label="New tab name"]')?.value==='Retry assessment','A failed save keeps the entered tab name');
  } finally { (globalThis as any).contentDatabaseError=null; }
  await click('Create tab');assert(tab('Retry assessment'),'The same form can retry successfully');
  const databaseRows = [...(globalThis as any).contentDatabaseRows.values()] as {key:string;value:string}[];
  const layout = databaseRows.find(row=>row.key.includes('unittablayout.114059.'));
  assert(layout && JSON.parse(layout.value).custom.some((item:any)=>item.title==='Retry assessment'),'Created tabs are committed to the shared database');
  assert(databaseRows.some(row=>row.key===builtUnitKey('114059') && row.value.includes('resources.pdf')),'Uploaded PDF content is committed to the shared database');
  root.render(<div/>); await tick();
  clearUnitPacks();
  const originalOpen=IDBFactory.prototype.open;
  IDBFactory.prototype.open=function(){throw new Error('Browser database disabled');};
  try {
    await loadUnitPack(layout!.key);
    await loadUnitPack(builtUnitKey('114059'));
    assert(unitPackSnapshot(layout!.key)===layout!.value,'Tabs reload from the server without browser persistence');
    assert(readBuiltUnit('114059')?.content.editableDocuments?.[0].sourceName==='resources.pdf','Published PDF reloads from the server without browser persistence');
    await render('114059','Admin');
    assert(tab('Retry assessment'),'Database-backed tabs survive clearing browser content');
  } finally { IDBFactory.prototype.open=originalOpen; }
  (globalThis as any).remountTabFixture=async()=>{root.render(<div/>);await tick();await render('114059','Admin');};
  document.body.dataset.result = "passed";
  document.getElementById("result")!.textContent = "PASS: Admin and Super User rename; add, remove, restore, content persistence and unit isolation; other roles cannot edit or manage tabs";
}
test().catch(error => { document.body.dataset.result = "failed"; document.getElementById("result")!.textContent = String(error); });
