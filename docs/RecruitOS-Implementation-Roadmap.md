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

## Phase 3 — Workforce and vendor operations

- [ ] Recruiter targets, assignments, incentives and productivity reporting. Monthly placement targets, requirement/candidate/placement recruiter links, assigned-candidate and submission counts, period-based joined/fee/incentive summaries, recruiter-linked incentive drafts/approvals/payments and paid-vs-estimated reporting are implemented. A tenant-scoped recruiter incentive/event ledger and atomic placement+incentive RPC overload are in source; isolated PostgreSQL migration/runtime verification and broader productivity measures remain.
- [ ] Vendor profiles, agreements, submissions, placements, commission, invoices and payouts. Vendor-linked candidate sourcing, agreements, placement attribution, payout drafts/approval/payment tracking, and vendor invoice uploads with reference/amount are implemented. Payouts link to invoice document IDs, enforce the remaining bill balance, and show paid/balance amounts; tax treatment and full accounting reconciliation remain.
- Acceptance: recruiter/vendor attribution flows through to placement and revenue reports.

## Phase 4 — AI and workflow assistance

- [ ] Resume parsing, JD generation, candidate matching and email drafting. A local-only Ollama module now offers pasted-text CV parsing, JD/email drafts and anonymized candidate matching; generation is editable, saved JDs include model/time provenance and AI task/model use is audited without storing prompt contents. Running a local model, extracting text from uploaded CV files and signed-in workflow verification remain.
- [ ] Later: interview summary, agreement/invoice extraction, business assistant, forecasts and collection risk.
- Acceptance: every result is traceable, editable and user-approved before consequential actions. No paid API or external provider is enabled without explicit approval.

## Phase 5 — Reliability, compliance and release

- [ ] Private document storage, encryption in transit/at rest, backup/restore drill and operational error logging. Local uploads now use AES-256-GCM encrypted private files. Worker backup exports use tenant-bound `recruitos-backup-v2` HMAC-SHA-256 envelopes; restore verifies tenant binding/signature before reading or staging any data, validates the payload, stages private files and rolls back workspace stores on failure. AI credit export uses one tenant-advisory-lock snapshot RPC with an exact bounded count; restore uses one advisory-locked atomic import RPC with duplicate-key and immutable-history checks. A fixed-path trigger rejects ledger UPDATE/DELETE, and service-role privileges are SELECT/INSERT only with a read-only postflight. The import, append-only and snapshot-export migrations are source-only and unapplied; full multi-store restore remains compensating rather than one global transaction. Signed-in disposable-tenant restore/rollback drill, cloud key management, HTTPS termination, production logging and backup automation remain.
- [ ] DPDP consent/retention workflows and GST invoice validation. Candidate CV dates now use one canonical `YYYY-MM-DD` parser in the browser, local Node API and Cloudflare Worker; consent withdrawal flags up to 100 linked CVs through one all-or-nothing document batch, and deletion audit events retain only field names rather than candidate/date values. Leap days, impossible dates and four-digit years below 0100 have regression coverage. The privacy-request domain helper is now Worker-compatible and wired to gated `GET/POST /api/privacy/requests` and `GET/PATCH /api/privacy/requests/:id` routes. Tenant comes from the Worker binding and durable session; Candidate editors may receive requests, Candidate readers see summaries, and only the owner may transition requests or view event evidence history; Candidate readers receive summary-only detail. POST/PATCH require a same-origin Origin header. The Worker requires server-configured `RECRUITOS_PRIVACY_POLICY_VERSION` and `RECRUITOS_PRIVACY_NOTICE_VERSION`; the browser cannot supply either version or due dates. Tenant-scoped `privacy_requests`/append-only `privacy_request_events` tables and atomic optimistic-concurrency RPCs are in source. The migration is unapplied; there is no UI or Node/Render route, and all fulfilment returns HTTP 501 until real consent/access/correction/erasure executors are connected.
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


## 2026-11-27 Core ATS/CRM increment — Placement read-side

- [x] Add a tenant-scoped GET /api/workspace?view=placements read contract to Node compatibility and Cloudflare Worker workspace handlers.
- [x] Add bounded full-text search, status/replacement-case filters, candidate/client/requirement/recruiter/vendor filters, date range and deterministic pagination.
- [x] Add a service-role-only placement registry RPC with pinned search path, tenant row locks, exact workspace snapshot reconciliation and exact child checklist/history reconciliation.
- [x] Reconstruct offer checklist, offer checklist events, replacement guarantee state and replacement case events from tenant-matched relational tables.
- [x] Add Worker authorization, plan entitlement, fail-closed persistence handling, compatibility fallback and focused regression tests.
- [ ] Apply the placement read migration only in a disposable staging database; run PostgreSQL parser/runtime, query-plan, rollback, concurrency and two-tenant isolation tests.
- [ ] Switch the Placements UI to the paginated read endpoint after staging confirms exact projection reconciliation.


### Vendor payout Worker parity increment (draft)

- Implemented applyVendorPayoutLifecycle with owner-only commission changes, owner approval/payment capture, partial-payment derivation, duplicate transaction protection and immutable payout history.
- Added Worker and Node compatibility integration through the existing PUT /api/workspace route; no new Render-dependent route or platform route registration was added.
- Added tenant-bound atomic persistence for payout, event and payment rows through the 19-argument placement workflow RPC overload.
- Added migration preflight/postflight and regression tests. Uploaded vendor invoice document links intentionally fail closed until document-lock persistence is integrated.
- Remaining: vendor payout UI/editor, document-lock migration, full Node test runner, PostgreSQL runtime/replay, staging two-tenant E2E and production release gates.

### Cloudflare finance register read parity — draft

- [x] Add Worker-native and Node-compatibility GET /api/workspace?view=invoices and view=collections reads with module permission, plan entitlement, bounded search/filters, stable pagination and safe errors.
- [x] Add tenant-bound Supabase RPC access and a GIN-backed search path over the current workspace JSONB compatibility source; reject missing/duplicate record IDs and duplicate invoice numbers before paging.
- [ ] Reconcile and integrate the normalized finance dependency chain (#82 → #85 → #87 → #88 → #90 → #91 → #92 → #96 → #98) before normalized invoice/payment reads or writes are enabled.
- [ ] Switch invoice and collections UI registers to server-side pagination after disposable PostgreSQL and two-tenant staging validation. This read-side increment does not implement invoice/payment writes or change the current workspace write contract.


### Finance register browser cutover — draft

- [x] Add a bounded same-origin browser API client and regression tests for invoice/collections page requests, response metadata, duplicate IDs and safe 503 behavior.
- [x] Wire the Invoices and Collections table to server pages, loading/retry/empty states and page-aware controls behind `VITE_FINANCE_REGISTRY_SERVER_PAGINATION` (disabled by default).
- [ ] Enable the flag only after disposable PostgreSQL migration replay, read RPC postflight, signed-in Worker route tests and two-tenant staging verification. Invoice/collection forms and summaries continue to use the complete authorized workspace snapshot until normalized finance writes are reconciled.


## Agreement Registry Worker read API (2026-11-28)

- [x] Add `GET /api/workspace?view=agreements` to the existing Node compatibility route and Cloudflare Worker workspace route.
- [x] Enforce Agreements module permission and plan entitlement before persistence access.
- [x] Add tenant-bound Supabase RPC, GIN search index, tenant-prefixed status/type/client/date indexes and stable pagination.
- [x] Fail closed until the full workspace Agreement ID set, relational rows and current immutable versions reconcile; otherwise use the complete validated compatibility register.
- [x] Add query, Worker authorization, tenant RPC adapter, Node/Worker wiring and migration contract tests.
- [ ] Apply/replay the migration in disposable staging and run PostgreSQL query-plan, two-tenant isolation and rollback tests.
- [ ] Connect the Agreements UI and CSV/PDF exports to the paginated read contract; keep the UI on the existing snapshot until staging passes.


## Agreement register UI and export — 2026-11-28

- [x] Add gated Agreements UI server pagination using the existing tenant-scoped `GET /api/workspace?view=agreements` route; search, status and type filters reset to page one, use server totals, and expose loading/error/retry/empty states.
- [x] Add an authorized server-side CSV export on the same route using `view=agreements&export=csv`. Export is capped at 5,000 rows, rejects partial/truncated output, audits successful exports, and uses a fixed commercial-field allowlist with spreadsheet-formula neutralization.
- [x] Add a transaction-consistent service-role export RPC that holds tenant/workspace read locks while paging the existing agreement read RPC; it returns an explicit over-limit marker instead of partial rows.
- [ ] Keep `VITE_AGREEMENT_REGISTRY_SERVER_PAGINATION` off by default until the export/read migrations are replayed in disposable staging and signed-in Worker two-tenant tests pass.
- [ ] Execute the full Node test suite, PostgreSQL migration replay/rollback and browser export download test in disposable staging before enabling the flag.


## 2026-11-28 Core ATS/CRM increment — Submission/Pipeline read-side

- [x] Add GET /api/workspace?view=submissions to Node compatibility and Cloudflare Worker using Candidates permission and plan entitlement; no new route path or Render-dependent endpoint.
- [x] Add tenant-bound submission registry RPC with bounded search, stage/source/candidate/requirement/client/recruiter/vendor/date filters and stable pagination.
- [x] Reconcile candidate, requirement, submission and append-only pipeline-event identity sets before serving relational rows; use only the complete validated workspace fallback when projection coverage is incomplete.
- [x] Add Node/Worker adapters, fail-closed errors, focused query/route/adapter/migration tests and read-only postflight.
- [ ] Run focused Node tests, full test/build/lint, disposable PostgreSQL replay/rollback/query plans and signed-in two-tenant Worker E2E.
- [ ] Connect the Candidates pipeline UI to the paginated endpoint after staging proves relational projection and consent/ownership invariants.


## 2026-11-28 Submission/Pipeline UI integration — draft

- [x] Add a same-origin browser client for `GET /api/workspace?view=submissions`; it sends bounded filters and pagination only, never a tenant selector.
- [x] Add a gated Submission Pipeline register with search, stage/source/recruiter/vendor/date filters, server totals, stable 25-row pages, history display, loading/retry/empty states and no workspace-snapshot fallback after API errors.
- [x] Keep the feature flag `VITE_SUBMISSION_REGISTRY_SERVER_PAGINATION` disabled by default; the new tab is unavailable until disposable PostgreSQL replay and signed-in two-tenant Worker E2E pass.
- [ ] Execute `node --test src/submissionRegistryApi.test.js`, full `npm test`, `npm run build` and `npm run lint` in the repository runtime.
- [ ] Verify candidate/requirement/submission/pipeline-event projection and consent/ownership invariants in disposable staging before enabling the UI flag.

## 2026-11-28 Candidate duplicate-review hardening

- [x] Align candidate duplicate UX with server rules: duplicate normalized email is blocked; shared normalized phone can be saved only after confirmation and flags every matching profile for review.
- [x] Exclude ambiguous duplicate phone values from the normalized phone projection while preserving the original profile contact value for authorized review.
- [ ] Complete and verify the separate server-mediated consent evidence/withdrawal workflow before enabling consent edits or submission creation for newly captured consent.
- [ ] Run focused Node tests, full test/build/lint and signed-in two-tenant staging verification.


## 2026-11-28 DPDP privacy request Worker increment

- [x] Remove the Node-only crypto dependency from the privacy domain helper; request and event IDs now use WebCrypto `randomUUID`, available in Workers and the supported Node runtime.
- [x] Add Worker-only `GET/POST /api/privacy/requests` and `GET/PATCH /api/privacy/requests/:id`, with durable-session authentication, server-derived tenant, Candidate read/intake role gates, owner-only transitions, summary redaction and bounded pagination.
- [x] Add tenant-scoped `privacy_requests` and append-only `privacy_request_events` tables with RLS, revoked direct table privileges, service-role-only RPCs, tenant locks, optimistic timestamp/event-count checks, immutable SHA-256 request fingerprints and tenant-scoped idempotency keys.
- [x] Ensure disabled privacy routes return a Worker 501 and never proxy to Render; route configuration remains disabled by default.
- [ ] Run focused Node tests, full `npm test`, build/lint, disposable PostgreSQL replay/rollback and signed-in two-tenant Worker E2E.
- [ ] Implement atomic consent-withdrawal executor that updates candidate consent evidence and linked CV retention state; keep privacy fulfilment blocked until access, correction and erasure executors are also proven.
