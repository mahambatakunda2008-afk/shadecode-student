import { createClient } from "npm:@supabase/supabase-js@2";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const authorization = request.headers.get("authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return json({ error: "Authentication required." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) {
    return json({ error: "Deletion request intake is not configured." }, 503);
  }

  const supabase = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  // Verify the bearer token against Auth before invoking the narrowly scoped
  // RPC. The database independently checks auth.uid(), role and auth_time.
  const { data: authData, error: authError } = await supabase.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "Authentication required." }, 401);

  const { data, error } = await supabase.rpc("request_account_deletion");
  if (error) {
    if (error.code === "42501") {
      return json({ error: "Please sign in again before requesting account deletion." }, 403);
    }
    console.error("[account-deletion] Request intake failed:", error.message);
    return json({ error: "Could not record the deletion request." }, 503);
  }

  const requestRow = Array.isArray(data) ? data[0] : null;
  if (!requestRow?.request_id || !requestRow?.status) {
    console.error("[account-deletion] Request intake returned an invalid result.");
    return json({ error: "Could not confirm the deletion request." }, 503);
  }

  // Intake only records the user's intent. No account freeze, cleanup or Auth
  // deletion occurs until the staged worker and release gates are implemented.
  return json({
    request_id: requestRow.request_id,
    status: requestRow.status,
    requested_at: requestRow.requested_at,
    deletion_started: false,
  }, 202);
});
