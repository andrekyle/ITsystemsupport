import type { QualificationDraft } from "./qualificationPack";
import { qctoSkillsProgrammeCode } from "./saqaCodes";

const conflictSources: Record<string, { title: string; url: string }> = {
  "SP-210502": { title: "QCTO skills programme document: Conflict Management (SP-210502)", url: "https://azandie.co.za/wp-content/uploads/2023/11/SP-Conflict-Management-Skills-Program.pdf" },
  "SP-210409": { title: "QCTO Circular 1 of 2026: Conflict Management (SP-210409)", url: "https://mict.org.za/wp-content/uploads/2026/07/QCTO-Circular-1-of-2026.pdf" },
};

export function qctoProgrammeSource(code: string) {
  return conflictSources[qctoSkillsProgrammeCode(code) ?? ""] ?? { title: "QCTO website", url: "https://www.qcto.org.za/" };
}

/** Preserve each documented programme ID; never alias it to another registration. */
export function recogniseQctoProgramme(draft: QualificationDraft): boolean {
  const q = draft.qualification;
  let code = qctoSkillsProgrammeCode(q.saqaId);
  // This numeric reference is also used for the documented Conflict Management SP.
  // Require the title as evidence so unrelated numeric SAQA records stay numeric.
  if (!code && q.saqaId.trim() === "210502" && /^conflict management$/i.test(q.title.trim())) code = "SP-210502";
  if (!code) return false;
  q.saqaId = code;
  if (conflictSources[code]) {
    if (!q.title.trim()) q.title = "Conflict Management";
    if (q.nqfLevel < 1) q.nqfLevel = 5;
    if (q.credits < 0) q.credits = 8;
    const source = conflictSources[code];
    draft.sources = [...(draft.sources ?? []).filter(item => item.url !== source.url), source];
    const note = "Conflict Management appears in sources under SP-210502 and SP-210409. The selected code has been preserved. Confirm the programme code, title, NQF level and credits against your approved QCTO programme document; the codes have not been treated as equivalent.";
    if (!draft.issues.includes(note)) draft.issues.push(note);
  }
  const note = "QCTO skills programme: review programme and module details against the approved curriculum. SP codes are not numeric SAQA qualification IDs. Uncoded topic folders remain resource folders; no SAQA unit standards or curriculum codes have been invented. Registration dates and provider accreditation have not been verified.";
  if (!draft.issues.includes(note)) draft.issues.push(note);
  return true;
}
