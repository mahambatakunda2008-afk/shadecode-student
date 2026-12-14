import { createClient } from "npm:@supabase/supabase-js@2.103.3";
import { callGemini } from "../_shared/gemini.ts";

const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
  "cache-control": "no-store",
  "content-type": "application/json; charset=utf-8",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BLOCK_TYPES = new Set([
  "diagram", "objective", "map", "prior", "concept", "definition", "structure",
  "mechanism", "formula", "example", "comparison", "checkpoint", "misconception",
  "application", "exam", "mistake", "synthesis", "curiosity", "summary", "practice",
  "next", "tip",
]);
const DIAGRAMS = new Set([
  "coordinate-plane", "wave-shape", "force-pairs", "root-bracket", "unit-circle",
  "binary-place-values", "particle-model", "cell-structure", "flowchart", "series-circuit",
]);

function parseLesson(raw: string): { title: string; blocks: Array<Record<string, unknown>> } | null {
  const cleaned = raw.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim();
  const start = cleaned.indexOf("{");
  if (start < 0) return null;
  let depth = 0, inString = false, escaped = false, end = -1;
  for (let i = start; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) { end = i + 1; break; }
  }
  if (end < 0) return null;
  try {
    const value = JSON.parse(cleaned.slice(start, end));
    if (typeof value.title !== "string" || !value.title.trim() || !Array.isArray(value.blocks)) return null;
    if (value.blocks.length < 8 || value.blocks.length > 36) return null;
    const blocks: Array<Record<string, unknown>> = [];
    for (const rawBlock of value.blocks) {
      if (!rawBlock || typeof rawBlock !== "object") return null;
      const block = rawBlock as Record<string, unknown>;
      const type = typeof block.type === "string" ? block.type.trim().toLowerCase() : "";
      const content = typeof block.content === "string" ? block.content.trim() : "";
      if (!BLOCK_TYPES.has(type) || !content) return null;
      if (type === "diagram" ? !DIAGRAMS.has(content) : content.length < 30) return null;
      blocks.push({
        type,
        content,
        ...(typeof block.title === "string" ? { title: block.title.trim().slice(0, 180) } : {}),
        ...(typeof block.formula === "string" ? { formula: block.formula.slice(0, 2000) } : {}),
        ...(Array.isArray(block.options) ? { options: block.options.slice(0, 8) } : {}),
        ...(typeof block.answer === "string" ? { answer: block.answer.slice(0, 2000) } : {}),
      });
    }
    return { title: value.title.trim().slice(0, 255), blocks };
  } catch {
    return null;
  }
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) return json({ error: "Unauthorized" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json({ error: "Runtime authentication is not configured." }, 503);
  const supabase = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error || !user) return json({ error: "Unauthorized" }, 401);

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const id = typeof body?.id === "string" ? body.id : "";
  const subjectId = typeof body?.subjectId === "string" ? body.subjectId : "";
  const subject = typeof body?.subject === "string" ? body.subject.trim().slice(0, 120) : "";
  const topic = typeof body?.topic === "string" ? body.topic.trim().slice(0, 300) : "";
  const level = typeof body?.level === "string" ? body.level.trim().slice(0, 80) : "student";
  if (!UUID_RE.test(id) || !UUID_RE.test(subjectId) || !subject || !topic) {
    return json({ error: "invalid_lesson_request" }, 400);
  }

  const { data: allowed, error: limitError } = await supabase.rpc("consume_native_ai_generation_slot", { p_user_id: user.id });
  if (limitError) {
    console.error("[native-learn-generate] rate-limit check failed", limitError.message);
    return json({ error: "generation_temporarily_unavailable" }, 503);
  }
  if (allowed !== true) return json({ error: "rate_limited", retryAfterSeconds: 60 }, 429);

  const prompt = `You are Cortex, the teaching engine inside Shadecode Student, a personal academic operating system. Create a rigorous, student-facing lesson.

LEARNER
Subject: ${subject}
Topic: ${topic}
Study level: ${level || "student"}

TEACHING REQUIREMENTS
- Teach understanding, not memorisation. Build connected concepts and explain why each step works.
- Use worked examples with reasoning, checkpoints that require thought, common misconceptions, practical applications and a concise synthesis.
- Use 8-14 purposeful blocks for a focused topic. Do not pad content.
- Do not invent exam-board syllabus requirements, paper references, mark allocations or examiner claims. No verified curriculum source was supplied, so teach the topic as general academic material.
- For mathematics, show clear step-by-step working and use single-dollar LaTeX delimiters for expressions. Avoid ASCII slash fractions and caret powers in student-facing explanations.
- When a visual materially helps, use a diagram block whose content is exactly one of: coordinate-plane, wave-shape, force-pairs, root-bracket, unit-circle, binary-place-values, particle-model, cell-structure, flowchart, series-circuit. Otherwise omit diagram blocks.
- Return valid JSON only. No Markdown fences or commentary.

JSON SHAPE
{"title":"specific lesson title","blocks":[{"type":"objective|map|prior|concept|definition|structure|mechanism|formula|example|comparison|checkpoint|misconception|application|exam|mistake|synthesis|curiosity|summary|practice|next|tip|diagram","title":"short heading","content":"substantive teaching content"}]}`;

  const generated = await callGemini(prompt, {
    maxOutputTokens: 4200,
    temperature: 0.25,
    timeoutMs: 6500,
    maxElapsedMs: 22000,
  });
  if (!generated.ok) {
    const status = generated.reason === "not_configured" ? 503 : 502;
    return json({ error: "lesson_generation_failed", reason: generated.reason }, status);
  }

  const lesson = parseLesson(generated.text);
  if (!lesson) return json({ error: "lesson_quality_gate_rejected", reason: "invalid_lesson_structure" }, 502);

  return json({
    id,
    subjectId,
    topic,
    title: lesson.title,
    description: `A Cortex lesson on ${topic}`,
    difficulty: "medium",
    blocks: lesson.blocks,
    provider: "gemini",
    model: generated.model,
  });
});
