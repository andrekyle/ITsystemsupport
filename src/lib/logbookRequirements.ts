import { readBuiltUnit } from "./builtUnits";
import type { UnitContent } from "../types";

/** Provider-configured logbooks: bundled templates plus the requested practical units.
 * This list does not represent a SAQA requirement for a separate logbook document.
 */
export const ITSS_LOGBOOK_UNITS = ["8252", "10135", "114050", "114051", "114055", "114053", "114072"] as const;

export function unitRequiresLogbook(courseId: string, unitId: string, content?: UnitContent): boolean {
  if (courseId === "itss" && ITSS_LOGBOOK_UNITS.some(id => id === unitId)) return true;
  const published = readBuiltUnit(unitId);
  return !!(content?.logbook || published?.content.logbook || published?.files.logbook);
}
