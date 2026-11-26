# RecruitOS Implementation Roadmap

Source: `RecruitOS-PRD-v1.0.txt`. Work order resolves the PRD's AI-phase ambiguity by prioritizing the explicit MVP and foundation before advanced intelligence. The PRD's “AI Phase 1” starter tools are staged after the core CRUD and privacy foundations; AI work remains review-first.

## Phase 0 — Product and architecture foundation

- [x] Save PRD and prepare database, UI/UX and delivery blueprints.
- [ ] Finalize agency tenancy, data model and migration plan. The local release now has shared server-side agency defaults with owner-only edits and role-filtered reads, plus a versioned owner-only JSON export/import with payload validation, safe rollback, preserved user accounts/sessions and a required pre-restore safety download; a signed-in restore drill and production migration remain.
- [ ] Replace local JSON persistence with a production relational database and private file storage. Local uploads now live in an AES-256-GCM encrypted API-only file store, with lazy migration from legacy inline JSON files; production database, cloud object storage and external key management remain.
- [ ] Add tenant isolation, persistent secure sessions and audit events. Sessions persist across restarts using SHA-256 token digests, expire after eight hours, are revoked on user deactivation/removal, and use `Secure` cookies in production. Append-only audit events now cover workspace record changes, linked document create/update/delete and user/role administration, with owner-only audit history in Settings; tenant scoping remains.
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
- [ ] Resume file lifecycle, detailed work/education history and consent withdrawal/retention controls. Work/education entries, consent status/date, dated consent withdrawal, audit activity and due-retention review count are captured; candidate rows support ID-linked CV create/upload/view/edit/delete, consent withdrawal automatically flags linked CVs for review, and owners can mark/reopen review with field-name-only audit events. The tenant Worker document API now requires new CV uploads/edits to resolve one candidate by record ID, prevents CV reassignment and ambiguous name-only relinking, and restricts retention metadata changes to the explicit server-stamped review action for owners and members. Deletion requires a valid retention date and a completed review with an active owner actor, server timestamp and matching append-only review audit event. Managed private file storage, relational candidate-document rows/RLS, signed-in retention/deletion verification and the DPDP retention policy remain.
- [x] Candidate consent status/date, potential duplicate warning and profile activity history.
- [ ] Candidate-to-requirement submissions with per-role stage updates, history and linked candidate lists. Server validation now requires dated captured consent, a uniquely linked open requirement/client, workspace-local recruiter/vendor attribution and a unique candidate/requirement pair; stage changes follow the PRD pipeline, server-stamp append-only history and server-generated submission IDs, preserve terminal/deleted records, derive requirement status and require a Joined placement before the Placed/Joined stage; a partial unique index protects server-created candidate/requirement pairs. Worker cloud writes use an atomic tenant RPC to compare-and-swap the workspace, persist changed submission projections and append pipeline/audit events. The normalized tables/RPC migration is committed but not applied; candidate/requirement foreign keys, read-side cutover, signed-in E2E and full test/build/lint verification remain. Secure consent evidence is a prerequisite from the separate consent lifecycle/ledger PR chain (#65/#67).
- [ ] Interviews, feedback, reminders and rescheduling. Scheduling, outcome capture, due follow-up queue, candidate/requirement/client ID validation, named interview rounds, IANA time-zone and meeting-link capture, allowed status transitions, server-owned actor/time history, terminal record protection, and local/tenant Worker API enforcement are implemented. New/rescheduled interviews now require dated Captured candidate consent and one active submission against an open requirement; consent withdrawal/unavailability automatically cancels active interviews with a server-attributed audit reason. Candidate and normalized-interviewer double-booking is rejected using UTC intervals derived from IANA local date/time and a 15–480 minute duration (default 60); ambiguous/nonexistent DST times are rejected. External reminder delivery and signed-in end-to-end verification remain. PR #71 commits tenant-scoped relational `interviews` and append-only `interview_events`, RLS, revoked direct grants, GiST exclusion constraints for candidate/interviewer UTC overlap, and a service-role-only atomic RPC. Worker and cloud-enabled Node interview writes fail closed if that RPC is unavailable; candidate pipeline + interview changes use the same transaction. The migration is committed but not applied; workspace JSON remains the compatibility read model until candidate/requirement/client parents are normalized.
- [ ] Offers, placements and replacement guarantees. Offer stages, candidate/client/recruiter/vendor IDs, compensation/fee, guarantee period and due alerts are implemented; accepted/joined placements update candidate and submission stages when the user can edit Candidates. Placement records capture offer-document checklists and replacement case status/notes. Both the local and tenant Worker workspace APIs now derive guarantee end dates from joining date and agreed days, accepts claims only for a joined placement with an active guarantee and unambiguous same-workspace candidate/client/requirement links, enforces Reported → Under review → Replacement in progress → Resolved/Declined transitions, freezes placement identity/guarantee terms and original claim reason/resolution after reporting, restricts case closure to the owner with mandatory resolution notes, stamps actor/timestamps server-side, preserves append-only case history, and prevents deletion of placements with case history. The UI exposes only allowed next statuses and displays case history. The current workspace stores keep case events nested within placement records; relational `replacement_guarantees` and `replacement_guarantee_events` tables, RLS and transactional concurrency controls remain. Offer documents now use server-generated checklist IDs, required/optional flags, authenticated completion actor/time, append-only per-document events, immutable definitions after offer extension, and a server-side required-document gate before Offer Accepted → Joined in both local API and Worker workspace writes. Relational placement/document tables, transactional concurrency controls and end-to-end signed-in verification remain.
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

- [ ] Recruiter targets, assignments, incentives and productivity reporting. Monthly placement targets, requirement/candidate/placement recruiter links, assigned-candidate and submission counts, period-based joined/fee/incentive summaries and paid-vs-estimated reporting are implemented. Recruiter incentives now require a joined placement owned by the selected recruiter, positive two-decimal amounts within the per-placement cap, immutable commercial terms, and the Draft → Pending Approval → Approved → Paid lifecycle; actor, timestamps, payment time and append-only history are server-generated. A tenant-scoped `recruiter_incentives` ledger and `recruiter_incentive_events` table are proposed by migration `20261126170000_recruitos_recruiter_incentive_ledger.sql`; Node and Worker writes compose this projection with the existing placement transaction. The migration is unapplied, recruiter profiles remain workspace references, and relational reads/reconciliation plus full productivity measures remain.
- [ ] Vendor profiles, agreements, submissions, placements, commission, invoices and payouts. Vendor-linked candidate sourcing, agreements, placement attribution, payout drafts/approval/payment tracking, and vendor invoice uploads with reference/amount are implemented. Payouts link to invoice document IDs, enforce the remaining bill balance, and show paid/balance amounts; tax treatment and full accounting reconciliation remain.
- Acceptance: recruiter/vendor attribution flows through to placement and revenue reports.

## Phase 4 — AI and workflow assistance

- [ ] Resume parsing, JD generation, candidate matching and email drafting. A local-only Ollama module now offers pasted-text CV parsing, JD/email drafts and anonymized candidate matching; generation is editable, saved JDs include model/time provenance and AI task/model use is audited without storing prompt contents. Running a local model, extracting text from uploaded CV files and signed-in workflow verification remain.
- [ ] Later: interview summary, agreement/invoice extraction, business assistant, forecasts and collection risk.
- Acceptance: every result is traceable, editable and user-approved before consequential actions. No paid API or external provider is enabled without explicit approval.

## Phase 5 — Reliability, compliance and release

- [ ] Private document storage, encryption in transit/at rest, backup/restore drill and operational error logging. Local uploads now use AES-256-GCM encrypted private files, and owner-only export includes portable document contents; restore validates data and downloads a safety copy first. Signed-in restore drill, cloud key management, HTTPS termination, production logging and backup automation remain.
- [ ] DPDP consent/retention workflows and GST invoice validation.
- [ ] Search/indexing, pagination, responsive/accessibility review and release checklist. Shared registers, client/lead, requirement, candidate, interview and document lists now page 25 records at a time; search/indexing and accessibility/release review remain.
- Acceptance: restore a backup; export an agency dataset; verify expired/disabled users and role changes take effect; document retention and consent actions are auditable.

## Phase 6 — SaaS plans, billing and usage entitlements (planned)

**Progress note:** Initial draft plan catalogue and pure entitlement helpers were added in `server/billingPlans.js` with unit tests in `server/billingPlans.test.js`. This is an isolated foundation only; persistence, API integration, enforcement, and local test execution remain outstanding.

- [ ] Validate proposed Free/Starter/Growth/Professional/Enterprise pricing, included seats/jobs/storage/AI credits and feature packaging with customer interviews and cost modelling.
- [ ] Build editable plan catalogue and versioning; Super Admin can create, edit, deactivate, publish/private and configure signup eligibility.
- [ ] Implement tenant subscriptions, trial lifecycle (proposed 14 days; no card; no automatic charge), renewal/cancellation, payment-failure grace period and downgrade-to-Free behaviour.
- [ ] Implement entitlement service with plan-version defaults plus tenant overrides; avoid hard-coded limits in individual modules.
- [ ] Meter seats, active requirements/jobs, private storage and AI credits; show usage, limits, reset dates and upgrade paths.
- [ ] Implement append-only AI credit ledger, monthly grants, purchased top-ups, deductions, refunds, idempotency, bulk usage estimate/confirmation and audit history.
- [ ] Add Super Admin plan/tenant override controls and subscription/usage/credit history views.
- [ ] Integrate a payment gateway only after provider, fees, recurring billing, GST/tax invoice and refund policy are explicitly approved.
- [ ] Test trial expiry, upgrade/downgrade, limit overage, payment failures, refunds, cancellation, data preservation and webhook replay.
- Acceptance: plan limits are centrally managed; no downgrade/overage deletes customer data; credits cannot double-charge; all billing actions are auditable.

**Commercial source of truth:** `docs/RecruitOS-SaaS-Pricing-and-Billing-Specification.md`. Proposed prices and credit consumption are not final or implemented.

## Out of scope until separately approved

Paid services or subscriptions, external account changes, WhatsApp/email/calendar/payment/e-sign integrations, payroll, mobile apps, automatic messages, and production deployment. Pricing and SaaS commercial assumptions require customer validation rather than code implementation.

## Working rule

Continue through the roadmap without asking for another “next” prompt. Stop only for a decision that cannot safely be inferred, a needed credential/permission, an external/paid action, or a genuine blocker. Consolidate related edits and run existing build/lint checks at useful milestones to conserve usage.


## 2026-11-26 implementation increment — relational offer, placement and replacement guarantee lifecycle

- [x] Add tenant-scoped placements, placement_offer_documents, placement_offer_document_events, replacement_guarantees, and replacement_guarantee_events schema with composite tenant keys, RLS, revoked direct grants, immutable event triggers, offer completion guards, joined-placement locks and replacement-case transition guards.
- [x] Add service-role-only recruitos_record_placement_workflow RPC. It composes the existing candidate-pipeline/interview RPCs inside the same database transaction when those workflows change; placement-only writes use the same tenant lock and workspace compare-and-swap before relational projections and audit-store append.
- [x] Integrate the RPC into both Worker and Node cloud workspace write paths. Placement changes fail closed with PLACEMENT_PERSISTENCE_UNAVAILABLE; they never fall back to a non-atomic cloud workspace write.
- [x] Project server-validated placement snapshots, offer checklist rows, offer completion events, guarantee terms and replacement claim events. Validate candidate/client/requirement/recruiter/vendor IDs against the current tenant workspace before projection; preserve original actor/time provenance for legacy events and skip only unverifiable legacy history.
- [x] Add helper, Worker adapter, Worker route, migration-contract and cross-runtime integration regression tests.
- [ ] Apply the migration only in an isolated non-production Supabase environment, then verify RPC privileges, RLS, transaction rollback, idempotent event replay, unique conflicts and concurrent workspace writes. No database migration was applied in this increment.
- [ ] Backfill unchanged legacy placements and checklist/guarantee history in a bounded, audited migration job after stable candidate/client/requirement parent tables are available.
- [ ] Normalize candidate, client, requirement, recruiter and vendor parent tables; current relational placement references retain workspace record IDs as text until those parent tables exist.
- Acceptance: an offer extension, checklist completion, joining confirmation, replacement claim and any simultaneous pipeline/interview change either commit together with their relational projections and audit events, or leave the prior workspace snapshot unchanged.

## Vendor payout and partial-payment ledger — implementation increment

Implemented on the core vendor workspace branch:

- New vendor payouts require an active vendor, a Joined placement whose `vendorId` matches the vendor record, a positive commission rate, a positive two-decimal amount within the placement commission cap, a due date, and either a vendor-owned invoice document or a manual invoice reference.
- The commission rate is snapshotted when the payout is created; later vendor-profile edits do not silently change an existing payout's commercial cap.
- Server-owned lifecycle: Draft → Pending Approval → Approved → Partially Paid → Paid. Requesting approval is available to permitted Vendors editors; approval, cancellation and payment capture are agency-owner-only. Cancellation is allowed only before payment and while Draft/Pending Approval.
- Payments are append-only entries with amount, date, method, transaction reference, actor and server timestamp. Duplicate transaction references are rejected case-insensitively per tenant. Paid/Partially Paid are derived from the cumulative payment ledger; direct client status changes cannot settle a payout.
- Node and Worker workspace APIs use the same lifecycle helper and extend the existing atomic placement workflow RPC. The migration adds tenant-scoped `vendor_payouts`, `vendor_payout_payments` and `vendor_payout_events` tables, RLS, append-only triggers, placement linkage protection and commission-cap checks.
- Vendor UI now exposes payment/balance totals, owner-only payment capture and payment history. No bank transfer is initiated by RecruitOS; this is a payment-evidence ledger only.

Release blockers still open: migration has not been applied or runtime-tested; the workspace JSON remains the read model; legacy payout backfill/read-side cutover, staging PostgreSQL concurrency/rollback tests, tax invoice/TDS reconciliation, payment reversal/refunds, bank-statement reconciliation and signed-in browser E2E remain pending. GST/TDS rates are intentionally not inferred or calculated in this increment.


### Vendor payout invoice evidence lock — implementation increment

- [x] Freeze vendor invoice evidence, vendor attribution, gross amount and private-file identity once any payout references the document; lock survives cancellation.
- [x] Enforce bulk PUT, single-document POST and DELETE protections in Node and Cloudflare Worker document APIs; unchanged locked files remain in bulk writes without being re-uploaded.
- [x] Add an append-only tenant-scoped lock ledger and database triggers that serialize payout creation against document-store updates, reject mutation/deletion and enforce the aggregate active-payout cap against invoice gross.
- [x] Require private-file-backed invoice snapshots in new payout projections and safely backfill existing relational payout links only when evidence is unambiguous.
- [ ] Apply and verify the migration in disposable non-production staging; test payout/document write races, rollback, restore and cross-tenant isolation.
- [ ] Reconcile legacy payout invoices that are missing, duplicated, inline-only, wrong-vendor or below the recorded payout gross amount before migration.
