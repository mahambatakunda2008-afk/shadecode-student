# Shared Kotlin module

This module is the platform-neutral foundation used by the native Windows client.

## Boundaries

- `commonMain` contains portable Cortex routing and subject matching.
- `commonTest` covers the portable rules.
- The Windows desktop module depends on `:shared`.
- The Android app remains independently built from its current main-branch implementation. It is intentionally not wired to this module as a dependency yet, so existing Android Cortex and Speech implementations are not shadowed or replaced during the first integration pass.

## Validation

Run from the `android/` directory:

```sh
gradle :shared:allTests :app:compileDebugKotlin
```

The native Kotlin validation workflow runs this check on pushes to `native/**`.
