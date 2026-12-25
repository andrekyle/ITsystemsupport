import type { CourseDetails, GeneratedCourseModule } from "./courseMetadata";
import { recogniseQctoProgramme } from "./qctoProgrammes";
import type { CourseData } from "../data/courses";
import type { OnboardingPack } from "../store";
import { normalizeFilePath } from "./onboardingFiles";
import { groupOccupationalHeadings, occupationalHeadingKind, OCCUPATIONAL_HEADINGS } from "./occupationalHeadings";

/** Reuse original pack files; later uploads belong only to the course folder. */
export function populateResourceFolders(course: CourseData, pack: OnboardingPack): void {
  for (const module of course.modules) for (const folder of module.resourceFolders ?? []) {
    if (!folder.sourcePath || folder.files.length) continue;
    const path = normalizeFilePath(folder.sourcePath);
    const matching = pack.files.filter(file => normalizeFilePath(file.relativePath || file.name).startsWith(`${path}/`));
    if (!matching.length) throw new Error(`The folder “${folder.name}” was not found in this pack. Read the pack again.`);
    folder.files = matching.map(file => ({ ...file, relativePath: normalizeFilePath(file.relativePath || file.name).slice(path.length + 1) }));
  }
}

export interface QualificationDraft {
  sources?: { title: string; url: string }[];
  qualification: Pick<CourseDetails, "title" | "saqaId" | "nqfLevel" | "credits" | "description">;
  modules: GeneratedCourseModule[];
  issues: string[];
}
export function packCourseDetails(draft: QualificationDraft): CourseDetails {
  return { ...draft.qualification, unitCounts: draft.modules.map(module => module.units.length), moduleNames: draft.modules.map(module => module.name.trim()), unitCodes: draft.modules.map(module => module.units.map(unit => unit.us.trim())) };
}
export function readQualificationDraft(value: unknown): QualificationDraft {
  const draft = value as QualificationDraft;
  if (!draft?.qualification || !Array.isArray(draft.modules) || !draft.modules.length || draft.modules.length > 120 || !Array.isArray(draft.issues)) throw new Error(`No usable module structure was found. Add the qualification outline and module-to-unit mapping to the pack and try again.${Array.isArray(draft?.issues) ? ` ${draft.issues.filter(issue => typeof issue === "string").join(" ").slice(0, 1000)}` : ""}`);
  const string = (v: unknown) => typeof v === "string" && v.length <= 4000;
  if (![draft.qualification.title, draft.qualification.saqaId, draft.qualification.description, ...draft.issues].every(string)) throw new Error("The pack returned invalid qualification details.");
  const normalize = (v: unknown, fallback: number) => v === null ? fallback : v;
  draft.qualification.nqfLevel = normalize(draft.qualification.nqfLevel, 0) as number;
  draft.qualification.credits = normalize(draft.qualification.credits, -1) as number;
  const knownCodes = new Set(draft.modules.flatMap(module => Array.isArray(module?.units) ? module.units.map(unit => typeof unit?.us === 'string' ? unit.us.toUpperCase() : undefined) : []));
  let recognized = 0;
  let total = 0;
  for (const module of draft.modules) {
    // AI may return each coded folder as a top-level module with no units.
    // The code identifies the learning tile; group before applying heading limits.
    const basename = typeof module?.name === "string" ? module.name.replace(/\\/g, "/").split("/").pop()! : "";
    const coded = /^(\d{6}-\d{3}-\d{2}-(KM|PM|WM)-\d{2,3})(?=$|[\s_:(-])/i.exec(basename);
    if (coded && Array.isArray(module.units)) {
      const code = coded[1].toUpperCase();
      const kind = coded[2].toUpperCase() as "KM" | "PM" | "WM";
      if (!knownCodes.has(code)) {
        module.units.push({ us: code, title: basename.slice(coded[0].length).replace(/^[\s_:()-]+/, "").trim() || code, nqf: 0, credits: -1, description: module.description, outcomes: [] });
        knownCodes.add(code);
        recognized++;
      }
      module.name = OCCUPATIONAL_HEADINGS[kind];
      module.occupationalKind = kind;
    }
    if (!module || !string(module.name) || !string(module.description) || !Array.isArray(module.outcomes) || !module.outcomes.every(string) || !Array.isArray(module.units) || (!module.units.length && !module.resourceFolders?.length && !occupationalHeadingKind(module.name)) || module.units.length > 100) throw new Error("The pack has an incomplete module-to-unit mapping. Add a module outline and retry.");
    if (module.resourceFolders !== undefined && (!Array.isArray(module.resourceFolders) || module.resourceFolders.length > 100 || module.resourceFolders.some(folder => !folder || !string(folder.name) || !folder.name.trim() || !string(folder.sourcePath) || !folder.sourcePath.trim() || folder.sourcePath.split('/').some(part => !part || part === '.' || part === '..')))) throw new Error("The pack returned invalid resource folders.");
    // Curriculum codes identify learning modules without requiring another
    // nested unit folder. Do not let AI downgrade them to resource folders.
    module.resourceFolders = module.resourceFolders?.filter(folder => {
      const basename = folder.sourcePath.split('/').pop()!;
      const match = /^(\d{6}-\d{3}-\d{2}-(?:KM|PM|WM)-\d{2,3})(?=$|[\s_:(-])/i.exec(basename);
      if (!match) return true;
      const code = match[1].toUpperCase();
      if (!knownCodes.has(code)) {
        const title = basename.slice(match[0].length).replace(/^[\s_:()–—-]+/, '').trim();
        module.units.push({ us: code, title: title || code, nqf: 0, credits: -1, description: `Learning materials for ${code}.`, outcomes: [] });
        knownCodes.add(code);
        recognized++;
      }
      return false;
    });
    total += module.units.length;
    for (const unit of module.units) {
      if (!unit || !string(unit.us) || !string(unit.title) || !string(unit.description) || !Array.isArray(unit.outcomes) || !unit.outcomes.every(string)) throw new Error("The pack returned incomplete unit metadata.");
      unit.nqf = normalize(unit.nqf, 0) as number;
      unit.credits = normalize(unit.credits, -1) as number;
    }
  }
  draft.modules = groupOccupationalHeadings(draft.modules, (kind) => ({ name: OCCUPATIONAL_HEADINGS[kind], description: `${OCCUPATIONAL_HEADINGS[kind]} for this qualification.`, outcomes: [`Complete the ${OCCUPATIONAL_HEADINGS[kind].toLowerCase()} for this qualification.`], units: [] }));
  if (draft.modules.length > 20 || draft.modules.some(module => module.units.length > 30)) throw new Error("Review the heading groups: a course supports up to 20 headings and 30 learning modules per heading.");
  if (total > 100) throw new Error("A course can contain at most 100 unit standards.");
  if (recognized) {
    draft.issues = draft.issues.filter(issue => !/no unit standards.*found|modules contain only resource|folder structure does not clearly map|included as resourceFolders|no unit entries created|no further subdivision.*unit standards|learning modules without embedded units/i.test(issue));
    draft.issues.unshift(`Recognized ${recognized} coded KM/PM/WM learning modules from folder paths. They are learning tiles, not resource folders. Review their titles, NQF levels, credits and learning outcomes against the curriculum; these facts were not inferred from codes.`);
  }
  recogniseQctoProgramme(draft);
  return draft;
}
