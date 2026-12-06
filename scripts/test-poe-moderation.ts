import assert from "node:assert/strict";
import { canUpholdPoeResult } from "../src/lib/poeModeration";
import type { PoeReview } from "../src/store";

const base: PoeReview = { byId: "assessor", by: "Assessor", at: "2026-12-06" };
const stamp = { name: "signed.pdf", uploadedAt: "2026-12-06" } as NonNullable<PoeReview["assessmentStamp"]>;
assert.equal(canUpholdPoeResult(undefined), false);
assert.equal(canUpholdPoeResult({ ...base, assessmentStamp: stamp, moderationStamp: stamp }), false, "Stamps alone do not constitute a marked assessment");
for (const status of ["competent", "nyc"] as const) {
  const marked = { ...base, status };
  assert.equal(canUpholdPoeResult(marked), false);
  assert.equal(canUpholdPoeResult({ ...marked, assessmentStamp: stamp }), false, "Moderator must stamp before upholding");
  assert.equal(canUpholdPoeResult({ ...marked, moderationStamp: stamp }), false, "Assessor stamp is also required");
  const complete = { ...marked, assessmentStamp: stamp, moderationStamp: stamp };
  assert.equal(canUpholdPoeResult(complete), true);
  assert.equal(canUpholdPoeResult({ ...complete, moderationStamp: undefined }), false, "Removing a stamp blocks a previously eligible result");
}
console.log("PASS: Uphold requires a marked assessment and both saved stamps.");
