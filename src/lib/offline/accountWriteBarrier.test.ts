import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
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


describe("owner-scoped writer coverage", () => {
  it("guards local-first writes, offline content, papers, and queue mutations", () => {
    const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
    const db = read("src/lib/local-first/db.ts");
    const storageSource = read("src/lib/offline/storage.ts");
    const papers = read("src/lib/offline/paperStorage.ts");
    const queue = read("src/lib/offline/mutationQueue.ts");
    expect(db).toContain("withAccountDataWriteLock(record.userId");
    expect(db).toContain("withAccountDataWriteLock(input.userId");
    expect(db).toContain("markOperationSynced(id: string, userId: string");
    expect(storageSource).toContain("withAccountDataWriteLock(lesson.ownerUserId");
    expect(storageSource).toContain("withAccountDataWriteLock(notes.userId");
    expect(storageSource).toContain("withAccountDataWriteLock(quiz.userId");
    expect(papers).toContain("withAccountDataWriteLock(userId");
    expect(queue).toContain("withAccountDataWriteLock(input.ownerId");
    expect(queue).toContain("withAccountDataWriteLock(ownerId");
  });
});
