import { describe, expect, it } from "vitest";
import {
  PAPER_INGESTION_SCHEMA_VERSION,
  validatePaperIngestionPayload,
  type PaperIngestionPayload,
} from "./paperIngestionContract";

function validPayload(): PaperIngestionPayload {
  return {
    schemaVersion: PAPER_INGESTION_SCHEMA_VERSION,
    source: { name: "paper.pdf", mimeType: "application/pdf", sizeBytes: 1024, pageCount: 2 },
    pages: [1, 2].map(pageNumber => ({
      pageNumber,
      text: `Question ${pageNumber}`,
      textHash: "a".repeat(64),
      visual: { width: 612, height: 792, imageCount: 0, vectorGraphicCount: 0, hasVisualContent: false },
    })),
    visionPages: [],
    extraction: { engine: "pdfjs-browser", warnings: [] },
  };
}

describe("versioned PDF ingestion contract", () => {
  it("accepts a complete browser extraction payload", () => {
    expect(validatePaperIngestionPayload(validPayload()).ok).toBe(true);
  });

  it("rejects a missing page rather than silently processing partial evidence", () => {
    const payload = validPayload();
    payload.pages.pop();
    expect(validatePaperIngestionPayload(payload)).toMatchObject({ ok: false });
  });

  it("rejects duplicate or out-of-range original page numbers", () => {
    const payload = validPayload();
    payload.pages[1].pageNumber = 1;
    expect(validatePaperIngestionPayload(payload)).toMatchObject({ ok: false });
  });

  it("rejects malformed text hashes and oversized sources", () => {
    const malformed = validPayload();
    malformed.pages[0].textHash = "not-a-hash";
    expect(validatePaperIngestionPayload(malformed)).toMatchObject({ ok: false });
    const oversized = validPayload();
    oversized.source.sizeBytes = 13 * 1024 * 1024;
    expect(validatePaperIngestionPayload(oversized)).toMatchObject({ ok: false });
  });

  it("rejects visual pages that do not map to extracted source pages", () => {
    const payload = validPayload();
    payload.visionPages.push({ page: 3, mimeType: "image/jpeg", data: "AQID", label: "PDF page 3" });
    expect(validatePaperIngestionPayload(payload)).toMatchObject({ ok: false });
  });


  it("requires every original page in order with no gaps", () => {
    const payload = validPayload();
    payload.pages[0].pageNumber = 2;
    payload.pages[1].pageNumber = 1;
    expect(validatePaperIngestionPayload(payload)).toMatchObject({ ok: false });
  });

  it("rejects invalid page geometry and negative visual counts", () => {
    const badGeometry = validPayload();
    badGeometry.pages[0].visual.width = 0;
    expect(validatePaperIngestionPayload(badGeometry)).toMatchObject({ ok: false });
    const badCount = validPayload();
    badCount.pages[0].visual.vectorGraphicCount = -1;
    expect(validatePaperIngestionPayload(badCount)).toMatchObject({ ok: false });
  });

  it("rejects duplicate rendered page evidence and malformed base64", () => {
    const duplicate = validPayload();
    duplicate.visionPages.push(
      { page: 1, mimeType: "image/jpeg", data: "AQID", label: "PDF page 1 first render" },
      { page: 1, mimeType: "image/jpeg", data: "BAUG", label: "PDF page 1 duplicate render" },
    );
    expect(validatePaperIngestionPayload(duplicate)).toMatchObject({ ok: false });
    const malformed = validPayload();
    malformed.visionPages.push({ page: 1, mimeType: "image/jpeg", data: "not-base64!", label: "PDF page 1" });
    expect(validatePaperIngestionPayload(malformed)).toMatchObject({ ok: false });
  });

  it("rejects unsupported schema and extraction engines", () => {
    const wrongVersion = validPayload();
    Object.assign(wrongVersion, { schemaVersion: 2 });
    expect(validatePaperIngestionPayload(wrongVersion)).toMatchObject({ ok: false });
    const wrongEngine = validPayload();
    Object.assign(wrongEngine.extraction, { engine: "server-canvas" });
    expect(validatePaperIngestionPayload(wrongEngine)).toMatchObject({ ok: false });
  });
});
