import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");

describe("Learn lesson offline cold-start recovery", () => {
  const page = read("src/app/(app)/learn/[lessonId]/page.tsx");

  it("uses the remembered learner only as a local cache owner while offline", () => {
    expect(page).toContain('import { getRememberedUserId } from "@/lib/local-first/identity";');
    expect(page).not.toMatch(/if \(navigator\.onLine\)\s*\{\s*router\.push\("\/login"\);\s*return;\s*\}/);
    expect(page).toMatch(/const rememberedUserId = getRememberedUserId\(\);/);
    expect(page).toMatch(/offlineStorage\.getLesson\(lessonId, rememberedUserId\)/);
    expect(page).toMatch(/applyPendingLocalProgress\(cachedLesson, rememberedUserId\)/);
  });

  it("does not treat remembered identity as a server access token", () => {
    expect(page).toContain("This lesson has not been saved on this device yet.");
    expect(page).toMatch(/if \(data\?\.session\) \{ setCurrentUser\(data\.session\.user\.id\); await loadLesson\(data\.session\.access_token, data\.session\.user\.id\); return; \}/);
  });
});
