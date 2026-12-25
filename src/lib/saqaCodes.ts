/** Keep local legacy section references; use the parent ID for SAQA lookups. */
export function saqaUnitStandardId(code: unknown): string | null {
  if (typeof code !== "string") return null;
  return /^([1-9]\d{0,8})(?:[._]\d{1,9}){0,4}$/.exec(code)?.[1] ?? null;
}

/** Occupational curriculum codes are not SAQA unit-standard lookup IDs. */
export function normalizeOccupationalModuleCode(code: unknown): string | null {
  if (typeof code !== "string") return null;
  const match = /^(\d{6})\s*-\s*(\d{3})\s*-\s*(\d{2})\s*-\s*(KM|PM|WM)\s*-?\s*(\d{2,3})$/i.exec(code.trim());
  return match ? `${match[1]}-${match[2]}-${match[3]}-${match[4].toUpperCase()}-${match[5]}` : null;
}

export function occupationalModuleCode(code: unknown): boolean {
  return typeof code === "string" && /^\d{6}-\d{3}-\d{2}-(?:KM|PM|WM)-\d{2,3}$/i.test(code);
}

export function validCourseUnitCode(code: unknown): boolean {
  return !!saqaUnitStandardId(code) || occupationalModuleCode(code);
}
/** QCTO skills-programme IDs are separate from numeric SAQA registrations. */
export function qctoSkillsProgrammeCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^SP\s*[-:]?\s*(\d{6,7})$/i.exec(value.trim());
  return match ? `SP-${match[1]}` : null;
}

export function validQualificationCode(value: unknown): boolean {
  return typeof value === "string" && (/^[1-9]\d{0,8}$/.test(value.trim()) || !!qctoSkillsProgrammeCode(value));
}
