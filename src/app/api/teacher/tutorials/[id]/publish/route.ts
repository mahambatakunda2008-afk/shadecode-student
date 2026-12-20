import { NextResponse } from "next/server";
import { getReviewer } from "@/lib/exam/curated/reviewAccess";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const reviewer = await getReviewer();
  if (!reviewer?.isAdmin) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  const { id } = await params;
  const body = await request.json().catch(() => null);
  if (!body || !Number.isInteger(body.version)) return NextResponse.json({ error: "A tutorial version is required." }, { status: 400 });

  const { data: tutorial } = await reviewer.supabase
    .from("teacher_tutorials")
    .select("author_deletion_review_status")
    .eq("id", id)
    .eq("version", body.version)
    .maybeSingle();
  if (tutorial?.author_deletion_review_status === "manual_review") {
    return NextResponse.json({ error: "This tutorial needs a fresh review because its author account has departed." }, { status: 409 });
  }

  const { data, error } = await reviewer.supabase.rpc("publish_teacher_tutorial", {
    p_tutorial_id: id,
    p_expected_version: body.version,
  });
  if (error || data !== true) return NextResponse.json({ error: "Only the current verified version can be published." }, { status: 409 });
  return NextResponse.json({ ok: true, status: "published" });
}
