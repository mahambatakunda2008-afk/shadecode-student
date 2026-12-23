# Account Deletion: Cortex-Adjacent Table Audit

**Date:** 2026-12-22  
**Branch:** integration/account-erasure-clean-main  
**Status:** read-only evidence addendum; no deletion approval

## Scope

This pass examined four of the remaining user-linked tables: learning_paths, user_profiles, user_achievements and user_past_paper_state. Live schema, FK actions, RLS policies and triggers were inspected without selecting account-level row contents.

## Live schema and aggregate counts

| Table | Total rows | Owner key | Auth FK | Primary/unique key |
|---|---:|---|---|---|
| learning_paths | 43 | user_id UUID NOT NULL | ON DELETE CASCADE | id; UNIQUE(user_id) |
| user_profiles | 80 | user_id UUID NOT NULL | ON DELETE CASCADE | id; UNIQUE(user_id) |
| user_achievements | 6 | user_id UUID NOT NULL | ON DELETE CASCADE | id; UNIQUE(user_id, achievement_id) |
| user_past_paper_state | 9 | user_id UUID NOT NULL | ON DELETE CASCADE | PRIMARY KEY(user_id, paper_id) |

Additional FK: user_past_paper_state.paper_id references shared past_papers(id) ON DELETE CASCADE. The worker must delete only the departing user's state rows. It must not delete shared past_papers rows; deleting a paper would otherwise cascade state for every learner who used that paper.

## Table-specific disposition and writers

### learning_paths

- Contains learner-level recommendations and study settings: recommended_subjects, daily_goal_minutes, focus_mode and difficulty_level.
- RLS policies constrain SELECT/INSERT/UPDATE to auth.uid() = user_id. UPDATE policy has no WITH CHECK in the live policy output; inspect whether ownership reassignment is otherwise prevented before changing policy design.
- Only observed trigger is BEFORE UPDATE handle_updated_at(), which changes updated_at.
- Source writer found in src/lib/cortex/generateCourse.ts: generateCourseForUser attempts an upsert after creating a course.
- **Schema drift:** the current source writes title and description, but the live table column inventory does not contain either column. The code also ignores the returned Supabase error. Treat this writer as unsuccessful/uncertain for this table; do not assume those fields are persisted. This is a separate functional defect to reconcile against migrations and product contract.
- Proposed disposition: delete the exact user's learning_paths row. No shared parent should be deleted.

### user_profiles

- Stores education_level, learning_goal, subject_interests, onboarding_completed, tour_completed, last_course_generated_at and enrolled_courses.
- RLS SELECT/INSERT/UPDATE policies are owner-scoped with auth.uid() = user_id; UPDATE includes WITH CHECK.
- Only observed trigger is BEFORE UPDATE handle_updated_at().
- Source writer found in src/lib/cortex/generateCourse.ts: reads last_course_generated_at for cooldown and updates it after generation. The update error is currently swallowed.
- Proposed disposition: delete the exact user's row. Do not confuse this table with public.profiles, which is a separate identity/profile relation and must be audited as its own node in the FK graph.

### user_achievements

- Contains account-specific unlock snapshots: achievement_id, title, description, icon, rarity, xp_reward, unlocked_at and seen.
- RLS SELECT/INSERT/UPDATE policies constrain rows to auth.uid() = user_id. The live UPDATE policy has no WITH CHECK; review before any policy change.
- Auth FK is ON DELETE CASCADE. Unique key (user_id, achievement_id) prevents duplicate unlock rows.
- Source writer found in src/lib/cortex/achievements.ts: checkAndUnlockAchievements inserts a row for a qualifying learner, then calls awardXPBySource.
- AFTER INSERT trigger notify_achievement_unlocked emits an app_notifications row for that user. This is an external table side effect, not a shared achievement definition. Account cleanup must separately remove the user's notification rows and must fence the achievement insert before the freeze snapshot. Do not delete the shared achievements catalogue.
- Proposed disposition: delete the exact user's unlock rows; separately reconcile XP/profile state and notifications.

### user_past_paper_state

- Stores a user's bookmark/progress state per paper: bookmarked, status, last_page, score, time_spent_seconds and downloaded_offline.
- Composite primary key is (user_id, paper_id). RLS ALL policy checks auth.uid() = user_id for both USING and WITH CHECK.
- The paper_id FK points to shared past_papers and cascades if the paper is deleted. Account cleanup must never delete the shared paper to remove a learner's state.
- This pass did not locate a current application writer for this table. The active native-past-paper-activity function writes learner_brain_events, not user_past_paper_state. Exact web/native bookmark and progress writers remain to be traced.
- Proposed disposition: delete exact rows where user_id is the departing account; preserve paper catalogue, Storage assets and all other learners' state.

## Branch barrier and production status

The draft lifecycle migration declares row-level write-barrier triggers for these four tables. A separate live catalog check confirms that the account lifecycle table and cleanup-permit schema are absent from production. Therefore the proposed barrier is not active in the current deployment.

## Remaining work

1. Trace every writer and caller for user_past_paper_state and verify offline queues cannot replay it after freeze.
2. Resolve learning_paths title/description schema drift and ignored upsert errors separately from account deletion.
3. Trace awardXPBySource and its downstream profile/notification writes.
4. Build A/B tests proving exact-owner deletion, shared paper/catalogue preservation, notification cleanup and no post-freeze inserts.
5. Complete the remaining twelve-table disposition review and reconcile all non-user_id actor/relationship columns.

No production rows, triggers, policies, migrations, Auth users or Storage objects were changed. The worker remains manual-review-only.

## Follow-up: exact past-paper state writer found

The previously unresolved writer is now identified:

- Route: src/app/api/exam-hub/papers/[id]/state/route.ts (POST).
- It authenticates using the Supabase server client and derives the owner from auth.getUser(); the request cannot choose user_id.
- It validates the learner's configured subjects and verifies that the paper belongs to an allowed syllabus.
- It upserts one state row keyed by (user_id, paper_id), covering bookmarks, status, page, score, time and offline-download state.
- When a paper is marked completed with a numeric score, the same request also updates cortex_memory with weak/strong subjects and capped exam-score history. This second write is best-effort and not in the same transaction as the paper-state upsert.
- The route is online HTTP, not evidence of a durable offline queue. The paper page initiates automatic in-progress state only when online.

The draft lifecycle migration declares barriers for both user_past_paper_state and cortex_memory. Production still has no lifecycle table or those draft triggers. A freeze test must race the route's first upsert and its secondary Cortex memory upsert separately; the two-step route can otherwise leave partial progress state.

The shared past_papers and syllabi records are lookup/catalogue data. Account cleanup must not delete them.

## Follow-up: achievement XP chain and profile identity

The achievement writer is server-side, not a browser-session write:

- src/lib/cortex/achievements.ts creates a Supabase service-role client, reads account stats, and inserts into user_achievements for the explicit user ID supplied by its server-side callers.
- The insert fires notify_achievement_unlocked(), which calls emit_learning_notification() and creates an app_notifications row.
- On successful achievement insertion, checkAndUnlockAchievements calls awardXPBySource().
- src/lib/xp/manager.ts uses the service-role client to call increment_xp for the same explicit user ID. This updates public.profiles, whose identity key is id rather than user_id.
- The draft lifecycle migration has a separate profile barrier on public.profiles, so this XP path must be included in the profile-specific freeze contract. The generic user_id trigger alone would not cover profiles.id.
- The notification created by the achievement trigger is another row in app_notifications and must be included in exact-owner cleanup. Deleting user_achievements does not itself delete that notification.

The achievement catalogue is static shared product data; only user_achievements unlock snapshots are account-owned. Never delete the catalogue as part of one user's erasure.

