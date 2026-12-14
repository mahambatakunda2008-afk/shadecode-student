import { createClient } from "npm:@supabase/supabase-js@2";

const GENERAL = "general";
const SUBJECT_ALIASES: Record<string, string> = {
  maths: "Mathematics",
  numeracy: "Mathematics",
  science: "Integrated Science",
  "my world and discovery": "My World and Discovery",
  "movement and wellbeing": "Movement and Wellbeing",
  "information and communication technology": "ICT",
  english: "English Language",
  business: "Business Studies",
  discovery: "My World and Discovery",
  programming: "Programming / Coding",
  communication: "Communication Skills",
};

function normalizeSubjectKey(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().toLowerCase().replace(/&/g, "and")
    .replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
}

function canonicalizeSubjectName(value: string): string {
  const key = normalizeSubjectKey(value);
  return SUBJECT_ALIASES[key] ?? value.trim().replace(/\s+/g, " ");
}

function uniqueCanonical(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    if (typeof value !== "string") continue;
    const name = canonicalizeSubjectName(value);
    const key = normalizeSubjectKey(name);
    if (!key || key === GENERAL || seen.has(key)) continue;
    seen.add(key);
    result.push(name);
  }
  return result;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

Deno.serve(async (request: Request) => {
  if (request.method !== "GET") return json({ error: "Method not allowed." }, 405);

  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) return json({ error: "Unauthorized" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) return json({ error: "Supabase is not configured." }, 503);

  const supabase = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  try {
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) return json({ error: "Unauthorized" }, 401);

    const paperId = new URL(request.url).searchParams.get("paperId")?.trim() ?? "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(paperId)) {
      return json({ error: "Invalid paper identifier." }, 400);
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles").select("subjects").eq("id", user.id).maybeSingle();
    if (profileError) throw profileError;

    const canonicalSubjects = uniqueCanonical(profile?.subjects);
    const { data: catalog, error: catalogError } = await supabase
      .from("subjects").select("id, name").eq("user_id", user.id).order("name", { ascending: true });
    if (catalogError) throw catalogError;

    const catalogByName = new Map(
      (catalog ?? [])
        .filter((subject) => subject.name && normalizeSubjectKey(subject.name) !== GENERAL)
        .map((subject) => [normalizeSubjectKey(canonicalizeSubjectName(subject.name)), subject]),
    );
    const learnerSubjects = canonicalSubjects
      .map((name) => catalogByName.get(normalizeSubjectKey(name)))
      .filter((subject): subject is NonNullable<typeof subject> => Boolean(subject));

    if (learnerSubjects.length === 0) {
      return json({ error: "Choose your subjects before opening past papers.", code: "SUBJECT_NOT_ALLOWED" }, 409);
    }

    const { data: paper, error: paperError } = await supabase
      .from("past_papers")
      .select("id, syllabus_id, file_path, level, session, year, paper_number, variant, kind")
      .eq("id", paperId).maybeSingle();
    if (paperError) throw paperError;
    if (!paper) return json({ error: "Paper not found" }, 404);

    const { data: syllabus, error: syllabusError } = await supabase
      .from("syllabi").select("subject").eq("id", paper.syllabus_id).maybeSingle();
    if (syllabusError) throw syllabusError;

    const allowedKeys = new Set(learnerSubjects.map((subject) => normalizeSubjectKey(subject.name)));
    if (!syllabus || !allowedKeys.has(normalizeSubjectKey(syllabus.subject))) {
      return json({ error: "That paper is not available for your selected subjects.", code: "SUBJECT_NOT_ALLOWED" }, 403);
    }

    const { data: signed, error: signedError } = await supabase.storage
      .from("past-papers").createSignedUrl(paper.file_path, 600);
    if (signedError || !signed?.signedUrl) {
      return json({ error: "Could not prepare the paper file." }, 502);
    }

    return json({ paper, signedUrl: signed.signedUrl });
  } catch (error) {
    console.error("[native-exam-paper]", error);
    return json({ error: error instanceof Error ? error.message : "Could not open this paper." }, 500);
  }
});
