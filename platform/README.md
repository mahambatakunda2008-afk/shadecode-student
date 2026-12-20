# Shadecode Student native platform foundation

This is the first isolated Kotlin Multiplatform foundation for the native Windows client. It lives outside the existing Android Gradle build so the current Android app and release pipeline remain untouched.

## Projects

- `:shared`: Kotlin Multiplatform domain contracts compiled for JVM today, with common source sets and common tests.
- `:desktopApp`: native Compose Desktop application. On Windows it can produce MSI and EXE distributions.

## Build

Requires JDK 17 and Gradle 8.13 or compatible installed Gradle:

```powershell
cd platform
gradle :shared:allTests
gradle :desktopApp:run
gradle :desktopApp:packageReleaseMsi :desktopApp:packageReleaseExe
```

## Deliberate limits

This is a native shell and shared-domain starting point, not a feature-complete Windows client. It does not yet authenticate, access Supabase, store learner data, synchronize offline operations, or integrate Windows calendar/notifications/files. The displayed unknown connectivity state is a contract example, not a live network measurement.

The existing Android app remains authoritative and unchanged. Future work must migrate one complete vertical slice at a time. No learner data or production service settings are touched by this module.
