# Native ASCII and vector scene engine

## Purpose

The Android lesson reader can render small, structured educational visuals without downloading raster images, opening a web view, or contacting a rendering service. The same scene has a compact ASCII fallback for low-end devices, accessibility/debug output, and future text-only surfaces.

## Current implementation

- `NativeVectorScene.kt` defines a bounded scene model, strict authoring validator and parser. `docs/native-vector-scene.schema.json` publishes the same primitive, preset and size contract for future teacher-side authoring tools. `validateNativeVectorScene` returns actionable diagnostics for malformed JSON, unsupported primitives/palettes, duplicate IDs, invalid geometry and exceeded limits. The parser uses this same validation gate rather than silently dropping malformed authored elements.
- `NativeVectorPresets.kt` provides named, deterministic offline presets for forces, transverse waves, coordinate graphs, simple circuits, particle models, process flowcharts, animal-cell structure, plane-mirror reflection, a beaker, an AND logic gate, plant-cell structure, titration apparatus, an electrolytic cell, refraction, coherent point sources, constructive and destructive wave interference, a combined superposition scene, a three-process thermodynamic P-V cycle, series and parallel circuits, a convex-lens ray diagram, projectile motion, and a simple algorithm trace. It also includes explicit linear-function and quadratic/parabola graph presets with axes, reference grids and curve labels.
- Lesson blocks can use `"visual": {"preset": "transverse-wave"}` instead of repeating raw geometry. Unknown preset names are ignored safely, leaving lesson text intact.
- Supported primitives: line, arrow, polyline, circle, rectangle and text.
- Scene dimensions are bounded to 1..4096 units; a scene is limited to 128 elements, 64 points per element, 64-character IDs, 120-character labels, and a 500-character description.
- Coordinates must be finite and inside the declared scene bounds. Lines, arrows and rectangles require exactly two points; circles and text require exactly one; polylines require 2..64.
- Palette values are tokens, not arbitrary colors or executable styling.
- Animation duration is bounded to 60 seconds.
- `NativeVectorSceneView.kt` renders primitives using Jetpack Compose Canvas and reveals elements progressively. Its accessibility description includes the scene summary and distinct authored labels, so screen-reader users receive more than a generic 'diagram' announcement.
- `nativeVectorAnimationProgress` provides deterministic timing and a reduced-motion final-frame path.
- `renderNativeVectorAscii` creates a bounded 12..80 column, 6..32 row text rendering. It preserves arrow direction (`>`, `<`, `^`, `v`) and scales circle radii independently on each axis. The lesson reader exposes it through a learner-controlled **Text diagram / Show visual** switch, so the fallback is available in the actual lesson flow rather than only as an internal helper.
- Existing lesson blocks remain valid. A block may optionally include a `visual` object; malformed or absent visuals do not prevent the text lesson from loading.
- A conservative native compatibility bridge supplies visuals for three exact legacy curriculum statements verified in the live lesson library: the full vector-definition paragraph receives a vector-quantity scene; a simple-circuit example explicitly mentioning a battery and light bulb receives a simple-circuit scene; and the plant-cell paragraph naming chloroplasts, a large central vacuole and a cell wall receives a plant-cell scene; and the voltaic-cell paragraph naming two half-cells, a salt bridge and anode-to-cathode electron flow receives a magnesium-copper galvanic-cell scene; and the polarization paragraph naming transverse oscillations, a polarizing filter and linearly polarized light receives a schematic polarizer scene; and the Optics mechanism paragraph naming higher-to-lower refractive index, critical angle and optical-fibre use receives a total-internal-reflection ray scene; and the Optics structure paragraph explicitly describing a convex converging lens, parallel rays focusing, the undeflected optical-centre ray and the three principal rays receives a convex-lens scene; and the electrochemical-cell paragraph explicitly contrasting an externally powered electrolytic cell with a voltaic cell, including anode-positive and cathode-negative polarity, receives the electrolytic-cell scene; and the worked Snell's-law example with the air-to-crown-glass indices, 30-degree incidence and 19.2-degree refraction result receives the refraction scene. Matching is block-type and phrase constrained. Explicit authored visuals always take precedence; broad subject-name guessing is not used.

## Lesson block contract

A block may carry an optional `visual` object:

```json
{
  "type": "concept",
  "title": "A force vector",
  "content": "A force has magnitude and direction.",
  "visual": {
    "width": 100,
    "height": 60,
    "description": "A rightward force acting on an object",
    "durationMs": 900,
    "elements": [
      {
        "id": "force-arrow",
        "type": "arrow",
        "points": [{"x": 10, "y": 30}, {"x": 90, "y": 30}],
        "label": "F",
        "palette": "accent"
      },
      {
        "id": "object",
        "type": "circle",
        "points": [{"x": 50, "y": 30}],
        "radius": 8,
        "palette": "primary"
      }
    ]
  }
}
```

The scene is descriptive educational content, never executable code. A renderer must not evaluate expressions, load remote scripts, or trust arbitrary colors, URLs, or HTML.

## Animation and device policy

- Animation is a one-shot progressive reveal, not a looping attention trap.
- The animation clock is deterministic and bounded.
- Reduced-motion mode resolves immediately to the final scene.
- Static content remains understandable without animation. Learners can switch to the ASCII text diagram, and Android accessibility services receive the scene summary plus its authored labels.
- The ASCII representation is deterministic and bounded; golden-grid tests lock down diagonal line rasterization and directional arrowheads. Non-square scenes scale circle radii independently across horizontal and vertical character-grid dimensions, with a regression test for the resulting ellipse raster.
- Future motion presets should be authored as named, declarative transitions, not arbitrary frame scripts.
- Avoid continuous frame work when the reader is not visible.
- Keep vector rendering local and avoid adding image or media network dependencies.

## Compatibility and current data

The total-internal-reflection / optical-fibre preset uses a symmetric, alternating ray path between the two core boundaries. Its geometry test checks that each segment joins the next at the correct boundary and that the horizontal and vertical offsets remain equal across each idealised reflection; this validates schematic reflection geometry, not a particular fibre's refractive indices or critical-angle value. The existing cloud lesson records inspected during implementation contain structured text blocks (including concepts, examples, formulas, maps, mechanisms, checkpoints and related types). The current records do not yet carry a `visual` field or media URLs. The optional contract is therefore additive and backward-compatible; it does not pretend existing lessons already contain vector scenes. Teacher-authored text and graph blocks can attach the same validated scene contract, and the native reader renders it in place with the block content.

Teacher authoring and generation must emit validated scene objects before learners see them. Invalid geometry rejects the complete visual with diagnostics instead of quietly producing a partial or misleading diagram. Existing prose remains the fallback when a visual is absent or invalid.

## Next work

1. Continue expanding and reviewing the preset library against curriculum diagrams, including more circuit configurations, chemistry apparatus, and graph families.
2. Expand teacher-side custom geometry editing and preview; the current teacher editor can attach presets or custom geometry to text and graph blocks, and the server validates optional vector scenes before save or review. Keep native validation as the final acceptance gate.
3. Add a persistent learner motion preference and review screen-reader announcements for animated scenes.
4. Add per-scene size accounting and optional pack inclusion.
5. Add screenshot tests and device profiling before enabling animation by default on constrained hardware.


### Diffraction preset

The `diffraction` preset shows incoming plane wavefronts passing through a narrow opening and spreading beyond a barrier. It is intentionally available for explicit authoring rather than auto-attached to the mixed reflection/refraction/diffraction concept block.


### Coherent wave sources

The `coherent-sources` preset is available for explicit teacher authoring. It shows two point sources emitting matched circular wavefronts, with labels for equal frequency and constant phase difference. It does not claim to plot nodal lines or a measured interference intensity map. The live waves lesson's superposition paragraph explains coherent sources, constructive interference and destructive interference together, so the preset is deliberately not auto-attached to that mixed paragraph.
