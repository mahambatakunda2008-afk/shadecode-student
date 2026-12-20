import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");

describe("native generated lesson recovery contract", () => {
  it("assigns a stable lesson UUID before cloud generation and returns the exact payload if persistence fails", () => {
    const route = read("src/app/api/learn/generate/route.ts");
    expect(route).toContain("const lessonId = typeof body?.id === \"string\" && UUID_RE.test(body.id) ? body.id : randomUUID();");
    expect(route).toContain("insert({ id: lessonId,");
    expect(route).toContain("recoverableLesson");
    expect(route).toContain("The lesson was generated but could not be saved.");
  });


  it("preserves worked examples and step sequences in the native lesson generation response", () => {
    const edgeFunction = read("supabase/functions/native-learn-generate/index.ts");
    const nativeClient = read("android/app/src/main/java/com/shadecode/student/NativeCloudCortex.kt");
    expect(edgeFunction).toContain("const steps=Array.isArray(b.steps)");
    expect(edgeFunction).toContain("const rawExample=b.example");
    expect(edgeFunction).toContain("{steps}");
    expect(edgeFunction).toContain("{example}");
    expect(nativeClient).toContain('block.optJSONArray("steps")');
    expect(nativeClient).toContain('block.optJSONObject("example")');
    expect(edgeFunction).toContain('b.correctAnswer==="string"');
    expect(edgeFunction).toContain('Array.isArray(rawExample.options)');
    expect(edgeFunction).toContain('Array.isArray(b.options)');
    expect(nativeClient).toContain('normalizeOptions(example.opt("options"))');
    expect(nativeClient).toContain('normalizeOptions(block.opt("options"))');
    expect(nativeClient).toContain('minOf(source.length(), 8)');
    expect(nativeClient).toContain('option.trim().takeIf { it.isNotBlank() }?.take(500)');
    expect(edgeFunction).toContain('b.explanation==="string"');
    expect(nativeClient).toContain('"correctAnswer", "explanation", "reasoning", "solution"');
  });

  it("reads recoverable lesson content on Android instead of discarding a failed save response", () => {
    const client = read("android/app/src/main/java/com/shadecode/student/NativeCloudCortex.kt");
    expect(client).toContain(".put(\"id\", generationId)");
    expect(client).toContain("response.optJSONObject(\"recoverableLesson\")");
    expect(client).toContain("id != generationId");
  });
});


  it("uses the shared platform-neutral request validator in both active generation transports", () => {
    const sharedContract = read("supabase/functions/_shared/cortex-generation-contract.ts");
    const contractImplementation = read("supabase/functions/native-learn-generate/_shared/cortex-generation-contract.ts");
    const webRoute = read("src/app/api/learn/route.ts");
    const nativeFunction = read("supabase/functions/native-learn-generate/index.ts");
    const webClient = read("src/lib/cortex/lessonGenerationClient.ts");
    const nativeClient = read("android/app/src/main/java/com/shadecode/student/NativeCloudCortex.kt");
    expect(sharedContract).toContain("native-learn-generate/_shared/cortex-generation-contract");
    expect(contractImplementation).toContain("CORTEX_LESSON_CONTRACT_VERSION");
    expect(contractImplementation).toContain("normalizeCortexLessonGenerationRequest");
    expect(webRoute).toContain("normalizeCortexLessonGenerationRequest");
    expect(nativeFunction).toContain("normalizeCortexLessonGenerationRequest");
    expect(nativeFunction).toContain("requireRequestId:true");
    expect(nativeFunction).toContain("difficulty ${difficulty}");
    expect(webClient).toContain("contractVersion: 1");
    expect(nativeClient).toContain('.put("contractVersion", 1)');
  });
