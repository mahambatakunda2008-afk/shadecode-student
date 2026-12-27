import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getMemory } from "@/lib/cortex/memory";
import { generateLearningInsight, generateRecommendation } from "@/lib/cortex/memoryTracker";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const [memory, versionResult] = await Promise.all([
      getMemory(user.id),
      supabase.from("cortex_memory").select("updated_at").eq("user_id", user.id).maybeSingle(),
    ]);
    if (versionResult.error) {
      console.error("[api/cortex/memory] unable to read snapshot version:", versionResult.error);
      return NextResponse.json({ error: "Memory version unavailable" }, { status: 503 });
    }
    const updatedAt = versionResult.data?.updated_at
      ? Date.parse(versionResult.data.updated_at)
      : null;

    const learningInsight = memory.learningInsight || await generateLearningInsight(user.id);
    const recommendationInsight = memory.recommendationInsight || await generateRecommendation(user.id);

    return NextResponse.json({
      memorySnapshot: {
        ownerId: user.id,
        updatedAt: Number.isFinite(updatedAt) ? updatedAt : null,
        memory,
      },
      insights: {
        learning: learningInsight,
        recommendation: recommendationInsight,
      },
    });
  } catch (err) {
    console.error("[api/cortex/memory] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
