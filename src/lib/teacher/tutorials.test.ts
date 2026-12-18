import { describe, expect, it } from "vitest";
import { parseDriveId, parseYouTubeId, validateTutorialBlocks } from "./tutorials";

const author = "123e4567-e89b-42d3-a456-426614174000";
const blockId = "123e4567-e89b-42d3-a456-426614174001";

describe("tutorial media link validation", () => {
  it("accepts supported YouTube URL forms and extracts only the video ID", () => {
    expect(parseYouTubeId("https://www.youtube.com/watch?v=abcdefghijk")).toBe("abcdefghijk");
    expect(parseYouTubeId("https://youtu.be/abcdefghijk?t=20")).toBe("abcdefghijk");
    expect(parseYouTubeId("https://youtube.com/shorts/abcdefghijk")).toBe("abcdefghijk");
  });

  it("rejects non-HTTPS, lookalike and malformed YouTube URLs", () => {
    expect(parseYouTubeId("http://youtube.com/watch?v=abcdefghijk")).toBeNull();
    expect(parseYouTubeId("https://youtube.com.evil.test/watch?v=abcdefghijk")).toBeNull();
    expect(parseYouTubeId("https://example.com/watch?v=abcdefghijk")).toBeNull();
    expect(parseYouTubeId("https://youtu.be/short")).toBeNull();
  });

  it("accepts Drive file and document links but rejects other hosts", () => {
    expect(parseDriveId("https://drive.google.com/file/d/abcdefghij123/view")).toBe("abcdefghij123");
    expect(parseDriveId("https://docs.google.com/document/d/abcdefghij123/edit")).toBe("abcdefghij123");
    expect(parseDriveId("https://drive.google.com.evil.test/file/d/abcdefghij123")).toBeNull();
  });
});

describe("tutorial block validation", () => {
  it("accepts ordered text and provider video blocks", () => {
    const result = validateTutorialBlocks([
      { id: blockId, type: "text", content: "Explain the concept." },
      { id: "123e4567-e89b-42d3-a456-426614174002", type: "video", provider: "youtube", providerId: "abcdefghijk" },
    ], author);
    expect(result.ok).toBe(true);
  });

  it("requires private uploader-scoped media paths and alt text", () => {
    expect(validateTutorialBlocks([
      { id: blockId, type: "image", storagePath: "someone-else/tutorial/file.png", alt: "A diagram" },
    ], author).ok).toBe(false);
    expect(validateTutorialBlocks([
      { id: blockId, type: "diagram", storagePath: `${author}/tutorial/file.png` },
    ], author).ok).toBe(false);
  });

  it("rejects arbitrary iframe-like or unknown block types", () => {
    expect(validateTutorialBlocks([
      { id: blockId, type: "iframe", content: "<iframe src='https://evil.test'></iframe>" },
    ], author).ok).toBe(false);
  });


  it("accepts preset and custom native scenes on text and graph blocks", () => {
    const preset = validateTutorialBlocks([
      { id: blockId, type: "graph", data: { points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }, visual: { preset: "quadratic-graph" } },
    ], author);
    expect(preset.ok).toBe(true);
    if (preset.ok) expect(preset.blocks[0].visual).toEqual({ preset: "quadratic-graph" });

    const custom = validateTutorialBlocks([
      {
        id: blockId,
        type: "graph",
        data: { points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] },
        visual: {
          width: 100, height: 60, description: "A force vector",
          elements: [{ id: "force", type: "arrow", points: [{ x: 10, y: 30 }, { x: 90, y: 30 }], label: "F", palette: "accent" }],
        },
      },
    ], author);
    expect(custom.ok).toBe(true);

    const unsafe = validateTutorialBlocks([
      { id: blockId, type: "graph", data: { points: [] }, visual: { preset: "load-remote-code" } },
    ], author);
    expect(unsafe.ok).toBe(false);

    const textScene = validateTutorialBlocks([
      { id: blockId, type: "text", content: "A note", visual: { preset: "waves" } },
    ], author);
    expect(textScene.ok).toBe(true);
    if (textScene.ok) expect(textScene.blocks[0].visual).toEqual({ preset: "waves" });

    const wrongBlock = validateTutorialBlocks([
      { id: blockId, type: "image", storagePath: `${author}/tutorial/file.png`, alt: "A diagram", visual: { preset: "waves" } },
    ], author);
    expect(wrongBlock.ok).toBe(false);
  });

  it("rejects malformed video IDs and oversized text", () => {
    expect(validateTutorialBlocks([
      { id: blockId, type: "video", provider: "youtube", providerId: "bad-id" },
    ], author).ok).toBe(false);
    expect(validateTutorialBlocks([
      { id: blockId, type: "text", content: "x".repeat(20001) },
    ], author).ok).toBe(false);
  });
});
