"use client";

import { useState, useEffect, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";

export interface AchievementData {
  id: string;
  title: string;
  description: string;
  icon: string;
  rarity: "common" | "rare" | "epic" | "legendary";
  xpReward: number;
  condition?: (stats: any) => boolean;
  secret?: boolean;
  unlocked: boolean;
  unlockedAt: string | null;
  seen: boolean;
}

export function useAchievements() {
  const [achievements, setAchievements] = useState<AchievementData[]>([]);
  const [totalUnlocked, setTotalUnlocked] = useState(0);
  const [totalAchievements, setTotalAchievements] = useState(0);
  const [newUnlocked, setNewUnlocked] = useState<AchievementData[]>([]);
  const [loading, setLoading] = useState(true);

  // Achievements are optional during local-first/staging builds. Avoid
  // constructing a server Supabase client during prerender when the staging
  // environment has not been configured yet.
  const hasSupabaseConfig = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  // This hook only performs browser-side achievement sync. Never create a Supabase client during SSR/prerender.
  const supabase = typeof window !== "undefined" && hasSupabaseConfig ? createClient() : null;

  const fetchAchievements = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setLoading(false);
        return;
      }

      const res = await fetch("/api/achievements");
      if (!res.ok) throw new Error("Failed to fetch achievements");

      const data = await res.json();
      setAchievements(data.achievements);
      setTotalUnlocked(data.totalUnlocked);
      setTotalAchievements(data.totalAchievements);
    } catch (err) {
      console.error("[useAchievements] Error:", err);
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  const checkNewAchievements = useCallback(async () => {
    if (!supabase) return;

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const res = await fetch("/api/achievements", { method: "POST" });
      if (!res.ok) return;

      const data = await res.json();
      if (data.newAchievements?.length > 0) {
        setNewUnlocked(data.newAchievements);
        await fetchAchievements();
      }
    } catch (err) {
      console.error("[useAchievements] Check error:", err);
    }
  }, [supabase, fetchAchievements]);

  useEffect(() => {
    fetchAchievements();
  }, [fetchAchievements]);

  return {
    achievements,
    totalUnlocked,
    totalAchievements,
    newUnlocked,
    loading,
    refresh: fetchAchievements,
    checkNewAchievements,
    clearNew: () => setNewUnlocked([]),
  };
}
