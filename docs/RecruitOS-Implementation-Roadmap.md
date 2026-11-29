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

## Cloudflare Worker cutover consolidation — 2026-11-28

- [x] Establish a clean integration branch directly from the current `main` commit; port only the compatible Worker `/api/health` alias and an opt-in legacy-fallback disable guard.
- [x] Record a method/path parity inventory against `server/index.js` and the current `worker.js` dispatch.
- [x] Compare all 57 branches returned by the Worker branch search against the exact main SHA; keep divergent/stale branches out of the integration tree.
- [ ] Reconcile the overlapping Worker route registry/entrypoint changes in the Platform Admin, AI/Billing, Core ATS/CRM, Privacy and Public API chains in their exact dependency order.
- [ ] Run the full repository Node test suite, Vite build and oxlint locally; do not consume GitHub Actions quota for duplicate checks.
- [ ] Compile/replay all required migrations in disposable PostgreSQL staging and run rollback/concurrency/two-tenant checks.
- [ ] Complete authenticated Worker HTTP CRUD, private-file, billing, import/export, webhook and frontend E2E before disabling the production fallback.
- [ ] Keep the exact Render service `srv-dbuut5jl550s73bocf9g` alive as standby until Cloudflare cutover and rollback are verified.
- [ ] Remove the hard-coded Render origin/fallback only after staging acceptance; verify no route performs an upstream Render call before any later service deletion decision.


## Cloudflare cutover consolidation refresh — 2026-11-28

- [x] Revalidate the clean main-based integration PR (#188) against exact main SHA `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- [x] Compare all 60 Worker-named branches against main: 49 main-ancestor branches (zero behind) and 11 diverged branches; keep diverged branches out of the integration tree.
- [x] Review the 100 results returned by the open Worker PR search and capture current exact parent/head SHAs for the active dependency chains.
- [x] Verify PR #153 remains parse-invalid; exclude it rather than copying its Worker entrypoint.
- [x] Port the public API/integration no-legacy-proxy reservation from #191 with strict path-segment boundaries and encoded/case-variant regression coverage.
- [ ] Reconcile one canonical Worker dispatcher after the Platform Admin, Core ATS/CRM, AI/Billing, Privacy and Public API source chains are jointly tested; main currently has inline dispatch and no `routeConfig.js`.
- [ ] Run full repository `npm test`, Vite build and oxlint locally; do not dispatch or retry GitHub Actions for duplicate validation.
- [ ] Verify disposable PostgreSQL migration replay/rollback/concurrency and two-tenant authenticated Worker CRUD, private files, billing, imports/exports and frontend E2E.
- [ ] Keep the exact Render service `srv-dbuut5jl550s73bocf9g` live as standby. Do not modify or delete it.
- [ ] Keep production fallback enabled until all route-parity and staging gates pass; then disable in controlled steps with a verified rollback.


## Public API path reservation validation — 2026-11-28

- [x] Add a Worker-only 501 reservation for `/api/v1` and `/api/integrations` before the legacy proxy.
- [x] Enforce exact segment boundaries and cover case variants, repeated separators, backslashes and bounded percent-decoding.
- [x] Run the focused Node helper suite: 9/9 passed against exact committed blobs; syntax checks passed.
- [x] Deploy an isolated RecruitOS Cloudflare smoke Worker with zero bindings and no production connections.
- [ ] Obtain an actual HTTP invocation and Cloudflare edge log for the new smoke Worker; the public endpoint was inaccessible from available clients in this run.
- [ ] Continue to keep Render fallback enabled until all authenticated CRUD, tenant isolation, billing, documents, import/export and frontend E2E gates pass.


- [x] Record that Worker `/api/health` preserves Node's `status: 'ok'` contract with additive runtime metadata; response bodies are not byte-identical.


## Worker dispatcher consolidation — 2026-11-28

- [x] Keep one main-based integration PR (#188); do not merge the stacked Worker branches wholesale.
- [x] Add a canonical worker-api/routeConfig.js for the five native route families already present on main.
- [x] Replace duplicate inline Worker path/method predicates with one switch(routeConfig.group) dispatcher.
- [x] Share bounded path normalization with the legacy fallback/public API reservation helper.
- [x] Add method/path/binding fail-closed behavior for enabled families (405/Allow, 404 and 503 before upstream fetch).
- [x] Add 11 focused route-registry test cases and three Worker-level zero-upstream regression cases.
- [ ] Run the full worker.test.js and complete repository npm test, Vite build and oxlint on a full local checkout.
- [ ] Obtain an actual HTTP invocation/Observability event for the existing isolated RecruitOS Cloudflare smoke deployment; no new preview was deployed in this run.
- [ ] Reconcile the #151 Placement Registry changes with #186 atomic Workspace + Audit before integrating the stacked platform chain.
- [ ] Resolve overlapping billing-read/AI-billing route ownership in #187's route registry before porting the public API/webhook chain.
- [ ] Keep Render fallback enabled until authenticated route parity, two-tenant isolation, CRUD, billing, documents, import/export requirements and frontend E2E all pass.
- [ ] Preserve the exact Render service srv-dbuut5jl550s73bocf9g as standby until a controlled Cloudflare-only cutover and rollback are verified.

Owner-confirmed build-phase scope: no client/customer production data exists. Do not prioritize heavyweight customer-data export/restore polish or PR #194 for this cutover.

- [x] Recheck essential RecruitOS configuration/test-data counts only and preserve a non-secret build-phase snapshot; no production writes or Preview-to-production data copy.


## Worker cutover consolidation — 2026-11-28 13:58 IST

- [x] Recompare all 61 Worker-named branches against exact main; 50 have main as exact merge base/zero behind and 11 are diverged.
- [x] Reconcile exact base/head SHA metadata for 116 open Worker/cutover-related PRs from the two open-PR pages; publish the parent graph and branch ledger.
- [x] Selectively port the bounded streaming JSON reader from PR #175 into the clean main-based PR #188 without copying unrelated stacked route/ATS changes.
- [x] Add shared parser regression tests and a team-route oversized-body/no-write regression.
- [ ] Execute parser, auth, team, settings, workspace and document test suites in a complete repository checkout.
- [ ] Run full `npm test`, Vite build and oxlint locally; do not dispatch or retry GitHub Actions for duplicate validation.
- [ ] Reconcile #151 Placement Registry with #186 atomic Workspace+Audit, preserving one workspace handler.
- [ ] Integrate Platform Admin, AI/Billing/Cashfree, public API/webhooks, privacy and import/export in exact dependency order after tests and isolated staging.
- [ ] Verify authenticated CRUD, two-tenant isolation, billing, private documents, synthetic import/export and frontend/browser E2E on an isolated RecruitOS Cloudflare environment.
- [ ] Keep Render `srv-dbuut5jl550s73bocf9g` alive as standby. Do not change the production fallback until all release gates pass and rollback is proven.


## Worker cutover consolidation — 2026-11-28 13:58 IST

- [x] Compare all 61 Worker-named branches to exact main: 50 main-ancestor / zero-behind; 11 diverged.
- [x] Record exact base/head SHAs and parent matching for 116 open Worker/cutover-filtered PRs across 180 open PRs.
- [x] Selectively integrate PR #175's bounded JSON streaming parser into the clean main-based PR #188 without importing its unrelated stacked ATS/retention/login changes.
- [x] Normalize the global fallback guard using bounded path candidates; add helper and Worker-level tests for case/encoded API prefixes.
- [x] Preserve the exact Render standby service and document six 18 Nov non-zero-exit deployment attempts after successful builds; root cause remains unconfirmed due empty logs.
- [ ] Execute all focused route tests and full repository `npm test`, Vite build and oxlint in a complete local checkout.
- [ ] Reconcile #151 Placement Registry with #186 atomic Workspace+Audit.
- [ ] Integrate Platform Admin, Billing/Cashfree, AI, Privacy, Public API/webhooks and one selected synthetic import/export implementation in exact dependency order.
- [ ] Replace the deployment workflow's direct Render preflight only after isolated Cloudflare staging and rollback evidence; its `production-readiness` ref currently returns 404.
- [ ] Prove authenticated CRUD, two-tenant isolation, billing, documents, synthetic import/export, webhook egress and frontend E2E on an isolated RecruitOS Cloudflare environment.
- [ ] Keep Render live and fallback unchanged until every release gate passes.


- [x] Post-scan all five existing native Worker route modules and remove the final direct `request.json()` in Role PATCH; verify zero `request.json()` / `request.text()` calls remain.
- [ ] Execute the team route no-write regression and the complete auth/document/settings/workspace test suites in a full checkout.
## P0 Worker cutover checkpoint — 2026-11-28

### Completed in the clean main-based integration PR #188

- One canonical Worker route registry and one dispatcher for the five existing native families: auth/session, documents/private files, workspace, users/roles/audit and settings.
- Worker-local health route, public API/integrations no-proxy reservation, bounded path normalization, opt-in fallback guard and shared bounded streaming JSON reader.
- Strict JSON boolean validation for user active state and role canEdit/canManageTeam; invalid string/number/null values now return 400 before persistence. Regression tests added; V8 syntax parse passed, full route tests still pending.
- Current branch: PR #188, base main SHA b714c7a6840ca05a1760b106e3437d2c2667beba, head 9722f296f392ba43d73e657027aaf6dc089f4dd7 at the time of this checkpoint, 58 commits ahead / 0 behind, Open/Draft/Mergeable.

### P0 blockers before native flags or Render fallback changes

1. Membership-aware authentication: workspace_memberships currently has 0 rows and is not wired into application routes. The current native routes use Worker-bound tenantId, tenant-scoped sessions/stores and active users, but do not verify membership on each read. Update owner bootstrap to create membership and add a shared membership-aware auth check; prove two-tenant isolation in staging.
2. Atomic mutations: current minimal PR #188 user/role/settings/workspace handlers still write data and audit separately. Integrate the reviewed atomic RPC chain #177/#179/#183/#186 only after disposable PostgreSQL compilation, migration replay, rollback and concurrency tests. Do not enable the affected flags before this.
3. Complete route parity: Platform Admin, billing/Cashfree, AI provider/model/generation, privacy requests, public API/webhooks and product import/export remain outside the clean dispatcher. Reconcile exact PR dependency chains and preserve one route registry/dispatcher. For import/export prefer #194/#196/#198/#199; exclude competing #190.
4. Cloudflare preview freshness: the latest recorded successful PR #188 preview is old commit c6fa005; subsequent listed builds were skipped. Current integration head has no verified preview deployment or edge HTTP smoke. Use only the RecruitOS Cloudflare account; do not substitute Recruzant Preview.
5. CI/build verification: two PR-triggered checks on an intermediate docs commit failed; job logs returned 404 BlobNotFound and steps were empty. No reruns were performed. Full npm test, Vite build and oxlint remain pending in a complete checkout.
6. Render release workflow: Render service event evt-dc1ke660tbcc73arhrp0 records deletion of production-readiness on 22 November and service branch change to main. cloudflare-production-deploy.yml still requires production-readiness in its push trigger and job condition. Repair this only in the controlled release phase; no workflow or service change was made.

### Release acceptance

Keep all five native route flags default-off and keep Render service srv-dbuut5jl550s73bocf9g active as standby. Do not disable fallback or claim production switched until a current-head isolated RecruitOS Cloudflare deployment proves Node route parity, auth/session, membership and two-tenant isolation, CRUD, billing/Cashfree, documents/private storage compensation, synthetic imports/exports, webhook egress, frontend E2E, PostgreSQL migration replay/rollback/concurrency and real Worker HTTP/Observability smoke. Then disable fallback in controlled stages and verify rollback.

## Run 11 — Worker authorization hardening (2026-11-28)

- [x] Replace truthiness-based Worker owner/edit/team permission checks with one shared strict-boolean authorization helper.
- [x] Require active tenant/user membership before Worker durable-session creation and recheck it on every session lookup; revoke stale sessions when membership is absent or inactive.
- [x] Add regressions for legacy string-valued owner/edit flags and missing/suspended membership.
- [ ] Execute the focused auth/session, team, workspace, settings and document tests in a complete checkout.
- [ ] Validate membership/session concurrency and disable/revoke behavior in disposable PostgreSQL staging; do not apply migrations to the connected production project.
- [ ] Keep all Worker route flags default-off until full authenticated two-tenant CRUD and route-parity staging passes.



## Run 11 final cutover gates — 2026-11-28

- [x] Strict-boolean owner/edit/team authorization helper used by auth/session, documents, workspace, users/roles and settings.
- [x] Worker durable sessions require an active tenant/user membership at create time and recheck membership on every lookup; stale sessions are revoked.
- [x] All 61 Worker-named branches compared against exact main SHA; 50 main ancestors and 11 diverged branches recorded with merge-base SHAs.
- [x] Full application Worker module graph uploaded to an isolated RecruitOS Cloudflare preview with synthetic-only bindings and fallback disabled.
- [ ] Obtain real HTTP/Observability edge smoke for the current preview; current execution client cannot access workers.dev.
- [ ] Verify Cloudflare Node compatibility: production has no `nodejs_compat` flag, while password verification imports Node `crypto.scrypt`; prove the exact runtime or replace it before auth cutover.
- [ ] Integrate #151/#186 workspace changes and atomic #177/#179/#183/#186 persistence in dependency order; validate SQL in disposable PostgreSQL.
- [ ] Integrate Platform Admin, Billing/Cashfree, AI, privacy, public API/webhooks and one import/export chain.
- [ ] Run full repository Node tests, Vite build and oxlint locally; current runtime has no complete repository checkout/dependency tree. Existing PR checks failed with unavailable job logs; no rerun.
- [ ] Verify authenticated two-tenant CRUD, billing, private documents, synthetic imports/exports, webhook egress and frontend E2E.
- [ ] Repair the production deployment workflow's deleted `production-readiness` branch dependency.
- [ ] Only after all above pass, disable fallback in controlled steps and verify rollback. Keep Render service active as standby.



- [x] Execute exact-blob Node 22.16 tests for the shared strict-boolean authorization helper and membership-aware durable session repository: 13/13 passed.
- [ ] Execute auth/session, team, workspace, settings and document route-handler suites plus full repository tests/build/lint in a complete checkout.



## P0 Worker integration follow-up — 2026-11-28

- [x] Replace the Worker first-owner flow's separate audit-store write with the tenant-bound recruitos_bootstrap_workspace_owner_with_audit transaction.
- [x] Route Node cloud-persistence owner setup through the same atomic RPC so the Render standby path retains the same setup/audit contract.
- [x] Add Worker route, repository adapter, Worker integration and migration-contract regressions for owner + membership + audit atomicity.
- [ ] Execute the focused auth/session, tenant-store, Worker integration and migration-contract tests in a complete local checkout.
- [ ] Compile/replay the new owner bootstrap migration in disposable PostgreSQL; verify rollback on invalid audit, concurrent first-owner attempts and no partial user/membership writes.
- [ ] Verify Cloudflare edge node:crypto scrypt hash/verify using the exact Worker compatibility date and deployed bundle. The date 2026-11-19 enables Node.js compatibility by default under Cloudflare's 2026-08-04 change; this still requires runtime evidence.
- [ ] Redeploy the current integration head to isolated RecruitOS Cloudflare staging after the new migration is validated. Obtain real HTTP/Observability evidence; deployment acceptance alone is insufficient.
- [ ] Keep production route flags and fallback unchanged until full route parity, two-tenant authorization, CRUD, billing, documents, import/export and frontend E2E pass. Keep Render service active as standby.



## Current code validation and CI evidence — 2026-11-28

- [x] Worker + Node cloud-persistence owner bootstrap now sends owner and audit event to one tenant-bound RPC.
- [x] Migration contract test: 3/3 passed in isolated Node 22.16.
- [x] V8 syntax parsing passed for modified Worker/Node source and test modules.
- [ ] Run the full auth/session, tenant-store, Worker integration and repository test suites in a complete checkout.
- [ ] Compile/replay the new migration in disposable PostgreSQL and verify rollback/concurrency.
- [ ] Run Vite build and oxlint locally.
- [ ] Obtain current-head RecruitOS Cloudflare edge HTTP/Observability smoke after redeploying the new code and migration to isolated staging.
- [ ] Keep production fallback and Render standby unchanged until all release gates pass.

Two automatic PR checks failed (Quality checks #1076 and RecruitOS CI #477); their job logs are unavailable (404 BlobNotFound). No Actions rerun or manual dispatch was performed.


## Run 11 follow-up — atomic owner session completion (2026-11-28 17:03 IST)

- [x] Prepare the Worker bearer token and SHA-256 digest without persisting either before the owner transaction.
- [x] Extend the tenant-bound owner bootstrap RPC to insert the durable recruitos_sessions digest row in the same transaction as the owner user store, active membership and audit event.
- [x] Move role-catalog resolution and session preparation before the bootstrap commit so a missing role catalog or local preparation error cannot strand a newly created owner.
- [x] Keep Node/Render standby compatibility by explicitly passing p_session: null to the shared RPC; the Node session-store contract is unchanged.
- [x] Add route, session repository and migration-contract regressions for prepared-session creation and atomic persistence.
- [ ] Execute the new auth/session route and repository tests in a complete local checkout.
- [ ] Compile/replay the four-argument RPC migration in disposable PostgreSQL; verify rollback on session insert failure, audit failure, invalid expiry and concurrent first-owner attempts.
- [ ] Deploy this exact integration head to isolated RecruitOS Cloudflare staging and verify first-owner setup returns a usable cookie, then login/logout and membership revocation on the real Worker runtime.
- [ ] Keep production route flags, fallback and Render standby unchanged until all route parity, tenant isolation, CRUD, billing, documents, import/export and frontend E2E gates pass.


### Clarification after the four-argument owner-session extension

The earlier 3/3 static migration-contract result applies to the prior three-argument owner+membership+audit function only. The current four-argument RPC also inserts a Worker session digest and has additional route/adapter/session tests; those updated tests have not been executed yet. Do not treat the earlier 3/3 result as validation of the current migration.


### Fresh branch ancestry confirmation — 2026-11-28 17:03 IST

- [x] Recompare all 50 Worker-named branches previously classified as main-ancestor branches against the exact main SHA; every comparison returned main as merge base and zero commits behind.
- [x] Recompare all 11 diverged Worker branches; all remain diverged and excluded from wholesale integration.
- [ ] Do not integrate source branches solely because they share main ancestry; reconcile file overlap, route ownership, migrations and tests before selective cherry-pick/port.


### Static syntax validation — 2026-11-28 17:03 IST

- [x] V8 parser accepted all 27 modified Worker/Node JavaScript source and test files after removing module import/export declarations for syntax-only parsing.
- [ ] This does not execute tests or validate Node/Cloudflare module resolution. Full Node tests, Vite build, oxlint and PostgreSQL replay remain pending.


### Focused validation harness — 2026-11-28 17:03 IST

- [x] Execute 7/7 focused in-memory route resolver/fallback checks: native auth method, wrong method, malformed path, default-off flag, noncanonical path, global fallback-disabled 501 and public API no-fallback reservation.
- [x] Execute 11/11 static SQL contract assertions for the four-argument owner bootstrap, session table compatibility, membership insert, write order, pinned search_path and service-role-only grant.
- [ ] These focused checks do not replace full Node route tests, PostgreSQL compilation/replay/rollback/concurrency, Vite build or oxlint.


### Atomic Worker team mutations — current integration branch

- [x] Selectively port the compatible #177/#179 user/role/audit transaction contract into the clean main-based integration branch; do not merge the stacked source branches.
- [x] Add tenant-bound `replaceUsersWithAudit` and `replaceRolesWithAudit` RPC adapters; route mutations now submit expected and next snapshots with one audit event.
- [x] Remove separate `persistAudit` and `writeStore('roles')` calls from Worker team mutations; optimistic conflicts return 409 and missing atomic adapters fail closed.
- [x] Hold the actor's active membership row `FOR SHARE` through audit commit and delete sessions for users whose membership becomes inactive in the same user-update transaction.
- [ ] Compile/replay migration `20261128120000_recruitos_atomic_team_store_audit.sql` in disposable PostgreSQL; verify audit-failure rollback, membership-revocation race, session deletion, concurrent updates and two-tenant isolation.
- [ ] Execute `teamReadRoutes.test.js` and `teamAtomicPersistence.test.js` in a complete local checkout, then run the full repository test suite, Vite build and oxlint. These suites are authored but not executed in this run.
- [ ] Deploy the current integration head to isolated RecruitOS Cloudflare staging and perform real authenticated team CRUD plus membership revocation smoke tests. The team flag remains default-off.


## Run 11 follow-up — atomic Settings and Workspace integration (2026-11-28 20:15 IST)

- [x] Selectively port the compatible #183 Settings/Audit transaction into PR #188 without merging the stacked source branch.
- [x] Replace separate Worker settings and audit writes with `replaceSettingsWithAudit`; add fail-closed behavior for missing user store/atomic adapter, 409 optimistic conflict, no-op handling and allowlist parity.
- [x] Add source-only migration `20261128130000_recruitos_atomic_settings_store_audit.sql`, 10 Settings route tests and 13 adapter/migration contract tests (authored, not executed).
- [x] Selectively port the generic #186 Workspace/Audit transaction without replacing the existing workspace handler or importing the stacked branch.
- [x] Replace separate Worker workspace and audit writes with `replaceWorkspaceWithAudit`; add fail-closed behavior, 409 optimistic conflict, no-op compare-and-swap and owner-only audit for workspace metadata changes.
- [x] Add source-only migration `20261128140000_recruitos_atomic_workspace_store_audit.sql`, 12 Workspace route tests and 11 adapter/migration contract tests (authored, not executed).
- [x] Preserve one canonical Worker dispatcher and one route resolver; all five route flags remain default-off.
- [x] Harden the legacy API origin validator to HTTPS-only and add HTTP/localhost rejection cases. Keep the hard-coded HTTPS Render origin as the standby rollback target.
- [x] Upload the exact application code snapshot to isolated RecruitOS Cloudflare preview `recruitos-cutover-pr188-20261128-run11` (18 modules; deployment `6f9507f2-514f-4c61-ad32-d2ffb2912a43`, version `95b75c35-6cfb-452a-88ea-3d87aa2c190f`, 100% allocation, 8 ms startup, synthetic-only bindings, fallback disabled).
- [ ] The preview HTTP smoke is blocked by platform HTTP 403 before Worker execution; obtain an allowed edge request path and real route/Observability evidence before claiming runtime validation.
- [ ] Execute the 10 + 13 Settings tests, 12 + 11 Workspace tests, team/auth/session/document suites and full repository tests in a complete local checkout.
- [ ] Compile/replay migrations 20261128120000 through 20261128150000 in disposable PostgreSQL; test audit-failure rollback, optimistic conflicts, concurrent first-owner/settings/workspace/team updates, membership revocation and two-tenant isolation.
- [ ] Run Vite production build and oxlint locally; do not spend GitHub Actions quota on retries.
- [ ] Complete remaining Platform Admin, Public API/webhook, AI/Billing/Cashfree, privacy and Admin import/export integration in dependency order; reconcile Placement Registry with atomic Workspace without replacing the handler wholesale.
- [ ] Keep production `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`, native route flags off, and Render service `srv-dbuut5jl550s73bocf9g` active as standby until route parity, auth, tenant isolation, CRUD, billing, documents, imports/exports and frontend E2E pass.


## Run 11 follow-up — fail-closed native auth and document release gate (2026-11-28 20:20 IST)

- [x] Remove missing-users-store fallback from all five native route families.
- [x] Keep setup-status bootstrap-aware when the users store is absent; allow first-owner setup to reach the atomic owner/session RPC; fail login/session closed with 503; allow logout to revoke without a users-store read.
- [x] Make Team and Documents return 503 rather than silently proxying to Render when the users store is missing; add route regression cases.
- [x] Re-upload the exact runtime code snapshot `7bb941cddb8af3f3bf966e164c4604e0388c57ff` to the isolated RecruitOS Cloudflare preview (18 modules; deployment `f62733b3-cf88-4ed1-8564-28141b098da7`, version `1ea98a58-dc6f-4fa1-84eb-76a08961ab34`, 100% allocation, 8 ms startup, synthetic-only bindings).
- [ ] Obtain an allowed Workers.dev HTTP path; current execution client receives platform 403 before Worker execution.
- [ ] Consolidate generic document create/replace/delete/retention metadata and audit persistence in one atomic transaction with explicit staged-file compensation/recovery. #62/#64 cover retention validation and one consent-withdrawal batch only; #127/#130/#133 concern backup/restore compensation and private-file tenant/RLS evidence, not generic document CRUD. Test upload/replace/delete/retention, audit rollback, ambiguous commit recovery, cleanup retry and cross-tenant isolation. Keep Documents and backup flags off until their separate gates pass.
- [ ] Execute all new Settings/Workspace/Team/Auth/Document route and adapter tests in a complete local checkout.
- [ ] Run full repository tests, Vite build and oxlint locally; compile/replay/rollback all four proposed migrations in disposable PostgreSQL with concurrency and two-tenant tests.
- [ ] Keep production fallback unchanged, all native flags off and Render service `srv-dbuut5jl550s73bocf9g` active standby until every cutover gate passes.


## Run 11 — Worker handler ownership and current preview staleness (2026-11-28 20:23 IST)

- [x] A registered Worker route handler that returns no `Response` now fails closed with HTTP 501 `WORKER_ROUTE_HANDLER_UNAVAILABLE`; it cannot silently invoke a second Node/Render handler.
- [x] Add a Worker regression for an unregistered workspace subpath returning 404 with zero upstream calls.
- [ ] Redeploy the current Worker code snapshot to isolated RecruitOS Cloudflare staging and obtain an allowed HTTP smoke path; the previously recorded `7bb941c` preview predates the latest dispatcher change and is stale for this code.
- [ ] Execute full Node tests, Vite build and oxlint in a complete local checkout; execute all four source-only atomic migrations in disposable PostgreSQL with rollback/concurrency tests.
- [ ] Keep document routes default-off until generic CRUD metadata/audit atomicity and staged-file compensation are proven; PR #64's RPC covers only the consent-withdrawal batch endpoint.


## P0 Public API v1 and Webhooks — current Worker integration

- [x] Port the hashed API credential, owner-only key lifecycle, rate-limit RPC adapter, webhook subscription, HMAC delivery, retry/backoff and metadata-only delivery-log foundation onto the current Platform Foundation Worker branch.
- [x] Register `public-api` in the single canonical route-family registry and dispatch it from the existing Worker switch; keep `/api/v1` and `/api/integrations` reserved as Worker-only paths when the flag is off (501, zero legacy proxy calls).
- [x] Add exact method/path validation for versioned read routes and owner integration management routes.
- [x] Keep production and Preview Supabase credentials, webhook encryption keys and allowed-host lists separate; reject Preview binding collisions.
- [ ] Add a scheduled dispatcher only in a separately reviewed maintenance release with an operational owner and verified production-only bindings; Platform Foundation explicitly defers the Worker scheduled handler and Cron trigger in this integration branch.
- [x] Require an exact environment-specific hostname allowlist at subscription creation and dispatch; remove actor identity from test webhook payloads.
- [x] Add OpenAPI 3.1, integration/receiver documentation, example receiver with durable event/delivery replay protection, migration verification SQL and focused route/dispatcher tests.
- [ ] Replay all three Public API/Webhook migrations in disposable PostgreSQL, verify rollback/reapply, RLS/grants, tenant FKs, unique idempotency, membership revocation and concurrent claims.
- [ ] Run focused Public API, webhook and canonical Worker route tests plus full `npm test`, Vite build and oxlint in a complete checkout; do not consume GitHub Actions quota for duplicate validation.
- [ ] Verify API-key creation/rotation/revocation, expiry, scopes, role/module/plan enforcement, atomic rate limits and two-tenant isolation with synthetic active-owner memberships only in isolated staging.
- [ ] Complete signed webhook E2E for 2xx/4xx/5xx/timeouts, retry/backoff, secret rotation, replay rejection and duplicate event IDs.
- [ ] Implement a Cloudflare-controlled egress gateway that pins DNS to approved public IPs and rejects private/reserved ranges; exact hostname allowlists alone do not eliminate DNS rebinding.
- [ ] Port normalized resource-specific detail reads and specialized ATS/CRM lifecycle outbox hooks; the current public read adapter still uses bounded workspace snapshots and the generic outbox covers only workspace snapshot writes.
- [ ] Implement an OAuth authorization/token issuer before describing client-credentials or OAuth issuance as available.
- [ ] Add Admin > Integrations UI only after the API and route branch is merged and the owner/session membership model is accepted; the current increment exposes owner-only management APIs only.
- [ ] Keep `RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED` and `RECRUITOS_WEBHOOK_DELIVERY_ENABLED` off in production until every acceptance gate is evidenced. Keep Render standby unchanged until the complete Cloudflare cutover gate passes.


## Run 11 follow-up — durable Node AI credit reservations (2026-11-29)

- [x] Replace the Node cloud fallback's post-generation-only `recruitos_ai_credit_record_usage` call with a tenant-pinned `recruitos_ai_credit_reserve` before local Ollama and `recruitos_ai_credit_settle_reservation` for success/failure.
- [x] Bind the RPC client to the configured tenant; preserve explicit `null` unlimited entitlements; reject malformed RPC results and fail closed before provider execution.
- [x] Require matching header/body generation idempotency keys, reject duplicate reserved/settled generations before Ollama, and retain a local-only in-process duplicate guard.
- [x] Add draft migrations `20261127110000` and `20261127133000`; the latter uses `NOT VALID` so legacy ledger rows are not rewritten or validated during rollout.
- [x] Add RPC-client, cloud-lifecycle and migration source-contract tests plus Node reservation documentation.
- [ ] Execute the authored Node tests in a complete local checkout; run full `npm test`, Vite build and oxlint when local repository dependencies are available. Do not dispatch duplicate GitHub Actions runs while the runner/CI capacity hold remains unresolved.
- [ ] Replay both migrations in disposable PostgreSQL; test concurrent reservations, same-key retries, success/failure settlement, expired reservations, RLS/grants and rollback. Do not apply to Production.
- [ ] Integrate Worker-native Gemini, immutable plan-version snapshots and tenant/candidate consent separately; the Node path in this increment contacts only local Ollama.
- [ ] Integrate purchased/admin FIFO grant allocations, owner adjustment RPCs, Cashfree AI top-ups, subscription lifecycle and refund reconciliation in dependency order. No commercial packages or prices are seeded; Cashfree remains explicit sandbox-only.


## Run 11 follow-up — AI entitlements, subscription, FIFO and Cashfree RPC schema (2026-11-29)

- [x] Stage the plan/version and immutable AI entitlement snapshot migration `20261127200000` after the durable reservation pair.
- [x] Stage tenant-locked subscription and Cashfree order/webhook lifecycle RPCs `20261127210000` plus owner-only billing read projection `20261128010000`.
- [x] Stage purchased/admin FIFO allocation and owner grant/revoke migration `20261128030000`; preserve included → purchased → admin order, explicit lot expiry and stable FIFO tie-breakers.
- [x] Stage versioned Cashfree AI top-up package/order/purchase RPCs `20261128040000`; no package, price, credit quantity or customer rows are seeded.
- [x] Stage idempotent tenant/candidate AI consent grant/withdraw lifecycle `20261128050000`; consent audit stores metadata and evidence hashes only.
- [x] Add 41 migration contract cases across subscription/billing, FIFO, top-up and consent migrations, in addition to the 6 reservation migration cases.
- [ ] Run the complete authored migration-contract tests in a complete local checkout; run full `npm test`, Vite build and oxlint when repository dependencies are available.
- [ ] Replay migrations in exact order in disposable PostgreSQL; verify RLS/FORCE RLS, service-role grants, no commercial seeds, advisory-lock concurrency, idempotent webhook/settlement replay, expiry, refund and rollback. No Production apply.
- [ ] Selectively integrate Worker Gemini/consent, subscription/Cashfree, billing-read and AI-credit adjustment routes into the current canonical Worker registry; keep all flags default-off and public bearer-key access separate from owner-only billing operations.
- [ ] Complete authenticated two-tenant Cloudflare Preview E2E with synthetic memberships only. Do not make Gemini/Cashfree provider calls or enable real payment flows.

## Run 11 owner authorization follow-up — 2026-11-29

- [x] Add a source-only follow-up migration requiring `workspace_memberships.role_key = 'owner'` in the shared subscription/billing owner assertion; lock the membership row during owner-only operations, and route tenant/candidate consent mutations through the same owner assertion.
- [x] Add five SQL contract tests for active owner role, same-tenant active owner snapshot, service-role-only execution and membership locking.
- [ ] Execute the complete Node test suite and replay `20261128060000` after the AI/Billing migration chain in disposable PostgreSQL; test owner, active non-owner, revoked membership, stale owner snapshot, concurrent role change and two-tenant isolation.
- [ ] Keep subscription, billing, credit adjustment, top-up and AI consent routes default-off until the owner-role migration and full staging gates pass.
