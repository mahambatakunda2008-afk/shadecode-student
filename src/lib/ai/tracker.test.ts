import { describe, expect, it } from "vitest";
import { calculateCost, getModelCost } from "./tracker";

describe("AI usage pricing", () => {
  it("calculates a cost for a model with an explicitly configured rate", () => {
    expect(calculateCost("gpt-4o-mini", 1_000_000, 1_000_000)).toBeCloseTo(0.75);
    expect(getModelCost("gpt-4o-mini")).toEqual({ input: 0.15, output: 0.6 });
  });

  it("does not invent a generic OpenRouter price for an unpriced model", () => {
    expect(calculateCost("openrouter/free", 100_000, 10_000)).toBeNull();
    expect(getModelCost("openrouter/free")).toBeNull();
  });

  it("does not label the active Groq model as free or use a stale fallback rate", () => {
    expect(calculateCost("openai/gpt-oss-120b", 100_000, 10_000)).toBeNull();
    expect(getModelCost("openai/gpt-oss-120b")).toBeNull();
  });

  it("does not infer a zero-cost rate for the active Cloudflare model", () => {
    expect(calculateCost("@cf/meta/llama-3.3-70b-instruct-fp8-fast", 100_000, 10_000)).toBeNull();
  });
});
