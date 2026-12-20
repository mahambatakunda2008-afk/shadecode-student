import type { Page, Route } from "@playwright/test";

const LESSON_ID = "00000000-0000-4000-8000-000000000711";
const QUESTIONS = [
  { id: 1, question: "Which representation uses only two digits?", options: ["Decimal", "Binary", "Hexadecimal", "Roman"], correctIndex: 1, explanation: "Binary is base two and uses only 0 and 1." },
  { id: 2, question: "What is the binary value of decimal 2?", options: ["01", "10", "11", "100"], correctIndex: 1, explanation: "The binary place value 2 represents decimal two." },
  { id: 3, question: "How many bits are in one byte?", options: ["4", "8", "16", "32"], correctIndex: 1, explanation: "A byte contains eight bits." },
  { id: 4, question: "Which number is largest in binary?", options: ["0011", "0100", "0110", "0010"], correctIndex: 2, explanation: "0110 represents six, which is the largest value listed." },
  { id: 5, question: "What is 1 + 1 in binary?", options: ["0", "1", "10", "11"], correctIndex: 2, explanation: "Binary addition carries into the next place, producing 10." },
];
const LESSON = {
  id: LESSON_ID,
  title: "Binary number systems",
  subject: "Computer Science",
  subjectId: "00000000-0000-4000-8000-000000000712",
  topic: "Binary number systems",
  description: "A deterministic browser-test lesson for offline recovery.",
  difficulty: "medium",
  progress: 0,
  completed: false,
  updated_at: "2026-12-20T00:00:00.000Z",
  blocks: [
    { type: "objective", content: "Understand how binary represents information using two states." },
    { type: "concept", content: "Binary is a base-two number system. It represents values using only the digits zero and one. Each position represents a power of two, beginning with one at the rightmost position. Moving left, the place values double: 1, 2, 4, 8, 16 and so on. A digit of one means that place value is included in the total, while a zero means it is not included. This positional structure lets computers represent numbers and encode information using two stable electrical states." },
    { type: "example", content: "For example, binary 1011 represents 8 + 0 + 2 + 1, which equals decimal 11. To convert a binary number to decimal, multiply each digit by its place value and add the results. To convert a small positive decimal number to binary, repeatedly identify the powers of two that sum to the number." },
    { type: "practice", content: "Try converting decimal 13 into binary. The place values 8, 4 and 1 are needed, so the representation is 1101. Check each position by adding its corresponding power of two." },
  ],
};
type Attempt = { attemptId: string; answers?: number[]; result?: Record<string, unknown>; completedAt?: string };
function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
}

/**
 * A fully synthetic lesson and quiz API for browser recovery tests.
 * It lives only in Playwright's route layer: no learner rows, lesson records,
 * or quiz attempts are created in the connected Supabase project.
 */
export async function installOfflineLessonFixture(page: Page): Promise<void> {
  const attempts = new Map<string, Attempt>();
  await page.route("**/api/learn**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const online = await page.evaluate(() => navigator.onLine).catch(() => false);
    if (!online) return route.abort("internetdisconnected");

    if (url.pathname === "/api/learn" && method === "GET") {
      const lessonId = url.searchParams.get("lessonId");
      return json(route, lessonId ? { lesson: LESSON } : {
        lessons: [LESSON],
        subjects: [{ id: LESSON.subjectId, name: LESSON.subject, lessonCount: 1 }],
      });
    }

    if (url.pathname === "/api/learn/quiz/attempt" && method === "GET") {
      return json(route, { attempt: null });
    }

    if (url.pathname === "/api/learn/quiz/attempt/history" && method === "GET") {
      const history = [...attempts.values()].filter((attempt) => attempt.result).map((attempt) => {
        const result = attempt.result!;
        const correct = Number(result.correctCount);
        const total = Number(result.questionCount);
        return {
          attemptId: attempt.attemptId,
          lessonId: LESSON_ID,
          correct,
          total,
          percentage: Number(result.score),
          completedAt: attempt.completedAt,
          offlinePractice: false,
          verified: true,
        };
      });
      return json(route, { attempts: history });
    }

    if (url.pathname === "/api/learn/quiz" && method === "POST") {
      const attemptId = crypto.randomUUID();
      attempts.set(attemptId, { attemptId });
      const questions = QUESTIONS.map(({ correctIndex: _answer, ...question }) => question);
      return json(route, { attemptId, questions });
    }

    const attemptMatch = url.pathname.match(/^\/api\/learn\/quiz\/attempt\/([0-9a-f-]{36})$/i);
    if (attemptMatch && method === "GET") {
      const attempt = attempts.get(attemptMatch[1]);
      if (!attempt) return json(route, { error: "Quiz attempt not found." }, 404);
      if (attempt.result) return json(route, {
        attemptId: attempt.attemptId,
        lessonId: LESSON_ID,
        status: "completed",
        result: attempt.result,
        completedAt: attempt.completedAt,
      });
      return json(route, {
        attemptId: attempt.attemptId,
        lessonId: LESSON_ID,
        status: "issued",
        questions: QUESTIONS.map(({ correctIndex: _answer, ...question }) => question),
        createdAt: "2026-12-20T00:00:00.000Z",
      });
    }

    if (url.pathname === "/api/learn/quiz/submit" && method === "POST") {
      let body: { attemptId?: string; answers?: number[] } = {};
      try {
        body = request.postDataJSON() as { attemptId?: string; answers?: number[] };
      } catch {
        // Keep malformed or empty request bodies as an empty object for validation below.
      }
      const attempt = typeof body.attemptId === "string" ? attempts.get(body.attemptId) : undefined;
      if (!attempt || !Array.isArray(body.answers) || body.answers.length !== QUESTIONS.length) {
        return json(route, { error: "Fixture received an invalid quiz submission." }, 400);
      }
      const answers = body.answers;
      const correctCount = QUESTIONS.reduce((count, question, index) => count + (answers[index] === question.correctIndex ? 1 : 0), 0);
      const completedAt = new Date().toISOString();
      const result = {
        attemptId: attempt.attemptId,
        correctCount,
        questionCount: QUESTIONS.length,
        score: Math.round((correctCount / QUESTIONS.length) * 100),
        questions: QUESTIONS.map((question, index) => ({
          id: question.id,
          question: question.question,
          options: question.options,
          selectedIndex: answers[index],
          correctIndex: question.correctIndex,
          explanation: question.explanation,
        })),
      };
      attempt.answers = answers;
      attempt.result = result;
      attempt.completedAt = completedAt;
      return json(route, result);
    }

    return route.continue();
  });
}
