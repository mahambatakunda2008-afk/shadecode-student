import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

type CurriculumIdentity = {
  boardId: string;
  qualificationId: string;
  level: string;
  syllabusId: string;
  syllabusVersion: string;
  subjectId: string;
};

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing server database credentials.");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

function bearer(req: Request) {
  const value = req.headers.get("authorization") ?? "";
  return value.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? null;
}

function identities(value: unknown): CurriculumIdentity[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const x = item as Record<string, unknown>;
    const keys = ["boardId", "qualificationId", "level", "syllabusId", "syllabusVersion", "subjectId"] as const;
    if (!keys.every((key) => typeof x[key] === "string" && (x[key] as string).trim())) return [];
    return [{
      boardId: (x.boardId as string).trim(),
      qualificationId: (x.qualificationId as string).trim(),
      level: (x.level as string).trim(),
      syllabusId: (x.syllabusId as string).trim(),
      syllabusVersion: (x.syllabusVersion as string).trim(),
      subjectId: (x.subjectId as string).trim(),
    }];
  });
}

export async function GET(req: Request) {
  try {
    const token = bearer(req);
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const db = adminClient();
    const { data: claims, error: authError } = await db.auth.getClaims(token);
    const userId = typeof claims?.claims?.sub === "string" ? claims.claims.sub : null;
    if (authError || !userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const url = new URL(req.url);
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const limit = Number(url.searchParams.get("limit") ?? 100);
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      return NextResponse.json({ error: "Invalid curriculum catalogue page." }, { status: 400 });
    }

    const { data: profile, error: profileError } = await db.from("profiles")
      .select("curriculum_subjects").eq("id", userId).maybeSingle();
    if (profileError) throw profileError;
    const selected = identities(profile?.curriculum_subjects);
    if (selected.length === 0) {
      return NextResponse.json({ identities: [], knowledge: [], assets: [], page: { offset, limit, total: 0, hasMore: false }, assetPage: { offset, limit, total: 0, hasMore: false } });
    }

    // Read only verified material matching the learner's exact board, qualification,
    // level, syllabus ID, syllabus version and subject ID. Never infer a syllabus.
    const all: Array<Record<string, unknown>> = [];
    for (const identity of selected) {
      let databaseOffset = 0;
      let identityTotal = 0;
      do {
        const { data, error, count } = await db.from("curriculum_knowledge")
          .select("id, board_id, qualification_id, level, syllabus_id, syllabus_version, subject_id, paper_component_id, kind, knowledge_key, title, content, parent_id, topic_key, objective_keys, metadata, provenance, created_at", { count: "exact" })
          .eq("status", "verified")
          .eq("board_id", identity.boardId)
          .eq("qualification_id", identity.qualificationId)
          .eq("level", identity.level)
          .eq("syllabus_id", identity.syllabusId)
          .eq("syllabus_version", identity.syllabusVersion)
          .eq("subject_id", identity.subjectId)
          .order("id", { ascending: true })
          .range(databaseOffset, databaseOffset + 499);
        if (error) throw error;
        identityTotal = count ?? 0;
        for (const row of data ?? []) all.push(row as Record<string, unknown>);
        databaseOffset += data?.length ?? 0;
        if (!data?.length && databaseOffset < identityTotal) {
          throw new Error("Verified curriculum pagination stopped before the catalogue was complete.");
        }
      } while (databaseOffset < identityTotal);
    }
    // Published teaching assets are separate from curriculum knowledge. Resolve only
    // verified curriculum versions matching the learner's complete selected identity.
    const versionIds = new Set<string>();
    for (const identity of selected) {
      const { data: versions, error: versionError } = await db.from("curriculum_versions")
        .select("id")
        .eq("board_id", identity.boardId)
        .eq("qualification_id", identity.qualificationId)
        .eq("syllabus_id", identity.syllabusId)
        .eq("syllabus_version", identity.syllabusVersion)
        .eq("subject_id", identity.subjectId)
        .eq("status", "verified");
      if (versionError) throw versionError;
      for (const version of versions ?? []) {
        if (typeof version.id === "string") versionIds.add(version.id);
      }
    }

    const publishedAssets: Array<Record<string, unknown>> = [];
    for (const versionId of versionIds) {
      let databaseOffset = 0;
      let assetTotal = 0;
      do {
        const { data, error, count } = await db.from("published_learning_assets")
          .select("id, curriculum_version_id, asset_key, asset_version, asset_type, title, subject_id, topic_key, objective_keys, content, provenance, quality_checks, published_at, updated_at", { count: "exact" })
          .eq("curriculum_version_id", versionId)
          .eq("review_status", "approved")
          .not("published_at", "is", null)
          .order("id", { ascending: true })
          .range(databaseOffset, databaseOffset + 499);
        if (error) throw error;
        assetTotal = count ?? 0;
        for (const row of data ?? []) publishedAssets.push(row as Record<string, unknown>);
        databaseOffset += data?.length ?? 0;
        if (!data?.length && databaseOffset < assetTotal) {
          throw new Error("Published learning asset pagination stopped before the catalogue was complete.");
        }
      } while (databaseOffset < assetTotal);
    }
    publishedAssets.sort((a, b) => String(a.id).localeCompare(String(b.id)));

    all.sort((a, b) => String(a.id).localeCompare(String(b.id)));
    const knowledge = all.slice(offset, offset + limit);
    const assets = publishedAssets.slice(offset, offset + limit);
    return NextResponse.json({
      identities: selected,
      knowledge,
      assets,
      page: { offset, limit, total: all.length, hasMore: offset + knowledge.length < all.length },
      assetPage: { offset, limit, total: publishedAssets.length, hasMore: offset + assets.length < publishedAssets.length },
    });
  } catch (error) {
    console.error("[api/curriculum/offline] provisioning failed:", error);
    return NextResponse.json({ error: "Could not load verified curriculum content.", retryable: true }, { status: 500 });
  }
}
