import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (request.method !== "POST" && request.method !== "GET") {
    return json({ error: "Method not allowed." }, 405);
  }

  const authorization = request.headers.get("authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return json({ error: "Authentication required." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) {
    return json({ error: "Deletion request service is not configured." }, 503);
  }

  const supabase = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  // Verify the bearer token against Auth before reading or creating a request.
  const { data: authData, error: authError } = await supabase.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "Authentication required." }, 401);

  if (request.method === "GET") {
    // RLS remains the database authority. The explicit owner predicate narrows
    // the query further and keeps this endpoint safe for Web and native clients.
    const { data, error } = await supabase
      .from("account_deletion_requests")
      .select("request_id,status,requested_at,updated_at,completed_at,review_reason")
      .eq("user_id", authData.user.id)
      .order("requested_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error("[account-deletion] Status lookup failed:", error.message);
      return json({ error: "Could not retrieve deletion status." }, 503);
    }

    return json({
      status: data?.status ?? "none",
      request: data ?? null,
      deletion_started: false,
    });
  }

  const { data, error } = await supabase.rpc("request_account_deletion");
  if (error) {
    if (error.code === "42501") {
      return json({ error: "Please sign in again before requesting account deletion." }, 403);
    }
    if (error.code === "PZ001") {
      return json({ error: "A deletion request was submitted recently. Please wait before submitting another." }, 429);
    }
    if (error.code === "P0001") {
      return json({ error: "This account is already frozen. Contact support for recovery." }, 409);
    }
    console.error("[account-deletion] Request intake failed:", error.message);
    return json({ error: "Could not record the deletion request." }, 503);
  }

  const requestRow = Array.isArray(data) ? data[0] : null;
  if (!requestRow?.request_id || !requestRow?.status) {
    console.error("[account-deletion] Request intake returned an invalid result.");
    return json({ error: "Could not confirm the deletion request." }, 503);
  }

  // Intake only records intent. The triage worker can hold a request for review,
  // but neither endpoint starts destructive deletion.
  return json({
    request_id: requestRow.request_id,
    status: requestRow.status,
    requested_at: requestRow.requested_at,
    deletion_started: false,
  }, 202);
});
