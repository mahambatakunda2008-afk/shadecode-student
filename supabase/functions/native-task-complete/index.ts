import { createClient } from "npm:@supabase/supabase-js@2";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function hashLane(input: string, seed: bigint): bigint {
  let hash = seed;
  const prime = 1099511628211n;
  const mask = 0xffffffffffffffffn;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= BigInt(input.charCodeAt(index));
    hash = (hash * prime) & mask;
  }
  return hash;
}

function toHex(value: bigint): string {
  return value.toString(16).padStart(16, "0");
}

function canonicalEventId(userId: string, source: string, sourceEventId: string, syllabusId?: string): string {
  const separator = String.fromCharCode(0);
  const base = [userId, source, sourceEventId].join(separator);
  const input = syllabusId ? `${base}${separator}${syllabusId}` : base;
  return `le_${toHex(hashLane(input, 14695981039346656037n))}${toHex(hashLane(`shadecode:event:${input}`, 1099511628211n))}`;
}

type CurriculumIdentity = {
  boardId: string; qualificationId: string; level: string; subjectId: string;
  syllabusId: string; syllabusVersion: string; paperOrComponentId?: string; examSession?: string;
};

function normalizeIdentity(value: unknown): CurriculumIdentity | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const required = ["boardId", "qualificationId", "level", "subjectId", "syllabusId", "syllabusVersion"];
  if (required.some((key) => typeof row[key] !== "string" || !(row[key] as string).trim())) return null;
  return {
    boardId: (row.boardId as string).trim(),
    qualificationId: (row.qualificationId as string).trim(),
    level: (row.level as string).trim(),
    subjectId: (row.subjectId as string).trim(),
    syllabusId: (row.syllabusId as string).trim(),
    syllabusVersion: (row.syllabusVersion as string).trim(),
    paperOrComponentId: typeof row.paperOrComponentId === "string" && row.paperOrComponentId.trim() ? row.paperOrComponentId.trim() : undefined,
    examSession: typeof row.examSession === "string" && row.examSession.trim() ? row.examSession.trim() : undefined,
  };
}

async function resolveVerifiedSyllabusId(supabase: ReturnType<typeof createClient>, identity: CurriculumIdentity): Promise<string | undefined> {
  // The live curriculum resolver's version records do not carry examSession;
  // an explicit session therefore cannot pass its exact identity check.
  if (identity.examSession) return undefined;
  const { data: versions, error: versionError } = await supabase.from("curriculum_versions")
    .select("id,status,effective_from,effective_to,paper_component")
    .eq("board_id", identity.boardId)
    .eq("qualification_id", identity.qualificationId)
    .eq("syllabus_id", identity.syllabusId)
    .eq("syllabus_version", identity.syllabusVersion)
    .eq("subject_id", identity.subjectId);
  if (versionError) throw versionError;
  const today = new Date().toISOString().slice(0, 10);
  const versionIds = (versions ?? []).filter((row) =>
    row.status === "verified" &&
    (!row.effective_from || today >= row.effective_from) &&
    (!row.effective_to || today <= row.effective_to) &&
    (!identity.paperOrComponentId || row.paper_component === identity.paperOrComponentId)
  ).map((row) => row.id);
  if (!versionIds.length) return undefined;

  const [objectives, coverage, knowledge] = await Promise.all([
    supabase.from("curriculum_objectives").select("id,status,education_level,paper_component").in("curriculum_version_id", versionIds),
    supabase.from("curriculum_coverage_checks").select("dimension,status").in("curriculum_version_id", versionIds),
    supabase.from("curriculum_knowledge").select("kind,status,provenance,board_id,qualification_id,level,syllabus_id,syllabus_version,subject_id,paper_component_id")
      .eq("board_id", identity.boardId).eq("qualification_id", identity.qualificationId)
      .eq("level", identity.level).eq("syllabus_id", identity.syllabusId)
      .eq("syllabus_version", identity.syllabusVersion).eq("subject_id", identity.subjectId),
  ]);
  if (objectives.error) throw objectives.error;
  if (coverage.error) throw coverage.error;
  if (knowledge.error) throw knowledge.error;

  const hasVerifiedObjective = (objectives.data ?? []).some((row) =>
    row.status === "verified" &&
    !(identity.level === "as_level" && row.education_level === "a_level") &&
    (!identity.paperOrComponentId || (typeof row.paper_component === "string" ? row.paper_component : identity.paperOrComponentId) === identity.paperOrComponentId)
  );
  if (!hasVerifiedObjective) return undefined;

  const requiredDimensions = [
    "identity", "source", "document", "structure", "scope", "objectives", "content_scope",
    "competencies", "skills", "prerequisites", "progression", "assessment_objectives",
    "assessment_structure", "paper_components", "assessment_weightings", "examination_format",
    "practical_requirements", "project_requirements", "coursework_requirements", "terminology",
    "constraints", "guidance", "resources", "change_history", "provenance",
  ];
  const coverageByDimension = new Map((coverage.data ?? []).map((row) => [row.dimension, row.status]));
  if (requiredDimensions.some((dimension) => {
    const status = coverageByDimension.get(dimension);
    return status !== "verified" && status !== "not_applicable";
  })) return undefined;

  const requiredKinds = ["topic", "content_scope", "assessment_requirement", "paper_component", "skill", "terminology"];
  const verifiedKinds = new Set((knowledge.data ?? []).filter((row) =>
    row.status === "verified" &&
    row.provenance && typeof row.provenance === "object" &&
    (row.provenance as Record<string, unknown>).mappingStatus === "verified" &&
    (!identity.paperOrComponentId || row.paper_component_id === identity.paperOrComponentId)
  ).map((row) => row.kind));
  if (requiredKinds.some((kind) => !verifiedKinds.has(kind))) return undefined;

  return identity.syllabusId;
}

Deno.serve(async (request: Request) => {
  if (request.method !== "PUT") return json({ error: "Method not allowed." }, 405);

  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) return json({ error: "Unauthorized" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) return json({ error: "Task service is not configured." }, 503);

  const supabase = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  try {
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) return json({ error: "Invalid or expired session." }, 401);

    const taskId = new URL(request.url).searchParams.get("taskId")?.trim() ?? "";
    if (!UUID_RE.test(taskId)) return json({ error: "Invalid task identifier." }, 400);

    const { data: updatedTask, error: updateError } = await supabase
      .from("tasks")
      .update({ completed: true, completed_at: new Date().toISOString() })
      .eq("id", taskId)
      .eq("user_id", user.id)
      .select()
      .maybeSingle();

    if (updateError) {
      console.error("[native-task-complete] task update failed:", updateError);
      return json({ error: "Failed to complete task." }, 500);
    }
    if (!updatedTask) return json({ error: "Task not found or unauthorized to update." }, 404);

    const { data: profile, error: profileError } = await supabase
      .from("profiles").select("curriculum_subjects").eq("id", user.id).maybeSingle();

    if (!profileError) {
      const identities = Array.isArray(profile?.curriculum_subjects)
        ? profile.curriculum_subjects.map(normalizeIdentity).filter((item): item is CurriculumIdentity => item !== null)
        : [];
      const syllabusId = identities.length === 1
        ? await resolveVerifiedSyllabusId(supabase, identities[0]).catch((error) => {
            console.error("[native-task-complete] curriculum resolution failed:", error);
            return undefined;
          })
        : undefined;
      const sourceEventId = `task-complete:${updatedTask.id}`;
      const event = {
        eventId: canonicalEventId(user.id, "tasks", sourceEventId, syllabusId),
        userId: user.id,
        kind: "task_completed",
        occurredAt: new Date().toISOString(),
        source: "tasks",
        sourceEventId,
        ...(syllabusId ? { syllabusId } : {}),
        entityId: updatedTask.id,
        metadata: { title: updatedTask.title ?? null },
      };

      const { error: eventError } = await supabase.rpc("insert_canonical_cortex_event", {
        p_user_id: user.id,
        p_event: event,
      });
      if (eventError) console.error("[native-task-complete] Cortex event persistence failed:", eventError);
    } else {
      console.error("[native-task-complete] learner curriculum lookup failed:", profileError);
    }

    return json(updatedTask);
  } catch (error) {
    console.error("[native-task-complete]", error);
    return json({ error: error instanceof Error ? error.message : "Unable to complete task." }, 500);
  }
});