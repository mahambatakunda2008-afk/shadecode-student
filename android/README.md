# Shadecode Student Android

This is a **native Android client**, implemented with Kotlin and Jetpack Compose. It does not embed the Next.js website in a WebView.

## Product architecture

- **Official website:** Shadecode's public website and Android download page. It is not the runtime or navigation layer for the Student app.
- **Android:** a native Kotlin/Jetpack Compose application using Supabase Auth and PostgREST, authenticated Supabase Edge Functions, Room account-scoped storage, DataStore, WorkManager and native Cortex runtimes. There is no Student WebView and no Vercel-hosted Student runtime dependency.
- **Offline learning:** after the learner signs in and completes onboarding while connected, the app automatically preloads lessons for every selected subject. A background worker refreshes this local lesson library periodically when a connection is available. Cached subjects, lessons, lesson progress, locally generated lessons, saved extracts, supported on-device Cortex flows and downloaded past-paper PDFs remain available offline. Initial authentication, first-time subject setup, cloud AI, remote updates, the remote paper catalogue and downloading new papers require connectivity.
- **Snap & Extract:** the native app includes an image picker, a memory-conscious source preview, and bundled on-device Latin OCR. Extracted text is editable and can be copied/shared; raw OCR and edited text can be saved to a private app-local library (up to 20 recent extracts, with a per-text size limit). The library can be searched offline by title or text content. Source images and visual crops are stored privately under the learner's account-scoped app directory. Spacing cleanup and phrase redaction operate on a text copy, not the original image. Graph/diagram understanding, offline translation, audio/video transcription and pixel-level image redaction are not yet supported. OCR must be reviewed before exam use.
- **Package:** `com.shadecode.student`
- **Native cloud routing:** authentication, profile, subjects, lessons, timetable, tasks, notifications, school messaging and exam catalogue reads use Supabase Auth/PostgREST. Lesson generation, Cortex Verify, task completion, focus completion, Exam Sim and signed past-paper downloads use authenticated Supabase Edge Functions. The native Student app does not call a Next.js or Vercel application endpoint.

Offline support is being expanded feature by feature. It does not mean every web feature has already reached native parity. The remaining release work is tracked in the Android release register. The Android client has an opt-in first-visit starter-pack flow for papers already available through the authorized catalogue; this is not a claim that complete papers are bundled with the APK or that redistribution rights are granted. Downloaded past papers are saved privately on-device and can be reopened offline; no real board paper is bundled until redistribution permission/licensing is documented.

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

The Android release workflow always produces an unsigned debug APK for preview/testing. With the persistent signing secrets configured, it also builds a signed release APK and Play Store AAB, verifies their signatures and Android package metadata, and generates a SHA-256 checksum manifest. This signed build path was successfully verified in Android workflow run [#4022](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50395129364) for source commit `711d9d24ea4556c2523d406cbddbdc098d3bd81c` on 2026-12-19. The APK, AAB and checksum manifest are available from that run's artifacts. The emulator smoke test was skipped in run #4022; a subsequent workflow change (commit `5f84dbac7f56be6a148fd23d35e5d0142de058cf`) makes the emulator install-and-launch check run by default. A successful signed build is not the same as a real-device acceptance test or a published tagged GitHub release.

## Latest verified Android build (2026-12-28)

For source commit `bafc09f221f4b14707f96066f4c8b9b107e4b1eb`, all three GitHub Actions workflows passed: general CI, Android emulator smoke test, and Android App. The Android App workflow compiled instrumentation tests, built the installable debug APK, verified ARMv7 native library packaging, installed and launched the app in an Android emulator, built the signed release APK and Play Store AAB, verified release signatures and package metadata, and uploaded SHA-256 checksums.

Workflow run [#52333574210](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/52333574210) uploaded debug APK, signed release APK, AAB, and checksum artifacts. These are CI artifacts, not a public GitHub release or Google Play publication. The run's successful emulator launch verifies installation/startup only. It does **not** verify Gemma model download, native inference, offline response quality, low-memory behaviour, sustained thermal performance, or recovery on a physical device. Those remain required device-acceptance tests.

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
