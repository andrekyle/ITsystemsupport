const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const source = ts.createSourceFile("content.ts", fs.readFileSync("src/data/content.ts", "utf8"), ts.ScriptTarget.Latest, true);
const defined = [];
function visit(node) {
  if (ts.isPropertyAssignment(node) && node.name.getText(source) === "logbook") {
    let parent = node.parent;
    while (parent && !ts.isPropertyAssignment(parent)) parent = parent.parent;
    if (parent) defined.push(parent.name.getText(source).replace(/['"]/g, ""));
  }
  ts.forEachChild(node, visit);
}
visit(source);
const exportsUnderTest = {};
let published;
const code = ts.transpile(fs.readFileSync("src/lib/logbookRequirements.ts", "utf8"), {module: ts.ModuleKind.CommonJS});
new Function("require", "exports", code)(() => ({readBuiltUnit: () => published}), exportsUnderTest);
const {ITSS_LOGBOOK_UNITS, unitRequiresLogbook} = exportsUnderTest;
const configured = [...defined, "114053", "114072"];
assert.deepEqual([...ITSS_LOGBOOK_UNITS].sort(), configured.sort(), "Configured logbooks include bundled templates and requested practical units");
for (const id of configured) assert(unitRequiresLogbook("itss", id), `${id} has a logbook`);
for (const id of ["114059", "114074", "114076", "114046"]) assert(!unitRequiresLogbook("itss", id), `${id} has no configured logbook`);
assert(!unitRequiresLogbook("genman", "8252"), "Another qualification does not inherit ITSS requirements");
published = {content: {logbook: {assignmentTitle: "Published assignment"}}, files: {}};
assert(unitRequiresLogbook("custom-course", "custom-unit"), "Explicit published logbooks are recognised");
published = {content: {}, files: {logbook: {name: "logbook.pdf"}}};
assert(unitRequiresLogbook("custom-course", "custom-unit"), "Published logbook PDF is recognised");
console.log(`PASS: Configured logbooks: ${configured.join(", ")}; other units excluded; qualifications isolated; published logbooks supported.`);
