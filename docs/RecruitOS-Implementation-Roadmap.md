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
- [ ] Resume file lifecycle, detailed work/education history and consent withdrawal/retention controls. Work/education entries, consent status/date, dated consent withdrawal, audit activity and due-retention review count are captured; candidate rows support ID-linked CV create/upload/view/edit/delete, consent withdrawal automatically flags linked CVs for review, and owners can mark/reopen review with field-name-only audit events. Owner-confirmed CV deletion now requires a linked candidate, a due retention review date, and an active owner review, enforced by the API and recorded in audit history; managed private file storage remains.
- [x] Candidate consent status/date, potential duplicate warning and profile activity history.
- [x] Candidate-to-requirement submissions with per-role stage updates, history and linked candidate lists.
- [ ] Interviews, feedback, reminders and rescheduling. Scheduling, outcome capture, due follow-up queue, candidate/requirement linking, change history, reschedule action and candidate/submission stage updates are implemented; external reminder delivery remains outside the local-only app scope.
- [ ] Offers, placements and replacement guarantees. Offer stages, candidate/client/recruiter/vendor IDs, compensation/fee, guarantee period and due alerts are implemented; accepted/joined placements update candidate and submission stages when the user can edit Candidates. Placement records now capture an offer-document checklist and replacement case status/notes; replacement case tracking is integrated into joined placement records with guarantee dates, claim reasons, requested resolutions and resolution notes, protected by existing placement permissions; offer document completion workflow and end-to-end signed-in verification remain.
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

- [ ] Recruiter targets, assignments, incentives and productivity reporting. Monthly placement targets, requirement/candidate/placement recruiter links, assigned-candidate and submission counts, period-based joined/fee/incentive summaries, recruiter-linked incentive drafts/approvals/payments and paid-vs-estimated reporting are implemented; broader productivity measures remain.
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

**Progress note:** Initial draft plan catalogue and pure entitlement helpers were added in `server/billingPlans.js` with unit tests in `server/billingPlans.test.js`. This remains a provisional foundation; tenant-persisted plan catalogue/versioning, subscription lifecycle, centralized entitlement persistence, production activation, and full local test execution remain outstanding.

**AI usage validation progress:** Worker and database AI-usage month validation reject malformed calendar months. Local monthly usage helpers reject malformed month buckets, corrupted/fractional counters, counter overflow and malformed entitlement limits; only an explicit `null` plan limit is treated as unlimited. Regression tests cover these guards. This is validation hardening, not completion of durable reservation/refund/reconciliation, tenant-persisted plan enforcement or billing lifecycle verification. Full repository test/build/lint is intentionally deferred under the active CI hold; no GitHub Actions workflows were triggered for this increment.

**Workspace entitlement guard progress:** Seat and active-job checks now reject missing, malformed, fractional, negative and unsafe-integer limits instead of treating them as unlimited. Only an explicit `null` cap is unlimited; safe reductions remain possible when a workspace is already above a valid cap. Limit-status output marks malformed usage/caps as invalid. The Enterprise `includedAiCredits: null` unlimited entitlement is now preserved across the local ledger, legacy cloud API, Worker usage route, tenant RPC adapter and SQL usage function; malformed/missing values fail closed instead of being coerced to zero or unlimited. Regression tests cover both paths. Targeted Node 22 harnesses passed 51 entitlement-guard assertions and 8 AI-ledger unlimited-entitlement assertions; committed repository tests and the full project suite have not yet been executed. These guards remain subject to the existing explicit `billing.enforcementEnabled` switch; tenant-persisted entitlement lifecycle and end-to-end enforcement are not complete.

**AI generation reservation integration progress:** The Worker `POST /api/ai/usage` route now supports authenticated `reserve`, `settle` and owner-approved pre-success `release` actions. The browser reserves one credit before local Ollama inference and settles only after a non-empty draft is returned. A browser-reported local model failure never triggers an automatic credit release: the hold remains until a workspace owner enters a reason and approval reference and explicitly approves release. If settlement fails after generation, the draft remains available for review while the hold stays reserved; the UI offers an idempotent retry and blocks a new generation until resolved. The API receives only action/task/generation ID plus owner release metadata; prompts and CV content stay between the browser and local Ollama. The tenant-scoped repository validates RPC arguments and returned ledger rows, and reserve/settle rows are actor-bound. The Worker route remains behind its existing feature flag and fails closed while the migration is unapplied. The legacy Node cloud generation path remains fail-closed; its local JSON lifecycle is development-only.

**AI entitlement override correction:** `resolveEntitlements` now distinguishes an omitted `includedAiCredits` override from an explicit `null`. An explicit `null` therefore remains an unlimited-credit override on finite plans, while omitted values inherit the plan default and `0` remains a real zero-credit cap. A focused regression test covers all three cases. This fixes the pure plan-resolution layer only; persistence and end-to-end enforcement remain pending.

**AI credit reservation lifecycle progress:** The provider-independent ledger helper models reservation, idempotent settlement, pre-success release, human-approved post-settlement refund and stale-reservation reporting. The Worker browser-local Ollama flow is now wired to tenant-scoped reserve/settle/release RPC adapters; returned ledger rows are validated before use, and the UI supports retrying unresolved settlement/release actions. The SQL draft avoids legacy usage double-debits and checks linked event types plus refund approval attribution. The migration is not applied; PostgreSQL behavior/concurrency, cross-tenant staging and signed-in Preview remain pending. Purchased/admin buckets remain unspent pending a commercial spend-order decision. No stale reservation is automatically refunded. See `docs/ai-credit-reservation-lifecycle.md` for rollout gates.

- [ ] Validate proposed Free/Starter/Growth/Professional/Enterprise pricing, included seats/jobs/storage/AI credits and feature packaging with customer interviews and cost modelling.
- [ ] Build editable plan catalogue and versioning; Super Admin can create, edit, deactivate, publish/private and configure signup eligibility.
- [ ] Implement tenant subscriptions, trial lifecycle (proposed 14 days; no card; no automatic charge), renewal/cancellation, payment-failure grace period and downgrade-to-Free behaviour.
- [ ] Implement entitlement service with plan-version defaults plus tenant overrides; avoid hard-coded limits in individual modules.
- [ ] Meter seats, active requirements/jobs, private storage and AI credits; show usage, limits, reset dates and upgrade paths.
- [ ] Implement append-only AI credit ledger, monthly grants, purchased top-ups, deductions, refunds, idempotency, bulk usage estimate/confirmation and audit history. Included-credit reservation/settlement/release and owner-approved post-settlement refund are now represented by draft Supabase RPCs, authenticated Worker actions, tenant-bound adapter validation, owner-only UI approval and append-only audit metadata; purchased/admin spend order, PostgreSQL concurrency/idempotency tests, persistent plan snapshots and full staging validation remain.
- [ ] Add Super Admin plan/tenant override controls and subscription/usage/credit history views.
- [ ] Integrate a payment gateway only after provider, fees, recurring billing, GST/tax invoice and refund policy are explicitly approved.
- [ ] Test trial expiry, upgrade/downgrade, limit overage, payment failures, refunds, cancellation, data preservation and webhook replay.
- Acceptance: plan limits are centrally managed; no downgrade/overage deletes customer data; credits cannot double-charge; all billing actions are auditable.

**Commercial source of truth:** `docs/RecruitOS-SaaS-Pricing-and-Billing-Specification.md`. Proposed prices and credit consumption are not final or implemented.

## Out of scope until separately approved

Paid services or subscriptions, external account changes, WhatsApp/email/calendar/payment/e-sign integrations, payroll, mobile apps, automatic messages, and production deployment. Pricing and SaaS commercial assumptions require customer validation rather than code implementation.

## Working rule

Continue through the roadmap without asking for another “next” prompt. Stop only for a decision that cannot safely be inferred, a needed credential/permission, an external/paid action, or a genuine blocker. Consolidate related edits and run existing build/lint checks at useful milestones to conserve usage.


## Cloud AI credit reservation RPC slice (draft; not applied)

- Added a tenant-serialized Supabase migration for reserve, settle, pre-success release and approval-attributed post-settlement refund RPCs.
- The RPCs use the existing tenant-scoped append-only `ai_credit_ledger`, advisory transaction locks, row locks, and unique tenant/idempotency keys. Reservation holds are written before generation; settlement appends the hold release and usage debit in one transaction.
- Only `service_role` can execute the new RPCs. Browser roles remain revoked. A read-only staging verification query checks function presence, grants, constraints and orphan release/refund rows.
- The refund RPC requires an approval identity and approval reference; no refund route is exposed by this slice.
- Included credits are the only bucket eligible for automatic reservation. Purchased/admin balances remain untouched until a documented commercial spend order is approved. Unlimited plans use the `unmetered` bucket; finite plans with enforcement enabled fail closed when included balance is exhausted.
- Focused static SQL contract tests added. PostgreSQL behavior, concurrency, grants, migration ordering and cross-tenant isolation still require a non-production Supabase staging run.
- Migration is draft and unapplied. The Worker AI usage handler now uses the RPC adapters, but its existing feature flag must remain off until non-production PostgreSQL concurrency/idempotency tests and isolated-tenant Preview verification pass. The Worker entrypoint and tenant/session resolution logic are unchanged; the legacy Node cloud fail-closed guard remains.


**Cloud reservation SQL review follow-up:** The draft RPC migration now blocks enforced zero-credit entitlements even if an earlier plan grant remains unexpired, scopes included-credit balance to the requested month, and validates all material fields plus approval attribution on a duplicate-settlement refund path. Focused static regression tests cover these edge cases. The migration remains unapplied; PostgreSQL syntax/behavior and concurrency validation are still required in non-production staging.


**AI credit reservation Worker integration (draft; CI intentionally deferred):** Added a browser client that reserves before local Ollama, settles only after a usable result, releases pre-success failures, preserves generated drafts when settlement is pending, and offers idempotent retry controls. The authenticated Worker AI usage route now calls tenant-bound Supabase reserve/settle/release methods; no prompt/CV content is sent to the Worker. Added Worker route, tenant RPC adapter and browser orchestration regression tests. Updated the draft SQL to skip legacy meter backfill when usage is already present and to validate refund approval markers and linked event types. Migration remains unapplied and the route stays feature-flagged. All commits in this increment include `[skip ci]`; GitHub Actions/workflows were intentionally not dispatched, rerun or retried under the active CI hold. Full repository tests/build/lint and PostgreSQL staging validation remain unverified.


**Human-approval boundary:** Because local Ollama runs in the browser and the Worker cannot independently verify a browser-reported failure, pre-success reservation release is no longer automatic. Only the workspace owner can release an outstanding hold, with a reason and approval reference recorded in both the ledger and audit history. Settlement is restricted to the actor who created the reservation. Post-settlement refunds remain a separate approved operation.


**Release hold:** `wrangler.jsonc` currently enables `RECRUITOS_WORKER_AI_USAGE_ROUTES_ENABLED` in preview and production variable blocks. This branch changes that route to the new reservation RPC contract; because the migration is unapplied, keep the PR stack Draft and do not merge/deploy. Missing RPCs fail closed with HTTP 503. Non-production migration/concurrency verification and a separately approved rollout plan are required first.


**Validation evidence (Worker AI credit integration):** 19/19 isolated Node.js 22 tests passed (8 browser lifecycle/client tests + 11 Worker route tests using stubbed entitlement/store dependencies). V8 source parsing passed for seven changed JS modules/test files; static SQL contract/dollar-quote/signature checks passed. The tenant-store adapter tests and SQL source tests remain unexecuted against the repository's actual dependency graph/PostgreSQL. Full repository test/build/lint and browser Preview are intentionally deferred; no GitHub Actions workflows were triggered, and every commit in this increment includes `[skip ci]`.


**AI credit stale-hold reconciliation (draft; CI intentionally deferred):** Added an owner-only read-only Worker report using the existing strict reservation lifecycle validator. The AI Assistant can refresh the tenant ledger summary and review holds older than 15 minutes. The report is metadata-only and fails closed for corrupt ledgers, unavailable adapters, missing/unstable exact counts, and ledgers larger than the 10,000-row safety bound. Age alone never triggers release/refund: the owner must verify the generation stopped, provide a reason and approval reference, and explicitly approve release. Focused route/client regression tests were added; PostgreSQL, full repository and signed-in Preview validation remain pending. No migration or deployment was performed, and GitHub Actions/workflows were intentionally not triggered under the CI hold.

**AI credit reconciliation reader hardening:** Added a separate tenant-scoped exact-count paged ledger reader (500 rows per page, stable created_at/id order, maximum 10,000 rows). It rejects missing Content-Range counts, mismatched page ranges, changing totals, short pages and over-limit ledgers. The owner reconciliation endpoint uses only this complete reader; the legacy bounded reader remains unchanged for existing backup callers. Focused pagination tests cover multi-page reads, missing counts, over-limit counts and count drift.

**Historical AI refund recovery (draft; CI intentionally deferred):** Added a strict, bounded owner-only refund-history query over the complete verified tenant ledger. It lists settled and refunded generations newest-first, supports pagination, excludes reservation/release-only rows and returns only generation/task/bucket/credit/month/timestamp metadata. The AI Assistant can now select historical settled generations for explicit owner approval and displays committed refunds as read-only history, allowing a page refresh to distinguish a completed refund from an unresolved settled generation. Focused pure-helper, Worker route and browser client regression cases were added. No migration, production database or deployment was touched; GitHub Actions remain intentionally untriggered under the CI hold.


**AI usage route release safeguard (draft; CI intentionally deferred):** Set `RECRUITOS_WORKER_AI_USAGE_ROUTES_ENABLED=false` in both Wrangler preview and production variable blocks so the new Supabase RPC-backed route cannot be activated by this branch before its unapplied migration is validated. This is configuration-only; no existing Worker deployment was changed. Keep the flag off until disposable staging PostgreSQL, tenant-isolation and signed-in Preview gates pass. A focused config regression test guards both blocks.
