# RecruitOS Implementation Roadmap

Source: `RecruitOS-PRD-v1.0.txt`. Work order resolves the PRD's AI-phase ambiguity by prioritizing the explicit MVP and foundation before advanced intelligence. The PRD's “AI Phase 1” starter tools are staged after the core CRUD and privacy foundations; AI work remains review-first.

## Phase 0 — Product and architecture foundation

- [x] Save PRD and prepare database, UI/UX and delivery blueprints.
- [ ] Finalize agency tenancy, data model and migration plan. The local release now has shared server-side agency defaults with owner-only edits and role-filtered reads, plus a versioned owner-only JSON export/import with payload validation, safe rollback, preserved user accounts/sessions and a required pre-restore safety download; a signed-in restore drill and production migration remain.
- [ ] Replace local JSON persistence with a production relational database and private file storage. Local uploads now live in an AES-256-GCM encrypted API-only file store, with lazy migration from legacy inline JSON files; production database, cloud object storage and external key management remain.
- [ ] Add tenant isolation, persistent secure sessions and audit events. Sessions persist across restarts using SHA-256 token digests, expire after eight hours, and use `Secure` cookies in production. A new draft Worker session RPC now requires active `workspace_memberships` under tenant-first row locks, and a membership-status trigger revokes only that tenant/user's durable sessions in the same transaction. Static regression coverage is added; PostgreSQL concurrency validation, signed-in multi-tenant E2E, full audit lifecycle and broader tenant scoping remain. Append-only audit events already cover workspace record changes, linked document create/update/delete and user/role administration, with owner-only audit history in Settings.
- [x] Owner-managed role definitions, editable permission sets and reporting hierarchy.
- Acceptance: two agency fixtures cannot read/write one another; owner can configure role and reporting tree; critical operations are auditable.

## Phase 1 — Core workspace (MVP)

- [x] Dashboard metrics from saved records, pipeline counts, invoice balances and date filters (Today, week, month, quarter, year, custom, all time). New agencies now start with empty records rather than demo seed data, and recent activity is derived from saved workspace changes.
- [x] Dashboard KPI cards link to their corresponding registers (role-aware).
- [x] Client CRM directory, secondary contacts, activity history, lead conversion, linked registers and next-follow-up dates.
- [x] In-app due follow-up reminders, editable staged lead pipeline (including conversion to client) and downloadable client/lead activity CSV.
- [x] Agreement submission/approval actions with an audit history and an in-app due-renewal queue.
- [x] Agreement term version snapshots and visible renewal date warnings.
- [x] Requirements with client/recruiter/account-manager links, skills, experience/salary bounds, billing terms, TAT and candidate pipeline. Candidate submissions carry per-requirement stages/history and advance requirement statuses; open roles approaching or past their target/TAT deadline now appear in a due queue.
- [ ] Tenant-scoped Requirements Registry list/read API. Draft source adds `GET /api/workspace?view=requirements`, bounded full-text search, status/priority/client/recruiter/account-manager/due-date filters, deterministic tenant-scoped pagination, API role/plan checks, a service-role-only indexed RPC, exact-ID-set projection readiness and complete workspace compatibility fallback. Focused parser, migration-contract, Node/Worker integration and Worker route tests are added; migration application, PostgreSQL runtime/query-plan/concurrency, two-tenant E2E and Requirements UI cutover remain release gates.
- [ ] Resume file lifecycle, detailed work/education history and consent withdrawal/retention controls. Work/education entries, consent status/date, dated consent withdrawal, audit activity and due-retention review count are captured; candidate rows support ID-linked CV create/upload/view/edit/delete, consent withdrawal automatically flags linked CVs for review through a bounded batch API that validates every document before one document-store write (avoiding partial CV review updates), and owners can mark/reopen review with field-name-only audit events. Owner-confirmed CV deletion now requires a linked candidate, a due retention review date, and an active owner review, enforced by the API and recorded in audit history; managed private file storage remains.
- [x] Candidate consent status/date, potential duplicate warning and profile activity history.
- [x] Candidate-to-requirement submissions with per-role stage updates, history and linked candidate lists.
- [ ] Interviews, feedback, reminders and rescheduling. Scheduling, outcome capture, due follow-up queue, candidate/requirement linking, change history, reschedule action and candidate/submission stage updates are implemented. Tenant-scoped `interviews`/`interview_events` tables and the atomic recruitment workflow RPC now have source migrations, UTC interval projections and database schedule-conflict handling; the migration is unapplied and PostgreSQL concurrency/signed-in E2E validation remains. External reminder delivery remains outside the local-only app scope.
- [ ] Offers, placements and replacement guarantees. Offer stages, candidate/client/recruiter/vendor IDs, compensation/fee, guarantee period and due alerts are implemented; accepted/joined placements update candidate and submission stages when the user can edit Candidates. Required/optional offer-document checklist completion, server-stamped actor/time, immutable joined-placement terms and replacement case lifecycle are implemented in the workspace API. Tenant-scoped `placements`, offer-document, replacement-guarantee and event tables plus an atomic placement workflow RPC now have source migrations; recruiter incentive ledger source and UI are also integrated. Migrations remain unapplied; relational backfill, parent-table foreign keys, PostgreSQL runtime/concurrency tests and signed-in multi-role verification remain.
- Acceptance: an end-to-end test workflow can move from lead → agreement → requirement → candidate submission → interview → offer/joining → placement and read the same links after sign-in from another device.

## Phase 2 — Finance and reporting

- [ ] Agreement-based invoice terms, editable numbering, GST/TDS, approval and final PDF compliance. Active client agreements link to invoices and supply fixed/percentage placement fees; auto numbering, multi-candidate lines, GST/TDS calculation, API-side percentage/total reconciliation, invoice approval and document PDF generation are implemented. Retained/staffing billing models, agreement-specific fee validation and final tax-document review remain.
- [x] Multi-candidate invoice selection, candidate-wise fee line items, automatic total and compact expandable row details.
- [ ] Credit/debit notes, ageing reports and collection follow-ups. Notes are linked per invoice with editable reasons/amounts, generated references, approval history and Draft → Pending Approval → Approved → Issued transitions; issued gross adjustments update invoice totals, dashboard/ageing balances and receipt caps. The API now independently validates invoice arithmetic, adjustment limits and receipt caps. Linked credit/debit document templates are available. Overdue balances are grouped into 0–30/31–60/61–90/90+ day buckets with owner and follow-up queue. Statutory tax validation and note numbering/content, refund execution and full accounting reconciliation remain.
- [x] Invoice-linked receipts with partial allocation, overpayment protection and automatic invoice/receipt status reconciliation.
- [x] Client/recruiter/vendor performance breakdowns linked to source registers; requirement closure, candidate-to-placement conversion and average time-to-hire are included where dated linked records exist; report totals and detail tables export together to CSV.
- [x] Report period filters (week, month, quarter, year, custom, all time) on dated interviews, placements, invoices and receipts.
- [x] Downloadable CSV export for the current business performance report.
- Acceptance: invoice totals and balances reconcile to allocations; report values match source registers.

### 2026-11-29 Public API finance detail parity

- [x] Add `GET /api/v1/invoices/{id}` and `GET /api/v1/collections/{id}` using an exact-ID, tenant-bound RPC that returns only allowlisted scalar fields and counts.
- [x] Reject incomplete/malformed finance detail projections and mismatched IDs without loading the full workspace snapshot into the Worker.
- [x] Implement normalized tenant-scoped invoice, invoice-item, adjustment and collection-follow-up persistence in source: workspace writes synchronize relational rows transactionally; issued invoice facts/lines and issued notes are immutable; invoice/payment allocation reconciliation is enforced; append-only financial history is recorded; finance list/detail RPCs read normalized tables.
- [ ] Replay migration/backfill/rollback in disposable PostgreSQL, validate concurrent payment/adjustment writes and query plans, then pass signed-in two-tenant Cloudflare Worker E2E before enabling the normalized finance API.

## Phase 3 — Workforce and vendor operations

- [ ] Recruiter targets, assignments, incentives and productivity reporting. Monthly placement targets, requirement/candidate/placement recruiter links, assigned-candidate and submission counts, period-based joined/fee/incentive summaries, recruiter-linked incentive drafts/approvals/payments and paid-vs-estimated reporting are implemented. A tenant-scoped recruiter incentive/event ledger and atomic placement+incentive RPC overload are in source; isolated PostgreSQL migration/runtime verification and broader productivity measures remain.
- [ ] Vendor profiles, agreements, submissions, placements, commission, invoices and payouts. Vendor-linked candidate sourcing, agreements, placement attribution, payout drafts/approval/payment tracking, and vendor invoice uploads with reference/amount are implemented. Payouts link to invoice document IDs, enforce the remaining bill balance, and show paid/balance amounts; tax treatment and full accounting reconciliation remain.
- [ ] Recruiter/vendor integration parity. Existing list/detail APIs use bounded tenant-scoped projections and exclude contact/tax PII. The source-only partner lifecycle outbox now classifies create/update/status-change/archive events and enqueues them in the same workspace transaction; normalized recruiter/vendor master tables, assignment foreign keys and PostgreSQL/two-tenant runtime verification remain pending.
- Acceptance: recruiter/vendor attribution flows through to placement and revenue reports.

## Phase 4 — AI and workflow assistance

- [ ] Resume parsing, JD generation, candidate matching and email drafting. A local-only Ollama module now offers pasted-text CV parsing, JD/email drafts and anonymized candidate matching; generation is editable, saved JDs include model/time provenance and AI task/model use is audited without storing prompt contents. Running a local model, extracting text from uploaded CV files and signed-in workflow verification remain.
- [ ] Later: interview summary, agreement/invoice extraction, business assistant, forecasts and collection risk.
- Acceptance: every result is traceable, editable and user-approved before consequential actions. No paid API or external provider is enabled without explicit approval.

## Phase 5 — Reliability, compliance and release

- Backup exporter now requires an explicit write-quiescence attestation and reference, explicit confirmation when the configured local data root is absent, and a separate reconciliation reference for missing workspace stores. Source-byte limits are enforced while collecting Supabase rows, Storage blobs and local files, before large payloads are accumulated; no production backup is considered complete until the encrypted archive and public manifest are independently verified and restored in isolated staging.

- [ ] Private document storage, encryption in transit/at rest, backup/restore drill and operational error logging. Local uploads now use AES-256-GCM encrypted private files. Worker backup exports use tenant-bound `recruitos-backup-v2` HMAC-SHA-256 envelopes; restore verifies tenant binding/signature before reading or staging any data, validates the payload, stages private files and rolls back workspace stores on failure. AI credit export uses one tenant-advisory-lock snapshot RPC with an exact bounded count; restore uses one advisory-locked atomic import RPC with duplicate-key and immutable-history checks. A fixed-path trigger rejects ledger UPDATE/DELETE, and service-role privileges are SELECT/INSERT only with a read-only postflight. The import, append-only and snapshot-export migrations are source-only and unapplied; full multi-store restore remains compensating rather than one global transaction. Signed-in disposable-tenant restore/rollback drill, cloud key management, HTTPS termination, production logging and backup automation remain.
- [ ] DPDP consent/retention workflows and GST invoice validation. Candidate CV dates now use one canonical `YYYY-MM-DD` parser in the browser, local Node API and Cloudflare Worker; consent withdrawal flags up to 100 linked CVs through one all-or-nothing document batch, and deletion audit events retain only field names rather than candidate/date values. Leap days, impossible dates and four-digit years below 0100 have regression coverage.
- [ ] Search/indexing, pagination, responsive/accessibility review and release checklist. Shared registers, client/lead, requirement, candidate, interview and document lists now page 25 records at a time; search/indexing and accessibility/release review remain.
- Acceptance: restore a backup; export an agency dataset; verify expired/disabled users and role changes take effect; document retention and consent actions are auditable.

## Phase 6 — SaaS plans, billing and usage entitlements (planned)

**Progress note:** Draft plan catalogue and pure entitlement helpers exist in `server/billingPlans.js` and `server/entitlementService.js`. A feature-flagged Worker route now exposes entitlement/subscription reads, AI ledger reads, and trial/free-plan transitions; Cashfree checkout/payment actions deliberately remain on the existing API. The Worker route is disabled by default. Its limited-write trial path still uses an isolate-local queue and JSON settings, so durable cross-instance atomic subscription mutations, full metering/enforcement, payment lifecycle, and combined runtime validation remain outstanding.

- [ ] Validate proposed Free/Starter/Growth/Professional/Enterprise pricing, included seats/jobs/storage/AI credits and feature packaging with customer interviews and cost modelling.
- [ ] Build editable plan catalogue and versioning; Super Admin can create, edit, deactivate, publish/private and configure signup eligibility.
- [ ] Implement tenant subscriptions, trial lifecycle (proposed 14 days; no card; no automatic charge), renewal/cancellation, payment-failure grace period and downgrade-to-Free behaviour. Feature-flagged Worker GET/read routes and draft trial/switch-to-Free handlers exist; the write path is not production-safe until converted to durable cross-isolate atomic RPCs and concurrency-tested.
- [ ] Implement entitlement service with plan-version defaults plus tenant overrides; avoid hard-coded limits in individual modules. Central plan/entitlement helpers and the gated Worker entitlements response exist; rollout and enforcement verification remain.
- [ ] Meter seats, active requirements/jobs, private storage and AI credits; show usage, limits, reset dates and upgrade paths.
- [ ] Implement append-only AI credit ledger, monthly grants, purchased top-ups, deductions, refunds, idempotency, bulk usage estimate/confirmation and audit history. The tenant-scoped ledger and atomic usage/adjustment RPCs exist, and the Worker can read tenant-validated ledger balances/history; purchase/refund integration, bulk reservation workflows and full audit/reconciliation remain.
- [ ] Add Super Admin plan/tenant override controls and subscription/usage/credit history views.
- [ ] Integrate a payment gateway only after provider, fees, recurring billing, GST/tax invoice and refund policy are explicitly approved.
- [ ] Test trial expiry, upgrade/downgrade, limit overage, payment failures, refunds, cancellation, data preservation and webhook replay.
- Acceptance: plan limits are centrally managed; no downgrade/overage deletes customer data; credits cannot double-charge; all billing actions are auditable.

## 2026-11-29 Public API placement detail and transactional webhook increment

- [x] Add `GET /api/v1/placements/{id}` through a bounded tenant RPC that reuses complete placement registry reconciliation.
- [x] Gate candidate name in placement detail on `candidates:read` + `candidates:pii:read` and current Candidates role/plan permission; sanitize checklist and replacement history.
- [x] Add same-transaction `placement.created`, `placement.updated` and `placement.joined` outbox events with event-first/workspace-first duplicate suppression.
- [x] Update OpenAPI, placement registry documentation, database schema notes and focused source-contract tests.
- [ ] Execute the full repository Node test suite, build and lint.
- [ ] Replay both placement detail/outbox migrations and rollback in disposable PostgreSQL; verify both transaction orderings, duplicate deliveries and query plans.
- [ ] Run signed-in two-tenant Worker E2E and confirm PII denial, same-tenant fallback and fail-closed database errors.
- [ ] Selectively port the Public API route/adapter into the Platform Foundation dispatcher; do not wholesale merge the divergent Public API branch or register a second Worker route.
**Commercial source of truth:** `docs/RecruitOS-SaaS-Pricing-and-Billing-Specification.md`. Proposed prices and credit consumption are not final or implemented.

## Out of scope until separately approved

Paid services or subscriptions, external account changes, WhatsApp/email/calendar/payment/e-sign integrations, payroll, mobile apps, automatic messages, and production deployment. Pricing and SaaS commercial assumptions require customer validation rather than code implementation.

## Working rule

Continue through the roadmap without asking for another “next” prompt. Stop only for a decision that cannot safely be inferred, a needed credential/permission, an external/paid action, or a genuine blocker. Consolidate related edits and run existing build/lint checks at useful milestones to conserve usage.


## 2026-11-27 integration increment — core workflow and SQL execution boundary

- [x] Integrate audited replacement-guarantee lifecycle, offer-document completion gates, candidate consent/interview double-booking guards and candidate submission/pipeline lifecycle into the consolidation branch.
- [x] Add tenant-scoped atomic candidate pipeline, interview, placement, offer-document and replacement-guarantee persistence migrations and service-role-only workflow RPCs.
- [x] Add recruiter incentive lifecycle, approval/payment event ledger and a placement+incentive atomic RPC overload.
- [x] Pin placement and recruiter-incentive trigger/RPC search paths to `pg_catalog, pg_temp`; qualify application relations and `auth.role()`; revoke direct EXECUTE on trigger helpers.
- [x] Add read-only placement/incentive function privilege postflight and source-contract regression tests.
- [ ] Apply the candidate, interview, placement and incentive migrations in a disposable non-production PostgreSQL/Supabase environment and run the postflight.
- [ ] Verify transaction rollback, schedule overlap concurrency, duplicate event replay, cross-tenant denial, legacy snapshot backfill and multi-role signed-in browser journeys.
- [ ] Reconcile relational candidate/client/requirement/recruiter/vendor parent tables and replace text record-ID references with tenant-aware foreign keys.

No database migration was applied and no production deployment was performed in this increment.


## 2026-11-27 integration increment — privacy retention and API recovery

- [x] Add canonical candidate consent/retention date validation shared by browser, local Node API and Cloudflare Worker.
- [x] Add bounded all-or-nothing batch CV retention review for consent withdrawal; validate all IDs/documents before one document-store write.
- [x] Keep CV deletion audit events privacy-safe by recording changed field names, not candidate names or date values.
- [x] Add capped transient API retries for 429/502/503/504 and safe Worker upstream diagnostics that exclude query parameters and secrets.
- [ ] Run the complete Node test suite including `src/*.test.js`, Vite build and lint on the consolidated branch.
- [ ] Verify privacy batch and deletion flows in signed-in multi-role E2E, including invalid dates, invalid clock and failed-batch no-write cases.


## 2026-11-27 integration increment — signed backup and immutable AI credit history

- [x] Add tenant-bound HMAC-SHA-256 backup envelope and verify signature/tenant before restore reads or writes.
- [x] Add atomic AI credit backup import RPC with 10,000-entry cap, duplicate-key checks, immutable-history conflict detection and shared tenant advisory lock.
- [x] Add consistent AI credit snapshot export RPC; insert trigger and export/import/usage/adjustment writers share the same tenant advisory lock.
- [x] Add append-only ledger UPDATE/DELETE rejection, RLS and service-role SELECT/INSERT-only privilege contract plus read-only postflight.
- [ ] Apply import, append-only and snapshot-export migrations in disposable non-production PostgreSQL/Supabase; run postflight and verify lock-order behavior under concurrent usage/import/export.
- [ ] Run signed backup export/restore/rollback drill with private documents, AI ledger, malformed/tampered/cross-tenant backups and forced mid-restore failures.

## Core ATS/CRM migration consolidation — 2026-11-27

- [x] Selectively add the bank-statement → payment-allocation → client → agreement → requirement migration chain to the PR #115 consolidation head, with invoice/client reconciliation preflight, registry pre/postflight SQL, requirement delimiter regression coverage and the 23-function search-path hardening contract.
- [x] Preserve PR #115's existing candidate submission/pipeline, interview, placement and recruiter-incentive migrations. Do not import the parallel `platform_tenants` foundation from the divergent source branch; the integrated core chain uses the current `agencies` / `workspace_stores` tenancy model.
- [ ] Validate the combined migration chain in a disposable non-production PostgreSQL project (parser, ordered apply, replay, rollback, concurrency and two-tenant isolation). No shared/production database is permitted.
- [x] P0-2: implement tenant-scoped Requirements Registry relational reads with indexed search, filters, stable pagination, permission checks and safe errors (PR #128); PostgreSQL runtime and isolated two-tenant verification remain pending.
- [x] P0-3: implement Candidate Profile/Registry and Submission/Pipeline reconciliation with tenant-composite candidate foreign keys, consent/ownership/duplicate protections and bounded relational reads/writes (PR #138); legacy backfill and FK validation remain pending.


## 2026-11-27 — Candidate Registry / Pipeline reconciliation (PR #138)

- [x] Port candidate profile registry and read API migrations after the consolidated requirement registry and candidate pipeline prerequisites.
- [x] Add tenant-composite foreign keys from submissions and pipeline events to candidate profiles as `NOT VALID`; keep validation blocked until legacy orphan reconciliation is complete.
- [x] Wire Node and Worker candidate list reads through Candidates permission/plan checks and a server-resolved tenant-scoped RPC; retain complete workspace fallback until exact ID-set projection is ready.
- [x] Wire candidate profile and pipeline writes through the atomic candidate workflow RPC with server-owned actor/time and append-only candidate events.
- [x] Preserve consent evidence restrictions and vendor/source attribution immutability after submissions; candidate profile edits cannot self-assert captured/withdrawn consent.
- [x] Add GIN full-text indexes for candidate profile and skill search; retain deterministic created-at/ID ordering.
- [x] Preserve PR #115 interview consent, overlap/conflict, placement and incentive workflows. Mixed candidate-profile plus interview/placement/incentive changes fail with HTTP 409 until a single combined RPC exists; save those changes separately.
- [ ] Integrate the separate candidate consent evidence ledger and document-retention workflow (PRs #65/#67); profile consent snapshots are not proof of consent.
- [ ] Reconcile/backfill legacy candidates, duplicate contacts and orphan submissions; only then validate the two candidate foreign keys.
- [ ] Run disposable PostgreSQL migration replay, rollback/idempotency, concurrency and two-tenant authorization tests before merge.

## 2026-11-27 platform foundation follow-up — preserve private files on document rollback failure

- [x] Make restore compensation delete staged private objects only after the `documents` store rollback succeeds. When the document rollback fails or is ambiguous, retain staged objects and return `deferredFileCleanup` so a possibly committed documents store cannot be left with dangling file references.
- [x] Add a regression where private-file staging and the documents write succeed, a later settings write fails, and the documents rollback fails; assert the staged object remains available for manual recovery and the response is explicitly incomplete.
- [x] Extend the disposable restore runbook to cover this failure ordering and the complementary case where documents rollback succeeds but another store rollback fails.
- [ ] Execute the Node regression suite and the full signed-in restore/rollback drill in a disposable non-production Supabase/Storage environment.

## 2026-11-27 platform foundation follow-up — Worker platform-admin and readiness

- [x] Add gated Worker-native GET /api/platform-admin/status and GET /api/platform-admin/workspaces. The handler verifies the durable session and active membership in the immutable request tenant, then checks the separate platform_admins allowlist; global registry reads are metadata-only and audited.
- [x] Fail closed for an unavailable tenant user store and for unsupported platform-admin subroutes when the Worker route flag is enabled; do not silently proxy those requests to Render. The status response advertises route capabilities, and the Platform Admin UI disables Manage until detail/control parity exists.
- [x] Add read-only GET /api/platform-readiness for the configured tenant, workspace stores, memberships, durable sessions, platform-admin allowlist and platform-admin audit table; reject untrusted tenant-selector headers.
- [x] Replace the release workflow's Render API preflight/postflight with Cloudflare Worker edge-health and post-deploy Supabase readiness checks. The workflow was edited but not dispatched or deployed.
- [x] Add a server/Worker route parity inventory. Platform-admin controls/details/audit remain incomplete; plan/trial/credit, Cashfree and AI-credit mutations remain with the AI Billing task; ATS/CRM routes remain with Core Modules.
- [x] Fail closed across enabled Worker route groups: missing request-tenant user stores return 503 in team/settings/workspace/documents/billing-read handlers; any enabled routeConfig without a native handler returns 501 before the Render proxy. Worker subscription writes are explicitly blocked with 501 until AI Billing provides a durable tenant-scoped contract. Billing/Cashfree/AI usage behavior remains with AI Billing and is not enabled as complete parity.
- [ ] Keep the Render fallback as a temporary rollback path until all route families, isolated staging E2E, signed backup/restore, tenant isolation and rollback are proven; then remove the hard-coded Render origin and verify zero Render traffic.


## 2026-11-27 platform foundation — exhaustive API route audit and production-source gate

- [x] Port the exact PR #137 `GET /api/health` alias to the Worker edge-health response; add GET-only and zero-upstream regression coverage. PR #137 remains an independent Draft source PR; no merge or branch rewrite was performed.
- [x] Add `server/workerApiParity.test.js` to the existing Node test glob. It extracts literal `/api/*` paths from `server/index.js` and checks that the parity inventory records them; it also checks every dynamic path template and the Worker health alias tests.
- [x] Expand `docs/cloudflare-api-route-parity-inventory.md` with the full Node route/method matrix, explicit platform-vs-AI Billing-vs-Core Modules ownership and unimplemented route states.
- [x] Perform read-only Render/Supabase source inventory and record the two observed agency IDs, per-tenant store counts, membership/session/ledger counts, private bucket count, migration count and current Render deploy in `docs/production-tenant-reconciliation.md`.
- [ ] Confirm the exact Render `RECRUITOS_TENANT_ID` against `public.agencies.id`. The connected Render tool cannot read environment variables; do not infer production identity from the agency name or Preview data.
- [ ] Inventory the Render filesystem-backed JSON stores and private-document directory, then create a tenant-bound encrypted export and SHA-256 manifest. Supabase Storage's zero-object count does not prove the Render filesystem is empty.
- [ ] Do not migrate, initialize or overwrite any target stores until production tenant identity, source inventory, encrypted backup and restore verification are evidenced.
- [ ] Complete remaining Worker route families and isolated staging E2E; keep route flags and Render fallback unchanged until every release gate passes.
- [x] Compute point-in-time SHA-256 fingerprints for all seven current Supabase `workspace_stores` payloads; record that these do not replace the encrypted Render export or private-file checksums.
- [ ] If the Render tenant UUID matches the RecruitOS-labeled agency, reconcile the five missing Supabase store rows (`users`, `workspace`, `documents`, `audit-events`, `settings`) against Render's local source before any initialization; never infer emptiness from absent rows.

## 2026-11-27 Core ATS/CRM increment — Interview read-side

- [x] Add a tenant-scoped interview list contract shared by Node and Worker APIs with validated status/outcome/type/candidate/requirement/interviewer/date filters and bounded pagination.
- [x] Add relational interview read RPC, exact workspace-ID projection reconciliation, stable ordering, indexed search and latest-20 audit history.
- [x] Add Worker and Node adapters, module/plan authorization and compatibility fallback.
- [x] Add query, migration-contract, source-integration and Worker route regression tests plus a read-only postflight.
- [ ] Execute focused Node tests, full repository tests/build/lint, PostgreSQL parser/runtime and migration replay/rollback in disposable staging.
- [ ] Switch the Interviews UI to the paginated endpoint after signed-in multi-role and two-tenant staging acceptance.
- [ ] Do not enable Worker route flags or cut over production until the tenant/data-source, encrypted backup, restore and rollback gates pass.


## 2026-11-27 integration increment — production tenant backup preflight

- [x] Add a fail-closed Node exporter for the exact Render service environment. It requires an explicit `RECRUITOS_TENANT_ID`, verifies that it matches an agency row, and never falls back to the code's default tenant.
- [x] Export existing tenant workspace-store rows and tenant-filtered memberships, sessions, AI credit ledger, workspace controls and platform-admin audit rows. Missing workspace store keys are recorded; no empty store is created.
- [x] Inventory the tenant-prefixed private Storage objects, verify their RFS1 AES-GCM payloads, include local data-directory files when present, and check private-document references before export.
- [x] Add gzip + AES-256-GCM encrypted archive, per-entry SHA-256 checksums, tenant fingerprint, HMAC-authenticated public manifest, no-overwrite file creation and self-verification.
- [x] Add provider-independent tests for tenant binding, encrypted round-trip, wrong-tenant restore rejection, tamper detection, private-file authentication, unsafe paths, missing-store preservation and key validation.
- [ ] Execute the exporter from the exact Render service environment only after the tenant UUID is reconciled, the separate backup key is already available in the approved secret manager, and a durable off-service destination is verified.
- [ ] Restore the encrypted export into a disposable isolated tenant and reconcile all row/store/object counts and checksums before production cutover.
- [ ] Inventory Render disk mounts and any private-file source outside the configured data directory; the exporter does not claim coverage of arbitrary mount points or the global `platform_admins` table.
- [ ] Resolve the current Supabase authorization release blocker: 8 public tables have RLS enabled but 0 policies and 0 FORCE RLS; `service_role` has BYPASSRLS. Keep explicit tenant filters and RPC authorization tests mandatory. Do not apply a broad policy or unreviewed production migration.


## 2026-11-27 Cloudflare Worker-native AI/Billing increment

- [x] Port the provider-independent reservation contract and PR #118 durable reservation migration into the current Platform Foundation dependency chain.
- [x] Port PR #132 append-only AI ledger semantic migration into the same chain; add immutable plan-version provenance to reservations and usage/refund ledger entries.
- [x] Port PR #136 Gemini provider and review-first generation handler into worker-api; register POST /api/ai/generate through the coordinated Worker route registry behind RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED.
- [x] Add durable tenant-scoped entitlement snapshot and external-AI consent/audit RPC adapters; missing snapshot or missing/withdrawn candidate consent fails closed.
- [x] Verify candidate subject references against the authenticated tenant workspace before reservation or provider invocation.
- [x] Add Worker-native AI usage/entitlement/ledger reads and owner-only idempotent generation refunds behind RECRUITOS_WORKER_AI_BILLING_ROUTES_ENABLED (legacy AI usage flag dispatches the same durable handler).
- [x] Add Worker configuration gates requiring the Gemini secret by binding name only; Cashfree routes now require explicit CASHFREE_ENV=sandbox, client credentials and webhook secret before any future handler can be enabled.
- [x] Add provider-independent contract, repository, route, Gemini and route-configuration regression suites; execute 64 focused route/provider/repository tests plus 5 SQL static contract tests (69 total) in an isolated V8 harness with Web API polyfills.
- [ ] Execute the focused Node test command in the repository runtime: node --test worker-api/aiCreditReservationContract.test.js worker-api/aiCreditRepository.test.js worker-api/aiEntitlementConsentRepository.test.js worker-api/aiBillingRoutes.test.js worker-api/aiGenerationRoutes.test.js worker-api/geminiProvider.test.js worker-api/routeConfig.test.js.
- [ ] Replay migrations 20261127110000, 20261127133000 and 20261127160000 in disposable PostgreSQL; verify tenant-lock concurrency, rollback, reservation/settlement/refund and consent-withdrawal races.
- [ ] Integrate explicit candidate external-AI consent capture from Core Modules PRs #65/#67; the new consent event RPC is service-role-only and does not invent or create consent.
- [ ] Implement purchased/admin credit buckets with FIFO/expiry and refund/release reconciliation before enabling credit mutations beyond the existing included/unmetered reservation path.
- [ ] Implement durable plan catalogue/version publication, trial/free-plan/subscription lifecycle, renewal/grace/cancellation/downgrade, Cashfree sandbox order/webhook verification and idempotent billing events.
- [ ] Verify Cloudflare GEMINI_API_KEY presence without exposing its value; the last recorded live configuration inventory says it was absent. Do not enable the AI flag until the secret and DPDP consent prerequisites are verified.
- [ ] Run isolated Cloudflare Worker + disposable Supabase E2E and frontend compatibility tests. No production route flags, deployments or Render fallback changes are authorized by this source increment.


## Owner build-phase confirmation — 2026-11-27

- [x] Owner confirmed there is no client/customer production data; defer heavyweight customer-data export/restore engineering and prioritize Worker route parity.
- [x] Run a read-only inventory of agencies, workspace stores, memberships, sessions, users, platform-admin metadata, AI ledger and private Storage objects.
- [x] Preserve a small non-secret configuration/checksum snapshot in docs/RecruitOS-Build-Phase-Config-Snapshot-2026-11-27.md; no raw UUIDs, emails, setting values or customer records copied.
- [ ] Provision disposable isolated staging with test users and tenant data before signed-in Worker E2E; current database has zero memberships, zero sessions and zero users in the users store.
- [ ] Reconcile Render RECRUITOS_TENANT_ID only when production cutover is approached; no tenant is assumed to be production or Preview and no data is migrated.


## Worker route-contract preview and fallback gate — 2026-11-27

- [x] Integrate the opt-in `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true` guard into the AI-enabled Worker chain. The guard runs after native route dispatch but before the legacy proxy; unhandled API paths return HTTP 501 without contacting an upstream. When the binding is absent, the existing proxy remains available as a temporary rollback path.
- [x] Confirm the existing `GET /api/health` alias is Worker-native and GET-only; this is the limited PR #137 health change, not full API parity.
- [x] Add focused helper and Worker integration regression tests for production/preview no-fallback, AI configuration failure, unsupported method handling, health and rollback behavior.
- [x] Add `worker-preview.js` and `worker-preview-smoke.js` as a route-contract harness around the real `requestTenant.js`, `routeConfig.js` and `legacyFallback.js` modules. It runs 11 synthetic checks; it does not import or execute the full application `worker.js` handlers.
- [x] Deploy the isolated `recruitos-platform-preview-smoke-20261127` script in the RecruitOS Cloudflare account. Cloudflare confirms the upload, 100% deployment and workers.dev subdomain enablement. The execution environment blocks outbound requests to `workers.dev`, so the `/__smoke` HTTPS response and invocation logs remain unverified; do not mark this as a completed live HTTP smoke test.
- [ ] Run disposable Supabase two-tenant CRUD/session/role/document and AI lifecycle E2E after a staging database with synthetic test users is available. Do not enable production route flags or remove the production Render fallback until those tests pass.


### Preview deployment evidence — 2026-11-27

- Isolated Worker script: `recruitos-platform-preview-smoke-20261127` in the RecruitOS Cloudflare account only.
- Deployment ID: `71439b98-0cb5-484b-aef0-5fbee2ec3b2a`; version ID: `9da775a9-951c-451c-b689-316f9d76a77d`; workers.dev and preview URLs enabled.
- The deployed main module is `worker-preview-smoke.js`, which imports the route-contract preview entrypoint and only three platform helpers. Bindings are synthetic in code; no production secret or Supabase connection is configured.
- Attempted HTTPS invocation through the available web and Cloudflare execution clients was blocked by their outbound-access policy (403 before reaching the Worker). Cloudflare telemetry query returned zero invocation events. Therefore deployment is verified, but live Worker HTTP smoke execution is not claimed.
- The existing `recruitos-platform-preview` contract script and production `recruitos` Worker were not modified by this deployment.


## Build-phase configuration inventory — 2026-11-27

- [x] Owner-confirmed build phase; limited read-only inventory only, no customer-data export.
- [x] Cloudflare production RECRUITOS_TENANT_ID fingerprint matches one Supabase agency (2691318abcbe); production Worker has no preview tenant binding. Render-side tenant environment value remains unreadable through the available connector.
- [x] Production tenant currently has only roles and sessions workspace-store rows; no users/workspace/documents/settings/audit rows, memberships, durable sessions, AI-ledger entries, auth users or private bucket objects. Existing role payload preserved; no empty-store initialization performed.
- [x] Separate Preview agency has its own audit-events, roles, settings, users and workspace store rows. No Preview data copied to production.
- [x] Snapshot recorded in docs/build-phase-config-snapshot.md; no secrets, emails, raw tenant UUIDs or store payloads included.
- [ ] Add reviewed, tenant-scoped bootstrap for missing production stores only after route handlers and tests are ready; preserve existing roles and sessions payloads.

- [x] Add wrangler.preview.jsonc and docs/worker-preview-smoke.md so the isolated contract preview can be redeployed reproducibly without production bindings or secrets.

- [x] Add a scheduled smoke handler and local test. A temporary every-minute Cron Trigger on the isolated preview was confirmed in configuration but produced no Observability invocation events; the trigger was removed and verified empty. Scheduled Cloudflare runtime execution remains unverified.


## Current Node-to-Worker API parity gaps — 2026-11-27

- [x] Re-audit main server/index.js versus main worker.js: 22 concrete literal endpoint paths plus 10 dynamic route patterns using the parity test's structural-prefix/local-Ollama exclusions; main Worker currently covers auth/session, team, workspace, documents, settings and edge health only.
- [x] Re-audit AI-enabled PR #154/#156 child chain: platform-admin, backup/restore, Gemini generation and AI Billing groups/handlers are present, but Cashfree has no handler, subscription reads are 501, and GET /api/ai/models is not registered.
- [x] Add 5 route-contract smoke cases for AI models and Cashfree/subscription gaps; total synthetic preview cases now 16.
- [ ] AI Billing owner to complete Worker-native GET /api/ai/models, Cashfree webhook and subscription lifecycle parity; Platform Foundation will integrate the reviewed child without duplicating business logic.
- [ ] Full application Worker route-family E2E and live HTTPS smoke remain pending; do not remove the Render fallback.

## Platform Admin Worker read-only detail and authorization — 2026-11-27

- [x] Add metadata-only `GET /api/platform-admin/workspaces/:tenantId/details` using agency, workspace-store metadata and tenant-filtered membership rows; do not select workspace payloads or AI-credit ledger rows.
- [x] Require an active `platform_admins` record before cross-tenant controls, audit or detail reads, after the current tenant's durable session and membership checks.
- [x] Add regression coverage for non-admin 403 responses before any target-tenant read, plus tenant-filter and metadata-only repository contracts.
- [x] Keep Platform Admin details and controls read-only in the UI; the controls handler/RPC source exists, but mutation remains disabled until its corrected migration compiles and passes disposable-staging concurrency/rollback tests. Plan, trial and credit mutations remain AI Billing-owned.
- [ ] Execute two-tenant platform-admin authorization and detail/audit reads against disposable Supabase staging; live runtime verification remains pending.

## Cloudflare preview runtime evidence — 2026-11-27

- [x] Read Cloudflare Observability for `recruitos-platform-preview-smoke-20261127`; a scheduled Worker invocation logged `RECRUITOS_PREVIEW_SMOKE` with 16/16 synthetic route-contract cases passed at 2026-11-27T17:54:23.309Z.
- [x] Re-check the Worker Cron Schedules API; the schedule list is empty, so no recurring trigger remains configured.
- [ ] Direct HTTPS invocation and full application Worker HTTP smoke remain pending. The deployed script is the synthetic contract harness with no bindings, not the full application Worker and not a Supabase staging environment.
- [ ] Run the full Worker application against a disposable tenant/database after provisioning isolated staging; do not enable production route flags or remove the Render rollback path before that pass.

## Owner-confirmed build-phase inventory — 2026-11-27

- [x] Read-only reconciliation confirms the live Cloudflare tenant binding matches exactly one RecruitOS `agencies` row and its Supabase URL points to the expected project.
- [x] Lightweight source inventory only: two stores (`roles` with 9 default roles; `sessions` empty), zero memberships, zero durable sessions and zero tenant-prefixed private files.
- [x] No `users`, `workspace`, `documents`, `audit-events` or `settings` store rows exist for the configured tenant. Owner confirms there is no client/customer production data.
- [x] Secret binding names verified without reading values; no route feature flags are enabled on the live Worker.
- [ ] Enable and validate Worker-native route flags only in isolated Cloudflare/Supabase staging; live production fallback is still enabled and must remain until all route parity and E2E gates pass.
- [x] Heavyweight customer-data export/restore work is deprioritized; no Preview data was copied and no production data or schema was mutated.


## Platform Admin atomic controls API — 2026-11-28

- [x] Add Worker-native `PATCH /api/platform-admin/workspaces/:tenantId/controls` behind the existing Platform Admin route flag.
- [x] Require an active platform-admin identity after request-tenant session and membership checks; the RPC rechecks active admin status inside the transaction.
- [x] Require an `Idempotency-Key`, canonical request hash, target tenant validation and strict feature-key/value allowlists.
- [x] Add a single service-role-only RPC that updates workspace controls, the settings entitlement-override projection and platform audit event atomically.
- [x] Add replay handling for an identical idempotency key/request hash and HTTP 409 for key reuse with a different payload.
- [x] Add route/repository and SQL source-contract regression tests.
- [ ] Apply and compile the migration only on a disposable Supabase staging database; verify concurrent same-key requests, conflicting payload rejection, rollback atomicity, admin revocation and cross-tenant target rejection.
- [ ] Keep Platform Admin UI mutation controls disabled until staging and operator workflow are verified. No production migration or route flag change is authorized by this source PR.


## Platform Admin atomic controls and isolated Cloudflare preview — 2026-11-28

- [x] Add `PATCH /api/platform-admin/workspaces/:tenantId/controls` to the Worker-native handler using a tenant-scoped, service-role-only atomic RPC.
- [x] Revalidate the active platform-admin allowlist row inside the transaction; lock the target agency and controls row; serialize idempotency retries; update controls, settings entitlement projection and audit in one transaction.
- [x] Add strict feature allowlists, canonical request hashing, mandatory `Idempotency-Key`, replay response and conflicting-payload HTTP 409.
- [x] Bound request-body reads to 16 KiB, including declared Content-Length and streamed bytes.
- [x] Execute 27 route/repository test functions in an isolated V8 harness; all 27 passed. This was not the Node test runner.
- [x] Execute 9 SQL source-contract assertions; all 9 passed.
- [x] Deploy an isolated RecruitOS Cloudflare Worker script `recruitos-platform-admin-controls-smoke-20261128` with no bindings, secrets or Supabase access; deployment ID `558864aaf06c4cf1a9165d6d64d0efcf`.
- [x] Enable the isolated workers.dev subdomain; remove the temporary Cron schedule and verify the schedule list is empty.
- [ ] Direct HTTPS invocation is blocked by the available execution clients before reaching the Worker; Observability returned zero events. Do not mark live Worker runtime smoke as passed.
- [ ] Apply/compile the atomic controls migration only in disposable Supabase staging; verify concurrent idempotency, conflicting payload, transaction rollback, admin revocation and cross-tenant target rejection.
- [ ] Keep Platform Admin UI mutation controls disabled until staging verification passes.
- [ ] Full application Worker deployment, all-route HTTP smoke and complete Supabase staging E2E remain release gates.


## 2026-11-28 — Platform Admin controls migration integrity correction (PR #163)

- [x] Review the PR #161 migration before staging; detect an unterminated idempotency-key regex literal, missing request-hash validation in the function guard, and duplicated PL/pgSQL fragments after the function comment.
- [x] Replace the malformed/duplicated draft with one complete recruitos_update_platform_workspace_controls function; add anchored idempotency-key and SHA-256 request-hash checks.
- [x] Add regression assertions for one function definition, one matching dollar-quote pair, both regex guards, and SQL lexical quote/comment closure.
- [x] Run `node --test worker-api/platformAdminControlsMigration.test.js` against the exact committed migration/test blobs in Node 22.16; 8/8 passed. Full repository test/build/lint checks remain pending.
- [ ] Compile and exercise the corrected migration only in disposable Supabase staging; verify concurrent same-key replay, different-payload conflict, rollback atomicity, admin revocation and cross-tenant denial. Do not apply to the shared RecruitOS project.


## 2026-11-28 — Platform controls RPC search-path hardening

- [x] Restrict the SECURITY DEFINER controls RPC to `search_path = pg_catalog, pg_temp`; all application tables remain explicitly `public.`-qualified.
- [x] Add regression coverage that rejects `public` in the function search path and verifies qualified relation references.
- [x] Read-only Supabase ACL check confirms `anon`, `authenticated` and `service_role` do not have CREATE on `public`; the function nevertheless avoids relying on that privilege state.
- [ ] Execute the focused Node tests and compile/run the migration only in disposable PostgreSQL staging. No shared-project migration is authorized.


## 2026-11-28 — Platform Admin runtime harness and SQL hardening follow-up

- [x] Pin the SECURITY DEFINER controls RPC to `search_path = pg_catalog, pg_temp`; every application relation is explicitly schema-qualified. The read-only Supabase ACL check also confirmed application roles cannot CREATE in `public`.
- [x] Strengthen the search-path regression test to use actual whitespace/dot regex escapes; the focused migration suite now passes 8/8 in Node 22.16.
- [x] Add a reusable 14-case synthetic Platform Admin preview Worker and Node test under `worker-api/platformAdminRuntimeSmokePreview.js` and `worker-api/platformAdminRuntimeSmokePreview.test.js`.
- [x] Deploy isolated script `recruitos-platform-admin-runtime-smoke-20261128` (deployment `43012a8f-3e75-4d4f-8262-6609dd76429a`, version `8d3b89ee-7bee-4053-a688-ce7405cd60f7`) with zero bindings/secrets; enable observability and its isolated workers.dev subdomain (`recruitos-app`); add then remove a temporary Cron trigger and verify no schedules remain.
- [ ] Run the committed 14-case preview Node test and full repository tests/build/lint.
- [ ] Obtain a real HTTP/Worker invocation: available execution clients were blocked before reaching the script and Observability returned zero events, so no live runtime smoke pass is claimed.
- [ ] Compile and exercise the controls migration in disposable PostgreSQL staging; do not apply it to the shared project.


## 2026-11-28 — Route parity scanner correction

- [x] Exclude the two localhost Ollama upstream paths `/api/tags` and `/api/chat` from the RecruitOS API endpoint scanner; add regression tests so they cannot inflate the route inventory.
- [x] Reconcile the source counts using the same extraction as `server/workerApiParity.test.js`: 22 concrete literal endpoints on main and 24 on the PR #163 source branch, plus 10 dynamic matchers. The branch adds `POST /api/ai/extract-resume` and `POST /api/documents/retention/review-required`.
- [x] Execute eight source-contract assertions against exact GitHub source blobs: route counts, branch-only endpoints, Ollama exclusion, dynamic matcher names, literal/dynamic inventory completeness and health alias coverage — 8/8 passed. This is not the Node test runner.
- [ ] Run `node --test server/workerApiParity.test.js` and full repository tests/build/lint.
- [x] Confirm `POST /api/documents/retention/review-required` is already Worker-native in `worker-api/documentRoutes.js` and covered by `worker-api/documentRoutes.test.js`.
- [ ] Coordinate `POST /api/ai/extract-resume` with AI Billing; it remains the only branch-only literal route without a Worker handler and must fail closed when the legacy fallback is disabled.


## 2026-11-28 — Focused validation evidence

- [x] Run the exact committed `platformAdminControlsMigration.test.js` and SQL migration blobs with `node --test` in Node 22.16: 8/8 passed.
- [x] Run `node --check` on the exact committed `server/workerApiParity.test.js` and `platformAdminRuntimeSmokePreview.test.js`: both parse successfully.
- [x] Execute source-contract assertions against exact GitHub blobs: route inventory/dynamic matcher/health coverage 8/8; document-retention authorization, input validation, pre-write validation, single store write and audit coverage 9/9.
- [ ] Execute `node --test server/workerApiParity.test.js`, `node --test worker-api/documentRoutes.test.js` and `node --test worker-api/platformAdminRuntimeSmokePreview.test.js` in the repository checkout; these full tests have not yet run.
- [ ] Obtain a direct Cloudflare HTTP invocation or Observability event for the deployed 14-case preview harness. Deployment metadata alone is not runtime execution evidence.


## 2026-11-28 — Fail-closed resume extraction guard

- [x] Add an explicit regression test proving unregistered `POST /api/ai/extract-resume` returns HTTP 501 with `WORKER_LEGACY_FALLBACK_DISABLED` and no-store when the cutover guard is enabled.
- [x] Run the exact committed `legacyFallback.js` and `legacyFallback.test.js` blobs with `node --test` in Node 22.16: 6/6 passed. The route remains unimplemented and AI Billing-owned; the test proves it cannot call Render after the fallback-disable switch is enabled.
- [ ] AI Billing to implement or explicitly retire the local Ollama resume-extraction contract before final fallback removal.


## Security child-chain ancestry recheck — 2026-11-28

- PR #63 head `048feddc32e77632254570f74295b294339e8644` is the exact base of PR #72.
- PR #72 head `a25fa3664544fb97de946fb7d5383dbb71a5a60a` is the exact base of PR #78.
- PR #78 head `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` is the exact base of PR #81.
- PR #84 base `66fcdfaddb07e4e03b657e6ea54ca29ebd90d225` is 14 commits ahead of PR #81 head and 0 behind; PR #84 adds 11 further commits. Its snapshot-export work is therefore a descendant of the atomic backup/ledger chain, not a divergent sibling.
- PR #47 is based on older backup-restore commit `d5dc489c423470431946308530ed4d544936d5ab`, which is 34 commits behind PR #78 head. Keep #47 separate and do not integrate its unconditional no-fallback change until the newer chain and release gates are reconciled.
- All six related PRs remain Open/Draft/Mergeable. No merge, rebase or force-push was performed.


## 2026-11-28 — Worker-level resume extraction no-upstream regression

- [x] Add a full Worker integration regression in `worker.test.js` for `POST /api/ai/extract-resume`: with `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true`, the Worker returns HTTP 501 `WORKER_LEGACY_FALLBACK_DISABLED` and the mocked upstream fetch count remains zero.
- [x] Source-contract check confirms the global fallback guard runs before the legacy `fetch(upstreamRequest)` call and covers every `/api` path; 5/5 assertions passed.
- [ ] Run the full Worker test suite in the repository checkout. The focused fallback helper suite passed 6/6; the new Worker integration test is authored but not yet run by Node.


## 2026-11-28 — Worker enabled-route method mismatch hardening

- [x] Preserve route ownership when a known enabled endpoint is called with an unsupported HTTP method; method-specific route groups now fall back to a path-family match only after exact method matching fails.
- [x] Preserve billing dispatch precedence: GET subscription resolves to billing-read; POST subscription resolves to Cashfree when both flags are enabled.
- [x] Add regression coverage for auth login, audit, AI generation and Cashfree subscription method mismatches, unknown auth paths, and Worker zero-upstream behavior.
- [ ] Run `node --test worker-api/routeMethodFailClosed.test.js` and the full repository test/build/lint suite in the repository checkout.
- [ ] Continue Cashfree, AI models/resume extraction and Core ATS route integration with their owning sibling tasks; do not remove Render fallback until all route families and staging E2E pass.


## 2026-11-28 — Route-method smoke preview and validation

- [x] Deploy an isolated RecruitOS-account Worker using the exact branch routeConfig and legacy-fallback modules; zero bindings/secrets and synthetic tenant only.
- [x] Verify Cloudflare accepted the script and deployment metadata; temporary Cron schedule was removed and the schedules API confirmed empty.
- [x] Run ten focused Node 22.16 tests in an isolated workspace against exact committed routeConfig, fallback, smoke-harness and smoke-test contents: 10/10 passed.
- [ ] Obtain a direct HTTP invocation or Cloudflare Observability event for the deployed smoke script. Current execution egress returns HTTP 403 before reaching workers.dev; telemetry query returned zero events.
- [ ] Deploy the full application Worker with isolated Supabase staging bindings and run real route-family E2E; the smoke harness is not full application parity.


## 2026-11-28 — Route ownership and sibling integration gates

- [x] Confirm Core ATS/CRM candidate, requirement and interview registry reads are routed through Worker-native /api/workspace query views (candidates, requirements, interviews), with tenant-scoped persistence and role/plan checks in workspaceRoutes.js.
- [x] Identify AI Billing split: #164/#167 contains Cashfree lifecycle Worker dispatch; #169 contains AI credit adjustment modules but does not yet register them in worker.js/routeConfig.js.
- [x] Identify that #167 routeConfig does not yet include the #170 exact-method-first/path-family fail-closed matcher; preserve it when consolidating branches.
- [ ] Reconcile #164/#167 Worker/routeConfig diffs with #163/#170 platform security base without blind merge/cherry-pick.
- [ ] Register #169 AI credit adjustment route, feature flag and Worker dispatch with zero-upstream tests after AI Billing owner review.
- [ ] Add Worker-native or explicit fail-closed route handling for /api/ai/models and /api/ai/extract-resume with AI Billing owner.
- [ ] Run full repository tests, build/lint and disposable Cloudflare/Supabase staging before production fallback removal.


- [ ] Replace the Node-local /api/ai/models call to 127.0.0.1:11434/api/tags with a Worker-native provider/model discovery contract or an explicit fail-closed response; register /api/ai/extract-resume separately from /api/ai/generate.


## 2026-11-28 — Bounded streaming JSON bodies for Worker platform APIs

- [x] Add shared `worker-api/readJsonBody.js` to enforce declared and streamed UTF-8 byte limits before parsing; cancel the stream immediately when the configured limit is exceeded.
- [x] Reject malformed Content-Length, invalid UTF-8, malformed JSON, and non-object JSON bodies with bounded no-store-compatible errors.
- [x] Replace post-buffer size checks in auth/session, team/users/roles, workspace, settings and document routes while preserving each route family's existing byte limit (16 KiB auth/team, 100 KiB settings, 10 MB workspace, 24 MB documents).
- [x] Replace both unbounded `request.json()` role mutations with the same bounded parser.
- [x] Add 10 parser regression tests and a team route regression proving oversized role/user mutations return 413 without persistence writes.
- [ ] Execute the committed shared-parser and team-route tests plus the full repository test/build/lint suite in the exact branch checkout.
- [ ] Run the full application Worker against disposable Supabase staging; no production flags or fallback changes are included in this child.


- [x] Deploy a no-binding RecruitOS Cloudflare Worker smoke harness for the shared streaming JSON parser; deployment accepted as `recruitos-request-body-smoke-20261128-r11` (deployment `f12df118-08aa-423e-814c-7d209f095617`, version `b17d6a80-81f4-42e7-8c8b-2e2dc3192b42`). The harness source is `worker-api/readJsonBodyPreviewSmoke.js`. Direct HTTP and telemetry invocation could not be verified; temporary Cron trigger was removed. Do not mark edge-runtime smoke as passed.


## 2026-11-28 — Worker team and audit transaction boundary

- [ ] Replace Worker team/user and role mutations that previously wrote a workspace store and appended `audit-events` in separate PostgREST requests.
- Draft Worker RPCs now combine user-store replacement, membership reconciliation/session revocation, role-store replacement, and the corresponding audit append in one PostgreSQL transaction.
- User updates retain optimistic expected-state comparison through the existing `recruitos_replace_workspace_users` function; role updates add their own tenant-serialized expected-state comparison.
- The RPCs verify the actor remains an active tenant member; role-definition changes additionally require the active workspace owner.
- No production/shared migration has been applied. Compile and exercise the new migration in a disposable PostgreSQL database, including audit failure rollback, concurrent same-tenant updates, membership revocation, and cross-tenant denial before enabling the Worker team flag.


### 2026-11-28 runtime preview follow-up

- An isolated RecruitOS Cloudflare Worker smoke harness for the Worker-native team handler has been deployed with synthetic in-memory repositories and no Supabase/production secrets.
- Cloudflare accepted the upload and enabled its workers.dev subdomain. Direct HTTP invocation is currently blocked by the available execution network; Observability recorded no request/invocation events. Do not mark edge smoke or PostgreSQL transaction tests passed.
- The new team/audit migration remains source-only until disposable PostgreSQL compilation, audit-failure rollback, same-tenant concurrency and two-tenant isolation tests pass.


### 2026-11-28 read-only build-phase inventory

The small operational snapshot is recorded in `docs/RecruitOS-Build-Phase-Config-Snapshot-2026-11-28.md`. It confirms only the production agency's default roles store (9 entries) and empty sessions store; no production users/workspace/documents/settings/audit stores or private document objects were found. Preview remains separate. This is configuration inventory only, not a backup. The exact Render service remains active and the production Worker was not changed.


### 2026-11-28 — Audit route method guard

- Dispatch `/api/audit` to the Worker for every method, not only GET.
- `GET` remains the only supported operation; unsupported methods return `405 Allow: GET` before reading tenant data.
- Added route and Worker-level no-upstream regressions to prevent unsupported audit methods from reaching Render.


## 2026-11-28 — Platform team API contract hardening

The Worker team API now rejects non-boolean JSON values for role `canEdit` / `canManageTeam` and user `active`. This prevents JavaScript truthiness coercion such as `Boolean("false") === true` from unintentionally granting team-management capability or activating a user. Role creation also rejects non-array and unknown module lists. PR #179 is a Draft child of #177 and includes no-persistence regressions plus a no-binding Cloudflare smoke harness.

### Validation gates

- Static exact-source assertions: 9/9 passed.
- Node regression cases authored: 2 additional tests (6 invalid role payloads and 5 invalid user active values); Node test execution still pending.
- Isolated Cloudflare Worker upload accepted in the RecruitOS account. No binding/secret/Supabase/Render access. Direct HTTP and Observability invocation evidence remain unavailable for this specific harness.
- Supabase project `smabksaqfsnycavanyyv` remains ACTIVE_HEALTHY with 10 migrations and no development branches. Creating a disposable Supabase branch was attempted but the connector requires an explicit branch-compute cost confirmation; no branch was created and no migration was applied. Obtain owner approval for the displayed branch cost before retrying.


## 2026-11-28 — Worker settings and audit atomicity

- [x] Replace the Worker settings handler's separate settings-store write and audit append with a tenant-scoped `replaceSettingsWithAudit` RPC adapter. The handler now fails closed if the atomic adapter is unavailable, returns HTTP 409 on an expected-snapshot conflict, and skips persistence for no-op updates.
- [x] Add `recruitos_replace_workspace_settings_with_audit`: serialize tenant mutations on the agency row; lock and revalidate active owner-role membership plus the strict-boolean owner; compare the complete expected settings snapshot; permit changes only to the 11 documented settings fields; require the audit changed-field list to match the actual diff; and write settings plus audit in one PostgreSQL transaction.
- [x] Restrict RPC execution to `service_role`, revoke default/client execution, and pin the SECURITY DEFINER search path to `pg_catalog, pg_temp`.
- [x] Add route tests for atomic failure, optimistic conflict, no-op updates and missing-adapter fail-closed behavior, plus repository-adapter and migration-contract tests.
- [ ] Execute the focused Node suites and full repository test/build/lint checks; compile, replay, rollback and concurrency-test the migration in disposable PostgreSQL staging. Supabase branch creation remains cost-gated; no branch or migration was created/applied in this run.

## 2026-11-28 — Settings atomicity focused validation

- [x] Run the focused Worker settings route and settings RPC/migration contract suites in an isolated Node 22.16 harness: 23/23 passed. The route handler, route tests, bounded JSON reader, migration and migration test files were checked against their exact committed Git blob IDs; the repository adapter method was exercised in a minimal isolated repository wrapper.
- [ ] Run the complete repository `npm test`, Vite build and oxlint from a full checkout; execute the SQL migration in disposable PostgreSQL staging with rollback, concurrent-update and two-tenant tests.
- [ ] Do not apply migration `20261128130000_recruitos_atomic_settings_store_audit.sql` to the shared RecruitOS project; the disposable Supabase branch remains blocked by its explicit compute-cost confirmation gate.

## 2026-11-28 — Isolated settings Worker preview

- [x] Deploy `recruitos-settings-atomic-smoke-20261128-r11` through the dedicated RecruitOS Cloudflare account with the committed settings route, bounded JSON reader and synthetic ten-case smoke harness; no bindings, secrets, Supabase or Render access.
- [x] Enable observability with query-string redaction; deployment/version evidence is recorded in `docs/worker-settings-atomic-smoke-2026-11-28.md`.
- [ ] Verify a real scheduled or direct HTTP edge invocation. Scheduled-invocation GraphQL queries returned no rows; the temporary Cron schedule was removed and the Workers API confirmed an empty schedule list. Do not count deployment acceptance or local tests as edge runtime success.

## Remaining Worker platform atomicity gates — 2026-11-28

- [ ] Add tenant-bound atomic workspace+audit persistence for the generic workspace-update branch; keep the existing candidate/interview/placement relational RPC paths intact.
- [ ] Extend owner bootstrap persistence so the owner record and initialization audit event commit in one RPC/transaction.
- [ ] Add atomic documents+audit persistence with staged private-file uploads, compensating cleanup on RPC failure, and deletion of superseded Storage objects only after metadata/audit commit.
- [ ] Integrate sibling AI Billing subscription/Cashfree dispatch and AI model discovery without duplicating their handlers; preserve fail-closed method routing and raw-byte webhook signature verification.


## 2026-11-28 — Generic workspace + audit atomicity

- [x] Replace the generic Worker `PUT /api/workspace` branch's separate workspace-store write and audit append with `replaceWorkspaceWithAudit`.
- [x] Add `recruitos_replace_workspace_with_audit`: tenant agency serialization, active membership/user/role revalidation, role-module authorization derived from audit entities, full expected-snapshot compare-and-swap, validated audit append and workspace/audit upserts in one transaction.
- [x] Make missing adapters and RPC errors fail closed with HTTP 503; stale snapshots return HTTP 409; no-op requests use the same atomic compare-and-swap without writes.
- [x] Add route, adapter and migration-contract regression tests plus an isolated Cloudflare runtime smoke harness.
- [ ] Run focused Node suites from a complete repository checkout, full `npm test`, Vite build and oxlint.
- [ ] Compile/replay/rollback and concurrency-test the migration in disposable PostgreSQL staging; verify active-role revocation and two-tenant isolation.
- [ ] Do not apply the migration to the shared RecruitOS Supabase project or enable the production workspace flag before staging acceptance.


- [x] Upload the six-scenario generic workspace atomicity harness to the isolated RecruitOS Cloudflare account (19 local modules, zero bindings/secrets, workers.dev enabled, Preview URLs disabled).
- [ ] Obtain direct HTTP or scheduled-invocation evidence for the six scenarios; the deployment was accepted, but available clients returned HTTP 403 and Observability showed no matching invocations. Temporary Cron was removed and schedules are empty.


## Parallel Core ATS integration dependency — 2026-11-28

PR #151 (based on the older PR #145 chain) adds `GET /api/workspace?view=placements` to `worker-api/workspaceRoutes.js` and `worker-api/tenantStore.js`. PR #186 is a separate child of #183 and modifies those same files for generic workspace/audit atomicity. These branches are parallel and must be reconciled before either combined route chain is merged to main. Port/rebase the placement registry read changes onto the #183 platform chain, then preserve/replay `replaceWorkspaceWithAudit`; do not resolve by taking either file wholesale. PR #184 is the UI child of #151 and remains default-off until the combined API and migration pass staging.


- [x] Add read-only staging postflight SQL for the workspace RPC signature, SECURITY DEFINER/search_path and role grants.
- [ ] Run the postflight only after the migration is applied to the disposable staging branch; do not run it against production as a substitute for staging.


## Node compatibility path comparison — 2026-11-28

The Worker generic `PUT /api/workspace` path now uses the atomic `replaceWorkspaceWithAudit` RPC. The Node compatibility handler in `server/index.js` still uses its legacy `workspaceQueue` write followed by `persistAuditEvents` for the generic snapshot branch; specialized candidate/interview/placement lifecycle branches already use their existing atomic cloud RPCs. This is intentionally retained as the rollback compatibility path for now, but it is not yet persistence-parity with the Worker generic branch. Do not enable the Worker workspace flag until the new migration is applied and verified in disposable staging; do not remove the Node/Render fallback until all required Worker routes and authenticated staging pass.


## P0 External API and Webhook Foundation

Implementation source is staged in the Open API & Webhooks branch. Delivered in this increment:
- Worker-native /api/v1 read-only resource discovery, list and detail routes for the ATS/CRM/finance resource set.
- Hashed API credentials, role/scope checks, environment binding, expiry/revocation/rotation metadata, owner-only management endpoints and atomic per-key minute rate limits.
- OAuth-compatible opaque Bearer credential introspection contract; OAuth authorization server/token issuance remains unimplemented.
- Tenant- and environment-scoped webhook subscriptions, AES-GCM encrypted signing secrets, HMAC-SHA256 delivery signatures, event outbox, idempotency, delivery attempts, claim leases and bounded retry/backoff. Membership suspension/deletion/role change revokes that member's integration credentials and subscriptions. Production/Preview claim and expired-lease cleanup are environment-filtered; the Cron dispatcher is inert without an explicit environment binding and honors 429 Retry-After. Generic workspace compatibility events are supplemented by direct transactional outbox hooks for candidate pipeline, interviews, placements, agreements, normalized payment receipts/voids, invoices and credit/debit adjustment status history. Remaining normalized lifecycle writers still require direct hooks before complete domain-event coverage can be claimed.
- Workspace-store trigger emits minimized events in the same database transaction as the workspace write.
- Recruiter/vendor detail GET routes now use a bounded tenant-scoped recruitos_get_partner_workspace_record RPC with complete source-register identity/code validation and the same non-contact projection as list routes. Only the explicit empty incomplete-projection marker permits the complete compatibility fallback; this is still JSONB compatibility persistence, not normalized partner profile/ownership storage.
- OpenAPI 3.1 spec and integration guide.

Not release-ready yet:
- The Public API/Webhook persistence and incremental registry-read migrations remain source-only; none has been applied to a Supabase project.
- No production API keys, OAuth tokens or webhook subscriptions have been created.
- Production tenant selection/credentials reject the configured Preview tenant; a production/Preview tenant-binding collision fails closed. Webhook subscription environment is derived from the trusted Worker host, not request JSON.
- Full Node test/build/lint and disposable PostgreSQL replay/rollback are pending.
- The current public read adapter is a tenant-scoped compatibility snapshot projection; it must be reconciled with each normalized module registry before broad production use.
- Admin > Integrations is implemented as an owner-only React screen over the existing Worker management routes; it does not change Worker entrypoint or route registration. One-time secrets remain in component memory only. The screen stays unavailable while the Worker feature flag returns 501 and displays 503 without a Node/Render fallback.
- Destination URL checks are a baseline; production egress allowlisting/DNS rebinding controls require a security review.

Next gates: isolated owner + active membership fixtures, two-tenant and production/Preview API isolation, environment-filtered webhook claims, key expiry/revoke/rotation, rate-limit concurrency, webhook 2xx/4xx/5xx/timeout/retry/replay tests, egress policy, then Worker staging and route parity. Keep both route and delivery flags off until accepted.


## 2026-11-28 — Reserve Public API paths from legacy proxy

- [x] Always return HTTP 501 for `/api/v1` and `/api/integrations` when the Worker-native public-api route group is not enabled, independent of the global legacy rollback binding.
- [x] Normalize case and percent-encoded path prefixes before applying the no-proxy reservation.
- [x] Preserve the explicit legacy rollback path for unrelated API families while their migration remains incomplete.
- [x] Add direct helper and Worker-level regressions proving that disabled public API paths never call the configured legacy upstream.
- [ ] Enable the public-api route flag only after the API credential/webhook migrations and two-tenant Worker staging tests pass.


## 2026-11-28 — Admin Integrations UI

- [x] Add owner-only Admin > Integrations navigation without changing Worker route registration or the Worker entrypoint.
- [x] Add API key create/list/rotate/revoke UI using the existing `/api/integrations/api-keys` contract, including role-aware scopes, separate candidate PII scope, optional expiry and bounded rate limit.
- [x] Add webhook subscription create/list/rotate/test/delivery-log/revoke UI using the existing `/api/integrations/webhooks` contract. The form includes `test.ping` for endpoint verification and displays metadata-only delivery attempts.
- [x] Keep one-time API/signing secrets in component memory only; never write them to localStorage, workspace state or logs. The browser sends same-origin credentials only and no tenant selector.
- [x] Add helper validation and regression tests for scope dependencies, expiry/rate limits, unsafe webhook URL classes, same-origin request configuration and HTTP 501/503 handling.
- [ ] Execute focused Node tests, full `npm test`, Vite build and oxlint from a complete checkout.
- [ ] Complete disposable PostgreSQL migration replay/rollback, two-tenant authorization, production/Preview isolation, webhook receiver E2E and egress/DNS controls before enabling the UI in production.


## 2026-11-28 — Bounded recruiter/vendor detail API reads

- [x] Add recruitos_get_partner_workspace_record for exact recruiter/vendor IDs using the Worker-bound tenant ID.
- [x] Reconcile the complete source register's IDs and tenant-local codes before returning a single row.
- [x] Return only the same non-contact projection as list reads; reject extra fields in the Worker normalizer.
- [x] Use the compatibility snapshot only for the explicit empty projection_ready=false marker; RPC errors and malformed responses return 503.
- [ ] Replace partner JSONB compatibility persistence with normalized recruiter/vendor profile, owner and agreement relations; add transactional write/outbox parity.
- [ ] Replay the source migration, run postflight/rollback and verify signed-in two-tenant Worker detail E2E in disposable staging.

## 2026-11-28 — Bounded client detail API reads

- [x] Add `recruitos_get_client_registry_record(uuid,text)` with tenant/workspace row locks and full source-snapshot-to-relational reconciliation.
- [x] Route `GET /api/v1/clients/{id}` through the fixed-tenant detail RPC and return the same company-only allowlist as the client list API.
- [x] Reject unexpected/PII fields in the RPC normalizer; permit compatibility snapshot fallback only for an explicit empty incomplete-projection marker.
- [x] Add route, tenant-store, normalizer and migration contract regression tests plus read-only postflight and disposable-staging rollback SQL.
- [ ] Replay the source migration and verify RPC grants, mismatch fallback, query plan, rollback and signed-in two-tenant detail E2E in disposable staging.

## 2026-11-28 — Worker-native integration role catalog

- [x] Add owner-session-only `GET /api/integrations/roles` to return active tenant role IDs/names/modules for the Admin UI.
- [x] Keep role catalog reads inside the existing public-api Worker route group; no `/api/roles` Node/Render dependency is added to the Integrations UI.
- [x] Return only allowlisted role metadata; no users, role secrets or unrelated permissions.
- [ ] Validate role catalog response and Admin UI against signed-in two-tenant Worker staging.

## External API and webhook release hardening

- [ ] Public API v1 and owner-only API key/webhook management remain default-off until disposable PostgreSQL replay, two-tenant signed-in Worker E2E, full Node tests/build/lint and route parity acceptance pass.
- [x] Webhook subscription creation and test enqueue require a platform-controlled exact-host `RECRUITOS_WEBHOOK_ALLOWED_HOSTS` allowlist; the scheduled dispatcher rechecks the destination before each delivery and fails closed when the binding is missing or invalid.
- [ ] Exact-host allowlisting is not DNS pinning. Before enabling production webhook delivery, deploy and test a Cloudflare egress firewall/controlled proxy or dedicated gateway that blocks private, loopback, link-local and reserved IPv4/IPv6 destinations at connection time, including DNS-rebinding scenarios.
- [x] Add direct transactional outbox hooks for normalized interview, submission/pipeline, placement, agreement, payment receipt/void, invoice and credit/debit adjustment lifecycle history; suppress/replace generic workspace duplicates in both write orderings.
- [ ] Add direct hooks to the remaining normalized recruiter/vendor and other ATS/CRM lifecycle writers; do not claim complete domain-event coverage until their transaction and duplicate-delivery tests pass.


## 2026-11-28 Public API v1 — normalized ATS read parity

- [x] Route the list endpoints for /api/v1/requirements, /api/v1/candidates and /api/v1/interviews through the existing tenant-scoped relational registry read adapters instead of loading the full workspace snapshot for every list request.
- [x] Preserve the registry's complete-ID-set reconciliation contract: use the full tenant compatibility register only when the registry explicitly returns projectionReady=false; fail closed with HTTP 503 for missing adapters, RPC errors or malformed pages.
- [x] Map the existing registry query contracts to stable snake_case public filters, with bounded pagination (per_page 1–50) and resource-specific validation.
- [x] Require candidates:pii:read for candidate and submission q searches because their indexed search includes candidate-identifying information; disable interview free-text search because its shared index also includes private feedback.
- [ ] Execute the new Public API registry integration tests with the repository Node runner, then run the complete test/build/lint suite.
- [ ] Replay the existing requirements, candidate and interview registry migrations in disposable PostgreSQL; verify query plans, exact projection readiness, two-tenant isolation and compatibility fallback under signed-in Worker staging.
- [x] Add the normalized tenant-scoped Requirements detail RPC and route `GET /api/v1/requirements/{id}` through exact source-snapshot reconciliation with a bounded metadata-only history projection (source migration remains unapplied pending disposable PostgreSQL and two-tenant staging gates).
- [ ] Add normalized detail RPCs for Candidates and Interviews; those detail GET endpoints still use the complete workspace compatibility snapshot.
- [ ] Add normalized public read adapters for clients/agreements, submissions/pipeline, placements, recruiter/vendor and finance registries as those projections and ownership contracts are reconciled.
- [ ] Add write scopes/routes only after each domain has an idempotent, permission-checked atomic transaction and a transactional outbox event.


## 2026-11-28 — Public API registry read parity increment

- [x] Add Worker tenant-store adapters for placement, agreement and invoice/collection list RPCs without changing the Worker entrypoint or route registration.
- [x] Route `GET /api/v1/placements` and `GET /api/v1/agreements` through tenant-scoped relational read RPCs with complete workspace-ID reconciliation and explicit empty incomplete-projection fallback.
- [x] Route invoice/collection list reads through the bounded tenant-scoped finance workspace RPC; this is an indexed JSONB compatibility read, not a normalized finance-table projection.
- [x] Add resource-specific validated filters and OpenAPI 3.1 parameter definitions; reject repeated parameters and require `candidates:pii:read` for placement/invoice free-text search that can include candidate identifiers.
- [x] Add source migrations, read-only postflight SQL, parser/contract regression tests and integration documentation.
- [ ] Execute the new focused Node tests and full repository test/build/lint suite.
- [ ] Replay the placement, agreement and finance read migrations in disposable PostgreSQL staging; run postflight, rollback, query-plan and two-tenant isolation tests.
- [ ] Add normalized detail GET adapters and remaining client/submission/recruiter/vendor/finance relational read adapters; keep all public API flags default-off until staging acceptance.


## 2026-11-28 — Public API v1 normalized Client CRM read parity

- [x] Add a bounded tenant-scoped Client CRM list RPC over the existing normalized `public.clients` projection, with complete workspace ID and exact source-snapshot/normalized-field reconciliation.
- [x] Route `GET /api/v1/clients` through the Worker tenant-store adapter; allow compatibility fallback only for an explicit empty `projection_ready=false` result, and fail closed on missing adapters, SQL errors or malformed pages.
- [x] Add validated `lead_stage`, `owner_id`, `follow_up_from` and `follow_up_to` filters plus deterministic pagination and OpenAPI 3.1 documentation.
- [x] Exclude contact name/email/phone, GSTIN, billing address and notes from the public client list and search index.
- [x] Add parser, fallback, Worker route, tenant-store adapter, SQL contract and read-only postflight coverage.
- [ ] Run the focused Node tests and full repository test/build/lint suite.
- [ ] Replay the client read migration and its existing write-side prerequisites in disposable PostgreSQL; run postflight, query-plan, rollback and two-tenant signed-in Worker tests. Do not apply it to the shared/production Supabase project.
- [ ] Continue with normalized Submissions/Pipeline, Recruiter/Vendor ownership and normalized Finance list/detail adapters; keep API flags default-off until staging acceptance.


## 2026-11-28 — Public API v1 normalized Submission/Pipeline read parity

- [x] Add `recruitos_list_submission_registry` with tenant-scoped bounded filters, deterministic ordering, pinned SECURITY DEFINER search path and service-role-only execution.
- [x] Reconcile the complete workspace submission ID set and persisted lifecycle/attribution fields against `public.submissions`; reconcile append-only pipeline event IDs and fields against every submission `stageHistory` entry before serving relational pages.
- [x] Route `GET /api/v1/submissions` through the tenant-store RPC adapter and use the complete compatibility register only for the explicit empty `projection_ready=false` marker.
- [x] Expose stable client/requirement/candidate/recruiter/vendor filters and up to 20 recent stage/action/timestamp events; omit candidate names, contact data, pipeline notes and actor names from the normalized projection.
- [x] Disable submission free-text search; candidate PII scope remains separately required for candidate names on compatibility fallback.
- [x] Add query/normalization, tenant-store adapter, Worker route, migration-contract and read-only postflight coverage.
- [ ] Execute the new focused Node tests and full repository test/build/lint suite.
- [ ] Replay the candidate pipeline prerequisites and submission read migration in disposable PostgreSQL; run postflight, rollback, query-plan, same-tenant consistency and two-tenant isolation tests.
- [ ] Add normalized detail GET adapters and remaining recruiter/vendor/finance relational reads; keep all public API and webhook flags default-off until staging acceptance.


## 2026-11-28 — Public API v1 bounded Recruiter/Vendor list parity

- [x] Add a fixed-tenant `recruitos_list_partner_workspace_registry` RPC for recruiter/vendor lists with bounded status/search/pagination and tenant-local GIN prefilter.
- [x] Return only recruiter code/status/specialties/target and vendor code/company/status/specialty/commission fields; omit personal recruiter names, vendor contacts, tax/address data and notes.
- [x] Add Worker tenant-store adapter, public route integration, compatibility fallback only for an explicit empty incomplete marker, and fail-closed behavior on RPC errors/malformed pages.
- [x] Add parser, Worker route, tenant-store, migration-contract tests, OpenAPI, integration guide and read-only postflight SQL.
- [ ] Execute focused Node tests and full repository test/build/lint suite; replay migration in disposable PostgreSQL, run postflight/query-plan/rollback and signed-in two-tenant E2E.
- [ ] Replace the JSONB compatibility source with normalized recruiter/vendor profile tables, owner/user foreign keys, assignment ownership and vendor agreement relations; add normalized detail RPCs and atomic lifecycle write/outbox integration.
- [ ] Keep public API/webhook flags default-off until all staging and security gates pass.


## 2026-11-28 — Public API v1 normalized Requirements detail read

- [x] Add `recruitos_get_requirement_registry_record` as a service-role-only, tenant-scoped detail RPC with agency/workspace shared locks, complete source ID reconciliation and exact source-snapshot/key-column matching.
- [x] Return one bounded requirement detail projection with job description, billing terms, salary minor units, workflow counts and up to 50 history events; exclude actor IDs and event snapshots.
- [x] Add the fixed-tenant Worker adapter, strict response normalizer, route regression tests, migration security contract tests, OpenAPI and integration/schema/roadmap documentation.
- [ ] Execute the focused and full Node test suites, build and lint; replay/postflight/rollback the migration in disposable PostgreSQL; verify query plans, concurrency, complete/incomplete projection behavior and signed-in two-tenant Cloudflare staging.
- [x] Add normalized Candidate detail RPC and Public API route (PR #217), with database-level candidates:pii:read projection gating.
- [x] Add normalized Interview detail RPC and Public API route with complete event-history reconciliation and candidate-name PII gating.
- [ ] Replay the new interview detail migration in disposable PostgreSQL; run query-plan, event-history consistency, rollback, concurrency and signed-in two-tenant Worker E2E.


## 2026-11-29 — Public API v1 normalized Interview detail read

- [x] Add recruitos_get_interview_registry_record as a service-role-only, tenant-scoped detail RPC with agency/workspace shared locks and full interview ID reconciliation.
- [x] Compare every persisted interview scalar field and every append-only interview event against the workspace source snapshot before serving one detail record.
- [x] Return at most 50 metadata-only history events; exclude actor IDs/names, from/to snapshots and free-form reasons.
- [x] Gate candidate name in both interview list and detail responses on candidates:read plus candidates:pii:read; pass the decision to the detail RPC so the database omits the name when unauthorized.
- [x] Add the fixed-tenant Worker adapter, strict response normalizer, route/adapter/migration tests, OpenAPI and integration/schema documentation without changing worker.js or routeConfig.js.
- [ ] Run focused Node tests and the full npm test, build and lint suites.
- [ ] Replay the ordered interview lifecycle, list-read and detail-read migrations in disposable PostgreSQL; verify postflight, rollback, query plans, event-history reconciliation, concurrency and two-tenant signed-in Worker E2E.
- [ ] Keep Public API and webhook production flags default-off until the complete staging/security acceptance gate passes.


## 2026-11-29 — Normalized payment receipt webhook outbox parity
- [x] Add a direct `payment_events` AFTER INSERT outbox hook: recorded receipts emit `collection.received`, one-way void transitions emit `collection.voided`, and the workspace compatibility producer filters payment-backed IDs.
- [ ] Replay the ordered payment-allocation, webhook delivery/workspace outbox and payment outbox migrations in disposable PostgreSQL; verify both event orderings, duplicate suppression, rollback, concurrency and signed-in two-tenant delivery.
- [ ] Keep webhook delivery default-off until receiver replay and staging acceptance pass.

## 2026-11-29 — Transactional interview webhook outbox parity

- [x] Add an AFTER INSERT trigger on append-only public.interview_events that emits interview.scheduled, interview.updated or interview.completed through the existing tenant-scoped webhook outbox.
- [x] Keep payloads minimized to stable IDs, changed fields, status/outcome, round and date; omit candidate name/contact data, feedback, meeting links, actor data and event snapshots.
- [x] Replace the generic workspace Interview emitter with a per-record compatibility fallback that detects an already-emitted precise event and avoids duplicate deliveries.
- [x] Handle both atomic write orderings: event-first writes suppress the generic workspace event; pipeline-first writes replace the uncommitted generic event/deliveries with the precise event in the same transaction.
- [x] Add migration contract tests and read-only preflight/postflight plus disposable-only rollback.
- [ ] Replay the webhook delivery, workspace outbox and interview lifecycle migrations in disposable PostgreSQL; verify no duplicate delivery rows in both transaction orderings, rollback, concurrent writes and signed-in two-tenant delivery.
- [ ] Keep webhook delivery production flags default-off until staging confirms the event-to-delivery transaction and receiver replay tests.


## 2026-11-29 — Public API v1 Submission detail and pipeline outbox parity

- [x] Add recruitos_get_submission_registry_record with full tenant submission-ID, persisted-field and append-only pipeline-event reconciliation.
- [x] Return one bounded submission detail record and up to 50 metadata-only pipeline events; exclude notes, actor identifiers/names and event snapshots.
- [x] Gate candidateName in the database on the Worker-verified candidates:read + candidates:pii:read decision and current Candidates role/plan access.
- [x] Route GET /api/v1/submissions/{id} through the fixed-tenant adapter; keep compatibility fallback limited to the explicit empty projection_ready=false marker and sanitize legacy pipeline history.
- [x] Add direct transactional outbox hooks for submitted and stage_changed pipeline_events, with event-first suppression and workspace-first replacement of uncommitted generic events.
- [x] Add OpenAPI SubmissionItem, integration documentation, schema/roadmap entries, focused normalizer/adapter/route/migration tests and read-only preflight/postflight plus disposable-only rollback scripts.
- [ ] Execute focused repository tests, full npm test, build and lint.
- [ ] Replay the ordered candidate pipeline, submission list/detail, webhook persistence/workspace outbox and submission outbox migrations in disposable PostgreSQL. Verify both write orderings, duplicate delivery suppression, rollback, tenant isolation, query plans and concurrency.
- [ ] Keep Public API and webhook flags default-off until signed-in two-tenant Cloudflare Worker and receiver replay tests pass.


## Public API agreement detail and lifecycle event parity — 2026-11-29

- [x] Add GET /api/v1/agreements/{id} normalized detail adapter with strict commercial allowlist, immutable version summaries and metadata-only approval history.
- [x] Reconcile full tenant agreement IDs, exact source snapshot, normalized fields, version rows and append-only approval events before serving the relational record.
- [x] Emit agreement.created, agreement.updated and agreement.status_changed from the normalized agreement transaction; suppress/replace generic workspace duplicates in both write orderings.
- [ ] Run the new migrations through disposable PostgreSQL replay/rollback and verify both webhook orderings under concurrent dispatch.
- [ ] Run full Node tests/build/lint and signed-in two-tenant Cloudflare Worker E2E before enabling any integration flag.

## 2026-11-29 — Normalized invoice and adjustment transactional webhooks

- [x] Emit `invoice.created`, `invoice.updated` and `invoice.status_changed` from append-only `invoice_events` in the normalized Finance write transaction.
- [x] Emit `invoice.adjustment.status_changed` from append-only `invoice_adjustment_events`, with immutable event UUID idempotency and a minimized amount/kind/currency/status payload.
- [x] Update the Worker event registry, OpenAPI enum, webhook table constraint, enqueue allowlist and subscription-creation allowlist together.
- [x] Suppress the generic workspace invoice event when the precise event is already queued; replace only same-transaction generic deliveries that have no attempts or claims.
- [ ] Replay the ordered finance/webhook migrations, exercise both write orderings and concurrent dispatch, then run rollback only in disposable PostgreSQL.
- [ ] Verify signed webhook receiver delivery, retries and two-tenant Cloudflare Worker isolation before enabling any production flag.


## 2026-11-29 Normalized Recruiter/Vendor ownership

- [x] Add tenant-scoped `recruiters` and `vendors` relational master projections for non-contact Public API fields.
- [x] Synchronize both partner registers transactionally from the workspace compatibility source, with a source watermark/digest and fail-closed readiness marker.
- [x] Preserve historical references as archived tombstones and add tenant-composite foreign keys for candidates, submissions, placements, requirements and recruiter incentive records.
- [x] Reject new or changed assignments to archived partners while allowing unchanged historical attribution.
- [x] Route Public API partner list/detail reads through new relational RPCs and verify the requested detail ID in the Worker adapter.
- [ ] Apply migration only in disposable PostgreSQL/Supabase staging; validate backfill, foreign keys, assignment guards, both transaction orderings and rollback.
- [ ] Run full repository tests/build/lint and signed-in two-tenant Cloudflare E2E before parent-first integration.

The migration is source-only and has not been applied to shared or production databases. Contact/tax PII remains outside these master projections; owner-facing profile editing continues to use the existing workspace compatibility source until a separate PII/consent design is approved.
