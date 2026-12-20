# Account Deletion Retention Policy

**Status:** Approved working product policy for implementation and review. This document does not authorize production deletion, public deletion requests, or activation of a deletion worker.
**Adopted:** 2026-12-20
**Scope:** ShadeCode Student accounts and data associated with learner, teacher, school, and community activity.

## 1. Core rule

Deleting an account must remove the person's personal account data without destroying educational resources, another person's records, or institutional history that ShadeCode is required and permitted to retain. Data must not be retained in identifiable form merely because deletion is technically inconvenient.

## 2. Default treatment

| Data class | Default treatment |
|---|---|
| Personal learner profile, preferences, private notes, study plans, attempts, progress and personal derived state | Delete, subject to dependency-safe cleanup and any separately approved retention requirement. |
| Unpublished personal drafts and private uploads | Delete verified user-owned records and files. |
| Published educational resources authored by the departing user | Retain only resources selected for continued educational use; transfer stewardship to ShadeCode where the system supports a valid transfer; remove or neutralise personal attribution. Preserve provenance internally only where necessary and lawful. |
| Reviews and moderation contributions | Preserve only where needed to maintain resource integrity, moderation history or institutional accountability; replace public attribution with a neutral deleted-account label. Do not retain unnecessary personal identifiers. |
| School announcements, attendance, class records and institutional resources | Preserve the shared/institutional record where required for school operations or accountability. Remove or neutralise the departing person's direct identifiers where lawful and technically safe. Do not erase another person's participation or the school's record. |
| Messages and multi-party conversations | Do not delete another participant's copy or shared conversation solely because one account is deleted. Apply a separate communication-content retention rule, remove the departing account's direct identity where appropriate, and escalate sensitive or ambiguous content for review. |
| Community contributions | Delete pending/private contributions by default. Retain published contributions only when they provide continuing community value and can be safely de-attributed; otherwise remove them. |
| Shared curriculum, past papers, product assets and ShadeCode-owned resources | Preserve. Never delete these because an individual account is removed. |
| Operational, security, financial or legal records | Retain only for a documented, justified period and minimise or anonymise personal data wherever possible. A retention schedule and legal review are required before release. |
| Analytics and AI request metadata | Delete user-linked records or irreversibly aggregate them. Nulling a user ID alone is not sufficient if session IDs, anonymous IDs, prompts, response metadata or JSON properties can still identify or reconstruct the user. |
| Storage objects | Delete only after exact ownership is proven and all references are checked. Preserve shared objects and media referenced by retained published content. |

## 3. Published content stewardship

- Retention is not automatic for every published item. ShadeCode must first determine whether the item is still useful, safe, accurate enough to remain published, and free of unresolved rights or safeguarding concerns.
- Where retained, transfer operational ownership to a ShadeCode-controlled steward identity or equivalent ownership model. Do not impersonate the former author or fabricate a new human author.
- Public attribution should become a neutral label such as **Former ShadeCode contributor** or **Deleted account**.
- Preserve a minimal provenance record only when needed for integrity, dispute resolution or legal obligations. Keep it access-restricted and time-bounded.
- If safe transfer, anonymisation or rights verification is unavailable, move the item to manual review and unpublish it until resolved.

## 4. Manual-review triggers

Do not automatically delete or anonymise records when:
- ownership is shared, disputed, institutional or unclear;
- a foreign-key restriction or dependent record indicates another person's data may be affected;
- a published resource has unresolved licensing, safeguarding, accuracy or media-reference questions;
- message content contains sensitive information about another participant;
- a legal, financial, security or school retention obligation is plausible but not yet classified;
- a Storage object cannot be tied to an exact owner and reference graph.

Manual review must not be treated as successful deletion. The request remains visibly incomplete until the issue is resolved under a documented rule.

## 5. Required safeguards before release

1. Implement an idempotent, staged request and worker lifecycle with recent-authentication verification from a verified server-side JWT claim.
2. Freeze new writes and exam-outbox processing before cleanup; retain the atomic deletion fence.
3. Build a versioned per-table and per-bucket deletion manifest from verified ownership and dependency semantics. Candidate inventory lists are not executable instructions.
4. Verify exact Storage object ownership and references; never perform bucket-wide deletion.
5. Test with at least two disposable accounts and overlapping shared school, community, review and published-content fixtures.
6. Prove that a failed Storage or database stage blocks Auth deletion, retries are safe, and stale worker leases cannot overwrite newer work.
7. Verify Web and native clients' request/status behaviour, including offline handling. No client may report deletion complete before server-side verification.
8. Complete legal, privacy, child/guardian consent, processor and retention-schedule review before publishing definitive user-facing promises.
9. Keep the feature unavailable in production until all release gates pass and an explicit go/no-go is recorded.

## 6. Non-goals

- This policy does not authorise immediate production deletion or changes to production data.
- It does not authorise deleting all rows matching a user UUID.
- It does not authorise retaining all published content indefinitely.
- It does not replace legal review or a complete personal-data and processor inventory.
- It does not permit account deletion to become a permanent freeze with no working, retryable completion path.

## 7. Acceptance principle

A deletion is complete only when all in-scope personal data and verified owned files have been handled according to this policy, shared and other-user data remain intact, Auth deletion has succeeded, and the system can demonstrate that no required cleanup stage remains outstanding.
