import { beforeEach, describe, expect, it, vi } from "vitest";

const { createServerClient, createSupabaseServerClient } = vi.hoisted(() => ({
  createServerClient: vi.fn(),
  createSupabaseServerClient: vi.fn(),
}));

vi.mock("@/lib/supabaseClient", () => ({ createServerClient }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient }));

import { GET } from "./route";

function queryBuilder(result, limitCalls = []) {
  const builder = {
    select: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    upsert: vi.fn(() => builder),
    limit: vi.fn((value) => {
      limitCalls.push(value);
      return Promise.resolve(result);
    }),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return builder;
}

describe("GET /api/challenges/today", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("handles missing first-time challenge and memory rows without object-mode reads", async () => {
    const userId = "10000000-0000-4000-8000-000000000001";
    const dailyLimitCalls = [];
    const memoryLimitCalls = [];
    const dailyResults = [
      { data: [], error: null },
      { data: [], error: null },
      {
        data: [{
          id: "20000000-0000-4000-8000-000000000001",
          challenge: { title: "Strengthen Weakness", description: "Study Mathematics for 15 minutes." },
          completed: false,
        }],
        error: null,
      },
    ];
    const dailyBuilders = dailyResults.map((result) => queryBuilder(result, dailyLimitCalls));
    const memoryBuilder = queryBuilder({ data: [], error: null }, memoryLimitCalls);
    const subjectsBuilder = queryBuilder({ data: [{ name: "Mathematics", user_id: userId }], error: null });
    const tasksBuilder = queryBuilder({ data: [], error: null });
    const examsBuilder = queryBuilder({ data: [], error: null });
    const dailyQueue = [...dailyBuilders];

    const supabase = {
      from: vi.fn((table) => {
        if (table === "daily_challenges") return dailyQueue.shift();
        if (table === "cortex_memory") return memoryBuilder;
        if (table === "subjects") return subjectsBuilder;
        if (table === "tasks") return tasksBuilder;
        if (table === "exams") return examsBuilder;
        throw new Error("Unexpected table: " + table);
      }),
    };
    createServerClient.mockReturnValue(supabase);
    createSupabaseServerClient.mockResolvedValue({
      auth: { getClaims: vi.fn().mockResolvedValue({ data: { claims: { sub: userId } }, error: null }) },
    });

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.challenge.title).toBe("Strengthen Weakness");
    expect(body.completed).toBe(false);
    expect(dailyLimitCalls).toEqual([1, 1, 1]);
    expect(memoryLimitCalls).toEqual([1]);
  });
});
