import { afterEach, describe, expect, it, vi } from "vitest";
import { enqueue, remove } from "./cortex-queue";

describe("Cortex Verify account erasure barrier", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("rejects new verification attempts before IndexedDB opens when erasure is pending", async () => {
    vi.stubGlobal("localStorage", { getItem: (key: string) => key === "shadecode:account-erasure-pending:account-a" ? "pending" : null });
    vi.stubGlobal("indexedDB", undefined);
    await expect(enqueue({ id: "attempt-1", userId: "account-a", mode: "check", createdAt: new Date().toISOString() })).rejects.toThrow("Account erasure is pending");
  });

  it("rejects attempt deletion while the durable erasure marker is pending", async () => {
    vi.stubGlobal("localStorage", { getItem: (key: string) => key === "shadecode:account-erasure-pending:account-a" ? "pending" : null });
    vi.stubGlobal("indexedDB", undefined);
    await expect(remove("account-a", "attempt-1")).rejects.toThrow("Account erasure is pending");
  });

  it("requires an exact account owner", async () => {
    await expect(enqueue({ id: "attempt-1", userId: "", mode: "check", createdAt: new Date().toISOString() })).rejects.toThrow("signed-in account");
    await expect(enqueue({ id: "attempt-1", userId: " account-a ", mode: "check", createdAt: new Date().toISOString() })).rejects.toThrow("exact account ID");
  });
});
