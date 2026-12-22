import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("Discovery progress write barrier", () => {
  it("serializes the online progress upsert with account erasure", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/components/discovery/DiscoveryActivity.tsx"),
      "utf8",
    );
    const barrier = source.indexOf("await withAccountDataWriteLock(learnerId, async () =>");
    const upsert = source.indexOf('supabase.from("primary_activity_progress").upsert');
    const successGate = source.indexOf("if (saved) return;", upsert);
    expect(barrier).toBeGreaterThanOrEqual(0);
    expect(upsert).toBeGreaterThan(barrier);
    expect(successGate).toBeGreaterThan(upsert);
    expect(source).toContain("A pending account erasure must win over a progress write.");
  });
});
