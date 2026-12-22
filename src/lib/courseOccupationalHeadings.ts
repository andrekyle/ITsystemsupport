import type { CourseData } from "../data/courses";
import { groupOccupationalHeadings, OCCUPATIONAL_HEADINGS } from "./occupationalHeadings";
import { occupationalModuleCode } from "./saqaCodes";

/** View migration preserves course/unit IDs and existing uploaded files. */
export function courseWithOccupationalHeadings(course: CourseData): CourseData {
  if (!course.sourcePack && !course.modules.some(module => module.units.some(unit => occupationalModuleCode(unit.us)))) return course;
  return { ...course, modules: groupOccupationalHeadings(course.modules, kind => ({
    id: `${course.id}-heading-${kind.toLowerCase()}`, name: OCCUPATIONAL_HEADINGS[kind], icon: "folder", activities: 0,
    description: `${OCCUPATIONAL_HEADINGS[kind]} for this qualification.`, units: [],
  })) };
}
