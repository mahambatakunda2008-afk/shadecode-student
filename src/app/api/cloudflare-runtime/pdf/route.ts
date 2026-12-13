import { NextResponse } from "next/server";
import { PAPER_INGESTION_SCHEMA_VERSION } from "@/lib/learn/paperIngestionContract";

export const dynamic = "force-dynamic";

/**
 * Runtime capability probe: PDF parsing and page rendering are deliberately
 * client-side. This route must never import native canvas or PDF.js Node builds.
 */
export async function GET() {
  return NextResponse.json({
    ok: true,
    runtime: "worker-compatible",
    serverPdfRendering: false,
    nativeCanvasRequired: false,
    ingestionSchemaVersion: PAPER_INGESTION_SCHEMA_VERSION,
    supportedEngines: ["pdfjs-browser", "pdfbox-android"],
  });
}
