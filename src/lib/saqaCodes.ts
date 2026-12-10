/** Keep local legacy section references; use the parent ID for SAQA lookups. */
export function saqaUnitStandardId(code: unknown): string | null {
  if (typeof code !== "string") return null;
  return /^([1-9]\d{0,8})(?:[._]\d{1,9}){0,4}$/.exec(code)?.[1] ?? null;
}
