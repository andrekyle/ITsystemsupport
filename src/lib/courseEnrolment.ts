import type { Profile } from "../types";
import { activeCourse, getCourses, saveCourse } from "../data/courses";

/** Every learner must be explicitly enrolled in each qualification. */
export function isEnrolledInCourse(profile: Profile, courseId?: string): boolean {
  if (profile.role !== "Learner") return true;
  const course = courseId ? getCourses().find(item => item.id === courseId) : activeCourse();
  if (!course) return false;
  const ids = course.learnerIds ?? [];
  return ids.includes(profile.id) || (!!profile.cloudUserId && ids.includes(profile.cloudUserId));
}
export function enrolCourseLearners(profiles: Profile[]) {
  const course = activeCourse();
  const ids = new Set(course.learnerIds ?? []);
  for (const profile of profiles) { ids.add(profile.id); if (profile.cloudUserId) ids.add(profile.cloudUserId); }
  saveCourse({ ...course, learnerIds: [...ids] });
}
