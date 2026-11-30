/**
 * Draft scaffolds for Cambridge structured-question marking.
 *
 * These are authoring aids, NOT Cambridge mark schemes. They contain no official
 * mark allocations or accepted answers and cannot be passed to the offline marker.
 * A teacher must bind each populated criterion to verified source evidence,
 * the exact syllabus version and the question's published total marks.
 */

export type CambridgeMarkingSubject = "9709" | "9702";
export type CambridgeCriterionRole =
  | "method" | "substitution" | "intermediate_accuracy" | "final_accuracy"
  | "follow_through" | "unit" | "significant_figures" | "reasoning"
  | "data_handling" | "graph" | "conclusion";

export interface CambridgeMarkingStep {
  role: CambridgeCriterionRole;
  description: string;
  assessment: "teacher_phrase_review" | "numeric_value" | "unit" | "significant_figures" | "explicit_dependency";
  requiredEvidence: string;
}

export interface CambridgeMarkingTemplate {
  id: string;
  boardId: "cambridge";
  syllabusId: CambridgeMarkingSubject;
  syllabusVersion: "2025-2027";
  level: "AS" | "A2" | "AS_A2";
  paperComponents: string[];
  questionFamily: string;
  steps: CambridgeMarkingStep[];
  limitations: string[];
}

const calculationSteps: CambridgeMarkingStep[] = [
  { role: "method", description: "Selects and rearranges an appropriate relationship.", assessment: "teacher_phrase_review", requiredEvidence: "Question-specific reviewed method point." },
  { role: "substitution", description: "Substitutes relevant values consistently.", assessment: "teacher_phrase_review", requiredEvidence: "Reviewed substitution point and variable mapping." },
  { role: "intermediate_accuracy", description: "Obtains an intermediate result.", assessment: "numeric_value", requiredEvidence: "Verified intermediate result, tolerance and numeric response position." },
  { role: "follow_through", description: "Carries the student's earlier value through the next operation.", assessment: "explicit_dependency", requiredEvidence: "Reviewed dependency, operation, operand and carried-value position." },
  { role: "final_accuracy", description: "Obtains the required final numerical result.", assessment: "numeric_value", requiredEvidence: "Verified final result and tolerance." },
  { role: "unit", description: "Gives the final answer with the required unit.", assessment: "unit", requiredEvidence: "Accepted unit(s), normalization and response position." },
  { role: "significant_figures", description: "Reports the answer to the required significant figures.", assessment: "significant_figures", requiredEvidence: "Question-specific significant-figure requirement." },
];

export const CAMBRIDGE_MARKING_TEMPLATES: readonly CambridgeMarkingTemplate[] = [
  {
    id: "9709-pure-multistep-calculation", boardId: "cambridge", syllabusId: "9709",
    syllabusVersion: "2025-2027", level: "AS_A2", paperComponents: ["P1", "P3"],
    questionFamily: "Pure Mathematics: multi-step calculation",
    steps: calculationSteps.filter(step => step.role !== "unit" && step.role !== "significant_figures"),
    limitations: ["Exact algebraic equivalence and domain restrictions require explicit reviewed checks.", "Numeric-only checks cannot validate proof or show-working requirements."],
  },
  {
    id: "9709-pure-calculus", boardId: "cambridge", syllabusId: "9709",
    syllabusVersion: "2025-2027", level: "AS_A2", paperComponents: ["P1", "P3"],
    questionFamily: "Pure Mathematics: differentiation or integration",
    steps: [
      { role: "method", description: "Chooses the appropriate calculus rule or technique.", assessment: "teacher_phrase_review", requiredEvidence: "Question-specific accepted method and alternatives." },
      { role: "intermediate_accuracy", description: "Applies the rule correctly through intermediate steps.", assessment: "teacher_phrase_review", requiredEvidence: "Reviewed step-specific algebra and calculus criteria." },
      { role: "follow_through", description: "Uses an earlier expression consistently in later working.", assessment: "explicit_dependency", requiredEvidence: "Explicit dependency between reviewed algebraic expressions." },
      { role: "final_accuracy", description: "Obtains the required derivative, integral or constant.", assessment: "teacher_phrase_review", requiredEvidence: "Verified final expression, equivalent forms and domain." },
    ],
    limitations: ["Symbolic equivalence is not inferred by numeric matching.", "Integration constants, limits and domains must be explicit in the reviewed rubric."],
  },
  {
    id: "9709-statistics-probability", boardId: "cambridge", syllabusId: "9709",
    syllabusVersion: "2025-2027", level: "AS_A2", paperComponents: ["P5", "P6"],
    questionFamily: "Probability and Statistics: distribution or inference",
    steps: [
      { role: "method", description: "Identifies the correct distribution, model or inference procedure.", assessment: "teacher_phrase_review", requiredEvidence: "Question-specific model assumptions and accepted method." },
      { role: "substitution", description: "Uses the correct parameters and tail or interval.", assessment: "teacher_phrase_review", requiredEvidence: "Reviewed parameters, tail direction and continuity correction where applicable." },
      { role: "intermediate_accuracy", description: "Obtains the required probability or statistic.", assessment: "numeric_value", requiredEvidence: "Verified intermediate value and tolerance." },
      { role: "final_accuracy", description: "States the required probability, interval or conclusion.", assessment: "numeric_value", requiredEvidence: "Verified final value or separately reviewed conclusion criterion." },
    ],
    limitations: ["Tail direction, hypotheses and contextual interpretation need question-specific review.", "Numerical matching alone cannot validate a statistical conclusion."],
  },
  {
    id: "9702-mechanics-calculation", boardId: "cambridge", syllabusId: "9702",
    syllabusVersion: "2025-2027", level: "AS_A2", paperComponents: ["P2", "P4"],
    questionFamily: "Physics: mechanics calculation", steps: calculationSteps,
    limitations: ["Vector direction, sign convention and significant figures must be question-specific.", "A correct number with an incorrect physical interpretation must not receive unearned marks."],
  },
  {
    id: "9702-electricity-calculation", boardId: "cambridge", syllabusId: "9702",
    syllabusVersion: "2025-2027", level: "AS_A2", paperComponents: ["P2", "P4"],
    questionFamily: "Physics: electricity and circuits calculation", steps: calculationSteps,
    limitations: ["Circuit topology and series/parallel assumptions require explicit review.", "Unit prefixes and equivalent circuit reasoning must be checked in context."],
  },
  {
    id: "9702-practical-data-analysis", boardId: "cambridge", syllabusId: "9702",
    syllabusVersion: "2025-2027", level: "AS_A2", paperComponents: ["P3", "P5"],
    questionFamily: "Physics: practical data, graph and uncertainty",
    steps: [
      { role: "data_handling", description: "Processes raw readings with appropriate units and precision.", assessment: "teacher_phrase_review", requiredEvidence: "Verified processing method, raw data and accepted precision." },
      { role: "graph", description: "Uses axes, scales, points and a best-fit line appropriately.", assessment: "teacher_phrase_review", requiredEvidence: "Reviewed graph rubric or machine-readable graph assessment." },
      { role: "intermediate_accuracy", description: "Determines gradient or intercept correctly.", assessment: "numeric_value", requiredEvidence: "Verified gradient/intercept and tolerance." },
      { role: "final_accuracy", description: "Uses the graph result to calculate the required quantity.", assessment: "numeric_value", requiredEvidence: "Verified relationship, result and tolerance." },
      { role: "unit", description: "Reports the correct derived unit.", assessment: "unit", requiredEvidence: "Accepted derived unit(s)." },
      { role: "significant_figures", description: "Reports appropriate precision.", assessment: "significant_figures", requiredEvidence: "Question-specific precision requirement." },
      { role: "conclusion", description: "Interprets the result in the context of the experiment.", assessment: "teacher_phrase_review", requiredEvidence: "Reviewed conclusion and limitation points." },
    ],
    limitations: ["Text matching cannot inspect a plotted graph or assess plotted points.", "Practical competence cannot be certified by a written response alone."],
  },
];

export function getCambridgeMarkingTemplates(syllabusId: CambridgeMarkingSubject, paperComponent?: string): CambridgeMarkingTemplate[] {
  return CAMBRIDGE_MARKING_TEMPLATES.filter(template =>
    template.syllabusId === syllabusId &&
    (!paperComponent || template.paperComponents.includes(paperComponent.toUpperCase())),
  ).map(template => ({ ...template, steps: [...template.steps], limitations: [...template.limitations] }));
}

/** A draft scaffold has no marks, reviewer or source evidence and is never a verified rubric. */
export function isDraftCambridgeMarkingTemplate(value: unknown): value is CambridgeMarkingTemplate {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<CambridgeMarkingTemplate>;
  return typeof candidate.id === "string" &&
    (candidate.syllabusId === "9709" || candidate.syllabusId === "9702") &&
    Array.isArray(candidate.steps) && candidate.steps.length > 0 &&
    candidate.steps.every(step => typeof step.description === "string" &&
      typeof step.requiredEvidence === "string" &&
      ["teacher_phrase_review", "numeric_value", "unit", "significant_figures", "explicit_dependency"].includes(step.assessment));
}
