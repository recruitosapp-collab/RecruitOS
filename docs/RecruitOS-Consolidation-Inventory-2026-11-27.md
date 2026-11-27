# RecruitOS Consolidation Inventory — 2026-11-27

## Purpose and scope

This inventory establishes a safe consolidation baseline for ONLY `recruitosapp-collab/RecruitOS`.
Authoritative product sources: `docs/RecruitOS-PRD-v1.0.txt`, `docs/RecruitOS-Implementation-Roadmap.md`, `docs/RecruitOS-Database-Schema.md`, and `docs/RecruitOS-UI-UX-Blueprint.md`.

This branch is based on the current `main` snapshot. It is an integration workspace and inventory, not a claim that all feature branches have been merged or that production is ready.

## Repository snapshot

- Current main base observed during audit: `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Open pull requests returned by GitHub at initial inventory time: **96** (11 directly targeting `main`, 85 stacked on feature branches).
- This consolidation work then created PR #115; the latest snapshot is **98 open PRs**: 12 directly targeting `main` (including this consolidation PR) and 86 stacked feature PRs.
- The sampled open PRs are Draft and unmerged; no PR was merged as part of this inventory.
- Roadmap checklist at `main`: **16 checked items**, **24 unchecked items**. These are checklist entries, not a feature-completion percentage.
- Keyword grouping of open PR titles (overlapping workstream classification, not unique feature counts): Platform/Tenant/Cloudflare 40; Core ATS/CRM 30; Billing/Finance 19; Privacy/Document 4; Other 3.

## Direct-to-main roots requiring independent review

| PR | Workstream | Review status |
|---|---|---|
| #104 | Cashfree payment verification fail-closed | Independent source review and tests; sandbox/webhook runtime still pending |
| #102 | Read-only live tenant RLS/grants postflight | SQL is catalog-only; runtime staging and actual row-isolation proof pending |
| #93 | Review-first PDF/DOCX resume extraction | Focused parser checks reported; full repository tests/build/browser verification pending |
| #76 | Fail-closed plan entitlement guards | Must reconcile with subscription/entitlement dependency chain |
| #69 | Cross-tenant Supabase store response guards | Must reconcile with tenant foundation and Worker request context |
| #66 | DPDP privacy request workflow foundation | Must reconcile with persistence/API/UI child PR chain |
| #62 | CV retention date validation | Must reconcile with consent, CV lifecycle and audit chain |
| #52 | Demo E2E findings | Review findings against current main and feature branches |
| #20 | Worker billing/subscription read APIs | Depends on platform/tenant and billing architecture review |
| #5 | API rate-limit recovery | Low-risk candidate for isolated review |
| #3 | Tenant isolation foundation | **Do not merge directly**: compare against main reports diverged, 804 commits ahead and 190 behind; 96 files in compare snapshot |

## Major stacked implementation chains visible in open PR metadata

These are examples of dependency chains, not an exhaustive merge order:

- Tenant/session security: #3 → #105 → #108 → #111 → #114, with additional Worker context, session and cross-tenant test branches.
- Core ATS/CRM: #70 → #73 → #75 and client/agreement/requirement/candidate relational registries (#92, #96, #98, #100, #106), with placement/incentive follow-ups (#77, #112).
- Billing/finance: #104 → #107 → #110 → #113 plus invoice, payment, allocation, credit-note, tax and payout chains.
- Backup/restore and AI credit durability: Worker backup/restore base with signed tenant backups, atomic AI-ledger export/import and snapshot consistency follow-ups.
- Privacy/DPDP: #62/#66 foundations with consent, retention, authenticated privacy API, persistence and owner UI follow-ups.
- AI workflows: PDF/DOCX extraction (#93), evidence validation, review-first candidate import, interview summaries and credit reservation/refund work.

Before integrating any chain, compare exact head/base SHAs, inspect patches and migrations, detect duplicate/conflicting schema objects, and validate route/API compatibility. PR numbers alone do not establish merge safety.

## Latest scheduled-task increments verified

- PR #112: placement/incentive migration quoting correction and RPC search-path/ACL hardening; Draft; PostgreSQL runtime and full tests pending.
- PR #113: normalized SaaS invoice and verified-payment source registry linked to refund ledger; Draft; authenticated finance route and PostgreSQL runtime pending.
- PR #114: atomic vendor suspension/member/membership/session revocation; Draft; PostgreSQL, RLS and concurrency runtime pending.

All three remain stacked on parent PRs and must not be merged independently of their dependency chains.

## Additional integration completed after the initial inventory

A schema-compatible Worker session security increment has been added directly to this main-based integration branch:

- Added `20261127100000_recruitos_worker_session_membership_guard.sql` for the existing `agencies`, `workspace_memberships`, and `recruitos_sessions` schema. This intentionally avoids the divergent `platform_tenants` schema from PR #3.
- Backfills only missing membership rows from the existing tenant `users` store; existing membership records are preserved.
- Adds a SECURITY DEFINER RPC that requires active membership, validates digest/expiry, locks agency then membership, and prevents digest rebinding.
- Worker session creation now calls that RPC, failing closed before returning a cookie if membership is inactive.
- Adds same-transaction, tenant-scoped durable-session revocation when a membership changes from active to non-active.
- Pins the existing owner-bootstrap and user-replacement SECURITY DEFINER RPC search paths.
- Adds Worker and migration static regression tests plus `docs/worker-session-membership-guard.md`.

This is source-level integration only. The migration is unapplied, PostgreSQL concurrency tests have not run, and signed-in multi-tenant E2E is still required. The PR #3 schema/migration chain remains unreconciled and has not been merged wholesale.

## Worker billing integration completed after the initial inventory

PR #20's non-conflicting Worker billing implementation has now been selectively integrated:

- Added `worker-api/billingReadRoutes.js` and its route tests.
- Added a Cloudflare Worker dispatch path for `/api/billing/entitlements`, `/api/billing/subscription`, and GET `/api/billing/ai-ledger`, guarded by `RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED=true`.
- Added tenant-validated `readAiCreditLedger` support to the current guarded `tenantStore` repository. Every returned ledger row is checked against the configured tenant.
- Added Worker routing tests for enabled/disabled feature-flag behavior.
- Added docs and launch gates.

Important limitations:
- The feature flag remains off by default; no Worker deployment or environment setting was changed.
- Cashfree checkout, verification and webhooks remain on the existing API.
- Trial/free-plan writes currently use an isolate-local queue and JSON settings, not a cross-isolate atomic database transaction. Keep the feature disabled until durable RPCs and concurrency tests exist.
- The general Worker API fallback still points to the legacy Render API; this integration does not remove Render.

PR #20 remains open Draft; its changes were selectively ported and it was not merged or closed.

## Core ATS and placement lifecycle integration completed after the initial inventory

The following parent-first source PR increments have been selectively integrated into the main-based branch:

- **PR #53:** audited replacement-guarantee lifecycle and server-stamped case history.
- **PR #55:** candidate CV retention/document API guard.
- **PR #58:** offer document completion workflow and required-document gate.
- **PR #59:** audited interview scheduling and outcomes.
- **PR #61:** candidate consent checks and interview double-booking prevention.
- **PR #70:** transactional candidate submission/pipeline lifecycle and relational persistence.
- **PR #73:** atomic interview persistence, UTC schedule projections and database schedule conflict handling.
- **PR #75:** atomic placement, offer-document and replacement-guarantee persistence.
- **PR #77:** recruiter incentive lifecycle and placement-linked incentive/event ledger.
- **PR #112:** placement/incentive trigger and RPC search-path hardening plus read-only privilege postflight.

The integration includes Node and Worker API lifecycle hooks, UI changes, relational migrations, persistence adapters, regression tests and documentation. Manual merges preserved the previously integrated resume extraction, tenant-store guards, Worker billing ledger reads and session membership RPC.

Important limitations:
- The candidate/interview/placement/incentive migrations are source files only and have not been applied.
- Candidate/client/requirement/recruiter/vendor references in the early relational tables still use workspace record IDs as text; parent-table foreign keys and legacy backfill remain.
- No combined Node test suite, Vite build, lint, PostgreSQL migration/concurrency run or signed-in multi-role E2E has been executed.
- The read-only placement/incentive postflight must be run only after migrations are applied in disposable non-production staging.
- PR #3's divergent `platform_tenants` schema remains unreconciled; the main-based `agencies/workspace_memberships/recruitos_sessions` model is retained.

## Privacy retention and transient API recovery increments

- **PR #62 — Candidate privacy dates and CV review batching:** integrated the canonical `YYYY-MM-DD` parser across browser, local Node API and Worker API; validates consent/retention dates before workspace writes; adds a bounded 1–100 unique-ID consent-withdrawal CV batch endpoint that validates all documents before one document-store write; records privacy-safe deletion audit field names; adds malformed-date, invalid-clock and all-or-nothing batch tests.
- **PR #5 — Transient API recovery:** integrated a bounded retry helper for 429/502/503/504 with capped `Retry-After`, improved setup/session offline error handling, and safe Worker upstream diagnostics that log only the path/status/request identifiers (never query parameters or tokens). The test script now includes `src/*.test.js`.

These are source-level changes. The combined test suite and Vite build have not been run. PR #62 and PR #5 remain open source PRs; they were selectively ported and not merged or closed.

## Consolidation branch progress snapshot

At the latest repository audit, the main-based consolidation PR is **86 commits ahead, 0 behind `main`**, with **88 changed files** (11,009 additions, 256 deletions). Twenty source PR workstreams have been selectively ported or manually reconciled into the branch; source PRs remain open and Draft. The roadmap currently has 25 checked and 29 unchecked checklist entries. These checklist counts are not a feature-completion percentage and do not replace runtime verification.

## Signed backup and AI credit ledger recovery integration

The backup/restore chain has now been selectively integrated through PR #86:

- Owner-only Worker backup export/restore routes are feature-flagged and remain disabled by default.
- Backup v2 binds the normalized tenant ID and full canonical payload with HMAC-SHA-256; restore verifies tenant/signature before reading existing workspace stores or staging files.
- Private documents are re-encrypted into the current tenant storage namespace during restore.
- AI credit restore preflights the import RPC before staging, then imports the bounded ledger array through one tenant-scoped atomic RPC with duplicate idempotency-key and immutable-history conflict checks.
- AI credit export now uses a single transactionally consistent snapshot RPC, bounded to 10,000 rows; the insert trigger, usage/adjustment writers, import RPC and export RPC share the same per-tenant advisory lock.
- The AI ledger is made append-only for runtime roles: UPDATE/DELETE rejected by a fixed-path trigger, RLS enabled, and service_role restricted to SELECT/INSERT. Read-only postflight checks grants and the shared lock contract.
- Worker tests and migration/postflight source tests were added.

Release limitations:
- Backup feature flag remains off; no environment variables or deployment changed.
- Import, append-only and snapshot-export migrations are unapplied.
- Full restore is not a single global transaction: ledger import is atomic, while workspace stores use compensating rollback and private files are staged/cleaned separately.
- A signed-in disposable-tenant export/restore/rollback drill and PostgreSQL concurrency/postflight execution remain mandatory.

## Request-scoped tenant context and login protection

- Integrated the opt-in `X-RecruitOS-Tenant-ID` selector. It is disabled by default, validates/normalizes UUIDs, is rejected for Preview, owner setup, Platform Admin and Cashfree webhooks, and is never treated as authorization.
- Worker resolves tenant context once per request and passes that tenant to all existing native session, workspace, team, settings, billing and backup repositories.
- Every selected-tenant session lookup and store read is scoped by the same tenant UUID; the existing guarded session-creation RPC requires active membership and revokes sessions on membership suspension.
- Preview requests fail closed unless the configured Preview tenant is valid and distinct from the production tenant. Enabled native routes now pass through a fail-closed runtime binding preflight.
- Worker-native login throttling is partitioned by normalized tenant UUID plus source IP. This is isolate-local best-effort state, not a globally coordinated brute-force control.
- Added concurrent two-tenant Worker regression coverage and tenant-scoped login throttle tests.

Release limitations:
- The selector remains disabled by default; no Worker environment bindings were changed.
- Browser tenant switching and UI tenant selection are not implemented by this increment.
- The concurrency tests use deterministic PostgREST mocks and do not prove PostgreSQL RLS or production isolation.
- A disposable two-tenant Supabase staging drill and distributed rate-limit control remain release gates.

## Roadmap-derived remaining release gates

The current roadmap has 24 unchecked checklist entries. Its narrative explicitly says several underlying UI/workflow elements already exist, while production persistence, tenancy, runtime validation, compliance and operational readiness remain. Consolidation must preserve this distinction.

Highest-priority release gates:
1. Reconcile tenant registry and migration chain; prove tenant isolation and active-membership session enforcement in disposable PostgreSQL/Supabase.
2. Rebase/port the tenant foundation selectively; do not merge the 804-ahead/190-behind branch wholesale.
3. Complete Worker-native routing/configuration and remove the Render origin/fallback only after Cloudflare parity and rollback checks.
4. Complete relational read/write parity for CRM, requirements, candidates, interviews, placements, finance, recruiters and vendors; reconcile legacy workspace snapshots before cutover.
5. Complete DPDP consent/retention/privacy request lifecycle and private-file storage/key management.
6. Complete SaaS plan/subscription/entitlement/AI-credit lifecycle and authenticated billing/payment/refund APIs.
7. Validate backup/restore, encrypted document recovery, auditability, accessibility/performance and signed-in multi-role end-to-end journeys.
8. Run full Node tests, Vite build, lint, PostgreSQL migration/rollback/concurrency tests and browser E2E when the CI hold is lifted or an approved isolated local/staging environment is available.

## Safety constraints

- No production/shared Supabase migration or data mutation.
- No production deployment or Render service mutation.
- No real payment credentials, payment capture, refund, or external customer messaging.
- No GitHub Actions dispatch/rerun/retry while CI hold is active; commits on this branch must use `[skip ci]` if they could trigger workflows.
- Keep all work within RecruitOS. Do not use Recruzant AI code, repository or PRD.

## Consolidation acceptance criteria

A workstream is considered integrated only when:
- Its required parent changes are present in the integration branch in dependency order.
- Conflicting migrations and duplicate tables/functions/policies are reconciled.
- Tenant scope and authorization are enforced at the API, database and file-storage boundaries.
- Tests execute successfully in an isolated environment; source assertions alone are not runtime proof.
- Roadmap status is updated from verified evidence.
- A single draft integration PR documents included PRs, deferred PRs, conflicts, migration order and release blockers.

Until those criteria are met, this inventory branch is not a production release candidate.
