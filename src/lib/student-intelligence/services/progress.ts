/**
 * /lib/student-intelligence/services/progress.ts
 *
 * Progress aggregation service
 */

import { createClient } from "@/lib/supabase/client";
import { computeCurriculumState, getCurriculumState } from "@/lib/curriculum";
import { getMemory } from "@/lib/cortex/memory";
import {
  StudentProgress,
  CurriculumProgress,
  LessonProgress,
  SubjectProgress,
  ServiceResponse,
} from "../types";

const CACHE_TTL = 300; // 5 minutes

type LessonActivityRow = { lesson_id: string; event_type: string; duration_seconds: number | null };
type CompletedQuizAttemptRow = { lesson_id: string };

/** Aggregate only persisted learner activity. timeSpent is measured in minutes. */
export function aggregateLessonMetrics(
  lessonIds: readonly string[],
  activityEvents: readonly LessonActivityRow[],
  completedAttempts: readonly CompletedQuizAttemptRow[],
): Map<string, { timeSpent: number; attempts: number }> {
  const secondsByLesson = new Map<string, number>();
  const attemptsByLesson = new Map<string, number>();

  for (const event of activityEvents) {
    if (event.event_type !== "reading_time" || !Number.isInteger(event.duration_seconds) ||
        (event.duration_seconds ?? 0) < 1) continue;
    secondsByLesson.set(event.lesson_id, (secondsByLesson.get(event.lesson_id) ?? 0) + event.duration_seconds!);
  }
  for (const attempt of completedAttempts) {
    attemptsByLesson.set(attempt.lesson_id, (attemptsByLesson.get(attempt.lesson_id) ?? 0) + 1);
  }

  return new Map(lessonIds.map((lessonId) => [
    lessonId,
    {
      timeSpent: Math.round(((secondsByLesson.get(lessonId) ?? 0) / 60) * 10) / 10,
      attempts: attemptsByLesson.get(lessonId) ?? 0,
    },
  ]));
}

export class ProgressService {
  private cache: Map<string, { data: StudentProgress; expiresAt: number }> = new Map();

  /**
   * Get complete progress data for a user
   */
  async getProgress(userId: string): Promise<ServiceResponse<StudentProgress>> {
    try {
      // Check cache
      const cached = this.getFromCache(userId);
      if (cached) {
        return {
          success: true,
          data: cached,
          cached: true,
          timestamp: new Date().toISOString(),
        };
      }

      // Aggregate progress from multiple sources
      // Fetch the learner's lesson rows and persisted metrics once. The same
      // snapshot feeds curriculum and subject summaries, avoiding duplicate
      // database reads on every progress refresh.
      const lessonProgress = await this.getLessonProgress(userId);
      const curriculumProgress = await this.getCurriculumProgress(userId, lessonProgress);
      const subjectProgress = await this.getSubjectProgress(userId, lessonProgress);
      const overallCompletion = this.calculateOverallCompletion(lessonProgress);

      const progress: StudentProgress = {
        curriculum: curriculumProgress,
        lessons: lessonProgress,
        subjects: subjectProgress,
        overallCompletion,
        lastUpdated: new Date().toISOString(),
      };

      // Cache the result
      this.setCache(userId, progress);

      return {
        success: true,
        data: progress,
        cached: false,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      console.error("[ProgressService] Error getting progress:", error);
      return {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
        cached: false,
        timestamp: new Date().toISOString(),
      };
    }
  }

  /**
   * Get curriculum progress
   */
  async getCurriculumProgress(userId: string, lessonProgressSnapshot?: LessonProgress[]): Promise<CurriculumProgress> {
    try {
      // Get curriculum state from existing curriculum module
      const curriculumState = await getCurriculumState(userId);
      
      if (!curriculumState) {
        return this.getEmptyCurriculumProgress();
      }

      const lessonProgress = lessonProgressSnapshot ?? await this.getLessonProgress(userId);
      return {
        totalLessons: curriculumState.allLessons.length,
        completedLessons: curriculumState.completedLessons.length,
        inProgressLessons: curriculumState.allLessons.filter(
          (l) => l.progress > 0 && l.progress < 100
        ).length,
        lockedLessons: curriculumState.lockedLessons.length,
        completionPercentage: curriculumState.completionPercent,
        weightedCompletion: this.calculateWeightedCompletion(lessonProgress),
        currentLesson: curriculumState.currentLesson?.id || null,
        recommendedNextLesson: curriculumState.recommendedNextLesson?.id || null,
      };
    } catch (error) {
      console.error("[ProgressService] Error getting curriculum progress:", error);
      return this.getEmptyCurriculumProgress();
    }
  }

  /**
   * Get lesson progress for all lessons
   */
  async getLessonProgress(userId: string, lessonId?: string): Promise<LessonProgress[]> {
    try {
      const supabase = createClient();
      let query = supabase
        .from("learn_lessons")
        .select("id, title, subject_id, progress, updated_at")
        .eq("user_id", userId);
      if (lessonId) query = query.eq("id", lessonId);

      const { data: lessons, error } = await query;
      if (error) {
        console.error("[ProgressService] Error getting lessons:", error);
        return [];
      }
      const rows = lessons ?? [];
      if (!rows.length) return [];

      const lessonIds = rows.map((lesson) => lesson.id);
      const subjectIds = [...new Set(rows.map((lesson) => lesson.subject_id).filter((id): id is string => typeof id === "string"))];
      const [activityResult, attemptResult, subjectResult] = await Promise.all([
        supabase.from("lesson_activity_events")
          .select("lesson_id,event_type,duration_seconds")
          .eq("user_id", userId)
          .in("lesson_id", lessonIds),
        supabase.from("lesson_quiz_attempts")
          .select("lesson_id")
          .eq("user_id", userId)
          .eq("status", "completed")
          .in("lesson_id", lessonIds),
        subjectIds.length
          ? supabase.from("subjects").select("id,name").eq("user_id", userId).in("id", subjectIds)
          : Promise.resolve({ data: [], error: null }),
      ]);

      const timeTrackingAvailable = !activityResult.error;
      const attemptTrackingAvailable = !attemptResult.error;
      if (activityResult.error) console.error("[ProgressService] Lesson time tracking unavailable:", activityResult.error);
      if (attemptResult.error) console.error("[ProgressService] Quiz attempt tracking unavailable:", attemptResult.error);
      if (subjectResult.error) console.error("[ProgressService] Subject-name lookup unavailable:", subjectResult.error);

      const metrics = aggregateLessonMetrics(
        lessonIds,
        activityResult.data ?? [],
        attemptResult.data ?? [],
      );
      const subjectNames = new Map((subjectResult.data ?? []).map((subject) => [subject.id, subject.name]));

      return rows.map((lesson) => {
        const metric = metrics.get(lesson.id) ?? { timeSpent: 0, attempts: 0 };
        return {
          lessonId: lesson.id,
          lessonTitle: lesson.title,
          subject: subjectNames.get(lesson.subject_id) ?? "Unknown subject",
          progress: lesson.progress || 0,
          completed: (lesson.progress || 0) >= 100,
          lastAttempted: lesson.updated_at || new Date().toISOString(),
          // These values come from their own durable event/attempt tables, not
          // invented columns on learn_lessons. A failed metrics query is
          // explicitly marked unavailable rather than presented as measured zero.
          timeSpent: timeTrackingAvailable ? metric.timeSpent : 0,
          attempts: attemptTrackingAvailable ? metric.attempts : 0,
          timeTrackingAvailable,
          attemptTrackingAvailable,
        };
      });
    } catch (error) {
      console.error("[ProgressService] Error getting lesson progress:", error);
      return [];
    }
  }

  /**
   * Get subject progress
   */
  async getSubjectProgress(
    userId: string,
    lessonProgress: LessonProgress[]
  ): Promise<SubjectProgress[]> {
    try {
      // Group lessons by subject
      const subjectMap = new Map<string, LessonProgress[]>();

      lessonProgress.forEach((lesson) => {
        if (!subjectMap.has(lesson.subject)) {
          subjectMap.set(lesson.subject, []);
        }
        subjectMap.get(lesson.subject)!.push(lesson);
      });

      // Calculate progress for each subject
      const subjectProgress: SubjectProgress[] = [];

      subjectMap.forEach((lessons, subject) => {
        const totalLessons = lessons.length;
        const completedLessons = lessons.filter((l) => l.completed).length;
        const completionPercentage = totalLessons > 0 ? (completedLessons / totalLessons) * 100 : 0;
        const averageScore = this.calculateAverageScore(lessons);
        const timeTrackingAvailable = lessons.every((lesson) => lesson.timeTrackingAvailable !== false);
        const attemptTrackingAvailable = lessons.every((lesson) => lesson.attemptTrackingAvailable !== false);
        const timeSpent = lessons.reduce(
          (sum, lesson) => sum + (lesson.timeTrackingAvailable === false ? 0 : lesson.timeSpent),
          0,
        );

        subjectProgress.push({
          subject,
          totalLessons,
          completedLessons,
          completionPercentage,
          averageScore,
          timeSpent,
          timeTrackingAvailable,
          attemptTrackingAvailable,
        });
      });

      return subjectProgress;
    } catch (error) {
      console.error("[ProgressService] Error getting subject progress:", error);
      return [];
    }
  }

  /**
   * Update progress for a lesson
   */
  async updateProgress(userId: string, progress: Partial<LessonProgress>): Promise<void> {
    try {
      const supabase = createClient();

      if (progress.lessonId && progress.progress !== undefined) {
        const { error } = await supabase
          .from("learn_lessons")
          .update({
            progress: progress.progress,
            updated_at: new Date().toISOString(),
          })
          .eq("user_id", userId)
          .eq("id", progress.lessonId);

        if (error) {
          console.error("[ProgressService] Error updating progress:", error);
          throw error;
        }

        // Invalidate cache
        this.invalidateCache(userId);
      }
    } catch (error) {
      console.error("[ProgressService] Error updating progress:", error);
      throw error;
    }
  }

  /**
   * Invalidate cache for a user
   */
  async invalidateCache(userId: string): Promise<void> {
    this.cache.delete(userId);
  }

  /**
   * Calculate overall completion percentage
   */
  private calculateOverallCompletion(lessonProgress: LessonProgress[]): number {
    if (lessonProgress.length === 0) return 0;
    const totalProgress = lessonProgress.reduce((sum, lesson) => sum + lesson.progress, 0);
    return Math.round(totalProgress / lessonProgress.length);
  }

  /**
   * Calculate weighted completion percentage
   */
  private calculateWeightedCompletion(lessonProgress: LessonProgress[]): number {
    if (lessonProgress.length === 0) return 0;

    // No curriculum-defined lesson weights exist in the current contract.
    // Weighting a lesson by its own progress excludes untouched lessons and
    // overstates completion (for example, [0, 100] incorrectly becomes 100%).
    // Use an equal-weight mean until authoritative lesson weights are available.
    const totalProgress = lessonProgress.reduce((sum, lesson) => sum + lesson.progress, 0);
    return Math.round(totalProgress / lessonProgress.length);
  }

  /**
   * Calculate average score for lessons
   */
  private calculateAverageScore(lessons: LessonProgress[]): number {
    if (lessons.length === 0) return 0;

    // TODO: Implement actual score tracking
    // For now, use progress as a proxy for score
    const totalScore = lessons.reduce((sum, lesson) => sum + lesson.progress, 0);
    return Math.round(totalScore / lessons.length);
  }

  /**
   * Get empty curriculum progress
   */
  private getEmptyCurriculumProgress(): CurriculumProgress {
    return {
      totalLessons: 0,
      completedLessons: 0,
      inProgressLessons: 0,
      lockedLessons: 0,
      completionPercentage: 0,
      weightedCompletion: 0,
      currentLesson: null,
      recommendedNextLesson: null,
    };
  }

  /**
   * Get from cache
   */
  private getFromCache(userId: string): StudentProgress | null {
    const cached = this.cache.get(userId);
    if (!cached) return null;

    if (Date.now() > cached.expiresAt) {
      this.cache.delete(userId);
      return null;
    }

    return cached.data;
  }

  /**
   * Set cache
   */
  private setCache(userId: string, data: StudentProgress): void {
    this.cache.set(userId, {
      data,
      expiresAt: Date.now() + CACHE_TTL * 1000,
    });
  }
}

// Export singleton instance
export const progressService = new ProgressService();
