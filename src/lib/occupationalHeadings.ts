export type OccupationalKind = "KM" | "PM" | "WM";
export const OCCUPATIONAL_HEADINGS: Record<OccupationalKind, string> = {
  KM: "Knowledge Modules", PM: "Practical Skills Modules", WM: "Work Experience Modules",
};

export function occupationalHeadingKind(name: string): OccupationalKind | undefined {
  const key = name.toLowerCase().replace(/[^a-z]/g, "");
  if (/^(?:practicalskills?modules?(?:psm)?|psm)$/.test(key)) return "PM";
  if (/^(?:(?:work|workplace)experiencemodules?(?:wem)?|workplacemodules?|wem)$/.test(key)) return "WM";
  if (/^(?:knowledgemodules?(?:km)?|km)$/.test(key)) return "KM";
  return undefined;
}

interface HeadingResource { name: string; sourcePath?: string; id?: string }
interface HeadingModule {
  name: string;
  occupationalKind?: OccupationalKind;
  units: { us: string }[];
  resourceFolders?: HeadingResource[];
}

/** Shared by pack review and saved courses; learning IDs remain unchanged. */
export function groupOccupationalHeadings<T extends HeadingModule>(input: T[], create: (kind: OccupationalKind, source: T, folder?: HeadingResource) => T): T[] {
  const modules = structuredClone(input);
  const groups = new Map<OccupationalKind, T>();
  const removed = new Set<T>();
  const populated = new Set(modules.filter(module => module.units.length || module.resourceFolders?.length));
  for (const module of modules) {
    const kind = module.occupationalKind && ["KM", "PM", "WM"].includes(module.occupationalKind) ? module.occupationalKind : occupationalHeadingKind(module.name);
    if (!kind) continue;
    module.occupationalKind = kind;
    module.name = OCCUPATIONAL_HEADINGS[kind];
    const existing = groups.get(kind);
    if (existing) {
      existing.units.push(...module.units);
      existing.resourceFolders = [...(existing.resourceFolders ?? []), ...(module.resourceFolders ?? [])];
      removed.add(module);
    } else groups.set(kind, module);
  }
  const ensure = (kind: OccupationalKind, source: T, folder?: HeadingResource) => {
    let group = groups.get(kind);
    if (!group) {
      group = create(kind, source, folder); group.occupationalKind = kind; group.name = OCCUPATIONAL_HEADINGS[kind];
      groups.set(kind, group); modules.push(group);
    }
    return group;
  };
  // Snapshot resources before adding their file collections inside headings.
  for (const source of [...modules]) {
    if (removed.has(source)) continue;
    if (!source.resourceFolders) continue;
    const resources = source.resourceFolders ?? [];
    source.resourceFolders = [];
    for (const folder of resources) {
      const kind = occupationalHeadingKind(folder.name);
      if (!kind) { source.resourceFolders.push(folder); continue; }
      const target = ensure(kind, source, folder);
      const resource = { ...folder, name: "Module files" };
      (target.resourceFolders ??= []).push(resource);
    }
  }
  for (const source of [...modules]) {
    if (removed.has(source)) continue;
    const units = source.units;
    source.units = [];
    for (const unit of units) {
      const match = /^\d{6}-\d{3}-\d{2}-(KM|PM|WM)-\d{2,3}$/i.exec(unit.us);
      const kind = match?.[1].toUpperCase() as OccupationalKind | undefined;
      const target = kind && (kind !== "KM" || groups.has("KM") || source.occupationalKind) ? ensure(kind, source) : source;
      if (target && !target.units.some(item => item.us === unit.us)) target.units.push(unit);
    }
  }
  return modules.filter(module => !removed.has(module) && (module.occupationalKind || module.units.length || module.resourceFolders?.length || !populated.has(module)));
}
