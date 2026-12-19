# AI providers: setup and diagnosis

Learn works without any AI (curated lessons, library, syllabus guide, engine practice). AI adds richer
explanations when a provider is reachable. This page covers keeping a provider working and diagnosing failures.

## Why providers looked "dead" (2026-10)

`ai_usage_logs` (30 days) showed Cloudflare **succeeding** (short answers, 3.5-5.9 s) and failing 273 times with
"This operation was aborted" at ~6 s: the app's own per-provider timeout (6 s) cut healthy providers off mid-answer
for section-sized output (~1,500 tokens). Aborts also trip the circuit breaker, which then skips the provider for 90 s.
Gemini failed in ~100 ms (permission denied: a real rejection). Groq was never configured.

Fix: lesson sections now opt in to `shareChainBudget` (see `src/lib/ai.ts`), so a working provider can use an equal
share of a 32 s first-attempt budget instead of a fixed 6 s. Worst case per request is 32 + 16 + 16 = 64 s, below the
client's 72 s wait and the route's 90 s `maxDuration` (guarded by `src/app/api/learn/sectionBudget.test.ts`).

## Cloudflare Workers AI (free tier)

Environment variables (Vercel project settings, then redeploy):

| Variable | Required | Notes |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | yes | API token with Workers AI permission (use the Workers AI template, or a custom token with Account > Workers AI). |
| `CLOUDFLARE_ACCOUNT_ID` | yes, set it explicitly | The code has a built-in fallback account id; set yours so requests never go to a different account. |
| `CLOUDFLARE_AI_MODEL` | no | Defaults to `@cf/meta/llama-3.3-70b-instruct-fp8-fast`. Must look like `@cf/vendor/model`. |
| `CLOUDFLARE_AI_FALLBACK_MODEL` | no | Tried only if the first model fails (for example a smaller model when the free allowance is used up). |

Free allowance (Cloudflare pricing page): **10,000 neurons/day on the free plan, reset 00:00 UTC.** The 70B model costs
about 205,000 neurons per million output tokens, so one 1,500-token section is roughly 360 neurons: about 27 sections
a day, or 4 to 5 whole lessons. A smaller model stretches this a lot. Cloudflare retires models over time, so pick the
fallback model from the current catalogue in your Cloudflare dashboard rather than copying a name from a blog.

## Reading the logs

```sql
select provider, success, count(*) n,
       percentile_cont(0.5) within group (order by latency_ms)::int as p50_ms,
       left(max(error_message), 140) as sample_error
from ai_usage_logs
where created_at > now() - interval '1 day'
group by provider, success order by provider, success;
```

| What you see | Meaning |
| --- | --- |
| `This operation was aborted` / `Hard timeout` | The app's timeout fired. Provider may be healthy but slow. |
| `Cloudflare HTTP 429: 4006 ... daily free allocation` | Free neurons used up. Resets at 00:00 UTC; set a smaller fallback model. |
| `Cloudflare HTTP 401/403` | Wrong token, or `CLOUDFLARE_ACCOUNT_ID` does not match the token's account. |
| Failures with p50 around 100 ms | Immediate rejection (permission denied, bad key). Not a timeout problem. |


## Multi-provider capacity and cache policy (2026-12-19)

The proposed $0-first provider strategy and current quota caveats are documented in [ZERO_COST_INFRASTRUCTURE_AND_AI_CAPACITY_PLAN_2026-12-19.md](ZERO_COST_INFRASTRUCTURE_AND_AI_CAPACITY_PLAN_2026-12-19.md).

Important corrections:
- Gemini free limits are project/model-specific. Read current RPM, input TPM and RPD in AI Studio; adding API keys to the same project does not multiply quota. Review free-tier data-use terms before processing learner content.
- Groq limits vary by model and account. Do not assume 1,000 free requests/day; the currently published free row for gpt-oss-120b shows 100 RPD and 200K TPD.
- Cloudflare Workers AI free allowance is 10,000 Neurons/day, not a fixed request count. Some models require a paid Workers plan.
- OpenRouter free models default to 50 requests/day; the 1,000/day allowance requires at least USD 10 in purchased credits and is not a $0 tier.

Do not add a second fallback router until the existing provider chain in `src/lib/ai.ts` and its call sites have been audited. Preserve task-specific model quality, bounded retries, provider budgets, rate-limit-aware fallback, usage tracking and the all-providers-down no-AI experience.

Shared answer caching must be limited to reviewed, reusable, non-personal curriculum content. Include exam board, syllabus/version, subject/topic, language, task type, prompt version, corpus version and model generation version in the cache contract. Store approval/provenance/expiry/invalidation metadata. Never cache personal learner records or treat a generated answer as verified merely because it was cached.


## Rate-limit handling implementation (2026-12-19)

The existing provider chain is in `src/lib/ai.ts`; do not create a parallel router.

- Provider chain audited: optional local Ollama, Vercel AI Gateway, Gemini, Groq, OpenRouter, Cloudflare Workers AI, optional paid OpenAI, and Caimex.
- Existing controls include bounded chain/per-provider timeouts, independent hard timeout races, per-instance circuit breakers, Gemini model cooldown, Retry-After parsing for Groq/Gemini/Caimex, usage logging and a paid OpenAI opt-in gate (`ALLOW_PAID_AI=true`).
- Gap found: OpenRouter and Cloudflare treated HTTP 429/503 as generic errors, discarding provider Retry-After guidance.
- Fixed on main: both providers now parse Retry-After for 429/503 and pass the cooldown to the existing circuit breaker. OpenRouter error bodies are retained in bounded diagnostics; Cloudflare's structured error code/message remains retained.
- Added regression tests proving a rate-limited OpenRouter is skipped during its advertised cooldown while Cloudflare continues, and a rate-limited Cloudflare account is not repeatedly called during its advertised cooldown.
- Commits: `4e5bd4bbbd51fc5080513da9144cd49675075885` (runtime), `e9f3fff40ea7c4aba2725b5d1ad5400382ea2390` (tests).
- Verification status updated 2026-12-19: GitHub Actions run `50500508458` completed successfully. Typecheck, lint, tests and build all passed; database contract jobs passed. CodeQL run `50500507505` completed successfully. The earlier two mock-header failures were corrected before this successful run.

Still outstanding: durable/shared provider budgets across server instances; account-specific live quota capture; cache design and review workflow; task-specific token budgets; quality-validated pre-generated packs; and workload/cost measurements. The current circuit breakers are in-memory per server instance, not a global quota manager.


## Follow-up: honest pricing telemetry and CI correction (2026-12-19)

- The first full CI run for the Retry-After patch found two existing Cloudflare diagnostic tests using minimal mocked `Response` objects without a `headers` property. The provider code now safely handles absent response headers while still parsing Retry-After when present.
- The run's TypeScript and lint steps passed; the test step reported 2 failures, 3,285 passes, 6 skips and 3 TODOs. The two failures were the missing mock headers, not a production API response. The build was skipped after the test failure.
- The guard fix is committed as `9ea83cc582d10192c598522b1a10aea2a82955ba`. A new full CI run was triggered by subsequent commits and is pending.
- A second telemetry issue was found: `src/lib/ai/tracker.ts` applied a generic OpenRouter rate to unknown model IDs, including active Groq/OpenRouter/Cloudflare models, and carried stale zero-cost Cloudflare entries. This could materially misstate provider costs.
- The tracker now returns `null` for unpriced models, passes SQL NULL to the nullable `estimated_cost` column, and does not increment monetary budgets with invented zero/placeholder rates. No historical production rows were rewritten.
- Static rates were cleared until model/provider-specific rates can be verified and deliberately configured. The existing `setModelCost` hook remains for explicit configuration. Token counts, provider attempts and latency remain logged independently of monetary estimates.
- Added unit coverage for explicit configured rates and unknown current model IDs.
- Relevant commits: `b6fd65d1f0f5777b46629a31cb6bda386053a003`, `9ea83cc582d10192c598522b1a10aea2a82955ba`, `3422351da2e982b46c0152b0f016f4deb156ea29`, `0bd3b156980c6cf91037e55020814e05ed004b8d`, `aa59e1c98fbd0dec9801bf7a5427ffd6b1b0d2c4`, `0492816119595fe369931a450f3594a5a7010a0d`.


## Cross-platform requirement: provider and API parity (2026-12-19)

Every provider and online capability in this document is a shared product capability. The full configured Cortex provider chain (optional local Ollama where installed, Vercel AI Gateway, Gemini, Groq, OpenRouter, Cloudflare Workers AI, optional paid OpenAI behind its explicit opt-in, and Caimex) must be available through the same server-owned orchestration to Web and every supported native client. A platform must not receive a reduced provider list or implement a separate client-side provider router.

The same rule applies to every application API, Supabase service, Edge Function, RPC, curriculum/content endpoint, sync service and future online integration. Client-specific adapters may differ, but contracts, authorization, privacy, quota handling, fallback semantics and user-visible capability must remain equivalent. See [CROSS_PLATFORM_CAPABILITY_PARITY.md](CROSS_PLATFORM_CAPABILITY_PARITY.md) and Section 13 of the master execution plan.

The endpoint-by-endpoint Web/Android/iOS/desktop audit remains open. Android API code and Web routes exist, but code presence alone is not proof of parity.
