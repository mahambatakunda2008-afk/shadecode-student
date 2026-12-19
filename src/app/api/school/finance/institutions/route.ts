import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const institutionId = new URL(request.url).searchParams.get("institutionId");
  if (institutionId) {
    if (!UUID.test(institutionId)) return NextResponse.json({ error: "Invalid institutionId" }, { status: 400 });
    const { data, error } = await supabase.rpc("list_authorized_institution_members", { p_institution_id: institutionId });
    if (error) {
      const status = error.code === "42501" ? 403 : error.code === "P0002" ? 404 : 400;
      return NextResponse.json({ error: error.message }, { status });
    }
    const learners = (data ?? [])
      .filter((member: { membership_role: string; status: string }) => member.membership_role === "student" && member.status === "active")
      .map((member: { user_id: string; display_name: string | null; username: string | null }) => ({
        id: member.user_id,
        name: member.display_name || member.username || "Student",
      }));
    return NextResponse.json({ learners });
  }

  const { data, error } = await supabase.rpc("list_my_school_finance_institutions");
  if (error) return NextResponse.json({ error: error.message }, { status: error.code === "42501" ? 403 : 400 });
  return NextResponse.json({ institutions: data ?? [] });
}
