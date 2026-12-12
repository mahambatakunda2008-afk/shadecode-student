import { describe, expect, it, vi } from "vitest";
import { provisionPublishedLessons } from "../publishedAssetProvisioner";

const lesson = {
  id: "11111111-1111-4111-8111-111111111111",
  asset_type: "lesson",
  asset_version: 2,
  title: "Algorithms and flowcharts",
  subject_id: "computer-science",
  topic_key: "algorithms",
  content: { blocks: [{ type: "concept", title: "Core idea", content: "An algorithm is a finite sequence of steps." }] },
  published_at: "2026-12-01T00:00:00.000Z",
  updated_at: "2026-12-02T00:00:00.000Z",
};

function response(assets: unknown[], offset = 0, total = assets.length, hasMore = false) {
  return new Response(JSON.stringify({
    assets,
    assetPage: { offset, limit: 100, total, hasMore },
  }), { status: 200, headers: { "Content-Type": "application/json" } });
}

describe("published curriculum lesson provisioning", () => {
  it("downloads approved lesson blocks into learner-owned offline lesson storage", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response([lesson]));
    const download = vi.fn(async () => undefined);
    const result = await provisionPublishedLessons({
      userId: "learner-1",
      accessToken: "token",
      fetcher,
      isReady: async () => false,
      download,
    });
    expect(download).toHaveBeenCalledWith(expect.objectContaining({
      id: lesson.id,
      ownerUserId: "learner-1",
      sourceType: "published-curriculum",
      sourceAssetVersion: 2,
      subject: "Computer Science",
      blocks: lesson.content.blocks,
    }), "learner-1");
    expect(result).toEqual({
      lessonIds: [lesson.id],
      lessonRoutes: [`/learn/${lesson.id}`],
      total: 1, eligible: 1, downloaded: 1, alreadyReady: 0, unsupported: 0, failed: 0,
    });
  });

  it("skips non-lesson asset types and rejects lesson content Learn cannot render", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response([
      { ...lesson, asset_type: "revision_sheet" },
      { ...lesson, id: "22222222-2222-4222-8222-222222222222", content: { markdown: "Not a Learn block list." } },
    ]));
    const download = vi.fn(async () => undefined);
    const result = await provisionPublishedLessons({
      userId: "learner-1", accessToken: "token", fetcher,
      isReady: async () => false, download,
    });
    expect(download).not.toHaveBeenCalled();
    expect(result).toMatchObject({ total: 2, eligible: 0, unsupported: 1, downloaded: 0 });
  });

  it("keeps current published versions already saved on the device", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response([lesson]));
    const isReady = vi.fn(async () => true);
    const download = vi.fn(async () => undefined);
    const result = await provisionPublishedLessons({
      userId: "learner-1", accessToken: "token", fetcher, isReady, download,
    });
    expect(isReady).toHaveBeenCalledWith(expect.objectContaining({ sourceAssetVersion: 2 }), "learner-1");
    expect(download).not.toHaveBeenCalled();
    expect(result.alreadyReady).toBe(1);
  });

  it("rejects an incomplete paginated catalogue", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response([lesson], 0, 2, false));
    await expect(provisionPublishedLessons({
      userId: "learner-1", accessToken: "token", fetcher,
      isReady: async () => false, download: async () => undefined,
    })).rejects.toThrow(/not all published lesson pages/i);
  });
});
