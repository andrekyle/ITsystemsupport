import type { ClientDashboardData, ClientLearner } from './clientPortal';

/** Deliberately independent of staff profiles, browser caches and saved reports. */
export function buildClientReportData(client: string, cohort: ClientLearner[], dashboard: ClientDashboardData | null) {
  const learners = cohort.map(learner => {
    const snapshot = dashboard?.learners.find(item => item.learner_ref === learner.learner_ref);
    return {
      name: learner.name,
      programme: learner.programme,
      status: learner.status,
      startDate: learner.start_date,
      endDate: learner.end_date,
      unitProgress: snapshot ? Object.entries(snapshot.progress.units ?? {}).map(([unit, progress]) => ({
        unit,
        activities: Object.fromEntries(Object.entries(progress.activities ?? {}).filter(([, value]) => typeof value === 'boolean')),
        quizAttempts: (progress.quiz?.attempts ?? 0) + Object.values(progress.quizzes ?? {}).reduce((sum, quiz) => sum + (quiz.attempts ?? 0), 0),
        exerciseAttempts: Object.values(progress.exercises ?? {}).reduce((sum, exercise) => sum + (exercise.attempts ?? 0), 0),
      })) : null,
    };
  });
  return {
    client,
    scope: 'Only the provider-published cohort and dashboard records for this client.',
    totalLearners: learners.length,
    learners,
    attendance: cohort.length ? (dashboard?.attendance ?? []).map(register => ({
      date: register.date,
      signedLearners: cohort.filter(learner => register.rows[learner.learner_ref] || Object.values(register.rows).some(row =>
        `${row.name ?? ''} ${row.surname ?? ''}`.trim().toLowerCase() === learner.name.trim().toLowerCase()
      )).map(learner => learner.name),
    })) : [],
    limitations: 'Missing results are not recorded, not zero. Do not infer assessor decisions, marks, credits, or historical trends from attempt counts. Never introduce learners outside this published cohort.',
  };
}
