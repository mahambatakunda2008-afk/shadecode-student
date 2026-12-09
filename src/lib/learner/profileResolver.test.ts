import { describe, expect, it } from "vitest";
import { curriculumBoardFor, educationStageForStudyLevel, resolveLearnerContextFromProfile } from "./profileResolver";

describe("resolveLearnerContextFromProfile", () => {
  it("prefers the canonical academic profile over stale compatibility metadata", () => {
    const context = resolveLearnerContextFromProfile({
      userId: "user-1",
      canonical: {
        display_name: "Student",
        study_level: "a-level",
        education_stage: "advanced_secondary",
        curriculum_board: "cambridge",
        qualification: "AS Level",
        syllabus_code: "9702",
        syllabus_year: "2025-2027",
        subjects: ["Physics", "Mathematics"],
        onboarding_completed: true,
      },
      compatibility: { education_level: "secondary", subject_interests: ["science"] },
      metadata: { board: "zimsec", stage: "primary", qualification: "O Level" },
    });

    expect(context).toMatchObject({
      userId: "user-1",
      displayName: "Student",
      stage: "advanced_secondary",
      board: "cambridge",
      qualification: "AS Level",
      syllabusCode: "9702",
      syllabusYear: "2025-2027",
      subjects: ["Physics", "Mathematics", "science"],
      onboardingComplete: true,
    });
  });

  it("uses compatibility data only when canonical fields are absent", () => {
    const context = resolveLearnerContextFromProfile({
      userId: "user-2",
      canonical: { education_stage: null, curriculum_board: null },
      compatibility: { education_level: "university", subject_interests: ["computing"], onboarding_completed: true },
      academic: { programme: "Computer Science", institution: "College", courses: ["Programming"] },
      metadata: { curriculum_board: "edexcel" },
    });

    expect(context).toMatchObject({
      stage: "tertiary",
      board: "pearson_edexcel",
      qualification: "Computer Science",
      schoolName: "College",
      subjects: ["computing", "Programming"],
      onboardingComplete: true,
    });
  });

  it("does not invent a board or stage when the learner has not declared one", () => {
    expect(resolveLearnerContextFromProfile({
      userId: "user-3",
      canonical: { study_level: "upper-secondary", subjects: ["Biology"] },
    })).toBeNull();
  });

  it("recognizes custom curriculum without pretending it is a named exam board", () => {
    expect(resolveLearnerContextFromProfile({
      userId: "user-4",
      canonical: { education_stage: "upper_secondary", curriculum_board: "custom" },
    })?.board).toBe("custom");
  });

  it("falls back to the canonical study level when a legacy year label is stored as education_stage", () => {
    expect(resolveLearnerContextFromProfile({
      userId: "user-5",
      canonical: {
        education_stage: "form 6",
        study_level: "a-level",
        curriculum_board: "Cambridge International",
        onboarding_completed: true,
      },
    })).toMatchObject({ stage: "advanced_secondary", board: "cambridge" });
  });
});


describe("educationStageForStudyLevel", () => {
  it.each([
    ["early-childhood", "primary"],
    ["primary", "primary"],
    ["lower-secondary", "lower_secondary"],
    ["upper-secondary", "upper_secondary"],
    ["a-level", "advanced_secondary"],
    ["university", "tertiary"],
    ["tvet", "tertiary"],
    ["professional", "tertiary"],
  ])("maps %s to canonical stage %s", (studyLevel, expected) => {
    expect(educationStageForStudyLevel(studyLevel)).toBe(expected);
  });

  it("does not treat a school year as an education stage", () => {
    expect(educationStageForStudyLevel("Form 6")).toBeUndefined();
  });
});


describe("curriculumBoardFor", () => {
  it.each([
    ["Cambridge International", "cambridge"],
    ["CAIE", "cambridge"],
    ["ZIMSEC", "zimsec"],
    ["Pearson Edexcel", "pearson_edexcel"],
    ["IB", "ib"],
    ["Other / not listed", "custom"],
  ])("normalizes %s to %s", (label, expected) => {
    expect(curriculumBoardFor(label)).toBe(expected);
  });

  it("preserves unknown as unknown rather than inventing a board", () => {
    expect(curriculumBoardFor("I don’t know yet")).toBeNull();
  });
});
