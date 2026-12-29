export const SURVEY_DELAY_MS = 20_000;

const ACTIVE_LEARNING_ROUTES = [
  "/learn",
  "/study",
  "/study-plan",
  "/timetable",
  "/tasks",
  "/focus",
  "/exam-sim",
  "/exams",
  "/past-papers",
  "/studyspace",
  "/virtual-lab",
  "/comp-lab",
] as const;

export function isActiveLearningRoute(pathname: string): boolean {
  return ACTIVE_LEARNING_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}

/**
 * Delay optional survey loading and suppress its result if the route changes
 * or the component unmounts before the request completes.
 */
export function scheduleSurveyFetch<T>(
  fetchSurvey: () => Promise<T>,
  onResult: (result: T) => void,
  delayMs = SURVEY_DELAY_MS,
): () => void {
  let cancelled = false;
  const timer = setTimeout(async () => {
    try {
      const result = await fetchSurvey();
      if (!cancelled) onResult(result);
    } catch {
      // Survey delivery is best-effort and must never interrupt the app.
    }
  }, delayMs);

  return () => {
    cancelled = true;
    clearTimeout(timer);
  };
}
