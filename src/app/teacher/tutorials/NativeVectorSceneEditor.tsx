"use client";

import { useEffect, useMemo, useState } from "react";
import { validateNativeVectorScene, type NativeVectorElement, type NativeVectorScene } from "@/lib/teacher/native-vector-scene";

type Props = {
  value?: NativeVectorScene;
  disabled?: boolean;
  onChange: (scene: NativeVectorScene | undefined) => void;
};

const paletteClass: Record<NonNullable<NativeVectorElement["palette"]>, string> = {
  primary: "stroke-blue-600 fill-blue-600",
  secondary: "stroke-slate-500 fill-slate-500",
  accent: "stroke-violet-600 fill-violet-600",
  muted: "stroke-slate-300 fill-slate-300",
};

export function NativeVectorScenePreview({ scene }: { scene: NativeVectorScene }) {
  if (scene.preset) {
    return <div className="rounded-xl border border-[var(--card-border)] bg-[var(--surface)] p-4 text-sm">
      <p className="font-medium">Native preset selected</p>
      <p className="mt-1 text-[var(--muted-foreground)]">{scene.preset.replaceAll("-", " ")}</p>
      <p className="mt-2 text-xs text-[var(--muted-foreground)]">The Android app resolves this named scene from its bundled offline preset library.</p>
    </div>;
  }
  const width = scene.width ?? 100;
  const height = scene.height ?? 60;
  return <div className="overflow-hidden rounded-xl border border-[var(--card-border)] bg-[var(--surface)] p-2">
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={scene.description || "Custom educational vector diagram"} className="block max-h-64 w-full">
      <defs><marker id="native-scene-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" className="fill-current" /></marker></defs>
      {(scene.elements ?? []).map((element) => {
        const cls = paletteClass[element.palette ?? "primary"];
        const first = element.points[0];
        const second = element.points[1];
        if (element.type === "line" || element.type === "arrow") {
          return <g key={element.id}>
            <line x1={first.x} y1={first.y} x2={second.x} y2={second.y} className={cls} strokeWidth="1.5" markerEnd={element.type === "arrow" ? "url(#native-scene-arrow)" : undefined} />
            {element.label ? <text x={(first.x + second.x) / 2} y={(first.y + second.y) / 2 - 2} className="fill-current" fontSize="4" textAnchor="middle">{element.label}</text> : null}
          </g>;
        }
        if (element.type === "polyline") return <polyline key={element.id} points={element.points.map((point) => `${point.x},${point.y}`).join(" ")} fill="none" className={cls} strokeWidth="1.5" />;
        if (element.type === "circle") return <g key={element.id}>
          <circle cx={first.x} cy={first.y} r={element.radius ?? 4} fill="none" className={cls} strokeWidth="1.5" />
          {element.label ? <text x={first.x} y={first.y + (element.radius ?? 4) + 4} className="fill-current" fontSize="4" textAnchor="middle">{element.label}</text> : null}
        </g>;
        if (element.type === "rect") return <g key={element.id}>
          <rect x={Math.min(first.x, second.x)} y={Math.min(first.y, second.y)} width={Math.abs(second.x - first.x)} height={Math.abs(second.y - first.y)} fill="none" className={cls} strokeWidth="1.5" />
          {element.label ? <text x={(first.x + second.x) / 2} y={(first.y + second.y) / 2} className="fill-current" fontSize="4" textAnchor="middle">{element.label}</text> : null}
        </g>;
        return <text key={element.id} x={first.x} y={first.y} className={cls} fontSize="5">{element.label ?? ""}</text>;
      })}
    </svg>
    {scene.description ? <p className="px-2 pb-1 text-xs text-[var(--muted-foreground)]">{scene.description}</p> : null}
  </div>;
}

export function NativeVectorSceneEditor({ value, disabled = false, onChange }: Props) {
  const initial = value ? JSON.stringify(value, null, 2) : "";
  const [source, setSource] = useState(initial);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    setSource(value ? JSON.stringify(value, null, 2) : "");
    setTouched(false);
  }, [value]);

  const validation = useMemo(() => {
    if (!source.trim()) return { empty: true as const };
    try {
      const parsed: unknown = JSON.parse(source);
      const result = validateNativeVectorScene(parsed);
      return result.ok ? { empty: false as const, ok: true as const, scene: result.scene }
        : { empty: false as const, ok: false as const, error: result.error };
    } catch {
      return { empty: false as const, ok: false as const, error: "Enter valid JSON before applying this scene." };
    }
  }, [source]);

  function apply() {
    setTouched(true);
    if (validation.empty) { onChange(undefined); return; }
    if (!validation.ok) return;
    onChange(validation.scene);
  }

  return <section className="space-y-3 rounded-xl border border-[var(--card-border)] p-3">
    <div>
      <h4 className="text-sm font-semibold">Native vector scene</h4>
      <p className="mt-1 text-xs text-[var(--muted-foreground)]">Edit a preset or author custom geometry. Only bounded JSON primitives are accepted. No scripts, HTML or external assets.</p>
    </div>
    <textarea
      disabled={disabled}
      value={source}
      onChange={(event) => { setSource(event.target.value); setTouched(true); }}
      rows={9}
      spellCheck={false}
      aria-label="Native vector scene JSON"
      placeholder={'{\n  "preset": "linear-graph"\n}'}
      className="w-full rounded-lg border border-[var(--card-border)] bg-[var(--surface)] px-3 py-2 font-mono text-xs"
    />
    {validation.empty ? <p className="text-xs text-[var(--muted-foreground)]">No custom scene is attached.</p>
      : validation.ok ? <div className="space-y-2">
        <p className="text-xs font-medium text-green-700">Scene passes authoring validation.</p>
        <NativeVectorScenePreview scene={validation.scene} />
      </div>
      : <p role="alert" className="text-xs text-red-600">{validation.error}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={disabled || (!validation.empty && !validation.ok)} onClick={apply} className="rounded-lg bg-[var(--primary)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Apply scene</button>
      <button type="button" disabled={disabled || !value} onClick={() => { setSource(""); onChange(undefined); }} className="rounded-lg border border-[var(--card-border)] px-3 py-2 text-xs disabled:opacity-50">Remove scene</button>
      {touched && !validation.empty && validation.ok ? <span className="self-center text-xs text-[var(--muted-foreground)]">Preview only until applied.</span> : null}
    </div>
  </section>;
}
