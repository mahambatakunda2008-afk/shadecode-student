import { withSupabase } from "npm:@supabase/server@1";
import {
  filterPendingSpeechPronunciationRevisions,
  validateSpeechPronunciationReview,
  validateSpeechPronunciationSubmission,
} from "./policy.ts";

const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
  "cache-control": "no-store",
  "content-type": "application/json; charset=utf-8",
};
const MAX_BODY_BYTES = 12_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}
function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\u0000/g, "").trim().slice(0, max) : "";
}
async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return null;
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const parsed = JSON.parse(new TextDecoder().decode(bytes));
  return parsed && typeof parsed === "object" && !Array.isArray(parsed)
    ? parsed as Record<string, unknown>
    : null;
}

const authenticatedHandler = withSupabase({ auth: "user" }, async (request, ctx) => {
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const { data: { user }, error: authError } = await ctx.supabase.auth.getUser();
  if (authError || !user || user.is_anonymous) return json({ error: "Invalid or expired session." }, 401);
  const admin = ctx.supabaseAdmin;

  try {
    let body: Record<string, unknown> | null;
    try {
      body = await readBody(request);
    } catch {
      return json({ error: "Request body must be valid JSON." }, 400);
    }
    if (!body) return json({ error: "Request body is missing or too large." }, 413);

    const action = clean(body.action, 24);
    if (action === "submit") {
      const parsedSubmission = validateSpeechPronunciationSubmission(body);
      if (!parsedSubmission.ok) return json({ error: parsedSubmission.error }, 400);
      const {
        writtenForm, engineForm, language, register,
        sourceReference, rightsBasis, regionTags,
      } = parsedSubmission.value;
      if (body.contributionId !== undefined &&
          (typeof body.contributionId !== "string" || !UUID_RE.test(body.contributionId))) {
        return json({ error: "Contribution ID is invalid." }, 400);
      }
      const contributionId = typeof body.contributionId === "string" ? body.contributionId : "";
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
      const { data: submitAllowed, error: submitQuotaError } = await admin.rpc(
        "consume_speech_pronunciation_quota",
        { p_user_id: user.id, p_action: "submit" },
      );
      if (submitQuotaError) throw submitQuotaError;
      if (submitAllowed !== true) {
        return json({ error: "Submission limit reached. Try again after the rolling hourly window resets." }, 429);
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
          .eq("status", "NEEDS_CHANGES")
          .select("id, status, revision, created_at, updated_at")
          .maybeSingle();
        if (updateError) throw updateError;
        if (!updated) return json({ error: "Contribution changed. Refresh and try again." }, 409);
        return json({ contribution: updated }, 200);
      }

      const { data: submitAllowed, error: submitQuotaError } = await admin.rpc(
        "consume_speech_pronunciation_quota",
        { p_user_id: user.id, p_action: "submit" },
      );
      if (submitQuotaError) throw submitQuotaError;
      if (submitAllowed !== true) {
        return json({ error: "Submission limit reached. Try again after the rolling hourly window resets." }, 429);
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
      const queue = data ?? [];
      const ids = queue.map((item) => item.id);
      const { data: existingReviews, error: existingReviewError } = ids.length
        ? await admin.from("speech_pronunciation_reviews")
          .select("contribution_id, revision")
          .eq("reviewer_user_id", user.id)
          .in("contribution_id", ids)
        : { data: [], error: null };
      if (existingReviewError) throw existingReviewError;
      const pending = filterPendingSpeechPronunciationRevisions(queue, existingReviews ?? []);
      return json({ reviewerCode: reviewer.reviewer_code, contributions: pending });
    }

    if (action === "review") {
      const parsedReview = validateSpeechPronunciationReview(body);
      if (!parsedReview.ok) return json({ error: parsedReview.error }, 400);
      const { contributionId, decision, rightsDecision, noteCode } = parsedReview.value;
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
      const { data: priorReview, error: priorReviewError } = await admin
        .from("speech_pronunciation_reviews")
        .select("id")
        .eq("contribution_id", contributionId)
        .eq("revision", contribution.revision)
        .eq("reviewer_user_id", user.id)
        .maybeSingle();
      if (priorReviewError) throw priorReviewError;
      if (priorReview) {
        return json({ error: "You have already reviewed this contribution revision." }, 409);
      }
      const { data: reviewAllowed, error: reviewQuotaError } = await admin.rpc(
        "consume_speech_pronunciation_quota",
        { p_user_id: user.id, p_action: "review" },
      );
      if (reviewQuotaError) throw reviewQuotaError;
      if (reviewAllowed !== true) {
        return json({ error: "Review limit reached. Try again after the rolling hourly window resets." }, 429);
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

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  return authenticatedHandler(request);
});
