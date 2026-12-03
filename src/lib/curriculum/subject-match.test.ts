import { describe, expect, it } from "vitest";
import { matchCurriculumSubject } from "./subject-match";

const identities = [
  { subjectId: "mathematics", subjectName: "Mathematics" },
  { subjectId: "physics", subjectName: "Physics" },
  { subjectId: "computer-science", subjectName: "Computer Science" },
];

describe("curriculum subject matching", () => {
  it("uses the explicit selected subject and supports Maths as an alias", () => {
    expect(matchCurriculumSubject(identities, "Maths", "Master differentiation")).toBe(identities[0]);
  });
  it("resolves Computer Science without relying on topic wording", () => {
    expect(matchCurriculumSubject(identities, "Computer Science", "Binary arithmetic")).toBe(identities[2]);
  });
  it("does not guess when a multi-subject prompt is ambiguous", () => {
    expect(matchCurriculumSubject(identities, "", "Compare mathematical physics")).toBeNull();
  });
  it("retains the single-subject compatibility fallback", () => {
    expect(matchCurriculumSubject([identities[1]], "", "Waves")).toBe(identities[1]);
  });
});
