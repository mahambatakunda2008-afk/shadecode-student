import { describe, expect, it, vi } from "vitest";
import type { OfflineLesson } from "./storage";
import { provisionPublishedLessons } from "./publishedAssetProvisioner";

const lessonAsset = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  asset_type: "lesson",
  asset_version: 3,
  title: `Lesson ${id}`,
  subject_id: "computer-science",
  topic_key: "1.1",
  content: { blocks: [{ type: "concept", content: "A reviewed lesson section." }] },
  published_at: "2026-12-01T00:00:00.000Z",
  updated_at: "2026-12-02T00:00:00.000Z",
  ...overrides,
});

const response = (assets: unknown[], offset: number, total: number, hasMore: boolean) =>
  new Response(JSON.stringify({ assets, assetPage: { offset, limit: 100, total, hasMore } }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });

describe("published curriculum offline provisioning", () => {
  it("downloads only renderable published lesson assets and ignores other asset types", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response([
      lessonAsset("lesson-1"),
      lessonAsset("quiz-1", { asset_type: "quiz" }),
      lessonAsset("unsupported", { content: { blocks: [] } }),
    ], 0, 3, false));
    const download = vi.fn<(lesson: OfflineLesson, userId: string) => Promise<void>>(async () => undefined);
    const result = await provisionPublishedLessons({
      userId: "learner-1",
      accessToken: "token",
      fetcher,
      isReady: async () => false,
      download,
    });

    expect(fetcher).toHaveBeenCalledWith("/api/curriculum/offline?offset=0&limit=100", expect.objectContaining({
      headers: expect.objectContaining({ Authorization: "Bearer token" }),
    }));
    expect(download).toHaveBeenCalledTimes(1);
    expect(download.mock.calls[0][0]).toMatchObject({
      id: "lesson-1",
      ownerUserId: "learner-1",
      subject: "Computer Science",
      sourceType: "published-curriculum",
      sourceAssetVersion: 3,
      sourceUpdatedAt: "2026-12-02T00:00:00.000Z",
      blocks: [{ type: "concept", content: "A reviewed lesson section." }],
    });
    expect(result).toMatchObject({
      total: 3,
      eligible: 1,
      downloaded: 1,
      alreadyReady: 0,
      unsupported: 1,
      failed: 0,
      lessonIds: ["lesson-1"],
      lessonRoutes: ["/learn/lesson-1"],
    });
  });

  it("paginates the complete published catalogue before reporting readiness", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response([lessonAsset("one")], 0, 2, true))
      .mockResolvedValueOnce(response([lessonAsset("two")], 100, 2, false));
    const download = vi.fn(async () => undefined);
    const result = await provisionPublishedLessons({
      userId: "learner-1",
      accessToken: "token",
      fetcher,
      isReady: async () => false,
      download,
    });

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[1][0]).toBe("/api/curriculum/offline?offset=100&limit=100");
    expect(download).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ total: 2, eligible: 2, downloaded: 2, failed: 0 });
  });

  it("keeps verified packs and failed downloads distinct", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response([
      lessonAsset("ready"),
      lessonAsset("retry"),
    ], 0, 2, false));
    const download = vi.fn<(lesson: OfflineLesson, userId: string) => Promise<void>>(async () => { throw new Error("asset unavailable"); });
    const result = await provisionPublishedLessons({
      userId: "learner-1",
      accessToken: "token",
      fetcher,
      isReady: async (lesson) => lesson.id === "ready",
      download,
    });

    expect(download).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ eligible: 2, alreadyReady: 1, downloaded: 0, failed: 1 });
  });

  it("rejects incomplete catalogue pages rather than silently accepting partial coverage", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      assets: [lessonAsset("one")],
      assetPage: { offset: 0, limit: 100, total: 2, hasMore: false },
    }), { status: 200 }));
    await expect(provisionPublishedLessons({
      userId: "learner-1",
      accessToken: "token",
      fetcher,
      isReady: async () => false,
      download: async () => undefined,
    })).rejects.toThrow("Not all published lesson pages were received");
  });
});
