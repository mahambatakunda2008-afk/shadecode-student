import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROLES = new Set(["student", "teacher", "tutor", "administrator", "staff", "content_author"]);
const GROUP_TYPES = new Set(["class", "cohort", "department", "programme", "course", "club", "study_group", "other"]);

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function rpcStatus(code?: string) {
  if (code === "42501") return 403;
  if (code === "P0002") return 404;
  if (code === "23505") return 409;
  return 400;
}

export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return jsonError("Authentication required", 401);

  const params = new URL(request.url).searchParams;
  const institutionId = params.get("institutionId");
  if (!institutionId || !UUID.test(institutionId)) return jsonError("A valid institutionId is required");

  const { data: institutions, error: institutionError } = await supabase.rpc("list_my_school_finance_institutions");
  if (institutionError) return jsonError(institutionError.message, rpcStatus(institutionError.code));
  if (!(institutions ?? []).some((item: { institution_id: string }) => item.institution_id === institutionId)) {
    return jsonError("Active school administration membership required", 403);
  }

  const groupId = params.get("groupId");
  if (groupId) {
    if (!UUID.test(groupId)) return jsonError("Invalid groupId");
    const { data, error } = await supabase.rpc("list_authorized_group_members", {
      p_group_id: groupId,
    });
    if (error) return jsonError(error.message, rpcStatus(error.code));
    return NextResponse.json({ members: data ?? [] });
  }

  const [{ data: groups, error: groupError }, { data: members, error: memberError }] = await Promise.all([
    supabase.rpc("list_authorized_institution_groups", { p_institution_id: institutionId }),
    supabase.rpc("list_authorized_institution_members", { p_institution_id: institutionId }),
  ]);
  if (groupError) return jsonError(groupError.message, rpcStatus(groupError.code));
  if (memberError) return jsonError(memberError.message, rpcStatus(memberError.code));
  return NextResponse.json({ groups: groups ?? [], members: members ?? [] });
}

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return jsonError("Authentication required", 401);

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return jsonError("Request body must be valid JSON");
  }

  const action = body.action;
  const institutionId = body.institutionId;
  if (typeof institutionId !== "string" || !UUID.test(institutionId)) {
    return jsonError("A valid institutionId is required");
  }

  // This list is only a routing guard. Every mutation is independently authorized
  // again inside its SECURITY DEFINER database function.
  const { data: institutions, error: institutionError } = await supabase.rpc("list_my_school_finance_institutions");
  if (institutionError) return jsonError(institutionError.message, rpcStatus(institutionError.code));
  if (!(institutions ?? []).some((item: { institution_id: string }) => item.institution_id === institutionId)) {
    return jsonError("Active school administration membership required", 403);
  }

  if (action === "search_user") {
    const query = typeof body.query === "string" ? body.query.trim() : "";
    if (query.length < 3 || query.length > 120) return jsonError("Search must contain 3 to 120 characters");
    const { data, error } = await supabase.rpc("search_institution_user_directory", {
      p_institution_id: institutionId,
      p_query: query,
    });
    if (error) return jsonError(error.message, rpcStatus(error.code));
    return NextResponse.json({ users: data ?? [] });
  }

  if (action === "add_member") {
    const userId = body.userId;
    const role = body.role;
    if (typeof userId !== "string" || !UUID.test(userId)) return jsonError("A valid userId is required");
    if (typeof role !== "string" || !ROLES.has(role)) return jsonError("Unsupported institution role");
    const { error } = await supabase.rpc("set_institution_member", {
      p_institution_id: institutionId,
      p_user_id: userId,
      p_membership_role: role,
      p_status: "active",
    });
    if (error) return jsonError(error.message, rpcStatus(error.code));
    return NextResponse.json({ success: true });
  }

  if (action === "create_group") {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const groupType = body.groupType;
    const parentGroupId = body.parentGroupId ?? null;
    if (name.length < 2 || name.length > 100) return jsonError("Group name must contain 2 to 100 characters");
    if (typeof groupType !== "string" || !GROUP_TYPES.has(groupType)) return jsonError("Unsupported group type");
    if (parentGroupId !== null && (typeof parentGroupId !== "string" || !UUID.test(parentGroupId))) {
      return jsonError("Invalid parentGroupId");
    }
    const { data, error } = await supabase.rpc("create_institution_group", {
      p_institution_id: institutionId,
      p_name: name,
      p_group_type: groupType,
      p_parent_group_id: parentGroupId,
    });
    if (error) return jsonError(error.message, rpcStatus(error.code));
    return NextResponse.json({ groupId: data });
  }

  if (action === "assign_group_member") {
    const groupId = body.groupId;
    const userId = body.userId;
    const role = body.role;
    if (typeof groupId !== "string" || !UUID.test(groupId)) return jsonError("A valid groupId is required");
    if (typeof userId !== "string" || !UUID.test(userId)) return jsonError("A valid userId is required");
    if (typeof role !== "string" || !ROLES.has(role) || role === "content_author") {
      return jsonError("Unsupported group role");
    }
    const { error } = await supabase.rpc("set_institution_group_member", {
      p_institution_id: institutionId,
      p_group_id: groupId,
      p_user_id: userId,
      p_membership_role: role,
      p_status: "active",
    });
    if (error) return jsonError(error.message, rpcStatus(error.code));
    return NextResponse.json({ success: true });
  }

  return jsonError("Unsupported administration action");
}
