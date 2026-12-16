# Native school messaging

The learner-side school messaging screen is implemented in `app/src/main/java/com/shadecode/student/NativeSchoolMessages.kt` and is routed by `StudentDestinationHost.kt`.

It reads participant-scoped conversations and messages through authenticated Supabase PostgREST, sends replies through `reply_teacher_learner_conversation`, and marks incoming messages read through `mark_teacher_learner_messages_read`. The inbox is reachable from the native app bar and notification deep links.

The teacher-side authoring interface belongs in the Administration/Teacher Client. The currently connected repository set does not contain that client; do not substitute the old local-state SCS website prototype.
