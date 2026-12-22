import { buildBehaviorSummary, buildCortexFingerprint, resolveCortexExtension } from "@/lib/cortex/runtime/engine";
import { createCortexCacheKey, getCachedCortexValue, setCachedCortexValue } from "@/lib/cortex/runtime/cache";
import { CortexAIRequestPayloadMap, CortexAIRequestType, CortexAIResponse, CortexAIProvider, CortexBehaviorInsightPayload, CortexBehaviorSummaryPayload, CortexStructuredValue } from "@/lib/cortex/types";
import { executeCortexText } from "@/lib/cortex/runtime/execution";
import { repairAndParseJSON } from "@/lib/ai/parseJson";
import { curriculumSystemPromptContext } from "@/lib/curriculum/system-curriculum-context";

const inflightRequests = new Map<string, Promise<CortexAIResponse>>();

function isStructuredValue(value: unknown): value is CortexStructuredValue {
  if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") return true;
  if (Array.isArray(value)) return value.every(isStructuredValue);
  if (!value || typeof value !== "object") return false;
  return Object.values(value).every(isStructuredValue);
}
function assertStructuredPayload(payload: unknown): asserts payload is CortexStructuredValue {
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || !isStructuredValue(payload)) throw new Error("Cortex AI payload must be a structured JSON object.");
}
function hashText(input: string) { let hash = 0; for (let i = 0; i < input.length; i++) { hash = (hash << 5) - hash + input.charCodeAt(i); hash |= 0; } return Math.abs(hash).toString(36); }
function normalizeUserId(userId: string) { if (typeof userId !== "string") throw new Error("Cortex AI requests require an exact owner ID"); const normalized = userId.trim(); if (!normalized || normalized !== userId) throw new Error("Cortex AI requests require an exact owner ID"); return normalized; }
function curriculumFingerprint(payload: { curriculumContext?: CortexBehaviorInsightPayload["curriculumContext"] }) {
  const identity = payload.curriculumContext?.identity;
  return identity
    ? hashText(`${identity.boardId}|${identity.qualificationId}|${identity.syllabusId}|${identity.syllabusVersion}|${identity.subjectId}|${identity.paperComponentId ?? ""}`)
    : "no-curriculum";
}
function getInsightFingerprint(payload: CortexBehaviorInsightPayload) {
  return `${payload.fingerprint?.trim() || buildCortexFingerprint(payload.snapshot, payload.events ?? [])}:${curriculumFingerprint(payload)}`;
}
function getSummaryFingerprint(payload: CortexBehaviorSummaryPayload) {
  return `${payload.fingerprint?.trim() || hashText(payload.behaviorSummary.trim())}:${curriculumFingerprint(payload)}`;
}
function buildCacheKey<T extends CortexAIRequestType>(requestType: T, payload: CortexAIRequestPayloadMap[T], fingerprint: string) { return createCortexCacheKey(`${requestType}:${normalizeUserId(payload.userId)}`, fingerprint); }

function isInsightResponse(value: unknown): value is { insight: string } {
  return !!value && typeof value === "object" && typeof (value as { insight?: unknown }).insight === "string" && Boolean((value as { insight: string }).insight.trim());
}

function buildBehaviorPrompt(summary: string, curriculumContext?: CortexBehaviorInsightPayload["curriculumContext"]): string {
  const curriculum = curriculumContext ? `\n\nVerified curriculum context:\n${curriculumSystemPromptContext(curriculumContext)}` : "";
  return `You are Cortex, a behavioral interpretation layer inside Shadecode Student.\nReturn ONLY valid JSON with exactly this shape: {"insight":"..."}.\nThe insight must be one complete sentence, 8-20 words, neutral and analytical.\nRules: no markdown, no advice, no questions, no invented subjects/numbers/streaks; ground the sentence in the provided data and name an actual subject or specific task count when available. If data is sparse, say so plainly. Curriculum context is authoritative only when explicitly marked verified; never invent syllabus requirements.\nStudent behavioral data:\n${summary}${curriculum}`;
}

async function requestBehaviorInsight(summary: string, userId?: string, curriculumContext?: CortexBehaviorInsightPayload["curriculumContext"]): Promise<string> {
  const prompt = buildBehaviorPrompt(summary, curriculumContext);
  const text = await executeCortexText(prompt, 180, { operation: "behavior.insight", userId, feature: "cortex", subfeature: "behavior_insight" });
  if (text) {
    const parsed = repairAndParseJSON(text, isInsightResponse);
    if (parsed?.insight) return parsed.insight.trim();
    const plain = text.replace(/```(?:json)?/gi, "").trim();
    if (plain.length >= 20 && plain.length <= 240 && !plain.includes("{")) return plain.replace(/\s+/g, " ");
  }
  return "Cortex could not generate a fresh behavioral insight from the available data.";
}

async function executeBehaviorInsight(payload: CortexBehaviorInsightPayload, fingerprint: string, cacheKey: string): Promise<CortexAIResponse<"behavior.insight">> {
  const localInsight = resolveCortexExtension({ events: payload.events ?? [], snapshot: payload.snapshot });
  const insight = localInsight || await requestBehaviorInsight(buildBehaviorSummary(payload.snapshot, payload.events ?? []), payload.userId, payload.curriculumContext);
  const provider: CortexAIProvider = localInsight ? "local" : "ai";
  const result: CortexAIResponse<"behavior.insight"> = { requestType: "behavior.insight", provider, cached: false, fingerprint, cacheKey, data: { insight } };
  try { await setCachedCortexValue(cacheKey, result, payload.userId); } catch { /* Cache is optional; the primary Cortex result remains usable. */ }
  return result;
}

async function executeBehaviorSummary(payload: CortexBehaviorSummaryPayload, fingerprint: string, cacheKey: string): Promise<CortexAIResponse<"behavior.summary">> {
  const insight = await requestBehaviorInsight(payload.behaviorSummary.trim(), payload.userId, payload.curriculumContext);
  const result: CortexAIResponse<"behavior.summary"> = { requestType: "behavior.summary", provider: "ai", cached: false, fingerprint, cacheKey, data: { insight } };
  try { await setCachedCortexValue(cacheKey, result, payload.userId); } catch { /* Cache is optional; the primary Cortex result remains usable. */ }
  return result;
}

async function executeRequest<T extends CortexAIRequestType>(requestType: T, payload: CortexAIRequestPayloadMap[T], fingerprint: string, cacheKey: string): Promise<CortexAIResponse<T>> {
  switch (requestType) {
    case "behavior.insight": return await executeBehaviorInsight(payload as CortexBehaviorInsightPayload, fingerprint, cacheKey) as CortexAIResponse<T>;
    case "behavior.summary": return await executeBehaviorSummary(payload as CortexBehaviorSummaryPayload, fingerprint, cacheKey) as CortexAIResponse<T>;
    default: throw new Error(`Unsupported Cortex AI request type: ${String(requestType)}`);
  }
}

export async function cortexAI<T extends CortexAIRequestType>(requestType: T, payload: CortexAIRequestPayloadMap[T]): Promise<CortexAIResponse<T>> {
  assertStructuredPayload(payload);
  const normalizedPayload = Object.assign({}, payload, { userId: normalizeUserId(payload.userId) }) as CortexAIRequestPayloadMap[T];
  const fingerprint = requestType === "behavior.insight" ? getInsightFingerprint(normalizedPayload as CortexBehaviorInsightPayload) : getSummaryFingerprint(normalizedPayload as CortexBehaviorSummaryPayload);
  const cacheKey = buildCacheKey(requestType, normalizedPayload, fingerprint);
  const cached = getCachedCortexValue<CortexAIResponse<T>>(cacheKey, normalizedPayload.userId);
  if (cached) return { ...cached, cached: true, cacheKey, fingerprint };
  const inflightKey = `${requestType}:${cacheKey}`;
  const existingRequest = inflightRequests.get(inflightKey);
  if (existingRequest) return await existingRequest as CortexAIResponse<T>;
  const requestPromise = executeRequest(requestType, normalizedPayload, fingerprint, cacheKey) as Promise<CortexAIResponse>;
  inflightRequests.set(inflightKey, requestPromise);
  try { return await requestPromise as CortexAIResponse<T>; } finally { inflightRequests.delete(inflightKey); }
}
