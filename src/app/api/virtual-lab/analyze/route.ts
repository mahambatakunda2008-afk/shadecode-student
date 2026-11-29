import { NextResponse } from "next/server";
import { getUserIdFromRequest } from "@/lib/auth/rbac";
import { applyRateLimit, aiEndpointLimiter } from "@/lib/rate-limit/limiter";
import { executeCortexText } from "@/lib/cortex/runtime/execution";
import { repairAndParseJSON } from "@/lib/ai/parseJson";
import { buildVirtualLabAnalysisPrompt, isValidVirtualLabAnalysis } from "@/lib/virtual-lab/analysis";
import { resolvePublishedVirtualLabActivity } from "@/lib/virtual-lab/server-catalog";
import { isValidVirtualLabAttempt } from "@/lib/virtual-lab/attempts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function bad(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function POST(request: Request) {
  const userId = await getUserIdFromRequest(request);
  if (!userId) return bad("Authentication required", 401);

  const rateLimit = await applyRateLimit(request, aiEndpointLimiter);
  if (rateLimit) return rateLimit;

  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 40_000) return bad("Analysis request is too large", 413);
    body = JSON.parse(raw);
  } catch {
    return bad("Invalid JSON request");
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) return bad("Activity and attempt are required");
  const { activityId, activityVersion, attempt } = body as Record<string, unknown>;
  if (typeof activityId !== "string" || !activityId.trim() ||
      !Number.isInteger(activityVersion) || (activityVersion as number) < 1) {
    return bad("A valid activity id and version are required");
  }
  if (!isValidVirtualLabAttempt(attempt)) return bad("The Virtual Lab attempt is invalid");
  if (attempt.ownerId !== userId) return bad("Attempt does not belong to the authenticated student", 403);
  if (attempt.activityId !== activityId || attempt.activityVersion !== activityVersion) return bad("Attempt and requested activity versions do not match", 409);

  // Curriculum and safety instructions must come from trusted server-owned content,
  // never from a client-editable activity object.
  const activity = resolvePublishedVirtualLabActivity(activityId, activityVersion as number);
  if (!activity) return bad("This Virtual Lab activity is not yet available for Cortex analysis. Only reviewed, published activities can be analysed.", 404);

  try {
    const prompt = buildVirtualLabAnalysisPrompt(activity, attempt);
    const rawAnalysis = await executeCortexText(prompt, 2200, {
      operation: "virtual_lab.evidence_analysis",
      userId,
      feature: "cortex",
      subfeature: "virtual_lab_analysis",
      recovery: { hasVerifiedData: true, supportsRepair: true },
    });
    if (!rawAnalysis) return NextResponse.json({ ok: false, error: "Cortex analysis is temporarily unavailable. Your experiment has not been changed." }, { status: 503 });

    const analysis = repairAndParseJSON(rawAnalysis, isValidVirtualLabAnalysis);
    if (!analysis) return NextResponse.json({ ok: false, error: "Cortex returned an analysis that failed validation. Your evidence remains unchanged." }, { status: 502 });
    if (analysis.attemptId !== attempt.id || analysis.activityId !== activity.id || analysis.activityVersion !== activity.version) {
      return NextResponse.json({ ok: false, error: "Cortex returned analysis for a different attempt or activity version." }, { status: 502 });
    }

    const evidenceIds = new Set(attempt.evidence.map(item => item.id));
    const inventedReferences = analysis.findings.flatMap(finding => finding.evidenceIds).filter(id => !evidenceIds.has(id));
    if (inventedReferences.length) return NextResponse.json({ ok: false, error: "Cortex referenced evidence that was not supplied. Please retry the analysis." }, { status: 502 });

    return NextResponse.json({ ok: true, analysis });
  } catch (error) {
    console.error("[virtual-lab/analyze] analysis failed", {
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json({ ok: false, error: "Virtual Lab analysis failed. Your original work has been preserved." }, { status: 500 });
  }
}
