/**
 * /lib/studyPlan/generator.ts
 *
 * AI-Assisted Study Plan Generator
 *
 * Creates personalized study plans based on goals, available time, and learning data
 */

import { StudyGoals, StudyPlan, StudySession, WeeklySchedule, RevisionBlock, CatchUpRecommendation } from "./types";
import { getMemory } from "@/lib/cortex/memory";

export interface StudyPlanInput extends StudyGoals {
  userId: string;
  startDate?: string;
  /**
   * Real per-subject topic data, computed by the caller (e.g. from
   * topic_mastery for weak/at-risk topics, and curriculum coverage's
   * missingTopics for genuinely new material) so this module never has
   * to guess or fabricate a specific-sounding topic name. Optional --
   * when a subject has no hints, session topics for that subject fall
   * back to an honestly generic label rather than a made-up specific one.
   * See selectSessionTopic() below.
   */
  topicHints?: Record<string, { weak: string[]; fresh: string[] }>;
}

/**
 * Generate a complete study plan based on goals and learning history
 */
export async function generateStudyPlan(input: StudyPlanInput): Promise<StudyPlan> {
  const { userId, targetGrade, examDate, availableHoursPerWeek, subjects, prioritySubjects, startDate, topicHints } = input;

  // Get user's learning memory for personalization
  const memory = await getMemory(userId);

  // Calculate study timeline
  const start = startDate ? new Date(startDate) : new Date();
  const end = new Date(examDate);
  const totalWeeks = Math.ceil((end.getTime() - start.getTime()) / (7 * 24 * 60 * 60 * 1000));
  const totalDays = Math.ceil((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000));

  // Generate weekly schedules
  const weeklySchedules: WeeklySchedule[] = [];
  const allSessions: StudySession[] = [];

  for (let week = 0; week < totalWeeks; week++) {
    const weekStart = new Date(start);
    weekStart.setDate(weekStart.getDate() + week * 7);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 6);

    const weekSessions = generateWeeklySessions({
      weekNumber: week + 1,
      startDate: weekStart.toISOString(),
      endDate: weekEnd.toISOString(),
      subjects,
      prioritySubjects,
      availableHoursPerWeek,
      totalWeeks,
      currentWeek: week + 1,
      weakSubjects: memory.weakSubjects || [],
      strongSubjects: memory.strongSubjects || [],
      topicHints,
    });

    weeklySchedules.push(weekSessions);
    allSessions.push(...weekSessions.sessions);
  }

  // Generate revision blocks based on weak areas
  const revisionBlocks = generateRevisionBlocks({
    subjects,
    weakSubjects: memory.weakSubjects || [],
    examDate,
    totalWeeks,
    availableHoursPerWeek,
    topicHints,
  });

  // Generate catch-up recommendations (empty for new plan)
  const catchUpRecommendations: CatchUpRecommendation[] = [];

  const plan: StudyPlan = {
    id: crypto.randomUUID(),
    userId,
    goals: {
      targetGrade,
      examDate,
      availableHoursPerWeek,
      subjects,
      prioritySubjects,
    },
    startDate: start.toISOString(),
    endDate: end.toISOString(),
    weeklySchedules,
    revisionBlocks,
    catchUpRecommendations,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    isActive: true,
  };

  return plan;
}

interface WeeklySessionsInput {
  weekNumber: number;
  startDate: string;
  endDate: string;
  subjects: string[];
  prioritySubjects?: string[];
  availableHoursPerWeek: number;
  totalWeeks: number;
  currentWeek: number;
  weakSubjects?: string[];
  strongSubjects?: string[];
  topicHints?: Record<string, { weak: string[]; fresh: string[] }>;
}

function generateWeeklySessions(input: WeeklySessionsInput): WeeklySchedule {
  const { weekNumber, startDate, endDate, subjects, prioritySubjects, availableHoursPerWeek, totalWeeks, currentWeek, weakSubjects, strongSubjects, topicHints } = input;

  const sessions: StudySession[] = [];
  const totalMinutes = availableHoursPerWeek * 60;
  const daysInWeek = 7;

  // Distribute time across subjects
  const subjectDistribution = calculateSubjectDistribution({
    subjects,
    prioritySubjects,
    weakSubjects,
    strongSubjects,
    totalWeeks,
    currentWeek,
  });

  // Generate sessions for each day
  const start = new Date(startDate);
  for (let day = 0; day < daysInWeek; day++) {
    const currentDate = new Date(start);
    currentDate.setDate(currentDate.getDate() + day);

    // Skip weekends (optional - can be configured)
    const dayOfWeek = currentDate.getDay();
    if (dayOfWeek === 0 || dayOfWeek === 6) continue; // Skip Saturday and Sunday

    // Allocate time for this day
    const dailyMinutes = Math.round(totalMinutes / 5); // 5 study days per week

    // Distribute daily time across subjects
    let remainingMinutes = dailyMinutes;
    let subjectIndex = 0;

    while (remainingMinutes > 30 && subjectIndex < subjects.length) {
      const subject = subjects[subjectIndex];
      const subjectAllocation = Math.round(dailyMinutes * (subjectDistribution[subject] || 1 / subjects.length));
      const sessionMinutes = Math.min(subjectAllocation, remainingMinutes);

      if (sessionMinutes >= 30) {
        const sessionType = determineSessionType({
          subject,
          weakSubjects,
          currentWeek,
          totalWeeks,
        });

        sessions.push({
          id: crypto.randomUUID(),
          date: currentDate.toISOString(),
          subject,
          topic: selectSessionTopic(subject, sessionType, topicHints?.[subject]),
          durationMinutes: sessionMinutes,
          type: sessionType,
          completed: false,
        });
      }

      remainingMinutes -= sessionMinutes;
      subjectIndex++;
    }
  }

  const totalPlannedMinutes = sessions.reduce((sum, s) => sum + s.durationMinutes, 0);

  return {
    weekNumber,
    startDate,
    endDate,
    sessions,
    totalPlannedMinutes,
    totalCompletedMinutes: 0,
    progress: 0,
  };
}

interface SubjectDistributionInput {
  subjects: string[];
  prioritySubjects?: string[];
  weakSubjects?: string[];
  strongSubjects?: string[];
  totalWeeks: number;
  currentWeek: number;
}

function calculateSubjectDistribution(input: SubjectDistributionInput): Record<string, number> {
  const { subjects, prioritySubjects, weakSubjects, strongSubjects, totalWeeks, currentWeek } = input;

  const distribution: Record<string, number> = {};
  const baseWeight = 1 / subjects.length;

  subjects.forEach(subject => {
    let weight = baseWeight;

    // Increase weight for priority subjects
    if (prioritySubjects?.includes(subject)) {
      weight *= 1.5;
    }

    // Increase weight for weak subjects (more focus needed)
    if (weakSubjects?.includes(subject)) {
      weight *= 1.3;
    }

    // Decrease weight for strong subjects (less focus needed)
    if (strongSubjects?.includes(subject)) {
      weight *= 0.8;
    }

    // Adjust based on timeline (more focus on weak subjects early, revision later)
    const progress = currentWeek / totalWeeks;
    if (progress < 0.5 && weakSubjects?.includes(subject)) {
      weight *= 1.2;
    } else if (progress > 0.7 && strongSubjects?.includes(subject)) {
      weight *= 1.1; // Review strong subjects closer to exam
    }

    distribution[subject] = weight;
  });

  // Normalize weights
  const totalWeight = Object.values(distribution).reduce((sum, w) => sum + w, 0);
  Object.keys(distribution).forEach(subject => {
    distribution[subject] = distribution[subject] / totalWeight;
  });

  return distribution;
}

interface SessionTypeInput {
  subject: string;
  weakSubjects?: string[];
  currentWeek: number;
  totalWeeks: number;
}

function determineSessionType(input: SessionTypeInput): "learn" | "practice" | "revision" | "exam" | "catchup" {
  const { subject, weakSubjects, currentWeek, totalWeeks } = input;
  const progress = currentWeek / totalWeeks;

  // Early phase: focus on learning weak subjects
  if (progress < 0.3 && weakSubjects?.includes(subject)) {
    return "learn";
  }

  // Middle phase: mix of learning and practice
  if (progress < 0.6) {
    return Math.random() > 0.5 ? "learn" : "practice";
  }

  // Late phase: focus on revision
  if (progress < 0.9) {
    return "revision";
  }

  // Final phase: exam practice
  return "exam";
}

/**
 * Selects a session's topic. Was previously generateTopicPlaceholder():
 * returned a name from a hardcoded fixed list per subject/session-type
 * (e.g. "Algebra fundamentals" for every student, every time, regardless
 * of what they'd actually studied) -- fabricated content with no
 * relationship to the student it was shown to. Flagged during Blueprint
 * Reconciliation (2026-08-08) as the same class of mistake already
 * caught once in this codebase (NextActionDashboard's removed Exam
 * Readiness card).
 *
 * `hints` are real, caller-supplied data (see StudyPlanInput.topicHints):
 * `weak` from topic_mastery (low mastery / high retention risk),
 * `fresh` from curriculum coverage's missingTopics (real syllabus
 * content not yet attempted). When neither is available for a subject,
 * falls back to an honestly generic label -- "Mathematics review" is a
 * true statement; a specific invented topic name is not.
 */
export function selectSessionTopic(
  subject: string,
  sessionType: string,
  hints?: { weak: string[]; fresh: string[] }
): string {
  if (sessionType === "exam") {
    // Not topic-specific by nature -- these describe the activity, not
    // a personalized subject-matter claim, so a fixed pool is honest.
    const examActivities = ["Full past paper", "Timed practice", "Mock exam"];
    return examActivities[Math.floor(Math.random() * examActivities.length)];
  }

  if (sessionType === "learn") {
    if (hints?.fresh && hints.fresh.length > 0) {
      return hints.fresh[Math.floor(Math.random() * hints.fresh.length)];
    }
    return `${subject} — next topic`;
  }

  // practice / revision / catchup: prefer real weak/at-risk topics
  if (hints?.weak && hints.weak.length > 0) {
    return hints.weak[Math.floor(Math.random() * hints.weak.length)];
  }
  return `${subject} — core review`;
}

interface RevisionBlocksInput {
  subjects: string[];
  weakSubjects: string[];
  examDate: string;
  totalWeeks: number;
  availableHoursPerWeek: number;
  topicHints?: Record<string, { weak: string[]; fresh: string[] }>;
}

function generateRevisionBlocks(input: RevisionBlocksInput): RevisionBlock[] {
  const { subjects, weakSubjects, examDate, totalWeeks, availableHoursPerWeek, topicHints } = input;

  const blocks: RevisionBlock[] = [];
  const exam = new Date(examDate);

  // Schedule revision blocks in the final 3 weeks
  const revisionWeeks = 3;
  const revisionStartWeek = totalWeeks - revisionWeeks + 1;

  for (let week = revisionStartWeek; week <= totalWeeks; week++) {
    const weekDate = new Date(exam);
    weekDate.setDate(weekDate.getDate() - (totalWeeks - week) * 7);

    // Prioritize weak subjects for revision
    const subjectsToRevise = [...weakSubjects, ...subjects.filter(s => !weakSubjects.includes(s))].slice(0, 3);

    subjectsToRevise.forEach((subject, index) => {
      const priority: "high" | "medium" | "low" = weakSubjects.includes(subject) ? "high" : index === 0 ? "medium" : "low";
      const duration = priority === "high" ? 90 : priority === "medium" ? 60 : 45;

      blocks.push({
        id: crypto.randomUUID(),
        subject,
        topics: [selectSessionTopic(subject, "revision", topicHints?.[subject])],
        scheduledDate: weekDate.toISOString(),
        durationMinutes: duration,
        priority,
        reason: weakSubjects.includes(subject) ? "Weak area requiring focused revision" : "General revision for exam preparation",
      });
    });
  }

  return blocks;
}

/**
 * Adjust study plan based on actual progress
 */
export function adjustStudyPlan(
  plan: StudyPlan,
  completedSessions: StudySession[],
  currentWeek: number
): StudyPlan {
  const adjustments: CatchUpRecommendation[] = [];
  const updatedWeeklySchedules = [...plan.weeklySchedules];

  // Analyze progress for past weeks
  for (let week = 0; week < currentWeek - 1; week++) {
    const weekSchedule = updatedWeeklySchedules[week];
    if (!weekSchedule) continue;

    const weekSessions = weekSchedule.sessions;
    const completedInWeek = completedSessions.filter(s => {
      const sessionDate = new Date(s.date);
      const weekStart = new Date(weekSchedule.startDate);
      const weekEnd = new Date(weekSchedule.endDate);
      return sessionDate >= weekStart && sessionDate <= weekEnd;
    });

    const plannedMinutes = weekSchedule.totalPlannedMinutes;
    const completedMinutes = completedInWeek.reduce((sum, s) => sum + (s.actualDurationMinutes || s.durationMinutes), 0);
    const completionRate = completedMinutes / plannedMinutes;

    // If completion rate is below 70%, generate catch-up recommendations
    if (completionRate < 0.7) {
      const missedMinutes = plannedMinutes - completedMinutes;
      const missedSessions = weekSessions.filter(s => !completedInWeek.find(c => c.id === s.id));

      missedSessions.forEach(session => {
        adjustments.push({
          id: crypto.randomUUID(),
          subject: session.subject,
          topic: session.topic,
          missedSessions: 1,
          recommendedAction: `Complete missed ${session.type} session on ${session.subject}`,
          suggestedDate: new Date().toISOString(), // Schedule for this week
          estimatedDurationMinutes: session.durationMinutes,
        });
      });
    }

    // Update week progress
    weekSchedule.totalCompletedMinutes = completedMinutes;
    weekSchedule.progress = Math.round(completionRate * 100);
  }

  return {
    ...plan,
    weeklySchedules: updatedWeeklySchedules,
    catchUpRecommendations: [...plan.catchUpRecommendations, ...adjustments],
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Calculate study progress statistics
 */
export function calculateStudyProgress(
  plan: StudyPlan,
  completedSessions: StudySession[],
  now: Date = new Date(),
) {
  const allSessions = plan.weeklySchedules.flatMap((week) => week.sessions);
  const completed = completedSessions.filter((session) => session.completed);
  const totalSessionsPlanned = allSessions.length;
  const totalSessionsCompleted = completed.length;
  const totalPlannedMinutes = allSessions.reduce((sum, session) => sum + session.durationMinutes, 0);
  const totalCompletedMinutes = completed.reduce((sum, session) => sum + (session.actualDurationMinutes || session.durationMinutes), 0);
  const averageSessionDuration = totalSessionsCompleted > 0 ? totalCompletedMinutes / totalSessionsCompleted : 0;

  // Compare completed work with sessions that are due, not the entire future plan.
  const today = now.toISOString().slice(0, 10);
  const dueSessions = allSessions.filter((session) => session.date.slice(0, 10) <= today);
  const dueSessionIds = new Set(dueSessions.map((session) => session.id));
  const completedDueMinutes = completed
    .filter((session) => dueSessionIds.has(session.id))
    .reduce((sum, session) => sum + (session.actualDurationMinutes || session.durationMinutes), 0);
  const duePlannedMinutes = dueSessions.reduce((sum, session) => sum + session.durationMinutes, 0);
  const progress = duePlannedMinutes > 0 ? completedDueMinutes / duePlannedMinutes : 0;
  const onTrack = duePlannedMinutes === 0 || progress >= 0.8;

  // A streak may continue from yesterday when today's study is not yet complete.
  const completedDates = new Set(completed.map((session) => (session.completedAt ?? session.date).slice(0, 10)));
  const cursor = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (!completedDates.has(cursor.toISOString().slice(0, 10))) cursor.setUTCDate(cursor.getUTCDate() - 1);
  let streakDays = 0;
  while (completedDates.has(cursor.toISOString().slice(0, 10))) {
    streakDays += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  let projectedGrade: string | undefined;
  if (duePlannedMinutes > 0 && progress >= 0.9) {
    projectedGrade = plan.goals.targetGrade;
  } else if (duePlannedMinutes > 0 && progress >= 0.7) {
    const grades = ["A*", "A", "B", "C", "D", "E", "U"];
    const targetIndex = grades.indexOf(plan.goals.targetGrade);
    projectedGrade = grades[Math.min(targetIndex + 1, grades.length - 1)];
  } else if (duePlannedMinutes > 0 && progress >= 0.5) {
    const grades = ["A*", "A", "B", "C", "D", "E", "U"];
    const targetIndex = grades.indexOf(plan.goals.targetGrade);
    projectedGrade = grades[Math.min(targetIndex + 2, grades.length - 1)];
  }

  return {
    totalSessionsPlanned,
    totalSessionsCompleted,
    totalPlannedMinutes,
    totalCompletedMinutes,
    averageSessionDuration,
    streakDays,
    onTrack,
    projectedGrade,
  };
}
