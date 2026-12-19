"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { Flame, LogOut, Wallet, School } from "lucide-react";
import { cn } from "@/lib/utils";
import { useUser } from "@/contexts/UserContext";
import { getExperienceNavGroups, NAV_ITEMS, isRouteActive } from "@/lib/navigation";
import { useNavBadges } from "@/hooks/useNavBadges";
import { BrandLockup } from "@/components/brand/BrandLockup";
import { ShadecodeFeatureIcon } from "@/components/brand/ShadecodeFeatureIcon";
import { getAcademicExperience, normalizeStudyLevel } from "@/lib/academic/experience";

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { profile } = useUser();
  const [hasSchoolFinanceAccess, setHasSchoolFinanceAccess] = useState(false);
  const [hasLearnerFinanceAccess, setHasLearnerFinanceAccess] = useState(false);
  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/school/finance/institutions", { cache: "no-store" }).then(async (response) => response.ok ? response.json() : null),
      fetch("/api/school/finance/my-ledger", { cache: "no-store" }).then(async (response) => response.ok ? response.json() : null),
    ])
      .then(([staffData, learnerData]) => {
        if (!active) return;
        setHasSchoolFinanceAccess(Boolean(staffData?.institutions?.length));
        setHasLearnerFinanceAccess(Boolean(learnerData?.institutions?.length));
      })
      .catch(() => {
        if (active) { setHasSchoolFinanceAccess(false); setHasLearnerFinanceAccess(false); }
      });
    return () => { active = false; };
  }, []);
  const { tasksBadge, tasksUrgent, examsBadge, examsUrgent } = useNavBadges();
  const experience = getAcademicExperience(normalizeStudyLevel(profile?.study_level));
  const navGroups = getExperienceNavGroups(experience, profile?.curriculum_subjects, profile?.subjects);
  const resolveBadge = (href: string, staticBadge?: string, staticUrgent?: boolean) => {
    if (href === "/tasks") return { badge: tasksBadge, urgent: tasksUrgent };
    if (href === "/exams") return { badge: examsBadge, urgent: examsUrgent };
    return { badge: staticBadge, urgent: staticUrgent };
  };
  const firstName = profile?.first_name ?? profile?.full_name?.split(" ")[0] ?? "Learner";
  const initials = firstName.slice(0, 2).toUpperCase();
  const xpPercent = profile ? Math.min(Math.round((profile.xp / (profile.xp_to_next_level || 1000)) * 100), 100) : 0;
  const supabase = useMemo(() => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!), []);
  const handleSignOut = async () => { await supabase.auth.signOut(); if (typeof window !== "undefined" && "caches" in window) await Promise.allSettled([caches.delete("shadecode-pages"), caches.delete("shadecode-rsc"), caches.delete("shadecode-api")]); router.replace("/auth/login"); };
  function navItemClass(active: boolean) { return cn("group relative flex items-center justify-between min-h-[44px] px-3 py-2.5 rounded-[10px] overflow-hidden", "text-[14px] leading-snug transition-all duration-200 outline-none", active ? "bg-[var(--interactive-hover)] text-[var(--foreground)] font-semibold" : "font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--interactive-hover)]"); }
  function iconRailClass(active: boolean) {
    return cn(
      "flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg transition-colors duration-150",
      active
        ? "bg-[var(--primary-glow)] text-[var(--primary)]"
        : "text-[var(--muted-foreground)] group-hover:text-[var(--foreground)]",
    );
  }
  const isFoundation = experience.family === "foundation";
  return (
    <aside className="ssc-sidebar flex h-full w-full flex-col overflow-hidden border-r border-[var(--border-subtle)] bg-[var(--surface)]" data-study-level={experience.stage} data-experience={experience.family}>
      <div className="flex items-center px-4 pt-4 pb-4 flex-shrink-0 border-b border-[var(--border-subtle)]"><Link href="/dashboard" aria-label="Shadecode Student home" className="min-w-0"><BrandLockup compact /></Link></div>
      <div className="mx-3 mb-2 flex-shrink-0" aria-hidden="true" />
      {profile && <div className="mx-3 mb-3 flex-shrink-0 rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2.5"><div className="flex items-center gap-2.5"><div className="w-8 h-8 rounded-full bg-[var(--primary-glow)] border border-[var(--card-border)] flex items-center justify-center flex-shrink-0"><span className="text-[12px] font-bold text-[var(--primary)]">{initials}</span></div><div className="flex-1 min-w-0"><p className="text-[13px] font-semibold text-[var(--foreground)] truncate leading-tight">{firstName}</p><p className="text-[12px] text-[var(--muted-foreground)] mt-0.5 leading-tight">{experience.shortLabel}</p></div>{profile.streak > 0 && <div className="flex items-center gap-1 flex-shrink-0" title={`${profile.streak} ${experience.terminology.streakLabel}`}><Flame className="w-4 h-4 text-[var(--warning)]" /><span className="text-[12px] font-bold text-[var(--warning)] tabular-nums leading-none">{profile.streak}</span></div>}</div>{isFoundation ? <div className="mt-2 text-[12px] text-[var(--muted-foreground)]"><span className="font-semibold text-[var(--foreground)] tabular-nums">{profile.xp}</span> {experience.terminology.profileStat}</div> : <div className="mt-2 flex items-center gap-2"><div className="flex-1 h-1 rounded-full bg-[var(--surface-3)] overflow-hidden"><div className="h-full rounded-full transition-all duration-700 bg-[var(--primary)]" style={{ width: `${xpPercent}%` }} /></div><span className="text-[12px] text-[var(--muted-foreground)] leading-none tabular-nums flex-shrink-0">{profile.xp}<span className="opacity-50">/{profile.xp_to_next_level}</span></span></div>}</div>}
      <nav className="flex-1 overflow-y-auto px-3 flex flex-col gap-4 py-3 min-h-0" aria-label={`${experience.label} navigation`}>
        {hasSchoolFinanceAccess && <Link href="/school-admin" className={navItemClass(isRouteActive(pathname, "/school-admin"))}><div className="flex items-center gap-3"><span className={iconRailClass(isRouteActive(pathname, "/school-admin"))} aria-hidden="true"><School className="h-[18px] w-[18px]" strokeWidth={1.8} /></span><span>School Administration</span></div></Link>}
        {hasSchoolFinanceAccess && <Link href="/school-finance" className={navItemClass(isRouteActive(pathname, "/school-finance"))}><div className="flex items-center gap-3"><span className={iconRailClass(isRouteActive(pathname, "/school-finance"))} aria-hidden="true"><Wallet className="h-[18px] w-[18px]" strokeWidth={1.8} /></span><span>School Finance</span></div></Link>}
{hasLearnerFinanceAccess && <Link href="/my-school-finance" className={navItemClass(isRouteActive(pathname, "/my-school-finance"))}><div className="flex items-center gap-3"><span className={iconRailClass(isRouteActive(pathname, "/my-school-finance"))} aria-hidden="true"><Wallet className="h-[18px] w-[18px]" strokeWidth={1.8} /></span><span>My School Fees</span></div></Link>}
                {navGroups.map((section) => <div key={section.group}><p className="ssc-nav-label text-[11px] font-semibold tracking-[0.08em] uppercase text-[var(--muted-foreground)] px-3 mb-2 select-none">{section.group}</p><div className="flex flex-col gap-1">{section.items.map(({ href, label, icon: Icon, feature, badge: staticBadge, urgent: staticUrgent }) => { const { badge, urgent } = resolveBadge(href, staticBadge, staticUrgent); const active = isRouteActive(pathname, href); return <Link key={href} href={href} className={navItemClass(active)}>{active && <span className="absolute left-0 inset-y-0 w-[3px] rounded-r-full bg-[var(--primary)]" aria-hidden="true" />}<div className="flex items-center gap-3">
  <span className={iconRailClass(active)} aria-hidden="true">
    <ShadecodeFeatureIcon icon={Icon} feature={feature} size="sm" tile={false} active={active} className="h-[18px] w-[18px]" />
  </span>
  <span>{label}</span>
</div>{badge && <span className={cn("px-1.5 py-1 rounded-md text-[11px] font-bold leading-none tabular-nums", urgent ? "bg-[var(--danger-soft)] text-[var(--danger)] border border-[var(--card-border)]" : "bg-[var(--primary-glow)] text-[var(--primary)] border border-[var(--card-border)]")}>{badge}</span>}</Link>; })}</div></div>)}
      </nav>
      <div className="flex-shrink-0 px-3 pb-4 pt-3 border-t border-[var(--border-subtle)] flex flex-col gap-1"><Link href={NAV_ITEMS.settings.href} className={navItemClass(isRouteActive(pathname, NAV_ITEMS.settings.href))}>{isRouteActive(pathname, NAV_ITEMS.settings.href) && <span className="absolute left-0 inset-y-0 w-[3px] rounded-r-full bg-[var(--primary)]" aria-hidden="true" />}<div className="flex items-center gap-3">
  <span className={iconRailClass(isRouteActive(pathname, NAV_ITEMS.settings.href))} aria-hidden="true">
    <ShadecodeFeatureIcon icon={NAV_ITEMS.settings.icon} feature={NAV_ITEMS.settings.feature} size="sm" tile={false} active={isRouteActive(pathname, NAV_ITEMS.settings.href)} className="h-[18px] w-[18px]" />
  </span>
  <span>Settings</span>
</div></Link><button onClick={handleSignOut} className={cn("group relative flex items-center gap-3 min-h-[44px] px-3 py-2.5 rounded-[10px] w-full text-left cursor-pointer", "text-[14px] font-medium leading-snug transition-all duration-200 text-[var(--muted-foreground)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]")}><LogOut className="w-[19px] h-[19px] flex-shrink-0 text-[var(--muted-foreground)] group-hover:text-[var(--danger)] transition-colors duration-150" strokeWidth={1.8} /><span>Sign out</span></button></div>
    </aside>
  );
}
