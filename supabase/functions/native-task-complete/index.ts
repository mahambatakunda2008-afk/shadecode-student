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

function normalizeIdentity(value: unknown): { syllabusId?: string } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const required = ["boardId", "qualificationId", "level", "subjectId"];
  if (required.some((key) => typeof row[key] !== "string" || !(row[key] as string).trim())) return null;
  return {
    syllabusId: typeof row.syllabusId === "string" && row.syllabusId.trim() ? row.syllabusId.trim() : undefined,
  };
}

Deno.serve(async (request: Request) => {
  if (request.method !== "PUT") return json({ error: "Method not allowed." }, 405);

  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.match(/^Bearer\\s+(.+)$/i)?.[1]?.trim();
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

    // Match the existing server emitter: use a syllabus ID only when the
    // learner has exactly one valid curriculum identity.
    const { data: profile, error: profileError } = await supabase
      .from("profiles").select("curriculum_subjects").eq("id", user.id).maybeSingle();

    if (!profileError) {
      const identities = Array.isArray(profile?.curriculum_subjects)
        ? profile.curriculum_subjects.map(normalizeIdentity).filter((item): item is { syllabusId?: string } => item !== null)
        : [];
      const syllabusId = identities.length === 1 ? identities[0].syllabusId : undefined;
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
