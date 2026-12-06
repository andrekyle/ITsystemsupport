import type { PoeDoc } from "../types";
import type { PoeReview } from "../store";

export interface PoeVersion {
  documentKey?: string;
  id: string;
  role: "Facilitator" | "Assessor" | "Moderator";
  doc: PoeDoc;
  at: string;
  by: string;
  note?: string;
}

export function evidenceVersions(review: PoeReview | undefined, source?: PoeDoc, documentKey?: string): PoeVersion[] {
  const versions = [...(review?.versions ?? [])];
  const add = (role: PoeVersion["role"], doc: PoeDoc | undefined, by: string, note?: string, key?: string) => {
    if (!doc || versions.some(v => v.doc.path ? v.doc.path === doc.path : v.doc.uploadedAt === doc.uploadedAt && v.doc.name === doc.name && v.role === role)) return;
    versions.push({ id: `${role}-${doc.path ?? doc.uploadedAt}-${versions.length}`, role, doc, by, at: doc.uploadedAt, note, documentKey: key });
  };
  add("Facilitator", source ?? review?.evidence, "Evidence upload", undefined, documentKey);
  for (const [key, doc] of Object.entries(review?.evidenceFiles ?? {})) add("Facilitator", doc, "Evidence upload", undefined, key);
  add("Assessor", review?.assessmentStamp, review?.by ?? "Assessor", review?.note, review?.stampDocumentKey);
  add("Moderator", review?.moderationStamp, review?.moderation?.by ?? "Moderator", review?.moderation?.note, review?.stampDocumentKey);
  return versions;
}

/** Preserve signed documents before opening a fresh correction round. */
export function returnEvidence(review: PoeReview, to: "Facilitator" | "Assessor", at: string, note?: string): PoeReview {
  return {
    ...review, at, versions: evidenceVersions(review),
    status: undefined, assessmentStamp: undefined, moderationStamp: undefined, moderation: undefined,
    correction: { to, requestedAt: at, note: (to === "Assessor" ? review.moderation?.note : review.note) || note, resolvedAt: undefined },
  };
}

export function replaceEvidence(review: PoeReview | undefined, previous: PoeDoc | undefined, doc: PoeDoc, by: string, documentKey?: string): PoeReview {
  const versions = evidenceVersions(review, previous, documentKey);
  versions.push({ id: `evidence-${doc.path ?? doc.uploadedAt}`, role: "Facilitator", doc, by, at: doc.uploadedAt, documentKey });
  return {
    ...review, byId: review?.byId ?? "", by, at: doc.uploadedAt,
    evidence: documentKey?.includes("__") ? review?.evidence : doc,
    evidenceFiles: documentKey ? { ...review?.evidenceFiles, [documentKey]: doc } : review?.evidenceFiles,
    versions, status: undefined, assessmentStamp: undefined, moderationStamp: undefined, moderation: undefined,
    correction: review?.correction ? { ...review.correction, resolvedAt: doc.uploadedAt } : undefined,
  };
}

export function documentVersions(review: PoeReview | undefined, source: PoeDoc, itemId: string, documentKey: string): PoeVersion[] {
  return evidenceVersions(review, source, documentKey).filter(version => version.documentKey ? version.documentKey === documentKey : documentKey === itemId);
}
