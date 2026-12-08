import { describe, expect, it } from "vitest";
import { autoWrapMathTokens } from "./autoWrapMathTokens";

describe("autoWrapMathTokens", () => {
  it("wraps plain mathematical tokens", () => {
    expect(autoWrapMathTokens("The relation is x^2 + y^2.")).toContain("$x^2$");
  });

  it("does not rewrite fenced code", () => {
    const source = "```python\nx^2 = y\nprint(x^2)\n```";
    expect(autoWrapMathTokens(source)).toBe(source);
  });

  it("does not rewrite inline code", () => {
    const source = "Use `x^2` as the variable name.";
    expect(autoWrapMathTokens(source)).toBe(source);
  });

  it("preserves explicitly delimited mathematics without double wrapping", () => {
    expect(autoWrapMathTokens("Use $x^2$ here.")).toBe("Use $x^2$ here.");
  });
});
