"use client";

import {
  PAPER_INGESTION_LIMITS,
  PAPER_INGESTION_SCHEMA_VERSION,
  type PaperIngestionPayload,
  type PaperIngestionPage,
  type PaperIngestionVisionPage,
} from "./paperIngestionContract";
import { pagesRequiringVisualInspection } from "./paperLearningCore";

let workerConfigured = false;
function configureWorker(pdfjs: any) {
  if (workerConfigured) return;
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  workerConfigured = true;
}

function hasVisualReference(text: string) {
  return /\b(?:fig(?:ure)?\.?\s*\d|diagram|graph|circuit|schematic|apparatus|table\s+\d|chart|sketch|plot|illustrat(?:ed|ion)|shown\s+(?:below|above)|vector\s+diagram|nuclear\s+chart)\b/i.test(text);
}

function reconstructText(items: Array<Record<string, unknown>>) {
  const positioned = items.flatMap((item, index) => {
    const transform = Array.isArray(item.transform) ? item.transform : [];
    const x = Number(transform[4]);
    const y = Number(transform[5]);
    const value = typeof item.str === "string" ? item.str : "";
    if (!value.trim() || !Number.isFinite(x) || !Number.isFinite(y)) return [];
    return [{ x, y, value, index, width: typeof item.width === "number" ? item.width : value.length * 3 }];
  });
  positioned.sort((a, b) => b.y - a.y || a.x - b.x || a.index - b.index);
  const rows: Array<{ y: number; items: typeof positioned }> = [];
  for (const item of positioned) {
    const row = rows.find(candidate => Math.abs(candidate.y - item.y) <= 2.5);
    if (row) row.items.push(item);
    else rows.push({ y: item.y, items: [item] });
  }
  return rows.sort((a, b) => b.y - a.y).map(row => {
    row.items.sort((a, b) => a.x - b.x || a.index - b.index);
    let line = "";
    let right = Number.NaN;
    for (const item of row.items) {
      const chunk = item.value.trim();
      if (!chunk) continue;
      if (line && Number.isFinite(right) && item.x - right > 1.5 && !/\s$/.test(line)) line += " ";
      line += chunk;
      right = item.x + Math.max(0, item.width);
    }
    return line.trim();
  }).filter(Boolean).join("\n");
}

async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value.trim());
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function canvasPage(page: any): Promise<{ data: string; width: number; height: number }> {
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(1.35, PAPER_INGESTION_LIMITS.maxImageDimension / Math.max(base.width, base.height));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("This browser could not prepare a page image.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  return page.render({ canvas, canvasContext: context, viewport }).promise.then(() => {
    const url = canvas.toDataURL("image/jpeg", 0.76);
    canvas.width = 0;
    canvas.height = 0;
    return { data: url.slice(url.indexOf(",") + 1), width: Math.ceil(viewport.width), height: Math.ceil(viewport.height) };
  });
}

/** Extract text and render original page images in the browser, without server canvas bindings. */
export async function extractPaperInBrowser(file: File, includeVisuals = true): Promise<PaperIngestionPayload> {
  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) throw new Error("Choose a PDF question paper.");
  if (file.size < 1 || file.size > PAPER_INGESTION_LIMITS.maxFileBytes) throw new Error("PDF must be smaller than 12 MB.");
  if (typeof window === "undefined") throw new Error("PDF processing is available in the browser app.");
  const pdfjs = await import("pdfjs-dist/build/pdf.mjs");
  configureWorker(pdfjs);
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data, isEvalSupported: false });
  const pdf = await loadingTask.promise;
  try {
    if (pdf.numPages < 1 || pdf.numPages > PAPER_INGESTION_LIMITS.maxPages) throw new Error("Process up to 40 pages at a time.");
    const pages: PaperIngestionPage[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = reconstructText(content.items as Array<Record<string, unknown>>);
      const viewport = page.getViewport({ scale: 1 });
      let imageCount = 0;
      let vectorGraphicCount = 0;
      let visualScanIncomplete = false;
      try {
        const operatorList = await page.getOperatorList();
        const ops = pdfjs.OPS as Record<string, number>;
        const imageOps = new Set([ops.paintImageMaskXObject, ops.paintImageMaskXObjectRepeat, ops.paintImageXObject, ops.paintInlineImageXObject].filter(Number.isFinite));
        const vectorOps = new Set([
          ops.constructPath, ops.stroke, ops.closeStroke, ops.fill, ops.eoFill,
          ops.fillStroke, ops.eoFillStroke, ops.closeFillStroke, ops.closeEOFillStroke,
          ops.shadingFill,
        ].filter(Number.isFinite));
        operatorList.fnArray.forEach((op: number) => {
          if (imageOps.has(op)) imageCount += 1;
          if (vectorOps.has(op)) vectorGraphicCount += 1;
        });
      } catch {
        // If the operator list cannot be inspected, conservatively require the
        // original page image instead of silently treating it as text-only.
        visualScanIncomplete = true;
      }
      const hasVisualContent = imageCount > 0 || vectorGraphicCount > 0 || visualScanIncomplete || hasVisualReference(text);
      const pageRecord: PaperIngestionPage = {
        pageNumber,
        text: text.slice(0, PAPER_INGESTION_LIMITS.maxTextCharsPerPage),
        textHash: await sha256(text),
        visual: { width: Math.round(viewport.width), height: Math.round(viewport.height), imageCount, vectorGraphicCount, hasVisualContent },
      };
      pages.push(pageRecord);
      page.cleanup();
    }
    const visionPages: PaperIngestionVisionPage[] = [];
    let totalVisionBytes = 0;
    const requiredVisualPages = pagesRequiringVisualInspection(pages);
    for (const pageNumber of (includeVisuals ? requiredVisualPages : [])) {
      const page = await pdf.getPage(pageNumber);
      const rendered = await canvasPage(page);
      const estimatedBytes = Math.floor(rendered.data.length * 3 / 4);
      totalVisionBytes += estimatedBytes;
      if (totalVisionBytes > PAPER_INGESTION_LIMITS.maxVisionBytes) throw new Error("Rendered pages exceed the visual-inspection limit. Select a smaller page range.");
      visionPages.push({ page: pageNumber, mimeType: "image/jpeg", data: rendered.data, label: `PDF page ${pageNumber}` });
      page.cleanup();
    }
    const totalText = pages.reduce((sum, page) => sum + page.text.length, 0);
    if (totalText > PAPER_INGESTION_LIMITS.maxTotalTextChars) throw new Error("The extracted text exceeds the supported size. Select a smaller page range.");
    return {
      schemaVersion: PAPER_INGESTION_SCHEMA_VERSION,
      source: { name: file.name.slice(0, 255), mimeType: "application/pdf", sizeBytes: file.size, pageCount: pdf.numPages },
      pages,
      visionPages,
      extraction: {
        engine: "pdfjs-browser",
        warnings: pages.some(page => page.visual.hasVisualContent) && pages.length > 0
          ? (pages.some(page => page.visual.imageCount === 0 && page.visual.vectorGraphicCount === 0 && page.visual.hasVisualContent && !hasVisualReference(page.text))
              ? ["At least one page required conservative visual inspection because its PDF graphics could not be fully classified."]
              : [])
          : [],
      },
    };
  } finally {
    await loadingTask.destroy();
  }
}
