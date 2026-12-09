# Student Identity & Baseline: Slice 2 Implementation

Date: 2026-12-09
Status: committed to `main`; automated verification pending.

## Changes delivered

### Canonical learner profile resolver

Added `src/lib/learner/profileResolver.ts` and tests.

- Resolves stage, board, qualification, syllabus, display name, language, subjects and onboarding state from the canonical `profiles` record first.
- Uses `user_profiles`, `academic_contexts`, account metadata and the owned `subjects` table only as compatibility/context sources.
- Uses the authenticated account ID supplied by the route; no client-provided user ID is accepted.
- Normalizes older curriculum labels such as Cambridge International and Pearson Edexcel.
- Does not invent a board or stage if neither canonical nor compatible declarations establish one.
- Falls back to a recognized canonical study level if a legacy `education_stage` contains a school-year label.

### Learner-context API

Updated `src/app/api/learner/context/route.ts`.

- Authenticates through Supabase before reading any learner data.
- Reads `profiles` by `id = user.id`.
- Reads compatibility and tertiary records by the same verified user ID.
- Returns private, non-cacheable context.
- Distinguishes profile existence from an incomplete curriculum-scoping context.
- No longer requires qualification and subject selections merely to establish that a learner profile exists. A declared stage and board are still required before returning the current curriculum-scoped `LearnerContext` contract.

### Correct canonical education-stage persistence

Updated `src/app/api/onboarding/complete/route.ts`.

The onboarding payload's `year_level` was being written into `profiles.education_stage`. That column is constrained to canonical stages such as `primary`, `lower_secondary`, `upper_secondary`, `advanced_secondary` and `tertiary`; a value such as `Form 6` is not a valid stage.

- `education_stage` now derives from the selected `study_level`.
- The actual year/form remains in its existing year-level field.
- Curriculum-board labels are normalized to the canonical constrained IDs before the profile upsert.
- Unknown board selection remains null; it is not guessed.

### Tests added

`src/lib/learner/profileResolver.test.ts` covers:

- Canonical profile priority over stale metadata.
- Compatibility fallback for tertiary profiles.
- Missing board/stage remains unknown.
- Custom curriculum mapping.
- Legacy year-label fallback to canonical study level.
- Study-level to education-stage mapping.
- Cambridge, ZIMSEC, Pearson Edexcel, IB and custom board normalization.

## Verification status

- Changes are committed directly to `main`; no pull request was opened.
- GitHub Actions CI run was observed queued, not completed. Do not claim tests, lint, typecheck or build have passed until the workflow reports a conclusion.
- Vercel reported: `Deployment rate limited — retry in 24 hours.` This is an external deployment limit, not evidence that the code passed or failed build verification.
- No production database schema or data was changed.

## Remaining Slice 2 checks

1. Wait for CI and fix any typecheck/lint/test/build failures.
2. Verify the live deployment after Vercel's rate limit clears.
3. Exercise first-time and returning account context resolution against real test accounts.
4. Confirm that learners with unknown board/stage can still use non-curriculum-scoped parts of the app without a disruptive blocker. The current typed context API deliberately returns an incomplete-context response when a curriculum-scoped context cannot be safely formed.

## Next slice

Slice 3: define and implement a durable, skippable, resumable baseline diagnostic attempt using existing trusted assessment sources. Do not create a parallel question bank. The baseline must preserve offline answers and replay safely when connectivity returns.
