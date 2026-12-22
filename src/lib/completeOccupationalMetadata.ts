import type { QualificationDraft } from "./qualificationPack";
import { occupationalModuleCode } from "./saqaCodes";
import { saqaQualificationUrl } from "./occupationalMetadata";

export async function completeOccupationalMetadata(
  draft: QualificationDraft, token: string | undefined, model: string,
  onUpdate: (draft: QualificationDraft) => void,
  onProgress: (message: string, completed: number, total: number) => void,
  refresh: boolean,
): Promise<void> {
  const units = draft.modules.flatMap(module => module.units).filter(unit => occupationalModuleCode(unit.us));
  if (!units.length) return;
  const q = draft.qualification;
  const missing = units.some(unit => !unit.title.trim() || unit.title === unit.us || unit.nqf < 1 || unit.credits < 0 || !unit.description?.trim() || !unit.outcomes?.length || !unit.metadataSource);
  if (!refresh && !missing && /^[1-9]\d{0,8}$/.test(q.saqaId) && q.title.trim() && q.nqfLevel >= 1 && q.credits >= 0) return;
  onProgress("Finding the parent SAQA qualification and researching occupational modules…", 0, 1);
  const response = await fetch("/api/occupational-metadata", {
    method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ codes: units.map(unit => unit.us), qualificationId: /^[1-9]\d{0,8}$/.test(q.saqaId.trim()) ? q.saqaId.trim() : "", model }),
    signal: AbortSignal.timeout(280000),
  });
  const raw = await response.text();
  let result;
  try { result = JSON.parse(raw); }
  catch { throw new Error(`SAQA occupational research returned HTTP ${response.status} without a readable result. Retry the research.`); }
  if (!response.ok || result?.error) throw new Error(typeof result?.error === "string" ? result.error : `SAQA occupational research failed (HTTP ${response.status}).`);
  const sourceUrl = saqaQualificationUrl(result?.sourceUrl);
  const metadata = result?.qualification;
  const validText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= 4000;
  if (!sourceUrl || !metadata || metadata.saqaId !== new URL(sourceUrl).searchParams.get("id") || /^[1-9]\d{0,8}$/.test(q.saqaId.trim()) && metadata.saqaId !== q.saqaId.trim() || !validText(metadata.title) || !validText(metadata.description)
    || !Number.isInteger(metadata.nqfLevel) || metadata.nqfLevel < 1 || metadata.nqfLevel > 10 || !Number.isInteger(metadata.credits) || metadata.credits < 0
    || !Array.isArray(result.units) || result.units.length !== units.length || new Set(result.units.map((unit: any) => unit?.us)).size !== units.length) throw new Error("SAQA research returned incomplete or mismatched qualification metadata.");
  // Validate the entire response before changing any draft fields.
  const resolved = units.map(unit => {
    const found = result.units.find((candidate: any) => candidate?.us === unit.us);
    if (!found || !validText(found.title) || !validText(found.description) || !validText(found.sourceCode)
      || !Number.isInteger(found.nqf) || found.nqf < 1 || found.nqf > 10 || !Number.isInteger(found.credits) || found.credits < 0
      || !Array.isArray(found.outcomes) || !found.outcomes.length || found.outcomes.length > 10 || !found.outcomes.every(validText)) throw new Error(`SAQA research did not return complete metadata for ${unit.us}. Retry the research.`);
    return { unit, found };
  });
  Object.assign(q, { saqaId: metadata.saqaId, title: metadata.title, nqfLevel: metadata.nqfLevel, credits: metadata.credits, description: metadata.description });
  for (const { unit, found } of resolved) Object.assign(unit, { title: found.title, nqf: found.nqf, credits: found.credits, description: found.description, outcomes: found.outcomes, metadataSource: sourceUrl });
  draft.sources = [...(draft.sources ?? []).filter(source => source.url !== sourceUrl), { title: `SAQA ${q.saqaId}: ${q.title}`, url: sourceUrl }];
  draft.issues = draft.issues.filter(issue => !/Occupational module codes cannot|pack folder names did not provide a valid qualification SAQA ID|Recognized \d+ coded KM\/PM\/WM|Qualification SAQA ID.*missing/i.test(issue));
  const note = "Occupational module titles, NQF levels and credits were read from the parent SAQA qualification. Descriptions and learning outcomes are AI suggestions based on that record; review before saving.";
  if (!draft.issues.includes(note)) draft.issues.push(note);
  const aliases = resolved.filter(({ unit, found }) => found.sourceCode.replace(/\s+/g, "").replace(/-(KM|PM|WM)(\d)/i, "-$1-$2").toUpperCase() !== unit.us.toUpperCase());
  if (aliases.length) {
    const note = `SAQA contains printed code discrepancies: ${aliases.map(({ unit, found }) => `${unit.us} is printed as ${found.sourceCode}`).join("; ")}. The unique module suffix within the verified qualification was used; review against the curriculum.`;
    if (!draft.issues.includes(note)) draft.issues.push(note);
  }
  onUpdate(structuredClone(draft));
  onProgress("SAQA occupational metadata ready for review.", 1, 1);
}
