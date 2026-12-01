import {
  validateCuratedMarkingRubric,
  type CuratedMarkingRubric,
  type CuratedNumericAnswerCheck,
  type CuratedFollowThroughRule,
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
  return value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}

function normalizeUnit(value: string): string {
  return value.toLocaleLowerCase().replace(/[·⋅]/g, "*").replace(/\s+/g, "");
}

function significantFigureCount(token: string): number {
  const mantissa = token.toLowerCase().split("e")[0].replace(/^[+-]/, "");
  const hasDecimal = mantissa.includes(".");
  const digits = mantissa.replace(".", "");
  const withoutLeadingZeros = digits.replace(/^0+/, "");
  if (!withoutLeadingZeros) return 1;
  return hasDecimal ? withoutLeadingZeros.length : withoutLeadingZeros.replace(/0+$/, "").length;
}

function extractNumericMatches(answer: string): RegExpMatchArray[] {
  return [...answer.matchAll(/[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?/gi)];
}

function extractNumericValues(answer: string): string[] {
  return extractNumericMatches(answer).map(match => match[0]);
}

function extractNumericValue(answer: string, valueIndex = 0): number | null {
  const token = extractNumericValues(answer)[valueIndex];
  if (!token) return null;
  const value = Number(token);
  return Number.isFinite(value) ? value : null;
}

function followThroughValue(rule: CuratedFollowThroughRule, carried: number): number | null {
  switch (rule.operation) {
    case "add": return carried + rule.operand;
    case "subtract": return carried - rule.operand;
    case "multiply": return carried * rule.operand;
    case "divide": return rule.operand === 0 ? null : carried / rule.operand;
    case "operand_divided_by_carried": return carried === 0 ? null : rule.operand / carried;
    case "carried_divided_by_operand": return rule.operand === 0 ? null : carried / rule.operand;
    default: return null;
  }
}

function matchesNumericCheck(
  answer: string,
  token: string | undefined,
  value: number | null,
  check: CuratedNumericAnswerCheck,
  carriedValues: Map<string, number>,
  valueIndex = 0,
): boolean {
  if (value === null || !token) return false;
  const assessment = check.assessment ?? "value";
  const tokenIndex = extractNumericMatches(answer)[valueIndex]?.index ?? answer.indexOf(token);
  const unit = answer.slice(tokenIndex + token.length).split(/[;,\n]/, 1)[0].trim();
  const acceptedUnits = (check.acceptedUnits ?? []).map(normalizeUnit);
  if (assessment === "unit") {
    return Boolean(unit) && acceptedUnits.includes(normalizeUnit(unit));
  }
  if (assessment === "significant_figures") {
    return check.significantFigures !== undefined && significantFigureCount(token) === check.significantFigures;
  }
  const expectedValues = check.followThrough
    ? (() => {
        const carried = carriedValues.get(check.followThrough!.fromCriterionId);
        if (carried === undefined) return [];
        const expected = followThroughValue(check.followThrough!, carried);
        return expected === null || !Number.isFinite(expected) ? [] : [expected];
      })()
    : (check.acceptedValues ?? []);
  if (!expectedValues.some(target => Math.abs(value - target) <= check.tolerance)) return false;
  if (check.requireUnit && !unit) return false;
  if (acceptedUnits.length && !acceptedUnits.includes(normalizeUnit(unit))) return false;
  if (check.significantFigures !== undefined && significantFigureCount(token) !== check.significantFigures) return false;
  return true;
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
    const precedingWords = before.split(" ").slice(-3);
    const isNegated = precedingWords.some((word) => negations.has(word));
    const after = answer[index + normalizedPhrase.length] ?? "";
    const beforeBoundary = answer[index - 1] ?? " ";\n    if (!isNegated && (index === 0 || beforeBoundary === " ") && (!after || after === " ")) return true;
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
  const carriedValues = new Map<string, number>();
  const numericTokens = extractNumericValues(answer);
  let numericCriterionIndex = 0;
  const awardedCriteria = rubric.criteria.filter((criterion) => {
    let numericMatch = false;
    if (criterion.check?.kind === "numeric") {
      const valueIndex = criterion.check.valueIndex ?? numericCriterionIndex;
      if ((criterion.check.assessment ?? "value") === "value") numericCriterionIndex += 1;
      const token = numericTokens[valueIndex];
      const numericValue = extractNumericValue(answer, valueIndex);
      if ((criterion.check.assessment ?? "value") === "value" && numericValue !== null) {
        carriedValues.set(criterion.id, numericValue);
      }
      numericMatch = matchesNumericCheck(answer, token, numericValue, criterion.check, carriedValues, valueIndex);
    }
    const phraseMatch = criterion.acceptedAnswers.some((phrase) => containsAcceptedPhrase(normalizedAnswer, phrase));
    return phraseMatch || numericMatch;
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
