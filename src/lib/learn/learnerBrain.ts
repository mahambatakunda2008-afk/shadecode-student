import type { SupabaseClient } from "@supabase/supabase-js";

export type LearnerBrainEventType =
  | "request"
  | "lesson_opened"
  | "lesson_completed"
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

export async function rememberLearnerSignal(
  supabase: SupabaseClient,
  userId: string,
  signal: LearnerBrainSignal,
): Promise<void> {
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
  const { error } = await supabase.from("learner_brain_events").insert(row);
  if (error) {
    // Memory is an enhancement, never a hard dependency for opening Learn.
    console.warn("[LEARN_BRAIN] memory write skipped", { eventType: signal.event_type, error: error.message });
  }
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

export async function buildLearnerBrainContext(
  supabase: SupabaseClient,
  userId: string,
  subject: string,
  topic: string,
): Promise<string> {
  const topicKey = normalizeLearnerTopic(subject, topic);
  const { data, error } = await supabase
    .from("learner_brain_events")
    .select("subject,topic,event_type,outcome,difficulty,metadata,created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(40);

  if (error || !Array.isArray(data) || data.length === 0) return "";

  const current = data.filter((row) =>
    normalizeLearnerTopic(String(row.subject ?? ""), String(row.topic ?? "")) === topicKey,
  ).slice(0, 8);
  const recentTopics = [...new Map(
    data.filter((row) => row.event_type === "request")
      .map((row) => [normalizeLearnerTopic(String(row.subject ?? ""), String(row.topic ?? "")), row]),
  ).values()].slice(0, 8);
  const checkpointRows = current.filter((row) => row.event_type === "checkpoint_answered");
  const demonstratedOutcomes = checkpointRows.slice(0, 3);
  const checkpointTrend = summarizeCheckpointTrend(checkpointRows);

  const lines = [
    "LEARNER MEMORY (private to this signed-in learner; signals from their other devices):",
    current.length
      ? `History for this topic: ${current.map((row) => `${row.event_type}${row.outcome ? ` (${row.outcome})` : ""}, difficulty ${row.difficulty}`).join("; ")}.`
      : "This is the first recorded session for this exact topic.",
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
    recentTopics.length
      ? `Recently requested topics: ${recentTopics.map((row) => `${String(row.subject)}: ${String(row.topic)}`).join(" | ")}.`
      : "",
    "Personalization rules: use verified checkpoint outcomes to choose explanation depth and practice; revisit weak evidence with a fresh question; treat strong results as provisional until reinforced across sessions; never infer mastery from requests or lesson opens; do not reveal or invent personal details; never let memory override factual accuracy or the requested syllabus.",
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
