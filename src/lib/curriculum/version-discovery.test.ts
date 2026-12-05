import { describe, expect, it } from "vitest";
import { discoverSyllabusVersion } from "./version-discovery";

describe("syllabus version discovery", () => {
  it("recognises Cambridge three-year exam series wording", () => {
    const result = discoverSyllabusVersion("Use this syllabus for exams in 2028, 2029 and 2030.");
    expect(result.version).toBe("2028-2030");
    expect(result.confidence).toBe("high");
    expect(result.evidence[0]).toContain("2028, 2029 and 2030");
  });

  it("recognises Cambridge examination update notices listing three years", () => {
    const result = discoverSyllabusVersion(
      "Syllabus update: Cambridge International AS & A Level Computer Science (9618) for examination in 2027, 2028 and 2029.",
    );
    expect(result.version).toBe("2027-2029");
    expect(result.confidence).toBe("high");
    expect(result.evidence[0]).toContain("2027, 2028 and 2029");
  });

  it("recognises single-year Cambridge examination update notices", () => {
    const result = discoverSyllabusVersion(
      "Syllabus update: Cambridge International AS & A Level Computer Science (9618) for examination in 2026.",
    );
    expect(result.version).toBe("2026");
    expect(result.confidence).toBe("high");
    expect(result.evidence[0]).toContain("examination in 2026");
  });

  it("does not infer a three-year range from non-consecutive years", () => {
    const result = discoverSyllabusVersion("Use this syllabus for exams in 2028, 2030 and 2031.");
    expect(result.version).toBeNull();
  });

  it("continues to recognise explicit hyphenated syllabus cycles", () => {
    const result = discoverSyllabusVersion("Cambridge syllabus 2028-2030");
    expect(result.version).toBe("2028-2030");
    expect(result.confidence).toBe("high");
  });
});
