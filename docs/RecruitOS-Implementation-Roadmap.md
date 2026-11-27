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
- [ ] P0-2: add tenant-scoped Requirements Registry relational reads with indexed search, filters, stable pagination, permission checks and safe errors.
- [ ] P0-3: reconcile candidate profile registry/read migrations with the existing submission/pipeline tables, preserving consent evidence, ownership and duplicate/conflict guards.


## Implementation update — 2026-11-27: Candidate Registry / ATS reconciliation

- **P0-1:** PR #116's SQL quoting correction remains in the Core ATS/CRM parent chain. The additive reconciliation branch is based on PR #128 and does not rewrite historical migrations.
- **P0-2:** Requirements Registry read API is present in parent PR #128. Candidate/requirement read paths now both have bounded search, server-side filters, stable pagination and legacy projection fallback.
- **P0-3 implementation in this child:** Candidate Registry persistence/read migrations from #100/#106 are included; candidate profile and submission/pipeline changes now use a single composite RPC. When client/agreement/requirement snapshots change, the requirement registry RPC runs first in the same transaction; candidate profile/pipeline then interview/placement/replacement/incentive persistence follows.
- Candidate-to-requirement/client foreign keys are tenant-composite and NOT VALID; legacy orphan rows remain visible to preflight and must be reconciled before constraint validation.
- Workspace requirement status changes are server-stamped and mirrored into the relational requirement row plus append-only requirement_events.
- Candidate consent fields remain read-only in profile editing; server validation prevents client-side consent assertions. Source/vendor attribution is locked after the first requirement submission.
- Recruiter/vendor candidate access fails closed until a recruiter/vendor record can be explicitly linked to an authenticated user. Current workspace recruiter/vendor records and the platform actor do not expose that mapping; this child does not alter the tenant-auth foundation.
- **Still pending:** disposable PostgreSQL migration replay/rollback, FK orphan backfill/validation, signed-in two-tenant E2E, recruiter/vendor identity mapping, server-mediated consent evidence and document-retention workflow, and relational candidate detail cutover.
