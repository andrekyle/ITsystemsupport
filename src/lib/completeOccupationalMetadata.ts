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
  const includeKinds = [...new Set(draft.modules.filter(module => module.occupationalKind && !module.units.length).map(module => module.occupationalKind!))];
  if (!units.length && !includeKinds.length) return;
  const q = draft.qualification;
  const missing = units.some(unit => !unit.title.trim() || unit.title === unit.us || unit.nqf < 1 || unit.credits < 0 || !unit.description?.trim() || !unit.outcomes?.length || !unit.metadataSource);
  if (!refresh && !missing && !includeKinds.length && /^[1-9]\d{0,8}$/.test(q.saqaId) && q.title.trim() && q.nqfLevel >= 1 && q.credits >= 0) return;
  onProgress("Finding the parent SAQA qualification and researching occupational modules…", 0, 1);
  const response = await fetch("/api/occupational-metadata", {
    method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ codes: units.map(unit => unit.us), includeKinds, qualificationId: /^[1-9]\d{0,8}$/.test(q.saqaId.trim()) ? q.saqaId.trim() : "", model }),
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
    || !Array.isArray(result.units) || result.units.length > 100 || new Set(result.units.map((unit: any) => unit?.us)).size !== result.units.length
    || units.some(unit => !result.units.some((found: any) => found?.us === unit.us))) throw new Error("SAQA research returned incomplete or mismatched qualification metadata.");
  for (const kind of includeKinds) if (!result.units.some((unit: any) => typeof unit?.us === "string" && unit.us.includes(`-${kind}-`))) throw new Error(`SAQA research did not return any ${kind} modules for the heading.`);
  // Validate the entire response before changing any draft fields.
  const resolved = result.units.map((found: any) => {
    if (!occupationalModuleCode(found?.us)) throw new Error("SAQA research returned an invalid occupational module code.");
    const existing = units.find(unit => unit.us === found.us);
    const kind = /-(KM|PM|WM)-/i.exec(found.us)![1].toUpperCase() as "KM" | "PM" | "WM";
    const target = !existing ? draft.modules.find(module => module.occupationalKind === kind) : undefined;
    if (!existing && (!includeKinds.includes(kind) || !target || units.length && found.us.slice(0, 13) !== units[0].us.slice(0, 13))) throw new Error(`SAQA research returned an unrequested module: ${found.us}.`);
    const unit = existing ?? { us: found.us, title: "", nqf: 0, credits: -1, description: "", outcomes: [] };
    if (!found || !validText(found.title) || !validText(found.description) || !validText(found.sourceCode)
      || !Number.isInteger(found.nqf) || found.nqf < 1 || found.nqf > 10 || !Number.isInteger(found.credits) || found.credits < 0
      || !Array.isArray(found.outcomes) || !found.outcomes.length || found.outcomes.length > 10 || !found.outcomes.every(validText)) throw new Error(`SAQA research did not return complete metadata for ${unit.us}. Retry the research.`);
    return { unit, found, target };
  });
  Object.assign(q, { saqaId: metadata.saqaId, title: metadata.title, nqfLevel: metadata.nqfLevel, credits: metadata.credits, description: metadata.description });
  for (const { unit, found, target } of resolved) {
    Object.assign(unit, { title: found.title, nqf: found.nqf, credits: found.credits, description: found.description, outcomes: found.outcomes, metadataSource: sourceUrl });
    if (target) target.units.push(unit);
  }
  draft.sources = [...(draft.sources ?? []).filter(source => source.url !== sourceUrl), { title: `SAQA ${q.saqaId}: ${q.title}`, url: sourceUrl }];
  draft.issues = draft.issues.filter(issue => !/Occupational module codes cannot|pack folder names did not provide a valid qualification SAQA ID|Recognized \d+ coded KM\/PM\/WM|Qualification SAQA ID.*missing/i.test(issue));
  const note = "Occupational module titles, NQF levels and credits were read from the parent SAQA qualification. Descriptions and learning outcomes are AI suggestions based on that record; review before saving.";
  if (!draft.issues.includes(note)) draft.issues.push(note);
  const aliases = resolved.filter(({ unit, found }: { unit: { us: string }; found: any }) => found.sourceCode.replace(/\s+/g, "").replace(/-(KM|PM|WM)(\d)/i, "-$1-$2").toUpperCase() !== unit.us.toUpperCase());
  if (aliases.length) {
    const note = `SAQA contains printed code discrepancies: ${aliases.map(({ unit, found }: { unit: { us: string }; found: any }) => `${unit.us} is printed as ${found.sourceCode}`).join("; ")}. The unique module suffix within the verified qualification was used; review against the curriculum.`;
    if (!draft.issues.includes(note)) draft.issues.push(note);
  }
  onUpdate(structuredClone(draft));
  onProgress("SAQA occupational metadata ready for review.", 1, 1);
}
