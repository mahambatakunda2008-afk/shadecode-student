/**
 * /lib/offline/downloadManager.ts
 *
 * Download manager for offline lesson content
 */

import { offlineStorage, OfflineLesson, OfflineNotes, OfflineQuiz, OfflineProgress } from "./storage";
import { offlineSync } from "./sync";
import { log } from "@/lib/observability";
import { cacheLessonAssets, LESSON_ASSET_CACHE } from "./lessonAssets";

export interface DownloadProgress {
  lessonId: string;
  type: "lesson" | "notes" | "quiz";
  progress: number;
  status: "pending" | "downloading" | "completed" | "error";
  error?: string;
}

class DownloadManager {
  private activeDownloads: Map<string, DownloadProgress> = new Map();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async downloadLesson(
    lessonId: string,
    lessonData: unknown,
    userId: string,
    onProgress?: (progress: number) => void
  ): Promise<void> {
    const downloadId = `${lessonId}-lesson`;
    
    this.activeDownloads.set(downloadId, {
      lessonId,
      type: "lesson",
      progress: 0,
      status: "downloading",
    });

    try {
      if (!userId) throw new Error('An authenticated owner is required to download a lesson');
      if (!lessonData || typeof lessonData !== "object") throw new Error("The lesson package is invalid.");
      const data = lessonData as Record<string, unknown>;
      if (typeof data.title !== "string" || typeof data.subject !== "string" ||
          !Array.isArray(data.blocks) || data.blocks.length === 0 ||
          !data.blocks.every((block) => Boolean(block) && typeof block === "object" &&
            typeof (block as Record<string, unknown>).type === "string" &&
            typeof (block as Record<string, unknown>).content === "string")) {
        throw new Error("The lesson is incomplete and cannot be marked offline-ready.");
      }

      const [existingLesson, localProgress] = await Promise.all([
        offlineStorage.getLesson(lessonId, userId),
        offlineStorage.getProgress(lessonId, userId),
      ]);
      const size = new TextEncoder().encode(JSON.stringify(lessonData)).byteLength;
      const media = await cacheLessonAssets(lessonData);
      if (media.missing.length > 0) {
        throw new Error(`Offline lesson is incomplete: ${media.missing.length} required media asset(s) could not be saved.`);
      }
      const offlineLesson: OfflineLesson = {
        ...(existingLesson ?? {}),
        id: lessonId,
        ownerUserId: userId,
        sourceType: data.sourceType === "published-curriculum" ? "published-curriculum" : existingLesson?.sourceType,
        sourceAssetVersion: typeof data.sourceAssetVersion === "number" ? data.sourceAssetVersion : existingLesson?.sourceAssetVersion,
        sourceUpdatedAt: typeof data.sourceUpdatedAt === "string" ? data.sourceUpdatedAt : existingLesson?.sourceUpdatedAt,
        title: data.title,
        subject: data.subject,
        description: typeof data.description === "string" ? data.description : "",
        blocks: data.blocks as Array<Record<string, unknown>>,
        difficulty: typeof data.difficulty === "string" ? data.difficulty : "medium",
        assetUrls: media.cached,
        missingAssetUrls: [],
        offlineReady: true,
        offlineContentVersion: 1,
        // Refreshing lesson content must never roll back locally recorded progress
        // or erase pending sync/recovery metadata.
        progress: localProgress?.progress ?? existingLesson?.progress ??
          (typeof data.progress === "number" ? data.progress : 0),
        completed: localProgress?.completed ?? existingLesson?.completed ?? data.completed === true,
        syncStatus: existingLesson?.syncStatus,
        syncRetryCount: existingLesson?.syncRetryCount,
        syncRetryAfter: existingLesson?.syncRetryAfter,
        syncError: existingLesson?.syncError,
        generationJobId: existingLesson?.generationJobId,
        generationPrompt: existingLesson?.generationPrompt,
        generationGoal: existingLesson?.generationGoal,
        generationLevel: existingLesson?.generationLevel,
        generationExamBoard: existingLesson?.generationExamBoard,
        generationVerifiedFallback: existingLesson?.generationVerifiedFallback,
        lastSyncedAt: existingLesson?.lastSyncedAt,
        downloadedAt: new Date().toISOString(),
        size,
      };

      await offlineStorage.saveLesson(offlineLesson);
      const progress = this.activeDownloads.get(downloadId);
      if (progress) {
        progress.progress = 100;
        progress.status = "completed";
      }
      onProgress?.(100);
    } catch (error) {
      const progress = this.activeDownloads.get(downloadId);
      if (progress) {
        progress.status = "error";
        progress.error = error instanceof Error ? error.message : "Download failed";
      }
      throw error;
    }
  }

  async downloadNotes(
    lessonId: string,
    notesContent: string,
    userId: string,
    onProgress?: (progress: number) => void
  ): Promise<void> {
    const downloadId = `${lessonId}-notes`;
    
    this.activeDownloads.set(downloadId, {
      lessonId,
      type: "notes",
      progress: 0,
      status: "downloading",
    });

    try {
      if (!userId) throw new Error("An authenticated owner is required to download notes");
      const offlineNotes: OfflineNotes = {
        lessonId,
        userId,
        content: notesContent,
        downloadedAt: new Date().toISOString(),
      };

      for (let i = 0; i <= 100; i += 20) {
        await new Promise(resolve => setTimeout(resolve, 30));
        const progress = this.activeDownloads.get(downloadId);
        if (progress) {
          progress.progress = i;
          onProgress?.(i);
        }
      }

      await offlineStorage.saveNotes(offlineNotes);
      const progress = this.activeDownloads.get(downloadId);
      if (progress) {
        progress.progress = 100;
        progress.status = "completed";
      }
      onProgress?.(100);
    } catch (error) {
      const progress = this.activeDownloads.get(downloadId);
      if (progress) {
        progress.status = "error";
        progress.error = error instanceof Error ? error.message : "Download failed";
      }
      throw error;
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async downloadQuiz(
    lessonId: string,
    quizData: unknown,
    userId: string,
    onProgress?: (progress: number) => void
  ): Promise<void> {
    const downloadId = `${lessonId}-quiz`;
    
    this.activeDownloads.set(downloadId, {
      lessonId,
      type: "quiz",
      progress: 0,
      status: "downloading",
    });

    try {
      if (!userId) throw new Error("An authenticated owner is required to download a quiz");
      const data = quizData as { questions?: unknown } | null;
      if (!data || !Array.isArray(data.questions) || data.questions.length === 0) {
        throw new Error("The quiz package contains no questions.");
      }
      const questions = data.questions.filter((value): value is OfflineQuiz["questions"][number] => {
        if (!value || typeof value !== "object") return false;
        const question = value as Record<string, unknown>;
        return (typeof question.id === "string" || typeof question.id === "number") &&
          typeof question.question === "string" &&
          Array.isArray(question.options) && question.options.length === 4 &&
          question.options.every(option => typeof option === "string") &&
          Number.isInteger(question.correctIndex) &&
          Number(question.correctIndex) >= 0 && Number(question.correctIndex) <= 3 &&
          typeof question.explanation === "string";
      });
      if (questions.length !== data.questions.length) {
        throw new Error("The quiz package contains invalid questions and was not saved.");
      }
      const offlineQuiz: OfflineQuiz = {
        lessonId,
        userId,
        questions,
        downloadedAt: new Date().toISOString(),
      };

      for (let i = 0; i <= 100; i += 20) {
        await new Promise(resolve => setTimeout(resolve, 30));
        const progress = this.activeDownloads.get(downloadId);
        if (progress) {
          progress.progress = i;
          onProgress?.(i);
        }
      }

      await offlineStorage.saveQuiz(offlineQuiz);
      const progress = this.activeDownloads.get(downloadId);
      if (progress) {
        progress.progress = 100;
        progress.status = "completed";
      }
      onProgress?.(100);
    } catch (error) {
      const progress = this.activeDownloads.get(downloadId);
      if (progress) {
        progress.status = "error";
        progress.error = error instanceof Error ? error.message : "Download failed";
      }
      throw error;
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async downloadAll(
    lessonId: string,
    lessonData: unknown,
    userId: string,
    notesContent?: string,
    quizData?: unknown,
    onProgress?: (progress: number) => void
  ): Promise<void> {
    const totalSteps = 3;
    let currentStep = 0;

    const updateProgress = (stepProgress: number) => {
      const overallProgress = Math.floor((currentStep * 100 + stepProgress) / totalSteps);
      onProgress?.(overallProgress);
    };

    try {
      await this.downloadLesson(lessonId, lessonData, userId, updateProgress);
      currentStep++;
      if (notesContent) {
        await this.downloadNotes(lessonId, notesContent, userId, updateProgress);
        currentStep++;
      } else {
        currentStep++;
      }
      if (quizData) {
        await this.downloadQuiz(lessonId, quizData, userId, updateProgress);
        currentStep++;
      } else {
        currentStep++;
      }
      onProgress?.(100);
    } catch (error) {
      throw error;
    }
  }

  getDownloadProgress(lessonId: string, type: "lesson" | "notes" | "quiz"): DownloadProgress | undefined {
    return this.activeDownloads.get(`${lessonId}-${type}`);
  }

  async isLessonDownloaded(lessonId: string, userId: string): Promise<boolean> {
    const lesson = await offlineStorage.getLesson(lessonId, userId);
    if (!lesson || lesson.offlineReady !== true || lesson.offlineContentVersion !== 1 ||
        (lesson.missingAssetUrls?.length ?? 0) > 0 ||
        !Array.isArray(lesson.blocks) || lesson.blocks.length === 0) return false;

    const assets = lesson.assetUrls ?? [];
    if (assets.length > 0) {
      if (typeof caches === "undefined") return false;
      try {
        const cache = await caches.open(LESSON_ASSET_CACHE);
        for (const url of assets) if (!(await cache.match(url))) return false;
      } catch {
        return false;
      }
    }
    return true;
  }

  async areNotesDownloaded(lessonId: string, userId: string): Promise<boolean> {
    const notes = await offlineStorage.getNotes(lessonId, userId);
    return notes !== null;
  }

  async isQuizDownloaded(lessonId: string, userId: string): Promise<boolean> {
    const quiz = await offlineStorage.getQuiz(lessonId, userId);
    return quiz !== null;
  }

  async deleteLesson(lessonId: string, userId: string): Promise<void> {
    if (!userId) throw new Error("Deleting an offline lesson requires its authenticated owner");
    await offlineStorage.deleteLesson(lessonId, userId);
    this.activeDownloads.delete(`${lessonId}-lesson`);
  }

  async getStorageSize(userId: string): Promise<number> {
    return await offlineStorage.getStorageSize(userId);
  }

  async getDownloadedLessons(userId: string): Promise<OfflineLesson[]> {
    return await offlineStorage.getAllLessons(userId);
  }

  async saveOfflineProgress(
    lessonId: string,
    userId: string,
    completed: boolean,
    progress: number,
    quizScore?: number
  ): Promise<void> {
    const offlineProgress: OfflineProgress = {
      lessonId,
      userId,
      completed,
      progress,
      quizScore,
      lastUpdated: new Date().toISOString(),
      synced: false,
    };

    await offlineStorage.saveProgress(offlineProgress);
  }

  async getOfflineProgress(lessonId: string, userId: string): Promise<OfflineProgress | null> {
    return await offlineStorage.getProgress(lessonId, userId);
  }

  /**
   * Flush offline progress. Progress lives in the local-first store and reaches
   * Supabase through the single canonical path: local op -> mutationQueue ->
   * POST /api/sync (idempotent, version-checked). This method deliberately does
   * NOT talk to the network or acknowledge operations itself: a previous
   * implementation posted to a non-existent endpoint, ignored the HTTP status,
   * and then marked the local operations as synced, silently dropping offline
   * quiz progress. Acknowledgement must only happen on a server-confirmed result.
   */
  async syncProgress(userId: string): Promise<void> {
    try {
      await offlineSync.syncAll();
    } catch (error) {
      console.error("Failed to sync progress:", error);
      log.offlineSyncFailed({
        userId,
        operation: "syncProgress",
        table: "learn_lessons",
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

export const downloadManager = new DownloadManager();