import type { VirtualLabEvidenceType, VirtualLabMode } from "./contracts";

export const VIRTUAL_LAB_ATTEMPT_SCHEMA_VERSION = 1 as const;

export type VirtualLabAttemptStatus = "in_progress" | "paused" | "submitted" | "reviewed";
export type VirtualLabEvidenceKind =
  | "observation"
  | "measurement"
  | "data_table"
  | "calculation"
  | "graph"
  | "drawing"
  | "written_response"
  | "simulation_result"
  | "report"
  | "file_reference";

export interface VirtualLabEvidence {
  id: string;
  kind: VirtualLabEvidenceKind;
  evidenceType: VirtualLabEvidenceType;
  createdAt: string;
  updatedAt: string;
  /** Structured, versioned payload owned by the artefact-specific schema. */
  payload: Record<string, unknown>;
  artefactId?: string;
  sourceCapabilityId?: string;
}

export interface VirtualLabReview {
  reviewerId: string;
  reviewedAt: string;
  rubricId?: string;
  outcome: "complete" | "needs_revision" | "incomplete";
  feedback: string;
}

export interface VirtualLabAttempt {
  schemaVersion: typeof VIRTUAL_LAB_ATTEMPT_SCHEMA_VERSION;
  id: string;
  ownerId: string;
  activityId: string;
  /** Pins this attempt to the exact activity content the learner started. */
  activityVersion: number;
  mode: VirtualLabMode;
  status: VirtualLabAttemptStatus;
  revision: number;
  startedAt: string;
  updatedAt: string;
  submittedAt?: string;
  evidence: VirtualLabEvidence[];
  review?: VirtualLabReview;
}

export interface VirtualLabAttemptIssue {
  path: string;
  message: string;
}

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;
const date = (value: unknown): value is string =>
  text(value) && Number.isFinite(Date.parse(value));
const modes: VirtualLabMode[] = ["guided", "independent", "assessment"];
const statuses: VirtualLabAttemptStatus[] = ["in_progress", "paused", "submitted", "reviewed"];
const evidenceKinds: VirtualLabEvidenceKind[] = [
  "observation", "measurement", "data_table", "calculation", "graph",
  "drawing", "written_response", "simulation_result", "report", "file_reference",
];
const evidenceTypes: VirtualLabEvidenceType[] = [
  "simulated_activity", "learner_recorded_measurement", "written_practical_knowledge", "learner_self_assessment",
  "automated_check", "teacher_review", "verified_physical_hands_on",
];

/** Validate untrusted attempt data before restoring or synchronising it. */
export function validateVirtualLabAttempt(value: unknown): VirtualLabAttemptIssue[] {
  const issues: VirtualLabAttemptIssue[] = [];
  if (!record(value)) return [{ path: "$", message: "Attempt must be an object." }];
  for (const key of ["id", "ownerId", "activityId"] as const) {
    if (!text(value[key])) issues.push({ path: key, message: "Must be a non-empty string." });
  }
  if (value.schemaVersion !== VIRTUAL_LAB_ATTEMPT_SCHEMA_VERSION) {
    issues.push({ path: "schemaVersion", message: "Unsupported attempt schema version." });
  }
  if (!Number.isInteger(value.activityVersion) || (value.activityVersion as number) < 1) {
    issues.push({ path: "activityVersion", message: "Must be a positive activity version." });
  }
  if (!modes.includes(value.mode as VirtualLabMode)) issues.push({ path: "mode", message: "Unknown learning mode." });
  if (!statuses.includes(value.status as VirtualLabAttemptStatus)) issues.push({ path: "status", message: "Unknown attempt status." });
  if (!Number.isSafeInteger(value.revision) || (value.revision as number) < 1) {
    issues.push({ path: "revision", message: "Must be a positive safe integer." });
  }
  for (const key of ["startedAt", "updatedAt"] as const) {
    if (!date(value[key])) issues.push({ path: key, message: "Must be a valid timestamp." });
  }
  if (value.submittedAt !== undefined && !date(value.submittedAt)) {
    issues.push({ path: "submittedAt", message: "Must be a valid timestamp." });
  }
  if (value.status === "submitted" || value.status === "reviewed") {
    if (!date(value.submittedAt)) issues.push({ path: "submittedAt", message: "Submitted attempts require a submission timestamp." });
  }
  if (!Array.isArray(value.evidence)) {
    issues.push({ path: "evidence", message: "Evidence must be an array." });
  } else {
    const ids = new Set<string>();
    value.evidence.forEach((item, index) => {
      const path = `evidence[${index}]`;
      if (!record(item)) {
        issues.push({ path, message: "Evidence item must be an object." });
        return;
      }
      if (!text(item.id)) issues.push({ path: `${path}.id`, message: "Evidence id is required." });
      else if (ids.has(item.id)) issues.push({ path: `${path}.id`, message: "Evidence ids must be unique within an attempt." });
      else ids.add(item.id);
      if (!evidenceKinds.includes(item.kind as VirtualLabEvidenceKind)) issues.push({ path: `${path}.kind`, message: "Unknown evidence kind." });
      if (!evidenceTypes.includes(item.evidenceType as VirtualLabEvidenceType)) issues.push({ path: `${path}.evidenceType`, message: "Unknown evidence provenance." });
      if (!date(item.createdAt) || !date(item.updatedAt)) issues.push({ path, message: "Evidence timestamps must be valid." });
      if (!record(item.payload)) issues.push({ path: `${path}.payload`, message: "Evidence payload must be a structured object." });
    });
  }
  if (value.review !== undefined) {
    const review = value.review;
    if (!record(review) || !text(review.reviewerId) || !date(review.reviewedAt) ||
      !["complete", "needs_revision", "incomplete"].includes(String(review.outcome)) ||
      typeof review.feedback !== "string") {
      issues.push({ path: "review", message: "Review requires reviewer, timestamp, outcome and feedback." });
    }
  }
  if (value.status === "reviewed" && value.review === undefined) {
    issues.push({ path: "review", message: "Reviewed attempts require a review record." });
  }
  return issues;
}

export function isValidVirtualLabAttempt(value: unknown): value is VirtualLabAttempt {
  return validateVirtualLabAttempt(value).length === 0;
}

export function createVirtualLabAttempt(input: {
  id: string;
  ownerId: string;
  activityId: string;
  activityVersion: number;
  mode: VirtualLabMode;
  now?: string;
}): VirtualLabAttempt {
  const now = input.now ?? new Date().toISOString();
  const attempt: VirtualLabAttempt = {
    schemaVersion: VIRTUAL_LAB_ATTEMPT_SCHEMA_VERSION,
    id: input.id,
    ownerId: input.ownerId,
    activityId: input.activityId,
    activityVersion: input.activityVersion,
    mode: input.mode,
    status: "in_progress",
    revision: 1,
    startedAt: now,
    updatedAt: now,
    evidence: [],
  };
  const issues = validateVirtualLabAttempt(attempt);
  if (issues.length) throw new Error(`Invalid Virtual Lab attempt: ${issues.map(issue => issue.path).join(", ")}`);
  return attempt;
}

/** Pure transition guard. Persistence and server-side authorization remain separate responsibilities. */
export function transitionVirtualLabAttempt(
  attempt: VirtualLabAttempt,
  next: VirtualLabAttemptStatus,
  now = new Date().toISOString(),
  review?: VirtualLabReview,
): VirtualLabAttempt {
  const allowed: Record<VirtualLabAttemptStatus, VirtualLabAttemptStatus[]> = {
    in_progress: ["paused", "submitted"],
    paused: ["in_progress"],
    submitted: ["reviewed"],
    reviewed: [],
  };
  if (!allowed[attempt.status].includes(next)) {
    throw new Error(`Invalid Virtual Lab attempt transition: ${attempt.status} -> ${next}`);
  }
  if (next === "reviewed" && !review) {
    throw new Error("A review record is required before an attempt can be marked reviewed.");
  }
  const updated: VirtualLabAttempt = {
    ...attempt,
    status: next,
    revision: attempt.revision + 1,
    updatedAt: now,
    ...(next === "submitted" ? { submittedAt: now } : {}),
    ...(next === "reviewed" && review ? { review } : {}),
  };
  const issues = validateVirtualLabAttempt(updated);
  if (issues.length) throw new Error(`Invalid Virtual Lab attempt: ${issues.map(issue => issue.path).join(", ")}`);
  return updated;
}
