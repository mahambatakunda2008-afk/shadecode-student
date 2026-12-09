import { createHash } from "node:crypto";

export type PaperPage = {
  pageNumber: number;
  text: string;
  textHash: string;
  visual: {
    width: number;
    height: number;
    imageCount: number;
    vectorGraphicCount: number;
    hasVisualContent: boolean;
  };
};

export type PaperQuestion = {
  questionNumber: string;
  sourcePageStart: number;
  sourcePageEnd: number;
  questionText: string;
  extractionMethod: string;
  extractionConfidence: number;
  marks: number | null;
};

export type PaperQuestionCorrection = {
  questionNumber: string;
  correctedText: string;
};

function hashText(text: string) {
  return createHash("sha256").update(text.trim()).digest("hex");
}

export function reconstructPdfPageText(items: Array<Record<string, unknown>>) {
  const positioned = items.flatMap((item, index) => {
    const text = typeof item.str === "string" ? item.str : "";
    const transform = Array.isArray(item.transform) ? item.transform : [];
    const x = typeof transform[4] === "number" ? transform[4] : Number.NaN;
    const y = typeof transform[5] === "number" ? transform[5] : Number.NaN;
    if (!text.trim() || !Number.isFinite(x) || !Number.isFinite(y)) return [];
    return [{ x, y, text, index, width: typeof item.width === "number" ? item.width : text.length * 3 }];
  });
  // PDF.js content-stream order is not guaranteed to match visual reading order.
  positioned.sort((a, b) => Math.abs(b.y - a.y) > 2.5 ? b.y - a.y : a.x - b.x || a.index - b.index);
  const rows: Array<{ y: number; items: typeof positioned }> = [];
  for (const item of positioned) {
    const row = rows.find(candidate => Math.abs(candidate.y - item.y) <= 2.5);
    if (row) row.items.push(item);
    else rows.push({ y: item.y, items: [item] });
  }
  return rows.sort((a, b) => b.y - a.y).map(row => {
    row.items.sort((a, b) => a.x - b.x || a.index - b.index);
    let line = "";
    let previousRight = Number.NaN;
    for (const item of row.items) {
      const chunk = item.text.trim();
      if (!chunk) continue;
      const gap = item.x - previousRight;
      if (line && Number.isFinite(gap) && gap > 1.5 && !/\s$/.test(line)) line += " ";
      line += chunk;
      previousRight = item.x + Math.max(0, item.width);
    }
    return line.trim();
  }).filter(Boolean).join("\n");
}

export async function installPdfJsCanvasPolyfills() {
  const canvas = await import("@napi-rs/canvas");
  const globals = globalThis as unknown as Record<string, unknown>;
  if (typeof globals.DOMMatrix === "undefined") globals.DOMMatrix = canvas.DOMMatrix;
  if (typeof globals.ImageData === "undefined") globals.ImageData = canvas.ImageData;
  if (typeof globals.Path2D === "undefined") globals.Path2D = canvas.Path2D;
  if (!globals.DOMMatrix || !globals.ImageData || !globals.Path2D) {
    throw new Error("PDF reading requires the server-side canvas geometry APIs.");
  }
}


export type PaperVisionPage = {
  mimeType: "image/jpeg";
  data: string;
  label: string;
};

/**
 * Render the selected PDF pages into actual page images for multimodal reading.
 * PDF text extraction alone cannot represent graphs, circuits, apparatus or diagrams.
 */
export async function renderPdfPagesForVision(file: File, pageNumbers: number[]): Promise<PaperVisionPage[]> {
  const uniquePages = [...new Set(pageNumbers.filter(page => Number.isInteger(page) && page > 0))];
  if (!uniquePages.length) return [];
  const data = new Uint8Array(await file.arrayBuffer());
  await installPdfJsCanvasPolyfills();
  const [pdfjs, canvasModule] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("@napi-rs/canvas"),
  ]);
  const loadingTask = pdfjs.getDocument({ data });
  const pdf = await loadingTask.promise;
  const rendered: PaperVisionPage[] = [];
  let renderedBytes = 0;
  const maxVisionBytes = 14 * 1024 * 1024;
  try {
    for (const pageNumber of uniquePages) {
      if (pageNumber > pdf.numPages) continue;
      const page = await pdf.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(1.35, 1500 / Math.max(baseViewport.width, baseViewport.height));
      const viewport = page.getViewport({ scale });
      const canvas = canvasModule.createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      const context = canvas.getContext("2d");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas: canvas as never, canvasContext: context as never, viewport }).promise;
      const image = canvas.toBuffer("image/jpeg", 76);
      renderedBytes += image.byteLength;
      if (renderedBytes > maxVisionBytes) {
        throw new Error("Rendered page images exceed the multimodal request size limit. Select a smaller page range.");
      }
      rendered.push({ mimeType: "image/jpeg", data: image.toString("base64"), label: `PDF page ${pageNumber}` });
      page.cleanup();
    }
  } finally {
    await loadingTask.destroy();
  }
  return rendered;
}

export async function extractPdfPages(file: File): Promise<PaperPage[]> {
  const data = new Uint8Array(await file.arrayBuffer());
  await installPdfJsCanvasPolyfills();
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = pdfjs.getDocument({ data });
  const pdf = await loadingTask.promise;
  const pages: PaperPage[] = [];
  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = reconstructPdfPageText(content.items as Array<Record<string, unknown>>);
      const viewport = page.getViewport({ scale: 1 });
      let imageCount = 0;
      let vectorGraphicCount = 0;
      try {
        const operatorList = await page.getOperatorList();
        const OPS = pdfjs.OPS as Record<string, number>;
        const imageOps = new Set([
          OPS.paintImageMaskXObject,
          OPS.paintImageMaskXObjectRepeat,
          OPS.paintSolidColorImageMask,
          OPS.paintImageXObject,
          OPS.paintInlineImageXObject,
        ].filter((value): value is number => typeof value === "number"));
        const vectorOps = new Set([
          OPS.constructPath,
          OPS.paintSolidColorImageMask,
        ].filter((value): value is number => typeof value === "number"));
        for (const op of operatorList.fnArray) {
          if (imageOps.has(op)) imageCount += 1;
          if (vectorOps.has(op)) vectorGraphicCount += 1;
        }
      } catch {
        // Keep text extraction usable if operator inspection is unavailable.
      }
      pages.push({
        pageNumber,
        text,
        textHash: hashText(text),
        visual: {
          width: Math.round(viewport.width),
          height: Math.round(viewport.height),
          imageCount,
          vectorGraphicCount,
          hasVisualContent: imageCount > 0 || vectorGraphicCount > 0,
        },
      });
    }
  } finally {
    await loadingTask.destroy();
  }
  return pages;
}

export function buildPaperSourceText(pages: PaperPage[]) {
  return pages
    .map((page) => {
      const visualInfo = page.visual;
      const visual = visualInfo?.hasVisualContent
        ? `[VISUAL CONTENT DETECTED: ${visualInfo.imageCount} embedded image operation(s), ${visualInfo.vectorGraphicCount} vector graphic operation(s), page ${visualInfo.width}×${visualInfo.height}pt. The extracted text does not fully represent this visual content. Do not invent what it contains.]`
        : visualInfo
          ? `[No embedded image/vector operations detected; page dimensions ${visualInfo.width}×${visualInfo.height}pt.]`
          : `[Visual inspection metadata unavailable. Do not infer diagrams, images, or layout that are not represented in extracted text.]`;
      return `=== SOURCE PAGE ${page.pageNumber} ===\n${visual}\n${page.text || "[No selectable text extracted. The page may contain an image, scan, or diagram.]"}`;
    })
    .join("\n\n");
}

export function normalizePageRange(start: number, end: number, pageCount: number) {
  const safeStart = Math.max(1, Math.min(pageCount, Math.trunc(start)));
  const safeEnd = Math.max(safeStart, Math.min(pageCount, Math.trunc(end)));
  return { start: safeStart, end: safeEnd };
}

export function selectPaperQuestions<T extends { questionNumber: string }>(questions: T[], requestedNumbers: string[]) {
  const requested = [...new Set(requestedNumbers.map(number => number.trim()).filter(Boolean))];
  if (!requested.length) return { selected: questions, requestedNumbers: [], missingNumbers: [] as string[] };
  const available = new Set(questions.map(question => question.questionNumber));
  const selected = questions.filter(question => requested.includes(question.questionNumber));
  const missingNumbers = requested.filter(number => !available.has(number));
  return { selected, requestedNumbers: requested, missingNumbers };
}

export function applyQuestionCorrections<T extends { questionNumber: string; questionText: string }>(
  questions: T[],
  corrections: PaperQuestionCorrection[],
) {
  const correctionMap = new Map(
    corrections
      .map(item => ({ questionNumber: item.questionNumber.trim(), correctedText: item.correctedText.trim() }))
      .filter(item => item.questionNumber && item.correctedText.length >= 3 && item.correctedText.length <= 6000)
      .map(item => [item.questionNumber, item.correctedText]),
  );
  const invalidNumbers = corrections
    .map(item => item.questionNumber.trim())
    .filter(Boolean)
    .filter(number => !questions.some(question => question.questionNumber === number));
  if (invalidNumbers.length) {
    return { questions, appliedNumbers: [] as string[], invalidNumbers: [...new Set(invalidNumbers)] };
  }
  const appliedNumbers: string[] = [];
  const corrected = questions.map(question => {
    const replacement = correctionMap.get(question.questionNumber);
    if (!replacement || replacement === question.questionText.trim()) return question;
    appliedNumbers.push(question.questionNumber);
    return { ...question, questionText: replacement };
  });
  return { questions: corrected, appliedNumbers, invalidNumbers: [] as string[] };
}

type NumberedQuestionStart = {
  pageNumber: number;
  lineIndex: number;
  number: string;
};

const TOP_LEVEL_QUESTION_RE = /^\s*(\d{1,2})[.)](?:\s+|$)/;
// Cambridge structured papers commonly begin a question with "1 (a)" rather
// than "1." or "1)". The first subpart is the reliable top-level boundary.
const CAMBRIDGE_QUESTION_RE = /^\s*(\d{1,2})\s+\(\s*a\s*\)\s*(.*)$/i;

function findTopLevelQuestionStarts(pages: Array<Pick<PaperPage, "pageNumber" | "text">>) {
  const starts: NumberedQuestionStart[] = [];
  let lastAcceptedNumber = 0;
  for (const page of pages) {
    const lines = page.text.split(/\r?\n/);
    lines.forEach((line, lineIndex) => {
      const explicit = line.match(TOP_LEVEL_QUESTION_RE);
      const cambridge = explicit ? null : line.match(CAMBRIDGE_QUESTION_RE);
      const match = explicit ?? cambridge;
      if (!match) return;
      const number = Number(match[1]);
      // Ignore page numbers, repeated running furniture and ambiguous jumps.
      if (number !== lastAcceptedNumber + 1 || number > 40) return;
      starts.push({ pageNumber: page.pageNumber, lineIndex, number: match[1] });
      lastAcceptedNumber = number;
    });
  }
  return starts;
}

export function extractTopLevelQuestionsFromPages(
  pages: Array<Pick<PaperPage, "pageNumber" | "text">>,
): PaperQuestion[] {
  const starts = findTopLevelQuestionStarts(pages);
  if (!starts.length) return [];

  const pageLines = new Map(pages.map((page) => [page.pageNumber, page.text.split(/\r?\n/)]));
  const questions: PaperQuestion[] = [];

  for (let index = 0; index < starts.length; index += 1) {
    const start = starts[index];
    const next = starts[index + 1];
    const collected: string[] = [];
    let sourcePageEnd = start.pageNumber;

    for (const page of pages) {
      if (page.pageNumber < start.pageNumber || (next && page.pageNumber > next.pageNumber)) continue;
      const lines = pageLines.get(page.pageNumber) ?? [];
      const from = page.pageNumber === start.pageNumber ? start.lineIndex : 0;
      let to = lines.length;
      if (next && page.pageNumber === next.pageNumber) to = next.lineIndex;
      if (page.pageNumber === start.pageNumber && next?.pageNumber === start.pageNumber) {
        to = next.lineIndex;
      }
      if (from < to) collected.push(...lines.slice(from, to));
      if (page.pageNumber >= start.pageNumber) sourcePageEnd = page.pageNumber;
    }

    const questionText = collected.join("\n").trim();
    if (!questionText) continue;

    const totalMarks = questionText.match(/\[\s*Total\s*:\s*(\d{1,3})\s*\]/i);
    const marksMatches = [...questionText.matchAll(/\[(\d{1,3})\]/g)];
    const marks = totalMarks ? Number(totalMarks[1]) : marksMatches.length ? Number(marksMatches[marksMatches.length - 1][1]) : null;

    questions.push({
      questionNumber: start.number,
      sourcePageStart: start.pageNumber,
      sourcePageEnd,
      // Keep every subpart. Removing "(a)", "(b)", etc. destroys the actual task.
      questionText,
      extractionMethod: "deterministic-top-level-numbering",
      extractionConfidence: 0.96,
      marks,
    });
  }

  return questions;
}
