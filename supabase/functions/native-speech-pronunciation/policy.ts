const LANGUAGES = new Set(["SHONA", "NDEBELE", "NDAU", "TONGA", "KALANGA", "ENGLISH_ZIMBABWE"]);
const REGISTERS = new Set(["UNKNOWN", "FORMAL", "CONVERSATIONAL", "URBAN", "YOUTH_SLANG", "ACADEMIC"]);
const RIGHTS_BASES = new Set(["TEXT_ONLY", "PUBLIC_LICENSE", "SPEAKER_CONSENTED"]);
const DECISIONS = new Set(["APPROVE", "REQUEST_CHANGES", "REJECT"]);
const RIGHTS_DECISIONS = new Set(["CLEARED", "RESTRICTED", "PENDING"]);
const WORD_RE = /^[\p{L}\p{M}\p{N}]+$/u;
const SOURCE_REF_RE = /^[a-z0-9][a-z0-9._:/-]{2,239}$/i;

function clean(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  const normalized = value.replace(/\u0000/g, "").trim();
  return normalized.length <= max ? normalized : "";
}

export type SpeechPronunciationSubmission = {
  writtenForm: string;
  engineForm: string;
  language: string;
  register: string;
  sourceReference: string;
  rightsBasis: string;
  regionTags: string[];
};
export type SpeechPronunciationReview = {
  contributionId: string;
  decision: string;
  rightsDecision: string;
  noteCode: string;
};
export type Validation<T> = { ok: true; value: T } | { ok: false; error: string };

export function validateSpeechPronunciationSubmission(
  body: Record<string, unknown>,
): Validation<SpeechPronunciationSubmission> {
  const writtenForm = clean(body.writtenForm, 160);
  const engineForm = clean(body.engineForm, 160);
  const language = clean(body.language, 24);
  const register = clean(body.register, 24) || "UNKNOWN";
  const sourceReference = clean(body.sourceReference, 240);
  const rightsBasis = clean(body.rightsBasis, 24);
  const rawRegions = body.regionTags === undefined ? [] : body.regionTags;
  const regionTags = Array.isArray(rawRegions) && rawRegions.every((item) => typeof item === "string")
    ? rawRegions.map((item) => clean(item, 48))
    : null;

  if (!WORD_RE.test(writtenForm) || !engineForm || !LANGUAGES.has(language) ||
      !REGISTERS.has(register) || !SOURCE_REF_RE.test(sourceReference) ||
      !RIGHTS_BASES.has(rightsBasis) || body.rightsAttested !== true ||
      !regionTags || regionTags.length > 12 || regionTags.some((item) => !item) ||
      new Set(regionTags.map((item) => item.toLowerCase())).size !== regionTags.length) {
    return { ok: false, error: "Contribution fields or rights attestation are invalid." };
  }
  return {
    ok: true,
    value: { writtenForm, engineForm, language, register, sourceReference, rightsBasis, regionTags },
  };
}

export function validateSpeechPronunciationReview(
  body: Record<string, unknown>,
): Validation<SpeechPronunciationReview> {
  const contributionId = clean(body.contributionId, 36);
  const decision = clean(body.decision, 24);
  const rightsDecision = clean(body.rightsDecision, 24);
  const noteCode = clean(body.noteCode, 48);
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(contributionId) || !DECISIONS.has(decision) ||
      !RIGHTS_DECISIONS.has(rightsDecision) || !/^[a-z0-9_-]{3,48}$/i.test(noteCode)) {
    return { ok: false, error: "Review fields are invalid." };
  }
  if (decision === "APPROVE" && rightsDecision !== "CLEARED") {
    return { ok: false, error: "An approval requires explicit source-rights clearance." };
  }
  return { ok: true, value: { contributionId, decision, rightsDecision, noteCode } };
}


export function filterPendingSpeechPronunciationRevisions<
  T extends { id: string; revision: number },
>(
  contributions: T[],
  reviews: Array<{ contribution_id: string; revision: number }>,
): T[] {
  const reviewed = new Set(reviews.map((review) => `${review.contribution_id}:${review.revision}`));
  return contributions.filter((item) => !reviewed.has(`${item.id}:${item.revision}`));
}
