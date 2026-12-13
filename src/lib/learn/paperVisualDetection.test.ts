import { describe, expect, it } from "vitest";
import { countPdfImageOperations, countPdfVectorGraphicOperations } from "./paperVisualDetection";

describe("PDF vector graphic detection", () => {
  const OPS = {
    constructPath: 91,
    stroke: 20,
    fill: 22,
    shadingFill: 64,
  };

  it("counts path construction and vector painting operators", () => {
    expect(countPdfVectorGraphicOperations([91, 20, 22, 64, 5], OPS)).toBe(4);
  });

  it("returns zero for text-only operator lists", () => {
    expect(countPdfVectorGraphicOperations([1, 2, 3, 4], OPS)).toBe(0);
  });


  it("counts inline, grouped and repeated image paint operations", () => {
    const imageOps = {
      paintImageMaskXObject: 83,
      paintImageMaskXObjectGroup: 84,
      paintImageXObject: 85,
      paintInlineImageXObject: 86,
      paintImageXObjectRepeat: 88,
      paintSolidColorImageMask: 90,
    };
    expect(countPdfImageOperations([83, 84, 85, 86, 88, 90, 3], imageOps)).toBe(6);
  });

  it("handles PDF.js builds without optional vector operators", () => {
    expect(countPdfVectorGraphicOperations([1, 2], {})).toBe(0);
  });
});
