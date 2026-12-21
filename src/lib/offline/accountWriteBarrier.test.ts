import { afterEach, describe, expect, it, vi } from "vitest";
import { isAccountErasurePending, runAccountSyncLocked, withAccountDataWriteLock } from "./accountWriteBarrier";

const values = new Map<string, string>();
const storage = {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => { values.set(key, value); },
  removeItem: (key: string) => { values.delete(key); },
};

afterEach(() => {
  values.clear();
  vi.unstubAllGlobals();
});

describe("account-owned local write barrier", () => {
  it("allows a normal owner write only when the durable marker is clear", async () => {
    vi.stubGlobal("localStorage", storage);
    const write = vi.fn(async () => "saved");
    await expect(withAccountDataWriteLock("user-a", write)).resolves.toBe("saved");
    expect(write).toHaveBeenCalledOnce();
  });

  it("rejects writes while the durable account erasure marker is pending", async () => {
    vi.stubGlobal("localStorage", storage);
    storage.setItem("shadecode:account-erasure-pending:user-a", "pending");
    const write = vi.fn(async () => "saved");
    await expect(withAccountDataWriteLock("user-a", write)).rejects.toThrow("Account erasure is pending");
    expect(write).not.toHaveBeenCalled();
  });

  it("fails closed when persistent erasure state cannot be read", async () => {
    vi.stubGlobal("localStorage", {
      getItem: () => { throw new Error("storage blocked"); },
    });
    await expect(withAccountDataWriteLock("user-a", async () => "saved")).rejects.toThrow("Could not verify account erasure state");
  });

  it("allows sync-owned nested writes without recursively acquiring the same lock", async () => {
    vi.stubGlobal("localStorage", storage);
    const write = vi.fn(async () => "saved");
    await expect(runAccountSyncLocked("user-a", () => withAccountDataWriteLock("user-a", write))).resolves.toBe("saved");
    expect(write).toHaveBeenCalledOnce();
  });

  it("does not bypass the durable marker for sync-owned writes", async () => {
    vi.stubGlobal("localStorage", storage);
    storage.setItem("shadecode:account-erasure-pending:user-a", "pending");
    const write = vi.fn(async () => "saved");
    await expect(runAccountSyncLocked("user-a", () => withAccountDataWriteLock("user-a", write))).resolves.toBeUndefined();
    expect(write).not.toHaveBeenCalled();
  });

  it("requires an exact owner ID", async () => {
    await expect(withAccountDataWriteLock("", async () => undefined)).rejects.toThrow("exact owner ID");
    expect(() => isAccountErasurePending("")).toThrow("exact owner ID");
  });
});
