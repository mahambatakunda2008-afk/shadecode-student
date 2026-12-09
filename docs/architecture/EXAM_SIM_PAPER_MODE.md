# Exam Simulation Paper Mode

**Status:** In progress. Original-PDF viewer, annotation layer, answer booklet, device-local PDF recovery, submission/marking bridge and first structured digital-paper renderer are committed; production/browser verification is pending.
**Owner surface:** Shadecode Student `/exam-sim`, extending the existing ExamWorkspace.
**Product boundary:** This is a first-class examination format, not a separate application and not a replacement for the existing question-by-question exam.

## Product contract

A learner must be able to sit a complete examination in a paper-like workspace. The original question paper remains visually faithful, while the learner writes answers and working directly on it or in a linked answer booklet. The same attempt, timer, recovery, submission, marking and Cortex evidence boundaries apply regardless of format.

Two paper representations are supported:

1. **Original paper:** render the supplied PDF page-for-page, preserving typography, diagrams, tables, question numbering and page layout. This is the fidelity-first path.
2. **Reconstructed paper:** render a structured, accessible digital paper when a trustworthy structured representation exists. It must preserve source page/question provenance and must never silently substitute an inaccurate AI reconstruction for the original.

The learner can switch between the paper and answer booklet without changing or duplicating the attempt.

## User-visible capabilities

### Paper surface
- Page navigation, zoom, fit-to-width and fit-to-page.
- Preserve the original PDF as the authoritative source; extracted text is an aid, not a replacement for visual content.
- Responsive two-pane desktop layout and a focused paper/answer switcher on narrow screens.
- Question navigation and answer status remain synchronized with the existing exam navigator.
- No destructive PDF editing. Learner marks are a separate overlay.

### Writing layer
- Pen/stylus/touch/mouse ink, with pressure support where the device/browser provides it.
- Typed text boxes placed on the paper.
- Highlight, underline, circle and freehand shapes.
- Eraser, undo/redo, selection, move and resize.
- Keyboard input remains available; handwriting is not mandatory.
- Question-linked working and a separate expandable answer booklet for long responses.
- Diagrams and graphs can be drawn without requiring OCR to understand them.

### Answer booklet
- Numbered answer areas follow the paper's question/subquestion structure when that structure is verified.
- Add continuation pages without losing question association.
- Typed and handwritten responses are both retained.
- For reconstructed/generated papers without source PDF pages, render a clean paper-like layout and the same answer tools.

### Examination behaviour
- Reuse the existing attempt ID, timer, flags, question navigator, review and submission controls.
- Autosave continuously and recover after refresh, tab closure, browser restart and offline use.
- Show a calm, truthful save state. Never claim cloud synchronization when only local persistence has succeeded.
- Submit exactly one immutable attempt snapshot; retries must be idempotent.
- Preserve the student's original work after submission and through marking failures.

## Architecture decisions

### Extend, do not fork
- Extend `ExamWorkspace` and its existing attempt lifecycle. Do not create a parallel exam engine.
- Keep the existing question-by-question mode available.
- Reuse the existing `StudyCanvas` interaction patterns where appropriate, but do not embed one independent canvas per question as the final paper-annotation architecture.
- Keep marking and trusted learning evidence on the existing server-owned routes. Client annotations are learner work, not proof of correctness or mastery.

### Separate immutable source from learner work
An attempt should reference an immutable paper source record containing:
- source ID and source type;
- original file reference or generated-paper snapshot;
- content hash;
- page count and page dimensions;
- board/qualification/subject/syllabus identity where verified;
- provenance and usage/rights metadata;
- extraction/reconstruction version and confidence, where applicable.

Learner work is a separate versioned document:
- attempt ID and owner ID;
- paper/source hash;
- per-page annotation operations or vector strokes;
- typed text objects and their page-relative coordinates;
- answer-booklet pages and question links;
- version, updated timestamp and sync state.

Coordinates must be page-relative, not viewport-relative, so zoom, resize and device changes do not move the learner's writing.

### Local-first persistence
- Use the repository's established local-first durable store and exam-attempt lifecycle; do not add a competing queue or treat localStorage as the durable source of truth.
- Persist annotation operations incrementally and idempotently. Avoid repeatedly serializing full-resolution page images on every pointer movement.
- Keep a lightweight local recovery snapshot for fast startup only.
- Sync with account ownership, revision/version checks and conflict-safe merges. A stale tab must not overwrite newer work.
- If cloud sync fails, preserve the local attempt and communicate only the actual state.
- Test quota exhaustion and interrupted writes; provide a recoverable export path before any destructive cleanup.

### Rendering and performance
- Reuse the installed PDF.js dependency and existing worker configuration. Verify worker loading in the actual Next.js client environment before release.
- Render visible pages on demand; virtualize long papers and release off-screen canvases.
- Keep the PDF page as a non-destructive base layer and annotation objects as a separate overlay.
- Target low-memory phones and unreliable connections: do not eagerly rasterize every page at device-pixel ratio 2.
- Cache only source documents the learner is authorized to access; never leak one learner's private annotations to another account.

### Cortex and marking boundary
- Preserve source question/page references when a learner's answer is mapped to a structured question.
- OCR or handwriting recognition may assist review, but must never silently rewrite the student's original ink or be treated as the authoritative answer.
- The learner can correct any transcription before it is sent for marking.
- Marking must receive the actual answer/working plus source context where supported. If an answer cannot be reliably mapped or interpreted, disclose the limitation and route it for manual review rather than inventing a score.
- Only trusted, server-verified, curriculum-bound marking may create independently demonstrated learning evidence. Local marking and unverified AI feedback remain explicitly provisional.

## Delivery milestones

1. **Foundation audit:** inspect existing PDF rendering/worker setup, StudyCanvas, exam attempt schema, local-first store, sync protocol, paper ingestion/provenance and E2E coverage. Record reuse points and gaps.
2. **Paper source model:** define immutable source metadata, page dimensions, hashes and provenance for uploaded/curated/generated papers. No AI reconstruction required.
3. **Original PDF viewer:** first implementation committed in `ExamPaperViewer.tsx` and integrated into the existing ExamWorkspace. It accepts a learner-selected PDF, renders one page at a time with PDF.js, page navigation and bounded zoom, and records the source SHA-256 plus page metadata on the attempt. **Not yet release-complete:** browser/worker verification and multi-page regression fixtures remain outstanding. PDF bytes now have a separate device-local IndexedDB sidecar keyed by account, attempt and SHA-256; cross-device PDF sync is intentionally not included.
4. **Annotation engine:** first implementation committed: page-relative pen, highlighter, eraser and undo are layered over the read-only PDF canvas. Vector strokes are stored in the existing local exam attempt and restored from the saved attempt. **Not yet release-complete:** stylus pressure calibration, typed text objects, accessibility, pointer edge cases and end-to-end reload recovery tests remain outstanding.
5. **Answer booklet:** first implementation committed: learners can add continuation pages, associate a page with an exam question, type longer responses and add handwritten working through the existing StudyCanvas. Booklet page text and canvas data are stored with the existing local exam attempt. **Not yet release-complete:** test multi-page persistence/recovery and ensure booklet content is included in marking/submission payloads with clear question mapping.


6. **Durable recovery:** first device-local PDF recovery implementation committed. The original PDF Blob is stored separately from attempt JSON and restored by account + attempt + content hash; annotations and booklet remain in the local-first attempt. The PDF binary is not included in ordinary sync bundles. **Still open:** browser refresh/restart/offline tests, storage quota/private mode, account-switch isolation and cross-device source recovery.
7. **Exam lifecycle integration:** first integration pass committed. Paper source metadata, annotations and answer-booklet pages remain on the same attempt; the offline submission queue and local result preserve the complete paper work; cloud and queued marking requests include question-linked typed booklet text. The attempt is marked submitted through the existing lifecycle. **Still open:** end-to-end tests for refresh/resume, submit/retry idempotency, and checking every result/review surface.
8. **Marking and Cortex:** first typed-booklet bridge committed. Only text on booklet pages explicitly linked to a structured question is added to that question's marking context, and the typed booklet snapshot is included in the idempotency hash. Handwritten ink and freehand diagrams remain preserved as student work but are not OCR-transcribed or graded by this route. Uploaded original PDFs do not yet become trusted structured questions automatically; provenance and canonical learning-event gates remain server-owned.
9. **Reconstructed digital paper:** first renderer committed. Exam Sim can now display the exact structured question objects already used by the active attempt as a paginated, paper-like digital paper, with question navigation synchronized to the existing navigator. The original PDF remains a separate view and authoritative source when uploaded. Each reconstructed page now has its own editable handwriting/diagram canvas; its vector snapshot and typed written-working text are saved in the page annotation record and restored from the attempt if the browser canvas cache is unavailable. This is deliberately not an OCR/AI reconstruction of uploaded PDFs, and the renderer does not claim the structured questions are an exact facsimile of a source paper. **Still open:** richer sub-question/diagram layout, syllabus/board-specific front matter, verified source metadata, and browser/accessibility testing. Deterministic pagination now has unit coverage for ordering, empty input, custom page sizes and invalid page sizes.
10. **Release verification:** first automated pagination tests committed. Still required: full TypeScript/lint/test CI, PDF.js worker/browser validation, desktop, touch mobile, stylus where available, offline/reload/reopen, account isolation, storage pressure, accessibility, long papers and real student acceptance.

## Current implementation notes

- The viewer stores the original PDF Blob in a dedicated device-local IndexedDB sidecar, separate from attempt JSON and normal sync bundles. It is keyed by authenticated user, attempt ID and SHA-256 fingerprint. Same-device restoration is implemented but still requires real-browser verification. If the Blob is missing, the learner must re-select the original PDF; cross-device PDF binary sync is not implemented.
- PDF worker URL resolution uses the installed `pdfjs-dist` legacy worker bundle. Verify it in the real Next.js browser build; a successful TypeScript check alone is not sufficient.
- Typed answer-booklet text is sent to marking only when the learner explicitly links the page to a structured question. Handwriting/ink remains intact in the attempt and is not represented as recognized text. The original PDF Blob is device-local; it is never embedded in the marking request or ordinary sync JSON.\n- The structured digital paper renders the current attempt question objects through the existing safe math/text renderer. Typed working entered on reconstructed-paper pages is propagated into `paperAnnotations` and the normal exam-attempt autosave path, rather than relying only on the canvas component's browser-local text cache. It does not extract or infer content from uploaded PDF files. Switching to Original PDF restores the separate PDF viewer; switching back to Digital paper returns to the structured attempt questions and their per-page writing canvases.

## Acceptance gates

Paper Mode is not complete until all are true:

- A real multi-page past paper renders with its original diagrams, tables and pagination intact.
- Ink remains aligned while zooming, resizing, changing pages and reopening the attempt.
- Typed answers, annotations and answer-booklet continuation pages survive refresh, browser restart and offline use.
- A second device can recover the latest synchronized attempt without overwriting newer work.
- The student can finish and submit using either format; the existing question-by-question journey still passes.
- Duplicate submission/retry does not create duplicate results or learning events.
- Marking limitations are explicit; uncertain OCR never silently changes student work.
- Existing exam and local-first tests pass, with new E2E coverage for PDF rendering, annotation recovery and submission.
- Production deployment and the real browser journey are verified before the capability is called shipped.

## Explicit non-goals for the first release

- No requirement that OCR perfectly understand every handwritten answer.
- No AI-generated replacement for the original paper when extraction is uncertain.
- No destructive modification of the source PDF.
- No separate attempt database, timer, marking engine or Cortex evidence pipeline.
- No claim that local-only marks are verified academic mastery.
