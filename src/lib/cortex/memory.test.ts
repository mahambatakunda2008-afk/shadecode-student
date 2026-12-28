import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClient, getLocalCortexMemory, hydrateLocalCortexMemory, saveLocalCortexMemory } = vi.hoisted(() => ({
  createClient: vi.fn(),
  getLocalCortexMemory: vi.fn(),
  hydrateLocalCortexMemory: vi.fn(),
  saveLocalCortexMemory: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({ createClient }));
vi.mock("@/lib/local-first/cortex-memory", () => ({ getLocalCortexMemory, hydrateLocalCortexMemory, saveLocalCortexMemory }));

import { getMemory, updateMemory } from "./memory";

const row = {
  level: 2,
  current_streak: 3,
  frequently_studied_subjects: ["Biology"],
  weak_subjects: ["Physics"],
  weak_topics: ["Photosynthesis"],
  strong_subjects: ["Mathematics"],
  last_topic: "Cell structure",
  last_practice_score: 75,
  last_practice_topic: "Photosynthesis",
  last_practice_subject: "Biology",
  last_practice_syllabus_id: "cambridge-9700",
  last_feedback: "More worked examples, please.",
  average_exam_score: 82,
};

function configureSupabase() {
  const builder = {
    select: vi.fn(),
    eq: vi.fn(),
    upsert: vi.fn(),
    limit: vi.fn(),
  };

  builder.select.mockReturnValue(builder);
  builder.eq.mockReturnValue(builder);
  builder.upsert.mockReturnValue(builder);
  builder.limit.mockResolvedValue({ data: [row], error: null });

  createClient.mockReturnValue({
    from: vi.fn().mockReturnValue(builder),
  });

  return builder;
}

describe("persistent Cortex memory mapping", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    saveLocalCortexMemory.mockResolvedValue(undefined);
    hydrateLocalCortexMemory.mockResolvedValue(undefined);
  });

  it("keeps subject weaknesses, topic weaknesses and practice scores distinct", async () => {
    vi.stubGlobal("window", {});
    configureSupabase();

    const memory = await getMemory("learner-1");

    expect(memory.weakSubjects).toEqual(["Physics"]);
    expect(memory.weakTopics).toEqual(["Photosynthesis"]);
    expect(memory.lastPracticeScore).toBe(75);
    expect(memory.lastPracticeTopic).toBe("Photosynthesis");
    expect(memory.lastPracticeSubject).toBe("Biology");
    expect(memory.lastPracticeSyllabusId).toBe("cambridge-9700");
    expect(memory.averageExamScore).toBe(82);
    expect(memory.lastTopic).toBe("Cell structure");
    expect(memory.feedback).toBe("More worked examples, please.");
    expect(hydrateLocalCortexMemory).toHaveBeenCalledWith("learner-1", expect.objectContaining({ weakTopics: ["Photosynthesis"] }), expect.any(Number));
  });


  it("treats a missing first-time learner row as an ordinary empty result", async () => {
    vi.stubGlobal("window", {});
    const builder = configureSupabase();
    builder.limit.mockResolvedValue({ data: [], error: null });
    getLocalCortexMemory.mockResolvedValue({
      level: 1, streak: 0, xp: 0, totalTasks: 0, completedTasks: 0,
      subjects: [], weakTopics: [], weakSubjects: [],
    });
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(getMemory("learner-without-memory-row")).resolves.toMatchObject({
      level: 1, streak: 0, weakTopics: [],
    });
    expect(builder.limit).toHaveBeenCalledWith(1);
    expect(errorLog).not.toHaveBeenCalled();
  });

  it("writes practice fields without overwriting formal exam averages", async () => {
    const builder = configureSupabase();

    await updateMemory("learner-1", {
      weakTopics: ["Photosynthesis"],
      weakSubjects: ["Physics"],
      lastPracticeScore: 75,
      lastPracticeTopic: "Photosynthesis",
      lastPracticeSubject: "Biology",
      lastPracticeSyllabusId: "cambridge-9700",
    });

    expect(builder.upsert).toHaveBeenCalledWith(
      {
        user_id: "learner-1",
        weak_topics: ["Photosynthesis"],
        weak_subjects: ["Physics"],
        last_practice_score: 75,
        last_practice_topic: "Photosynthesis",
        last_practice_subject: "Biology",
        last_practice_syllabus_id: "cambridge-9700",
      },
      { onConflict: "user_id" },
    );
  });
  it("restores the cached learner profile when the network is unavailable", async () => {
    const cached = { level: 4, streak: 6, xp: 120, totalTasks: 0, completedTasks: 8, subjects: ["Physics"], weakTopics: ["Waves"], weakSubjects: ["Physics"] };
    vi.stubGlobal("window", {});
    getLocalCortexMemory.mockResolvedValue(cached);
    createClient.mockImplementation(() => { throw new Error("offline"); });

    await expect(getMemory("learner-1")).resolves.toMatchObject({
      level: 4, streak: 6, weakTopics: ["Waves"], weakSubjects: ["Physics"],
    });
  });

  it("persists an offline memory update locally before a failed remote write", async () => {
    const cached = { level: 2, streak: 1, xp: 20, totalTasks: 0, completedTasks: 2, subjects: [], weakTopics: [], weakSubjects: [] };
    vi.stubGlobal("window", {});
    getLocalCortexMemory.mockResolvedValue(cached);
    createClient.mockImplementation(() => { throw new Error("offline"); });

    await expect(updateMemory("learner-1", { lastTopic: "Circular measure" })).resolves.toMatchObject({
      level: 2, streak: 1, lastTopic: "Circular measure",
    });
    expect(saveLocalCortexMemory).toHaveBeenCalledWith("learner-1", expect.objectContaining({
      lastTopic: "Circular measure",
    }));
  });

});
