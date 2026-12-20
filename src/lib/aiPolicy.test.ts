import { describe, expect, it } from "vitest";
import { groqModelChain } from "./ai";
import { buildGroqModelChain, parseRetryAfterMs } from "./ai-core/policy";

describe("AI provider policy primitives", () => {
  it("parses Retry-After delta seconds into milliseconds", () => {
    expect(parseRetryAfterMs("12")).toBe(12_000);
    expect(parseRetryAfterMs("0.25")).toBe(250);
  });

  it("parses Retry-After HTTP dates against an injected clock", () => {
    const now = Date.UTC(2026, 11, 20, 12, 0, 0);
    expect(parseRetryAfterMs("Sun, 20 Dec 2026 12:00:30 GMT", now)).toBe(30_000);
  });

  it("rejects empty, invalid, expired, and zero Retry-After values", () => {
    const now = Date.UTC(2026, 11, 20, 12, 0, 0);
    expect(parseRetryAfterMs(null, now)).toBeUndefined();
    expect(parseRetryAfterMs("   ", now)).toBeUndefined();
    expect(parseRetryAfterMs("not-a-date", now)).toBeUndefined();
    expect(parseRetryAfterMs("0", now)).toBeUndefined();
    expect(parseRetryAfterMs("Sun, 20 Dec 2026 11:59:00 GMT", now)).toBeUndefined();
  });

  it("keeps the default Groq fallback order deterministic", () => {
    expect(buildGroqModelChain("")).toEqual(["openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
    expect(groqModelChain("")).toEqual(["openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
  });

  it("puts an explicit Groq model override first without duplicating it", () => {
    expect(buildGroqModelChain("openai/gpt-oss-20b")).toEqual([
      "openai/gpt-oss-20b",
      "openai/gpt-oss-120b",
    ]);
  });
});
