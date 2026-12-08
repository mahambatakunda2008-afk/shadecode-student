"use client";

import LearnPrefillGuard from "./LearnPrefillGuard";

/**
 * Learn is a device-first workspace. The authenticated app shell resolves the
 * learner identity; Learn itself must not hold its UI hostage to a live session
 * refresh. Cloud operations still require a verified access token downstream.
 */
export default function ExperienceLearn() {
  return <LearnPrefillGuard />;
}
