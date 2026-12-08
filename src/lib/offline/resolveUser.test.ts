import { describe, expect, it } from "vitest";
import { resolveUser } from "./resolveUser";

const session = (id: string, email = "a@b.c") => ({ auth: { getSession: async () => ({ data: { session: { user: { id, email } } } }) } });
const noSession = { auth: { getSession: async () => ({ data: { session: null } }) } };
const failing = { auth: { getSession: async () => ({ data: { session: null }, error: new Error("fetch failed") }) } };
const throwing = { auth: { getSession: async () => { throw new Error("boom"); } } };
const hanging = { auth: { getSession: () => new Promise<never>(() => undefined) } };

describe("resolveUser", () => {
  it("returns the stored session user when online", async () => {
    expect(await resolveUser(session("u1"), { online: true, remembered: "old" })).toEqual({ id: "u1", email: "a@b.c", source: "session" });
  });
  it("offline: uses the remembered learner and never touches the network", async () => {
    expect(await resolveUser(throwing, { online: false, remembered: "u9" })).toEqual({ id: "u9", email: null, source: "remembered" });
  });
  it("offline with nobody remembered returns null", async () => {
    expect(await resolveUser(noSession, { online: false, remembered: null })).toBeNull();
  });
  it("online with no session preserves the remembered local learner", async () => {
    expect(await resolveUser(noSession, { online: true, remembered: "u9" })).toEqual({ id: "u9", email: null, source: "remembered" });
  });
  it("online but the session lookup fails (weak network) falls back to the remembered learner", async () => {
    expect(await resolveUser(failing, { online: true, remembered: "u9" })).toMatchObject({ id: "u9", source: "remembered" });
    expect(await resolveUser(throwing, { online: true, remembered: "u9" })).toMatchObject({ id: "u9", source: "remembered" });
  });
  it("a hanging session lookup times out instead of freezing the screen", async () => {
    expect(await resolveUser(hanging, { online: true, remembered: "u9", timeoutMs: 20 })).toMatchObject({ id: "u9", source: "remembered" });
  });
});
