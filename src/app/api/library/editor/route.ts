import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createAuthenticatedRequestClient } from "@/lib/supabase/authenticated-request";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { applyRateLimit, generalApiLimiter } from "@/lib/rate-limit/limiter";

export const dynamic = "force-dynamic";

const ASSET_TYPES = new Set([
  "lesson", "worked_example", "diagram_task", "graph_task", "experiment",
  "practice_set", "answer_key", "revision_sheet", "exam_strategy",
]);
const REVIEW_STATES = new Set(["draft", "in_review", "approved", "rejected", "retired"]);
const MAX_BODY_BYTES = 300_000;

function responseError(message: string, status: number) {
  return NextResponse.json({ error: message }, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

function isEditor(email: string | undefined | null): boolean {
  const allowlist = (process.env.PUBLISHED_ASSET_EDITOR_EMAILS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return Boolean(email && allowlist.includes(email.toLowerCase()));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function hasReviewEvidence(quality: Record<string, unknown>, provenance: Record<string, unknown>) {
  return quality.syllabus_checked === true
    && quality.factual_accuracy_checked === true
    && quality.assessment_checked === true
    && quality.accessibility_checked === true
    && typeof provenance.source_reference === "string"
    && provenance.source_reference.trim().length >= 8
    && Array.isArray(quality.review_notes)
    && quality.review_notes.some((note) => typeof note === "string" && note.trim().length >= 12);
}

async function editorContext(request: NextRequest) {
  const auth = await createAuthenticatedRequestClient(request);
  if (!auth) return { error: responseError("Sign in required.", 401) } as const;
  if (!isEditor(auth.user.email)) {
    return { error: responseError("You are not allowed to manage published learning assets.", 403) } as const;
  }
  const admin = createSupabaseAdminClient();
  if (!admin) return { error: responseError("Content management is temporarily unavailable.", 503) } as const;
  return { auth, admin } as const;
}

/**
 * Private editorial workflow. No client can approve or publish content unless
 * their verified account email is explicitly listed in PUBLISHED_ASSET_EDITOR_EMAILS.
 */
export async function GET(request: NextRequest) {
  const limited = await applyRateLimit(request, generalApiLimiter);
  if (limited) return limited;
  const context = await editorContext(request);
  if ("error" in context) return context.error;

  const state = request.nextUrl.searchParams.get("status") ?? "draft";
  if (state === "work_queue") {
    let query = context.admin
      .from("curriculum_lesson_work_queue")
      .select("*")
      .order("subject_id", { ascending: true })
      .order("topic_key", { ascending: true })
      .limit(2000);
    const subjectId = request.nextUrl.searchParams.get("subject_id");
    const curriculumVersionId = request.nextUrl.searchParams.get("curriculum_version_id");
    if (subjectId) query = query.eq("subject_id", subjectId);
    if (curriculumVersionId) query = query.eq("curriculum_version_id", curriculumVersionId);
    const { data, error } = await query;
    if (error) {
      console.error("[library/editor] work queue unavailable", error);
      return responseError("Syllabus authoring queue is not available. Apply the curriculum work-queue migration first.", 503);
    }
    return NextResponse.json({ work_items: data ?? [] }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  }
  if (!REVIEW_STATES.has(state)) return responseError("Unknown review status.", 400);

  const { data, error } = await context.admin
    .from("published_learning_assets")
    .select("id, curriculum_version_id, asset_key, asset_version, asset_type, title, subject_id, topic_key, objective_keys, content, provenance, quality_checks, review_status, reviewed_by, reviewed_at, published_at, created_at, updated_at")
    .eq("review_status", state)
    .order("updated_at", { ascending: false })
    .limit(100);

  if (error) {
    console.error("[library/editor] list failed", error);
    return responseError("Editorial queue could not be loaded.", 503);
  }
  return NextResponse.json({ assets: data ?? [] }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function POST(request: NextRequest) {
  const limited = await applyRateLimit(request, generalApiLimiter);
  if (limited) return limited;
  const context = await editorContext(request);
  if ("error" in context) return context.error;

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return responseError("Asset payload is too large.", 413);

  let body: unknown;
  try { body = JSON.parse(raw); } catch { return responseError("Request body must be valid JSON.", 400); }
  if (!isRecord(body)) return responseError("Asset payload must be an object.", 400);

  const curriculumVersionId = typeof body.curriculum_version_id === "string" ? body.curriculum_version_id.trim() : "";
  const assetKey = typeof body.asset_key === "string" ? body.asset_key.trim().slice(0, 180) : "";
  const assetType = typeof body.asset_type === "string" ? body.asset_type : "";
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 240) : "";
  const subjectId = typeof body.subject_id === "string" ? body.subject_id.trim().slice(0, 80) : "";
  const topicKey = typeof body.topic_key === "string" ? body.topic_key.trim().slice(0, 180) : "";
  const content = body.content;
  const provenance = isRecord(body.provenance) ? body.provenance : {};
  const qualityChecks = isRecord(body.quality_checks) ? body.quality_checks : {};
  const objectiveKeys = Array.isArray(body.objective_keys)
    ? body.objective_keys.filter((key): key is string => typeof key === "string").slice(0, 100)
    : [];

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(curriculumVersionId)
    || !assetKey || !ASSET_TYPES.has(assetType) || !title || !subjectId || !topicKey
    || (!Array.isArray(content) && !isRecord(content))) {
    return responseError("Required fields are missing or invalid. Include curriculum_version_id, asset_key, asset_type, title, subject_id, topic_key, and object/array content.", 400);
  }

  const admin = context.admin;
  const { data: curriculum, error: curriculumError } = await admin
    .from("curriculum_versions")
    .select("id, subject_id, status")
    .eq("id", curriculumVersionId)
    .maybeSingle();

  if (curriculumError) return responseError("Curriculum could not be checked.", 503);
  if (!curriculum || curriculum.subject_id !== subjectId || curriculum.status !== "verified") {
    return responseError("Asset must match an existing verified curriculum version and subject.", 422);
  }

  const requestedSourceKeys = Array.isArray(body.source_knowledge_keys) ? body.source_knowledge_keys : [];
  const sourceKnowledgeKeys = [...new Set(requestedSourceKeys.filter((key): key is string =>
    typeof key === "string" && key.trim().length > 0
  ))].slice(0, 100);
  let verifiedObjectiveKeys: string[] = objectiveKeys;
  if (Object.prototype.hasOwnProperty.call(body, "source_knowledge_keys")) {
    if (sourceKnowledgeKeys.length === 0 || sourceKnowledgeKeys.length !== requestedSourceKeys.length || requestedSourceKeys.length > 100) {
      return responseError("Source knowledge keys must be a non-empty list of unique syllabus record keys.", 400);
    }
    const { data: workItem, error: workItemError } = await admin
      .from("curriculum_lesson_work_queue")
      .select("source_records")
      .eq("curriculum_version_id", curriculumVersionId)
      .eq("topic_key", topicKey)
      .maybeSingle();
    if (workItemError) {
      console.error("[library/editor] syllabus source verification failed", workItemError);
      return responseError("Verified syllabus source records could not be checked. Apply the curriculum work-queue migration first.", 503);
    }
    const sourceRecords = Array.isArray(workItem?.source_records)
      ? workItem.source_records as Array<Record<string, unknown>>
      : [];
    const sourceByKey = new Map<string, Record<string, unknown>>();
    for (const record of sourceRecords) {
      if (typeof record.knowledge_key === "string") sourceByKey.set(record.knowledge_key, record);
    }
    if (!workItem || sourceKnowledgeKeys.some((key) => !sourceByKey.has(key))) {
      return responseError("Every lesson source key must belong to this exact verified syllabus topic.", 422);
    }
    const allowedObjectiveKeys = new Set<string>();
    const allowedReferences = new Set<string>();
    for (const key of sourceKnowledgeKeys) {
      const record = sourceByKey.get(key)!;
      if (Array.isArray(record.objective_keys)) {
        for (const objective of record.objective_keys) {
          if (typeof objective === "string" && objective.trim()) allowedObjectiveKeys.add(objective);
        }
      }
      if (record.provenance && typeof record.provenance === "object" && !Array.isArray(record.provenance)) {
        const source = record.provenance as Record<string, unknown>;
        if (typeof source.sourceUrl === "string") allowedReferences.add(source.sourceUrl);
        if (typeof source.source_reference === "string") allowedReferences.add(source.source_reference);
      }
    }
    const requestedReference = typeof provenance.source_reference === "string" ? provenance.source_reference : "";
    if (!requestedReference || !allowedReferences.has(requestedReference)) {
      return responseError("The draft source reference must come from the selected verified syllabus records.", 422);
    }
    verifiedObjectiveKeys = [...allowedObjectiveKeys];
  }

  const canonicalContent = JSON.stringify(content);
  const contentHash = createHash("sha256").update(canonicalContent).digest("hex");
  const { data, error } = await admin
    .from("published_learning_assets")
    .insert({
      curriculum_version_id: curriculumVersionId,
      asset_key: assetKey,
      asset_version: Number.isInteger(body.asset_version) && Number(body.asset_version) > 0 ? Number(body.asset_version) : 1,
      asset_type: assetType,
      title,
      subject_id: subjectId,
      topic_key: topicKey,
      objective_keys: verifiedObjectiveKeys,
      content,
      provenance: sourceKnowledgeKeys.length > 0
        ? { ...provenance, source_knowledge_keys: sourceKnowledgeKeys }
        : provenance,
      quality_checks: qualityChecks,
      review_status: "draft",
      content_hash: contentHash,
    })
    .select("id, curriculum_version_id, asset_key, asset_version, asset_type, title, subject_id, topic_key, objective_keys, content, provenance, quality_checks, review_status, created_at, updated_at")
    .single();

  if (error) {
    console.error("[library/editor] draft create failed", error);
    return responseError(error.code === "23505" ? "That asset key and version already exist for this curriculum." : "Draft could not be saved.", error.code === "23505" ? 409 : 503);
  }

  return NextResponse.json({ asset: data, message: "Draft saved. It is not visible to learners until reviewed and published." }, {
    status: 201,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function PATCH(request: NextRequest) {
  const limited = await applyRateLimit(request, generalApiLimiter);
  if (limited) return limited;
  const context = await editorContext(request);
  if ("error" in context) return context.error;

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return responseError("Review payload is too large.", 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return responseError("Request body must be valid JSON.", 400); }
  if (!isRecord(body) || typeof body.id !== "string" || !body.id.trim()) {
    return responseError("Provide an asset id.", 400);
  }

  const { data: existing, error: readError } = await context.admin
    .from("published_learning_assets")
    .select("id, content, content_hash, provenance, quality_checks, review_status, curriculum_version_id, subject_id")
    .eq("id", body.id)
    .maybeSingle();

  if (readError) return responseError("Asset could not be loaded for review.", 503);
  if (!existing) return responseError("Asset not found.", 404);

  const editableFields = ["title", "topic_key", "asset_type", "content", "objective_keys", "provenance", "quality_checks", "subject_id"];
  const editing = editableFields.some((field) => Object.prototype.hasOwnProperty.call(body, field));
  if (editing && !["draft", "in_review"].includes(existing.review_status)) {
    return responseError("Only draft or in-review assets can be edited.", 409);
  }

  const update: Record<string, unknown> = {};
  if (Object.prototype.hasOwnProperty.call(body, "title")) {
    if (typeof body.title !== "string" || !body.title.trim() || body.title.trim().length > 240) {
      return responseError("Title must contain 1 to 240 characters.", 400);
    }
    update.title = body.title.trim();
  }
  if (Object.prototype.hasOwnProperty.call(body, "topic_key")) {
    if (typeof body.topic_key !== "string" || !body.topic_key.trim() || body.topic_key.trim().length > 180) {
      return responseError("Topic key must contain 1 to 180 characters.", 400);
    }
    update.topic_key = body.topic_key.trim();
  }
  if (Object.prototype.hasOwnProperty.call(body, "asset_type")) {
    if (typeof body.asset_type !== "string" || !ASSET_TYPES.has(body.asset_type)) {
      return responseError("Unknown learning asset type.", 400);
    }
    update.asset_type = body.asset_type;
  }
  if (Object.prototype.hasOwnProperty.call(body, "content")) {
    if (!Array.isArray(body.content) && !isRecord(body.content)) {
      return responseError("Content must be an object or array.", 400);
    }
    if (Array.isArray(body.content) && body.content.length > 0 && !body.content.every((block) =>
      isRecord(block) && typeof block.type === "string" && typeof block.content === "string"
    )) {
      return responseError("Lesson blocks must each have a string type and string content.", 422);
    }
    update.content = body.content;
    update.content_hash = createHash("sha256").update(JSON.stringify(body.content)).digest("hex");
  }
  if (Object.prototype.hasOwnProperty.call(body, "objective_keys")) {
    if (!Array.isArray(body.objective_keys) || body.objective_keys.length > 100 ||
      !body.objective_keys.every((key) => typeof key === "string" && key.trim().length > 0)) {
      return responseError("Objective keys must be an array of up to 100 non-empty strings.", 400);
    }
    update.objective_keys = [...new Set(body.objective_keys as string[])];
  }
  if (Object.prototype.hasOwnProperty.call(body, "provenance")) {
    if (!isRecord(body.provenance)) return responseError("Provenance must be an object.", 400);
    update.provenance = body.provenance;
  }
  if (Object.prototype.hasOwnProperty.call(body, "quality_checks")) {
    if (!isRecord(body.quality_checks)) return responseError("Quality checks must be an object.", 400);
    update.quality_checks = body.quality_checks;
  }
  if (Object.prototype.hasOwnProperty.call(body, "subject_id") && body.subject_id !== existing.subject_id) {
    return responseError("Changing an asset's subject requires creating a new draft against the correct curriculum version.", 422);
  }

  const nextStatus = body.review_status === undefined ? existing.review_status : body.review_status;
  if (typeof nextStatus !== "string" || !REVIEW_STATES.has(nextStatus)) {
    return responseError("Unknown review status.", 400);
  }
  const provenance = (update.provenance ?? existing.provenance) as Record<string, unknown>;
  const qualityChecks = (update.quality_checks ?? existing.quality_checks) as Record<string, unknown>;
  if (nextStatus === "approved" && !hasReviewEvidence(qualityChecks, provenance)) {
    return responseError("Cannot publish yet. Record source_reference, syllabus_checked, factual_accuracy_checked, assessment_checked, accessibility_checked, and at least one substantive review note first.", 422);
  }

  if (nextStatus !== existing.review_status) {
    const now = new Date().toISOString();
    update.review_status = nextStatus;
    update.reviewed_by = nextStatus === "approved" || nextStatus === "rejected" ? context.auth.user.id : null;
    update.reviewed_at = nextStatus === "approved" || nextStatus === "rejected" ? now : null;
    update.published_at = nextStatus === "approved" ? now : null;
  }
  if (Object.keys(update).length === 0) return responseError("No editable fields or review decision were supplied.", 400);
  update.updated_at = new Date().toISOString();

  const { data, error } = await context.admin
    .from("published_learning_assets")
    .update(update)
    .eq("id", body.id)
    .select("id, curriculum_version_id, asset_key, asset_version, asset_type, title, subject_id, topic_key, objective_keys, content, provenance, quality_checks, review_status, reviewed_by, reviewed_at, published_at, updated_at")
    .single();

  if (error) {
    console.error("[library/editor] review update failed", error);
    return responseError("Review update could not be saved.", 503);
  }
  return NextResponse.json({ asset: data }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
