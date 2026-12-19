# ShadeCode Economic Intelligence & Commercial Systems

**Established:** 2026-12-19  
**Status:** Strategic workstream approved; research and implementation not yet verified  
**Owner:** ShadeCode  
**Scope:** Zimbabwe-first commercial intelligence and cross-market economic adaptability for ShadeCode Student, SCS, shared platform services, and future regulated integrations.

## 1. Mission

Make ShadeCode economically adaptive, affordable, commercially sustainable, and resilient across African markets. Build products around verified customer problems and measurable economic value, not unverified macroeconomic headlines.

This workstream informs product decisions, pricing experiments, sales timing, institutional workflows, market selection, and expansion readiness. It does not authorize premature payment processing, lending, custody of funds, or unsupported claims about savings or economic conditions.

## 2. Strategic principles

1. **Evidence before assumptions.** Date, source, geography, unit, methodology, and confidence accompany material economic indicators. Forecasts are labelled forecasts; estimates are not presented as official facts.
2. **Customer economics first.** Validate school budgets, parent affordability, procurement authority, payment behavior, connectivity, and willingness to pay through real interviews and pilots.
3. **USD reference pricing, multi-currency accounting.** Support configurable reference prices and recording/settlement in supported currencies. Never hardcode an exchange rate or silently rewrite historical transactions.
4. **Local-first, cross-platform parity.** Economic, billing, reporting, and account capabilities exposed online must have consistent web and native API contracts. Offline workflows preserve locally available records and queue permitted operations safely; server-dependent settlement is never represented as completed offline.
5. **Partner before regulated activity.** Payment initiation, collection, settlement, foreign exchange, lending, and custody require country-specific legal review and appropriately authorized providers. ShadeCode initially manages school records, invoices, reminders, receipts, and reconciliation metadata, not customer funds.
6. **Transparent value.** Cost-saving claims require a baseline and measured results. Revenue models distinguish software revenue from gross payment volume and pass-through provider charges.
7. **Affordability with sustainable unit economics.** Free/core learning access and optional paid services are evaluated against support, infrastructure, AI inference, payment, and distribution costs.
8. **No provider lock-in.** Use replaceable provider adapters, documented APIs, exportable data, and operational fallbacks.

## 3. Product workstreams

### A. SCS institutional finance operations

Planned capabilities, subject to workflow validation:

- Student-level fee accounts and configurable fee categories.
- Invoices, balances, due dates, statements, and payment reminders.
- USD and ZiG transaction records, with original currency and amount preserved.
- Dated exchange-rate source, rate, effective timestamp, and conversion calculation where conversion is actually applied.
- Receipt generation and reconciliation against independently confirmed payment-provider/bank records.
- Separate tuition, levies, uniforms, textbooks, transport, and other configurable categories.
- Bursar dashboards for outstanding balances, aging, collection trends, and reconciliation exceptions.
- Parent-facing account visibility with strict role-based access and privacy controls.
- Digital notices, reports, and records that can reduce printing only where schools adopt the workflow.

**Boundary:** A payment record, receipt draft, or parent-reported transfer is not proof of settlement. Mark payment as confirmed only from an authorized, verified source.

### B. Student affordability and learning access

- Preserve useful free core learning and offline study workflows.
- Evaluate optional AI assistance, term passes, and low-cost subscriptions through controlled willingness-to-pay tests.
- Model per-active-learner costs, including model inference, bandwidth, support, content operations, and payment fees.
- Keep syllabus coverage, source provenance, and learning quality independent of subscription tier wherever practical.
- Avoid pricing promises based on unverified household-income assumptions.

### C. Shared economic and currency foundations

- Currency metadata and supported-currency registry.
- Explicit amount + currency representation; avoid floating-point money arithmetic.
- Exchange-rate records with source, timestamp, rate type, and audit history.
- Immutable original transaction amounts and currencies.
- Separate reference price, invoice currency, payment currency, settlement currency, and reporting currency.
- Configurable rounding rules and visible conversion disclosures.
- Web and native clients use the same authenticated APIs and domain rules.
- Local persistence and sync are account-scoped, idempotent, conflict-aware, and auditable.

### D. Economic intelligence and decision support

- Maintain a dated Zimbabwe macroeconomic source register.
- Monitor official inflation, exchange rates, policy rates, education budgets, school calendar notices, and relevant payment-provider changes.
- Track confidence and distinguish official releases, third-party analysis, media reports, and social posts.
- Build school-level operational analytics only from data the institution is authorized to process.
- Generate decision-support summaries with source dates and explicit uncertainty.
- Do not provide financial, legal, or macroeconomic guarantees.

### E. Regional readiness

Country expansion requires a country pack covering:

- Currency and accounting conventions.
- Curriculum, school-year, and term-calendar differences.
- Payment providers and settlement rails.
- Data protection, education, consumer, payments, and tax requirements.
- Language, connectivity, device, and support constraints.
- Local pricing and willingness-to-pay evidence.
- Support and operational partners.

Zimbabwe is the validation market, not a permanent technical or commercial limit.

## 4. Commercial validation and pricing

No prices in this document are approved tariffs. Candidate prices such as low monthly Student access or termly SCS licensing are hypotheses only.

Before setting a price:

1. Interview learners, parents, school heads, bursars, and procurement decision-makers.
2. Identify who pays, who approves, who uses, and who benefits.
3. Record current alternatives and actual costs.
4. Test willingness to pay using transparent quotes or opt-in pilots.
5. Calculate gross margin and contribution margin after variable costs.
6. Test collection timing, arrears, renewals, and support burden.
7. Review affordability and fairness across school types and household circumstances.
8. Approve and version pricing only after evidence is reviewed.

Potential models to test:
- Student: free core learning, optional paid AI or advanced services, and term-based access.
- SCS: school subscription/licence, potentially tiered by institution size or modules.
- Integrations: disclosed partner/provider fees or negotiated enterprise arrangements where lawful.
- Services: selective implementation and support revenue, without allowing labour-intensive services to displace scalable product development.

## 5. School calendar and cash-flow planning

Use the official Ministry school calendar for each year and retain the source document. Treat term-opening windows as hypotheses for onboarding and renewal planning, not assumed universal payment deadlines.

Plan campaigns around:
- Pre-term: demonstrations, procurement, setup, data migration, and staff training.
- Early term: onboarding, parent activation, account setup, and payment-record reconciliation.
- Mid-term: adoption checks, support, operational reporting, and measured value reviews.
- End-term: statements, renewal preparation, export, and next-term planning.

Do not assume all schools or families have the same liquidity cycle.

## 6. Security, privacy, and regulatory gates

- Minimize financial and learner data; never expose balances or payment details in public URLs or share cards.
- Enforce tenant isolation, role-based permissions, audit logs, and server-side authorization.
- Encrypt sensitive data in transit and at rest where supported; document retention and deletion.
- Do not store card credentials or mobile-money PINs.
- Use provider-hosted/approved payment flows where possible.
- Reconcile payment webhooks with signature verification, idempotency, replay protection, and exception handling.
- Obtain Zimbabwe-specific legal and regulatory review before payment initiation, aggregation, FX, custody, lending, or handling funds.
- Complete security review and production acceptance before enabling financial workflows.

## 7. Evidence register and research protocol

For every economic claim, record:
- Claim and exact metric.
- Geography and population/sector covered.
- Reference period and publication date.
- Original source and URL/document.
- Whether actual, estimate, forecast, or commentary.
- Calculation and denominator, where relevant.
- Confidence, limitations, and next verification date.

The December 2026 discussion included claims about ZiG/USD inflation, exchange rates, RBZ rates, GDP growth, MoPSE salary expenditure, BEAM allocations, school fee ranges, and 2027 term dates. These are **research leads, not approved planning inputs** until checked against original official publications and dated source records. In particular, distinguish budget allocation from actual disbursement and first-quarter expenditure composition from full-year budget composition.

## 8. Milestone register

| ID | Milestone | Status | Acceptance evidence |
|---|---|---|---|
| EICS-01 | Establish economic intelligence source register | Planned | Dated source log with confidence and verification status |
| EICS-02 | Conduct school and household affordability discovery | Planned | Interview notes, consent, segmented findings, willingness-to-pay evidence |
| EICS-03 | Define shared currency and money-domain contract | Planned | Reviewed schema/API contract and currency test cases |
| EICS-04 | Design SCS fee-account and reconciliation workflows | Planned | Approved workflows, permissions matrix, exception states |
| EICS-05 | Prototype USD/ZiG recordkeeping without payment processing | Planned | Tested invoice/receipt/reconciliation prototype with immutable originals |
| EICS-06 | Verify web/native API parity and offline behavior | Planned | Shared contract tests and real-device/browser acceptance |
| EICS-07 | Validate Student pricing and cost-to-serve | Planned | Cohort results and unit-economics model |
| EICS-08 | Validate SCS pricing and institutional procurement | Planned | Qualified pilot evidence and signed commercial terms where applicable |
| EICS-09 | Complete payment-provider and regulatory assessment | Planned | Country-specific legal review and provider due diligence |
| EICS-10 | Pilot confirmed payment reconciliation through an authorized partner | Planned | Sandbox and controlled pilot evidence, reconciliation and security tests |
| EICS-11 | Establish school-calendar commercial operations | Planned | Official calendar source and measured campaign/renewal outcomes |
| EICS-12 | Complete first regional country-readiness pack | Planned | Country pack, customer discovery, compliance and partner assessment |
| EICS-13 | Establish recurring-revenue and contribution-margin reporting | Planned | Auditable dashboard with revenue separated from gross payment volume |

## 9. Definition of done

A milestone is complete only when implementation or research evidence exists, the source documents are recorded, relevant tests and security reviews pass, limitations are documented, and the master roadmap/register are synchronized. Strategy approval alone does not mean a feature has shipped or a market has been validated.

## 10. Execution order

1. Verify macroeconomic and education-sector source claims.
2. Conduct school/parent/student discovery and document affordability constraints.
3. Design the shared money/currency contract before building payment features.
4. Prototype SCS fee records and reconciliation without moving money.
5. Test web/native parity and offline-safe recordkeeping.
6. Validate Student and SCS pricing against real costs and customer demand.
7. Assess authorized payment partners and regulatory requirements.
8. Pilot only after security, legal, operational, and customer acceptance gates pass.
9. Expand country by country using evidence-backed readiness packs.

**North star:** Help schools operate more efficiently and help learners access useful education affordably, while building a financially sustainable and trustworthy African software platform.


---

## 11. Software-linked revenue extensions

**Purpose:** Improve near-term cash flow without turning ShadeCode into a hardware reseller, general IT repair shop, or labour-heavy training agency. These are candidate revenue experiments, not approved offers or guaranteed margins.

### Golden rule

A non-subscription revenue stream is strategically suitable when it either:
- accelerates adoption, activation, retention, or successful use of ShadeCode software; or
- becomes repeatable and largely automated after the product and operating controls are built.

Protect engineering time and the core product roadmap. Prefer bounded, documented, repeatable services with clear scope, delivery limits, and positive contribution margin.

### Candidate streams and validation priority

| Candidate | Strategic fit | Initial treatment | Key constraints |
|---|---|---|---|
| SCS onboarding, configuration, and data migration | High | Test a fixed-scope one-time fee | Data quality, consent, security, staff time, support and migration liability |
| Digital revision packs and offline content bundles | High | Test paid downloadable/print-ready content | Copyright/licensing, syllabus accuracy, versioning, print/distribution costs |
| Payment-provider integration and reconciliation | High, conditional | Partner-led assessment and sandbox first | Provider approval, legal review, fee disclosure, settlement, refunds, disputes and payment security |
| Holiday revision programmes | Medium-high | Small, capped pilot only if it feeds Student adoption | Instructor time, safeguarding, venue/platform costs, quality and scheduling |
| Hardware procurement/resale | Low initially | Defer | Working capital, import duties, warranty, inventory, repairs and low contribution margins |
| General IT repair or unrelated consulting | Low | Do not make a core growth engine | Labour dependence and distraction from scalable products |

Do not assume quoted margins, term revenue, customer counts, or sales potential from informal estimates. Measure actual delivery cost, support load, payment fees, refunds, tax, and contribution margin in each pilot.

### A. SCS onboarding and data migration

Potential deliverables:
- School configuration and approved user/role setup.
- Structured import of student, class, guardian, and historical records.
- Data-cleaning report and exception list.
- Staff onboarding and handover documentation.
- Post-launch support window with explicit boundaries.

Controls:
- Obtain written school authority and appropriate consent/notice for personal-data processing.
- Use least-privilege access, secure transfer, audit logs, and approved retention/deletion rules.
- Validate imports with counts, sample checks, duplicate detection, and school sign-off.
- Separate one-time setup/migration fees from recurring software subscriptions.
- Define included record volumes, complexity limits, turnaround, change requests, and support period before quoting.
- Never promise a migration is complete until reconciliation and customer acceptance are recorded.

### B. Digital revision packs and offline content

Potential formats include downloadable PDFs, print-ready booklets, and school-authorized offline distribution packages. Reuse content infrastructure only where the material is accurate, reviewed, and licensed for the intended distribution.

Controls:
- Verify syllabus alignment and revision dates.
- Human-review generated explanations, answers, diagrams, and marking guidance.
- Respect copyright in past papers, textbooks, diagrams, and third-party marking schemes; sell only original, licensed, or otherwise lawfully distributable material.
- State the syllabus, level, subject, edition, and coverage clearly.
- Track content corrections and version updates.
- Calculate production, review, printing, packaging, delivery, and support costs before setting prices.

### C. Exam bootcamps and revision programmes

Treat these as optional, capped acquisition and activation experiments, not a new labour-intensive core business.

- Prefer online or partner-hosted delivery with clear responsibilities.
- Cap cohort size and instructor hours.
- Publish learning outcomes, timetable, price, refund/cancellation terms, and what is included.
- Apply appropriate safeguarding, consent, privacy, and child-protection procedures for minors.
- Use original/licensed teaching materials and qualified review.
- Measure attendance, completion, learner outcomes, conversion to active Student users, and contribution margin.
- Stop or redesign if delivery consumes disproportionate founder/engineering time.

### D. Payment-linked revenue: partner first

Payment processing is not simply a software feature and must not be treated as guaranteed high-margin revenue.

- Begin with provider discovery, documentation review, sandbox testing, and legal/regulatory assessment.
- Evaluate authorized providers and supported rails, including relevant mobile-money and bank channels, without implying an integration or commercial agreement exists.
- Determine who is legally permitted to charge each fee and whether a convenience fee, surcharge, referral fee, or revenue share is permitted for the transaction and customer type.
- Disclose all charges before payment; never add an undisclosed fee or assume the school, parent, or provider will accept a surcharge.
- Model provider fees, taxes, settlement timing, refunds, chargebacks/disputes, failed transactions, fraud, reconciliation, support, and foreign-exchange exposure.
- Keep ShadeCode revenue distinct from gross payment volume and amounts collected on behalf of schools.
- Use provider-hosted/approved checkout and verified callbacks/webhooks; do not store PINs or card credentials.
- Do not receive, pool, hold, route, or settle customer funds unless the required authorization and partner structure have been confirmed.

A payment integration may improve SCS retention and convenience even when ShadeCode earns no direct transaction fee. Do not force monetization where it harms adoption or violates provider terms or law.

### E. Hardware and physical delivery

Defer inventory-heavy hardware sales, imports, repairs, and physical infrastructure commitments until there is validated demand, working capital, warranty capacity, and a defensible contribution margin. Where needed, prefer customer-owned equipment, procurement through established suppliers, or clearly disclosed referral/partner arrangements.

## 12. Revenue architecture and pricing controls

Maintain separate revenue lines and unit economics for:
1. Recurring SCS software subscriptions/licences.
2. Student subscriptions or term passes.
3. One-time onboarding, configuration, and migration.
4. Digital content sales/licensing.
5. Capped educational programmes.
6. Authorized partner integration/revenue-share fees.

For every offer, record:
- Customer, buyer, approver, user, and beneficiary.
- Published price, currency, tax treatment, and payment terms.
- Direct delivery and variable costs.
- Founder/staff hours and opportunity cost.
- Provider charges, refunds, disputes, and bad debt.
- Gross margin and contribution margin.
- Recurring versus one-time revenue.
- Impact on software activation, retention, and referrals.

Do not present one-time setup fees or gross payment volume as recurring software revenue. Investors and management reporting must show revenue quality transparently.

## 13. Additional milestones: software-linked revenue

| ID | Milestone | Status | Acceptance evidence |
|---|---|---|---|
| EICS-14 | Define fixed-scope SCS onboarding and migration offer | Planned | Scope, consent/security process, delivery checklist, costing and acceptance criteria |
| EICS-15 | Pilot onboarding/migration with a consenting institution | Planned | Signed scope, migration reconciliation, customer sign-off, hours and contribution margin |
| EICS-16 | Audit content rights and define revision-pack production workflow | Planned | Rights register, syllabus review, QA checklist, versioning and cost model |
| EICS-17 | Validate paid digital revision-pack demand | Planned | Customer evidence, lawful content sample, conversion and contribution-margin results |
| EICS-18 | Assess capped revision-programme pilot | Planned | Safeguarding plan, delivery cap, budget, learning measures and go/no-go decision |
| EICS-19 | Complete payment-provider commercial and technical assessment | Planned | Provider capability/terms matrix, sandbox findings, fee-flow map and legal review |
| EICS-20 | Establish per-stream revenue and contribution-margin reporting | Planned | Separate recurring, setup, content, programme and partner revenue reporting |
| EICS-21 | Establish hardware deferral and exception criteria | Planned | Written working-capital, warranty, demand and margin approval gates |\n| EICS-22 | Implement shared exact-money and auditable FX primitives | In Progress | Shared TypeScript module, deterministic tests, explicit currency/rate provenance and safe integer boundaries |\n| EICS-23 | Build SCS fee ledger, secured RPCs and shared web/native API | In Progress | Migration, role-checked charge/payment/report/review/ledger RPCs, API contract, audit trail and tests |

## 14. Execution priority for near-term cash flow

1. Validate SCS customer demand and define a repeatable, fixed-scope onboarding/migration offer.
2. Test whether schools and learners will pay for reviewed, rights-cleared digital revision content.
3. Assess payment providers and regulation in parallel, but do not charge transaction fees or process payments until the model is authorized and commercially verified.
4. Consider a small, capped revision programme only if it demonstrably drives software adoption and does not derail engineering.
5. Defer inventory-heavy hardware and unrelated labour-intensive services.

**Decision rule:** Choose the next revenue experiment by expected contribution margin, time-to-cash, founder hours, execution risk, customer value, and strategic pull-through into SCS/Student—not headline revenue or assumed margin percentages.


## 15. Implementation has started

The first shared software foundation is now in the repository:

- `src/lib/money/currency.ts` defines integer-minor-unit money values, strict decimal parsing, formatting, and explicit-ratio FX conversion.
- `src/lib/money/currency.test.ts` covers parsing, precision rejection, conversion, half-away-from-zero rounding, and rate validation.
- No exchange rate is fetched, assumed, or hardcoded as a live market rate. Callers must supply the rate, effective timestamp, and source.
- This is a domain foundation, not a payment processor, fee ledger, settlement system, or complete SCS finance module. Those require subsequent schema, API, permission, UI, offline-sync, and integration work.

**Implementation status:** EICS-03 and EICS-05 are In Progress. EICS-22 is In Progress. Tests have been authored but still require execution in the project environment before acceptance.


## 16. SCS fee ledger implementation checkpoint

The first fee-ledger implementation is now committed:

- Migration: `supabase/migrations/20261219190000_school_fee_ledger_v1.sql`
- Shared API: `GET/POST/PATCH /api/school/finance/ledger`
- Charge creation is restricted to active institution administrators/staff and active institution learners.
- Payment reports begin as **reported/pending**, are excluded from confirmed-paid totals, and require an authorized review action before they count as confirmed.
- Each charge, payment report, confirmation, and rejection writes an audit event.
- Ledger access is through role-checked database functions; direct table access is revoked from anonymous/authenticated clients.
- API balances are grouped by currency. No cross-currency netting or invented FX conversion is performed.
- The API is intended as the common contract for web and native clients; native integration and UI are not yet shipped.

**Boundaries:** This is manual school recordkeeping, not a payment gateway, bank reconciliation integration, parent/guardian portal, invoice PDF system, or proof of external settlement. A confirmed entry means an authorized school user confirmed the record; it does not independently verify a bank/provider transaction.

**Verification still required:** Apply the migration to a disposable/test Supabase project; run SQL permission tests for unauthenticated, student, teacher, staff, and administrator roles; run TypeScript/lint/unit tests; then add the administration and learner UI.


## 17. SCS Finance Desk implementation checkpoint: EICS-24

**Status:** In Progress. The first school administration web interface is committed at `src/app/(app)/school-finance/page.tsx`, backed by authenticated discovery at `/api/school/finance/institutions` and the shared ledger API.

- [x] Add a secure RPC that lists only the signed-in user's active administrator/staff institutions.
- [x] Add an authenticated endpoint that returns authorized institution choices and active learner roster records.
- [x] Build a Finance Desk screen for institution selection, learner fee charges, reported payments, currency-separated balances, ledger activity, and payment review.
- [x] Keep payment reports pending until an authorized school staff member confirms or rejects them.
- [x] Add a role-aware navigation entry that appears only when the signed-in account has an active school administrator/staff membership; ordinary student accounts do not receive the link.
- [ ] Apply both finance migrations to a test Supabase project and verify schema compatibility.
- [ ] Run type-check, lint, unit tests, and browser acceptance tests.
- [ ] Add learner/parent read-only finance views only after guardian relationship and consent rules are implemented.
- [ ] Build native administration screens against the same API contract.
- [ ] Add offline-safe drafts and synchronization with idempotency/conflict handling.

**Security and product boundary:** Institution discovery is restricted to active administrator/staff memberships. Learner roster reads use the existing authorized institution-member RPC. This screen records school-entered data; it is not a payment gateway or independent bank/provider verification. The route is committed but has not yet been runtime-tested, and the database migration has not been applied in a test environment.


## 18. Learner self-service finance checkpoint: EICS-25

**Status:** In Progress. Added a read-only learner finance experience using the same fee-ledger data and shared authenticated API boundary.

- [x] Add `list_my_school_student_institutions()`, returning only institutions where the caller has an active student membership.
- [x] Add `GET /api/school/finance/my-ledger`; institution IDs are discovered server-side and never accepted from the client.
- [x] Read each ledger using the existing security-definer RPC, explicitly scoped to the authenticated learner's own user ID.
- [x] Build `/my-school-finance` with currency-separated balances and learner-only fee activity.
- [x] Show a learner navigation link only when the learner has an active institution membership.
- [x] Reuse shared exact minor-unit currency formatting, including large integer balances without floating-point conversion.
- [ ] Apply the student discovery migration and verify student/staff/administrator/unauthenticated authorization cases.
- [ ] Run CI and browser acceptance tests.
- [ ] Add parent/guardian access only after verified guardian relationships, consent, revocation, and audit controls exist.
- [ ] Integrate the same read-only experience into native clients through the shared endpoint.

**Privacy boundary:** The learner endpoint does not accept an arbitrary learner ID or institution ID. It discovers the caller's own active student memberships and requests ledger records for the authenticated user only. Parent/guardian access remains disabled.


## 19. Android learner finance integration checkpoint: EICS-26

**Status:** In Progress. The Android Student client now has a native read-only school-fees screen connected to the same secured Supabase RPC contract used by the web learner view.

- [x] Add native API calls for the caller's active student institution memberships.
- [x] Fetch ledger rows using the authenticated session user ID, never a client-selected learner ID.
- [x] Compute balances with arbitrary-precision integer minor units; keep currencies separate.
- [x] Add a native Compose learner finance screen with charges, confirmed payments, pending reports, and fee activity.
- [x] Add a native top-bar entry and route handling.
- [ ] Run Android compile, unit tests, and emulator smoke test.
- [ ] Add encrypted/local read-only cache and freshness metadata for offline viewing; do not cache beyond the signed-in learner's account scope.
- [ ] Extend the same contract to other native clients as they are introduced.

**Parity boundary:** Android currently calls the same authenticated database RPCs directly through the existing native Supabase client. The web app uses Next.js server routes over those RPCs. This is shared backend authorization and data semantics, not a claim that the Android app calls the Next.js HTTP route. Offline cache and runtime verification remain outstanding.


## 20. School administration API foundation: EICS-27

**Status:** In Progress. Added authenticated administration transport at `src/app/api/school/admin/route.ts` for institution group discovery, account directory search, institution membership assignment, class/group creation, and group membership assignment.

- [x] Require a verified authenticated session for every request.
- [x] Validate institution, group, and user identifiers before calling database functions.
- [x] Restrict the route to institutions discovered from the signed-in account's active school administration memberships.
- [x] Delegate every sensitive read/write to the existing SECURITY DEFINER functions, which independently enforce administrator authorization.
- [x] Support class/group types already accepted by the database contract.
- [x] Add a web administration workspace at `/school-admin` for group creation, directory search, institution membership assignment, and class roster management.
- [x] Add a role-aware sidebar entry for accounts with active school administration access.
- [ ] Add invitation/acceptance rather than treating directory assignment as a substitute for verified identity or guardian consent.
- [ ] Add role-matrix tests, API tests, and runtime verification.
- [ ] Integrate equivalent workflows into native clients.

**Security boundary:** The route does not grant access by itself. The database functions remain the authority for institution administrator checks, group ownership, and matching active institution/group roles. This is an initial staff-managed enrolment workflow for existing ShadeCode accounts, not a public self-registration or guardian-linking system. Parent/guardian access remains disabled.
