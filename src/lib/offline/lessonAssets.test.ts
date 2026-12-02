import { describe, expect, it } from "vitest";
import { collectLessonAssetUrls } from "./lessonAssets";

describe("collectLessonAssetUrls", () => {
  it("collects unique same-origin media nested in lesson blocks", () => {
    expect(collectLessonAssetUrls({ blocks: [{ image: "/images/waves.png" }, { html: '<img src="/images/waves.png">' }, { diagram: "https://cdn.example.test/a.svg" }, { file: "/papers/topic.pdf" }] }, "https://app.test")).toEqual([
      "https://app.test/images/waves.png",
      "https://app.test/papers/topic.pdf",
    ]);
  });
  it("ignores external, API, and non-media URLs", () => {
    expect(collectLessonAssetUrls(["https://external.test/a.png", "/api/private/file.pdf", "/learn/lesson-1", "//evil.test/x.png"], "https://app.test")).toEqual([]);
  });
  it("bounds recursion and the number of assets", () => {
    expect(collectLessonAssetUrls(Array.from({ length: 100 }, (_, i) => `/assets/${i}.webp`), "https://app.test")).toHaveLength(80);
  });
});
