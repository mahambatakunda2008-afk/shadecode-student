import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = () => readFileSync(path.join(process.cwd(), "src/lib/learner/baseline/localStore.ts"), "utf8");

describe("owner-scoped learner baseline local storage", () => {
  it("requires an exact owner for checkpoint writes and erasure", () => {
    const code = source();
    expect(code).toContain('throw new Error("Baseline local storage requires an authenticated owner ID")');
    expect(code).toContain("async clearOwner(ownerId: string)");
    expect(code).toContain("requireOwner(ownerId);");
  });

  it("protects baseline writes and acknowledgements with the shared account barrier", () => {
    const code = source();
    expect(code).toContain('import { withAccountDataWriteLock } from "@/lib/offline/accountWriteBarrier"');
    expect(code).toContain("withAccountDataWriteLock(input.ownerId");
    expect(code).toContain("withAccountDataWriteLock(ownerId");
  });

  it("clears attempts and pending responses by exact owner in one transaction", () => {
    const code = source();
    expect(code).toContain('db.transaction([ATTEMPTS, RESPONSES], "readwrite")');
    expect(code).toContain('attempts.index("ownerId").getAllKeys(ownerId)');
    expect(code).toContain('responses.index("ownerId").getAllKeys(ownerId)');
    expect(code).toContain("for (const key of attemptKeys) attempts.delete(key)");
    expect(code).toContain("for (const key of responseKeys) responses.delete(key)");
  });

  it("does not use an unscoped key or clear either store wholesale", () => {
    const code = source();
    expect(code).not.toContain("attempts.clear()");
    expect(code).not.toContain("responses.clear()");
  });
});
