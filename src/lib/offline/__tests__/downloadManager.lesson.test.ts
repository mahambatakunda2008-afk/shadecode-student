import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getLesson: vi.fn(),
  getProgress: vi.fn(),
  saveLesson: vi.fn(),
  cacheLessonAssets: vi.fn(),
  syncAll: vi.fn(),
  offlineSyncFailed: vi.fn(),
}));

vi.mock("../storage", () => ({
  offlineStorage: {
    getLesson: mocks.getLesson,
    getProgress: mocks.getProgress,
    saveLesson: mocks.saveLesson,
  },
}));
vi.mock("../lessonAssets", () => ({ cacheLessonAssets: mocks.cacheLessonAssets, LESSON_ASSET_CACHE: "shadecode-lesson-assets-v1" }));
vi.mock("../sync", () => ({ offlineSync: { syncAll: mocks.syncAll } }));
vi.mock("@/lib/observability", () => ({ log: { offlineSyncFailed: mocks.offlineSyncFailed } }));

const lesson = {
  id: "lesson-1",
  title: "Waves",
  subject: "Physics",
  description: "A complete lesson",
  difficulty: "medium",
  progress: 10,
  completed: false,
  blocks: [{ type: "concept", content: "A sufficiently complete explanation of waves." }],
};

describe("downloadManager.downloadLesson", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getLesson.mockResolvedValue(null);
    mocks.getProgress.mockResolvedValue(null);
    mocks.saveLesson.mockResolvedValue(undefined);
    mocks.cacheLessonAssets.mockResolvedValue({ cached: [], missing: [] });
  });

  it("marks a complete, verified lesson pack offline-ready", async () => {
    const { downloadManager } = await import("../downloadManager");
    await downloadManager.downloadLesson("lesson-1", lesson, "learner-1");
    expect(mocks.saveLesson).toHaveBeenCalledWith(expect.objectContaining({
      id: "lesson-1",
      ownerUserId: "learner-1",
      offlineReady: true,
      offlineContentVersion: 1,
      missingAssetUrls: [],
    }));
  });

  it("does not save a lesson when a required media asset is missing", async () => {
    mocks.cacheLessonAssets.mockResolvedValue({ cached: [], missing: ["/images/waves.png"] });
    const { downloadManager } = await import("../downloadManager");
    await expect(downloadManager.downloadLesson("lesson-1", lesson, "learner-1"))
      .rejects.toThrow("1 required media asset(s) could not be saved");
    expect(mocks.saveLesson).not.toHaveBeenCalled();
  });

  it("preserves locally recorded progress and pending sync metadata when refreshing content", async () => {
    mocks.getLesson.mockResolvedValue({
      ...lesson,
      ownerUserId: "learner-1",
      progress: 25,
      completed: false,
      syncStatus: "retry-needed",
      syncRetryCount: 2,
      syncError: "temporary network failure",
    });
    mocks.getProgress.mockResolvedValue({
      lessonId: "lesson-1",
      userId: "learner-1",
      progress: 65,
      completed: false,
      lastUpdated: "2026-12-12T00:00:00.000Z",
    });
    const { downloadManager } = await import("../downloadManager");
    await downloadManager.downloadLesson("lesson-1", { ...lesson, progress: 10 }, "learner-1");
    expect(mocks.saveLesson).toHaveBeenCalledWith(expect.objectContaining({
      progress: 65,
      syncStatus: "retry-needed",
      syncRetryCount: 2,
      syncError: "temporary network failure",
    }));
  });

  it("does not trust an offline-ready marker when a cached lesson asset was evicted", async () => {
    mocks.getLesson.mockResolvedValue({
      ...lesson, ownerUserId: "learner-1", offlineReady: true, offlineContentVersion: 1,
      assetUrls: ["/images/waves.png"], missingAssetUrls: [],
    });
    const match = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("caches", { open: vi.fn().mockResolvedValue({ match }) });
    try {
      const { downloadManager } = await import("../downloadManager");
      await expect(downloadManager.isLessonDownloaded("lesson-1", "learner-1")).resolves.toBe(false);
      expect(match).toHaveBeenCalledWith("/images/waves.png");
    } finally { vi.unstubAllGlobals(); }
  });

  it("accepts an offline-ready lesson when all recorded assets still exist", async () => {
    mocks.getLesson.mockResolvedValue({
      ...lesson, ownerUserId: "learner-1", offlineReady: true, offlineContentVersion: 1,
      assetUrls: ["/images/waves.png"], missingAssetUrls: [],
    });
    vi.stubGlobal("caches", { open: vi.fn().mockResolvedValue({ match: vi.fn().mockResolvedValue(new Response("image")) }) });
    try {
      const { downloadManager } = await import("../downloadManager");
      await expect(downloadManager.isLessonDownloaded("lesson-1", "learner-1")).resolves.toBe(true);
    } finally { vi.unstubAllGlobals(); }
  });

  it("rejects incomplete lesson content rather than marking it ready", async () => {
    const { downloadManager } = await import("../downloadManager");
    await expect(downloadManager.downloadLesson("lesson-1", { ...lesson, blocks: [] }, "learner-1"))
      .rejects.toThrow("lesson is incomplete");
    expect(mocks.saveLesson).not.toHaveBeenCalled();
    expect(mocks.cacheLessonAssets).not.toHaveBeenCalled();
  });
});
