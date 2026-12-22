/** Keep local legacy section references; use the parent ID for SAQA lookups. */
export function saqaUnitStandardId(code: unknown): string | null {
  if (typeof code !== "string") return null;
  return /^([1-9]\d{0,8})(?:[._]\d{1,9}){0,4}$/.exec(code)?.[1] ?? null;
}

/** Occupational curriculum codes are not SAQA unit-standard lookup IDs. */
export function occupationalModuleCode(code: unknown): boolean {
  return typeof code === "string" && /^\d{6}-\d{3}-\d{2}-(?:KM|PM|WM)-\d{2,3}$/i.test(code);
}

export function validCourseUnitCode(code: unknown): boolean {
  return !!saqaUnitStandardId(code) || occupationalModuleCode(code);
}
