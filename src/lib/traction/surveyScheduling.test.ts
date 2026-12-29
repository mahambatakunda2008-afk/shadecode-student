import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isActiveLearningRoute,
  scheduleSurveyFetch,
  SURVEY_DELAY_MS,
} from "./surveyScheduling";

afterEach(() => {
  vi.useRealTimers();
});

describe("isActiveLearningRoute", () => {
  it.each([
    "/learn",
    "/learn/lesson-1",
    "/study",
    "/study/quiz/attempt",
    "/study-plan",
    "/timetable",
    "/tasks/today",
    "/focus",
    "/exam-sim/session",
    "/exams",
    "/past-papers",
    "/studyspace/room-1",
    "/virtual-lab/physics",
    "/comp-lab",
  ])("suppresses surveys on %s", (pathname) => {
    expect(isActiveLearningRoute(pathname)).toBe(true);
  });

  it.each(["/", "/dashboard", "/learning", "/learn-more", "/settings"])(
    "allows survey scheduling on %s",
    (pathname) => {
      expect(isActiveLearningRoute(pathname)).toBe(false);
    },
  );
});

describe("scheduleSurveyFetch", () => {
  it("waits the full 20-second delay before fetching", async () => {
    vi.useFakeTimers();
    const fetchSurvey = vi.fn().mockResolvedValue("survey");
    const onResult = vi.fn();

    scheduleSurveyFetch(fetchSurvey, onResult);

    await vi.advanceTimersByTimeAsync(SURVEY_DELAY_MS - 1);
    expect(fetchSurvey).not.toHaveBeenCalled();
    expect(onResult).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(fetchSurvey).toHaveBeenCalledOnce();
    expect(onResult).toHaveBeenCalledWith("survey");
  });

  it("cancels a pending fetch when the route changes", async () => {
    vi.useFakeTimers();
    const fetchSurvey = vi.fn().mockResolvedValue("survey");
    const onResult = vi.fn();

    const cancel = scheduleSurveyFetch(fetchSurvey, onResult);
    cancel();
    await vi.advanceTimersByTimeAsync(SURVEY_DELAY_MS);

    expect(fetchSurvey).not.toHaveBeenCalled();
    expect(onResult).not.toHaveBeenCalled();
  });

  it("ignores an in-flight response after route-change cancellation", async () => {
    vi.useFakeTimers();
    let resolveFetch!: (value: string) => void;
    const fetchSurvey = vi.fn(
      () => new Promise<string>((resolve) => { resolveFetch = resolve; }),
    );
    const onResult = vi.fn();

    const cancel = scheduleSurveyFetch(fetchSurvey, onResult, 0);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchSurvey).toHaveBeenCalledOnce();

    cancel();
    resolveFetch("late survey");
    await Promise.resolve();

    expect(onResult).not.toHaveBeenCalled();
  });
});
