# Native UI quality gate

This is the acceptance standard for every Shadecode Student native screen. A screen is not complete merely because it compiles or resembles the web app.

## 1. Visual system
- Use the shared Shadecode color scheme, typography and shape tokens. Do not introduce one-off palettes, arbitrary radii or inconsistent text scales.
- Keep the visual hierarchy calm: one clear screen title, one primary action, restrained secondary actions.
- Use cards only when they group related content. Do not wrap every paragraph, field or row in a separate card.
- Use consistent spacing and alignment. Avoid decorative gradients, excessive borders, noisy shadows and oversized empty headers.
- Keep iconography consistent and provide a meaningful accessibility description for every actionable icon.

## 2. Scrolling and layout
- Do not make users scroll to discover the screen's primary action or essential status.
- Prefer compact sections, progressive disclosure, inline expansion and focused sub-screens over long stacks of cards.
- Avoid nested vertical scrolling containers. Use one primary scroll owner per screen.
- Keep important controls reachable on small devices and when the keyboard is open.
- On wider windows, constrain reading width and use available space deliberately rather than stretching text across the display.
- Preserve scroll position and entered work when switching destinations or returning from a sub-screen.

## 3. Interaction and accessibility
- Provide at least 48 dp touch targets for interactive controls.
- Maintain readable contrast, including muted text, disabled controls and selected states.
- Support system font scaling without clipped labels, buttons or dialogs.
- Give controls clear labels, selected/disabled states and keyboard/screen-reader semantics.
- Do not communicate state through color alone.
- Confirm destructive actions and make recoverable actions reversible where practical.

## 4. States and resilience
- Every data-driven screen needs intentional loading, populated, empty, offline/stale, recoverable-error and success states.
- Never show a frightening full-screen offline error for a recoverable connection loss.
- Preserve locally saved work and show a subtle, truthful sync state.
- Do not silently discard drafts, answers, task changes or session progress.
- Retry only safe/idempotent operations and explain when an action is queued locally.

## 5. Motion and feedback
- Use motion to clarify navigation, selection and state changes, not as decoration.
- Keep transitions brief and avoid blocking the main interaction.
- Respect Android system animation settings where the implementation supports it.
- Use haptics sparingly and only for meaningful confirmations or controls.

## 6. Notifications
- Use separate channels for study reminders, task deadlines, exam sessions, announcements and system updates.
- Ask for notification permission in context, not at first launch.
- Let learners control categories through Android notification settings.
- Schedule reminders with durable native infrastructure; avoid unnecessary exact-alarm privileges.
- Cancel task reminders when tasks are completed or removed.
- Keep messages concise, non-judgmental and actionable. Avoid duplicate, noisy or engagement-bait notifications.
- Tapping a notification must open the relevant native destination, not a hosted web page.
- Push delivery, local scheduling, permission state and deep-link routing must be tested separately.

## 7. Definition of done
A screen passes only when its visual hierarchy, scrolling, accessibility, interaction states, offline behavior, notification behavior (where relevant), and navigation have been reviewed. Build success is necessary, never sufficient.
