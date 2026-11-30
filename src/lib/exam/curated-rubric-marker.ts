import {
  validateCuratedMarkingRubric,
  type CuratedMarkingRubric,
  type MarkingResourceEvidence,
} from "@/lib/cortex/verify/marking-resource";

export interface CuratedOfflineRubric {
  version: 1;
  criteria: CuratedMarkingRubric["criteria"];
  source: MarkingResourceEvidence;
  reviewerId: string;
  reviewedAt: string;
  limitations: string[];
}

export interface CuratedAnswerMark {
  valid: boolean;
  score: number;
  maxScore: number;
  awardedCriteria: string[];
  feedback: string;
  reason?: string;
}

function normalizePhrase(value: string): string {
  return value.toLocaleLowerCase().replace(/[^\\p{L}\\p{N}]+/gu, " ").trim().replace(/\\s+/g, " ");
}

function containsAcceptedPhrase(answer: string, phrase: string): boolean {
  const normalizedPhrase = normalizePhrase(phrase);
  if (!normalizedPhrase) return false;
  const negations = new Set(["not", "no", "never", "without", "isnt", "cannot", "cant"]);
  let offset = 0;
  while (offset <= answer.length - normalizedPhrase.length) {
    const index = answer.indexOf(normalizedPhrase, offset);
    if (index < 0) return false;
    const before = answer.slice(0, index).trim();
    const previousWord = before.split(" ").at(-1) ?? "";
    const after = answer[index + normalizedPhrase.length] ?? "";
    if (!negations.has(previousWord) && (!after || after === " ")) return true;
    offset = index + 1;
  }
  return false;
}

/**
 * Applies only teacher-reviewed, rights-cleared, syllabus-bound criteria.
 * Phrase matches use token boundaries and never award more than a criterion once.
 */
export function markWithCuratedRubric(
  answer: string,
  rubric: CuratedOfflineRubric,
  questionMarks: number,
): CuratedAnswerMark {
  const maxScore = Math.max(0, Number(questionMarks) || 0);
  const structurallyValid = Boolean(
    rubric &&
    Array.isArray(rubric.criteria) &&
    rubric.criteria.length > 0 &&
    rubric.criteria.every((criterion) =>
      criterion &&
      typeof criterion.id === "string" &&
      typeof criterion.description === "string" &&
      typeof criterion.marks === "number" &&
      Array.isArray(criterion.acceptedAnswers) &&
      criterion.acceptedAnswers.every((phrase) => typeof phrase === "string")
    ) &&
    rubric.source &&
    typeof rubric.source === "object" &&
    rubric.source.syllabusIdentity &&
    Array.isArray(rubric.limitations) &&
    typeof rubric.reviewerId === "string" &&
    typeof rubric.reviewedAt === "string"
  );
  if (!structurallyValid) {
    return {
      valid: false,
      score: 0,
      maxScore,
      awardedCriteria: [],
      feedback: "Saved for examiner/Cortex marking. The offline rubric is incomplete or malformed.",
      reason: "Rubric structure is invalid.",
    };
  }

  const candidate: CuratedMarkingRubric = {
    version: rubric.version,
    criteria: rubric.criteria,
    totalMarks: rubric.criteria.reduce((sum, criterion) => sum + criterion.marks, 0),
    sourceEvidenceId: rubric.source.id,
    syllabusIdentity: rubric.source.syllabusIdentity,
    reviewerId: rubric.reviewerId,
    reviewedAt: rubric.reviewedAt,
    limitations: rubric.limitations,
  };
  const validation = validateCuratedMarkingRubric(candidate, rubric.source);
  if (!validation.valid || Math.abs(candidate.totalMarks - maxScore) > 1e-8) {
    return {
      valid: false,
      score: 0,
      maxScore,
      awardedCriteria: [],
      feedback: "Saved for examiner/Cortex marking. The offline rubric is missing valid review, rights or mark-allocation evidence.",
      reason: validation.reasons.join(" ") || "Rubric marks do not match the question total.",
    };
  }

  const normalizedAnswer = normalizePhrase(answer);
  const awardedCriteria = rubric.criteria.filter((criterion) => {
    return criterion.acceptedAnswers.some((phrase) => containsAcceptedPhrase(normalizedAnswer, phrase));
  });
  const score = Math.min(maxScore, awardedCriteria.reduce((sum, criterion) => sum + criterion.marks, 0));
  const missed = rubric.criteria.filter((criterion) => !awardedCriteria.includes(criterion));
  const feedback = [
    awardedCriteria.length ? `Matched: ${awardedCriteria.map((criterion) => criterion.description).join("; ")}.` : "No approved marking points were identified.",
    missed.length ? `Review: ${missed.map((criterion) => criterion.description).join("; ")}.` : "All rubric criteria were matched.",
    "Phrase-based offline marking cannot assess diagrams, equivalent wording or method unless those are explicitly represented in the reviewed rubric.",
  ].join(" ");

  return {
    valid: true,
    score,
    maxScore,
    awardedCriteria: awardedCriteria.map((criterion) => criterion.id),
    feedback,
  };
}
