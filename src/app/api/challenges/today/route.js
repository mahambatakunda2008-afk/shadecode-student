import { createServerClient } from "@/lib/supabaseClient";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function daysUntil(date) {
  const target = new Date(date);
  const now = new Date();

  target.setHours(0, 0, 0, 0);
  now.setHours(0, 0, 0, 0);

  return Math.ceil((target - now) / (1000 * 60 * 60 * 24));
}

function generateChallenge({
  subjects = [],
  tasks = [],
  exams = [],
}) {
  const upcomingExam = exams.find((exam) => {
    const date = exam.exam_date || exam.date;
    if (!date) return false;

    const days = daysUntil(date);
    return days >= 0 && days <= 7;
  });

  if (upcomingExam) {
    return {
      title: "Exam Sprint",
      description: `Revise ${upcomingExam.subject || "your upcoming subject"} for 20 minutes.`,
      xp_reward: 75,
      difficulty: "medium",
      reason: "exam_priority",
      explanation:
        "Cortex detected an exam approaching soon and prioritised revision."
    };
  }

  const overdueTask = tasks.find((task) => {
    if (task.completed) return false;
    if (!task.due_date) return false;

    return new Date(task.due_date) < new Date();
  });

  if (overdueTask) {
    return {
      title: "Task Recovery",
      description: `Complete: ${overdueTask.title}`,
      xp_reward: 60,
      difficulty: "medium",
      reason: "overdue_task",
      explanation:
        "You have overdue work that Cortex believes should be cleared first."
    };
  }

  if (subjects.length) {
    const weakestSubject = [...subjects].sort(
      (a, b) =>
        (a.activity_count || 0) -
        (b.activity_count || 0)
    )[0];

    return {
      title: "Strengthen Weakness",
      description: `Study ${weakestSubject.name || "this subject"} for 15 minutes.`,
      xp_reward: 50,
      difficulty: "easy",
      reason: "weak_subject",
      explanation:
        `${weakestSubject.name || "This subject"} has received less attention recently.`
    };
  }

  return {
    title: "Momentum Builder",
    description: "Complete one focused study session today.",
    xp_reward: 40,
    difficulty: "easy",
    reason: "fallback",
    explanation:
      "No strong learning signal was detected today."
  };
}

export async function GET() {
  try {
    const supabase = createServerClient();
    const authClient = await createSupabaseServerClient();
    const { data: claimsData, error: authError } = await authClient.auth.getClaims();
    const userId = typeof claimsData?.claims?.sub === "string" ? claimsData.claims.sub : null;

    if (authError || !userId) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const today = new Date().toISOString().split("T")[0];

    // These rows are optional for a new learner. Array mode keeps an empty
    // result as HTTP 200 [] instead of producing a routine PostgREST 406.
    const { data: existingRows, error: existingError } = await supabase
      .from("daily_challenges")
      .select("id, challenge, completed, streak")
      .eq("user_id", userId)
      .eq("date", today)
      .limit(1);

    if (existingError) throw existingError;
    const existing = existingRows?.[0] ?? null;

    const { data: memoryRows, error: memoryError } = await supabase
      .from("cortex_memory")
      .select("current_streak")
      .eq("user_id", userId)
      .limit(1);
    if (memoryError) throw memoryError;
    const currentStreak = Number(memoryRows?.[0]?.current_streak ?? 0);

    if (existing) {
      // Keep the deprecated streak snapshot current for older installed clients.
      if (existing.streak !== currentStreak) {
        const { error: streakUpdateError } = await supabase
          .from("daily_challenges")
          .update({ streak: currentStreak })
          .eq("id", existing.id)
          .eq("user_id", userId);
        if (streakUpdateError) throw streakUpdateError;
      }
      return Response.json({
        challenge: { id: existing.id, ...(existing.challenge || {}) },
        completed: existing.completed,
      });
    }

    // Every source is explicitly scoped to the signed-in learner. The service
    // client is used for server-side persistence, not as a reason to read
    // other learners' academic data.
    const [{ data: subjects, error: subjectsError }, { data: tasks, error: tasksError }, { data: exams, error: examsError }] =
      await Promise.all([
        supabase.from("subjects").select("name, user_id").eq("user_id", userId),
        supabase.from("tasks").select("title, completed, user_id").eq("user_id", userId),
        supabase.from("exams").select("subject, exam_date, user_id").eq("user_id", userId),
      ]);

    if (subjectsError) throw subjectsError;
    if (tasksError) throw tasksError;
    if (examsError) throw examsError;

    const challenge = generateChallenge({
      subjects: subjects || [],
      tasks: tasks || [],
      exams: exams || [],
    });

    const { data: insertedRows, error: insertError } = await supabase
      .from("daily_challenges")
      .upsert({
        user_id: userId,
        date: today,
        title: challenge.title,
        description: challenge.description,
        xp_reward: challenge.xp_reward,
        type: challenge.reason,
        challenge,
        completed: false,
        streak: currentStreak,
      }, { onConflict: "user_id,date", ignoreDuplicates: true })
      .select("id, challenge, completed")
      .limit(1);

    if (insertError) throw insertError;
    const inserted = insertedRows?.[0] ?? null;

    // A concurrent request may have created today's row first. Re-read it
    // rather than replacing its completion state or generating a second row.
    const { data: resolvedRows, error: resolveError } = inserted
      ? { data: [inserted], error: null }
      : await supabase
          .from("daily_challenges")
          .select("id, challenge, completed")
          .eq("user_id", userId)
          .eq("date", today)
          .limit(1);
    const resolved = resolvedRows?.[0] ?? null;

    if (resolveError || !resolved) throw resolveError || new Error("Challenge could not be created");

    return Response.json({
      challenge: { id: resolved.id, ...(resolved.challenge || challenge) },
      completed: resolved.completed,
    });
  } catch (err) {
    console.error("[daily-challenge] fetch failed:", err);
    return Response.json({ error: "Failed to fetch challenge" }, { status: 500 });
  }
}
