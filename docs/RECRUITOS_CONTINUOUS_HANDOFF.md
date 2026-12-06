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


## 2026-12-06 — migration source inventory and environment recheck

### GitHub baseline and PR

- Repository access is healthy; repository is private and the connected RecruitOS GitHub account has push/admin permission.
- Canonical branch `codex/recruitos-clean-consolidation-20261129` was fetched from GitHub. Exact HEAD remains `cd1b014badfa050fdf91e8ed2acec613d41e069b`.
- PR #313 remains Open / Draft / mergeable, head branch `codex/recruitos-phase0-baseline-20261205`, base is the canonical branch. Its pre-run head was `2c1660cfe0726cba198129cee6e5a4ffc46f3ed6`.
- PR #313's exact code-bearing head `495e415c7a3eb4f12170aaba825f65dd934ef799` has two successful Actions runs: RecruitOS CI #47518703879 and Quality checks #47518703869. These results predate the new manifest/handoff commits and do not validate those documentation-only commits.
- PR #313 changed files before this run: handoff, phased plan, one owner-setup migration reconciliation and billing read route tests. No application code was changed in this run.
- Open issue #281 remains the CV-assisted candidate intake and CSV/XLSX import request. Open PR inventory includes the foundation chain; preserve all existing ancestry and draft states.

### Pinned SQL source inventory

- Enumerated `supabase/migrations/` on the exact Phase 0 branch head using the GitHub Contents API.
- Exactly 41 SQL files were returned.
- All 41 filename prefixes are 14 digits, ascending and unique (zero duplicate prefixes).
- Recorded every filename and its Git blob object ID in `docs/RECRUITOS_MIGRATION_SOURCE_MANIFEST.md`.
- Manifest source commit: `2c1660cfe0726cba198129cee6e5a4ffc46f3ed6`; source tree: `336e744dc302f581a7404425795d3c98064cc36a`.
- Manifest commit: `2a9a4464c2f6ed3d79b5cc453190db33c4595c62`.
- This establishes a reproducible inventory only. It does not validate SQL syntax, dependency order, replay, rollback, grants, RLS or runtime behavior.

### Supabase live state — rechecked

- Production project `smabksaqfsnycavanyyv`: `ACTIVE_HEALTHY`, PostgreSQL 17.12, 11 applied migration versions. The live ledger matches the 11 versions listed above in the earlier baseline section.
- Development project `pwgmfghqmujgvofjmyqf`: `ACTIVE_HEALTHY`, PostgreSQL 17.12, zero applied migrations.
- A read-only query against Development `information_schema.tables` returned zero user tables. Development remains blank.
- Development extensions were queried read-only; see current tool result for installed extension inventory. No extension or schema was changed.
- Production Advisor still reports 8 INFO RLS-enabled-without-policy findings and 3 INFO unused-index findings. No grants or policies were modified.

### Work completed

- Added `docs/RECRUITOS_MIGRATION_SOURCE_MANIFEST.md`, containing all 41 ordered migration filenames and their Git blob object IDs, pinned to the exact source commit/tree.
- Updated this handoff with the exact audit evidence and manifest reference.
- No SQL was applied to either Supabase project. No Worker, DNS, secret, provider, payment, Preview route, or Render configuration was changed.
- No Actions rerun was triggered.

### Next safe steps

1. Fetch each of the 41 SQL files at the pinned commit and verify its Git blob ID against the manifest before packaging.
2. Use a disposable local PostgreSQL environment (not Production and not the blank Development project) for ordered replay, rollback and recovery. This automation runtime did not expose a complete local RecruitOS checkout or disposable PostgreSQL, so no replay was attempted.
3. After disposable replay succeeds and is reviewed, prepare a separate PR for applying the approved chain to RecruitOS-Development only.
4. Keep Stable Preview tenant writes disabled until its Supabase URL is demonstrably the isolated Development project and two-tenant authorization is proven.
5. Do not merge PR #313 or initialize Development based solely on the inventory manifest.


## 2026-12-06 — pinned migration manifest verification and fresh infrastructure audit

### Migration manifest verification

- Re-read `docs/RECRUITOS_MIGRATION_SOURCE_MANIFEST.md` from the Phase 0 review branch.
- Queried the recursive Git tree at pinned source commit `2c1660cfe0726cba198129cee6e5a4ffc46f3ed6`; GitHub reported `truncated=false`.
- Compared every manifest filename and 40-character blob ID against the exact tree entries.
- Result: 41 manifest entries, 41 SQL tree entries, 41 exact path/blob matches, zero mismatches, zero unlisted SQL migration files.
- Added `docs/RECRUITOS_MIGRATION_MANIFEST_VERIFICATION.md` in commit `0e1b35b372a9125d06e18f1d83ab18a25d55ea60`.
- This validates only the inventory against the pinned Git tree. It is not SQL syntax, dependency, replay, rollback, or runtime validation.

### Canonical branch and review state

- Canonical handoff-file lookup at `codex/recruitos-clean-consolidation-20261129` returned 404; the durable handoff currently exists on `codex/recruitos-phase0-baseline-20261205`.
- PR #313 remains Open, Draft, unmerged, and mergeable; base is the canonical branch. Do not merge based on the manifest check.
- Open PR search includes #313, #309, #308, #312, #306, #288 and other RecruitOS work. Issue #281 remains open for CV-assisted intake and bulk import. Preserve existing PR ancestry and draft state.

### Fresh Cloudflare read-only settings inspection

Account: RecruitOS Cloudflare account `580d769765b42c5eded0b415a5e7ea02`. Only Worker settings GETs were used; no secret values were requested.

- Production Worker `recruitos`: `SUPABASE_URL` points to `https://smabksaqfsnycavanyyv.supabase.co`; `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`; tenant ID is the Production tenant; document encryption, setup token and Supabase key bindings are typed `secret_text`.
- Stable Preview `recruitos-platform-preview`: `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true`; allowed-origin restriction is configured; preview tenant UUID differs from Production; `RECRUITOS_PREVIEW_SUPABASE_URL` still points to the exact Production project URL. Auth, Workspace and Health flags are true; Billing, Backup, Cashfree, Gemini, local AI and Platform Admin flags are false.
- The two preserved cutover Workers still expose secret-named bindings as `plain_text`; these are synthetic-only and must not be used with customer data.
- No Worker, route, deployment, DNS, traffic or secret was modified.

### Fresh Supabase read-only state

- Production `smabksaqfsnycavanyyv`: `ACTIVE_HEALTHY`, PostgreSQL 17.12, 11 applied migration versions, unchanged from the previously recorded ledger.
- Development `pwgmfghqmujgvofjmyqf`: `ACTIVE_HEALTHY`, PostgreSQL 17.12, zero applied migrations. It remains blank.
- Production Security Advisor: 8 INFO `rls_enabled_no_policy` findings across agencies, ai_credit_ledger, platform_admin_audit_events, platform_admins, platform_workspace_controls, recruitos_sessions, workspace_memberships and workspace_stores. Do not add policies until service-role, function and application access paths have been reviewed.
- No SQL, migration, grant, RLS policy, or data write was executed.

### Validation and blockers

- Git tree inventory verification: PASS (41/41 exact blob matches).
- Local PostgreSQL availability: not established in this automation runtime; no replay or rollback tests were run.
- Full local RecruitOS checkout: not established; no local application tests/build/lint were run.
- Stable Preview remains unsafe for tenant-backed writes because it shares the Production Supabase project.
- Next safe step remains to package exact pinned SQL blobs and run the full chain only in disposable local PostgreSQL. Keep Development blank until replay, rollback and recovery tests pass. Do not alter Production or Cloudflare settings.

### Safety record

- No Production/Development database writes or migrations.
- No Worker/DNS/route/deployment changes.
- No secret values read, logged or committed.
- No paid resources or payment/refund requests.
- No PR merged/closed and no branch deleted.
- No GitHub Actions reruns.
- Render remains untouched as rollback.


## 2026-12-06 — Production migration ledger divergence and live environment recheck

### Newly identified reconciliation blocker

- Re-read the pinned 41-file source manifest and its verification report.
- Re-read the live Production migration ledger directly from Supabase; it contains 11 versions.
- Compared exact 14-digit migration versions. Only `20261118131529` and `20261130084827` occur in both sets. Nine Production ledger versions are absent from the pinned source manifest; 39 manifest versions are absent from the current Production ledger.
- This is a migration-history/provenance divergence, not proof of schema drift or permission to replay. Renames, squashes, superseding migrations or different deployment ancestry may explain it.
- Added `docs/RECRUITOS_PRODUCTION_MIGRATION_LEDGER_RECONCILIATION.md` in commit `387b16c09c64d19bf1db30891fdbe5a7e19791ff`. It records the exact comparison and safe recovery requirements. No SQL was run.

### Fresh live state

- Production `smabksaqfsnycavanyyv`: `ACTIVE_HEALTHY`, PostgreSQL 17.12, 11 migration versions.
- Development `pwgmfghqmujgvofjmyqf`: `ACTIVE_HEALTHY`, PostgreSQL 17.12, zero migrations.
- Production Supabase Advisor: 8 INFO RLS-enabled-without-policy findings and 3 INFO unused-index findings.
- Cloudflare RecruitOS account settings were re-read via GET for all four Workers. Production `recruitos` still has legacy fallback flag `false` for the disable setting (fallback remains enabled); its Supabase URL targets Production. Stable Preview still has fallback disabled but its Supabase URL is the exact same Production URL; its Preview tenant UUID is different, and its separate Production tenant reference is also configured. Auth, Workspace and Health flags are enabled; billing, backup, Cashfree and AI flags are disabled. The two cutover Workers retain synthetic-only configurations with secret-named bindings typed as plain text. No secret values were requested or read.
- No Worker configuration, deployment, route, DNS or traffic was changed.

### Next actions

1. Recover the nine Production-only migration versions from RecruitOS-owned history, tags or backup artifacts and pin exact blob IDs.
2. Explain the 39 source-only versions through SQL/dependency and lineage review; do not assume they should all be applied.
3. Compare schema/catalog state only after constructing a provenance-backed candidate chain and replaying it in disposable PostgreSQL.
4. Keep Development blank and Stable Preview non-write-capable until replay/rollback passes and Preview points to isolated Development Supabase.
5. Continue preserving Render until all production cutover gates pass.

### Validation and safety

- Exact set comparison: 2 shared versions, 9 Production-only versions, 39 source-only versions.
- Production and Development project status/migration lists: read-only checks only.
- Cloudflare four-Worker settings: GET only.
- No local SQL replay, rollback, application tests, build or lint were run; no complete local checkout/disposable PostgreSQL was available.
- No database writes/migrations, Worker/DNS changes, secret retrieval, paid resources, Actions reruns, PR merges or branch deletions. Render unchanged.
