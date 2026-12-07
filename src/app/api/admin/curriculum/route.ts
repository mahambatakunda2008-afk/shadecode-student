import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { hasUserRole } from "@/lib/auth/rbac";

export const dynamic = "force-dynamic";

const VERSION_SYLLABUS_ID = "cambridge-9618";
const VERSION_LABEL = "2027-2029";

function getAdminDatabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Curriculum review database credentials are not configured.");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

async function getAdminUser() {
  const auth = await createSupabaseServerClient();
  const { data: { user }, error } = await auth.auth.getUser();
  if (error || !user || !(await hasUserRole(user.id, "admin"))) return null;
  return user;
}

export async function GET(request: Request) {
  const user = await getAdminUser();
  if (!user) return NextResponse.json({ error: "Admin access required" }, { status: 403 });

  try {
    const db = getAdminDatabase();
    const { searchParams } = new URL(request.url);
    const requestedVersionId = searchParams.get("versionId");
    const status = searchParams.get("status") === "verified" ? "verified" : "draft";
    const kind = searchParams.get("kind");
    const search = searchParams.get("q")?.trim().slice(0, 100);
    const page = Math.max(0, Number.parseInt(searchParams.get("page") ?? "0", 10) || 0);
    const pageSize = Math.min(50, Math.max(10, Number.parseInt(searchParams.get("pageSize") ?? "25", 10) || 25));

    let versionQuery = db
      .from("curriculum_versions")
      .select("id, board_id, syllabus_id, syllabus_version, subject_id, status, provenance, source_document_id, document_hash")
      .eq("syllabus_id", VERSION_SYLLABUS_ID)
      .eq("syllabus_version", VERSION_LABEL);
    if (requestedVersionId) versionQuery = versionQuery.eq("id", requestedVersionId);
    const { data: versions, error: versionError } = await versionQuery.limit(1);
    if (versionError) throw versionError;
    const version = versions?.[0];
    if (!version) return NextResponse.json({ error: "The Cambridge 9618 2027–2029 curriculum version was not found." }, { status: 404 });

    let knowledgeQuery = db
      .from("curriculum_knowledge")
      .select("id, knowledge_key, title, kind, content, topic_key, objective_keys, status, provenance, metadata", { count: "exact" })
      .eq("curriculum_version_id", version.id)
      .eq("status", status)
      .order("kind", { ascending: true })
      .order("knowledge_key", { ascending: true })
      .range(page * pageSize, page * pageSize + pageSize - 1);

    if (kind) knowledgeQuery = knowledgeQuery.eq("kind", kind);
    if (search) knowledgeQuery = knowledgeQuery.ilike("title", `%${search}%`);

    const [{ data: knowledge, error: knowledgeError, count }, { data: coverage, error: coverageError }, { data: objectives, error: objectivesError, count: objectiveCount }] = await Promise.all([
      knowledgeQuery,
      db.from("curriculum_coverage_checks")
        .select("dimension, status, evidence, notes")
        .eq("curriculum_version_id", version.id)
        .order("dimension", { ascending: true }),
      db.from("curriculum_objectives")
        .select("id, objective_key, title, description, status, provenance", { count: "exact" })
        .eq("curriculum_version_id", version.id)
        .eq("status", status)
        .order("objective_key", { ascending: true }),
    ]);
    if (knowledgeError) throw knowledgeError;
    if (coverageError) throw coverageError;
    if (objectivesError) throw objectivesError;

    const coverageKnowledgeKeys = [...new Set((coverage ?? []).flatMap((row) =>
      Array.isArray(row.evidence?.knowledgeKeys) ? row.evidence.knowledgeKeys.filter((key: unknown) => typeof key === "string") : []
    ))];
    const { data: coverageKnowledge, error: coverageKnowledgeError } = coverageKnowledgeKeys.length
      ? await db.from("curriculum_knowledge")
          .select("knowledge_key, title, kind, content, provenance")
          .eq("curriculum_version_id", version.id)
          .in("knowledge_key", coverageKnowledgeKeys)
      : { data: [], error: null };
    if (coverageKnowledgeError) throw coverageKnowledgeError;
    const coverageKnowledgeByKey = new Map((coverageKnowledge ?? []).map((record) => [record.knowledge_key, record]));
    const coverageWithEvidence = (coverage ?? []).map((row) => ({
      ...row,
      linkedKnowledge: (Array.isArray(row.evidence?.knowledgeKeys) ? row.evidence.knowledgeKeys : [])
        .map((key: string) => coverageKnowledgeByKey.get(key))
        .filter(Boolean),
    }));

    return NextResponse.json({
      version,
      knowledge: knowledge ?? [],
      count: count ?? 0,
      page,
      pageSize,
      objectives: objectives ?? [],
      objectiveCount: objectiveCount ?? 0,
      coverage: coverageWithEvidence,
      reviewer: { id: user.id },
    });
  } catch (error) {
    console.error("[curriculum-review] GET failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load curriculum evidence." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const user = await getAdminUser();
  if (!user) return NextResponse.json({ error: "Admin access required" }, { status: 403 });

  try {
    const body = await request.json();
    if (body?.action === "review_coverage") {
      const dimension = typeof body?.dimension === "string" ? body.dimension.trim() : "";
      const reviewNote = typeof body?.reviewNote === "string" ? body.reviewNote.trim().slice(0, 1000) : "";
      if (!/^[a-z0-9_:-]{2,100}$/i.test(dimension)) return NextResponse.json({ error: "A valid coverage dimension is required." }, { status: 400 });
      if (body?.sourceReviewed !== true) return NextResponse.json({ error: "Confirm that you checked the cited source evidence." }, { status: 400 });
      if (reviewNote.length < 12) return NextResponse.json({ error: "Add a review note of at least 12 characters." }, { status: 400 });
      const db = getAdminDatabase();
      const { data: version, error: versionError } = await db.from("curriculum_versions")
        .select("id, source_document_id, document_hash")
        .eq("syllabus_id", VERSION_SYLLABUS_ID).eq("syllabus_version", VERSION_LABEL).maybeSingle();
      if (versionError) throw versionError;
      if (!version?.source_document_id) return NextResponse.json({ error: "The Cambridge source document is not linked." }, { status: 409 });
      const { data: row, error: rowError } = await db.from("curriculum_coverage_checks")
        .select("dimension, status, evidence, notes")
        .eq("curriculum_version_id", version.id).eq("dimension", dimension).maybeSingle();
      if (rowError) throw rowError;
      if (!row) return NextResponse.json({ error: "Coverage dimension not found." }, { status: 404 });
      if (row.status !== "draft" && row.status !== "partial") return NextResponse.json({ error: "Only draft or partial coverage dimensions can be reviewed." }, { status: 409 });
      const evidence = row.evidence && typeof row.evidence === "object" ? row.evidence : {};
      const sourcePages = Array.isArray(evidence.sourcePages) ? evidence.sourcePages.filter((page: unknown) => Number.isInteger(page) && Number(page) > 0) : [];
      const sourceSections = Array.isArray(evidence.sourceSections) ? evidence.sourceSections.filter((section: unknown) => typeof section === "string" && section.trim()) : [];
      const knowledgeKeys = Array.isArray(evidence.knowledgeKeys) ? evidence.knowledgeKeys.filter((key: unknown) => typeof key === "string" && key.trim()) : [];
      const blockedScopes = new Set(["availability_confirmed_content_not_ingested", "grade_scale_present_threshold_values_not_in_syllabus"]);
      if (blockedScopes.has(evidence.evidenceScope)) {
        return NextResponse.json({ error: "This dimension only records resource availability or an identified evidence gap. Ingest the missing authoritative material before verification." }, { status: 409 });
      }
      const hasTraceableEvidence = (sourcePages.length > 0 || sourceSections.length > 0) && knowledgeKeys.length > 0;
      if (!hasTraceableEvidence) {
        return NextResponse.json({ error: "This dimension needs traceable source pages or sections linked to specific knowledge evidence before it can be verified." }, { status: 409 });
      }
      const { data: linkedKnowledge, error: linkedKnowledgeError } = await db.from("curriculum_knowledge")
        .select("knowledge_key, source_document_id, provenance")
        .eq("curriculum_version_id", version.id)
        .in("knowledge_key", knowledgeKeys);
      if (linkedKnowledgeError) throw linkedKnowledgeError;
      const linkedByKey = new Map((linkedKnowledge ?? []).map((record) => [record.knowledge_key, record]));
      const missingKeys = knowledgeKeys.filter((key: string) => !linkedByKey.has(key));
      if (missingKeys.length) {
        return NextResponse.json({ error: `Evidence references missing knowledge records: ${missingKeys.join(", ")}.` }, { status: 409 });
      }
      const wrongSource = knowledgeKeys.some((key: string) => linkedByKey.get(key)?.source_document_id !== version.source_document_id);
      if (wrongSource) return NextResponse.json({ error: "Some linked knowledge records do not belong to the current Cambridge source document." }, { status: 409 });
      const staleSourceEvidence = knowledgeKeys.some((key: string) => {
        const provenance = linkedByKey.get(key)?.provenance ?? {};
        return !version.document_hash || provenance.documentHash !== version.document_hash;
      });
      if (staleSourceEvidence) {
        return NextResponse.json({ error: "Some linked knowledge evidence was not extracted from the current source-document revision. Reconcile it before verification." }, { status: 409 });
      }
      const linkedPages = new Set(knowledgeKeys.flatMap((key: string) => {
        const provenance = linkedByKey.get(key)?.provenance ?? {};
        return [provenance.sourcePage, ...(Array.isArray(provenance.sourcePages) ? provenance.sourcePages : [])]
          .filter((page: unknown) => Number.isInteger(Number(page)) && Number(page) > 0)
          .map(Number);
      }));
      if (sourcePages.length && sourcePages.some((page: number) => !linkedPages.has(page))) {
        return NextResponse.json({ error: "At least one cited printed page is not represented by the linked knowledge records." }, { status: 409 });
      }
      const reviewedAt = new Date().toISOString();
      const nextEvidence = {
        ...evidence,
        review: {
          status: "verified", reviewedAt, reviewedBy: user.id, reviewNote,
          sourceDocumentId: version.source_document_id, documentHash: version.document_hash ?? null,
        },
      };
      const { data: updated, error: updateError } = await db.from("curriculum_coverage_checks")
        .update({ status: "verified", evidence: nextEvidence, notes: reviewNote })
        .eq("curriculum_version_id", version.id).eq("dimension", dimension).in("status", ["draft", "partial"])
        .select("dimension, status, evidence, notes").maybeSingle();
      if (updateError) throw updateError;
      if (!updated) return NextResponse.json({ error: "This coverage dimension changed while you were reviewing it. Reload and try again." }, { status: 409 });
      return NextResponse.json({ success: true, coverage: updated });
    }
    if (body?.action === "review_objective") {
      const objectiveId = typeof body?.objectiveId === "string" ? body.objectiveId : "";
      const reviewNote = typeof body?.reviewNote === "string" ? body.reviewNote.trim().slice(0, 1000) : "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(objectiveId)) {
        return NextResponse.json({ error: "A valid objective ID is required." }, { status: 400 });
      }
      if (body?.sourceReviewed !== true) return NextResponse.json({ error: "Confirm that you checked every cited Cambridge source section." }, { status: 400 });
      if (reviewNote.length < 12) return NextResponse.json({ error: "Add a review note of at least 12 characters." }, { status: 400 });
      const db = getAdminDatabase();
      const { data: objective, error: objectiveError } = await db.from("curriculum_objectives")
        .select("id, curriculum_version_id, objective_key, title, description, status, provenance")
        .eq("id", objectiveId).maybeSingle();
      if (objectiveError) throw objectiveError;
      if (!objective) return NextResponse.json({ error: "Objective not found." }, { status: 404 });
      if (objective.status !== "draft") return NextResponse.json({ error: "Only draft objectives can be reviewed." }, { status: 409 });
      const { data: version, error: versionError } = await db.from("curriculum_versions")
        .select("id, source_document_id, document_hash")
        .eq("id", objective.curriculum_version_id)
        .eq("syllabus_id", VERSION_SYLLABUS_ID)
        .eq("syllabus_version", VERSION_LABEL).maybeSingle();
      if (versionError) throw versionError;
      if (!version?.source_document_id) return NextResponse.json({ error: "The objective is not attached to the approved Cambridge source document." }, { status: 403 });
      const provenance = objective.provenance && typeof objective.provenance === "object" ? objective.provenance : {};
      if (!version.document_hash || provenance.documentHash !== version.document_hash) {
        return NextResponse.json({ error: "Objective evidence does not carry the current Cambridge PDF revision hash. Re-ingest or reconcile its provenance before approval." }, { status: 409 });
      }
      const sections = Array.isArray(provenance.sourceSections) ? provenance.sourceSections : [];
      const pages = Array.isArray(provenance.sourcePages) ? provenance.sourcePages : [];
      const sourceSection = typeof provenance.sourceSection === "string" ? provenance.sourceSection.trim() : "";
      const sourcePage = Number(provenance.sourcePage);
      const mappingStatus = provenance.mappingStatus;
      if (mappingStatus === "parent-section-group-linked" || provenance.mappingMethod === "grouped from detailed child objectives; not a direct syllabus quotation") {
        return NextResponse.json({ error: "Grouped parent summaries are navigation aids, not direct syllabus objectives. Review their detailed child objectives instead." }, { status: 409 });
      }
      if (provenance.sourceSyllabus !== VERSION_SYLLABUS_ID || provenance.sourceVersion !== VERSION_LABEL) {
        return NextResponse.json({ error: "Objective provenance does not identify the current Cambridge 9618 2027–2029 source version." }, { status: 409 });
      }
      const hasSectionLocator = Boolean(sourceSection) && /^\d+(?:\.\d+)*$/.test(sourceSection);
      const hasPageLocator = Number.isInteger(sourcePage) && sourcePage > 0 && sourcePage <= 49;
      const hasGroupedLocators = sections.length > 0 && pages.length > 0
        && sections.every((section: unknown) => typeof section === "string" && /^\d+(?:\.\d+)*$/.test(section))
        && pages.every((page: unknown) => Number.isInteger(Number(page)) && Number(page) > 0 && Number(page) <= 49);
      if (!["section-linked", "page-linked", "page-fallback"].includes(mappingStatus)
        || (!hasSectionLocator && !hasPageLocator && !hasGroupedLocators)
        || !objective.description?.trim()) {
        return NextResponse.json({ error: "Objective has no valid, current-version source locator or description. Resolve its provenance before approval." }, { status: 409 });
      }
      const reviewedAt = new Date().toISOString();
      const nextProvenance = {
        ...provenance, mappingStatus: "verified", reviewStatus: "verified",
        reviewedAt, reviewedBy: user.id, reviewNote,
        reviewEvidence: {
          sourceDocumentId: version.source_document_id, documentHash: version.document_hash ?? null,
          sourceSection: provenance.sourceSection ?? null, sourcePage: provenance.sourcePage ?? null,
          sourceSections: sections, sourcePages: pages,
        },
      };
      const { data: updated, error: updateError } = await db.from("curriculum_objectives")
        .update({ status: "verified", provenance: nextProvenance })
        .eq("id", objectiveId).eq("status", "draft")
        .select("id, objective_key, title, status, provenance").maybeSingle();
      if (updateError) throw updateError;
      if (!updated) return NextResponse.json({ error: "This objective changed while you were reviewing it. Reload and try again." }, { status: 409 });
      return NextResponse.json({ success: true, objective: updated });
    }
    const knowledgeId = typeof body?.knowledgeId === "string" ? body.knowledgeId : "";
    const reviewNote = typeof body?.reviewNote === "string" ? body.reviewNote.trim().slice(0, 1000) : "";
    const sourceReviewed = body?.sourceReviewed === true;

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(knowledgeId)) {
      return NextResponse.json({ error: "A valid knowledge record ID is required." }, { status: 400 });
    }
    if (!sourceReviewed) {
      return NextResponse.json({ error: "Confirm that you checked the cited Cambridge source before approving." }, { status: 400 });
    }
    if (reviewNote.length < 12) {
      return NextResponse.json({ error: "Add a review note of at least 12 characters describing what you checked." }, { status: 400 });
    }

    const db = getAdminDatabase();
    const { data: record, error: recordError } = await db
      .from("curriculum_knowledge")
      .select("id, curriculum_version_id, source_document_id, knowledge_key, title, content, status, provenance, metadata")
      .eq("id", knowledgeId)
      .maybeSingle();
    if (recordError) throw recordError;
    if (!record) return NextResponse.json({ error: "Knowledge record not found." }, { status: 404 });
    if (record.status !== "draft") return NextResponse.json({ error: "Only draft knowledge records can be reviewed." }, { status: 409 });

    const { data: version, error: versionError } = await db
      .from("curriculum_versions")
      .select("id, source_document_id, document_hash")
      .eq("id", record.curriculum_version_id)
      .eq("syllabus_id", VERSION_SYLLABUS_ID)
      .eq("syllabus_version", VERSION_LABEL)
      .maybeSingle();
    if (versionError) throw versionError;
    if (!version || version.source_document_id !== record.source_document_id) {
      return NextResponse.json({ error: "This review endpoint only approves evidence belonging to the Cambridge 9618 2027–2029 source document." }, { status: 403 });
    }

    const provenance = record.provenance && typeof record.provenance === "object" ? record.provenance : {};
    if (!version.document_hash || provenance.documentHash !== version.document_hash) {
      return NextResponse.json({ error: "Knowledge evidence does not carry the current Cambridge PDF revision hash. Re-ingest or reconcile its provenance before approval." }, { status: 409 });
    }
    const mappingStatus = provenance.mappingStatus;
    const hasSourceLocator = [provenance.sourcePage, provenance.pdfPage].some(
      (value) => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)),
    );
    if (!record.content?.trim() || !hasSourceLocator || !["section-linked", "page-linked", "page-fallback"].includes(mappingStatus)) {
      return NextResponse.json({ error: "This record lacks a usable source locator or a supported source mapping. Resolve its provenance before approval." }, { status: 409 });
    }

    const reviewedAt = new Date().toISOString();
    const nextProvenance = {
      ...provenance,
      mappingStatus: "verified",
      reviewStatus: "verified",
      reviewedAt,
      reviewedBy: user.id,
      reviewNote,
      reviewEvidence: {
        sourceDocumentId: record.source_document_id,
        sourcePage: provenance.sourcePage ?? null,
        pdfPage: provenance.pdfPage ?? null,
        documentHash: provenance.documentHash ?? null,
      },
    };

    const { data: updated, error: updateError } = await db
      .from("curriculum_knowledge")
      .update({ status: "verified", provenance: nextProvenance })
      .eq("id", knowledgeId)
      .eq("status", "draft")
      .select("id, knowledge_key, title, kind, status, provenance")
      .maybeSingle();
    if (updateError) throw updateError;
    if (!updated) return NextResponse.json({ error: "This record changed while you were reviewing it. Reload and try again." }, { status: 409 });

    return NextResponse.json({ success: true, record: updated });
  } catch (error) {
    console.error("[curriculum-review] POST failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to approve curriculum evidence." },
      { status: 500 },
    );
  }
}
