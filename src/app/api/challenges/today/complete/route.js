import { createServerClient } from "@/lib/supabaseClient";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
    const body = await req.json();
    const challengeId = typeof body?.challengeId === "string" ? body.challengeId : "";

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(challengeId)) {
      return Response.json({ error: "A valid challenge ID is required" }, { status: 400 });
    }

    const authClient = await createSupabaseServerClient();
    const { data: claimsData, error: authError } = await authClient.auth.getClaims();
    const userId = typeof claimsData?.claims?.sub === "string" ? claimsData.claims.sub : null;

    if (authError || !userId) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const supabase = createServerClient();

    // Check ownership before invoking the service-role-only atomic function.
    const { data: ownedRows, error: ownershipError } = await supabase
      .from("daily_challenges")
      .select("id")
      .eq("id", challengeId)
      .eq("user_id", userId)
      .limit(1);

    if (ownershipError) throw ownershipError;
    const ownedChallenge = ownedRows?.[0] ?? null;
    if (!ownedChallenge) {
      return Response.json({ error: "Challenge not found" }, { status: 404 });
    }

    // The database function locks the row and awards XP in the same
    // transaction, so parallel completion requests cannot farm XP.
    const { data, error } = await supabase.rpc("complete_daily_challenge", {
      p_challenge_id: challengeId,
    });

    if (error) throw error;
    const result = Array.isArray(data) ? data[0] : data;

    if (!result?.success) {
      return Response.json({ error: "Challenge not found" }, { status: 404 });
    }

    return Response.json({
      success: true,
      already_completed: result.already_completed === true,
      xp_awarded: result.xp_awarded ?? 0,
      total_xp: result.total_xp ?? null,
      level: result.level ?? null,
      challenge_completed: true,
    });
  } catch (err) {
    console.error("[daily-challenge] completion failed:", err);
    return Response.json({ error: "Failed to complete challenge" }, { status: 500 });
  }
}
