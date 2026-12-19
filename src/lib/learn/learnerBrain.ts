import type { SupabaseClient } from "@supabase/supabase-js";

export type LearnerBrainEventType =
  | "request"
  | "lesson_opened"
  | "lesson_completed"
  | "lesson_checkin"
  | "lesson_section_viewed"
  | "lesson_reading_time"
  | "baseline_topic_snapshot"
  | "generation_failed"
  | "checkpoint_answered"
  | "help_requested"
  | "feedback";

export type LearnerBrainSignal = {
  subject: string;
  topic: string;
  topic_key: string;
  event_type: LearnerBrainEventType;
  outcome?: string;
  difficulty?: "easy" | "medium" | "hard";
  metadata?: Record<string, unknown>;
};

export function normalizeLearnerTopic(subject: string, topic: string): string {
  const normalizePart = (value: string) => value
    .normalize("NFKC")
    .toLocaleLowerCase("en")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return `${normalizePart(subject)}|${normalizePart(topic)}`.slice(0, 240);
}

export async function rememberLearnerSignalWithResult(
  supabase: SupabaseClient,
  userId: string,
  signal: LearnerBrainSignal,
): Promise<boolean> {
  const row = {
    user_id: userId,
    subject: signal.subject.trim().slice(0, 120),
    topic: signal.topic.trim().slice(0, 240),
    topic_key: signal.topic_key || normalizeLearnerTopic(signal.subject, signal.topic),
    event_type: signal.event_type,
    outcome: (signal.outcome ?? "").slice(0, 120),
    difficulty: signal.difficulty ?? "medium",
    metadata: signal.metadata ?? {},
  };
  const eventId = typeof signal.metadata?.eventId === "string" ? signal.metadata.eventId : "";
  if (eventId) {
    const { data: existing, error: lookupError } = await supabase.from("learner_brain_events")
      .select("id").eq("user_id", userId).contains("metadata", { eventId }).limit(1).maybeSingle();
    if (lookupError) {
      console.warn("[LEARN_BRAIN] idempotency lookup skipped", { eventType: signal.event_type, error: lookupError.message });
      return false;
    }
    if (existing?.id) return true;
  }
  const { error } = await supabase.from("learner_brain_events").insert(row);
  if (error) {
    // Memory is an enhancement, never a hard dependency for opening Learn.
    console.warn("[LEARN_BRAIN] memory write skipped", { eventType: signal.event_type, error: error.message });
    return false;
  }
  return true;
}

/** Backwards-compatible fire-and-forget-style helper for existing callers. */
export async function rememberLearnerSignal(
  supabase: SupabaseClient,
  userId: string,
  signal: LearnerBrainSignal,
): Promise<void> {
  await rememberLearnerSignalWithResult(supabase, userId, signal);
}


export type CheckpointTrend = {
  trend: "insufficient" | "improving" | "persistent_support_needed" | "consistently_strong" | "mixed";
  attempts: number;
  recentAverage: number;
  change: number | null;
};

/** Summarize independent, server-verified quiz attempts. This is a learning signal,
 * not a mastery judgement. Duplicate attempt IDs are ignored. */
export function summarizeCheckpointTrend(rows: Array<{
  metadata?: unknown;
  created_at?: string;
}>): CheckpointTrend {
  const seen = new Set<string>();
  const attempts = rows.flatMap((row) => {
    const metadata = row.metadata && typeof row.metadata === "object"
      ? row.metadata as Record<string, unknown> : {};
    const id = typeof metadata.attemptId === "string" ? metadata.attemptId : "";
    const score = metadata.score;
    if (!id || seen.has(id) || typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > 100) return [];
    seen.add(id);
    return [{ id, score, createdAt: typeof row.created_at === "string" ? row.created_at : "" }];
  }).sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  if (attempts.length < 3) return { trend: "insufficient", attempts: attempts.length, recentAverage: 0, change: null };
  const first = attempts.slice(0, 2);
  const recent = attempts.slice(-3);
  const average = (values: typeof attempts) => values.reduce((sum, item) => sum + item.score, 0) / values.length;
  const earlyAverage = average(first);
  const recentAverage = average(recent);
  const change = Math.round(recentAverage - earlyAverage);
  const trend = change >= 12
    ? "improving"
    : recentAverage < 60
      ? "persistent_support_needed"
      : recentAverage >= 80
        ? "consistently_strong"
        : "mixed";
  return { trend, attempts: attempts.length, recentAverage: Math.round(recentAverage), change };
}



export type LearningDirective = "collect_evidence" | "reteach_and_scaffold" | "targeted_practice" | "spaced_recheck";
/** A deterministic teaching action derived only from distinct verified quiz attempts. */
export function chooseLearningDirective(rows: Array<{ metadata?: unknown; created_at?: string }>): LearningDirective {
  const trend = summarizeCheckpointTrend(rows);
  if (trend.attempts < 3) return "collect_evidence";
  if (trend.recentAverage < 60) return "reteach_and_scaffold";
  if (trend.recentAverage < 80 || trend.trend === "mixed") return "targeted_practice";
  return "spaced_recheck";
}

export type RepeatedWrongChoice = { option: string; attempts: number; examples: string[] };

/** Detect repeated distractor selections, not the learner's underlying misconception.
 * Requires the same normalized wrong option across distinct attempts and stems. */
export function summarizeRepeatedWrongChoices(rows: Array<{ metadata?: unknown }>): RepeatedWrongChoice[] {
  const groups = new Map<string, { attempts: Set<string>; stems: Set<string>; option: string; examples: string[] }>();
  for (const row of rows) {
    const metadata = row.metadata && typeof row.metadata === "object"
      ? row.metadata as Record<string, unknown> : {};
    const attemptId = typeof metadata.attemptId === "string" ? metadata.attemptId : "";
    const choices = Array.isArray(metadata.wrongChoices) ? metadata.wrongChoices : [];
    if (!attemptId) continue;
    for (const raw of choices) {
      if (!raw || typeof raw !== "object") continue;
      const choice = raw as Record<string, unknown>;
      const option = typeof choice.selectedOption === "string" ? choice.selectedOption.trim() : "";
      const stem = typeof choice.question === "string" ? choice.question.trim() : "";
      const key = option.normalize("NFKC").toLocaleLowerCase("en").replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
      const stemKey = stem.normalize("NFKC").toLocaleLowerCase("en").replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
      if (!key || !stemKey || key.length < 3 || stemKey.length < 8) continue;
      const group = groups.get(key) ?? { attempts: new Set<string>(), stems: new Set<string>(), option, examples: [] };
      group.attempts.add(attemptId);
      group.stems.add(stemKey);
      if (group.examples.length < 2 && !group.examples.includes(stem)) group.examples.push(stem.slice(0, 120));
      groups.set(key, group);
    }
  }
  return [...groups.values()]
    .filter((group) => group.attempts.size >= 2 && group.stems.size >= 2)
    .map((group) => ({ option: group.option.slice(0, 100), attempts: group.attempts.size, examples: group.examples }))
    .sort((a, b) => b.attempts - a.attempts)
    .slice(0, 2);
}

export async function buildLearnerBrainContext(
  supabase: SupabaseClient,
  userId: string,
  subject: string,
  topic: string,
): Promise<string> {
  const topicKey = normalizeLearnerTopic(subject, topic);
  const [recentResult, topicResult] = await Promise.all([
    supabase.from("learner_brain_events")
      .select("subject,topic,event_type,outcome,difficulty,metadata,created_at")
      .eq("user_id", userId).order("created_at", { ascending: false }).limit(40),
    supabase.from("learner_brain_events")
      .select("subject,topic,event_type,outcome,difficulty,metadata,created_at")
      .eq("user_id", userId).eq("topic_key", topicKey)
      .order("created_at", { ascending: false }).limit(100),
  ]);
  const { data: recentData, error: recentError } = recentResult;
  const { data: topicData, error: topicError } = topicResult;
  const data = !recentError && Array.isArray(recentData) ? recentData : [];
  const targeted = !topicError && Array.isArray(topicData) ? topicData : [];
  if (data.length === 0 && targeted.length === 0) return "";
  const current = (targeted.length > 0 ? targeted : data.filter((row) =>
    normalizeLearnerTopic(String(row.subject ?? ""), String(row.topic ?? "")) === topicKey,
  )).slice(0, 100);

  const recentTopics = [...new Map(
    data.filter((row) => row.event_type === "request")
      .map((row) => [normalizeLearnerTopic(String(row.subject ?? ""), String(row.topic ?? "")), row]),
  ).values()].slice(0, 8);
  const checkpointRows = current.filter((row) => row.event_type === "checkpoint_answered");
  const demonstratedOutcomes = checkpointRows.slice(0, 3);
  const checkpointTrend = summarizeCheckpointTrend(checkpointRows);
  const repeatedWrongChoices = summarizeRepeatedWrongChoices(checkpointRows);
  const directive = chooseLearningDirective(checkpointRows);
  const latestCheckIn = current.find((row) => row.event_type === "lesson_checkin");
  const baselineSnapshots = current.filter((row) => row.event_type === "baseline_topic_snapshot").slice(0, 2);
  const historyRows = current.filter((row) => !["lesson_section_viewed", "lesson_reading_time", "lesson_checkin"].includes(String(row.event_type))).slice(0, 8);
  const viewedSections = new Set(current.filter((row) => row.event_type === "lesson_section_viewed").map((row) => String((row.metadata as Record<string, unknown> | null)?.sectionId ?? ""))).size;
  const readingSeconds = current.filter((row) => row.event_type === "lesson_reading_time").reduce((total, row) => {
    const metadata = row.metadata && typeof row.metadata === "object" ? row.metadata as Record<string, unknown> : {};
    const seconds = typeof metadata.durationSeconds === "number" && Number.isFinite(metadata.durationSeconds) ? Math.max(0, Math.min(300, metadata.durationSeconds)) : 0;
    return total + seconds;
  }, 0);

  const lines = [
    "LEARNER MEMORY (private to this signed-in learner; signals from their other devices):",
    historyRows.length ? "Recent topic history: " + historyRows.map((row) => row.event_type + (row.outcome ? " (" + row.outcome + ")" : "")).join("; ") + "." : "No other recent topic events are recorded.",
    baselineSnapshots.length
      ? `Baseline topic snapshot: ${baselineSnapshots.map((row) => {
          const metadata = row.metadata && typeof row.metadata === "object" ? row.metadata as Record<string, unknown> : {};
          const score = typeof metadata.score === "number" && Number.isFinite(metadata.score) ? Math.round(metadata.score) : null;
          return score === null ? "score unavailable" : `${score}%`;
        }).join("; ")}. This is initial evidence from one bounded diagnostic, not a trend or proof of mastery. Verify with a fresh independent question.`
      : "",
    demonstratedOutcomes.length
      ? `Recent demonstrated quiz evidence: ${demonstratedOutcomes.map((row) => {
          const metadata = row.metadata && typeof row.metadata === "object" ? row.metadata as Record<string, unknown> : {};
          const score = typeof metadata.score === "number" && Number.isFinite(metadata.score)
            ? `, score ${Math.round(metadata.score)}%`
            : "";
          return `${row.outcome || "recorded"}${score}`;
        }).join("; ")}. Treat each as evidence from one quiz, not proof of lasting mastery.`
      : "",
    checkpointTrend.trend !== "insufficient"
      ? `Longitudinal quiz signal across ${checkpointTrend.attempts} distinct attempts: ${checkpointTrend.trend.replaceAll("_", " ")}; recent average ${checkpointTrend.recentAverage}%${checkpointTrend.change === null ? "" : `, change ${checkpointTrend.change >= 0 ? "+" : ""}${checkpointTrend.change} percentage points versus the first two attempts`}. This is a provisional performance trend, not proof of retention or mastery.`
      : "",
    repeatedWrongChoices.length
      ? `Repeated wrong-choice signal (not a confirmed misconception): ${repeatedWrongChoices.map((item) => `selected “${item.option}” in ${item.attempts} separate attempts; example question stems: ${item.examples.join(" / ")}`).join("; ")}. Verify the learner’s reasoning with a fresh diagnostic question before assigning a cause.`
      : "",
    latestCheckIn
      ? `Latest learner self-check: ${String((latestCheckIn.metadata as Record<string, unknown> | null)?.understanding ?? latestCheckIn.outcome ?? "unspecified")}. This is self-reported and should guide support or a follow-up question, never mastery.`
      : "",
    viewedSections > 0 || readingSeconds > 0
      ? `Lesson engagement: ${viewedSections} distinct sections viewed; ${Math.round(readingSeconds / 60)} minutes of active reading recorded. Use this only as exposure/engagement context, not proof of understanding.`
      : "",
    recentTopics.length
      ? `Recently requested topics: ${recentTopics.map((row) => `${String(row.subject)}: ${String(row.topic)}`).join(" | ")}.`
      : "",
    `Deterministic next teaching action: ${directive}. Apply the corresponding structure below, not just tone.`,
    "Personalization rules: use verified checkpoint outcomes to choose explanation depth and practice; self-checks and engagement may guide support but are not mastery evidence; revisit weak evidence with a fresh question; treat strong results as provisional until reinforced across sessions; never infer mastery from requests or lesson opens; do not reveal or invent personal details; never let memory override factual accuracy or the requested syllabus.",
  ].filter(Boolean);

  return lines.join("\n").slice(0, 1800);
}

export function inferLearningOutcome(
  score: number,
): "needs_support" | "developing" | "strong" {
  if (!Number.isFinite(score) || score < 0.5) return "needs_support";
  if (score < 0.8) return "developing";
  return "strong";
}
