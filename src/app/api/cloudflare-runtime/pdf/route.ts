import { NextResponse } from "next/server";

/**
 * Temporary Cloudflare compatibility probe.
 * Remove after the PDF processing path has been migrated and verified.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const canvas = await import("@napi-rs/canvas");
    const surface = canvas.createCanvas(2, 2);
    const context = surface.getContext("2d");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, 2, 2);
    const image = surface.toBuffer("image/jpeg", 70);
    return NextResponse.json({
      ok: true,
      runtime: "nodejs",
      canvas: true,
      imageBytes: image.byteLength,
      geometry: {
        DOMMatrix: typeof canvas.DOMMatrix,
        ImageData: typeof canvas.ImageData,
        Path2D: typeof canvas.Path2D,
      },
    });
  } catch (error) {
    return NextResponse.json({
      ok: false,
      runtime: "nodejs",
      canvas: false,
      error: error instanceof Error ? error.message : String(error),
    }, { status: 503 });
  }
}
