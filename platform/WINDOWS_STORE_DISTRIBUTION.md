# Windows distribution: Microsoft Store and direct releases

## Decision

The Microsoft Store is a first-class release channel for Shadecode Student / Cortex OS on Windows.

**Primary Store format: MSIX.** Keep the existing Compose Desktop MSI/EXE packages as a separate direct-distribution lane while they remain useful for testing or trusted direct delivery. Do not submit the current MSI/EXE installers to the Store as the default route.

Microsoft recommends MSIX for new Store submissions. The Store signs and hosts accepted MSIX packages, provides Store-managed updates, and avoids the publisher certificate requirement imposed on MSI/EXE installer submissions.

## Cost and account eligibility

Microsoft's current Partner Center onboarding flow has no developer registration fee for either Individual or Company accounts. Both routes require identity/business verification as applicable. Start onboarding only at:

- https://storedeveloper.microsoft.com/

**Account type is a legal/publisher decision, not a shortcut around verification.**

- Microsoft describes Individual accounts for publishing that is not in relation to a business, trade, or profession.
- Microsoft describes Company accounts for independent developers and businesses publishing as part of their business.
- Company verification can use a D-U-N-S number or official business-registration documents.
- Microsoft says an Individual account cannot later be converted to a Company account; a separate Company account is needed.

Shadecode is not yet incorporated. Therefore, do not register an Individual account just to get moving if the intended publisher is Shadecode as a business. First decide whether the initial listing is genuinely an individual/student publication or wait until the business has suitable registration evidence for a Company account. No account has been created or submitted by this implementation.

The registration fee is zero under the new flow; identity/business verification and Store certification still apply. Market availability and accepted documents must be confirmed in the actual Zimbabwe onboarding flow before relying on publication eligibility.

## Packaging architecture

The current Windows client is Kotlin/JVM + Compose Desktop. Its existing Compose packaging produces MSI and EXE installers, not MSIX. Store packaging is a separate build output and must not replace the working direct installer lane.

Target flow:

1. Run the existing Windows build, shared tests, desktop tests and native compilation.
2. Create the Compose Desktop distributable application image, including the app launcher, JVM runtime, libraries and resources.
3. Package that complete image as an MSIX with a Windows Application Package manifest and the correct full-trust desktop application declaration.
4. Use a reserved Partner Center package identity, publisher and version. These values must be explicit build inputs; never invent or hard-code a publisher identity before reservation.
5. Run package validation and install/launch/uninstall/upgrade tests on a clean Windows runner.
6. Upload the unsigned MSIX build artifact for review and later Partner Center submission. Microsoft signs the accepted Store package during publication.

Do not wrap the existing MSI inside MSIX as the default architecture. Package the distributable application image directly so Store installation, package identity, app notifications, updates and uninstall are controlled by one package.

The MSIX package must not request administrator privileges for ordinary learning features. Learner files, credentials and local reminders stay in per-user app data, outside the package install directory, so Store updates do not overwrite them.

## Package identity and release configuration

The following are release configuration, not source-code guesses:

- Package identity name reserved in Partner Center.
- Publisher distinguished name exactly as Partner Center supplies it.
- Publisher display name.
- Version (four numeric components).
- Supported processor architecture(s).
- App display name, visual assets and application entry point.
- Minimum supported Windows version and Windows App SDK runtime/deployment model.

Keep package identity values in repository variables or non-secret CI configuration after reservation. They are public package metadata, not credentials. Never store signing private keys or Partner Center secrets in source control.

The initial Store package is deliberately restricted to **x64**: the current Compose distributable and CI packaging lane build and validate x64 only. The manual workflow and packaging script reject ARM64 and x86 selections. Add either architecture only after a dedicated architecture-specific build, package validation and runtime test; do not advertise unsupported architectures.

The Windows Native Foundation workflow also builds and validates a CI-only MSIX using a clearly fake package identity. That artifact proves packaging mechanics only; it must never be submitted to Partner Center. The manual `Windows Store MSIX package` workflow accepts the real reserved identity after account setup.

## Direct distribution lane

The current MSI/EXE workflow remains useful for internal testing and later direct downloads. It is not automatically a public release:

- CI artifacts are temporary build outputs, not a stable download service.
- A public direct installer needs a stable HTTPS URL, versioning, update strategy and appropriate code signing.
- Microsoft Store MSI/EXE installer submissions require a standalone offline installer and a CA-trusted Authenticode signature. They do not receive the same Store-managed update behavior as MSIX.
- Do not purchase a signing certificate or add a paid hosting dependency merely to get the first Store release working.

## Store listing and certification checklist

Before submission, prepare and verify:

- Product name and publisher identity.
- Accurate description, categories, supported Windows versions and architectures.
- Screenshots captured from the actual release build.
- Privacy policy and support/contact URLs.
- Data collection, account, AI/cloud processing and offline behavior disclosures that match the shipped app.
- Age rating and content declarations.
- No broken links, placeholder screens, test credentials, debug menus or unapproved external downloads.
- Install, launch, update, repair and uninstall behavior.
- No loss of learner data across upgrades or normal uninstall; explain any user-data deletion behavior clearly.
- Accessibility, keyboard navigation, display scaling and window resizing.
- Offline startup and clear network failure/retry behavior.

The app must be usable for its described purpose and must not imply that a feature is available when it is only planned.

## Notifications and package identity

The Store-first MSIX route is also the preferred Windows notification foundation.

The current packaged helper uses the Windows Runtime `Windows.Data.Xml.Dom.XmlDocument` API to build toast XML and `Windows.UI.Notifications.ToastNotificationManager`, `ToastNotifier`, and `ScheduledToastNotification` to schedule, list and cancel notifications. It does not currently use Windows App SDK `AppNotificationManager` or `AppNotificationBuilder`. Reconcile schedules whenever a reminder is created, edited, cancelled, completed or when the app starts.

A scheduled app notification can appear while the main app is not running. Windows documents a five-minute delivery window; if the PC is off beyond that window, Windows may drop the notification. On next launch, reconcile overdue reminders and present an honest missed-reminder state. Do not promise delivery while the PC is powered off.

Use Task Scheduler or a packaged background task only if later requirements prove scheduled notifications insufficient. Do not build a Task Scheduler helper as the first solution. If a future requirement needs guaranteed catch-up after long power-off periods, assess a packaged time-trigger background task separately, including Windows execution limits and real-device tests.

Reminder content and schedule remain local. Background delivery is off until the learner opts in. No push service, Azure account, cloud reminder storage or telemetry is required for local study reminders.

## Acceptance gates

The Store release lane is not complete until all of these pass:

1. MSIX package builds from the Compose distributable without manual machine setup.
2. Package identity is injected from validated configuration and matches Partner Center reservation.
3. Package passes Windows App Certification Kit checks appropriate to Store submission.
4. Clean Windows install, first launch, sign-in, offline launch and uninstall pass.
5. Upgrade from an earlier MSIX preserves learner files, DPAPI credentials and local reminders.
6. Store-installed app notifications register and display correctly.
7. Scheduled reminders appear with the main app closed; cancellation/rescheduling removes or replaces pending notifications.
8. A powered-off PC beyond the documented delivery window is handled as a missed reminder on next launch, not claimed as guaranteed delivery.
9. CI retains MSI/EXE direct artifacts separately and does not label them Store-certified.
10. Store listing disclosures and privacy policy match actual behavior.

Until these gates pass and Partner Center certification succeeds, describe MSIX as a build/test artifact, not a published Store app.

## Official Microsoft references

- Developer account onboarding and fees: https://learn.microsoft.com/en-us/windows/apps/publish/partner-center/open-a-developer-account
- Company developer account onboarding: https://learn.microsoft.com/en-us/windows/apps/publish/partner-center/partner-center-developer-account
- Choose a Windows distribution path: https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/choose-distribution-path
- Publish your first Windows app: https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/publish-first-app
- MSIX packaging overview: https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/packaging/
- Scheduled app notifications: https://learn.microsoft.com/en-us/windows/apps/develop/notifications/app-notifications/app-notifications-scheduled
- Windows background tasks: https://learn.microsoft.com/en-us/windows/apps/windows-app-sdk/applifecycle/background-tasks
