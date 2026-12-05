"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AnalyticsContent from "@/components/academic/AnalyticsContent";
import { createClient } from "@/lib/supabase/client";
import { getAcademicExperience, normalizeStudyLevel, type AcademicExperience } from "@/lib/academic/experience";

function ProgressIntro({ experience }: { experience: AcademicExperience | null }) {
  const copy = !experience
    ? {
        eyebrow: "Your study progress",
        title: "Your progress, in one place",
        body: "Your study data is safe. Reconnect when you want to refresh your progress and analytics.",
      }
    : experience.family === "school"
    ? {
        eyebrow: "Your study progress",
        title: "Know what to work on next",
        body: "Track practice, exam performance and weak topics so your next study session has a purpose.",
      }
    : {
        eyebrow: "Your learning progress",
        title: "See your work taking shape",
        body: "Use your study, tasks and practice history to see what is moving forward and where to focus next.",
      };

  return (
    <div style={{ marginBottom: 8, padding: "4px 24px 0" }}>
      <p style={{ fontSize: 11, color: "var(--primary)", fontWeight: 800, letterSpacing: ".08em", textTransform: "uppercase", margin: 0 }}>{copy.eyebrow}</p>
      <h1 style={{ fontSize: 25, lineHeight: 1.15, fontWeight: 800, margin: "5px 0 4px" }}>{copy.title}</h1>
      <p style={{ color: "var(--muted-foreground)", fontSize: 13, lineHeight: 1.5, maxWidth: 620, margin: 0 }}>{copy.body}</p>
    </div>
  );
}

export default function ExperienceProgress() {
  const router = useRouter();
  const [experience, setExperience] = useState<AcademicExperience | null>(null);
  const [offlineFallback, setOfflineFallback] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const supabase = createClient();
        const { data, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!data.user) {
          if (!navigator.onLine) { setOfflineFallback(true); return; }
          router.replace("/auth/login");
          return;
        }

        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("study_level, education_stage")
          .eq("id", data.user.id)
          .maybeSingle();
        if (profileError) throw profileError;

        if (cancelled) return;
        const stage = profile?.study_level || profile?.education_stage;
        const resolved = getAcademicExperience(normalizeStudyLevel(stage));

        if (resolved.family === "foundation") {
          router.replace("/dashboard");
          return;
        }
        setExperience(resolved);
      } catch (error) {
        console.error("[Analytics] Could not resolve the academic experience:", error);
        if (!cancelled) setOfflineFallback(true);
      }
    };

    void load();
    return () => { cancelled = true; };
  }, [router]);

  if (!experience && !offlineFallback) {
    return <div style={{ minHeight: 240, display: "grid", placeItems: "center", color: "var(--muted-foreground)", fontSize: 13 }}>Loading your progress…</div>;
  }

  return (
    <div>
      <ProgressIntro experience={experience} />
      <AnalyticsContent />
    </div>
  );
}
