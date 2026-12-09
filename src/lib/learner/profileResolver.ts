import type { CurriculumBoard, EducationStage } from "@/lib/curriculum/catalog";
import type { LearnerContext } from "./context";

type CanonicalProfile = {
  display_name?: unknown;
  study_level?: unknown;
  education_stage?: unknown;
  curriculum_board?: unknown;
  qualification?: unknown;
  syllabus_code?: unknown;
  syllabus_year?: unknown;
  language?: unknown;
  subjects?: unknown;
  curriculum_subjects?: unknown;
  onboarding_completed?: unknown;
};

type CompatibilityProfile = {
  education_level?: unknown;
  subject_interests?: unknown;
  enrolled_courses?: unknown;
  onboarding_completed?: unknown;
};

type AcademicContext = {
  institution?: unknown;
  programme?: unknown;
  pathway?: unknown;
  year_level?: unknown;
  courses?: unknown;
};

const boards: Record<string, CurriculumBoard> = {
  caie: "cambridge", cambridge: "cambridge", zimsec: "zimsec",
  ib: "ib", edexcel: "pearson_edexcel", pearson: "pearson_edexcel",
  pearson_edexcel: "pearson_edexcel", aqa: "aqa", ocr: "ocr",
  waec: "waec", custom: "custom",
};

const stages: Record<string, EducationStage> = {
  primary: "primary", early_childhood: "primary",
  form_1_2: "lower_secondary", lower_secondary: "lower_secondary",
  lower_secondary_school: "lower_secondary",
  secondary: "upper_secondary", upper_secondary: "upper_secondary",
  upper_secondary_school: "upper_secondary", o_level: "upper_secondary",
  igcse: "upper_secondary", advanced_secondary: "advanced_secondary",
  a_level: "advanced_secondary", as_level: "advanced_secondary",
  tertiary: "tertiary", university: "tertiary", polytechnic: "tertiary",
  tvet: "tertiary", professional: "tertiary",
};

function clean(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function normalized(value: unknown): string | undefined {
  return clean(value)?.toLowerCase().replace(/[- ]+/g, "_");
}

function arrayOf(...values: unknown[]): string[] {
  return [...new Set(values.flatMap(value => Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string").map(item => item.trim()).filter(Boolean)
    : []))];
}

/**
 * Build context from the canonical profile first. Compatibility records only
 * fill fields that are absent from the canonical record. Unknown board/stage
 * values are never silently replaced with a guessed curriculum.
 */
export function resolveLearnerContextFromProfile(input: {
  userId: string;
  canonical?: CanonicalProfile | null;
  compatibility?: CompatibilityProfile | null;
  academic?: AcademicContext | null;
  subjectNames?: string[];
  metadata?: Record<string, unknown>;
}): LearnerContext | null {
  const { canonical, compatibility, academic, metadata = {} } = input;
  const rawStage = normalized(canonical?.education_stage)
    ?? normalized(canonical?.study_level)
    ?? normalized(metadata.stage)
    ?? normalized(compatibility?.education_level)
    ?? normalized(academic?.pathway);
  const rawBoard = normalized(canonical?.curriculum_board)
    ?? normalized(metadata.curriculum_board)
    ?? normalized(metadata.exam_board)
    ?? normalized(metadata.board);
  const stage = rawStage ? stages[rawStage] : undefined;
  const board = rawBoard ? boards[rawBoard] : undefined;

  // A context used to scope curriculum-sensitive features must not invent
  // missing stage or board values. The canonical profile itself still exists.
  if (!stage || !board) return null;

  const subjects = arrayOf(
    canonical?.subjects,
    input.subjectNames,
    compatibility?.subject_interests,
    compatibility?.enrolled_courses,
    academic?.courses,
  );
  const qualification = clean(canonical?.qualification)
    ?? clean(metadata.qualification)
    ?? clean(academic?.programme);

  return {
    userId: input.userId,
    displayName: clean(canonical?.display_name) ?? clean(metadata.display_name),
    avatarUrl: clean(metadata.avatar_url),
    stage,
    board,
    qualification,
    syllabusCode: clean(canonical?.syllabus_code) ?? clean(metadata.syllabus_code),
    syllabusYear: clean(canonical?.syllabus_year) ?? clean(metadata.syllabus_year),
    schoolName: clean(academic?.institution),
    subjects,
    timezone: clean(metadata.timezone),
    locale: clean(metadata.locale) ?? clean(canonical?.language),
    onboardingComplete: Boolean(canonical?.onboarding_completed ?? compatibility?.onboarding_completed),
  };
}


/** Map the granular onboarding selection to the constrained canonical stage. */
export function educationStageForStudyLevel(value: unknown): EducationStage | undefined {
  switch (value) {
    case "early-childhood":
    case "primary":
      return "primary";
    case "lower-secondary":
      return "lower_secondary";
    case "upper-secondary":
      return "upper_secondary";
    case "a-level":
      return "advanced_secondary";
    case "university":
    case "tvet":
    case "professional":
      return "tertiary";
    default:
      return undefined;
  }
}


/** Normalize onboarding labels to the constrained canonical curriculum-board ID. */
export function curriculumBoardFor(value: unknown): CurriculumBoard | null {
  const key = normalized(value);
  if (!key || key === "i_dont_know_yet" || key === "unknown") return null;
  if (key === "cambridge_international" || key === "caie") return "cambridge";
  if (key === "pearson" || key === "edexcel" || key === "pearson_edexcel") return "pearson_edexcel";
  if (key === "other_not_listed" || key === "other") return "custom";
  return boards[key] ?? null;
}
