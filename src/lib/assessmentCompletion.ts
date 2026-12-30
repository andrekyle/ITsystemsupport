import type { PracticalTaskDocument, WorkbookSpec } from "../types";

type Values = Record<string, string | boolean>;
const answered = (value: unknown): boolean => typeof value === "string" ? !!value.trim()
  : Array.isArray(value) ? value.some(answered) : value === true || typeof value === "number";
const staffField = /\b(assessor|moderator|facilitator|feedback|judg(?:e)?ment|competent|marks?|score)\b/i;
const identityField = /^(?:(?:learner|student|full|first|last)\s+)?(?:name(?:\s*(?:&|and)\s*surname)?|surname|contact(?: details)?|telephone|email(?: address)?|organisation|signature|date(?: of completion| started| completed)?|venue|address|id number)\s*:?$/i;

/** Count the current assessment's learner responses, never generated PDFs or marks. */
export function workbookCompletion(workbook: WorkbookSpec | undefined, values: Values, prefix: string, generated = false) {
  const keys = workbook?.outcomes.flatMap(outcome => outcome.questions.map(question =>
    `${prefix}${generated ? "built-workbook" : "learner-workbook"}.${outcome.id}.${question.id}${generated ? "" : ".answer"}`)) ?? [];
  return { answered: keys.filter(key => answered(values[key])).length, total: keys.length };
}

export function documentCompletion(document: PracticalTaskDocument, values: Values, prefix: string) {
  if (document.replica) {
    let saved: Record<string, unknown> = {};
    try {
      const parsed: unknown = JSON.parse(String(values[`${prefix}replica.answers`] ?? "{}"));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) saved = parsed as Record<string, unknown>;
    } catch { /* Invalid answers cannot establish completion. */ }
    const fields = document.replica.sections.flatMap(section => section.fields.filter(field =>
      !staffField.test(`${section.title} ${field.label}`) && !identityField.test(field.label) && field.type !== "signature"));
    return { answered: fields.filter(field => answered(saved[field.id])).length, total: fields.length };
  }
  const keys = document.sections.flatMap(section => {
    if (staffField.test(section.title)) return [];
    if (section.blocks?.length) return section.blocks.flatMap(block => {
      if (block.kind === "item" && block.item.responseLabel) return [`${prefix}practical.${section.id}.${block.item.id}`];
      if (block.kind === "field" && !staffField.test(block.field.label) && !identityField.test(block.field.label)) return [`${prefix}practical.${section.id}.${block.field.id}`];
      if (block.kind === "table") return block.rows.flatMap((row, r) => row.flatMap((cell, c) =>
        (!cell.trim() || /^[_\u2026.\s]{3,}$/.test(cell)) && !staffField.test(block.headers[c] ?? "")
          ? [`${prefix}practical.${section.id}.${block.id}.${r}.${c}`] : []));
      return [];
    });
    return [
      ...(section.items ?? []).map(item => `${prefix}practical.${section.id}.${item.id}`),
      ...(section.fields ?? []).filter(field => !staffField.test(field.label) && !identityField.test(field.label)).map(field => `${prefix}practical.${section.id}.${field.id}`),
    ];
  });
  return { answered: keys.filter(key => answered(values[key])).length, total: keys.length };
}
