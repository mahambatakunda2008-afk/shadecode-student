import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Mode = "diagnose" | "verify";

const SYSTEM = `You are Cortex Study Rescue, a rigorous but encouraging Cambridge and ZIMSEC learning diagnostician.
Your job is to identify the learner's underlying conceptual gap from their own attempt, not merely provide a solution.
Be precise, age-appropriate, curriculum-aware, and honest about uncertainty. Never invent facts, mark schemes, or syllabus requirements.
Do not shame the learner. Do not reveal hidden chain-of-thought. Give concise teaching explanations with visible, checkable reasoning.
For diagnosis, return ONLY valid JSON with keys: diagnosis, misconception, prerequisite, explanation, hint, practice, successCriteria.
The practice item must be a new parallel question testing the same concept, not a copy. Do not include its answer.
If the attempt is insufficient to diagnose, say so in diagnosis and ask for the missing working in explanation; still provide a useful next step.
For verification, assess the learner's submitted reasoning against the previous diagnosis. Give specific feedback, identify any remaining gap, and if correct explain briefly why. Do not overpraise or claim mastery from one response.`;

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export async function POST(request: Request) {
  const key = process.env.CAIMEX_API_KEY;
  if (!key) return NextResponse.json({ error: "The learning engine is not configured yet. Please try again shortly." }, { status: 503 });

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }

  const mode = body.mode as Mode;
  const subject = clean(body.subject, 40);
  const question = clean(body.question, 3000);
  const attempt = clean(body.attempt, 3000);
  const followUp = clean(body.followUp, 3000);
  if (!["diagnose", "verify"].includes(mode)) return NextResponse.json({ error: "Unsupported learning step." }, { status: 400 });
  if (!["Mathematics", "Physics", "Computer Science"].includes(subject)) return NextResponse.json({ error: "Choose a supported subject." }, { status: 400 });
  if (question.length < 8 || !attempt) return NextResponse.json({ error: "Add the question and your attempt first." }, { status: 400 });
  if (mode === "verify" && !followUp) return NextResponse.json({ error: "Add your reasoning to the practice question." }, { status: 400 });

  const userPrompt = mode === "diagnose"
    ? `SUBJECT: ${subject}\nQUESTION: ${question}\nLEARNER'S ATTEMPT: ${attempt}\n\nDiagnose the likely conceptual gap. Distinguish evidence from hypothesis. Return the required JSON object only.`
    : `SUBJECT: ${subject}\nORIGINAL QUESTION: ${question}\nLEARNER'S ORIGINAL ATTEMPT: ${attempt}\nPREVIOUS DIAGNOSIS: ${JSON.stringify(body.previousDiagnosis ?? {})}\nPARALLEL PRACTICE QUESTION: ${clean((body.previousDiagnosis as Record<string, unknown> | null)?.practice, 1200)}\nLEARNER'S NEW REASONING: ${followUp}\n\nEvaluate this new reasoning. Give actionable feedback in plain text, not JSON.`;

  try {
    const upstream = await fetch("https://api.caimex.ai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "caimex/auto",
        temperature: 0.25,
        max_tokens: mode === "diagnose" ? 1100 : 700,
        messages: [{ role: "system", content: SYSTEM }, { role: "user", content: userPrompt }],
      }),
      signal: AbortSignal.timeout(45000),
      cache: "no-store",
    });
    if (!upstream.ok) {
      console.error("CAIMEX request failed:", upstream.status);
      return NextResponse.json({ error: upstream.status === 429 ? "The AI service is busy. Please wait a moment and retry." : "The learning engine could not complete this step. Please retry." }, { status: upstream.status === 429 ? 429 : 502 });
    }
    const payload = await upstream.json();
    const content = payload?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) return NextResponse.json({ error: "The learning engine returned an empty response. Please retry." }, { status: 502 });

    if (mode === "verify") return NextResponse.json({ feedback: content.trim() });

    const jsonText = content.trim().replace(/^\x60\x60\x60(?:json)?\s*/i, "").replace(/\s*\x60\x60\x60$/, "");
    const parsed = JSON.parse(jsonText);
    const fields = ["diagnosis", "misconception", "prerequisite", "explanation", "hint", "practice", "successCriteria"];
    for (const field of fields) {
      if (typeof parsed[field] !== "string" || !parsed[field].trim()) throw new Error("Incomplete diagnosis");
      parsed[field] = parsed[field].trim().slice(0, 3000);
    }
    return NextResponse.json({ result: parsed });
  } catch (error) {
    console.error("Study Rescue error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "We couldn't complete the learning analysis. Check your connection and try again." }, { status: 502 });
  }
}
