# Windows native release verification

## Latest completed Windows package

- Source branch: `native/windows-scheduled-reminders`
- Source commit: `1ae5ce4dadbe7678bb676414e8f366cfbb59ff85`
- Workflow run: [Windows desktop client build](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50282340876)
- Result: compile, local-persistence tests, MSI packaging, EXE packaging, and artifact upload all succeeded.
- Artifact: `shadecode-student-windows-installers-247`
- Artifact size: approximately 226 MB
- Retention expiry: 1 January 2027

The artifact contains:
- `msi/Shadecode Student-0.1.0.msi`
- `exe/Shadecode Student-0.1.0.exe`

## Verification boundary

This is CI build and persistence-test verification, not a completed end-user installation test. The package still needs installation and runtime smoke testing on a Windows device. The reminder scheduler also has documented Windows constraints: the PC must be awake, the user must be signed in, and the application must remain installed.

## Integration

The Windows implementation is being staged on `native/integration-main-baseline`, based on the current main branch snapshot at the time of staging. It is kept separate from `main` while Android Speech, Cortex, and learner-data compatibility are validated.
