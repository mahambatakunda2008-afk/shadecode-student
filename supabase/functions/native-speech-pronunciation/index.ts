import { createClient } from "npm:@supabase/supabase-js@2.103.3";

const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
  "cache-control": "no-store",
  "content-type": "application/json; charset=utf-8",
};
const MAX_BODY_BYTES = 12_000;
const LANGUAGES = new Set(["SHONA", "NDEBELE", "NDAU", "TONGA", "KALANGA", "ENGLISH"]);
const REGISTERS = new Set(["UNKNOWN", "FORMAL", "CONVERSATIONAL", "URBAN", "YOUTH", "ACADEMIC"]);
const RIGHTS_BASES = new Set(["TEXT_ONLY", "PUBLIC_LICENSE", "SPEAKER_CONSENTED"]);
const DECISIONS = new Set(["APPROVE", "REQUEST_CHANGES", "REJECT"]);
const RIGHTS_DECISIONS = new Set(["CLEARED", "RESTRICTED", "PENDING"]);
const WORD_RE = /^[\p{L}\p{M}\p{N}]+$/u;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}
function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\u0000/g, "").trim().slice(0, max) : "";
}
function secretFromJson(name: string): string {
  const raw = Deno.env.get(name);
  if (!raw) return "";
  try {
    const value = JSON.parse(raw);
    return typeof value?.default === "string" ? value.default : "";
  } catch {
    return "";
  }
}
function allowed(value: string, values: Set<string>): boolean {
  return values.has(value);
}
async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return null;
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return null;
  const parsed = JSON.parse(raw);
  return parsed && typeof parsed === "object" && !Array.isArray(parsed)
    ? parsed as Record<string, unknown>
    : null;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) return json({ error: "Sign in to continue." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = secretFromJson("SUPABASE_SECRET_KEYS") ||
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !serviceKey) {
    return json({ error: "Pronunciation review service is not configured." }, 503);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  try {
    const { data: { user }, error: authError } = await admin.auth.getUser(token);
    if (authError || !user || user.is_anonymous) return json({ error: "Invalid or expired session." }, 401);

    let body: Record<string, unknown> | null;
    try {
      body = await readBody(request);
    } catch {
      return json({ error: "Request body must be valid JSON." }, 400);
    }
    if (!body) return json({ error: "Request body is missing or too large." }, 413);

    const action = clean(body.action, 24);
    if (action === "submit") {
      const writtenForm = clean(body.writtenForm, 160);
      const engineForm = clean(body.engineForm, 160);
      const language = clean(body.language, 20);
      const register = clean(body.register, 24) || "UNKNOWN";
      const sourceReference = clean(body.sourceReference, 240);
      const rightsBasis = clean(body.rightsBasis, 24);
      const regionTags = Array.isArray(body.regionTags)
        ? body.regionTags.filter((x): x is string => typeof x === "string").map((x) => clean(x, 48))
        : [];
      if (!WORD_RE.test(writtenForm) || !engineForm || !LANGUAGES.has(language) ||
          !REGISTERS.has(register) || !sourceReference || !RIGHTS_BASES.has(rightsBasis) ||
          body.rightsAttested !== true || regionTags.length > 12 ||
          regionTags.some((x) => !x) || new Set(regionTags.map((x) => x.toLowerCase())).size !== regionTags.length) {
        return json({ error: "Contribution fields or rights attestation are invalid." }, 400);
      }

      const contributionId = typeof body.contributionId === "string" && UUID_RE.test(body.contributionId)
        ? body.contributionId
        : "";
      if (contributionId) {
        const { data: existing, error: loadError } = await admin
          .from("speech_pronunciation_contributions")
          .select("id, contributor_user_id, status, revision")
          .eq("id", contributionId)
          .eq("contributor_user_id", user.id)
          .maybeSingle();
        if (loadError) throw loadError;
        if (!existing || existing.status !== "NEEDS_CHANGES") {
          return json({ error: "Only your returned contribution can be revised." }, 409);
        }
        const { data: updated, error: updateError } = await admin
          .from("speech_pronunciation_contributions")
          .update({
            written_form: writtenForm,
            engine_form: engineForm,
            language,
            region_tags: regionTags,
            register,
            source_reference: sourceReference,
            rights_basis: rightsBasis,
            rights_attested_at: new Date().toISOString(),
            status: "SUBMITTED",
            revision: existing.revision + 1,
          })
          .eq("id", contributionId)
          .eq("contributor_user_id", user.id)
          .eq("revision", existing.revision)
          .select("id, status, revision, created_at, updated_at")
          .maybeSingle();
        if (updateError) throw updateError;
        if (!updated) return json({ error: "Contribution changed. Refresh and try again." }, 409);
        const { error: auditError } = await admin.from("speech_pronunciation_audit").insert({
          contribution_id: contributionId,
          actor_user_id: user.id,
          event_type: "RESUBMITTED",
          revision: updated.revision,
          detail_code: "CONTRIBUTOR_RIGHTS_ATTESTED",
        });
        if (auditError) throw auditError;
        return json({ contribution: updated }, 200);
      }

      const { data: inserted, error: insertError } = await admin
        .from("speech_pronunciation_contributions")
        .insert({
          contributor_user_id: user.id,
          written_form: writtenForm,
          engine_form: engineForm,
          language,
          region_tags: regionTags,
          register,
          source_reference: sourceReference,
          rights_basis: rightsBasis,
          rights_attested_at: new Date().toISOString(),
          status: "SUBMITTED",
          revision: 1,
        })
        .select("id, status, revision, created_at, updated_at")
        .single();
      if (insertError) throw insertError;
      const { error: auditError } = await admin.from("speech_pronunciation_audit").insert({
        contribution_id: inserted.id,
        actor_user_id: user.id,
        event_type: "SUBMITTED",
        revision: 1,
        detail_code: "CONTRIBUTOR_RIGHTS_ATTESTED",
      });
      if (auditError) throw auditError;
      return json({ contribution: inserted }, 201);
    }

    if (action === "list_mine") {
      const { data, error } = await admin.from("speech_pronunciation_contributions")
        .select("id, written_form, engine_form, language, region_tags, register, status, revision, created_at, updated_at")
        .eq("contributor_user_id", user.id)
        .order("updated_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return json({ contributions: data ?? [] });
    }

    if (action === "reviewer_queue") {
      const { data: reviewer, error: reviewerError } = await admin
        .from("speech_pronunciation_reviewers")
        .select("reviewer_code")
        .eq("user_id", user.id)
        .eq("active", true)
        .maybeSingle();
      if (reviewerError) throw reviewerError;
      if (!reviewer) return json({ error: "Reviewer access is not enabled for this account." }, 403);
      const { data, error } = await admin.from("speech_pronunciation_contributions")
        .select("id, written_form, engine_form, language, region_tags, register, source_reference, rights_basis, status, revision, created_at")
        .eq("status", "SUBMITTED")
        .neq("contributor_user_id", user.id)
        .order("created_at", { ascending: true })
        .limit(30);
      if (error) throw error;
      return json({ reviewerCode: reviewer.reviewer_code, contributions: data ?? [] });
    }

    if (action === "review") {
      const contributionId = clean(body.contributionId, 36);
      const decision = clean(body.decision, 24);
      const rightsDecision = clean(body.rightsDecision, 24);
      const noteCode = clean(body.noteCode, 48);
      if (!UUID_RE.test(contributionId) || !allowed(decision, DECISIONS) ||
          !allowed(rightsDecision, RIGHTS_DECISIONS) || !/^[a-z0-9_-]{3,48}$/i.test(noteCode)) {
        return json({ error: "Review fields are invalid." }, 400);
      }
      if (decision === "APPROVE" && rightsDecision !== "CLEARED") {
        return json({ error: "An approval requires explicit source-rights clearance." }, 400);
      }
      const { data: reviewer, error: reviewerError } = await admin
        .from("speech_pronunciation_reviewers")
        .select("reviewer_code")
        .eq("user_id", user.id)
        .eq("active", true)
        .maybeSingle();
      if (reviewerError) throw reviewerError;
      if (!reviewer) return json({ error: "Reviewer access is not enabled for this account." }, 403);

      const { data: contribution, error: contributionError } = await admin
        .from("speech_pronunciation_contributions")
        .select("id, contributor_user_id, status, revision")
        .eq("id", contributionId)
        .maybeSingle();
      if (contributionError) throw contributionError;
      if (!contribution || contribution.status !== "SUBMITTED") {
        return json({ error: "This contribution is no longer awaiting review." }, 409);
      }
      if (contribution.contributor_user_id === user.id) {
        return json({ error: "You cannot review your own contribution." }, 403);
      }
      const { error: insertError } = await admin.from("speech_pronunciation_reviews").insert({
        contribution_id: contributionId,
        revision: contribution.revision,
        reviewer_user_id: user.id,
        reviewer_code: reviewer.reviewer_code,
        decision,
        rights_decision: rightsDecision,
        note_code: noteCode,
      });
      if (insertError?.code === "23505") {
        return json({ error: "You have already reviewed this contribution revision." }, 409);
      }
      if (insertError) throw insertError;
      const { error: auditError } = await admin.from("speech_pronunciation_audit").insert({
        contribution_id: contributionId,
        actor_user_id: user.id,
        event_type: "REVIEWED",
        revision: contribution.revision,
        detail_code: decision + "_" + rightsDecision,
      });
      if (auditError) throw auditError;
      const { data: updated, error: updatedError } = await admin
        .from("speech_pronunciation_contributions")
        .select("id, status, revision, updated_at")
        .eq("id", contributionId)
        .single();
      if (updatedError) throw updatedError;
      return json({ contribution: updated });
    }

    return json({ error: "Unsupported action." }, 400);
  } catch (error) {
    console.error("[native-speech-pronunciation] request failed:", error instanceof Error ? error.message : "unknown");
    return json({ error: "Pronunciation service could not complete the request." }, 500);
  }
});
