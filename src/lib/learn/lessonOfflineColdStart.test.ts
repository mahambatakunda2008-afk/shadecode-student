import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");

describe("Learn lesson offline cold-start recovery", () => {
  const page = read("src/app/(app)/learn/[lessonId]/page.tsx");

  it("uses the device learner only as a local cache owner while offline", () => {
    expect(page).toContain('import { getLocalLearnerId } from "@/lib/local-first/identity";');
    expect(page).not.toMatch(/if \(navigator\.onLine\)\s*\{\s*router\.push\("\/login"\);\s*return;\s*\}/);
    expect(page).toMatch(/const rememberedUserId = getLocalLearnerId\(\);/);
    expect(page).toMatch(/offlineStorage\.getLesson\(lessonId, rememberedUserId\)/);
    expect(page).toMatch(/applyPendingLocalProgress\(cachedLesson, rememberedUserId\)/);
  });

  it("does not treat remembered identity as a server access token", () => {
    expect(page).toContain("This lesson has not been saved on this device yet.");
    expect(page).toMatch(/const rememberedUserId = getLocalLearnerId\(\);[\s\S]*?offlineStorage\.getLesson\(lessonId, rememberedUserId\)/);\n    expect(page).toMatch(/if \(cancelled \|\| !data\?\.session\) return;/);\n    expect(page).toMatch(/loadLesson\(session\.access_token, session\.user\.id\)/);
  });
});
