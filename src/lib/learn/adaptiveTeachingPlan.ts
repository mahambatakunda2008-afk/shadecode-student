import type { LearningDirective } from "@/lib/learn/learnerBrain";

export type AdaptiveTeachingPlan = {
  directive: LearningDirective;
  explanation: string;
  workedExamples: string;
  retrieval: string;
  pacing: string;
};

/** Converts verified-evidence decisions into concrete generation constraints. */
export function buildAdaptiveTeachingPlan(directive: LearningDirective): AdaptiveTeachingPlan {
  switch (directive) {
    case "reteach_and_scaffold":
      return { directive, explanation: "Rebuild the idea from prerequisites in small, explicit steps. Define terms, explain each transition, and make hidden assumptions visible.", workedExamples: "Include at least two fully worked examples that increase gradually in difficulty; narrate why each step is valid.", retrieval: "Insert short understanding checks after each major step, then a fresh transfer question. Address likely errors without claiming a diagnosis.", pacing: "Prioritise clarity and guided practice over breadth. Do not skip foundational reasoning." };
    case "targeted_practice":
      return { directive, explanation: "Use a concise prerequisite bridge, then focus explanation on distinctions and relationships that commonly separate correct approaches.", workedExamples: "Use contrasting worked examples that require choosing between methods or representations.", retrieval: "Allocate substantial space to varied, topic-specific practice with feedback cues and one cumulative checkpoint.", pacing: "Reduce repeated introductory exposition; increase deliberate application and method selection." };
    case "spaced_recheck":
      return { directive, explanation: "Begin with a compact retrieval refresher, then extend to connected or less familiar applications rather than repeating the full introduction.", workedExamples: "Use one concise recap example and one novel transfer example.", retrieval: "Include cumulative retrieval prompts that revisit core ideas in changed contexts. Strong past scores remain provisional, not proof of retention.", pacing: "Keep recap efficient and devote more space to transfer, synthesis and delayed-recall checks." };
    default:
      return { directive, explanation: "Teach a balanced first-pass lesson and make prerequisite assumptions explicit.", workedExamples: "Include a representative worked example with every important reasoning step shown.", retrieval: "Use low-stakes diagnostic checkpoints that expose what the learner understands before adapting further.", pacing: "Collect evidence across the foundations and core ideas; do not assume either weakness or mastery." };
  }
}

export type LearnerEngagementSignals = {
  understanding?: "explain" | "apply" | "review";
  viewedSections?: number;
  readingMinutes?: number;
  baselineScore?: number;
};

export function learnerEngagementSignalsFromMemory(context: string): LearnerEngagementSignals {
  const understanding = context.includes("Latest learner self-check: explain.") ? "explain"
    : context.includes("Latest learner self-check: apply.") ? "apply"
    : context.includes("Latest learner self-check: review.") ? "review" : undefined;
  const sectionMatch = context.match(/Lesson engagement: ([0-9]+) distinct sections viewed/);
  const minuteMatch = context.match(/; ([0-9]+) minutes of active reading recorded/);
  const baselineMatch = context.match(/Baseline topic snapshot: ([0-9]+)%/);
  return {
    ...(understanding ? { understanding } : {}),
    ...(sectionMatch ? { viewedSections: Number(sectionMatch[1]) } : {}),
    ...(minuteMatch ? { readingMinutes: Number(minuteMatch[1]) } : {}),
    ...(baselineMatch ? { baselineScore: Number(baselineMatch[1]) } : {}),
  };
}

export function adaptiveTeachingGuidance(directive: LearningDirective, signals: LearnerEngagementSignals = {}): string {
  const plan = buildAdaptiveTeachingPlan(directive);
  return [
    "DETERMINISTIC ADAPTIVE TEACHING PLAN (derived from distinct server-verified quiz attempts):",
    `Directive: ${plan.directive}.`,
    `Explanation: ${plan.explanation}`,
    `Worked examples: ${plan.workedExamples}`,
    `Retrieval and checks: ${plan.retrieval}`,
    `Pacing: ${plan.pacing}`,
    ...(signals.understanding === "review" ? ["LEARNER SELF-CHECK (weak evidence): the learner previously selected Not yet. Start with a supportive prerequisite bridge and one short diagnostic check. Do not assume a specific misconception or lower their ability."] : signals.understanding === "explain" ? ["LEARNER SELF-CHECK (weak evidence): the learner said they could explain the topic. Invite them to explain the core idea in their own words, then verify with a fresh question before increasing difficulty."] : signals.understanding === "apply" ? ["LEARNER SELF-CHECK (weak evidence): the learner said they could apply the topic. Include a changed-context transfer problem and verify the reasoning before reducing explanation."] : []),
    ...(signals.baselineScore !== undefined ? [
      signals.baselineScore < 50
        ? "BASELINE EVIDENCE (one bounded diagnostic, not a mastery label): the sampled topic score was below 50%. Begin with a short prerequisite bridge and a fresh diagnostic question. Do not assume a specific misconception."
        : signals.baselineScore < 80
          ? "BASELINE EVIDENCE (one bounded diagnostic, not a mastery label): the sampled topic score was between 50% and 79%. Use targeted explanation and a new application question to locate what is secure."
          : "BASELINE EVIDENCE (one bounded diagnostic, not a mastery label): the sampled topic score was at least 80%. Avoid unnecessary repetition, but verify retention with a fresh question in a changed context."
    ] : []),
    ...(signals.viewedSections !== undefined || signals.readingMinutes !== undefined ? [`EXPOSURE CONTEXT ONLY: ${signals.viewedSections ?? 0} sections viewed and ${signals.readingMinutes ?? 0} rounded minutes of active reading were recently recorded. Use this only to avoid needless repetition or offer a recap. Time and views do not measure attention, effort, ability or mastery.`] : []),
    "These are generation-shape constraints, not a diagnosis. Self-checks and engagement are weak signals; only verified assessment evidence informs the performance directive. Preserve syllabus accuracy, required lesson structure and all quality gates.",
  ].join("\n");
}
