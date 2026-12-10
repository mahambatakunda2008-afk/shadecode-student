import { beforeEach, describe, expect, it, vi } from "vitest";

const userInsert = vi.fn();
const adminInsert = vi.fn();
let currentUser: { id: string } | null = null;
let adminAvailable = true;

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { getClaims: async () => ({ data: currentUser ? { claims: { sub: currentUser.id } } : null, error: null }) },
    from: () => ({ upsert: userInsert }),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => (adminAvailable ? { from: () => ({ upsert: adminInsert }) } : null),
}));

import { POST } from "./route";

const post = (body: unknown) =>
  POST(new Request("http://localhost/api/traction/event", { method: "POST", body: JSON.stringify(body) }));
const valid = { name: "landing_viewed", clientEventId: "evt_1", path: "/", properties: { a: 1 } };

beforeEach(() => {
  userInsert.mockReset().mockResolvedValue({ error: null });
  adminInsert.mockReset().mockResolvedValue({ error: null });
  currentUser = null;
  adminAvailable = true;
});

describe("POST /api/traction/event", () => {
  it("records logged-out visitor events through the server-side client", async () => {
    const res = await post(valid);
    expect(res.status).toBe(200);
    expect(adminInsert).toHaveBeenCalledTimes(1);
    expect(adminInsert.mock.calls[0][0]).toMatchObject({ user_id: null, name: "landing_viewed" });
    expect(userInsert).not.toHaveBeenCalled();
  });
  it("writes signed-in events with the verified user id through the server client", async () => {
    currentUser = { id: "user-1" };
    const res = await post(valid);
    expect(res.status).toBe(200);
    expect(adminInsert.mock.calls[0][0]).toMatchObject({ user_id: "user-1" });
    expect(userInsert).not.toHaveBeenCalled();
  });
  it("fails closed when the server-side service key is unavailable", async () => {
    adminAvailable = false;
    const res = await post(valid);
    expect(res.status).toBe(503);
    expect(adminInsert).not.toHaveBeenCalled();
    expect(userInsert).not.toHaveBeenCalled();
  });
  it("drops oversized properties instead of storing them", async () => {
    await post({ ...valid, properties: { blob: "x".repeat(5000) } });
    expect(adminInsert.mock.calls[0][0].properties).toEqual({ properties_dropped: true });
  });
  it("rejects invalid event names and client ids", async () => {
    expect((await post({ ...valid, name: "bad name!" })).status).toBe(400);
    expect((await post({ ...valid, clientEventId: "bad id" })).status).toBe(400);
    expect(adminInsert).not.toHaveBeenCalled();
  });
  it("uses conflict-free idempotent upsert for duplicate client event ids", async () => {
    const res = await post(valid);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });
    expect(adminInsert).toHaveBeenCalledWith(
      expect.objectContaining({ client_event_id: "evt_1" }),
      { onConflict: "client_event_id", ignoreDuplicates: true },
    );
  });
});
