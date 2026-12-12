"use client";

import { useEffect, useMemo } from "react";
import { useUser } from "@/contexts/UserContext";
import { createClient } from "@/lib/supabase/client";
import { downloadManager } from "@/lib/offline/downloadManager";
import { provisionLearnerLessons } from "@/lib/offline/lessonProvisioner";
import { provisionLearnerQuizzes } from "@/lib/offline/quizProvisioner";
import { provisionVerifiedCurriculum } from "@/lib/offline/curriculumProvisioner";
import { provisionPublishedLessons } from "@/lib/offline/publishedAssetProvisioner";
import { offlineStorage } from "@/lib/offline/storage";
import { getAcademicExperience, normalizeStudyLevel } from "@/lib/academic/experience";
import { getExperienceNavGroups } from "@/lib/navigation";
import { OFFLINE_WARM_VERSION, WARM_START_DELAY_MS, offlineProvisioningRetryDelay, coreRouteHrefs, getOfflineWarmRoutes, shouldWarmRoutes, warmSucceeded, warmStorageKey } from "@/lib/offline/warmPolicy";

type Connection = { saveData?: boolean; effectiveType?: string };
type WarmDone = { type?: string; version?: string; pages?: number; skipped?: number; assets?: number; failed?: number };

/**
 * Quietly saves the learner's permitted destinations and their referenced code
 * while online. The route list follows the same subject- and stage-aware navigation
 * as the visible app, so hidden/admin destinations are never prefetched.
 */
export default function OfflineWarmup() {
  const { profile } = useUser();
  const userId = profile?.id;
  const provisioningProfileKey = JSON.stringify({ studyLevel: profile?.study_level, curriculumSubjects: profile?.curriculum_subjects, subjects: profile?.subjects });
  const routes = useMemo(() => {
    const experience = getAcademicExperience(normalizeStudyLevel(profile?.study_level));
    const navGroups = getExperienceNavGroups(experience, profile?.curriculum_subjects, profile?.subjects);
    // Put core destinations first because the worker has a strict route cap.
    return [...new Set([...coreRouteHrefs(), ...getOfflineWarmRoutes(navGroups)])];
  }, [profile?.study_level, profile?.curriculum_subjects, profile?.subjects]);

  // Provision the learner's saved Learn library automatically. This is deliberately
  // separate from route warming: lesson pages are never opened to make lesson content available.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    let running = false;
    let retryTimer: number | undefined;
    let retryAttempt = 0;

    const scheduleRetry = () => {
      if (cancelled || !navigator.onLine || retryTimer !== undefined) return;
      const delay = offlineProvisioningRetryDelay(retryAttempt);
      retryAttempt += 1;
      retryTimer = window.setTimeout(() => {
        retryTimer = undefined;
        void provision();
      }, delay);
    };

    const provision = async () => {
      if (cancelled || running || !navigator.onLine) return;
      running = true;
      try {
        const { data } = await createClient().auth.getSession();
        const session = data.session;
        if (!session || session.user.id !== userId || cancelled) return;

        const result = await provisionLearnerLessons({
          userId,
          accessToken: session.access_token,
          isReady: (lessonId, ownerId) => downloadManager.isLessonDownloaded(lessonId, ownerId),
          download: (lesson, ownerId) => downloadManager.downloadLesson(lesson.id, lesson, ownerId),
          concurrency: 2,
        });

        let curriculumResult = { total: 0, downloaded: 0, alreadyPresent: 0, failed: 0 };
        try {
          curriculumResult = await provisionVerifiedCurriculum({
            userId,
            accessToken: session.access_token,
            getExistingIds: async (ownerId) => new Set((await offlineStorage.getCurriculumKnowledge(ownerId)).map((item) => item.id)),
            save: (items, ownerId) => offlineStorage.saveCurriculumKnowledge(items, ownerId),
          });
        } catch (error) {
          console.warn("[OfflineProvisioning] Verified curriculum pack will retry:", error);
          curriculumResult.failed = 1;
        }

        let publishedLessonResult = { lessonIds: [] as string[], lessonRoutes: [] as string[], total: 0, eligible: 0, downloaded: 0, alreadyReady: 0, unsupported: 0, failed: 0 };
        try {
          publishedLessonResult = await provisionPublishedLessons({
            userId,
            accessToken: session.access_token,
            isReady: async (lesson, ownerId) => {
              const cached = await offlineStorage.getLesson(lesson.id, ownerId);
              return Boolean(
                cached?.sourceType === "published-curriculum" &&
                cached.sourceAssetVersion === lesson.sourceAssetVersion &&
                cached.sourceUpdatedAt === lesson.sourceUpdatedAt &&
                await downloadManager.isLessonDownloaded(lesson.id, ownerId)
              );
            },
            download: (lesson, ownerId) => downloadManager.downloadLesson(lesson.id, lesson, ownerId),
          });
        } catch (error) {
          console.warn("[OfflineProvisioning] Published lesson pack will retry:", error);
          publishedLessonResult.failed = 1;
        }

        const allLessonIds = [...new Set([...result.lessonRoutes.map((route) => route.slice("/learn/".length)), ...publishedLessonResult.lessonIds])];
        let quizResult = { total: allLessonIds.length, ready: 0, downloaded: 0, alreadyReady: 0, unavailable: 0, failed: 0 };
        try {
          quizResult = await provisionLearnerQuizzes({
            lessonIds: allLessonIds,
            accessToken: session.access_token,
            isReady: async (lessonId) => Boolean(await offlineStorage.getQuiz(lessonId, userId)),
            download: (lessonId, quiz) => downloadManager.downloadQuiz(lessonId, quiz, userId),
            concurrency: 2,
          });
        } catch (error) {
          console.warn("[OfflineProvisioning] Offline quiz packs will retry:", error);
          quizResult.failed = quizResult.total;
        }

        // Warm each dynamic lesson document in the background. The learner never
        // has to visit a lesson to make its route shell available offline.
        const allLessonRoutes = [...new Set([...result.lessonRoutes, ...publishedLessonResult.lessonRoutes])];
        if (allLessonRoutes.length > 0 && process.env.NODE_ENV === "production" &&
            "serviceWorker" in navigator && !cancelled) {
          void navigator.serviceWorker.ready
            .then((registration) => {
              if (!cancelled) registration.active?.postMessage({ type: "WARM_ROUTES", routes: allLessonRoutes });
            })
            .catch((error) => console.warn("[OfflineProvisioning] Lesson routes will warm on the next launch:", error));
        }

        // Keep an honest device-local report for the offline readiness screen.
        // Failed packs are retried on the next launch or reconnection.
        if (!cancelled) {
          try {
            window.localStorage.setItem(
              `shadecode:offline-lesson-provision:v1:${userId}`,
              JSON.stringify({ catalogueTotal: result.catalogueTotal, total: result.total, ready: result.ready, downloaded: result.downloaded, alreadyReady: result.alreadyReady, incomplete: result.incomplete, failed: result.failed, quizzesTotal: quizResult.total, quizzesReady: quizResult.ready, quizzesUnavailable: quizResult.unavailable, quizzesFailed: quizResult.failed, curriculumTotal: curriculumResult.total, curriculumDownloaded: curriculumResult.downloaded, curriculumAlreadyPresent: curriculumResult.alreadyPresent, curriculumFailed: curriculumResult.failed, publishedLessonsTotal: publishedLessonResult.total, publishedLessonsEligible: publishedLessonResult.eligible, publishedLessonsDownloaded: publishedLessonResult.downloaded, publishedLessonsReady: publishedLessonResult.alreadyReady, publishedLessonsUnsupported: publishedLessonResult.unsupported, publishedLessonsFailed: publishedLessonResult.failed, checkedAt: new Date().toISOString() }),
            );
          } catch { /* IndexedDB remains the source of truth for lesson content. */ }
        }
        // Incomplete generated lessons may become complete after background generation finishes.
        // Retry them on bounded backoff instead of waiting for the learner to relaunch the app.
        const retryableFailures = result.failed + result.incomplete + curriculumResult.failed + publishedLessonResult.failed + quizResult.failed;
        if (retryableFailures > 0) scheduleRetry();
        else retryAttempt = 0;
      } catch (error) {
        console.warn("[OfflineProvisioning] Lesson catalogue provisioning will retry:", error);
        scheduleRetry();
      } finally {
        running = false;
      }
    };

    void provision();
    const onOnline = () => { void provision(); };
    window.addEventListener("online", onOnline);
    return () => {
      cancelled = true;
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      window.removeEventListener("online", onOnline);
    };
  }, [userId, provisioningProfileKey]);

  useEffect(() => {
    if (!userId || process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const storageKey = warmStorageKey(userId);
    let cancelled = false;
    let timer: number | undefined;

    const readLast = (): number | null => {
      try {
        const value = Number(window.localStorage.getItem(storageKey));
        return Number.isFinite(value) && value > 0 ? value : null;
      } catch {
        return null;
      }
    };

    const attempt = async () => {
      const registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 20_000)),
      ]);
      if (cancelled || !registration?.active) return;
      const connection = (navigator as Navigator & { connection?: Connection }).connection;
      const allowed = shouldWarmRoutes({
        hasServiceWorker: true,
        online: navigator.onLine,
        saveData: Boolean(connection?.saveData),
        effectiveType: connection?.effectiveType,
        lastWarmAt: readLast(),
        now: Date.now(),
      });
      if (allowed) registration.active.postMessage({ type: "WARM_ROUTES", routes });
    };

    const onMessage = (event: MessageEvent<WarmDone>) => {
      const data = event.data;
      if (data?.type !== "WARM_DONE" || data.version !== OFFLINE_WARM_VERSION) return;
      if (!warmSucceeded({ pages: data.pages ?? 0, skipped: data.skipped ?? 0, failed: data.failed ?? 0 })) return;
      try { window.localStorage.setItem(storageKey, String(Date.now())); } catch { /* storage unavailable: retry next visit */ }
    };

    const schedule = (delay: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { void attempt(); }, delay);
    };
    const onOnline = () => schedule(3_000);

    navigator.serviceWorker.addEventListener("message", onMessage);
    window.addEventListener("online", onOnline);
    schedule(WARM_START_DELAY_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      navigator.serviceWorker.removeEventListener("message", onMessage);
      window.removeEventListener("online", onOnline);
    };
  }, [userId, routes]);

  return null;
}
