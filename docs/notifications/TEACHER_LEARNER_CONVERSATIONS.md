# Private teacher-to-learner communication

## Scope

This is the private one-to-one communication layer shared by Shadecode Student and the School Communication System. It is separate from school-wide and class announcements.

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

## Native clients

- Shadecode Student contains the native learner inbox, conversation reader and reply path. It opens from the inbox or the `/school-messages/{conversationId}` notification route without opening a web deployment.
- Shadecode Teacher is the dedicated native teacher client. Its repository contains teacher conversation creation, listing, message retrieval and reply data operations, with the teacher workspace integrating the communication workflow.
- Shadecode Administration is the dedicated native administration client for institution setup, staff/learner enrolment, groups and school-wide announcements.
- SCS is the shared communication capability and data model across these clients, not a separate fourth client.

Repositories:
- [Shadecode Student](https://github.com/mahambatakunda2008-afk/shadecode-student)
- [Shadecode Teacher](https://github.com/mahambatakunda2008-afk/shadecode-teacher)
- [Shadecode Administration](https://github.com/mahambatakunda2008-afk/shadecode-administration)

## Integration status and remaining work

- Supabase tables, RLS, RPCs and notification trigger are documented as installed in the connected project.
- The Android learner inbox, message reader and reply API are committed.
- Teacher-side conversation operations and the native teacher client are now present in the dedicated repository.
- Source presence is not proof of end-to-end operation. No institution, membership, group, teacher or learner test fixture had been established at the last integration review; create controlled synthetic records and verify role boundaries, delivery, replies and read receipts before a school pilot.
- Remote FCM delivery remains gated until Firebase project configuration and service-account credentials are installed and verified. Do not promise push delivery before testing.
- Parent/guardian communication is a separate required pilot-readiness check; do not assume the teacher-to-learner thread automatically provides a parent-facing workflow.


## Build-first integration checkpoint (2026-12-19)

SCS engineering is proceeding under the build-first delivery gate. The live technical audit, role/access findings, parent/guardian integration gaps and synthetic test plan are maintained in the [Shadecode Administration SCS technical audit](https://github.com/mahambatakunda2008-afk/shadecode-administration/blob/main/docs/SCS_TECHNICAL_AUDIT_2026-12-19.md) and [master milestones](https://github.com/mahambatakunda2008-afk/shadecode-administration/blob/main/docs/SCS_COMMERCIAL_READINESS_AND_MILESTONES.md). The current Student Android workflow must complete before its latest revision is marked build-verified. No live school fixture or real learner data is to be created for testing.
