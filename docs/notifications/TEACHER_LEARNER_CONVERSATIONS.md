# Private teacher-to-learner communication

## Scope

This is the private one-to-one communication layer for Shadecode Student and the School Communication System. It is separate from school-wide and class announcements.

A teacher can initiate a conversation with one learner in a class they both actively belong to. The learner can reply, ask for clarification, and continue the thread. Messages can be classified as:

- `message`: ordinary conversation
- `feedback`: formative teacher feedback
- `question`: a question requiring a response
- `work_review`: feedback on a piece of learner work
- `check_in`: an individual wellbeing or progress check-in
- `next_steps`: concrete actions for the learner

The optional subject, topic and context label let a teacher attach feedback to a subject, topic or work item without making a claim that an external assessment system is already integrated.

## Security model

- Every conversation is scoped to one institution and one active group.
- The initiating user must be an active institution member with teacher, tutor, administrator or staff role, and an active teacher/tutor/administrator group membership.
- The recipient must be an active student in the same institution and group.
- A user can read only conversations where they are the teacher or learner participant.
- Messages can be read only by the two participants.
- Direct authenticated inserts and updates are revoked. Writes go through security-definer RPCs that validate the authenticated user.
- Replies are allowed only while a conversation is open.
- Read receipts are written through an RPC and mark matching in-app notifications as read.
- The database notification trigger creates a private notification for the other participant. Feedback, work review, check-in and next-step messages use the teacher-feedback notification category; ordinary messages and questions use teacher-message.

## RPC contract

Teacher client:

`start_teacher_learner_conversation(p_institution_id, p_group_id, p_learner_id, p_body, p_message_kind, p_subject, p_topic, p_context_label)`

Learner or teacher:

`reply_teacher_learner_conversation(p_conversation_id, p_body, p_message_kind, p_context_label)`

Both participants:

`mark_teacher_learner_messages_read(p_conversation_id)`

The authenticated PostgREST resources are `teacher_learner_conversations` and `teacher_learner_messages`; RLS scopes reads to participants.

## Native learner experience

The Android app has a native Teacher messages inbox and conversation reader. It opens from the inbox entry or from a `/school-messages/{conversationId}` notification route. The learner can reply from the native screen; it does not open a web deployment.

## Integration status and remaining work

- Supabase tables, RLS, RPCs and notification trigger are installed.
- The Android inbox, message reader and reply API are committed.
- Notification type/category routing is connected to the existing in-app and push notification paths.
- No institution, membership, group, teacher or learner test records exist in the current project, so end-to-end message delivery and role tests remain blocked until a controlled school test fixture is created.
- The connected GitHub repositories do not currently expose a dedicated Administration/Teacher Client repository. The older SCS teacher page in the public website is a local-state prototype, not an authenticated client. Do not treat it as a production teacher workflow. The production teacher interface must call the RPC above from the authenticated Administration/Teacher Client once that repository is available.
- Remote FCM delivery remains gated until Firebase project configuration and service-account credentials are installed and verified.
