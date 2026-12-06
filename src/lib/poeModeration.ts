import type { PoeReview } from "../store";

export function canUpholdPoeResult(review: PoeReview | undefined): boolean {
  return !!review && (review.status === "competent" || review.status === "nyc") &&
    !!review.assessmentStamp && !!review.moderationStamp;
}
