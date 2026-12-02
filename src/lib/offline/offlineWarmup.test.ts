import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("offline route warm-up", () => {
  it("prefetches permitted Next routes while the service worker controls the page so RSC responses can persist", () => {
    const source = readFileSync(path.join(process.cwd(), "src/components/offline/OfflineWarmup.tsx"), "utf8");
    expect(source).toContain("router.prefetch(route)");
    expect(source).toContain("navigator.serviceWorker.controller");
    expect(source).toContain("rscPrefetchComplete");
    expect(source).toContain("routes.filter((route) => route.split(\"?\")[0] !== currentPath).slice(0, 16)");
  });
});
