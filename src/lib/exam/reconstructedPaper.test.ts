import { describe, expect, it } from "vitest";
import { paginateExamQuestions } from "./reconstructedPaper";

describe("paginateExamQuestions", () => {
  it("keeps every question in its original order", () => {
    const questions = Array.from({ length: 8 }, (_, index) => ({ id: index + 1 }));
    const pages = paginateExamQuestions(questions);
    expect(pages).toHaveLength(3);
    expect(pages.map((page) => page.length)).toEqual([3, 3, 2]);
    expect(pages.flat()).toEqual(questions);
  });

  it("returns no pages for an empty paper", () => {
    expect(paginateExamQuestions([])).toEqual([]);
  });

  it("supports a single-page paper and a custom page size", () => {
    expect(paginateExamQuestions([1, 2], 5)).toEqual([[1, 2]]);
    expect(paginateExamQuestions([1, 2, 3], 1)).toEqual([[1], [2], [3]]);
  });

  it("rejects invalid page sizes", () => {
    expect(() => paginateExamQuestions([1], 0)).toThrow(RangeError);
    expect(() => paginateExamQuestions([1], 1.5)).toThrow(RangeError);
  });
});
