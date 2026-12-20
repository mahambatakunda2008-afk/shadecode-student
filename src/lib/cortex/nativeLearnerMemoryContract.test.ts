import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");

describe("native learner memory transport contract", () => {
  it("uses authenticated user identity and server-owned subject authorization", () => {
    const edge = read("supabase/functions/native-learn-memory/index.ts");
    const config = read("supabase/config.toml");
    expect(config).toContain("[functions.native-learn-memory]\nverify_jwt = true");
    expect(edge).toContain('withSupabase({ auth: "user" }');
    expect(edge).toContain("ctx.supabase.auth.getUser()");
    expect(edge).toContain("ctx.supabaseAdmin");
    expect(edge).toContain('eq("user_id", userId)');
    expect(edge).toContain('eq("user_id", user.id)');
    expect(edge).toContain("resolveSubject(admin, user.id, subject)");
  });

  it("provides private GET context and bounded, idempotent POST activity events", () => {
    const edge = read("supabase/functions/native-learn-memory/index.ts");
    expect(edge).toContain('if (request.method === "GET")');
    expect(edge).toContain('if (request.method === "POST")');
    expect(edge).toContain('new Set([\n  "lesson_opened"');
    expect(edge).toContain('UUID_EVENT_RE.test(body.eventId)');
    expect(edge).toContain('.contains("metadata", { eventId })');
    expect(edge).toContain("12_000");
    expect(edge).toContain('"cache-control": "private, no-store, max-age=0"');
    expect(edge).toContain('event_type: body.eventType');
  });

  it("keeps Web and native learner-event acceptance semantics aligned", () => {
    const webRoute = read("src/app/api/learn/memory/route.ts");
    const webMemory = read("src/lib/learn/learnerBrain.ts");
    const nativeMemory = read("supabase/functions/native-learn-memory/index.ts");
    expect(webMemory).toContain("rememberLearnerSignalWithResult(");
    expect(webMemory).toContain("): Promise<void>");
    expect(webRoute).toContain("rememberLearnerSignalWithResult(admin, user.id");
    expect(webRoute).toContain("status: accepted ? 202 : 503");
    expect(nativeMemory).toContain('return json({ accepted: true, duplicate: true }, 202)');
    expect(nativeMemory).toContain('if (error) throw new Error("learner_memory_write_failed")');
  });

  it("routes Android generation through the native transport and tolerates memory outages", () => {
    const nativeApi = read("android/app/src/main/java/com/shadecode/student/NativeApi.kt");
    const nativeClient = read("android/app/src/main/java/com/shadecode/student/NativeCloudCortex.kt");
    const generator = read("supabase/functions/native-learn-generate/index.ts");
    const reader = read("android/app/src/main/java/com/shadecode/student/NativeLessonReader.kt");
    expect(nativeApi).toContain("/functions/v1/native-learn-memory?$query");
    expect(nativeApi).toContain("/functions/v1/native-learn-memory");
    expect(nativeApi).toContain("fun loadSubjectName(session: NativeSession, subjectId: String)");
    expect(reader).toContain('operation = "learner_memory_event"');
    expect(reader).toContain("database.sync().enqueueIfAbsent(");
    expect(reader).toContain('put("eventType", "lesson_opened")');
    expect(reader).toContain('put("eventType", "lesson_section_viewed")');
    expect(reader).toContain('put("sectionId", "block:$current")');
    expect(nativeClient).toContain("nativeApi.loadLearnerMemoryContext(session, subject, topic)");
    expect(nativeClient).toContain('.put("learnerMemory", learnerMemory.take(1800))');
    expect(generator).toContain("const learnerMemory=clean(");
    expect(generator).toContain("learnerMemory||");
    expect(nativeClient).toContain("getOrDefault(\"\")");
  });
});
