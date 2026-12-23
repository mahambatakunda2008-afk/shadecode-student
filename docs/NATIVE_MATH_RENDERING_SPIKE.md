# Native Math Rendering Spike

**Status:** Candidate selected for a controlled integration spike. No renderer dependency or UI behavior has been changed yet.

## Problem observed

The web lesson experience renders mathematics with KaTeX, but the native Android and Windows lesson readers currently display each block's `formula` field with ordinary Compose `Text`. That means fractions, roots, scripts, matrices and display equations are not typeset consistently with the web experience.

Relevant native readers:
- `android/app/src/main/java/com/shadecode/student/NativeLessonReader.kt`
- `platform/desktopApp/src/main/kotlin/com/shadecode/student/desktop/DesktopLessonReader.kt`

## Candidate evaluation

### Primary candidate: Kotlin Multiplatform LaTeX renderer

Repository: [huarangmeng/latex](https://github.com/huarangmeng/latex)  
License: MIT  
Candidate release: `1.6.3`  
Artifacts: `io.github.huarangmeng:latex-renderer` and optional `io.github.huarangmeng:latex-fonts-katex`.

Why it is the strongest candidate found:
- Provides a native Compose renderer rather than embedding a browser or requiring network rendering.
- Documents Android and JVM Desktop support, covering the current Android and Windows client implementation.
- Provides fractions, roots, scripts, matrices, symbols, aligned equations, chemical formula support, and automatic line wrapping.
- Includes accessibility descriptions for screen readers.
- Bundled KaTeX fonts are recommended for reliable mathematical metrics.
- MIT license is suitable for evaluation and integration subject to retaining notices.

The documented basic API is a Compose `Latex(latex = ..., config = LatexConfig(...))` component. The library also documents `LatexAutoWrap` for long formulas and theme configuration.

### Version compatibility is a gate

The repository's current native build uses Kotlin `2.3.21` and Compose Multiplatform `1.10.1`. The candidate's `release-1.6.3` source declares Kotlin `2.3.10` and Compose Multiplatform `1.10.3`. The current upstream mainline has moved to Kotlin `2.4.21`, so the current latest release must not be selected blindly.

The candidate is close to the current toolchain, but the Compose version difference must be tested. Do not upgrade the whole app or add the dependency until a small branch-level compile and runtime spike proves compatibility. The library's own build also targets JVM 11 while the app toolchain is JDK 17, which is not inherently a blocker but must be included in validation.

### Orcex

Orcex was previously considered, but its repository could not be resolved through GitHub's public repository API during this investigation. It is not a verified dependency candidate and must not be integrated based only on a package-directory listing.

## Integration design

If the spike passes, create one shared native formula-rendering wrapper used by both lesson readers:
- Accept raw LaTeX from lesson block data without rewriting the stored content.
- Support inline and display math as separate presentation modes.
- Follow the active light/dark Material theme.
- Constrain wide equations with horizontal scrolling or the renderer's mathematically aware wrapping.
- Enable the renderer's accessibility description.
- Keep malformed/unsupported formula text readable through a visible fallback rather than rendering an empty area.
- Keep rendering fully local after installation. No formula rendering network request.
- Keep KaTeX font assets bundled and measure their APK/MSIX size impact before adoption.

The web client remains on KaTeX. The target is compatible visual output and equivalent core notation, not forcing the web client to use a native renderer.

## Required spike checks

1. Resolve both renderer and matching font artifacts from Maven Central using the exact pinned version.
2. Compile the Android app and Windows desktop app without silently upgrading unrelated dependencies.
3. Render representative O-Level/A-Level cases: inline variables, fractions, nested fractions, powers/subscripts, square and nth roots, simultaneous equations, matrices, trigonometric notation, summations, vectors and chemical equations.
4. Test malformed LaTeX, unknown commands, long formulas on narrow screens, dark mode, font loading failure, TalkBack and Windows screen-reader descriptions.
5. Verify rendering while offline after a clean install.
6. Record incremental APK/MSIX size and startup/render latency.
7. Compare visual output against the existing web KaTeX renderer and retain a plain-text fallback.

**No production feature-parity claim is made until these checks pass on both native clients.**
