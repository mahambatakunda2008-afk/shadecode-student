import { describe, expect, it } from "vitest";
import { parseLesson } from "./route";

const validBlocks = () => [
  { type: "objective", title: "Goal", content: "By the end, explain the principle and apply it to a new situation." },
  { type: "concept", title: "Core idea", content: "The central principle connects the quantities and explains why the system behaves this way." },
  { type: "definition", title: "Key term", content: "A precise definition with enough context to distinguish the term from related ideas." },
  { type: "example", title: "Worked example", content: "Given the relevant values, choose a method, substitute carefully, and explain each step." },
  { type: "checkpoint", title: "Pause and think", content: "Question: What changes if the starting condition is doubled? Think through the relationship first." },
  { type: "practice", title: "Try it", content: "Apply the same principle to a different set of values and justify the method you selected." },
  { type: "summary", title: "Remember", content: "The key idea is to identify the relationship, apply it consistently, and check whether the result makes sense." },
  { type: "diagram", title: "Visual model", content: "wave-shape" },
];

function payload(blocks: unknown[]) {
  return JSON.stringify({ title: "Understanding the topic", blocks });
}

describe("parseLesson", () => {
  it("preserves every valid teaching block", () => {
    const parsed = parseLesson(payload(validBlocks()));
    expect(parsed?.blocks).toHaveLength(8);
    expect(parsed?.blocks.map(block => block.type)).toEqual(validBlocks().map(block => block.type));
  });

  it("rejects a malformed block instead of silently dropping it", () => {
    const blocks = validBlocks();
    blocks.splice(3, 0, { type: "example", title: "Broken", content: "Too short" });
    expect(parseLesson(payload(blocks))).toBeNull();
  });

  it("rejects unsupported block types", () => {
    const blocks = validBlocks();
    blocks[2] = { type: "motivational_quote", title: "Unsupported", content: "A sufficiently long sentence that should not be accepted as a teaching section." };
    expect(parseLesson(payload(blocks))).toBeNull();
  });

  it("rejects unsupported diagram keys", () => {
    const blocks = validBlocks();
    blocks[7] = { type: "diagram", title: "Unsupported", content: "invented-diagram" };
    expect(parseLesson(payload(blocks))).toBeNull();
  });

  it("rejects payloads outside the supported block-count range", () => {
    expect(parseLesson(payload(validBlocks().slice(0, 7)))).toBeNull();
    expect(parseLesson(payload([...validBlocks(), ...validBlocks(), ...validBlocks(), ...validBlocks(), ...validBlocks()]))).toBeNull();
  });
});
