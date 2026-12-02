import { describe, expect, it } from "vitest";
import { resolveOfflineQueueOwner } from "./queueOwner";

describe("resolveOfflineQueueOwner", () => {
  it("uses the authenticated session identity when available", () => {
    expect(resolveOfflineQueueOwner("session-user", false, "remembered-user")).toBe("session-user");
    expect(resolveOfflineQueueOwner("session-user", true, "remembered-user")).toBe("session-user");
  });

  it("uses the remembered identity only to inspect local queues while offline", () => {
    expect(resolveOfflineQueueOwner(null, false, "remembered-user")).toBe("remembered-user");
  });

  it("never treats a remembered identity as an online authenticated identity", () => {
    expect(resolveOfflineQueueOwner(null, true, "remembered-user")).toBeNull();
  });

  it("returns null when no identity is available", () => {
    expect(resolveOfflineQueueOwner(null, false, null)).toBeNull();
    expect(resolveOfflineQueueOwner(null, true, null)).toBeNull();
  });
});
