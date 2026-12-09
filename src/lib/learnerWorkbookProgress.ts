import type { Profile, ProgressState } from "../types";
import { bestProgress, cloudProfileIds, fetchCloudProgress, resolveCloudLink, type CloudLearnerData } from "./directory";
import { mergeProgressEvidence } from "./progressEvidence";
import { supabase } from "./supabase";

/** Load one learner's current answers independently of the bulk directory snapshot. */
export async function loadLearnerWorkbookProgress(learner: Profile, cloud: CloudLearnerData | null): Promise<ProgressState> {
  const baseline = bestProgress(learner, cloud);
  if (!supabase) return baseline;
  const link = resolveCloudLink(learner, cloud);
  const owner = learner.cloudUserId ?? link?.owner ?? cloud?.owners[learner.id] ?? "";
  const aliases = [...cloudProfileIds(learner, cloud), ...(owner ? [owner] : [])];
  const saved = await fetchCloudProgress(owner, link?.cloudId ?? learner.id, learner.id, aliases, true);
  return saved ? mergeProgressEvidence(baseline, saved) : baseline;
}
