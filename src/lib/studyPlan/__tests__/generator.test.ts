import { describe, it, expect } from "vitest";
import { calculateStudyProgress, selectSessionTopic } from "../generator";\nimport type { StudyPlan, StudySession } from "../types";

describe("selectSessionTopic", () => {
  it("exam sessions use a fixed activity-type pool regardless of hints (not a personalized topic claim)", () => {
    const activities = ["Full past paper", "Timed practice", "Mock exam"];
    for (let i = 0; i < 20; i++) {
      const topic = selectSessionTopic("Mathematics", "exam");
      expect(activities).toContain(topic);
    }
  });

  it("learn sessions pick from real 'fresh' hints when provided", () => {
    const hints = { weak: [], fresh: ["Vectors", "Trigonometric Identities"] };
    for (let i = 0; i < 20; i++) {
      const topic = selectSessionTopic("Mathematics", "learn", hints);
      expect(hints.fresh).toContain(topic);
    }
  });

  it("learn sessions fall back to an honest generic label when no fresh hints exist, never a fabricated specific one", () => {
    const topic = selectSessionTopic("Mathematics", "learn");
    expect(topic).toBe("Mathematics — next topic");
    // Explicitly not one of the old hardcoded fake topics
    expect(topic).not.toBe("Algebra fundamentals");
  });

  it("learn sessions fall back to generic when hints exist but fresh is empty", () => {
    const topic = selectSessionTopic("Physics", "learn", { weak: ["Mechanics"], fresh: [] });
    expect(topic).toBe("Physics — next topic");
  });

  it("practice/revision sessions pick from real 'weak' hints when provided", () => {
    const hints = { weak: ["Organic Chemistry Naming", "Redox Reactions"], fresh: [] };
    for (const type of ["practice", "revision", "catchup"]) {
      let sawRealTopic = false;
      for (let i = 0; i < 20; i++) {
        const topic = selectSessionTopic("Chemistry", type, hints);
        expect(hints.weak).toContain(topic);
        sawRealTopic = true;
      }
      expect(sawRealTopic).toBe(true);
    }
  });

  it("practice/revision sessions fall back to an honest generic label with no fabricated specifics", () => {
    const topic = selectSessionTopic("Biology", "revision");
    expect(topic).toBe("Biology — core review");
    expect(topic).not.toBe("Key concepts");
  });

  it("never returns a topic from another subject's hints", () => {
    const hints = { weak: ["Cell Structure"], fresh: ["Genetics"] };
    const learnTopic = selectSessionTopic("Biology", "learn", hints);
    const practiceTopic = selectSessionTopic("Biology", "practice", hints);
    expect(["Genetics", "Biology — next topic"]).toContain(learnTopic);
    expect(["Cell Structure", "Biology — core review"]).toContain(practiceTopic);
  });
});


describe("calculateStudyProgress", () => {
  const now = new Date("2026-12-17T12:00:00.000Z");
  const sessions: StudySession[] = [
    { id: "yesterday", date: "2026-12-16T09:00:00.000Z", completedAt: "2026-12-16T10:00:00.000Z", subject: "Math", topic: "Algebra", durationMinutes: 45, actualDurationMinutes: 40, type: "practice", completed: true },
    { id: "today", date: "2026-12-17T09:00:00.000Z", subject: "Physics", topic: "Forces", durationMinutes: 45, type: "learn", completed: false },
    { id: "future", date: "2026-12-19T09:00:00.000Z", subject: "Computer Science", topic: "Algorithms", durationMinutes: 60, type: "practice", completed: false },
  ];
  const progressPlan: StudyPlan = {
    id: "progress-plan",
    userId: "user-a",
    goals: { targetGrade: "A", examDate: "2027-06-01", availableHoursPerWeek: 10, subjects: ["Math", "Physics"] },
    startDate: "2026-12-16T00:00:00.000Z",
    endDate: "2027-06-01T00:00:00.000Z",
    weeklySchedules: [{
      weekNumber: 1,
      startDate: "2026-12-16T00:00:00.000Z",
      endDate: "2026-12-22T00:00:00.000Z",
      sessions,
      totalPlannedMinutes: 150,
      totalCompletedMinutes: 0,
      progress: 0,
    }],
    revisionBlocks: [],
    catchUpRecommendations: [],
    createdAt: "2026-12-16T00:00:00.000Z",
    updatedAt: "2026-12-16T00:00:00.000Z",
    isActive: true,
  };

  it("measures on-track status against due work, not future sessions", () => {
    const result = calculateStudyProgress(progressPlan, [sessions[0]], now);
    expect(result.totalSessionsPlanned).toBe(3);
    expect(result.totalSessionsCompleted).toBe(1);
    expect(result.totalCompletedMinutes).toBe(40);
    expect(result.onTrack).toBe(false);
    expect(result.projectedGrade).toBeUndefined();
  });

  it("counts a streak from actual completion dates and allows yesterday to continue", () => {
    const result = calculateStudyProgress(progressPlan, [sessions[0]], now);
    expect(result.streakDays).toBe(1);
  });

  it("does not mark a learner behind before any sessions are due", () => {
    const futureOnly = {
      ...progressPlan,
      weeklySchedules: [{ ...progressPlan.weeklySchedules[0], sessions: [sessions[2]], totalPlannedMinutes: 60 }],
    };
    const result = calculateStudyProgress(futureOnly, [], new Date("2026-12-17T12:00:00.000Z"));
    expect(result.onTrack).toBe(true);
    expect(result.projectedGrade).toBeUndefined();
  });
});
