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

- [ ] Resume parsing, JD generation, candidate matching and email drafting. Cloudflare Worker-native Gemini generation and authenticated model discovery are implemented behind explicit flags; generation requires durable plan-versioned entitlement, reservation/settlement and external-AI consent/audit. The AI screen identifies Gemini Worker versus explicit Node/Ollama rollback and currently enables only JD drafts in Worker mode because candidate-linked subject references are not yet supplied by the screen. Worker-native bounded UTF-8 TXT extraction is now implemented behind a separate default-off route flag (200 KB decoded file / 280 KB request); extraction is local, stores no file and makes no Gemini call. PDF/DOCX remain available only through the explicit Node rollback extractor and stay disabled in Worker mode. Candidate consent grant/withdrawal UI, candidate-linked subject references, Gemini secret verification, PostgreSQL concurrency/rollback and authenticated Worker-to-Supabase E2E remain.
- [ ] Later: interview summary, agreement/invoice extraction, business assistant, forecasts and collection risk.
- Acceptance: every result is traceable, editable and user-approved before consequential actions. No paid API or external provider is enabled without explicit approval.

## Phase 5 — Reliability, compliance and release

- [ ] Private document storage, encryption in transit/at rest, backup/restore drill and operational error logging. Local uploads now use AES-256-GCM encrypted private files. Worker backup exports use tenant-bound `recruitos-backup-v2` HMAC-SHA-256 envelopes; restore verifies tenant binding/signature before reading or staging any data, validates the payload, stages private files and rolls back workspace stores on failure. AI credit export uses one tenant-advisory-lock snapshot RPC with an exact bounded count; restore uses one advisory-locked atomic import RPC with duplicate-key and immutable-history checks. A fixed-path trigger rejects ledger UPDATE/DELETE, and service-role privileges are SELECT/INSERT only with a read-only postflight. The import, append-only and snapshot-export migrations are source-only and unapplied; full multi-store restore remains compensating rather than one global transaction. The enabled Worker backup handler now returns `503 BACKUP_AUTH_STORE_UNAVAILABLE` when the tenant users store is absent instead of falling through to the legacy API. Restore now waits for all private-file staging attempts before compensation, tracks attempted workspace writes, reports `BACKUP_RESTORE_ROLLED_BACK` versus `BACKUP_RESTORE_ROLLBACK_INCOMPLETE`, treats a lost append-only AI-ledger import response as an uncertain commit rather than a full rollback, and exposes failed superseded-file cleanup as `cleanupPending`; focused regression cases are added. Private-file staging now uses a declared UUID validator for returned object keys; malformed/missing keys are treated as unresolved and fail closed, with valid-key and invalid-key route regression coverage plus an isolated V8 route harness. Full Node-suite execution and the signed-in disposable-tenant restore/rollback drill remain pending. Signed-in disposable-tenant restore/rollback drill, cloud key management, HTTPS termination, production logging and backup automation remain.
- [ ] DPDP consent/retention workflows and GST invoice validation. Candidate CV dates now use one canonical `YYYY-MM-DD` parser in the browser, local Node API and Cloudflare Worker; consent withdrawal flags up to 100 linked CVs through one all-or-nothing document batch, and deletion audit events retain only field names rather than candidate/date values. Leap days, impossible dates and four-digit years below 0100 have regression coverage.
- [ ] Search/indexing, pagination, responsive/accessibility review and release checklist. Shared registers, client/lead, requirement, candidate, interview and document lists now page 25 records at a time; search/indexing and accessibility/release review remain.
- Acceptance: restore a backup; export an agency dataset; verify expired/disabled users and role changes take effect; document retention and consent actions are auditable.

## Phase 6 — SaaS plans, billing and usage entitlements (planned)

**Progress note:** PR #157 adds Worker-native Gemini generation with durable plan-versioned AI credit snapshots, reservation/settlement/release and owner-only refund RPCs. Child PR #160 adds tenant-locked subscription lifecycle RPCs, immutable Cashfree sandbox order intents and signed webhook reconciliation. Coordinated child PR #164 registers subscription GET/POST, Cashfree webhook, owner-only AI refund and durable billing-read handlers in the Worker entrypoint. `GET /api/billing/entitlements` and `GET /api/billing/ai-ledger` now use the owner-authenticated, tenant-locked `recruitos_billing_read` RPC; entitlement reads reconcile expiry and fail closed when no published or active subscription period exists, while the AI ledger can be inspected without provisioning a plan; purchased/admin/unmetered spendable balances remain explicitly null until FIFO/expiry reconciliation is implemented; the legacy seats/jobs/storage, access, limitStatus and catalogue projection is not yet complete. All `/api/ai/*` and `/api/billing/*` paths without an enabled native handler return 503/501 and never fall through to Render. Subscription lifecycle does not require payment credentials; Cashfree webhook dispatch requires explicit sandbox mode and resolves tenant only from the signed durable order intent. Route flags remain off; all migrations are draft/unapplied; Cashfree credentials and Gemini secret presence remain unverified. Purchased/admin credit FIFO/expiry and adjustment, SaaS payment refunds, provider refunds, recurring provider cancellation, full metering, disposable PostgreSQL concurrency/rollback and combined Worker runtime validation remain outstanding.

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



## 2026-11-27 platform foundation follow-up — mixed private-file restore compensation

- [x] Add a two-file restore regression where one Storage upload returns an untrusted non-UUID key while a sibling upload returns a valid UUID. The all-settled staging barrier must finish both attempts, clean the known valid object, never delete by the untrusted key, perform no workspace writes, and return incomplete recovery.
- [x] Extend the disposable-tenant runbook with the mixed known/unknown object outcome and transport-failure reconciliation procedure.
- [x] Refresh the launch checklist from read-only Supabase inventory: ten migrations are applied, eight public tables have RLS enabled, the Security Advisor reports eight rls_enabled_no_policy findings, and the connected account has no Supabase development branches or separate disposable RecruitOS project.
- [ ] Keep the backup route disabled until the full signed-in two-tenant restore/rollback drill passes in an isolated project. The only connected RecruitOS Supabase project is not a disposable target.
- [ ] Execute the complete Node test suite, PostgreSQL migration/RLS tests, real Storage compensation drill, and Cloudflare runtime tests; none were run in this increment.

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
- [x] Fail closed across enabled Worker route groups: missing request-tenant user stores return 503 in team/settings/workspace/documents; any enabled routeConfig without a native handler returns 501 before the Render proxy. Every `/api/ai/*` and `/api/billing/*` path without an enabled native handler returns 503 and never falls through to Render. Subscription, Cashfree webhook, owner AI refund and entitlement/AI-ledger GET routes are registered in the AI Billing child chain; flags remain off pending staging.
- [ ] Keep the Render fallback as a temporary rollback path until all route families, isolated staging E2E, signed backup/restore, tenant isolation and rollback are proven; then remove the hard-coded Render origin and verify zero Render traffic.


### Worker-native AI generation and entitlement binding — 27 Nov 2026

- [x] Port the Gemini generation handler/provider into Worker-native modules and register POST /api/ai/generate through the Platform Foundation route registry.
- [x] Bind generation to a durable plan-versioned tenant/actor/month entitlement snapshot; the reservation RPC receives only the immutable snapshot ID, not client-supplied credit limits.
- [x] Add tenant-scoped external-AI consent authorization and metadata-only audit RPC. Candidate-related generation remains denied until the DPDP consent workflow records explicit external_ai_processing consent.
- [x] Add a tenant-locked, idempotent full-refund RPC for committed AI generation usage; an owner-approved Worker refund route remains pending.
- [x] Port PR #118 and PR #132 reservation/ledger migrations into the Platform Foundation child branch without importing their conflicting Node API changes.
- [x] Fail closed on legacy JSON-backed Worker billing reads while the durable billing repository is incomplete.
- [ ] Apply the ordered migrations and execute PostgreSQL concurrency/rollback tests in disposable staging. No such database branch is currently configured.
- [x] Draft purchased/admin credit FIFO/expiry and owner adjustment RPCs plus a Worker-compatible admin handler in the AI/Billing child chain; migration is unapplied and route registration/runtime verification remain.
- [ ] Complete SaaS subscription payment refunds, Cashfree provider refunds, recurring auto-renewal/cancellation, full usage metering and disposable PostgreSQL concurrency/rollback verification.
- [ ] Verify Cloudflare Worker runtime and route parity before enabling the AI generation feature flag. RecruitOS-owned GEMINI_API_KEY presence remains unverified; no provider call was made.


### Purchased/admin AI credit FIFO and owner adjustments — 28 Nov 2026

- [x] Add tenant-scoped append-only reservation-to-grant allocations for purchased/admin credits.
- [x] Extend the atomic reservation RPC to consume included credits first, then purchased lots, then admin lots; require explicit lot expiry and use earliest-expiry-first with stable FIFO tie-breaks.
- [x] Expire reservations when either the processing TTL or the underlying credit lot expires.
- [x] Add owner-approved, idempotent admin grant/revoke RPCs. Revocation is limited to the unspent balance of one grant lot and requires a reason and explicit expiry for new grants.
- [x] Add Worker-compatible `POST /api/billing/ai-credits/admin-adjustment` handler and tenant-bound repository adapter; route registration remains with Platform Foundation. Legacy arbitrary-delta `POST /api/billing/ai-ledger` remains 409 until UI migration.
- [x] Expose purchased/admin net balances through the same per-lot availability helper used by the reservation RPC, including expiry, revocation, refund and active-reservation accounting.
- [ ] Execute the new migration and Node tests in disposable non-production PostgreSQL/Worker staging. No disposable Supabase branch is currently configured; shared project remains untouched.
- [ ] Add a verified Cashfree top-up order flow before purchased-credit grants can be created; subscription checkout does not create AI top-ups.


### AI/Billing dependency ancestry check — 28 Nov 2026

The current Worker-native chain is stacked as PR #115 → PR #139 → PR #157 → PR #160 → PR #164 → PR #167 → PR #169. GitHub commit comparisons show the current child chain contains the exact current heads of #115, #139, #160, #164 and #167 (zero commits behind each parent branch). PR #169 is a direct child of PR #167 and remains Draft; the full branch is ahead of main because its parent dependency chain is not merged. Do not merge this stacked child directly to main.

The older sibling branches are not safe to merge wholesale:
- PR #118 diverges with 14 commits not in the current chain.
- PR #132 diverges with 86 commits not in the current chain.
- PR #136 diverges with 112 commits not in the current chain; Gemini code was selectively ported through PR #157.
- PR #110 (subscription-payment refunds) and PR #113 (invoice/payment registry) remain separate, with 29 and 32 unique commits respectively.
- DPDP PRs #66/#68/#71/#74 remain separate, with 3/29/45/48 unique commits respectively. AI external-processing consent remains fail-closed until its grant/withdrawal/audit lifecycle is integrated.

Coordination comments were posted on #118, #132, #136, #110, #113, #71 and Platform Foundation PR #164. Do not blind-merge these diverged branches; compare changed paths and port only reviewed compatible work.


## Cloudflare Worker integration update — 2026-11-28

- [x] Register the PR #169 owner-approved AI credit grant/revoke handler behind the separate default-off `RECRUITOS_WORKER_AI_CREDIT_ADJUSTMENT_ROUTES_ENABLED` flag; keep tenant identity bound to the request-scoped Worker repository.
- [x] Keep the legacy arbitrary-delta `POST /api/billing/ai-ledger` explicitly closed; preserve `GET /api/billing/ai-ledger` on the billing-read handler.
- [x] Port exact-method-first and known-path fallback resolution into the AI/Billing Worker chain so unsupported methods do not reach the legacy API while a route family is enabled.
- [x] Add the global `RECRUITOS_DISABLE_LEGACY_API_FALLBACK` guard to this chain after native dispatch and before upstream proxying.
- [ ] Execute the new Worker-to-mocked-Supabase integration tests with the repository Node test runner, then run the full test/build/lint suite.
- [ ] Compile and execute the PR #169 FIFO/admin-adjustment migration only in disposable PostgreSQL staging; verify grant/revoke idempotency, FIFO expiry and rollback.
- [ ] Deploy the full application Worker to an isolated RecruitOS Cloudflare preview with synthetic bindings only and obtain real runtime smoke evidence before production cutover.
- [ ] Keep production flags off and preserve the Render rollback origin until every required API route and staging gate passes.


## Cloudflare migration checkpoint — 2026-11-28 22:50 UTC

- [x] Register PR #169 owner-approved AI credit grant/revoke route in the AI/Billing Worker chain behind a separate default-off flag.
- [x] Port exact-method-first plus known-path fallback and the global legacy-fallback-disable guard into the AI/Billing dependency chain.
- [x] Deploy the full `worker.js` application entrypoint and its 39 local dependency modules to isolated RecruitOS Cloudflare preview `recruitos-app-migration-preview-20261128-r11b` with zero bindings and synthetic-only configuration.
- [x] Verify real Cloudflare Worker Fetch runtime: 16/16 route/method/auth cases passed; outbound fetch interception recorded zero calls.
- [x] Remove temporary Cron triggers and verify the schedule list is empty; delete the earlier temporary preview script after the replacement was verified.
- [ ] Run repository Node tests, full `npm test`, Vite build and oxlint.
- [ ] Compile and execute the PR #169 FIFO/admin-adjustment migration only in disposable PostgreSQL staging; test grant/revoke idempotency, same-key concurrency, expiry, FIFO allocation, refund restoration and rollback.
- [ ] Verify authenticated Supabase CRUD/RPC, document upload/download, backup/restore, two-tenant isolation and frontend compatibility against an isolated staging tenant.
- [ ] Only after all route families and staging gates pass, remove the production Render fallback and run production API smoke tests.


## AI credit UI compatibility blocker — 2026-11-28

- [x] Migrate `src/WorkspaceModules.jsx` owner credit-adjustment form to the explicit FIFO grant/revoke contract with future grant expiry, selected grant lot, explicit confirmation and matching idempotency header; retain the legacy form only when the Node API explicitly returns `runtime: node-api`.
- [ ] Keep `RECRUITOS_WORKER_AI_CREDIT_ADJUSTMENT_ROUTES_ENABLED` off until the UI contract migration is reviewed and staging passes. The Worker intentionally returns 409 for legacy arbitrary-delta POST; this is not yet compatible with the current UI.
- [ ] Implement Worker-native `GET /api/ai/models` and `POST /api/ai/extract-resume` under AI Billing ownership; Node's models route calls local Ollama and requires a Worker-compatible provider contract.


## AI credit adjustment UI compatibility — 2026-11-28

- [x] Add a Worker-only capability marker to GET /api/billing/ai-ledger; advertise fifo-grant-revoke-v1 only while the separate adjustment route flag is enabled.
- [x] Normalize durable ledger entry and bucket-balance field names to the existing frontend contract.
- [x] Migrate the owner UI to positive grant/revoke actions, future grant expiry, selected grant lot, explicit confirmation and a matching Idempotency-Key header.
- [x] Keep the legacy signed-delta form only for the Node rollback API; if a Worker is detected without the new contract, show a disabled state and never send a legacy balance-changing request.
- [ ] Execute the new UI contract and billing lifecycle tests with Node, then run the full test/build/lint suite.
- [ ] Keep the adjustment feature flag off until the UI child PR is integrated into the registered Worker route chain and isolated PostgreSQL/Worker staging passes.


## Worker-native resume TXT extraction — 2026-11-28

- [x] Add POST /api/ai/extract-resume as a separately gated Worker route using the authenticated AI Assistant session/role checks and tenant-bound Supabase configuration.
- [x] Decode only canonical base64 UTF-8 .txt files locally in the Worker; reject PDF/DOCX, invalid UTF-8, control characters, path-like filenames and empty content.
- [x] Enforce a 200 KB decoded-text limit and 280 KB streaming JSON-body limit before processing; do not persist the uploaded file, call Gemini or reserve credits during extraction.
- [x] Advertise the extraction capability from authenticated Gemini model discovery only when the separate RECRUITOS_WORKER_AI_RESUME_EXTRACTION_ROUTES_ENABLED flag is on; keep the route flag off by default.
- [x] Update the AI Assistant to enable Worker uploads only when the capability is advertised, accept TXT only in Worker mode, and preserve PDF/DOCX/TXT extraction in the explicit Node rollback mode.
- [ ] Execute the new extraction, route-config and Worker dispatch tests with the repository Node runner; run the full test/build/lint suite.
- [ ] Verify the route in an isolated authenticated Cloudflare Worker + Supabase staging environment before enabling the flag.
- [ ] Keep CV/matching/email generation disabled in Worker mode until tenant-level and candidate-specific external-AI consent management and opaque subject references are wired into the screen.


## Worker-native Integrations & Data Migration foundation — 2026-11-28

- [x] Add tenant-scoped data migration job, append-only chunk and job-event tables/RPCs in a source-only SQL migration. The migration has not been applied to the shared database.
- [x] Add owner-only Worker routes for job create/list/status, ordered resumable source chunks, dry-run preview, explicit import commit, export artifact chunks and cancellation.
- [x] Add versioned signed RecruitOS JSON archives plus generic CSV and XLSX single-entity templates with source-header → RecruitOS-field mapping. XLSX reads the first worksheet and exports a single Records worksheet; macros, formulas, external links and embedded objects are not executed.
- [x] Add vendor-neutral Generic ATS, Generic HRMS and Generic CRM starter mappings plus blank CSV templates. These are field-name templates only; no vendor-specific connector is claimed.
- [x] Preserve stable record IDs and external IDs, relationship IDs and nested fields in JSON archives/record_json; generic imports reuse external IDs as stable local IDs so related rows can resolve. Validate relationships, skip duplicate IDs/natural keys and return row-level errors; never overwrite duplicates.
- [x] Keep import preview non-mutating. Commit is one RPC transaction across workspace, documents and audit stores with optimistic concurrency checks; retry after a successful commit is idempotent.
- [x] Exclude password/hash, session/token, API secret/credential, tenant/user/actor IDs, owner permissions, role, membership, settings, audit and AI-credit/payment data from portable archives. Import/export is owner-only and tenant-scoped.
- [x] Support optional document metadata and signed JSON attachment transfer only with explicit include-documents, include-attachments and sensitive-data confirmation. Source/preview/export job chunks are AES-256-GCM encrypted at rest; imported attachments are re-encrypted into destination tenant storage and source storage keys are never exported.
- [x] Read workspace/document/audit snapshots only through a tenant-parameterized RPC; job/chunk/event tables remain RLS + FORCE RLS and direct table access is revoked.
- [x] Add hourly retention RPC/Worker cron that purges expired encrypted source, preview and export chunks after seven days while retaining minimal job/audit metadata.
- [x] Sign RecruitOS JSON/CSV/XLSX provenance manifests and reject signed Preview-origin exports when imported by a production Worker.
- [x] Add Admin · Integrations & Data Migration panel under owner Settings, with generic adapter selector, mapping template loader, blank CSV template download, job history, resumable chunk upload, preview/error report and explicit commit confirmation.
- [ ] Execute the migration, repository and route Node tests with the repository runner; run full test/build/lint.
- [ ] Apply the migration only to a disposable Supabase branch, then test concurrent workspace edits, chunk replay, import commit, retention purge and rollback. Do not apply to the shared production project.
- [ ] Verify Cloudflare staging bindings (`SUPABASE_URL`, `SUPABASE_SECRET_KEY`, document encryption key and backup signing key) without exposing secret values; keep `RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED` off until authenticated staging passes.
- [ ] Add a paginated source/preview error report endpoint for very large imports.
- [ ] Add verified, vendor-specific ATS adapters only after authoritative field mappings and relationship semantics are supplied; until then, use generic templates only.
