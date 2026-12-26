import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_OFFLINE_PAPER_BYTES, deleteOfflinePaper, hashOfflinePaperBlob, offlinePaperKey, saveOfflinePaper, validateOfflinePaperBlob } from "./paperStorage";

describe("offline past-paper files", () => {
  it("scopes stored file keys to the learner account", () => {
    expect(offlinePaperKey("learner-a", "paper-1")).toBe("learner-a:paper-1");
    expect(offlinePaperKey("learner-b", "paper-1")).not.toBe(offlinePaperKey("learner-a", "paper-1"));
  });

  it("accepts a valid PDF header", async () => {
    await expect(validateOfflinePaperBlob(new Blob(["%PDF-1.7\nbody"], { type: "application/pdf" }))).resolves.toBeUndefined();
  });

  it("rejects non-PDF and incomplete content", async () => {
    await expect(validateOfflinePaperBlob(new Blob(["not a PDF"]))).rejects.toThrow("valid PDF");
    await expect(validateOfflinePaperBlob(new Blob(["%PD"]))).rejects.toThrow("empty or incomplete");
  });

  it("enforces the offline paper size ceiling", async () => {
    const oversized = new Blob(["%PDF-"]);
    Object.defineProperty(oversized, "size", { value: MAX_OFFLINE_PAPER_BYTES + 1 });
    await expect(validateOfflinePaperBlob(oversized)).rejects.toThrow("50 MB");
  });

  it("computes a stable SHA-256 integrity digest", async () => {
    const file = new Blob(["%PDF-1.7\ncontent"]);
    const first = await hashOfflinePaperBlob(file);
    const second = await hashOfflinePaperBlob(file);
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(first).toBe(second);
  });
});


describe("offline paper erasure barrier", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("rejects a new paper write before opening IndexedDB when erasure is pending", async () => {
    vi.stubGlobal("localStorage", { getItem: (key: string) => key === "shadecode:account-erasure-pending:learner-a" ? "pending" : null });
    vi.stubGlobal("indexedDB", undefined);
    await expect(saveOfflinePaper("learner-a", { id: "paper-1" } as never, new Blob(["%PDF-1.7"]))).rejects.toThrow("Account erasure is pending");
  });

  it("rejects paper deletion while the durable erasure marker is pending", async () => {
    vi.stubGlobal("localStorage", { getItem: (key: string) => key === "shadecode:account-erasure-pending:learner-a" ? "pending" : null });
    vi.stubGlobal("indexedDB", undefined);
    await expect(deleteOfflinePaper("learner-a", "paper-1")).rejects.toThrow("Account erasure is pending");
  });
});
