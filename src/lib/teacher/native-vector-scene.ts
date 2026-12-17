export type NativeVectorPoint = { x: number; y: number };
export type NativeVectorElement = {
  id: string;
  type: "line" | "arrow" | "polyline" | "circle" | "rect" | "text";
  points: NativeVectorPoint[];
  label?: string;
  palette?: "primary" | "secondary" | "accent" | "muted";
  radius?: number;
};
export type NativeVectorScene = {
  preset?: string;
  width?: number;
  height?: number;
  description?: string;
  durationMs?: number;
  elements?: NativeVectorElement[];
};

export type NativeVectorValidation =
  | { ok: true; scene: NativeVectorScene }
  | { ok: false; error: string };

const PRESETS = new Set([
  "forces", "force-vector", "waves", "transverse-wave", "graphs", "coordinate-graph",
  "circuits", "simple-circuit", "particles", "particle-model", "flowchart", "process-flow",
  "cells", "animal-cell", "optics", "reflection", "chemistry", "beaker", "computing",
  "logic-gate", "plant-cell", "titration", "series-circuit", "parallel-circuit",
  "algorithm-trace", "convex-lens", "converging-lens", "projectile-motion", "linear-graph",
  "line-graph", "linear-function", "quadratic-graph", "parabola", "electrolysis",
  "electrolytic-cell", "refraction", "wave-interference", "constructive-interference",
  "destructive-interference", "wave-cancellation",
]);
const PALETTES = new Set(["primary", "secondary", "accent", "muted"]);
const TYPES = new Set(["line", "arrow", "polyline", "circle", "rect", "text"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/** Server-side acceptance gate matching the Android scene validator's safety limits. */
export function validateNativeVectorScene(value: unknown): NativeVectorValidation {
  if (!isRecord(value)) return { ok: false, error: "A vector scene must be a JSON object." };

  if (value.preset !== undefined) {
    if (typeof value.preset !== "string" || !PRESETS.has(value.preset)) {
      return { ok: false, error: "The vector scene names an unsupported preset." };
    }
    if (Object.keys(value).some((key) => key !== "preset")) {
      return { ok: false, error: "A named preset cannot be mixed with custom scene geometry." };
    }
    return { ok: true, scene: { preset: value.preset } };
  }

  const width = value.width;
  const height = value.height;
  if (!Number.isInteger(width) || (width as number) < 1 || (width as number) > 4096
    || !Number.isInteger(height) || (height as number) < 1 || (height as number) > 4096) {
    return { ok: false, error: "Scene width and height must be whole numbers from 1 to 4096." };
  }
  if (value.description !== undefined && (typeof value.description !== "string" || value.description.length > 500)) {
    return { ok: false, error: "Scene description must be text no longer than 500 characters." };
  }
  if (value.durationMs !== undefined && (!Number.isInteger(value.durationMs) || (value.durationMs as number) < 0 || (value.durationMs as number) > 60000)) {
    return { ok: false, error: "Animation duration must be a whole number from 0 to 60000 milliseconds." };
  }
  if (!Array.isArray(value.elements) || value.elements.length < 1 || value.elements.length > 128) {
    return { ok: false, error: "A custom scene must contain between 1 and 128 elements." };
  }

  const ids = new Set<string>();
  const elements: NativeVectorElement[] = [];
  for (const raw of value.elements) {
    if (!isRecord(raw)) return { ok: false, error: "A vector element is malformed." };
    if (typeof raw.id !== "string" || !raw.id.trim() || raw.id.length > 64 || ids.has(raw.id)) {
      return { ok: false, error: "Every vector element needs a unique ID of at most 64 characters." };
    }
    ids.add(raw.id);
    if (typeof raw.type !== "string" || !TYPES.has(raw.type)) {
      return { ok: false, error: `Element '${raw.id}' uses an unsupported primitive.` };
    }
    if (raw.label !== undefined && (typeof raw.label !== "string" || raw.label.length > 120)) {
      return { ok: false, error: `Element '${raw.id}' has an invalid label.` };
    }
    if (raw.palette !== undefined && (typeof raw.palette !== "string" || !PALETTES.has(raw.palette))) {
      return { ok: false, error: `Element '${raw.id}' uses an unsupported palette token.` };
    }
    if (!Array.isArray(raw.points)) return { ok: false, error: `Element '${raw.id}' needs a points array.` };
    const count = raw.points.length;
    const pointCountValid = raw.type === "circle" || raw.type === "text" ? count === 1
      : raw.type === "line" || raw.type === "arrow" || raw.type === "rect" ? count === 2
      : count >= 2 && count <= 64;
    if (!pointCountValid) return { ok: false, error: `Element '${raw.id}' has an invalid number of points.` };
    const points: NativeVectorPoint[] = [];
    for (const point of raw.points) {
      if (!isRecord(point) || typeof point.x !== "number" || !Number.isFinite(point.x)
        || typeof point.y !== "number" || !Number.isFinite(point.y)
        || point.x < 0 || point.x > (width as number) || point.y < 0 || point.y > (height as number)) {
        return { ok: false, error: `Element '${raw.id}' contains a point outside the scene bounds.` };
      }
      points.push({ x: point.x, y: point.y });
    }
    const element: NativeVectorElement = {
      id: raw.id,
      type: raw.type as NativeVectorElement["type"],
      points,
    };
    if (typeof raw.label === "string") element.label = raw.label;
    if (typeof raw.palette === "string") element.palette = raw.palette as NativeVectorElement["palette"];
    if (raw.type === "circle") {
      if (typeof raw.radius !== "number" || !Number.isFinite(raw.radius) || raw.radius < 1 || raw.radius > 128) {
        return { ok: false, error: `Circle '${raw.id}' radius must be from 1 to 128.` };
      }
      element.radius = raw.radius;
    }
    elements.push(element);
  }

  return {
    ok: true,
    scene: {
      width: width as number,
      height: height as number,
      elements,
      ...(typeof value.description === "string" ? { description: value.description } : {}),
      ...(typeof value.durationMs === "number" ? { durationMs: value.durationMs } : {}),
    },
  };
}
