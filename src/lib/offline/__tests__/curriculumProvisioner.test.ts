import { describe, expect, it, vi } from "vitest";
import { provisionVerifiedCurriculum } from "../curriculumProvisioner";

const row = {
  id: "knowledge-1", board_id: "cambridge", qualification_id: "igcse", level: "O Level",
  syllabus_id: "0478", syllabus_version: "2025-2027", subject_id: "computer-science",
  kind: "objective", title: "Algorithms", content: "Verified algorithmic thinking scope.",
  topic_key: "algorithms", objective_keys: ["1.1"], metadata: {}, provenance: {},
};

describe("verified curriculum offline provisioning", () => {
  it("stores exact verified curriculum records for the signed-in learner", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      knowledge: [row],
      page: { offset: 0, limit: 100, total: 1, hasMore: false },
    }), { status: 200 }));
    const save = vi.fn(async () => undefined);
    const result = await provisionVerifiedCurriculum({
      userId: "user-1", accessToken: "token", fetcher, save,
      getExistingIds: async () => new Set(),
    });
    expect(save).toHaveBeenCalledWith([expect.objectContaining({
      id: "knowledge-1", userId: "user-1", boardId: "cambridge", syllabusId: "0478",
    })], "user-1");
    expect(result).toEqual({ total: 1, downloaded: 1, alreadyPresent: 0, failed: 0 });
  });

  it("does not download curriculum records already present on the device", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      knowledge: [row],
      page: { offset: 0, limit: 100, total: 1, hasMore: false },
    }), { status: 200 }));
    const save = vi.fn(async () => undefined);
    const result = await provisionVerifiedCurriculum({
      userId: "user-1", accessToken: "token", fetcher, save,
      getExistingIds: async () => new Set(["knowledge-1"]),
    });
    expect(save).toHaveBeenCalledWith([], "user-1");
    expect(result).toEqual({ total: 1, downloaded: 0, alreadyPresent: 1, failed: 0 });
  });

  it("rejects incomplete catalogue pagination rather than reporting success", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        knowledge: [row],
        page: { offset: 0, limit: 100, total: 2, hasMore: true },
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        knowledge: [],
        page: { offset: 100, limit: 100, total: 2, hasMore: false },
      }), { status: 200 }));
    await expect(provisionVerifiedCurriculum({
      userId: "user-1", accessToken: "token", fetcher,
      save: async () => undefined, getExistingIds: async () => new Set(),
    })).rejects.toThrow(/not all verified curriculum pages/i);
  });
});
