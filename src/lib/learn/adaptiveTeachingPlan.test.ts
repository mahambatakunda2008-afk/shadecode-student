import { describe, expect, it } from "vitest";
import { adaptiveTeachingGuidance, buildAdaptiveTeachingPlan } from "./adaptiveTeachingPlan";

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
});
