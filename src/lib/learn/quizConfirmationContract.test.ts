import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

describe("lesson quiz durable answer confirmation", () => {
  it("waits for the IndexedDB checkpoint before showing an answer as saved", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/app/(app)/learn/[lessonId]/quiz/page.tsx"),
      "utf8",
    );
    const confirmStart = source.indexOf("async function confirm()");
    const confirmEnd = source.indexOf("\n  async function next()", confirmStart);
    const confirm = source.slice(confirmStart, confirmEnd);

    expect(confirmStart).toBeGreaterThanOrEqual(0);
    expect(confirm).toContain("const saved = await saveCheckpoint(answers, current, selected, true)");
    expect(confirm.indexOf("await saveCheckpoint")).toBeLessThan(confirm.indexOf("if (saved) setConfirmed(true)"));
    expect(confirm).toContain("if (saved) setConfirmed(true)");
    expect(confirm).toContain("checkpointSavingRef.current = true");
    expect(confirm).toContain("checkpointSavingRef.current = false");
    expect(source).toContain("if (confirmed || checkpointSavingRef.current");
    expect(source).toContain('checkpointSaving ? "Saving locally…" : "Confirm Answer"');
    expect(source).toContain("disabled={selected === null || checkpointSaving}");
  });
});
