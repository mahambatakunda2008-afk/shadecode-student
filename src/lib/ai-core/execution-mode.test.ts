import { describe, expect, it } from "vitest";
import { EXECUTION_MODES, isExecutionMode, parseExecutionMode } from "./execution-mode";

describe("shared intelligence execution mode contract", () => {
  it("exposes the three stable execution modes", () => {
    expect(EXECUTION_MODES).toEqual(["auto", "local-only", "cloud-only"]);
  });

  it("accepts only exact supported mode values", () => {
    for (const mode of EXECUTION_MODES) expect(isExecutionMode(mode)).toBe(true);
    for (const value of ["LOCAL-ONLY", "local", "cloud", "parallel", 1, {}, true]) {
      expect(isExecutionMode(value)).toBe(false);
    }
  });

  it("defaults absent preferences to automatic execution", () => {
    expect(parseExecutionMode(undefined)).toBe("auto");
    expect(parseExecutionMode(null)).toBe("auto");
    expect(parseExecutionMode("")).toBe("auto");
  });

  it("rejects malformed preferences instead of silently changing the execution boundary", () => {
    expect(parseExecutionMode("local")).toBeNull();
    expect(parseExecutionMode("cloud")).toBeNull();
    expect(parseExecutionMode("remote-only")).toBeNull();
    expect(parseExecutionMode({ mode: "local-only" })).toBeNull();
  });
});
