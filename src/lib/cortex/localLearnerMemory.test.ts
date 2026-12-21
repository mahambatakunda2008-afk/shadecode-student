import { describe, expect, it } from "vitest";
import { localLearnerMemoryKey } from "./localLearnerMemory";

describe("Cortex local learner memory ownership", () => {
  it("uses a distinct key for each account", () => {
    expect(localLearnerMemoryKey("user-a")).not.toBe(localLearnerMemoryKey("user-b"));
  });

  it("refuses to build a key without an exact owner", () => {
    expect(() => localLearnerMemoryKey("")).toThrow("Local learner memory requires an exact owner ID");
  });
});
