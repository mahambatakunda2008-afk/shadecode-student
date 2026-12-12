import { describe, expect, it, vi } from "vitest";
import { provisionLearnerLessons } from "../lessonProvisioner";

const lesson = (id: string) => ({
  id, title: `Lesson ${id}`, subject: "Mathematics",
  blocks: [{ type: "concept", content: "A sufficiently complete lesson section." }],
});

function setup(payload: unknown) {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(payload), {
    status: 200, headers: { "Content-Type": "application/json" },
  }));
  const isReady = vi.fn(async (id: string) => id === "saved");
  const download = vi.fn(async () => undefined);
  return { fetcher, isReady, download };
}

describe("automatic lesson provisioning", () => {
  it("loads the learner's complete Learn catalogue without visiting lesson routes", async () => {
    const mocks = setup({ lessons: [lesson("one"), lesson("two")] });
    const result = await provisionLearnerLessons({
      userId: "learner-1", accessToken: "token",
      fetcher: mocks.fetcher, isReady: mocks.isReady, download: mocks.download,
    });
    expect(mocks.fetcher).toHaveBeenCalledWith("/api/learn?subjectId=all", expect.objectContaining({
      headers: expect.objectContaining({ Authorization: "Bearer token" }),
    }));
    expect(mocks.download).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ total: 2, ready: 2, downloaded: 2, failed: 0 });
  });

  it("recognises already verified packs and does not redownload them", async () => {
    const mocks = setup({ lessons: [lesson("saved"), lesson("new")] });
    const result = await provisionLearnerLessons({
      userId: "learner-1", accessToken: "token",
      fetcher: mocks.fetcher, isReady: mocks.isReady, download: mocks.download,
    });
    expect(mocks.download).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ ready: 2, alreadyReady: 1, downloaded: 1 });
  });

  it("does not count empty generation checkpoints as published lessons", async () => {
    const mocks = setup({ lessons: [lesson("ready"), { ...lesson("draft"), blocks: [] }] });
    const result = await provisionLearnerLessons({
      userId: "learner-1", accessToken: "token",
      fetcher: mocks.fetcher, isReady: mocks.isReady, download: mocks.download,
    });
    expect(result).toMatchObject({ total: 1, ready: 1, incomplete: 1 });
  });

  it("keeps failures visible instead of claiming complete offline coverage", async () => {
    const mocks = setup({ lessons: [lesson("one"), lesson("two")] });
    mocks.download.mockRejectedValueOnce(new Error("asset missing"));
    const result = await provisionLearnerLessons({
      userId: "learner-1", accessToken: "token",
      fetcher: mocks.fetcher, isReady: async () => false, download: mocks.download,
    });
    expect(result).toMatchObject({ total: 2, ready: 1, downloaded: 1, failed: 1 });
  });

  it("rejects an incomplete catalogue response", async () => {
    const mocks = setup({});
    await expect(provisionLearnerLessons({
      userId: "learner-1", accessToken: "token",
      fetcher: mocks.fetcher, isReady: mocks.isReady, download: mocks.download,
    })).rejects.toThrow("lesson catalogue response was incomplete");
  });
});
