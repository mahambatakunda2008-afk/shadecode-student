import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  get: vi.fn(),
  upsert: vi.fn(),
  remove: vi.fn(),
  list: vi.fn(),
}));
const workspaceStore = vi.hoisted(() => ({
  get: vi.fn(),
  put: vi.fn(),
  list: vi.fn(),
  delete: vi.fn(),
}));
const workspaceIdentity = vi.hoisted(() => ({
  activeId: "workspace:learner-a",
  workspaces: [{ id: "workspace:learner-a" }] as Array<{ id: string }>,
}));

vi.mock("@/lib/local-first/store", () => ({
  localFirstStore: store,
}));
vi.mock("@/lib/local-first/workspaceStore", () => ({
  localWorkspaceStore: workspaceStore,
}));
vi.mock("@/lib/local-first/workspaceIdentity", () => ({
  getActiveWorkspaceId: () => workspaceIdentity.activeId,
  listLocalWorkspaces: () => workspaceIdentity.workspaces,
}));

import {
  clearQuizAttemptCheckpoint,
  getQuizAttemptCheckpoint,
  getQuizAttemptResults,
  sanitizeQuizQuestions,
  saveQuizAttemptCheckpoint,
  saveQuizAttemptResult,
} from "./quizAttemptCheckpoint";

const questions = [{
  id: 1,
  question: "What is acceleration?",
  options: ["A", "B", "C", "D"],
  correctIndex: 2,
  explanation: "Change in velocity per unit time.",
}];

describe("quiz attempt checkpoints", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    store.get.mockResolvedValue(null);
    store.upsert.mockResolvedValue(undefined);
    store.remove.mockResolvedValue(undefined);
    store.list.mockResolvedValue([]);
    workspaceStore.get.mockResolvedValue(null);
    workspaceStore.put.mockResolvedValue(undefined);
    workspaceStore.list.mockResolvedValue([]);
    workspaceStore.delete.mockResolvedValue(true);
    workspaceIdentity.activeId = "workspace:learner-a";
    workspaceIdentity.workspaces = [{ id: "workspace:learner-a" }];
  });

  it("preserves a downloaded answer key for local self-marked practice", () => {
    expect(sanitizeQuizQuestions(questions)).toEqual(questions);
  });

  it("mirrors checkpoints into the active workspace", async () => {
    await saveQuizAttemptCheckpoint("learner-a", {
      attemptId: "attempt-workspace",
      lessonId: "lesson-a",
      questions,
      answers: [],
      current: 0,
      selected: 1,
      confirmed: true,
      updatedAt: new Date(0).toISOString(),
    });
    expect(workspaceStore.put).toHaveBeenCalledWith(expect.objectContaining({
      id: "quiz-attempt-checkpoint:lesson-a",
      entity: "quiz-attempt-checkpoint",
      payload: expect.objectContaining({ attemptId: "attempt-workspace", lessonId: "lesson-a" }),
    }));
  });

  it("prefers the active workspace checkpoint over account-scoped legacy data", async () => {
    const checkpoint = {
      attemptId: "workspace-attempt",
      lessonId: "lesson-a",
      questions: sanitizeQuizQuestions(questions),
      answers: [],
      current: 0,
      selected: 2,
      confirmed: true,
      updatedAt: "2026-12-14T09:00:00.000Z",
    };
    workspaceStore.get.mockResolvedValue({ entity: "quiz-attempt-checkpoint", payload: checkpoint });
    store.get.mockResolvedValue({ userId: "learner-a", payload: { ...checkpoint, attemptId: "legacy-attempt" } });
    await expect(getQuizAttemptCheckpoint("learner-a", "lesson-a")).resolves.toEqual(checkpoint);
    expect(store.get).not.toHaveBeenCalled();
  });

  it("does not import account-scoped checkpoints into multiple workspaces", async () => {
    workspaceIdentity.workspaces = [{ id: "workspace:a" }, { id: "workspace:b" }];
    store.get.mockResolvedValue({
      userId: "learner-a",
      payload: {
        attemptId: "legacy-attempt",
        lessonId: "lesson-a",
        questions: sanitizeQuizQuestions(questions),
        answers: [],
        current: 0,
        selected: null,
        confirmed: false,
        updatedAt: new Date(0).toISOString(),
      },
    });
    await expect(getQuizAttemptCheckpoint("learner-a", "lesson-a")).resolves.toBeNull();
    expect(store.get).not.toHaveBeenCalled();
  });

  it("stores a checkpoint under a learner- and lesson-scoped identity", async () => {
    await saveQuizAttemptCheckpoint("learner-a", {
      attemptId: "attempt-a",
      lessonId: "lesson-a",
      questions,
      answers: [],
      current: 0,
      selected: 1,
      confirmed: true,
      offlinePractice: true,
      completedOffline: true,
      updatedAt: new Date(0).toISOString(),
    });

    expect(store.upsert).toHaveBeenCalledWith(expect.objectContaining({
      id: "quiz_attempt_checkpoint:learner-a:lesson-a",
      entity: "study_state",
      userId: "learner-a",
      payload: expect.objectContaining({
        attemptId: "attempt-a",
        questions,
        offlinePractice: true,
        completedOffline: true,
      }),
    }));
  });

  it("restores a completed offline attempt without losing its final selection", async () => {
    const checkpoint = {
      attemptId: "offline-attempt",
      lessonId: "lesson-a",
      questions: sanitizeQuizQuestions(questions),
      answers: [],
      current: 0,
      selected: 2,
      confirmed: true,
      offlinePractice: true,
      completedOffline: true,
      updatedAt: new Date(0).toISOString(),
    };
    store.get.mockResolvedValue({
      userId: "learner-a",
      payload: checkpoint,
      deletedAt: undefined,
    });

    await expect(getQuizAttemptCheckpoint("learner-a", "lesson-a")).resolves.toEqual(checkpoint);
  });

  it("restores the newer browser fallback when IndexedDB contains an older checkpoint", async () => {
    const older = {
      attemptId: "attempt-a",
      lessonId: "lesson-a",
      questions: sanitizeQuizQuestions(questions),
      answers: [],
      current: 0,
      selected: 0,
      confirmed: false,
      updatedAt: "2026-12-09T08:00:00.000Z",
    };
    const newer = {
      ...older,
      selected: 2,
      confirmed: true,
      updatedAt: "2026-12-09T08:05:00.000Z",
    };
    store.get.mockResolvedValue({
      userId: "learner-a",
      payload: older,
      deletedAt: undefined,
    });
    const localStorage = {
      getItem: vi.fn().mockReturnValue(JSON.stringify(newer)),
      removeItem: vi.fn(),
    };
    vi.stubGlobal("window", { localStorage });

    await expect(getQuizAttemptCheckpoint("learner-a", "lesson-a")).resolves.toEqual(newer);
  });

  it("rejects invalid answer selections before writing", async () => {
    await expect(saveQuizAttemptCheckpoint("learner-a", {
      attemptId: "attempt-a",
      lessonId: "lesson-a",
      questions,
      answers: [9],
      current: 0,
      selected: null,
      confirmed: false,
      updatedAt: new Date(0).toISOString(),
    })).rejects.toThrow("invalid answers");
    expect(store.upsert).not.toHaveBeenCalled();
  });

  it("mirrors completed results into the active workspace", async () => {
    await saveQuizAttemptResult("learner-a", {
      attemptId: "workspace-result",
      lessonId: "lesson-a",
      questions,
      answers: [2],
      correct: 1,
      total: 1,
      percentage: 100,
      offlinePractice: true,
      completedAt: "2026-12-14T09:00:00.000Z",
    });
    expect(workspaceStore.put).toHaveBeenCalledWith(expect.objectContaining({
      id: "quiz-attempt-result:workspace-result",
      entity: "quiz-attempt-result",
      payload: expect.objectContaining({ attemptId: "workspace-result", answers: [2] }),
    }));
  });

  it("uses only active-workspace results when multiple workspaces exist", async () => {
    workspaceIdentity.workspaces = [{ id: "workspace:a" }, { id: "workspace:b" }];
    workspaceStore.list.mockResolvedValue([{
      id: "quiz-attempt-result:workspace-a-result",
      entity: "quiz-attempt-result",
      payload: {
        attemptId: "workspace-a-result", lessonId: "lesson-a", questions, answers: [2],
        correct: 1, total: 1, percentage: 100, offlinePractice: true,
        completedAt: "2026-12-14T09:00:00.000Z",
      },
    }]);
    store.list.mockResolvedValue([{
      id: "quiz_attempt_result:learner-a:legacy-result",
      userId: "learner-a",
      payload: {
        attemptId: "legacy-result", lessonId: "lesson-a", questions, answers: [0],
        correct: 0, total: 1, percentage: 0, offlinePractice: false,
        completedAt: "2026-12-14T08:00:00.000Z",
      },
    }]);
    const results = await getQuizAttemptResults("learner-a", "lesson-a");
    expect(results.map(result => result.attemptId)).toEqual(["workspace-a-result"]);
    expect(store.list).not.toHaveBeenCalled();
  });

  it("archives a completed quiz result separately from the active checkpoint", async () => {
    await saveQuizAttemptResult("learner-a", {
      attemptId: "attempt-result-a",
      lessonId: "lesson-a",
      questions,
      answers: [2],
      correct: 1,
      total: 1,
      percentage: 100,
      offlinePractice: true,
      completedAt: new Date(0).toISOString(),
    });

    expect(store.upsert).toHaveBeenCalledWith(expect.objectContaining({
      id: "quiz_attempt_result:learner-a:attempt-result-a",
      entity: "study_state",
      userId: "learner-a",
      payload: expect.objectContaining({
        attemptId: "attempt-result-a",
        answers: [2],
        percentage: 100,
        offlinePractice: true,
      }),
    }));
  });

  it("falls back to browser storage when the local-first result write fails", async () => {
    store.upsert.mockRejectedValue(new Error("IndexedDB unavailable"));
    const localStorage = { setItem: vi.fn(), getItem: vi.fn(), removeItem: vi.fn() };
    vi.stubGlobal("window", { localStorage });

    await expect(saveQuizAttemptResult("learner-a", {
      attemptId: "attempt-result-fallback",
      lessonId: "lesson-a",
      questions,
      answers: [2],
      correct: 1,
      total: 1,
      percentage: 100,
      offlinePractice: true,
      completedAt: new Date(0).toISOString(),
    })).resolves.toBeUndefined();

    expect(localStorage.setItem).toHaveBeenCalledWith(
      "shadecode:learn:quiz-result:v1:learner-a:attempt-result-fallback",
      expect.stringContaining('"percentage":100'),
    );
  });

  it("lists completed attempts for only the requested learner and lesson", async () => {
    store.list.mockResolvedValue([
      {
        id: "quiz_attempt_result:learner-a:attempt-a",
        userId: "learner-a",
        payload: {
          attemptId: "attempt-a", lessonId: "lesson-a", questions, answers: [2],
          correct: 1, total: 1, percentage: 100, offlinePractice: true,
          completedAt: "2026-12-09T09:00:00.000Z",
        },
      },
      {
        id: "quiz_attempt_result:learner-a:attempt-b",
        userId: "learner-a",
        payload: {
          attemptId: "attempt-b", lessonId: "lesson-b", questions, answers: [0],
          correct: 0, total: 1, percentage: 0, offlinePractice: false,
          completedAt: "2026-12-09T09:01:00.000Z",
        },
      },
    ]);

    const results = await getQuizAttemptResults("learner-a", "lesson-a");
    expect(store.list).toHaveBeenCalledWith("study_state", "learner-a");
    expect(results.map((result) => result.attemptId)).toEqual(["attempt-a"]);
  });

  it("returns browser-archived attempts when IndexedDB listing fails", async () => {
    store.list.mockRejectedValue(new Error("IndexedDB unavailable"));
    const result = {
      attemptId: "attempt-browser",
      lessonId: "lesson-a",
      questions,
      answers: [2],
      correct: 1,
      total: 1,
      percentage: 100,
      offlinePractice: true,
      completedAt: "2026-12-09T09:00:00.000Z",
    };
    const localStorage = {
      length: 1,
      key: vi.fn().mockReturnValue("shadecode:learn:quiz-result:v1:learner-a:attempt-browser"),
      getItem: vi.fn().mockReturnValue(JSON.stringify(result)),
    };
    vi.stubGlobal("window", { localStorage });

    await expect(getQuizAttemptResults("learner-a", "lesson-a")).resolves.toEqual([result]);
  });

  it("rejects incomplete result archives", async () => {
    await expect(saveQuizAttemptResult("learner-a", {
      attemptId: "attempt-result-a",
      lessonId: "lesson-a",
      questions,
      answers: [],
      correct: 0,
      total: 1,
      percentage: 0,
      offlinePractice: true,
      completedAt: new Date(0).toISOString(),
    })).rejects.toThrow("incomplete or invalid");
    expect(store.upsert).not.toHaveBeenCalled();
  });

  it("never returns another learner's checkpoint", async () => {
    store.get.mockResolvedValue({
      userId: "learner-b",
      payload: {
        attemptId: "attempt-b",
        lessonId: "lesson-a",
        questions: sanitizeQuizQuestions(questions),
        answers: [],
        current: 0,
        selected: null,
        confirmed: false,
        updatedAt: new Date(0).toISOString(),
      },
    });

    await expect(getQuizAttemptCheckpoint("learner-a", "lesson-a")).resolves.toBeNull();
  });

  it("clears only the selected learner's lesson checkpoint", async () => {
    await clearQuizAttemptCheckpoint("learner-a", "lesson-a");
    expect(store.remove).toHaveBeenCalledWith({
      id: "quiz_attempt_checkpoint:learner-a:lesson-a",
      entity: "study_state",
      userId: "learner-a",
    });
    expect(workspaceStore.delete).toHaveBeenCalledWith("quiz-attempt-checkpoint:lesson-a");
  });
});
