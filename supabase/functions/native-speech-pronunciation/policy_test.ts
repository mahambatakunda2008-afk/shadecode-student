import { assertEquals } from "jsr:@std/assert@1.0.14";
import {
  filterPendingSpeechPronunciationRevisions,
  validateSpeechPronunciationReview,
  validateSpeechPronunciationSubmission,
} from "./policy.ts";

const validSubmission = {
  writtenForm: "mwana",
  engineForm: "mwaana",
  language: "SHONA",
  register: "CONVERSATIONAL",
  regionTags: ["ZW"],
  sourceReference: "text-submission-001",
  rightsBasis: "TEXT_ONLY",
  rightsAttested: true,
};

Deno.test("accepts a text-only Shona contribution with explicit rights attestation", () => {
  const result = validateSpeechPronunciationSubmission(validSubmission);
  assertEquals(result.ok, true);
  if (result.ok) {
    assertEquals(result.value.language, "SHONA");
    assertEquals(result.value.regionTags, ["ZW"]);
  }
});

Deno.test("accepts the exact native language and register enum identifiers", () => {
  for (const language of ["ENGLISH_ZIMBABWE", "SHONA", "NDEBELE", "NDAU", "TONGA", "KALANGA"]) {
    const result = validateSpeechPronunciationSubmission({ ...validSubmission, language });
    assertEquals(result.ok, true);
  }
  for (const register of ["UNKNOWN", "FORMAL", "CONVERSATIONAL", "URBAN", "YOUTH_SLANG", "ACADEMIC"]) {
    const result = validateSpeechPronunciationSubmission({ ...validSubmission, register });
    assertEquals(result.ok, true);
  }
});

Deno.test("rejects missing rights attestation and unknown rights basis", () => {
  assertEquals(validateSpeechPronunciationSubmission({ ...validSubmission, rightsAttested: false }).ok, false);
  assertEquals(validateSpeechPronunciationSubmission({ ...validSubmission, rightsBasis: "UNKNOWN" }).ok, false);
});

Deno.test("rejects multiword forms, malformed source references and duplicate regions", () => {
  assertEquals(validateSpeechPronunciationSubmission({ ...validSubmission, writtenForm: "mwana wangu" }).ok, false);
  assertEquals(validateSpeechPronunciationSubmission({ ...validSubmission, sourceReference: "person@example.com" }).ok, false);
  assertEquals(validateSpeechPronunciationSubmission({ ...validSubmission, regionTags: ["ZW", "zw"] }).ok, false);
});

Deno.test("rejects oversized fields instead of truncating them into valid values", () => {
  assertEquals(validateSpeechPronunciationSubmission({
    ...validSubmission,
    writtenForm: "a".repeat(161),
  }).ok, false);
  assertEquals(validateSpeechPronunciationSubmission({
    ...validSubmission,
    sourceReference: "source-" + "a".repeat(240),
  }).ok, false);
});

Deno.test("rejects non-string region members instead of silently dropping them", () => {
  assertEquals(validateSpeechPronunciationSubmission({ ...validSubmission, regionTags: ["ZW", 42] }).ok, false);
});

Deno.test("requires approval to explicitly clear rights", () => {
  const result = validateSpeechPronunciationReview({
    contributionId: "c2a2f2aa-2a20-4d1c-a3a1-11fce8c3a120",
    decision: "APPROVE",
    rightsDecision: "PENDING",
    noteCode: "rights-pending",
  });
  assertEquals(result.ok, false);
});

Deno.test("accepts a bounded review decision", () => {
  const result = validateSpeechPronunciationReview({
    contributionId: "c2a2f2aa-2a20-4d1c-a3a1-11fce8c3a120",
    decision: "REQUEST_CHANGES",
    rightsDecision: "PENDING",
    noteCode: "needs-pronunciation",
  });
  assertEquals(result.ok, true);
});


Deno.test("review queue hides only the exact revision already reviewed", () => {
  const contributions = [
    { id: "a", revision: 1 },
    { id: "a", revision: 2 },
    { id: "b", revision: 1 },
  ];
  const reviews = [
    { contribution_id: "a", revision: 1 },
    { contribution_id: "b", revision: 1 },
  ];
  assertEquals(filterPendingSpeechPronunciationRevisions(contributions, reviews), [
    { id: "a", revision: 2 },
  ]);
});
