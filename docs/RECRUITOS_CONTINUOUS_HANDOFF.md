# RecruitOS Continuous Handoff — Platform Foundation

Last reviewed: 2026-11-30 20:59 IST
Repository: `recruitosapp-collab/RecruitOS`
Workstream: Platform Foundation

## Canonical source and review branch

- Canonical working branch: `codex/recruitos-clean-consolidation-20261129`
- Canonical HEAD at review-branch creation: `cd1b014badfa050fdf91e8ed2acec613d41e069b`
- Production branch remains `main`; its last verified base SHA is `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- This handoff and migration-history correction are isolated on `codex/platform-foundation-migration-ledger-reconcile-20261130`.
- No canonical ref, Production ref, PR merge, or deployment was changed in this increment.

## Completed in this increment — source-only migration reconciliation

The canonical migration directory contained 41 SQL files but only 40 unique 14-digit version prefixes. Two files shared `20261130100000`:

- `20261130100000_recruitos_ai_entitlement_period_fail_closed.sql`
- `20261130100000_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql`

The live Supabase migration ledger reports the owner-setup reconciliation as already applied at version `20261130084827` with name `recruitos_preview_atomic_owner_setup_rpc_reconcile`. The matching source migration is therefore renamed to:

`20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql`

The SQL body is retained unchanged. A read-only live function inspection confirmed:

- Signature: `recruitos_bootstrap_workspace_owner_with_audit(uuid,jsonb,jsonb,jsonb)`
- `SECURITY DEFINER`
- `search_path=public, pg_temp`
- Execution denied to `anon` and `authenticated`
- Execution permitted to `service_role`

The migration uniqueness test now also asserts that the owner-setup reconciliation filename matches the already-applied migration ledger version. No database migration was applied.

## Verification actually performed

- Node.js v22.16.0.
- A temporary synthetic migration-directory fixture containing all 41 canonical migration filenames, with the one source rename applied.
- `node --test server/migrationVersionUniqueness.test.js` against that fixture: **2/2 passed** (unique prefixes; applied owner-setup version retained).
- Read-only Supabase project, migration ledger, development-branch list, security/performance/health issue checks, table RLS/grant inventory, and owner-setup function metadata were inspected.
- This was not a full repository test run, PostgreSQL migration replay, or SQL parser validation.

## Current Supabase boundary

- Project: `RecruitOS` (`smabksaqfsnycavanyyv`), region `ap-south-1`, status `ACTIVE_HEALTHY`.
- Supabase development branches: 0.
- Applied migration ledger entries: 11; owner reconciliation version `20261130084827` is present.
- Eight public tables currently have RLS enabled, no policies, and `FORCE ROW LEVEL SECURITY` disabled. Read-only grant inspection showed table privileges only for `service_role`; do not treat this as proof of tenant isolation.
- Stable Preview and Production have previously been observed using the same Supabase project. Until a genuinely isolated Preview database is available and tenant isolation is proven, do not perform write-capable Preview E2E, apply migrations, or enable database-dependent Preview routes.
- Supabase issue checks returned no warning-level findings in the current query; this does not replace application-level tenant-isolation tests.

## Cloudflare and release posture

- Canonical `wrangler.preview.jsonc` targets `recruitos-platform-preview`, disables legacy fallback, and keeps Platform Admin, billing, backup, Cashfree, Gemini and local-AI routes disabled.
- It requires a production-tenant reference for tenant-backed Preview readiness.
- `.github/workflows/recruitos-preview-deploy.yml` is `workflow_dispatch` only and explicitly deploys only from the canonical branch after `npm ci`, tests, lint and build; it then checks homepage, edge health, API health and non-secret config diagnostics.
- CI and Quality workflows run on pull requests and pushes to `main`. A new PR therefore consumes Actions runner capacity.
- Recent Cloudflare bot comments on existing PRs show branch Preview deployments under the `recruitos/production/previews` service. The latest inspected PR #286 deployment was commit `6501d7006e942b753e978912dbb8a17d08dab5eb`, URL `https://5687c481-recruitos.recruitos-app.workers.dev`. This is a branch Preview, not the stable Preview Worker.
- The connected Cloudflare account dashboard/API was not available in this execution. The stable Preview live version and live HTTP health were not independently re-read. Do not claim a deployment from this handoff.

## Open PR dependency map reviewed

- PR #188: open Draft integration PR targeting `main`, head `4eb618f521d1a27c8f26f8987e486da5af175876`.
- PR #276 → #277 → #278 → #279: stacked Data Migration / AI-Billing / Cashfree chain. Re-check each base SHA against the current parent before integrating; do not merge the chain wholesale.
- PR #280: separate webhook-claim branch based on the same older integration line; reconcile its base before considering it.
- PR #282 Candidate Intake, #284 Billing Preview, and #285 reporting regressions target the canonical branch directly and remain separate Draft review items.
- PR #286 owner-authorization/billing guard targets the PR #284 billing branch, not canonical. Its head also contains a billing-specific copy of this handoff path. Reconcile document content before any integration to avoid overwriting either workstream's handoff.
- The current open issue search returned #281, Candidate CV-assisted intake and CSV/Excel bulk import. Its isolated-Preview acceptance gate remains blocked.

## Next Platform Foundation priorities

1. Review the migration rename and handoff branch; open a Draft PR only when the branch-preview/Actions consequences are acceptable.
2. Reconcile every source migration against the 11 applied ledger entries, without applying anything to the shared database.
3. Obtain an already-available isolated Preview database without creating paid resources.
4. Validate all source-only billing, backup/restore, Platform Admin and AI migrations in disposable PostgreSQL, including chronological replay and rollback.
5. Prove two-tenant isolation, owner/session authorization, existing-password compatibility, private document encryption and restore/rollback.
6. Reconcile PR #276–#280 dependency bases and preserve their distinct diffs; do not blindly merge PR #188's 401-commit line into canonical.
7. Run focused local tests, then full `npm test`, lint and Vite build when a real checkout/dependency environment is available. Conserve GitHub Actions quota.
8. Deploy only complete verified artifacts through the single stable Preview workflow after database isolation gates pass.
9. Keep Production Worker, Production database, DNS and Render unchanged until explicit release approval and all rollback gates pass.

## Safety and spend

- No Production or shared Supabase writes.
- No migrations or RLS changes.
- No Cloudflare Worker, DNS, or Render changes.
- No real payments/webhooks.
- No secrets or customer data in commits.
- No paid resources created.
- New spend: **$0**.


## Migration drift inventory added

- Read-only source-versus-ledger matrix: [`docs/RECRUITOS_MIGRATION_LEDGER_RECONCILIATION.md`](RECRUITOS_MIGRATION_LEDGER_RECONCILIATION.md).
- The owner-bootstrap reconciliation migration now uses the already-applied ledger version `20261130084827`; its SQL body is unchanged.
- Remaining applied/source version and basename mismatches are documented as unresolved. They are not automatically renamed because source-body equivalence has not been proven.
- Local synthetic fixture test result: 2/2 passed. Full repository tests and PostgreSQL replay remain unrun.


## Latest branch validation and review posture

- The migration uniqueness test's regex is the intended single-backslash JavaScript digit class (`\\d` in the serialized API representation; source uses `\d`).
- Re-ran the exact two-test logic with Node.js v22.16.0 against a synthetic directory fixture containing all 41 canonical migration filenames with the owner migration renamed: **2/2 passed**.
- Latest review-branch test correction commit: `d15ef49bc61822e330649d372a02d9120e0f8b30`.
- The review branch is intentionally not opened as a PR in this increment: canonical `ci.yml` and `quality.yml` both run on `pull_request`, while existing PR comments show that Cloudflare branch Preview deployments are also triggered under the `recruitos/production/previews` service. A branch-only commit avoids consuming Actions quota or creating another branch Preview before the deployment trigger is reviewed.
- No local RecruitOS checkout or dependencies are available; this fixture run is not a full repository test. No SQL parser or disposable PostgreSQL replay was available.


## Exact review-branch commits

- Initial atomic source reconciliation: `acd3836d634820fcb4db4b09d36b6c262265eb6f`.
- Migration ledger matrix: `0f0aa4b83da3cd23d249a3779a6f7cd2080dd721`.
- Handoff link update: `d48bc3723f554c9237dd31dca1c0b64e377186c0`.
- Corrected migration test regex: `d15ef49bc61822e330649d372a02d9120e0f8b30`.
- Validation evidence update: `b0a153bc8a01a9791b57b6aef1d6f8dcac89c951`.


## Fresh Platform Foundation postflight and audit tooling — 2026-11-30 23:56 IST

### Branch and review state
- Canonical working branch remains codex/recruitos-clean-consolidation-20261129 at cd1b014badfa050fdf91e8ed2acec613d41e069b; no canonical ref update was made.
- This review branch started at d2e0ced6ec6bd12ae7602a22d22a26f01c29c459, six commits ahead of canonical and zero behind. This increment is committed here only; no PR was opened to avoid another PR-triggered Actions/branch-Preview run.
- PR #287 is an open Draft successor to PR #286 and is based on the billing-owner-read-draft-catalogue-guard branch, not canonical. PR #282 remains Draft for Issue #281; legacy BIFF8 .xls is explicitly unsupported. No PRs were merged or closed.

### New source-only foundation work
- Added scripts/audit-migration-ledger.mjs, a deterministic read-only comparison of migration filenames against a checked-in metadata-only snapshot from Supabase list_migrations.
- Added scripts/fixtures/recruitos-applied-migration-ledger-2026-11-30.json with the 11 applied version/name pairs observed from the RecruitOS project. The fixture contains no rows, customer data, credentials or secrets.
- Added npm scripts db:migration-audit and db:migration-audit:strict. The default audit reports known drift without connecting to Supabase. Strict mode exits non-zero until every applied entry has an exact source match.
- Added server/migrationLedgerAudit.test.js for exact matches, version/name drift, the legacy recruitos_ prefix alias, unresolved history, duplicate source versions, malformed files/ledger entries and source-only filenames.
- Read-only catalog inspection found two legacy SECURITY DEFINER Cashfree functions with search_path=public. Their exact signatures are recruitos_add_cashfree_pending_payment(uuid,jsonb) and recruitos_finalize_cashfree_payment(uuid,text,text,timestamptz,jsonb,jsonb). Only service_role can execute them; anon/authenticated cannot. The public schema denies CREATE to anon, authenticated and service_role; only postgres has CREATE.
- Added source-only migration 20261130160000_recruitos_legacy_cashfree_search_path_hardening.sql. It conditionally sets search_path to pg_catalog, public, pg_temp for those exact functions only when present. It does not rewrite bodies, alter grants, change rows or touch payment state. It is skipped on a clean replay if the legacy functions are absent.
- Added server/cashfreeLegacyFunctionSearchPath.test.js to pin exact signatures, conditional existence checks and the no-data/no-grant/no-body-change boundary.

### Local verification actually run
- Node.js v22.16.0 in a temporary synthetic repository fixture containing all 42 verified migration filenames (41 previous files plus the new source-only migration). No repository checkout or SQL execution was used for this fixture.
- node --test server/migrationLedgerAudit.test.js server/cashfreeLegacyFunctionSearchPath.test.js server/migrationVersionUniqueness.test.js: 11/11 passed.
- npm run db:migration-audit: exit 0 with warnings; 42 source SQL filenames and 11 applied ledger entries; exact=2, name/version drift=5, normalized-name/version drift=2, source_not_found=2, duplicate prefixes=0, malformed source names=0.
- The two unresolved applied ledger names are recruitos_cashfree_worker_payments and recruitos_cashfree_worker_payment_fix. Do not rename or recreate their history until the original applied migration bodies and actual database objects are identified.
- 40 source version prefixes are absent from the applied snapshot; this includes seven known name-matched version drifts and does not mean all 40 files should be applied. 33 source filenames have no applied-ledger name match.
- npm run db:migration-audit:strict intentionally exited 1 because nine applied ledger entries are not exact source matches. This is a release gate, not a test failure.
- This was a focused synthetic-fixture Node run, not the full repository npm test, lint, Vite build or PostgreSQL migration replay.

### Fresh live Supabase evidence — read-only
- RecruitOS project smabksaqfsnycavanyyv is ACTIVE_HEALTHY in ap-south-1. Applied migration ledger count=11; development branches=0.
- Eight public tables exist and have RLS enabled. The read-only policy query returned no public policies. The table-grant query showed service_role grants only; anon/authenticated have no direct public-table grants.
- The two legacy Cashfree SECURITY DEFINER functions above have EXECUTE denied to anon/authenticated and granted to service_role. Both currently have search_path=public; the new conditional hardening migration is source-only and unapplied.
- No SQL, DDL, DML, migration, RLS or grant operation was executed.

### Fresh Cloudflare state — read-only
- Authenticated Cloudflare connection identity is the RecruitOS account. Worker inventory includes recruitos, recruitos-platform-preview and two preserved cutover/staging workers: recruitos-cutover-pr188-20261128-run11 and recruitos-cutover-staging-20261128-r11. None were deleted or modified.
- Stable Preview Worker recruitos-platform-preview has deployment 8ca3ae70-cf15-4cff-895f-21ca921fd4fa, 100% traffic to version 73d019df-cc4e-4f6d-9c8c-82e3191fce39, created 2026-11-30T09:17:59Z. This is deployment metadata evidence; no live HTTP health request was made.
- Preview RECRUITOS_PREVIEW_SUPABASE_URL and Production SUPABASE_URL resolve to the same host smabksaqfsnycavanyyv.supabase.co. Preview and Production tenant IDs differ, but this is not database isolation.
- Preview flags currently read: auth=true, workspace=true, health=true, legacy fallback disabled=true; backup, billing, Cashfree, Gemini, AI generation, local AI compatibility and Platform Admin=false. No flag was changed. Do not perform write-capable Preview E2E while the database project is shared.
- No secret values were read; only binding names/types and non-secret flag values were inspected.

### Next actions
1. Find and compare the historical source for the two applied Cashfree ledger entries before any further migration filename changes.
2. Obtain an already-available isolated Preview database without creating paid resources; current Supabase development branch count is zero.
3. Run the complete chronological migration set in disposable PostgreSQL, including the new conditional legacy Cashfree search_path migration, then prove rollback.
4. Reconcile the PR #276–#280 dependency chain and the PR #286→#287 billing chain against canonical without blind merges.
5. Keep all database-dependent Preview routes gated for writes; keep Production Worker, database, DNS and Render unchanged.

### Safety
- No Production or shared Supabase writes/migrations; no Cloudflare Worker/config/secret/DNS change; no Render operation; no payment or provider call; no paid resource.
- New spend: $0.

## Exact commit checkpoint and preserved Workers — 2026-11-30

- Migration audit and conditional legacy Cashfree search_path implementation: commit 55ae62afb4a2d9b99267e452ba7b800f4e1c2510 (parent d2e0ced6ec6bd12ae7602a22d22a26f01c29c459).
- Review branch remains codex/platform-foundation-migration-ledger-reconcile-20261130, based directly on canonical codex/recruitos-clean-consolidation-20261129; canonical remains unchanged.
- Cloudflare inventory also contains recruitos-cutover-pr188-20261128-run11 and recruitos-cutover-staging-20261128-r11. Only their existence was inventoried; their code, configuration, data and rollback value have not yet been audited. Preserve both; do not delete until that audit is recorded.
- Latest live Worker settings confirm Preview auth/workspace/health flags are enabled while Preview and Production use the same Supabase project URL. Tenant IDs differ but do not prove database isolation. No write-capable Preview test or flag change was performed.

### Preview tenant-reference configuration detail
- Stable Preview binding RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE is true. A distinct RECRUITOS_PREVIEW_TENANT_ID is configured, and the Preview setup-token and Supabase-secret bindings are present; secret values were not read.
- The Preview Supabase URL still equals Production SUPABASE_URL. The tenant-reference requirement and distinct tenant UUID do not create database isolation; write-capable testing remains blocked.