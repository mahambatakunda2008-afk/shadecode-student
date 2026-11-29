import { defaultExamSubject } from "./defaultSubject";
import { isGeneralSubject, matchAllowedSubject } from "@/lib/academic/subjectContract";

/** Resolve only from the learner's previously verified profile snapshot. */
export function resolveCachedExamSubject(requestedSubject: string, profileSubjects: unknown): string {
  if (!requestedSubject) return defaultExamSubject(profileSubjects);
  if (isGeneralSubject(requestedSubject)) return "";
  return matchAllowedSubject(requestedSubject, profileSubjects) ?? "";
}
