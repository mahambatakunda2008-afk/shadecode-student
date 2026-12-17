import { describe, expect, it } from "vitest";
import { validateNativeVectorScene } from "./native-vector-scene";

const validScene = {
  width: 100,
  height: 60,
  description: "A force acting to the right",
  durationMs: 800,
  elements: [
    { id: "object", type: "circle", points: [{ x: 30, y: 30 }], radius: 8, palette: "primary" },
    { id: "force", type: "arrow", points: [{ x: 40, y: 30 }, { x: 90, y: 30 }], label: "F", palette: "accent" },
  ],
};

describe("native vector scene authoring validation", () => {
  it("accepts bounded custom geometry and returns a normalized scene", () => {
    const result = validateNativeVectorScene(validScene);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.scene.width).toBe(100);
      expect(result.scene.elements).toHaveLength(2);
      expect(result.scene.elements?.[1]?.label).toBe("F");
    }
  });

  it("accepts known offline presets but rejects unknown or mixed preset payloads", () => {
    expect(validateNativeVectorScene({ preset: "destructive-interference" }).ok).toBe(true);
    expect(validateNativeVectorScene({ preset: "remote-script" }).ok).toBe(false);
    expect(validateNativeVectorScene({ preset: "waves", width: 100 }).ok).toBe(false);
  });

  it("rejects dimensions, excessive elements and animation outside the native limits", () => {
    expect(validateNativeVectorScene({ ...validScene, width: 5000 }).ok).toBe(false);
    expect(validateNativeVectorScene({ ...validScene, durationMs: 60001 }).ok).toBe(false);
    expect(validateNativeVectorScene({ ...validScene, elements: Array(129).fill(validScene.elements[0]) }).ok).toBe(false);
  });

  it("rejects duplicate IDs, unsupported primitives and arbitrary palette values", () => {
    expect(validateNativeVectorScene({
      ...validScene,
      elements: [validScene.elements[0], { ...validScene.elements[0] }],
    }).ok).toBe(false);
    expect(validateNativeVectorScene({
      ...validScene,
      elements: [{ id: "bad", type: "script", points: [] }],
    }).ok).toBe(false);
    expect(validateNativeVectorScene({
      ...validScene,
      elements: [{ ...validScene.elements[0], palette: "#ff0000" }],
    }).ok).toBe(false);
  });

  it("rejects wrong primitive point counts, out-of-bounds coordinates and invalid circle radii", () => {
    expect(validateNativeVectorScene({
      ...validScene,
      elements: [{ id: "line", type: "line", points: [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }] }],
    }).ok).toBe(false);
    expect(validateNativeVectorScene({
      ...validScene,
      elements: [{ id: "outside", type: "text", points: [{ x: 101, y: 2 }] }],
    }).ok).toBe(false);
    expect(validateNativeVectorScene({
      ...validScene,
      elements: [{ id: "circle", type: "circle", points: [{ x: 20, y: 20 }], radius: 0 }],
    }).ok).toBe(false);
  });
});
