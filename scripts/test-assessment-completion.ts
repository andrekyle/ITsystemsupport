import assert from "node:assert/strict";
import { workbookCompletion, documentCompletion } from "../src/lib/assessmentCompletion";
import { WORKBOOK_8252 } from "../src/data/workbook8252";
import type { PracticalTaskDocument } from "../src/types";

const keys = WORKBOOK_8252.outcomes.flatMap(outcome => outcome.questions.map(question => `learner-workbook.${outcome.id}.${question.id}.answer`));
const values = Object.fromEntries(keys.map(key => [key, "Learner response"]));
assert.deepEqual(workbookCompletion(WORKBOOK_8252, {}, ""), { answered: 0, total: keys.length });
assert.equal(workbookCompletion(WORKBOOK_8252, { "learner-workbook.full-name": "Student", "learner-workbook.mark.so1": "100" }, "").answered, 0);
assert.deepEqual(workbookCompletion(WORKBOOK_8252, values, ""), { answered: keys.length, total: keys.length });
assert.equal(workbookCompletion(WORKBOOK_8252, { ...values, [keys.at(-1)!]: " \n " }, "").answered, keys.length - 1);
assert.equal(workbookCompletion(undefined, values, "").total, 0);
assert.equal(workbookCompletion(WORKBOOK_8252, values, "editable-document.summative.").answered, 0, "Workbook answers cannot submit a separate summative assessment");
const document: PracticalTaskDocument = { title: "Assessment", sections: [{ id: "questions", title: "Questions", items: [{ id: "q1", text: "Explain", responseLabel: "Answer" }, { id: "q2", text: "Describe", responseLabel: "Answer" }] }] };
const prefix = "editable-document.summative.";
assert.deepEqual(documentCompletion(document, { [`${prefix}practical.questions.q1`]: "Answer" }, prefix), { answered: 1, total: 2 });
assert.deepEqual(documentCompletion(document, { [`${prefix}practical.questions.q1`]: "Answer", [`${prefix}practical.questions.q2`]: "Answer" }, prefix), { answered: 2, total: 2 });
const replica = { ...document, replica: { sections: [{ title: "Questions", fields: [
  { id: "q1", label: "Name three report types", type: "textarea" },
  { id: "q2", label: "Explain the purpose of reports", type: "textarea" },
  { id: "name", label: "Learner name", type: "text" },
] }, { title: "Assessor", fields: [{ id: "decision", label: "Decision", type: "text" }] }] } } as PracticalTaskDocument;
assert.deepEqual(documentCompletion(replica, { [`${prefix}replica.answers`]: JSON.stringify({ q1: "Types", q2: "Purpose" }) }, prefix), { answered: 2, total: 2 }, "Learner questions count, identity and staff decisions do not");
assert.equal(documentCompletion(replica, { [`${prefix}replica.answers`]: "invalid JSON" }, prefix).answered, 0);
console.log("PASS: empty, metadata-only, partial, complete, whitespace, missing definitions and independent summative answers");
