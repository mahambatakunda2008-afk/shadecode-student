# Shadecode Student Android

This is a **native Android client**, implemented with Kotlin and Jetpack Compose. It does not embed the Next.js website in a WebView.

## Product architecture

- **Web:** Next.js app at https://shadecodestudent.vercel.app
- **Android:** native Compose screens, Supabase Auth/REST, Room local database, DataStore session/profile cache, WorkManager sync, and native Cortex runtime components.
- **Offline:** after a learner has signed in and their subjects/lessons have synced at least once, cached subjects, cached lesson content, local lesson progress, supported on-device Cortex flows, image-to-text extraction, and explicitly downloaded past-paper PDFs can remain available without a connection. New accounts still need internet for initial authentication. Cloud AI, remote updates, the remote paper catalogue and downloading new papers require connectivity.
- **Snap & Extract:** the native app includes an image picker, a memory-conscious source preview, and bundled on-device Latin OCR. Extracted text is editable and can be copied/shared; raw OCR and edited text can be saved to a private app-local library (up to 20 recent extracts, with a per-text size limit). The library can be searched offline by title or text content. Deleting an extract removes its local text record. Source images are not copied into that library, and saved source URIs may no longer be readable later. Spacing cleanup and phrase redaction operate on a text copy. It does not yet interpret graphs/diagrams, translate offline, process audio/video, or redact original image pixels. OCR must be reviewed before exam use.
- **Package:** `com.shadecode.student`

Offline does **not** mean every web feature is already implemented in the Android client. The native app currently has a smaller feature surface than the web app. Native feature parity, robust conflict resolution, and an iOS SwiftUI client remain explicit work items. The Android client now has an opt-in first-visit starter-pack flow for papers already available through the authorized catalogue; this is not a claim that complete papers are bundled with the APK or that redistribution rights are granted. Downloaded past papers are saved privately on-device and can be reopened offline; no real board paper is bundled until redistribution permission/licensing is documented.

## Native local workspace

A guest-capable local workspace foundation is being added independently of authenticated account storage. It uses a workspace-specific Room database, and the native Virtual Lab notebook now writes to that workspace. Earlier account-scoped notebook entries remain visible as a separate read-only legacy section; they are not silently merged or deleted.

See [the native local workspace foundation](../docs/architecture/NATIVE_LOCAL_WORKSPACE_FOUNDATION.md) for migration boundaries and remaining backup work. Native workspace export/import is not yet available, so local-only workspace data is not a substitute for a backup.

## Build locally

Prerequisites:

- Android Studio / Android SDK
- JDK 17+
- Gradle wrapper included in this directory

From the repository root on Windows:

```powershell
cd android
.`\gradlew.bat assembleDebug
```

On macOS/Linux:

```bash
cd android
./gradlew assembleDebug
```

The Android release workflow always produces an unsigned debug APK for preview/testing. Once the persistent signing secrets are configured, it also builds a signed release APK and Play Store AAB, generates a SHA-256 checksum manifest, and attaches these files to a tagged GitHub release. The signed path has not yet been verified by a production-signed build.

## Production signing

GitHub Actions reads these secrets when a production-signed artifact is required:

- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

Never commit signing keys, keystores, or Play service-account credentials. Unsigned artifacts are for testing only and must not be submitted to Google Play as production releases.

## Tagged release

After the intended changes are merged to `main`, push a tag matching `android-v*`. The Android workflow then builds the APK and AAB and publishes them as a GitHub Release.


## Current release and product work register

See [the subject-personalization and Android release register](../docs/roadmaps/SUBJECT_PERSONALIZATION_AND_ANDROID_RELEASE_REGISTER_2026-10-27.md) for the agreed scope, implementation findings, acceptance criteria, release checklist, and items still incomplete.

Important release rule: a commit or a successful build is not proof of a production release. Match the build artifact's workflow `head_sha` to the exact source commit. Confirm signing before calling an APK production-ready. Real-device smoke testing and Google Play publication must be reported separately and only after they occur.

The mobile release checklist covers startup, authentication/profile, navigation, offline Snap & Extract, saved-extract search, persistence, supported Android versions/ABIs, and the status of signing credentials. Subject selection and profile personalization must be aligned with the web client; a web-only change does not automatically ship in the native app.


## Learner-account storage isolation

The native Room database is opened with a separate, deterministic SHA-256-derived filename for each authenticated learner account. This isolates subject and lesson tables, which do not carry an account column, as well as account-owned progress and queued database sync rows. The account ID is never embedded in the filename. The previous shared database file is intentionally left untouched and is not opened by the account-scoped client: its unowned subject/lesson rows cannot safely be attributed to a learner after the fact. DataStore session credentials, cached profiles, and pending native operations remain separately account-keyed. Signing out does not delete a learner's private local data.

This is a source-level privacy hardening change. Android CI and account-switch runtime tests must pass before it is considered verified.

Snap & Extract artifacts, including copied source images and visual crops, are also stored under the same SHA-256-derived learner-specific directory. The prior unscoped extract folder is left untouched and is not shown to any account because its historical artifacts do not record an owner. This avoids exposing one learner's work to another on a shared device.
