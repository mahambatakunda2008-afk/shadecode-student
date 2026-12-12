import { describe, expect, it } from "vitest";
import { collectLessonAssetUrls } from "./lessonAssets";

describe("collectLessonAssetUrls", () => {
  it("collects unique same-origin and external media nested in lesson blocks", () => {
    expect(collectLessonAssetUrls({ blocks: [{ image: "/images/waves.png" }, { html: '<img src="/images/waves.png">' }, { diagram: "https://cdn.example.test/a.svg" }, { file: "/papers/topic.pdf" }] }, "https://app.test")).toEqual([
      "https://app.test/images/waves.png",
      "https://cdn.example.test/a.svg",
      "https://app.test/papers/topic.pdf",
    ]);
  });
  it("collects protocol-relative media but ignores private API and non-media URLs", () => {
    expect(collectLessonAssetUrls(["https://external.test/a.png", "/api/private/file.pdf", "/learn/lesson-1", "//evil.test/x.png"], "https://app.test")).toEqual([
      "https://external.test/a.png",
      "https://evil.test/x.png",
    ]);
  });
  it("does not silently truncate a large lesson asset list", () => {
    expect(collectLessonAssetUrls(Array.from({ length: 100 }, (_, i) => `/assets/${i}.webp`), "https://app.test")).toHaveLength(100);
  });
});
