import { describe, expect, it } from "vitest";
import { adaptiveTeachingGuidance, buildAdaptiveTeachingPlan, learnerEngagementSignalsFromMemory } from "./adaptiveTeachingPlan";

describe("adaptive teaching plan", () => {
  it("scaffolds learners with repeated low quiz evidence", () => {
    const plan = buildAdaptiveTeachingPlan("reteach_and_scaffold");
    expect(plan.workedExamples).toContain("two fully worked examples");
    expect(plan.retrieval).toContain("understanding checks");
  });
  it("shifts developing evidence toward deliberate practice", () => {
    expect(buildAdaptiveTeachingPlan("targeted_practice").pacing).toContain("application");
  });
  it("uses cumulative transfer for strong but provisional evidence", () => {
    expect(buildAdaptiveTeachingPlan("spaced_recheck").retrieval).toContain("cumulative retrieval");
  });
  it("collects baseline evidence when attempts are insufficient", () => {
    expect(buildAdaptiveTeachingPlan("collect_evidence").retrieval).toContain("diagnostic checkpoints");
  });
  it("produces explicit instructions for the lesson generator", () => {
    expect(adaptiveTeachingGuidance("reteach_and_scaffold")).toContain("generation-shape constraints");
  });

  it("turns a Not yet self-check into supportive scaffolding without diagnosing ability", () => {
    const signals = learnerEngagementSignalsFromMemory("Latest learner self-check: review. Lesson engagement: 4 distinct sections viewed; 6 minutes of active reading recorded.");
    const guidance = adaptiveTeachingGuidance("collect_evidence", signals);
    expect(guidance).toContain("previously selected Not yet");
    expect(guidance).toContain("Do not assume a specific misconception");
    expect(guidance).toContain("Time and views do not measure");
  });

  it("uses explain and apply self-checks to request independent verification", () => {
    expect(adaptiveTeachingGuidance("collect_evidence", { understanding: "explain" })).toContain("verify with a fresh question");
    expect(adaptiveTeachingGuidance("collect_evidence", { understanding: "apply" })).toContain("changed-context transfer problem");
  });

  it("uses bounded baseline evidence without declaring mastery", () => {
    const signals = learnerEngagementSignalsFromMemory("Baseline topic snapshot: 40%. This is initial evidence from one bounded diagnostic.");
    const guidance = adaptiveTeachingGuidance("collect_evidence", signals);
    expect(guidance).toContain("below 50%");
    expect(guidance).toContain("not a mastery label");
    expect(guidance).toContain("fresh diagnostic question");
  });

  it("does not fabricate self-check guidance when memory has no self-report", () => {
    expect(learnerEngagementSignalsFromMemory("")).toEqual({});
  });
});
