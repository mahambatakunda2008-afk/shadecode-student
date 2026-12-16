# Native school conversation implementation notes

The Android learner client includes a native inbox, conversation timeline and reply composer. The screen is reachable from the app's mail icon and from the notification centre. The FCM destination opens the inbox; in-app notification links can open a specific conversation.

The native API uses authenticated PostgREST reads under participant RLS and the reply/read RPCs. It does not use a hosted web route.

Verification boundary: Kotlin compilation and emulator/device behaviour must be confirmed by the Android workflow. The current Supabase project has zero conversation rows and zero institution/group membership rows, so end-to-end school communication cannot be exercised until controlled test memberships are provisioned. Remote push remains disabled behind the existing activation gate until Firebase configuration and real-device delivery are verified.

The production teacher interface is still outstanding: the connected repository set contains no dedicated Administration/Teacher Client repository. The legacy SCS teacher web page is local-state-only and is not the teacher product. The backend RPC contract is documented in `TEACHER_LEARNER_CONVERSATIONS.md`.
