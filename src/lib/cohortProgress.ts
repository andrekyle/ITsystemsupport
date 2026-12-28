import { activeCourseId } from '../data/courses';
import { MODULES } from '../data/course';
import { isAdminRole, type Profile } from '../types';
import { overallStats, unitCompletion, unitProgress, type OutcomeMap, type UnitOutcome } from '../store';
import { assignmentForCourse, canSeeCourse, type StaffAssignments } from './assignments';
import { isEnrolledInCourse } from './courseEnrolment';
import { bestPoeDocs, bestProgress, cloudProfileIds, dedupeProfiles, mergeProfileWithCloud, remoteOnlyProfiles, type CloudLearnerData } from './directory';

/** Scope before aggregating: staff records never contribute to learner totals. */
export function cohortProgressRecords(viewer: Profile, local: Profile[], cloud: CloudLearnerData | null,
  assignments: StaffAssignments, outcomes: OutcomeMap) {
  const known = [...local, ...(cloud?.profiles ?? [])];
  const courseId = activeCourseId();
  if (!canSeeCourse(viewer, courseId, assignments, known)) return [];
  const assignment = assignmentForCourse(viewer, assignments, courseId, known);
  const profiles = dedupeProfiles([
    ...local.map(person => mergeProfileWithCloud(person, cloud)),
    ...remoteOnlyProfiles(local, cloud?.profiles ?? []),
  ]);
  return profiles.filter(person => person.role === 'Learner' && isEnrolledInCourse(person, courseId) &&
    (isAdminRole(viewer.role) || assignment.allCohorts === true || [...cloudProfileIds(person, cloud), person.id, person.cloudUserId]
      .some(id => !!id && assignment.learnerIds.includes(id))))
    .map(person => {
      const progress = bestProgress(person, cloud);
      const poe = bestPoeDocs(person, cloud);
      const assessed: Record<string, UnitOutcome> = {};
      for (const id of cloudProfileIds(person, cloud)) {
        for (const [us, outcome] of Object.entries(outcomes[id] ?? {})) {
          if (!assessed[us] || (Date.parse(outcome.at) || 0) > (Date.parse(assessed[us].at) || 0)) assessed[us] = outcome;
        }
      }
      return { person, progress, poe, stats: overallStats(progress, poe, assessed) };
    });
}

export function aggregateCohortProgress(records: ReturnType<typeof cohortProgressRecords>) {
  const count = records.length;
  const units = Object.fromEntries(MODULES.flatMap(module => module.units.map(unit => {
    let completed = 0; let inProgress = 0; let total = 0;
    for (const record of records) {
      const progress = unitProgress(record.progress, unit.us, record.poe);
      total += progress;
      if (unitCompletion(record.progress, unit.us) === 1) completed++;
      else if (progress > 0) inProgress++;
    }
    return [unit.us, { completed, inProgress, notStarted: count - completed - inProgress, average: count ? total / count : 0 }];
  })));
  return {
    count, units,
    overall: count ? records.reduce((sum, record) => sum + record.stats.overall, 0) / count : 0,
    completed: records.reduce((sum, record) => sum + record.stats.unitsCompleted, 0),
    inProgress: records.reduce((sum, record) => sum + record.stats.unitsInProgress, 0),
    credits: records.reduce((sum, record) => sum + record.stats.creditsEarned, 0),
  };
}
