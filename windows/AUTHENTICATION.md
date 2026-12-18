# Windows authentication foundation

The desktop authentication adapter uses the same Supabase Auth password and refresh-token endpoints as the Android native client.

- SupabaseAuthClient accepts the public Supabase URL and anon key as runtime configuration.
- The client never accepts or embeds a service-role key.
- The authenticated Supabase user UUID is the only valid learner account identifier for DesktopDatabase.open(...).
- WindowsSessionVault stores the session using Windows DPAPI, bound to the current Windows user profile.
- Access and refresh tokens are kept out of the learner SQLite database.
- Password input is accepted as a CharArray and cleared after the sign-in request.
- Non-Windows development environments intentionally cannot persist a Windows session.

This is the authentication/storage boundary only. The desktop shell still needs a sign-in screen, configuration loading, refresh-on-start orchestration, profile loading, and authenticated database wiring. Do not create a guest learner ID or open an account database before Supabase returns a verified user UUID.

The Supabase URL and public anon key must be supplied through the desktop app configuration layer. The anon key is public client configuration; Supabase RLS remains the authorization boundary.
