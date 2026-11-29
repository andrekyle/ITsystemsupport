import type { Profile } from "../types";
import { activeCourse, getCourses, saveCourse } from "../data/courses";

/** Each qualification owns its learner roster. The original IT qualification
 * keeps its legacy all-learner behaviour until an explicit roster is saved. */
export function isEnrolledInCourse(profile: Profile, courseId?: string): boolean {
  if (profile.role !== "Learner") return true;
  const course = courseId ? getCourses().find(item => item.id === courseId) : activeCourse();
  if (!course) return false;
  const ids = course.learnerIds ?? [];
  if (course.id === "itss" && ids.length === 0) return true;
  return ids.includes(profile.id) || (!!profile.cloudUserId && ids.includes(profile.cloudUserId));
}
export function enrolCourseLearners(profiles: Profile[]) {
  const course = activeCourse();
  const ids = new Set(course.learnerIds ?? []);
  for (const profile of profiles) { ids.add(profile.id); if (profile.cloudUserId) ids.add(profile.cloudUserId); }
  saveCourse({ ...course, learnerIds: [...ids] });
}
