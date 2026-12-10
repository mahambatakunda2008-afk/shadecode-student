import "server-only";

import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { deriveRecurringMistakes, deriveRepeatedTopicErrors, type RecurringMistake, type RepeatedTopicError } from "./mistake-patterns";
import { deriveSpacedRetrievalEvidence, type SpacedRetrievalEvidence } from "./spaced-retrieval";
import { deriveEvidenceBasedReviewSuggestions, type EvidenceBasedReviewSuggestion } from "./review-suggestions";
import { deriveReviewSessionActivity, type ReviewSessionActivity } from "./review-session-activity";
import { deriveLearnerTopicState, type LearnerTopicState } from "@/lib/intelligence/learnerTopicState";
import { deriveVerifyInterventionOutcomes, type VerifyInterventionOutcome } from "@/lib/cortex/verify/intervention-outcomes";

export type EvidenceState = "available" | "insufficient_evidence" | "unavailable";

export interface StudentProfileMemory {
  state: EvidenceState;
  source: "profiles+cortex_memory";
  observedAt: string | null;
  level: number | null;
  streak: number | null;
  subjects: string[];
  studyLevel: string | null;
  educationStage: string | null;
  curriculumDeclaration: {
    board: string | null;
    qualification: string | null;
    syllabusCode: string | null;
    syllabusYear: string | null;
    verified: false;
  } | null;
  frequentlyStudiedSubjects: string[];
  strongSubjects: string[];
  weakSubjects: string[];
  totalStudySessions: number | null;
  totalLessonsCompleted: number | null;
  averageExamScore: number | null;
  lastTopic: string | null;
  lastPracticeScore: number | null;
  lastPracticeTopic: string | null;
  lastPracticeSubject: string | null;
  lastPracticeSyllabusId: string | null;
}

export interface StudentTopicEvidence {
  topicId: string;
  subjectKey: string;
  syllabusId: string | null;
  curriculumTopicKey: string | null;
  masteryScore: number | null;
  attempts: number;
  retention: number | null;
  confidence: number | null;
  stability: number | null;
  errorRate: number | null;
  uncertainty: number | null;
  recentImprovement: number | null;
  lastObservedAt: string | null;
  evidenceState: EvidenceState;
  learnerState: LearnerTopicState;
  source: "topic_mastery";
}

export interface StudentObjectiveEvidence {
  objectiveKey: string;
  status: string;
  masteryScore: number | null;
  attempts: number;
  completedLessons: number;
  lastSeenAt: string | null;
  masteredAt: string | null;
  evidenceState: EvidenceState;
}

export interface CortexStudentContext {
  schemaVersion: 1;
  generatedAt: string;
  profile: StudentProfileMemory;
  curriculumObjectives: {
    state: EvidenceState;
    source: "learner_curriculum_objective_progress";
    curriculumVersionId: string | null;
    evidenceCount: number;
    items: StudentObjectiveEvidence[];
  };
  topics: {
    state: EvidenceState;
    source: "topic_mastery";
    evidenceCount: number;
    items: StudentTopicEvidence[];
  };
  mistakes: {
    state: EvidenceState;
    source: "cortex_events";
    inspectedEventCount: number;
    repeatedTopicErrors: RepeatedTopicError[];
    recurringMistakes: RecurringMistake[];
  };
  spacedRetrieval: {
    state: EvidenceState;
    source: "cortex_events";
    inspectedEventCount: number;
    topics: SpacedRetrievalEvidence[];
    interpretation: "descriptive_only";
  };
  reviewActivity: {
    state: EvidenceState;
    source: "cortex_events";
    sessions: ReviewSessionActivity[];
  };
  reviewSuggestions: {
    state: EvidenceState;
    source: "cortex_events";
    items: EvidenceBasedReviewSuggestion[];
    interpretation: "evidence_backed_no_due_dates";
  };
  interventionOutcomes: {
    state: EvidenceState;
    source: "cortex_events";
    items: VerifyInterventionOutcome[];
    interpretation: "descriptive_not_causal";
  };
}

/**
 * Resolve the current authenticated learner's durable Cortex context.
 *
 * The route verifies the request JWT once with getClaims, then passes this
 * same request-scoped client and the verified subject ID here. This avoids a
 * second Auth network request while preserving RLS-scoped database reads.
 * Query failures throw; absent rows are represented as insufficient evidence.
 */
/**
 * Verify a bearer token (or the current cookie session) and resolve Cortex
 * context. Use this wrapper when the caller does not already have a verified
 * request-scoped Supabase client and subject ID.
 */
export async function resolveCortexStudentContextFromToken(
  accessToken?: string,
  syllabusId?: string | null,
  curriculumIdentity?: { boardId: string; qualificationId: string; syllabusVersion: string; subjectId: string },
): Promise<CortexStudentContext> {
  const supabase = accessToken
    ? createSupabaseClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
          auth: { autoRefreshToken: false, persistSession: false },
          global: { headers: { Authorization: `Bearer ${accessToken}` } },
        },
      )
    : await createSupabaseServerClient();
  const { data, error } = accessToken
    ? await supabase.auth.getClaims(accessToken)
    : await supabase.auth.getClaims();
  const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : null;
  if (error || !userId) throw new Error("UNAUTHENTICATED");
  return resolveAuthenticatedCortexStudentContext(supabase, userId, syllabusId, curriculumIdentity);
}

export async function resolveAuthenticatedCortexStudentContext(
  supabase: SupabaseClient,
  userId: string,
  syllabusId?: string | null,
  curriculumIdentity?: { boardId: string; qualificationId: string; syllabusVersion: string; subjectId: string },
): Promise<CortexStudentContext> {

  // Resolve one exact verified curriculum version before reading objective
  // progress. A missing or ambiguous version is insufficient evidence, never
  // permission to blend objectives from another course/version.
  const curriculumVersionResult = curriculumIdentity
    ? await supabase.from("curriculum_versions").select("id")
        .eq("board_id", curriculumIdentity.boardId)
        .eq("qualification_id", curriculumIdentity.qualificationId)
        .eq("syllabus_id", syllabusId ?? "")
        .eq("syllabus_version", curriculumIdentity.syllabusVersion)
        .eq("subject_id", curriculumIdentity.subjectId)
        .eq("status", "verified")
        .maybeSingle()
    : { data: null, error: null };
  if (curriculumVersionResult.error) {
    console.error("[cortex student context] curriculum version read failed:", curriculumVersionResult.error);
    throw new Error("STUDENT_CONTEXT_CURRICULUM_UNAVAILABLE");
  }
  const curriculumVersionId = curriculumVersionResult.data?.id ?? null;
  const objectiveProgressQuery = curriculumVersionId
    ? supabase.from("learner_curriculum_objective_progress")
        .select("objective_key,status,mastery_score,attempts,completed_lessons,last_seen_at,mastered_at")
        .eq("user_id", userId)
        .eq("curriculum_version_id", curriculumVersionId)
        .order("updated_at", { ascending: false })
        .limit(500)
    : Promise.resolve({ data: [], error: null });
  const mistakeEventsQuery = supabase
    .from("cortex_events")
    .select("type, source, data, created_at")
    .eq("user_id", userId)
    .in("type", ["question_attempted", "quiz_completed", "exam_completed", "activity_completed"])
    .order("created_at", { ascending: false });
  // Event-derived learning patterns must never mix activity from another
  // syllabus. Legacy events without a verified syllabus are intentionally
  // excluded until their source pipelines can attach that context.
  const scopedMistakeEventsQuery = syllabusId
    ? mistakeEventsQuery.eq("data->>syllabusId", syllabusId).limit(500)
    : mistakeEventsQuery.limit(0);

  const topicEvidenceQuery = supabase
    .from("topic_mastery")
    .select("topic, subject, syllabus_id, curriculum_topic_key, mastery_score, attempts, retention, confidence, stability, error_rate, uncertainty, recent_improvement, trend, last_attempted")
    .eq("user_id", userId)
    .order("last_attempted", { ascending: false })
    .limit(200);
  // A selected verified syllabus is an exact partition. Without one, only
  // legacy/unattributed rows are returned; syllabus-owned rows stay hidden
  // rather than being blended across the learner's different courses.
  const scopedTopicEvidenceQuery = syllabusId
    ? topicEvidenceQuery.eq("syllabus_id", syllabusId)
    : topicEvidenceQuery.is("syllabus_id", null);

  const [academicProfileResult, memoryResult, topicsResult, mistakeEventsResult, objectiveProgressResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("level, subjects, study_level, education_stage, curriculum_board, qualification, syllabus_code, syllabus_year, created_at")
      .eq("id", userId)
      .maybeSingle(),
    supabase
      .from("cortex_memory")
      .select("current_streak, frequently_studied_subjects, strong_subjects, weak_subjects, total_study_sessions, total_lessons_completed, average_exam_score, last_topic, last_practice_score, last_practice_topic, last_practice_subject, last_practice_syllabus_id, updated_at")
      .eq("user_id", userId)
      .maybeSingle(),
    scopedTopicEvidenceQuery,
    scopedMistakeEventsQuery,
    objectiveProgressQuery,
  ]);

  if (academicProfileResult.error) {
    console.error("[cortex student context] academic profile read failed:", academicProfileResult.error);
    throw new Error("STUDENT_CONTEXT_PROFILE_UNAVAILABLE");
  }
  if (memoryResult.error) {
    console.error("[cortex student context] durable memory read failed:", memoryResult.error);
    throw new Error("STUDENT_CONTEXT_MEMORY_UNAVAILABLE");
  }
  if (topicsResult.error) {
    console.error("[cortex student context] topic evidence read failed:", topicsResult.error);
    throw new Error("STUDENT_CONTEXT_TOPICS_UNAVAILABLE");
  }

  if (objectiveProgressResult.error) {
    console.error("[cortex student context] curriculum objective progress read failed:", objectiveProgressResult.error);
    throw new Error("STUDENT_CONTEXT_OBJECTIVES_UNAVAILABLE");
  }

  if (mistakeEventsResult.error) {
    console.error("[cortex student context] learning-event read failed:", mistakeEventsResult.error);
    throw new Error("STUDENT_CONTEXT_EVENTS_UNAVAILABLE");
  }

  const academicProfile = academicProfileResult.data;
  const memory = memoryResult.data;
  const profileState: EvidenceState = academicProfile || memory ? "available" : "insufficient_evidence";
  const topicRows = topicsResult.data ?? [];
  const topics: StudentTopicEvidence[] = topicRows.map((row) => {
    const attempts = Math.max(0, Number(row.attempts) || 0);
    const hasEvidence = attempts > 0;
    const masteryScore = hasEvidence && typeof row.mastery_score === "number" ? row.mastery_score : null;
    const errorRate = hasEvidence && typeof row.error_rate === "number" ? row.error_rate : null;
    return {
      topicId: row.topic,
      subjectKey: row.subject,
      syllabusId: row.syllabus_id,
      curriculumTopicKey: row.curriculum_topic_key,
      // topic_mastery may contain default placeholder values before any attempt.
      // Never expose those placeholders as measured student mastery.
      masteryScore,
      attempts,
      retention: hasEvidence && typeof row.retention === "number" ? row.retention : null,
      confidence: hasEvidence && typeof row.confidence === "number" ? row.confidence : null,
      stability: hasEvidence && typeof row.stability === "number" ? row.stability : null,
      errorRate,
      uncertainty: hasEvidence && typeof row.uncertainty === "number" ? row.uncertainty : null,
      recentImprovement: hasEvidence && typeof row.recent_improvement === "number" ? row.recent_improvement : null,
      lastObservedAt: hasEvidence ? row.last_attempted : null,
      evidenceState: hasEvidence ? "available" : "insufficient_evidence",
      learnerState: deriveLearnerTopicState({
        attempts,
        masteryScore,
        errorRate,
        recentImprovement: hasEvidence && typeof row.recent_improvement === "number" ? row.recent_improvement : null,
        uncertainty: hasEvidence && typeof row.uncertainty === "number" ? row.uncertainty : null,
      }),
      source: "topic_mastery",
    };
  });
  const evidenceCount = topics.reduce((count, item) => count + item.attempts, 0);
  const objectiveRows = objectiveProgressResult.data ?? [];
  const curriculumObjectives: StudentObjectiveEvidence[] = objectiveRows.map((row) => {
    const attempts = Math.max(0, Number(row.attempts) || 0);
    const completedLessons = Math.max(0, Number(row.completed_lessons) || 0);
    const hasEvidence = attempts > 0 || completedLessons > 0 || row.status === "mastered";
    return {
      objectiveKey: row.objective_key,
      status: row.status,
      masteryScore: hasEvidence && typeof row.mastery_score === "number" ? row.mastery_score : null,
      attempts,
      completedLessons,
      lastSeenAt: row.last_seen_at,
      masteredAt: row.mastered_at,
      evidenceState: hasEvidence ? "available" : "insufficient_evidence",
    };
  });
  const mistakeEvents = mistakeEventsResult.data ?? [];
  const repeatedTopicErrors = deriveRepeatedTopicErrors(mistakeEvents);
  const reviewActivity = deriveReviewSessionActivity(mistakeEvents);
  const recurringMistakes = deriveRecurringMistakes(mistakeEvents);
  const spacedRetrieval = deriveSpacedRetrievalEvidence(mistakeEvents);
  const reviewSuggestions = deriveEvidenceBasedReviewSuggestions({
    repeatedTopicErrors,
    recurringMistakes,
    spacedRetrieval,
  });
  const interventionOutcomes = deriveVerifyInterventionOutcomes(mistakeEvents);

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    profile: {
      state: profileState,
      source: "profiles+cortex_memory",
      observedAt: memory?.updated_at ?? academicProfile?.created_at ?? null,
      level: academicProfile?.level ?? null,
      streak: memory?.current_streak ?? null,
      subjects: academicProfile?.subjects ?? [],
      studyLevel: academicProfile?.study_level ?? null,
      educationStage: academicProfile?.education_stage ?? null,
      curriculumDeclaration: academicProfile
        ? {
            board: academicProfile.curriculum_board ?? null,
            qualification: academicProfile.qualification ?? null,
            syllabusCode: academicProfile.syllabus_code ?? null,
            syllabusYear: academicProfile.syllabus_year ?? null,
            verified: false,
          }
        : null,
      frequentlyStudiedSubjects: memory?.frequently_studied_subjects ?? [],
      strongSubjects: memory?.strong_subjects ?? [],
      weakSubjects: memory?.weak_subjects ?? [],
      totalStudySessions: memory?.total_study_sessions ?? null,
      totalLessonsCompleted: memory?.total_lessons_completed ?? null,
      averageExamScore: memory?.average_exam_score ?? null,
      lastTopic: memory?.last_topic ?? null,
      lastPracticeScore: memory?.last_practice_score ?? null,
      lastPracticeTopic: memory?.last_practice_topic ?? null,
      lastPracticeSubject: memory?.last_practice_subject ?? null,
      lastPracticeSyllabusId: memory?.last_practice_syllabus_id ?? null,
    },
    curriculumObjectives: {
      state: curriculumObjectives.some((item) => item.evidenceState === "available") ? "available" : "insufficient_evidence",
      source: "learner_curriculum_objective_progress",
      curriculumVersionId,
      evidenceCount: curriculumObjectives.reduce((count, item) => count + item.attempts + item.completedLessons, 0),
      items: curriculumObjectives,
    },
    topics: {
      state: evidenceCount > 0 ? "available" : "insufficient_evidence",
      source: "topic_mastery",
      evidenceCount,
      items: topics,
    },
    mistakes: {
      state: repeatedTopicErrors.length > 0 || recurringMistakes.length > 0 ? "available" : "insufficient_evidence",
      source: "cortex_events",
      inspectedEventCount: mistakeEvents.length,
      repeatedTopicErrors,
      recurringMistakes,
    },
    spacedRetrieval: {
      state: spacedRetrieval.length > 0 ? "available" : "insufficient_evidence",
      source: "cortex_events",
      inspectedEventCount: mistakeEvents.length,
      topics: spacedRetrieval,
      interpretation: "descriptive_only",
    },
    reviewActivity: {
      state: reviewActivity.length > 0 ? "available" : "insufficient_evidence",
      source: "cortex_events",
      sessions: reviewActivity,
    },
    reviewSuggestions: {
      state: reviewSuggestions.length > 0 ? "available" : "insufficient_evidence",
      source: "cortex_events",
      items: reviewSuggestions,
      interpretation: "evidence_backed_no_due_dates",
    },
    interventionOutcomes: {
      state: interventionOutcomes.length > 0 ? "available" : "insufficient_evidence",
      source: "cortex_events",
      items: interventionOutcomes,
      interpretation: "descriptive_not_causal",
    },
  };
}
