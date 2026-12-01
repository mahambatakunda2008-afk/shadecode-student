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

export function adaptiveTeachingGuidance(directive: LearningDirective): string {
  const plan = buildAdaptiveTeachingPlan(directive);
  return [
    "DETERMINISTIC ADAPTIVE TEACHING PLAN (derived from distinct server-verified quiz attempts):",
    `Directive: ${plan.directive}.`,
    `Explanation: ${plan.explanation}`,
    `Worked examples: ${plan.workedExamples}`,
    `Retrieval and checks: ${plan.retrieval}`,
    `Pacing: ${plan.pacing}`,
    "These are generation-shape constraints, not a diagnosis. Preserve syllabus accuracy, required lesson structure and all quality gates.",
  ].join("\\n");
}
