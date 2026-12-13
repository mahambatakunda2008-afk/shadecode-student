/**
 * Versioned client-side PDF ingestion contract shared by web and native Android.
 * This file contains validation only. Platform PDF engines produce this shape;
 * the API remains responsible for question indexing, AI reasoning and persistence.
 */
export const PAPER_INGESTION_SCHEMA_VERSION = 1 as const;
export const PAPER_INGESTION_LIMITS = {
  maxFileBytes: 12 * 1024 * 1024,
  maxPages: 40,
  maxTextCharsPerPage: 80_000,
  maxTotalTextChars: 1_200_000,
  maxVisionBytes: 14 * 1024 * 1024,
  maxImageDimension: 1800,
} as const;

export type PaperIngestionPage = {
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

export type PaperIngestionVisionPage = {
  page: number;
  mimeType: "image/jpeg";
  data: string;
  label: string;
};

export type PaperIngestionPayload = {
  schemaVersion: typeof PAPER_INGESTION_SCHEMA_VERSION;
  source: { name: string; mimeType: "application/pdf"; sizeBytes: number; pageCount: number };
  pages: PaperIngestionPage[];
  visionPages: PaperIngestionVisionPage[];
  extraction: { engine: "pdfjs-browser" | "pdfbox-android"; warnings: string[] };
};

export function validatePaperIngestionPayload(value: unknown):
  | { ok: true; payload: PaperIngestionPayload }
  | { ok: false; error: string } {
  if (!value || typeof value !== "object") return { ok: false, error: "PDF extraction data is missing." };
  const input = value as Record<string, unknown>;
  if (input.schemaVersion !== PAPER_INGESTION_SCHEMA_VERSION) return { ok: false, error: "This PDF extraction version is not supported. Update Shadecode Student and retry." };
  const source = input.source as Record<string, unknown> | undefined;
  if (!source || typeof source.name !== "string" || source.mimeType !== "application/pdf" ||
      !Number.isInteger(source.sizeBytes) || Number(source.sizeBytes) < 1 || Number(source.sizeBytes) > PAPER_INGESTION_LIMITS.maxFileBytes ||
      !Number.isInteger(source.pageCount) || Number(source.pageCount) < 1 || Number(source.pageCount) > PAPER_INGESTION_LIMITS.maxPages) {
    return { ok: false, error: "The PDF source metadata is invalid or exceeds the supported limits." };
  }
  if (!Array.isArray(input.pages) || input.pages.length !== source.pageCount) return { ok: false, error: "The PDF page extraction is incomplete. Your original file has not been changed." };
  let totalText = 0;
  const pageNumbers = new Set<number>();
  for (const raw of input.pages) {
    if (!raw || typeof raw !== "object") return { ok: false, error: "A PDF page record is invalid." };
    const page = raw as Record<string, unknown>;
    const visual = page.visual as Record<string, unknown> | undefined;
    if (!Number.isInteger(page.pageNumber) || Number(page.pageNumber) < 1 || Number(page.pageNumber) > Number(source.pageCount) ||
        pageNumbers.has(Number(page.pageNumber)) || typeof page.text !== "string" ||
        page.text.length > PAPER_INGESTION_LIMITS.maxTextCharsPerPage ||
        typeof page.textHash !== "string" || !/^[a-f0-9]{64}$/i.test(page.textHash) ||
        !visual || !["width", "height", "imageCount", "vectorGraphicCount"].every(key => typeof visual[key] === "number" && Number.isFinite(visual[key])) ||
        typeof visual.hasVisualContent !== "boolean") return { ok: false, error: "A PDF page failed extraction validation." };
    pageNumbers.add(Number(page.pageNumber));
    totalText += page.text.length;
  }
  if (totalText > PAPER_INGESTION_LIMITS.maxTotalTextChars) return { ok: false, error: "The extracted PDF text exceeds the supported size." };
  if (!Array.isArray(input.visionPages)) return { ok: false, error: "PDF visual evidence is missing." };
  let visionBytes = 0;
  for (const raw of input.visionPages) {
    if (!raw || typeof raw !== "object") return { ok: false, error: "A rendered PDF page is invalid." };
    const page = raw as Record<string, unknown>;
    if (!Number.isInteger(page.page) || !pageNumbers.has(Number(page.page)) || page.mimeType !== "image/jpeg" ||
        typeof page.data !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(page.data) ||
        typeof page.label !== "string" || page.label.length > 100) return { ok: false, error: "A rendered PDF page failed validation." };
    visionBytes += Math.floor(page.data.length * 3 / 4);
  }
  if (visionBytes > PAPER_INGESTION_LIMITS.maxVisionBytes) return { ok: false, error: "Rendered PDF pages exceed the visual-inspection size limit. Select fewer pages." };
  const extraction = input.extraction as Record<string, unknown> | undefined;
  if (!extraction || !["pdfjs-browser", "pdfbox-android"].includes(String(extraction.engine)) ||
      !Array.isArray(extraction.warnings) || extraction.warnings.some(item => typeof item !== "string")) {
    return { ok: false, error: "PDF extraction metadata is invalid." };
  }
  return { ok: true, payload: input as PaperIngestionPayload };
}
