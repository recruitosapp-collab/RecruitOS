# RecruitOS Continuous Handoff

Date: 2026-12-06
Repository: `recruitosapp-collab/RecruitOS`
Workstream: Platform Foundation
Scope: RecruitOS only.

## Current Git baseline

- Canonical branch: `codex/recruitos-clean-consolidation-20261129`
- Canonical HEAD: `cd1b014badfa050fdf91e8ed2acec613d41e069b`
- Current Phase 0 review branch: `codex/recruitos-phase0-baseline-20261205`
- Current Phase 0 PR: #313, Draft / Open / unmerged.
- PR #313 head: `495e415c7a3eb4f12170aaba825f65dd934ef799`.
- PR #313 base SHA: `cd1b014badfa050fdf91e8ed2acec613d41e069b`.
- Repository default branch is `main`; it is not the clean integration baseline.
- Repository is private; authenticated RecruitOS GitHub connection has admin/push access.

## Latest CI evidence

At the exact PR #313 head `495e415c7a3eb4f12170aaba825f65dd934ef799`:

- RecruitOS CI run [47518703879](https://github.com/recruitosapp-collab/RecruitOS/actions/runs/47518703879): npm ci, npm test, production build and lint completed successfully.
- Quality checks run [47518703869](https://github.com/recruitosapp-collab/RecruitOS/actions/runs/47518703869): dependency installation, tests, production build and lint completed successfully.
- This supersedes the earlier historical 880/881 test result on the older PR #313 head.
- No new Actions run was triggered during this handoff update.

## Supabase environments — fresh read-only inspection

### Production

- Project: `smabksaqfsnycavanyyv` (RecruitOS).
- Region: `ap-south-1`; PostgreSQL 17.12; status `ACTIVE_HEALTHY`.
- Applied migration ledger contains 11 versions:
  `20261118131529`, `20261120093942`, `20261120094115`, `20261120095807`, `20261124092324`, `20261124094010`, `20261124115813`, `20261124121244`, `20261125063529`, `20261125063811`, `20261130084827`.
- The two Cashfree migrations `20261125063529` and `20261125063811` are already applied. Preserve them; do not replay or reconstruct their SQL against Production.
- A read-only catalog query observed eight public tables. Previous Advisor evidence reports eight INFO findings for RLS-enabled tables without policies and three INFO unused-index findings. Reassess grants and SECURITY DEFINER/application paths before any policy change.

### Development

- Project: `pwgmfghqmujgvofjmyqf` (RecruitOS-Development).
- Region: `ap-south-1`; PostgreSQL 17.12; status `ACTIVE_HEALTHY`.
- Fresh migration-list query returned zero migrations.
- Read-only catalog query returned zero public tables.
- No SQL has been applied to Development. Keep it blank until the complete ordered chain has unique versions and has passed disposable PostgreSQL replay/rollback.

## Cloudflare — fresh read-only settings inspection

Account: RecruitOS Cloudflare account `580d769765b42c5eded0b415a5e7ea02`.

### Production Worker `recruitos`

- Supabase URL resolves to Production project `smabksaqfsnycavanyyv`.
- Production tenant reference is configured.
- `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`.
- No production environment marker was verified in the current settings inspection.
- Secret binding types were inspected without retrieving secret values.

### Stable Preview Worker `recruitos-platform-preview`

- `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true`.
- `RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE=true`.
- Preview tenant UUID differs from Production tenant UUID.
- Critically, `RECRUITOS_PREVIEW_SUPABASE_URL` is exactly the same Production Supabase URL: `https://smabksaqfsnycavanyyv.supabase.co`.
- Auth, Workspace and Health route bindings are present/enabled in the recorded configuration; higher-risk billing, Cashfree, backup and AI routes remain disabled in the earlier route audit.
- Different tenant UUIDs do not prove database isolation. No tenant-backed writes or E2E are authorized.

### Preserved cutover Workers

- `recruitos-cutover-pr188-20261128-run11`
- `recruitos-cutover-staging-20261128-r11`

Earlier settings inspection found secret-named bindings typed as `plain_text` on these synthetic-only Workers. Do not use them with customer data or promote them. No configuration, route, deployment, DNS or traffic was changed during this run.

### PR branch Preview

PR #313 has an automatic Cloudflare preview bot record for commit `495e415`:
- Deployment: `c9e00ff5-6b54-430a-ab97-23dea4030d26`.
- URL: `https://c9e00ff5-recruitos.recruitos-app.workers.dev`.
- This is CI integration evidence only; no request/smoke test was sent and it is not evidence of isolated DB access.

## Migration and package baseline

PR #313 records 41 SQL migration files on the clean baseline with zero duplicate 14-digit version prefixes. It corrects the duplicate owner-setup filename to `20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql`, matching the already-recorded Production version; the SQL body is unchanged. The same filename correction was recorded on the Candidate Intake branch.

Phase 0 requires full ordered disposable PostgreSQL replay and rollback before applying any migration to Development. Production must never be used for migration validation.

## Open foundation PRs

- #313 Phase 0 baseline and phased plan — Draft; exact-head CI green, but DB replay and environment isolation gates remain.
- #309 Preview write guard — Draft; stacked dependency must be respected.
- #308 disposable billing PostgreSQL verifier — Draft.
- #312 Cashfree webhook fail-closed hardening — Draft and stacked on billing ancestry.
- #306 refund terminal-outcome control — Draft.
- #288 private document persistence — Draft.

Other open PRs returned by the current search include #311, #310, #307, #305, #304, #303, #302, #301, #300, #299, #298, #297, #296, #295 and #294. Preserve ancestry and review status; do not blind merge.

Open issue #281 concerns CV-assisted candidate creation and CSV/XLSX bulk import. Acceptance explicitly requires isolated tenant Preview, private CV storage and confirmation before persistence.

## Work completed in this run

- Reconnected to the RecruitOS GitHub integration and verified the repository, canonical branch, PR #313 and exact CI evidence. Earlier 404/422 responses were transient connector failures; the repository is present and accessible now.
- Verified Production and Development Supabase project health, migration ledger and Development's zero-table/zero-migration state using read-only queries.
- Read Cloudflare Worker settings and only non-secret plain-text environment values needed to compare Supabase URLs and tenant references. No secret values were read.
- Added this durable handoff to the Phase 0 review branch because the file did not exist at that branch path. No application code, schema, Worker or deployment was changed.

## Next actions — ordered

1. Recover the complete source ZIP and ordered SQL package for exact baseline commit `495e415c7a3eb4f12170aaba825f65dd934ef799`; include file manifest and environment-name-only README.
2. Verify all 41 migration files and replay the complete chain in disposable PostgreSQL, including rollback/recovery tests. Do not use Production or the blank Development project for this validation.
3. Only after disposable replay passes, reconcile Development migration ledger and apply the approved ordered chain to the isolated Development project under a separate reviewed change.
4. Prove Preview uses the Development project and a distinct tenant/workspace identity before enabling any write-capable route. Until then Stable Preview remains non-write-capable for tenant workflows.
5. Verify tenant boundaries, existing-password compatibility, private document round-trip, backup/restore and rollback using isolated test data.
6. Resolve Production fallback/environment marker and synthetic cutover Worker binding defects only through separately reviewed operational changes.
7. Preserve Render rollback until all Production cutover gates pass.

## Safety record

- No Production or shared Preview database writes/migrations.
- No Development SQL writes or schema changes.
- No Worker settings, deployments, routes, DNS or traffic changes.
- No secret values retrieved, logged or committed.
- No payment/refund/provider requests.
- No paid resources created.
- No PR merged/closed and no branch deleted.
- No GitHub Actions rerun triggered.
- Render remains untouched and available as rollback.
