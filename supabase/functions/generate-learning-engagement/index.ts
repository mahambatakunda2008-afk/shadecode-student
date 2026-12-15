import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const jsonHeaders = { "Content-Type": "application/json", "Cache-Control": "no-store" };
function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders });
}
async function sha256Hex(value: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}
function localClock(timeZone: string, now: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const value = (key: string) => parts.find(part => part.type === key)?.value || "";
  return { date: `${value("year")}-${value("month")}-${value("day")}`, minutes: Number(value("hour")) * 60 + Number(value("minute")) };
}
function minutesOf(value: string, fallback: number) {
  const match = /^(\\d{2}):(\\d{2})$/.exec(value || "");
  if (!match) return fallback;
  const hour = Number(match[1]), minute = Number(match[2]);
  return hour <= 23 && minute <= 59 ? hour * 60 + minute : fallback;
}
function isQuiet(now: number, start: number, end: number) {
  return start === end ? false : start < end ? now >= start && now < end : now >= start || now < end;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return respond(405, { error: "Method not allowed." });
  const supplied = req.headers.get("x-push-dispatch-secret") || "";
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey || !supplied) return respond(401, { error: "Unauthorized." });

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authRecord, error: authError } = await admin
    .from("push_dispatch_auth").select("secret_hash").eq("id", true).maybeSingle();
  if (authError || !authRecord?.secret_hash || (await sha256Hex(supplied)) !== authRecord.secret_hash) {
    return respond(401, { error: "Unauthorized." });
  }

  const now = new Date();
  const inactiveBefore = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const { data: learners, error: learnerError } = await admin
    .from("profiles")
    .select("id,last_seen")
    .eq("onboarding_complete", true)
    .not("last_seen", "is", null)
    .lt("last_seen", inactiveBefore)
    .order("last_seen", { ascending: true })
    .limit(250);
  if (learnerError) {
    console.error("[learning-engagement] learner scan failed:", learnerError.message);
    return respond(503, { error: "Could not scan inactive learners." });
  }

  let created = 0, capped = 0, quiet = 0, skipped = 0;
  for (const learner of learners || []) {
    try {
      const [{ data: prefs }, { data: lesson }] = await Promise.all([
        admin.from("notification_preferences")
          .select("enabled,study_reminders,engagement_reminders,timezone,quiet_hours_start,quiet_hours_end")
          .eq("user_id", learner.id).maybeSingle(),
        admin.from("learn_lessons")
          .select("id,title,topic,progress,updated_at")
          .eq("user_id", learner.id).gt("progress", 0).lt("progress", 100)
          .order("updated_at", { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (prefs?.enabled === false || prefs?.study_reminders === false || prefs?.engagement_reminders === false) {
        skipped++; continue;
      }

      let timeZone = typeof prefs?.timezone === "string" ? prefs.timezone : "UTC";
      let clock;
      try { clock = localClock(timeZone, now); }
      catch { timeZone = "UTC"; clock = localClock(timeZone, now); }
      const quietStart = minutesOf(String(prefs?.quiet_hours_start || "21:00").slice(0, 5), 21 * 60);
      const quietEnd = minutesOf(String(prefs?.quiet_hours_end || "08:00").slice(0, 5), 8 * 60);
      if (isQuiet(clock.minutes, quietStart, quietEnd)) { quiet++; continue; }

      const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const { count, error: countError } = await admin.from("app_notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", learner.id).eq("type", "study_reminder")
        .contains("metadata", { campaign: "retention" }).gte("created_at", weekAgo);
      if (countError) { skipped++; continue; }
      if ((count || 0) >= 3) { capped++; continue; }

      let title = "A small study session can move you forward";
      let body = "Pick one topic and spend a few focused minutes on it. Cortex can help you choose what to study next.";
      let href = "/learn";
      let kind = "next_step";
      let metadata: Record<string, unknown> = { campaign: "retention", kind, timezone: timeZone };

      if (lesson?.id) {
        const lessonTitle = String(lesson.title || lesson.topic || "your lesson").slice(0, 120);
        title = "Pick up where you left off";
        body = `Continue ${lessonTitle}. Your saved progress is waiting for you.`;
        href = `/learn/${encodeURIComponent(String(lesson.id))}`;
        kind = "resume_lesson";
        metadata = { ...metadata, kind, lessonId: lesson.id, progress: lesson.progress };
      } else {
        const { data: focus } = await admin.from("daily_focus")
          .select("focus_subject,focus_topic,reason")
          .eq("user_id", learner.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (focus?.focus_topic) {
          const topic = String(focus.focus_topic).slice(0, 100);
          title = "Your next learning step";
          body = `Spend a few minutes revisiting ${topic}${focus.focus_subject ? ` in ${String(focus.focus_subject).slice(0, 60)}` : ""}.`;
          kind = "recommended_topic";
          metadata = { ...metadata, kind, topic, subject: focus.focus_subject || null };
        }
      }

      const { error: insertError } = await admin.from("app_notifications").insert({
        user_id: learner.id,
        type: "study_reminder",
        priority: "normal",
        title,
        body,
        href,
        metadata,
        dedupe_key: `retention:${learner.id}:${clock.date}`,
        expires_at: new Date(now.getTime() + 36 * 60 * 60 * 1000).toISOString(),
      });
      if (insertError && insertError.code !== "23505") {
        console.error("[learning-engagement] notification insert failed:", insertError.message);
        skipped++;
      } else if (!insertError) {
        created++;
      }
    } catch (error) {
      console.error("[learning-engagement] learner processing failed:", learner.id, error);
      skipped++;
    }
  }

  return respond(200, { scanned: learners?.length || 0, created, capped, quiet, skipped });
});
