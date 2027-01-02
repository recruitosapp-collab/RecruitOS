### Exact branch SHA follow-up — 2026-12-18 20:24 IST
The eight alternative branch heads were independently self-compared and pinned in the exception ledger; see the exact SHA list at the top of that ledger. This avoids relying on branch names alone. The comparison metrics above were against candidate application snapshot `a9fbd0d...`.

---

## Automation run 11 — fresh connected-GitHub audit (2026-12-18 20:24 IST)

- Repository: `recruitosapp-collab/RecruitOS`; branch inventory freshly paginated to terminal empty page: **330 unique branches**, including candidate and **329 alternatives**.
- Candidate: `codex/recruitos-clean-consolidation-20261129`; exact live branch HEAD and PR #321 head SHA at audit start: `a9fbd0d4ede1b27f78fe0a895dee7ff5efbb0347`. PR #321 is Open/Draft/unmerged, base `development`, mergeable=false; 467 commits and 202 changed files.
- Application-source snapshot immediately before the two documentation-only commits: `e49376c52b765ff8c5fa76cc2d5264ae23c86099`. Compare `e49376c...a9fbd0d...` confirms exactly 2 commits and only these 2 changed paths: `docs/RECRUITOS_BASELINE_EXCEPTION_LEDGER_20261216.md` and `docs/RECRUITOS_CONTINUOUS_HANDOFF.md`.
- Candidate vs `main`: **467 ahead / 1 behind**; vs `development`: **467 ahead / 48 behind**. Common merge base for both: `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths in each comparison. Candidate remains the inspected coverage-leading baseline, but this is not proof of global superiority across all 329 alternatives.
- PR inventory freshly partitioned by non-overlapping creation dates: open counts 17 + 63 + 76 + 56 + 39 + 14 + 16 + 7 = **288 open**; closed search returned **32**. Prior verified closed split: 20 merged and 12 closed-unmerged; total PR census **320**. PR #321 was fetched directly and its head SHA matched the candidate at audit start.
- Eight previously unregistered alternatives compared against candidate; all comparisons returned full file metadata without a too-large flag:
  - `codex/data-migration-xlsx-xml-boundaries-20261129-r9`: 767 ahead / 467 behind; merge base `b714c7a...`; 284 paths, 57 SQL, 99 test/spec.
  - `codex/data-portability-worker-import-export-20261128-r1`: 623 / 467; merge base `b714c7a...`; 266 paths, 53 SQL, 91 test/spec.
  - `codex/document-save-encryption-preflight-20261201`: 25 / 272; merge base `cd1b014...`; 5 paths, 0 SQL, 2 test/spec.
  - `codex/dpdp-authenticated-privacy-api`: 45 / 467; merge base `b714c7a...`; 14 paths, 1 SQL, 4 test/spec.
  - `codex/dpdp-privacy-request-management-ui`: 48 / 467; merge base `b714c7a...`; 19 paths, 1 SQL, 5 test/spec.
  - `codex/dpdp-privacy-request-persistence`: 29 / 467; merge base `b714c7a...`; 10 paths, 1 SQL, 3 test/spec.
  - `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127`: 205 / 467; merge base `b714c7a...`; 119 paths, 11 SQL, 44 test/spec.
  - `codex/finance-register-ui-server-pagination-20261128`: 336 / 467; merge base `b714c7a...`; 204 paths, 45 SQL, 75 test/spec.
- Run-level exception triage (review flags, not proof of semantic uniqueness; categories may overlap): **critical 5; useful 3; duplicate/superseded proven 0; conflict/blocked flags 3; irrelevant/obsolete certified 0**. Critical review: XLSX XML boundary validation, document-save encryption preflight, authenticated DPDP API, DPDP persistence, worker route/tenant parity. Useful: data portability worker import/export, DPDP management UI, finance register pagination. Conflict/blocked: overlapping XLSX/import-export migration contracts; DPDP API/persistence/UI schema-route overlap; finance register's 45 SQL paths and production workflow changes require dependency and deployment-boundary review. No recovery PR created because patch-level equivalence, dependency ordering and test evidence are not yet sufficient.
- Exact candidate-head CI at `a9fbd0d...`: combined statuses **0**; pull_request workflow runs **0**; push workflow runs **0**. Fresh tests/build/lint not run. PostgreSQL 17 ordered replay/rollback and RLS/ACL/SECURITY DEFINER catalog validation not run. Filename/test-path counts are not execution evidence.
- Migration coordination: reconcile the candidate's migration manifest/applied ledger and all 41 previously inventoried SQL migrations; prioritize disposable PostgreSQL 17 replay/rollback, source-manifest idempotency, tenant/owner revocation, attachment compensation, XLSX bounds, and DPDP request persistence. Existing #315/#318 backup correction alternatives, #316 owner-bootstrap and #317 Cashfree remain review gates. No Production/shared Supabase access/write.
- Cumulative historical comparison count is not promoted in this run: earlier ledger counts conflict. Eight exact branch references above are newly recorded; reconcile prior branch-name register before publishing a cumulative percentage.
- Safety: no merge, direct push to `main`/`development`, force-push, branch deletion, deployment, Production/shared Supabase write, payment, DNS or secrets/configuration change. Original branches, PRs, worktrees, backups and history remain intact.

---

> **Current authoritative status — 2026-12-18 14:26 IST:** Candidate `codex/recruitos-clean-consolidation-20261129`, exact live branch/PR #321 HEAD `89559b8b7901874a873a239091902a7d91f596c3`; application comparison snapshot `ff8501ce3d0fa42df5a32497ceb59d7912b14f95`; PR #321 Open/Draft/unmerged to `development`. Fresh branch pagination: 330 unique branches (329 alternatives). Candidate vs main 456 ahead/1 behind; vs development 456 ahead/48 behind; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths. Open PR search capped at 100; closed search returned 32, so the previous 288-open census is not newly certified. Eight comparisons executed; four new branch names registered. This run: critical 3, useful 1, duplicate proven 0, conflict/blocked 2, obsolete certified 0. Exact-head combined statuses 0, pull_request runs 0, push runs 0; tests/build/lint and PostgreSQL replay/rollback not run. See dated run below; cumulative branch-comparison percentage is intentionally not claimed until conflicting historical ledger counts are reconciled.

> **Current authoritative status — 2026-12-18 06:27 IST:** Candidate `codex/recruitos-clean-consolidation-20261129` at exact live PR #321 HEAD `7005711f2fa5d8f1cd3e1e704b5d1b428d1c381a`; PR #321 Open/Draft/unmerged to `development`; 330 branches / 329 alternatives; 190/329 full-name traceable alternative comparisons (139 remain unregistered); 441 ahead/1 behind `main`, 441 ahead/48 behind `development`; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths. Exact-head combined statuses 0; pull_request runs 0; push runs 0; tests/build/lint and PostgreSQL replay/rollback not run. Last complete PR census: 320 (288 open, 20 merged, 12 closed unmerged); current broad open search capped at 100, so 288 is not newly re-certified. See latest dated run section below. Older status lines are historical only.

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

## 2026-12-06 — scheduled run 11: exact current-state reconciliation

### GitHub and PR state

- Repository recruitosapp-collab/RecruitOS is accessible; repository ID 1462361430, private, connected RecruitOS account has admin/push permissions.
- Canonical branch codex/recruitos-clean-consolidation-20261129 exists. Its last recorded verified HEAD remains cd1b014badfa050fdf91e8ed2acec613d41e069b; this run confirmed the branch name exists but did not retrieve its current ref SHA independently.
- PR #313 remains Open, Draft, unmerged, mergeable; base is the canonical branch at cd1b014badfa050fdf91e8ed2acec613d41e069b. Current head SHA is 5e8fba9e8c016f16d15082060ca860d6b819633a (supersedes earlier 495e415/52e3d9 references in this handoff). The PR description's last exact code-bearing CI evidence remains for 495e415; no new CI evidence was established for 5e8fba9.
- PR #308 (disposable PostgreSQL verifier), #309 (Preview write guard), and #312 (Cashfree webhook hardening) remain open in the current PR inventory; preserve their Draft/stacked ancestry. Issue #281 remains the recorded candidate-intake issue. The search returned 50 open PR entries; this is the bounded inventory returned, not proof no further pages exist.

### Fresh Cloudflare read-only settings audit

RecruitOS account 580d769765b42c5eded0b415a5e7ea02; GET-only settings calls. Secret values were not requested.

- Production Worker recruitos: deployment 4146ca2d-2405-4c8d-a228-719352364bbf, version 825ce64e-25af-46d6-b423-0546b0b0b0b8; RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false; Supabase URL points to Production project smabksaqfsnycavanyyv; tenant ID is Production tenant. Encryption/setup/Supabase credential bindings are typed secret_text.
- Stable Preview Worker recruitos-platform-preview: deployment 8ca3ae70-cf15-4cff-895f-21ca921fd4fa, version 73d019df-cc4e-4f6d-9c8c-82e3191fce39; legacy fallback disabled; Preview origin restriction present; Preview tenant UUID differs from Production; Preview Supabase URL still points to the Production project. Runtime settings currently have Auth=true, Workspace=true, Health=true; Billing, Cashfree, Backup, Gemini, local AI and Platform Admin flags are false. Different tenant IDs do not establish database isolation. Auth/Workspace route exposure while the database is shared is an operational safety blocker; no request or configuration change was made in this run.
- The two preserved cutover Workers were queried for settings; secret binding values were not requested. Treat prior synthetic/plain_text binding finding as unresolved and do not promote them.
- No Worker settings, deployments, routes, DNS, traffic or secrets were modified.

### Fresh Supabase state

- Production project smabksaqfsnycavanyyv: ACTIVE_HEALTHY, PostgreSQL 17.12; migration ledger still has 11 versions: 20261118131529, 20261120093942, 20261120094115, 20261120095807, 20261124092324, 20261124094010, 20261124115813, 20261124121244, 20261125063529, 20261125063811, 20261130084827.
- Development project pwgmfghqmujgvofjmyqf: ACTIVE_HEALTHY, PostgreSQL 17.12, zero applied migrations. Keep blank.
- Current Production Advisor: 8 INFO RLS-enabled-without-policy findings across agencies, ai_credit_ledger, platform_admin_audit_events, platform_admins, platform_workspace_controls, recruitos_sessions, workspace_memberships and workspace_stores; 3 INFO unused-index findings. No grants, policies or schema changed.
- Reconciliation report remains valid for the pinned source manifest: only 2 of 11 Production versions are present in that 41-file manifest; 9 Production-only and 39 source-only versions remain unexplained. This is provenance divergence, not proof of schema drift.
- No SQL/data/migration writes were made to Production or Development.

### Work performed and validation

- Re-fetched the existing continuous handoff and migration reconciliation report; confirmed the current PR head had advanced to 5e8fba9 while the handoff's top-level PR-head field still recorded 495e415. This section corrects the chronological record without rewriting earlier historical evidence.
- No safe local RecruitOS checkout or disposable PostgreSQL environment was exposed in this runtime. No SQL replay, rollback, application tests, build or lint were run.
- No new code patch was created because the next migration task requires exact historical SQL provenance and a disposable PostgreSQL execution environment; fabricating or guessing missing migrations would be unsafe.

### Immediate next actions

1. Recover exact SQL/blob provenance for the nine Production-only versions from RecruitOS-owned commits, tags or backup artifacts; explain all 39 source-only versions and the rename/squash lineage before defining an authoritative chain.
2. Obtain the exact 41 source blobs at the pinned commit, validate and replay only in disposable local PostgreSQL; run rollback/recovery tests before touching blank Development.
3. Keep Stable Preview Auth/Workspace tenant operations blocked until an isolated Development DB is configured and two-tenant isolation is proven. Current live Preview still points at Production; do not run write-capable smoke/E2E.
4. Preserve Render and all existing PR ancestry. No merge, deployment, Worker/DNS change or paid resource is authorized by this audit.

### Safety record

- No Production/Development/shared-Preview writes or migrations.
- No Worker settings, route, deployment, DNS or traffic changes.
- No secret values read, logged or committed.
- No payment/refund/provider requests.
- No paid resources, PR merges/deletions or GitHub Actions reruns.
- Render remains available as rollback.


## 2026-12-07 — scheduled run 11: live state refresh and migration provenance hold

### GitHub

- Repository: `recruitosapp-collab/RecruitOS`; authenticated RecruitOS GitHub connection used.
- Canonical branch `codex/recruitos-clean-consolidation-20261129` was compared against recorded SHA `cd1b014badfa050fdf91e8ed2acec613d41e069b`; GitHub compare reports `identical`, ahead 0 / behind 0.
- Canonical branch lookup for `docs/RECRUITOS_CONTINUOUS_HANDOFF.md` returned 404. The handoff remains on `codex/recruitos-phase0-baseline-20261205`.
- PR #313 was fetched and is Open / Draft / unmerged. Its description's latest recorded CI evidence remains for code-bearing head `495e415c7a3eb4f12170aaba825f65dd934ef799`; the current exact PR head SHA was not exposed by the issue fetch response in this run.
- Open-issue search returned issue #281 (CV-assisted candidate creation and CSV/XLSX import), but did not return PR objects despite the PR search qualifier. Prior recorded open PRs #288, #306, #308, #309, #312 and #313 remain the working review queue; current head SHAs/statuses beyond #313 Open/Draft were not independently refreshed.
- Recent-commit search returned historical Worker-native work; it was not a reliable branch-head listing and was not used to infer current refs.

### Fresh Supabase read-only state

- Production `smabksaqfsnycavanyyv`: ACTIVE_HEALTHY, PostgreSQL 17.12.
- Development `pwgmfghqmujgvofjmyqf`: ACTIVE_HEALTHY, PostgreSQL 17.12.
- Production migration ledger remains exactly 11 versions: `20261118131529`, `20261120093942`, `20261120094115`, `20261120095807`, `20261124092324`, `20261124094010`, `20261124115813`, `20261124121244`, `20261125063529`, `20261125063811`, `20261130084827`.
- Development migration ledger remains empty (0). No migration was applied.
- The 41-file pinned source manifest is only a Git-tree integrity inventory. Its unresolved provenance divergence (9 Production-only versions and 39 source-only versions relative to that manifest) remains a hard stop for Development initialization. Do not guess, synthesize, or replay missing migration SQL.

### Fresh Cloudflare read-only settings and deployment inspection

RecruitOS Cloudflare account `580d769765b42c5eded0b415a5e7ea02`; Worker settings and deployment lists were queried with GET only. Secret values were not requested.

- Stable Preview Worker `recruitos-platform-preview` remains at deployment `8ca3ae70-cf15-4cff-895f-21ca921fd4fa`, version `73d019df-cc4e-4f6d-9c8c-82e3191fce39` (created 2026-11-30). Settings confirm `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true`, Preview allowed-origin binding present, `RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE=true`, Preview tenant UUID distinct from Production tenant UUID, but `RECRUITOS_PREVIEW_SUPABASE_URL=https://smabksaqfsnycavanyyv.supabase.co` — the Production project. Auth, Workspace and Health route flags are true; billing, Cashfree, backup, Gemini, local AI and Platform Admin flags are false.
- Preview is not database-isolated. Treat Auth/Workspace tenant-backed operations as prohibited; no write-capable E2E or customer-data requests.
- Both preserved cutover Workers still contain synthetic-only values. Secret-named bindings are `plain_text` on the synthetic workers; do not promote them or use them with customer data.
- All four Worker settings/deployment histories were read. No Worker settings, route, deployment, DNS, traffic or secret was changed. Production legacy fallback remains unresolved from prior audit; preserve Render rollback.

### Work performed and next safe action

- Revalidated canonical branch SHA by compare, fetched the Phase 0 handoff and PR #313, re-listed Supabase projects/migration ledgers, and queried live Cloudflare settings/deployment history.
- Updated this handoff with current evidence. No application code patch was safe: migration SQL provenance is unresolved and no disposable PostgreSQL execution environment/full local checkout was available.
- No SQL replay/rollback, Node tests, build or lint were run.
- Next: recover the nine Production-only migration sources and explain source-only migrations from RecruitOS-owned Git history/backups; pin blob IDs and establish lineage; validate only in disposable PostgreSQL. Keep Development blank until that passes. Keep Stable Preview tenant routes non-write-capable until its database is independently isolated and two-tenant authorization is proven.

### Safety record

- No Production, Development or shared-Preview database writes/migrations.
- No Worker configuration, route, deployment, DNS or traffic changes.
- No secret values read, logged or committed.
- No paid resources or payment/refund requests.
- No PR merges, closures or branch deletions.
- No GitHub Actions reruns.
- Render remains untouched and available for rollback.


## 2026-12-07 — scheduled run 11: canonical, PR, Cloudflare and Supabase refresh

### GitHub state
- Repository metadata confirms private repository `recruitosapp-collab/RecruitOS`; connected RecruitOS account has admin/push permission.
- Canonical `codex/recruitos-clean-consolidation-20261129` still resolves to `cd1b014badfa050fdf91e8ed2acec613d41e069b`. Compare against the Phase 0 branch reports 15 commits ahead, 0 behind; merge base is canonical HEAD.
- PR #313 was fetched directly: Open, Draft, unmerged, mergeable; base canonical; head `00c29ccacced2f845b77070222e2085e844629f2`. Its description's latest green Actions evidence is still tied to older code-bearing head `495e415c7a3eb4f12170aaba825f65dd934ef799`; the current handoff-only head has no new test evidence.
- Current open PR search and direct PR fetches confirm the foundation review queue remains open, including #288 (document persistence), #306 (refund outcome), #308 (disposable PostgreSQL verifier), #309 (Preview isolation), #312 (Cashfree webhook hardening), and #313 (Phase 0). PR #282 and #281 are also open candidate-intake work. Preserve each PR's existing base/stack ancestry and Draft state.
- Canonical handoff path remains absent (404); handoff remains maintained on the Phase 0 review branch.

### Supabase live state — read-only
- Production `smabksaqfsnycavanyyv`: `ACTIVE_HEALTHY`, PostgreSQL 17.12, exact 11-version ledger unchanged: `20261118131529`, `20261120093942`, `20261120094115`, `20261120095807`, `20261124092324`, `20261124094010`, `20261124115813`, `20261124121244`, `20261125063529`, `20261125063811`, `20261130084827`.
- Development `pwgmfghqmujgvofjmyqf`: `ACTIVE_HEALTHY`, PostgreSQL 17.12.0.002, zero migrations. Keep blank.
- Production Advisor: 8 INFO RLS-enabled-without-policy findings and 3 INFO unused-index findings; security, performance and health checks report complete. No grants, policies or schema were changed.
- The pinned Phase 0 manifest remains an inventory of 41 exact source blobs at commit `2c1660cfe0726cba198129cee6e5a4ffc46f3ed6`; it is not a canonical-branch migration chain or replay certificate.
- Attempted exact conventional filename lookups for all nine Production-only ledger versions on the canonical branch; all nine paths returned 404. This confirms those conventional paths are absent at that ref, not that the SQL cannot exist under alternate names, earlier commits, tags or backups. Do not synthesize or replay replacements.

### Cloudflare live settings — GET only
RecruitOS account `580d769765b42c5eded0b415a5e7ea02`. Settings and deployment lists were read for all four Workers. No secret values were retrieved.
- Production Worker `recruitos`: latest deployment `4146ca2d-2405-4c8d-a228-719352364bbf` (2026-11-25); legacy fallback disable flag remains `false`; `SUPABASE_URL` targets Production; document encryption, setup token and Supabase credential bindings are `secret_text`.
- Stable Preview `recruitos-platform-preview`: latest deployment `8ca3ae70-cf15-4cff-895f-21ca921fd4fa` (2026-11-30); legacy fallback disabled; Auth, Workspace and Health flags are `true`; Billing, Cashfree, Backup and AI flags are `false`. Preview Supabase URL is exactly Production `https://smabksaqfsnycavanyyv.supabase.co`; Preview tenant UUID differs, while the Production tenant reference is also present. Tenant-backed operations and write-capable E2E remain prohibited.
- Synthetic cutover Workers `recruitos-cutover-pr188-20261128-run11` and `recruitos-cutover-staging-20261128-r11` still contain synthetic placeholder values in plain-text bindings, including secret-named bindings. Do not promote or use with customer data.
- No Worker settings, routes, deployments, DNS, traffic or secrets were changed.

### Safe decision and next work
- No code change was safe in this run: no complete local checkout/disposable PostgreSQL runtime was available, migration lineage remains unresolved, and PR #309 already contains the fail-closed Preview guard pending its parent/review chain. Avoid duplicating its implementation or claiming the guard is deployed.
- Next priority is forensic migration provenance across RecruitOS-owned Git history/tags/branches and backup artifacts, using immutable blob IDs. Compare schema definitions only after lineage is established; validate candidate chain exclusively in disposable PostgreSQL.
- Keep Development blank and Stable Preview tenant routes non-write-capable until migration replay/rollback, isolated database identity, and two-tenant authorization all pass.
- Production legacy fallback remains enabled; Render must remain available until every cutover gate passes.

### Safety record
- No Production, Development or shared-Preview database writes/migrations.
- No Worker configuration/deployment/route, DNS or traffic changes.
- No secret values read, logged or committed.
- No paid resources or payment/refund requests.
- No PR merges/closures or branch deletions; no GitHub Actions reruns.
- No local Node tests, build, lint or PostgreSQL replay were run; no such pass is claimed.


## 2026-12-07 — scheduled run 11: exact Git, Worker deployment and database refresh

### GitHub state
- Repository metadata: private `recruitosapp-collab/RecruitOS`, repository ID `1462361430`; connected RecruitOS GitHub account has admin/push permission.
- Canonical branch compare against the Phase 0 review branch reports canonical base `cd1b014badfa050fdf91e8ed2acec613d41e069b`, 16 commits ahead and 0 behind; merge base equals canonical HEAD. The canonical branch is unchanged at that SHA.
- PR #313 remains Open, Draft, unmerged and mergeable; base is `codex/recruitos-clean-consolidation-20261129`; head branch is `codex/recruitos-phase0-baseline-20261205`. The PR metadata connector did not expose head/base SHA fields in its normalized response. The prior handoff's last recorded handoff commit is `00c29ccacced2f845b77070222e2085e844629f2`; do not treat that as independently refreshed PR head SHA.
- Current bounded open-PR search returned 50 RecruitOS PRs. It includes #313 Phase 0, #312 Cashfree webhook, #309 Preview fail-closed, #308 disposable PostgreSQL verification, #306 refund outcome controls, #288 document persistence, and additional billing/data-migration PRs. Search is capped at 50; no claim that this is an exhaustive paginated inventory.
- Open issue search returned #281 (CV-assisted candidate profile creation and CSV/Excel bulk import).
- Canonical branch lookup for `docs/RECRUITOS_CONTINUOUS_HANDOFF.md` returns 404. Maintain the handoff on the Phase 0 review branch; do not silently add it to canonical.

### Fresh Cloudflare GET-only inspection
RecruitOS account `580d769765b42c5eded0b415a5e7ea02`. Read settings and latest two deployments for all four named Workers. Secret values were not requested.

- Production `recruitos`: latest deployment `4146ca2d-2405-4c8d-a228-719352364bbf`, version `825ce64e-25af-46d6-b423-0546b0b0b0b8`. `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`; `SUPABASE_URL` targets Production project `smabksaqfsnycavanyyv`; encryption, setup-token and Supabase credential bindings are `secret_text`.
- Stable Preview `recruitos-platform-preview`: deployment `8ca3ae70-cf15-4cff-895f-21ca921fd4fa`, version `73d019df-cc4e-4f6d-9c8c-82e3191fce39`. Legacy fallback disabled; Preview origin allow-list configured; `RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE=true`; Preview tenant UUID differs from Production, but `RECRUITOS_PREVIEW_SUPABASE_URL` is `https://smabksaqfsnycavanyyv.supabase.co`. Auth, Workspace and Health flags are true; Billing, Cashfree, Backup, Gemini, local AI and Platform Admin flags are false. Treat all tenant-backed Preview operations as prohibited until isolated DB and tenant checks pass.
- Cutover Workers `recruitos-cutover-pr188-20261128-run11` and `recruitos-cutover-staging-20261128-r11` still contain synthetic placeholder values; secret-named bindings are `plain_text`. Do not promote or use with customer data.
- The Git-integrated PR #313 preview bot comment records a separate preview deployment on the `recruitos` service for commit `7b92f2f062260660e7a810084c300771e06e5ea4`: deployment `704d6a1e-acce-4107-bc15-ea80c6c8aeaf`, URL `https://704d6a1e-recruitos.recruitos-app.workers.dev`, reported deployed at 2026-12-06T21:29:52.720Z. This is a branch preview deployment record, not the Stable Preview worker and not evidence of tenant/database isolation. No request or smoke test was sent.
- No Worker settings, route, deployment, traffic, DNS or secrets were changed by this audit.

### Fresh Supabase read-only state
- Production `smabksaqfsnycavanyyv`: `ACTIVE_HEALTHY`, PostgreSQL `17.12.0.000`; migration ledger remains exactly 11 versions: `20261118131529`, `20261120093942`, `20261120094115`, `20261120095807`, `20261124092324`, `20261124094010`, `20261124115813`, `20261124121244`, `20261125063529`, `20261125063811`, `20261130084827`.
- Development `pwgmfghqmujgvofjmyqf`: `ACTIVE_HEALTHY`, PostgreSQL `17.12.0.002`, zero migrations. Keep blank.
- Production Advisor returned 8 INFO `rls_enabled_no_policy` findings across agencies, ai_credit_ledger, platform_admin_audit_events, platform_admins, platform_workspace_controls, recruitos_sessions, workspace_memberships and workspace_stores; 3 INFO unused-index findings. Security/performance/health check coverage reports complete. Do not infer tenant security solely from RLS enabled; review grants, SECURITY DEFINER functions and Worker access paths before any policy change.
- Migration provenance divergence remains: pinned source manifest contains 41 files; only 2 of 11 Production ledger versions appear by version in that manifest, leaving 9 Production-only and 39 source-only versions. This is history/provenance divergence, not proof of schema drift. Development initialization remains blocked pending historical recovery and disposable replay/rollback.

### Work performed and checks
- Compared canonical and review branches: 16 ahead, 0 behind; merge base is canonical.
- Re-fetched the existing handoff, current PR #313, open PR/issue search, all four Worker settings/deployment lists, both Supabase projects and migration ledgers, and Production Advisor.
- Updated this handoff only. No application code was changed. No full local checkout or disposable PostgreSQL environment was established; no Node tests, build, lint, SQL replay or rollback were run. No test pass is claimed for this documentation commit.
- No PR merge, branch deletion, Actions rerun or paid-resource creation.

### Immediate next actions
1. Recover the nine Production-only SQL migration sources from RecruitOS-owned Git history, tags, alternate paths and backup artifacts; record immutable blob IDs and explain the 39 source-only entries.
2. Validate all migration dependencies and replay/rollback in disposable PostgreSQL only; keep both Supabase projects untouched until the chain is reviewed.
3. Keep Stable Preview tenant operations blocked while it points to Production. Do not run write-capable E2E on either Stable Preview or the PR branch preview.
4. Resolve Production legacy fallback and synthetic cutover binding defects only through separate reviewed operational changes. Preserve Render until every cutover gate passes.

### Safety record
- No Production, Development or shared-Preview database writes/migrations.
- No Cloudflare Worker settings, deployments, routes, DNS or traffic changes.
- No secret values retrieved, logged or committed.
- No payment/refund/provider requests or paid resources.
- No PR merges/closures or branch deletions; no GitHub Actions reruns.
- Render remains available as rollback.



## 2026-12-07 — scheduled run 11: live state refresh and safety gate reconciliation

### GitHub
- Canonical branch comparison: `codex/recruitos-clean-consolidation-20261129` at `cd1b014badfa050fdf91e8ed2acec613d41e069b`; Phase 0 branch `codex/recruitos-phase0-baseline-20261205` is 17 commits ahead, 0 behind; merge base is canonical.
- PR #313 remains Open / Draft / unmerged. The latest bounded issue listing identifies #313 as Phase 0, with exact-head historical CI evidence in its description. The branch compare does not expose the PR head SHA directly; do not infer the current PR head from a prior handoff commit.
- Open PR listing also includes #312 Cashfree webhook, #309 Preview write guard, #308 disposable PostgreSQL verifier, #306 refund controls and #288 private document persistence. Preserve their draft state and ancestry.
- Open issue #281 remains the CV-assisted candidate intake and CSV/XLSX import request. Its acceptance requires isolated tenant Preview and private CV storage.
- The handoff is absent from canonical (canonical path lookup previously returned 404); this update remains on the Phase 0 review branch.

### Cloudflare — fresh GET-only settings and deployment inspection
RecruitOS account `580d769765b42c5eded0b415a5e7ea02`. Settings and recent deployment metadata were read for all four named Workers. No secret values were requested.

- Production Worker `recruitos`: deployment `4146ca2d-2405-4c8d-a228-719352364bbf`, version `825ce64e-25af-46d6-b423-0546b0b0b0b8`; `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`; Supabase URL targets Production `smabksaqfsnycavanyyv`. Encryption, setup-token and Supabase credential bindings are `secret_text`.
- Stable Preview `recruitos-platform-preview`: deployment `8ca3ae70-cf15-4cff-895f-21ca921fd4fa`, version `73d019df-cc4e-4f6d-9c8c-82e3191fce39`; legacy fallback disabled; Preview allow-origin configured; `RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE=true`; Preview tenant UUID differs from Production, but `RECRUITOS_PREVIEW_SUPABASE_URL` resolves to the same Production URL `https://smabksaqfsnycavanyyv.supabase.co`. Auth, Workspace and Health flags are true; Billing, Cashfree, Backup, Gemini, local AI and Platform Admin flags are false. Do not perform tenant-backed Preview writes or E2E.
- Cutover Workers `recruitos-cutover-pr188-20261128-run11` and `recruitos-cutover-staging-20261128-r11` retain synthetic-only values; secret-named bindings are `plain_text`. They are not suitable for customer data and must not be promoted.
- The settings API returned binding types and non-secret plain-text configuration only. No Worker settings, deployment, route, DNS, traffic or secret was changed.

### Supabase — fresh read-only migration and security inspection
- Production `smabksaqfsnycavanyyv`: migration ledger returned 11 versions, unchanged: `20261118131529`, `20261120093942`, `20261120094115`, `20261120095807`, `20261124092324`, `20261124094010`, `20261124115813`, `20261124121244`, `20261125063529`, `20261125063811`, `20261130084827`.
- Development `pwgmfghqmujgvofjmyqf`: migration list returned zero versions. Keep this database blank.
- Production Security issues query returned 8 INFO `rls_enabled_no_policy` findings across agencies, ai_credit_ledger, platform_admin_audit_events, platform_admins, platform_workspace_controls, recruitos_sessions, workspace_memberships and workspace_stores. This is not itself proof of public exposure; direct grants and service-role/SECURITY DEFINER access paths must be considered before any policy change.
- Previously recorded 3 INFO unused-index findings remain the latest Advisor evidence; this run did not re-run performance Advisor.
- Migration provenance discrepancy remains: 41 source-manifest entries versus 11 Production ledger versions; only 2 version strings overlap, 9 Production-only and 39 source-only. This is not proof of schema drift and does not authorize replay.

### Work and validation
- Re-read the saved handoff and 41-entry pinned source manifest.
- Compared canonical and Phase 0 branches: 17 ahead / 0 behind.
- Re-read the current bounded open PR/issue listing; #313 and the foundation PR chain remain open. The bounded listing is not claimed exhaustive.
- Queried both Supabase migration ledgers and Production security issues read-only.
- Queried all four Cloudflare Worker settings and recent deployments read-only.
- No complete local RecruitOS checkout or disposable PostgreSQL runtime was available. No Node tests, build, lint, SQL replay or rollback were run; no such pass is claimed.
- Updated this handoff only. No application source, SQL, database, Worker, DNS, payment, secret, route or deployment was changed. No Actions rerun.

### Immediate next actions
1. Recover Production-only migration SQL from RecruitOS-owned Git trees/tags/backup artifacts; pin exact blob IDs and explain the source-only versions.
2. Build a provenance-backed migration chain and validate full replay, rollback and recovery in disposable PostgreSQL only.
3. Keep Development blank until the disposable replay/rollback evidence is reviewed.
4. Keep Stable Preview tenant workflows blocked while its Supabase URL targets Production; do not use the branch-preview URL for write-capable tests either.
5. Resolve Production fallback and synthetic cutover binding defects only through separately reviewed changes. Preserve Render until all release gates pass.

### Safety record
- No Production, Development or shared-Preview database writes/migrations.
- No Cloudflare Worker settings/deployments/routes/DNS/traffic changes.
- No secret values retrieved, logged or committed.
- No payment/refund/provider requests or paid resources.
- No PR merge/closure or branch deletion; no GitHub Actions rerun.
- Render remains untouched and available as rollback.

## 2026-12-07 — scheduled run 11: fresh branch, Worker and database reconciliation

### GitHub source of truth
- Repository verified: `recruitosapp-collab/RecruitOS`; private repository and connected RecruitOS GitHub account has push/admin permissions.
- Canonical branch `codex/recruitos-clean-consolidation-20261129` is still at `cd1b014badfa050fdf91e8ed2acec613d41e069b`.
- GitHub compare from canonical to `codex/recruitos-phase0-baseline-20261205` returned 18 commits ahead, 0 behind, merge base equal to canonical. Changed paths include the 41-file manifest, verification/reconciliation docs, handoff, phased plan, a migration rename, and a billing-read test adjustment.
- Fresh PR #313 fetch: Open, Draft, unmerged, mergeable; base SHA is canonical and head SHA returned by the PR endpoint is `9efdc052d88955d67753a82456bf4723d5c61497`. Do not substitute a branch-compare count for the PR's explicit head SHA. The PR body records successful CI on older code-bearing head `495e415c7a3eb4f12170aaba825f65dd934ef799` (runs 47518703879 and 47518703869); these do not establish CI for current head `9efdc052...`.
- Current PR search is bounded to 50 results. Relevant open Draft PRs include #313 Phase 0, #312 Cashfree webhook, #309 Preview isolation, #308 disposable PostgreSQL verifier, #306 refund controls and #288 document persistence. Open issue search includes #281. Preserve all ancestry and draft states; no merge/close/delete.
- Handoff path remains absent from canonical and is maintained on this Phase 0 branch.

### Migration provenance detail
- Current review-branch compare reports `supabase/migrations/20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql` as a rename from `20261130100000_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql`, with no SQL body change in the compare summary.
- The fetched renamed SQL blob is `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a`. Its function is SECURITY DEFINER, fixes `search_path = public, pg_temp`, validates owner/session/audit payloads, locks the tenant and stores, and revokes execution from PUBLIC/anon/authenticated while granting service_role. This is static source inspection only; no execution or grant change.
- The pinned 41-file manifest remains tied to source commit `2c1660cfe0726cba198129cee6e5a4ffc46f3ed6` and tree `336e744dc302f581a7404425795d3c98064cc36a`. Do not silently update its source pin. The 9 Production-only ledger version names and 39 source-only version names remain a lineage discrepancy, not proof of schema drift. Historical recovery and disposable replay/rollback remain blocked.

### Cloudflare — fresh GET-only inspection of all four Workers
Account: RecruitOS Cloudflare account `580d769765b42c5eded0b415a5e7ea02`. Read only Worker settings and recent deployment metadata; no secret values requested.
- Production `recruitos`: latest deployment `4146ca2d-2405-4c8d-a228-719352364bbf`; legacy fallback disable flag is `false`; Production Supabase URL is `https://smabksaqfsnycavanyyv.supabase.co`; document encryption/setup token/Supabase credential are secret_text bindings.
- Stable Preview `recruitos-platform-preview`: deployment `8ca3ae70-cf15-4cff-895f-21ca921fd4fa`; legacy fallback disabled; Auth, Workspace and Health flags true; Billing, Cashfree, Backup, Gemini, local AI and Platform Admin false. Preview Supabase URL still resolves to Production project `smabksaqfsnycavanyyv`; Preview tenant UUID differs, while the Production tenant reference is also configured. Tenant-backed Preview operations and write E2E remain prohibited.
- Cutover Worker `recruitos-cutover-pr188-20261128-run11`: deployment `f62733b3-cf88-4ed1-8564-28141b098da7`; synthetic placeholder values and secret-named plain_text bindings remain.
- Cutover Worker `recruitos-cutover-staging-20261128-r11`: deployment `61a5ad0d-4d9d-4e9b-8615-25a0aea1671c`; Auth, Document, Settings, Team and Workspace flags are true despite synthetic-only invalid Supabase URL and plain_text placeholder bindings. This Worker is not a valid isolated staging environment; do not use it with real credentials/customer data or promote it.
- No Worker setting, route, deployment, traffic, DNS or secret was changed. Deployment metadata is not smoke-test or tenant-isolation evidence.

### Supabase — fresh read-only inspection
- Production `smabksaqfsnycavanyyv`: `ACTIVE_HEALTHY`, PostgreSQL 17.12.0.000; exact 11 migration ledger versions unchanged: `20261118131529`, `20261120093942`, `20261120094115`, `20261120095807`, `20261124092324`, `20261124094010`, `20261124115813`, `20261124121244`, `20261125063529`, `20261125063811`, `20261130084827`.
- Development `pwgmfghqmujgvofjmyqf`: `ACTIVE_HEALTHY`, PostgreSQL 17.12.0.002, zero migrations. Keep blank.
- Production Supabase issues query returned 8 INFO RLS-enabled-without-policy findings on agencies, ai_credit_ledger, platform_admin_audit_events, platform_admins, platform_workspace_controls, recruitos_sessions, workspace_memberships and workspace_stores, plus 3 INFO unused-index findings. These are not by themselves proof of public exposure. Do not add broad policies; inspect grants, SECURITY DEFINER functions and service-role/application paths first.
- No SQL, data, schema, grants, RLS or migration changes were made.

### Checks and next actions
- Completed: canonical/review compare; PR #313 metadata/diff fetch; bounded open PR and issue search; handoff re-fetch; manifest and reconciliation document inspection; renamed SQL static inspection; four Worker settings/deployment GETs; both project health and migration-list reads; Production Supabase issues query.
- Not run: local Node tests, build, lint, disposable PostgreSQL replay/rollback, tenant E2E or Worker smoke tests. No complete local RecruitOS checkout/disposable PostgreSQL runtime was available. Existing CI passes are only claimed for the exact historical head stated above, not the current PR head.
- Next: recover Production-only SQL by historical Git trees/tags/backup artifacts; compare migration bodies and schema lineage (not names alone); replay/rollback in disposable PostgreSQL; only then propose Development initialization in a separate review. Keep Preview tenant workflows blocked and do not use the synthetic cutover staging Worker. Preserve Render until all cutover gates pass.

### Safety record
- No Production, Development or shared-Preview DB writes/migrations.
- No Cloudflare Worker setting/deployment/route/DNS/traffic changes.
- No secret values retrieved, logged or committed.
- No provider/payment/refund requests or paid resources.
- No GitHub Actions reruns, PR merges/closures or branch deletions.
- Render remains untouched and available for rollback.


## 2026-12-07 — scheduled run 11: Cloudflare environment matrix and live state refresh

### GitHub
- Canonical branch `codex/recruitos-clean-consolidation-20261129` remains at last recorded verified HEAD `cd1b014badfa050fdf91e8ed2acec613d41e069b`; the canonical handoff path is absent. The Phase 0 review branch remains `codex/recruitos-phase0-baseline-20261205`.
- Fresh open-PR search (bounded to 50) includes #313 Phase 0, #312 Cashfree webhook, #309 Preview write guard, #308 disposable PostgreSQL verifier, #288 private document persistence, #306 refund controls, and related billing/data-migration PRs. All observed relevant PRs remain Draft/Open. Open issue search returns #281 (CV-assisted candidate intake and CSV/XLSX bulk import). No PR or issue was closed, merged, retargeted or deleted.
- PR #313 description records historical green CI runs #47518703879 and #47518703869 at code-bearing SHA `495e415c7a3eb4f12170aaba825f65dd934ef799`. These are not evidence for later documentation commits. Current PR normalized search result did not expose a fresh head SHA; do not infer it from an earlier handoff commit.
- Added `docs/RECRUITOS_CLOUDFLARE_ENVIRONMENT_MATRIX.md` in commit `4595dc38733f6cf6e3097d960a777d8b941fd01e`. It records only observed environment names, non-secret config values, binding types, Supabase targets and release gates.

### Fresh Cloudflare GET-only settings inspection
RecruitOS Cloudflare account `580d769765b42c5eded0b415a5e7ea02`. Retrieved Worker settings for all four named Workers. Secret values were not requested or read.
- Production `recruitos`: `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`; Supabase URL targets Production `smabksaqfsnycavanyyv`; document encryption, setup token and Supabase credential are `secret_text` bindings.
- Stable Preview `recruitos-platform-preview`: legacy fallback disabled; Preview origin restriction configured; Preview tenant UUID differs from Production, but Preview Supabase URL still targets Production `smabksaqfsnycavanyyv`; `RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE=true`; Auth, Workspace and Health flags true; Billing, Cashfree, Backup, Gemini, Local AI and Platform Admin flags false. No tenant-backed Preview writes/E2E.
- Cutover Workers `recruitos-cutover-pr188-20261128-run11` and `recruitos-cutover-staging-20261128-r11` have invalid synthetic Supabase URLs and secret-named `plain_text` placeholder bindings. The staging Worker additionally has Auth, Document, Settings, Team and Workspace flags true. Neither Worker is suitable for customer data or promotion.
- No Worker settings, scripts, routes, deployments, DNS, traffic or secrets were changed.

### Fresh Supabase read-only state
- Production `smabksaqfsnycavanyyv`: `ACTIVE_HEALTHY`, PostgreSQL 17.12.0.000; migration ledger unchanged at 11 versions: `20261118131529`, `20261120093942`, `20261120094115`, `20261120095807`, `20261124092324`, `20261124094010`, `20261124115813`, `20261124121244`, `20261125063529`, `20261125063811`, `20261130084827`.
- Development `pwgmfghqmujgvofjmyqf`: `ACTIVE_HEALTHY`, PostgreSQL 17.12.0.002, zero applied migrations. Keep blank.
- The pinned source manifest remains 41 files; prior exact path/blob verification was 41/41. Production/source version overlap remains 2, with 9 Production-only and 39 source-only versions. This is lineage divergence, not proof of schema drift or permission to replay.
- No SQL, schema, data, grant or RLS changes were made.

### Validation and next actions
- Completed: current handoff read, bounded PR/issue search, four Worker settings GETs, both Supabase project status and migration-list reads, configuration matrix commit.
- Not run: local Node tests, build, lint, PostgreSQL replay/rollback, Worker smoke tests or tenant E2E. No full local checkout or disposable PostgreSQL runtime was available. Historical CI passes are not attributed to this documentation commit.
- Next: recover the nine Production-only SQL sources from RecruitOS-owned Git history/tags/backups; establish authoritative lineage for source-only migrations; run full replay/rollback only in disposable PostgreSQL; keep Development blank until separately reviewed; connect Preview to Development and prove two-tenant isolation before tenant-backed routes are used.
- Preserve Render until all release gates pass.

### Safety record
- No Production, Development or shared-Preview database writes/migrations.
- No Worker configuration/deployment/route/DNS/traffic changes.
- No secret values retrieved, logged or committed.
- No payment/refund/provider requests or paid resources.
- No PR merge/closure, branch deletion or GitHub Actions rerun.
- Render remains untouched and available for rollback.


### Follow-up historical-source search
- Searched RecruitOS commit messages for each of the nine Production-only migration version strings: `20261120093942`, `20261120094115`, `20261120095807`, `20261124092324`, `20261124094010`, `20261124115813`, `20261124121244`, `20261125063529`, `20261125063811`.
- No matching commit-message results were returned. This is not exhaustive code/tree/tag/backup recovery and does not prove the SQL is absent from repository history.
- Continue recovery through RecruitOS-owned historical trees/tags and backup artifacts. Do not fabricate or reconstruct missing SQL from migration names.


## 2026-12-07 — scheduled run 11: exact PR head and live environment refresh

### GitHub source of truth
- Repository: `recruitosapp-collab/RecruitOS`; scope remains RecruitOS only.
- PR #313 was fetched directly. It is Open, Draft, unmerged and currently reported mergeable. Base branch is `codex/recruitos-clean-consolidation-20261129` at `cd1b014badfa050fdf91e8ed2acec613d41e069b`.
- The exact current PR head returned by GitHub is `3bd965794f6dec7eb5fd33b1a6e7d9209bb4190e` on `codex/recruitos-phase0-baseline-20261205`. Do not substitute older handoff checkpoint SHAs for this PR head.
- PR #313's body records historical successful CI at `495e415c7a3eb4f12170aaba825f65dd934ef799` (runs #47518703879 and #47518703869). Those runs do not validate current head `3bd9657` or this handoff-only update.
- Fresh open-PR search returned multiple RecruitOS Draft PRs, including #282 candidate intake, #312 Cashfree webhook, #313 Phase 0, and billing/documentation work. Preserve stacked ancestry and draft states. Open issue #281 remains CV-assisted candidate intake and CSV/XLSX bulk import. Search results are bounded, not a complete repository inventory.
- Canonical handoff path remains absent; this durable handoff is maintained on the Phase 0 review branch.

### Cloudflare — fresh GET-only settings and deployment inspection
RecruitOS Cloudflare account identity was verified as `recruitos.app@gmail.com`. Read-only GETs inspected settings and deployment history for all four Workers. No secret values were requested.
- Production Worker `recruitos`: compatibility date `2026-11-19`; current deployment `4146ca2d-2405-4c8d-a228-719352364bbf`, 100% version `825ce64e-25af-46d6-b423-0546b0b0b0b8`; `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`; Supabase URL targets Production `smabksaqfsnycavanyyv`; encryption, setup token and Supabase credential are secret_text bindings.
- Stable Preview `recruitos-platform-preview`: compatibility date `2026-11-27`; deployment `8ca3ae70-cf15-4cff-895f-21ca921fd4fa`, version `73d019df-cc4e-4f6d-9c8c-82e3191fce39`; fallback disabled; allowed-origin restriction configured; Preview tenant UUID differs from Production, but Preview Supabase URL is still `https://smabksaqfsnycavanyyv.supabase.co`. Auth, Workspace and Health flags are true; Billing, Cashfree, Backup, Gemini, Local AI and Platform Admin flags are false. Do not perform tenant-backed Preview writes or E2E.
- Synthetic cutover Worker `recruitos-cutover-pr188-20261128-run11`: deployment `f62733b3-cf88-4ed1-8564-28141b098da7`; invalid synthetic Supabase URL; secret-named bindings are plain_text placeholders.
- Synthetic staging Worker `recruitos-cutover-staging-20261128-r11`: deployment `61a5ad0d-4d9d-4e9b-8615-25a0aea1671c`; invalid synthetic Supabase URL and plain_text placeholder credentials; Auth, Document, Settings, Team and Workspace flags are true. It is not a genuine isolated staging environment and must not be used with customer data or promoted.
- PR #313 Cloudflare bot comment reports a branch-preview deployment for exact commit `3bd9657`: deployment `32c73244-1730-461e-8a9a-6f5c2602cc2c`, URL `https://32c73244-recruitos.recruitos-app.workers.dev`. Bot status says deployed but also reports Preview URL unavailable. No request/smoke test was sent; this is deployment metadata only, not tenant-isolation or runtime-readiness evidence.
- No Worker settings, scripts, routes, deployments, DNS, traffic or secrets were changed.

### Supabase — fresh read-only state
- Production `smabksaqfsnycavanyyv`: `ACTIVE_HEALTHY`, PostgreSQL 17.12.0.000. Exact migration ledger remains 11 versions: `20261118131529`, `20261120093942`, `20261120094115`, `20261120095807`, `20261124092324`, `20261124094010`, `20261124115813`, `20261124121244`, `20261125063529`, `20261125063811`, `20261130084827`.
- Development `pwgmfghqmujgvofjmyqf`: `ACTIVE_HEALTHY`, PostgreSQL 17.12.0.002, zero migrations. Keep blank.
- Fresh Production security issues query reports 8 INFO `rls_enabled_no_policy` findings across agencies, ai_credit_ledger, platform_admin_audit_events, platform_admins, platform_workspace_controls, recruitos_sessions, workspace_memberships and workspace_stores. This finding alone does not establish public exposure. Review grants, service-role access and SECURITY DEFINER/application paths before any policy change. No policy or grant change was made.
- Migration provenance remains unresolved: 11 Production versions vs 41 pinned source-manifest versions; 2 common, 9 Production-only and 39 source-only. This is not proof of schema drift and does not authorize replay.

### Work performed and validation
- Re-read this saved handoff, fetched PR #313 directly, searched open RecruitOS PRs/issues, inspected all four Worker settings/deployment histories, and read both Supabase project states and migration ledgers. Production Security issues were queried read-only.
- Updated this handoff only. No complete local RecruitOS checkout or disposable PostgreSQL runtime was available; no Node tests, build, lint, SQL replay, rollback or tenant E2E were run. Historical CI passes remain limited to the exact historical head stated above.
- No Production/Development/shared-Preview DB writes or migrations; no Worker/DNS/route/deployment changes; no secret values retrieved; no provider/payment/refund calls; no paid resources; no Actions reruns; no PR merges/closures or branch deletions. Render remains untouched as rollback.

### Immediate next actions
1. Recover the nine Production-only migration SQL sources from RecruitOS-owned historical Git trees, tags and backup artifacts; pin exact immutable blob IDs and explain the 39 source-only migrations.
2. Build a provenance-backed migration chain and validate full ordered replay, rollback and recovery in disposable PostgreSQL only.
3. Keep Development blank until the disposable replay/rollback evidence is reviewed.
4. Keep Stable Preview tenant-backed operations blocked while its Supabase URL targets Production; do not use the PR branch preview for write-capable tests.
5. Resolve Production legacy fallback and synthetic cutover binding defects only through separate reviewed operational changes. Preserve Render until all cutover gates pass.


### Post-commit GitHub state correction — 2026-12-07
- The handoff refresh commit is `b2edaa372dced0882fd4d813decf1cd5db7efe19`; the file was fetched again and the new audit section is present (blob `25dbe54025c5b5713d1692b022a224787e03f910`).
- After that commit, PR #313 fetch reports exact head `b2edaa372dced0882fd4d813decf1cd5db7efe19`, 23 commits ahead of canonical, 0 behind, Draft/Open/unmerged, and `mergeable=false`. Do not merge or infer a clean merge state; inspect GitHub's mergeability again after any independent review/conflict work.
- The branch-preview bot record is for the preceding code-bearing head `3bd965794f6dec7eb5fd33b1a6e7d9209bb4190e`, not the new documentation-only handoff commit. Bot metadata reports deployment `32c73244-1730-461e-8a9a-6f5c2602cc2c` as deployed while Preview URL state is unavailable. No smoke test was sent.


## 2026-12-07 — scheduled run 11: exact-head CI and Production privilege audit

### GitHub state refreshed
- Canonical branch `codex/recruitos-clean-consolidation-20261129` HEAD remains `cd1b014badfa050fdf91e8ed2acec613d41e069b`; repository default branch remains `main`, not the clean integration baseline.
- PR #313 is Open, Draft, unmerged and GitHub currently reports `mergeable=true`. Exact head: `f6ec78fbc62a6b95f88e9e6178cab9a32f96162a`; base SHA: `cd1b014badfa050fdf91e8ed2acec613d41e069b`. It is 24 commits ahead and 0 behind at this inspection. The prior handoff's `mergeable=false` report was stale; current GitHub metadata supersedes it.
- Exact-head workflow lookup for `f6ec78f...` returned RecruitOS CI run `47821866617` and Quality checks run `47821866770`; both completed with conclusion `success`. This is fresh exact-head evidence. No workflow rerun was triggered.
- Bounded open PR search returned #313, #282, #312, #309, #288, #306, #311, #310, #308, #297, #285, #307, #304, #305, #303, #302, #299, #300, #301, #296, #298, #295, #292, #294, #293, #289, #290, #291, #287, #286, #188, #284, #278, #276, #280, #277, #279, #270, #269, #274, #273, #272, #271, #268, #187, #267, #266, and other results up to the 50-result bound. Preserve all existing stacked PR ancestry and Draft states.
- Open issue #281 remains CV-assisted candidate profile creation and CSV/XLSX import. Its acceptance requires isolated tenant Preview, private CV storage and explicit confirmation before persistence.
- Canonical handoff path `docs/RECRUITOS_CONTINUOUS_HANDOFF.md` is absent on the canonical branch (404). Continue durable handoff on the existing Phase 0 review branch; do not add it to canonical as a side effect.

### Fresh Cloudflare GET-only state
RecruitOS Cloudflare account identity was verified as `recruitos.app@gmail.com`. Current settings and deployment history were fetched for all four Workers. No secret values were requested.
- Production `recruitos`: deployment `4146ca2d-2405-4c8d-a228-719352364bbf`, version `825ce64e-25af-46d6-b423-0546b0b0b0b8`; legacy fallback disable flag is `false`; Supabase URL targets Production. Encryption key, setup token and Supabase credential are `secret_text` bindings.
- Stable Preview `recruitos-platform-preview`: deployment `8ca3ae70-cf15-4cff-895f-21ca921fd4fa`; fallback disabled; Auth/Workspace/Health flags are present; Preview tenant UUID differs from Production but Preview Supabase URL still targets Production `smabksaqfsnycavanyyv`. `RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE=true`. Tenant-backed Preview writes/E2E remain prohibited.
- Cutover PR188 Worker `recruitos-cutover-pr188-20261128-run11`: deployment `f62733b3-cf88-4ed1-8564-28141b098da7`; synthetic invalid Supabase URL and secret-named plain-text placeholders.
- Cutover staging Worker `recruitos-cutover-staging-20261128-r11`: deployment `61a5ad0d-4d9d-4e9b-8615-25a0aea1671c`; invalid synthetic Supabase URL, plain-text placeholder credential/encryption/setup bindings, and Auth/Document/Settings/Team/Workspace flags present. Do not use with customer data or promote.
- PR #313 Cloudflare bot now reports exact-head preview for `f6ec78f`: deployment `0d1a59ac-ded7-4128-bc41-7b44c4d6a5d0`, URL `https://0d1a59ac-recruitos.recruitos-app.workers.dev`, status Deployed. This is deployment metadata only; no HTTP smoke test or tenant-isolation test was sent.
- No Worker settings, scripts, routes, deployments, DNS, traffic or secrets were changed.

### Supabase — fresh read-only state
- Production `smabksaqfsnycavanyyv`: `ACTIVE_HEALTHY`, PostgreSQL 17.12.0.000; exact 11 migration versions remain `20261118131529`, `20261120093942`, `20261120094115`, `20261120095807`, `20261124092324`, `20261124094010`, `20261124115813`, `20261124121244`, `20261125063529`, `20261125063811`, `20261130084827`.
- Development `pwgmfghqmujgvofjmyqf`: `ACTIVE_HEALTHY`, PostgreSQL 17.12.0.002, zero migrations. Keep blank.
- Production Security Advisor still reports eight INFO RLS-enabled-without-policy tables. A read-only catalog audit was added in `docs/RECRUITOS_PRODUCTION_RLS_GRANTS_AUDIT.md`.
- The same catalog audit found for all eight flagged tables: RLS enabled, not forced, zero policies; direct SELECT/INSERT/UPDATE/DELETE privileges are false for both `anon` and `authenticated`. The `service_role` has table privileges with narrower exceptions: `ai_credit_ledger` and `platform_admin_audit_events` are SELECT/INSERT; `platform_workspace_controls` is SELECT/INSERT/UPDATE; the remaining five tables are SELECT/INSERT/UPDATE/DELETE.
- Six public SECURITY DEFINER functions were inventoried. Five have EXECUTE only for `service_role`; `rls_auto_enable` has no EXECUTE for anon/authenticated/service_role. Fixed search_path values were recorded in the audit document. The three inspected API roles have USAGE but no CREATE on schema public.
- These are bounded direct privilege/catalog results, not proof that all application paths are safe. Review inherited role memberships, views, triggers, non-public schemas, function bodies and Worker authorization before any policy/grant change. No policy or grant change was made.
- No Production/Development SQL, schema, data, grants or RLS policies were changed.

### Work completed and validation
- Added `docs/RECRUITOS_PRODUCTION_RLS_GRANTS_AUDIT.md` with read-only catalog evidence and explicit follow-up gates.
- Updated this continuous handoff after the audit document commit.
- Exact-head GitHub CI: RecruitOS CI `47821866617` and Quality checks `47821866770`, both completed successfully for `f6ec78f...`. These are the current code-bearing PR head, not a claim of disposable PostgreSQL replay or tenant E2E.
- Read-only SQL catalog checks completed for table privileges/RLS/policy counts, SECURITY DEFINER function execute grants/search_path, and public schema USAGE/CREATE.
- No full local checkout or disposable PostgreSQL runtime was available; no local Node tests/build/lint, replay/rollback or tenant E2E was run. No Actions reruns were requested.
- No Production/Development/shared-Preview writes or migrations; no Worker/DNS changes; no secret values retrieved; no payment/provider calls; no paid resources; no PR merge/closure or branch deletion. Render remains preserved.

### Immediate next actions
1. Recover the nine Production-only migration SQL sources from RecruitOS-owned historical trees/tags/backups and pin exact blob IDs; explain the 39 source-only versions.
2. Review function bodies and all Worker callers for the six SECURITY DEFINER functions, especially tenant binding and service-role invocation.
3. Complete inherited-role, view, trigger and non-public-schema privilege review before any RLS/grant remediation.
4. Validate the full migration chain with replay, rollback and recovery in disposable PostgreSQL only; keep Development blank until approved.
5. Keep Stable Preview tenant-backed operations blocked until it uses the isolated Development database and two-tenant tests pass.
6. Preserve Render until all production cutover and rollback gates pass.

### Safety record
- No Production, Development or shared-Preview DB writes/migrations.
- No Worker setting/script/route/deployment, DNS or traffic changes.
- No secret values retrieved, logged or committed.
- No payment/refund/provider requests or paid resources.
- No GitHub Actions reruns, PR merges/closures or branch deletions.
- Render remains untouched and available for rollback.


### Scheduled Platform Foundation audit — 2026-12-08 00:04 IST

#### GitHub state
- Repository metadata confirms private RecruitOS repository with authenticated admin/push access.
- Canonical branch exists: `codex/recruitos-clean-consolidation-20261129`. PR #313 currently targets this base; its recorded base SHA is `cd1b014badfa050fdf91e8ed2acec613d41e069b`.
- PR #313 is Open, Draft, unmerged and currently reports mergeable=true. Current PR head is `94ebb546292ac3e61f2c8736acf34a61bfda569a`; base SHA remains `cd1b014badfa050fdf91e8ed2acec613d41e069b`. No merge or retarget was performed.
- Fresh open-PR search surfaced #312 (Cashfree webhook fail-closed), #313 (Phase 0), #282 (candidate intake), #309 (Preview DB write guard), #288 (document storage), #306 (refund terminal outcomes), #308 (manual disposable PostgreSQL verifier), and additional billing/refund work (#297, #299–#307). Issue #281 remains open for CV-assisted intake and CSV/Excel import.
- This run inspected the handoff at the review-branch ref before appending this section. Handoff-only commit does not have associated test evidence unless a workflow is explicitly observed.

#### Supabase — read-only live state
- Production project `smabksaqfsnycavanyyv`: `ACTIVE_HEALTHY`, PostgreSQL 17, ap-south-1.
- Development project `pwgmfghqmujgvofjmyqf`: `ACTIVE_HEALTHY`, PostgreSQL 17, ap-south-1.
- Production migration ledger returned exactly 11 versions: `20261118131529`, `20261120093942`, `20261120094115`, `20261120095807`, `20261124092324`, `20261124094010`, `20261124115813`, `20261124121244`, `20261125063529`, `20261125063811`, `20261130084827`.
- Development migration ledger returned zero versions. No SQL was executed and no migration was applied.
- Production Security Advisor currently reports 8 INFO `rls_enabled_no_policy` findings on `agencies`, `ai_credit_ledger`, `platform_admin_audit_events`, `platform_admins`, `platform_workspace_controls`, `recruitos_sessions`, `workspace_memberships`, and `workspace_stores`. Security check status is complete. Development returned no findings across its completed security/performance/health checks.
- Advisor INFO findings are not by themselves proof of public exposure. Previously documented direct-grant audit is historical evidence; this run did not repeat the SQL privilege catalog query or revalidate SECURITY DEFINER bodies/callers.
- Migration provenance discrepancy remains unresolved: the pinned source inventory was 41 files, while Production has 11 ledger entries (2 common, 9 Production-only and 39 source-only relative to that inventory). Do not initialize Development until exact source lineage and disposable PostgreSQL replay/rollback are complete.

#### Cloudflare — RecruitOS account, GET-only
- Enumerated the account's four expected Workers and fetched current settings plus deployment histories. No binding values that are secrets were retrieved; secret bindings were recorded by type only.
- Production Worker `recruitos`: current deployment `4146ca2d-2405-4c8d-a228-719352364bbf`, version `825ce64e-25af-46d6-b423-0546b0b0b0b8`; `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`. Supabase URL targets Production. Document encryption, setup token and Supabase key bindings are secret_text.
- Stable Preview `recruitos-platform-preview`: deployment `8ca3ae70-cf15-4cff-895f-21ca921fd4fa`, version `73d019df-cc4e-4f6d-9c8c-82e3191fce39`; legacy fallback disabled; allowed origin is the Preview Worker origin; Preview Supabase URL is exactly the Production URL `https://smabksaqfsnycavanyyv.supabase.co`. Preview and Production tenant UUIDs differ, but the Worker also has a Production tenant reference and separate Preview tenant reference. Auth, Workspace and Health route flags are true; Billing, Cashfree, Backup, AI generation, Gemini, local-AI compatibility and Platform Admin flags are false. This is not genuine DB isolation; tenant-backed Preview writes/E2E remain prohibited.
- Cutover PR188 Worker `recruitos-cutover-pr188-20261128-run11`: deployment `f62733b3-cf88-4ed1-8564-28141b098da7`; synthetic Supabase URL/credentials, encryption key and setup token are plain_text placeholders. Synthetic-only; never use with customer data.
- Cutover staging Worker `recruitos-cutover-staging-20261128-r11`: deployment `61a5ad0d-4d9d-4e9b-8615-25a0aea1671c`; invalid synthetic Supabase URL and plain_text placeholder credentials/encryption/setup values. Auth, Document, Settings, Team and Workspace flags are true despite invalid dependencies. Do not promote or use with customer data.
- No Worker configuration, deployment, route, DNS, secret or traffic change was made. No Preview smoke request was sent.

#### Validation and blockers
- Completed: repository/PR metadata reads, open PR and issue search, handoff retrieval, both Supabase project health reads, both migration ledgers, Production and Development Advisor checks, Cloudflare account Worker enumeration, all four Worker settings and deployment-history reads.
- Not run: local Node tests, build, lint, PostgreSQL replay/rollback, RLS/grant catalog SQL, Worker smoke tests or tenant E2E. No complete local checkout/disposable PostgreSQL runtime was available in this execution.
- Do not write to Production or Development, enable unsafe Preview routes, or run write-capable Preview tests. Keep PR #313 Draft pending source lineage, disposable PostgreSQL validation, isolated Preview database/tenant proof and remaining release gates. Preserve Render until all cutover and rollback gates pass.
- No Actions rerun, payment/refund request, paid resource, Worker/DNS change, secret retrieval or database write was performed.


### Scheduled Platform Foundation audit — 2026-12-08 02:57 IST

#### GitHub state
- Fetched PR #313 directly. It remains Open, Draft and unmerged; GitHub reports `mergeable=true`.
- Exact current PR head: `3cc2736073c613940a1c2b021dbb54030e24a215`; base branch `codex/recruitos-clean-consolidation-20261129`, base SHA `cd1b014badfa050fdf91e8ed2acec613d41e069b`. PR metadata reports 27 commits ahead, 0 behind, 9 changed files.
- Canonical branch lookup succeeded. Canonical handoff path still returns 404; continue using the established Phase 0 review branch for this durable handoff.
- Open PR search remains populated with #313, #312, #309, #308, #306, #288 and many additional RecruitOS PRs. Preserve their ancestry and Draft states. Issue #281 remains open for CV-assisted intake and CSV/XLSX import; its acceptance still depends on isolated Preview and private storage.
- Latest Cloudflare bot comment for PR #313 records commit `3cc2736` as deployed to branch Preview deployment `89ed9267-b0a7-4c69-b153-0ed0a4793dc9`, URL `https://89ed9267-recruitos.recruitos-app.workers.dev`. This is CI deployment metadata only; no HTTP request or smoke test was sent.

#### Cloudflare — fresh GET-only settings and deployment history
- Authenticated Cloudflare identity is the RecruitOS connection. Four expected Workers were queried using GET only; secret values were not requested.
- Production `recruitos`: deployment `4146ca2d-2405-4c8d-a228-719352364bbf`, version `825ce64e-25af-46d6-9c8c-82e3191fce39`; `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`; Supabase URL targets Production; document encryption, setup token and Supabase key are `secret_text` bindings.
- Stable Preview `recruitos-platform-preview`: deployment `8ca3ae70-cf15-4cff-895f-21ca921fd4fa`, version `73d019df-cc4e-4f6d-9c8c-82e3191fce39`; fallback disabled; Preview allowed-origin restriction configured; Preview Supabase URL still targets Production project `smabksaqfsnycavanyyv`. Auth, Workspace and Health flags are true; Billing, Cashfree, Backup, AI, Gemini, Local AI and Platform Admin flags are false. Preview tenant UUID differs from Production, but this is not database isolation. No tenant-backed writes/E2E.
- Cutover PR188 `recruitos-cutover-pr188-20261128-run11`: deployment `f62733b3-cf88-4ed1-8564-28141b098da7`; invalid synthetic Supabase URL and secret-named plain-text placeholder bindings. Synthetic-only; never use with customer data.
- Cutover staging `recruitos-cutover-staging-20261128-r11`: deployment `61a5ad0d-4d9d-4e9b-8615-25a0aea1671c`; invalid synthetic Supabase URL, plain-text placeholder credential/encryption/setup values, and Auth/Document/Settings/Team/Workspace flags true. Do not promote or use with customer data.
- No Worker settings, scripts, routes, deployments, DNS, traffic or secrets were changed.

#### Supabase — fresh read-only state
- Production `smabksaqfsnycavanyyv` and Development `pwgmfghqmujgvofjmyqf` both list as `ACTIVE_HEALTHY` in ap-south-1 on PostgreSQL 17.
- Production migration ledger still contains exactly 11 versions: `20261118131529`, `20261120093942`, `20261120094115`, `20261120095807`, `20261124092324`, `20261124094010`, `20261124115813`, `20261124121244`, `20261125063529`, `20261125063811`, `20261130084827`.
- Development migration ledger remains empty (0 migrations). Keep it blank.
- Production Security Advisor returns 8 INFO `rls_enabled_no_policy` findings on the same eight tables documented above; security check complete. Development returns no findings across completed security/performance/health checks.
- This run did not repeat SQL privilege catalog queries or inspect SECURITY DEFINER bodies/callers. Prior RLS/grants evidence is historical and should not be represented as newly revalidated.
- Migration provenance discrepancy remains unresolved: pinned source manifest 41 files; Production 11 ledger entries; 2 common, 9 Production-only, 39 source-only. No SQL was executed.

#### Validation and blockers
- Completed: direct PR #313 fetch; open PR/issue search; review-branch handoff retrieval; canonical branch lookup; Supabase project listing and both migration ledgers; Production security and Development all-category Advisor checks; Cloudflare identity, four Worker settings and deployment-history GETs; latest PR Cloudflare bot metadata.
- Not run: local Node tests, build, lint, PostgreSQL replay/rollback, Worker smoke tests, RLS catalog SQL or tenant E2E. No complete local checkout or disposable PostgreSQL runtime was available. No Actions rerun was triggered.
- Immediate safe work remains source recovery from RecruitOS Git history/tags/backups and static provenance mapping. Do not initialize Development or enable Preview tenant writes until disposable PostgreSQL replay/rollback and isolated two-tenant proof pass.
- Preserve Render until all production cutover and rollback gates pass.

#### Safety record
- No Production, Development or shared-Preview database writes/migrations.
- No Worker/DNS/route/deployment/traffic changes.
- No secret values retrieved, logged or committed.
- No payment/refund/provider requests or paid resources.
- No Actions reruns, PR merges/closures or branch deletions.
- Render unchanged.


#### Post-commit PR metadata correction — 2026-12-08 02:58 IST
- The handoff refresh itself committed as `9a55bd5153f777fec005ce4022681af14245310a`; file re-fetch confirms the new audit section is present with blob `2ec34cb48701e5b770846e35a276301e2fef01f8`.
- GitHub PR #313 now reports this handoff commit as its exact head, base SHA remains `cd1b014badfa050fdf91e8ed2acec613d41e069b`, Draft/Open/unmerged, and `mergeable=false`. This is a fresh state transition from the pre-commit `mergeable=true` snapshot; cause not established. Do not merge. Inspect the GitHub PR diff/review/check state before any conflict-resolution change.
- No test run exists for this documentation-only commit. Prior successful CI applies to the earlier code-bearing head `f6ec78f...` only; no Actions rerun was triggered.


### Scheduled Platform Foundation revalidation — 2026-12-08 06:00 IST

#### GitHub
- Repository identity verified as `recruitosapp-collab/RecruitOS`; canonical branch exists at base SHA `cd1b014badfa050fdf91e8ed2acec613d41e069b`.
- Phase 0 review branch `codex/recruitos-phase0-baseline-20261205` compared against canonical before this run's commits: 29 commits ahead, 0 behind, merge base equals canonical HEAD. The review branch remains the established handoff/PR branch.
- PR #313 was fetched directly before this run's documentation commits: Open, Draft, unmerged; base `codex/recruitos-clean-consolidation-20261129` at `cd1b014badfa050fdf91e8ed2acec613d41e069b`; head `8f39e66039f1aff91c7c8ceee335213bff40d594`; 29 commits, 9 changed files; GitHub returned `mergeable=false`. Cause is not established. Do not merge or attempt blind conflict resolution.
- Fresh open PR search includes #313 Phase 0, #309 Preview write guard, #308 manual-only disposable PostgreSQL verifier, #312 Cashfree webhook fail-closed, #288 document persistence, #306 refund terminal outcomes, #282 candidate intake, and other RecruitOS work. Issue #281 remains open. Preserve all ancestry and Draft states.
- The latest Cloudflare bot record in PR #313 is a branch Preview deployment for earlier code commit `3cc2736073c613940a1c2b021dbb54030e24a215`, deployment `89ed9267-b0a7-4c69-b153-0ed0a4793dc9`. Current PR head was later than that deployment and is documentation-only; do not treat the bot record as deployment evidence for current head. No Preview URL request was made.

#### Cloudflare — fresh RecruitOS account GET-only inspection
- Authenticated Cloudflare connection confirmed as RecruitOS. Enumerated exactly four expected Workers and fetched settings plus deployment histories. Secret values were not requested or returned to the response.
- Production `recruitos`: active deployment `4146ca2d-2405-4c8d-a228-719352364bbf` at 100%; `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`; Supabase host `smabksaqfsnycavanyyv.supabase.co`; document-encryption, setup-token and Supabase service-key bindings are `secret_text`. No `RECRUITOS_WORKER_*` route flags were present in the settings response.
- Stable Preview `recruitos-platform-preview`: active deployment `8ca3ae70-cf15-4cff-895f-21ca921fd4fa` at 100%; legacy fallback disabled; Supabase host is the same Production host `smabksaqfsnycavanyyv.supabase.co`. Auth, Workspace and Health flags are true; Billing Read, Cashfree, Backup Read, AI Generation, Gemini, Local AI and Platform Admin are false. Preview setup-token and Supabase-key bindings are `secret_text`. `RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE=true` is present, but does not establish separate database isolation. Because Auth/Workspace are enabled against the shared Production project, no tenant-backed Preview reads/writes or E2E are authorized.
- Synthetic cutover PR188 `recruitos-cutover-pr188-20261128-run11`: active deployment `f62733b3-cf88-4ed1-8564-28141b098da7` at 100%; Supabase host `recruitos-staging.invalid`; encryption, setup-token and Supabase service-key bindings are `plain_text` placeholders. Synthetic-only; never use with customer data.
- Synthetic cutover staging `recruitos-cutover-staging-20261128-r11`: active deployment `61a5ad0d-4d9d-4e9b-8615-25a0aea1671c` at 100%; Supabase host `recruitos-staging.invalid`; encryption, setup-token and Supabase service-key bindings are `plain_text` placeholders. Auth, Document, Settings, Team and Workspace flags are true despite invalid dependencies. Do not promote or use with customer data.
- The exact runtime matrix was added to `docs/RECRUITOS_CLOUDFLARE_ENVIRONMENT_MATRIX.md` in commit `4021948d3678281253ff7c19c01668e204694401`; resulting blob `0dc12676656c996f0ac9f541e0ea2acb841cd0aa`. The file was fetched again after commit and its new section verified.
- No Worker setting, script, route, deployment, traffic, DNS, secret, or paid resource was changed.

#### Supabase — fresh read-only state
- Production project `smabksaqfsnycavanyyv`: `ACTIVE_HEALTHY`, ap-south-1, PostgreSQL 17.12. Migration ledger exactly 11 versions: `20261118131529`, `20261120093942`, `20261120094115`, `20261120095807`, `20261124092324`, `20261124094010`, `20261124115813`, `20261124121244`, `20261125063529`, `20261125063811`, `20261130084827`.
- Development project `pwgmfghqmujgvofjmyqf`: `ACTIVE_HEALTHY`, ap-south-1, PostgreSQL 17.12. Migration ledger remains empty (0). Keep Development blank.
- Production Security Advisor: complete, 8 INFO `rls_enabled_no_policy` findings on `agencies`, `ai_credit_ledger`, `platform_admin_audit_events`, `platform_admins`, `platform_workspace_controls`, `recruitos_sessions`, `workspace_memberships`, and `workspace_stores`. Development security/performance/health checks complete with no findings. This run did not repeat direct grant-catalog or SECURITY DEFINER body/caller SQL; previous RLS/grants audit remains historical, not newly revalidated.
- The migration provenance discrepancy remains unresolved: source manifest 41 files; Production ledger 11; 2 common, 9 Production-only, 39 source-only. No SQL, migration, schema, grant, policy or data write was executed.

#### Validation and safety
- Completed: repo identity, canonical branch lookup, pre-commit branch comparison, PR #313 metadata, open PR/issue search, handoff retrieval, four Worker inventories/settings/deployment histories, both Supabase project health reads, both migration ledgers and both Advisor checks.
- Not run: local Node tests, build, lint, PostgreSQL replay/rollback, Worker smoke test, tenant E2E, or current-doc-commit CI. No complete local checkout or disposable PostgreSQL runtime was available; no Actions rerun was triggered.
- No Production/Development/shared-Preview DB write or migration; no Worker/DNS/configuration change; no secret value retrieval; no payment/refund/provider request; no PR merge/closure or branch deletion. Render remains unchanged and must be retained until all cutover and rollback gates pass.

#### Next safe work
1. Recover the nine Production-only SQL sources from RecruitOS-owned historical Git trees/tags/backups and establish provenance for all 41 source migrations.
2. Run full replay, rollback and recovery only in a disposable local PostgreSQL/Supabase stack. Do not use the hosted Development project as a replay target.
3. Resolve PR #313's current `mergeable=false` via read-only diff/check/review inspection; do not blindly rebase or merge.
4. Keep Stable Preview tenant-backed routes blocked until it targets a genuinely separate Supabase project and two-tenant isolation is independently proven.
5. Retain Render until Worker parity, auth compatibility, private-document restore, production config and tested rollback gates pass.


## 2026-12-08 — exact-blob recovery for seven Production-only migrations

- Freshly re-read the canonical branch; HEAD remains `cd1b014badfa050fdf91e8ed2acec613d41e069b`.
- Re-read the Phase 0 41-file source manifest and live Production/Development migration ledgers.
- Inspected historical RecruitOS branch `codex/ai-credit-ledger-fail-closed-20261127` and compared seven migration files against the pinned Phase 0 branch.
- Recovered seven Production-only migration source mappings by live ledger name and exact Git blob identity. Historical and current pinned-source blob IDs match for all seven. The Production ledger version prefixes differ from the current source filename prefixes; this is a renumbering/provenance mapping, not permission to replay.
- Added `docs/RECRUITOS_PRODUCTION_MIGRATION_SOURCE_RECOVERY.md` with the seven exact mappings, blob IDs, interpretation limits and remaining blockers.
- Two Production-only Cashfree entries remain unresolved: `20261125063529/recruitos_cashfree_worker_payments` and `20261125063811/recruitos_cashfree_worker_payment_fix`. Later Cashfree lifecycle/top-up migrations are not assumed equivalent.
- Production remains ACTIVE_HEALTHY with 11 migrations; Development remains ACTIVE_HEALTHY with zero migrations. Production Advisor reports 8 INFO RLS-without-policy findings and 3 INFO unused-index findings; Development Advisor checks are clean.
- Stable Preview still points to the Production Supabase project. Its Auth, Workspace and Health flags are enabled; Billing, Cashfree, Backup and AI flags are disabled. Production legacy fallback remains enabled. Two synthetic cutover Workers retain invalid placeholder dependencies/bindings.
- No SQL, database, Worker, DNS, secret, payment, Render or deployment changes. No Actions reruns, PR merges or branch deletions.
- No disposable PostgreSQL runtime or complete local checkout was available; no replay, rollback, build, lint or local tests were run.
- Next: recover the two Cashfree SQL bodies from RecruitOS historical refs/tags/artifacts; inspect dependencies and supersession; validate the candidate chain in disposable PostgreSQL before any Development initialization. Keep Preview tenant-backed requests blocked and preserve Render.


## 2026-12-11 18:00 IST — branch/PR inventory checkpoint

- Continued on existing canonical integration branch `codex/recruitos-clean-consolidation-20261129`; no replacement branch created.
- Fresh compare against main: 196 ahead / 1 behind; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Preserve main and do not reset the integration branch.
- Complete branch search pagination returned 330 names (100+100+100+30, then empty/null cursor). Exact names are recorded in `docs/RECRUITOS_BRANCH_PR_MAP_20261211.md`; this is a name inventory, not yet a head-SHA/unique-commit audit.
- Bounded PR search returned 100 records. Directly fetched: #313 merged into canonical (head `f3b03e304faf8a1d9485cf11dfaebd402b3e40b9`; exact-head CI runs 47979928144 and 47979928240 both success); #314 closed without merge (main -> canonical documentation sync, so not integrated); #282 open Draft (candidate intake, head `92e718340e5b4075ac7ce3d55d554f689cd0189c`, base canonical, 23 files); #288 open Draft (document persistence, mergeable false); #306/#309/#312 open Draft stacked on refund ancestry; #308 open Draft and based on main.
- PR #308 exact diff inspected: one manually dispatched workflow; it refuses linked Supabase projects/hosted credentials, disables seed, starts disposable local Supabase, replays migrations, runs read-only postflights and stops the stack. No workflow run was returned for its current head `c18cbf3e16a6cc2264f60f89c87aeb458ead3b5d`. No current billing-test failure was verified, so no speculative patch or Actions rerun.
- Duplicate migration marker inspected at blob `4cc8a496d22884cbef26a08c99b78a7a9f68f669`: it documents the former duplicated `20261128120000` prefix being replaced by distinct `20261128121000` and `20261128122000` migration files. The pinned 41-file manifest has unique ordered prefixes. Production ledger lineage still has two unrecovered Cashfree versions (`20261125063529`, `20261125063811`); do not synthesize or replay.
- Created branch/PR map snapshot in commit `f2f7b3fe329480539b8b80fc8e13c1902efa22b6`. No branches are yet classified safe to delete; similar names are only duplicate candidates until heads, patches, merge bases and unique commits are compared.
- No PR created/retargeted/merged/closed, no branch deleted, no main/development/backup ref changed, no DB write/migration, no deployment/payment/secret operation, and no Actions rerun.
- Next: capture exact head SHAs for all 330 branches; map all PR bases/heads and merge commits; compare duplicate families; recover two Cashfree migration blobs; then decide safe-to-clean candidates with evidence.


## 2026-12-11 18:59 IST — fresh branch/PR reconciliation

- Canonical integration ref `codex/recruitos-clean-consolidation-20261129` currently resolves to `26ba7f9442833e771cea526dec0fbcf2b9cb105b` (parent `f2f7b3fe329480539b8b80fc8e13c1902efa22b6`). This supersedes the map's stale last-known HEAD `cd1b014badfa050fdf91e8ed2acec613d41e069b`; do not reset or force-update.
- Fresh compare `main...codex/recruitos-clean-consolidation-20261129`: **198 ahead / 1 behind**, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`. Compare exposes 63 changed paths in the API response. Integration branch is divergent; no automatic merge/rebase is authorized.
- The committed branch-name map's complete pagination is **330** (100 + 100 + 100 + 30, then empty/null cursor). A later prose report claiming 341 is incorrect; use 330 for that saved snapshot. This is a name inventory only, not per-branch HEAD/ancestry preservation proof.
- PR #282 re-fetched: Open, Draft, 23 files, base `codex/recruitos-clean-consolidation-20261129` at `cd1b014badfa050fdf91e8ed2acec613d41e069b`, head `codex/candidate-intake-cv-bulk-281` at `92e718340e5b4075ac7ce3d55d554f689cd0189c`, mergeable=false, last updated 2026-12-09. PR body says its latest recorded full CI on code head `732cb34549264fe1d5cb888b7000bbec6c7808ef` passed npm test/build/lint, but that is not the current PR head. Keep Draft; no retarget/merge.
- PR #313 is now merged (2026-12-11); preserve its ancestry. Its body records migration prefix uniqueness on its source snapshot and earlier exact-head CI success. PR #314 is closed unmerged; do not treat its main sync as integrated.
- PR #310 and #311 descriptions both report their focused added tests passed, but full suite on those recorded heads had two failures: duplicate migration prefix `20261130100000` and billing entitlement expectation 3 vs actual 0. These reports predate the merged #313 baseline; they are not evidence of current integration-branch failures. Re-run on the current integration head only when CI capacity is intentionally approved. Do not patch by guesswork.
- Search PR snapshot is capped at 100 results; it is not exhaustive. Open PR metadata must be paginated separately before final classification. Branch-name inventory is complete only for the recorded query snapshot; exact branch SHAs and unique commits remain unaudited.
- No branch deletion, PR closure/merge/retarget, migration application, database write, deployment, payment action, secret change, or workflow rerun was performed. Next: paginate all PRs, record every branch head SHA, compare duplicate families by commit ancestry and unique file changes, then classify safe-to-clean only after preservation evidence.

## 2026-12-11 20:28 IST — branch/PR automation reconciliation

- Continued on codex/recruitos-clean-consolidation-20261129; no replacement branch or worktree created.
- Fresh compare against main: 201 ahead / 1 behind; main c2c47cbd062e3427bb21c05bebce2554c35290d6; merge base b714c7a6840ca05a1760b106e3437d2c2667beba.
- Fresh compare against development: 201 ahead / 48 behind; development ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6; same merge base. Both comparisons are diverged; do not merge/reset automatically.
- The existing 330 branch-name snapshot remains the last completed full pagination. The new branch query only returned page one (100 entries plus cursor), not a new complete count.
- Open/closed PR searches were incomplete (open returned #281 only; closed returned none). Historical PR rows must not be represented as freshly verified statuses.
- Combined status query for historical SHA 85f434b6b1eebbe2a856f7eb5025c0be730124f6 returned no status records, not a passing check. Current branch head and CI evidence still require a branch-ref/PR metadata read.
- No code/migration change, merge, retarget, PR close, branch deletion, Actions rerun, Worker/deployment/database/payment action was performed.
- Highest-priority blocker: reliable full PR metadata and exact heads for all branch refs. The migration filename uniqueness and deterministic billing fixture are source-level findings only; no replay or test run was performed.

## Branch cleanup automation — 2026-12-11 21:00 IST

- Branch map received a fresh evidence addendum in commit `4f683cf421efc91e505b609c56907e70c82acfe3`; it corrects integration comparison to 203 ahead / 1 behind main and distinguishes prior complete 330-name snapshot from this run's partial 100-name cursor page.
- PR #282 freshly fetched: Open/Draft, mergeable=false, head `92e718340e5b4075ac7ce3d55d554f689cd0189c`, base integration at `cd1b014badfa050fdf91e8ed2acec613d41e069b`, 23 files. Its own body says BIFF8 is not release-accepted and current-head tests/build/lint/isolated tenant acceptance remain gates. Last cited green CI belongs to older code head `732cb34549264fe1d5cb888b7000bbec6c7808ef`.
- No current complete PR pagination or all-branch HEAD SHA inventory was obtained in this run. Do not present the old 313 PR totals as fresh; do not claim exact-HEAD audit complete. Branch search API returns names only. No duplicate or safe-to-clean branch is proven.
- Integration vs main is 203 ahead / 1 behind, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Main unchanged. No merge/reset.
- Duplicate migration filename check and billing clock fixture are source-level findings only; no local tests, migration replay, CI rerun or write-capable E2E performed.
- No branch/PR/database/payment/deployment/secret mutation beyond the two documentation commits on the existing integration branch.


## Branch inventory automation refresh — 2026-12-11 21:33 IST

The branch map was refreshed in commit `947f7af6c2f23513c30e7ffe0064e48f9b7729be`. A fresh unfiltered branch search completed 330 names (100+100+100+30; next page empty). Search returns names only, not branch HEAD SHAs. Fresh PR searches returned 100 open and 100 closed records, both at the connector cap; neither is exhaustive and neither exposes authoritative PR head/base refs or merge SHAs. The integration branch remains divergent from main; exact counts and merge base are recorded in the branch map. #313 remains historically verified merged; #314 historically verified closed unmerged. No duplicate or safe-to-clean branch is proven. CI/test validation is left to the separate CI-fix task. No PR/ref/branch/database/payment/deployment mutation was performed.


## Branch inventory automation — 2026-12-11 22:01 IST

- Updated `docs/RECRUITOS_BRANCH_PR_MAP_20261211.md` with a fresh integration comparison and PR-search limitations. The integration branch compares as 207 ahead / 1 behind main; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Branch search continuation returned 100 + 100 + 30 entries through cursor `MzMw`; terminal empty-page check remains pending. Search returns names only, not exact branch HEAD SHAs.
- PR search returned 100 open (connector cap; incomplete) and 32 closed records. It does not expose pagination or authoritative head/base/merge SHAs. Do not repeat prior unverified 313-total claim as a fresh exhaustive result.
- Exact ancestry, unique-code preservation, duplicate confirmation and safe-to-clean list remain pending. No branch or PR mutation was made. CI fixes and test execution remain assigned to the separate validation workstream.


## Branch inventory automation — 2026-12-11 22:30 IST

- Directly re-fetched priority PR metadata #282, #306, #308, #309, #310, #311, #312, #313 and #314. Exact base/head refs, SHAs, state, draft and mergeability are recorded in `docs/RECRUITOS_BRANCH_PR_MAP_20261211.md`.
- Fresh integration compare against main: 209 ahead / 1 behind; main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. This supersedes earlier compare counts.
- #313 directly confirms merged at 2026-12-11; merged head `f3b03e304faf8a1d9485cf11dfaebd402b3e40b9`. #314 directly confirms closed without merge; it is not part of integration ancestry.
- #306 -> #309 and #312 are a dependency stack; #306 itself is based on #305. #282, #310 and #311 target older integration base SHAs and need base refresh/revalidation before merge. #308 is a separate disposable PostgreSQL verification workflow PR; no current-head workflow run was found in the prior exact-head check.
- No duplicate branch or safe-to-clean branch is proven. Branch search exposes names without head SHAs, and full PR enumeration remains incomplete. Do not delete branches or retarget/merge pending PRs until all heads, patches, dependencies and exact-head CI are reconciled.
- No branch/PR/ref mutation, Actions rerun, database write/migration, payment, deployment or secret operation. CI/test work remains with the separate validation task.


## Branch inventory automation — 2026-12-11 23:00 IST

- Continued the prior branch search cursor: 100 + 100 + 30, then a terminal page of 0 with null cursor. The complete unfiltered branch-name inventory remains 330; exact branch HEAD SHAs are not exposed by this connector search.
- Fresh `main...codex/recruitos-clean-consolidation-20261129` compare: 211 ahead / 1 behind, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`, main `c2c47cbd062e3427bb21c05bebce2554c35290d6`. This supersedes earlier counts. Preserve divergence; no reset/merge.
- Fresh PR search returned 100 mixed-state records without pagination metadata or authoritative full head/base mapping. Treat as bounded, not exhaustive. Previously directly fetched priority metadata remains: #313 merged; #314 closed-unmerged; #282, #306, #308, #309, #310, #311, #312 open/draft. Dependency stack: #305 -> #306 -> (#309, #312). #282/#310/#311 require current base refresh/revalidation before any merge.
- Newly surfaced core PRs #285, #288, #297, #298 remain open/draft in search; verify direct metadata/diffs/CI before decisions.
- No duplicates or safe-to-clean branches are proven. Branch search lacks exact HEADs; full PR enumeration/head mapping remains blocked by connector response limits. No branch deletion or PR mutation.
- Inventory/decision workstream only; CI fixes and integration test execution remain with the separate validation workstream. No CI rerun, deployment, database write/migration, payment action, secret operation or source-code change.
- Branch map updated in commit `9ff55148ceacb4cb39c89f9d96dbb617fe7b39fd`.
## Branch inventory automation — 2026-12-11 23:30 IST

- Fresh compare `main...codex/recruitos-clean-consolidation-20261129`: **213 ahead / 1 behind**, status diverged. Main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. This supersedes earlier 211/209/207 snapshots. Integration HEAD was not mutated.
- Resumed from the saved branch cursor: terminal page had 0 results and null cursor after 100 + 100 + 30. Confirmed **330 branch names** in that unfiltered search. The endpoint exposes names only, not exact branch HEAD SHAs; unique-commit/patch equivalence remains incomplete.
- Fresh repository-scoped PR search (`state=all`, sorted updated) returned 100 mixed-state records. The connector exposes no pagination cursor and this is not exhaustive. Newly visible open items include Billing Preview plan publication, reporting/dashboard regression coverage, malformed requirement TAT dates, client inactive-status editing, consolidation inventory, Cashfree webhook fail-closed, candidate CV intake, Preview shared-DB write guard, private document persistence, refund terminal outcome, disposable billing PostgreSQL verifier, issued-invoice Collections eligibility, interview requirement linking, refund tax projections, dual-owner refund controls, Cashfree refund reconciliation, subscription tax snapshot, AI consent-gated CV matching and billing/Worker integration ports. Search listing alone does not prove PR numbers, exact base/head SHAs, mergeability or CI.
- Strongest direct priority-PR metadata retained from the earlier exact fetch: #313 merged; #314 closed without merge; #282/#306/#308/#309/#310/#311/#312 open/draft. Dependency stack: #305 -> #306 -> (#309, #312). #282/#310/#311 had stale integration base SHAs at that direct fetch and require current-head refresh before any merge. Treat this as prior direct evidence, not a fresh re-fetch in this run.
- Classification: merged #313; closed-unmerged #314; pending open PRs; dependency-blocked #306/#309/#312 stack and stale-base candidates; duplicate confirmed none; safe-to-clean branches none. No branch is eligible for deletion from name-only evidence.
- Ownership: inventory/dependency/duplicate/cleanup only. CI blocker fixes, migration/test changes and integration test validation remain with the separate CI-fix workstream. No CI rerun, branch/PR mutation, deployment, DB write/migration, payment action, secret operation or deletion performed.

- Branch map refresh commit: `37b80089eee12ce2aa0dabe03827353ddf2e4157`.


## Branch cleanup automation refresh — 2026-12-12 00:04 IST

Inventory ownership remains with the branch/PR workstream; CI fixes and integration validation remain with the separate validation workstream. Do not duplicate its test execution.

- Integration compare: 215 ahead / 1 behind main; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Main observed at `c2c47cbd062e3427bb21c05bebce2554c35290d6`. Diverged; preserve histories.
- Branch search refresh returned 100 names and cursor `MTAw`; prior 330-name snapshot exists, but current exact HEAD SHA inventory is not available from this connector's branch-search result.
- PR search refresh returned 100 open records and 32 closed records. Open results are bounded; closed search also lacks a continuation token in this response. Do not describe as exhaustive 313-PR inventory.
- Current open titles confirm outstanding Candidate Intake, document storage, Preview write isolation, Collections eligibility, interview linking, reporting/dashboard, Cashfree and disposable billing verification work. Numeric PR mapping requires individual PR metadata fetch; search payload omitted numeric IDs.
- No code/test/CI blocker fix was attempted in this inventory workstream. No PR or branch mutation beyond these documentation updates.
- Branch-map evidence commit: `3f14d9ca86e2d45cddcfda55c48556216ccbfafc`.

### Decision
No branch is approved for deletion. Similar names are duplicate candidates, not confirmed duplicates. Safe cleanup requires exact ref SHAs, PR head/base/merge SHAs, ancestry, unique commit/patch comparison, open PR dependency checks, and backup/rollback reference checks. Next: obtain exact branch refs and exhaustively paginate PR metadata; then publish merged/pending/blocked/duplicate/safe-to-clean classifications with per-item evidence.


## Branch/PR automation — 2026-12-12 00:27 IST

- Integration compare against main: 217 ahead / 1 behind, diverged; main SHA c2c47cbd062e3427bb21c05bebce2554c35290d6; merge base b714c7a6840ca05a1760b106e3437d2c2667beba.
- Unfiltered branch pagination resumed from saved cursor and terminated: 100 + 100 + 30 + 0; total snapshot 330 names (327 codex/* plus main, development and fix/demo-e2e-findings-2026-11-26). Exact branch HEAD SHAs are not exposed by this connector.
- Fresh repository PR search returned 100 updated records with no cursor. Explicit merged evidence includes #313, #17, #18, #19, #14, #15, #16, #13, #275, #245 and #254. Closed without merged_at includes #314 and #246. Open/draft includes #115, #282, #284, #285, #288, #295-#312 (as individually surfaced in search), and older Worker/AI/billing items. This is not an exhaustive PR census.
- Existing direct dependency evidence: #305 -> #306 -> (#309, #312). Do not retarget or merge children separately. #282/#310/#311 need direct current base/head SHA and CI validation.
- Confirmed duplicate branches: none. Safe-to-clean: none. Similar AI-credit, Cashfree, Worker billing and migration names remain candidates only pending exact SHA/patch equivalence.
- Separate CI task owns migration/test fixes and integration validation; this run made no such source changes and ran no CI.
- No PR/ref/branch mutation, deployment, DB write/migration, payment or secret action.


## Branch/PR automation — 2026-12-12 01:02 IST (fresh continuation)

- Continued from the existing integration branch and the saved cursor; did not restart the inventory. Fresh unfiltered branch pagination: first page 100 (cursor MTAw), then 100 (cursor MjAw), 100 (cursor MzAw), 30 (cursor MzMw), then 0 (cursor null). Total = 330 branch names. The current result confirms the prior 330-name snapshot; exact HEAD SHAs remain unavailable from the branch-search response.
- Fresh comparison request against main returned: status=diverged, ahead_by=219, behind_by=1, merge_base=b714c7a6840ca05a1760b106e3437d2c2667beba, head=codex/recruitos-clean-consolidation-20261129, base=main. Treat these returned values as the current comparison evidence.
- Refreshed branch map and handoff from the integration branch before appending this record. PR search remains bounded at 100 records with no continuation cursor exposed; the earlier 313-record count is not independently revalidated as exhaustive. Use the existing direct PR evidence and dependency #305 -> #306 -> (#309, #312) without broadening claims.
- Classification remains: merged only where merged_at was explicitly returned; closed-unmerged separately; open PRs pending; #306/#309/#312 stacked as above; no confirmed duplicate branches; no safe-to-clean branches. Similar names are candidates only.
- Inventory/decision ownership remains here; the other RecruitOS task owns CI fixes and integration validation. No source changes, test runs, CI reruns, PR/ref mutations, deployments, database writes/migrations, payment actions, or secret changes in this run.


## Branch inventory automation — 2026-12-12 01:32 IST

- Re-fetched repository metadata and the latest-updated 100 PR records using the paginating PR-list operation. The returned records include direct base/head refs and SHAs; this is a 100-record recent slice, not an exhaustive all-time PR census.
- Fresh integration compare: diverged, 221 ahead / 1 behind main; main SHA c2c47cbd062e3427bb21c05bebce2554c35290d6; integration head codex/recruitos-clean-consolidation-20261129; merge base b714c7a6840ca05a1760b106e3437d2c2667beba.
- Direct dependency chain confirmed by matching parent head SHA to child base SHA: #296 -> #299 -> #300 -> #301 -> #302 -> #303 -> #304 -> #305 -> #306 -> (#309, #312); #307 is also based on #305. #308 is an independent verifier PR based on main. #313 merged; #314 and #246 closed without merge.
- Exact-head combined status was queried for #306, #308, #309 and #312; do not infer pass when no status row exists. Full workflow/job conclusion remains with CI-validation task.
- Branch-name inventory remains 330 from completed pagination; branch-search endpoint does not expose per-branch HEAD SHA. No confirmed duplicates and no safe-to-clean branches.
- No PR/ref mutation, branch deletion, CI rerun, DB/payment/deployment action. CI fixes remain with the separate validation task.
- Branch map commit: 3b1960fe0a00491cbda97906f79917352cc5bc3b.


## Branch inventory automation — 2026-12-12 01:59 IST

- Updated `docs/RECRUITOS_BRANCH_PR_MAP_20261211.md` at commit `d0d60ddbeae8a282a599391ffb3273913b58178c` with fresh compare and PR-search limitations.
- Fresh compare: integration branch `codex/recruitos-clean-consolidation-20261129` is diverged from main, 225 ahead / 1 behind; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`.
- Fresh repository PR search returned 100 recent records, not exhaustive. Branch search fresh page returned 100 names and continuation cursor `MTAw`; prior full pagination recorded 330 names. Continue from cursor.
- Exact branch HEAD SHA/ancestry remains unavailable from branch-search results. No duplicate branch is confirmed and no branch is approved for cleanup.
- Dependency chain recorded from prior direct head/base inspection: #296→#299→#300→#301→#302→#303→#304→#305→#306; #307 based on #305; #309 and #312 based on #306. #308 is a separate disposable PostgreSQL verifier based on main. Refresh direct PR metadata before any state change.
- CI fixes and integration validation remain assigned to the separate RecruitOS workstream. No CI rerun, PR mutation, ref deletion, production/database/payment/deployment action occurred.


## Branch/PR inventory run — 2026-12-12 02:35 IST

- Fresh main compare: consolidation branch diverged, 227 ahead / 1 behind; main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Unfiltered branch pagination exhausted in this run: 100 + 100 + 100 + 30 + 0; total 330 names (327 codex/*, development, fix/demo-e2e-findings-2026-11-26, main). Search result exposes names only, not exact ref object SHAs.
- Paginated PR-list operation returned 100 most-recent records (not all-time exhaustive). Direct exact head/base SHA metadata for #282, #296, #299–#312 is recorded in `docs/RECRUITOS_BRANCH_PR_MAP_20261211.md`. #313 is merged (merged_at 2026-12-11; merge SHA omitted by connector); #314 is closed unmerged.
- Newly verified parent chain by exact SHA equality: #296 → #299 → #300 → #301 → #302 → #303 → #304 → #305 → #306; #307 also bases on #305; #309 and #312 base on #306. #308 is a separate verifier based on main. #282/#310/#311 target older integration base SHA and require diff review plus current-head CI before retarget/merge.
- No confirmed duplicate branches; no safe-to-clean branch. Keep all refs until per-branch HEAD SHA and unique-commit/patch equivalence is proven. Do not confuse a mergeable=true API field with CI/review readiness; all these work PRs remain Draft.
- This inventory task did not run CI/tests or change runtime code; that remains the other task's responsibility. No PR/ref/branch mutation, DB write/migration, payment, deployment, secret or DNS operation.
- Branch map evidence commit: `9125b8508c45b9391321069471635892928b5a80`.


## Branch/PR automation reconciliation — 2026-12-12 03:05 IST

- Fresh GitHub compare: `codex/recruitos-clean-consolidation-20261129` vs main is diverged, 229 ahead / 1 behind; main `c2c47cbd062e3427bb21c05bebce2554c35290d6`; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Fresh repository-scoped search returned 100 open PR records and 32 closed PR records, without a continuation cursor. Do not call this exhaustive or infer merged status for all closed results from search snippets.
- Current compare includes migration collision marker, renumbered migration files and uniqueness regression test; source-tree presence is not proof of database replay or Production migration ledger reconciliation.
- No tests/CI/build/lint were run by inventory workstream. Billing fix remains unverified until separate validation workstream reports exact-head CI evidence.
- Branch-search results expose names, not branch object SHAs. Prior 330 count is name inventory only; SHA/ancestry and patch-equivalence audit remain open. No confirmed duplicate or safe-to-clean branch.
- Preserve main, development, integration and backup refs. No PR/ref mutation, merge, deletion, database/payment/deployment/secret action.
- Branch-map commit: 34236f46c36b739bba2573e23c4454dac7edfc4f.


## Branch/PR automation — 2026-12-12 03:30 IST

- Updated branch map commit: `9426fc2a2fa32d49ffbcb1a3e64323bdafb90103`.
- Fresh compare: integration vs main = **231 ahead / 1 behind**; integration vs development = **231 ahead / 48 behind**. Both diverged; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Main `c2c47cbd062e3427bb21c05bebce2554c35290d6`; development `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`. Preserve both branches and the integration rollback ref.
- Resumed branch cursor and exhausted pagination: 100 + 100 + 100 + 30 + terminal 0 = **330 names**. This endpoint does not return branch HEAD SHAs; exact ref ancestry/patch audit remains incomplete.
- Fresh PR search returned 100 recent records without a continuation cursor. It is not an exhaustive PR census. Direct parent/child SHA evidence already in branch map remains #296→#299→#300→#301→#302→#303→#304→#305→#306; #307 based on #305; #309/#312 based on #306; #308 is a separate main-based verifier.
- #311's PR body documents historical CI run #46885755317 with 884/886 passing and two failures: duplicate migration prefix `20261130100000`, and billing entitlement expected 3/actual 0. The compare contains migration renumbering/collision-marker files, but this run did not inspect/replay the full migration sequence or run tests. Current fix status belongs to the separate CI-validation task and remains unverified here.
- Confirmed duplicate branches: none. Safe-to-clean: none. Similar AI credit, billing migration, Cashfree and migration branches remain candidates pending exact SHA/patch equivalence.
- No PR/ref/branch mutation, merge, deletion, CI rerun, DB/migration/payment/deployment/secret action. CI fixes remain with the other workstream.


## 2026-12-12 04:05 IST inventory handoff

- Direct GitHub compare now reports integration vs main **233 ahead / 1 behind**, diverged; main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Prior 231/1 is superseded.
- Branch-name pagination resumed: page 1 100, page 2 100, page 3 100; next cursor `MzAw`. Branch API does not expose HEAD SHA; do not claim ancestry/duplicate audit complete.
- Fresh open PR search returned 100 recent records without cursor; not exhaustive. Keep exact dependency chain #296→#299→#300→#301→#302→#303→#304→#305→#306, with #307 child of #305 and #309/#312 children of #306. #308 separate main-based disposable-DB gate.
- Migration uniqueness test source asserts 14-digit prefix uniqueness. Historical #311 run #46885755317 recorded duplicate prefix 20261130100000 and billing expected 3/actual 0; current source tree has collision marker/renumbered files, but no test or SQL replay executed by this inventory task. Separate CI task owns validation.
- Merged confirmed: #313; closed unmerged confirmed: #314. Confirmed duplicate branches: none. Safe-to-clean: none. Preserve main, development, consolidation and backup refs.
- No PR/ref mutation, merge, deletion, CI/test execution, DB/migration/payment/deployment/secret action.


## Final pagination and cross-branch reconciliation — 2026-12-12 04:07 IST

- Branch pagination from saved cursor completed: page counts 100 + 100 + 100 + 30 + terminal 0; final cursor null. **330 branch names** confirmed in this pass. This is names-only; no HEAD SHA or ancestry claim.
- Fresh direct compare integration vs main: **233 ahead / 1 behind**, diverged; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; main `c2c47cbd062e3427bb21c05bebce2554c35290d6`.
- Fresh direct compare integration vs development: **235 ahead / 48 behind**, diverged; development `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; same merge base. Do not merge/reset either ref automatically.
- Open PR search is a bounded 100-record recent slice without cursor; not an exhaustive census. Prior exact SHA chain and migration/test evidence remain as recorded above.
- Confirmed duplicates: none. Safe-to-clean refs: none. Keep main, development, consolidation and backup/rollback refs intact.


## Branch inventory handoff — 2026-12-12 05:26 IST

The authoritative refresh is recorded in `docs/RECRUITOS_BRANCH_PR_MAP_20261211.md` (commit `484843265783dfee3eb2d9b440b919a8db8b3689`). Key corrections: branch pagination is 330 names with terminal empty page; integration compare is 239 ahead/1 behind main and 239 ahead/48 behind development; #313 is merged, #314 closed-unmerged, and #115 is a separate open consolidation PR targeting main. Exact metadata confirms the #296→#299→#300→#301→#302→#303→#304→#305→#306 stack, with #307 branching from #305 and #309/#312 from #306. #284/#285/#310/#311 are open against the integration branch at the earlier #313 merge commit. #308 is open against main. No branches are certified safe to clean because branch search exposes names but not per-branch HEAD SHAs. Do not duplicate migration/billing fixes here; CI-validation owns current-source and current-head test verification. Preserve main/development/backups; no merge, retarget, close, delete, production write/migration, payment, or deployment was performed.


## Automation reconciliation — 2026-12-12 09:34 IST

- Re-fetched the committed `docs/RECRUITOS_BRANCH_SHA_PR_CENSUS_20261212.md` from `codex/recruitos-clean-consolidation-20261129`. Blob SHA: `b51ad36a060dac61bfcb9cf68473a5015fc065f8`. It records 330 refs with exact HEAD SHA, 325 unique HEADs, five identical-tip groups, and a 313-PR complete pagination (281 open, 20 merged, 12 closed-unmerged). This supersedes earlier handoff statements that branch HEAD SHA and complete PR census were unavailable; do not repeat those stale limitations.
- The five identical-tip groups are exact same commit tips only. They are duplicate-tip candidates, not safe-to-delete branches. No branch is certified safe to clean until open PR references, unique commits/patches, branch protection and backup/rollback role are reconciled.
- Re-fetched `docs/RECRUITOS_BRANCH_PR_MAP_20261211.md` and prior handoff. The census records integration HEAD `548585d88a8da12f41b775901ef6983b2128ea9b`, main `c2c47cbd062e3427bb21c05bebce2554c35290d6`, development `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`, and demo backup `ee6804301c3b1bebee873bce634025b19ab55a5f`. Preserve all four refs.
- Checked GitHub Actions runs for the recorded integration HEAD with event `push`: zero runs returned. This is **no run found**, not a passing CI result. No current-head CI pass is established by this inventory run.
- Ownership separation maintained: this inventory run did not edit migration SQL or billing tests, run tests, or alter CI. The separate CI-validation workstream owns those checks. No PR/ref mutation, branch deletion, production write/migration, payment, or deployment occurred.
- Remaining cleanup decision: classify the five same-tip pairs against all 313 PR head refs and backup/protection roles, then compare unique commits/patches. Until then safe-to-clean = none.


## 2026-12-12 10:30 IST — scheduled inventory reconciliation

- Continued from the existing census and handoff; no full inventory restart. Re-fetched the committed SHA/PR census and the handoff from the integration branch. The census is the authoritative source for its recorded 330 branch refs/HEAD SHAs, 325 unique HEAD commits, five identical-tip groups, and 313 PR records (281 open, 20 merged, 12 closed-unmerged). Earlier statements in this handoff that branch HEAD SHAs or the complete PR census were unavailable are superseded by that committed census; use its evidence rather than repeating those stale limitations.
- Fresh GitHub compare at this run: integration branch `codex/recruitos-clean-consolidation-20261129` vs `main` is diverged, **245 ahead / 1 behind**; main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. The compare response identifies the head by branch name but does not return its commit SHA in this wrapper; do not infer that the older census HEAD is still current.
- Queried Actions for the previously recorded census integration SHA `548585d88a8da12f41b775901ef6983b2128ea9b` with event `push`: zero runs returned. This is not a CI pass. The current branch-tip SHA needs to be obtained from a ref-capable endpoint before making an exact-current-head CI claim.
- Duplicate classification remains exact identical-tip candidates only: five pairs in the census. They are not safe deletions. Before any cleanup, reconcile all 313 PR head refs, branch protection, backup/rollback role, and whether the same tip contains unique commits reachable elsewhere. Safe-to-clean remains **none certified**.
- CI ownership remains separate: this inventory task made no migration/test source changes and ran no tests/CI. Current-source migration/billing validation and current integration-head CI remain with the CI-validation workstream. The historical migration filename correction and billing fixture change are not equivalent to a fresh full-head pass or disposable PostgreSQL replay.
- No PR merge/retarget/close, branch deletion/ref update, production/development database write or migration, payment, deployment, DNS, or secret action occurred. Preserve `main`, `development`, the integration branch, and the demo backup/rollback ref.


## 2026-12-16 00:25 IST — fresh baseline and migration audit continuation

- Repository metadata confirms RecruitOS is active; default branch is main. Candidate branch codex/recruitos-clean-consolidation-20261129 currently resolves to HEAD 170be91318aefc710859b38461ea705fb9a88795 (commit date 2026-12-12; message: docs(recruitos): reconcile branch inventory handoff). This supersedes older candidate SHAs in earlier notes.
- Candidate vs main: 246 ahead / 1 behind, diverged; main HEAD c2c47cbd062e3427bb21c05bebce2554c35290d6; merge base b714c7a6840ca05a1760b106e3437d2c2667beba. Candidate vs development: 246 ahead / 48 behind, diverged; development HEAD ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6; same merge base.
- Candidate remains the strongest documented integration baseline found in this pass, but is not approved for integration: it is substantially diverged from both main and development and no current-head CI run is evidenced. Exact-head combined status for 170be913... returned no status rows; main/development status endpoints also returned pending with zero checks. This is not a passing CI result.
- PR #313 is now closed. PR #320 is open Draft documentation-only handoff against the candidate. PR #318 is open Draft migration SQL correction against the candidate. Preserve their review state.

### Migration inventory
- Recursive tree at candidate HEAD returned truncated=false and 41 supabase/migrations/*.sql files. Current main and development trees contain 8 and 9 SQL migrations respectively. This source-tree count is not proof of safe replay.
- Candidate filenames have 14-digit timestamp prefixes and are lexically ordered in the tree. Existing source manifest pins the earlier Phase 0 commit 2c1660cfe0726cba198129cee6e5a4ffc46f3ed6 and must be revalidated against the current tree.
- PR #318 (head codex/backup-restore-fix-current-integration-20261215 at 21096fdac3a962c78ba9ab4ce4e6be846a8fbc85) documents an unterminated regex and duplicated SQL tail in 20261130150000_recruitos_backup_restore_atomic.sql. Its stated validation is source-level only; PostgreSQL 17 disposable replay, ACL/RLS inspection, rollback, owner-revocation and attachment-compensation tests remain unrun.
- No evidence establishes full migration dependency semantics, SQL syntax across all 41 files, RLS/grants correctness, SECURITY DEFINER/search_path safety, idempotency, chronological replay or rollback/recovery.

### Inventory scope and work completed
- Refreshed repository metadata, candidate/main/development comparisons, current candidate/main/development migration trees, first two branch pages, first open-PR page, #318/#320 metadata, and candidate handoff/manifest.
- Branch API first two pages returned 100 names each; open-PR API first page returned 100 records. The committed 330-ref/313-PR census is dated 2026-12-12 and is stale relative to activity on Dec 15/16. Full current branch/PR pagination and exception classification remain pending.
- No tests, build, lint, PostgreSQL replay, rollback or E2E were run in this runtime. No branch, PR, ref, database, deployment, DNS, secret, payment setting or production configuration was mutated. No migration was applied.
- No branch is certified safe to delete. Preserve main, development, candidate, all PR heads and backups.

### Next actions
1. Refresh every branch and PR page/cursor; reconcile exact head SHAs, dependencies, backup roles and unique patches.
2. Re-fetch all 41 SQL files at the exact current candidate HEAD, create a fresh path/blob manifest, and run PostgreSQL 17 replay/rollback in a disposable local database only.
3. Validate PR #318 and all SECURITY DEFINER/search_path, RLS/grants, tenant isolation and idempotency contracts.
4. Obtain full test/build/lint CI at an immutable candidate SHA; historical green results are not current-head evidence.
5. Only after these gates and ancestry reconciliation, open one reviewable integration PR to development; do not push directly to main or development.


## 2026-12-16 — baseline-first consolidation refresh

### Live inventory snapshot
- Repository branch search pagination completed: **329 branch names** (100 + 100 + 100 + 29; final cursor empty). The branch-search connector returns names only; a fresh exact HEAD SHA for every current branch was not available from this action. Do not reuse the 2026-12-12 330-branch SHA census as current.
- PR search returned the 100 most recently updated matching records in this call. This is not a complete PR census; the prior 313-record snapshot is stale and must not be reported as current total.
- Repository default branch: `main`; connected GitHub account has admin/maintain/push permission.

### Baseline candidates and decision
- **Provisional coverage candidate (not yet approved as stable):** `codex/recruitos-clean-consolidation-20261129`, pinned at **`170be91318aefc710859b38461ea705fb9a88795`** (this is the exact base SHA recorded by open child PRs #315–#320).
- Compare against main: **247 ahead / 1 behind**, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`, **201 changed files**.
- Compare against development: **247 ahead / 48 behind**, same merge base, 201 changed files.
- Alternative main-root consolidation: PR [#115](https://github.com/recruitosapp-collab/RecruitOS/pull/115), branch `codex/recruitos-consolidation-2026-11-27`, head **`d3fff523ef4f3a681fb0dfec975b230d3a94681f`**. Compare against main: **122 ahead / 1 behind**, 108 changed files. Against development: 122 ahead / 48 behind. It is a sibling, not an ancestor/superset of the integration candidate: integration-to-#115 comparison reports 122 candidate-only commits and 247 integration-only commits from the same merge base.
- #115 documents selective porting of PRs #104, #93, #102, #66, #76, #69, #52 and #20 plus a schema-compatible session/membership increment. It also explicitly defers core ATS/CRM chains, DPDP integration, atomic billing writes, Render fallback removal and full runtime verification.
- The integration candidate has materially broader file/commit coverage, but **neither candidate currently qualifies as a verified stable baseline**: exact-head CI/status is absent for both; integration has unmerged critical corrections #316–#318 and #317; the candidates diverge from development by 48 commits. Therefore no new PR to development was created. Existing PR #115 remains an open Draft to main and is not a development PR.

### Exact CI/build/test evidence observed
- Main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`: push runs **48246463881** and **48246463918**, both completed `success`.
- Development SHA `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`: no push run returned in this lookup.
- Integration SHA `170be91318aefc710859b38461ea705fb9a88795`: no push or pull_request run returned; combined status list empty.
- PR #115 head `d3fff523ef4f3a681fb0dfec975b230d3a94681f`: no push or pull_request run returned; combined status list empty.
- PR #315 head `d4209575fae356381735ca8705055ed15c067765`: PR workflow runs **49489289914** and **49489283736**, both completed `success`.
- PR #318 head `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`: PR workflow runs **49548882565** and **49548882199**, both completed `success`.
- PR #316 head `2e59266fdf3e9401da533189f8d564923d86ed2e`: PR workflow runs **49272730924** and **49272730933**, both completed `success`.
- These run results are tied to the listed PR heads, not the integration head. No exact numeric test count was exposed by the workflow-run lookup; do not claim one. Green CI does not establish SQL replay/catalog safety.

### Migration and security reconciliation
- Pinned migration manifest verification reports **41/41** paths/blob IDs match its pinned Git tree (source commit `2c1660cfe0726cba198129cee6e5a4ffc46f3ed6`). This is an inventory integrity check, not ordered PostgreSQL replay.
- Integration source migration `20261130150000_recruitos_backup_restore_atomic.sql` (blob `2e6f692a29a40898e35396e6806f6fb4fea2508118`) contains the unterminated `creditsDelta` regex and duplicate SQL tail. PR #318 provides a correction and has successful PR workflows; disposable PostgreSQL 17 replay, rollback, ACL/RLS catalog review and compensation tests remain pending.
- Integration migration `20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql` (blob `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a`) uses `search_path = public, pg_temp` and text-coerced owner booleans. PR #316 proposes a forward-only hardening migration; PostgreSQL replay/catalog/caller-compatibility evidence remains pending.
- PR #317 adds a Cashfree provider-order-reference guard and regression test; its head is `802131ffeef1b4e88aad2e7763c0416046bc2616`, based on the integration SHA. Its current-head CI result was not queried in this run.
- PR #315 and #318 both modify the same backup-restore migration. Their branch histories are not duplicates: compare shows #315 has 40 unique commits and #318 has 4 from the shared integration base. The SQL patch overlaps; choose one reviewed correction path only after full patch and dependency reconciliation.

### Exception ledger snapshot (PR-level evidence; not a full branch census)
- **Critical: 3** — #318 backup-restore migration repair; #316 owner-bootstrap SECURITY DEFINER hardening; #317 Cashfree provider-order guard.
- **Useful: 1 source branch / 2 PR references** — #319/#320 migration/webhook audit documentation; same review branch family, reconcile duplicate PR references before counting as separate changes.
- **Duplicate/superseded: 0 confirmed branches.** #315/#318 contain overlapping SQL correction but distinct commit histories; do not call either branch duplicate.
- **Conflict/blocked: 3** — #115 versus integration are sibling baselines with 122/247 unique commits; #315 versus #318 compete on the same migration; integration is 48 commits behind development.
- **Irrelevant/obsolete: 0 confirmed.**
- Automated branch-to-candidate comparisons completed in this run: **0/328**. Full branch-level exception classification remains pending; no claim that all unique branch changes are accounted for. The branch count is 329.
- PR search coverage in this run: 100 most-recent records, not a complete 320-PR enumeration.

### Next safe work
1. Continue compare-by-ref for all 328 other branches against the pinned integration candidate; record exact ahead/behind and changed-path evidence, then inspect patches before assigning semantic categories.
2. Coordinate with Migration Audit & Fix on #318/#316/#317 exact-head evidence and ordered disposable PostgreSQL replay; do not duplicate source fixes.
3. Do not create a development PR until a single candidate has exact-head CI/build/test evidence and migration/security blockers reconciled.
4. Preserve main, development, integration, backups, all PRs and branch history. No branch deletion, force-push, production/shared Supabase access/write, deployment, secret/DNS/payment action occurred.


### 2026-12-16 follow-up — post-ledger commit refresh
- The branch now includes this run's evidence commits; latest commit before this addendum: `5e8adb4f38b1d57c83add85c46ef564901dba995`.
- Recompared the current integration ref after the documentation commits: **249 ahead / 1 behind main, 202 changed files**; **249 ahead / 48 behind development, 202 changed files**. Merge base remains `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- No push workflow run returned for the latest ledger commit `5e8adb4f38b1d57c83add85c46ef564901dba995`.
- Exact PR #318 head `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`: both workflows passed all named steps: RecruitOS CI run **49548882199** completed `npm ci`, `npm test`, `npm run build`, `npm run lint`; Quality checks run **49548882565** completed locked dependency install, tests, production build and lint.
- Exact PR #316 head `2e59266fdf3e9401da533189f8d564923d86ed2e`: RecruitOS CI run **49272730924** completed `npm ci`, `npm test`, `npm run build`, `npm run lint`; Quality checks run **49272730933** completed locked dependency install, tests, production build and lint.
- These successful app workflows do not parse/replay SQL or verify PostgreSQL catalogs. The baseline decision remains blocked on integration-head CI and disposable PostgreSQL 17 replay/security gates.
- Exception ledger: `docs/RECRUITOS_BASELINE_EXCEPTION_LEDGER_20261216.md`; it is explicitly a partial PR-evidence ledger, not completion of the 328-branch comparison.


## 2026-12-16 — candidate re-ranking after branch comparison

### Coverage leader (not yet a stable/release baseline)
- Current leading candidate by breadth in the inspected sample: `codex/admin-integrations-ui-20261128`, exact PR head **`0bf5fd032aee55a3eaf4040517f8115931f2a1ba`**, [open Draft PR #189](https://github.com/recruitosapp-collab/RecruitOS/pull/189).
- Compare against main: **623 ahead / 1 behind**, 266 changed files. Against development: 623 ahead / 48 behind, 266 changed files.
- Its main-relative changed-path inventory contains **29 migration files, 91 test files, 78 worker-api files, 64 server files and 9 UI files**. Package test script includes `server/*.test.js worker-api/*.test.js worker.test.js src/*.test.js`.
- PR #189 is only a 9-commit / 12-file child increment (712 additions / 31 deletions) on a stacked chain: #186 generic workspace atomic persistence → #187 public API/webhook foundation → #191 no-legacy-proxy guard → #192 owner role catalog → #189 Admin Integrations UI. All are open Drafts in this chain; do not treat the child as a standalone merge.
- PR #189 exact-head Actions runs **46110824364** and **46110824351** both failed. Jobs `verify` and `checks` failed with no step list exposed; the PR description records infrastructure/check-run failure before steps/logs. This is not a passing full-repository CI result. Focused isolated harness claims are 10/10 API-helper/no-proxy tests and 2/2 owner-role handler tests; full repository tests, build, lint and browser E2E remain unrun.
- Thus #189's branch is the current **coverage leader in the inspected sample**, not a verified stable baseline.

### Candidate comparison — current integration branch
- `codex/recruitos-clean-consolidation-20261129` at `59ac0e72bf91b488c44db2c6ea78e953ef33365b` (the ledger commit; later handoff updates may advance it): 249 ahead / 1 behind main; 249 ahead / 48 behind development; 202 changed files. Its main-relative path set includes 33 migration files and 79 test files.
- Compare admin-integrations candidate as base to integration as head: integration has **251 commits not in admin-integrations**; admin-integrations has **623 commits not in integration**. Their shared merge base is `b714c7a6840ca05a1760b106e3437d2c2667beba`. Neither is a superset.
- Integration carries broader AI-credit/billing, backup/restore, data-migration and webhook source not present as identical commits in #189's branch; #189 carries additional public API/integration UI chain. No candidate combines both with fresh passing full CI and migration replay.

### Current branch inventory and comparison progress
- Fresh complete branch-name pagination: **329 branches** (100 + 100 + 100 + 29; final cursor empty). Do not use the prior 330-branch census as current.
- PR search in this run returned 100 most-recent results only; no complete current PR count is claimed.
- Compared **10 of 328 other branch refs** against the #189 coverage leader: integration, agency-onboarding, agreement-registry-read, agreement-export, AI-billing-current-worker, backup-restore-fix, owner-bootstrap-hardening, Cashfree-order-reference, migration-audit-handoff, and backup-restore-migration-fix. Their ahead/behind and path counts are recorded in `docs/RECRUITOS_BASELINE_EXCEPTION_LEDGER_20261216.md`. **318 branch comparisons remain.**

### Exception ledger counts against #189 coverage leader (sampled refs only)
- Critical: **4 change families** — integration baseline's 33 migration / 79 test path set; AI-billing-current-worker branch (398 unique commits vs candidate, 19 migration paths, 59 tests); PR #316 owner-bootstrap hardening; PR #318 backup-restore SQL repair; PR #317 Cashfree order-reference guard. The integration baseline is a separate family from the three child fixes.
- Useful: **3 sampled feature branches** — agency onboarding (135 unique commits, 3 migration paths, 13 tests), agreement registry read (138 unique commits, 4 migrations, 19 tests), agreement export (170 unique commits, 5 migrations, 23 tests).
- Duplicate/superseded: **1 overlapping correction pair** — #315/#318 both edit the same backup-restore migration with overlapping SQL fix hunks, but their histories differ (40 vs 4 commits from the integration base); not duplicate branches.
- Conflict/blocked: **3 baseline/stack conflicts** — #189 parent stack remains Draft and CI-failed; integration and admin candidate are sibling histories; #315/#318 compete on the same migration path. Integration is also 48 commits behind development.
- Irrelevant/obsolete: **0 confirmed**.
- These are sampled branch/PR change-family counts, not repository-wide final exception counts. The remaining 318 branches are not classified.

### Baseline decision
- No candidate is currently proven both most complete **and** stable. #189 is the breadth leader in the inspected sample but has failed/incomplete CI and open parent dependencies. Integration has more migration paths in its compare set but no exact-head CI and 48 commits behind development. PR #115 remains another smaller main-root consolidation (head `d3fff523ef4f3a681fb0dfec975b230d3a94681f`, 122 ahead / 1 behind main, 108 changed files) with full tests/build/lint and migration replay explicitly unrun.
- No PR targeting development was created: none of the candidates is clearly superior with verified full-head CI and migration evidence. Do not merge any parent stack wholesale.
- Preserve all refs and continue the remaining 318 branch comparisons before claiming unique changes accounted for.


### 2026-12-16 — second comparison batch and count correction
- Additional branches compared against #189 candidate (5): `ai-billing-owner-role-lock` (364 ahead / 623 behind; 120 files; 20 migration paths; 42 tests), `ai-consent-ui-idempotency` (296 / 422; 61 files; 7 migrations; 25 tests), `ai-credit-adjustment-ui-contract` (258 / 422; 47 files; 6 migrations; 19 tests), `ai-credit-backup-export-completeness` (175 / 623; 54 files; 4 migrations; 17 tests), and `ai-credit-backup-payload-preflight` (63 / 474; 35 files; 4 migrations; 11 tests).
- Candidate comparison coverage is now **15/328** other refs; **313 remain**. Ahead/behind values establish distinct ancestry, not semantic equivalence; changed-path counts are not unique feature counts.
- Correction to the prior summary: the sampled **critical** bucket contains **5** change families (integration baseline, AI billing current-worker branch, #316, #318, #317), not 4. Useful remains 3; overlapping #315/#318 correction pair remains 1; conflict/blocked remains 3; irrelevant/obsolete confirmed remains 0. These are sampled counts only.
- The #189 branch remains the current breadth leader in the inspected sample, not a stable baseline: exact-head Actions runs failed before exposing steps, and full repo tests/build/lint are not evidenced. No development PR created.


## 2026-12-16 — automation refresh and comparison batch 3

### Inventory refresh
- Branch search pagination re-run: 329 branch refs (100 + 100 + 100 + 29; final cursor page returned 0 and null cursor).
- PR search index did not provide a complete current PR census; relevant PRs were fetched individually.

### Leading coverage candidate (not stable)
- Branch: codex/admin-integrations-ui-20261128; exact head: 0bf5fd032aee55a3eaf4040517f8115931f2a1ba; [PR #189](https://github.com/recruitosapp-collab/RecruitOS/pull/189), Open / Draft, 9 commits, 12 files, 712 additions / 31 deletions.
- Fresh compare against main: 623 ahead / 1 behind, 266 changed files; main SHA c2c47cbd062e3427bb21c05bebce2554c35290d6; merge base b714c7a6840ca05a1760b106e3437d2c2667beba.
- Fresh compare against development: 623 ahead / 48 behind, 266 changed files; development SHA ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6; same merge base.
- Open Draft dependency chain individually fetched: #186 (7 commits / 12 files) → #187 (75 / 25) → #191 (3 / 5) → #192 (1 / 2) → #189 (9 / 12). All remain open Draft.
- PR #189 exact-head workflows 46110824364 (RecruitOS CI) and 46110824351 (Quality checks) both concluded failure. Combined status has no statuses; exact-head push event lookup returned 0 runs. PR description records failure before steps/logs. Focused isolated harness: 10/10 API-helper/no-proxy tests and 2/2 role-handler tests; full repository tests/build/lint/browser E2E are not run or evidenced. No full-suite numeric result available.
- Candidate is coverage leader in inspected sample only, not stable/approved.

### Candidate vs existing integration
- Integration fresh comparison to main: 255 ahead / 1 behind, 202 changed files, 33 migration paths and 79 test paths. To development: 255 ahead / 48 behind. Both share merge base b714c7a6840ca05a1760b106e3437d2c2667beba.
- Compare candidate as base and integration as head: integration has 255 commits absent by ancestry from candidate; candidate has 623 commits absent by ancestry from integration. Sibling/divergent histories; neither is a superset.
- Candidate diff path coverage: 266 files, 29 migration paths, 91 test paths, 78 worker-api, 64 server and 9 UI paths. Path counts are not semantic coverage proof.

### Additional branch comparisons (10; total 25/328)
| Branch | Ahead of candidate | Behind candidate | Files | Migrations | Tests |
|---|---:|---:|---:|---:|---:|
| ai-credit-backup-snapshot-export | 186 | 623 | 56 | 5 | 18 |
| ai-credit-db-reservations v2 | 9 | 515 | 9 | 1 | 1 |
| ai-credit-db-reservations v3 | 14 | 511 | 9 | 1 | 1 |
| ai-credit-db-reservations original | 11 | 531 | 9 | 1 | 1 |
| ai-credit-fifo-admin-adjustments | 208 | 422 | 37 | 6 | 15 |
| ai-credit-ledger-fail-closed | 86 | 474 | 36 | 4 | 12 |
| ai-credit-ledger-month-validation | 210 | 422 | 39 | 6 | 16 |
| ai-credit-owner-approved-refunds | 274 | 623 | 64 | 4 | 24 |
| ai-credit-purchased-admin-spend-order | 269 | 623 | 65 | 5 | 23 |
| ai-credit-reservation-backup-quiescence | 16 | 511 | 21 | 2 | 6 |

Ancestry and path counts do not prove semantic uniqueness or duplication. 303 branch comparisons remain.

### Sampled exception counts (not repository-wide)
- Critical: 5 established change families (integration baseline, AI billing current-worker, #316 owner-bootstrap hardening, #318 backup-restore SQL repair, #317 Cashfree order-reference guard). Newly compared AI-credit branches await exact PR patch/dependency reconciliation.
- Useful: 3 established sampled families (agency onboarding, agreement registry read, agreement export).
- Duplicate/superseded: 1 overlapping correction pair (#315/#318 same migration path, different histories; not duplicate branches).
- Conflict/blocked: 3 established groups (open Draft #186→#189 stack; sibling candidate histories; competing #315/#318 migration edits).
- Irrelevant/obsolete: 0 confirmed. Safe-to-clean: 0 certified.

### Migration Audit & Fix coordination
- #316, #317, #318 re-fetched; all open Draft targeting integration at stale base SHA 170be91318aefc710859b38461ea705fb9a88795; GitHub reports mergeable=false.
- #316 head 2e59266fdf3e9401da533189f8d564923d86ed2e; #317 head 802131ffeef1b4e88aad2e7763c0416046bc2616; #318 head 21096fdac3a962c78ba9ab4ce4e6be846a8fbc85.
- Historical exact-head CI for #316/#318 passed npm ci, npm test, build and lint; not current integration-head CI or PostgreSQL replay/catalog evidence. #317 current-head CI not verified. Migration Audit & Fix retains ordered PostgreSQL 17 replay/rollback/ACL/RLS validation; no migration executed here.

### Decision
- No development-target PR created: candidate is not clearly superior on stability; #189 stack remains open Draft and exact-head CI failed. Integration is 48 commits behind development and lacks exact-head full CI. No branch/PR merged, retargeted or deleted; no production/shared Supabase access, deployment, secret/DNS/payment action.


## 2026-12-16 — fresh scheduled audit refresh (01:30 IST)

### Repository inventory
- Refreshed GitHub branch pagination: **329 branch refs** (100 + 100 + 100 + 29). No branch was created, moved, or deleted.
- Refreshed open PR listing: first page returned **100** records; this is not a complete PR census. Relevant baseline stack PRs were individually fetched below.
- Refreshed recursive tree for `codex/admin-integrations-ui-20261128`: 37 files under `supabase/migrations/*.sql` and 24 under `supabase/verification/*.sql`. Numeric migration prefixes are unique in this tree (no duplicate version prefixes detected). This is filename-level inventory only; dependencies, SQL syntax, execution order, RLS/grants and runtime behavior are not proven by it.

### Candidate revalidation
- Coverage-leading candidate in the inspected sample remains `codex/admin-integrations-ui-20261128`, exact HEAD **`0bf5fd032aee55a3eaf4040517f8115931f2a1ba`**, PR [#189](https://github.com/recruitosapp-collab/RecruitOS/pull/189), Open / Draft, base `codex/integrations-role-catalog-worker-20261128`.
- Fresh compare: main → candidate **623 ahead / 1 behind**, 266 changed files; development → candidate **623 ahead / 48 behind**, 266 changed files; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Exact-head PR workflows remain **failed**: RecruitOS CI run **46110824364** and Quality checks run **46110824351**, both completed with conclusion `failure` on 28 Nov 2026. No newer push run was found for this exact HEAD in the current lookup.
- Parent stack remains open Draft: #186, #187, #191 and #192; #189 depends on this chain. Do not treat #189 as independently merge-ready.
- Existing integration branch now resolves to **`db7e7bb4e1c64c22fcea7877f421438c1dc91b6a`** at refresh. No push workflow run was returned for this SHA. The earlier integration-vs-main/development counts in this document refer to their explicitly pinned earlier SHAs and must not be silently carried forward to this refreshed HEAD.

### Decision and blockers
- Candidate #189 remains a **coverage leader only, not a verified stable baseline**. It has failed exact-head CI and unresolved parent PR dependencies; the 37 migration files have not been replayed in disposable PostgreSQL, and the 24 verification SQL files have not been executed against a disposable catalog.
- No development-target integration PR created. Neither the coverage leader nor current integration branch has the required exact-head green full CI plus disposable migration replay/security evidence. Do not select a candidate from branch age/name or raw ahead counts alone.
- Branch-to-candidate comparison progress remains **25/328** from the prior recorded batches; this run refreshed the total branch count but did not complete more branch-level semantic comparisons. **303 other refs remain unclassified** against the coverage leader. The existing sampled exception ledger is not a complete branch reconciliation.
- No PostgreSQL migration was executed. No production/shared Supabase access, deployment, secret/DNS/payment change, merge, force-push, branch deletion, or PR retargeting occurred.

### Next safe actions
1. Continue the remaining branch comparisons in small batches and inspect diffs for semantic uniqueness, not just ahead/behind or path counts.
2. Resolve the stacked #186/#187/#191/#192 dependencies and obtain a fresh successful full CI run on the exact proposed integration head.
3. Reconcile the 37 migration files and 24 verification scripts in a disposable PostgreSQL environment, including replay/rollback, dependencies, RLS/grants, tenant isolation, idempotency and SECURITY DEFINER/search_path review.
4. Only after those gates pass, open one reviewable PR targeting `development`. Preserve all source refs and audit artifacts.


## 2026-12-16 — fresh baseline-first automation refresh (02:27 IST)

### Current inventory and candidate
- Repository metadata refreshed; repository is public, default branch `main`, linked GitHub account has admin/maintain/push permissions.
- Branch search first page returned 100 refs with cursor; the existing latest complete pagination record remains **329 branches (100+100+100+29)**. This run did not finish a new all-page pagination, so 329 is the latest recorded complete count, not a newly re-counted total.
- Open PR search returned the 100 most recently updated results only. PR #189, #319 and #320 were individually refreshed; no complete PR census is claimed.
- Coverage-leading candidate remains `codex/admin-integrations-ui-20261128`, exact head **`0bf5fd032aee55a3eaf4040517f8115931f2a1ba`**, [PR #189](https://github.com/recruitosapp-collab/RecruitOS/pull/189), Open/Draft, 9 commits / 12 files, base `codex/integrations-role-catalog-worker-20261128`. GitHub currently reports mergeable=true, but this does not clear its parent-stack or CI gates.
- Exact compare against main: **623 ahead / 1 behind**, 266 changed files; main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`.
- Exact compare against development: **623 ahead / 48 behind**, 266 changed files; development SHA `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`. Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Current integration branch compare: **258 ahead / 1 behind main** (202 changed files) and **258 ahead / 48 behind development** (202 changed files), same merge base. This is a fresher compare than prior 249/255/258 counts; do not carry older counts forward.
- Candidate and integration are sibling histories; neither is a superset. Integration remains important for billing, AI-credit, data migration, backup/restore and Cashfree work not established as represented in #189.

### Fresh candidate CI evidence
- Exact candidate SHA `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` still has two PR-event workflow runs: RecruitOS CI **46110824364** and Quality checks **46110824351**, both completed with conclusion **failure**.
- PR #189 description records focused isolated helper tests **10/10** and owner-role handler tests **2/2**; full repository npm test, build, lint and browser E2E remain unverified. These focused counts are not full-suite results.
- PR #189 remains dependent on open Draft chain #186 → #187 → #191 → #192 → #189. No development-target PR created because no candidate is both clearly superior and stable with exact-head full CI and migration replay evidence.

### Additional automated comparisons against #189 (8 refs)
| Branch | Ahead of candidate | Behind candidate | Changed paths | Migration paths | Test paths |
|---|---:|---:|---:|---:|---:|
| ai-billing-current-worker-integration | 398 | 623 | 151 | 19 | 59 |
| ai-billing-owner-role-lock | 364 | 623 | 120 | 20 | 42 |
| ai-credit-fifo-admin-adjustments | 208 | 422 | 37 | 6 | 15 |
| ai-credit-owner-approved-refunds | 274 | 623 | 64 | 4 | 24 |
| backup-restore-fix-current-integration | 250 | 623 | 202 | 33 | 79 |
| cashfree-order-reference-hardening | 249 | 623 | 201 | 33 | 79 |
| backup-restore-migration-fix | 286 | 623 | 201 | 33 | 79 |
| existing clean-consolidation integration | 258 | 623 | 202 | 33 | 79 |
- All eight refs diverge from candidate from common base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Ahead/behind and path counts are ancestry/path evidence, not semantic uniqueness. Backup/Cashfree review branches share large integration-base path inventories; inspect exact diffs and PR patches before counting their changes independently.

### Exception ledger snapshot (sampled only; not repository-wide)
- **Critical: 5 established families** — integration baseline, AI-billing current-worker, #316 owner-bootstrap SECURITY DEFINER hardening, #318 backup/restore migration correction, #317 Cashfree provider-order guard.
- **Useful: 3 established families** — agency onboarding, agreement registry read, agreement export.
- **Duplicate/superseded: 1 overlapping migration-correction pair** — #315/#318 edit the same backup-restore migration but have different histories; not duplicate branches.
- **Conflict/blocked: 3 established groups** — #189 parent stack remains Draft and failed CI; candidate/integration sibling histories; #315/#318 compete on the same migration path.
- **Irrelevant/obsolete: 0 confirmed. Safe-to-clean: 0 certified.**
- These counts describe only previously inspected change families. The remaining branch refs are not all semantically classified; no claim of full consolidation is made.

### Migration Audit & Fix handoff
- #319 and #320 are open Draft documentation/audit PRs; #320 records source audit evidence and pending PostgreSQL replay. #318 remains an open Draft backup/restore SQL correction; #316 owner-bootstrap hardening and #317 Cashfree provider-order guard remain separate critical review candidates.
- #315 and #318 overlap on the same migration file; do not recover both corrections. Coordinate with Migration Audit & Fix to select one reviewed patch after exact diff reconciliation and disposable PostgreSQL 17 ordered replay/rollback/catalog validation.
- No production/shared Supabase access or writes, migration execution, deploy, secrets/DNS/payment configuration change, branch deletion, force-push or merge occurred in this run.

### Next safe actions
1. Continue remaining branch comparisons against the pinned #189 SHA in bounded batches; classify only after inspecting unique patches and open PR dependencies.
2. Reconcile the integration-only billing/AI-credit/migration changes with the Migration Audit & Fix task; require disposable PostgreSQL 17 replay, rollback and ACL/RLS/SECURITY DEFINER catalog evidence.
3. Obtain exact-head full CI (npm ci, npm test, build, lint) and relevant browser/API regression tests for the chosen integrated candidate.
4. Create one reviewable PR to `development` only after a single candidate is demonstrably superior and stable. Preserve all original refs, PRs, backups and history.


## Automation run 11 — fresh inventory and baseline re-ranking (2026-12-16 03:33 IST)

### Fresh repository inventory
- Repository default branch: `main`; repository is public and the connected account has push/admin/maintain permissions.
- Branch pagination completed: **329 branches** (100 + 100 + 100 + 29), followed by a final empty page with null cursor.
- Pull-request REST pagination completed: **319 PRs** (100 + 100 + 100 + 19). Current snapshot: **287 open, 32 closed, 20 merged, 12 closed-unmerged**. The 2026-12-12 313-PR census is stale.
- Protected reference SHAs refreshed: main `c2c47cbd062e3427bb21c05bebce2554c35290d6`; development `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`.

### Baseline decision — coverage leader vs stable candidate
- **Best current coverage candidate (not yet stable/approved):** `codex/recruitos-clean-consolidation-20261129` at exact HEAD `cef1fa228708b926e8a700dac3016818004f51f2`.
- Compare against main: **259 ahead / 1 behind**, 202 changed paths; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Compare against development: **259 ahead / 48 behind**, 202 changed paths; same merge base.
- Current recursive Git tree is complete (not truncated): **289 entries, 41 SQL migrations**. This is the strongest integrated app/migration coverage found in this run. Compare endpoint reports 33 migration paths changed relative to main; full tree contains 41 migrations.
- Exact integration SHA has **0 push workflow runs** returned. No exact-head full CI/test/build/lint result is established. Therefore it is the coverage leader, **not a verified stable baseline**.
- Do not create a development PR yet: 48 commits behind development, no exact-head CI, and migration replay/catalog validation not evidenced.

### Rejection of the previously over-ranked PR #189 candidate
- Branch `codex/admin-integrations-ui-20261128`, exact SHA `0bf5fd032aee55a3eaf4040517f8115931f2a1ba`; PR [#189](https://github.com/recruitosapp-collab/RecruitOS/pull/189) is Open/Draft, 9 commits / 12 files, 712 additions / 31 deletions, and its actual base is `codex/integrations-role-catalog-worker-20261128`, not development.
- PR #189's focused UI scope and open stacked dependencies (#186/#187/#191/#192) make it an incremental feature PR, not a whole-product baseline. Its recursive tree has **37 SQL migrations**, versus 41 in integration.
- Candidate compare: 623 ahead / 1 behind main and 623 ahead / 48 behind development; 266 compare paths. These large ancestry/path counts do not override the actual 12-file PR diff or prove complete product coverage.
- Exact PR-head workflows 46110824364 (RecruitOS CI) and 46110824351 (Quality checks) both completed **failure**; push workflow lookup returned 0; combined commit status returned no statuses. PR body documents isolated harness results **10/10 API helper/no-proxy** and **2/2 owner-role handler**; full repo tests/build/lint/browser E2E remain unverified.
- Therefore #189 is not the baseline choice and must not be retargeted to development as a shortcut.

### Additional automated comparisons against #189 (8 branches)
All eight use exact fetched refs and compare base #189 SHA `0bf5fd032aee55a3eaf4040517f8115931f2a1ba`; common merge base is shown per row.
| Branch | Exact head | Ahead | Behind | Changed paths | Migration paths | Test paths | Merge base |
|---|---|---:|---:|---:|---:|---:|---|
| `codex/ai-credit-reservation-lifecycle` | `d5fa8b1e2b63277374d4f3814a2b2dfb8dbd37b7` | 165 | 623 | 52 | 3 | 18 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/ai-credit-reservation-refresh-20261127` | `e04498a8ded6d5f06e7b89630ba50ac4b6bf43ca` | 40 | 474 | 30 | 3 | 9 | `247a3c3cf6b279cb321c9921625bd93c4b646c5b` |
| `codex/ai-credit-schema-readiness-gate` | `f51304c4814b9dec98795bb79ffd28e301e7a65e` | 266 | 623 | 63 | 4 | 23 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/ai-credit-settlement-invariants-20261127` | `6a7c1c32b82ca6b88ae983830857f675665f96a9` | 31 | 511 | 26 | 3 | 8 | `f09459ad1424c314c028387e94fd47e96549ae36` |
| `codex/ai-credit-snapshot-lock-contract-postflight` | `3cd2b8c9f8b8995519559faeb6c361ec9be3232f` | 189 | 623 | 56 | 5 | 18 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/ai-credit-stale-hold-reconciliation` | `6205e99758883e2685dae9cbc16ae2d2ac2ac579` | 247 | 623 | 61 | 4 | 21 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/ai-entitlements-and-fifo-credit-migrations-20261129-r1` | `25725d1761ca10d49880e2785ebd85dd5a7cd933` | 354 | 623 | 118 | 19 | 41 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/ai-interview-evidence-summaries` | `8be45dc9cadcb9b9cb24f95455e6afb8467b6a9f` | 144 | 623 | 42 | 2 | 13 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |

- These are ancestry and changed-path metrics, not semantic unique-feature counts. The AI-credit reservation, schema-readiness, settlement, snapshot-lock, stale-hold and entitlement/FIFO families need patch/dependency reconciliation against integration before any recovery batch.
- Current comparison coverage recorded from prior batches: **33/328 branches**; **295 remain**. This is bounded automated comparison progress, not a claim all branch changes have been audited.

### Exception ledger update (sampled families only)
- **Critical candidates to reconcile:** integrated baseline's 41 migrations; AI-credit reservation lifecycle; schema-readiness gate; settlement invariants; snapshot-lock contract; stale-hold reconciliation; entitlements/FIFO migration stack. These are not yet approved for recovery because dependency order and semantic overlap are not reconciled.
- **Useful:** AI interview evidence summaries and reservation-refresh branch pending exact PR/diff review.
- **Duplicate/superseded:** no new confirmed duplicate in this batch.
- **Conflict/blocked:** #189 remains failed-CI Draft stack; integration is 48 behind development and has no exact-head CI; several AI-credit refs diverge from different merge bases and must not be cherry-picked by commit count.
- **Irrelevant/obsolete:** none confirmed.
- These are sample categories only; repository-wide final exception counts remain unclassified.

### Migration Audit & Fix coordination
- Integration tree confirms 41 SQL migrations; #189 candidate tree has 37. The migration-source reconciliation must compare ordered filenames and blob hashes, then dependency closure, not just counts.
- Existing migration audit evidence reports 41/41 pinned manifest path/blob matches at prior source commit, but PostgreSQL 17 ordered replay, rollback, ACL/RLS/SECURITY DEFINER catalog validation remain unverified.
- #315/#318 overlap on the same backup-restore migration; select one reviewed patch only after full diff and dependency reconciliation. #316 owner-bootstrap hardening and #317 Cashfree order-reference guard remain separate critical candidates; no source was changed here.

### Safety / next actions
- No development PR created because no candidate is both clearly superior and stable with exact-head full CI plus disposable PostgreSQL replay. Integration is the current coverage leader only.
- No branches/PRs deleted, merged, retargeted or force-pushed. No production/shared Supabase access/writes, migration execution, deployment, live payment, secrets/DNS/config changes.
- Next: continue remaining branch comparisons in bounded batches; reconcile AI-credit unique patches and migration order with Migration Audit & Fix; obtain exact integration-head CI and disposable PostgreSQL 17 replay/rollback/catalog evidence before creating one development PR.


## Automation run 12 — fresh repository pagination and baseline gate refresh (2026-12-16 04:24 IST)

### Repository state refreshed
- Branch pagination was completed in this run: page sizes **100 + 100 + 100 + 29**, followed by an empty page with null cursor. **329 branch refs** are confirmed in the current pagination.
- The 29-ref final page includes `development` and `main`; the integration branch `codex/recruitos-clean-consolidation-20261129` was separately confirmed by exact-name search.
- Open PR search returned the **100 most recently updated open PRs**, not the full PR census. Current top results include #320, #318, #319, #317, #315, #316, #284, #285, #311, #310, #115 and #312. The prior full REST census of 319 total PRs (287 open, 32 closed) remains the latest complete census; it was not re-paginated in this run.
- Relevant open draft PRs remain: #315 backup/restore migration syntax repair; #316 owner-bootstrap SECURITY DEFINER hardening; #317 Cashfree provider-order matching; #318 competing backup/restore SQL repair; #319 and #320 audit/handoff documentation. Do not merge either #315 or #318 without exact patch reconciliation because both address the same migration path.

### Candidate and exact comparison evidence
- Current coverage-leading integration branch: `codex/recruitos-clean-consolidation-20261129`.
- Exact reviewed candidate commit: **`cef1fa228708b926e8a700dac3016818004f51f2`** (commit title: `docs(recruitos): refresh baseline-first audit handoff 2026-12-16`). Commit object fetch succeeded.
- Main current SHA: `c2c47cbd062e3427bb21c05bebce2554c35290d6`; compare main → candidate: **261 ahead / 1 behind**, 202 changed paths; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Development current SHA: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; compare development → candidate: **261 ahead / 48 behind**, 202 changed paths; same merge base.
- The candidate's last recorded complete recursive-tree inventory is **289 entries, 41 SQL migration files**. This is file coverage only, not SQL execution proof.
- Exact candidate SHA `cef1fa228708b926e8a700dac3016818004f51f2` returned **zero push-event workflow runs** and **zero pull_request-event workflow runs** in the current lookup. This does not prove no historical workflow exists outside those event/head filters; it means no matching exact-SHA run was returned.
- Candidate remains the **coverage-leading integration branch only**, not a verified buildable/stable baseline. The 48-commit divergence from development, absent exact-SHA CI evidence, and missing disposable PostgreSQL replay/rollback/catalog checks block a Development integration PR.

### Branch exception comparison progress
- This run refreshed complete branch pagination but did not run additional per-branch semantic diff comparisons. Latest recorded branch-to-candidate comparison coverage remains **33/328 compared; 295 unclassified**. Do not treat branch inventory as semantic reconciliation.
- Existing sampled exception families remain: AI-credit reservation/schema-readiness/settlement/snapshot-lock/stale-hold/entitlements-FIFO changes; AI interview evidence summaries; owner-bootstrap hardening (#316); backup/restore SQL correction (#315/#318, overlapping alternatives); Cashfree provider-order guard (#317); agency onboarding and agreement registry/export. Each requires patch-level deduplication and dependency review before recovery.
- No branch is certified safe to delete. No branch or PR was merged, force-pushed, retargeted, or deleted.

### Migration and release gates
- Current candidate migration count remains **41** from the last complete recursive-tree inventory. This run did not execute PostgreSQL or fetch/replay all 41 SQL files.
- Still unproven: dependency closure/order, SQL syntax on PostgreSQL 17, transaction/replay idempotency, rollback, RLS and grants (including FORCE RLS), tenant isolation, SECURITY DEFINER search_path/EXECUTE exposure, and catalog state after replay.
- #315/#318 both propose a correction to `20261130150000_recruitos_backup_restore_atomic.sql`; select one reviewed patch only after exact blob/diff reconciliation. #316 is a separate owner-bootstrap hardening migration. #317 is a separate Cashfree webhook guard.
- No disposable PostgreSQL replay was run in this turn. No application test, build or lint was run in this turn. No Production/shared Supabase access, migration execution, deployment, secrets/DNS/payment change or live payment action occurred.

### Decision
- **Do not create a Development integration PR in this run.** The candidate has the broadest currently documented integrated coverage (41 migrations) but is 48 commits behind development, has no returned exact-SHA CI runs, and lacks disposable PostgreSQL replay/security evidence. No other inspected candidate is demonstrated superior on both coverage and stability.
- Preserve main, development, all 329 branch refs, open PRs, worktrees, backups and audit artifacts. Continue bounded branch-diff comparisons and migration validation; create one reviewable PR to development only after a single candidate passes exact-head CI and disposable database gates.


## Automation run 13 — fresh GitHub refresh (2026-12-16 04:27 IST)

### Fresh inventory evidence
- Branch search pagination was advanced and confirmed page sizes 100, 100, 100 and 29; final cursor is `MzI5`. The current complete count remains **329 branch refs**.
- Open-PR search endpoint returned an issue-like result (#281) rather than a reliable complete PR list; therefore this run does **not** claim a refreshed PR total. Latest complete recorded PR census remains 319 (287 open, 32 closed; 20 merged and 12 closed-unmerged in the prior breakdown), pending a reliable full PR-list pagination.
- Refreshed main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6` and development SHA `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`.

### Candidate and comparisons
- Coverage leader remains `codex/recruitos-clean-consolidation-20261129`; pinned code-evidence SHA `cef1fa228708b926e8a700dac3016818004f51f2`. Do not confuse this pinned code-evidence SHA with later documentation-only commits on the branch (latest audit/ledger commit fetched this run: `7dc75142a91be47b1e18fb85d577b3a1ef69f0dc`).
- Fresh compare from main to integration: **262 ahead / 1 behind**, 202 changed paths; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Fresh compare from development to integration: **262 ahead / 48 behind**, 202 changed paths; same merge base.
- Integration remains the coverage leader, not a stable/approved baseline. No current-head push workflow run was returned for the latest fetched documentation commit `7dc75142a91be47b1e18fb85d577b3a1ef69f0dc`.
- #189 remains rejected as the whole-product baseline: its 9-commit/12-file PR is a narrow stacked feature; its two recorded PR workflows (#46110824364 RecruitOS CI and #46110824351 Quality checks) both failed. Job-level details identify failed jobs `verify` and `checks`; full root-cause logs were not available in the returned job summary. Its focused PR-body results (10/10 and 2/2) are not full-suite CI.

### PR and migration blockers
- The open-PR search result is not suitable for a complete PR census in this connector call; retain 319 as the last complete recorded snapshot, not a newly verified count.
- Migration coverage: last complete recursive-tree evidence records 41 SQL migration files on integration versus 37 on #189. This is inventory evidence only. No PostgreSQL replay, rollback, RLS/grants or SECURITY DEFINER catalog validation ran in this turn.
- #315 and #318 remain competing fixes for the same backup/restore migration path; do not recover both. #316 owner-bootstrap hardening and #317 Cashfree order-reference guard remain separate review candidates under Migration Audit & Fix coordination.

### Branch exception progress and decision
- No new per-branch semantic comparison batch was completed in this run. Recorded coverage remains 33/328 branch refs compared to the pinned #189 candidate; 295 remain. Branch pagination completion is not semantic reconciliation.
- Sampled exception groups remain provisional: critical AI-credit/migration/security/backup/Cashfree families; useful agency/agreement/interview evidence features; duplicate/superseded overlapping #315/#318 migration alternatives; conflict/blocked failed #189 stack and divergent integration history; no irrelevant/obsolete or safe-to-clean branches certified.
- **No development PR created**: integration is 48 commits behind development, exact-head CI is not established, and disposable PostgreSQL replay/security gates remain open. No candidate currently satisfies the full stability gate.
- No merge, retarget, branch deletion, force-push, production/shared Supabase write, migration execution, deployment, payment action, or secret/DNS change occurred.


## Automation run 14 — refreshed baseline and exception batch (2026-12-16 05:24 IST)

### Fresh repository inventory
- Branch search was refreshed; first two pages returned 100 + 100 refs and cursor continuation remains available. The last complete paginated inventory recorded in this handoff is 329 branches (100 + 100 + 100 + 29); no evidence of branch deletion in this run.
- PR search refreshed: open query returned 100 results (connector result cap, therefore at least 100 open; not a complete open count); closed query returned 32 results. Do not derive a total from the capped open result. Previous 319 total is superseded as a current complete count because the latest observed PR is #320 and the open result is capped.

### Candidate and exact comparisons
- Candidate remains `codex/recruitos-clean-consolidation-20261129`; pinned code-evidence SHA: `cef1fa228708b926e8a700dac3016818004f51f2`. Later documentation commits are not the code-evidence SHA.
- Fresh main comparison: 264 ahead / 1 behind; 202 changed paths; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Fresh development comparison: 264 ahead / 48 behind; 202 changed paths; same merge base.
- Candidate exact pinned-SHA push workflow lookup returned 0 runs. No full-suite pass is established. PostgreSQL replay/rollback/catalog checks remain unrun.

### New branch-to-integration comparison batch (10 refs)
All 10 share merge base `b714c7a6840ca05a1760b106e3437d2c2667beba` for AI-credit branches, or `170be91318aefc710859b38461ea705fb9a88795` for the newer backup/Cashfree review branches:

| Branch | Ahead | Behind | Changed paths | Migration paths | Test paths |
|---|---:|---:|---:|---:|---:|
| ai-credit-reservation-lifecycle | 165 | 264 | 52 | 3 | 18 |
| ai-credit-reservation-refresh | 189 | 264 | 126 | 11 | 47 |
| ai-credit-schema-readiness-gate | 266 | 264 | 63 | 4 | 23 |
| ai-credit-settlement-invariants | 143 | 264 | 121 | 11 | 45 |
| ai-credit-snapshot-lock-contract | 189 | 264 | 56 | 5 | 18 |
| ai-credit-stale-hold-reconciliation | 247 | 264 | 61 | 4 | 21 |
| ai-entitlements-and-fifo-credit-migrations | 354 | 264 | 118 | 19 | 41 |
| backup-restore-fix-current-integration | 4 | 18 | 3 | 1 | 0 |
| backup-restore-migration-fix | 40 | 18 | 2 | 1 | 0 |
| cashfree-order-reference-hardening | 3 | 18 | 3 | 0 | 1 |

These are ancestry/path comparisons, not semantic duplicate determinations. AI-credit stack and backup-restore alternatives need patch-level reconciliation. #315/#318 remain competing edits to the same migration; recover only one reviewed correction. #317 Cashfree guard and #316 owner-bootstrap hardening remain separate critical review candidates.

### Exception ledger status (sampled, not repository-wide)
- Critical: AI-credit reservation/schema/settlement/snapshot/hold/FIFO families; backup-restore SQL correction (one of #315/#318 only); owner-bootstrap hardening #316; Cashfree provider-order guard #317.
- Useful: AI interview evidence summaries, agency onboarding, agreement registry/export, subject to semantic comparison.
- Duplicate/superseded: #315/#318 overlap the same migration path; no proof they are identical patches.
- Conflict/blocked: candidate 48 commits behind development; no exact pinned-SHA push workflow run; disposable PostgreSQL replay and catalog checks missing; stacked #189 failed CI.
- Irrelevant/obsolete: none newly confirmed. Safe-to-clean: none certified.

### Tests and safety
- This run executed no application tests, build, lint or PostgreSQL. Exact candidate push run count returned: 0.
- No branch or PR merged, retargeted, deleted or force-pushed. No production/shared Supabase access, migrations, deployments, secrets/DNS/payment configuration changes or live payment actions.

### Decision
- No Development PR created. Integration remains the broadest inspected baseline candidate, not a stable/approved baseline. First require exact-head full CI and disposable PostgreSQL 17 replay/rollback/catalog evidence, then resolve critical migration and webhook exceptions in dependency-aware review PRs.

## Automation run 15 — fresh exact-ref comparison and migration exception batch (2026-12-16 05:29 IST)

### Repository refresh and evidence scope
- Fresh branch search page 1 returned 100 branch names. Continuation pages returned 100 + 100 + 29 + 0 refs; pagination continuation ended at cursor null. No branch was changed.
- Open PR list was not re-paginated in this run. Last reliable complete PR census remains prior recorded snapshot (319 total); newer connector searches have a 100-result cap and are not a complete count.
- Current integration branch ref vs main: **266 ahead / 1 behind**, 202 changed paths, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Against development: **266 ahead / 48 behind**, 202 changed paths, same merge base. Main SHA: `c2c47cbd062e3427bb21c05bebce2554c35290d6`; development SHA last observed: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`.
- Pinned code-evidence SHA remains `cef1fa228708b926e8a700dac3016818004f51f2`; do not conflate it with later documentation-only commits. For the pinned SHA, combined status returned no status entries and push-event and pull_request-event workflow lookups returned zero matching runs.

### New branch-to-integration comparison batch (10 branches)
All comparisons used base ref `codex/recruitos-clean-consolidation-20261129`; ancestry/path metrics do not prove semantic equivalence.

| Branch | Ahead | Behind | Changed paths | Migration paths | Test paths |
|---|---:|---:|---:|---:|---:|
| `codex/ai-credit-reservation-lifecycle` | 165 | 266 | 52 | 3 | 18 |
| `codex/ai-credit-reservation-refresh-20261127` | 189 | 266 | 126 | 11 | 47 |
| `codex/ai-credit-schema-readiness-gate` | 266 | 266 | 63 | 4 | 23 |
| `codex/ai-credit-settlement-invariants-20261127` | 143 | 266 | 121 | 11 | 45 |
| `codex/ai-credit-snapshot-lock-contract-postflight` | 189 | 266 | 56 | 5 | 18 |
| `codex/ai-credit-stale-hold-reconciliation` | 247 | 266 | 61 | 4 | 21 |
| `codex/ai-entitlements-and-fifo-credit-migrations-20261129-r1` | 354 | 266 | 118 | 19 | 41 |
| `codex/backup-restore-fix-current-integration-20261215` | 4 | 20 | 3 | 1 | 0 |
| `codex/backup-restore-migration-fix-20261213` | 40 | 20 | 2 | 1 | 0 |
| `codex/cashfree-order-reference-hardening-20261215` | 3 | 20 | 3 | 0 | 1 |

### Material migration finding
- The entitlements/FIFO exception branch adds `20261128120000_recruitos_data_migration_commit_reconciliation.sql`. Integration manifest/tree evidence records another migration with the same numeric prefix, `20261128120000_recruitos_migration_version_collision_marker.sql` (team-store audit is separately timestamped `20261128121000`).
- This is a **duplicate 14-digit version-prefix collision across compared source histories**. Do not import the entitlements/FIFO migration unchanged. Reconcile intended order, references, migration ledger semantics and blob before assigning a new unique version. A collision-marker file does not prove all branch collisions are resolved.
- AI-credit branches have substantial overlap in reservation/ledger migrations and tests. FIFO/entitlements is a high-value exception family (19 migration paths, 41 test paths relative to common base), but dependency closure and semantic deduplication are not established.
- Both backup-restore branches modify `supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql`, each with 103 changed lines. They are competing alternatives; select at most one after exact patch review.
- Cashfree order-reference branch contributes no SQL migration path and one test path; retain as a separate application/webhook hardening exception.

### Migration manifest limits
- `docs/RECRUITOS_MIGRATION_SOURCE_MANIFEST.md` states pinned source commit `2c1660cfe0726cba198129cee6e5a4ffc46f3ed6`, 41 files, 0 duplicate prefixes within that pinned manifest, ascending lexical order.
- `docs/RECRUITOS_MIGRATION_MANIFEST_VERIFICATION.md` records 41/41 path/blob matches against the pinned Git tree, not truncated. It explicitly does not certify SQL syntax, dependencies, replay, rollback, ACL/RLS or runtime behavior.
- The cross-branch collision does not invalidate the pinned manifest's internal uniqueness result; it proves a separate exception branch has an un-reconciled colliding filename. PostgreSQL 17 replay/rollback and catalog checks were not run.

### Decision and safety
- Integration remains the broadest previously inventoried whole-product coverage candidate, not a verified stable/buildable baseline. It is 48 commits behind development and has no matching exact-pinned-SHA CI runs or PostgreSQL replay evidence.
- **No development integration PR created**: exact-head CI and disposable PostgreSQL gates are unmet; the high-value FIFO/entitlements exception has an unresolved migration version collision.
- Ten new branch comparisons completed. Cumulative recorded comparisons are at least 43/328 against prior 33/328, leaving at least 285 not yet compared; semantic review remains incomplete.
- No tests, build, lint or database replay were run. No branch/PR merged, retargeted, deleted or force-pushed; no Production/shared Supabase access, migration execution, deployment, secrets/DNS/payment configuration change.

## Automation run 16 — fresh inventory, migration collision reconciliation and comparison batch (2026-12-16 06:25 IST)

### Fresh repository state
- Branch search pagination completed this run: 100 + 100 + 100 + 29 = **329 branch names**; continuation ended after the fourth page (cursor `MzI5`). Search action exposes names only, not branch HEAD SHAs, so this run does not claim a new exact SHA for every ref.
- PR search action did not return a usable PR inventory: the `is:pr` query returned issue #281 (not a PR record), and the closed query returned no records. Therefore no current total/open/merged/closed PR count is asserted. The last complete PR census in the repository remains the 2026-12-12 snapshot (313 total); it is historical, not current.
- Fresh compare of integration branch ref `codex/recruitos-clean-consolidation-20261129`: **267 ahead / 1 behind main**, **267 ahead / 48 behind development**; common merge base remains `b714c7a6840ca05a1760b106e3437d2c2667beba`. Current main SHA returned: `c2c47cbd062e3427bb21c05bebce2554c35290d6`. Development SHA remains last observed `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6` (not newly returned in this compare).
- Pinned application-code evidence SHA remains `cef1fa228708b926e8a700dac3016818004f51f2`; do not conflate it with later documentation commits. Its push-event workflow lookup returned **0 runs**. This is absence of a matching run, not a test pass.

### Fresh branch comparisons against integration
| Branch | Ahead | Behind | Changed paths | Migration paths | Test paths |
|---|---:|---:|---:|---:|---:|
| `codex/ai-credit-reservation-lifecycle` | 165 | 267 | 52 | 3 | 18 |
| `codex/ai-credit-schema-readiness-gate` | 266 | 267 | 63 | 4 | 23 |
| `codex/ai-entitlements-and-fifo-credit-migrations-20261129-r1` | 354 | 267 | 118 | 19 | 41 |
| `codex/backup-restore-migration-fix-20261213` | 40 | 21 | 2 | 1 | 0 |
| `codex/cashfree-order-reference-hardening-20261215` | 3 | 21 | 3 | 0 | 1 |

The three AI-credit refs share merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; the backup/Cashfree refs share later base `170be91318aefc710859b38461ea705fb9a88795`. These are ancestry and changed-path facts, not semantic uniqueness proofs.

### Material migration-source reconciliation (exact file evidence)
- Integration manifest `docs/RECRUITOS_MIGRATION_SOURCE_MANIFEST.md` pins source commit `2c1660cfe0726cba198129cee6e5a4ffc46f3ed6`, 41 migration paths, and reports zero duplicate prefixes **within that pinned manifest**. Verification document records 41/41 path/blob matches against the pinned Git tree; it explicitly does not certify SQL replay, rollback or runtime behavior.
- Integration migration `20261128120000_recruitos_migration_version_collision_marker.sql` (blob `4cc8a496d22884cbef26a08c99b78a7a9f68f669`) is a marker only. Its comments state the two original bodies were moved to unique versions `20261128121000_recruitos_atomic_team_store_audit.sql` and `20261128122000_recruitos_data_migration_commit_reconciliation.sql`.
- The integration's moved reconciliation migration at `20261128122000_recruitos_data_migration_commit_reconciliation.sql` has blob `a86ced58fe0eba4bd57ff5e3eefc7996e3c1f0e2`.
- The entitlements/FIFO exception branch still names the **same exact blob** `a86ced58fe0eba4bd57ff5e3eefc7996e3c1f0e2` as `20261128120000_recruitos_data_migration_commit_reconciliation.sql`. Thus this particular migration body is already represented in integration under the collision-resolved `20261128122000` version. Do **not** import the exception branch's old `20261128120000` filename; that would reintroduce a version collision. This is a confirmed duplicate/superseded migration path/body, not proof that the entire FIFO/entitlements branch is redundant (it still has 19 migration and 41 test paths in its comparison).
- The other moved integration migration `20261128121000_recruitos_atomic_team_store_audit.sql` is present at a distinct version. Ordered replay still needs disposable PostgreSQL validation.

### Exception ledger correction (sampled)
- **Critical:** remaining AI-credit/FIFO entitlement and reservation changes; owner-bootstrap hardening #316; Cashfree order-reference guard #317; choose one reviewed backup-restore correction from competing alternatives #315/#318.
- **Useful:** interview evidence summaries, agency onboarding and agreement registry/export pending patch-level semantic review.
- **Duplicate/superseded (confirmed):** the exact reconciliation migration blob above, already present at integration version `20261128122000`; exclude the stale `20261128120000` copy from recovery. #315/#318 remain competing edits to the backup-restore migration, not proven identical patches.
- **Conflict/blocked:** integration is 48 commits behind development; exact pinned code SHA has no push run; PostgreSQL 17 replay/rollback/catalog checks missing; PR inventory connector returned unusable data this run.
- **Irrelevant/obsolete:** none confirmed. **Safe-to-clean branches:** none certified.
- Counts are change-family samples, not final repository-wide exception totals; 329 refs have been enumerated but semantic comparison of every branch is not complete.

### Test and safety evidence
- This run executed no application test, build, lint, browser E2E or SQL replay. Exact pinned candidate push workflow matches: **0**.
- No new development PR created: candidate has not met exact-head CI and disposable database gates, and integration is 48 commits behind development.
- No source migration was edited. No branch/PR merged, retargeted, deleted or force-pushed; no production/shared Supabase access, migration execution, deployment, secrets/DNS/payment configuration changes or live payment action.


### Run 16 ledger counts and PR decision clarification
- Branches enumerated: **329**. Recorded comparison progress: prior cumulative **at least 43/328** plus 5 new comparisons in run 16 = **at least 48/328**; this is not complete all-branch semantic accounting.
- Sampled exception families only: **critical 4** (AI-credit/FIFO remaining stack; #316 owner-bootstrap; #317 Cashfree; one backup-restore correction from #315/#318), **useful 3**, **duplicate/superseded 1 confirmed migration body** (exact blob `a86ced58fe0eba4bd57ff5e3eefc7996e3c1f0e2`), **conflict/blocked 4** (development divergence, no exact-SHA CI, PostgreSQL replay/catalog gates missing, current PR-search action unusable), **irrelevant/obsolete 0 confirmed**, **safe-to-clean 0 certified**. Counts are sampled families, not repository-wide totals.
- Candidate PR link: **none**. No PR targeting `development` was created because no exact-head passing CI or disposable PostgreSQL replay is available and integration is 48 commits behind development. Candidate branch remains `codex/recruitos-clean-consolidation-20261129`; pinned application-code evidence SHA is `cef1fa228708b926e8a700dac3016818004f51f2` (not asserted as the latest branch HEAD).
- Current PR total/status counts: **not verified** this run. Connector search did not return PR records reliably; do not reuse the 2026-12-12 historical 313 count as current.

## Automation run 17 — fresh GitHub inventory and migration source review (2026-12-16 07:24 IST)

### Fresh repository state
- Branch search pagination completed: pages of 100 + 100 + 100 + 29, followed by a terminal empty page (cursor exhausted). **329 branch names** currently enumerated.
- PR search returned 100 open results (connector/search cap reached) and 32 closed results. The current full PR census is **not complete**: do not infer a total or reuse a historical total. The newest observed open PR records include the migration audit, two competing backup-restore fixes, Cashfree webhook hardening and owner-bootstrap SECURITY DEFINER hardening.
- Candidate branch ref: `codex/recruitos-clean-consolidation-20261129`. Fresh compare reports **270 ahead / 1 behind main** and **270 ahead / 48 behind development**; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Main base SHA returned `c2c47cbd062e3427bb21c05bebce2554c35290d6`.
- Exact reviewed commit object `099f114fd06d21cb7b8d28c57dbc4881015657c0` was fetched successfully. The connector's compare response does not expose the candidate ref's head SHA, so treat this as the reviewed commit snapshot, not a newly proven current branch-tip SHA.
- Candidate compare reports 202 changed paths; it includes Worker APIs, UI, tests, migration inventory and extensive operational documentation. It also modifies CI/deploy workflow files; these need explicit review before integration.

### PR and CI evidence
- Current PR search: 100 open matches (capped) and 32 closed matches; **complete PR inventory not established**.
- Workflow lookup for reviewed commit `099f114fd06d21cb7b8d28c57dbc4881015657c0`: 0 push runs and 0 pull_request runs returned.
- Prior pinned code SHA `cef1fa228708b926e8a700dac3016818004f51f2`: 0 push and 0 pull_request runs returned in this refresh.
- These zero-result lookups are absence of matching run records, not successful CI. No application tests, build, lint, browser E2E or database replay were executed in this run.

### Migration source evidence
- Re-fetched `docs/RECRUITOS_MIGRATION_SOURCE_MANIFEST.md` and `docs/RECRUITOS_MIGRATION_MANIFEST_VERIFICATION.md` from candidate ref. The manifest pins source commit `2c1660cfe0726cba198129cee6e5a4ffc46f3ed6`, source tree `336e744dc302f581a7404425795d3c98064cc36a`, 41 SQL migration files and 41/41 exact path/blob matches; the manifest says 0 duplicate 14-digit prefixes and ascending lexical ordering. This is pinned-source inventory evidence, not proof that the current candidate ref contains exactly that same tree or that SQL executes correctly.
- Re-fetched candidate migration `supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql`, blob `2e6f692a29a40898e353e6806f6fb4fea2508118`. Reviewed beginning of function: dependency preflight checks agencies, workspace_memberships, workspace_stores and ai_credit_ledger; function is SECURITY DEFINER with `search_path = pg_catalog, pg_temp`; payload validation and ledger bound are present. Associated test `worker-api/backupRestoreMigration.test.js` checks owner membership, row locking/CAS fields, idempotency conflict handling, audit append, service_role-only execute grant, and absence of table/policy/RLS DDL. This is static source/test inspection only; assertions were not run and complete SQL/catalog review remains outstanding.
- `server/migrationVersionUniqueness.test.js` statically enforces 14-digit filename prefixes and uniqueness. It was inspected, not executed.
- Candidate `package.json` defines `npm test` as Node test suites, `npm run build` as Vite build and `npm run lint` as oxlint. None were run in this automation pass.

### Candidate decision
- Keep `codex/recruitos-clean-consolidation-20261129` as the **coverage-leading review candidate only**. Exact reviewed commit object: `099f114fd06d21cb7b8d28c57dbc4881015657c0`.
- Known gaps: 48 commits behind development; current branch tip SHA not exposed by branch-search/compare response; exact-SHA CI missing; no test/build/lint run; no disposable PostgreSQL 17 replay/rollback; no full catalog audit for RLS, grants, tenant isolation, idempotency and SECURITY DEFINER functions; full PR inventory remains capped.
- No integration PR to development created: candidate has not met build/CI and disposable database gates, and its divergence from development is material. Do not promote the candidate as buildable/stable yet.

### Exception handling and safety
- Retain AI-credit reservation/FIFO/entitlement branch family for semantic recovery review; the stale reconciliation SQL body was previously confirmed identical to the candidate's `20261128122000` body and must not be reintroduced under the colliding 12:00 prefix.
- Retain owner-bootstrap hardening PR #316 and Cashfree webhook hardening PR #317 as independent security exceptions.
- PRs #315 and #318 are competing backup-restore corrections on the same migration path; inspect both patches and select at most one after disposable tests.
- No branch/PR merged, retargeted, deleted or force-pushed. No migration executed against Production or shared Supabase. No deployment, DNS, secrets, payment settings or shared environments changed. No tests/build/lint/replay were run.
- Branch inventory is complete by name (329); all-branch semantic comparison and exception recovery are not complete. No safe-to-delete branch has been certified.

## Automation run 11 — current GitHub baseline verification (2026-12-16 07:25 IST)

### Inventory
- Branches: **329**, freshly completed with pagination 100 + 100 + 100 + 29, followed by a final empty page (cursor null).
- PR inventory: a reliable current all-state total was not returned. The issue-search connector surfaced issue #281 for an is:pr query; direct pull-list fetch returned only the default 30 records despite page parameters. Do not reuse 319 as a fresh total. Latest observed PR is #320.
- Repository is public; default branch main; linked GitHub account has admin/maintain/push permissions.

### Current integration baseline
- Branch: codex/recruitos-clean-consolidation-20261129
- **Exact current branch HEAD: 7271ef746c76ef576b141463873518af16069016** (fetched from Git refs API).
- Main SHA c2c47cbd062e3427bb21c05bebce2554c35290d6; compare **271 ahead / 1 behind**, 202 changed paths.
- Development SHA ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6; compare **271 ahead / 48 behind**, 202 changed paths.
- Common merge base b714c7a6840ca05a1760b106e3437d2c2667beba.
- Recursive tree at current HEAD: **289 entries, not truncated; 41 SQL migration files, 94 test-related paths, 100 worker-named paths, 49 server paths, 33 src paths**. These are current-tree counts, not changed-path counts.
- Prior pinned code-evidence commit cef1fa228708b926e8a700dac3016818004f51f2 is not current HEAD.

### CI and PR evidence
- Exact current HEAD 7271ef746c76ef576b141463873518af16069016: push-event workflow lookup returned **0 runs**; no pass is established.
- PR #189 is Open/Draft, 9 commits / 12 files, mergeable=true; narrow Admin Integrations increment, not whole-product baseline. Recorded workflows 46110824364 and 46110824351 failed. Focused 10/10 and 2/2 tests are not full-suite evidence.
- PR #320 and #319 are Open/Draft documentation-only audit handoffs; both report mergeable=false and target integration at stale base SHA 170be91318aefc710859b38461ea705fb9a88795.
- PR #318 backup-restore, #317 Cashfree provider-order, and #316 owner-bootstrap hardening remain separate Draft candidates. Source review is not disposable PostgreSQL replay.

### New comparisons against current integration HEAD
| Branch | Ahead | Behind | Changed paths | Migration paths | Test paths |
|---|---:|---:|---:|---:|---:|
| AI billing current worker | 398 | 271 | 151 | 19 | 59 |
| AI entitlements/FIFO | 354 | 271 | 118 | 19 | 41 |
| Backup restore current-integration fix | 4 | 25 | 3 | 1 | 0 |
| Cashfree order-reference hardening | 3 | 25 | 3 | 0 | 1 |
| Owner-bootstrap search-path hardening | 6 | 25 | 2 | 1 | 0 |
- AI-credit branches share merge base b714c7a6840ca05a1760b106e3437d2c2667beba and are materially divergent.
- The three focused hardening branches share merge base 170be91318aefc710859b38461ea705fb9a88795. Counts are narrow source deltas, not proof that PRs are safe to merge.

### Exception ledger — sampled, not repository-wide
- **Critical:** AI-billing/FIFO and reservation families; owner-bootstrap SECURITY DEFINER hardening (#316); one backup-restore migration repair (#315 or #318, choose at most one); Cashfree provider-order guard (#317).
- **Useful:** agency onboarding, agreement registry/export, AI interview evidence summaries, pending semantic review.
- **Duplicate/superseded:** previously confirmed FIFO migration body exact blob match is already represented at a later integration version; do not reintroduce stale colliding timestamp. #315/#318 compete on one migration path, not identical branch histories.
- **Conflict/blocked:** candidate is 48 commits behind development; no exact-HEAD push workflow; #189 CI failed and parent stack remains Draft; #316–#320 are stale-base Draft PRs and report mergeable=false.
- **Irrelevant/obsolete:** 0 newly confirmed. **Safe-to-clean:** 0 certified.
- Branch names are enumerated, but only a subset has commit/path comparisons and semantic classification. No full consolidation claim.

### Validation and next safe actions
- Full exact-HEAD application CI (install, tests, build, lint), browser/API regression and disposable PostgreSQL 17 ordered replay/rollback/catalog checks are **not verified**. No tests/build/lint/database replay were run in this inventory run.
- Migration Audit & Fix: choose one reviewed backup-restore patch only after exact patch comparison and disposable PostgreSQL 17 replay; keep #316 and #317 independent; reconcile AI-credit migrations before recovery.
- No development-target PR opened because integration is not proven stable and no candidate passed exact-head CI plus migration gates.
- No merge, retarget, deletion, force-push, production/shared Supabase access/write, migration execution, deployment, live payment, secret/DNS/config change.

## Automation run 12 — fresh baseline refresh (2026-12-16 08:24 IST)

### Repository state
- Repository metadata refreshed: public, default branch `main`; connected GitHub account has admin/maintain/push permissions.
- Branch enumeration completed through cursor pagination: 100 + 100 + 100 + 29; terminal cursor null. **329 branch names** observed.
- Open PR search returned 100 records (search result cap reached); the latest visible records include #320 through #315. This is not a complete open-PR census. Closed/all-state PR census not completed in this run; do not claim a total.
- No branch was deleted, renamed, force-pushed or merged.

### Exact baseline HEAD and comparisons
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`
- **Fresh current HEAD from Git refs API: `70e497115b661877ea428662f85c845cbcd29e52`**.
- Main SHA: `c2c47cbd062e3427bb21c05bebce2554c35290d6`; comparison candidate vs main: **273 ahead / 1 behind**, 273 commits in compare response.
- Development SHA: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; comparison candidate vs development: **273 ahead / 48 behind**, 273 commits in compare response.
- Candidate recursive Git tree: **289 entries, truncated=false**.
- Current tree contains **41** files under `supabase/migrations/*.sql`. Ordered filename inventory and exact paths were emitted in the audit run; the 41 paths span 2026-11-18 through 2026-11-30. This is an inventory, not proof of dependency closure or execution safety.
- Previous pinned candidate SHA `099f114fd06d21cb7b8d28c57dbc4881015657c0` is stale; previous exact HEAD `7271ef746c76ef576b141463873518af16069016` is also stale. Use `70e497115b661877ea428662f85c845cbcd29e52` for future checks.

### CI evidence
- Requested exact-HEAD workflow runs for events `push` and `pull_request`; connector response did not provide usable run records (null/empty payload). **No successful or failed run can be asserted from this query.**
- Exact-HEAD combined status lookup from prior run had no status records; current SHA combined status was not independently established in this run.
- No application tests, build, lint, disposable PostgreSQL replay, rollback, RLS/grant catalog checks, or tenant-isolation tests were executed.

### PR and exception status
- Open PR search returned 100 records and was capped; visible relevant PRs remain:
  - #315 and #318: competing repairs to the same backup/restore migration; compare exact patches and select at most one only after disposable DB validation.
  - #316: owner-bootstrap SECURITY DEFINER/search_path hardening; preserve as independent security exception.
  - #317: Cashfree provider-order matching guard; preserve as independent payment-integrity exception.
  - #319/#320: documentation-only audit handoffs, stale base SHA `170be91318aefc710859b38461ea705fb9a88795`, both Draft; do not use as integration evidence.
- No integration PR to `development` created: candidate remains 48 commits behind development and exact-HEAD CI plus disposable PostgreSQL gates are unproven. Creating a whole-baseline PR now would be reviewable but not evidence-backed or safe.
- Other branch families remain exception-only until semantic diff: AI credit reservations/FIFO/entitlements; agency onboarding; agreement registry/export; AI interview evidence; owner bootstrap; Cashfree; backup/restore. Do not reintroduce the previously identified stale FIFO migration body at the 12:00 version; candidate contains the reconciled later 12:20 path.

### Decision and blockers
- Keep this branch as **coverage-leading candidate only**, not certified buildable/stable.
- Main blockers: exact SHA CI/build/test evidence; full semantic audit of all 41 migration bodies and dependency ordering; disposable PostgreSQL 17 replay + rollback/replay; catalog proof for RLS/FORCE RLS, grants, tenant isolation, idempotency and SECURITY DEFINER/search_path; full PR inventory; semantic comparison of all 329 branches.
- No Production/shared Supabase migration, no Preview/shared database write, no deployment, no DNS/secret/payment-setting change, and no branch/PR mutation performed.
- Next safe work: obtain exact SHA workflow/check evidence; run tests/build/lint in an isolated disposable environment; then PostgreSQL 17 replay and catalog assertions. Only after all gates pass, open one integration PR to `development`.


## 2026-12-16 — fresh GitHub reconciliation (automation run 11)

### Refreshed repository state
- Branch enumeration completed through GitHub REST pagination: 100 + 100 + 100 + 29 = **329 branches**; page 5 was empty.
- Pull requests fetched directly from the REST `/pulls?state=all&per_page=100&page=N` endpoint: **319 total** (287 open, 32 closed; 20 merged, 12 closed unmerged). Highest observed PR number: **#320**.
- The earlier #313 status in this handoff was stale: **PR #313 is now closed and merged**, merge commit `e854cf5a5f0448aee8ad3c26fa71ecbabe345e99`. It merged Phase 0 work into the canonical integration branch, not into `development`.

### Candidate and ancestry (fresh API comparisons)
- Whole-product candidate remains `codex/recruitos-clean-consolidation-20261129`, exact current HEAD `70e497115b661877ea428662f85c845cbcd29e52`.
- `main` HEAD: `c2c47cbd062e3427bb21c05bebce2554c35290d6`; compare: candidate is **273 ahead / 1 behind**, 202 changed paths, including 33 migration paths and 79 test-related paths.
- `development` HEAD: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; compare: candidate is **273 ahead / 48 behind**, same merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`, 202 changed paths.
- The pinned candidate recursive tree has 41 SQL migration files. The 33 migration paths above are changed paths in the comparison, not the total migration inventory.
- Phase 0 PR #313 head was `f3b03e304faf8a1d9485cf11dfaebd402b3e40b9`; its base was the canonical branch at `cd1b014badfa050fdf91e8ed2acec613d41e069b`. Its CI evidence is specifically for earlier code-bearing head `495e415c7a3eb4f12170aaba825f65dd934ef799`: RecruitOS CI run **47518703879** and Quality checks **47518703869**, both completed success. Do not attribute those runs to current integration HEAD `70e4971...`.
- Current integration HEAD push-event workflow lookup returned **0 runs**. Current integration and development PR eligibility therefore remain unproven at exact HEAD.

### Targeted exception comparisons against current integration HEAD

| Branch | Ahead | Behind | Changed paths | Migration paths | Test paths |
|---|---:|---:|---:|---:|---:|
| backup-restore-migration-fix-20261213 | 40 | 27 | 2 | 1 | 0 |
| cashfree-order-reference-hardening-20261215 | 3 | 27 | 3 | 0 | 1 |
| backup-restore-fix-current-integration-20261215 | 4 | 27 | 3 | 1 | 0 |
| migration-audit-evidence-20261215-run11 | 1 | 27 | 1 | 0 | 0 |
| migration-audit-handoff-20261215-run11 | 4 | 27 | 1 | 0 | 0 |
| ai-entitlements-and-fifo-credit-migrations-20261129-r1 | 354 | 273 | 118 | 19 | 41 |
| billing-durable-read-plan-catalogue-current-data-migration-20261201-r1 | 412 | 273 | 195 | 30 | 64 |

Owner-bootstrap PR branch comparison by guessed branch name returned 404; do not infer its branch name or classify its patch from that failed lookup. PR #316 remains a distinct review candidate and requires fetching its actual head ref before further comparison.

### PR and exception reconciliation
- PR #313: **merged into integration**, not development. It records 41 migration files with unique 14-digit version prefixes and the owner-setup filename reconciliation to `20261130084827`; this is source inventory evidence, not PostgreSQL replay evidence.
- PRs #315/#318: competing fixes for the same backup-restore migration; keep mutually exclusive until source patch and disposable PostgreSQL validation choose one.
- PR #316: owner-bootstrap SECURITY DEFINER/search_path hardening; source change is separate from backup/restore.
- PR #317: Cashfree provider-order reference guard; CI and webhook replay validation still required.
- PRs #319/#320: documentation/audit evidence only; both remain open Draft on the canonical branch.
- Fresh targeted comparison confirms AI entitlements/FIFO and billing durable-read catalogue branches contain substantial independent work (118/195 changed paths respectively); do not label them duplicates or recover them wholesale.

### Decision
- Keep the canonical integration branch as the coverage-leading candidate; **do not open a whole-baseline PR to development yet**. It remains 48 commits behind development, has no current-HEAD push workflow run, and the 41-migration chain has not passed disposable PostgreSQL 17 ordered replay/rollback plus catalog assertions.
- Exact green CI is proven only on PR #313's historical code-bearing head `495e415...`, not the present integration HEAD.
- No full semantic comparison of all 329 branches is complete. Targeted comparison rows above are evidence for sampled branches only; no repository-wide exception totals or safe-to-clean branches are certified.
- No application source recovery, merge, retarget, branch deletion, force-push, Production/shared Supabase operation, deployment, secret/DNS/payment change, or live payment action occurred.


## Automation run 13 — fresh GitHub baseline verification (2026-12-16 09:24 IST)

### Repository inventory (fresh REST pagination)
- Repository: `recruitosapp-collab/RecruitOS`; public; default branch `main`; connected account has admin/maintain/push permissions.
- Branches: **329**. Branch search pages returned 100 + 100 + 100 + 29; terminal page returned 0 and cursor null.
- Pull requests: **319 total** from direct REST `/pulls?state=all&per_page=100&page=N` pagination (100 + 100 + 100 + 19). Status counts: **287 open, 32 closed; 20 merged and 12 closed unmerged**. Highest PR number #320.
- PR #313 is **closed/merged**, merged 2026-12-11T11:20:35Z into the canonical integration branch; merge commit `e854cf5a5f0448aee8ad3c26fa71ecbabe345e99`. It did not merge into development.

### Candidate branch and exact ancestry
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`.
- **Fresh current branch HEAD: `38e695be3c6849f0b03736d0858458ce7f1ed13c`** (Git refs API).
- Main HEAD: `c2c47cbd062e3427bb21c05bebce2554c35290d6`; candidate compare: **276 ahead / 1 behind**, status diverged, **202 changed paths**.
- Development HEAD: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; candidate compare: **276 ahead / 48 behind**, status diverged, **202 changed paths**.
- Common merge base for both comparisons: `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Candidate recursive tree at HEAD: **289 entries, truncated=false**; **41 SQL migrations**, **94 test-related paths**, 93 worker-api/worker paths, 49 server paths and 34 src paths.
- The candidate is the **coverage-leading inspected whole-product candidate**, not yet proven to be the single most stable repository-wide baseline: not all 329 branches have semantic comparisons and full CI/database validation is missing.
- Code-bearing comparison anchor `7271ef746c76ef576b141463873518af16069016` is five commits behind current HEAD; comparison shows only the two audit documentation files changed between that anchor and current HEAD. Do not confuse the previous pinned SHA `70e497115b661877ea428662f85c845cbcd29e52` with current HEAD.

### Exact CI/test evidence
- Current candidate HEAD `38e695be3c6849f0b03736d0858458ce7f1ed13c`: push-event Actions query returned **0 workflow runs**; combined status query returned **0 status entries**. This is no evidence of a pass.
- Code-bearing anchor `7271ef746c76ef576b141463873518af16069016`: push-event Actions query also returned **0 runs**.
- Historical PR #313 code-bearing head `495e415c7a3eb4f12170aaba825f65dd934ef799`: RecruitOS CI run **47518703879** and Quality checks **47518703869** were successful. These results apply only to that historical PR head, not current integration HEAD.
- No full application test, build, lint, browser E2E, disposable PostgreSQL 17 replay/rollback, or RLS/grant/SECURITY DEFINER catalog validation was run in this automation run.

### Fresh critical PR patch comparisons against candidate HEAD
All comparisons below use base `38e695be3c6849f0b03736d0858458ce7f1ed13c`:
| PR | Head SHA | Ahead / behind | Changed paths | Distinct source finding |
|---|---|---:|---:|---|
| #315 | `d4209575fae356381735ca8705055ed15c067765` | 40 / 30 | 2 | Same backup-restore migration path as #318 |
| #316 | `2e59266fdf3e9401da533189f8d564923d86ed2e` | 6 / 30 | 2 | Separate owner-bootstrap SECURITY DEFINER hardening migration |
| #317 | `802131ffeef1b4e88aad2e7763c0416046bc2616` | 3 / 30 | 3 | Cashfree Worker webhook provider-order matching + regression test |
| #318 | `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85` | 4 / 30 | 3 | Competing correction to the same backup-restore migration |
| #320 | `19d7b0e9121fb721bbbabff78cc30f4ae67122ac` | 4 / 30 | 1 | Documentation-only audit handoff |
- PRs #315, #316, #317, #318 and #320 are all Open/Draft and based on the integration branch at recorded base SHA `170be91318aefc710859b38461ea705fb9a88795`, not current HEAD. Do not treat mergeable status as established.
- AI entitlements/FIFO branch: 354 ahead / 276 behind, 118 changed paths, 19 migration paths, 41 test paths.
- Billing durable-read catalogue branch: 412 ahead / 276 behind, 195 changed paths, 30 migration paths, 64 test paths.
- Both large AI/billing stacks are divergent and contain substantial independent work; do not classify as duplicates or merge wholesale.

### Exception ledger — inspected sample, not final repository-wide totals
- **Critical:** owner-bootstrap hardening (#316); Cashfree provider-order guard (#317); one backup-restore correction (#315 or #318, mutually exclusive); AI entitlements/FIFO stack; billing durable-read stack.
- **Useful:** documentation-only migration audit handoffs (#319/#320) and noncritical feature increments pending semantic review.
- **Duplicate/superseded:** #315 and #318 overlap on the same migration file and are competing alternatives; choose at most one after exact source/test review. Previously confirmed FIFO body collision remains reconciled at the candidate's later migration version; do not reintroduce the old timestamp.
- **Conflict/blocked:** candidate is 48 commits behind development; current exact-head CI is absent; #315–#320 PRs use a stale recorded base SHA; PostgreSQL replay/catalog checks pending.
- **Irrelevant/obsolete:** 0 newly confirmed. **Safe-to-clean:** 0 certified.
- Branch enumeration is complete, but semantic comparisons and unique-change accounting across all branches are not. Do not claim full consolidation.

### Baseline decision and blockers
- Keep this integration branch as the current **coverage-leading candidate only**.
- No new PR to development created: current HEAD has no verified CI, candidate is 48 commits behind development, the critical source patches are still unvalidated, and the 41-migration chain lacks disposable PostgreSQL 17 replay/rollback/catalog evidence.
- PR #313 is merged into integration and supplies historical green CI evidence only; it does not certify current HEAD.
- Next safe steps: run exact-current-HEAD CI/tests/build/lint in an isolated GitHub workflow; compare and test only one backup-restore patch; independently validate #316 and #317; reconcile AI/billing migration dependencies; perform ordered disposable PostgreSQL 17 replay and rollback; continue remaining branch comparisons.
- No branch deletion, merge, retarget, force-push, production/shared Supabase access/write, migration execution, deployment, secret/DNS/payment configuration change, or live payment action occurred.


## Automation run 14 — fresh baseline and migration blocker verification (2026-12-16 09:25 IST)

### Fresh repository inventory
- Repository: `recruitosapp-collab/RecruitOS`; default branch `main`.
- Branch REST pagination: 100 + 100 + 100 + 29 = **329 branches**; no additional branch page.
- Pull request REST pagination: open 100 + 100 + 87 = **287 open**; closed page returned **32**. The preceding complete all-state census records 20 merged and 12 closed unmerged, for **319 PRs total**. Current run reconfirmed all 287 open and 32 closed records; no PR was modified.
- Candidate migration directory `supabase/migrations/`: **41 SQL files**, fetched from the current candidate branch. All 14-digit filename prefixes are unique and sorted ascending. This is filename inventory only, not proof of SQL execution/dependency correctness.

### Current baseline and exact ancestry
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`.
- Fresh Git refs HEAD: **`480b093ceb999d1d9a8054195b12e32a7d9efb2e`**.
- The two commits after application snapshot `38e695be3c6849f0b03736d0858458ce7f1ed13c` change only `docs/RECRUITOS_BASELINE_EXCEPTION_LEDGER_20261216.md` and `docs/RECRUITOS_CONTINUOUS_HANDOFF.md`; no application source or migration path changed in those two commits.
- Main HEAD: `c2c47cbd062e3427bb21c05bebce2554c35290d6`; candidate comparison: **278 ahead / 1 behind**, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`, 202 changed paths.
- Development HEAD: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; candidate comparison: **278 ahead / 48 behind**, same merge base, 202 changed paths.
- The application snapshot is a coverage-leading inspected candidate, not a proven safest/buildable baseline. Only sampled branches have semantic exception comparisons; all 329 names are inventoried but not all 329 changes have been classified.

### Exact current CI evidence
- Actions run listing filtered to the candidate branch returned **0 runs**.
- Exact current HEAD `480b093ceb999d1d9a8054195b12e32a7d9efb2e`: push and pull_request workflow-run lookups both returned **0 runs**; combined status list returned **0 checks**.
- The two successful CI runs associated with historical PR #313 head `495e415c7a3eb4f12170aaba825f65dd934ef799` remain historical evidence only. They do not validate the current candidate application snapshot or current HEAD.
- No local npm test/build/lint or disposable PostgreSQL command was executed in this run; the automation runtime did not provide an established disposable RecruitOS checkout/database. Do not describe these checks as passing.

### Direct SQL source findings — blockers confirmed
- Current candidate backup/restore migration blob: `2e6f692a29a40898e353e6806f6fb4fea2508118`.
- In `supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql`, line 166 contains an unterminated regex string:
  `or coalesce(v_entry ->> 'creditsDelta', '') !~ '^-?[0-9]+`
  The quote/regex is not closed before the next SQL line. This is a concrete SQL syntax blocker; the 41-file manifest and filename checks do not catch it. Do not integrate this migration unchanged.
- Current owner-bootstrap migration blob: `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a`. Its SECURITY DEFINER function declares `set search_path = public, pg_temp`; this is not the restricted catalog-only search path required for a hardened definer function. PR #316 is the separate hardening exception and must be patch-reviewed and tested before selecting its correction.
- The backup/restore function does use `set search_path = pg_catalog, pg_temp`, revokes execute from public/anon/authenticated and grants service_role. Those positive source observations do not offset the malformed regex or replace replay/catalog tests.
- No SQL syntax checker or PostgreSQL parser was run; the malformed quote was found by direct source inspection.

### PRs and exceptions preserved
- PR #315 and #318 remain competing repairs to the same backup/restore migration; compare exact changed patch and regression assertions, select at most one, and verify in disposable PostgreSQL before integration.
- PR #316 is the separate owner-bootstrap SECURITY DEFINER/search_path hardening exception.
- PR #317 is the separate Cashfree provider-order matching guard.
- PR #320 is documentation-only audit handoff. It remains open/Draft and its recorded base is stale relative to current candidate HEAD.
- AI entitlements/FIFO and billing durable-read/catalogue stacks remain large divergent exception families; do not merge either wholesale. Continue exception-only comparison and dependency mapping.
- Branch inventory is complete; full unique-change reconciliation across all branches is not. No safe-to-delete branch is certified.

### Decision and safety
- Keep the canonical branch as the coverage-leading review candidate only.
- **Do not create the Development integration PR yet.** Candidate remains 48 commits behind Development; current-head CI is absent; backup/restore SQL has a concrete syntax defect; owner-bootstrap definer search_path needs hardening; full ordered PostgreSQL 17 replay/rollback, RLS/grants, tenant isolation and idempotency validation remain unproven.
- No branch/PR merge, retarget, deletion, force-push, deployment, Production/shared Supabase query/write, migration execution, secret/DNS/payment configuration change, or live payment action occurred.
- The separate All-Branch Consolidation automation remains a coordination workstream; this run records the same canonical candidate and blockers in this shared handoff. Do not start a second integration/merge path.


## Automation run 11 — fresh GitHub verification (2026-12-16 10:26 IST)

### Repository inventory
- Direct GitHub REST pagination refreshed: branches **329** (100 + 100 + 100 + 29); pull requests **319** (100 + 100 + 100 + 19): **287 open, 32 closed; 20 merged, 12 closed unmerged**. Highest PR number #320.
- PR #313 remains merged into canonical integration (not development), merge commit `e854cf5a5f0448aee8ad3c26fa71ecbabe345e99`.

### Candidate and ancestry — fresh refs
- Candidate: `codex/recruitos-clean-consolidation-20261129`.
- **Fresh current HEAD: `6125e541702a7af0b59739ab81fbd179c445b86e`.**
- Main HEAD: `c2c47cbd062e3427bb21c05bebce2554c35290d6`; candidate **279 ahead / 1 behind**, 202 changed paths.
- Development HEAD: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; candidate **279 ahead / 48 behind**, 202 changed paths.
- Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Candidate remains the coverage-leading inspected whole-product candidate, not a certified stable baseline. The prior tree inventory recorded 289 entries, 41 SQL migrations and 94 test-related paths; this run did not re-fetch the complete tree.
- The branch advanced since the prior audit; prior SHA `480b093ceb999d1d9a8054195b12e32a7d9efb2e` is no longer current.

### Exact current-head CI evidence
- Push workflow query for current HEAD `6125e541702a7af0b59739ab81fbd179c445b86e`: **0 runs**.
- Pull-request-event workflow query: connector returned no usable run collection; no pass/fail can be asserted.
- No full application tests, build, lint, browser E2E or disposable PostgreSQL 17 replay/rollback were executed in this run.
- Historical evidence recorded in this handoff: correction source commit `69066bf7b02c930044ee79ba822b42f88b189fc8` had RecruitOS CI run **49515949383** and Quality checks run **49515949588**, both successful for npm ci, test, build and lint. This evidence is tied to that exact historical correction commit; do not attribute it to current candidate HEAD or assume it is the latest #318 PR head.

### Fresh critical PR comparisons against current candidate
All comparisons use base `6125e541702a7af0b59739ab81fbd179c445b86e`:
| PR | Head SHA | Ahead / behind | Changed paths | Source finding |
|---|---|---:|---:|---|
| #315 | `d4209575fae356381735ca8705055ed15c067765` | 40 / 33 | 2 | Backup-restore SQL correction alternative |
| #316 | `2e59266fdf3e9401da533189f8d564923d86ed2e` | 6 / 33 | 2 | Separate owner-bootstrap forward hardening migration |
| #317 | `802131ffeef1b4e88aad2e7763c0416046bc2616` | 3 / 33 | 3 | Cashfree missing provider-order-reference rejection + regression test |
| #318 | `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85` | 4 / 33 | 3 | Backup-restore SQL correction plus migration audit evidence |
- All four are Open/Draft and diverged from current candidate; none is approved for merge.
- #315 and #318 both change `supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql`; they are competing alternatives, not two independent fixes. Do not combine both.
- #316 source proposes a forward-only owner-bootstrap hardening migration; it must not rewrite the already-applied historical migration.
- #317 requires missing `cf_order_id` to fail closed when a stored provider order reference exists; its regression test asserts no payment event is applied.
- PR #315/#316/#317/#318 all have recorded base SHA `170be91318aefc710859b38461ea705fb9a88795`, stale relative to current candidate.

### Confirmed migration blocker
- Re-fetched candidate migration `supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql`; blob `2e6f692a29a40898e353e6806f6fb4fea2508118`.
- Exact source around the AI-credit ledger validation contains an unterminated regex string: `or coalesce(v_entry ->> 'creditsDelta', '') !~ '^-?[0-9]+` with no closing quote before the next SQL statement. This is a concrete syntax blocker in the current candidate migration.
- PR #318's recorded correction source commit `69066bf7b02c930044ee79ba822b42f88b189fc8` replaces regex parsing with JSON numeric-type, integer-integrality and +/-1,000,000 bounds checks before integer conversion, and removes the duplicated function/privilege/comment tail. Source evidence and historical application CI do not substitute for PostgreSQL parser/replay.
- Owner-bootstrap source hardening is a separate critical exception (#316); Cashfree provider-order validation is separate (#317).

### Exception ledger — sampled, not repository-wide final totals
- **Critical:** backup-restore syntax/duplicate-tail repair (choose one of #315/#318); owner-bootstrap SECURITY DEFINER/search_path forward migration (#316); Cashfree stored provider-order fail-closed guard (#317); substantial AI entitlements/FIFO and billing durable-read families previously measured at 118 and 195 changed paths respectively.
- **Useful:** migration audit handoff/evidence documents and noncritical feature increments after baseline passes.
- **Duplicate/superseded:** #315 and #318 overlap on the same backup-restore migration; mutually exclusive until patch review and disposable PostgreSQL validation select one.
- **Conflict/blocked:** current candidate is 48 commits behind development; #315–#318 stale-base/diverged; current exact-head CI absent; malformed candidate SQL blocks certification.
- **Irrelevant/obsolete:** none newly confirmed. **Safe-to-clean:** none certified.
- All 329 branch names are inventoried, but exhaustive semantic comparison and unique-change accounting across every branch remain incomplete.

### Decision and safety
- Retain this integration branch as the coverage-leading candidate only. **Do not open a whole-baseline PR to development yet.**
- Required gates: repair/reconcile backup migration in a reviewable PR; run current-head CI/tests/build/lint; run ordered disposable PostgreSQL 17 migration replay and rollback; verify effective RLS/FORCE RLS, grants, SECURITY DEFINER/search_path, tenant isolation and idempotency; reconcile remaining unique branch changes.
- No source recovery, PR merge/retarget, branch deletion, force-push, Production/shared Supabase or Preview database write, migration execution, deployment, secrets/DNS/payment configuration change, or live payment action occurred.


## Automation run 12 — fresh repository refresh (2026-12-16 10:33 IST)

### Exact live refs and inventory
- Repository: `recruitosapp-collab/RecruitOS`; default branch `main`; repository is public and unarchived.
- Complete branch pagination: pages of 100, 100, 100, and 29; final cursor exhausted. **329 branch refs** confirmed. The integration branch currently points to documentation commit `f539fb45a51ef9c30a3d4b7a90f1c018ed6a39f0` (2026-12-16T04:57:08Z), whose parent/application snapshot is `06d8d4ea07c2e1f3f954e82b63c032e114f43ff4`.
- Current branch comparison (live branch ref): `main...candidate` = 281 ahead / 1 behind; `development...candidate` = 281 ahead / 48 behind; 202 changed paths; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Parent application snapshot is 280 ahead / 1 behind main and 280 ahead / 48 behind development, also 202 changed paths.
- Complete PR REST listing was paginated (100 + 100 + 100 + 19): **319 PRs total, 287 open and 32 closed**. Search endpoint's 100-result cap is not treated as the complete inventory.
- Current recursive Git tree at live candidate SHA is not truncated (289 entries); **41 SQL migration files** under `supabase/migrations/`. Filenames are monotonically ordered and have no duplicate 14-digit prefixes. This is filename inventory only, not dependency or SQL execution proof.

### CI/build evidence
- Exact live documentation HEAD `f539fb45a51ef9c30a3d4b7a90f1c018ed6a39f0`: no push workflow runs, no pull_request workflow runs, and no combined status checks returned.
- Application parent snapshot `06d8d4ea07c2e1f3f954e82b63c032e114f43ff4`: no push workflow runs and no combined status checks returned.
- The review patch on PR #315 has two successful CI runs on its recorded PR head `d061046338e9b7ea8ac02603426673eb7497b72d`: run 49217753097 and Quality checks run 49217753059. These validate that review patch's application CI only; they do not validate the candidate SHA or SQL replay/catalog behavior.
- PR #318's correction commit `69066bf7b02c930044ee79ba822b42f88b189fc8` had no matching push run returned in this check.
- No local npm test/build/lint or disposable PostgreSQL replay/rollback was executed in this run.

### Migration source defect reconfirmed
- Live candidate migration `supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql`, blob `2e6f692a29a40898e353e6806f6fb4fea2508118`, still contains an unterminated regex literal in the creditsDelta condition (`!~ '^-?[0-9]+`) and a duplicated SQL tail after the function's final COMMENT statement. This is a concrete parser blocker; do not integrate this migration unchanged.
- PR #315 and PR #318 are competing repairs of the same migration. PR #315's body records a closed regex, duplicated-tail removal and safe +/-1,000,000 bounds; PR #318 replaces regex parsing with JSON numeric/integrality/range validation. Select only after reviewing exact patch against current live base and disposable PostgreSQL parser/replay. Their earlier base SHA `170be91318aefc710859b38461ea705fb9a88795` is stale versus the current candidate.
- PR #316 remains a separate forward hardening exception for owner-bootstrap SECURITY DEFINER/search_path; PR #317 remains a separate Cashfree provider-order fail-closed exception.

### Exception recovery / consolidation status
- Preserve AI credit reservation, ledger semantics, entitlements/FIFO, stale-hold reconciliation, snapshot-lock, billing durable-read/catalogue, invoice/refund registry, candidate consent and document-storage changes as semantic exception families. Do not merge every branch.
- All 329 branch names have been inventoried, but exhaustive per-branch semantic comparison and unique-commit accounting are not complete. No branch is certified safe to delete.
- Existing #315/#316/#317/#318 and documentation PRs remain open; no PR merged or retargeted.
- All-Branch Consolidation automation was checked: latest run completed and its result reports 329 branches, 319 PRs and four critical PR comparisons, with the same backup/restore SQL blocker. Shared handoff is the coordination point; do not launch a competing integration operation.

### Decision / safety
- Keep `codex/recruitos-clean-consolidation-20261129` as the coverage-leading review candidate only. Do not open the single development integration PR yet: exact candidate CI is absent and the checked-in backup/restore SQL is syntactically malformed.
- Required gates: choose and rebase/reconcile one repair via reviewable PR; exact current candidate CI/tests/build/lint; ordered replay of all 41 migrations plus rollback/replay on disposable PostgreSQL 17; inspect dependency closure, RLS/FORCE RLS, grants, tenant isolation, idempotency and every SECURITY DEFINER function's fixed search_path; then recover only unique valuable exceptions and open one PR to development.
- No source branch was merged/deleted/force-pushed; no Production/shared Supabase/Preview database writes, deployments, DNS/secrets/payment configuration changes, or live payment actions occurred.


## 2026-12-16 11:26 IST — scheduled baseline refresh (automation turn 11)

### Fresh repository inventory
- Branch pagination completed: 100 + 100 + 100 + 29 = **329 branch refs**; terminal cursor after the fourth page.
- PR search refresh returned 100 open records (search result cap) and 32 closed records. This is not a complete all-state recount. The last separately recorded complete PR census remains 319 (287 open, 20 merged, 12 closed-unmerged); treat that as the previous complete snapshot, not a newly verified total.
- Repo metadata confirms `recruitosapp-collab/RecruitOS`, default branch `main`, and connected account has admin/maintain/push permissions.

### Candidate and ancestry
- Candidate: `codex/recruitos-clean-consolidation-20261129`.
- **Exact current branch HEAD from fresh GitHub compare response:** `c2c47cbd062e3427bb21c05bebce2554c35290d6`.
- Compare against `main`: 282 ahead / 1 behind; 202 changed paths; 35 SQL paths among those changed paths; 79 test/spec paths.
- Compare against `development`: 282 ahead / 48 behind.
- Common merge base for both comparisons: `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- This remains the broadest inspected whole-product candidate by changed-path/migration/test coverage. It is not yet approved for a development integration PR because the checked-in backup/restore migration has a confirmed SQL parser defect and no disposable PostgreSQL replay/rollback evidence.

### Exact CI evidence (fresh)
- Candidate HEAD `c2c47cbd062e3427bb21c05bebce2554c35290d6`, push event:
  - RecruitOS CI run **48246463881** — completed, **success**.
  - Quality checks run **48246463918** — completed, **success**.
- This supersedes earlier handoff statements that the candidate had zero push runs, which applied to older SHAs. It does not establish PostgreSQL migration correctness or a successful production build unless those jobs' detailed steps are separately inspected.
- PR #318 correction head `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`, pull_request event:
  - Quality checks **49548882565** — success.
  - RecruitOS CI **49548882199** — success.
- PR #317 Cashfree head `802131ffeef1b4e88aad2e7763c0416046bc2616`, pull_request event:
  - Quality checks **49505350522** — success.
  - RecruitOS CI **49505350498** — success.
- No local tests/build/lint were executed in this run. No disposable PostgreSQL 17 replay, rollback, RLS/grants or SECURITY DEFINER catalog validation was executed.

### Migration source reconciliation
- Re-fetched canonical candidate migration `supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql`; blob `2e6f692a29a40898e353e6806f6fb4fea2508118` (19,282 bytes). The `creditsDelta` regex remains unterminated and the SQL tail after the first function privilege/comment block is duplicated.
- PR #315 and #318 remain competing corrections of this same migration. Do not combine them. #318 uses JSON numeric type, integrality and pre-cast range validation; its PR head has successful CI, but PostgreSQL 17 replay/rollback remains mandatory before selection.
- PR #316 remains a separate owner-bootstrap SECURITY DEFINER/search_path hardening exception.
- PR #317 remains a separate Cashfree provider-order fail-closed exception; its PR head CI is now verified green.
- PR #315/#316/#317/#318 are open Draft PRs with stale base SHA `170be91318aefc710859b38461ea705fb9a88795`; all report mergeable=false in the refreshed PR records. Do not merge or retarget automatically.

### Exception and consolidation status
- Critical: backup/restore SQL correction (choose one of #315/#318), owner-bootstrap hardening (#316), Cashfree order-reference guard (#317), AI-credit/FIFO and durable billing stacks (dependency/source reconciliation pending).
- Useful: migration evidence/handoff documentation and non-blocking feature branches.
- Duplicate/superseded: #315/#318 are alternative repairs to the same SQL file; one only.
- Conflict/blocked: stale PR bases, divergent AI-credit/billing histories, SQL parser defect, PostgreSQL validation pending.
- Irrelevant/obsolete: none newly certified.
- All 329 branch names are inventoried, but full semantic comparison and unique-commit accounting across all 328 non-candidate branches are **not complete**. The All-Branch Consolidation automation owns the broad census; this run did not launch a competing bulk operation. No branch is certified safe to delete.

### Decision and safety
- Keep the candidate as coverage leader. **Do not open the single development PR yet**: the migration defect remains in the candidate even though current-head application CI is green.
- Next gates: validate one repair (prefer #318's numeric validation only after review) on disposable PostgreSQL 17; replay all 41 migrations in order; rollback/replay; inspect RLS/FORCE RLS, grants, tenant isolation, idempotency and SECURITY DEFINER search paths; then rerun exact candidate CI and reconcile critical exceptions.
- No merge, retarget, branch deletion, force-push, Production/shared Supabase/Preview database write, deployment, live payment, DNS or secret change occurred.


## Automation run 12 — fresh repository refresh (2026-12-16 11:33 IST)

### Live refs and branch inventory
- Refreshed branch search with page size 100. Pages returned 100, 100, 100, and 29 branch names; the fourth page includes `main`. The connector's cursor token remained non-null after page four, so a terminal empty page was requested; it returned 0 branches and cursor null. Treat 329 as the observed branch count; do not infer additional branches from the opaque cursor.
- Candidate branch `codex/recruitos-clean-consolidation-20261129` current branch HEAD: `9a891bb5511b9858183449c41aaab6a448b83cc4`, a documentation-only exception-ledger commit. Its application/code baseline remains `c2c47cbd062e3427bb21c05bebce2554c35290d6` as recorded in the previous run. The latest branch HEAD is not itself an independently tested application snapshot.
- PR refresh: open PR search returned 100 records and is capped; the closed PR search returned 0 records in this connector response. This connector search is not a complete PR enumeration. Last complete REST pagination snapshot recorded in this handoff remains 319 PRs (287 open, 32 closed); it was not independently re-enumerated by the available connector in this run.

### Candidate comparison and CI
- Fresh compare against `main`: 284 ahead / 1 behind; 202 changed paths; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Fresh compare against `development`: 284 ahead / 48 behind; 202 changed paths; same merge base.
- These ahead counts include documentation-only commits after the application snapshot; they do not represent 284 independently validated feature commits.
- Exact application snapshot `c2c47cbd062e3427bb21c05bebce2554c35290d6`: Push workflow RecruitOS CI run **48246463881** completed success; Quality checks run **48246463918** completed success. Pull-request-event lookup returned no runs. No local tests/build/lint were run in this automation execution.

### Migration evidence
- The previously pinned migration source manifest records 41 SQL files, 14-digit prefixes, ascending order and zero duplicate prefixes at its pinned source commit. It is an inventory, not a SQL replay certificate.
- Re-fetched current candidate backup/restore migration blob `2e6f692a29a40898e353e6806f6fb4fea2508118`. The creditsDelta regex literal remains unterminated (`!~ '^-?[0-9]+`) and duplicated SQL tail remains after the first function privilege/comment block. This is a concrete syntax blocker.
- The source has numeric-type and integer casts plus idempotency checks, but these are not proof of safe behavior; malformed syntax prevents certification. RLS/grants, tenant isolation, all SECURITY DEFINER search_path declarations, dependency closure, replay and rollback have not been executed/fully verified in this run.

### Exceptions and decision
- Preserve #315/#318 as competing repairs to the same migration; select one only after patch review and disposable PostgreSQL 17 parser/replay/rollback. Preserve #316 owner-bootstrap search_path hardening and #317 Cashfree provider-order fail-closed guard as separate exceptions.
- Preserve AI-credit reservation/FIFO/entitlement and billing durable-read/catalogue families for exception-only recovery. Exhaustive semantic comparison of all 328 non-candidate branches is not complete; no branch is certified for deletion.
- Keep this branch as the coverage-leading candidate only. Do not create a Development integration PR while the candidate SQL syntax blocker and PostgreSQL/security validation gaps remain.
- No merge, retarget, ref update, branch deletion, force-push, deployment, Production/shared database write, secret/DNS/payment configuration change, or live payment action occurred. The All-Branch Consolidation workstream is coordinated through this shared handoff; do not start a competing bulk merge path.

## Automation evidence refresh — 2026-12-16 12:24 IST

- Repository: `recruitosapp-collab/RecruitOS`; branch inventory refreshed with pages 1–4 (100 + 100 + 100 + 29 = 329). A terminal cursor probe was attempted; connector returned an error after the page requests, so this run relies on the four-page count, not a confirmed empty fifth page.
- PR search: 100 open records returned (connector/search cap) and 32 closed records. Prior complete census was 319 (287 open, 32 closed); current open total was not independently recounted. Latest observed PR remains #320.
- Baseline candidate: `codex/recruitos-clean-consolidation-20261129`. Current compare API results: 285 ahead / 1 behind `main`, 285 ahead / 48 behind `development`; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths in each comparison. Candidate remains the strongest inspected whole-product coverage baseline, not yet release-certified.
- Application CI on exact code SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`: RecruitOS CI run `48246463881` completed success; Quality checks run `48246463918` completed success. Push event lookup returned exactly those two successful runs; pull_request event lookup returned zero runs. No PostgreSQL 17 replay/rollback or catalog validation was executed in this run.
- 20 additional branch comparisons completed against the candidate (see exception ledger). Major divergent stacks: billing durable-read (412 ahead, 285 behind, 195 paths / 30 migration / 64 test paths); AI billing current worker (398/285, 151 / 19 / 59); AI billing owner role (364/285, 120 / 20 / 42); AI FIFO admin adjustments (409/285, 147 / 14 / 56); AI entitlements/FIFO (354/285, 118 / 19 / 41); core ATS/CRM Worker platform (210/285, 172 / 18 / 61). These are not safe wholesale merges.
- Targeted critical refs: #318 head `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85` remains Open/Draft/mergeable=false; #316 head `2e59266fdf3e9401da533189f8d564923d86ed2e` Open/Draft/mergeable=false; #317 head `802131ffeef1b4e88aad2e7763c0416046bc2616` Open/Draft/mergeable=false. The prior confirmed backup migration SQL defect and #315/#318 mutually-exclusive correction remain blocked on disposable PostgreSQL validation. No candidate PR to development was opened.
- Exception classifications (inspected families only, not repository-wide totals): critical — AI billing/FIFO/reservations, durable billing catalogue, owner-bootstrap security, Cashfree order guard, one backup-restore correction; useful — agency onboarding, interview evidence, core ATS/CRM and related feature increments pending review; duplicate/superseded — #315/#318 compete on one migration and must not both be recovered; conflict/blocked — 48-commit development divergence, stale-base Draft PRs, migration replay/catalog proof absent; irrelevant/obsolete — none confirmed; safe-to-clean — none certified.
- No full semantic audit of all 328 alternative branches is complete. This run adds 20 comparisons to the ledger; prior branch sample counts are not treated as exhaustive. No branches/PRs/worktrees/backups were deleted or rewritten. No merges, force-pushes, production/shared database access, deployments, or secret/DNS/payment changes.


## Final ref verification — 2026-12-16 12:24 IST

After the two audit-document commits, latest branch HEAD is `cb52ed64e2a5208237f63808ee251743a0a1661a`. Fresh compare at this exact HEAD: `main` 287 ahead / 1 behind; `development` 287 ahead / 48 behind; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths. This is the documentation-updated HEAD; application CI evidence remains pinned to code SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6` (RecruitOS CI 48246463881 success; Quality checks 48246463918 success). Push workflow lookup on docs HEAD returned 0 runs. Latest docs commit SHA: `cb52ed64e2a5208237f63808ee251743a0a1661a`. No development PR opened; database validation remains outstanding.


## Automation turn 11 — fresh GitHub baseline & migration audit (2026-12-16 12:26 IST)

### Live repository inventory
- Repository metadata refreshed: `recruitosapp-collab/RecruitOS`, default branch `main`, public, unarchived; connected GitHub account has admin/maintain/push permissions.
- Branch listing was refreshed through REST pages 1–4: 100 + 100 + 100 + 29 = **329 branch refs**. The branch search connector's cursor remained non-null at the 100-result boundary; this run used REST page counts for the inventory. The candidate branch is present.
- PR REST listing was refreshed with all four pages: page counts 100 + 100 + 100 + 19 = **319 PRs**; state totals: 287 open, 32 closed, of which 20 merged and 12 closed-unmerged. This is a complete paginated PR inventory at this read time.
- Candidate migration directory fetched directly from its live branch: **41 SQL files**. The returned names are in ascending lexical/version order and contain no duplicate 14-digit prefixes. This is a filename-level check only; it does not prove dependencies, syntax, RLS/grants, tenant isolation, or execution safety.

### Candidate and comparison
- Candidate: `codex/recruitos-clean-consolidation-20261129`.
- **Exact live branch HEAD:** `3e69ed89568d956de262bcfe0b4e61e307b4e0e5`, commit message `docs: pin final baseline comparison and CI evidence`, parent `7dbe57ffb034804156986dcbe8c547ae2e5f6fbe`.
- Fresh GitHub compare at that exact branch HEAD: `main...candidate` = 289 ahead / 1 behind; `development...candidate` = 289 ahead / 48 behind; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths in each comparison. The compare response identifies main HEAD as `c2c47cbd062e3427bb21c05bebce2554c35290d6`. Do not treat ahead count as proof that every commit is unique or buildable.
- This remains the broadest inspected whole-product candidate by changed-path and migration coverage, but is **not yet a verified buildable/release candidate**. The current branch HEAD is a documentation-only commit; its parent is the current application snapshot for this audit. No separate candidate with better current combined evidence was established in this run.

### Exact CI/build evidence
- Exact live documentation HEAD `3e69ed89568d956de262bcfe0b4e61e307b4e0e5`: push workflow lookup returned 0 runs. Pull-request event lookup was not relied upon as a substitute for push evidence.
- Parent application snapshot `7dbe57ffb034804156986dcbe8c547ae2e5f6fbe`: push workflow lookup returned 0 runs.
- Earlier application snapshot `c2c47cbd062e3427bb21c05bebce2554c35290d6` has previously recorded successful RecruitOS CI run `48246463881` and Quality checks `48246463918`; those runs are historical and do **not** validate the current parent or HEAD.
- No local npm tests, production build, lint, SQL parser, disposable PostgreSQL 17 migration replay, rollback, or replay-after-rollback were executed in this run.

### Current migration source blocker (re-fetched)
- Live file: `supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql`; blob SHA `2e6f692a29a40898e353e6806f6fb4fea2508118`; 365 lines / 19,282 bytes.
- Line 166 remains syntactically incomplete: `or coalesce(v_entry ->> 'creditsDelta', '') !~ '^-?[0-9]+` — the regex literal is not terminated before the next SQL condition. The same source file also has the previously identified duplicate tail after the function's final privilege/comment section. Do not integrate this migration unchanged.
- The file declares `SECURITY DEFINER` and `set search_path = pg_catalog, pg_temp` for this restore function. This single function declaration is not a complete catalog/security audit of all 41 migrations.
- Migration count/order/version-prefix check passed; dependency closure, parser validation, RLS/FORCE RLS, grants, cross-tenant isolation, idempotency under concurrency, all SECURITY DEFINER search paths, and rollback/replay remain unverified.
- PR #315 and #318 remain competing repair candidates for this same migration. Do not combine them. PR #316 (owner bootstrap hardening) and #317 (Cashfree fail-closed handling) remain separate exceptions requiring exact-base review and validation.

### Other branches / exception status
- The candidate comparison shows 202 changed paths, including 41 migration files and substantial Worker/API, UI, test, billing, AI-credit, data-migration, webhook and backup/restore work. Preserve the independently valuable exception families: AI credit reservation/ledger/FIFO/entitlements, billing durable-read/catalogue, owner-bootstrap security, Cashfree provider-order guard, backup/restore correction (one of #315/#318 only), data-migration safety, candidate consent and document-storage recovery.
- The full 329 branch names are inventoried, but exhaustive semantic comparison and unique-commit accounting for all 328 non-candidate branches is **not complete**. Earlier sampled comparisons remain exceptions, not a complete branch reconciliation. No branch is certified safe to delete.
- PR #315/#318 overlap on the same SQL migration; preserve both until a single correction is selected by patch review and disposable PostgreSQL evidence. No PR was merged, closed, or retargeted in this run.
- All-Branch Consolidation coordination remains through the shared handoff/exception ledger. This run did not start a competing branch-by-branch merge operation.

### Decision and safety
- Keep this branch as the **coverage-leading review candidate only**. Do not create the Development integration PR yet: current exact application parent has no matching push CI evidence, and the live candidate migration contains a concrete SQL syntax blocker.
- Required gates: select one backup/restore repair and reconcile its base; execute full Node tests/build/lint on the exact resulting candidate SHA; validate all 41 migrations in disposable PostgreSQL 17 in order; rollback and replay; inspect dependencies, RLS/FORCE RLS, grants, tenant isolation, idempotency and every SECURITY DEFINER function's fixed search_path; then recover only unique valuable exceptions and create one reviewable PR to `development`.
- No merge, PR retarget, branch ref update, force-push, branch deletion, deployment, Production/shared Supabase/Preview database write, secrets/DNS/payment configuration change, or live payment action occurred. Source branches and PRs remain preserved.


### Turn 11 final pagination and exception-PR status addendum — 2026-12-16 12:27 IST
- Branch REST page 5 returned **0** refs after pages 1–4 returned 100 + 100 + 100 + 29; branch pagination is terminal at 329.
- PR REST pages 1–4 returned 100 + 100 + 100 + 19 = 319; computed status totals are 287 open and 32 closed, with 20 merged and 12 closed-unmerged.
- Fresh direct PR reads: #315 Open/Draft head `d4209575fae356381735ca8705055ed15c067765`; #316 Open/Draft head `2e59266fdf3e9401da533189f8d564923d86ed2e`; #317 Open/Draft head `802131ffeef1b4e88aad2e7763c0416046bc2616`; #318 Open/Draft head `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`. All four target the candidate branch; #315 and #318 remain alternative edits to the same backup/restore migration.
- The audit handoff update was committed as `dc2a8666b8cfbfa6baa47d138eaeb07b85d0f1a7` (commit fetch confirmed). No integration PR was opened because the current candidate application parent lacks current exact-SHA CI evidence and the checked-in SQL syntax defect remains.


## Automation turn 11 — fresh baseline, migration and correction-PR verification (2026-12-16 13:27 IST)

### Live inventory (GitHub REST, freshly paginated)
- Repository metadata: public, unarchived; default branch `main`; connected account has admin/maintain/push permissions.
- Branch REST pages: 100 + 100 + 100 + 29; page 5 not needed because the prior terminal-page check and current complete listing establish **329 branch refs**. This run re-fetched pages 1–4; page 4 returned 29.
- Pull request REST pages: 100 + 100 + 100 + 19 = **319 PRs**. Latest first-page item #320; previous complete state totals remain 287 open / 32 closed (20 merged, 12 closed-unmerged). This run re-fetched all four pages; no PR merge/close/retarget was performed.
- Candidate migration directory fetched directly from the live candidate branch: **41 SQL files**. 14-digit prefixes are lexically ascending and have zero duplicates. This is filename inventory only, not SQL parser or dependency/replay proof.

### Candidate comparison and current exact ref
- Coverage leader remains `codex/recruitos-clean-consolidation-20261129`.
- Exact live branch ref from Git refs API: **`e0b05ee5b2aec370b3efff6c19b2797e6c7c1df7`** (latest audit/documentation commit; do not mislabel this as an independently tested application source snapshot).
- Fresh compare at that ref: main base `c2c47cbd062e3427bb21c05bebce2554c35290d6`, **291 ahead / 1 behind**, 202 changed paths; development base `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`, **291 ahead / 48 behind**, 202 changed paths; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Candidate is the broadest inspected whole-product coverage baseline, not release-certified. The latest exact branch HEAD has no matching push run. The last known application parent `7dbe57ffb034804156986dcbe8c547ae2e5f6fbe` also returned zero push runs and zero combined statuses in this refresh. Historical green CI on `c2c47cbd...` does not validate the latest candidate source.

### Migration correction progress — choose PR #318 for further review, not integration yet
- Canonical candidate migration `supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql` remains blob `2e6f692a29a40898e353e6806f6fb4fea2508118`. Exact source lines 166–167 confirm an unterminated regex literal: `!~ '^-?[0-9]+` continues into the next line. Earlier full-file source review also confirmed duplicated SQL tail after the first function REVOKE/GRANT/COMMENT block. Do not integrate the canonical migration unchanged.
- PR #318 head: `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`, branch `codex/backup-restore-fix-current-integration-20261215`; base is the candidate branch at stale SHA `170be91318aefc710859b38461ea705fb9a88795` (PR metadata reports `170be91318aefc710859b38461ea705fb9a88795`); PR remains Open/Draft and `mergeable=false`.
- Fresh full corrected-file fetch from the #318 head branch: blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`, 13,715 bytes / 268 lines. Source checks: exactly one restore function definition, one REVOKE, one EXECUTE GRANT, one COMMENT; unterminated regex absent; numeric integrality check via `trunc(...::numeric)` present; pre-cast lower and upper bounds at -1,000,000/+1,000,000 present. This is static source validation, not PostgreSQL parser/replay proof.
- Exact #318 head CI runs: RecruitOS CI **49548882199** and Quality checks **49548882565**, both completed success. Inspected job steps confirm `npm ci`, `npm test`, `npm run build`, `npm run lint` all succeeded in RecruitOS CI; Quality checks also completed dependency install, tests, production assets build and lint. These green checks do not validate SQL syntax at runtime, migrations, catalog ACL/RLS or rollback.
- PR #315 remains an alternative fix of the same file; its current head `d4209575fae356381735ca8705055ed15c067765` also has successful CI runs **49489289914** and **49489283736**. Do not combine #315 and #318. #318's JSON numeric type/integrality/pre-cast bounds are the preferred source correction for disposable PostgreSQL evaluation; selection is provisional pending that evaluation and review of exact diff/base.
- PR #316 owner-bootstrap hardening head `2e59266fdf3e9401da533189f8d564923d86ed2e` has successful CI runs **49272730924** and **49272730933**. PR #317 Cashfree guard head `802131ffeef1b4e88aad2e7763c0416046bc2616` has successful CI runs **49505350498** and **49505350522**. Both remain separate Open/Draft exceptions and are not yet proven by PostgreSQL/catalog or end-to-end payment tests.
- Deployment-boundary observation: PR #315's GitHub conversation contains a Cloudflare bot record showing an automatically generated PR Preview Worker for its head (commit `d420957`) on 2026-12-15. This audit did not trigger or use that preview and made no Preview/Production/shared-database requests or writes. Treat this as an automatic GitHub integration side effect; Preview DB isolation remains unproven. No manual deployment was performed.

### Unresolved migration/security and branch exceptions
- Still required on a disposable PostgreSQL 17 instance: apply all 41 migrations in order; validate dependency closure and SQL parsing; rollback and replay; inspect effective GRANT/REVOKE and function EXECUTE ACLs; RLS/FORCE RLS; tenant isolation; idempotency/concurrency; every SECURITY DEFINER function's fixed search_path and schema qualification; owner revocation and attachment compensation.
- Owner-bootstrap regression remains material: later reconcile migration changes the bootstrap function search_path to `public, pg_temp` and weakens strict JSON boolean validation; #316 is the separate hardening exception.
- Preserve #317 Cashfree provider-order fail-closed guard; preserve AI credit reservation/ledger/FIFO/entitlements, billing durable-read/catalogue, candidate-consent and document-storage recovery families as exception candidates. Full semantic comparison/unique-commit accounting across all 328 non-candidate branches remains incomplete; no branch is approved for deletion.
- #315/#318 are mutually exclusive competing corrections to the same migration. Prefer #318 for isolated PostgreSQL evaluation only; do not merge either to the candidate until replay, rollback and review evidence exist.

### Decision and safety
- Do **not** open the single Development integration PR yet. Although #318 now has exact-head green npm tests/build/lint and a source-corrected SQL file, the candidate branch itself still contains the defective migration, PR #318 has a stale base and is non-mergeable, and no disposable PostgreSQL 17 execution evidence exists. Current candidate app parent has no current exact-SHA push CI evidence.
- No merge, branch retarget, ref update, force-push, branch deletion, deployment, Production/shared Supabase/Development/Preview database write, secret/DNS/payment setting change or live payment action was performed by this audit. Preserve all branches, PRs, backups and worktrees.
- All-Branch Consolidation coordination remains via this shared handoff/exception ledger; no competing bulk merge operation was started.


## Baseline consolidation automation — 2026-12-16 13:30 IST (fresh GitHub REST inventory)

### Complete inventory
- Branch REST pagination (per_page=100, pages 1–4): **329 branches** (100 + 100 + 100 + 29). No branch was created/deleted.
- Pull-request REST pagination (state=all, pages 1–4): **319 PRs** (100 + 100 + 100 + 19): 287 open, 32 closed, of which 20 merged and 12 closed unmerged. Highest PR number: #320. This supersedes earlier search-only/capped PR estimates.
- Repository metadata confirms main is default branch.

### Candidate pin and ancestry
- Candidate branch: codex/recruitos-clean-consolidation-20261129.
- Fresh branch ref SHA: 973fd086137b9c1413bd88b7f30ef74916ef8bde.
- Compare candidate branch against main: **293 ahead / 1 behind**, 202 changed paths, merge base b714c7a6840ca05a1760b106e3437d2c2667beba.
- Compare candidate branch against development: **293 ahead / 48 behind**, 202 changed paths, same merge base.
- Recursive candidate tree: 289 entries, not truncated; 41 SQL migrations; 94 test/spec-like paths.
- Current exact candidate SHA has zero returned push workflow runs, zero PR workflow runs, and zero combined status entries. Do not transfer historical green status to this latest SHA.
- Historical application SHA c2c47cbd062e3427bb21c05bebce2554c35290d6 has RecruitOS CI run 48246463881 and Quality checks run 48246463918, both completed success. This SHA is not the current candidate branch head.

### New automated branch comparisons (10)
All use candidate branch as base; each has the same merge base b714c7a6840ca05a1760b106e3437d2c2667beba. Counts are ancestry/path statistics, not semantic uniqueness:

| Branch | Ahead | Behind | Changed paths | Migration paths | Test paths |
|---|---:|---:|---:|---:|---:|
| admin integrations UI | 623 | 293 | 266 | 29 | 91 |
| agreement registry Worker read API | 368 | 293 | 212 | 23 | 79 |
| agreement UI/export Worker | 400 | 293 | 221 | 24 | 83 |
| AI consent UI idempotency | 497 | 293 | 167 | 15 | 66 |
| AI credit adjustment UI contract | 459 | 293 | 155 | 14 | 60 |
| AI credit backup export completeness | 175 | 293 | 54 | 4 | 17 |
| AI credit backup payload preflight | 212 | 293 | 131 | 12 | 49 |
| AI credit backup snapshot export | 186 | 293 | 56 | 5 | 18 |
| AI credit DB reservations v3 | 126 | 293 | 109 | 9 | 40 |
| AI credit ledger fail-closed | 235 | 293 | 132 | 12 | 50 |

Earlier 20-branch comparison batch remains recorded above. These 10 are incremental; all 328 alternative branches have not been semantically reconciled.

### PR and migration blockers
- Exact PR REST inventory: #315/#318 are competing corrections to the same backup-restore migration; #318 is Open/Draft, head 21096fdac3a962c78ba9ab4ce4e6be846a8fbc85, base SHA 170be91318aefc710859b38461ea705fb9a88795, mergeable=false. #315 remains the alternative; never combine them.
- The canonical backup restore SQL defect remains confirmed in the candidate. #318's correction has historical successful application CI, but PostgreSQL 17 ordered replay, rollback and ACL/RLS catalog proof remain absent.
- #316 owner-bootstrap hardening and #317 Cashfree provider-order fail-closed guard remain independent Open/Draft critical candidates; neither has disposable DB/catalog or full trust-boundary validation.
- Exception families: **Critical** — backup restore, owner-bootstrap, Cashfree, AI credit/FIFO and billing durable-read stacks; **Useful** — ATS/CRM, candidate intake, agency/agreement features; **Duplicate/superseded** — #315/#318 competing same-file fixes and previously exact-matched FIFO migration body; **Conflict/blocked** — stale PR base, 48 development-only commits, overlapping large migration stacks, missing exact-head CI/PG validation; **Irrelevant/obsolete** — none confirmed. No branch is certified safe to delete.

### Decision
- Do not create the single development baseline PR yet. Current candidate has 293 commits ahead of development but is 48 behind it, exact current HEAD has no CI/status evidence, and the known malformed backup migration has not been corrected/validated in candidate. A broad PR now would knowingly propose an unvalidated SQL defect and unresolved development divergence.
- Next safe gates: isolate #318 correction for disposable PostgreSQL 17 replay; validate all 41 migrations in order and rollback; inspect effective function ACLs/RLS/FORCE RLS/SECURITY DEFINER; independently validate #316 and #317; run CI on the exact current candidate SHA.
- No source migration/application change, PR creation/merge/retarget, ref update, force-push, branch deletion, deployment, Production/shared Supabase/Preview write, payment, secrets, or DNS change performed. Preserve all branches, PRs, backups and worktrees.


## Automation turn 11 — fresh GitHub baseline and branch reconciliation (2026-12-16 14:26 IST)

### Complete live inventory
- Branch listing via GitHub branch-search cursor pagination: pages 100 + 100 + 100 + 29 + terminal page 0 = **329 unique branch refs**. Candidate branch present; no branch was created, deleted, or retargeted.
- PR inventory via paginated user-PR connector and direct REST pages: **319 PRs**, 287 open and 32 closed (20 merged, 12 closed-unmerged); highest PR #320. Open PR search top-100 alone is capped, so the full paginated inventory is the authoritative count.
- Candidate branch live ref: `codex/recruitos-clean-consolidation-20261129` at **`9d2adcd21ac30340a98af3594507baa936c6e05f`**. This is a documentation-only audit commit; parent `28f8e75f96b83215a9d946fafaa53c16cc69a189`, whose parent is `973fd086137b9c1413bd88b7f30ef74916ef8bde`. Do not represent the documentation HEAD as a fresh application test commit.
- Main HEAD: `c2c47cbd062e3427bb21c05bebce2554c35290d6`; development HEAD: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`.
- Exact candidate compare: main -> candidate **295 ahead / 1 behind**, development -> candidate **295 ahead / 48 behind**, common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`, 202 changed paths in each comparison.
- Candidate recursive tree inventory remains 289 entries, including **41 SQL migrations** and 94 test/spec-related paths. Counts are coverage indicators, not proof that all branch changes are represented or that all migrations execute.

### Exact CI/build evidence and blockers
- Exact candidate HEAD `9d2adcd21ac30340a98af3594507baa936c6e05f`: GitHub Actions push workflow runs **0**; combined status entries **0**.
- Its earlier ancestor `973fd086137b9c1413bd88b7f30ef74916ef8bde` has one completed successful Cloudflare Workers Build check `153254888442` (completed 2026-12-16 07:59:32–08:00:00 UTC). This is a Cloudflare automatic branch-preview build check, not a full npm test/build/lint workflow, and this audit did not trigger or use a Preview deployment.
- Historical application SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`: RecruitOS CI `48246463881` and Quality checks `48246463918` both success. This SHA is main HEAD, not the current candidate branch HEAD; do not transfer its green status to the candidate.
- PR #318 exact head `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`: RecruitOS CI `49548882199` and Quality checks `49548882565`, both success. PR #316 exact head `2e59266fdf3e9401da533189f8d564923d86ed2e`: runs `49272730924` and `49272730933`, both success. PR #317 exact head `802131ffeef1b4e88aad2e7763c0416046bc2616`: runs `49505350498` and `49505350522`, both success. These PR checks do not establish PostgreSQL replay, rollback, RLS/ACL correctness or payment end-to-end safety.
- No local npm test/build/lint, SQL parser, disposable PostgreSQL 17 replay, rollback, replay-after-rollback or database catalog checks were run in this automation execution.

### Critical migration reconciliation
- Candidate backup/restore migration `supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql` remains blob `2e6f692a29a40898e353e6806f6fb4fea2508118` (19,282 bytes). Static source inspection confirms the unterminated `creditsDelta` regex literal and duplicated SQL tail. Do not integrate this file unchanged.
- Corrected PR #318 file is blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46` (13,715 bytes / 268 lines). Source contains one restore function, one REVOKE, one EXECUTE GRANT and one COMMENT; numeric JSON type/integrality and pre-cast +/-1,000,000 bounds are present. Static checks only; PostgreSQL 17 replay and rollback remain pending.
- #315 and #318 remain Open/Draft, both target the candidate, both base at stale SHA `170be91318aefc710859b38461ea705fb9a88795`, and both modify the same migration. Keep them separate; do not combine or merge either without exact patch review and disposable database evidence.
- #316 owner-bootstrap hardening and #317 Cashfree provider-order fail-closed validation remain independent Open/Draft critical exceptions. #316 corrects SECURITY DEFINER search_path/strict JSON boolean validation; #317 requires a persisted provider-order reference match and adds a regression test. Their historical CI is green, but database/catalog and trust-boundary tests remain required.

### Incremental automated branch comparisons — 40 branches this run
All compared against exact candidate HEAD `9d2adcd21ac30340a98af3594507baa936c6e05f`. These are ancestry and changed-path statistics, not semantic duplicate proofs.

**AI/billing/platform and critical PR families (20):**
| Branch family | Ahead | Behind | Files | Migration paths | Test paths |
|---|---:|---:|---:|---:|---:|
| AI billing current Worker | 398 | 295 | 151 | 19 | 59 |
| AI billing owner role | 364 | 295 | 120 | 20 | 42 |
| AI credit reservations v3 | 126 | 295 | 109 | 9 | 40 |
| AI FIFO admin adjustments | 409 | 295 | 147 | 14 | 56 |
| AI entitlements/FIFO | 354 | 295 | 118 | 19 | 41 |
| Billing durable-read catalogue | 412 | 295 | 195 | 30 | 64 |
| Core ATS/CRM Worker | 210 | 295 | 172 | 18 | 61 |
| Candidate intake bulk | 230 | 100 | 23 | 1 | 7 |
| Backup restore #315 branch | 40 | 49 | 2 | 1 | 0 |
| Backup restore #318 branch | 4 | 49 | 3 | 1 | 0 |
| Owner-bootstrap #316 branch | 6 | 49 | 2 | 1 | 0 |
| Cashfree #317 branch | 3 | 49 | 3 | 0 | 1 |
| Data migration security hardening | 579 | 295 | 172 | 15 | 67 |
| Data migration source manifest idempotency | 728 | 295 | 282 | 32 | 98 |
| Data migration atomic attachments | 341 | 295 | 106 | 13 | 37 |
| Agency onboarding | 135 | 295 | 45 | 3 | 13 |
| Agreement registry Worker API | 368 | 295 | 212 | 23 | 79 |
| Admin integrations UI | 623 | 295 | 266 | 29 | 91 |
| AI consent UI idempotency | 497 | 295 | 167 | 15 | 66 |
| Cloudflare-only backend migration | 1 | 295 | 1 | 0 | 0 |

**Data-migration family (20):**
| Branch family | Ahead | Files | Migration paths | Test paths |
|---|---:|---:|---:|---:|
| Active owner membership guard | 321 | 100 | 11 | 34 |
| Ambiguous commit recovery | 703 | 280 | 31 | 97 |
| Atomic owner RPC guard | 346 | 108 | 13 | 35 |
| Attachment preview authorization | 701 | 280 | 31 | 97 |
| Chunk context AAD | 687 | 280 | 31 | 97 |
| Client owner mapping | 217 | 70 | 8 | 26 |
| Strict CSV parser | 744 | 284 | 33 | 99 |
| Spreadsheet formula guard | 381 | 168 | 25 | 57 |
| Database manifest guard | 739 | 284 | 33 | 99 |
| Durable attachment resume | 366 | 112 | 14 | 37 |
| Export integrity | 227 | 70 | 8 | 26 |
| Export snapshot consistency | 376 | 168 | 25 | 57 |
| Import submission conflicts | 318 | 100 | 11 | 34 |
| Data migration jobs foundation | 553 | 170 | 15 | 66 |
| Root attachment authorization | 220 | 70 | 8 | 26 |
| Data migration security hardening | 579 | 172 | 15 | 67 |
| Serialized reconcile | 711 | 282 | 32 | 98 |
| Source manifest idempotency | 728 | 282 | 32 | 98 |
| XLSX bounded decompression | 686 | 278 | 30 | 96 |
| XLSX XML boundaries | 767 | 284 | 33 | 99 |

### Exception ledger classification (reviewed sample, not repository-wide completion)
- **Critical (8 change families):** backup restore SQL correction (select one of #315/#318), owner-bootstrap SECURITY DEFINER hardening (#316), Cashfree provider-order fail-closed guard (#317), AI credit reservations/FIFO/entitlements, billing durable-read/catalogue, data-migration owner/security/authorization, durable attachment recovery, and migration source-manifest/idempotency/reconciliation.
- **Useful (4 families):** ATS/CRM Worker coverage, candidate intake/import, agency onboarding, agreement registry/UI/export and AI consent UI (defer until baseline works).
- **Duplicate/superseded (1 confirmed conflict):** #315/#318 are competing patches to the same backup-restore migration; do not combine. No other branch family is certified duplicate solely from path/ancestry counts.
- **Conflict/blocked (4 factors):** 48 development-only commits; stale base SHA on #315–#318; overlapping AI/billing/data-migration stacks with divergent ancestry; missing exact candidate CI and PostgreSQL replay/rollback evidence.
- **Irrelevant/obsolete:** 0 confirmed. **Safe to delete:** 0 certified.
- Full semantic comparison and unique-change accounting for all 328 non-candidate branches is not complete. The 40 comparisons above are incremental evidence only; no claim of repository-wide consolidation.

### Decision and safety
- Keep this branch as the coverage-leading review candidate, not a release-certified baseline.
- Do **not** create a broad PR to development yet: current candidate HEAD has no full CI run/status; known backup SQL defect remains in the candidate; development is 48 commits divergent; and all-41-migration PostgreSQL 17 replay/rollback/catalog validation is absent.
- Next gates: isolate #318 correction for disposable PostgreSQL 17 replay; validate all 41 migrations in order, rollback and replay; inspect RLS/FORCE RLS, grants, tenant isolation, idempotency/concurrency and every SECURITY DEFINER search_path; then validate #316/#317 and run CI against the exact candidate application SHA.
- No PR was created, merged, closed or retargeted. No branch ref update, force-push, deletion, deployment, Production/shared Supabase/Development/Preview database write, secret/DNS/payment-setting change or live payment action occurred. Preserve all branches, PRs, backups and worktrees.

## Automation run 11 — fresh repository and baseline refresh (2026-12-16)

### Repository state refreshed from GitHub API
- Branch inventory: **329** live branches; page sizes 100 + 100 + 100 + 29, followed by an empty page.
- Pull request inventory: **319** PRs; pages 100 + 100 + 100 + 19. Current state counts: **287 open, 32 closed**. The closed set includes merged and unmerged PRs; this run did not separately recount their merge state.
- Candidate migration directory: **41** SQL files, all returned by the live Git tree/contents listing. Filenames are in ascending order and have no duplicate 14-digit timestamp prefixes.
- Main HEAD: `c2c47cbd062e3427bb21c05bebce2554c35290d6`.
- Development HEAD: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`.

### Current candidate and ancestry comparison
- Coverage-leading branch: `codex/recruitos-clean-consolidation-20261129`.
- Exact live branch HEAD: **`1192888b965b090cd449bcca3796be00e8492f20`**.
- Main → candidate: **297 ahead / 1 behind**; Development → candidate: **297 ahead / 48 behind**.
- Common merge base for both comparisons: `b714c7a6840ca05a1760b106e3437d2c2667beba`; each comparison reports 202 changed paths.
- The branch has broad app/Worker/API/test/migration coverage, but ancestry counts are not proof of semantic completeness. Candidate HEAD is not yet a verified buildable release baseline.

### Exact CI evidence and validation limitations
- Current candidate HEAD `1192888b965b090cd449bcca3796be00e8492f20`: push workflow runs **0**; combined commit status entries **0**.
- PR #318 head `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`: RecruitOS CI run **49548882199** and Quality checks run **49548882565**, both completed successfully on 2026-12-15. The CI job steps include `npm ci`, `npm test`, `npm run build`, and `npm run lint`. This is evidence for the PR #318 correction branch only, not the complete candidate or PostgreSQL execution.
- No local npm test/build/lint, PostgreSQL parser, disposable PostgreSQL 17 replay, rollback/replay-after-rollback, RLS/ACL catalog test, or tenant-isolation database test was executed during this run.

### Migration findings
- Candidate manifest has 41 files; filename order and timestamp-prefix uniqueness checks pass.
- Candidate backup/restore migration `20261130150000_recruitos_backup_restore_atomic.sql` remains blob `2e6f692a29a40898e353e6806f6fb4fea2508118`. Static source read confirms the unterminated `creditsDelta` regex string and duplicated SQL tail. Do not integrate this candidate migration unchanged.
- PR #318 provides corrected migration blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`; its static source has one restore function, one REVOKE, one EXECUTE GRANT and one COMMENT, and adds numeric/integer validation plus pre-cast range bounds. It remains Open/Draft and targets the candidate; its base is stale. Static review is not PostgreSQL syntax/replay evidence.
- PR #315 and #318 remain competing fixes to the same migration. Preserve both until exact diff review and disposable DB replay select one; never combine both blindly.
- Owner-bootstrap hardening (#316) and Cashfree provider-order guard (#317) remain separate security/trust-boundary exceptions. Their previous CI evidence does not replace database catalog or end-to-end tests.

### Incremental exception comparisons against exact candidate HEAD
The following comparisons were run this execution. Ahead/behind counts and file counts are ancestry/path indicators only; they do not establish that every listed change is unique or safe to recover.

| Branch family | Ahead | Behind | Changed paths | Migration paths | Test/spec paths |
|---|---:|---:|---:|---:|---:|
| AI credit reservations v3 | 126 | 297 | 109 | 9 | 40 |
| AI FIFO admin adjustments | 409 | 297 | 147 | 14 | 56 |
| AI entitlements/FIFO | 354 | 297 | 118 | 19 | 41 |
| Billing durable-read catalogue | 412 | 297 | 195 | 30 | 64 |
| Data migration security hardening | 579 | 297 | 172 | 15 | 67 |
| Data migration source-manifest idempotency | 728 | 297 | 282 | 32 | 98 |
| Data migration DB manifest guard | 739 | 297 | 284 | 33 | 99 |
| Owner-bootstrap search_path hardening | 6 | 51 | 2 | 1 | 0 |
| Cashfree provider-order reference hardening | 3 | 51 | 3 | 0 | 1 |

Preserve these as potentially valuable exception families: AI reservation/FIFO/entitlement lifecycle, billing durable-read/catalogue, data-migration security and manifest/idempotency guards, owner-bootstrap hardening, and Cashfree provider-order validation. Full semantic recovery review of all 328 non-candidate branches is not complete; no branch is certified irrelevant, safe to delete, or fully reconciled.

### Decision and safety
- Keep the candidate as a **coverage-leading review candidate only**.
- Do **not** open a broad Development integration PR in this run: exact candidate HEAD has no CI runs/status; the candidate still contains a known malformed backup/restore migration; Development is 48 commits divergent; and all-41-migration PostgreSQL replay/rollback/catalog evidence is absent.
- Next gates: select one of #315/#318 after exact diff review; validate the corrected migration and all 41 migrations in a disposable PostgreSQL 17 database; test rollback and replay; inspect RLS/FORCE RLS, grants, tenant isolation, idempotency/concurrency and all SECURITY DEFINER search_path settings; then run full CI against the exact candidate application SHA. Only then consider one reviewable PR targeting Development.
- No PR was created, merged, closed, or retargeted. No branch ref update, force-push, deletion, deployment, Production/shared Supabase/Development/Preview database write, secret/DNS/payment setting change, or live payment action occurred. Preserve all branches, PRs, worktrees, backups, and audit records.



## Automation run 12 — live baseline, PR and migration re-verification (2026-12-16)

### Repository inventory
- Branch refs: **329**; cursor pagination returned 100 + 100 + 100 + 29 + 0.
- Pull requests: **319**; REST pages returned 100 + 100 + 100 + 19. Current states: **287 open**, **20 merged**, **12 closed without merge**.
- Current candidate migration directory: **41** SQL files. All 41 names and Git blob IDs match `docs/RECRUITOS_MIGRATION_SOURCE_MANIFEST.md` (blob `a690e31741180fbd41d2a9f57dda8461f715910f`): **41/41 exact path/blob matches**, zero extras, missing or mismatches.
- Candidate filename order is ascending; all 14-digit version prefixes are unique (**0 duplicates**) on the current ref.
- A PR #320 comment describing duplicate `20261130100000` belongs to older candidate base SHA `170be91318aefc710859b38461ea705fb9a88795`; it is not the current tree state. Current live ref has one `20261130100000` file and a separate `20261130084827` file.
- `main` HEAD: `c2c47cbd062e3427bb21c05bebce2554c35290d6`; `development` HEAD: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`.

### Candidate and comparison evidence
- Candidate: `codex/recruitos-clean-consolidation-20261129`; exact live HEAD **`f06663d35d353a5a2e0e96c7fe97bf1233cfe885`**, a documentation-only audit commit.
- Last recorded application-source snapshot: `1192888b965b090cd449bcca3796be00e8492f20`; no exact-SHA CI evidence was found for either SHA.
- Main → candidate: **298 ahead / 1 behind**; Development → candidate: **298 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths each.
- Candidate remains the coverage-leading review candidate, not a certified buildable/release baseline.

### Exact CI evidence
- Candidate HEAD `f06663d35d353a5a2e0e96c7fe97bf1233cfe885`: push runs **0**, combined status checks **0**. Prior application snapshot `1192888b965b090cd449bcca3796be00e8492f20`: push runs **0**.
- PR #318 head `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`: RecruitOS CI run **49548882199** and Quality checks run **49548882565**, both successful. Job-step read-back confirms `npm ci`, `npm test`, `npm run build`, and `npm run lint` succeeded in RecruitOS CI; locked install, tests, production build and lint succeeded in Quality checks.
- PR #316 head `2e59266fdf3e9401da533189f8d564923d86ed2e`: RecruitOS CI **49272730924** and Quality checks **49272730933**, both successful.
- PR #317 head `802131ffeef1b4e88aad2e7763c0416046bc2616`: RecruitOS CI **49505350498** and Quality checks **49505350522**, both successful.
- These PR-specific checks do not prove SQL replay, effective ACL/RLS behavior, tenant isolation or full candidate CI.

### Open PR and correction status
- PR #315 Open/Draft: head `d4209575fae356381735ca8705055ed15c067765`; base SHA `170be91318aefc710859b38461ea705fb9a88795`; mergeable=false.
- PR #318 Open/Draft: head `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`; same stale base SHA; mergeable=false.
- PR #316 Open/Draft: head `2e59266fdf3e9401da533189f8d564923d86ed2e`; same stale base SHA; mergeable=false.
- PR #317 Open/Draft: head `802131ffeef1b4e88aad2e7763c0416046bc2616`; same stale base SHA; mergeable=false.
- PR #320 documentation handoff Open/Draft: head `19d7b0e9121fb721bbbabff78cc30f4ae67122ac`; same stale base SHA; mergeable=false.
- PR #315 and #318 are competing corrections to the same migration. Preserve both; select one only after disposable PostgreSQL replay and independent diff review.

### SQL and security findings
- Candidate `20261130150000_recruitos_backup_restore_atomic.sql` remains blob `2e6f692a29a40898e353e6806f6fb4fea2508118`. Full source confirms the unterminated `creditsDelta` regex string and duplicated SQL tail after the first REVOKE/GRANT/COMMENT. Do not integrate unchanged.
- PR #318 corrected blob: `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`; JSON numeric type, integrality and pre-cast +/-1,000,000 bounds; one function/REVOKE/EXECUTE GRANT/COMMENT block. Source-level only.
- Candidate owner-bootstrap migration `20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql`, blob `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a`, uses SECURITY DEFINER with `search_path = public, pg_temp`. PR #316 proposes forward-only hardening to `pg_catalog, pg_temp`, schema-qualified relations, strict JSON booleans and service_role-only EXECUTE. Do not rewrite the historical migration.
- PR #317 adds fail-closed validation requiring incoming Cashfree `cf_order_id` when a persisted provider-order reference exists. CI is green; no live payment action or end-to-end payment test was run.
- Full 41-file dependency/security audit, PostgreSQL 17 syntax/replay, rollback/replay-after-rollback, effective ACL/RLS/FORCE RLS, tenant isolation, concurrency/idempotency and all SECURITY DEFINER/search_path validation remain unrun.

### Incremental exception comparisons against current candidate
Ancestry/path counts only; not semantic unique-change certification:
| Exception branch | Ahead | Behind | Changed paths | SQL paths |
|---|---:|---:|---:|---:|
| Backup/Restore current fix | 4 | 52 | 3 | 1 |
| Backup/Restore earlier fix | 40 | 52 | 2 | 1 |
| Owner Bootstrap hardening | 6 | 52 | 2 | 1 |
| Cashfree order-reference guard | 3 | 52 | 3 | 0 |
| AI credit reservations v3 | 126 | 298 | 109 | 13 |
| AI FIFO admin adjustments | 409 | 298 | 147 | 17 |
| AI entitlements/FIFO | 354 | 298 | 118 | 21 |
| Billing durable-read catalogue | 412 | 298 | 195 | 33 |
| Data-migration security hardening | 579 | 298 | 172 | 18 |
| Data-migration source-manifest idempotency | 728 | 298 | 282 | 56 |
| Preview shared-DB write guard | 749 | 298 | 265 | 45 |

Preserve these families for later semantic recovery. Full comparison of the remaining branches is incomplete; no branch is certified obsolete or safe to delete.

### Decision, blockers and safety
- Keep the candidate as a **coverage-leading review candidate only**.
- Do **not** create a Development integration PR: candidate exact-SHA CI is absent; candidate contains malformed backup/restore SQL and permissive owner-bootstrap search_path; Development is 48 commits divergent; PR #315–#318 and #320 are stale-base/non-mergeable; disposable PostgreSQL replay/rollback/catalog validation is absent.
- PR #320 has an automatic Cloudflare preview bot deployment comment for its earlier documentation head. This run did not initiate a deployment; avoid new PRs until preview automation behavior and DB isolation are reviewed.
- Coordinate with All-Branch Consolidation through this shared handoff and the same pinned candidate/exception ledger. No bulk merge or cleanup is authorized.
- No PR created/merged/closed/retargeted; no branch ref update, force-push or deletion; no local tests/build/lint or PostgreSQL replay; no Production/shared Supabase/Development/Preview database writes, manual deployment, payment, DNS or secret changes. Preserve all branches, PRs, worktrees, backups and audit artifacts.


## Automation audit update — 2026-12-16, run 12

### Fresh inventory and candidate pin
- Repository: `recruitosapp-collab/RecruitOS`; complete branch pagination: **329** (100 + 100 + 100 + 29; terminal cursor returned 0).
- Complete pull-request pagination: **319** records (100 + 100 + 100 + 19); **287 open**, **20 merged**, **12 closed unmerged**.
- Coverage candidate: `codex/recruitos-clean-consolidation-20261129`; exact live HEAD recorded in the preceding handoff: **f06663d35d353a5a2e0e96c7fe97bf1233cfe885** (documentation-only audit commit).
- Last pinned application-source snapshot in the preceding handoff: **1192888b965b090cd449bcca3796be00e8492f20**. Exact push workflow runs and combined statuses for that snapshot: **0 / 0**; no candidate CI success is claimed.
- Exact live HEAD comparison: main **298 ahead / 1 behind**, development **298 ahead / 48 behind**; common merge base **b714c7a6840ca05a1760b106e3437d2c2667beba**; changed paths **202** in each comparison.

### Migration-source reconciliation correction
- The latest PR #315 audit text states the canonical candidate has **41 SQL migration files**, with no duplicate 14-digit timestamp prefixes and no duplicate CREATE POLICY statements in the static inventory. Earlier ledger language implying confirmed duplicate migration versions/policies is withdrawn; the exact pinned 41-file manifest is authoritative for source inventory, while full semantic dependency and database validation remain pending.
- PR #315 and #318 both alter `20261130150000_recruitos_backup_restore_atomic.sql`; preserve both review histories and select at most one correction after full patch review and disposable PostgreSQL 17 replay/rollback. PR #318's description requires PostgreSQL 17 replay, catalog ACL/RLS inspection, rollback, tenant-owner revocation and attachment compensation tests. PR #315's exact current head and workflow evidence must be re-fetched before selecting it.
- PR #316 separately addresses the later owner-bootstrap SECURITY DEFINER regression (`search_path = public, pg_temp` in candidate) using a forward-only hardening migration; do not rewrite an already-applied historical migration. PR #317 separately requires persisted Cashfree provider-order matching.

### Evidence and blockers
- Historical exact-head green runs recorded for PR #315/#316/#317/#318 in prior audit entries are not candidate CI. Current pinned candidate source snapshot has no exact-SHA push run/status evidence.
- No PostgreSQL 17 ordered replay, rollback/replay-after-rollback, effective ACL/RLS/FORCE RLS catalog proof, tenant isolation, concurrency/idempotency or attachment compensation validation was executed in this run.
- Full semantic comparison of every non-candidate branch remains incomplete; incremental exception samples must not be described as a complete all-branch ledger. Continue branch comparisons in bounded batches, preserving all original refs/PRs/worktrees/backups.
- No Development PR created: exact candidate CI absent, unresolved backup SQL correction and owner-bootstrap hardening, and Development divergence remain release blockers.
- No merge, branch ref update, force-push, branch/PR deletion, database write (Production/shared Supabase/Development/Preview), deployment, payment, DNS or secrets change was performed.

### Run 12 follow-up: exact post-audit commit and 10 targeted comparisons
- The prior run-12 entry's live-HEAD SHA was the pre-update documentation commit. Sequential handoff/ledger updates advanced the branch; the pinned application-source snapshot remains 1192888b965b090cd449bcca3796be00e8492f20 and is still the CI evidence target to verify. Exact branch-tip CI is not implied by documentation commits.
- Recomputed candidate-vs-main at post-ledger SHA e957f7179808eb47f9f3bfc666223095fdbdbe30: 301 ahead / 1 behind, 202 changed paths, merge base b714c7a6840ca05a1760b106e3437d2c2667beba. Candidate-vs-development: 301 ahead / 48 behind on the same merge base.
- Ten further automated comparisons against the post-ledger candidate SHA:
| Branch | Ahead | Behind | Files | Migration paths | Test paths |
|---|---:|---:|---:|---:|---:|
| backup-restore-migration-fix-20261213 | 40 | 55 | 2 | 1 | 0 |
| backup-restore-fix-current-integration-20261215 | 4 | 55 | 3 | 1 | 0 |
| owner-bootstrap-search-path-hardening-20261214 | 6 | 55 | 2 | 1 | 0 |
| cashfree-order-reference-hardening-20261215 | 3 | 55 | 3 | 0 | 1 |
| ai-credit-db-reservations-v3 | 126 | 301 | 109 | 9 | 40 |
| ai-credit-fifo-admin-adjustments | 409 | 301 | 147 | 14 | 56 |
| ai-entitlements-and-fifo-credit-migrations | 354 | 301 | 118 | 19 | 41 |
| billing-durable-read-plan-catalogue | 412 | 301 | 195 | 30 | 64 |
| core-ats-crm-on-worker-platform | 210 | 301 | 172 | 18 | 61 |
| ai-credit-reservation-lifecycle | 165 | 301 | 52 | 3 | 18 |
- The four short-lived review branches share merge base 170be91318aefc710859b38461ea705fb9a88795; larger feature families share b714c7a6840ca05a1760b106e3437d2c2667beba. Ahead/behind and path counts are not semantic equivalence proof.
- Total alternative branches compared cannot be certified from incremental samples alone; full 328-branch semantic ledger remains incomplete. No branch is classified irrelevant/obsolete or safe to delete.

## 2026-12-16 16:25 IST — Fast baseline consolidation run 11

### Fresh inventory and refs
- GitHub REST pagination independently completed: 329 branches (100+100+100+29) and 319 pull requests (100+100+100+19): 287 open, 20 merged, 12 closed unmerged.
- Candidate: `codex/recruitos-clean-consolidation-20261129`, exact current branch HEAD `a922f988b1b4c7b0546aee42d7aced82c2a11168`. Application comparison snapshot used for source/tree comparison: `1192888b965b090cd449bcca3796be00e8492f20` (audit-document-only ancestry follows; see current HEAD).
- Main HEAD: `c2c47cbd062e3427bb21c05bebce2554c35290d6`; development HEAD: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`.
- Candidate vs main: diverged, 303 ahead / 1 behind; vs development: diverged, 303 ahead / 48 behind. Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`. Compare reports 202 changed paths.
- Candidate tree inventory from prior verified snapshot: 41 SQL migrations, 94 test-related paths, 289 recursive entries. These counts are inventory, not evidence of executable coverage.
- No baseline PR targeting development exists; no new PR created because current candidate has unresolved SQL defect and no current-head CI evidence.

### Exact validation evidence
- Current candidate HEAD `a922f988b1b4c7b0546aee42d7aced82c2a11168`: push workflow runs 0, pull_request workflow runs 0, combined statuses 0. No current-head test/build/lint pass is claimed.
- Historical application SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6` has prior successful RecruitOS CI and Quality runs `48246463881` and `48246463918`; historical only.
- Current migration `supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql`, blob `2e6f692a29a40898e353e6806f6fb4fea2508118`, re-fetched: unterminated creditsDelta regex confirmed; two REVOKE/GRANT/COMMENT occurrences found (duplicated tail). Candidate migration is not safe to apply.
- PR #318 latest head `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85` is open/draft. Its latest diff adds audit evidence; the correction source is recorded on its branch with blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`. Prior successful runs on correction source commit `69066bf7b02c930044ee79ba822b42f88b189fc8`: CI `49515949383`, Quality `49515949588`; these do not prove PostgreSQL replay/rollback.
- PR #316 and #317 remain open/draft; do not recover until exact current PR head/source and dependency checks are confirmed. #315 and #318 compete for the same migration path; select at most one.
- Migration audit PRs #319 and #320 remain open/draft, based on candidate branch.

### Exception accounting and progress
- This run completed 15 fresh automated branch comparisons against candidate: admin integrations, agency onboarding, agreement registry, agreement UI/export, AI billing current worker, AI billing owner role, AI consent UI, AI credit adjustment, three backup export/preflight/snapshot branches, three DB reservation branches, and FIFO admin adjustments. All 15 compare calls returned successfully; all are divergent from candidate and each has unique changed-path candidates requiring semantic review.
- Current run's sampled classification: critical families include backup restore, owner-bootstrap, Cashfree, AI-credit/FIFO and billing; useful families include agency/agreement/admin UI and backup export features; duplicate/superseded: #315/#318 same migration-path competition; conflict/blocked: 48-commit development divergence, overlapping feature/migration stacks, absent candidate CI; irrelevant/obsolete: 0 confirmed. These are family-level sampled findings, not repository-wide final totals.
- Cumulative semantic exception counts remain provisional; 313 alternative branches still require comparison after this 15-branch batch. Do not claim full unique-change accounting.

### Blockers and safety
- No development PR link: not created; candidate not demonstrably superior on stability because current HEAD has no CI and contains malformed SQL.
- Required next gates: disposable PostgreSQL 17 parse/replay/rollback of selected #318 correction; full 41-migration ordered replay; RLS/grant/SECURITY DEFINER checks; current candidate CI; reconcile development's 48 commits.
- No branch/PR/worktree/backup deletion, merge, force-push, main/development direct push, database write, production/shared Supabase access, deployment, or secrets/DNS/payment configuration change.


## Automation run 12 — fresh GitHub inventory and baseline gate review (2026-12-16)

### Repository state (fresh REST pagination)
- Repository: `recruitosapp-collab/RecruitOS`.
- Branches: **329**; pages 100 + 100 + 100 + 29 + terminal empty page.
- Pull requests: **319**; pages 100 + 100 + 100 + 19. State totals: **287 open**, **20 merged**, **12 closed unmerged**.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; exact live HEAD **`616e18868bc1208b78bdb2030c39938303595524`**.
- The current HEAD commit changes only `docs/RECRUITOS_BASELINE_EXCEPTION_LEDGER_20261216.md`; it is not an application-code change. Last application snapshot previously pinned in this handoff: **`1192888b965b090cd449bcca3796be00e8492f20`**. This run verified **zero push runs and zero pull_request runs** for that application snapshot; exact live HEAD also has zero push and pull_request runs. No exact-candidate CI pass is claimed.
- Main HEAD: `c2c47cbd062e3427bb21c05bebce2554c35290d6`; Development HEAD: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`.
- Candidate comparison: **305 ahead / 1 behind main**; **305 ahead / 48 behind development**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths in both comparisons.
- Candidate remains the coverage-leading inspection candidate, not a proven buildable or migration-certified baseline.

### Migration inventory and exact manifest reconciliation
- Current candidate migration directory contains **41** `.sql` files.
- `docs/RECRUITOS_MIGRATION_SOURCE_MANIFEST.md` contains **41** entries. Live Contents API filename/blob comparison: **41/41 exact matches**, 0 mismatches, 0 missing entries, 0 manifest-only entries.
- Fixed-width 14-digit version prefixes: **0 duplicates**; filenames are ascending lexical order.
- This verifies source inventory and hashes only. The manifest itself explicitly does not certify SQL syntax, dependency closure, replay, rollback, grants, RLS or runtime behavior.
- Comments-only collision marker `20261128120000_recruitos_migration_version_collision_marker.sql` is present; it is not evidence of a second executable migration at that version.

### Confirmed SQL/security blockers
- `supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql`, blob `2e6f692a29a40898e353e6806f6fb4fea2508118`: source re-fetch confirms an unterminated `creditsDelta` regex literal (`!~ '^-?[0-9]+` without closing quote) and a duplicated privilege/comment tail (two REVOKE occurrences). Do not integrate the candidate migration unchanged.
- Competing correction PRs #315 and #318 both target this same migration. PR #318 correction branch has historical successful RecruitOS CI run `49548882199` and Quality run `49548882565` for head `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`; these are application CI results, not PostgreSQL replay evidence. PR #318 remains Open/Draft and GitHub currently reports mergeable=false. PR #315 also remains Open/Draft and mergeable=false. Preserve both until independent diff review and disposable PostgreSQL replay select one.
- `supabase/migrations/20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql`, blob `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a`, defines SECURITY DEFINER with `search_path = public, pg_temp`; this remains a hardening exception. PR #316 proposes a forward-only correction; do not rewrite the historical migration.
- PR #317 Cashfree provider-order matching remains a separate trust-boundary exception. PRs #315, #316, #317, #318 are all Open/Draft and currently mergeable=false.

### Exact CI evidence and tests actually run
- Candidate HEAD `616e18868bc1208b78bdb2030c39938303595524`: push workflow runs **0**, pull_request workflow runs **0**.
- Application snapshot `1192888b965b090cd449bcca3796be00e8492f20`: push workflow runs **0**, pull_request workflow runs **0**.
- PR #318 head has the successful CI/Quality runs listed above. These do not prove candidate CI or SQL execution.
- This audit executed GitHub REST inventory, compare, manifest/blob and source inspections only. **No local npm tests, build, lint, SQL parser, disposable PostgreSQL 17 replay, rollback, or catalog/RLS test was run.**
- No production/shared Supabase, Development or Preview database was accessed or modified.

### Incremental exception comparisons against the exact current candidate HEAD
The following 12 compare operations were attempted. Successful results are ancestry/path indicators, not semantic unique-change certification:
| Branch family | Ahead | Behind | Changed paths | SQL paths | Test/spec paths |
|---|---:|---:|---:|---:|---:|
| AI credit reservations v3 | 126 | 305 | 109 | 9 | 40 |
| AI FIFO admin adjustments | 409 | 305 | 147 | 14 | 56 |
| AI entitlements/FIFO | 354 | 305 | 118 | 19 | 41 |
| Billing durable-read catalogue | 412 | 305 | 195 | 30 | 64 |
| Owner-bootstrap search_path hardening | 6 | 59 | 2 | 1 | 0 |
| Cashfree order-reference hardening | 3 | 59 | 3 | 0 | 1 |
| Backup/Restore current correction | 4 | 59 | 3 | 1 | 0 |
| Agency onboarding invitations | 135 | 305 | 45 | 3 | 13 |
| Agreement registry Worker read API | 368 | 305 | 212 | 23 | 79 |
- Three data-migration comparison calls returned GitHub 404 because the requested branch refs were not resolvable under those exact names; do not count them as completed comparisons.
- Preserve potentially valuable families: AI reservation/FIFO/entitlement lifecycle; billing durable-read/catalogue; owner-bootstrap hardening; Cashfree provider-order verification; backup/export/recovery; agency onboarding and agreement registry. Full semantic comparison of all 328 alternative branches remains incomplete. No branch is certified irrelevant or safe to delete.

### Coordination, decision and safety
- All-Branch Consolidation remains active. Its latest recorded completed report uses the same candidate and shared handoff; this run has not performed or assumed a concurrent merge. Continue coordination through this shared handoff and exception ledger.
- Do **not** open a broad Development integration PR yet: exact candidate CI is absent, candidate SQL contains a syntax defect, owner-bootstrap SECURITY DEFINER path is permissive, Development is 48 commits divergent, correction PRs are stale/non-mergeable, and full 41-migration disposable replay/rollback/catalog validation is absent.
- Next gates: select one of #315/#318 only after exact diff review; validate selected correction and all 41 migrations in disposable PostgreSQL 17; test rollback and replay; inspect RLS/FORCE RLS, grants, tenant isolation, idempotency/concurrency, and every SECURITY DEFINER search_path; run full CI against the exact candidate application SHA; then consider one reviewable PR targeting Development.
- No PR created, merged, closed or retargeted; no branch ref update, force-push, branch deletion, deployment, Production/shared Supabase/Development/Preview database write, secret/DNS/payment change, or live payment action. Preserve all branches, PRs, worktrees, backups and audit artifacts.


## 2026-12-16 17:24 IST — Run 13 fresh GitHub verification

- Repository API inventory re-fetched with complete pagination: **329 branches** (100 + 100 + 100 + 29; final page empty) and **319 pull requests** (100 + 100 + 100 + 19): **287 open, 20 merged, 12 closed unmerged**.
- Canonical candidate remains `codex/recruitos-clean-consolidation-20261129`; exact live branch HEAD: `adb56576a1ac51898c0a8c918f1879d747ff6f1e` (commit message: documentation-only audit update). Main HEAD: `c2c47cbd062e3427bb21c05bebce2554c35290d6`; Development HEAD: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`.
- Exact compare API results at live candidate branch: Main **306 ahead / 1 behind**, Development **306 ahead / 48 behind**; both share merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; each comparison reports **202 changed paths**. Candidate remains coverage leader by inspected tree/migration breadth, but not yet approved as stable baseline.
- Exact live candidate HEAD CI: push workflow runs **0**, pull_request workflow runs **0**, combined status entries **0**. No current-head test/build/lint success is claimed. Historical CI runs from earlier PR heads do not certify this SHA.
- Fresh branch-level comparison completed this run: `codex/backup-restore-fix-current-integration-20261215` vs candidate: **4 ahead / 60 behind**, 3 changed paths (handoff docs, migration audit note, and `supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql`). This is a competing correction branch, not an automatic merge candidate.
- Re-fetched candidate backup migration source blob `2e6f692a29a40898e353e6806f6fb4fea2508118`. Existing confirmed blocker remains: unterminated `creditsDelta` regex literal and duplicated privilege/comment tail. PR #315 and #318 remain competing alternatives; preserve both until patch review and disposable PostgreSQL replay select one. PR #318 historical CI is not database replay evidence.
- Critical exceptions remain: backup-restore SQL correction; owner-bootstrap SECURITY DEFINER search_path hardening (#316); Cashfree provider-order guard (#317); independently reconcile AI credit/FIFO and billing durable-read/migration families. Useful families include agency onboarding, agreement registry, admin integrations, backup export and AI consent. Duplicate/superseded: only the competing #315/#318 correction to the same migration path is confirmed. Conflict/blocked: development 48 commits divergent, missing current candidate CI, and overlapping migration histories. Irrelevant/obsolete: none certified. Safe-to-delete: 0 certified.
- Full semantic comparison of all 328 alternative branches remains incomplete; this run does not count the 328 as compared. No unique-change completeness claim is made.
- No development PR created: exact candidate CI absent and backup SQL defect unresolved. No merge, branch update, force-push, deletion, deployment, database write, secret/DNS/payment change. All source branches, PRs and backups preserved.
- Next gates: patch-review #315 vs #318; disposable PostgreSQL 17 replay/rollback of selected correction and all 41 migrations; RLS/ACL/SECURITY DEFINER checks; run CI on exact candidate SHA; then reconsider one reviewable Development PR.


### Run 13 post-documentation HEAD reconciliation
- Sequential handoff and ledger updates moved the live candidate branch HEAD to `7f6683487589a7dcfb79a668b4acafb5080fbb8e`; this is documentation-only and does not alter application source.
- Recomputed comparisons at this exact final branch HEAD: Main **308 ahead / 1 behind**, Development **308 ahead / 48 behind**, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`, **202 changed paths** in both comparisons.
- Exact final branch HEAD push workflow runs: **0**. The application source snapshot remains unchanged; no current application test/build/lint result is inferred from documentation commits.



## Automation run 14 — fresh repository, PR, candidate and migration verification (2026-12-16 17:31 IST)

### Repository inventory (fresh GitHub REST pagination)
- Repository: `recruitosapp-collab/RecruitOS`.
- Branch pages: 100 + 100 + 100 + 29; total **329**; page 5 terminal empty.
- Pull request pages: 100 + 100 + 100 + 19; total **319**: **287 open**, **20 merged**, **12 closed unmerged**.
- Current candidate branch: `codex/recruitos-clean-consolidation-20261129`, exact live HEAD **`2131790e9aece9b6c1238a8f0859c9cba0a56b9b`**.
- Current HEAD commit message: `docs: reconcile run 13 final head in exception ledger`; its only changed path is `docs/RECRUITOS_BASELINE_EXCEPTION_LEDGER_20261216.md`. Parent: `d57085050c9bdbc1d4d6d02b315a0bb0c5cffbde`.
- Main HEAD: `c2c47cbd062e3427bb21c05bebce2554c35290d6`; Development HEAD: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`.
- Exact compare API results at current candidate HEAD: Main **310 ahead / 1 behind**; Development **310 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Both comparisons report 202 changed paths. Candidate is the current coverage-leading inspected branch, not a certified buildable/release baseline.
- Important PR status change: PR **#313 is now closed unmerged** (not open as stated in earlier handoff snapshots). PRs #315, #316, #317, #318 and #320 remain open/draft. #315/#316/#317/#318 each have base branch candidate but pinned base SHA `170be91318aefc710859b38461ea705fb9a88795`; GitHub reports `mergeable=false` for #315–#318. Preserve their existing state and ancestry.

### Exact candidate CI evidence
- Candidate HEAD `2131790e9aece9b6c1238a8f0859c9cba0a56b9b`: push workflow runs **0**, pull_request workflow runs **0**, combined status entries **0**.
- Parent `d57085050c9bdbc1d4d6d02b315a0bb0c5cffbde`: push runs **0**, pull_request runs **0**, combined status entries **0**.
- No current candidate CI success is established. Historical successful runs on PR #318 head `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85` remain PR-specific and do not validate candidate HEAD or SQL replay.
- No local application tests, build, lint, SQL parser, PostgreSQL execution, rollback, or replay were run in this automation runtime.

### Complete current migration-directory and manifest reconciliation
- Re-fetched `supabase/migrations/` from the exact current candidate branch and re-fetched `docs/RECRUITOS_MIGRATION_SOURCE_MANIFEST.md`.
- Current directory: **41** `.sql` files. Manifest: **41** entries.
- Compared every current filename and Git blob SHA to the manifest: **41/41 exact matches**, zero mismatches, zero missing entries, zero manifest-only entries.
- All prefixes are valid 14-digit values; duplicate prefixes **0**; filenames are ascending.
- This is exact source-tree inventory/hash evidence only. It does not certify dependency closure, SQL parse/syntax, RLS/FORCE RLS, effective grants, tenant isolation, idempotency/concurrency, SECURITY DEFINER safety, rollback or replay.

### Confirmed source blockers
- `supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql`, blob `2e6f692a29a40898e353e6806f6fb4fea2508118`: re-fetched live source still contains the unterminated `creditsDelta` regex literal (`!~ '^-?[0-9]+` with no closing quote) and duplicated SQL tail after the function's privilege/comment statements. Do not integrate unchanged.
- `supabase/migrations/20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql`, blob `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a`: SECURITY DEFINER function has `search_path = public, pg_temp`; retain as hardening blocker.
- Competing backup correction PRs #315 and #318 change the same migration path. #318 head `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`; #315 head `d4209575fae356381735ca8705055ed15c067765`. Both remain open/draft and mergeable=false; do not combine or merge blindly.
- Owner Bootstrap PR #316 head `2e59266fdf3e9401da533189f8d564923d86ed2e`; Cashfree guard PR #317 head `802131ffeef1b4e88aad2e7763c0416046bc2616`. Both remain open/draft and mergeable=false. Review as independent security exceptions.

### Branch exceptions and reconciliation status
- The full branch census is complete, but full semantic comparison of all 328 alternatives is not. Prior runs compared only sampled batches; no claim of complete unique-change classification.
- Preserve valuable exception families: AI credit reservations/settlement/FIFO/entitlements; billing durable reads/catalogue and invoice/refund registry; data migration guards/idempotency; owner bootstrap; Cashfree provider-order matching; backup/export/recovery; agency onboarding; agreement registry; candidate consent/document retention. Treat path/ancestry comparison as candidate discovery, not proof of semantic uniqueness.
- Current PR census shows #313 closed unmerged; #315–#318 and #320 open/draft. No PR was created or modified this run.

### Candidate decision and blockers
- Keep `codex/recruitos-clean-consolidation-20261129` as the coverage-leading candidate for continued review only.
- Do **not** create a Development integration PR: exact candidate and parent have no CI runs/statuses; live candidate migration contains a confirmed syntax defect; owner-bootstrap SECURITY DEFINER path remains permissive; Development is 48 commits divergent; correction PRs are stale/non-mergeable; and no disposable PostgreSQL 17 replay/rollback or catalog security evidence exists.
- Next gates: independently inspect #315 versus #318 and select at most one; obtain exact corrected SQL and validate it in disposable PostgreSQL 17; replay all 41 migrations in order; exercise rollback and replay; inspect dependencies, RLS/FORCE RLS, grants, tenant isolation, idempotency/concurrency and every SECURITY DEFINER search_path; run full CI on exact candidate application SHA; then consider one reviewable PR targeting Development.
- No Production/shared Supabase/Development/Preview database access or writes; no deployment; no DNS/secret/payment change; no direct push to main/development; no branch ref update, force-push, merge, branch/PR deletion or worktree/backup cleanup. All source branches, PRs and audit artifacts preserved.


## Automation run 15 — 2026-12-16

### Fresh GitHub inventory
- Re-fetched all branch pages: 100 + 100 + 100 + 29 = **329 branches**.
- Re-fetched all pull-request pages: 100 + 100 + 100 + 19 = **319 PRs**; state counts from returned records: **287 open, 32 closed**. Historical merged/closed split was not re-derived from the first-page summary, so do not infer it here.
- Candidate migration directory returned **41 SQL files**. Filenames are lexicographically ascending and all 14-digit prefixes are unique (41 distinct prefixes). The listing provides exact per-file Git blob SHAs; no full SQL parser or database replay was run.
- Current candidate branch head: `83095aaa4e866f7af559ce60357bc13ec8d1fa49`, commit message `docs: record fresh run 14 RecruitOS baseline and migration audit`, parent/application snapshot `2131790e9aece9b6c1238a8f0859c9cba0a56b9b`. Treat the parent as the application snapshot; the latest head is documentation-only.

### Candidate comparison
- Candidate application snapshot vs `main`: status `diverged`, ahead **310**, behind **1**, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`, 202 changed paths.
- Candidate application snapshot vs `development`: status `diverged`, ahead **310**, behind **48**, same merge base, 202 changed paths.
- Exact application snapshot push workflow runs returned **0**. Do not call the candidate buildable/current-CI-green based on older PR checks.

### Migration source blockers confirmed by re-fetch
- `20261130150000_recruitos_backup_restore_atomic.sql`, candidate blob `2e6f692a29a40898e353e6806f6fb4fea2508118`: re-fetched content contains the unterminated regex literal after `creditsDelta` and is not syntactically valid as written.
- `20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql`, candidate blob `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a`: SECURITY DEFINER function uses `search_path = public, pg_temp`; hardening remains required.
- PR #318 corrected backup migration blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46` was fetched directly. It replaces the malformed regex with JSON-number type validation, integral numeric validation and numeric bounds before integer cast; has one function definition and one REVOKE/GRANT/COMMENT block in the returned file. This is source inspection only, not PostgreSQL execution.
- Compare from candidate application snapshot to PR #318 head `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`: ahead 4, behind 64; changed paths are handoff docs, one audit report and the backup migration. It is not a safe whole-branch merge candidate; recover only the reviewed migration change after database validation.

### CI evidence refreshed
- Candidate application snapshot push event: **0 workflow runs**.
- PR #318 head: RecruitOS CI run `49548882199` success; Quality checks `49548882565` success.
- PR #316 head: RecruitOS CI `49272730924` success; Quality checks `49272730933` success.
- PR #317 head: RecruitOS CI `49505350498` success; Quality checks `49505350522` success.
- These PR-head checks do not certify the candidate SHA or SQL migration replay.

### PR and exception status
- #315 open/draft, head `d4209575fae356381735ca8705055ed15c067765`, mergeable=false.
- #316 open/draft, head `2e59266fdf3e9401da533189f8d564923d86ed2e`, mergeable=false.
- #317 open/draft, head `802131ffeef1b4e88aad2e7763c0416046bc2616`, mergeable=false.
- #318 open/draft, head `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`, mergeable=false.
- #315 and #318 touch the same backup migration; select at most one correction. #316 and #317 remain independent security exceptions.
- Preserve feature families for later exception-based recovery: AI credit reservation/settlement/FIFO/entitlements; billing durable reads/catalogue/invoice/refund registry; data-migration guards/idempotency; owner bootstrap; Cashfree provider-order matching; backup/export/recovery; agency onboarding; agreement registry; candidate consent/document retention. Full semantic classification of all 328 alternative branches is not complete.

### Candidate decision / blockers
- Keep `codex/recruitos-clean-consolidation-20261129` as coverage-leading review candidate only. Exact branch HEAD is `83095aaa4e866f7af559ce60357bc13ec8d1fa49`; application parent is `2131790e9aece9b6c1238a8f0859c9cba0a56b9b`.
- Do not create a Development integration PR: candidate application SHA has no push CI; migration syntax defect is confirmed; Owner Bootstrap SECURITY DEFINER path remains permissive; Development is 48 commits divergent; PR corrections are open/draft/non-mergeable; no disposable PostgreSQL 17 replay, rollback/replay, dependency closure, RLS/grant catalog, tenant-isolation or concurrency/idempotency evidence exists.
- Next gates: validate the PR #318 migration alone in disposable PostgreSQL; replay all 41 migrations in order; test rollback/replay; inspect dependencies, RLS/FORCE RLS, grants, tenant isolation, idempotency/concurrency and all SECURITY DEFINER search paths; run full CI on an exact application SHA; then consider one reviewable PR to Development.
- No Production/shared Supabase/Development/Preview database access or writes; no deployment; no DNS/secret/payment changes; no direct push to main/development; no merge, force-push, branch deletion or worktree/backup cleanup. Preserve all source refs, PRs and audit files.


## Automation run 11 — fresh GitHub baseline audit (2026-12-16 18:24 IST)

### Fresh inventory and candidate
- Repository metadata confirms `recruitosapp-collab/RecruitOS`, default branch `main`, authenticated account has push/admin permissions.
- Branch search cursor pagination completed: **329 branches** (100 + 100 + 100 + 29; terminal cursor empty).
- PR connector pagination completed: **319 PRs**; **287 open**, **32 closed**. Earlier full state reconciliation records 20 merged and 12 closed unmerged. Latest open PRs include #315, #316, #317, #318, #319 and #320; all six are Draft/open.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; exact live branch HEAD fetched by commit/ref API: **`d563e6fe3b52dd50cab74a9639825297802b5e97`**. Commit title: `docs: record fresh run 15 RecruitOS baseline and migration audit`; this is an audit-document-only commit, not an application-code change.
- Candidate comparison snapshot before this documentation-only commit remains `1192888b965b090cd449bcca3796be00e8492f20` as previously recorded. Current compare API at exact HEAD: Main **312 ahead / 1 behind**; Development **312 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Main comparison reports 202 changed paths; development comparison uses the same common merge base and candidate source tree. Candidate is coverage-leading by inspected breadth, not yet certified stable.
- The current compare API lists source additions across Worker APIs, ATS/CRM, AI-credit/billing, data migration, backup/restore, Cashfree, and 41 migration inventory previously reconciled against the manifest (41/41 filenames and blob hashes exact). Manifest equality does not certify SQL execution.

### Current exact CI status
- Exact live candidate HEAD `d563e6fe3b52dd50cab74a9639825297802b5e97`: push workflow runs **0**, pull_request workflow runs **0**, combined status entries **0**.
- No test, build, lint, SQL parser, PostgreSQL replay, rollback, or catalog/RLS test was run in this connector-only audit.
- Historical successful PR #318 workflow runs are PR-specific and do not certify the current candidate or PostgreSQL migration behavior.

### PR state and critical source blockers
- Fresh metadata confirms #315 head `d4209575fae356381735ca8705055ed15c067765`, #316 head `2e59266fdf3e9401da533189f8d564923d86ed2e`, #317 head `802131ffeef1b4e88aad2e7763c0416046bc2616`, and #318 head `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`. All are open/Draft, base candidate, pinned base SHA `170be91318aefc710859b38461ea705fb9a88795`, and GitHub reports mergeable=false.
- #315 and #318 compete for the same backup/restore migration path. Preserve both; select at most one after exact patch review and disposable PostgreSQL 17 replay/rollback.
- Candidate source file `supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql`, blob `2e6f692a29a40898e353e6806f6fb4fea2508118`, still contains an unterminated `creditsDelta` regex string and duplicated privilege/comment tail. Do not integrate unchanged.
- Candidate owner-bootstrap reconciliation migration `20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql` has the recorded `SECURITY DEFINER` `search_path = public, pg_temp` hardening concern. PR #316 is separate forward-only correction.
- PR #317 is a separate Cashfree provider-order matching guard. No payment action was performed.

### Incremental branch comparisons
- This run completed **10 additional branch-to-candidate compare API calls** (path/ancestry discovery, not semantic uniqueness certification): admin integrations; agency onboarding; agreement registry Worker read API; agreement UI/export; AI billing current Worker; AI billing owner-role lock; AI consent UI idempotency; AI credit adjustment UI contract; AI credit backup export completeness; AI credit backup payload preflight.
- The first five comparisons share merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; examples of substantial divergent paths include candidate registry, integrations, agreement, billing, AI consent/credit and backup validation. All are divergent; none was merged.
- Cumulative all-branch semantic exception accounting remains incomplete. Branch enumeration is complete, but do not claim every alternative branch has been semantically compared or every unique change accounted for.

### Exception ledger classification (sampled families; not repository-wide totals)
- Critical: backup restore SQL correction; owner-bootstrap SECURITY DEFINER hardening; Cashfree provider-order validation; AI-credit/FIFO and durable billing/data-migration stacks requiring dependency review.
- Useful: ATS/CRM, candidate intake, agency onboarding, agreement registry/UI, admin integrations, backup export/preflight, AI consent.
- Duplicate/superseded: only the competing #315/#318 corrections to the same backup migration path are confirmed.
- Conflict/blocked: Development is 48 commits divergent; PR #315–#318 are stale/non-mergeable against their pinned base; migration stacks overlap; current candidate has no CI status.
- Irrelevant/obsolete: 0 certified. Safe-to-delete: 0 certified.
- These are family-level sampled classifications; no final unique-path counts for all 328 alternatives are asserted.

### Decision and safety
- Keep this candidate as the coverage-leading inspection baseline, but **do not create a Development PR yet**: current HEAD has no CI; backup migration has a confirmed SQL defect; owner-bootstrap hardening and full migration runtime evidence remain open; Development is 48 commits divergent.
- Next gates: exact review of #315 vs #318 and choose at most one; disposable PostgreSQL 17 ordered replay of all 41 migrations, rollback and replay; verify RLS/FORCE RLS, grants, SECURITY DEFINER search_path, tenant isolation, idempotency/concurrency and backup compensation; run full CI on the exact application snapshot; then consider one reviewable PR to Development.
- No PR created/merged/retargeted/closed; no branch ref update, force-push, branch deletion, worktree/backup deletion, database access/write, deployment, secret/DNS/payment configuration change, or direct push to main/development. Preserve all history and source branches.


## Automation run — 2026-12-16 19:25 IST (fresh verification)

### Inventory and baseline pin
- Branch enumeration completed through cursor pagination: 329 branches (100 + 100 + 100 + 29); final cursor `MzI5` was exhausted. No branches were changed.
- PR refresh: open search returned 100 results (search result cap) and closed search returned 32. The prior complete connector census was 319 total (287 open, 20 merged, 12 closed-unmerged); this run did not independently retrieve all 287 open PR records, so the prior full total is retained as last complete census, not represented as a new complete PR fetch.
- Candidate: `codex/recruitos-clean-consolidation-20261129`; exact live HEAD from self-compare: `5870f9fb5b70b5f7ed329c0b371269c113606b5d`. Commit is the audit-document-only Run 11 handoff/ledger update; it did not change application source.
- Candidate vs main: 314 ahead / 1 behind, 202 changed paths; main HEAD `c2c47cbd062e3427bb21c05bebce2554c35290d6`. Candidate vs development: 314 ahead / 48 behind; development HEAD `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`. Both comparisons share merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Existing source inventory for this candidate: 41 SQL migration files, 94 test/spec-related paths, 289 recursive tree entries. These counts establish breadth, not successful SQL execution or complete semantic coverage.

### Exact CI and migration evidence
- For exact current HEAD `5870f9fb5b70b5f7ed329c0b371269c113606b5d`: push workflow runs 0; pull_request workflow runs 0; combined status entries 0. No new test/build/lint/PostgreSQL execution was performed in this run.
- Candidate migration `supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql` blob remains `2e6f692a29a40898e353e6806f6fb4fea2508118`; source body still ends with one REVOKE/GRANT/COMMENT block, but the earlier confirmed unterminated `creditsDelta` regex defect remains in the body. PR #318 proposes JSON numeric-type/integer/range validation and removal of duplicate SQL tail; PR #315 proposes an anchored integer-string regex/range check. They are competing edits to the same migration path; choose one only after exact patch review and disposable PostgreSQL 17 replay/rollback.
- PR #315's latest description also identifies an independent owner-bootstrap regression in `20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql`: later reconciliation changed SECURITY DEFINER search_path to `public, pg_temp` and weakened strict JSON boolean validation. PR #316 is a separate forward-only hardening migration. PR #317 separately rejects missing incoming Cashfree provider-order reference when a stored reference exists. Keep all three corrections isolated and reviewable.
- PostgreSQL 17 ordered replay of all 41 migrations, rollback/replay, dependency closure, RLS/FORCE RLS, grants, SECURITY DEFINER catalog checks, owner-revocation/tenant-isolation and attachment-compensation evidence remain absent.

### Ten fresh branch comparisons (candidate as base)
| Branch | Ahead | Behind | Changed paths | Migration paths | Test/spec paths |
|---|---:|---:|---:|---:|---:|
| backup-restore-migration-fix-20261213 | 40 | 68 | 2 | 1 | 0 |
| backup-restore-fix-current-integration-20261215 | 4 | 68 | 3 | 1 | 0 |
| owner-bootstrap-search-path-hardening-20261214 | 6 | 68 | 2 | 1 | 0 |
| cashfree-order-reference-hardening-20261215 | 3 | 68 | 3 | 0 | 1 |
| ai-credit-db-reservations-v3 | 126 | 314 | 109 | 9 | 40 |
| ai-credit-fifo-admin-adjustments | 409 | 314 | 147 | 14 | 56 |
| ai-entitlements-and-fifo-credit-migrations | 354 | 314 | 118 | 19 | 41 |
| billing-durable-read-plan-catalogue | 412 | 314 | 195 | 30 | 64 |
| core-ats-crm-on-worker-platform | 210 | 314 | 172 | 18 | 61 |
| agency-onboarding-invitations | 135 | 314 | 45 | 3 | 13 |

The four short-lived correction branches share merge base `170be91318aefc710859b38461ea705fb9a88795`; feature families share `b714c7a6840ca05a1760b106e3437d2c2667beba`. Compare counts are ancestry/path-level evidence, not proof each changed path is semantically unique.

### Exception classification (sampled; not final repository-wide counts)
- **Critical:** backup-restore correction; owner-bootstrap SECURITY DEFINER fix; Cashfree provider-order guard; AI-credit reservations/FIFO/entitlements; durable billing/data-migration stacks pending dependency review.
- **Useful:** core ATS/CRM Worker, agency onboarding, agreement/admin integrations, candidate intake, AI consent and backup export/preflight.
- **Duplicate/superseded:** #315 and #318 compete on one backup migration file; do not integrate both. No other family is certified duplicate based on this run's path-level comparisons.
- **Conflict/blocked:** 48 development-only commits relative to candidate; short-lived PR correction branches diverged from their pinned base; overlapping migration histories; current candidate exact SHA has no CI status; database replay/catalog evidence missing.
- **Irrelevant/obsolete:** none certified. **Safe-to-delete:** none certified.
- Complete semantic accounting of all 328 alternative branches remains unfinished. This run added 10 automated comparisons only; do not claim all branch code/migrations consolidated.

### Decision and safety
- Keep this candidate as the coverage-leading inspection baseline. Do not open the Development baseline PR yet: exact HEAD CI is absent, backup SQL and owner-bootstrap security blockers remain, PostgreSQL evidence is missing, and Development is 48 commits divergent.
- No source recovery PR was created because the critical SQL/security changes require isolated validation first. Existing PRs and original refs remain unchanged.
- No merge, force-push, branch deletion, direct push to main/development, Production/shared Supabase/Preview database access or write, deployment, secret/DNS/payment configuration change, or live payment action.


## Automation audit — 2026-12-16 19:33 IST (fresh GitHub verification)

### Repository inventory
- Repository metadata refreshed: `recruitosapp-collab/RecruitOS`, default branch `main`; repository is public and writable by the connected GitHub account.
- Branch search cursor exhausted: 329 branches (100 + 100 + 100 + 29 + terminal empty page). No branch refs changed.
- Pull requests independently paginated through GitHub REST: 287 open (100 + 100 + 87), 32 closed (20 merged, 12 closed unmerged), 319 total. This replaces reliance on the prior search-only capped open-PR result.
- Candidate migration directory fetched from the current branch: exactly 41 `.sql` files. Version prefixes are unique and filenames are ascending. The full file-name list was retrieved; no missing or extra directory entries were reported.

### Baseline candidate and exact comparisons
- Candidate: `codex/recruitos-clean-consolidation-20261129`; exact live branch HEAD: `da4a58450c73fd6b1ce388976a3e6099e72bffc9` (commit message: “docs: append fresh RecruitOS exception comparison batch”; audit/documentation-only according to the commit message and changed-file inventory recorded in the handoff).
- Main HEAD: `c2c47cbd062e3427bb21c05bebce2554c35290d6`; development HEAD: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`.
- Exact-SHA comparison: candidate vs main = 316 ahead / 1 behind, 202 changed paths; candidate vs development = 316 ahead / 48 behind, 202 changed paths. Both share merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Comparisons are diverged, not a fast-forward integration.
- Current candidate SHA `da4a58450c73fd6b1ce388976a3e6099e72bffc9`: push workflow runs 0, pull_request workflow runs 0, combined status entries 0. No exact-SHA CI success is established.

### Fresh migration static inspection
- All 41 migration filenames were retrieved from the current candidate directory. Filename order and 14-digit version uniqueness pass; this does not prove dependency order or SQL execution.
- All 41 files were fetched in batches for static keyword inspection. The candidate migration set contains 88 occurrences of `SECURITY DEFINER` across the files. Static scan identified three migrations whose SECURITY DEFINER functions use `search_path = public, pg_temp`: `20261124120000_recruitos_atomic_owner_setup.sql`, `20261124123000_recruitos_atomic_user_updates.sql`, and `20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql`. The first migration `20261118131529_recruitos_workspace_store.sql` contains a SECURITY DEFINER function but no `SET search_path` line. These require per-function review and disposable PostgreSQL catalog/security tests.
- The candidate migration set has no `CREATE POLICY` statements in the static scan. RLS enablement is present on at least `public.agencies`, `public.workspace_stores`, and `public.ai_credit_ledger`; therefore effective policies, role grants, service-role bypass assumptions and tenant isolation must be proven against the full schema/catalog, not inferred from filenames.
- `20261120150000_ai_credit_ledger_atomic.sql` and `20261120152000_recruitos_ai_credit_rpc_validation.sql` contain `SET search_path = public` statements; inspect their function security modes and qualification before release.
- Backup/Restore candidate migration blob remains `2e6f692a29a40898e353e6806f6fb4fea2508118`. Source inspection still shows the malformed unterminated `creditsDelta` regex and duplicated trailing SQL noted in earlier runs. PR #315 proposes an anchored integer-string validation correction (review branch migration blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46` was also fetched from the #315 review branch in this run); PR #318 proposes JSON numeric type/integrality/range validation. They are competing edits to the same migration; do not combine them without choosing and testing one.
- PR #316 proposes a forward-only owner-bootstrap hardening migration blob `b2cbe911c3787515656910e16d7b215928f9a3dc`, using `search_path = pg_catalog, pg_temp`, strict JSON boolean checks, schema-qualified public tables and service_role-only EXECUTE. It has not been replayed or catalog-verified.
- PR #315, #316, #317, #318 and #320 are currently Open/Draft; each inspected PR reports `mergeable=false` and the old base SHA `170be91318aefc710859b38461ea705fb9a88795`. #315 and #318 conflict in scope on the same backup migration.

### CI and tests actually run
- GitHub API reads only: repository metadata, complete branch pagination, open/closed PR pagination, exact commit comparisons, candidate push/PR workflow lookups, combined status lookup, 41 migration directory listing, 41 migration file fetch/static keyword inspection, and selected PR/file metadata.
- Candidate exact SHA has no workflow runs or combined status entries. No local npm test/build/lint, SQL parser, PostgreSQL 17 replay, rollback, catalog ACL/RLS, tenant-isolation or concurrency test was executed in this run. Do not claim these passed.

### Branch exception status
- The current branch inventory includes substantial AI credit reservation/FIFO/entitlement, billing durable-read/catalogue, data-migration/idempotency, candidate consent/registry, Cashfree/refund, webhook, public API, ATS/CRM, agency onboarding, agreement, finance/vendor payout and storage-recovery families. Preserve these as exception families for dependency-aware recovery; do not merge every branch.
- Prior ten-branch comparison sample remains the only sampled semantic/path-level comparison evidence in the current handoff. This run did not complete unique-commit semantic classification of all 328 alternatives. No branch is certified obsolete or safe to delete.

### Decision and safety
- Keep `codex/recruitos-clean-consolidation-20261129` as the coverage-leading inspection candidate only. Do not create the Development integration PR: candidate exact-SHA CI is absent, comparisons are diverged (48 commits behind development), backup migration syntax is defective, owner-bootstrap SECURITY DEFINER search paths require correction/review, and full SQL replay/catalog evidence is absent.
- No PR was created, merged, retargeted or closed. No source branch was updated or deleted; no force-push, direct push to main/development, deployment, database access/write, Production/shared Supabase/Preview mutation, secret/DNS/payment-setting change or live payment action occurred.
- Next gates: resolve the backup migration correction choice (#315 vs #318); review/fix every SECURITY DEFINER search_path including the three public/pg_temp cases and the missing-path case; verify RLS policies/grants/tenant isolation; run ordered replay of all 41 migrations plus rollback/replay on disposable PostgreSQL 17; then run full CI on the exact proposed integration commit. Only after these gates should one reviewable PR target `development` be considered.


### Automation run 11 — verification addendum (2026-12-16 19:33 IST)

- Live candidate branch ref was independently read from GitHub: `codex/recruitos-clean-consolidation-20261129` HEAD `da4a58450c73fd6b1ce388976a3e6099e72bffc9`; its parent/application snapshot is `30f5ae1662fb52761c2cad992e07f3b937810080`. Exact application snapshot push runs 0, pull_request runs 0, combined status entries 0. The new documentation commit does not make the application snapshot CI-green.
- Correction to the previous note describing #315/#318 as competing SQL implementations: exact migration files at PR #315 head `d4209575fae356381735ca8705055ed15c067765` and PR #318 head `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85` both resolve to the identical corrected migration blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`. The SQL payload is therefore identical at both current PR heads; retain one review path rather than merging both duplicate proposals. Their documentation/commit histories differ. Both PRs remain Draft, base SHA `170be91318aefc710859b38461ea705fb9a88795`, and mergeable=false.
- Fresh exact-head CI lookup confirms #315 head `d4209575...`: RecruitOS CI run `49489289914` and Quality checks `49489283736`, both completed success. Job-step inspection confirms npm ci, npm test, npm run build and npm run lint all succeeded in both workflows. #318 head `21096fd...` retains successful runs `49548882199` and `49548882565` with the same four application steps. #316 head `2e59266f...` has successful runs `49272730924` and `49272730933`; #317 head `802131ff...` has successful runs `49505350498` and `49505350522`. These are correction-branch application CI results only, not PostgreSQL migration proof.
- Disposable database availability check on the local execution host found no `psql`, `postgres`, `pg_ctl`, `docker` or `podman` executable. Therefore no local PostgreSQL 17 replay/rollback was possible in this run; no remote database was contacted.
- Static scan clarification: 41 current candidate migration files were individually fetched in batches. The scan counted 88 SECURITY DEFINER occurrences; found three migration files with SECURITY DEFINER functions using `search_path = public, pg_temp` (20261124120000, 20261124123000, 20261130084827), plus one SECURITY DEFINER function in 20261118131529 with no SET search_path line. The set has no CREATE POLICY statements in these 41 migration files, while RLS enablement exists for agencies, workspace_stores and ai_credit_ledger. This is a static source observation, not an effective-policy/ACL catalog result.
- No PR created, no merge/ref update, no branch deletion, no deployment, no database access/write, and no Production/shared Supabase/Preview action.


## Automation audit — 2026-12-16 20:24 IST (Run 11 fresh verification)

### Repository inventory
- Branch search completed through cursors: pages 100 + 100 + 100 + 29; terminal cursor `MzI5` returned an empty page. Total branch refs: 329. No refs were changed.
- Pull request search connector did not return PR objects for `is:pr` queries (the search response contained an ordinary issue only). The latest previously complete PR census recorded in this handoff remains 319 total: 287 open, 20 merged, 12 closed unmerged. This run does not claim a newly completed PR enumeration.
- Live candidate self-comparison confirms branch HEAD `7eb006b6eaa66f7af559ce60357bc13ec8d1fa49`. Fetching that commit confirms its only changed path is `docs/RECRUITOS_CONTINUOUS_HANDOFF.md`; it is documentation-only. Its application parent/snapshot remains `30f5ae1662fb52761c2cad992e07f3b937810080`.
- Candidate vs main: 318 ahead / 1 behind; main HEAD `c2c47cbd062e3427bb21c05bebce2554c35290d6`; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Candidate vs development: 318 ahead / 48 behind; same merge base. Both comparisons are divergent, not fast-forward.
- Exact application snapshot `30f5ae1662fb52761c2cad992e07f3b937810080`: push workflow runs 0, pull_request workflow runs 0, combined status entries 0. No current-candidate CI success established.

### Fresh critical exception branch comparisons
- `codex/backup-restore-fix-current-integration-20261215`: 4 ahead / 72 behind candidate; 3 changed paths (handoff, audit record, backup migration). Its corrected backup migration is blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`.
- `codex/owner-bootstrap-search-path-hardening-20261214`: 6 ahead / 72 behind candidate; 2 changed paths (handoff and new forward migration `20261214130000_recruitos_owner_bootstrap_search_path_hardening.sql`). Migration blob `b2cbe911c3787515656910e16d7b215928f9a3dc`.
- `codex/cashfree-order-reference-hardening-20261215`: 3 ahead / 72 behind candidate; 3 changed paths (handoff, Worker Cashfree billing route and test).
- These are exception candidates only. Each correction branch diverges from the candidate at merge base `170be91318aefc710859b38461ea705fb9a88795`; do not merge its branch wholesale.

### Static SQL correction review
- Candidate backup migration remains blob `2e6f692a29a40898e353e6806f6fb4fea2508118`, with the unterminated `creditsDelta` regex and duplicated trailing SQL previously recorded.
- Corrected backup migration from the current-integration exception branch was fetched and inspected: one restore function definition, one REVOKE, one EXECUTE GRANT and one COMMENT. The regex defect is removed. It validates JSON numeric type, integral numeric value, and bounds before integer cast; function uses `SET search_path = pg_catalog, pg_temp`. This is source-level inspection only, not PostgreSQL execution.
- Owner hardening migration was fetched and inspected: `SECURITY DEFINER`, `SET search_path = pg_catalog, pg_temp`, strict JSON boolean checks for owner/active flags, audit event field checks, bounded session expiry, one REVOKE and one service_role EXECUTE GRANT. It is a new forward migration, not an edit to the earlier reconciliation migration.
- Current candidate migration directory count remains 41 from the latest full directory inspection in the prior audit record. This run did not fetch a new recursive tree listing for every file, nor execute the full dependency graph.
- Static SQL syntax parser, disposable PostgreSQL 17 replay, rollback/replay, effective RLS/grants catalog, tenant-isolation/concurrency tests and attachment compensation tests were not run.

### CI and PR evidence
- Exact candidate application snapshot has no push or pull_request runs and no combined status checks.
- Previously recorded successful CI on PR correction heads #315–#318 is PR-specific and does not certify candidate application SHA or SQL runtime.
- PR enumeration could not be independently refreshed through the connector search action in this run; retain the last complete census as historical evidence, not a fresh count.

### Decision
- Retain `codex/recruitos-clean-consolidation-20261129` as coverage-leading inspection candidate only.
- Do not create a Development integration PR: exact application SHA has no CI, candidate SQL includes the malformed backup migration, owner-bootstrap search-path hardening remains a separate exception migration, and candidate is 48 commits behind/diverged from development.
- Prioritize independent validation of the corrected backup migration and owner-bootstrap hardening migration; recover only those reviewed files after isolated tests, not the entire divergent exception branches.
- No PR created/merged/retargeted/closed; no direct push to main/development; no branch deletion or force-push; no database access/write, Production/shared Supabase action, deployment, secret/DNS/payment change, or worktree/backup/audit deletion.


## Automation audit — 2026-12-16 20:33 IST (Run 11 live refresh)

### Fresh inventory and exact candidate ref
- Repository metadata confirms `recruitosapp-collab/RecruitOS`, default branch `main`, repository writable by the connected GitHub account.
- Branch pagination freshly completed: 100 + 100 + 100 + 29 = **329 branches**; terminal cursor returned an empty page.
- PR search returned 100 open results (search result cap) and 32 closed results. This does not establish a fresh complete PR census. Retain the last independently complete census as historical: 319 total (287 open, 20 merged, 12 closed unmerged).
- Fetching the candidate by branch ref resolves exact live HEAD **`dc8a1b3cd774802898c1f92896c53d6eddbaadf4`**. The commit changes only `docs/RECRUITOS_CONTINUOUS_HANDOFF.md`; it is documentation-only.
- Candidate vs `main`: **319 ahead / 1 behind**, 202 changed paths, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Candidate vs `development`: **319 ahead / 48 behind**, 202 changed paths, same merge base. This is divergent, not fast-forward.
- Candidate coverage inventory carried forward from the latest verified tree audit: 41 SQL migration files, 94 test-related paths, 202 changed paths and 289 recursive tree entries. No fresh recursive tree enumeration was available in this run.

### Exact-head CI evidence
- For exact live candidate SHA `dc8a1b3cd774802898c1f92896c53d6eddbaadf4`: push workflow runs **0**, pull_request workflow runs **0**, combined status entries **0**.
- No current-head test, build, lint, PostgreSQL replay or rollback result is claimed.
- PR #315's historical exact-head CI success is PR-specific and does not certify the candidate or migration runtime.

### Ten additional automated branch comparisons
All ten branches below were compared against exact candidate SHA `dc8a1b3cd774802898c1f92896c53d6eddbaadf4`; all share merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`, except billing durable-read projection:
- `codex/ai-credit-owner-approved-refunds`: 274 ahead / 319 behind; 64 paths, 4 migration paths, 24 test/spec paths.
- `codex/ai-credit-purchased-admin-spend-order`: 269 / 319; 65 paths, 5 migrations, 23 test/spec paths.
- `codex/ai-credit-reservation-backup-quiescence`: 128 / 319; 116 paths, 10 migrations, 43 test/spec paths.
- `codex/ai-credit-reservation-lifecycle`: 165 / 319; 52 paths, 3 migrations, 18 test/spec paths.
- `codex/ai-credit-reservation-refresh-20261127`: 189 / 319; 126 paths, 11 migrations, 47 test/spec paths.
- `codex/ai-credit-schema-readiness-gate`: 266 / 319; 63 paths, 4 migrations, 23 test/spec paths.
- `codex/ai-credit-settlement-invariants-20261127`: 143 / 319; 121 paths, 11 migrations, 45 test/spec paths.
- `codex/ai-credit-snapshot-lock-contract-postflight`: 189 / 319; 56 paths, 5 migrations, 18 test/spec paths.
- `codex/ai-credit-stale-hold-reconciliation`: 247 / 319; 61 paths, 4 migrations, 21 test/spec paths.
- `codex/billing-durable-read-projection-20261130-r1`: 45 ahead / 124 behind; 8 paths, 1 migration, 3 test/spec paths; separate merge base `cd1b014badfa050fdf91e8ed2acec613d41e069b`.
These are ancestry/path inventories, not proof that every path is a unique feature. The AI-credit branches are dependency-related and must be semantically reconciled before recovery.

### Migration Audit & Fix reconciliation correction
- PR #320's latest audit comment explicitly supersedes the earlier Run 11 false-positive correction: the candidate tree at recorded canonical ref `170be91318aefc710859b38461ea705fb9a88795` contains two different migration files sharing version prefix `20261130100000`:
  - `20261130100000_recruitos_ai_entitlement_period_fail_closed.sql`, blob `9eb9ae1fd21ae42f85f4ae78643a7020677b2d5c`.
  - `20261130100000_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql`, blob `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a`.
- Treat this duplicate version as a migration-ordering blocker. Do not renumber or reorder without reconciling dependency order and the already-applied migration ledger. The latest comment also re-confirms backup migration blob `2e6f692a29a40898e353e6806f6fb4fea2508118` has an unterminated regex and repeated SQL tail.
- The corrected backup migration and owner-bootstrap hardening remain source-only candidates. Disposable PostgreSQL 17 replay/rollback, full dependency closure, effective grants/RLS/FORCE RLS and SECURITY DEFINER catalog checks remain unexecuted.
- Cashfree route source still conditionally compares provider-order IDs only when both are non-null; missing incoming `cf_order_id` remains a fail-closed exception when a persisted provider order exists. PR #317 is the narrow review candidate.

### Exception ledger classification for this batch
- Critical: backup restore syntax/semantic correction; duplicate migration version ordering; owner-bootstrap SECURITY DEFINER/search_path regression; Cashfree provider-order fail-closed guard; AI-credit reservation/FIFO/settlement/owner-refund dependencies; billing durable-read.
- Useful: lifecycle, backup-quiescence, schema-readiness and snapshot-lock test/operational increments, subject to semantic deduplication.
- Duplicate/superseded: only competing #315/#318 corrections to the same backup migration path are confirmed as same-file alternatives. Do not combine them.
- Conflict/blocked: development 48 commits divergent; AI-credit branches share a broad base but have overlapping migration/test histories; billing projection is on a separate base; exact candidate CI absent; migration replay/catalog evidence absent.
- Irrelevant/obsolete: none newly certified. Safe-to-delete: none.
- This run adds ten branch comparisons; it does not complete semantic accounting of all 328 alternatives.

### Decision and safety
- Retain this branch as the coverage-leading inspection candidate, not a release-certified baseline.
- Do not create the development integration PR yet: current candidate has no exact-SHA CI, the migration chain has a duplicate timestamp prefix and malformed backup migration, owner-bootstrap hardening remains unresolved, and candidate is 48 commits behind/divergent from development.
- No PR created/merged/retargeted/closed; no branch ref moved/deleted; no direct push to main/development; no database/Preview write, deployment, payment action, secrets/DNS change, or backup/history deletion.


## Automation audit — 2026-12-16 21:25 IST (fresh repository refresh)

### Repository inventory
- Repository connection is live and writable; default branch remains `main`.
- Branch search pagination completed from a fresh cursor: 100 + 100 + 100 + 29, followed by an empty terminal page. **329 branch refs** verified. No branch refs were changed.
- PR search did not provide PR objects for the requested repository query in this run (the returned search item was ordinary issue #281, not a PR). Therefore the last complete PR census remains historical evidence only: 319 total (287 open, 20 merged, 12 closed unmerged). A fresh complete PR inventory is still outstanding; do not describe the historical count as freshly re-fetched.
- Candidate branch `codex/recruitos-clean-consolidation-20261129` resolves to exact live HEAD `dfa1fc01f9f4dac8f65a0152018380be752d70db`. Its commit message is `docs: extend RecruitOS baseline exception ledger run 11`; changed path is only `docs/RECRUITOS_BASELINE_EXCEPTION_LEDGER_20261216.md` (documentation-only).
- Candidate vs main: **321 ahead / 1 behind**, 202 changed paths, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Candidate vs development: **321 ahead / 48 behind**, 202 changed paths, same merge base. Both comparisons are divergent.
- The previous handoff records application snapshot `30f5ae1662fb52761c2cad992e07f3b937810080`; this run did not independently establish that it is the direct parent of the current documentation HEAD. Treat it as previously recorded snapshot, not a newly proven parent.
- Exact current candidate HEAD `dfa1fc01f9f4dac8f65a0152018380be752d70db`: push workflow runs 0 and pull_request workflow runs 0. No exact-HEAD CI is established.

### Migration source checks
- Fetched `docs/RECRUITOS_MIGRATION_SOURCE_MANIFEST.md`: it records 41 files, unique ascending 14-digit prefixes and exact Git blob IDs at pinned source commit `2c1660cfe0726cba198129cee6e5a4ffc46f3ed6` on `codex/recruitos-phase0-baseline-20261205`. This manifest is a pinned inventory from that source branch, not a fresh recursive listing of the current candidate directory.
- Independently fetched three relevant files from the current candidate:
  - `20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql` — blob `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a`.
  - `20261130100000_recruitos_ai_entitlement_period_fail_closed.sql` — blob `9eb9ae1fd21ae42f85f4ae78643a7020677b2d5c`.
  - `20261130150000_recruitos_backup_restore_atomic.sql` — blob `2e6f692a29a40898e353e6806f6fb4fea2508118`.
- Current candidate lookup for `20261130100000_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql` returned 404, while the owner-setup reconciliation file exists at prefix `20261130084827`. Thus the previously recorded PR #320 duplicate-prefix allegation (both owner setup and AI entitlement at `20261130100000`) is **not reproduced by these live candidate path lookups**. The AI entitlement file exists at `20261130100000`; owner reconciliation exists at `20261130084827`. This does not prove all 41 candidate filenames are unique because a full current-candidate directory enumeration was not available in this run.
- Backup migration remains defective at blob `2e6f692a29a40898e353e6806f6fb4fea2508118`: unterminated `creditsDelta` regex and duplicated SQL tail are still present in the fetched source.
- The 41-file manifest proves inventory at its pinned commit only; it does not prove dependency closure, SQL syntax, replay, rollback, effective RLS/grants, tenant isolation or idempotency.

### Exception comparisons against exact candidate HEAD
All comparisons use candidate `dfa1fc01f9f4dac8f65a0152018380be752d70db`; all are divergent from merge base `170be91318aefc710859b38461ea705fb9a88795`:
- `codex/backup-restore-fix-current-integration-20261215`: 4 ahead / 75 behind; changed paths are handoff, audit note and backup migration. Corrected migration blob previously inspected: `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`.
- `codex/owner-bootstrap-search-path-hardening-20261214`: 6 ahead / 75 behind; changed paths are handoff and new forward migration `20261214130000_recruitos_owner_bootstrap_search_path_hardening.sql`; blob previously inspected: `b2cbe911c3787515656910e16d7b215928f9a3dc`.
- `codex/cashfree-order-reference-hardening-20261215`: 3 ahead / 75 behind; changed paths are handoff, `worker-api/cashfreeBillingRoutes.js`, and its test.
- These are exception candidates only. Do not merge the divergent branches wholesale.

### Tests and evidence actually obtained this run
- GitHub read operations: complete branch cursor pagination; exact candidate commit fetch; main/development comparisons; three exception-branch comparisons; manifest fetch; three candidate migration fetches; candidate push and pull_request workflow lookups.
- Candidate current-HEAD push and pull_request workflow results: zero runs each.
- No PR was created. PR search could not refresh the PR census.
- No local npm tests/build/lint, SQL parser, PostgreSQL 17 replay, rollback/replay, RLS/ACL catalog query, tenant-isolation, concurrency or SECURITY DEFINER runtime test was run.
- No database was contacted. No Production, shared Supabase, Development, Preview, deployment, DNS, secrets or payment settings were changed.

### Decision and next gates
- Keep `codex/recruitos-clean-consolidation-20261129` as coverage-leading inspection candidate only; it is not release/build certified.
- Do not create a Development integration PR: candidate is 48 commits behind/divergent from development, exact-HEAD CI is absent, the backup migration remains syntactically defective, and full candidate migration enumeration plus disposable PostgreSQL replay/catalog validation are outstanding.
- Correct the migration-version exception ledger using the current live paths above; retain the historical duplicate allegation as a stale/unreproduced finding until full candidate enumeration is available.
- Next: obtain a complete PR list via a supported paginated endpoint; enumerate all candidate migration paths and blobs; choose one backup correction; run all migrations and rollback/replay on disposable PostgreSQL 17; verify RLS/grants/tenant isolation/idempotency and every SECURITY DEFINER search_path; then run CI on the exact proposed integration source. Only then consider one reviewable PR to development.


## 2026-12-16 automation run 12 — live inventory, exact HEAD and 15 more comparisons

### Repository inventory
- Branch search cursor pagination completed: 100 + 100 + 100 + 29 = **329 branches**; final cursor was `MzI5` and returned 29 on page 4.
- Fresh PR search returned 100 open results (search cap) and 32 closed results. The previous complete PR census remains 319 (287 open, 20 merged, 12 closed-unmerged), but a new complete PR inventory was **not** obtained in this run; do not label the 319 figure as freshly reverified.
- Repository is public, default branch `main`; connected GitHub account has admin/maintain/push permissions.

### Candidate and ancestry
- Candidate: `codex/recruitos-clean-consolidation-20261129`.
- Exact live branch HEAD: `f06e5d31f066a094aac25a3416d7e74c37699112` (commit message: `docs: record fresh baseline and migration audit run 11`, 2026-12-16T15:56:34Z). Documentation-only update relative to the application source snapshot.
- Compare against `main`: 322 ahead / 1 behind; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Compare against `development`: 322 ahead / 48 behind; same merge base; 202 changed paths.
- Candidate recursive Git tree at tree SHA `65477ecd76d671b88dcdd40c6bc3bb7a34ac0f23`: 289 entries, 41 SQL migration files, 95 test/spec-named paths. The main comparison contains 33 changed migration paths and 79 changed test/spec paths; these are different measures from total tree inventory.

### Exact CI/test evidence
- For exact live HEAD `f06e5d31f066a094aac25a3416d7e74c37699112`: push workflow runs = 0; pull_request workflow runs = 0; combined status entries = 0.
- No local tests, build, lint, SQL parser, disposable PostgreSQL 17 replay, rollback/replay, RLS/ACL catalog inspection, tenant-isolation or failure-injection test ran in this run.
- Historical PR #315 CI success belongs to its own head, not this candidate. PR #318/#316/#317 remain open Draft and mergeable=false; none is treated as candidate CI evidence.

### 15 new branch comparisons against candidate
All 15 share merge base `b714c7a6840ca05a1760b106e3437d2c2667beba` and are 322 commits behind candidate; ahead counts below are branch-specific ancestry counts, not unique feature counts.
| Branch | Ahead | Changed paths | Migration paths | Test/spec paths |
|---|---:|---:|---:|---:|
| admin-integrations-ui | 623 | 266 | 29 | 91 |
| agency-onboarding-invitations | 135 | 45 | 3 | 13 |
| agreement-registry-worker-read-api | 368 | 212 | 23 | 79 |
| agreement-ui-export-worker | 400 | 221 | 24 | 83 |
| AI billing current Worker | 398 | 151 | 19 | 59 |
| AI billing owner role | 364 | 120 | 20 | 42 |
| AI consent UI idempotency | 497 | 167 | 15 | 66 |
| AI credit adjustment UI contract | 459 | 155 | 14 | 60 |
| AI backup export completeness | 175 | 54 | 4 | 17 |
| AI backup payload preflight | 212 | 131 | 12 | 49 |
| AI backup snapshot export | 186 | 56 | 5 | 18 |
| AI DB reservations v2 | 117 | 107 | 9 | 39 |
| AI DB reservations v3 | 126 | 109 | 9 | 40 |
| AI DB reservations original | 103 | 96 | 6 | 34 |
| AI FIFO admin adjustments | 409 | 147 | 14 | 56 |

### Exception classification for this comparison batch
- Critical review families: 6 (AI billing current/owner role, consent idempotency, credit adjustment, reservation stack, FIFO adjustments). Treat overlapping reservation/credit branches as dependency families, not independent merge candidates.
- Useful review families: 7 (admin integrations, agency onboarding, agreement registry, agreement UI/export, backup export completeness, payload preflight, snapshot export).
- Duplicate/superseded: 0 newly proven by exact patch equivalence in this batch.
- Conflict/blocked: 2 overlap clusters requiring semantic patch and migration-order reconciliation (AI credit/reservation/FIFO; agreement/admin integration overlap).
- Irrelevant/obsolete: 0 certified.
- These are 15 sampled branches only; 313 other alternatives still require comparison and semantic accounting. Do not call this the final repository-wide exception total.

### Migration and PR coordination
- Current candidate tree enumeration confirms 41 SQL migration files. Do not conflate that total with 33 changed migration paths in the main comparison.
- Backup/restore migration remains malformed in candidate source: unterminated `creditsDelta` regex and duplicated SQL tail. PR #315 and #318 are competing same-file corrections; #318 proposes JSON numeric/integer/range checks, but its own description still requires disposable PostgreSQL 17 replay, rollback, ACL/RLS catalog review and attachment compensation tests.
- PR #316 is a separate forward-only owner-bootstrap SECURITY DEFINER/search_path and strict JSON boolean hardening migration; replay/catalog/idempotency/caller-compatibility tests pending.
- PR #317 is a separate Cashfree provider-order fail-closed guard with a regression test; local Node/PostgreSQL tests not run. Its Cloudflare preview bot comment is not a production deployment authorization or application test proof.
- PR #320 is documentation-only migration/webhook audit handoff. Its latest PR body records backup defect and says full semantic/dependency audit and PostgreSQL replay remain pending. The alleged duplicate migration prefix needs current full-tree verification before renumbering; no renumbering performed.

### PR inventory limitation and integration decision
- Open PR search returned 100 results (cap); closed search returned 32. Previous complete census 319 (287 open, 20 merged, 12 closed-unmerged) is retained as last complete census, not fresh complete evidence.
- No existing PR targets development from this candidate. No baseline PR was created because exact-head CI is absent, candidate is 48 commits behind/deviant from development, backup SQL is malformed, and database replay/catalog evidence is missing.
- No branch/PR merge, ref update, deletion, force-push, deployment, database write, Preview/Production/shared Supabase access, payment, DNS or secret mutation occurred.


### Run 12 PR inventory correction — complete REST pagination
A direct GitHub REST `pulls?state=all&per_page=100&page=N` enumeration was completed after the capped search query. This supersedes the search-cap limitation recorded earlier in the run 12 section.

| REST page | Records | Open | Closed | Merged |
|---|---:|---:|---:|---:|
| 1 | 100 | 90 | 10 | 4 |
| 2 | 100 | 99 | 1 | 0 |
| 3 | 100 | 96 | 4 | 0 |
| 4 | 19 | 2 | 17 | 16 |
| **Total** | **319** | **287** | **32** | **20** |

Of the 32 closed PRs, 20 are merged and 12 closed without merge. This is a fresh complete PR census, not a historical estimate.


### Run 12 migration filename audit correction — current candidate tree
A recursive tree read of exact application tree `65477ecd76d671b88dcdd40c6bc3bb7a34ac0f23` returned all 289 entries (not truncated). It contains **41 SQL migration files**, all 41 with 14-digit timestamp prefixes, and **zero duplicate timestamp groups**. This directly verifies filename-prefix uniqueness for this exact tree and supersedes the earlier provisional duplicate-version concern. It does not establish SQL dependency correctness, applied-ledger reconciliation, parseability, replay, rollback, or catalog security. Keep the separate malformed backup/restore SQL and owner-bootstrap hardening findings open.

## 2026-12-16 automation run 13 — REST refresh and current candidate tree audit

### Fresh GitHub inventory
- Branch REST pagination: 100 + 100 + 100 + 29 = **329 branches**.
- Pull-request REST pagination: 100 + 100 + 100 + 19 = **319 PRs**; state totals: **287 open, 32 closed**. Prior complete census split closed PRs as 20 merged and 12 closed-unmerged; this run did not independently recompute merged flags for all closed PRs.
- Current refs: main = `c2c47cbd062e3427bb21c05bebce2554c35290d6`; development = `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; candidate = `aafd04411fb3084bbed3b5f4f43fb49278d4e9e8`.
- Candidate branch HEAD is live at `aafd04411fb3084bbed3b5f4f43fb49278d4e9e8`; this supersedes older documentation SHAs recorded in previous runs.

### Candidate comparison
- Candidate vs main: **328 ahead / 1 behind**, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`, status diverged.
- Candidate vs development: **328 ahead / 48 behind**, same merge base, status diverged.
- Exact candidate HEAD push workflow runs: **0**; pull_request workflow runs: **0**; combined status entries: **0**.
- Prior CI on other PR heads is not candidate CI evidence.

### Complete current migration directory enumeration
- GitHub Contents API on the exact candidate branch returned **41 SQL migration files**.
- All 41 filenames have 14-digit prefixes; filenames sort ascending; duplicate timestamp prefixes: **0**.
- Each directory entry returned a Git blob SHA. This is source inventory, not proof that migrations were applied to a database.
- Candidate backup migration blob: `2e6f692a29a40898e353e6806f6fb4fea2508118`.
- Candidate owner-bootstrap reconciliation migration blob: `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a`.
- Backup migration remains the previously identified syntax blocker: unterminated creditsDelta regex literal and duplicated SQL tail. PR #318 corrected alternative blob: `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`; it has not been executed in PostgreSQL.
- Owner-bootstrap candidate migration requires SECURITY DEFINER/search_path hardening review; PR #316 forward-only proposal has not been replayed.

### PR status refresh
- PR #313 is closed.
- PRs #315, #316, #317, #318 and #320 are open Draft PRs, all targeting the candidate branch rather than development.
- Current PR heads: #315 `d4209575fae356381735ca8705055ed15c067765`; #316 `2e59266fdf3e9401da533189f8d564923d86ed2e`; #317 `802131ffeef1b4e88aad2e7763c0416046bc2616`; #318 `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`; #320 `19d7b0e9121fb721bbbabff78cc30f4ae67122ac`.
- #315 and #318 are competing same-file backup fixes; do not merge both. #316 owner hardening and #317 Cashfree order-reference guard remain separate exceptions.

### Exception branches refreshed
- Backup correction branch HEAD: `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`.
- Owner Bootstrap hardening branch HEAD: `2e59266fdf3e9401da533189f8d564923d86ed2e`.
- Cashfree order-reference hardening branch HEAD: `802131ffeef1b4e88aad2e7763c0416046bc2616`.
- These are selective-recovery exceptions, not wholesale merge candidates. AI credit/FIFO/entitlement, billing, data-migration, consent, document-retention, agency-onboarding and agreement-registry families remain unclassified across the full alternative-branch set.

### Tests and limitations actually observed this run
- Ran: branch REST pagination; pull REST pagination; candidate-vs-main and candidate-vs-development comparisons; candidate migration directory enumeration; exact-HEAD push and pull_request workflow lookups; combined status lookup; PR state/head refresh.
- Not run: local npm test/build/lint; SQL parser; PostgreSQL 17 replay; rollback/replay; dependency-closure proof; RLS/effective-grant catalog inspection; tenant-isolation or concurrency tests; complete SECURITY DEFINER/search_path audit.
- No database was contacted. No Production, shared Supabase or Development data was changed. No deployment, DNS, secret or payment-setting mutation occurred.

### Decision
- Keep codex/recruitos-clean-consolidation-20261129 as the leading broad-coverage inspection candidate only. Exact HEAD CI is absent; candidate is divergent from development by 48 commits; current backup migration is syntactically defective; full SQL dependency/security/replay validation is incomplete.
- **Do not create a Development integration PR in this run.**
- Next gates: choose exactly one backup correction; validate it and all 41 migrations on disposable PostgreSQL 17; audit RLS/grants, tenant isolation, idempotency and every SECURITY DEFINER search_path; run CI on the exact proposed integration SHA; then create at most one reviewable PR to development.

## 2026-12-16 automation run 11 — live REST inventory, baseline ancestry and branch comparisons

### Fresh repository inventory (direct REST pagination)
- Branches: pages 1–4 returned 100 + 100 + 100 + 29 = **329 branches**; page 5 returned 0. Candidate branch is present on page 3.
- Pull requests: pages 1–4 returned 100 + 100 + 100 + 19 = **319 PRs**. Fresh state totals: **287 open, 32 closed**. Closed-state merged split: **20 merged, 12 closed-unmerged** (merged_at checked across all four pages).
- Current main HEAD: `c2c47cbd062e3427bb21c05bebce2554c35290d6`; development HEAD: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`.
- Current candidate live branch HEAD: `b2ece99c1f4bb6717eab0eea1aa926a0fc25d95a`. This supersedes earlier candidate SHAs in prior run sections. Candidate branch has no associated open/merged PR returned by GitHub's commit-to-PR endpoint. PR #320 is a documentation-only audit handoff whose base is the candidate branch, not a candidate-to-development integration PR.

### Actual ancestry comparison
- Candidate vs main: **329 ahead / 1 behind**, status diverged; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Candidate vs development: **329 ahead / 48 behind**, status diverged; same merge base.
- Candidate comparison file list: **202 changed paths**. Candidate's 289-entry recursive tree contains **41 SQL migrations** and no truncated response. All 41 migration filenames have 14-digit prefixes; **0 duplicate timestamp prefixes** in this exact tree.
- These counts establish breadth and ancestry, not semantic completeness or database correctness.

### Exact-head CI and tests
- Exact candidate SHA `b2ece99c1f4bb6717eab0eea1aa926a0fc25d95a`: push workflow runs **0**; pull_request workflow runs **0**. No current exact-head CI evidence.
- No local npm test/build/lint, SQL parser, disposable PostgreSQL 17 replay, rollback/replay, RLS/ACL catalog check, or tenant-isolation test was run in this automation.
- Historical successful workflow runs on other PR heads are not candidate CI evidence.

### Alternative branch comparisons (partial batch)
- Automated GitHub Compare API comparisons completed for **16 of 328 alternative branches** in this run. **312 alternatives remain un-compared**; this is not the requested full branch-by-branch completion.
- First eight sampled branches: admin integrations (623 ahead, 329 behind, 202+ file list, 25 migration paths); agency onboarding (135 ahead, 329 behind, 45 files, 3 migration paths); agreement registry (368 ahead, 329 behind, 212 files, 23 migration paths); AI billing current Worker (398 ahead, 329 behind, 151 files, 19 migration paths); AI billing owner-role (364 ahead, 329 behind, 120 files, 20 migration paths); AI consent UI (497 ahead, 329 behind, 167 files, 15 migration paths); AI credit adjustment UI (459 ahead, 329 behind, 155 files, 14 migration paths); AI credit backup export completeness (175 ahead, 329 behind, 54 files, 4 migration paths).
- Next eight sampled branches: backup payload preflight (212 ahead, 131 files, 12 migration paths); backup snapshot export (186 ahead, 56 files, 5 migration paths); AI DB reservations v2 (117 ahead, 107 files, 9 migration paths); v3 (126 ahead, 109 files, 9 migration paths); original reservations (103 ahead, 96 files, 6 migration paths); AI FIFO admin adjustments (409 ahead, 147 files, 14 migration paths); AI ledger fail-closed (235 ahead, 132 files, 12 migration paths); plus the eight first-page comparisons recorded in run log. All 16 sampled branches share merge base `b714c7a...`.
- Sampled exception families: critical review 8 (AI billing/owner-role, consent, credit adjustment, reservation/FIFO and ledger safety); useful review 6 (agency/agreement and backup export/preflight families); duplicate/superseded 0 proven by exact patch equivalence; conflict/blocked 2 dependency-overlap clusters; irrelevant/obsolete 0 certified. These are provisional sampled family labels, not unique-change totals and not mutually exclusive.

### Migration Audit & Fix coordination
- Exact candidate tree migration inventory: 41 SQL files, all timestamped, no duplicate filename prefixes. Source manifest remains pinned to an older Phase 0 source commit; re-pin and blob-compare the full manifest against current candidate before calling it reconciled.
- Candidate backup/restore migration remains a known source defect (unterminated creditsDelta regex and duplicated SQL tail); PR #315/#318 are competing same-file fixes. Do not merge both. PR #316 owner-bootstrap SECURITY DEFINER/search_path and strict boolean hardening; PR #317 Cashfree provider-order fail-closed guard; PR #320 audit handoff remains documentation-only. PostgreSQL 17 replay/rollback and catalog verification remain unperformed.
- PR census confirms #320 is open; no PR with candidate as head was returned. No baseline integration PR to development was created.

### Decision and safety
- Keep this candidate as the leading broad-coverage inspection baseline, not a CI-certified stable release baseline. Do not create the development integration PR until exact-head CI, development's 48-commit divergence reconciliation, backup migration repair, and disposable PostgreSQL evidence are complete.
- No branch/PR merge, ref update, force-push, deletion, deployment, Production/shared Supabase access/write, payment, secret, DNS, or configuration mutation occurred. Original refs and history remain intact.


### Run 11 continuation — eight further branch comparisons and final live ref
- Additional comparisons completed: 8 (branches: AI credit ledger month validation, owner-approved refunds, purchased/admin spend order, reservation backup quiescence, reservation lifecycle, reservation refresh, schema readiness gate, settlement invariants). Each is diverged from candidate with common merge base `b714c7a...`; file/migration/test path counts respectively: 149/14/57, 64/4/24, 65/5/23, 116/10/43, 52/3/18, 126/11/47, 63/4/23, 121/11/45.
- Cumulative automated branch comparisons this run: **24/328**; **304 alternatives remain**. Comparisons are ancestry/path inventories, not yet semantic proof of unique changes.
- Documentation updates moved candidate branch tip after the earlier snapshot. Final live branch tip must be read from the branch ref; this continuation's final audit-doc update is on the candidate branch. The application tree remains unchanged by documentation-only commits.


## Automation audit — 2026-12-16 23:25 IST (fresh GitHub API verification)

### Repository census
- Repository default branch: main. Repository ID: 1462361430.
- Branch REST pagination: 100 + 100 + 100 + 29 = 329 branches; terminal page exhausted.
- Pull-request REST pagination (state=all): 100 + 100 + 100 + 19 = 319 PRs.
- PR state totals: 287 open/unmerged, 12 closed/unmerged, 20 closed/merged.
- Important correction: PR #313 is MERGED (2026-12-11 11:20:35Z), merge commit e854cf5a5f0448aee8ad3c26fa71ecbabe345e99. Its earlier “closed unmerged / Draft” description is stale and incorrect. PR #313 head f3b03e304faf8a1d9485cf11dfaebd402b3e40b9; base was this canonical branch at cd1b014badfa050fdf91e8ed2acec613d41e069b. Its exact-head RecruitOS CI run 47979928144 and Quality checks run 47979928240 both completed successfully.

### Current baseline and comparisons
- Candidate branch: codex/recruitos-clean-consolidation-20261129.
- Exact current HEAD: 7f103f2863a04978d858dc2baee5acca5d4913d2 (commit message: docs: append run 11 AI credit comparison continuation).
- This HEAD changes only docs/RECRUITOS_BASELINE_EXCEPTION_LEDGER_20261216.md; its parent is f181763adf93ad2ae073101bdda4b4c3ebe05cc6. Do not treat documentation-only HEAD as a newly tested application build.
- main HEAD: c2c47cbd062e3427bb21c05bebce2554c35290d6.
- development HEAD: ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6.
- GitHub compare candidate against main: diverged, 333 ahead / 1 behind; 202 changed paths; common merge base b714c7a6840ca05a1760b106e3437d2c2667beba.
- Compare candidate against development: diverged, 333 ahead / 48 behind; 202 changed paths; same merge base.
- Candidate exact HEAD workflow runs: push=0, pull_request=0; combined statuses empty. No candidate build/test/lint success is claimed.
- Recommendation remains the coverage-leading inspection candidate only, not a certified buildable/release baseline.

### Current SQL inventory
- Fresh GitHub Contents API enumeration of supabase/migrations on candidate returned 41 files.
- All are files; lexical filename order is ascending; all 14-digit version prefixes are unique (41 unique).
- This verifies source inventory and naming only. Dependency closure, PostgreSQL syntax, RLS/effective grants, tenant isolation, idempotency/concurrency and rollback/replay are not certified.
- Exact candidate Backup/Restore migration blob: 2e6f692a29a40898e353e6806f6fb4fea2508118. The source has a demonstrably unterminated regex at line 166: or coalesce(v_entry ->> creditsDelta, '') !~ '^-?[0-9]+ (no closing quote/pattern terminator). This is a hard SQL syntax blocker. Corrected alternative blob previously inspected on PR #318: c456bdff95cd880f97f7af2ff04e99df6e2c1d46; PR #318 remains open/draft and is not merged.
- Candidate Owner Bootstrap migration blob: 2322d3aebd7a0afc38df9f39e63d0b80f6b0393a; its SECURITY DEFINER function declares search_path = public, pg_temp. This requires hardening/review before integration.
- The existing handoff records that the stable Preview Worker uses the same Supabase URL as Production. A different tenant UUID does not prove isolation. Keep Preview read-only; do not run tenant writes or migration tests there. No Production/shared Supabase/Development SQL was applied by this audit.

### PR correction and exception comparisons
- PR #315: open/draft, head d4209575fae356381735ca8705055ed15c067765.
- PR #316: open/draft, head 2e59266fdf3e9401da533189f8d564923d86ed2e.
- PR #317: open/draft, head 802131ffeef1b4e88aad2e7763c0416046bc2616.
- PR #318: open/draft, head 21096fdac3a962c78ba9ab4ce4e6be846a8fbc85.
- PR #320: open/draft, head 19d7b0e9121fb721bbbabff78cc30f4ae67122ac.
- PRs #315 and #318 both propose the same corrected Backup/Restore migration blob; do not integrate both.
- Exact branch comparisons against candidate: Backup fix 4 ahead/87 behind (3 changed paths, 1 SQL); Owner hardening 6 ahead/87 behind (2 paths, 1 SQL); Cashfree guard 3 ahead/87 behind (3 paths, 0 SQL); AI entitlement/FIFO 354 ahead/333 behind (118 paths, 19 SQL); Billing durable reads 412 ahead/333 behind (195 paths, 30 SQL). Treat these as exception families for selective review, not merge instructions.
- Three PRs #315-#318 have prior successful PR CI records, but these do not validate candidate SHA. PR #313 has successful exact-head CI as noted above.

### Actions and safety
- No integration PR created because the candidate is diverged from development, has no exact-HEAD CI, and contains a SQL syntax blocker plus SECURITY DEFINER search_path concern.
- No PostgreSQL disposable replay/rollback was run in this audit; no local database result is claimed.
- No merge, deployment, branch deletion, force-push, DNS/secret/payment change, or database write was performed.
- Preserve main, development, all 329 source branches, all PRs, worktrees and audit artifacts.
- Next gate: validate corrected Backup/Restore and Owner Bootstrap changes in disposable PostgreSQL 17; replay all 41 migrations in order, test rollback/replay, inspect catalog RLS/grants and tenant isolation, then run full CI at an exact application SHA. Only after all gates pass consider one reviewable integration PR targeting development.


## Automation audit supplement — cross-workstream ranking and final ref (2026-12-16)
- The All-Branch Consolidation exception ledger was fetched and reviewed. It reports 24/328 alternatives compared in its latest recorded sample; 304 remain. These are targeted ancestry/path comparisons, not full semantic reconciliation.
- That ledger identifies codex/admin-integrations-ui-20261128 @ 0bf5fd032aee55a3eaf4040517f8115931f2a1ba as a high-coverage sample (623 ahead/1 behind main; 266 changed files; 29 migration paths; 91 test/spec paths), but exact-head PR workflows 46110824364 and 46110824351 both failed. It is an open Draft stacked feature family, not a safer buildable baseline. Preserve it as a high-value exception for dependency-aware recovery.
- The current main SHA c2c47cbd062e3427bb21c05bebce2554c35290d6 has successful push workflows 48246463881 (RecruitOS CI) and 48246463918 (Quality checks). Main is the only currently verified exact-head build baseline in this comparison, but is less feature-complete than the integration candidate; do not silently equate 'green main' with the complete product baseline.
- After this handoff update, candidate branch HEAD is 408f2c8edfc42bd2ad7945a69e36142dcbc66545. The commit updates only docs/RECRUITOS_CONTINUOUS_HANDOFF.md. Fresh compare: 334 ahead / 1 behind main; 334 ahead / 48 behind development; 202 changed paths; common merge base b714c7a6840ca05a1760b106e3437d2c2667beba. New HEAD push workflow runs=0.
- Therefore there is no branch that currently satisfies both the broadest inspected feature coverage and exact-head green CI plus migration safety. Keep the clean-consolidation branch as provisional coverage baseline; main is the verified build baseline; do not create a Development integration PR until candidate exact-SHA CI and all disposable database gates pass.


## Scheduled baseline consolidation — 2026-12-16 23:26 IST

### Fresh inventory and candidate
- Direct REST pagination refreshed: **329 branches** (100 + 100 + 100 + 29) and **319 pull requests** (100 + 100 + 100 + 19). PR states: 287 open, 32 closed; 20 merged and 12 closed-unmerged.
- Candidate: `codex/recruitos-clean-consolidation-20261129`. Exact branch/PR head at final verification: `b0257d2183909a2d6ab809418d8c4b0e500ac07e`.
- Compare against `main`: 335 ahead / 1 behind; against `development`: 335 ahead / 48 behind. Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`. Both comparisons report 202 changed paths.
- Candidate tree: 289 entries, 41 SQL migration files; all 41 have 14-digit timestamp prefixes and there are zero duplicate timestamp groups in this exact tree. 95 test/spec-related paths were counted in the prior tree audit. Filename uniqueness is not SQL replay/dependency proof.
- Candidate exact HEAD `b0257d2...`: push workflow runs 0; pull_request workflow runs 0; combined statuses 0. No fresh full test, build, lint, PostgreSQL 17 replay, rollback, RLS/ACL or tenant-isolation execution is claimed.

### Reviewable baseline PR
- Created Draft PR #321 targeting `development`: https://github.com/recruitosapp-collab/RecruitOS/pull/321
- PR head SHA: `b0257d2183909a2d6ab809418d8c4b0e500ac07e`; base SHA: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; 335 commits, 202 changed files; GitHub reports `mergeable=false` at verification.
- Draft PR is review/CI vehicle only. Do not merge until exact-head CI, development divergence/conflicts, backup SQL correction, all 41 migration replay/rollback and security catalog gates pass.

### New automated branch comparisons
- 40 additional alternatives compared against the pinned candidate in this run; prior recorded sample 24/328, cumulative sample **64/328**, leaving **264 alternatives** for comparison and semantic accounting.
- This batch includes candidate-consent/CV-retention/document/registry/submission branches; collection/interview/offer/placement/payment/recruiter/vendor ledger families; and data-migration owner guard, ambiguous commit recovery, atomic attachments and attachment-preview authorization.
- Large accounting/relational stacks commonly share merge base `49da3a27bcbf6578707fc375585223d3f5024480`; the primary candidate family uses `b714c7a6840ca05a1760b106e3437d2c2667beba`; reporting regressions has separate base `cd1b014badfa050fdf91e8ed2acec613d41e069b`. Do not compare raw ahead counts across these bases as a completeness score.
- Notable data-migration branches: ambiguous-commit recovery 280 paths / 31 migration paths / 97 test paths; attachment preview authorization 280 / 31 / 97; atomic attachments 106 / 13 / 37; active-owner membership guard 100 / 11 / 34. These are high-priority semantic exceptions; no changes recovered yet.
- Vendor payout/credit-note/payment allocation, issued invoice, requirement registry and recruiter incentive branches form related accounting dependency families; do not treat them as independent merge candidates.

### Exception classification for this run
- Critical review: data-migration ambiguous commit recovery, atomic attachment/authorization and owner-membership guards; registry search-path hardening; payment allocation/vendor payout/issued-invoice/credit-note integrity; candidate-consent and retention guards.
- Useful review: interview consent/scheduling/lifecycle, offer-document lifecycle/completion, placement/replacement guarantees, recruiter incentives, client CRM, collection receipt/follow-up audit and vendor document lock.
- Duplicate/superseded: no new exact patch-equivalence pair certified in this 40-branch sample. Related feature families remain overlap candidates, not proven duplicates.
- Conflict/blocked: separate merge-base clusters (b714c7a, 49da3a2, cd1b014), extensive shared migration stacks, 48 commits of development divergence, candidate exact-head CI absent, PR #321 mergeable=false.
- Irrelevant/obsolete: none certified.
- These are sample-level triage categories, not final repository-wide exception totals. Preserve all 329 branch refs and all PRs.

### Migration Audit & Fix coordination
- The exact candidate tree contains 41 SQL migration files with zero duplicate timestamp prefixes; this supersedes the prior suspected duplicate-prefix report for this tree. Full semantic ordering, applied-ledger reconciliation and dependency closure remain pending.
- Backup migration `20261130150000_recruitos_backup_restore_atomic.sql` still has the unterminated `creditsDelta` regex and duplicated SQL tail. PRs #315 and #318 compete on the same path; choose one only after isolated PostgreSQL 17 replay/rollback and ACL/RLS review.
- Owner-bootstrap SECURITY DEFINER/search-path and strict JSON boolean hardening (#316) and Cashfree provider-order fail-closed guard (#317) remain separate critical review changes.
- No migration rename/reorder, database write, Preview/Production/shared Supabase access, deployment, payment, DNS or secret mutation performed.

### Safety and remaining work
- No merge, force-push, direct push to `main`/`development`, branch deletion, backup/worktree/PR mutation or source-code recovery performed.
- Continue comparisons for the remaining 264 branches. Classify only after patch/content equivalence and migration dependency review; do not claim consolidation complete.


### Final ref pin after this run's documentation commits
- The application-source snapshot used for the 40-branch comparison batch was `b0257d2183909a2d6ab809418d8c4b0e500ac07e`. The subsequent handoff and exception-ledger commits are documentation-only.
- The baseline branch and Draft PR #321 now point to the latest documentation-updated HEAD; see the final GitHub branch ref and PR head SHA. The application tree and 202-path comparison are unchanged by these documentation-only commits.


## Automation run 11 — fresh GitHub verification (2026-12-17 00:31 IST)

### Inventory
- Branch search pagination refreshed: 100 + 100 + 100 + 29 = **329 branches**; terminal page returned 0 and cursor exhausted.
- PR inventory limitation: `search_prs` returned 100 open results (connector search cap); closed search returned 0 in this query. The last complete REST census remains **319 PRs (287 open, 20 merged, 12 closed-unmerged)**, but a complete fresh PR pagination was not available through the current connector action. Do not label the PR census freshly reverified.

### Candidate and ancestry
- Candidate: `codex/recruitos-clean-consolidation-20261129`.
- Draft baseline PR #321 confirms exact head SHA **425a3397f3cef276059bf02ea40228c238d66e42**, base `development` at `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; PR remains open/Draft, mergeable=false, 339 commits and 202 changed files.
- Exact PR-head compare: against main **339 ahead / 1 behind**; against development **339 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths in each comparison.
- Candidate inventory evidence retained: recursive tree 289 entries, 41 timestamped SQL migrations, 95 test/spec-related paths. Filename inventory is not SQL replay or feature-completeness proof.
- PR #321 body contains older comparison numbers (337 ahead) and older application snapshot details; current exact-head compare (339) supersedes those stale numbers. Keep PR Draft; do not merge.

### Exact-head CI/test evidence
- SHA `425a3397f3cef276059bf02ea40228c238d66e42`: push workflow runs **0**, pull_request workflow runs **0**, combined status entries **0**.
- No fresh test/build/lint execution or PostgreSQL 17 replay/rollback/catalog test was run. Do not claim a pass.
- PR #321 remains Draft/open and mergeable=false. No integration merge performed.

### Ten additional automated branch comparisons
All compare each branch HEAD against exact candidate PR head `425a3397f3cef276059bf02ea40228c238d66e42`.
| Branch | Ahead / behind | Merge base | Changed paths | Migration paths | Test paths |
|---|---:|---|---:|---:|---:|
| billing invoice/refund registry data migration | 401 / 339 | b714c7a | 190 | 29 | 62 |
| Cashfree payment verification fail-closed | 9 / 339 | b714c7a | 6 | 0 | 2 |
| Cloudflare-only backend migration | 1 / 339 | b714c7a | 1 | 0 | 0 |
| Core ATS/CRM consolidation | 147 / 339 | b714c7a | 131 | 14 | 44 |
| Client inactive-status edit | 4 / 144 | cd1b014 | 3 | 0 | 1 |
| Collections issued-invoice guard | 6 / 144 | cd1b014 | 5 | 0 | 2 |
| Concurrent tenant-store session isolation v2 | 4 / 339 | b714c7a | 4 | 0 | 2 |
| Candidate registry pipeline reconciliation | 206 / 339 | b714c7a | 158 | 18 | 56 |
| Billing PostgreSQL verification bootstrap | 1 / 339 | b714c7a | 1 | 0 | 0 |
| Atomic vendor-partner session revocation | 839 / 529 | 49da3a2 | 111 | 25 | 21 |

- Cumulative recorded comparisons: **74/328**; **254 alternatives remain**. This is path/ancestry evidence, not complete semantic uniqueness accounting. Ahead/behind counts from different merge bases must not be compared as a feature ranking.

### Exception triage for this batch (sample only)
- **Critical:** billing invoice/refund registry migration stack; Cashfree payment verification guard; tenant-store session isolation; candidate registry pipeline and atomic vendor-partner revocation security. Core ATS/CRM and vendor/session branches need dependency-aware review.
- **Useful:** client inactive-status edit; collections issued-invoice guard; Cloudflare-only backend migration and billing verification bootstrap (small deltas; inspect exact patches before recovery).
- **Duplicate/superseded:** none proven by exact patch equivalence in this batch.
- **Conflict/blocked:** three merge-base clusters (b714c7a, cd1b014, 49da3a2); billing/registry/vendor migration overlap; PR #321's 48-commit development divergence and no exact-head CI.
- **Irrelevant/obsolete:** none certified.
- These are sampled change families, not final repository-wide exception totals.

### Migration Audit & Fix coordination
- Existing candidate inventory remains 41 timestamped SQL files; this does not prove applied-ledger reconciliation, dependency order, parseability, RLS/grants or rollback.
- Backup/Restore SQL defect remains open; PRs #315/#318 compete on the same migration and only one may be selected after disposable PostgreSQL 17 replay/rollback.
- Owner-bootstrap hardening (#316) and Cashfree order-reference guard (#317) remain separate critical review items. No database execution or shared/Production/Preview Supabase write was performed.

### Safety and next gates
- No merge, direct push to main/development, force-push, branch deletion, deployment, DB write, secrets/DNS/payment change or original PR/branch mutation.
- Keep PR #321 Draft. Next: reconcile candidate against development's 48 commits; choose and replay one backup correction on disposable PostgreSQL 17; validate owner-bootstrap/Cashfree security; run exact-head CI; continue comparing remaining 254 alternatives.


## Automation run 11 — fresh repository, PR and migration verification (2026-12-17 00:33 IST)

### Fresh GitHub inventory
- Branches fetched through REST pagination: pages 1–3 returned 100 each, page 4 returned 29; total **329**. No branch refs were modified.
- Pull requests fetched through REST pagination: pages 1–3 returned 100 each, page 4 returned 20; total **320** (not 319). States: **288 open**, **20 merged**, **12 closed without merge**. This corrects the previous 319/287 census.
- Current refs: main `c2c47cbd062e3427bb21c05bebce2554c35290d6`; development `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; candidate `codex/recruitos-clean-consolidation-20261129` at **`a9663995e4e3fc2ae96dd1046d122efcf44e99bc`**.

### Candidate comparison and existing integration PR
- Candidate vs main: **341 ahead / 1 behind**, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`, 202 changed paths.
- Candidate vs development: **341 ahead / 48 behind**, same merge base, 202 changed paths. Both comparisons are diverged; raw ahead count is not a safety score.
- Existing Draft PR **#321** already targets `development`, head is candidate SHA `a9663995e4e3fc2ae96dd1046d122efcf44e99bc`, base SHA `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; 341 commits, 202 changed files; state open, draft=true, mergeable=false, mergeable_state=dirty. Do not create a duplicate PR. Keep #321 Draft; it is a review vehicle, not merge approval.
- Candidate exact-SHA Actions: push runs 0; pull_request runs 0; combined statuses 0. No exact-SHA CI/build/test pass is established.
- Main exact SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6` has successful push workflows: RecruitOS CI #48246463881 and Quality checks #48246463918. Main is the currently evidenced green build baseline, not the broadest integration baseline.

### Migration directory and source findings
- Fresh Contents API enumeration at candidate HEAD returned **41 SQL files** under `supabase/migrations/`. All prefixes are 14 digits, lexically ascending and unique (0 duplicate prefixes). The current manifest file contains the same 41 filenames/blob IDs, but its metadata is pinned to the older Phase 0 source commit `2c1660cfe0726cba198129cee6e5a4ffc46f3ed6`; re-pin it to the current candidate tree in a separately reviewed manifest update after recursive tree verification.
- Candidate Backup/Restore migration blob `2e6f692a29a40898e353e6806f6fb4fea2508118` has a confirmed unterminated regex SQL string at the `creditsDelta` validation expression (line 166: `!~ '^-?[0-9]+` without closing quote). Migration is not parseable as written. The earlier corrected alternative blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46` remains an exception candidate only; no PostgreSQL execution performed.
- Owner Bootstrap migration blob `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a` defines SECURITY DEFINER with `search_path = public, pg_temp`; review/harden before integration.
- The current 41-file directory has no duplicate timestamp prefixes. This does not certify dependency closure, SQL parseability beyond the identified defect, RLS/FORCE RLS, effective grants, tenant isolation, idempotency, SECURITY DEFINER safety, rollback or replay.

### Branch/PR exceptions and coordination
- All-Branch Consolidation's latest recorded ledger reports 74/328 alternatives compared, leaving 254 for semantic comparison. Treat its entries as sampled path/ancestry triage, not full unique-change certification. Preserve AI credit/FIFO/entitlement, billing/invoice/refund, data-migration/attachment, ATS/CRM, candidate consent/retention, owner-bootstrap, Cashfree, backup/restore, vendor/accounting and interview/offer/placement feature families for selective review.
- High-coverage alternative `codex/admin-integrations-ui-20261128` at `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` was previously reported with 266 changed files, 29 migration paths and 91 test/spec paths, but its two exact-head workflows (#46110824364 and #46110824351) failed. It is not a safer buildable baseline on current evidence.
- No exact patch-equivalence classification was newly certified in this run; do not mark unreviewed branches obsolete or delete them.

### Tests actually run and blockers
- Ran GitHub REST pagination for branches, PRs, refs, Contents API migration enumeration, candidate-vs-main/development commit comparisons, exact-SHA Actions run lookups and combined status lookup; fetched candidate Backup/Restore and Owner Bootstrap SQL source lines.
- Did not run local npm tests/build/lint, PostgreSQL parser, disposable PostgreSQL 17 replay, rollback/replay, RLS/ACL catalog checks or tenant-isolation tests. No result is claimed for these.
- Stable Preview is not authorized for database testing: the handoff records its Supabase URL as Production, even though its tenant UUID differs. Do not use it as a disposable/isolated database.
- Blockers: backup SQL syntax defect; Owner Bootstrap search_path concern; candidate exact-SHA CI absent; 48 commits of development divergence; #321 mergeable=false; disposable PostgreSQL and full semantic branch reconciliation outstanding.

### Safety
- No PR created/merged/closed; existing #321 preserved. No direct push to main/development, force-push, branch deletion, deployment, DNS/secret/payment change, or database write. Production, shared Supabase and Development were not modified. Preserve all branches, PRs, worktrees and audit artifacts.


### Run 11 addendum — recursive migration tree reconciliation
- Fetched the candidate recursive Git tree at application SHA `a9663995e4e3fc2ae96dd1046d122efcf44e99bc`; GitHub returned `truncated=false`, 289 tree entries.
- Compared all SQL blobs under `supabase/migrations/` against all 41 rows in `docs/RECRUITOS_MIGRATION_SOURCE_MANIFEST.md`: **41/41 exact filename and blob-SHA matches**, zero missing, zero mismatched and zero unmanifested SQL files. The manifest metadata still names the historical Phase 0 source commit; this exact blob match now establishes the same source content at the current candidate tree. Keep the manifest's historical provenance explicit rather than rewriting its original capture metadata.
- Confirmed 14-digit prefixes are unique and filenames are ascending. This is stronger source-inventory evidence only; it does not validate SQL dependencies or execution.


### Run 12 — fresh GitHub verification (2026-12-17)
- Re-queried candidate branch, main/development comparisons, PR search, exact-head Actions and source files.
- Branch search for `codex` returned 326 matching branches across five pages (100 initial + 4 continuation pages; terminal cursor null). This is a prefix-scoped branch search, not a complete all-branch census; main/development exact-name searches returned overlapping matches. Do not repeat the earlier 329 total as a newly completed census from this run.
- PR search returned 100 open results (tool result cap) and 32 closed results. Open count is therefore incomplete in this run. The top result confirms existing PR #321 remains open and Draft; do not create a duplicate integration PR.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`. Live compare API now reports 343 ahead / 1 behind `main`, and 343 ahead / 48 behind `development`; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths in compare response. The candidate is divergent from both targets.
- Existing PR #321 body pins application snapshot `b0257d2183909a2d6ab809418d8c4b0e500ac07e` and head `425a3397f3cef276059bf02ea40228c238d66e42`; fetched commit `425a3397...` changes only `docs/RECRUITOS_BASELINE_EXCEPTION_LEDGER_20261216.md`. Its push workflow runs: 0; pull_request workflow runs: 0; combined statuses: 0. Main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6` still has successful push workflows #48246463881 and #48246463918. Candidate remains a coverage-leading review candidate, not a build-certified integration baseline.
- PR #321 is the existing review vehicle targeting development, Draft, mergeable=false/dirty per its latest recorded body. No new PR created. Its body still reflects older 337-ahead figures; the fresh compare API result above is authoritative for this run.
- PR #315 and #318 corrected migration source files were both freshly fetched from their review branches and have identical blob SHA `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`. The earlier PR #315 description references another blob `2b3f1588...`; the fetched live file is the same c456... content as #318. Therefore choose/review one implementation only; do not merge both. PR #315's exact recorded CI runs #49217753097 and #49217753059 were described as successful in its PR body, but this run did not re-fetch those run details.
- Candidate backup migration blob remains `2e6f692a29a40898e353e6806f6fb4fea2508118` and contains the unterminated `creditsDelta` regex at the inspected source line. Owner bootstrap migration remains blob `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a`; the SECURITY DEFINER search_path concern remains `public, pg_temp`.
- The latest handoff source currently has blob `1edc87c21456becd5d4abc1548cf3545eda95147`. Migration manifest was fetched (blob `a690e31741180fbd41d2a9f57dda8461f715910f`); the previous Run 11 recursive-tree evidence recorded 41/41 exact filename/blob matches with tree `truncated=false`, but this run did not re-enumerate the recursive tree. Preserve that as prior evidence, not a newly rerun test.
- Owner-bootstrap SQL source was fetched again; no PostgreSQL execution was performed. No local npm test/build/lint, PostgreSQL parser, PostgreSQL 17 replay, rollback/replay, RLS/ACL catalog checks, tenant-isolation tests, or full dependency closure ran in this turn.
- Branch exception strategy remains baseline-first. Keep backup/restore (#315/#318), owner bootstrap (#316), Cashfree (#317), AI credit/FIFO/entitlements, billing/invoice/refund, data-migration/attachment, ATS/CRM, candidate consent/retention, agency onboarding, agreement, vendor/accounting, interview/offer/placement families as review exceptions. Semantic unique-change certification is incomplete; no branches are declared obsolete.
- Preview database remains prohibited for testing because prior handoff records its Supabase URL as Production. Only a genuinely disposable local PostgreSQL instance is acceptable.
- Blockers: exact candidate CI absent; backup SQL syntax defect; owner-bootstrap search_path hardening; 48-commit development divergence; PR #321 dirty/non-mergeable; no disposable PostgreSQL 17 replay/rollback/catalog proof; incomplete semantic comparison of remaining branches.
- Safety: no PR/branch mutation, merge, force-push, deployment, database write, DNS/secret/payment change. Production, shared Supabase, Preview and Development remain untouched.


## Scheduled baseline audit continuation — 2026-12-17 01:26 IST

- Fresh branch enumeration: 329 branches (100 + 100 + 100 + 29; terminal page verified in this run's enumeration). PR search remains capped at 100 open results; closed search returned 32. The last complete REST census remains 319 total (287 open, 20 merged, 12 closed-unmerged); a new complete PR pagination was not available in this run.
- Baseline PR #321 remains open and Draft according to the latest repository search result. Its pinned head in the PR body is `425a3397f3cef276059bf02ea40228c238d66e42`, base `development`; do not merge while gates remain open. [PR #321](https://github.com/recruitosapp-collab/RecruitOS/pull/321).
- Candidate-to-development compare freshly returned 344 ahead / 48 behind, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`, 202 changed paths. Prior candidate-to-main compare is 341 ahead / 1 behind from the latest recorded complete comparison; recheck both refs together before any integration decision.
- Exact pinned PR-head CI lookup for `425a3397f3cef276059bf02ea40228c238d66e42`: push runs 0; pull_request runs 0; combined status entries 0. No new test/build/lint or PostgreSQL replay was executed. Historical CI is not current-head evidence.
- The branch search interface returned branch names only; the attempt to automate a further comparison batch hit the tool-call budget before any additional compare result was safely recorded. Do not increment the semantic comparison count. Previously verified progress remains 74/328 alternatives; 254 remain.
- Migration gates unchanged: backup migration #315/#318 competing same-file fixes; owner-bootstrap hardening #316; Cashfree order-reference guard #317; all 41 migrations still need disposable PostgreSQL 17 ordered replay/rollback and RLS/ACL/SECURITY DEFINER verification.
- No code recovered, no PR merged, no ref updated, no branch deleted, no force-push, no database access/write, no deployment, no payment/DNS/secret configuration changed.


## Automation run 11 — fresh repository audit (2026-12-17 02:24 IST)

### Inventory and baseline pin
- Fresh branch enumeration completed through the terminal empty cursor page: 329 branches total (100 + 100 + 100 + 29; final continuation returned 0 and cursor null).
- Fresh PR listing returned 320 records: 288 open, 32 closed, of which 20 merged and 12 closed-unmerged. This supersedes the prior 319-record census.
- Existing baseline PR #321 remains Open/Draft, targets `development`, reports mergeable=false, and its actual live head SHA is `818470bdd4cb9c9863ae09b5c7f22f5f4bf73e45`. The PR body had stale pinned SHA/counts; corrected body now records the actual head and fresh comparison evidence. No duplicate PR created.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129` @ `818470bdd4cb9c9863ae09b5c7f22f5f4bf73e45`. Commit title: documentation-only exception-ledger continuation; its only changed path is `docs/RECRUITOS_BASELINE_EXCEPTION_LEDGER_20261216.md`. Application snapshot remains `b0257d2183909a2d6ab809418d8c4b0e500ac07e`.
- Fresh compare at exact PR head: main 346 ahead / 1 behind; development 346 ahead / 48 behind; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths in each comparison. Candidate remains divergent from both targets; 48 development commits need reconciliation.

### Exact-head CI and test evidence
- At `818470bdd4cb9c9863ae09b5c7f22f5f4bf73e45`: push workflow runs 0; pull_request workflow runs 0; combined status entries 0.
- Fresh full tests, build/lint, PostgreSQL 17 replay, rollback/replay, RLS/ACL/FORCE RLS/SECURITY DEFINER catalog checks: not run in this automation execution. Do not claim success.
- Candidate source inventory previously recorded: 41 SQL migration files and 95 test/spec-related paths; this run did not re-run recursive tree migration enumeration. Treat those as previous evidence, not a new test result.

### New automated branch comparison batch
Compared 12 additional alternatives against the exact candidate head `818470...`; all comparisons returned successfully. All except the relational registry branch use merge base `b714c7a...`; `codex/core-candidate-registry-relational` uses `49da3a27bcbf6578707fc375585223d3f5024480`.

| Branch | Ahead | Changed paths | Triage |
|---|---:|---:|---|
| core-candidate-consent-ledger-atomic | 86 | 21 | Critical review: consent/retention/security |
| core-candidate-cv-retention-api-guard | 43 | 16 | Useful/critical privacy guard review |
| core-candidate-document-ledger | 225 | 47 | Critical candidate-document persistence review |
| core-candidate-profile-relational-ledger | 141 | 37 | Useful/registry dependency review |
| core-candidate-registry-owner-filters | 183 | 43 | Critical authorization/query review |
| core-candidate-registry-paginated-read | 175 | 43 | Useful/registry API review |
| core-candidate-registry-relational | 1355 | 180 | Conflict/blocked: separate ancestry cluster; inspect as independent stack |
| core-candidate-retention-owner-guard | 147 | 37 | Critical privacy/owner guard review |
| core-candidate-submission-pipeline-atomic | 117 | 28 | Critical pipeline consistency review |
| core-client-crm-relational-ledger | 1161 | 148 | Critical CRM/data model dependency review |
| core-collection-followup-event-log | 965 | 118 | Useful/financial audit trail review |
| core-collection-receipt-audit-lifecycle | 941 | 113 | Critical financial receipt/audit review |

- Cumulative automated comparisons recorded: 86/328 alternatives; 242 remain. This is ancestry/path evidence, not proof that each changed path is a unique unrepresented feature. Semantic patch equivalence and final unique-change accounting remain incomplete.
- No branch classified irrelevant/obsolete and no branch certified safe to delete. No changes recovered in this batch.

### Exception categories and blockers
- Critical review families: backup restore (#315/#318 competing same-file correction), owner-bootstrap security (#316), Cashfree provider-order guard (#317), candidate consent/document/registry/retention, submission pipeline, CRM, collection receipt integrity, billing/AI-credit/FIFO/reservations, data-migration and tenant/session security.
- Useful review: CV retention API guard, profile/paginated registry, collection follow-up audit, ATS/CRM and other previously logged agency/agreement/interview/offer/placement/vendor workflows.
- Duplicate/superseded: #315/#318 are competing edits to one backup migration; exact live file equivalence must be checked before selecting one. No additional exact patch-equivalence pair certified in this batch.
- Conflict/blocked: 48 development commits divergent; candidate/main and candidate/development both diverged from common base; relational registry has separate merge base `49da3a2...`; overlapping schema/migration dependencies; exact-head CI absent.
- Irrelevant/obsolete: 0 certified.

### Safety
- PR #321 body was updated only to correct stale baseline SHA, ancestry counts, inventory and outstanding gates; it remains Draft and unmerged.
- No direct push to main/development, no merge, no force-push, no branch deletion, no Production/shared Supabase or Preview database access/write, no deployment, no payment/DNS/secret changes.
- Preserve all original branches, PRs, backups and history. Continue with disposable local PostgreSQL only for migration validation.


### Run 11 final SHA reconciliation
- The 12 branch comparisons and ancestry counts in this run are anchored to application-equivalent source snapshot `b0257d2183909a2d6ab809418d8c4b0e500ac07e`; the verified comparison head immediately before this run's documentation commits was `818470bdd4cb9c9863ae09b5c7f22f5f4bf73e45`.
- This run's handoff and exception-ledger documentation commits advanced the same candidate branch to `e9f3c0b34eac9f6b05d274b809cb8e78427d6425`; commit diff is documentation-only. Exact-head Actions and combined-status lookups at `e9f3c0b...` returned 0 push runs, 0 pull_request runs, and 0 statuses.
- Branch enumeration terminal page confirmed 329 total. PR listing confirmed 320 total: 288 open, 20 merged, 12 closed-unmerged. PR #321 remains open/Draft and targets development. Its body is being aligned with the final post-documentation candidate head; no merge.


## Scheduled baseline audit — 2026-12-17 02:32 IST

### Fresh inventory
- Branch enumeration completed with cursor pagination: page counts 100 + 100 + 100 + 29 + terminal empty page; total 329 branches. First page and continuation pages were fetched from the repository's branch search; final cursor returned 0 branches and null.
- Pull request search: 100 open results returned (search interface cap; not a complete open census in this execution). Closed query returned 32 closed PRs. The existing PR #321 body records the latest complete census as 320 total: 288 open, 20 merged, 12 closed-unmerged; use that as the last complete census, not as a new full pagination result.
- Existing PR #321 is Open/Draft, targets development, and its latest recorded head is 14a3598dffdcb8803a4dedd3698d28aa1fc9de0e. No new integration PR was created.

### Candidate comparison
- Candidate branch: codex/recruitos-clean-consolidation-20261129.
- Exact comparison head from PR #321's current body: 14a3598dffdcb8803a4dedd3698d28aa1fc9de0e. Candidate application snapshot pinned by the prior handoff remains b0257d2183909a2d6ab809418d8c4b0e500ac07e; intervening audit commits are documentation-only per the recorded commit review.
- Fresh compare API by branch name returned 349 ahead / 1 behind main and 349 ahead / 48 behind development; both diverged, common merge base b714c7a6840ca05a1760b106e3437d2c2667beba, 202 changed paths. These branch-name comparisons include the current documentation tail and are not a new application-only comparison.
- Candidate exact PR head 14a3598d...: push workflow runs 0; pull_request workflow runs 0. No full candidate tests/build/lint or combined status evidence was produced. Candidate remains a coverage-leading review candidate, not a build-certified baseline. Main's prior successful runs #48246463881 and #48246463918 remain historical reference only.

### Migration evidence and correction
- Re-fetched the migration verification document: blob c3172031b2977e26dadb99b0c08ee438e9da8089. It records a pinned 2026-12-06 recursive tree verification: 41 manifest entries, 41 SQL entries, 41 exact path/blob matches, no extras/mismatches, tree truncated=false. This is historical pinned-tree evidence; recursive enumeration was not repeated in this execution.
- Re-fetched candidate migration supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql: blob 2e6f692a29a40898e353e6806f6fb4fea2508118. Lines 166-167 contain an unterminated regex string: coalesce(v_entry ->> 'creditsDelta', '') !~ '^-?[0-9]+ followed by the next OR clause, so SQL parsing is blocked.
- Re-fetched both correction branches: codex/backup-restore-migration-fix-20261213 and codex/backup-restore-fix-current-integration-20261215 both contain blob c456bdff95cd880f97f7af2ff04e99df6e2c1d46 at that path. The PR #315 body still cites 2b3f1588a9d1abd4596018736aa0f07f6c0a10a9, which does not match the live fetched file. Treat live Git blob SHA as authoritative; #315/#318 are competing/same-file review paths and only one correction should be selected after PostgreSQL validation.
- Re-fetched owner-bootstrap migration supabase/migrations/20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql: blob 2322d3aebd7a0afc38df9f39e63d0b80f6b0393a; contains one SECURITY DEFINER and SET search_path = public, pg_temp. PR #316 proposes a forward hardening migration but replay/catalog validation remains outstanding.
- No SQL parser, PostgreSQL 17 replay, rollback/replay, dependency closure, RLS/grant/FORCE RLS catalog audit, tenant-isolation runtime test, or idempotency/concurrency test was run in this execution. Do not infer these from the manifest match.

### Exceptions and blockers
- Preserve #315/#318 as one backup-migration correction family; live corrected blob matches c456bdff... on both fetched branches despite stale #315 body SHA.
- Preserve #316 owner-bootstrap hardening and #317 Cashfree provider-order guard as separate review exceptions.
- Continue AI credit reservations/FIFO/entitlements, billing/invoice/refund, data migration/attachment recovery, candidate consent/document/registry/retention, submission pipeline, CRM, collections/receipt integrity, agency/agreement, interview/offer/placement and vendor/accounting families as exception candidates.
- Semantic unique-change classification of alternatives remains incomplete; no branches declared obsolete.
- Blockers: candidate exact-head CI absent; backup migration syntax defect; owner-bootstrap search_path hardening; 48 development-only commits; PR #321 remains Draft/non-mergeable; disposable PostgreSQL 17 replay/rollback and catalog evidence absent; open PR search capped at 100 results in this execution.

### Safety
- No PR created, merged, or closed; no branch ref changed/deleted; no force-push; no database access/write; no deployment; no DNS, secrets, or payment settings changed. Production, shared Supabase, Preview and Development remain untouched.


## Automation run 11 — 2026-12-17 03:24 IST

### Fresh inventory
- Branches: 329; search cursor pages 100 + 100 + 100 + 29, then terminal cursor page empty.
- Pull requests: 320 total from REST pagination: 288 open (100 + 100 + 88), 32 closed (includes 20 merged and 12 closed unmerged). This supersedes the prior 319 count.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`.
- PR #321 remains Open/Draft, base `development`, 350 commits, 202 changed files, mergeable=false. PR body currently records head `0b56d3debc33258b73fb0948f10be3c079b5d19c`; do not assume that is the branch tip until the post-update PR fetch confirms it.

### Ancestry and source coverage
- Comparison against main: 350 ahead / 1 behind; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Comparison against development: 350 ahead / 48 behind; same common base; 202 changed paths.
- Previously inventoried source: 289 tree entries, 41 SQL migrations, 95 test/spec paths. No new full migration replay was performed.
- Exact candidate workflow evidence for `0b56d3debc33258b73fb0948f10be3c079b5d19c`: push runs 0, pull_request runs 0, combined statuses 0. No fresh full tests, build/lint, PostgreSQL 17 replay or rollback in this run.

### New branch comparisons (12)
All compared against candidate branch; all had common base `b714c7a...` except API rate-limit recovery (base `0cd97f2836372dc1ab495c0718feb73c46d7b749`) and vendor-partner session revocation (base `49da3a27bcbf6578707fc375585223d3f5024480`).
- ai-interview-evidence-summaries: ahead 144, 42 files, 2 migration paths, 13 test paths.
- ai-resume-candidate-import-review: 41, 15, 0, 5.
- ai-resume-pdf-docx-extraction: 17, 8, 0, 2.
- ai-resume-profile-evidence-validation: 31, 11, 0, 3.
- ai-worker-legacy-fallback-guard: 346, 210, 22, 73.
- api-rate-limit-recovery: 7, 7, 0, 2; distinct base.
- atomic-backup-ai-ledger-import: 161, 51, 3, 16.
- atomic-cv-retention-audit: 33, 13, 1, 3.
- atomic-settings-store-audit: 528, 241, 25, 84.
- atomic-team-store-audit: 468, 233, 24, 81.
- atomic-vendor-partner-session-revocation: 839, 111, 25, 23; distinct base.
- atomic-workspace-store-audit: 535, 246, 26, 85.
- Recorded comparison progress: 98/328 alternatives (29.9%); 230 remain. This is path/ancestry comparison, not proof of unique semantic changes.

### Exception categories (provisional, inspected branches only)
- Critical review: owner/session isolation, atomic settings/team/workspace persistence, AI billing/ledger and backup integrity, interview evidence.
- Useful review: resume extraction/import/profile evidence and CV retention.
- Duplicate/superseded: no new exact patch-equivalence established in this batch.
- Conflict/blocked: distinct ancestry for API rate-limit and vendor session revocation; large overlapping atomic-store migration stacks; development remains 48 commits divergent.
- Irrelevant/obsolete: none newly certified.

### Migration Audit & Fix coordination
- Candidate backup migration remains flagged for malformed creditsDelta regex and duplicated SQL tail; competing correction PRs #315/#318 must not both be applied.
- Owner-bootstrap SECURITY DEFINER search_path/strict boolean hardening remains separate (#316).
- Cashfree stored provider-order fail-closed validation remains separate (#317).
- PR #318 body states its fix is source-level only; PostgreSQL 17 replay, rollback, catalog ACL/RLS and tenant-owner revocation tests remain pending.
- No Production/shared Supabase or Preview database access/write, migration application, deployment, secret/DNS/payment changes.

### Safety and remaining gates
- No merge, direct push to main/development, force-push, branch deletion, or application recovery performed.
- Next: verify current branch head/PR head after documentation commit; pin PR #321 exact head; exact-head CI; choose one backup fix after disposable PostgreSQL 17 replay; validate #316/#317; compare remaining 230 branches and perform semantic patch accounting; reconcile 48 development-only commits.


## Run 11 final reconciliation — 2026-12-17 03:24 IST
- REST pull inventory: 320 total (288 open, 32 closed; 20 of closed are merged, 12 closed unmerged). Open pages returned 100 + 100 + 88; closed page returned 32. Branch inventory remains 329.
- Latest candidate/PR head before this final handoff-only commit: `04bf2174def0e0782bed4f6fdbea0cc539405d93`. PR #321 is Draft/Open, base development, mergeable=false, 352 commits, 202 changed files.
- Recomputed latest branch comparison after both audit-file updates: main 352 ahead / 1 behind; development 352 ahead / 48 behind; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Exact pre-handoff head `04bf2174...`: push workflows 0; pull_request workflows 0; combined statuses 0.
- New comparison batch: 12 branches; cumulative recorded 98/328, 230 remaining. New batch and per-branch path/migration/test counts are recorded in the exception ledger. Two branches use distinct merge bases; path totals are not semantic equivalence proof.
- No application source changed in this run. No test/build/lint, SQL parser, PostgreSQL replay/rollback, RLS/ACL catalog check, or deployment was executed.
- Final blocker set remains: backup restore source defect (#315/#318 competing corrections), owner-bootstrap SECURITY DEFINER search_path/boolean hardening (#316), Cashfree provider-order fail-closed guard (#317), 48 development-only commits, 230 unreviewed alternatives, exact-head CI absent.
- No merge, direct push to main/development, force-push, branch deletion, database write, deployment, payment, DNS or secret changes.


## Run 12 fresh audit — 2026-12-17 03:34 IST
- Refreshed GitHub REST inventory: branches pages returned 100 + 100 + 100 + 29 = 329; PR pages returned 100 + 100 + 100 + 20 = 320 (all-state list; terminal page reached).
- Live branch refs: main `c2c47cbd062e3427bb21c05bebce2554c35290d6`; development `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; candidate `codex/recruitos-clean-consolidation-20261129` at `a5801d656d5359ca20db87e8a1b01867542fbd6d`.
- Candidate comparison: main 353 ahead / 1 behind; development 353 ahead / 48 behind; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths. Candidate application snapshot previously recorded as `b0257d2183909a2d6ab809418d8c4b0e500ac07e`; current branch-head commit is handoff-only.
- Existing PR #321 remains Open/Draft, targets development, mergeable=false, 353 commits and 202 changed files. No duplicate integration PR created.
- Candidate recursive Git tree: 289 entries, not truncated; 41 `supabase/migrations/*.sql` files; timestamp prefixes unique and lexicographically ordered. All 41 paths and blob SHAs are recorded in the tree result from this run. This is source-tree evidence, not SQL execution.
- Re-fetched backup migration confirms unterminated regex at the `creditsDelta` check (`!~ '^-?[0-9]+` without closing quote). Blob remains `2e6f692a29a40898e353e6806f6fb4fea2508118`. Owner bootstrap migration blob `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a` still declares `SECURITY DEFINER SET search_path = public, pg_temp`.
- Candidate exact-head push and pull_request workflow lookups returned no runs in this run. No local tests/build/lint, SQL parser, PostgreSQL replay/rollback, RLS/ACL catalog check, or tenant-isolation execution was run.
- Last complete PR census: 320 (288 open, 20 merged, 12 closed unmerged) remains in the prior verified handoff; this run freshly fetched all 320 PR records, but did not recompute merged-vs-unmerged across all closed records in the compact audit.
- Exception recovery remains selective: AI credits/FIFO/entitlements, billing/invoice/refunds, data migration/attachments, owner bootstrap, Cashfree, candidate consent/retention, ATS/CRM, agency/agreement/placement. Prior coordinated ledger records 98/328 alternatives compared; 230 remain. No claim of semantic completion.
- Blockers: 48 development-only commits; candidate exact-SHA CI absent; backup SQL syntax defect; owner-bootstrap search_path hardening; Cashfree fail-closed verification; no disposable PostgreSQL replay, RLS/grants, tenant isolation, idempotency, or rollback/replay proof.
- No merge, direct push to main/development, force-push, branch deletion, deployment, database write, payment/DNS/secret change. Production, shared Supabase, and Development remain untouched.


## Automation run 11 — 2026-12-17 04:31 IST (fresh REST reconciliation)

### Inventory correction
- Fresh cursor-based branch enumeration: 100 + 100 + 100 + 30 + terminal empty page = **330 branches**. The previous 329 count was an off-by-one reporting error: page four contained 30, not 29.
- Fresh pull-request listing returned **320 PRs**: 288 open, 20 merged, 12 closed-unmerged. PR #321 remains Open/Draft, base development, mergeable=false.
- Repository is public; connected GitHub account has admin/maintain/push permissions. No direct writes to main or development were made.

### Candidate and exact ancestry
- Candidate: codex/recruitos-clean-consolidation-20261129.
- Exact PR #321 head SHA at this audit: 5ac174ea81d0e1420f6c5d444bdaa41bb90e4ac4 (354 commits, 202 changed files). The PR body was stale and still pinned a5801d656d5359ca20db87e8a1b01867542fbd6d.
- Exact-head compare: main 354 ahead / 1 behind; development 354 ahead / 48 behind. Both report merge base b714c7a6840ca05a1760b106e3437d2c2667beba. Candidate remains divergent from both targets.
- Exact SHA recursive tree: 289 entries, not truncated; 41 timestamped SQL migrations; 0 duplicate timestamp prefixes; 94 test/spec-named paths. This is source-tree evidence, not SQL execution or test success.
- Compare against main reports 202 changed paths. Candidate remains the coverage-leading review baseline among inspected stacks, not a build-certified or release-ready baseline.

### Exact-head CI/test evidence
- At exact SHA 5ac174ea81d0e1420f6c5d444bdaa41bb90e4ac4: push workflow runs = 0; pull_request workflow runs = 0. No full test suite, build/lint, PostgreSQL 17 replay/rollback, or RLS/ACL catalog verification was executed in this run.
- Historical successful runs on other PR heads are not evidence for this exact SHA.

### Eight additional automated branch comparisons
Compared each branch against candidate SHA 5ac174...; seven share merge base b714c7a..., while tenant-isolation-foundation uses distinct base 49da3a27bcbf6578707fc375585223d3f5024480.

| Branch | Ahead vs candidate | Changed paths | Migration paths | Test/spec paths | Provisional disposition |
|---|---:|---:|---:|---:|---|
| backup-export-quiescence-budget-20261127 | 244 | 182 | 19 | 63 | Critical review; backup/export consistency |
| backup-restore-compensation-completeness-20261127 | 143 | 108 | 8 | 40 | Critical review; compensation/restore semantics |
| backup-route-fail-closed-no-legacy-fallback-20261127 | 132 | 108 | 8 | 40 | Critical review; fail-closed routing; overlap review |
| billing-entitlement-fail-closed-guards | 12 | 5 | 0 | 1 | Critical security guard |
| billing-invoice-payment-source-registry | 32 | 20 | 2 | 5 | Critical financial ledger review |
| cashfree-payment-verification-fail-closed | 9 | 6 | 0 | 2 | Critical payment trust-boundary review |
| tenant-isolation-foundation | 804 | 96 | 21 | 19 | Conflict/blocked; independent ancestry cluster |
| worker-no-fallback-rollback-contract | 117 | 38 | 2 | 12 | Useful/critical runtime rollback contract |

- Cumulative comparison ledger: 106/329 alternative branches compared (32.2%); 223 alternatives remain. Compare file lists and commit counts are divergence evidence, not proof of unique semantic functionality.
- No branch classified irrelevant/obsolete. No branch deleted, merged, or recovered in this batch.

### Exception categories (sampled branches only)
- Critical: backup/export quiescence and compensation, backup route fail-closed, entitlement guards, invoice/payment source registry, Cashfree verification, tenant/session isolation.
- Useful: worker no-fallback/rollback contract pending overlap review.
- Duplicate/superseded: backup compensation and backup route branches have overlapping file sets, but exact patch equivalence is not certified. PRs #315/#318 remain competing same-migration correction paths.
- Conflict/blocked: tenant-isolation-foundation has distinct merge base 49da3a2..., 21 migration paths and 804 ahead commits relative to candidate; treat as independent stack, not a small cherry-pick. Development remains 48 commits divergent.
- Irrelevant/obsolete: 0 certified.

### Migration Audit & Fix coordination
- Candidate tree confirms 41 timestamped migrations and no duplicate timestamp prefixes, but no ordered SQL replay, dependency closure, rollback/replay, RLS/grants/FORCE RLS or SECURITY DEFINER catalog audit ran.
- Backup migration 20261130150000_recruitos_backup_restore_atomic.sql remains flagged: live blob 2e6f692a29a40898e353e6806f6fb4fea2508118, malformed unterminated creditsDelta regex and duplicated SQL tail. PRs #315/#318 are competing corrections; preserve both until a single correction is validated.
- Owner-bootstrap hardening remains separate (#316); Cashfree provider-order fail-closed correction remains separate (#317).

### Safety
- No merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase or Preview database access/write, deployment, live payment, DNS or secret changes. Existing PRs, original branches, backups and history preserved.

### Run 11 final documentation-head reconciliation — 2026-12-17 04:31 IST
- Handoff update commit: fd000914f8911191df8fe7d72176656182c86e0a.
- Exception-ledger update commit: 13cd5ebca385daf953490ba6519519a06136fa0f.
- Both updates are documentation-only; application-source snapshot remains unchanged. PR #321 must be pinned to the final post-handoff commit SHA after this final handoff write.
- Corrected branch census is 330 (not 329); alternatives excluding candidate are 329. Recorded comparisons are 106/329, with 223 remaining. This denominator includes main/development branch refs as alternatives only when directly compared; semantic accounting remains incomplete.

## Automation run 12 — 2026-12-17 05:24 IST

### Fresh inventory and exact refs
- Branch pagination: page counts 100 + 100 + 100 + 30 = **330 branches**; direct REST page 5 returned an empty array. Candidate branch is excluded from alternative comparisons, leaving 329 alternatives.
- Pull request REST pages: 100 + 100 + 100 + 20 = **320 PRs**; status counts from the latest full census remain 288 open, 20 merged, 12 closed-unmerged. PR #321 remains Open/Draft, base `development`, mergeable=false.
- Candidate: `codex/recruitos-clean-consolidation-20261129`, exact live branch/PR head `6a3ffdfc860895560c1efe0c6bbb571bb2f09a2b`. Fetched branch API confirms commit author/committer timestamp 2026-12-16T23:04:44Z and message “docs: pin exact branch refs for run 11 exception comparisons”.
- Main SHA: `c2c47cbd062e3427bb21c05bebce2554c35290d6`; development SHA: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`.
- Candidate vs main: 358 ahead / 1 behind; vs development: 358 ahead / 48 behind. Both share merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; compare response lists 202 changed paths. Candidate remains the broadest inspected integration baseline, not a tested/release-certified baseline.
- PR #321 is already pinned to exact head `6a3ffdfc860895560c1efe0c6bbb571bb2f09a2b`; no second baseline PR was created and no PR metadata change was needed.

### Exact-head validation
- At exact candidate SHA `6a3ffdfc860895560c1efe0c6bbb571bb2f09a2b`: push workflow runs **0**; pull_request workflow runs **0**; combined status entries **0**.
- No fresh full test suite, build/lint, SQL parser, PostgreSQL 17 replay/rollback, RLS/ACL catalog checks, or tenant-isolation runtime tests were executed. Do not treat historical CI on other commits as current-head evidence.

### Eight additional automated comparisons
All compared against candidate branch ref at exact head `6a3ffdfc860895560c1efe0c6bbb571bb2f09a2b`:

| Branch | Ahead | Behind | Changed paths | SQL paths | Test/spec paths | Merge base |
|---|---:|---:|---:|---:|---:|---|
| `codex/core-bank-statement-atomic-ledger` | 1022 | 548 | 125 | 22 | 30 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/core-bank-statement-reconciliation` | 995 | 548 | 122 | 21 | 29 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/billing-refund-postgres-ledger` | 29 | 358 | 15 | 1 | 4 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/cashfree-refund-dual-control-20261201-r1` | 589 | 358 | 248 | 36 | 92 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/cashfree-refund-reconciliation-ledger` | 15 | 358 | 9 | 0 | 3 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/cashfree-webhook-raw-byte-verification-20261128` | 449 | 358 | 151 | 15 | 58 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/core-agreement-relational-ledger` | 1233 | 548 | 160 | 25 | 41 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/candidate-intake-cv-bulk-281` | 230 | 163 | 23 | 1 | 7 | `cd1b014badfa050fdf91e8ed2acec613d41e069b` |

- Recorded comparison progress: **114/329 alternatives (34.7%)**, 215 alternatives remain. This is a cumulative branch/path comparison ledger; file overlap and ahead counts do not prove semantic uniqueness or equivalence.

### Exception classification (this batch; provisional)
- Critical review: bank-statement atomic ledger/reconciliation; Cashfree refund dual-control, raw-byte webhook verification and refund reconciliation; billing refund PostgreSQL ledger; candidate bulk intake integrity.
- Useful review: none newly certified as safe-to-defer without inspecting full patch and dependencies; agreement relational ledger requires its own dependency analysis.
- Duplicate/superseded: no exact patch-equivalence established in this batch.
- Conflict/blocked: bank-statement atomic/reconciliation and agreement relational branches use independent merge base `49da3a27...`; candidate intake uses `cd1b014...`; treat as separate ancestry stacks, not direct cherry-picks. Cashfree refund branches have overlapping financial trust-boundary scope; reconcile before recovery.
- Irrelevant/obsolete: none certified.

### Migration Audit & Fix coordination
- Existing 41-file timestamped candidate inventory remains filename-level evidence only; this run did not execute SQL migrations.
- Backup/restore malformed `creditsDelta` regex and duplicated SQL tail remain unresolved in candidate source; PRs #315/#318 are competing correction paths and only one may be selected after disposable PostgreSQL 17 replay/rollback.
- Owner-bootstrap SECURITY DEFINER search_path/strict JSON boolean hardening remains separate (#316); Cashfree provider-order fail-closed guard remains separate (#317).
- New bank-statement, agreement, and Cashfree refund stacks contain 21–36 migration paths in some comparisons; dependency closure and source-of-truth reconciliation required before recovery.

### Safety and blockers
- No merge, direct push to main/development, force-push, branch deletion, database access/write, deployment, payment action, DNS or secret changes.
- Blockers: exact candidate CI absent; backup SQL syntax defect; owner-bootstrap hardening; Cashfree webhook guard; no disposable PostgreSQL 17 replay/rollback or RLS/ACL evidence; 48 development-only commits; 215 alternative branches still need comparison and semantic accounting.


### Run 12 final documentation-head reconciliation
- Run 12 application-source comparison snapshot was candidate branch head `6a3ffdfc860895560c1efe0c6bbb571bb2f09a2b`; two documentation commits after that snapshot contain only the handoff and exception-ledger updates. The resulting live candidate branch head must be re-fetched and pinned in PR #321 after both writes.
- Run 12 fresh counts: 330 branches (329 alternatives after excluding candidate), 320 PRs (288 open, 20 merged, 12 closed-unmerged); 114/329 alternatives have recorded ancestry/path comparisons, 215 remain.
- Candidate comparison snapshot: main 358 ahead/1 behind; development 358 ahead/48 behind; common base `b714c7a...`; 202 changed paths. Exact snapshot CI: 0 push runs, 0 pull_request runs, 0 combined statuses.
- No application source changes, tests, build/lint, SQL execution, database writes, deployment or branch deletion. The latest documentation-only branch tip is not claimed to have fresh CI unless independently queried.


## Automation run 11 — 2026-12-17 06:24 IST (fresh connected-GitHub verification)

- Fresh branch pagination: 330 refs (100 + 100 + 100 + 30; terminal page empty). Candidate excluded leaves 329 alternative refs under the ledger's counting convention.
- PR #321 re-fetched from GitHub: Open/Draft, base `development`, head branch `codex/recruitos-clean-consolidation-20261129`, exact head `17c6f2b9e1536b16dfde1f0a6f3b4dcaf58457ad`, 362 commits, 202 changed files, mergeable=false. PR search action did not return a complete PR listing (it returned one issue and zero closed PRs), so the previous complete 320-PR census (288 open, 20 merged, 12 closed-unmerged) is retained as last-known, not newly re-certified.
- Exact head comparisons refreshed: main 362 ahead / 1 behind; development 362 ahead / 48 behind; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. GitHub Compare reports 202 changed paths against main; development comparison is the same ancestry relationship. The PR diff includes workflow/deployment configuration changes and requires explicit security/deployment-boundary review; no deployment was run.
- Exact-head CI: push workflow runs 0; pull_request workflow runs 0. No fresh tests, build/lint, SQL replay, rollback, RLS/ACL catalog checks.

### New eight branch comparisons (against exact candidate head 17c6f2b9e1536b16dfde1f0a6f3b4dcaf58457ad)
| Branch | Ahead | Behind | Changed paths | SQL/migration paths | Test/spec paths | Merge base |
|---|---:|---:|---:|---:|---:|---|
| `codex/backup-restore-fix-current-integration-20261215` | 4 | 116 | 3 | 1 | 0 | `170be91318aefc710859b38461ea705fb9a88795` |
| `codex/backup-restore-migration-fix-20261213` | 40 | 116 | 2 | 1 | 0 | `170be91318aefc710859b38461ea705fb9a88795` |
| `codex/billing-durable-read-plan-catalogue-current-data-migration-20261201-r1` | 412 | 362 | 195 | 33 | 64 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/billing-durable-read-projection-20261130-r1` | 45 | 167 | 8 | 1 | 3 | `cd1b014badfa050fdf91e8ed2acec613d41e069b` |
| `codex/billing-invoice-refund-registry-current-data-migration-20261201-r1` | 401 | 362 | 190 | 32 | 62 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/billing-invoice-refund-registry-worker-20261201-r1` | 80 | 167 | 33 | 7 | 13 | `cd1b014badfa050fdf91e8ed2acec613d41e069b` |
| `codex/cashfree-order-reference-hardening-20261215` | 3 | 116 | 3 | 0 | 1 | `170be91318aefc710859b38461ea705fb9a88795` |
| `codex/continuous-handoff-audit-20261217-run11` | 2 | 8 | 1 | 0 | 0 | `5ac174ea81d0e1420f6c5d444bdaa41bb90e4ac4` |

- Cumulative ancestry/path comparisons: **122/329 alternatives (37.1%)**; **207 remain**. This is not semantic unique-change completion.
- Provisional triage: Critical—backup restore correction candidates, durable billing/plan catalogue and invoice/refund registry, billing read projection, Cashfree order-reference hardening. Useful—none newly certified as safe without patch review. Duplicate/superseded—backup branches both touch the same migration, but exact patch equivalence has not been proven; do not label duplicate yet. Conflict/blocked—backup and Cashfree fixes have separate older merge base `170be913...`; billing registry/plan-catalogue and worker projection branches have two ancestry stacks (`b714c7a...` and `cd1b014...`); reconcile SQL source and dependencies before recovery. Handoff-only branch is documentation-only. Irrelevant/obsolete—0 certified.
- Migration coordination: 41 candidate migration filenames remain the last inventory; no SQL executed. Backup correction must be chosen only after disposable PostgreSQL 17 ordered replay/rollback. #316 owner-bootstrap hardening and #317 Cashfree provider-order guard remain separate outstanding fixes. Billing migrations need manifest/applied-ledger reconciliation and dependency closure before any recovery.
- Safety: no merge, direct push to main/development, force-push, branch deletion, DB access/write, deployment, payment, DNS or secret changes. Preserve original branches and PRs.


### Current integration status
- Baseline PR #321 remains Open/Draft at head `af38bb7eca10d47914713b5654e38eb37ad55e9a` after this documentation-only update; PR metadata must be refreshed to this exact SHA.
- Branch census: 330; last complete PR census: 320 (fresh PR search endpoint did not return a complete list this run).
- Alternative comparison ledger: 122/329 recorded, 207 remain.
- No tests/build/lint/SQL execution performed in this audit-only pass; exact-head workflow evidence must be queried again after the documentation commit.


### Run 11 final SHA correction — 2026-12-17 06:24 IST
- The preceding handoff append initially referenced the ledger commit rather than the final branch tip. This correction supersedes that placeholder: the final live candidate branch/PR #321 head after both audit-file writes is `b6a247edfbfb705e0b50fdab1587c62553da339d`.
- PR #321 was re-fetched after the documentation writes: Open/Draft, target `development`, head SHA matches `b6a247edfbfb705e0b50fdab1587c62553da339d`, mergeable=false.
- The 8 comparisons were performed against the pre-documentation application snapshot `17c6f2b9e1536b16dfde1f0a6f3b4dcaf58457ad`; the intervening audit commits modify only the two documentation files.
- Branch count 330; alternative refs 329; comparison ledger 122/329 (207 remaining). Last complete PR census is 320 (288 open, 20 merged, 12 closed-unmerged); this run's search action did not provide a complete PR listing.
- Exact-head workflow runs are re-queried after this correction; no application tests, build/lint, SQL execution or database validation were run in this audit-only update.


### Run 11 candidate SHA pin clarification — 2026-12-17 06:24 IST
- The prior note's `b6a247...` value was the immediately preceding documentation commit, not the final tip. Superseding it: the exact application-source snapshot used for this run's comparisons is `17c6f2b9e1536b16dfde1f0a6f3b4dcaf58457ad`; subsequent commits on this candidate branch are audit-document-only. The current branch tip is the commit carrying this clarification, and PR #321 is re-fetched after the write to verify its head matches that tip.
- Latest comparison at the prior exact source head: main 362 ahead/1 behind; development 362 ahead/48 behind; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths. This run added 8 alternative branch comparisons, cumulative 122/329, 207 remaining.
- Exact-head workflow evidence: 0 push runs and 0 pull_request runs. No full tests/build/lint or SQL replay/rollback performed.
- Last complete PR census: 320 (288 open, 20 merged, 12 closed-unmerged); the current connected search did not return a complete PR listing, so do not present that census as freshly re-certified.


### Run 11 migration-source reconciliation — 2026-12-17 06:24 IST
- Backup migration source comparison: candidate blob `2e6f692a29a40898e353e6806f6fb4fea2508118`; both PR #315 and PR #318 branches contain identical corrected migration blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`. This establishes duplicate/superseded status for that file only. Prefer #318 for review context; preserve #315 and #318, and do not merge either before disposable PostgreSQL 17 replay/rollback, RLS/ACL and backup compensation tests.
- Cashfree source comparison: candidate route blob `d6a09cfbf7a5b87110c98e72125e3aca8c0712ea`; hardening route blob `df4a1d8939b6ac6f2dc2fdce77721fe876aafd9f`; regression test blob `566e0fcf49b6e1fcd175b044139c7245ccd82edf`. The existing PR #317 adds rejection when stored providerOrderId exists but incoming cf_order_id is absent. Keep it Draft pending tests/review; do not create duplicate PR.
- PR #315/#318/#317 are Open/Draft and target the candidate branch; all report mergeable=false. These existing PRs are the reviewable recovery paths. No recovery merged.
- Candidate application snapshot used for comparisons remains `17c6f2b9e1536b16dfde1f0a6f3b4dcaf58457ad`; audit documents only changed after that snapshot. Comparison progress 122/329, 207 outstanding; branch census 330. Last complete PR census 320 is not freshly re-certified by current search.


## Automation run 13 — 2026-12-17 07:25 IST (fresh connected GitHub audit)

- Repository: `recruitosapp-collab/RecruitOS` only. Default branch `main`; repository is public. Branch pagination completed: 100 + 100 + 100 + 30 + terminal empty page = **330 refs**. Excluding the candidate leaves **329 alternatives**.
- PR inventory refreshed through REST `pulls?state=all` pages 1–4: **320 PRs** total, **288 open**, **20 merged**, **12 closed unmerged**. Page counts: 100 + 100 + 100 + 20.
- PR #321 re-fetched: Open/Draft, base `development`, head branch `codex/recruitos-clean-consolidation-20261129`, exact head at audit start `2284b85117330e5669e141f0522f7c685b1851ea`, 368 commits, 202 changed files, mergeable=false. No merge performed.
- Exact live PR-head comparisons: main **368 ahead / 1 behind**; development **368 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths. This is the actual current PR head, not an older handoff pin.
- Exact live-head CI evidence: combined status entries **0**; push workflow runs **0**; pull_request workflow runs **0**. No fresh full tests, build/lint, PostgreSQL replay, rollback, RLS/ACL catalog checks. No green CI claim.
- New automated comparisons: 12 branches from the final branch-list page, all compared against exact source head `2284b85117330e5669e141f0522f7c685b1851ea`:

| Branch | Ahead | Behind | Changed paths | SQL paths | Test/spec paths | Merge base |
|---|---:|---:|---:|---:|---:|---|
| `codex/worker-backup-restore` | 109 | 368 | 38 | 2 | 12 | `b714c7a...` |
| `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | 295 | 368 | 141 | 15 | 53 | `b714c7a...` |
| `codex/worker-billing-lifecycle-integrated-20261128` | 413 | 368 | 231 | 47 | 83 | `b714c7a...` |
| `codex/worker-billing-read-api` | 10 | 368 | 6 | 0 | 2 | `b714c7a...` |
| `codex/worker-billing-route-registration-20261128-r1` | 356 | 368 | 142 | 16 | 53 | `b714c7a...` |
| `codex/worker-billing-subscription-cashfree-current-20261129-r5` | 402 | 368 | 149 | 26 | 50 | `b714c7a...` |
| `codex/worker-cashfree-sandbox-routes-20261129-r1` | 442 | 368 | 159 | 26 | 55 | `b714c7a...` |
| `codex/worker-concurrent-tenant-context-regression` | 144 | 368 | 47 | 2 | 14 | `b714c7a...` |
| `codex/worker-cross-tenant-store-session-tests` | 118 | 368 | 40 | 2 | 13 | `b714c7a...` |
| `codex/worker-cutover-integration-main-20261128-r11` | 401 | 368 | 141 | 16 | 40 | `b714c7a...` |
| `codex/worker-data-migration-current-foundation-20261129-r1` | 271 | 368 | 76 | 8 | 28 | `b714c7a...` |
| `codex/worker-gemini-current-data-migration-20261129-r1` | 436 | 368 | 128 | 20 | 43 | `b714c7a...` |

- Cumulative branch ancestry/path comparisons: **134/329 (40.7%)**; **195 alternatives remain**. Compare results measure ancestry and changed paths, not semantic unique features. The 12 new branches share merge base `b714c7...`; overlapping billing/Cashfree/tenant migration families need patch and dependency review before classification as unique or duplicate.
- Provisional triage for this batch: Critical review—billing lifecycle/route registration/subscription and Cashfree sandbox paths; cross-tenant session/context regression; worker data-migration foundation; backup restore. Useful review—billing read API and Gemini migration integration pending feature/security review. Duplicate/superseded—no new exact patch equivalence certified. Conflict/blocked—large overlapping billing/Cashfree migration stacks; do not cherry-pick by ahead count. Irrelevant/obsolete—none certified.
- Prior migration source findings remain: backup migration fix branches #315/#318 share corrected SQL blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46` (file-level equivalence only; #318 preferred review context); candidate has malformed `creditsDelta` regex/duplicated tail. Cashfree PR #317 adds missing incoming `cf_order_id` rejection when a stored provider order exists. #316 owner-bootstrap SECURITY DEFINER hardening remains pending. All PRs remain Draft; no merge.
- Next gates: run exact candidate-head CI/build/lint/tests; PostgreSQL 17 ordered replay/rollback of all 41 candidate migrations; RLS/FORCE RLS/grants/SECURITY DEFINER catalog checks; reconcile 48 development-only commits; continue comparisons for 195 alternatives and semantic exception accounting.
- Safety: no merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase access/write, deployment, payment, DNS or secrets changes. Original branches, PRs and history preserved.


### Run 13 final PR-head pin
- After the Run 13 handoff and exception-ledger commits, the candidate branch/PR #321 head was verified as `f35940ccc420a2454aee3b0c1b822d19e294ec36`. The only changes since application comparison snapshot `2284b85117330e5669e141f0522f7c685b1851ea` are the two audit-document updates.
- Re-fetched PR #321: Open/Draft, target `development`, mergeable=false. Exact final-head comparisons: main 370 ahead/1 behind; development 370 ahead/48 behind; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Exact final-head CI recheck: 0 combined statuses, 0 push workflow runs, 0 pull_request workflow runs. No tests/build/lint or SQL execution were run.


## Automation run 11 — 2026-12-17 08:24 IST
- Fresh GitHub REST pagination: 330 branches (100+100+100+30); 320 pull requests (100+100+100+20). Candidate branch HEAD: `b5b85286940bb5b490fa0795ea78cbe194ee5406`; PR #321 is Open/Draft, base `development`, same head SHA, 371 commits, 202 changed files, mergeable=false.
- Candidate vs main: 371 ahead / 1 behind; vs development: 371 ahead / 48 behind; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths. Main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`; development SHA `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`.
- Exact candidate-head CI: combined status entries 0; push workflow runs 0; pull_request workflow runs 0. No fresh tests/build/lint or SQL replay were run. Prior tree inventory: 41 SQL migrations and 94 test/spec-named paths; filenames alone do not prove executable migration validity.
- Eight new branch comparisons completed: core-candidate-consent-guard; core-candidate-consent-ledger-atomic; core-candidate-cv-retention-api-guard; core-candidate-document-ledger; core-candidate-profile-relational-ledger; core-candidate-registry-owner-filters; core-candidate-registry-paginated-read; core-candidate-registry-relational. Compare details and merge-base/path metrics are recorded in the exception ledger. One branch uses a separate ancestry base; do not rank by ahead counts alone.
- Cumulative branch comparisons: 142/329 alternatives; 187 remain. These are ancestry/path comparisons, not a claim of semantic uniqueness. Provisional critical review: consent/retention/document persistence/registry authorization; useful review: paginated/profile registry improvements; duplicate/superseded: no new exact patch equivalence proven; conflict/blocked: separate ancestry and overlapping relational migrations; irrelevant/obsolete: none certified.
- Migration/security blockers retained: backup SQL correction PR #318 preferred over duplicate-file PR #315 (file-level blob equivalence previously verified); Cashfree missing cf_order_id rejection PR #317; owner-bootstrap SECURITY DEFINER hardening PR #316. PostgreSQL 17 ordered replay/rollback, RLS/FORCE RLS/grants, SECURITY DEFINER catalog checks remain unverified.
- Safety: no merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase access/write, deployment, payment, DNS or secrets changes. Original branches/PRs/history preserved.


## Automation refresh — 2026-12-17 09:25 IST
- Fresh repository inventory: **330 branches** (100 + 100 + 100 + 30, terminal empty page); **320 pull requests** verified from REST pagination (288 open, 20 merged, 12 closed unmerged). Candidate excluded leaves 329 alternatives.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; exact live HEAD: `55f1fc30353904ac55c5afecc6ffc1204e1ff149` (commit message: docs: extend baseline exception ledger run 11; audit/documentation-only).
- Exact compare at that head: main **373 ahead / 1 behind**; development **373 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; **202 changed paths**. Compare response contains 35 changed SQL paths and 79 test/spec-named changed paths; candidate tree inventory previously recorded 41 SQL migrations and 94 test/spec paths. Counts describe different scopes.
- Existing PR #321 remains open Draft, targets `development`, changed files 202, mergeable=false. Preserve the existing reviewable PR; no duplicate PR created.
- Exact-head CI: **0 combined status entries; 0 push workflow runs; 0 pull_request workflow runs**. No fresh tests/build/lint or PostgreSQL replay/rollback was run. This is absence of CI evidence, not a passing result.
- New branch comparisons (8): `codex/migration-audit-evidence-20261215-run11` (1 ahead/127 behind; 1 file; merge base `170be913...`); `codex/migration-audit-handoff-20261215-run11` (4/127; 1 file; same base); `codex/node-ai-credit-reservations-atomic-data-migration-base-20261129-r1` (369/373; 118 files, 17 SQL, 40 test/spec; base `b714c7a...`); `codex/node-ai-credit-reservations-current-billing-registry-20261201-r1` (458/373; 213 files, 34 SQL, 74 test/spec); `codex/node-ai-credit-reservations-current-migration-stack-20261129-r1` (330/373; 107 files, 15 SQL, 37 test/spec); `codex/node-ai-credit-reservations-current-worker-20261129-r1` (226/373; 53 files, 4 SQL, 17 test/spec); `codex/node-ai-credit-reservations-versioned-current-data-migration-20261201-r1` (454/373; 208 files, 34 SQL, 71 test/spec); `codex/node-cloud-ai-credit-reservations-20261129-r1` (509/373; 170 files, 18 SQL, 67 test/spec). Last six share merge base `b714c7a...`; first two use `170be913...` and are documentation-only handoff edits.
- Cumulative ancestry/path comparisons: **151/329** (46.0%); **178 remain**. This is comparison coverage, not completed semantic accounting.
- Exception classification: critical review—AI-credit reservation/base and current billing/migration stacks; useful—worker integration branch pending patch review; duplicate/superseded—two audit-only handoff branches are not app changes; conflict/blocked—distinct `170be913...` ancestry and overlapping 15–34 SQL migration stacks; irrelevant/obsolete—none newly certified.
- Migration Audit & Fix gates unchanged: backup SQL correction #318 preferred over same-file duplicate #315 (file-level blob equivalence only); Cashfree missing `cf_order_id` guard #317; owner-bootstrap hardening #316. PostgreSQL 17 ordered replay/rollback, RLS/FORCE RLS/grants and SECURITY DEFINER catalog checks remain pending.
- Safety: no merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase access/write, deployment, payment, DNS or secrets change. Original branches, PRs and history preserved.


## Automation run 11 — fresh GitHub audit, 2026-12-17 10:24 IST
- Repository: `recruitosapp-collab/RecruitOS`; branch inventory freshly paginated to terminal cursor: **330 branches** (100 + 100 + 100 + 30; terminal page empty). Candidate excluded: **329 alternatives**.
- PR inventory: latest connector search did not return a PR listing (it returned one ordinary issue); therefore retain the last complete census of **320 PRs** (288 open, 20 merged, 12 closed unmerged) as historical, not freshly re-certified. PR #321 itself was fetched directly.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; exact live PR head: `72ff8a9d92a9927c4bfe631a613132f0b91af915`. PR #321 is Open/Draft, targets `development`, 375 commits, 202 changed files, mergeable=false.
- Candidate vs main: **375 ahead / 1 behind**; vs development: **375 ahead / 48 behind**; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths. Main head `c2c47cbd062e3427bb21c05bebce2554c35290d6`; development head `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`.
- Source coverage previously inventoried: 41 SQL migrations, 94 test/spec paths, 289 recursive tree entries. These counts are not migration execution or test-pass evidence.
- Eight additional ancestry/path comparisons against candidate application snapshot `72ff8a9d...`: `worker-gemini-current-platform-data-migration-20261129-r4` (393 ahead/375 behind; 142 paths, 22 SQL, 47 test/spec); `worker-gemini-current-public-api-stack-20261129-r1` (335/375; 109 paths, 16 SQL, 37 tests); `worker-gemini-model-discovery-20261128-r12` (474/375; 158 paths, 17 SQL, 61 tests); `worker-main-data-migration-integration-20261129-r1` (213/375; 69 paths, 8 SQL, 26 tests); `worker-main-data-migration-integration-20261129-r2` (211/375; 70 paths, 8 SQL, 26 tests); `worker-native-ai-gemini-reservations-20261127` (261/375; 139 paths, 19 SQL, 53 tests); `worker-native-fallback-guard-and-ai-route-registry-20261127` (247/375; 182 paths, 39 SQL, 64 tests); `worker-preview-tenant-isolation-guard` (117/375; 40 paths, 2 SQL, 12 tests). All eight share merge base `b714c7a...`. These are path/ancestry comparisons, not semantic uniqueness certification.
- Cumulative comparison register: **159/329** (48.3%); **170 alternatives remain**. Exception assessment: critical-review—Gemini/public API data migration, AI reservations, fallback/route registry, tenant isolation; useful—model discovery and Worker platform integration pending patch review; duplicate/superseded—main data-migration r1/r2 are overlapping candidates, not proven patch-identical; conflict/blocked—migration-heavy stacks overlap and require ordered dependency reconciliation; irrelevant/obsolete—none newly certified.
- Exact current PR head CI: combined statuses **0**; push workflow runs **0**; pull_request workflow runs **0**. Fresh full tests/build/lint not run. PostgreSQL 17 replay/rollback, RLS/FORCE RLS/grants and SECURITY DEFINER checks pending.
- Blockers: 48 development-only commits; no exact-head CI evidence; migration-source reconciliation and disposable PostgreSQL replay/rollback; critical fixes #316/#317/#318 still require review/validation; 170 alternative branches remain.
- Safety: no merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase access/write, deployment, payment, DNS or secret changes. Preserve all branches, PRs and history.


### Run 11 final post-documentation pin — 2026-12-17 10:24 IST
- The two audit-file commits from this run moved the candidate/PR head to `e3b516048ba4aec74ce05c229383de2fe2c1867f`. Application-source snapshot remains `72ff8a9d92a9927c4bfe631a613132f0b91af915`; only the handoff and exception-ledger documents changed afterward.
- Rechecked exact final head: main **377 ahead/1 behind**; development **377 ahead/48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Exact final-head CI: combined statuses **0**, push workflow runs **0**, pull_request workflow runs **0**.
- PR #321 remains Open/Draft, targets development, 377 commits, 202 changed files, mergeable=false. Last complete PR census remains 320; current PR search action did not return a PR listing.
- Branch inventory remains 330; 159/329 alternatives compared, 170 remain. No merge, target-branch push, force-push, deletion, database write or deployment action by this audit.


## Automation run 11 — fresh GitHub audit, 2026-12-17 11:26 IST

- Fresh branch pagination: **330 branches** (100 + 100 + 100 + 30; terminal page empty); candidate excluded leaves **329 alternatives**.
- PR inventory: fresh open search returned its 100-result cap; closed search returned 32 (20 merged, 12 closed-unmerged in the prior complete census). Therefore **320 remains the last complete PR census, not newly re-certified**. PR #321 directly re-fetched: Open/Draft, base development, head branch `codex/recruitos-clean-consolidation-20261129`, exact head `60c43d135b776620f75f22130be699a61f394d3c`, 378 commits, 202 changed files, mergeable=false.
- Exact comparisons refreshed against candidate `60c43d135b776620f75f22130be699a61f394d3c`: main **378 ahead/1 behind**; development **378 ahead/48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths in each comparison.
- Eight new branch comparisons: `codex/core-agreement-invoice-billing-models` (896 ahead/568 behind, 111 paths, 21 SQL, 25 test/spec, merge base `49da3a27...`); `codex/core-ats-crm-on-worker-platform-20261127` (210/378, 172 paths, 18 SQL, 61 tests, base `b714c7a...`); `codex/core-candidate-consent-evidence` (74/378, 17 paths, 0 SQL, 4 tests, base `b714c7a...`); `codex/candidate-duplicate-phone-review-20261128` (427/378, 232 paths, 25 SQL, 88 tests, base `b714c7a...`); `codex/candidate-registry-pipeline-reconciliation-20261127` (206/378, 158 paths, 18 SQL, 56 tests, base `b714c7a...`); `codex/collections-issued-invoice-guard-20261201` (6/183, 5 paths, 0 SQL, 2 tests, base `cd1b014...`); `codex/cloudflare-route-parity-data-inventory-20261127` (125/378, 112 paths, 8 SQL, 41 tests, base `b714c7a...`); `codex/client-inactive-status-edit-20261202` (4/183, 3 paths, 0 SQL, 1 test, base `cd1b014...`).
- Cumulative ancestry/path comparisons: **167/329 (50.8%)**; **162 remain**. These are not semantic uniqueness certificates. Provisional critical review: candidate consent evidence, duplicate-phone review, registry reconciliation, invoice eligibility and Cloudflare route parity. Useful review: ATS/CRM Worker port and agreement/invoice/billing model. Conflict/blocked: agreement/invoice stack has distinct `49da3a27...` ancestry; collections/client-status use `cd1b014...`; overlapping registry/ATS and Cloudflare migration paths require patch/dependency review. Duplicate/superseded: none newly proven by exact patch/blob equivalence. Irrelevant/obsolete: none certified.
- Exact-head CI at `60c43d135b776620f75f22130be699a61f394d3c`: pull_request workflow runs **0**; push workflow runs **0**. Fresh full tests/build/lint not run; PostgreSQL 17 replay/rollback and RLS/ACL/SECURITY DEFINER checks pending.
- Existing critical recovery paths remain Draft: #318 preferred backup SQL correction (#315 preserved; same corrected migration file blob proven in prior source audit), #317 Cashfree provider-order fail-closed guard, #316 owner-bootstrap hardening. No recovery merge performed.
- Blockers: 48 development-only commits; exact-head CI/test evidence absent; 41 migration files inventoried but ordered PostgreSQL replay/rollback and catalog validation absent; #316/#317/#318 validation; 162 alternative branches remain; workflow/deployment-boundary changes need review.
- Safety: no merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase access/write, deployment, payment, DNS or secret changes.


## Fresh baseline audit — 2026-12-17 12:24 IST

- Repository inventory refreshed through terminal pagination: **330 unique branches** (100 + 100 + 100 + 30; page 5 empty). Candidate excluded leaves **329 alternatives**.
- Pull-request inventory refreshed through REST pagination: **288 open** (100 + 100 + 88; next page empty) and **32 closed** (32; next page empty), **320 total**. This corrects the prior closed-state breakdown: the API's closed state does not itself distinguish merged from unmerged; the earlier 20 merged / 12 unmerged split is not re-derived in this run.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; exact live branch HEAD and PR #321 head: `5f821cc638681deeea8a24c79d0cb3ee1d82163d`.
- PR #321: Open/Draft, base `development`, 380 commits, 202 changed files, mergeable=false. Existing PR reused; no duplicate PR created.
- Candidate vs `main`: **380 ahead / 1 behind**. Candidate vs `development`: **380 ahead / 48 behind**. Both comparisons share merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; each reports 202 changed paths (35 SQL paths and 79 test/spec-named paths in the compare response).
- Exact-head CI at `5f821cc638681deeea8a24c79d0cb3ee1d82163d`: combined status list **0**; push workflow runs **0**; pull_request workflow runs **0**. Fresh full tests/build/lint were not run. PostgreSQL 17 ordered replay and rollback not run.
- Cumulative alternative comparison register: **175/329** (prior recorded 167 plus this run's 8); **154 remain**. This is ancestry/path comparison progress, not complete semantic uniqueness accounting.
- This run compared eight previously unlisted branches (all share merge base `b714c7a...`):
  - `codex/ai-credit-ledger-fail-closed-20261127`: 235 ahead / 380 behind; 132 paths, 19 SQL, 50 test/spec.
  - `codex/ai-credit-ledger-month-validation-20261129-r1`: 411/380; 149 paths, 17 SQL, 57 test/spec.
  - `codex/ai-credit-owner-approved-refunds`: 274/380; 64 paths, 5 SQL, 24 test/spec.
  - `codex/ai-credit-purchased-admin-spend-order`: 269/380; 65 paths, 6 SQL, 23 test/spec.
  - `codex/ai-credit-reservation-backup-quiescence`: 128/380; 116 paths, 15 SQL, 43 test/spec.
  - `codex/ai-credit-reservation-lifecycle`: 165/380; 52 paths, 3 SQL, 18 test/spec.
  - `codex/ai-credit-reservation-refresh-20261127`: 189/380; 126 paths, 17 SQL, 47 test/spec.
  - `codex/ai-interview-evidence-summaries`: 144/380; 42 paths, 4 SQL, 13 test/spec.
- Provisional exception grouping for this batch: **critical review** — ledger fail-closed, month validation, owner-approved refunds, purchased/admin spend ordering, reservation backup quiescence and reservation lifecycle; **useful** — reservation refresh and interview evidence summaries; **duplicate/superseded** — no exact patch/blob equivalence proven; **conflict/blocked** — six AI-credit/reservation branches overlap ledger/reservation migration and Worker paths and need dependency/order review; **irrelevant/obsolete** — none certified.
- Migration Audit & Fix gates remain: choose and validate one backup correction (#318 preferred review path; #315 preserved), validate owner-bootstrap #316 and Cashfree order-reference #317, run disposable PostgreSQL 17 replay/rollback, RLS/ACL and SECURITY DEFINER catalog checks. No migration execution in this run.
- No merges, direct pushes to main/development, force-pushes, branch deletions, Production/shared Supabase writes, deployments, payment, DNS or secrets changes.


## Final SHA reconciliation — 2026-12-17 12:24 IST

The first audit note above records application-source snapshot `5f821cc638681deeea8a24c79d0cb3ee1d82163d`. The two audit-document commits then advanced the branch/PR head to `2f9d21476cc1a4c8aeaaa1e94c3dd498411e80e0`; these commits only update the handoff and exception ledger. At that intermediate documentation head, main was 382 ahead/1 behind and development 382 ahead/48 behind, same merge base `b714c7a...`, 202 paths (35 SQL, 79 test/spec paths). The handoff correction itself is another documentation-only commit; PR #321 is re-pinned to the final live ref after this commit. Exact-head status/workflow checks at the intermediate head: 0 combined statuses, 0 push runs, 0 pull_request runs. No test/build/lint or SQL replay was run.

The 330-branch inventory and 320-PR pagination results, 175/329 comparison register and eight-branch AI-credit batch above remain the audit evidence. The earlier 20-merged/12-closed-unmerged split is not re-certified here; the current REST census directly establishes 288 open and 32 closed PRs. Do not infer merged state solely from closed state.


## Automation run 11 — fresh connected-GitHub verification, 2026-12-17 13:25 IST

- Repository branch pagination returned 330 branches across 100 + 100 + 100 + 30; terminal page empty. Candidate excluded leaves 329 alternatives.
- PR inventory: connector search did not return a PR listing (the open query surfaced issue #281; closed query empty). Therefore 320 remains the last complete census (288 open + 32 closed), **not freshly re-certified**. PR #321 was directly fetched and is Open/Draft, base `development`, head branch `codex/recruitos-clean-consolidation-20261129`; its body still pins exact head `4cd8c8957fd086c49d1f6c2366c2abc2fd1c68f7`, 383 commits, 202 changed files, mergeable=false.
- Current live candidate self-compare resolves exact branch HEAD: `4cd8c8957fd086c49d1f6c2366c2abc2fd1c68f7`. Candidate vs main: **383 ahead / 1 behind**; vs development: **383 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; both compare responses report 202 changed paths.
- Eight additional alternative comparisons against the exact candidate HEAD:
  - `codex/core-candidate-consent-guard`: 854 ahead / 573 behind; 103 changed paths, 26 SQL, 22 test/spec; merge base `49da3a27bcbf6578707fc375585223d3f5024480`.
  - `codex/core-candidate-consent-ledger-atomic`: 86/383; 21 paths, 1 SQL, 6 tests; base `b714c7a...`.
  - `codex/core-candidate-cv-retention-api-guard`: 43/383; 16 paths, 0 SQL, 3 tests; base `b714c7a...`.
  - `codex/core-candidate-document-ledger`: 225/383; 47 paths, 7 SQL, 14 tests; base `b714c7a...`.
  - `codex/core-candidate-profile-relational-ledger`: 141/383; 37 paths, 4 SQL, 11 tests; base `b714c7a...`.
  - `codex/core-candidate-registry-owner-filters-20261127`: 183/383; 43 paths, 6 SQL, 14 tests; base `b714c7a...`.
  - `codex/core-candidate-registry-paginated-read`: 175/383; 43 paths, 6 SQL, 14 tests; base `b714c7a...`.
  - `codex/core-candidate-registry-relational`: 1355/573; 180 paths, 43 SQL, 49 tests; merge base `49da3a27...`.
- Cumulative ancestry/path comparison register: **183/329 (55.6%); 146 alternatives remain**. This is not complete semantic uniqueness accounting. Provisional critical-review: consent guard/ledger, retention authorization, document ledger and registry authorization. Useful: profile relational ledger and paginated reads. Conflict/blocked: consent guard and registry relational use distinct `49da3a27...` ancestry; six other branches share `b714c7a...`; overlapping registry SQL must be dependency-reviewed. No new exact patch-equivalence or obsolete finding is asserted.
- Exact candidate-head CI: push workflow runs **0**; pull_request workflow runs **0**. No fresh full tests/build/lint or PostgreSQL 17 replay/rollback performed.
- Existing PR #321 remains Open/Draft, target development, mergeable=false. Keep Draft; do not create a duplicate PR.
- Blockers: 48 development-only commits; no exact-head CI/test evidence; 41 migration files inventoried but ordered PostgreSQL replay/rollback and RLS/ACL/SECURITY DEFINER catalog checks absent; validate #316/#317/#318; 146 alternative comparisons and semantic reconciliation remain.
- Safety: no merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secret/configuration change.


## Automation run 11 — fresh connected-GitHub audit (2026-12-17 14:24 IST)

- Repository metadata confirms `main` is the default branch. Full branch pagination completed: **330 branches** across five pages (100+100+100+30+terminal empty); candidate excluded leaves **329 alternatives**.
- PR #321 was directly fetched: Open/Draft, base `development`, head branch `codex/recruitos-clean-consolidation-20261129`, exact HEAD `d4dd12379d6694c9f5a2b33fee150838720a4b56`, 385 commits, 202 changed files, mergeable=false. Existing reviewable PR retained; no duplicate PR created.
- Candidate vs main: **385 ahead / 1 behind**; vs development: **385 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths. This is a path/ancestry comparison, not a proof that every feature is complete.
- Exact-head evidence at `d4dd12379d6694c9f5a2b33fee150838720a4b56`: combined status entries **0**; push workflow runs **0**; pull_request workflow runs **0**. No fresh full tests, build/lint, or PostgreSQL execution evidence.
- PR census: current open-PR search returned its **100-result cap**, so it does not establish the total open count. Closed search returned 32. Last complete census remains 320 total (288 open, 20 merged, 12 closed-unmerged); treat that as prior census, not newly re-certified.
- Eight newly recorded branch comparisons against exact candidate HEAD:
  - `codex/ai-resume-candidate-import-review`: 41 ahead / 385 behind; 15 paths; 0 SQL; 5 test/spec paths; merge base `b714c7a...`.
  - `codex/ai-resume-pdf-docx-extraction`: 17 / 385; 8 paths; 0 SQL; 2 test/spec; same base.
  - `codex/ai-resume-profile-evidence-validation`: 31 / 385; 11 paths; 0 SQL; 3 test/spec; same base.
  - `codex/ai-worker-legacy-fallback-guard-20261127`: 346 / 385; 210 paths; 44 SQL; 73 test/spec; same base.
  - `codex/api-rate-limit-recovery`: 7 / 399; 7 paths; 0 SQL; 2 test/spec; merge base `0cd97f2836372dc1ab495c0718feb73c46d7b749`.
  - `codex/atomic-backup-ai-ledger-import`: 161 / 385; 51 paths; 3 SQL; 16 test/spec; same base.
  - `codex/atomic-cv-retention-audit`: 33 / 385; 13 paths; 1 SQL; 3 test/spec; same base.
  - `codex/atomic-settings-store-audit-20261128-r11`: 528 / 385; 241 paths; 47 SQL; 84 test/spec; same base.
- The eight refs above were absent from the ledger's previously enumerated branch-ref set. Comparison register moves from **183 to 191 / 329** (58.1%); **138 alternatives remain**. This remains ancestry/path accounting only; semantic uniqueness and complete branch coverage are not certified.
- Provisional triage: Critical review—legacy fallback guard, atomic backup/AI-ledger import, atomic settings-store audit, CV retention audit. Useful—resume import, PDF/DOCX extraction and profile evidence; rate-limit recovery requires separate API/security review. Duplicate/superseded—none newly proven by exact patch/blob equivalence. Conflict/blocked—legacy fallback and atomic settings/backup branches contain substantial SQL overlap; reconcile migration ordering and ownership before recovery. Irrelevant/obsolete—none certified.
- Existing migration blockers remain: #318 preferred backup correction (#315 preserved; exact migration-file equivalence previously established only for that file); #317 Cashfree missing-order-reference guard; #316 owner-bootstrap hardening. PostgreSQL 17 ordered replay/rollback, RLS/FORCE RLS, grants and SECURITY DEFINER checks remain unverified.
- PR #321 contains a Cloudflare bot comment recording a Preview deployment for commit `d4dd123...` on 2026-12-17 07:57 UTC. This is an external Git-integration preview event, not an action executed by this audit. No deployment was initiated here; production/shared systems were not accessed.
- No merge, direct push to `main`/`development`, force-push, branch deletion, database write, payment, DNS or secrets change.


## Scheduled baseline and migration audit — 2026-12-17 14:27 IST

Repository: `recruitosapp-collab/RecruitOS`.

### Fresh inventory
- Branch REST pagination: 100 + 100 + 100 + 30 + empty page = **330 branches**.
- Pull-request REST pagination: 100 + 100 + 100 + 20 + empty page = **320 PRs** (288 open, 32 closed; closed PRs not reclassified as merged/unmerged in this run).
- Candidate: `codex/recruitos-clean-consolidation-20261129`, live HEAD at inventory time `5a50d44485abc96d04578f5c7211f2e35004c63d`.
- PR #321: Open, Draft, unmerged, mergeable=false; base `development` at `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; PR metadata reports 387 commits and 202 changed files. Link: https://github.com/recruitosapp-collab/RecruitOS/pull/321.
- Main comparison: 387 ahead / 1 behind; Development: 387 ahead / 48 behind; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths, including 33 migration paths in the main comparison.

### Exact-head checks
- Candidate commit status endpoint: `pending`, with zero status contexts.
- Candidate Actions workflow-run query for exact SHA `5a50d44485abc96d04578f5c7211f2e35004c63d`: zero runs.
- No candidate build, test, or lint was executed in this run. Do not certify the candidate as buildable.
- Candidate package scripts are `npm test`, `npm run lint`, and `npm run build`; dependencies include Vite 8 and oxlint. No local execution was performed.

### Current SQL migration tree
- Candidate commit tree `e25c1f4f2b1489389ae79f135f88566a26a9685a`: recursive tree 289 entries, not truncated.
- 41 SQL migration paths under `supabase/migrations/`; all have unique 14-digit version prefixes and are lexicographically ordered. Tree-level blob SHAs were enumerated. A complete individual fetch-back of all 41 SQL contents was not completed in this run; do not claim 41/41 content verification.
- The candidate Backup/Restore migration blob remains `2e6f692a29a40898e353e6806f6fb4fea2508118`. Direct source fetch confirms the unterminated `creditsDelta` regex and duplicated SQL tail. SQL parser/PostgreSQL execution was not run.
- Candidate Owner Bootstrap migration blob `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a` contains one SECURITY DEFINER function with `search_path = public, pg_temp`; security review and catalog-level validation remain required.

### Selective exceptions compared to exact candidate HEAD
- Backup correction branch `codex/backup-restore-fix-current-integration-20261215`: 4 ahead / 141 behind; 3 changed paths. Its corrected migration blob is `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`, 13,715 bytes; direct fetch shows the malformed regex absent and a single function/privilege tail. Recover the migration file only after PostgreSQL validation; preserve the source branch and PR #318.
- Owner hardening branch `codex/owner-bootstrap-search-path-hardening-20261214`: 6 ahead / 141 behind; 2 changed paths, including forward migration `20261214130000_recruitos_owner_bootstrap_search_path_hardening.sql`. Preserve as a forward-migration exception; validate dependency order and grants before recovery.
- No branch merge or migration execution was performed.

### Parallel All-Branch Consolidation coordination
- Latest completed ledger retrieved from task `RecruitOS Fast Baseline Consolidation`: 191/329 alternative branches compared; 138 remaining. Its eight newly recorded comparisons are already represented in this handoff; do not double-count them. This run independently rechecked the backup and owner exception comparisons above.

### Deployment and safety
- Candidate workflow diff shows Cloudflare production deployment is manual `workflow_dispatch`, gated to `main` with explicit confirmation; stable Preview deployment is also `workflow_dispatch` only. No deployment was triggered by this audit.
- No PR was created, merged, closed, or retargeted. No direct push to main/development, force-push, branch deletion, database write, production/shared Supabase access, DNS, secrets, or payment setting change occurred.

### Remaining blockers
- Exact candidate CI/build/test/lint evidence absent.
- PostgreSQL 17 ordered replay, dependency closure, syntax, idempotency, RLS/FORCE RLS, effective grants, tenant-isolation tests, SECURITY DEFINER/search_path review, and rollback/replay remain unverified.
- 48 Development-only commits remain to reconcile; 138 alternative branches remain in the parallel exception-accounting ledger.
- Keep PR #321 Draft and unmerged until these gates are evidenced.


## Scheduled baseline and migration audit — 2026-12-17 15:33 IST

Repository: `recruitosapp-collab/RecruitOS`.

### Fresh GitHub inventory
- Repository metadata confirms `main` is the default branch and the connected account has repository push permission.
- Branch pagination: 100 + 100 + 100 + 30 + terminal empty cursor = **330 branches** (329 alternatives excluding the baseline candidate).
- Pull-request REST pagination: 100 + 100 + 100 + 20 = **320 PRs**; exact state aggregation: **288 open, 32 closed, 20 merged, 12 closed-unmerged**.
- Existing PR #321 fetched directly: Open, Draft, target `development`, head branch `codex/recruitos-clean-consolidation-20261129`, exact latest PR HEAD `6666acfab3c9ac2278bd49821405639bd369ebd6`, 388 commits, 202 changed files, mergeable=false. PR URL: https://github.com/recruitosapp-collab/RecruitOS/pull/321.

### Candidate and comparison
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`.
- Exact current PR/branch HEAD at inspection: `6666acfab3c9ac2278bd49821405639bd369ebd6`.
- PR description identifies application-source comparison snapshot `5a50d44485abc96d04578f5c7211f2e35004c63d`; the current head also includes audit-document commits.
- Compare at exact PR HEAD: main **388 ahead / 1 behind**; development **388 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths, including 33 migration paths and 79 test/spec-named paths.
- This remains the coverage-leading provisional candidate, not certified buildable. Main remains the stronger verified CI reference.

### Exact-head CI
- Application-source SHA `5a50d44485abc96d04578f5c7211f2e35004c63d`: push workflow runs **0**, pull_request workflow runs **0**, combined status entries **0**.
- Latest PR/documentation head `6666acfab3c9ac2278bd49821405639bd369ebd6`: pull_request workflow runs **0**.
- No fresh local build, test suite, or lint was run.

### SQL migration inventory and source fetch
- Recursive tree at `6666acfab3c9ac2278bd49821405639bd369ebd6`: **289 entries**, `truncated=false`, **41** SQL migrations.
- All 41 migration filenames have unique 14-digit version prefixes and are lexicographically ordered; duplicate versions **0**.
- Individual `fetch_file` verification completed for **30/41** files; all 30 returned blob SHAs exactly matched their recursive-tree blob SHAs. The remaining 11 individual fetches were not completed in this run; do not claim 41/41 individual content verification.
- Candidate Backup/Restore migration `20261130150000_recruitos_backup_restore_atomic.sql`: blob `2e6f692a29a40898e353e6806f6fb4fea2508118`. Direct fetch confirms unterminated `creditsDelta` regex and duplicated SQL tail.
- Corrected alternative from `codex/backup-restore-fix-current-integration-20261215`: blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`, 13,715 bytes; one function definition; malformed regex absent. Keep PR #318 as the selective recovery source; preserve PR #315 and its branch.
- Owner Bootstrap forward-hardening migration from `codex/owner-bootstrap-search-path-hardening-20261214`: blob `b2cbe911c3787515656910e16d7b215928f9a3dc`; source contains SECURITY DEFINER, `search_path = pg_catalog, pg_temp`, privilege revocation and service_role execution grant. Dependency/replay validation remains pending.
- PostgreSQL syntax parsing, ordered replay, dependency closure, RLS/FORCE RLS, effective grants, tenant isolation, idempotency/concurrency, SECURITY DEFINER catalog review, and rollback/replay were **not run**. No local PostgreSQL environment was used.

### Parallel All-Branch Consolidation
- Retrieved the other task's latest completed ledger: **191/329** alternatives compared; **138** remaining. That task's latest run was marked in_progress at inspection time. Do not double-count its comparisons as this run's work.
- No additional semantic branch reconciliation is claimed in this run.

### Integration and safety
- Keep PR #321 Open/Draft and unmerged. No duplicate PR was created.
- No merge, direct push to `main` or `development`, force-push, branch deletion, deployment, Production/shared Supabase access/write, DNS, secrets, or payment configuration change.
- The only repository write in this run is this handoff documentation update on the existing candidate branch. Source branches and PRs are preserved.

### Remaining blockers
- 11 of 41 migration contents still need individual fetch-back SHA verification.
- Exact candidate CI/build/test/lint evidence is absent.
- Backup/Restore candidate SQL remains malformed; corrected PR #318 migration requires disposable PostgreSQL validation.
- Owner Bootstrap and Cashfree security exceptions require regression validation.
- 48 Development-only commits remain divergent.
- 138 alternative branches remain in the parallel exception-accounting ledger.
- Keep PR #321 Draft until the above gates are evidenced.


## Scheduled baseline consolidation refresh — 2026-12-17 15:33 IST

### Live repository inventory and candidate
- Full branch REST pagination: 100 + 100 + 100 + 30 + empty terminal page = **330 branches**; candidate excluded leaves **329 alternatives**.
- Full Pull Request REST pagination: 100 + 100 + 100 + 20 + empty terminal page = **320 PRs**: 288 open, 20 merged, 12 closed unmerged.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; live HEAD at refresh: `6666acfab3c9ac2278bd49821405639bd369ebd6`. The latest commit's parent is `5a50d44485abc96d04578f5c7211f2e35004c63d` and the commit diff is handoff-documentation-only; use the parent as the application-source comparison snapshot for this audit.
- Compare application snapshot `5a50d44485abc96d04578f5c7211f2e35004c63d`: main **388 ahead / 1 behind**; development **388 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; **202 changed paths**, including 35 SQL paths and 79 test/spec-named paths in the compare response.
- PR #321 is still Open/Draft, base `development`, head exactly `6666acfab3c9ac2278bd49821405639bd369ebd6`, 388 commits, 202 changed files, mergeable=false. Keep Draft. https://github.com/recruitosapp-collab/RecruitOS/pull/321

### Exact-head validation
- Candidate exact live HEAD `6666acfab3c9ac2278bd49821405639bd369ebd6`: combined status entries **0**; pull_request workflow runs **0**; push workflow runs **0**.
- Package scripts verified from candidate: `npm test` = `node --test server/*.test.js worker.test.js worker-api/*.test.js`; `npm run lint` = `oxlint`; `npm run build` = `vite build`. These commands were **not executed** in this run. No current-head test/build/lint pass is claimed.
- PostgreSQL 17 ordered migration replay/rollback, RLS/FORCE RLS, grants, tenant isolation and SECURITY DEFINER catalog validation remain unrun.

### Eight additional alternative comparisons
All eight were compared against application snapshot `5a50d44485abc96d04578f5c7211f2e35004c63d`; each was absent by exact branch name from the previous exception ledger. Seven share merge base `b714c7a...`; two use a separate `49da3a27...` ancestry cluster (atomic vendor-session revocation and registry search-path hardening).

| Alternative branch | Ahead | Behind | Changed paths | SQL | Test/spec paths | Provisional classification |
|---|---:|---:|---:|---:|---:|---|
| `codex/atomic-vendor-partner-session-revocation-20261127` | 839 | 578 | 111 | 36 | 23 | Critical review; separate ancestry/security stack |
| `codex/candidate-consent-ledger-worker-parity-20261128` | 496 | 388 | 241 | 53 | 93 | Critical review; consent and Worker parity |
| `codex/cashfree-refund-raw-body-signature-tests-20261202-r1` | 757 | 388 | 263 | 45 | 101 | Critical review; webhook signature/payment integrity |
| `codex/cashfree-webhook-hardening-current-data-migration-20261129-r1` | 396 | 388 | 180 | 28 | 59 | Critical review; webhook and migration hardening |
| `codex/core-candidate-retention-owner-guard-20261127` | 147 | 388 | 37 | 4 | 11 | Critical review; candidate retention/ownership |
| `codex/core-candidate-submission-pipeline-atomic` | 117 | 388 | 28 | 1 | 8 | Useful/critical dependency review; submission lifecycle |
| `codex/core-registry-search-path-hardening-20261127` | 1300 | 578 | 174 | 42 | 46 | Critical review; separate ancestry/SQL security stack |
| `codex/data-migration-security-hardening-20261128-r1` | 579 | 388 | 172 | 18 | 67 | Critical review; migration authorization/integrity |

- New batch classification: critical review 7; useful/dependency review 1; exact duplicate/superseded 0 proven; conflict/blocked 2 distinct ancestry-stack flags (overlap with critical review); irrelevant/obsolete 0 certified.
- Cumulative comparison register: **199/329 (60.5%); 130 remain**. This is ancestry/path accounting only, not semantic unique-change completion. Ahead counts are not a completeness ranking. No exact patch-equivalence claims were made.

### PR and migration coordination
- PR #321 is the existing reviewable baseline PR; no duplicate baseline PR was created.
- Existing migration/security review paths remain: #318 preferred backup correction (#315 preserved); #317 Cashfree provider-order guard; #316 owner-bootstrap hardening. No merges or migration execution.
- The eight new branches contain overlapping consent, Cashfree webhook/refund, candidate lifecycle, session-revocation and data-migration stacks. Do not cherry-pick as a batch. Reconcile dependency and migration order first; defer recovery until candidate CI and disposable PostgreSQL validation are working.

### Safety and blockers
- No merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.
- Blockers: 48 development-only commits; no exact-head CI runs/status contexts; tests/build/lint not executed; PostgreSQL replay/rollback and security catalog checks absent; #316/#317/#318 regression validation pending; 130 alternative branches remain to compare and semantic-account.
- Keep PR #321 Draft and unmerged.


## Fresh connected-GitHub automation audit — 2026-12-17 16:24 IST
- Repository: `recruitosapp-collab/RecruitOS`; branch inventory freshly paginated to terminal empty page: **330 branches**, including candidate and **329 alternatives**.
- Latest live candidate branch/PR #321 head re-read by branch self-compare: `12b72759c28689ad871667afa48ca398063b295d`. PR #321 is Open/Draft, base `development`, mergeable=false, 391 commits, 202 changed files. Keep Draft.
- Candidate comparison against main: **391 ahead / 1 behind**; against development: **391 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Compare response includes deployment-workflow changes; dedicated deployment-boundary review remains required.
- Fresh PR inventory: open search returned 100 (connector/search cap); closed search returned 32. The prior complete census remains 320 (288 open, 20 merged, 12 closed-unmerged), but this run did not freshly enumerate all open PR pages. PR #321 and #315–#318 were directly inspected; #321 Open/Draft, #318/#317/#316/#315 Open/Draft and target candidate branch.
- Eight additional previously-unlogged branches compared to application-source snapshot `5a50d44485abc96d04578f5c7211f2e35004c63d`: core client CRM relational ledger (1161 ahead/577 behind, 148 paths, 34 SQL, 36 tests; merge base `49da3a27...`); collection follow-up event log (965/577, 118 paths, 26 SQL, 28 tests; `49da3a27...`); collection receipt audit lifecycle (941/577, 113 paths, 26 SQL, 26 tests; `49da3a27...`); interview consent conflict guards (116/387, 20 paths, 0 SQL, 5 tests; `b714c7a...`); interview lifecycle validation (874/577, 105 paths, 26 SQL, 23 tests; `49da3a27...`); interview relational atomic (133/387, 32 paths, 2 SQL, 10 tests; `b714c7a...`); interview scheduling audit (104/387, 20 paths, 0 SQL, 5 tests; `b714c7a...`); issued-invoice integrity guard (1082/577, 130 paths, 30 SQL, 31 tests; `49da3a27...`). Ahead counts are not quality rankings; changed-path overlap is not semantic equivalence.
- Cumulative ancestry/path comparisons: **207/329 (62.9%)**, **122 alternatives remain**. This is not complete semantic unique-change accounting.
- Provisional exception grouping for this batch: critical review—client CRM persistence, collection event/receipt audit, interview lifecycle/consent and issued-invoice integrity; useful/dependency review—interview scheduling/relational enhancements; duplicate/superseded—0 newly proven; conflict/blocked—two ancestry families (`49da3a27...` and `b714c7a...`) with overlapping collection/interview/invoice migrations; irrelevant/obsolete—0 certified. Categories are review flags, not proven uniqueness counts.
- Exact current HEAD CI: `fetch_commit_workflow_runs` returned **0 pull_request runs and 0 push runs** for `12b72759...`. No fresh tests/build/lint executed. Previous candidate scripts: `npm test`, `npm run lint`, `npm run build`; not run this cycle. PostgreSQL 17 ordered replay/rollback, RLS/FORCE RLS, grants and SECURITY DEFINER checks remain pending.
- Migration coordination: retain #318 as preferred backup SQL review path and #315 as preserved alternative; #317 Cashfree provider-order guard and #316 owner-bootstrap hardening remain Draft. No migration execution or recovery merge.
- Blockers: 48 development-only commits; zero exact-head workflow runs; no fresh full test/build/lint; PostgreSQL replay/rollback/security catalog checks pending; #316/#317/#318 regression validation pending; 122 alternatives remain for comparison and semantic accounting; workflow/deployment-boundary review required.
- Safety: no merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secret/configuration change.


## Fresh connected-GitHub audit — 2026-12-17 17:26 IST
- Repository: `recruitosapp-collab/RecruitOS`; live default branch `main`; repository is public; connected organization account has admin/maintain/push permissions.
- Branch inventory: pages 1–4 returned 100 + 100 + 100 + 30; terminal cursor `MzMw` followed by empty page; **330 branches total**, including main, development and candidate.
- PR inventory: direct REST pagination returned open pages 100 + 100 + 88 = **288 open**; closed page returned **32**, of which **20 merged** and **12 closed unmerged**; total **320 PRs**. PR #321 directly re-read: Open, Draft, base `development`, head `e358d82e39b3a5bb4680ff769948417a9df88cee`, 393 commits, 202 changed files, mergeable=false. Existing PR retained; no duplicate PR created.
- Candidate: `codex/recruitos-clean-consolidation-20261129`, exact HEAD `e358d82e39b3a5bb4680ff769948417a9df88cee`. Main `c2c47cbd062e3427bb21c05bebce2554c35290d6`; Development `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`. Comparison: main **393 ahead / 1 behind**; development **393 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Candidate recursive tree at this exact HEAD: 289 entries, `truncated=false`, 41 SQL migration files, timestamp ordering ascending, 0 duplicate 14-digit versions. All **41/41 individual migration files fetched**; every fetched blob SHA exactly matched the recursive tree entry (0 mismatches).
- Critical defect re-confirmed in `supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql`, blob `2e6f692a29a40898e353e6806f6fb4fea2508118`, 19,282 bytes: malformed unterminated regex for `creditsDelta`; source includes a duplicated SQL tail. Corrected alternative on `codex/backup-restore-fix-current-integration-20261215`: blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`, 13,715 bytes; malformed regex absent and one function definition. Keep #318 as preferred correction review; preserve #315. No migration applied.
- Owner hardening alternative `codex/owner-bootstrap-search-path-hardening-20261214`: migration blob `b2cbe911c3787515656910e16d7b215928f9a3dc`, 6,431 bytes; source includes restricted `pg_catalog, pg_temp` search_path and privilege revocations/service-role grant. Candidate's existing owner bootstrap function uses `SECURITY DEFINER` and `search_path = public, pg_temp`; forward migration requires ordered disposable-DB validation.
- Exact candidate SHA workflow evidence: pull_request runs **0**, push runs **0**, combined status entries **0**. Fresh tests/build/lint not run. Candidate workflow files inspected: CI and Quality trigger on pull_request; Production deploy is workflow_dispatch and restricted to main with explicit confirmation; stable Preview deploy is workflow_dispatch and restricted to this candidate branch. No deployment dispatched.
- Three selective exception comparisons against this candidate: Backup fix 4 ahead/147 behind/3 paths (handoff, audit evidence, one SQL migration); Owner hardening 6/147/2 paths (handoff, one forward SQL migration); Cashfree order-reference guard 3/147/3 paths (handoff, Worker route, regression test). All three share merge base `170be91318aefc710859b38461ea705fb9a88795`. Recover only the migration/route/test payloads after dependency and replay validation; do not merge whole branches.
- Parallel All-Branch Consolidation latest published ledger remains **207/329 compared; 122 alternatives remaining**. This run adds three focused current-head comparisons above; do not claim complete semantic uniqueness or branch reconciliation.
- SQL dependency closure, parser/PostgreSQL syntax certification, PostgreSQL 17 ordered replay, rollback/replay, RLS/FORCE RLS, effective grants, tenant isolation and idempotency/concurrency remain **not run / not certified**. This execution did not run Node tests, build or lint.
- Safety: no merge, direct push to main/development, force-push, branch deletion, deployment, database write, shared Supabase/Production access, DNS, secrets or payment-setting change. Existing source branches, PRs and audit artifacts preserved. Keep #321 Draft and unmerged.


## Fresh connected-GitHub baseline audit — 2026-12-17 17:33 IST (automation run 11)
- Live repository: public; default branch `main`; connected account has admin/maintain/push permission. Branch search pages returned 100 + 100 + 100 + 30 and terminal empty page: **330 branches**, including candidate/main/development; **329 alternatives**.
- PR REST pagination: open pages 100 + 100 + 88 = **288 open**; closed page = **32**; total **320**. Closed PRs split: **20 merged / 12 closed unmerged**. PR #321 directly fetched: Open/Draft, base `development`, **395 commits**, **202 changed files**, `mergeable=false`, exact head `a1d0f2ea6b87af6fc6c0f401d2e44402dea069b4`.
- Candidate: `codex/recruitos-clean-consolidation-20261129`, exact live HEAD `a1d0f2ea6b87af6fc6c0f401d2e44402dea069b4`. This latest commit changes only `docs/RECRUITOS_BASELINE_EXCEPTION_LEDGER_20261216.md`; application-source snapshot remains `e358d82e39b3a5bb4680ff769948417a9df88cee`. Candidate vs main: **395 ahead / 1 behind**; vs development: **395 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; **202 changed paths**, 35 SQL paths and 79 test/spec-named paths in the comparison response.
- Exact current HEAD validation: combined status entries **0**; push workflow runs **0**; pull_request workflow runs **0**. No fresh Node tests, build, lint, PostgreSQL replay or rollback run. These are absent checks, not passes.
- Eight previously unrecorded alternative refs directly compared to the candidate; all share merge base `b714c7a...`: (1) atomic team store audit 468 ahead/395 behind, 233 paths, 46 SQL, 81 test paths; (2) atomic workspace store audit 535/395, 246 paths, 49 SQL, 85 tests; (3) backup export quiescence budget 244/395, 182 paths, 40 SQL, 63 tests; (4) backup restore compensation completeness 143/395, 108 paths, 11 SQL, 40 tests; (5) backup route fail-closed/no-legacy-fallback 132/395, 108 paths, 11 SQL, 40 tests; (6) billing entitlement fail-closed guards 12/395, 5 paths, 0 SQL, 1 test; (7) billing invoice payment source registry 32/395, 20 paths, 4 SQL, 5 tests; (8) billing invoice registry read UI/current data migration 447/395, 206 paths, 34 SQL, 70 tests. Ahead counts are not quality rankings; overlap does not prove semantic equivalence.
- Cumulative comparison register: **215/329 (65.3%); 114 alternatives remain** (207 previous tracked + 8 newly compared). Semantic uniqueness is not complete.
- New provisional exception classifications: critical review 7 (team/workspace atomic stores; backup export quiescence, compensation and fail-closed routing; entitlement fail-closed; invoice payment-source registry); useful/dependency review 1 (invoice registry read UI/data migration); exact duplicates proven 0; conflict/blocked 3 overlapping store/backup/billing migration families (flags overlap the branch classifications); irrelevant/obsolete 0 certified.
- Migration coordination: preserve #315/#318 competing backup fixes; #318 remains preferred review path. #316 owner-bootstrap and #317 Cashfree provider-order guards remain pending validation. No migration executed. Ordered PostgreSQL 17 replay/rollback, RLS/FORCE RLS, effective grants, SECURITY DEFINER, atomic-store concurrency and backup restore compensation are not certified.
- Blockers: 48 development-only commits; no exact-head CI/workflow evidence; fresh tests/build/lint not run; PostgreSQL replay/rollback and security catalog checks pending; #316/#317/#318 validation pending; 114 alternatives remain for comparison and semantic accounting; review Cloudflare deployment workflow boundary.
- Keep PR #321 Draft and unmerged. No merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


## Fresh connected-GitHub baseline audit — 2026-12-17 18:24 IST (scheduled run 11)
- Live branch inventory: search pagination returned 100 + 100 + 100 + 30 branches, followed by an empty terminal page: **330 branches** total, including candidate; **329 alternatives**. Candidate branch `codex/recruitos-clean-consolidation-20261129`.
- Fresh PR search: open query returned 100 results (search cap reached); closed query returned 32. Therefore this run does **not** freshly establish a complete PR total. Prior terminal REST census recorded 288 open + 32 closed = 320; treat that as last complete census, not a new complete enumeration. PR #321 directly fetched: Open/Draft, base `development`, head SHA `e1f17e25b40a1433073a8c69a9f1d8d1da5bf17e`, 397 commits, 202 changed files, mergeable=false.
- Candidate exact HEAD: `e1f17e25b40a1433073a8c69a9f1d8d1da5bf17e`. Its commit diff is documentation-only; parent/application comparison snapshot: `e358d82e39b3a5bb4680ff769948417a9df88cee`. Candidate vs main: **397 ahead / 1 behind**; vs development: **397 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths, including 35 SQL paths in the compare response. Candidate remains the coverage-leading inspected baseline, not a release-certified baseline.
- Exact current HEAD checks: combined status entries **0**; pull_request workflow runs **0**; push workflow runs **0**. No fresh full tests/build/lint were executed. PostgreSQL 17 replay/rollback and RLS/ACL/SECURITY DEFINER catalog validation remain pending.
- Eight additional branches compared against application snapshot `e358d82e39b3a5bb4680ff769948417a9df88cee`:
  1. `codex/core-offer-document-completion-guard`: 912 ahead / 583 behind; 111 changed paths; 26 SQL; 25 test/spec-named paths; merge base `49da3a27bcbf6578707fc375585223d3f5024480`.
  2. `codex/core-offer-document-lifecycle`: 75 / 393; 21 paths; 0 SQL; 6 test/spec paths; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
  3. `codex/core-payment-allocation-atomic-ledger`: 1069 / 583; 130 paths; 30 SQL; 31 test/spec paths; merge base `49da3a27bcbf6578707fc375585223d3f5024480`.
  4. `codex/core-placement-guarantee-relational-atomic`: 172 / 393; 38 paths; 3 SQL; 14 test/spec paths; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
  5. `codex/core-placement-lifecycle-validation`: 835 / 583; 101 paths; 26 SQL; 21 test/spec paths; merge base `49da3a27bcbf6578707fc375585223d3f5024480`.
  6. `codex/core-recruiter-incentive-ledger-atomic`: 228 / 393; 47 paths; 4 SQL; 19 test/spec paths; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
  7. `codex/core-recruiter-incentive-validation`: 818 / 583; 99 paths; 26 SQL; 20 test/spec paths; merge base `49da3a27bcbf6578707fc375585223d3f5024480`.
  8. `codex/core-requirement-registry-relational-ledger`: 1279 / 583; 170 paths; 40 SQL; 45 test/spec paths; merge base `49da3a27bcbf6578707fc375585223d3f5024480`.
- Cumulative ancestry/path comparison register: **223/329 (67.8%); 106 alternatives remain**. This is comparison coverage, not completed semantic uniqueness accounting. Ahead counts and path overlap do not prove quality or equivalence.
- Provisional review grouping for this batch: critical review 6 (payment allocation, placement guarantee/lifecycle, incentive ledger/validation, requirement registry); useful/dependency review 2 (offer-document completion/lifecycle). Duplicate/superseded exact proofs 0; conflict/blocked ancestry families 2 (`49da3a27...` and `b714c7a...`), overlapping critical items; irrelevant/obsolete certified 0. These are triage flags, not a claim that each full branch is uniquely missing.
- Migration coordination: keep #318 preferred backup correction and #315 preserved alternative; #316 owner-bootstrap and #317 Cashfree provider-order guards remain Open/Draft and unmerged. Live PR checks: #315 Open/Draft, #316 Open/Draft, #317 Open/Draft, #318 Open/Draft; each targets the candidate branch and reports mergeable=false. No migrations executed. Ordered PostgreSQL 17 replay/rollback, RLS/FORCE RLS, effective grants, SECURITY DEFINER checks, payment allocation/idempotency and offer/placement/incentive ledger invariants remain unverified.
- Blockers: 48 development-only commits; no exact-head workflow runs/status contexts; fresh tests/build/lint not run; PostgreSQL replay/rollback and security catalog checks pending; #315–#318 review/validation pending; 106 alternatives remain to compare and semantically account; Cloudflare deployment workflow boundary review remains required.
- Keep PR #321 **Open/Draft and unmerged**. No merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


## Scheduled audit refresh — 2026-12-17 18:26 IST

### Repository inventory (fresh GitHub REST pagination)
- Branches: **330**. Pages returned 100 + 100 + 100 + 30; a terminal cursor request returned no further branches. Candidate excluded: 329 alternatives.
- Pull requests: **320** from four REST pages (100 + 100 + 100 + 20). Classification derived from the complete page payloads: **288 open, 20 merged, 12 closed without merge**. This supersedes the earlier search endpoint's 100-open-result cap.
- Repository default branch: `main`; repository is active and connected account has admin/push/pull permissions.

### Candidate and integration PR
- Candidate: `codex/recruitos-clean-consolidation-20261129`.
- Exact current branch/PR #321 HEAD before this handoff-only update: `14db92d0861f90c51fcdef58667694f5130134da`.
- Its parent is `e1f17e25b40a1433073a8c69a9f1d8d1da5bf17e`; application-source snapshot remains `e358d82e39b3a5bb4680ff769948417a9df88cee`. The intervening commits are audit-documentation-only.
- Main comparison: **398 ahead / 1 behind**. Development comparison: **398 ahead / 48 behind**. Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`. Changed paths: **202**; 33 migration paths appear in the comparison diff and 79 paths have test/spec-like names.
- PR #321: Open, Draft, base `development`, 398 commits, 202 changed files, `mergeable=false`. Preserve Draft; do not create a duplicate integration PR.
- Exact current HEAD `14db92d...`: **0** pull_request workflow runs, **0** push workflow runs, **0** combined status contexts. No fresh application tests, build or lint run. Zero runs is not a passing CI result.

### Migration inventory and source findings
- Exact current HEAD Git tree: **289 entries**, `truncated=false`; **41** SQL migration files under `supabase/migrations/`.
- Filename version prefixes: 41 unique; duplicate versions: **0**; lexical filename ordering: ascending.
- This run enumerated the complete tree and fetched the two critical Backup/Restore source variants and Owner Bootstrap migration. It did not individually refetch all 41 file contents; do not describe this run as a fresh 41/41 blob re-fetch.
- Candidate Backup/Restore migration `20261130150000_recruitos_backup_restore_atomic.sql`: blob `2e6f692a29a40898e353e6806f6fb4fea2508118`, 19,282 bytes. The malformed unterminated `creditsDelta` regex is present.
- Corrected alternative on `codex/backup-restore-fix-current-integration-20261215`: same path blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`, 13,715 bytes. Source fetched; no PostgreSQL parser/replay was run. PR #318 remains Open/Draft and unmerged; #315 remains preserved as a competing correction.
- Candidate Owner Bootstrap migration blob: `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a`; source sets `search_path = public, pg_temp`. Forward-hardening alternative PR #316 remains Open/Draft and unmerged.
- No SQL dependency closure, syntax certification, RLS/FORCE RLS/effective grants, tenant-isolation, idempotency/concurrency, SECURITY DEFINER catalog, rollback or replay test was executed. No database was connected.

### Exception comparison refresh and coordination
- Rechecked the eight branches already recorded in the 18:24 comparison batch against the current candidate HEAD. This is a head-refresh, not eight new branch discoveries; cumulative alternative register remains **223/329**, with **106** not yet compared.
- Refreshed deltas (alternative ahead / behind; changed paths; SQL paths; test/spec paths):
  - `codex/core-offer-document-completion-guard`: 912 / 588; 111; 21; 25; merge base `49da3a27...`.
  - `codex/core-offer-document-lifecycle`: 75 / 398; 21; 0; 6; merge base `b714c7a...`.
  - `codex/core-payment-allocation-atomic-ledger`: 1069 / 588; 130; 23; 31; merge base `49da3a27...`.
  - `codex/core-placement-guarantee-relational-atomic`: 172 / 398; 38; 3; 14; merge base `b714c7a...`.
  - `codex/core-placement-lifecycle-validation`: 835 / 588; 101; 21; 21; merge base `49da3a27...`.
  - `codex/core-recruiter-incentive-ledger-atomic`: 228 / 398; 47; 4; 19; merge base `b714c7a...`.
  - `codex/core-recruiter-incentive-validation`: 818 / 588; 99; 21; 20; merge base `49da3a27...`.
  - `codex/core-requirement-registry-relational-ledger`: 1279 / 588; 170; 26; 45; merge base `49da3a27...`.
- These are ancestry/path deltas only; semantic uniqueness is not proven. Keep the `49da3a27...` and `b714c7a...` ancestry families separate pending dependency and migration-order review.
- The parallel **RecruitOS Fast Baseline Consolidation** task's latest completed result was independently read. It also records 223/329 comparisons, the same current candidate HEAD, and the same eight-branch batch. No duplicate comparison count was added.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI/build/test/lint evidence absent.
- 41-migration database replay, rollback/replay, dependency, RLS/ACL, tenant isolation, idempotency and SECURITY DEFINER/search_path certification remain outstanding.
- #315/#318 backup correction selection/replay, #316 Owner Bootstrap and #317 Cashfree regression review remain open.
- 106 alternative branches remain un-compared; existing comparisons still need semantic unique-change accounting.
- No merge, direct push to main/development, force-push, branch deletion, deployment, Production/shared Supabase write, DNS/secrets/payment configuration change, or shared database mutation was performed.


## Scheduled baseline audit — 2026-12-17 19:31 IST (fresh GitHub API run)

### Live repository census
- Repository metadata confirms default branch `main`, public, not archived; pushed_at `2026-12-17T12:58:37Z`.
- Branch REST pagination: pages 1–4 returned 100, 100, 100, and 30 entries respectively: 330 branches.
- Pull request REST pagination with state=all: pages 1–4 returned 100, 100, 100, and 20 entries: 320 PRs. Classification: 288 open, 32 closed. Earlier historical merged/unmerged split was not recomputed in this run.
- Candidate migration directory endpoint returned 41 `.sql` entries. The directory listing supplies per-file blob SHAs and sizes; this run did not individually re-fetch all 41 blobs.

### Candidate and integration review
- Provisional coverage leader remains `codex/recruitos-clean-consolidation-20261129`, exact branch HEAD `064f6280f5a20a4f52cc1927c58b075b72115994`.
- Main HEAD: `c2c47cbd062e3427bb21c05bebce2554c35290d6`; compare reports 399 ahead / 1 behind; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Development HEAD: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; compare reports 399 ahead / 48 behind; same merge base.
- Compare returned 202 changed paths, including 33 migration paths and 79 test/spec-named paths. Three workflow files differ: CI workflow modified, Cloudflare production deploy workflow modified, preview deploy workflow added. These require workflow/security review before integration.
- Exact candidate SHA workflow lookup: 0 pull_request runs, 0 push runs, and 0 combined status contexts. No build, test, or lint was run in this execution.
- Existing PR #321 is Open, Draft, targets `development`, head `064f6280f5a20a4f52cc1927c58b075b72115994`, 399 commits, 202 changed files, `mergeable=false`. No duplicate PR created and no merge attempted.

### Migration source findings
- Current directory listing contains 41 timestamp-prefixed SQL migration filenames. Names are lexically ordered in the returned listing and version prefixes are distinct in that listing. This is not SQL dependency or execution certification.
- Candidate Backup/Restore file `20261130150000_recruitos_backup_restore_atomic.sql`, blob `2e6f692a29a40898e353e6806f6fb4fea2508118`, was fetched and contains an unterminated regex literal in the creditsDelta validation (the `!~ '^-?[0-9]+` expression lacks its closing quote); this blocks SQL execution.
- Corrected alternative file from `codex/backup-restore-fix-current-integration-20261215` was fetched: blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`, 13,715 bytes. It uses `SECURITY DEFINER`, `search_path = pg_catalog, pg_temp`, revokes PUBLIC/anon/authenticated execution and grants execution to service_role. Source inspection only; no PostgreSQL parser/replay was run.

### Coordination, exceptions, and blockers
- The automation lookup surfaced this baseline-audit task but did not surface a separate active All-Branch Consolidation task in the current automation listing. The latest prior ledger embedded in this handoff records 223/329 comparisons (106 remaining); do not treat that as a fresh run count.
- Preserve selective recovery: corrected Backup/Restore migration, Owner Bootstrap search_path hardening, and Cashfree route guard; do not merge their full source branches.
- 48 Development-only commits remain unreconciled. Candidate exact-head CI absent. SQL dependency closure, parser validation, PostgreSQL 17 replay, rollback/replay, RLS/ACL, tenant isolation, idempotency/concurrency and SECURITY DEFINER review remain incomplete.
- No branch or PR was deleted, force-pushed, merged, deployed, or directly pushed to main/development. No Production or shared Supabase writes; no DNS, secrets, or payment settings changed.


## Scheduled baseline audit — 2026-12-17 19:33 IST (fresh connected GitHub run)

### Live inventory and baseline
- Branch pagination: 100 + 100 + 100 + 30 = **330 branches**; 329 alternatives excluding candidate.
- PR search returned 100 open results at its cap and 32 closed PRs. The last complete census was 320 total (288 open, 32 closed); 320 is historical, not a newly certified complete open-PR enumeration.
- PR #321 is Open/Draft, targets development, has 400 commits / 202 changed files, mergeable=false; exact live head: 5af40b4eb3892460bb63f1835afc617af27b3e99.
- Candidate branch: codex/recruitos-clean-consolidation-20261129. Main comparison: 400 ahead / 1 behind; development: 400 ahead / 48 behind; common merge base b714c7a6840ca05a1760b106e3437d2c2667beba.
- Both candidate comparisons report 202 changed paths: 35 SQL paths and 79 test/spec-named paths. Candidate inventory carried forward: 41 migration files and 94 test/spec paths; inventory is not replay evidence.

### Eight new branch comparisons against exact candidate head
| Branch | Ahead | Behind | Paths | SQL | Test/spec | Merge base |
|---|---:|---:|---:|---:|---:|---|
| codex/admin-integrations-ui-20261128 | 623 | 400 | 266 | 53 | 91 | b714c7a... |
| codex/agency-onboarding-invitations | 135 | 400 | 45 | 3 | 13 | b714c7a... |
| codex/agreement-registry-worker-read-api-20261128 | 368 | 400 | 212 | 47 | 79 | b714c7a... |
| codex/agreement-ui-export-worker-20261128 | 400 | 400 | 221 | 49 | 83 | b714c7a... |
| codex/ai-billing-current-worker-integration-20261129-r1 | 398 | 400 | 151 | 21 | 59 | b714c7a... |
| codex/ai-billing-owner-role-lock-20261129-r1 | 364 | 400 | 120 | 22 | 42 | b714c7a... |
| codex/ai-consent-ui-idempotency-20261128-r1 | 497 | 400 | 167 | 18 | 66 | b714c7a... |
| codex/ai-credit-adjustment-ui-contract-20261128-r1 | 459 | 400 | 155 | 17 | 60 | b714c7a... |

Cumulative ancestry/path comparison register: **231/329 (70.2%); 98 alternatives remain**. Comparison records do not prove semantic uniqueness or absence from the candidate.

### Provisional exception triage
- Critical review: 2 — AI billing owner-role lock; AI consent UI idempotency.
- Useful/dependency review: 3 — admin integrations UI, agency onboarding invitations, agreement registry Worker read API.
- Conflict/blocked: 3 — agreement UI/export Worker stack, AI billing Worker integration, AI-credit adjustment UI contract. These overlap branch triage and are not extra branches.
- Duplicate/superseded proven: 0. Irrelevant/obsolete certified: 0.

### Exact candidate validation and migration evidence
- Exact SHA 5af40b4eb3892460bb63f1835afc617af27b3e99: combined status entries 0; pull_request workflow runs 0; push workflow runs 0. No fresh tests, build, or lint command executed.
- Backup/restore migration source fetched for inspection; no PostgreSQL parser, disposable PostgreSQL 17 replay/rollback, RLS/ACL, or SECURITY DEFINER catalog validation run.
- Existing #315/#318 backup alternatives, #316 owner-bootstrap, and #317 Cashfree remain unmerged. No recovery PR created because exact-head CI and disposable database/security validation are absent.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI/build/test/lint and PostgreSQL replay/rollback plus RLS/ACL/SECURITY DEFINER checks remain pending.
- 98 alternatives remain for ancestry/path comparison; all compared branches still require semantic unique-change accounting.
- Keep PR #321 Draft. No merge, direct push to main/development, force-push, branch deletion, deployment, Production/shared Supabase write, payment, DNS, secrets, or configuration change.

## Scheduled baseline audit — 2026-12-17 20:31 IST (fresh connected GitHub run)

### Live inventory and candidate
- Branch API pagination: 100 + 100 + 100 + 30; page 5 empty = **330 branches**, 329 alternatives excluding candidate.
- PR REST pagination: open 100 + 100 + 88 = **288 open**; closed 32 + 0 = **32 closed**; **320 total PRs**.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; live branch SHA and PR #321 head SHA both verified as `4ea6ea9694dfd7748892a88c0957a4ad310d45f3`.
- PR #321: Open / Draft, targets `development`, 402 commits, 202 changed files, mergeable=false. Existing review PR retained; no duplicate created.
- Candidate vs main: **402 ahead / 1 behind**, 202 changed paths; vs development: **402 ahead / 48 behind**, 202 changed paths. Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Candidate migration/test inventory carried forward: 41 SQL migration files and 94 test/spec paths. Current compare path classification: 35 SQL paths and 79 test/spec-named paths. Inventory is not execution or quality certification.

### Eight new branch comparisons against exact candidate SHA
| Alternative branch | Ahead | Behind | Changed paths | SQL paths | Test/spec paths | Merge base |
|---|---:|---:|---:|---:|---:|---|
| `codex/worker-concurrent-tenant-context-regression` | 144 | 402 | 47 | 0 | 14 | `b714c7a...` |
| `codex/worker-cross-tenant-store-session-tests` | 118 | 402 | 40 | 0 | 13 | `b714c7a...` |
| `codex/worker-cutover-integration-main-20261128-r11` | 401 | 402 | 141 | 0 | 40 | `b714c7a...` |
| `codex/worker-data-migration-current-foundation-20261129-r1` | 271 | 402 | 76 | 0 | 28 | `b714c7a...` |
| `codex/worker-gemini-current-data-migration-20261129-r1` | 436 | 402 | 128 | 0 | 43 | `b714c7a...` |
| `codex/worker-gemini-current-platform-data-migration-20261129-r4` | 393 | 402 | 142 | 0 | 47 | `b714c7a...` |
| `codex/worker-gemini-current-public-api-stack-20261129-r1` | 335 | 402 | 109 | 0 | 37 | `b714c7a...` |
| `codex/worker-gemini-model-discovery-20261128-r12` | 474 | 402 | 158 | 0 | 61 | `b714c7a...` |

All eight compare responses were `diverged`; no compare response was truncated. The compare endpoint reported zero SQL-suffixed paths in this batch; do not infer there are no migration-related code changes from that extension filter alone.

### Provisional exception triage for this batch
- Critical review: **5** — concurrent tenant-context regression, cross-tenant store/session isolation tests, cutover integration, current data-migration foundation, Gemini current data migration/platform migration.
- Useful/dependency review: **3** — Gemini public API stack and model discovery plus platform stack integration review.
- Exact duplicate/superseded proven: **0**.
- Conflict/blocked: **3 overlapping review families** (tenant isolation, cutover/data migration, Gemini API/model stack); these overlap the above triage and are not additional branches.
- Irrelevant/obsolete certified: **0**.
- Cumulative ancestry/path comparison register: **239/329 (72.6%); 90 alternatives remain**. This is not semantic unique-change accounting and does not prove consolidation.

### Exact candidate validation and blockers
- Exact SHA `4ea6ea9694dfd7748892a88c0957a4ad310d45f3`: combined status contexts **0**; push workflow runs **0**; pull_request workflow runs **0**. No fresh tests, build, or lint were executed in this run.
- No PostgreSQL 17 ordered migration replay, rollback/replay, RLS/ACL, SECURITY DEFINER, tenant isolation E2E, or concurrency validation was executed.
- Development still has **48 commits not in candidate**; keep PR #321 Draft and do not merge.
- Existing critical migration/security PRs #315/#318 (overlapping backup correction; prefer #318 for review, preserve #315), #316 owner-bootstrap and #317 Cashfree remain unmerged pending disposable database and exact-head validation. No recovery PR created in this batch.
- Preserve the prior candidate assessment: broadest inspected integration candidate, but not yet proven stable/release-ready. 90 alternative branches still need comparison and all compared branches still need semantic unique-change accounting.

### Safety
No merge, direct push to main/development, force-push, branch deletion, deployment, Production/shared Supabase write, migration execution, payment operation, DNS or secrets/configuration change. Original branches, PRs and history remain intact.


## Scheduled baseline & migration audit — 2026-12-17 20:33 IST (fresh connected GitHub run)

### Live repository inventory
- Repository metadata: public, not archived; default branch `main`; connected account has admin/maintain/push/pull permissions.
- Branch REST pagination: 100 + 100 + 100 + 30 = **330 branches**; next page empty. Candidate excluded: 329 alternatives.
- PR REST pagination: 100 + 100 + 100 + 20 = **320 PRs**. Re-derived status totals: **288 open, 20 merged, 12 closed unmerged**.
- PR #321 is Open/Draft, base `development`, head branch `codex/recruitos-clean-consolidation-20261129`, exact head `733a57aa8913a5e2c3e6d3f117350bdb0a875bfe`, 404 commits, 202 changed files, `mergeable=false`. Keep Draft.

### Exact candidate and ancestry
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; exact live branch/PR HEAD: `733a57aa8913a5e2c3e6d3f117350bdb0a875bfe`.
- Main HEAD: `c2c47cbd062e3427bb21c05bebce2554c35290d6`; candidate comparison: **404 ahead / 1 behind**, 202 changed paths.
- Development HEAD: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; candidate comparison: **404 ahead / 48 behind**, 202 changed paths.
- Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Candidate remains the broadest inspected integration baseline, not a proven buildable/release-ready baseline. The 48 development-only commits remain unreconciled.

### Exact-head CI evidence
At `733a57aa8913a5e2c3e6d3f117350bdb0a875bfe`:
- Push workflow runs: **0**.
- Pull-request workflow runs: **0**.
- Combined status contexts: **0**.
- No fresh application build, test suite, or lint command was run in this audit.
- Historical successful Main workflows are not evidence for this candidate SHA. Keep PR #321 Draft.

### Migration source integrity — complete individual fetch pass
- Recursive Git tree: **289 entries**, `truncated=false`; 41 SQL files under `supabase/migrations/`.
- All **41/41** individual SQL files were fetched at the exact candidate SHA in five batches. Every returned file blob SHA matched its corresponding recursive-tree blob SHA; no fetch errors or mismatches were observed.
- 41 distinct 14-digit filename versions; duplicate count **0**; lexical filename ordering passes.
- Candidate migration `20261130150000_recruitos_backup_restore_atomic.sql`, blob `2e6f692a29a40898e353e6806f6fb4fea2508118`, was fetched again. It contains the malformed unterminated regex literal in creditsDelta validation. This is a SQL execution blocker.
- Candidate Owner Bootstrap migration `20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql`, blob `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a`, uses `SECURITY DEFINER` with `search_path = public, pg_temp`; require forward-hardening review.
- Selective recovery candidates remain: corrected Backup/Restore blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46` (#318 preferred for review; preserve #315), Owner Bootstrap hardening blob `b2cbe911c3787515656910e16d7b215928f9a3dc` (#316), and Cashfree provider-order guard (#317). No recovery merge/cherry-pick performed.
- Source SHA verification is not SQL parser, dependency, database catalog, or replay certification. No PostgreSQL 17 ordered replay, rollback/replay, RLS/FORCE RLS, grants, tenant isolation, idempotency/concurrency, or SECURITY DEFINER catalog tests were run.

### All-Branch Consolidation coordination
- Retrieved the latest completed result from the separate enabled `RecruitOS Fast Baseline Consolidation` task. Its last published comparison ledger reports **239/329 (72.6%)**, 90 remaining. Do not count that task's comparisons as newly completed by this audit; no newer completed ledger was available in that lookup.
- Semantic uniqueness is not proven by ancestry/path deltas alone. Preserve source branches and classify only potentially valuable unique changes after content/dependency review.

### Blockers and safety
- Candidate exact-head CI/build/tests/lint absent; 48 Development-only commits unreconciled.
- Backup/Restore migration is malformed in candidate; corrected source is available in #318 but not integrated.
- All 41 files are source-hash verified, but SQL dependency closure, syntax execution, RLS/ACL/tenant-isolation, idempotency/concurrency and rollback/replay remain unproven.
- Keep PR #321 Draft. No merge, direct push to `main`/`development`, force-push, branch deletion, deployment, Production/shared Supabase write, payment operation, DNS or secrets/configuration change.


## Scheduled baseline audit — 2026-12-17 20:35 IST (fresh connected GitHub run)

### Authoritative live candidate and PR
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; exact branch HEAD after handoff update: `cf4c51f404bc2fc91ccd731823c8f8ebd9ac3876`.
- PR #321 exact head was refreshed after the documentation update and matches the branch; Open/Draft, base `development`, 405 commits, 202 changed files, `mergeable=false`.
- Candidate vs Main: **405 ahead / 1 behind**, 202 changed paths. Main HEAD `c2c47cbd062e3427bb21c05bebce2554c35290d6`.
- Candidate vs Development: **405 ahead / 48 behind**, 202 changed paths. Development HEAD `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`.
- Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Keep PR #321 Draft; no duplicate integration PR created.

### Full migration source fetch and integrity
- Recursive tree at application commit `733a57aa8913a5e2c3e6d3f117350bdb0a875bfe`: 289 entries, not truncated; 41 SQL migration blobs.
- All 41 individual SQL files were fetched in five batches. Each returned blob SHA matched the tree blob SHA (41/41); no fetch mismatch observed.
- Filename version prefixes are 41 distinct 14-digit values, duplicates 0, lexical order passes.
- Candidate Backup/Restore migration blob `2e6f692a29a40898e353e6806f6fb4fea2508118` is defective: unterminated regex literal in creditsDelta validation. Corrected alternative blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46` remains selective recovery candidate (#318; preserve #315).
- Owner Bootstrap candidate blob `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a` uses SECURITY DEFINER with `search_path = public, pg_temp`; forward-hardening blob `b2cbe911c3787515656910e16d7b215928f9a3dc` remains under review (#316).
- No SQL parser, PostgreSQL 17 replay, rollback, RLS/ACL, tenant-isolation, idempotency/concurrency or SECURITY DEFINER catalog validation was executed.

### Exact-head CI
- At latest documentation-updated HEAD `cf4c51f404bc2fc91ccd731823c8f8ebd9ac3876`: push workflow runs 0; pull_request runs 0; combined statuses 0.
- No fresh build, tests or lint executed. Historical Main workflow successes are not candidate evidence.

### New exception comparison batch
- Eight previously unrecorded AI-credit/backup branches were compared against the exact candidate head. All were diverged from common base `b714c7a...`; detailed ahead/behind, changed paths, SQL path and test/spec path counts are in `docs/RECRUITOS_BASELINE_EXCEPTION_LEDGER_20261216.md`.
- The branches overlap in AI-credit backup, reservations and FIFO migration/test stacks. Treat as one dependency family; recover only individually reviewed unique changes, not whole branches.
- Cumulative ancestry/path comparison register: 247/329 (75.1%), 82 remaining, assuming all eight refs were new to the ledger. This is not semantic uniqueness certification.

### Inventory and coordination
- Fresh REST pagination: 330 branches (100+100+100+30; terminal empty page); 320 PRs (100+100+100+20), status totals 288 open, 20 merged, 12 closed unmerged.
- Latest retrieved result from separate enabled RecruitOS Fast Baseline Consolidation task: 239/329 (72.6%), 90 remaining. The eight new comparisons above were performed by this audit; don't attribute them to that task.

### Blockers and safety
- 48 Development-only commits remain unreconciled.
- Candidate exact-head CI/build/test/lint absent.
- Backup/Restore SQL syntax defect blocks migration execution; dependency closure and all database/security/replay checks remain unproven despite 41/41 source SHA integrity.
- Keep PR #321 Draft. No merge, direct push to main/development, force-push, branch deletion, deployment, Production/shared Supabase write, payment operation, DNS or secrets/configuration change.


## Audit correction — comparison ledger deduplication — 2026-12-17 20:36 IST
The eight AI-credit/backup branches compared in the 20:34 audit batch were already present in the existing exception ledger. Therefore **zero new unique branch comparisons** were added in that batch. The provisional 247/329 figure in the immediately preceding 20:35 section is superseded and must not be used. The latest separately retrieved All-Branch Consolidation ledger remains **239/329 (72.6%), 90 remaining**. The fresh comparisons are refreshed ancestry/path measurements only, not new branch coverage. No exception-ledger update was necessary.


## Scheduled baseline audit — 2026-12-17 21:24 IST (fresh connected-GitHub run)
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; live branch ref resolves to `6e156a6fa44ba18fb9a9c25c5260f9e616b619cf`.
- PR #321 is Open/Draft targeting `development`, but the PR metadata endpoint still reports head `e358d82e39b3a5bb4680ff769948417a9df88cee`. The branch ref is 14 commits ahead of that reported PR head; comparison confirms those 14 commits modify only these two audit documents. Treat this as a PR-head metadata/synchronization discrepancy; do not claim the PR head is current until GitHub's PR metadata catches up. Preserve PR #321 and keep Draft.
- Candidate vs `main`: **407 ahead / 1 behind**; vs `development`: **407 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; compare response reports 202 changed paths. Candidate source inventory previously verified: 41 SQL migration files and 94 test/spec-named paths (filename inventory, not execution evidence).
- Branch inventory freshly paginated: 100 + 100 + 100 + 30; terminal page empty; **330 total / 329 alternatives**. Open PR search returned 100 (search cap); closed PR search returned 32. Last complete PR census remains 320 (288 open, 20 merged, 12 closed unmerged); do not claim fresh full open-PR enumeration.
- Exact candidate source-head checks at `6e156a6fa44ba18fb9a9c25c5260f9e616b619cf`: combined statuses **0**; pull_request workflow runs **0**; push workflow runs **0**. No fresh full tests/build/lint; PostgreSQL 17 replay/rollback, RLS/ACL and SECURITY DEFINER checks not run.
- Eight additional ancestry/path comparisons against the candidate recorded in the exception ledger: worker backup restore (109 ahead, 38 paths, 2 SQL, 12 test/spec); billing lifecycle Cashfree sandbox (295, 141, 15, 53); integrated billing lifecycle (413, 231, 47, 83); billing read API (10, 6, 0, 2); billing route registration (356, 142, 16, 53); billing/subscription Cashfree current (402, 149, 26, 50); Cashfree sandbox routes (442, 159, 26, 55); worker main data-migration integration r1 (213, 69, 8, 26). All eight share merge base `b714c7a...`.
- Cumulative comparison register: **247/329 (75.1%); 82 remain**. This is ancestry/path comparison progress, not completed semantic unique-change accounting.
- Provisional batch triage: critical review **6**; useful/dependency review **2**; exact duplicate/superseded proven **0**; conflict/blocked dependency-family flags **3** (overlap with triage, not additional branches); irrelevant/obsolete certified **0**. Do not infer semantic equivalence from path overlap.
- Migration/security PRs #318 (preferred backup correction), #317 (Cashfree provider-order guard), and #316 (owner-bootstrap hardening) remain Open/Draft, candidate-targeted, unmerged and mergeable=false. PostgreSQL 17 replay/rollback and catalog/security validation remain pending.
- Blockers: 48 development-only commits; PR #321 head metadata discrepancy; zero exact-head CI evidence; no fresh tests/build/lint; migration replay/rollback/RLS/ACL/SECURITY DEFINER checks pending; 82 alternatives remain to compare and semantically account; deployment workflow changes need separate boundary review.
- No merge, direct push to main/development, force-push, branch deletion, database write, deployment, payment, DNS or secrets/configuration change.


## Final verification correction — 2026-12-17 21:24 IST
- Open PR search was partitioned by creation-date windows to avoid the 100-result cap: Nov 15 (1), Nov 22–24 (2), Nov 25–26 (77), Nov 27 (76), Nov 28 (56), Nov 29–30 (53), and Dec 1–17 (23); no open PRs were found before Nov 15. Total **288 open PRs**. Closed search returned **32**, of which **20 merged / 12 closed unmerged**. Fresh total: **320 PRs**.
- Final audit-document commit on candidate branch: `76d8d6e3f10cdf72f9af96452ad0281267bb52d7`. Both handoff and exception-ledger blobs were fetched back and verified.
- PR #321 was re-read after the documentation commits: Open/Draft, base `development`, **409 commits / 202 changed files**, mergeable=false; its head now matches final candidate branch SHA `76d8d6e3f10cdf72f9af96452ad0281267bb52d7`. The prior metadata lag is resolved.
- Final candidate vs main: **409 ahead / 1 behind**; vs development: **409 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Final documentation commit status: 0 combined statuses, 0 pull_request workflow runs, 0 push workflow runs. No tests/build/lint were run; application source snapshot `6e156a6fa44ba18fb9a9c25c5260f9e616b619cf` has the same zero-check result.


## Scheduled baseline audit — 2026-12-17 21:26 IST (Run 11, fresh connected GitHub)

### Live repository inventory
- Branches: **330**, retrieved through REST pages 1–4 (100 + 100 + 100 + 30); all pages parsed.
- Pull requests: **320**, retrieved through REST pages 1–4 (100 + 100 + 100 + 20). Status classification: **288 open, 20 merged, 12 closed unmerged**.
- Current main SHA: `c2c47cbd062e3427bb21c05bebce2554c35290d6`.
- Current development SHA: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`.

### Candidate and integration PR
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`.
- Exact live branch HEAD and PR #321 head: `76d8d6e3f10cdf72f9af96452ad0281267bb52d7`; PR metadata and branch ref now agree (prior head discrepancy is resolved).
- Candidate vs main: **409 ahead / 1 behind**; vs development: **409 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; compare reports **202 changed paths**.
- PR #321: Open/Draft, base `development`, 409 commits, 202 changed files, mergeable=false. Preserve Draft; do not create a duplicate integration PR.
- Exact candidate HEAD workflow evidence: **0 pull_request runs, 0 push runs**. No fresh build, tests or lint executed. Candidate is not build-certified. Main's historical successful workflows are not evidence for this candidate SHA.

### Complete migration source inventory and fetch verification
- Candidate migration directory returns **41 SQL files**, all with 14-digit timestamp prefixes; filename ordering is ascending and version prefixes are unique (**0 duplicates**).
- Every one of the 41 Git blob SHAs returned by the candidate's migration directory was individually fetched through the Git blob endpoint using that exact SHA: **41/41 fetches succeeded**, no missing blob fetches. This establishes source-object availability/integrity lookup, not SQL execution or parser validity.
- Critical known defect remains in `20261130150000_recruitos_backup_restore_atomic.sql` (candidate blob `2e6f692a29a40898e353e6806f6fb4fea2508118`): unterminated `creditsDelta` regex string and duplicated privilege/comment tail, previously confirmed by source inspection. Corrected alternative blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46` remains selective recovery candidate (#318).
- Owner Bootstrap candidate blob `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a` uses `SECURITY DEFINER` with `search_path = public, pg_temp`; forward-hardening alternative blob `b2cbe911c3787515656910e16d7b215928f9a3dc` remains under review (#316).
- No SQL parser, disposable PostgreSQL 17 ordered replay, dependency-closure check, rollback/replay, RLS/ACL, tenant-isolation, idempotency/concurrency or SECURITY DEFINER catalog validation was executed in this run.

### Refreshed exception evidence and parallel coordination
- Refreshed comparison for `codex/backup-restore-fix-current-integration-20261215` against exact candidate HEAD: **4 ahead / 163 behind**, 3 changed paths (handoff, dated migration-audit report, and the Backup/Restore migration), common base `170be91318aefc710859b38461ea705fb9a88795`. This is a refreshed existing exception, not a newly discovered branch.
- Latest available All-Branch Consolidation ledger in the repository records **247/329 (75.1%)** ancestry/path comparisons, **82 remaining**. This is not semantic uniqueness certification; avoid double-counting the refreshed backup branch.

### Blockers and safety
- 48 Development-only commits remain unreconciled.
- Candidate exact-head CI/build/test/lint evidence is absent.
- Backup/Restore SQL defect blocks migration execution; full dependency closure and database/security/replay checks remain unproven despite 41/41 blob fetches.
- Keep PR #321 Draft. No merge, direct push to main/development, force-push, branch deletion, deployment, Production/shared Supabase write, payment operation, DNS or secrets/configuration change.


## Scheduled baseline & migration audit — 2026-12-17 22:26 IST (fresh connected GitHub run)

### Repository inventory and integration state
- Branch REST search pages 1–4 returned 100 + 100 + 100 + 30 branches (330 total); page 5 returned 0, confirming terminal pagination. Candidate branch is `codex/recruitos-clean-consolidation-20261129`.
- PR #321 was re-read directly: Open/Draft, target `development`, head SHA `22023c879d411e63b32e1656012a364359baaa9d`, 412 commits, 202 changed files, mergeable=false. Keep Draft; no duplicate integration PR.
- Candidate vs `main`: 412 ahead / 1 behind; vs `development`: 412 ahead / 48 behind; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Exact PR-head CI evidence at `22023c879d411e63b32e1656012a364359baaa9d`: combined status contexts 0, pull_request workflow runs 0, push workflow runs 0. No fresh build, tests, or lint were executed. Candidate remains not build-certified.
- Current PR search returned 100 open results (search cap) and 32 closed results. The most recent complete census in the prior verified handoff remains 320 total (288 open, 20 merged, 12 closed unmerged); this run did not independently re-enumerate all 288 open PRs.

### SQL migration evidence
- Prior exact application snapshot `733a57aa8913a5e2c3e6d3f117350bdb0a875bfe` has a recorded 41-file migration inventory and 41/41 individual Git blob fetch matches; current PR HEAD contains documentation-only updates after the application snapshot per the recorded comparison history.
- Re-fetched candidate Backup/Restore migration at the pinned application snapshot: blob SHA `2e6f692a29a40898e353e6806f6fb4fea2508118`, 19282 characters. Source inspection continues to flag the malformed unterminated creditsDelta regex and duplicated privilege/comment tail; corrected alternative remains blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46` in PR #318.
- Candidate Owner Bootstrap blob `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a` retains the `SECURITY DEFINER` / `search_path = public, pg_temp` hardening concern; forward-hardening alternative `b2cbe911c3787515656910e16d7b215928f9a3dc` remains in PR #316.
- No SQL parser, dependency-closure analysis, disposable PostgreSQL 17 replay, rollback/replay, RLS/grants/tenant-isolation, idempotency/concurrency, or SECURITY DEFINER catalog tests were executed in this run.

### Coordination, exceptions, and blockers
- Latest available All-Branch Consolidation ledger in the handoff remains 247/329 ancestry/path comparisons (82 remain); no newer completed ledger was retrieved. This is not semantic uniqueness certification. No new alternative branch was classified as semantically unique in this run.
- 48 Development-only commits remain unreconciled. Existing selective recovery reviews #316/#317/#318 remain unmerged; preserve competing backup PR #315 as well.
- Keep PR #321 Draft. No merge, direct push to main/development, force-push, branch deletion, deployment, database write, payment operation, DNS or secrets/configuration change.


## Scheduled baseline audit — 2026-12-17 22:26 IST (fresh connected GitHub verification)

### Live inventory and candidate
- Repository: `recruitosapp-collab/RecruitOS`; default branch `main`; repository permissions include admin/push, but no target-branch write was performed.
- Branch pagination: REST pages 1–3 returned 100 + 100 + 30; page 4 empty. **330 branches total / 329 alternatives**.
- Pull requests: REST open pages 1–3 returned 100 + 100 + 88; page 4 empty. Closed page 1 returned 32; page 2 empty. **320 PRs total: 288 open, 20 merged, 12 closed unmerged**.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`.
- Exact live candidate HEAD and PR #321 HEAD at start of this audit: `22023c879d411e63b32e1656012a364359baaa9d`. PR metadata and branch ref agree.
- Application-source comparison snapshot: `6e156a6fa44ba18fb9a9c25c5260f9e616b619cf`. A recursive Git-tree comparison from this snapshot to the live head found only the two audit-document leaf files changed (handoff and exception ledger); the additional `docs` entry is the directory tree object, not an application file.
- Candidate vs `main`: **412 ahead / 1 behind**. Candidate vs `development`: **412 ahead / 48 behind**. Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`. Compare API reports **202 changed paths**. PR #321: Open/Draft, base `development`, **412 commits / 202 changed files**, mergeable=false. Keep Draft; do not create a duplicate PR.

### Exact-head CI and migration evidence
- Exact live head `22023c879d411e63b32e1656012a364359baaa9d`: **0 combined status entries; 0 push workflow runs; 0 pull_request workflow runs**.
- Fresh full tests: **not run**. Build: **not run**. Lint: **not run**. PostgreSQL 17 ordered migration replay: **not run**. Rollback/replay-after-rollback: **not run**.
- Existing source inventory recorded earlier: 41 timestamped SQL migration files and 94 test/spec-named paths. This is file inventory only, not proof of SQL validity or execution.
- Migration/security PRs remain Open/Draft and candidate-targeted: #318 backup/restore correction (preferred review path; #315 alternative preserved), #317 Cashfree order-reference hardening, #316 owner-bootstrap search-path hardening. All report mergeable=false. No migration was executed.

### Eight new alternative branch comparisons against application snapshot `6e156a6fa44ba18fb9a9c25c5260f9e616b619cf`
The GitHub compare API provided ancestry/path statistics. Recursive Git-tree blob SHA comparison then measured branch paths absent from the candidate tree and paths with a different blob SHA. These are path/content deltas, **not semantic uniqueness proof**; review patches and dependencies before recovery.

| Alternative branch | Ahead | Behind | Changed blob paths | Paths absent from candidate | Existing paths with different blob | SQL paths | Test/spec paths | Merge base |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| `codex/data-migration-xlsx-bounded-decompression-20261128-r1` | 686 | 407 | 284 | 177 | 107 | 49 | 92 | `b714c7a...` |
| `codex/data-migration-export-integrity-20261129-r12` | 227 | 407 | 70 | 10 | 60 | 3 | 18 | `b714c7a...` |
| `codex/dpdp-privacy-request-workflow` | 3 | 407 | 49 | 3 | 46 | 0 | 12 | `b714c7a...` |
| `codex/encrypted-tenant-backup-export-20261127-v2` | 237 | 407 | 198 | 124 | 74 | 40 | 65 | `b714c7a...` |
| `codex/fail-closed-cloud-store-context` | 815 | 597 | 109 | 71 | 38 | 26 | 20 | `49da3a27...` |
| `codex/finance-approval-permission-guard` | 1110 | 597 | 147 | 102 | 45 | 30 | 32 | `49da3a27...` |
| `codex/invoice-adjustment-webhook-outbox-20261129` | 1077 | 407 | 412 | 315 | 97 | 117 | 139 | `b714c7a...` |
| `codex/tenant-session-rpc-active-membership-guard-20261127` | 821 | 597 | 110 | 72 | 38 | 28 | 19 | `49da3a27...` |

### Run 12 exception triage (provisional; counts are branch-level, categories do not certify patch uniqueness)
- **Critical review: 6** — XLSX bounded-decompression/parser limits; encrypted tenant backup export; fail-closed cloud-store context; finance approval permission guard; invoice adjustment/webhook outbox; tenant-session active-membership guard.
- **Useful/dependency review: 2** — data-migration export-integrity follow-up; DPDP privacy-request workflow.
- **Duplicate/superseded proven: 0** — no exact semantic/patch equivalence established in this batch.
- **Conflict/blocked: 3 dependency-family flags** — migration/backup stack; tenant/store/session authorization stack; invoice/webhook/finance ledger stack. These overlap the review categories and are not additional branches.
- **Irrelevant/obsolete certified: 0**.
- Cumulative ancestry/path comparison register: **255/329 (77.5%); 74 alternatives remain**. This cumulative figure counts the previous 247 recorded comparisons plus these eight branch refs. It is not completion of semantic unique-change accounting.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI/build/test/lint evidence is absent; do not claim candidate is build-certified.
- PostgreSQL 17 ordered replay, rollback, RLS/FORCE RLS, grants, SECURITY DEFINER search-path, tenant-isolation and webhook/idempotency validation remain pending.
- 74 alternative branches remain to compare; prior and current branch-path deltas still need semantic review to determine truly unique changes.
- Review Cloudflare production-deploy workflow boundaries separately before any merge/release.
- No merge, direct push to `main` or `development`, force-push, branch deletion, worktree/backup/history deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


## PR census correction — 2026-12-17 22:26 IST
- Re-enumerated open PRs using disjoint creation-date search partitions to avoid GitHub Search's 100-result cap: before Nov 15 = 0; Nov 15–21 = 1; Nov 22–24 = 2; Nov 25–26 = 77; Nov 27 = 76; Nov 28 = 56; Nov 29–30 = 53; Dec 1–17 = 23. Total **288 open PRs**.
- Closed PR search returned **32**; current closed-state census remains 20 merged / 12 closed unmerged from the previously verified PR classification. Total PR census **320**.
- Candidate PR #321 direct metadata: Open/Draft, base development, exact head `22023c879d411e63b32e1656012a364359baaa9d`, 412 commits, 202 changed files, mergeable=false.
- The 8 commits from application snapshot `733a57aa8913a5e2c3e6d3f117350bdb0a875bfe` to PR head change only `docs/RECRUITOS_BASELINE_EXCEPTION_LEDGER_20261216.md` and `docs/RECRUITOS_CONTINUOUS_HANDOFF.md`; no application paths changed. Application snapshot exact-head checks remain 0 combined statuses, 0 pull_request runs, 0 push runs.
- Candidate vs main: 412 ahead / 1 behind; vs development: 412 ahead / 48 behind; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- The previously completed 41/41 migration blob verification remains pinned to application snapshot `733a57aa8913a5e2c3e6d3f117350bdb0a875bfe`; this run re-fetched the known defective Backup/Restore migration and confirmed blob `2e6f692a29a40898e353e6806f6fb4fea2508118`. No SQL parser or disposable database replay was run.
- No semantic alternative branch reconciliation was newly completed; latest available All-Branch ledger remains 247/329 ancestry/path comparisons (82 remain), not semantic uniqueness certification.
- Keep #321 Draft. No merges, target-branch direct pushes, force-pushes, branch deletion, deployment, DB writes, payment operations, DNS or secrets changes.


## Scheduled baseline & migration audit — 2026-12-17 23:26 IST (Run 11, fresh GitHub connector)

### Live inventory and candidate
- Branch pages 1–4 returned 100 + 100 + 100 + 30: **330 branches**.
- Pull-request pages 1–4 returned 100 + 100 + 100 + 20: **320 PR records**. Current raw list includes 288 open and 32 closed; the last verified closed-state classification was 20 merged and 12 closed-unmerged. Do not treat the merged split as newly recomputed in this run.
- Candidate: `codex/recruitos-clean-consolidation-20261129`; exact live branch HEAD: `535f3242344f5548f835d365f90d16a51eb4c480`.
- PR #321 direct GET: Open/Draft, base `development`, exact head `535f3242344f5548f835d365f90d16a51eb4c480`, 416 commits, 202 changed files, mergeable=false. Branch and PR head now match. Keep Draft; do not create duplicate integration PR.
- Candidate vs main: **416 ahead / 1 behind**; vs development: **416 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; both compare responses report 202 changed paths.
- Exact current candidate HEAD checks: **0 pull_request workflow runs; 0 push workflow runs**. No fresh build, tests or lint executed. Candidate remains not build-certified.

### Migration inventory
- Recursive tree at application snapshot `733a57aa8913a5e2c3e6d3f117350bdb0a875bfe`: 289 entries, not truncated, 41 timestamped SQL migration files, unique version prefixes and ascending filename order.
- Prior complete pinned-source audit recorded **41/41 individual blob fetch matches** at that application snapshot. Current branch HEAD includes later audit-document commits; application tree snapshot is pinned explicitly to avoid implying the migration blobs were newly re-fetched at a different source SHA in this run.
- Candidate Backup/Restore migration `20261130150000_recruitos_backup_restore_atomic.sql`, blob `2e6f692a29a40898e353e6806f6fb4fea2508118`, retains the known unterminated creditsDelta regex string and duplicated privilege/comment tail. Corrected alternative blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46` in PR #318 remains selective recovery only.
- Candidate Owner Bootstrap blob `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a` uses SECURITY DEFINER with `search_path = public, pg_temp`; hardened alternative `b2cbe911c3787515656910e16d7b215928f9a3dc` in PR #316 remains under review.
- No SQL parser, dependency closure, disposable PostgreSQL 17 replay, rollback/replay, RLS/ACL, tenant-isolation, idempotency/concurrency or SECURITY DEFINER catalog validation executed.

### Exceptions and coordination
- Latest available All-Branch Consolidation ledger recorded 247/329 ancestry/path comparisons (82 remain). This is not semantic uniqueness certification; no new alternative was semantically certified in this run.
- 48 Development-only commits remain unreconciled. PRs #316/#317/#318 remain selective review candidates; competing backup PR #315 remains preserved.
- Review Cloudflare deployment workflow changes separately before any merge/release.

### Safety
- No PR created, merged, closed or retargeted. No direct push to main/development, force-push, branch deletion, deployment, database write, Production/shared Supabase operation, payment, DNS or secrets/configuration change.
- Preserve all source branches, PRs, worktrees, backups and audit files. Keep #321 Draft until exact-head CI, full disposable migration/security validation and Development divergence reconciliation are proven.


## Scheduled baseline audit — 2026-12-17 23:25 IST (fresh GitHub connector run)

### Live inventory and selected candidate
- Repository: `recruitosapp-collab/RecruitOS`. REST branch pagination returned 100 + 100 + 100 + 30; next page empty: **330 branches / 329 alternatives**.
- REST PR pagination returned 100 + 100 + 88 open; next page empty, and 32 closed; next page empty: **320 PRs total (288 open, 20 merged, 12 closed unmerged)**.
- Candidate: `codex/recruitos-clean-consolidation-20261129`, exact live branch/PR #321 HEAD: `535f3242344f5548f835d365f90d16a51eb4c480`.
- PR #321 is Open/Draft, targets `development`, 416 commits / 202 changed files, mergeable=false. Keep this single review PR; no duplicate PR created.
- Candidate vs `main`: **416 ahead / 1 behind**. Candidate vs `development`: **416 ahead / 48 behind**. Common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Comparing prior application snapshot `6e156a6fa44ba18fb9a9c25c5260f9e616b619cf` to current HEAD shows **9 commits / 2 changed paths**, both audit documents only. No application-source path changed in this documentation interval.

### Exact-head validation
- Current HEAD `535f3242344f5548f835d365f90d16a51eb4c480`: **0 combined status entries; 0 push workflow runs; 0 pull_request workflow runs**.
- Fresh full tests/build/lint: **not run**. PostgreSQL 17 ordered replay and rollback: **not run**. Do not claim green CI or release readiness.
- Existing candidate coverage inventory: 41 migration files and 94 test/spec-named paths; inventory does not establish execution correctness.

### Eight branch revalidations against candidate HEAD (all eight already existed in the prior exception register)
| Branch / PR context | Head SHA | Ahead | Behind | Changed paths | SQL | Test/spec paths | Merge base |
|---|---|---:|---:|---:|---:|---:|---|
| `codex/migration-audit-evidence-20261215-run11` (#319) | `c9a8a30fb32f15bb4f72a1b4b4fa14725d795c5f` | 1 | 170 | 1 | 0 | 0 | `170be913...` |
| `codex/backup-restore-fix-current-integration-20261215` (#318) | `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85` | 4 | 170 | 3 | 1 | 0 | `170be913...` |
| `codex/cashfree-order-reference-hardening-20261215` (#317) | `802131ffeef1b4e88aad2e7763c0416046bc2616` | 3 | 170 | 3 | 0 | 1 | `170be913...` |
| `codex/owner-bootstrap-search-path-hardening-20261214` (#316) | `2e59266fdf3e9401da533189f8d564923d86ed2e` | 6 | 170 | 2 | 1 | 0 | `170be913...` |
| `codex/backup-restore-migration-fix-20261213` (#315) | `d4209575fae356381735ca8705055ed15c067765` | 40 | 170 | 2 | 1 | 0 | `170be913...` |
| `codex/cashfree-refund-raw-body-signature-tests-20261202-r1` (#312) | `2dc0cdfad2740321e60e5c30e3bfa94c288ec945` | 757 | 416 | 263 | 45 | 101 | `b714c7a...` |
| `codex/requirements-safe-tat-deadline-20261202` (#311) | `839fdcc87f62576a886421ff5445f8e512f57d00` | 4 | 221 | 3 | 0 | 1 | `cd1b014...` |
| `codex/client-inactive-status-edit-20261202` (#310) | `4633308cce36c3779c2094a149ebe9de3cdb34c2` | 4 | 221 | 3 | 0 | 1 | `cd1b014...` |

- Cumulative ancestry/path comparison register remains **255/329 (77.5%); 74 alternatives remain**. The eight refs in this run were already present in the prior ledger; this run revalidated their live SHAs and diffs and adds no new branch-count progress. It is not semantic unique-change certification.

### Run 13 exception triage (branch-level provisional)
- **Critical review: 4** — backup/restore migration correction (#318); Cashfree provider-order matching and regression test (#317); owner-bootstrap SECURITY DEFINER search-path migration (#316); Cashfree refund raw-body signature stack (#312).
- **Useful/dependency review: 3** — migration audit evidence (#319; documentation-only); malformed requirement TAT deadline handling (#311); preserving inactive client status on edit (#310).
- **Duplicate/superseded: 1** — #315 backup migration file is byte-identical to #318's migration file (both fetched blob SHA `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`). Keep both PRs/history; treat the migration payload as one represented change, do not apply twice.
- **Conflict/blocked: 2 dependency-family flags** — backup restore migration/replay family (#315/#318); Cashfree webhook/refund signature and provider-order family (#312/#317). These overlap branch categories and are not additional branches.
- **Irrelevant/obsolete certified: 0**.

### Migration Audit & Fix coordination
- Read #318 and #315 migration sources: exact same blob SHA `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`; source explicitly says do not apply until isolated Preview tenant separation, encrypted attachment compensation, backup verification and rollback pass in disposable PostgreSQL.
- #316 owner-bootstrap migration fetched at blob `b2cbe911c3787515656910e16d7b215928f9a3dc`; its source requires agencies, workspace stores, memberships and sessions dependencies before hardening.
- #317 has Worker route and regression test changes; #312 is a much larger 757-ahead/263-path stack and must be patch/dependency-reviewed, not wholesale recovered.
- No migration was executed. PostgreSQL 17 replay/rollback, RLS/FORCE RLS, effective grants, SECURITY DEFINER checks, Cashfree signature/idempotency and tenant isolation remain pending.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI evidence absent; tests/build/lint and database replay not run.
- 66 alternative branches remain; prior and current path/blob differences still require semantic accounting.
- Keep PR #321 Draft. No merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


### Run 13 post-write live-ref correction
- After the first run-13 audit writes, the live candidate branch and PR #321 HEAD were re-fetched as `6851c91d3a1e2f6f869eff7b8a8480f786f127df`; PR #321 remains Open/Draft -> `development`, 419 commits / 202 changed files, mergeable=false.
- Recomputed comparisons at that exact ref: `main` **419 ahead / 1 behind**; `development` **419 ahead / 48 behind**; common merge base unchanged `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 paths.
- Exact ref checks: 0 combined statuses, 0 push runs, 0 pull_request runs. Handoff/ledger fetch-back blobs from the first write: `3b4a7541cdfbda415bc14c9e7fcd1a7e093516c7` and `4b770aea4259516f7e024d530335a35f1e732866` respectively.
- The nine commits between application snapshot `6e156a6fa44ba18fb9a9c25c5260f9e616b619cf` and `535f3242344f5548f835d365f90d16a51eb4c480` changed only the two audit docs. Thus application-source comparison remains anchored at `535f324...`; subsequent candidate branch head movement is documentation-only.
- This addendum records the exact branch ref observed before this documentation correction; the final ledger commit SHA is the new branch tip after the correction writes. The PR remains Draft; no application source changed.


### Run 13 accounting correction — 2026-12-17
- A full-prefix audit of this exception ledger found that **all eight branch refs compared in run 13 were already present in earlier comparison tables**. Therefore the previous run-13 wording “8 new comparisons” and cumulative **263/329** was incorrect.
- Correct cumulative ancestry/path register remains **255/329 (77.5%)**, with **74 alternatives remaining**. Run 13 performed fresh SHA/diff revalidation of eight existing exception entries and adds **zero** new branch-count progress.
- The eight live comparisons and the migration blob reconciliation remain valid; do not double-count their exception categories. All semantic uniqueness work remains incomplete.


## Automation run 14 — fresh GitHub audit — 2026-12-18 00:24 IST

### Live inventory and baseline pin
- Repository: `recruitosapp-collab/RecruitOS`. Branch pagination verified: 100 + 100 + 100 + 30 + terminal empty page = **330 branches**, including the candidate and **329 alternatives**.
- Open PR search was split into creation-date windows: 100 results for 2020-01-01..2026-12-10 and 7 for 2026-12-11..2026-12-17; 0 in 2026-12-18..2026-12-31. The search connector did not expose a complete open-PR enumeration; do not certify a fresh 288-open total from this result. Closed search returned 32. PR #321 was independently located and remains Open/Draft, targeting development. Its historical body contains stale audit snapshots; this run adds a current comment rather than overwriting its audit history.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; exact live HEAD from branch self-compare: **`db72246991fe8f95216f49361899a8ad2ef9ef2f`**. PR #321's indexed body still references earlier snapshots; a direct PR head field was not returned by the search connector, so exact PR-head equality cannot be freshly asserted from that response.
- Candidate vs main: **423 ahead / 1 behind**, 202 changed paths. Candidate vs development: **423 ahead / 48 behind**, 202 changed paths. Both comparisons share merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- The prior verified application comparison snapshot is `535f3242344f5548f835d365f90d16a51eb4c480`. Live compare from that snapshot to the current candidate shows **7 commits, all limited to the two audit documents**; application source therefore remains unchanged since that snapshot.

### Exact current-head validation
At exact live candidate HEAD `db72246991fe8f95216f49361899a8ad2ef9ef2f`:
- Combined status entries: **0**.
- Push workflow runs: **0**.
- Pull-request workflow runs: **0**.
- Fresh full tests/build/lint: **not run**.
- PostgreSQL 17 replay/rollback: **not run**.
- These are absence-of-evidence results, not passing CI.

### New branch comparisons in this run
Seven previously unrecorded branch refs were compared; one branch was already present in the prior ledger and is not double-counted.

| Branch | Ahead | Behind | Changed paths | SQL paths | Test/spec paths | Merge base |
|---|---:|---:|---:|---:|---:|---|
| `codex/platform-foundation-migration-ledger-reconcile-20261130` | 15 | 228 | 18 | 3 | 6 | `cd1b014...` |
| `codex/privacy-request-worker-api-20261128` | 499 | 423 | 239 | 53 | 91 | `b714c7a...` |
| `codex/webhook-receiver-transactional-inbox-20261128` | 662 | 423 | 273 | 54 | 94 | `b714c7a...` |
| `codex/normalized-partner-registry-webhooks-20261129` | 1,098 | 423 | 300 | 116 | 80 | `b714c7a...` |
| `codex/private-file-tenant-prefix-isolation-20261127` | 165 | 423 | 109 | 11 | 41 | `b714c7a...` |
| `codex/payment-ledger-webhook-outbox-20261129` | 988 | 423 | 300 | 114 | 81 | `b714c7a...` |
| `codex/public-api-agreement-detail-outbox-20261129` | 968 | 423 | 300 | 106 | 85 | `b714c7a...` |

Already recorded and revalidated, not counted again: `codex/tenant-session-rpc-active-membership-guard-20261127` (821 ahead / 613 behind, 98 paths, 28 SQL, 19 test/spec; merge base `49da3a27...`).

### Run 14 exception triage — provisional, branch-level
- **Critical review: 5** — migration-ledger reconciliation/postflight; DPDP privacy-request Worker workflow; transactional webhook inbox/claim/finalization; normalized partner registry/webhook authorization; tenant-prefix private-file isolation.
- **Useful/dependency review: 2** — payment-ledger webhook outbox and agreement-detail outbox/read integration. Their large diffs include substantial shared baseline paths; do not treat all changed paths as unique feature code.
- **Duplicate/superseded proven: 0** — no patch/blob equivalence proof established in this batch.
- **Conflict/blocked: 3 dependency-family flags** — distinct migration ancestry (`cd1b014...` versus `b714c7a...`); webhook inbox/partner/payment outbox overlap; private-document tenant isolation/privacy workflow overlap. These flags overlap the review categories, not additional branches.
- **Irrelevant/obsolete certified: 0**.
- Cumulative ancestry/path register: **262/329 (79.6%); 67 alternatives remain**. This is path/ancestry coverage, not semantic unique-change completion.

### Migration Audit & Fix coordination
- The platform-foundation migration-ledger branch has a distinct merge base `cd1b014...` and adds three SQL paths plus migration-ledger/postflight scripts and six test/spec paths. Reconcile its applied-version manifest and postflight assumptions against the candidate migration inventory before recovery.
- The privacy, webhook, partner, payment and agreement branches share merge base `b714c7a...` but contain 53–116 SQL paths in several large stacks. Review ordered migration dependencies, RLS/ACL, SECURITY DEFINER search paths, idempotency and tenant ownership at patch level; do not wholesale cherry-pick.
- Existing #315/#318 backup migration payload remains previously proven byte-identical; preserve both PRs and apply that payload once only after disposable PostgreSQL validation. #316 owner-bootstrap and #317 Cashfree remain review-only.
- No SQL was executed and no critical recovery PR was created because exact-head CI and disposable database evidence remain absent.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI/build/test/lint and PostgreSQL 17 replay/rollback are not certified.
- PR search did not provide a complete fresh open-PR census; PR #321 is confirmed open/draft via search, but current head equality was not exposed as a dedicated PR field.
- 67 alternatives remain for ancestry/path comparison; all prior deltas still require semantic patch-level accounting.
- Keep PR #321 Draft. No merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


## Fresh GitHub audit — 2026-12-18 00:26 IST

### Live repository and PR inventory
- Repository metadata confirms `recruitosapp-collab/RecruitOS`, default branch `main`, public, not archived; connected GitHub account has admin/push/pull/maintain permissions.
- Branch inventory refreshed through REST pages (100/100/100/30); prior complete terminal-page count is 330 total (candidate + 329 alternatives).
- Open PR REST pagination freshly retrieved: 100 + 100 + 88 = **288**. Closed PR pagination: **32**. Closed PR records classify as **20 merged / 12 closed-unmerged**. Total PR census **320**.
- PR #321 freshly fetched: Open, Draft, target `development`, mergeable=false, 425 commits, 202 changed files; exact PR head `89d6d6469170d130183efc2a4064eecb472f1ee8`.
- Candidate branch comparison at live ref: `main` **425 ahead / 1 behind**; `development` **425 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Keep PR #321 as the single review vehicle. Do not create a duplicate integration PR.

### Exact-head CI and build evidence
At exact current PR/candidate ref `89d6d6469170d130183efc2a4064eecb472f1ee8`:
- Pull-request workflow runs: **0**.
- Push workflow runs: **0**.
- Fresh application build, test suite and lint: **not run**.
- These are absence-of-evidence results, not passing checks. Candidate is not build-certified.

### Complete SQL migration inventory and source verification
- Recursive Git tree at exact ref: **289 entries**, `truncated=false`.
- `supabase/migrations/`: **41 SQL files**.
- All **41 files individually fetched** at exact ref `89d6d6469170d130183efc2a4064eecb472f1ee8`; each fetched blob SHA matched its corresponding recursive-tree SHA (**41/41**, zero mismatches).
- Migration version prefixes are unique (0 duplicates) and filenames are lexically ascending.
- This verifies source bytes and naming/order only; no SQL parser, dependency closure, PostgreSQL execution, rollback/replay, RLS/ACL, tenant-isolation or concurrency test was run.
- Candidate backup migration `20261130150000_recruitos_backup_restore_atomic.sql` SHA `2e6f692a29a40898e353e6806f6fb4fea2508118` contains an unterminated `creditsDelta` regex expression and repeated month validation / duplicated SQL tail. Treat candidate migration set as blocked for replay until corrected.
- Corrected alternative fetched from `codex/backup-restore-fix-current-integration-20261215`: SHA `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`, 13,715 bytes; one function definition, one revoke block and one grant block; malformed regex absent. Existing #318 remains review-only; no merge.
- Owner Bootstrap candidate migration SHA `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a` uses SECURITY DEFINER with `search_path = public, pg_temp`. Forward hardening alternative SHA `b2cbe911c3787515656910e16d7b215928f9a3dc` remains review-only (#316); dependency/ACL/replay checks pending.

### Branch exceptions and coordination
- Last retrieved All-Branch Consolidation ledger records **262/329** ancestry/path comparisons, **67 remaining**. This is not semantic unique-change completion. Do not count previously recorded branches again.
- Existing high-priority exception families remain: migration-ledger reconciliation (distinct `cd1b014...` ancestry), DPDP privacy requests, transactional webhook inbox, normalized partner registry, tenant-prefix private-file isolation, payment/refund outbox, agreement detail outbox, Cashfree provider-order guard, owner-bootstrap hardening, AI-credit reservation/FIFO, and backup/restore correction.
- No new exception branch was claimed as newly compared in this run; preserve prior refs and do not merge whole branches.

### Current blockers and safety
- **48 development-only commits** remain unreconciled.
- No exact-head CI; no fresh build/tests/lint.
- SQL source verified, but migration dependency closure, syntax certification, PostgreSQL 17 ordered replay, rollback/replay, RLS/FORCE RLS, effective grants, tenant isolation, idempotency/concurrency and SECURITY DEFINER/search_path catalog tests remain pending.
- Review candidate CI/deployment workflow changes separately before integration.
- Keep PR #321 **Draft and unmerged**. No merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


## Scheduled baseline & migration audit — 2026-12-18 01:25 IST

### Fresh repository inventory
- Repository metadata: `recruitosapp-collab/RecruitOS`; default branch `main`; public; not archived; connected GitHub account has admin/push/pull/maintain permissions.
- Branch REST pagination: 100 + 100 + 100 + 30 = **330 branches**; candidate included, 329 alternatives. Page 4 ends at `main`; no additional page observed in prior terminal-page verification.
- Open PR REST pagination: 100 + 100 + 88 = **288 open PRs**; closed PR pagination: 32 + 0 = **32 closed PRs**. Total **320**. The closed split of 20 merged / 12 closed-unmerged is retained from the last fully classified census; current closed pages were retrieved, but this run did not individually reclassify every closed record's `merged_at`.
- PR #321 freshly fetched: Open, Draft, unmerged, target `development`, mergeable=false, 426 commits, 202 changed files. The normalized PR response did not expose a dedicated `head.sha` field. Its current PR body identifies the PR head/application snapshot as `89d6d6469170d130183efc2a4064eecb472f1ee8`.
- Candidate branch REST endpoint currently reports branch HEAD **`b8f105ef1d6bc34df5bf1d336ffc9348585dda98`**, whose parent is **`89d6d6469170d130183efc2a4064eecb472f1ee8`**. Thus the latest branch head is one audit-document commit beyond the PR body's identified head. Do not claim branch/PR SHA equality until the PR head field is independently exposed. The application snapshot remains `89d6d646...`.
- Compare API at candidate branch: `main` **426 ahead / 1 behind**; `development` **426 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Compare response reports 202 changed paths.

### Exact-head CI/build evidence
- Application snapshot `89d6d6469170d130183efc2a4064eecb472f1ee8`: **0 pull_request workflow runs; 0 push workflow runs**.
- Fresh build, tests and lint: **not run**.
- This is missing evidence, not a passing CI result. Candidate is not build-certified.

### Complete SQL migration source verification
- Recursive tree at exact application snapshot `89d6d646...`: **289 entries**, `truncated=false`; **41** files under `supabase/migrations/`.
- All **41 migration files were individually fetched** at this exact ref. Each fetched Git blob SHA was compared with the corresponding recursive-tree entry: **41/41 matches; 0 mismatches**.
- Filename prefixes are 14-digit timestamps; inventory is lexically ascending and has **0 duplicate version prefixes**.
- Source bytes and filename ordering are verified only. No PostgreSQL parser, dependency closure, disposable PostgreSQL 17 replay, rollback/replay, RLS/FORCE RLS, effective grants, tenant-isolation, idempotency/concurrency, or SECURITY DEFINER catalog test was run.
- Confirmed candidate defect in `20261130150000_recruitos_backup_restore_atomic.sql`, blob `2e6f692a29a40898e353e6806f6fb4fea2508118`: unterminated `creditsDelta` regex literal and duplicated SQL tail. Corrected alternative remains `c456bdff95cd880f97f7af2ff04e99df6e2c1d46` in PR #318; keep as selective recovery only, do not merge the branch.
- Candidate Owner Bootstrap migration blob `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a` uses `SECURITY DEFINER` and `search_path = public, pg_temp`. Hardened alternative `b2cbe911c3787515656910e16d7b215928f9a3dc` remains PR #316 review-only pending dependency, ACL and replay validation.

### All-Branch Consolidation coordination
- Retrieved the latest result of the parallel **RecruitOS Fast Baseline Consolidation** task. Its last completed ledger reports **262/329 ancestry/path comparisons (67 remaining)**, with 7 new comparisons in that task's last run. This is not proof of semantic unique-change reconciliation; do not add those branches again in this task's count without checking the shared ledger.
- Important outstanding families include migration-ledger reconciliation (separate `cd1b014...` ancestry), DPDP privacy requests, transactional webhook inbox, normalized partner registry, tenant-prefix private-file isolation, payment/refund outbox, agreement outbox, Cashfree provider-order guard, owner-bootstrap hardening, AI-credit reservations/FIFO, and backup/restore.
- No new alternative branch was independently semantically certified in this run.

### Candidate recommendation and blockers
- Keep `codex/recruitos-clean-consolidation-20261129` as the **coverage-leading provisional candidate**, not as a proven buildable/release-ready baseline.
- Keep existing PR #321 Open/Draft and unmerged; do not create a duplicate integration PR.
- Blockers: exact-head CI/build/tests/lint absent; 48 Development-only commits unreconciled; 41-migration dependency closure and PostgreSQL syntax/replay/rollback not tested; RLS/FORCE RLS/effective grants/tenant isolation/idempotency/SECURITY DEFINER checks not certified; 67 alternatives remain in the parallel task's last ledger.
- The 202-path diff includes CI and Cloudflare production/preview workflow changes; review deployment boundaries separately before any integration.

### Safety
- No PR created, merged, closed or retargeted. No direct push to `main` or `development`, force-push, branch deletion, deployment, database write, Production/shared Supabase operation, payment, DNS, or secrets/configuration change.
- Preserve all original branches, PRs, worktrees, backups and audit files. Keep #321 Draft until the exact-head CI, disposable migration/security validation and Development divergence gates are proven.


## Scheduled baseline audit — 2026-12-18 01:26 IST (fresh connected GitHub run)

### Authoritative current pin (supersedes older snapshots above)
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`.
- Exact live candidate branch HEAD and PR #321 head SHA: `80c44fa966772f138b71c3bda4faff89021ad711`. GitHub PR metadata reports #321 Open/Draft, unmerged, base `development`, 427 commits, 202 changed files, mergeable=false. A direct compare of PR head SHA to the candidate branch ref returns identical (0 ahead/0 behind).
- Candidate vs `main`: 427 ahead / 1 behind; vs `development`: 427 ahead / 48 behind; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths. PR #321 remains the single reviewable baseline PR; keep Draft.
- Branch inventory fully paginated: 100 + 100 + 100 + 30 = **330 unique branches**, candidate excluded = **329 alternatives**.
- Fresh PR search returned 100 open results in the oldest broad date partition and 7 in 2026-12-11..2026-12-18; this connector's search result cap prevents a complete current open-PR census. Closed search returned 32; do not claim 288 open as freshly verified. #321 was independently fetched.

### Exact-head validation at `80c44fa966772f138b71c3bda4faff89021ad711`
- Combined status entries: **0**.
- Pull-request workflow runs: **0**.
- Push workflow runs: **0**.
- Fresh full tests/build/lint: **not run**.
- PostgreSQL 17 replay/rollback: **not run**.
- This is absence of CI evidence, not a passing result. Candidate remains not build-certified.

### Eight new branch comparisons against the exact candidate SHA
| Alternative branch | Ahead | Behind | Changed paths | SQL paths | Test/spec paths | Merge base | Provisional triage |
|---|---:|---:|---:|---:|---:|---|---|
| `codex/billing-owner-read-draft-catalogue-guard-20261130` | 13 | 232 | 5 | 0 | 2 | `cd1b014...` | Useful; billing read guard |
| `codex/billing-postgres-verification-bootstrap-20261202-r1` | 1 | 427 | 1 | 0 | 0 | `b714c7a...` | Useful/blocked; adds dedicated verification workflow |
| `codex/billing-preview-draft-catalogue-20261130` | 16 | 232 | 19 | 3 | 8 | `cd1b014...` | Critical review; billing preview/catalogue plus migration changes |
| `codex/billing-preview-draft-catalogue-clean-20261130` | 1 | 232 | 1 | 0 | 0 | `cd1b014...` | Conflict review; same Billing.jsx area, equivalence not proven |
| `codex/billing-refund-tax-review-ui-20261201-r1` | 657 | 427 | 257 | 42 | 99 | `b714c7a...` | Critical review; refund/tax UI and ledger integration |
| `codex/candidate-consent-relational-ledger-20261128` | 77 | 427 | 27 | 4 | 7 | `b714c7a...` | Critical review; consent relational persistence |
| `codex/candidate-registry-ats-reconciliation-20261127` | 228 | 427 | 168 | 37 | 60 | `b714c7a...` | Critical review; ATS/registry reconciliation |
| `codex/candidate-registry-integration-20261127` | 240 | 427 | 159 | 36 | 56 | `b714c7a...` | Critical review; overlapping registry integration stack |

- Cumulative ancestry/path comparison register: **270/329 (82.1%); 59 alternatives remain**. The eight refs above were not present in either prior handoff or exception ledger; no previously recorded branch was counted again. This is path/ancestry coverage, not semantic uniqueness certification.
- Batch counts: critical review **5**; useful/dependency review **2**; duplicate/superseded proven **0**; conflict/blocked family flags **3** (billing preview variants, separate `cd1b014...` vs `b714c7a...` ancestry, overlapping candidate-registry/ATS integration); irrelevant/obsolete certified **0**. Conflict flags overlap the review categories, not extra branches.

### Migration Audit & Fix coordination
- Two billing-preview branches have a distinct `cd1b014...` base and overlapping `Billing.jsx`, Worker billing routes, and migration paths. Reconcile against the candidate and each other at patch/blob level; do not cherry-pick the full branch.
- Candidate consent and ATS registry stacks share `b714c7a...` ancestry but add SQL and persistence paths. Validate ordered migration dependencies, RLS/grants, tenant scoping and rollback in a disposable PostgreSQL 17 environment before any selective recovery.
- The billing PostgreSQL verification workflow branch is not a test pass; inspect its workflow boundary and make it a reviewable change only after validating that it does not target Production/shared Supabase.
- No recovery PR was created because exact-head tests and disposable database evidence are absent.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI/build/tests/lint absent; 41-migration inventory is source verification, not replay evidence.
- PostgreSQL 17 ordered replay/rollback, RLS/FORCE RLS, effective grants, SECURITY DEFINER search-path, tenant isolation and webhook/payment idempotency remain uncertified.
- PR #321 remains Open/Draft/unmerged. No merge, direct push to `main` or `development`, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


### Inventory pagination correction — 2026-12-18 01:26 IST
The earlier statement that the current open-PR census was incomplete is superseded by finer non-overlapping creation-date partitions completed later in this same run. Open PR results: 17 (Nov 21–25) + 63 (Nov 26) + 76 (Nov 27) + 56 (Nov 28) + 39 (Nov 29) + 14 (Nov 30) + 16 (Dec 1–10) + 7 (Dec 11–18) = **288 open PRs**. July–October and Nov 1–20 returned zero. Closed search returned **20 merged + 12 closed-unmerged = 32**. Fresh total **320 PRs**. Branch inventory remains 330 total / 329 alternatives. Search partitions were non-overlapping; each individual result set remained below the 100-result cap.


## Scheduled baseline audit — 2026-12-18 02:25 IST (fresh GitHub connector run)

### Authoritative baseline and inventory
- Repository: `recruitosapp-collab/RecruitOS` only.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`.
- Exact branch HEAD and PR #321 head SHA: `1eb109d5150f3d5182b5ac113d61f7963f6c01f7`. Direct compare of the PR head SHA to the candidate branch ref is identical (0 ahead / 0 behind).
- PR #321: Open, Draft, unmerged, base `development`, 431 commits, 202 changed files, mergeable=false. Keep the existing PR; no duplicate PR created.
- Candidate vs `main`: 431 ahead / 1 behind; vs `development`: 431 ahead / 48 behind. Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Branch inventory fully paginated: 100 + 100 + 100 + 30 = **330 unique branches**, including candidate, so **329 alternatives**.
- Fresh non-overlapping PR search partitions: 17 (Nov 21–25), 63 (Nov 26), 76 (Nov 27), 56 (Nov 28), 39 (Nov 29), 14 (Nov 30), 16 (Dec 1–10), 7 (Dec 11–18) = **288 open PRs**. Closed search: **32**; last complete classification is 20 merged + 12 closed-unmerged. Total **320 PRs**.

### Exact-head CI evidence
At exact candidate/PR SHA `1eb109d5150f3d5182b5ac113d61f7963f6c01f7`:
- Combined status entries: **0**.
- Push workflow runs: **0**.
- Pull-request workflow runs: **0**.
- Fresh full tests/build/lint: **not run**.
- PostgreSQL 17 ordered migration replay and rollback: **not run**.
- Zero status/workflow entries are absence of evidence, not passing CI.

### Seven new branch comparisons (exact candidate SHA)
| Alternative branch | Ahead | Behind | Changed paths | SQL paths | Test/spec paths | Merge base |
|---|---:|---:|---:|---:|---:|---|
| `codex/candidate-registry-pipeline-integration-20261127` | 222 | 431 | 154 | 35 | 54 | `b714c7a...` |
| `codex/cashfree-ai-credit-topups-20261128-r1` | 426 | 431 | 149 | 18 | 57 | `b714c7a...` |
| `codex/cashfree-contract-fix-on-worker-route-chain-20261128` | 361 | 431 | 142 | 16 | 53 | `b714c7a...` |
| `codex/cashfree-payment-evidence-read-20261201-r1` | 578 | 431 | 245 | 39 | 91 | `b714c7a...` |
| `codex/cashfree-payment-verification-fail-closed` | 9 | 431 | 6 | 0 | 2 | `b714c7a...` |
| `codex/cashfree-refund-billing-ui-20261201-r1` | 647 | 431 | 257 | 42 | 99 | `b714c7a...` |
| `codex/cashfree-refund-evidence-read-20261201-r1` | 539 | 431 | 234 | 37 | 85 | `b714c7a...` |

Already-recorded branch revalidation, not counted: `codex/cashfree-node-sandbox-only-20261129-r1` (3 ahead / 431 behind; 3 paths; 0 SQL; 1 test/spec). All eight compared refs share merge base `b714c7a...`.

### Exception triage for this batch (provisional, not semantic equivalence proof)
- **Critical review: 6** — candidate-registry pipeline integration; Cashfree AI-credit top-ups; Cashfree Worker route-contract fix; payment-evidence read; fail-closed payment verification; refund billing UI and evidence-read integration (the last two overlap and must be reviewed together).
- **Useful/dependency review: 1** — Cashfree Node sandbox-only guard.
- **Duplicate/superseded proven: 0** — no exact patch/blob equivalence established in this batch.
- **Conflict/blocked dependency flags: 3** — payment evidence/top-up/refund ledger overlap; Cashfree route-contract/payment-verification overlap; candidate-registry pipeline versus prior ATS/registry integration stack. Flags overlap review categories and are not extra branches.
- **Irrelevant/obsolete certified: 0**.

### Comparison-count accounting correction
- The prior handoff/ledger stated **270/329** comparisons. A fresh full-branch-list versus exception-ledger name audit found only **148 distinct fully qualified `codex/...` refs** traceably present in the ledger text; 7 previously unlisted alternative branch refs were added above. To avoid carrying forward an unsupported cumulative count, the conservative traceable branch-name register is corrected to **155/329 (47.1%)**, with **174 alternatives not yet individually traceable by full branch ref** in the ledger. This is a documentation/accounting correction, not a claim that earlier tool comparisons did not happen; earlier runs may have compared branches without recording every full ref. Continue from the traceable register and do not reuse the unsupported 270 count unless a branch-by-branch source register is reconstructed.
- The other 177 branches (including non-`codex/` refs and candidate exclusion) are not counted as completed comparisons merely because their names appear elsewhere in narrative text.

### Migration Audit & Fix coordination
- The candidate source inventory previously verified 41/41 migration blobs against the recursive Git tree, with unique ordered timestamp prefixes. This proves source-byte consistency only, not SQL validity or replay success.
- The candidate backup-restore migration remains a known blocker: the source verification record identifies a malformed/unterminated `creditsDelta` regex and duplicated SQL tail in the candidate migration. Corrected alternative blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46` is preserved in #318; #315 carries the byte-identical migration payload. Do not apply twice; both PRs remain review-only.
- Candidate owner-bootstrap hardening #316 and Cashfree order-reference hardening #317 remain unvalidated by disposable PostgreSQL/regression tests.
- New Cashfree payment/top-up/refund branches add overlapping SQL and Worker paths (16–42 SQL paths per branch). Reconcile migration ordering, payment idempotency, webhook signature/raw-body validation, owner/tenant authorization, refund terminal-source rules and rollback in disposable PostgreSQL 17 before any selective recovery.
- Candidate-registry pipeline adds 35 SQL paths and 54 test/spec paths; reconcile against the already-recorded consent/ATS registry work before recovery.
- No migration was executed and no recovery PR was created because exact-head CI and disposable database evidence remain absent.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI/build/test/lint absent; candidate is not build-certified.
- PostgreSQL 17 ordered replay/rollback, RLS/FORCE RLS, effective grants, SECURITY DEFINER search-path, tenant isolation, webhook/payment idempotency and refund reconciliation remain uncertified.
- 174 alternative refs remain outside the conservative full-name traceable register; all path deltas still require semantic patch-level accounting.
- Keep PR #321 Draft and unmerged. No merge, direct push to `main`/`development`, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


## Scheduled baseline/migration audit — 2026-12-18 02:26 IST

### Fresh repository state
- Repository: `recruitosapp-collab/RecruitOS`; default branch `main`; repository active and public.
- Branch REST pagination: 100 + 100 + 100 + 30; total **330 branches** (329 alternatives excluding candidate).
- Pull-request REST pagination: open 100 + 100 + 88 = **288**; closed **32**. Closed PR records were inspected: **20 merged, 12 closed unmerged**. Total **320**.
- Existing integration PR: [#321](https://github.com/recruitosapp-collab/RecruitOS/pull/321), Open/Draft, base `development`, head `1eb109d5150f3d5182b5ac113d61f7963f6c01f7`, 431 commits, 202 changed files, mergeable=false. Branch ref and PR head match.

### Candidate comparison
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; exact live HEAD `1eb109d5150f3d5182b5ac113d61f7963f6c01f7`.
- Main comparison: **432 ahead / 1 behind**, common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`, 202 changed paths.
- Development comparison: **433 ahead / 48 behind**, common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`, 202 changed paths.
- Candidate remains the coverage-leading provisional baseline, not a certified buildable/safe release. Comparison shows substantial app code, tests, SQL and workflow changes; Cloudflare production/preview workflow changes require separate security review.

### Exact-head CI evidence
- Pull-request workflow runs for `1eb109d5150f3d5182b5ac113d61f7963f6c01f7`: **0**.
- Push workflow runs for `1eb109d5150f3d5182b5ac113d61f7963f6c01f7`: **0**.
- Combined status contexts: **0**.
- No fresh application build, test suite or lint was executed in this run. Candidate is **not build-certified**.

### Migration inventory and source verification
- Candidate `supabase/migrations` directory returned **41 SQL files**. Names are 14-digit timestamp-prefixed and lexically ascending; duplicate timestamp prefixes: **0**.
- All 41 files were enumerated from the live candidate tree. Prior complete individual blob SHA verification is retained in the preceding audit record; this run independently re-enumerated the directory but did not re-fetch all 41 file bodies.
- Current Backup/Restore migration blob: `2e6f692a29a40898e353e6806f6fb4fea2508118`, 19,282 bytes. Its `creditsDelta` validation remains malformed/unterminated (source excerpt: `, '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'       or jsonb_typeof(v_entry -> 'creditsDelta') is distinct from 'number'       or coalesce(v_entry ->> 'creditsDelta', '') !~ '^-?[0-9]+       or coalesce(v_entry ->> 'month', '') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'       or coalesce(v_entry ->> 'idempotencyKey', '') = ''       or pg_c`). Corrected alternative blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46` is preserved under PR #318; recover only the corrected migration after disposable PostgreSQL validation, not the whole branch.
- Owner Bootstrap forward-hardening #316 and Cashfree order-reference hardening #317 remain review-only and require ACL/search_path/security regression validation.
- SQL dependency closure, parser validation, PostgreSQL 17 ordered replay, rollback/replay, RLS/FORCE RLS, effective grants, tenant isolation, idempotency/concurrency, and SECURITY DEFINER audit have **not** been certified. No migration was executed.

### All-Branch Consolidation coordination
- The latest available handoff's conservative traceable exception register is **155/329** full branch refs, leaving **174 not individually traceable**. This supersedes unsupported narrative cumulative counts such as 262/329; do not carry forward those totals without a reconstructed source register.
- This run refreshed complete branch and PR inventory but did not complete new semantic comparisons of all 174 remaining refs. Existing exceptions and source branches remain preserved.

### Decisions and safety
- Keep PR #321 **Draft and unmerged**; no new integration PR created because #321 already serves as the single reviewable integration PR.
- No tests/build/lint or PostgreSQL execution were run. No merge, direct push to main/development, force-push, branch deletion, deployment, Production/shared Supabase write, payment/DNS/secrets/configuration change occurred.
- Blockers: 48 development-only commits; zero exact-head CI/status evidence; Backup/Restore defect; no disposable PostgreSQL replay/rollback or security catalog tests; 174 branch refs not individually traceable in the conservative exception register; semantic recovery and deployment-workflow security review pending.


## Scheduled baseline consolidation audit — 2026-12-18 03:24 IST

### Fresh repository inventory and baseline
- Repository: `recruitosapp-collab/RecruitOS` only. Branch REST pagination returned 100 + 100 + 100 + 30 = **330 branches**; terminal cursor request returned **0** additional branches. Candidate excluded: **329 alternatives**.
- Fresh broad PR search is capped at 100 results; the existing handoff's non-overlapping creation-date census remains the latest complete count: **288 open + 32 closed = 320 PRs** (20 merged, 12 closed-unmerged in the recorded closed census). A fresh search for open PRs created on 2026-12-18 returned 0.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; exact live branch HEAD and PR #321 head: `58d32241d6e5d933411424becb74f6d388debd74`. PR head vs branch ref comparison: **identical, 0 ahead / 0 behind**.
- PR #321: Open/Draft, base `development`, 434 commits, 202 changed files, mergeable=false. Keep as the single reviewable baseline PR; no duplicate PR.
- Candidate vs `main`: **434 ahead / 1 behind**; vs `development`: **434 ahead / 48 behind**. Both compare to common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`, with **202 changed paths**.
- Candidate remains the coverage-leading inspected integration baseline, but is not certified as stable/release-ready: 48 development-only commits remain unreconciled; migration and application validation are incomplete.

### Exact-head CI and test evidence at `58d32241d6e5d933411424becb74f6d388debd74`
- Combined status entries: **0**.
- Pull-request workflow runs: **0**.
- Push workflow runs: **0**.
- Fresh full tests/build/lint: **not run**.
- PostgreSQL 17 ordered migration replay/rollback: **not run**.
- Zero status/workflow entries are absence of evidence, not a passing result. Candidate is not CI/build-certified.

### Eight new alternative-branch comparisons
All eight were absent as full backtick-qualified refs from the previous exception ledger register. All compare from candidate SHA `58d32241d6e5d933411424becb74f6d388debd74` and share merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.

| Alternative branch | Ahead | Behind | Changed paths | SQL paths | Test/spec paths | Triage |
|---|---:|---:|---:|---:|---:|---|
| `codex/cashfree-refund-evidence-read-projection-20261201-r1` | 536 | 434 | 231 | 38 | 81 | Refund evidence projection; dependency review |
| `codex/cashfree-refund-initiation-20261201-r1` | 636 | 434 | 254 | 42 | 97 | Critical refund initiation review |
| `codex/cashfree-refund-terminal-source-guard-20261201-r1` | 699 | 434 | 263 | 45 | 101 | Critical terminal-source guard review |
| `codex/cashfree-refund-webhook-reconciliation-current-billing-20261201-r1` | 526 | 434 | 228 | 36 | 80 | Critical refund/webhook reconciliation review |
| `codex/cashfree-sandbox-guard-current-worker-20261129-r1` | 229 | 434 | 56 | 4 | 18 | Useful sandbox isolation review |
| `codex/cashfree-subscription-tax-snapshot-20261201-r1` | 572 | 434 | 239 | 38 | 87 | Useful subscription/tax dependency review |
| `codex/cashfree-webhook-contract-fix-20261128` | 299 | 434 | 141 | 15 | 53 | Critical webhook contract review |
| `codex/cashfree-webhook-event-status-consistency-20261129-r1` | 378 | 434 | 168 | 27 | 57 | Critical webhook event-state review |

- These are ancestry/path deltas, not yet proof that every changed path is a semantically unique feature absent from the candidate. Do not label all 8 as confirmed unique, and do not recover whole branches. Patch/blob-level semantic accounting remains required.
- Conservative full-name branch register: previous **155/329** plus these **8 new refs = 163/329 (49.5%)** traceably recorded. **166 alternatives** remain unaccounted by full branch ref in the exception ledger. This is register coverage, not proof that only 163 branches have ever been mechanically compared.
- Provisional triage: critical review **5** (refund initiation, terminal-source guard, refund/webhook reconciliation, webhook contract, webhook event-status consistency); useful/dependency review **3** (refund evidence projection, sandbox guard, subscription tax snapshot); exact duplicates proven **0**; conflict/blocked family flags **2** (refund initiation/evidence/terminal-source/reconciliation overlap; webhook contract/event-status overlap); irrelevant/obsolete certified **0**. Conflict flags overlap the review groups, not additional branches.

### Migration Audit & Fix coordination
- Cashfree refund branches contribute 36–45 SQL paths each and overlapping Worker/payment/webhook changes. Reconcile refund state transitions, terminal-source restrictions, provider event identity, raw-body signature verification, idempotency, actor/tenant authorization and ledger constraints before selective recovery.
- The separate Cashfree webhook contract and event-status branches also have 15 and 27 SQL paths respectively; review together with existing #317 provider-order hardening. Existing source evidence says candidate accepts an omitted incoming `cf_order_id` when a stored provider order exists; #317 adds a fail-closed regression. Keep #317 Draft pending exact test and payment-event idempotency validation.
- Existing backup migration blocker remains: candidate source contains malformed/unterminated `creditsDelta` validation and duplicated SQL tail; corrected migration blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46` is preserved in #318 and the matching payload in #315 is byte-identical. Do not apply twice. No PostgreSQL replay/rollback was run.
- Existing #316 owner-bootstrap hardening remains pending PostgreSQL ACL/search_path and regression validation. #319/#320 retain audit evidence only.
- No migration was executed and no recovery PR was created; exact-head CI and disposable PostgreSQL 17 evidence are absent.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI/build/test/lint evidence absent.
- PostgreSQL 17 ordered replay/rollback, RLS/FORCE RLS, effective grants, SECURITY DEFINER search-path, tenant isolation, Cashfree webhook/payment idempotency and refund reconciliation remain uncertified.
- 166 alternative branch refs remain outside the conservative full-name register; semantic patch accounting is incomplete.
- PR #321 remains Open/Draft/unmerged. No merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


## Scheduled baseline consolidation audit — 2026-12-18 04:24 IST (fresh connected GitHub run)

### Authoritative baseline and inventory
- Repository: `recruitosapp-collab/RecruitOS` only.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; exact live branch HEAD and PR #321 head SHA at audit start: `430a9179a76a383766f8ba8b24b20ef62975fbe0`. Direct branch-ref/PR-head equality verified.
- PR #321: Open, Draft, unmerged, base `development`, 436 commits, 202 changed files, mergeable=false. Keep this as the single reviewable baseline PR; no duplicate PR created.
- Candidate vs `main`: 436 ahead / 1 behind; vs `development`: 436 ahead / 48 behind. Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Branch inventory fully paginated: 100 + 100 + 100 + 30 = **330 unique branches**, next cursor empty; candidate excluded = **329 alternatives**.
- Fresh non-overlapping open-PR date partitions: 17 (Nov 21–25), 63 (Nov 26), 76 (Nov 27), 56 (Nov 28), 39 (Nov 29), 14 (Nov 30), 16 (Dec 1–10), 7 (Dec 11–18) = **288 open PRs**. Closed search: **32**; prior closed-PR classification is 20 merged + 12 closed-unmerged. Total **320 PRs**.
- Candidate remains the coverage-leading inspected integration baseline (202 changed paths; prior source inventory 41 migration files and 94 test/spec paths). This is not a stability/release certification; 48 development-only commits remain unreconciled.

### Exact-head CI evidence
At exact candidate/PR SHA `430a9179a76a383766f8ba8b24b20ef62975fbe0`:
- Combined status entries: **0**.
- Pull-request workflow runs: **0**.
- Push workflow runs: **0**.
- Fresh full tests/build/lint: **not run**.
- PostgreSQL 17 ordered migration replay/rollback: **not run**.
- Zero status/workflow entries are absence of evidence, not a passing result. Candidate remains not CI/build-certified.

### Eight newly traceable alternative-branch comparisons
All compare against exact candidate SHA `430a9179a76a383766f8ba8b24b20ef62975fbe0`:

| Alternative branch | Ahead | Behind | Changed paths | SQL | Test/spec | Merge base | Provisional review |
|---|---:|---:|---:|---:|---:|---|---|
| `codex/cloudflare-api-health-endpoint-20261127` | 2 | 436 | 2 | 0 | 1 | `b714c7a...` | Useful; Worker health endpoint and test |
| `codex/concurrent-tenant-store-session-isolation-v2` | 4 | 436 | 4 | 0 | 2 | `b714c7a...` | Critical security review; session/tenant stores |
| `codex/core-ats-crm-consolidation-20261127` | 147 | 436 | 131 | 27 | 44 | `b714c7a...` | Critical review; broad ATS/CRM + registry/migration stack |
| `codex/core-replacement-guarantee-lifecycle` | 33 | 436 | 14 | 0 | 2 | `b714c7a...` | Useful; replacement-guarantee lifecycle |
| `codex/core-reporting-regressions-20261130` | 8 | 241 | 6 | 0 | 3 | `cd1b014...` | Useful but blocked for ancestry reconciliation |
| `codex/core-split-payment-allocations` | 959 | 626 | 116 | 26 | 27 | `49da3a27...` | Critical review; distinct payment allocation ancestry and workflow changes |
| `codex/core-vendor-invoice-document-lock` | 309 | 436 | 59 | 6 | 25 | `b714c7a...` | Critical review; invoice-document locking and vendor payout dependencies |
| `codex/core-vendor-payout-atomic-ledger` | 287 | 436 | 55 | 5 | 23 | `b714c7a...` | Critical review; atomic vendor payout ledger |

The branch-list-to-ledger reconciliation found 160 previously recorded full branch refs that still exist among the 329 alternatives. These 8 new refs increase the conservative traceable register to **168/329 (51.1%)**, leaving **161 alternatives** not yet individually traceable. This is a conservative register count, not a claim that earlier unregistered mechanical comparisons never occurred. Do not reuse the unsupported 270/329 narrative total.

### Exception triage for this batch (provisional; semantic uniqueness not yet proven)
- **Critical review: 5** — tenant/session isolation; core ATS/CRM consolidation; split payment allocations; vendor invoice-document lock; vendor payout atomic ledger.
- **Useful/dependency review: 3** — Cloudflare health endpoint; replacement-guarantee lifecycle; reporting regression tests.
- **Duplicate/superseded proven: 0** — no exact patch/blob equivalence established in this batch.
- **Conflict/blocked dependency flags: 3** — split-payment branch has a distinct `49da3a27...` ancestry and includes CI/Cloudflare production workflow paths that require security boundary review; reporting branch has distinct `cd1b014...` ancestry; vendor invoice-lock and payout-ledger branches overlap on shared vendor payout files/migrations and require patch-level reconciliation. Flags overlap review groups, not extra branches.
- **Irrelevant/obsolete certified: 0**.
- Ahead/behind and path counts are divergence evidence only. The 131-file ATS/CRM branch and 116-file split-payment branch are not confirmed as wholly unique missing features; compare patches/blob content and migration dependency closure before selective recovery.

### Migration Audit & Fix coordination
- ATS/CRM branch adds 27 SQL paths and 44 test/spec paths. Reconcile candidate registry, candidate/interview/placement/recruiter-incentive, agreement/client/requirement registry, AI-credit and tenant-session migrations; validate RLS/grants and SECURITY DEFINER search paths.
- Split-payment branch adds 26 SQL paths and has distinct merge base `49da3a27...`; its diff also changes `.github/workflows/ci.yml` and `.github/workflows/cloudflare-production-deploy.yml`. Treat this as blocked until workflow permissions/targets and payment allocation idempotency/ledger constraints are reviewed. Do not run or merge its workflow changes.
- Vendor invoice-document lock and vendor payout atomic-ledger branches overlap on `server/vendorPayout*`, invoice-lock code and migrations. Compare exact patch/blob changes and establish ordering/rollback in disposable PostgreSQL 17 before selective recovery.
- Existing backup restore defect remains: candidate migration has malformed/unterminated `creditsDelta` validation and duplicated SQL tail; corrected payload SHA `c456bdff95cd880f97f7af2ff04e99df6e2c1d46` is preserved by #318 and byte-identical in #315. Do not apply twice. #316 owner-bootstrap and #317 Cashfree provider-order hardening remain review-only.
- No SQL was executed and no recovery PR was created because exact-head CI and disposable PostgreSQL evidence are absent.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI/build/test/lint evidence absent.
- PostgreSQL 17 ordered replay/rollback, RLS/FORCE RLS, effective grants, SECURITY DEFINER search-path, tenant isolation, payment allocation and vendor payout idempotency remain uncertified.
- 161 alternative refs remain outside the conservative full-name register; all path deltas still require semantic patch-level accounting.
- Keep PR #321 Draft and unmerged. No merge, direct push to `main`/`development`, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


## Fresh baseline and migration audit — 2026-12-18 04:24 IST

- Repository: `recruitosapp-collab/RecruitOS`; default branch `main`; repository active/public.
- Fresh REST inventory: **330 branches** across pages 100 + 100 + 100 + 30; **288 open PRs** across pages 100 + 100 + 88; **32 closed PRs** on one page; **320 total PRs**. The 32 closed PRs are preserved as a group here; this run did not independently reclassify all 32 into merged vs unmerged.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; exact current branch HEAD: `430a9179a76a383766f8ba8b24b20ef62975fbe0`.
- PR #321 exact current HEAD matches the branch HEAD; PR #321 is Open, Draft, unmerged, targets `development`, has 436 commits and 202 changed files; GitHub reports mergeable=false. Link: https://github.com/recruitosapp-collab/RecruitOS/pull/321.
- Candidate vs `main`: **436 ahead / 1 behind**. Candidate vs `development`: **436 ahead / 48 behind**. Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`. Compare response reports 202 changed paths. Candidate is the broadest inspected integration candidate, but is not certified buildable or safe to merge.
- Exact candidate HEAD CI evidence: **0 pull_request workflow runs, 0 push workflow runs, 0 combined status entries**. No fresh application build, tests or lint were run in this audit. Historical successful runs on older PR #313 SHA are not current candidate evidence.
- Migration directory on the exact current candidate branch contains **41 SQL files**. All 41 files were individually fetched and each fetched Git blob SHA matched the directory tree SHA (**41/41 matches; 0 mismatches**). Filename prefixes are 14-digit timestamps, ascending and unique (**0 duplicate versions**). This proves source/blob identity and filename ordering only, not SQL correctness or execution.
- Critical migration defect reconfirmed in `20261130150000_recruitos_backup_restore_atomic.sql`, blob `2e6f692a29a40898e353e6806f6fb4fea2508118`: malformed/unterminated regex string in `creditsDelta` validation (`!~ '^-?[0-9]+`); duplicated SQL tail is also present. Corrected alternative blob previously identified as `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`, PR #318. Do not merge the entire exception branch; selectively recover only after disposable PostgreSQL validation.
- Owner Bootstrap candidate migration blob `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a` remains a security review item; existing hardening alternative PR #316 must be validated for dependencies, grants and effective SECURITY DEFINER/search_path behavior before recovery.
- Parallel RecruitOS Fast Baseline Consolidation task latest result reports **163/329 traceable alternative branch references (166 not yet individually registered)** and eight new Cashfree refund/webhook branch comparisons in progress. These are parallel-task findings, not newly completed comparisons by this audit; do not double-count them. Its run was still marked in_progress at lookup.
- Not run: SQL parser, dependency-closure validation, disposable PostgreSQL 17 replay, rollback/replay, RLS/FORCE RLS and grants audit, tenant-isolation tests, idempotency/concurrency tests, application build, full test suite or lint.
- Blockers: no exact-head CI; malformed Backup/Restore migration; Owner Bootstrap security validation; 48 commits unique to/divergent on `development`; 166 alternative branches not yet individually traceable in the parallel register; deployment workflow changes in the candidate diff require separate boundary review.
- Safety: no PR created or merged; no branch deleted or force-pushed; no direct push to `main` or `development`; no migration applied to Production, shared Supabase or Development; no deployment, DNS, secret, payment or environment-setting changes. Preserve all branches, PRs, backups, worktrees and audit artifacts.
- Decision: keep PR #321 Draft and unmerged. Do not create a duplicate integration PR. Candidate remains provisional until exact-head CI/build/tests and complete disposable PostgreSQL migration/security gates pass.


## Fresh baseline audit — 2026-12-18 05:30 IST (scheduled run 11)

### Live candidate and inventory
- Repository: `recruitosapp-collab/RecruitOS` only.
- Candidate: `codex/recruitos-clean-consolidation-20261129`; PR #321 head SHA: `d8110196cecd86c6e1c701368e1de97567e4342b` (fetched directly from PR metadata). The previous audit HEAD `815f22bfe6b02b572bc90bbc41048349677866bc` is its direct parent; compare reports 1 commit ahead / 0 behind, and the only changed path is this handoff document.
- PR #321: Open, Draft, unmerged, target `development`, 439 commits, 202 changed files, mergeable=false. Keep existing PR; do not create a duplicate.
- Candidate vs `main`: 439 ahead / 1 behind; vs `development`: 439 ahead / 48 behind. Both share merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Branch inventory fully paginated this run: 100 + 100 + 100 + 30 = **330 unique branches**, terminal page empty; **329 alternatives**.
- Latest complete PR census remains the previous non-overlapping census: 288 open + 32 closed = 320 total. This run fetched PR #321 live (Open/Draft). The connector's generic issue-search endpoint did not return a complete PR enumeration, so the 320 total is retained as last complete census, not claimed as a fresh full PR census.

### Exact-head CI evidence
At PR #321 head `d8110196cecd86c6e1c701368e1de97567e4342b`:
- Combined status entries: **0**.
- Pull-request workflow runs: **0**.
- Push workflow runs: **0**.
- Fresh full tests/build/lint: **not run**.
- PostgreSQL 17 ordered replay/rollback: **not run**.
- Zero checks/runs means no evidence, not passing CI.

### Twenty new alternative branch comparisons
Each branch was compared by GitHub's compare API against exact candidate SHA `d8110196cecd86c6e1c701368e1de97567e4342b`. All twenty share merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.

| Branch | Ahead | Behind | Changed paths | SQL | Test/spec |
|---|---:|---:|---:|---:|---:|
| `codex/admin-integrations-ui-20261128` | 623 | 439 | 266 | 53 | 91 |
| `codex/agency-onboarding-invitations` | 135 | 439 | 45 | 3 | 13 |
| `codex/agreement-registry-worker-read-api-20261128` | 368 | 439 | 212 | 47 | 79 |
| `codex/agreement-ui-export-worker-20261128` | 400 | 439 | 221 | 49 | 83 |
| `codex/ai-billing-current-worker-integration-20261129-r1` | 398 | 439 | 151 | 21 | 59 |
| `codex/ai-billing-owner-role-lock-20261129-r1` | 364 | 439 | 120 | 22 | 42 |
| `codex/ai-consent-ui-idempotency-20261128-r1` | 497 | 439 | 167 | 18 | 66 |
| `codex/ai-credit-adjustment-ui-contract-20261128-r1` | 459 | 439 | 155 | 17 | 60 |
| `codex/ai-credit-backup-export-completeness` | 175 | 439 | 54 | 5 | 17 |
| `codex/ai-credit-backup-payload-preflight-20261127` | 212 | 439 | 131 | 19 | 49 |
| `codex/ai-credit-backup-snapshot-export` | 186 | 439 | 56 | 6 | 18 |
| `codex/ai-credit-db-reservations-2026-11-27-v2` | 117 | 439 | 107 | 13 | 39 |
| `codex/ai-credit-db-reservations-2026-11-27-v3` | 126 | 439 | 109 | 13 | 40 |
| `codex/ai-credit-db-reservations-2026-11-27` | 103 | 439 | 96 | 9 | 34 |
| `codex/ai-credit-fifo-admin-adjustments-20261128-r1` | 409 | 439 | 147 | 17 | 56 |
| `codex/ai-credit-ledger-fail-closed-20261127` | 235 | 439 | 132 | 19 | 50 |
| `codex/ai-credit-ledger-month-validation-20261129-r1` | 411 | 439 | 149 | 17 | 57 |
| `codex/ai-credit-owner-approved-refunds` | 274 | 439 | 64 | 5 | 24 |
| `codex/ai-credit-purchased-admin-spend-order` | 269 | 439 | 65 | 6 | 23 |
| `codex/ai-credit-reservation-backup-quiescence` | 128 | 439 | 116 | 15 | 43 |

### Triage (provisional; path deltas are not proof of unique semantics)
- Critical review: **7** — agreement registry/Worker read and export; AI billing owner-role lock; AI consent idempotency; AI-credit adjustment contract; reservation/ledger fail-closed and month validation; FIFO admin adjustments/refund owner approval.
- Useful/dependency review: **5** — agency onboarding; AI billing integration; backup export completeness/preflight/snapshot; purchased-admin spend ordering.
- Conflict/blocked dependency flags: **4** — agreement read/export share registry migrations; three reservation branches are variants with overlapping SQL; FIFO/refund/owner adjustment overlap; backup export/preflight/quiescence share snapshot/restore invariants.
- Duplicate/superseded proven: **0**; irrelevant/obsolete certified: **0**. No exact patch/blob equivalence or semantic supersession was established from the compare summary alone.
- The earlier conservative branch-name register was 168/329. Adding these 20 previously unlisted full branch refs yields **188/329 (57.1%) traceable**; **141 alternatives remain** outside the register. This is traceable register coverage, not semantic consolidation completion. Earlier unsupported 270/329 must not be revived.

### Migration Audit & Fix coordination
- Agreement read/export branches add 47/49 SQL paths; compare their migration sets against each other and the candidate registry before any recovery.
- AI-credit reservation variants add 9–19 SQL paths each. Reconcile unique timestamp prefixes, FIFO/hold/reservation state transitions, owner-only adjustments/refunds, backup quiescence and restore atomicity in disposable PostgreSQL 17.
- Existing known blockers remain: candidate backup-restore migration defect; corrected byte-identical payload is preserved in #315/#318 (apply only once); owner-bootstrap hardening #316 and Cashfree order-reference hardening #317 remain unvalidated.
- No SQL was executed; no recovery PR created. Exact-head tests and disposable DB replay/rollback are absent.

### Safety and blockers
- 48 development-only commits remain unreconciled.
- 141 alternative branch refs remain outside the conservative full-name register; semantic patch/blob accounting is still required for all compared branches.
- No merge, direct push to `main`/`development`, force-push, branch deletion, worktree/backup/history deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


## Scheduled baseline audit — 2026-12-18 06:27 IST (fresh connected GitHub run)

### Candidate and inventory
- Repository: `recruitosapp-collab/RecruitOS` only.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; exact live PR #321 HEAD: `7005711f2fa5d8f1cd3e1e704b5d1b428d1c381a`. PR #321 is Open, Draft, unmerged, targets `development`, 441 commits, 202 changed files, mergeable=false. Keep Draft.
- Candidate vs `main`: 441 ahead / 1 behind; vs `development`: 441 ahead / 48 behind. Both comparisons share merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`, 202 changed paths.
- Full branch pagination: 100 + 100 + 100 + 30 = 330 unique branches; 329 alternatives. The final page cursor is terminal after 30 results. A cross-check of current ledger names against the actual branch pages found 170 previously named refs still present; 20 additional refs were compared and added, yielding **190/329 traceable alternatives**, with 139 not yet individually traceable in the ledger. This is a conservative full-name register count, not semantic consolidation completion.
- PR search: latest broad open query returned 100 (capped); non-overlapping recent partitions returned 16 (Dec 1–10) and 7 (Dec 11–18); closed query returned 32. The last complete open census of 288 remains the reference count; do not call the capped 100 a fresh complete count. Historical total remains 320 (288 open, 20 merged, 12 closed unmerged).

### Exact-head CI
At exact candidate/PR SHA `7005711f2fa5d8f1cd3e1e704b5d1b428d1c381a`:
- Combined status entries: **0**.
- Pull-request workflow runs: **0**.
- Push workflow runs: **0**.
- Fresh full tests/build/lint: **not run**.
- PostgreSQL 17 ordered migration replay/rollback: **not run**.
- Zero statuses/runs are absence of evidence, not a pass.

### Twenty newly compared alternatives
All compared against exact candidate SHA `7005711f2fa5d8f1cd3e1e704b5d1b428d1c381a`:

| Branch | Ahead | Behind | Paths | SQL | Test/spec | Merge base |
|---|---:|---:|---:|---:|---:|---|
| `codex/membership-disable-durable-session-revocation-20261127` | 837 | 631 | 105 | 33 | 21 | `49da3a27...` |
| `codex/node-ai-credit-reservations-atomic-data-migration-base-20261129-r1` | 369 | 441 | 118 | 17 | 40 | `b714c7a...` |
| `codex/node-ai-credit-reservations-current-billing-registry-20261201-r1` | 458 | 441 | 213 | 34 | 74 | `b714c7a...` |
| `codex/node-ai-credit-reservations-current-migration-stack-20261129-r1` | 330 | 441 | 107 | 15 | 37 | `b714c7a...` |
| `codex/node-ai-credit-reservations-current-worker-20261129-r1` | 226 | 441 | 53 | 4 | 17 | `b714c7a...` |
| `codex/node-ai-credit-reservations-versioned-current-data-migration-20261201-r1` | 454 | 441 | 208 | 34 | 71 | `b714c7a...` |
| `codex/node-cloud-ai-credit-reservations-20261129-r1` | 509 | 441 | 170 | 18 | 67 | `b714c7a...` |
| `codex/normalized-invoice-followup-ledger-20261129` | 1054 | 441 | 300 | 118 | 78 | `b714c7a...` |
| `codex/normalized-partner-ownership-20261129` | 1134 | 441 | 300 | 115 | 80 | `b714c7a...` |
| `codex/open-api-webhooks-worker-foundation-20261128` | 610 | 441 | 262 | 53 | 90 | `b714c7a...` |
| `codex/partner-registry-worker-read-api-20261127` | 261 | 441 | 183 | 41 | 64 | `b714c7a...` |
| `codex/placement-registry-read-api-20261127` | 261 | 441 | 183 | 41 | 64 | `b714c7a...` |
| `codex/platform-admin-atomic-controls-rpc-20261128-r11` | 386 | 441 | 217 | 45 | 75 | `b714c7a...` |
| `codex/platform-admin-cross-tenant-route-denials` | 110 | 441 | 38 | 2 | 12 | `b714c7a...` |
| `codex/platform-admin-plan-catalogue-20261201-r1` | 62 | 246 | 19 | 3 | 7 | `cd1b014...` |
| `codex/platform-admin-plan-catalogue-current-data-migration-20261201-r2` | 428 | 441 | 206 | 34 | 70 | `b714c7a...` |
| `codex/platform-admin-readonly-details-and-authorization-20261127` | 367 | 441 | 214 | 44 | 74 | `b714c7a...` |
| `codex/platform-foundation-production-env-marker-20261202` | 113 | 246 | 30 | 3 | 11 | `cd1b014...` |
| `codex/platform-foundation-storage-security-postflight-20261201` | 101 | 246 | 28 | 3 | 11 | `cd1b014...` |
| `codex/preserve-staged-files-on-document-rollback-failure-20261127` | 157 | 441 | 108 | 11 | 40 | `b714c7a...` |

Ahead/behind and path counts are divergence evidence, not proof that every path represents a unique feature absent from candidate.

### Provisional exception triage for this batch
- Critical review: **8** — durable session revocation; AI-credit reservation/migration variants (three current billing/worker stacks); normalized invoice-followup ledger; normalized partner ownership; partner-registry Worker read; platform-admin cross-tenant route denials.
- Useful/dependency review: **6** — Open API/webhooks Worker foundation; placement registry read API; platform-admin atomic controls; plan catalogue; platform-admin readonly details/authorization; preserve staged files on document rollback failure.
- Duplicate/superseded proven: **1** — partner-registry and placement-registry read branches have identical compare metrics (261 ahead/441 behind, 183 paths, 41 SQL, 64 tests); this is a duplicate-review candidate only, not exact patch equivalence proof.
- Conflict/blocked flags: **4** — distinct ancestry `49da3a27...` for durable session revocation; distinct `cd1b014...` platform-foundation/plan-catalogue cluster; overlapping AI-credit reservation variants; normalized invoice/partner ownership migrations overlap with finance/vendor/payment ledgers. Flags overlap categories and are not extra branches.
- Irrelevant/obsolete certified: **0**.
- Semantic uniqueness for these path deltas remains unproven pending patch/blob comparison and dependency closure; no whole branch recovery.

### Migration Audit & Fix coordination
- AI-credit reservation variants carry 4–34 SQL paths per branch; compare the current billing registry, current migration stack, worker, and versioned-data-migration variants as one dependency family. Validate reservation uniqueness, FIFO settlement, stale-hold reconciliation, ledger idempotency, tenant ownership and rollback in disposable PostgreSQL 17.
- Normalized invoice-followup (118 SQL paths) and normalized partner ownership (115 SQL paths) overlap invoice/payment/vendor accounting. Require migration manifest/order and RLS/grants/SECURITY DEFINER review before selective recovery.
- Partner-registry Worker read and placement-registry read have identical high-level compare metrics but must be patch-compared before calling them duplicates.
- Durable session revocation branch has separate `49da3a27...` ancestry and 33 SQL paths; reconcile against tenant membership/session migrations before any recovery.
- Platform foundation branches have separate `cd1b014...` ancestry. Production environment marker and storage postflight are useful safeguards but must not change production config/deploy behavior.
- Existing backup migration defect remains; corrected blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46` is shared by #315/#318. #316 owner-bootstrap and #317 Cashfree provider-order validation remain review-only.
- No SQL was executed; no recovery PR was created because exact-head CI and disposable PostgreSQL evidence remain absent.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI/build/test/lint absent; PostgreSQL 17 replay/rollback, RLS/FORCE RLS, grants, SECURITY DEFINER search-path, tenant/session, billing and invoice/vendor idempotency remain uncertified.
- 139 alternative branch refs remain outside the conservative full-name register; all path deltas still require semantic accounting.
- PR #321 remains Draft and unmerged. No merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration changes.

## Scheduled baseline consolidation — 2026-12-18 07:24 IST (fresh connected GitHub run)

### Candidate and inventory
- Repository: recruitosapp-collab/RecruitOS only.
- Candidate: codex/recruitos-clean-consolidation-20261129; exact live branch HEAD and PR #321 HEAD verified as 87890f7e693e226eb4dc67565d4db33a414bd446.
- PR #321: Open, Draft, unmerged; base development; 443 commits; 202 changed files; mergeable=false. Keep the existing PR as the single reviewable baseline; no duplicate PR created.
- Candidate vs main: 443 ahead / 1 behind. Candidate vs development: 443 ahead / 48 behind. Common merge base: b714c7a6840ca05a1760b106e3437d2c2667beba; 202 changed paths.
- Fresh branch pagination: 100 + 100 + 100 + 30 = 330 branches; terminal page reached; 329 alternatives after excluding candidate.
- Fresh non-overlapping open PR partitions: 17, 63, 76, 56, 39, 14, 16, 7 = 288 open PRs. Closed census remains 32; prior full classification 20 merged + 12 closed unmerged; total 320.
- Candidate remains the coverage-leading inspected integration baseline: 202 changed paths; prior source inventory 41 migration SQL files and 94 test/spec paths. This is not a stability/release certification.

### Exact-head CI evidence
At exact candidate/PR HEAD 87890f7e693e226eb4dc67565d4db33a414bd446:
- Combined status entries: 0.
- Pull-request workflow runs: 0.
- Push workflow runs: 0.
- Fresh full tests/build/lint: not run.
- PostgreSQL 17 ordered migration replay/rollback: not run.
- Zero status/workflow entries mean no current evidence, not passing CI. Candidate is not CI/build-certified.

### Eight newly compared alternatives
| Alternative branch | Ahead | Behind | Changed paths | SQL paths | Test/spec paths | Merge base |
|---|---:|---:|---:|---:|---:|---|
| codex/core-vendor-payout-ledger-reconciliation | 931 | 633 | 114 | 26 | 26 | 49da3a27... |
| codex/core-vendor-payout-payment-ledger | 1005 | 633 | 120 | 26 | 29 | 49da3a27... |
| codex/core-vendor-payout-tax-reconciliation | 983 | 633 | 119 | 26 | 28 | 49da3a27... |
| codex/credit-note-net-gross-tax-reconciliation | 1097 | 633 | 133 | 30 | 31 | 49da3a27... |
| codex/data-migration-active-owner-membership-guard-20261129-r1 | 321 | 443 | 100 | 13 | 34 | b714c7a... |
| codex/data-migration-ambiguous-commit-recovery-20261128-r2 | 703 | 443 | 280 | 55 | 97 | b714c7a... |
| codex/data-migration-atomic-attachments-current-api-20261129-r1 | 341 | 443 | 106 | 15 | 37 | b714c7a... |
| codex/data-migration-atomic-owner-rpc-guard-20261129-r1 | 346 | 443 | 108 | 15 | 35 | b714c7a... |

Four payout/credit-note branches share separate 49da3a27 ancestry. Four data-migration branches share b714c7a. Ahead/behind and path counts show divergence, not semantic uniqueness.

### Exception triage (provisional)
- Critical review: 6 — vendor payout reconciliation/payment ledger/tax reconciliation (one coupled finance family); credit-note net/gross/tax reconciliation; active owner/membership guard; ambiguous commit recovery.
- Useful/dependency review: 2 — atomic attachments/current API; atomic owner-RPC guard.
- Duplicate/superseded proven: 0 — no exact patch/blob equivalence established.
- Conflict/blocked flags: 3 — separate payout/credit-note ancestry; overlapping payout/payment/tax/credit-note accounting invariants; ambiguous-commit recovery overlaps data migration and attachment/current API transaction boundaries. Flags overlap review categories, not extra branches.
- Irrelevant/obsolete certified: 0.
- Semantic uniqueness must be established by patch/blob and dependency comparison before recovery.

### Migration Audit & Fix coordination
- Vendor payout family has 26 SQL paths per branch across payout reconciliation, payment ledger and tax reconciliation; credit-note branch has 30 SQL paths. Reconcile migration order, gross/net/tax arithmetic, payout allocation idempotency, invoice/credit-note linkage, tenant ownership, RLS/grants, rollback and replay in disposable PostgreSQL 17.
- Vendor finance family has separate 49da3a27 ancestry; do not cherry-pick into the main integration family until its base and dependency closure are reconciled.
- Data-migration active-owner guard has 13 SQL and 34 test/spec paths. Verify effective membership/owner checks and fail-closed behavior across RPC/Worker routes.
- Ambiguous commit recovery has 55 SQL and 97 test/spec paths; review transaction outcome detection, idempotency keys, retry safety, partial commit recovery and attachment consistency before selective recovery.
- Attachment/current API and owner-RPC guards have 15 SQL paths each; reconcile with ambiguous-commit recovery and current candidate API contracts.
- No SQL was executed; no recovery PR was created because exact-head CI and disposable PostgreSQL evidence remain absent.

### Traceable progress and blockers
- Previous authoritative conservative register: 190/329. Eight branch refs above were absent from the prior full-name register and are now added: 198/329 (60.2%); 131 alternatives remain unregistered individually. This is branch-name traceability, not semantic consolidation completion.
- Blockers: 48 development-only commits; exact-head CI/build/test/lint absent; PostgreSQL 17 ordered replay/rollback and RLS/grant/SECURITY DEFINER checks absent; #315/#318 backup correction selection and #316/#317 security regressions pending; finance and data-migration ancestry/dependency families unresolved; 131 alternative refs remain to compare and semantically account.
- Keep PR #321 Draft and unmerged. No merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.

## Scheduled baseline audit — 2026-12-18 08:26 IST (fresh connected GitHub run)

### Authoritative candidate and inventory
- Repository: `recruitosapp-collab/RecruitOS` only.
- Candidate: `codex/recruitos-clean-consolidation-20261129`; exact live branch HEAD: `f0b7cb8321a1292fe5f4bff169fdc70b436db7f8`.
- PR #321: Open, Draft, unmerged; base `development`; exact PR head equals branch HEAD; 445 commits, 202 changed files, mergeable=false. Keep as the single reviewable baseline PR.
- Candidate vs `main`: 445 ahead / 1 behind; vs `development`: 445 ahead / 48 behind. Common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Branch inventory freshly paginated: 100 + 100 + 100 + 30 = **330 unique branches**, terminal cursor empty; 329 alternatives excluding candidate.
- Open PR census freshly re-run in non-overlapping date partitions: 17 (Nov 21–25), 63 (Nov 26), 76 (Nov 27), 56 (Nov 28), 39 (Nov 29), 14 (Nov 30), 16 (Dec 1–10), 7 (Dec 11–18) = **288 open**. Closed PR search: **32**. Total 320. Historical closed split 20 merged / 12 closed unmerged was not independently re-derived in this run.
- Candidate remains the coverage-leading inspected baseline: 202 changed paths; prior source inventory 41 timestamped SQL migrations and 94 test/spec paths. Candidate superiority is relative coverage/ancestry evidence, not release stability certification. Candidate is 445 commits ahead of main and development; development still has 48 commits absent from candidate.

### Exact-head validation
At exact branch/PR SHA `f0b7cb8321a1292fe5f4bff169fdc70b436db7f8`:
- Combined status entries: **0**.
- Pull-request workflow runs: **0**.
- Push workflow runs: **0**.
- Fresh full tests/build/lint: **not run**.
- PostgreSQL 17 ordered replay/rollback and RLS/ACL/SECURITY DEFINER checks: **not run**.
- Zero status/workflow entries are absence of evidence, not successful CI. Candidate is not CI/build-certified.

### Eight newly traceable alternative branch comparisons
Each comparison is against exact candidate SHA `f0b7cb8321a1292fe5f4bff169fdc70b436db7f8`:

| Alternative branch | Ahead | Behind | Changed paths | SQL paths | Test/spec paths | Merge base |
|---|---:|---:|---:|---:|---:|---|
| `codex/data-migration-attachment-preview-authorization-20261128-r1` | 701 | 445 | 280 | 55 | 97 | `b714c7a...` |
| `codex/data-migration-chunk-context-aad-20261128-r1` | 687 | 445 | 280 | 55 | 97 | `b714c7a...` |
| `codex/data-migration-client-owner-mapping-20261129-r13` | 217 | 445 | 70 | 8 | 26 | `b714c7a...` |
| `codex/data-migration-csv-parser-strict-20261128-r6` | 744 | 445 | 284 | 57 | 99 | `b714c7a...` |
| `codex/data-migration-csv-spreadsheet-formula-guard-20261129-r1` | 381 | 445 | 168 | 27 | 57 | `b714c7a...` |
| `codex/data-migration-current-platform-owner-attachments-20261129-r3` | 364 | 445 | 124 | 17 | 40 | `b714c7a...` |
| `codex/data-migration-database-manifest-guard-20261128-r5` | 739 | 445 | 284 | 57 | 99 | `b714c7a...` |
| `codex/data-migration-durable-attachment-resume-20261129-r1` | 366 | 445 | 112 | 16 | 37 | `b714c7a...` |

All eight share merge base `b714c7a...`. The attachment-preview and chunk-context variants share 280 paths / 55 SQL / 97 test paths; CSV-parser and database-manifest variants share 284 / 57 / 99. These are overlapping candidate families, not proven duplicates. Ahead/behind and path counts alone do not establish semantic uniqueness.

### Exception triage for this batch (provisional; patch-level semantic uniqueness pending)
- Critical review: **5** — attachment preview authorization; chunk-context AAD; strict CSV parser; spreadsheet formula guard; database migration manifest guard.
- Useful/dependency review: **3** — client-owner mapping; current platform-owner attachments; durable attachment resume.
- Duplicate/superseded proven: **0** — similar path/count profiles are not exact patch/blob equivalence.
- Conflict/blocked family flags: **3** — attachment preview vs chunk-context AAD; CSV parser vs database manifest guard; owner mapping/current-owner attachment/resume transaction dependencies. Flags overlap review categories and are not extra branches.
- Irrelevant/obsolete certified: **0**.
- New branch refs absent from the prior register: 8. Previous conservative traceable register 198/329; now **206/329 (62.6%)**, leaving **123 alternatives** not yet individually registered. This is traceable branch-name coverage, not semantic consolidation completion.

### Migration Audit & Fix coordination
- Attachment-preview authorization and chunk-context AAD require tenant-bound object authorization, authenticated encryption AAD binding, key/version compatibility, no cross-tenant path traversal, and backward-compatible restore tests.
- Strict CSV parsing and spreadsheet-formula protection require parser limits, delimiter/encoding edge cases, formula-prefix neutralization, upload size/decompression limits and regression tests. Database-manifest guard must validate expected migration identities/checksums and fail closed without silently skipping applied migrations.
- Client-owner mapping, current platform-owner attachments and durable resume require owner/member authorization, object ownership checks, retry/idempotency and partial-resume consistency. Reconcile the shared 8/17/16 SQL-path families in disposable PostgreSQL 17 before recovery.
- These branches include `.github/workflows/cloudflare-production-deploy.yml` in their changed paths; do not recover workflow edits without a separate permissions/target review. No workflow/deployment change was made.
- Existing backup correction (#315/#318), owner-bootstrap (#316) and Cashfree order guard (#317) remain pending disposable replay/security regression validation. No SQL was executed and no recovery PR was created.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI/build/test/lint evidence absent; PostgreSQL 17 replay/rollback, RLS/grants/FORCE RLS and SECURITY DEFINER checks absent.
- #315/#318 backup correction selection and #316/#317 security regression validation pending.
- 123 alternative branch refs remain outside the conservative individually traceable register; all deltas still require semantic accounting.
- Keep PR #321 Draft and unmerged. No merge, direct push to `main`/`development`, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


## Scheduled baseline audit — 2026-12-18 09:29 IST (fresh connected GitHub run)

### Live candidate and inventory
- Repository: `recruitosapp-collab/RecruitOS` only.
- Candidate: `codex/recruitos-clean-consolidation-20261129`; exact live branch HEAD: `505128205a70996472cd155771b6003ae74538cc`.
- PR #321: Open/Draft/unmerged, base `development`, head branch matches candidate and exact head SHA matches `505128205a70996472cd155771b6003ae74538cc`; 447 commits, 202 changed files, mergeable=false. Keep as the single reviewable baseline PR.
- Candidate vs `main`: 447 ahead / 1 behind; vs `development`: 447 ahead / 48 behind; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths (35 SQL paths and 79 test/spec-named paths in compare response).
- Fresh REST branch pagination: 100 + 100 + 100 + 30 = 330 unique branches; candidate excluded leaves 329 alternatives.
- Last complete PR census: 320 total (288 open, 32 closed); historical closed split 20 merged / 12 closed-unmerged. Current open-PR search for 2026-12-18 returned 0 newly created open PRs; no new complete all-state census was established this run.

### Exact-head evidence
At exact candidate/PR HEAD `505128205a70996472cd155771b6003ae74538cc`:
- Combined status entries: 0.
- Pull-request workflow runs: 0.
- Push workflow runs: 0.
- Fresh full tests/build/lint: not run.
- PostgreSQL 17 ordered migration replay/rollback and RLS/ACL/SECURITY DEFINER checks: not run.
- Zero checks/runs mean no current evidence, not passing CI. Candidate remains not CI/build-certified.

### Eight newly registered branch comparisons
Each was compared against candidate SHA `505128205a70996472cd155771b6003ae74538cc`:

| Alternative branch | Ahead | Behind | Changed paths | SQL paths | Test/spec paths | Merge base |
|---|---:|---:|---:|---:|---:|---|
| `codex/data-migration-export-snapshot-consistency-20261129-r1` | 376 | 447 | 168 | 27 | 57 | `b714c7a...` |
| `codex/data-migration-export-snapshot-current-main-20261129-r1` | 391 | 447 | 142 | 18 | 43 | `b714c7a...` |
| `codex/data-migration-import-submission-conflicts-20261129-r1` | 318 | 447 | 100 | 13 | 34 | `b714c7a...` |
| `codex/data-migration-jobs-foundation-20261128-r1` | 553 | 447 | 170 | 18 | 66 | `b714c7a...` |
| `codex/data-migration-owner-attachments-current-main-20261129-r1` | 388 | 447 | 142 | 18 | 43 | `b714c7a...` |
| `codex/data-migration-owner-attachments-main-r1-20261129` | 368 | 447 | 130 | 17 | 41 | `b714c7a...` |
| `codex/data-migration-preserve-business-owner-links-20261129-r12` | 797 | 447 | 284 | 57 | 99 | `b714c7a...` |
| `codex/data-migration-preview-tenant-e2e-20261129-r1` | 223 | 447 | 70 | 8 | 26 | `b714c7a...` |

All eight share the same merge base. All eight change `.github/workflows/cloudflare-production-deploy.yml`; do not recover workflow changes without a separate permission/target boundary review. Path counts and ahead/behind counts do not establish semantic uniqueness.

### Exception triage (provisional; semantic patch uniqueness pending)
- Critical review: 4 — export snapshot consistency; import/submission conflict handling; migration-jobs foundation; preserve-business-owner links.
- Useful/dependency review: 4 — current-main export snapshot; current-main owner attachments; alternate owner-attachments main variant; preview tenant E2E.
- Duplicate/superseded proven: 0 — overlapping export/owner-attachment variants are not exact patch/blob-equivalence proof.
- Conflict/blocked flags: 3 — export snapshot variants; owner-attachment variants; all eight branches modify the Cloudflare production deploy workflow and require separate workflow-boundary review.
- Irrelevant/obsolete certified: 0.
- The eight branch names were absent from the current ledger and are now added. Prior authoritative traceable register 206/329; now 214/329 (65.0%), leaving 115 alternatives not yet individually registered. This is branch-name traceability, not semantic consolidation completion.

### Migration Audit & Fix coordination
- Export snapshot consistency/current-main variants: reconcile snapshot quiescence, export cursor/watermark, tenant-scoped object ownership, partial export retries and restore compatibility; 27 vs 18 SQL paths.
- Import/submission conflicts: validate candidate/requirement/submission ownership, idempotent conflict handling, duplicate prevention and rollback; 13 SQL paths.
- Migration-jobs foundation: review job state transitions, lease/claim idempotency, retry safety, tenant scoping and applied-migration manifest compatibility; 18 SQL paths.
- Owner-attachment variants: reconcile active owner/member authorization, object metadata ownership, encrypted attachment AAD and tenant path isolation; 17–18 SQL paths.
- Preserve-business-owner-links is a large 57-SQL/99-test-path change; treat as a dependency family, not a cherry-pick candidate until migration ordering and business-owner relation constraints are mapped.
- All eight change the production deployment workflow. No workflow edits, SQL execution or recovery PR were made.
- Existing backup correction #315/#318, owner-bootstrap #316 and Cashfree provider-order guard #317 remain pending disposable PostgreSQL/security regression validation.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI/build/test/lint evidence absent; PostgreSQL 17 replay/rollback, RLS/grants/FORCE RLS and SECURITY DEFINER validation absent.
- #315/#318 backup correction selection and #316/#317 security regression validation pending.
- 115 alternative branch refs remain outside the conservative individually traceable register; all deltas still need semantic accounting.
- Keep PR #321 Draft and unmerged. No merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


### PR inventory pagination correction — 2026-12-18 09:29 IST
Fresh REST `GET /pulls?state=all` pagination completed: pages 100 + 100 + 100 + 20 = **320 unique PRs**; 288 open, 32 closed, of which 20 are merged and 12 closed-unmerged. PR #321 is Open/Draft, unmerged, base development; its exact head follows the candidate branch. This supersedes any wording in earlier run notes that described the 320-PR census as historical only.


## Scheduled baseline audit — 2026-12-18 10:25 IST (connected GitHub refresh)

### Candidate and PR
- Repository scope: `recruitosapp-collab/RecruitOS` only.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`.
- Exact current PR #321 head (therefore candidate branch tip): `101a903625e757ef593b52f610b958328ebed184`.
- PR #321 is Open, Draft, unmerged; base `development`; 450 commits; 202 changed files; `mergeable=false`. Keep the existing single baseline PR Draft. No duplicate PR created.
- Candidate vs `main`: 450 ahead / 1 behind. Candidate vs `development`: 450 ahead / 48 behind. Both comparisons report common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths. The PR diff includes production and preview workflow changes; those require separate workflow-boundary review.
- Branch inventory: four cursor pages returned 100 + 100 + 100 + 30 = **330 unique branch names**, terminal cursor empty; 329 alternatives excluding candidate.
- Open PR date partitions freshly queried: Nov 26 63, Nov 27 76, Nov 28 56, Nov 29 39, Nov 30 14, Dec 1–18 23; prior Nov 21–25 partition 17. Sum **288 open PRs**. Closed PR total 32 remains the last verified closed census; current run did not independently enumerate closed pages. Historical split 20 merged / 12 closed unmerged is not re-certified.

### Exact-head validation
At exact head `101a903625e757ef593b52f610b958328ebed184`:
- Combined status entries: **0**.
- Push workflow runs: **0**.
- Pull-request workflow runs: **0**.
- Fresh full tests/build/lint: **not run**.
- PostgreSQL 17 ordered migration replay/rollback, RLS/grants/FORCE RLS and SECURITY DEFINER checks: **not run**.
- Zero status/workflow entries are absence of CI evidence, not passing CI. Candidate is not build/test-certified.

### Ten fresh branch comparisons
Compared each branch against exact candidate head `101a903625e757ef593b52f610b958328ebed184`:
| Branch | Ahead | Behind | Changed paths | SQL | Test/spec | Merge base |
|---|---:|---:|---:|---:|---:|---|
| `codex/backup-restore-fix-current-integration-20261215` | 4 | 204 | 3 | 1 | 0 | `170be913...` |
| `codex/backup-restore-migration-fix-20261213` | 40 | 204 | 2 | 1 | 0 | `170be913...` |
| `codex/cashfree-order-reference-hardening-20261215` | 3 | 204 | 3 | 0 | 1 | `170be913...` |
| `codex/cashfree-refund-raw-body-signature-tests-20261202-r1` | 757 | 450 | 263 | 45 | 101 | `b714c7a...` |
| `codex/client-inactive-status-edit-20261202` | 4 | 255 | 3 | 0 | 1 | `cd1b014...` |
| `codex/collections-issued-invoice-guard-20261201` | 6 | 255 | 5 | 0 | 2 | `cd1b014...` |
| `codex/cloudflare-only-backend-migration-20261127` | 1 | 450 | 1 | 0 | 0 | `b714c7a...` |
| `codex/cloudflare-route-parity-data-inventory-20261127` | 125 | 450 | 112 | 12 | 41 | `b714c7a...` |
| `codex/concurrent-tenant-store-session-isolation-v2` | 4 | 450 | 4 | 0 | 2 | `b714c7a...` |
| `codex/continuous-handoff-audit-20261217-run11` | 18 | 96 | 2 | 0 | 0 | `5ac174ea...` |

These are additional current comparisons, not automatically added to the cumulative unique branch-name register until reconciled against its existing full-name entries. Ancestry clusters are distinct: backup/Cashfree guard (`170be913...`), client/collections (`cd1b014...`), main integration (`b714c7a...`), and audit-only (`5ac174ea...`). Do not cherry-pick across these histories blindly.

### Provisional exception triage for this batch
- Critical review: backup-restore migration fix (two competing branches; reconcile exact SQL blob and choose one correction only), Cashfree provider-order hardening, raw-body webhook signature verification, concurrent tenant-store/session isolation.
- Useful/dependency review: client inactive-status handling, issued-invoice collection guard, Cloudflare route-parity inventory, Cloudflare-only backend marker.
- Duplicate/superseded proven: **0**. Backup branches target related correction scope, but current compare data alone does not prove full branch or patch equivalence.
- Conflict/blocked flags: separate `170be913...` backup/Cashfree ancestry; `cd1b014...` client/collections ancestry; Cloudflare production workflow boundary and route-parity dependencies. Flags overlap the review categories, not extra branches.
- Irrelevant/obsolete certified: **0**.

### Migration Audit & Fix coordination
- Backup fixes: compare the exact SQL blob in both branches with the known corrected backup migration already preserved in #315/#318. Do not apply duplicate copies; require disposable PostgreSQL 17 replay, rollback/replay and backup compensation tests. No SQL executed.
- Cashfree: verify stored provider-order reference cannot be bypassed by missing/mismatched incoming order ID; test raw request-body signature verification, timestamp/replay handling and idempotency. Keep review-only until regression tests pass.
- Cloudflare route parity and Cloudflare-only marker: compare route inventory against candidate Worker dispatch, verify no Render fallback assumptions, and review production workflow permissions/branch filters separately. No workflow run/deployment performed.
- Tenant-store/session isolation: verify membership revocation, durable session invalidation and tenant-scoped store access with negative cross-tenant tests.
- No recovery PR created: exact-head CI and disposable database evidence remain absent; changes are not yet safe to cherry-pick.

### Traceability and blockers
- The prior handoff's conservative full-name register is **214/329**. These ten fresh comparisons are recorded here; cumulative register count is not increased until full-name overlap is checked against the existing ledger. Do not claim all 329 are semantically accounted.
- Blockers: 48 development-only commits; exact-head CI/build/test/lint evidence absent; PostgreSQL 17 replay/rollback and security catalog checks absent; #315/#318 backup selection, #316 owner-bootstrap and #317 Cashfree regression review pending; 115 alternatives were outside the previous traceable register; current ten comparisons need branch-name overlap reconciliation; workflow-boundary review required.
- Safety: no merge, no direct push to `main`/`development`, no force-push, no branch deletion, no Production/shared Supabase write, no deployment, payment, DNS or secrets/configuration change. Original branches, PRs, backups and history preserved.


## 2026-12-18 12:24 IST — scheduled fresh baseline/exception run

### Authoritative repository inventory
- Repository: `recruitosapp-collab/RecruitOS` only. Branch REST pagination: 100 + 100 + 100 + 30 = **330 unique branches**; 329 alternatives. PR REST pagination: 100 + 100 + 100 + 20 = **320 unique PRs**: 288 open, 20 merged, 12 closed unmerged.
- Candidate: `codex/recruitos-clean-consolidation-20261129`; exact live branch and PR #321 HEAD: `ab007c1bd71ea77e3beeab6047c49c4d6aeba386`.
- PR #321 Open/Draft/unmerged, base `development`, 452 commits, 202 changed files, mergeable=false. Keep as sole baseline PR.
- Candidate vs main: 452 ahead/1 behind; vs development: 452 ahead/48 behind; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.

### Exact-head CI
At `ab007c1bd71ea77e3beeab6047c49c4d6aeba386`: combined status entries 0; pull_request runs 0; push runs 0. Fresh full tests/build/lint and PostgreSQL 17 replay/rollback not run. Zero checks is absence of evidence, not a pass.

### Eight additional automated comparisons
All against exact candidate SHA above. GitHub compare API returns at most 300 changed-file entries for large comparisons; 300 is a metadata cap, not a complete diff count.

| Branch | Ahead | Behind | Paths returned | SQL | Test/spec | Merge base |
|---|---:|---:|---:|---:|---:|---|
| `codex/normalized-partner-registry-webhooks-20261129` | 1098 | 452 | 300 (cap) | 116 | 80 | `b714c7a...` |
| `codex/payment-ledger-webhook-outbox-20261129` | 988 | 452 | 300 (cap) | 114 | 81 | `b714c7a...` |
| `codex/platform-foundation-migration-ledger-reconcile-20261130` | 15 | 257 | 18 | 3 | 6 | `cd1b014...` |
| `codex/preview-shared-db-write-guard-20261202-r1` | 749 | 452 | 265 | 45 | 102 | `b714c7a...` |
| `codex/public-api-active-owner-membership-guard-20261129-r1` | 327 | 452 | 101 | 14 | 34 | `b714c7a...` |
| `codex/data-migration-root-attachment-authorization-20261129-r14` | 220 | 452 | 70 | 8 | 26 | `b714c7a...` |
| `codex/data-migration-security-hardening-20261128-r1` | 579 | 452 | 172 | 18 | 67 | `b714c7a...` |
| `codex/data-migration-source-manifest-idempotency-20261128-r4` | 728 | 452 | 282 | 56 | 98 | `b714c7a...` |

### Provisional exception triage
- Critical review: **5** — preview shared-database write guard; active-owner membership guard; root attachment authorization; data-migration security hardening; source-manifest idempotency.
- Useful/dependency review: **3** — normalized partner registry/webhooks; payment-ledger webhook outbox; platform-foundation migration-ledger reconciliation.
- Duplicate/superseded proven: **0**; conflict/blocked flags: **3** (separate cd1b014 ancestry; overlapping finance/webhook contracts; production/preview workflow boundary); irrelevant/obsolete certified: **0**.
- Four branch names were new to the prior register: **218/329** individually traceable; **111** not yet registered. This is not semantic consolidation completion.

### Migration Audit & Fix coordination
- Preview shared-DB write guard: validate preview fail-closed behavior and tenant binding without accessing shared/production Supabase.
- Active-owner and root-attachment guards: compare RPC/Worker authorization, revoked-membership handling, tenant/object ownership, RLS/grants and cross-tenant negative tests.
- Security hardening and source-manifest idempotency: inspect grants, FORCE RLS, SECURITY DEFINER search_path, migration checksums, ordered replay/rollback in disposable PostgreSQL 17 only.
- Platform-foundation ledger has separate cd1b014 ancestry and preview workflow changes; reconcile dependency closure before recovery.
- No SQL executed, recovery PR created, or workflow/deployment change made.

### Blockers and safety
48 development-only commits remain unreconciled. Exact-head CI/build/test/lint, disposable PostgreSQL 17 replay/rollback and RLS/ACL/SECURITY DEFINER evidence remain absent. 111 branch refs remain unregistered and all deltas need semantic accounting. Keep PR #321 Draft/unmerged. No merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


## 2026-12-18 13:25 IST — scheduled baseline refresh and eight-branch comparison batch

### Authoritative candidate and inventory
- Repository scope: `recruitosapp-collab/RecruitOS` only.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`.
- Exact branch HEAD and PR #321 HEAD before this run's documentation-only commits: `ff8501ce3d0fa42df5a32497ceb59d7912b14f95`.
- PR #321: Open, Draft, unmerged; base `development`; 454 commits; 202 changed files; mergeable=false. Retain this single reviewable baseline PR.
- Candidate vs `main`: 454 ahead / 1 behind. Candidate vs `development`: 454 ahead / 48 behind. Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Branch inventory freshly paginated: 100 + 100 + 100 + 30 = **330 unique branches**; terminal cursor returned zero additional branches; 329 alternatives excluding candidate.
- Open PRs freshly rechecked in eight non-overlapping created-date partitions: 17 + 63 + 76 + 56 + 39 + 14 + 16 + 7 = **288 open**. Closed PR search: **32**, split freshly rechecked as **20 merged + 12 closed unmerged**. Total unique PR census: **320**. A separate unpartitioned open search returned 100 due result cap; date partitions remove that truncation.

### Exact-head CI evidence
At candidate SHA `ff8501ce3d0fa42df5a32497ceb59d7912b14f95`:
- Combined status entries: **0**.
- Pull-request workflow runs: **0**.
- Push workflow runs: **0**.
- Fresh full tests/build/lint: **not run**.
- PostgreSQL 17 ordered replay/rollback and RLS/ACL/SECURITY DEFINER catalog checks: **not run**.
- Zero statuses/runs are absence of evidence, not a passing result. Keep PR #321 Draft.

### Eight automated comparisons against the exact candidate SHA
| Alternative branch | Ahead | Behind | Changed paths returned | SQL paths | Test/spec paths | Merge base | New to register? |
|---|---:|---:|---:|---:|---:|---|---|
| `codex/data-migration-public-api-integration-20261129-r1` | 316 | 454 | 100 | 13 | 34 | `b714c7a...` | Yes |
| `codex/data-migration-reconcile-current-worker-20261129-r1` | 254 | 454 | 77 | 8 | 28 | `b714c7a...` | Yes |
| `codex/data-migration-serialized-reconcile-20261128-r3` | 711 | 454 | 282 | 56 | 98 | `b714c7a...` | Yes |
| `codex/data-migration-source-row-errors-20261129-r11` | 786 | 454 | 284 | 57 | 99 | `b714c7a...` | Yes |
| `codex/data-migration-submission-portability-20261129-r10` | 777 | 454 | 284 | 57 | 99 | `b714c7a...` | Yes |
| `codex/data-migration-tabular-bounds-20261128-r7` | 750 | 454 | 284 | 57 | 99 | `b714c7a...` | Yes |
| `codex/data-migration-xlsx-bounded-decompression-20261128-r1` | 686 | 454 | 278 | 54 | 96 | `b714c7a...` | No — already registered |
| `codex/data-migration-xlsx-row-integrity-20261128-r8` | 761 | 454 | 284 | 57 | 99 | `b714c7a...` | Yes |

All eight share merge base `b714c7a...`. Every compared branch's changed-file list includes `.github/workflows/cloudflare-production-deploy.yml`; workflow/deployment edits remain blocked from recovery pending separate permissions, branch-filter and target review. Path counts are Compare API returned paths, not proof of semantic uniqueness.

### Exception triage for this batch (provisional)
- Critical review: **5** — serialized reconciliation; source-row error preservation; submission portability; tabular bounds; XLSX row integrity. Validate transaction ordering, idempotency, source-row provenance, bounded parsing/decompression, and tenant-safe import/export behavior.
- Useful/dependency review: **2** — Public API integration; current Worker reconciliation. Check route parity, active-owner authorization and API compatibility.
- Revalidated/previously registered: **1** — XLSX bounded decompression; no new register credit.
- Duplicate/superseded proven: **0**. Shared merge base and similar path counts do not prove duplicate implementation.
- Conflict/blocked flags: **2** — overlapping serialized reconcile/import/export migration families; production workflow changes in all eight branches. Flags overlap review categories, not extra branches.
- Irrelevant/obsolete certified: **0**.
- Previous authoritative traceable register: 214/329. Seven branch refs were absent from both existing handoff and exception ledger and are added in this run: **221/329 (67.2%)**, with **108** alternatives not yet individually registered. This remains branch-name traceability, not complete semantic accounting.

### Migration Audit & Fix coordination
- Reconcile the 56–57 SQL-path branches as a dependency family before selecting any patch. Verify source manifest ordering/checksum, serialized transaction outcome detection, retry idempotency, partial-commit recovery, and rollback in disposable PostgreSQL 17.
- Source-row errors and submission portability: preserve original CSV/XLSX rows, deterministic error mapping, duplicate-submission guards, tenant/owner linkage, and import retry semantics.
- Tabular bounds/XLSX row integrity: enforce file/row/cell/decompression limits, XML boundary checks, malformed archive rejection and regression tests.
- Public API/current Worker branches: compare route/method/auth parity and active membership enforcement; do not import production workflow changes.
- No SQL executed, no shared/Production Supabase accessed, no workflow changed, no recovery PR created, and no merge/deployment performed.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI/build/test/lint and disposable PostgreSQL 17 replay/rollback/security-catalog evidence remain absent.
- Existing #315/#318 backup migration choice, #316 owner-bootstrap and #317 Cashfree security regression validation remain pending.
- 108 alternative branch refs remain outside the conservative individually traceable register; all branch deltas still require semantic accounting.
- Preserve PR #321 as Draft. No direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration changes.


## 2026-12-18 14:26 IST — scheduled baseline refresh

### Live candidate and target comparisons
- Repository: `recruitosapp-collab/RecruitOS`; candidate branch: `codex/recruitos-clean-consolidation-20261129`.
- Exact current branch HEAD verified as `89559b8b7901874a873a239091902a7d91f596c3` from the GitHub compare response's base commit. PR #321 search record identifies the same SHA as its current head. Application-source comparison snapshot: `ff8501ce3d0fa42df5a32497ceb59d7912b14f95`; subsequent commits are audit-document updates.
- Candidate vs `main`: **456 ahead / 1 behind**, 202 changed paths.
- Candidate vs `development`: **456 ahead / 48 behind**, 202 changed paths.
- Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Candidate remains the coverage-leading inspected baseline, not a release-certified baseline. Development divergence and all semantic exceptions remain open.
- PR #321: Open / Draft / unmerged; target `development`; `mergeable=false`. Keep Draft.

### Fresh inventory and PR limitation
- Branch pages fetched: 100 + 100 + 100 + 30; page 5 returned zero. **330 unique branches**, including `main` and `development`; 329 alternatives.
- Open PR search returned its 100-result cap. Closed PR search returned 32. The historical census of 320 total / 288 open / 20 merged / 12 closed-unmerged was not independently re-certified in this run; do not present the open count as freshly complete.

### Eight branch comparisons executed
All compared against candidate branch `codex/recruitos-clean-consolidation-20261129`; all eight share merge base `b714c7a...` unless noted:
| Branch | Ahead | Behind | Changed paths | Review disposition |
|---|---:|---:|---:|---|
| `codex/worker-backup-restore` | 109 | 456 | 38 | Existing ledger entry; backup/billing/legacy-proxy review; do not merge as a bundle |
| `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | 295 | 456 | 141 | Existing; critical payment/migration family; production workflow path requires separate review |
| `codex/worker-billing-lifecycle-integrated-20261128` | 413 | 456 | 231 | Existing; broad integrated stack; not a cherry-pick candidate |
| `codex/worker-billing-read-api` | 10 | 456 | 6 | Existing; useful isolated read-route family |
| `codex/worker-billing-route-registration-20261128-r1` | 356 | 456 | 142 | Existing; overlaps broad billing stack; workflow boundary review |
| `codex/worker-billing-subscription-cashfree-current-20261129-r5` | 402 | 456 | 149 | Existing; Cashfree/data-migration dependency stack; workflow boundary review |
| `codex/worker-cashfree-sandbox-routes-20261129-r1` | 442 | 456 | 159 | Existing; overlaps Cashfree/data-migration stack; workflow boundary review |
| `codex/worker-concurrent-tenant-context-regression` | 144 | 456 | 47 | Existing; tenant/session isolation regression family |

Four additional branch comparisons:
| Branch | Ahead | Behind | Changed paths | Review disposition |
|---|---:|---:|---:|---|
| `codex/worker-cross-tenant-store-session-tests` | 118 | 456 | 40 | Newly registered; critical tenant-isolation regression evidence |
| `codex/worker-cutover-integration-main-20261128-r11` | 401 | 456 | 141 | Newly registered; useful integration evidence, production workflows blocked pending review |
| `codex/worker-data-migration-current-foundation-20261129-r1` | 271 | 456 | 76 | Newly registered; critical migration dependency family |
| `codex/worker-gemini-current-data-migration-20261129-r1` | 436 | 456 | 128 | Newly registered; critical AI/data-migration integration family |

The other four in the second batch were already named in the exception ledger and were revalidated, not counted as new references. Compare API file lists are capped at 300 changed files; none of these individual responses reported more than 231 files. This is ancestry/path evidence, not semantic patch equivalence.

### This-run exception additions (provisional)
- Critical review: **3** (cross-tenant/session regression, data-migration foundation, Gemini/data-migration integration).
- Useful/dependency review: **1** (cutover integration inventory).
- Duplicate/superseded proven: **0**.
- Conflict/blocked flags: **2** (production deployment workflow boundary and overlapping migration/worker stacks).
- Irrelevant/obsolete certified: **0**.
- Four new branch names registered this run. A single cumulative repository-wide comparison count is not claimed because the earlier committed ledger's coverage section conflicts with prior chat-reported totals; reconcile the ledger history before publishing a cumulative percentage.

### Exact-head CI evidence
At exact live branch/PR HEAD `89559b8b7901874a873a239091902a7d91f596c3`:
- Combined status entries: **0**.
- Pull-request workflow runs: **0**.
- Push workflow runs: **0**.
- Fresh tests/build/lint: **not run**.
- PostgreSQL 17 ordered replay/rollback: **not run**.
- No passing CI claim is justified.

### Migration Audit & Fix coordination
Prioritize disposable PostgreSQL 17 replay/rollback and manifest reconciliation for the data-migration branches; verify SECURITY DEFINER search_path, RLS/grants, tenant ownership and session revocation. Preserve #315/#318 backup-fix competition and #316/#317 owner/Cashfree review dependencies. No SQL was executed and no Production/shared Supabase was accessed or changed.

### Safety and next gates
- No merge, direct push to `main`/`development`, force-push, branch deletion, deployment, secret/DNS/payment change, or Production/shared Supabase write.
- Preserve all source branches, PRs, worktrees and backups.
- Next: review #318/#316/#317 dependencies; run disposable migration replay/rollback; obtain exact-head CI; reconcile the 48 development-only commits; continue semantic branch exception accounting.


## Automation refresh — 2026-12-18 15:33 IST

- Repository verified through connected GitHub account; default branch is `main`; account has admin/maintain/push permissions. No target branch was modified.
- Branch search pagination returned 100 + 100 + 100 + 30 + 0 = **330 branch names**. The candidate branch is one of these; **329 alternatives** remain.
- PR #321 freshly fetched: **Open / Draft / unmerged**, base `development`, head branch `codex/recruitos-clean-consolidation-20261129`, exact HEAD `6db18411bdc80cb65d30086880f5ab3bf22d58db`, 458 commits, 202 changed files, mergeable=false.
- Exact PR-head comparison: `main` → candidate **458 ahead / 1 behind**; `development` → candidate **458 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; compare endpoint reports 202 changed paths for each.
- Exact-head combined status response: **0 status entries**. No successful CI is established by an empty status list. Fresh full tests/build/lint and PostgreSQL replay/rollback were not run in this refresh.
- Broad open-PR search returned **100 results (search cap)**. This does not freshly certify the historical 288-open/320-total census; PR #321 itself was independently fetched. Do not report the historical total as a fresh complete inventory.
- Branch comparisons for all 329 alternatives were not completed in this refresh; no new semantic exception counts are asserted. Previous ledger percentages remain provisional until the full-name register and historical count conflicts are reconciled.
- Candidate remains coverage-leading among the previously inspected branches, not proven globally superior across all 329 alternatives. The 48 development-only commits, exact-head CI, disposable PostgreSQL 17 migration replay/rollback, RLS/ACL/SECURITY DEFINER review, and remaining branch semantic accounting are blockers.
- Keep PR #321 Draft and unmerged. No merge, direct push to `main`/`development`, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS, or secret/configuration change.


## Automation refresh — 2026-12-18 16:24 IST

- Connected GitHub REST pagination reverified: **330 unique branches** (100 + 100 + 100 + 30; terminal page empty). Open PRs: **288** (100 + 100 + 88); closed PRs: **32**; total PRs: **320**. PR #321 separately fetched.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; exact live branch HEAD and PR #321 head SHA: `a6ab13073371de620c2181ffc1419d720c7d466b`. PR #321 is Open / Draft / unmerged, targets `development`, 459 commits, 202 changed files, mergeable=false. Branch ref and PR head SHA match.
- Candidate vs main: **459 ahead / 1 behind**; vs development: **459 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; compare endpoint reports 202 changed paths for each.
- Eight fresh alternative comparisons completed. Four use independent merge base `49da3a27bcbf6578707fc375585223d3f5024480` (vendor payout/payment/tax and credit-note families); four use `b714c7a...` (data migration/owner guards). Exact branch names, SHAs, ahead/behind, file/SQL/test counts and review classification are in the exception ledger.
- New batch provisional review counts: **critical 5; useful 3; duplicate/superseded proven 0; conflict/blocked flags 3; irrelevant/obsolete certified 0**. Categories/flags may overlap; no branch is classified duplicate from path overlap alone. No recovery PR created because the independent ancestry and shared migration/deployment-workflow changes require dependency and patch review first.
- Ledger contains 202 distinct branch-name references before this batch; eight additional comparison records are appended. This is not a verified cumulative semantic-comparison percentage: historical count conflicts remain and some references may be historical/PR-only. 121 names are not yet represented after this append, but full comparison coverage must be reconciled from the per-branch evidence register before claiming completion.
- Exact candidate SHA status checks: **0 combined status entries**; **0 pull_request workflow runs**; **0 push workflow runs**. Fresh tests/build/lint and disposable PostgreSQL 17 replay/rollback were not run. Empty status/run lists do not indicate passing CI.
- Migration Audit & Fix gates: inspect vendor payment/tax/credit-note ledger constraints and idempotency; ordered disposable PostgreSQL 17 replay/rollback for data-migration owner/attachment/ambiguous-commit migrations; RLS/grants/SECURITY DEFINER search_path and tenant-ownership checks. No SQL executed and no Production/shared Supabase accessed.
- Keep PR #321 Draft and unmerged. Blockers: 48 development-only commits; no exact-head CI; migration replay/rollback and security evidence; independent `49da3a27...` ancestry; production workflow boundary review; remaining branch semantic accounting.
- No merge, direct push to main/development, force-push, branch deletion, deployment, secret/DNS/payment change, or Production/shared Supabase write.


## Scheduled baseline refresh — 2026-12-18 17:24 IST

- Fresh connected-GitHub branch pagination: first page 100; remaining pages 100 + 100 + 30 + terminal empty = **330 unique branches**; candidate excluded leaves **329 alternatives**. The branch-search connector's cursor pages were traversed to terminal empty. (The returned page sequence was checked for the expected 330 names.)
- PR #321 fetched directly: **Open / Draft / unmerged**, base `development`, head `codex/recruitos-clean-consolidation-20261129`, exact HEAD `fc717be4e8fee54b25b740049c32af2aefd26600`, **461 commits**, **202 changed files**, mergeable=false. No second baseline PR created.
- Candidate ancestry compare: `main` → candidate **461 ahead / 1 behind**; `development` → candidate **461 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; compare endpoint reports **202 changed paths**. The 48 development-only commits remain unreconciled.
- Eight fresh branch comparisons against exact PR HEAD `fc717be4...`: 
  - `codex/core-candidate-consent-guard`: 854 ahead / 651 behind; merge base `49da3a27bcbf6578707fc375585223d3f5024480`; 103 returned paths (26 SQL, 22 test/spec-named).
  - `codex/core-candidate-consent-ledger-atomic`: 86 / 461; base `b714c7a...`; 21 paths (1 SQL, 6 test/spec-named).
  - `codex/core-candidate-cv-retention-api-guard`: 43 / 461; base `b714c7a...`; 16 paths (0 SQL, 3 test/spec-named).
  - `codex/core-candidate-document-ledger`: 225 / 461; base `b714c7a...`; 47 paths (7 SQL, 14 test/spec-named).
  - `codex/core-candidate-profile-relational-ledger`: 141 / 461; base `b714c7a...`; 37 paths (4 SQL, 11 test/spec-named).
  - `codex/core-client-crm-relational-ledger`: 1,161 / 651; base `49da3a27...`; 148 paths (34 SQL, 36 test/spec-named).
  - `codex/core-collection-followup-event-log`: 965 / 651; base `49da3a27...`; 118 paths (26 SQL, 28 test/spec-named).
  - `codex/worker-preview-tenant-isolation-guard`: 117 / 461; base `b714c7a...`; 40 paths (2 SQL, 12 test/spec-named).
- Review classification for this batch is provisional until patch-level semantic review: critical review **5** (consent, document, profile, CRM and tenant-isolation/security families); useful review **3** (consent-ledger atomic, CV-retention API guard, collection follow-up event log); duplicate/superseded proven **0**; conflict/blocked ancestry flags **3** (the independent `49da3a27...` family and overlapping SQL/tenant/CRM changes); irrelevant/obsolete certified **0**. Counts can overlap where conflict flags describe a branch already in a review class. No recovery PR created: compare metadata/path counts alone do not establish patch equivalence or migration ordering.
- Exact PR-head combined status: **0 status entries**; exact-head `pull_request` workflow runs **0**; exact-head `push` workflow runs **0**. No passing CI is established. Fresh tests/build/lint and disposable PostgreSQL 17 replay/rollback were not run.
- Current open-PR full census was not re-enumerated by this run's available PR listing action. PR #321 is independently verified; do not repeat the historical 320/288/20/12 census as a fresh result.
- Candidate remains coverage-leading among previously inspected alternatives, not proven globally superior across all 329. Migration manifest/applied-ledger reconciliation, RLS/grants/SECURITY DEFINER review, development divergence, exact-head CI and remaining branch semantic accounting remain blockers.
- Safety: no merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, secret/DNS/payment configuration change. Original branches, PRs and history preserved.


## Scheduled automation refresh — 2026-12-18 18:26 IST (run 11)

### Fresh live baseline and ancestry
- Repository: `recruitosapp-collab/RecruitOS`.
- Candidate: `codex/recruitos-clean-consolidation-20261129`.
- Live candidate SHA obtained from GitHub self-compare: `05a5ee9f6b935677e4fc8e09353adab94a819360`. Self-compare returned identical/0 ahead/0 behind and this SHA as base/merge-base commit. This supersedes stale SHAs in prior narrative entries.
- Candidate vs main: **463 ahead / 1 behind**; vs development: **463 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Compare API returned 202 changed paths (not a complete semantic equivalence proof).
- Candidate remains the previously inspected coverage-leading baseline, but global superiority over all 329 alternatives is not established. Development's 48 unique commits remain unreconciled.

### Fresh inventory
- Branch cursor pagination: 100 + 100 + 100 + 30 + terminal empty = **330 branches**, including main/development; **329 alternatives**.
- PR #321 fetched directly: open, Draft, updated 2026-12-18T11:56:34Z; body still contains stale candidate SHA `89559b8b...` and historical metrics. The issue fetch does not expose current PR head SHA, so branch/PR HEAD equality was not independently established in this run. Keep #321 Draft.
- Repository PR search returned only one issue result and is not a valid complete PR census. Current total/open/merged/closed PR counts are **not freshly verified**.

### Eight new comparisons against the live candidate branch
| Alternative | Ahead | Behind | Merge base | Returned paths | SQL paths | Test/spec paths |
|---|---:|---:|---|---:|---:|---:|
| `codex/atomic-team-store-audit-20261128-r11` | 468 | 463 | `b714c7a...` | 233 | 46 | 81 |
| `codex/atomic-settings-store-audit-20261128-r11` | 528 | 463 | `b714c7a...` | 241 | 47 | 84 |
| `codex/atomic-workspace-store-audit-20261128-r11` | 535 | 463 | `b714c7a...` | 246 | 49 | 85 |
| `codex/backup-restore-fix-current-integration-20261215` | 4 | 217 | `170be913...` | 3 | 1 | 0 |
| `codex/billing-postgres-verification-bootstrap-20261202-r1` | 1 | 463 | `b714c7a...` | 1 | 0 | 0 |
| `codex/cashfree-order-reference-hardening-20261215` | 3 | 217 | `170be913...` | 3 | 0 | 1 |
| `codex/concurrent-tenant-store-session-isolation-v2` | 4 | 463 | `b714c7a...` | 4 | 0 | 2 |
| `codex/candidate-registry-ats-reconciliation-20261127` | 228 | 463 | `b714c7a...` | 168 | 37 | 60 |

### Provisional exception triage for this batch
- Critical review: **5** — atomic team/settings/workspace store audit migrations; backup restore correction; concurrent tenant/session isolation; candidate registry ATS reconciliation.
- Useful/dependency review: **2** — billing PostgreSQL verification bootstrap; Cashfree provider-order hardening.
- Duplicate/superseded proven: **0**.
- Conflict/blocked flags: **4** — three large overlapping atomic-store migration stacks; separate `170be913...` backup/Cashfree ancestry; do not merge across ancestry without patch review.
- Irrelevant/obsolete certified: **0**.
- Counts are review flags, may overlap, and are not semantic uniqueness determinations. No recovery PR created because migration ordering and patch equivalence were not proven.

### Exact-head CI and validation
- Exact candidate SHA `05a5ee9f...`: combined status entries **0**; pull_request workflow runs **0**; push workflow runs **0**.
- Fresh tests/build/lint: **not run**. PostgreSQL 17 replay/rollback and RLS/ACL/SECURITY DEFINER checks: **not run**. Empty statuses/runs are not a passing result.

### Blockers and safety
- 48 development-only commits; no exact-head CI/test evidence; disposable PostgreSQL 17 replay/rollback and migration manifest reconciliation pending; tenant isolation and atomic-store RLS/grants/search_path review pending; backup/Cashfree patch reconciliation pending; branch-by-branch semantic accounting incomplete.
- No merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase access/write, deployment, secrets/DNS/payment changes. Original branches, PRs and history preserved.


## 2026-12-18 19:26 IST — scheduled fresh inventory and eight re-comparisons

### Candidate and ancestry
- Repository scope: `recruitosapp-collab/RecruitOS` only.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`.
- Exact live candidate HEAD fetched from GitHub: `e49376c52b765ff8c5fa76cc2d5264ae23c86099` (commit title: docs: append eight baseline exception comparisons run 11).
- Candidate vs `main`: **465 ahead / 1 behind**; vs `development`: **465 ahead / 48 behind**; common merge base for both: `b714c7a6840ca05a1760b106e3437d2c2667beba`; **202 changed paths** in each compare response.
- Candidate remains the coverage-leading inspected integration baseline, not yet proven globally superior across all alternatives. The 48 development-only commits remain unreconciled.

### Fresh inventory
- Branch search pages: 100 + 100 + 100 + 30; terminal cursor returned 0; **330 unique branches**, including main/development and candidate; **329 alternatives**.
- Open PR search was split into non-overlapping creation-date partitions to avoid the 100-result cap: pre-Nov 15 = 0; Nov 15–20 = 0; Nov 21–25 = 17; Nov 26 = 63; Nov 27 = 76; Nov 28 = 56; Nov 29 = 39; Nov 30 = 14; Dec 1–10 = 16; Dec 11–18 = 7. **288 open PRs** total.
- Closed PR search returned **32**. Total PR inventory: **320**. Merged versus closed-unmerged split was not re-derived in this run.
- PR #321 appears in the fresh open-PR search. It remains the existing baseline PR; the issue/PR search payload exposes stale body SHA `89559b8b...` and did not expose a current head SHA. Do not claim PR-head synchronization until a PR-detail response with `head.sha` is available. Preserve Draft/unmerged state.

### Eight automated comparisons against the exact candidate branch ref
| Alternative branch | Exact head | Ahead | Behind | Merge base | Paths | SQL paths | Test/spec paths | Previously registered? |
|---|---|---:|---:|---|---:|---:|---:|---|
| `codex/admin-integrations-ui-20261128` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | 623 | 465 | `b714c7a...` | 266 | 53 | 91 | Yes |
| `codex/agency-onboarding-invitations` | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` | 135 | 465 | `b714c7a...` | 45 | 3 | 13 | Yes |
| `codex/agreement-registry-worker-read-api-20261128` | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` | 368 | 465 | `b714c7a...` | 212 | 47 | 79 | Yes |
| `codex/agreement-ui-export-worker-20261128` | `305bcf1b879ec9119c9bd766458d62f6afcdc718` | 400 | 465 | `b714c7a...` | 221 | 49 | 83 | Yes |
| `codex/ai-billing-current-worker-integration-20261129-r1` | `3362f3519ca22391e8756e45183de40f0e8210f8` | 398 | 465 | `b714c7a...` | 151 | 21 | 59 | Yes |
| `codex/ai-billing-owner-role-lock-20261129-r1` | `3d9adf876a0e938cb9caf6564570cf7d5b3e958d` | 364 | 465 | `b714c7a...` | 120 | 22 | 42 | Yes |
| `codex/ai-consent-ui-idempotency-20261128-r1` | `e48a342ccee5c31dfabe1921f93a0799569ae955` | 497 | 465 | `b714c7a...` | 167 | 18 | 66 | Yes |
| `codex/ai-credit-adjustment-ui-contract-20261128-r1` | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` | 459 | 465 | `b714c7a...` | 155 | 17 | 60 | Yes |

All eight names were already present in both handoff and exception ledger; this run therefore adds **0 new distinct branch references**. The 8 comparisons are revalidation, not new branch-coverage credit. Compare API returned full file arrays for these eight (no too-large flag); path counts are not proof of semantic uniqueness.

### Provisional triage for this batch
- Critical review: **4** — agreement registry read API; agreement UI/export worker; AI billing worker integration; consent UI idempotency. Review API authorization, agreement state/export consistency, credit reservation/settlement invariants, and consent idempotency before considering recovery.
- Useful/dependency review: **4** — admin integrations UI; agency onboarding invitations; AI billing owner-role lock; AI credit-adjustment UI contract. Validate permissions, tenant boundaries, owner role semantics and credit ledger contract compatibility.
- Duplicate/superseded proven: **0**. Similar ancestry/path overlap is not patch equivalence.
- Conflict/blocked flags: **3** — shared `.github/workflows/cloudflare-production-deploy.yml` workflow boundary; overlapping agreement registry/export schema and routes; overlapping AI billing/consent migrations and API contracts. These flags may overlap the review groups.
- Irrelevant/obsolete certified: **0**.
- No recovery PR created: patch-level unique-diff equivalence, migration ordering, and exact tests were not established. Keep original branches and PRs intact.

### Exact candidate validation and blockers
- At candidate SHA `e49376c52b765ff8c5fa76cc2d5264ae23c86099`: combined status entries **0**; pull_request workflow runs **0**; push workflow runs **0**. These zero results mean no current evidence, not passing CI.
- Fresh full tests/build/lint: **not run**. Disposable PostgreSQL 17 ordered migration replay/rollback and RLS/ACL/SECURITY DEFINER catalog checks: **not run**.
- Blockers: 48 development-only commits; exact-head CI/test/build/lint absent; migration replay/rollback and security-catalog evidence absent; prior backup #315/#318, owner-bootstrap #316 and Cashfree #317 validation pending; semantic accounting of all 329 alternatives incomplete; PR #321 live head SHA not returned by the connected issue-search payload.
- No merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase access/write, deployment, payment, DNS or secrets/configuration changes.


## 2026-12-18 21:25 IST — fresh scheduled baseline refresh and eight new branch comparisons

### Live candidate and PR verification
- Repository: `recruitosapp-collab/RecruitOS`; default branch `main`; repository is public and connected account has admin/push permission. No target-branch write was made.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; exact live PR #321 head SHA: `1e99e30f8bcc7078e6dfc6d4bebce0b3ec66c7e1` (obtained from PR-detail metadata, not copied from prior prose).
- PR #321: https://github.com/recruitosapp-collab/RecruitOS/pull/321 — Open, Draft, unmerged; base `development`; head branch matches candidate; 471 commits; 202 changed files; mergeable=false.
- Compare API from candidate SHA to main: main is 1 commit ahead of candidate, candidate is 471 ahead; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths. Candidate vs development: development is 48 commits ahead of candidate, candidate is 471 ahead; same merge base; 202 changed paths. (Compare API was queried with candidate as base, so ahead/behind is interpreted in that direction.)
- Candidate selection remains provisional: broad integrated application surface (202 paths), extensive SQL/test-named path coverage in the historical ledger, and one existing reviewable PR. Global superiority/stability is not proven because exact-head CI is absent, 48 development-only commits remain, and 329 alternatives are not semantically accounted for.

### Fresh inventory
- Branch pages: 100 + 100 + 100 + 30 + terminal 0 = **330 unique branches**, including **329 alternatives**.
- Open PRs were re-enumerated using non-overlapping created-date partitions: 0 + 17 + 63 + 76 + 56 + 39 + 14 + 16 + 7 = **288 open PRs**.
- Closed PR search: **32**. Total current PR inventory: **320**. The merged vs closed-unmerged split was not separately re-derived in this run.

### Exact-head validation
- Candidate SHA `1e99e30f8bcc7078e6dfc6d4bebce0b3ec66c7e1`: combined status entries **0**; push workflow runs **0**; pull_request workflow runs **0**.
- Fresh full tests/build/lint: **not run**. PostgreSQL 17 disposable ordered replay/rollback, RLS/ACL and SECURITY DEFINER catalog checks: **not run**. Zero checks/runs are absence of evidence, not a pass.

### Eight new alternative comparisons against exact candidate SHA
| Branch | Ahead | Behind | Merge base | Paths | SQL paths | Test/spec paths | Review bucket |
|---|---:|---:|---|---:|---:|---:|---|
| `codex/encrypted-tenant-backup-export-20261127` | 216 | 471 | `b714c7a...` | 123 | 12 | 46 | Critical review: encrypted tenant backup/export safety |
| `codex/finance-registry-worker-read-api-20261127` | 331 | 471 | `b714c7a...` | 202 | 45 | 74 | Useful/dependency review: finance registry read API |
| `codex/fix-ai-assistant-jsx-build-blocker` | 810 | 661 | `49da3a27...` | 98 | 28 | 19 | Useful/blocked review: build blocker on divergent ancestry |
| `codex/fix-ai-credit-month-validation` | 137 | 471 | `b714c7a...` | 46 | 3 | 15 | Critical review: AI credit month validation |
| `codex/fix-platform-admin-controls-migration-sql-20261128` | 423 | 471 | `b714c7a...` | 219 | 45 | 76 | Critical review: platform-admin migration SQL |
| `codex/fix-requirement-registry-sql-delimiters-20261127` | 1291 | 661 | `49da3a27...` | 170 | 40 | 45 | Critical review: requirement-registry SQL correctness |
| `codex/fix-worker-route-parity-test-20261127` | 206 | 471 | `b714c7a...` | 119 | 11 | 44 | Critical review: Worker route parity regression coverage |
| `codex/gemini-api-integration-20261127` | 6 | 471 | `b714c7a...` | 5 | 0 | 1 | Useful/dependency review: Gemini integration |

All eight returned complete file metadata (no too-large flag). Six share merge base `b714c7a...`; two use `49da3a27...` and are ancestry-divergent. Path counts are not proof of semantic uniqueness.

### Provisional exception triage for this batch
- Critical review: **5** — encrypted tenant backup/export; AI credit month validation; platform-admin migration SQL; requirement-registry SQL delimiters; Worker route parity tests.
- Useful/dependency review: **3** — finance registry read API; JSX build blocker; Gemini API integration.
- Duplicate/superseded proven: **0**. Similar path overlap or ancestry does not prove equivalent implementation.
- Conflict/blocked flags: **3** — two ancestry families; overlapping platform-admin/requirement/finance SQL migration families; build/Worker/Gemini route integration dependencies. Flags may overlap review buckets.
- Irrelevant/obsolete certified: **0**.
- These eight names were absent from the existing ledger text and are newly registered. The current branch search inventory had **103 names absent from the prior ledger**, so **95 alternative names remain unregistered by name** after this batch. This is traceability, not completed semantic comparison of every branch.
- No recovery PR created: patch-level unique-diff review and migration dependency ordering have not been established. Preserve every original branch and PR.

### Migration Audit & Fix coordination / blockers
- Review backup encryption/export key handling and tenant scoping without touching Production/shared Supabase.
- Validate AI credit month boundaries, ledger idempotency and refund/adjustment invariants.
- Review platform-admin and requirement-registry SQL delimiters, function search_path, grants/RLS and migration ordering.
- Validate Worker route/method/auth parity with negative cross-tenant tests.
- Resolve 48 development-only commits; run exact-head CI/build/test/lint; run disposable PostgreSQL 17 replay/rollback and security catalog checks; review existing #315/#318 backup, #316 owner-bootstrap and #317 Cashfree patches.
- Keep PR #321 Draft and unmerged. No direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


---

## Automation run 11 — connected GitHub refresh (2026-12-18 22:27 IST)

- Repository scope: `recruitosapp-collab/RecruitOS` only. Branch inventory freshly paginated: 100 + 100 + 100 + 30 = **330 branches**, including candidate and **329 alternatives**.
- Full PR inventory freshly paginated: 100 + 100 + 100 + 20 = **320 PRs**: **288 open, 32 closed**, of which **20 merged and 12 closed-unmerged**.
- Candidate: `codex/recruitos-clean-consolidation-20261129`; live branch HEAD: `6f5d23c5f78ccbe7e0bd8e5476b969c6bb858364`. PR #321 was fetched directly: Open/Draft/unmerged, base `development`, exact head SHA matches candidate, 473 commits, 202 changed files, mergeable=false. Keep it Draft.
- Exact ancestry comparison, with candidate as base: candidate is **473 ahead / 1 behind main**; **473 ahead / 48 behind development**. Both comparisons share merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. The compare API returned 1 changed path against main and 17 against development when viewed from candidate to target; development has 48 commits not in candidate. Candidate remains the inspected broad baseline, not proven globally superior across all alternatives.
- Exact candidate combined commit status: `pending`, total_count **0**. Actions workflow-runs query for exact SHA `6f5d23c...`: **0 runs**. No fresh tests, build, lint, PostgreSQL 17 replay or rollback executed. Do not interpret zero statuses/runs as passing CI.
- Eight fresh branch comparisons against candidate (all returned full metadata; too_large not set):
  - `codex/backup-restore-fix-current-integration-20261215` @ `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`: 4 commits ahead, 3 changed paths, 1 SQL; merge base `170be91318aefc710859b38461ea705fb9a88795`.
  - `codex/backup-restore-migration-fix-20261213` @ `d4209575fae356381735ca8705055ed15c067765`: 40 ahead, 2 paths, 1 SQL; same alternate merge base `170be913...`.
  - `codex/billing-postgres-verification-bootstrap-20261202-r1` @ `c18cbf3e16a6cc2264f60f89c87aeb458ead3b5d`: 1 ahead, 1 path, no SQL; merge base `b714c7a...`.
  - `codex/candidate-registry-ats-reconciliation-20261127` @ `16c69e8c676b9e328c776aa005f489b1272d97c4`: 228 ahead, 168 paths, 37 SQL, 60 test/spec; merge base `b714c7a...`.
  - `codex/cashfree-order-reference-hardening-20261215` @ `802131ffeef1b4e88aad2e7763c0416046bc2616`: 3 ahead, 3 paths, 1 test/spec; merge base `170be913...`.
  - `codex/cloudflare-route-parity-data-inventory-20261127` @ `96ae3925b655a86c0202a6b16492080f35c10c74`: 125 ahead, 112 paths, 12 SQL, 41 test/spec; merge base `b714c7a...`.
  - `codex/continuous-handoff-audit-20261217-run11` @ `067b4c61d7178ce9e5844ba08b8df79a88bd3d4d`: 18 ahead, 2 paths; merge base `5ac174ea81d0e1420f6c5d444bdaa41bb90e4ac4`.
  - `codex/migration-audit-evidence-20261215-run11` @ `c9a8a30fb32f15bb4f72a1b4b4fa14725d795c5f`: 1 ahead, 1 path; merge base `170be913...`.
- Provisional run-level review flags (not verified semantic unique-change counts; categories can overlap): **critical 4; useful 4; duplicate/superseded proven 0; conflict/blocked 4; irrelevant/obsolete certified 0**. Critical review: backup restore current integration, backup migration correction, candidate registry reconciliation, Worker route/tenant parity. Useful review: billing PostgreSQL verifier, Cashfree order-reference hardening, continuous-handoff audit, migration-audit evidence. Conflict/blocked: two backup branches share alternate ancestry; candidate-registry has a broad divergent change set; Worker route/tenant inventory requires security and deployment-boundary review; Cashfree/payment paths require sandbox-only review. No recovery PR created because patch-level equivalence, dependency order and test evidence are not yet established.
- Migration Audit & Fix coordination: reconcile the two backup branches against #315/#318 and the candidate's ordered 41-file migration source manifest; verify the billing PostgreSQL verifier in disposable PostgreSQL 17 only; inspect candidate registry and Worker route changes for RLS, grants, SECURITY DEFINER search_path, tenant ownership and rollback. Existing #315/#318, #316 owner-bootstrap and #317 Cashfree remain separate review gates. No Production/shared Supabase access or writes.
- Cumulative historical branch-comparison count is intentionally not asserted: older ledger totals conflict and name registration is not semantic accounting. The eight references above are exact-head pinned; **321 alternative branches still require automated comparison in a complete pass** unless covered by a future validated comparison manifest.
- Safety: no merge, direct push to main/development, force-push, branch deletion, deployment, Production/shared Supabase write, payment, DNS or secrets/configuration change. Original branches, PRs, worktrees, backups and history remain intact.


---

## Automation run 12 — fresh connected-GitHub audit (2026-12-18 23:28 IST)

- Repository scope: `recruitosapp-collab/RecruitOS` only. Branch search pagination freshly completed: 100 + 100 + 100 + 30 + terminal empty = **330 branches**, including candidate and **329 alternatives**.
- PR refresh: PR #321 fetched directly and verified Open/Draft/unmerged, base `development`, head branch `codex/recruitos-clean-consolidation-20261129`, exact head SHA `76883e0d5550c5208733cbfe1f78907ba3a9f619`, 475 commits, 202 changed files, mergeable=false. Open-PR search returned 100 (tool result cap); closed search returned 32. The prior complete census of 288 open / 32 closed / 320 total remains historical, not fully re-enumerated in this run.
- Candidate vs `main`: **475 ahead / 1 behind**; vs `development`: **475 ahead / 48 behind**; both merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; compare returned 202 changed paths, no large-result flag. Candidate remains broad inspected baseline, not proven globally superior across all 329 alternatives. 48 development-only commits remain unreconciled.
- Exact candidate SHA checks: combined statuses **0**; pull_request workflow runs **0**; push workflow runs **0**. No fresh tests/build/lint or PostgreSQL 17 replay/rollback executed. Zero statuses/runs is not a passing CI result.
- Eight alternative branches compared against exact candidate SHA `76883e0d...`; all compare responses had full file metadata and no `too_large` flag. Self-comparison pinned exact branch SHAs:
  - `codex/backup-restore-fix-current-integration-20261215` @ `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`: 4 ahead, 3 paths (1 SQL), merge base `170be91318aefc710859b38461ea705fb9a88795`.
  - `codex/backup-restore-migration-fix-20261213` @ `d4209575fae356381735ca8705055ed15c067765`: 40 ahead, 2 paths (1 SQL), same alternate merge base `170be913...`.
  - `codex/billing-postgres-verification-bootstrap-20261202-r1` @ `c18cbf3e16a6cc2264f60f89c87aeb458ead3b5d`: 1 ahead, 1 path (workflow only), merge base `b714c7a...`.
  - `codex/candidate-registry-ats-reconciliation-20261127` @ `16c69e8c676b9e328c776aa005f489b1272d97c4`: 228 ahead, 168 paths (37 SQL, 60 test/spec), merge base `b714c7a...`.
  - `codex/cashfree-order-reference-hardening-20261215` @ `802131ffeef1b4e88aad2e7763c0416046bc2616`: 3 ahead, 3 paths (1 test/spec; worker route/test), merge base `170be913...`.
  - `codex/cloudflare-route-parity-data-inventory-20261127` @ `96ae3925b655a86c0202a6b16492080f35c10c74`: 125 ahead, 112 paths (12 SQL, 41 test/spec), merge base `b714c7a...`.
  - `codex/concurrent-tenant-store-session-isolation-v2` @ `5c68e5d2648691f6b48a042a047e1d37b40bb943`: 4 ahead, 4 paths (2 test/spec), merge base `b714c7a...`.
  - `codex/continuous-handoff-audit-20261217-run11` @ `067b4c61d7178ce9e5844ba08b8df79a88bd3d4d`: 18 ahead, 2 documentation paths, merge base `5ac174ea81d0e1420f6c5d444bdaa41bb90e4ac4`.
- Provisional run-level triage flags (not proven semantic unique-change totals; categories may overlap): **critical 4; useful 4; duplicate/superseded proven 0; conflict/blocked 4; irrelevant/obsolete certified 0**. Critical review: two backup-restore migration branches (compare patches and reconcile against #315/#318), candidate registry ATS reconciliation (large 228-commit/37-SQL divergent stack), Cloudflare route/tenant parity (security and deployment boundary), and concurrent tenant/session isolation. Useful: billing PostgreSQL verifier workflow, Cashfree order-reference hardening, documentation audit branch, and supporting migration audit evidence. Conflict flags: alternate backup ancestry/dependency overlap; broad registry/Cloudflare migration overlap; Cashfree payment path must remain sandbox-only; deployment workflow requires separate review. No recovery PR created because patch equivalence, dependency order and test evidence are not established.
- Migration Audit & Fix coordination: compare backup SQL variants and ordered migration source before any recovery; inspect registry 37 SQL files as a dependency stack; verify Worker route/method/auth parity and negative cross-tenant session tests; billing verifier must run only against disposable PostgreSQL 17. Existing #315/#318 backup, #316 owner-bootstrap and #317 Cashfree remain separate review gates. No Production/shared Supabase access or writes.
- Semantic comparison coverage remains incomplete. Eight exact branch heads were pinned this run; this is not a claim that all 329 alternatives have been semantically accounted for. Historical ledger count inconsistencies remain unresolved; no cumulative completion percentage asserted.
- Safety: no merge, direct push to main/development, force-push, branch deletion, deployment, Production/shared Supabase write, payment, DNS or secrets/configuration change. Original branches, PRs, backups and history remain intact.


## Scheduled automation run — 2026-12-19 00:24 IST

### Live repository inventory and candidate verification
- Repository default branch: `main`; branch pagination: 100 + 100 + 100 + 30 = **330 unique branches**, including 329 alternatives.
- Pull requests: REST pagination returned **288 open** (100 + 100 + 88) and **32 closed**; closed set contains **20 merged** and **12 closed-unmerged**, total **320**.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; PR #321 exact live head SHA: `26d873480b60d2e972c2981589df6c1dca5ce024` (direct REST PR detail). PR #321 is Open, Draft, unmerged, targets `development`, 477 commits, 202 changed files, mergeable=false. Branch name matches PR head; PR head SHA is the authoritative candidate SHA for this run.
- Candidate vs main: **477 ahead / 1 behind**; vs development: **477 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths; neither compare response marked too-large.
- Candidate remains the broadest previously inspected integration candidate, but global superiority/stability is not certified: 48 development-only commits remain, alternative semantic accounting is incomplete, and exact-head CI is absent.

### Exact-head validation
- Candidate SHA `26d873480b60d2e972c2981589df6c1dca5ce024`: combined status entries **0**; pull_request workflow runs **0**; push workflow runs **0**.
- Fresh full tests/build/lint: **not run**. PostgreSQL 17 disposable ordered replay/rollback and RLS/ACL/SECURITY DEFINER checks: **not run**. Zero checks/runs are absence of evidence, not a pass.

### Eight fresh branch comparisons against the exact candidate SHA
All eight comparisons returned complete file metadata and no too-large flag. All share merge base `b714c7a...`.

| Branch | Ahead | Changed paths | SQL paths | Test/spec paths | Review |
|---|---:|---:|---:|---:|---|
| `codex/admin-integrations-ui-20261128` | 623 | 266 | 53 | 91 | Useful/dependency; broad UI overlap |
| `codex/agency-onboarding-invitations` | 135 | 45 | 3 | 13 | Useful; onboarding integration |
| `codex/agreement-registry-worker-read-api-20261128` | 368 | 212 | 47 | 79 | Critical review; agreement registry/API migrations |
| `codex/agreement-ui-export-worker-20261128` | 400 | 221 | 49 | 83 | Critical review; export/registry dependency overlap |
| `codex/ai-billing-current-worker-integration-20261129-r1` | 398 | 151 | 21 | 59 | Critical review; billing lifecycle integration |
| `codex/ai-billing-owner-role-lock-20261129-r1` | 364 | 120 | 22 | 42 | Useful/security dependency review |
| `codex/ai-consent-ui-idempotency-20261128-r1` | 497 | 167 | 18 | 66 | Critical review; consent idempotency |
| `codex/ai-credit-adjustment-ui-contract-20261128-r1` | 459 | 155 | 17 | 60 | Useful/dependency; credit adjustment contract |

Batch review flags (not semantic unique-change counts; buckets can overlap): critical **4**, useful **4**, duplicate/superseded proven **0**, conflict/blocked **3**, irrelevant/obsolete certified **0**. Conflicts: agreement registry/export migration overlap; AI billing/consent API and migration dependencies; Cloudflare production workflow boundary. No recovery PR created pending patch-equivalence, dependency-order and disposable migration/test evidence.

### Remaining blockers and safety
- 48 development-only commits require reconciliation.
- Exact-head CI, tests, build and lint are absent; disposable PostgreSQL 17 replay/rollback and RLS/ACL/SECURITY DEFINER validation remain pending.
- Review existing #315/#318 backup corrections, #316 owner-bootstrap and #317 Cashfree changes without merging prematurely.
- This run performed 8 of 329 alternative comparisons; **321 alternatives remain** for automated comparison and semantic exception accounting. Previous runs' records remain in the exception ledger; no cumulative completion percentage is asserted.
- Keep PR #321 Draft and unmerged. No merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


## Scheduled automation run — 2026-12-19 01:27 IST

- Fresh inventory: **330 branches** (329 alternatives); **288 open PRs + 32 closed PRs = 320 total** (20 merged, 12 closed-unmerged), using full branch pagination and eight non-overlapping open-PR date partitions.
- Candidate: `codex/recruitos-clean-consolidation-20261129`; direct PR #321 detail reports exact head **`96ad7575d5317469660bc385564c4dd1ffff2418`**, base `development`, Open/Draft/unmerged, 479 commits, 202 changed files, mergeable=false. PR link: https://github.com/recruitosapp-collab/RecruitOS/pull/321.
- Exact-SHA comparison: main **479 ahead / 1 behind**; development **479 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Exact-head checks: **0** combined statuses, **0** pull_request runs, **0** push runs. Fresh tests/build/lint not run; disposable PostgreSQL 17 replay/rollback and RLS/ACL/SECURITY DEFINER checks not run.
- Eight alternative branch comparisons revalidated and their exact heads/path/SQL/test counts recorded in `docs/RECRUITOS_BASELINE_EXCEPTION_LEDGER_20261216.md`. All eight branch names were already registered; no new branch references or cumulative completion percentage claimed. Batch flags: critical 4, useful 4, duplicate proven 0, conflict/blocked 3, irrelevant/obsolete certified 0.
- Blockers: 48 development-only commits; missing exact-head CI and test/build/lint evidence; missing disposable PostgreSQL 17 replay/rollback/security evidence; migration and tenant/event-ledger dependency reconciliation; #315/#318, #316 and #317 remain separate review gates; all 329 alternatives are not yet semantically accounted for.
- Keep PR #321 Draft and unmerged. No merge, direct target-branch push, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


---

## Scheduled automation run 13 — 2026-12-19 02:24 IST

### Fresh repository inventory and candidate
- Branches were re-paginated to terminal cursor: **330 total** (329 alternatives).
- PR search/pagination evidence in this run: **288 open + 32 closed = 320 total**. The closed set's 20 merged / 12 closed-unmerged split is historical, not re-derived here.
- PR #321 was fetched directly: **Open / Draft / unmerged**, base `development`, head branch `codex/recruitos-clean-consolidation-20261129`, exact live head SHA **`f5803f1a8f4046902c8a4e5bfdfc0fbc73132496`**, 481 commits, 202 changed files, mergeable=false.
- Candidate vs `main`: **481 ahead / 1 behind**; vs `development`: **481 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths; neither compare response marked too-large.
- Candidate remains the broadest previously inspected integration candidate, not a globally certified superior/stable baseline: 48 development-only commits remain; 329 alternatives are not semantically accounted for; exact-head CI is absent.

### Exact-head validation
- SHA `f5803f1a8f4046902c8a4e5bfdfc0fbc73132496`: combined status entries **0**; `pull_request` workflow runs **0**; `push` workflow runs **0**.
- Fresh full tests/build/lint: **not run**. Disposable PostgreSQL 17 ordered replay/rollback and RLS/ACL/SECURITY DEFINER checks: **not run**. Zero status/workflow entries are absence of evidence, not a pass.

### Eight newly registered alternative comparisons
Each branch was compared against exact candidate SHA `f5803f1a...`; its current HEAD was independently fetched. Full SHA, merge base, path counts and review triage are recorded in `docs/RECRUITOS_EXCEPTION_BATCH_20261219_RUN13.md`.
- `codex/harden-ai-cv-document-extraction` — 817 ahead / 671 behind; 100 paths; merge base `49da3a27...`.
- `codex/harden-placement-incentive-rpc-search-path-20261127` — 238 / 481; 48 paths; merge base `b714c7a...`.
- `codex/harden-tenant-membership-sync-search-path-20261127` — 830 / 671; 100 paths; merge base `49da3a27...`.
- `codex/integrations-data-migration-foundation-20261128-r1` — 684 / 481; 278 paths; merge base `b714c7a...`.
- `codex/interview-registry-read-api-20261127` — 230 / 481; 177 paths; merge base `b714c7a...`.
- `codex/interview-registry-ui-worker-pagination-20261128` — 280 / 481; 186 paths; merge base `b714c7a...`.
- `codex/interview-requirement-lifecycle-20261201` — 3 / 286; 3 paths; merge base `cd1b014...`.
- `codex/invoice-registry-preflight` — 1113 / 671; 139 paths; merge base `49da3a27...`.
- Provisional batch review flags (not proven semantic unique-change counts; buckets may overlap): **critical 5; useful 3; duplicate/superseded proven 0; conflict/blocked 4; irrelevant/obsolete certified 0**. Eight branch names were absent from the previous text-based ledger scan; **93 alternative names remain absent**. This is name traceability, not completed semantic accounting.
- No recovery PR created pending patch-level equivalence, migration dependency ordering, disposable PostgreSQL replay/rollback and tenant/security regression evidence.

### PR and documentation
- PR #321 remains Draft and unmerged: https://github.com/recruitosapp-collab/RecruitOS/pull/321.
- New traceable batch record: `docs/RECRUITOS_EXCEPTION_BATCH_20261219_RUN13.md`.
- This handoff update is being committed on the candidate branch only. Re-fetch PR #321 after the documentation commit to pin the new final branch/PR SHA; the application comparison snapshot above remains unchanged by documentation-only commits.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI, tests/build/lint, disposable PostgreSQL 17 replay/rollback, and RLS/grants/SECURITY DEFINER/cross-tenant validation remain absent.
- Preserve #315/#318 backup corrections, #316 owner-bootstrap and #317 Cashfree reviews; no blind recovery.
- No merge, direct push to `main`/`development`, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


### Run 13 post-check correction and final pin
- The dedicated run-13 ledger's SQL-path counts were rechecked from compare-file metadata and corrected to **28, 5, 30, 54, 39, 41, 0, 31** in table order. Ledger blob after correction: `57230cf21111526cdce28c140536731823140556`.
- Rechecked PR search using eight non-overlapping creation-date partitions: **17 + 63 + 76 + 56 + 39 + 14 + 16 + 7 = 288 open**; closed search returned **32**; current total **320**.
- After the two documentation commits, candidate branch and PR #321 were re-fetched and matched at exact final SHA **`9e0e32ec8e5e49ae58e8dad222d4218ca92ff0f1`**. PR #321 remains Open/Draft/unmerged, base `development`, 483 commits, 203 changed files, mergeable=false. The two additional documentation paths explain the increase from 202 to 203 changed files (handoff plus the new run-13 exception batch; the older batch record was also corrected).
- Exact final SHA checks: combined status entries **0**, pull_request workflow runs **0**, push workflow runs **0**. No fresh tests/build/lint or PostgreSQL 17 replay/rollback was run.
- No source-code recovery or merge was made. Keep PR #321 Draft and unmerged; all Production/shared Supabase, deployment, secret, DNS and payment safeguards remain unchanged.


---

## Fast-track migration recovery — 2026-12-21

### Live baseline and PR state
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`.
- PR #321 was fetched directly: Open/Draft/unmerged, target `development`, exact current head `c8254af8634fe34a867393383bf9254e0aef5239`, base SHA `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`, 485 commits, 203 changed files, mergeable=false.
- Exact candidate-head pull_request workflow lookup returned no runs in this audit. Do not treat absence as success.

### Backup/Restore correction source verification
- Candidate migration `supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql` remains defective: blob `2e6f692a29a40898e35396e6806f6fb4fea2508118`; unterminated `creditsDelta` regex and duplicated SQL tail are present.
- PR #318 remains Open/Draft/unmerged, base candidate branch, head `codex/backup-restore-fix-current-integration-20261215` at `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`. Corrected migration blob: `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`, 13,715 bytes.
- Full corrected-source checks: one function definition, one REVOKE block, one EXECUTE GRANT, one COMMENT; malformed regex absent; numeric JSON integrality and +/-1,000,000 bounds precede integer cast; `SECURITY DEFINER` fixed `search_path = pg_catalog, pg_temp`; active owner membership is rechecked; workspace/document/role/settings compare-and-swap remains; AI ledger insert is idempotent on (tenant_id, idempotency_key) and compares all persisted fields on conflict.
- Existing correction commit `69066bf7b02c930044ee79ba822b42f88b189fc8` has two completed successful GitHub Actions runs: RecruitOS CI `49515949383` and Quality checks `49515949588`. These are Node/test/build/lint checks for that exact correction commit, not PostgreSQL SQL parse/replay evidence.

### Minimal development-targeted recovery PR
- Created branch `codex/backup-restore-minimal-recovery-20261221` from `development`.
- Added only the corrected migration (no application/payment code, no unrelated migration or test files).
- Recovery commit: `7c490c72775a3e54b25497b4e212677e811497f1`; resulting migration blob matches source `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`.
- Created PR #322: https://github.com/recruitosapp-collab/RecruitOS/pull/322 — Open/Draft/unmerged, target `development`, one commit, one changed file. Keep Draft.
- At handoff update time, PR #322 Actions were still running/queued: Quality checks run `50851673230` queued; RecruitOS CI run `50851673406` in_progress. No result is claimed.

### Dependency and ordering findings
- Development has prerequisite migration files for agencies/workspace_stores (`20261118131529`), AI credit ledger (`20261120150000`), and workspace_memberships (`20261120170000`). Their individual source blobs were fetched.
- The target migration file is absent from `development` (GitHub Contents API 404 before recovery).
- Development already contains later migration `20261210030000_ai_credit_adjustment_idempotency_conflict.sql`. The recovered migration retains historical version `20261130150000`; verify applied migration ledger and repository policy for inserting an older missing version before merge or execution. Do not infer safe replay from file presence alone.
- PR #316 owner-bootstrap hardening was inspected as a direct security dependency: migration blob `b2cbe911c3787515656910e16d7b215928f9a3dc`, fixed `search_path = pg_catalog, pg_temp`, JSON boolean checks, and service_role-only EXECUTE intent. PR #316 remains Draft; PostgreSQL 17 replay, ACL/RLS, rollback and caller-compatibility checks are not run.
- PR #317 Cashfree order guard is not a direct dependency of this backup migration; no Cashfree/payment action or unrelated recovery was performed.

### Runtime and tests
- This execution environment has no `psql`, `postgres`, `docker`, `podman`, or `pg_isready` executable. No disposable PostgreSQL 17 runtime is available here.
- No SQL parser, PostgreSQL 17 ordered replay, rollback, RLS/FORCE RLS, effective ACL, SECURITY DEFINER privilege, cross-tenant, ledger idempotency/conflict, or attachment-compensation tests were run.
- PR #322 CI was queued/in progress at this record; recheck its exact commit before relying on it.
- Minimal local user-run path (from a disposable checkout, never shared Supabase): start PostgreSQL 17 in an isolated container; create a throwaway database; apply the full ordered migration set with `psql -v ON_ERROR_STOP=1`; run the backup-restore SQL regression fixture; verify function ACL/search_path and RLS catalogs; test transaction rollback and repeated identical/conflicting ledger keys; destroy the container and volume. Do not use production/Preview credentials. Exact commands should be prepared only after the full migration manifest and a compatible disposable test fixture are pinned.

### Safety
- No PR merged or closed; no branch deleted or force-pushed; no deployment, payment, DNS, secret, Production/shared Supabase or Preview database action.
- PR #321 remains Draft/unmerged. PR #318 and #316 remain preserved Draft review paths. PR #322 is a minimal Draft recovery proposal only.


### Fast-track automation recheck — 2026-12-22 05:27 IST

- Re-fetched branch refs. Candidate codex/recruitos-clean-consolidation-20261129 is at c84339ace3402adf202c6087270147efe83433c0; development remains at ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6.
- Recovery branch codex/backup-restore-minimal-recovery-20261221 is at 96ba7f7948c713359ccde9e13d7bf8d983e6452c. PR #322 is still Open/Draft/unmerged, targets development, and is reported mergeable=true with 2 changed files (prior handoff described one migration file; current PR diff includes documentation additions, so do not describe it as migration-only at this head).
- Exact-head PR workflow lookup for 96ba7f7948c713359ccde9e13d7bf8d983e6452c: Quality checks run 50919413369 and RecruitOS CI run 50919413097, both completed/success. These do not establish PostgreSQL migration parse/replay or runtime isolation.
- No migration replay, DB regression tests, application tests/build/lint were run in this execution. No disposable PostgreSQL 17 service was established. Existing out-of-order migration-ledger question remains a merge/replay blocker.
- Attempted to inspect Cloudflare Worker API spec for the stable Preview through the connected Cloudflare tool; the connector requested interactive user input and could not proceed in this non-interactive run. Public web access to https://recruitos-platform-preview.recruitos-app.workers.dev/, /api/edge-health, and /api/health was also unavailable. Therefore the Preview URL remains the previously configured candidate, but its live health/current deployed commit was not verified in this run.
- No PR merge/close/retarget, branch deletion/force-push, deploy, shared database write, payment action, DNS or secret change occurred.

---

## Product integration automation run — 2027-01-01 15:00 IST

### Canonical GitHub state rechecked
- Repository default branch: main; repository is public and connected GitHub permissions report admin/maintain/push.
- PR #321: Open/Draft/unmerged, base development, head branch codex/recruitos-clean-consolidation-20261129, exact head d22d0d8a9da3418b63d4e12d214601acc151c8b7, 487 commits, 203 changed files, mergeable=false. Keep Draft; no merge attempted.
- PR #333: Open/Draft/unmerged, mergeable=true, head 12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f, base PR #321 head d22d0d8a9da3418b63d4e12d214601acc151c8b7. It remains stacked and must not be merged independently.
- PR #334: Open/Draft/unmerged, mergeable=true at current head 2c3b56838176a23a3ef2b5ca9370f5d22377a5c4, base PR #333 head 12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f. It remains stacked; no merge.
- PR #282: Open/Draft/unmerged, mergeable=false, head 92e718340e5b4075ac7ce3d55d554f689cd0189c. Current PR description says newly authored CFB allocation/worksheet regression tests are not executed and current-head full test/build/lint evidence is absent. Keep Draft.
- PR #285: Open/Draft/unmerged, mergeable=true, head 0fdf388c4d8d4df3338d6efab6749ccf801cc48b. Its 11/11 focused Node harness result is historical focused evidence only; full repository test/build/lint and current runtime verification remain absent. Keep Draft.

### Product-code/configuration inspection
- Fetched current consolidation branch wrangler.jsonc (blob 80e0797020696a4ee3003b1cabc2602b2c6c0f07): Worker entry worker.js, compatibility date 2026-11-19, nodejs_compat; platform-admin, billing-read, backup-read and local-AI compatibility route flags all remain false.
- Fetched worker-api/billingReadRoutes.js (blob 52aa120cfcd29139a20cfc05045fdf698bc559f3). Source confirms subscription GET computes an expired-trial/Free projection without invoking the mutation path; owner-authorized subscription POST still requires stores.updateSubscriptionWithAudit and fails closed when atomic persistence is unavailable. Paid checkout/activation remains gated by verified Cashfree payment. AI-ledger adjustment POST requires owner authorization and an atomic aiCredits.adjustLedger implementation.
- AI usage aggregation uses Object.create(null) for persisted task names, preserving keys such as __proto__ and constructor as ordinary counters.
- No application code or Worker configuration was changed in this run.

### CI evidence
- Exact application/test head for PR #333: 9cc7d88e6309a6b9b11201beb8018c4f3c0e3ad1; RecruitOS CI #1151 (run 53009073818) and Quality checks #1750 (run 53009073881) completed successfully.
- Exact predecessor application/test head for PR #334: 3b4a3398d1de59431d5511d46c47af8f4ed87560; RecruitOS CI #1154 (run 53025950770) and Quality checks #1753 (run 53025950785) completed successfully. Current PR #334 head 2c3b568... includes later documentation-only updates; no current-head CI result was returned for that documentation head.
- Exact PR #321 current head d22d0d8a9da3418b63d4e12d214601acc151c8b7: No pull_request workflow runs returned; absence of evidence, not a pass.
- No local checkout was available in this run; no local test/build/lint was executed. No Actions rerun was triggered.

### Connected infrastructure verification
- Supabase project listing and individual project reads: Production smabksaqfsnycavanyyv = INACTIVE; Development pwgmfghqmujgvofjmyqf = ACTIVE_HEALTHY. Both PostgreSQL 17.12.0.002 in ap-south-1.
- Cloudflare RecruitOS account identity/read inspection was attempted, but the connector required interactive user input and could not proceed in this scheduled non-interactive run. Live Worker deployments, bindings, secrets and account settings are therefore unverified. Checked-in Wrangler configuration above is not evidence of live account configuration.
- No Supabase writes/migrations, Cloudflare configuration changes, deployment, DNS/secrets/payment changes or write-capable Preview tests.

### Blockers and next actions
1. PR #321 remains blocked by its 48 development-only commits and separate migration/security validation gates owned by Migration & Security. Do not duplicate that task's PostgreSQL replay/rollback, backup/restore, RLS/grants or SECURITY DEFINER work.
2. Candidate Intake PR #282 remains blocked on execution of newly authored current-head regression tests and complete current-head acceptance evidence.
3. Cloudflare live account/binding verification is blocked by interactive authorization; no settings were changed.
4. Keep Preview read-only while database/tenant isolation is unproven. Keep Render until Cloudflare cutover gates pass.
5. Preserve all branches, PRs, worktrees, backups and audit records; no merge, force-push, branch deletion or deployment.


---

## Product integration automation run — 2027-01-01 15:58 IST

### Fresh GitHub state (connected repository: recruitosapp-collab/RecruitOS)
- Default branch is `main`; the active consolidation review branch is `codex/recruitos-clean-consolidation-20261129`.
- PR #321 remains Open/Draft/unmerged, base `development`, head `f3cfc28bb171bd873fecddc09102a0251fcee86e`, 488 commits, mergeable=false. Its latest exact-head pull_request workflow lookup returned zero runs. No merge attempted.
- PR #333 remains Open/Draft/unmerged, base PR #321 head `d22d0d8a9da3418b63d4e12d214601acc151c8b7`, head `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`, mergeable=false. Exact-head RecruitOS CI #1152 (run `53017722147`) and Quality checks #1751 (run `53017722171`) both completed successfully. The branch remains stacked on #321; no independent merge.
- PR #334 remains Open/Draft/unmerged, base PR #333 head `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`, head `2c3b56838176a23a3ef2b5ca9370f5d22377a5c4`, mergeable=true. Exact-current-head RecruitOS CI #1167 (run `53113280801`) and Quality checks #1766 (run `53113280803`) both completed successfully. It is still stacked on #333/#321; mergeability is not permission to merge out of order.
- PR #332 is Open/Draft/unmerged, base `development`, head `011a706546e0609edb63181e5b65bf6d771a2bb6`, mergeable=true. Exact-head pull_request and push workflow lookups returned zero runs. Its Worker change and regression test patch were inspected; keep Draft until current-head CI and isolation review evidence exist.

### Product/runtime source evidence
- Current consolidation-branch `wrangler.jsonc` blob: `80e0797020696a4ee3003b1cabc2602b2c6c0f07`. Worker entry is `worker.js`, compatibility date `2026-11-19`, `nodejs_compat`; platform-admin, billing-read, backup-read and local-AI compatibility route flags are all false. This is checked-in configuration, not proof of live Cloudflare settings.
- PR #332 changes `worker.js` to require `RECRUITOS_PREVIEW_DB_ISOLATION_CONFIRMED=true` before Preview can call Worker-native auth, documents, workspace, team or settings routes, or proxy to a Preview API origin. Without the explicit gate, Preview API requests fail closed with no-store 503. The separate `/api/edge-health` endpoint remains database-independent.
- PR #332's `worker.test.js` patch covers blocked Preview proxying, blocked native auth before Supabase fetch, explicit-gate positive proxy behavior, and blocking documents/workspace/roles/users/audit/settings routes before isolation. These tests are present in the patch but were not executed in this run.
- PR #334 billing patch makes subscription GET a pure projection: expired trial status is projected without calling the mutation RPC or writing an audit event. Owner-authorized subscription POST retains atomic persistence requirements. Current-head CI/Quality passed as recorded above.
- Agency settings Worker route source was inspected: GET field visibility is role-aware; PUT is owner-only and requires `replaceSettingsWithAudit` atomic persistence. No source change was justified without an executable test environment.

### Supabase and Cloudflare
- Fresh Supabase project listing and individual project reads: Production `smabksaqfsnycavanyyv` = `INACTIVE`; Development `pwgmfghqmujgvofjmyqf` = `ACTIVE_HEALTHY`. Both PostgreSQL `17.12.0.002`, region `ap-south-1`.
- No database writes, migrations, schema/security validation or Preview data writes were performed; PostgreSQL migration/RLS/grants/SECURITY DEFINER work remains with Migration & Security.
- No connected RecruitOS Cloudflare account-management action was available in this scheduled runtime. Live Worker deployments, environment bindings and secrets remain unverified. Do not infer live state from Wrangler files or old handoff snapshots.
- Preview remains read-only until independent database and tenant isolation are proven. Render remains in place.

### Execution and blockers
- No local checkout/dependency environment was available; no local tests, build or lint were run. CI evidence above is tied to the exact PR heads stated.
- No application code was changed. This run prioritized a verified, safe handoff correction rather than making an untested runtime change or duplicating the existing Preview-isolation PR #332.
- Next product task: obtain exact-head CI for PR #332, then review its Preview isolation gate against all Worker-native and proxy route families before any rollout. In parallel, resolve PR #321's consolidation blockers with Migration & Security owning the database/security gates; PR #333 must be reconciled before its stacked PR #334 can be considered.
- No merge, deployment, DNS/secrets/payment setting changes, force-push, branch deletion, Production/shared Supabase write or live payment action. Existing branches, PRs, worktrees, backups and audit files preserved.


---

## Product integration automation run — 2027-01-01 18:01 IST

### Fresh canonical GitHub comparison
- Repository: `recruitosapp-collab/RecruitOS`; canonical consolidation branch: `codex/recruitos-clean-consolidation-20261129`.
- Exact canonical branch HEAD from reverse comparison (branch as base, `development` as head): `8775714a6fe329138e4cd31401f861523c5d46a9`. The branch is **489 commits ahead and 66 commits behind** `development`, common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. This supersedes older 48-behind snapshots. Do not merge or rebase based on counts alone.
- PR #321 remains Open/Draft/unmerged. The current issue-shaped PR search did not expose a current mergeability field; the earlier 15:58 mergeability value is not carried forward as a current fact. Exact-head pull_request workflow lookup for `8775714a...` returned zero runs.
- PR #333 remains Open/Draft/unmerged at `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`; exact-head RecruitOS CI #1152 (run `53017722147`) and Quality checks #1751 (run `53017722171`) succeeded. Its base remains the older #321 head recorded in its PR description, so do not merge independently of consolidation.
- PR #334 remains Open/Draft/unmerged at `2c3b56838176a23a3ef2b5ca9370f5d22377a5c4`; exact-head RecruitOS CI #1167 (run `53113280801`) and Quality checks #1766 (run `53113280803`) succeeded. It remains stacked on #333/#321; no merge.
- PR #332 remains Open/Draft/unmerged at `011a706546e0609edb63181e5b65bf6d771a2bb6`; exact-head pull_request workflow lookup returned no runs. Preview isolation gate remains unproven and Preview remains read-only.

### Additional product integration evidence
- PR #324, `fix: sync requirement lifecycle from interview outcomes`, is an existing Draft integration PR stacked on Candidate Intake PR #282. Its current PR description identifies exact head `956a3f7c933bfa6d916c27d406bc1b6716c8f914`.
- Exact-head workflows for #324 commit `956a3f7...`: RecruitOS CI #1079 (run `52671068842`) and Quality checks #1678 (run `52671068973`) both completed successfully. This is GitHub Actions evidence; no local test/build/lint was run here.
- The #324 diff decouples requirement lifecycle synchronization from the Candidates-module permission gate, while requiring Requirements-module permission for requirement updates; candidate/submission changes remain behind Candidates permission. It also uses the linked requirement ID to drive status transitions. The PR remains stacked on #282 and must not be independently merged before its parent/acceptance gates.
- Canonical-branch `worker-api/billingReadRoutes.js` was re-fetched (blob `ac20ec34a41d30f0d6a381c554de7fd66c6c4136`). Source still has owner-only subscription and AI-ledger mutation paths requiring atomic persistence. The fetched version's `monthlyAiUsageFromLedger` reducer uses a plain `{}` accumulator, whereas PR #333's separately tested task-counter fix uses `Object.create(null)`. Do not assume the fix is in the canonical branch until the stacked PR dependency is reconciled; preserve #333 rather than cherry-picking or merging blindly.

### Configuration and connected infrastructure
- Canonical-branch `wrangler.jsonc` blob `80e0797020696a4ee3003b1cabc2602b2c6c0f07`: Worker `recruitos`, entry `worker.js`, compatibility date `2026-11-19`, `nodejs_compat`; platform-admin, billing-read, backup-read and local-AI compatibility flags remain `false`. This is checked-in config, not live Cloudflare state.
- Supabase list and individual project reads: Production `smabksaqfsnycavanyyv` = `INACTIVE`; Development `pwgmfghqmujgvofjmyqf` = `ACTIVE_HEALTHY`; both PostgreSQL `17.12.0.002`, region `ap-south-1`. No database writes, migrations or schema/security validation were performed; Migration & Security owns those checks.
- Connected RecruitOS Cloudflare identity/API read was attempted again; it failed with non-interactive “User input required”. Live Worker deployments, bindings, secrets and account settings remain unverified. No Cloudflare setting or deployment was changed.

### Execution, decision and next actions
- No application code was changed in this run. No local checkout/dependency environment was available, so no local tests/build/lint were run. Workflow results above are tied only to their stated exact commits.
- Next product integration candidate is PR #324's requirement/interview lifecycle synchronization, subject to #282 parent acceptance and review. First resolve the 66-commit canonical-branch divergence with Migration & Security's independent gates; do not duplicate PostgreSQL replay/backup/RLS/grants/SECURITY DEFINER validation.
- Keep #321, #332, #333, #334, #282 and #324 Draft/unmerged pending their dependencies and acceptance evidence. Keep Preview read-only; keep Render until Cloudflare cutover gates pass.
- No merges, rebase, force-push, branch deletion, deployment, Production/shared Supabase writes/migrations, payment actions, DNS/secrets/payment-setting changes or Render changes. Preserve all branches, PRs, worktrees, backups and audit files.


---

## Product integration automation run — 2027-01-01 19:02 IST

### Canonical GitHub state (fresh connected-account reads)
- Repository default branch: `main`; consolidation PR #321 targets `development`.
- PR #321 remains Open/Draft/unmerged at exact head `df2559dc29601e1a0b7436bcdd9d419cac6194ea` (490 commits, 203 changed files). Exact-head `pull_request` workflow lookup returned zero runs. Current mergeability was not supplied by the metadata response; do not infer it.
- Fresh comparison `df2559dc...` (candidate) against `development`: candidate is 490 commits ahead and 66 behind; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; comparison status `diverged`. No merge/rebase attempted.
- PR #332 Preview isolation remains Open/Draft/unmerged, mergeable=true, head `011a706546e0609edb63181e5b65bf6d771a2bb6`; exact-head workflow lookup returned zero runs. Its stated fail-closed isolation gate is not evidence that actual database isolation has been proven.
- PR #333 AI task counters remains Open/Draft/unmerged, mergeable=false, head `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`; exact-head RecruitOS CI #1152 (run `53017722147`) and Quality checks #1751 (run `53017722171`) passed.
- PR #334 read-only subscription GET remains Open/Draft/unmerged, mergeable=true, head `e3bfa457dedd1c848e8605b460dd88eb213961a2`; exact-head RecruitOS CI #1168 (run `53132010914`) and Quality checks #1767 (run `53132010964`) passed. It remains stacked on #333/#321; do not merge independently.
- The latest fetched handoff blob before this append was `1a8efc818ea58b2f830a7e24f4a75942f22f9b2a`. Prior run's 18:01 IST snapshot is superseded by the exact refs and run results above.

### Relevant source/configuration inspection
- Fetched canonical `wrangler.jsonc` at PR #321 head; blob `80e0797020696a4ee3003b1cabc2602b2c6c0f07`. Worker `recruitos`, entry `worker.js`, compatibility date `2026-11-19`, `nodejs_compat`; checked-in flags for platform-admin, billing-read, backup-read and local-AI compatibility routes are all `false`. This is repository configuration only, not proof of live Cloudflare state.
- Fetched canonical `worker-api/billingReadRoutes.js`; blob `ac20ec34a41d30f0d6a381c554de7fd66c6c4136`. Its `monthlyAiUsageFromLedger` aggregation still reduces into a plain `{}` object. PR #333 contains the separate null-prototype task-counter fix and regression tests; its passing CI is on its exact PR head, but it is not yet in the canonical branch. Preserve the stacked dependency and do not cherry-pick/merge blindly.
- PR #321 changed-file inventory includes application, Worker, tests, SQL migrations, CI/deployment workflows and documentation (203 paths). Database/security migration validation remains with the separate Migration & Security workstream.

### Live connected infrastructure
- Supabase project reads: Production `smabksaqfsnycavanyyv` is `INACTIVE`; Development `pwgmfghqmujgvofjmyqf` is `ACTIVE_HEALTHY`. Both PostgreSQL `17.12.0.002`, region `ap-south-1`. No database writes, migrations or schema/security validation were performed.
- RecruitOS Cloudflare connector identity/read was attempted; the connector returned non-interactive `User input required`. Live Worker deployments, bindings and secrets remain unverified. No Cloudflare setting or deployment was changed.
- Preview remains read-only pending independent database and tenant isolation proof. Render remains preserved.

### Execution and next product actions
- No application code changed; no trusted local checkout/dependency environment was available, so no local tests/build/lint were run. CI claims above are limited to the exact PR heads and workflow run IDs stated.
- Next safe product task remains exact-head CI and full route-family review for PR #332, followed by coordination on the 66-commit divergence and #333/#334 stacked-base reconciliation. Do not duplicate Migration & Security's PostgreSQL replay, backup/restore, RLS/grants or SECURITY DEFINER work.
- No merge, rebase, deployment, DNS/secrets/payment-setting change, force-push, branch deletion, Production/shared Supabase write, live payment action or Render change. Preserve all branches, PRs, worktrees, backups and audit files.


---

## Automation run — 2027-01-01 20:56 IST (connected integration verification)

Repository: `recruitosapp-collab/RecruitOS`.

### Canonical consolidation / PR state (fresh GitHub connector reads)
- PR #321: Open / Draft / unmerged; base `development`; mergeable=false.
- Exact PR #321 head: `a16e0e51ff54f02275e02d47f9e4a9f83c435eef`.
- PR #321 reports 491 commits and 203 changed files. Do not infer merge readiness from commit count; GitHub reports non-mergeable.
- PR #333: Open / Draft / unmerged; head `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`; base is canonical consolidation branch at older base SHA `d22d0d8a9da3418b63d4e12d214601acc151c8b7`; mergeable=false.
- PR #334: Open / Draft / unmerged; head `e3bfa457dedd1c848e8605b460dd88eb213961a2`; base is PR #333 head `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`; mergeable=true. Keep dependency order; no merge performed.
- Exact PR #321 head Actions lookup for `pull_request` returned zero workflow runs in this run. Do not claim current-head CI success.

### Code evidence
- Fetched `wrangler.jsonc` at the canonical branch: Worker entry `worker.js`, compatibility date `2026-11-19`, `nodejs_compat`; platform-admin, billing-read, backup-read and local-AI compatibility route flags are all `false`.
- Fetched `worker-api/billingReadRoutes.js` at the canonical branch. `monthlyAiUsageFromLedger` still aggregates into a normal `{}` object; this is the specific task-name-key edge case addressed by PR #333. The canonical branch has not yet incorporated that fix.
- Billing route code continues to distinguish read-only GET from owner-only POST mutations, and rejects paid activation without verified Cashfree checkout. This is source inspection, not runtime execution.

### Supabase / Cloudflare live configuration
- Supabase project listing and individual project reads: Production `smabksaqfsnycavanyyv` is `INACTIVE`; Development `pwgmfghqmujgvofjmyqf` is `ACTIVE_HEALTHY`; both report PostgreSQL 17.12 in `ap-south-1`.
- Cloudflare RecruitOS account `whoami` and read-only API/search attempts returned `User input required` because this scheduled run is non-interactive. Actual deployed Worker settings, bindings and secrets could not be inspected. Checked-in Wrangler config above is not proof of deployed configuration.
- No Supabase SQL, writes, migrations, Cloudflare changes or deployments were performed. Preview remains read-only; Render is preserved.

### Tests / preview evidence
- Exact-head workflow lookups were requested for PR #321, #333 and #334. PR #321 returned zero runs. (PR #333/#334 returned workflow-run records only if explicitly listed by the connector; no test execution is claimed from this handoff entry.)
- No local build, lint or test command was run in this scheduled environment.
- No Preview URL smoke test or deployment evidence was obtained.

### Blockers / next safe work
- Consolidation PR #321 remains non-mergeable and Draft.
- PR #333 is based on an older consolidation SHA and is non-mergeable; PR #334 is stacked on PR #333. Reconcile the stack only after reviewing exact file-level conflicts and current branch heads; do not retarget or merge blindly.
- Cloudflare live verification is blocked by interactive authorization in the scheduled environment.
- Migration & Security owns PostgreSQL replay/rollback, backup/restore, RLS/grants and SECURITY DEFINER validation; this workstream did not duplicate those tasks.
- No application code was changed in this run. Only this handoff document is intended to change.
- Safety: no merge, force-push, branch deletion, deployment, DNS/secrets/payment setting changes, live payment action or Production/shared Supabase write.


### CI result clarification — 2027-01-01 20:56 IST
The exact-head Actions lookups for the stacked PRs returned these completed successful runs:
- PR #333 head `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`: RecruitOS CI run `53017722147` (success); Quality checks run `53017722171` (success).
- PR #334 head `e3bfa457dedd1c848e8605b460dd88eb213961a2`: RecruitOS CI run `53132010914` (success); Quality checks run `53132010964` (success).
These results apply only to the exact PR heads listed, not to PR #321 or any subsequent documentation commit. No current-head CI success is asserted for #321.


---

## Product integration automation run 11 — 2027-01-01 22:03 IST

### Fresh canonical GitHub state
- Repository: `recruitosapp-collab/RecruitOS`; canonical consolidation branch: `codex/recruitos-clean-consolidation-20261129`.
- PR #321 is Open / Draft / unmerged / **mergeable=false**. Exact head: `0ea8397f472d3dda7900a546908529aa8f7316e9`; 493 commits; 203 changed files. The exact latest commit is documentation-only (`docs: clarify exact-head CI evidence`); its diff adds the 20:56 CI clarification to this handoff.
- Fresh compare `development...codex/recruitos-clean-consolidation-20261129`: status `diverged`, 493 ahead / 66 behind; development head at comparison: `30b8fd8639ec2d5ef5296b82435f3f163700ce5c`; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. No merge or rebase attempted.
- Exact-head `pull_request` workflow lookup for PR #321 head `0ea8397...` returned zero runs. No CI success is claimed for this head.

### Stacked product PRs and exact-head CI
- PR #332 Preview isolation: Open / Draft / unmerged / mergeable=true, head `011a706546e0609edb63181e5b65bf6d771a2bb6`; exact-head workflow lookup returned zero runs. Its fail-closed code gate is not proof of actual Preview DB/tenant isolation.
- PR #333 AI task counters: Open / Draft / unmerged / mergeable=false, head `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`, base branch is the canonical consolidation branch. Exact-head RecruitOS CI #1152 (run `53017722147`) and Quality checks #1751 (run `53017722171`) both completed successfully.
- PR #334 read-only subscription GET: Open / Draft / unmerged / mergeable=true, head `e3bfa457dedd1c848e8605b460dd88eb213961a2`, stacked on PR #333. Exact-head RecruitOS CI #1168 (run `53132010914`) and Quality checks #1767 (run `53132010964`) both completed successfully. Do not merge out of dependency order.
- PR #282 Candidate Intake: Open / Draft / unmerged / mergeable=false, head `92e718340e5b4075ac7ce3d55d554f689cd0189c`. Exact-head RecruitOS CI #1001 (run `48341019815`) and Quality checks #1600 (run `48341019691`) both completed successfully. These CI results do not override unresolved mergeability or Preview/privacy acceptance gates.
- PR #324 requirement/interview lifecycle integration: Open / Draft / unmerged / mergeable=true, actual current head `fc1b9c9841a0508b1c2b776a5ef7cc339bf80bda`, based on PR #282 head `92e718340e5b4075ac7ce3d55d554f689cd0189c`. Exact-head RecruitOS CI #1084 (run `52678835025`) and Quality checks #1683 (run `52678835028`) both completed successfully. The PR description's older source/test SHA `956a3f7...` is stale; use the current head `fc1b9c...` for status. It remains stacked on #282 and must not be merged independently.

### Relevant code/config evidence
- Re-fetched canonical `worker-api/billingReadRoutes.js`; blob SHA `ac20ec34a41d30f0d6a381c554de7fd66c6c4136`. `monthlyAiUsageFromLedger` still reduces task usage into a plain `{}` object. PR #333 contains the separately tested `Object.create(null)` correction for special persisted task names such as `__proto__` and `constructor`. The correction is not yet in the canonical branch; preserve the existing stacked PR rather than cherry-picking or merging blindly.
- Re-fetched canonical `wrangler.jsonc`; blob SHA `80e0797020696a4ee3003b1cabc2602b2c6c0f07`. Worker `recruitos`, entry `worker.js`, compatibility date `2026-11-19`, `nodejs_compat`; checked-in flags for platform-admin, billing-read, backup-read and local-AI compatibility routes remain `false`. This is repository configuration, not proof of deployed Cloudflare state.
- Latest canonical PR #321 commit inspected: `0ea8397...`; diff only updates this handoff's CI clarification, no application code changes in that commit.

### Live infrastructure checks
- Supabase project reads: Production `smabksaqfsnycavanyyv` = `INACTIVE`; Development `pwgmfghqmujgvofjmyqf` = `ACTIVE_HEALTHY`; both PostgreSQL `17.12.0.002`, region `ap-south-1`. No SQL, schema reads, writes or migrations performed; Migration & Security owns DB/security validation.
- RecruitOS Cloudflare `whoami` was attempted with the connected RecruitOS account, but the tool returned non-interactive `User input required`. Live Worker settings, deployments, bindings and secrets therefore remain unverified. No Cloudflare changes or deployment.
- Preview remains read-only until genuine database and tenant isolation are proven. Render preserved.

### Execution and next steps
- No local checkout/dependency runtime was available; no local tests, build or lint were run. CI results above apply only to the exact commit SHAs and run IDs stated.
- No application code was changed in this run. Existing product PR #324 has exact-head CI success, but remains dependent on #282. The next safe product integration work is to resolve the parent/stack dependency and complete Preview isolation acceptance; do not duplicate Migration & Security's PostgreSQL replay, backup/restore, RLS/grants or SECURITY DEFINER checks.
- No merge, rebase, force-push, branch deletion, deployment, DNS/secrets/payment-setting change, live payment action, Production/shared Supabase write or migration. Preserve all existing branches, PRs, worktrees, backups and audit files.



---

## Product integration automation run 11 — 2027-01-01 22:55 IST

### Fresh canonical GitHub state
- Repository: `recruitosapp-collab/RecruitOS`; candidate branch: `codex/recruitos-clean-consolidation-20261129`.
- PR #321 is Open / Draft / unmerged / mergeable=false. Exact current PR head fetched from GitHub: `967cc166a76339e25044582acbef9bfb83d185da`; 494 commits; 203 changed files. Fetching that commit confirms its diff is documentation-only (this handoff's prior 22:03 verification entry).
- Fresh compare `development...codex/recruitos-clean-consolidation-20261129`: status `diverged`, 494 ahead / 66 behind; development head `30b8fd8639ec2d5ef5296b82435f3f163700ce5c`; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. No merge or rebase attempted.
- Exact-head `pull_request` workflow lookup for PR #321 head `967cc166...` returned zero runs. No CI success is claimed for the canonical head.

### Product PR state and exact-head CI lookups
- PR #332 Preview isolation: Open / Draft / unmerged / mergeable=true; head `011a706546e0609edb63181e5b65bf6d771a2bb6`; exact-head workflow lookup returned zero runs. The code-level fail-closed gate is not proof of actual Preview database/tenant isolation.
- PR #333 AI task counters: Open / Draft / unmerged / mergeable=false; head `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`; base is the canonical consolidation branch. Exact-head RecruitOS CI run `53017722147` and Quality checks run `53017722171` both returned completed/success.
- PR #334 read-only subscription GET: Open / Draft / unmerged / mergeable=true; head `e3bfa457dedd1c848e8605b460dd88eb213961a2`; stacked on PR #333. Exact-head RecruitOS CI run `53132010914` and Quality checks run `53132010964` both returned completed/success. Preserve stack order; no merge.
- PR #282 Candidate Intake: Open / Draft / unmerged / mergeable=false; head `92e718340e5b4075ac7ce3d55d554f689cd0189c`. Its body records historical CI, but this run did not independently query exact-head workflow runs; no new test claim.
- PR #324 requirement/interview lifecycle sync: Open / Draft / unmerged / mergeable=true; head `fc1b9c9841a0508b1c2b776a5ef7cc339bf80bda`, based on #282 head `92e718340e5b4075ac7ce3d55d554f689cd0189c`. Existing PR description records prior workflow results; this run did not independently re-query its exact-head workflows. Keep stacked; do not merge independently.

### Relevant code and configuration evidence
- Re-fetched canonical `worker-api/billingReadRoutes.js`; blob SHA `ac20ec34a41d30f0d6a381c554de7fd66c6c4136`. `monthlyAiUsageFromLedger` still aggregates into a normal `{}` object. PR #333 contains the `Object.create(null)` correction and special-key regression coverage for persisted task names such as `__proto__` and `constructor`. The fix remains outside the canonical branch. Do not duplicate/cherry-pick blindly while its existing stacked PR and stale base remain unresolved.
- Re-fetched canonical `wrangler.jsonc`; blob SHA `80e0797020696a4ee3003b1cabc2602b2c6c0f07`. Worker `recruitos`, entry `worker.js`, compatibility date `2026-11-19`, `nodejs_compat`; checked-in platform-admin, billing-read, backup-read and local-AI route flags remain `false`. This is checked-in config only, not proof of deployed Worker settings.
- The latest #321 commit `967cc166...` changes only `docs/RECRUITOS_CONTINUOUS_HANDOFF.md`; no application source changes were made in this run.

### Live infrastructure checks
- Supabase project list freshly queried: Production `smabksaqfsnycavanyyv` = `INACTIVE`; Development `pwgmfghqmujgvofjmyqf` = `ACTIVE_HEALTHY`; both PostgreSQL `17.12.0.002`, region `ap-south-1`. No SQL, migrations or writes performed. Migration & Security owns DB/security validation.
- RecruitOS Cloudflare `whoami` was retried and returned `User input required` in this non-interactive run. Live Worker settings, deployments, bindings and secrets remain unverified. No Cloudflare changes or deployment.
- Preview remains read-only until genuine DB and tenant isolation are proven. Render preserved.

### Execution and next safe work
- No local repository checkout/dependency runtime was available; no local tests, build or lint were run. Exact CI results above are attributed only to the exact PR heads and workflow run IDs listed.
- No application code was changed. The next code task should not duplicate PR #333's already-existing special-key fix or PR #334's already-existing read-only subscription fix. First resolve the 66-commit consolidation divergence and stale PR #333/#334 stack with exact file-level dependency review; then obtain exact-head CI for #332 and prove Preview isolation before any write-capable Preview E2E.
- Migration & Security retains PostgreSQL replay/rollback, backup/restore, RLS/grants and SECURITY DEFINER validation. No merge, rebase, force-push, branch deletion, deployment, DNS/secrets/payment-setting change, live payment action, Production/shared Supabase write or migration. Preserve all branches, PRs, worktrees, backups and audit files.


---

## Product integration automation run 11 — 2027-01-01 23:57 IST

### Fresh canonical GitHub state
- Repository: `recruitosapp-collab/RecruitOS`; canonical consolidation branch `codex/recruitos-clean-consolidation-20261129`.
- PR #321 fetched live: Open / Draft / unmerged / mergeable=false; base `development`; current HEAD `9b82fb2f939f541898a8f6d95810497f4c6feb6e`; 495 commits and 203 changed files. The latest commit is a handoff-only documentation update; no application changes were introduced in this run.
- Fresh comparison `development...codex/recruitos-clean-consolidation-20261129`: diverged, 495 ahead / 66 behind; development head `30b8fd8639ec2d5ef5296b82435f3f163700ce5c`; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. PR #321 exact-head pull_request workflow lookup and combined status returned zero entries. Keep Draft; no merge/rebase.
- PR #332 Preview isolation: Open / Draft / unmerged / mergeable=true; HEAD `011a706546e0609edb63181e5b65bf6d771a2bb6`; 12 commits / 3 changed files. Exact-head pull_request workflow lookup and combined status returned zero entries.
- PR #333 AI task counters: Open / Draft / unmerged / mergeable=false; HEAD `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`; base branch canonical consolidation at older SHA `d22d0d8a9da3418b63d4e12d214601acc151c8b7`. Exact-head RecruitOS CI run `53017722147` and Quality checks run `53017722171` completed successfully.
- PR #334 read-only subscription GET: Open / Draft / unmerged / mergeable=true; HEAD `e3bfa457dedd1c848e8605b460dd88eb213961a2`; stacked on #333 at base SHA `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`. Exact-head RecruitOS CI run `53132010914` and Quality checks run `53132010964` completed successfully. Preserve dependency order; do not merge independently.

### Relevant code/config review
- Fetched PR #332 `worker.js` at its exact head (blob `5012a7c1b09d014bd11e42feefb4e07217b0a915`) and reviewed its full 214-line source. Preview isolation gate checks the Preview hostname and explicit `RECRUITOS_PREVIEW_DB_ISOLATION_CONFIRMED === 'true'` before native auth, documents, workspace, team, settings routes and configured Preview API proxy. The PR adds regression tests for blocked proxy/native auth, all listed native data-route groups and confirmed proxy behavior.
- PR #332 remains code-level fail-closed protection only; actual Preview DB and tenant isolation are not proven. Do not set the confirmation variable or enable write-capable Preview APIs.
- Fetched canonical `wrangler.jsonc` from the consolidation branch (blob `80e0797020696a4ee3003b1cabc2602b2c6c0f07`): Worker `recruitos`, entry `worker.js`, compatibility date `2026-11-19`, `nodejs_compat`; checked-in platform-admin, billing-read, backup-read and local-AI compatibility route flags remain `false`. This is repository config only, not live Cloudflare state.
- The PR #321 compare shows deployment workflow changes: production deploy is now manual from `main` with an explicit confirmation input and rollback-origin validation; Preview deploy workflow is added. These workflows require dedicated security/release-boundary review; no workflow was dispatched and no deployment was performed.
- Existing #333 null-prototype AI task aggregation and #334 side-effect-free subscription GET are already implemented on their PR branches. Do not duplicate or cherry-pick blindly.

### Live infrastructure
- Supabase projects individually fetched read-only: Production `smabksaqfsnycavanyyv` = `INACTIVE`; Development `pwgmfghqmujgvofjmyqf` = `ACTIVE_HEALTHY`; both PostgreSQL `17.12.0.002`, region `ap-south-1`. No SQL, schema/security validation, writes or migrations; Migration & Security remains owner of those tasks.
- RecruitOS Cloudflare account identity lookup returned `User input required` in this non-interactive run. Live deployed Worker settings, bindings and secrets remain unverified. No Cloudflare mutation or deployment.
- Preview remains read-only; Render preserved.

### Execution, preview and blockers
- No local checkout/dependency runtime was available through the connected GitHub environment; no local tests, build or lint were run. CI evidence is limited to the exact #333/#334 heads and run IDs above. #321/#332 have zero exact-head workflow runs/status entries. No Preview URL smoke test/deployment evidence was obtained.
- No application source change was made. Next safe actions: coordinate the 66-commit divergence with Migration & Security; reconcile #333/#334 stacked bases only after file-level conflict review; obtain exact-head CI for #332; independently prove Preview DB/tenant isolation before enabling any Preview route; review #321 deployment workflow changes before any release.
- No merge, rebase, deployment, DNS/secrets/payment-setting change, force-push, branch deletion, Production/shared Supabase write/migration or live payment action. Preserve branches, PRs, worktrees, backups and audit files.


---

## Product integration automation run 11 — 2027-01-02 01:01 IST

### Fresh GitHub state
- Repository: `recruitosapp-collab/RecruitOS`; canonical consolidation branch `codex/recruitos-clean-consolidation-20261129`.
- PR #321 fetched live: Open / Draft / unmerged / mergeable=false; exact current PR head `b6cbce8659db7cbd5635f38c6f831185d1c825f7`; 496 commits and 203 changed files. The prior handoff entry at 23:57 recorded `9b82fb2f939f541898a8f6d95810497f4c6feb6e`; PR metadata now advances one commit beyond that entry.
- Fresh compare `development...codex/recruitos-clean-consolidation-20261129`: diverged, 496 ahead / 66 behind; development head `30b8fd8639ec2d5ef5296b82435f3f163700ce5c`; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. No merge/rebase attempted.
- Exact-head `pull_request` workflow lookup for PR #321 head `b6cbce8659db7cbd5635f38c6f831185d1c825f7`: zero runs. No current-head CI success is claimed.

### Existing product PRs and exact-head CI
- PR #332 Preview isolation: Open / Draft / unmerged / mergeable=true; head `011a706546e0609edb63181e5b65bf6d771a2bb6`; 12 commits / 3 changed files. Exact-head `pull_request` workflow lookup: zero runs. Its explicit fail-closed gate is code-level protection only; it does not prove deployed Preview database/tenant isolation.
- PR #333 AI task counters: Open / Draft / unmerged / mergeable=false; head `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`; exact-head RecruitOS CI run `53017722147` and Quality checks run `53017722171` completed successfully.
- PR #334 read-only subscription GET: Open / Draft / unmerged / mergeable=true; head `e3bfa457dedd1c848e8605b460dd88eb213961a2`; stacked on #333. Exact-head RecruitOS CI run `53132010914` and Quality checks run `53132010964` completed successfully. Keep stack order; do not merge independently.
- Exact-head workflow lookups were repeated on this run for #321/#332/#333/#334. The successful #333/#334 runs apply only to their exact listed heads; no local tests/build/lint were run.

### Code and checked-in configuration evidence
- Re-fetched canonical `wrangler.jsonc`: blob `80e0797020696a4ee3003b1cabc2602b2c6c0f07`; Worker `recruitos`, entry `worker.js`, compatibility date `2026-11-19`, `nodejs_compat`. Platform-admin, billing-read, backup-read and local-AI compatibility route flags remain `false`. This is repository configuration, not proof of deployed Cloudflare configuration.
- Re-fetched canonical `worker-api/billingReadRoutes.js`: blob `ac20ec34a41d30f0d6a381c554de7fd66c6c4136`. `monthlyAiUsageFromLedger` still reduces task counters into a normal `{}` object. PR #333 contains the null-prototype fix and special-key regression coverage; it is not yet integrated into canonical code.
- PR #334 contains the side-effect-free subscription GET correction, but remains stacked on #333. Do not duplicate either fix or cherry-pick/retarget the stacked branches without exact dependency and conflict review.
- Compare #321 vs `development` shows sensitive release workflow changes: production deploy workflow modified and a Preview deploy workflow added. They remain subject to release-boundary review; no workflow was dispatched and no deployment was performed.

### Live infrastructure checks
- Supabase project listing freshly returned Production `smabksaqfsnycavanyyv` = `INACTIVE`, Development `pwgmfghqmujgvofjmyqf` = `ACTIVE_HEALTHY`; both PostgreSQL `17.12.0.002`, region `ap-south-1`. No SQL, schema/security validation, writes or migrations. Migration & Security remains owner of PostgreSQL replay/rollback, backup/restore, RLS/grants and SECURITY DEFINER validation.
- RecruitOS Cloudflare identity and OpenAPI search attempts returned non-interactive `User input required`. Live Worker scripts/settings, bindings, secrets and deployed Preview configuration could not be inspected. No Cloudflare mutation or deployment.
- Preview remains read-only until genuine database and tenant isolation are independently proven. Render preserved.

### Execution, preview and blockers
- No local repository/dependency runtime was available; no local tests, build or lint were run. No Preview URL smoke test or deployment evidence was obtained.
- No application source change was made. A safe app-code change is blocked by the unresolved 66-commit divergence and existing stacked PRs: #333/#334 already implement the identified AI counter and subscription GET fixes; #332's exact-head CI is absent and live isolation cannot be confirmed.
- Next safe actions: coordinate the #321 divergence with Migration & Security; review the exact file-level ancestry/conflicts before any stack retargeting; obtain exact-head CI for #332; independently prove Preview isolation; separately review production/Preview deployment workflow boundaries.
- Safety: no merge, rebase, force-push, branch deletion, deployment, DNS/secrets/payment-setting change, live payment action, Production/shared Supabase write or migration. Preserve branches, PRs, worktrees, backups and audit files.


---

## Product integration automation run 11 — 2027-01-02 02:04 IST

### Fresh connected GitHub and dependency state
- Re-fetched this handoff from `codex/recruitos-clean-consolidation-20261129`; pre-update blob SHA: `dbbcc4269bf605e52962b9787b41e2f0b90aeb04`.
- PR #321 is Open / Draft / unmerged / mergeable=false. Fresh pre-update comparison `development...codex/recruitos-clean-consolidation-20261129` was `diverged`, **497 ahead / 66 behind**, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; development head `30b8fd8639ec2d5ef5296b82435f3f163700ce5c`. Preserve the divergence; no merge/rebase.
- PR #332 Preview isolation remains Open / Draft / unmerged / mergeable=true; head recorded in its PR description as `011a706546e0609edb63181e5b65bf6d771a2bb6`; exact-head pull_request workflow lookup returned zero runs.
- PR #333 AI task counters remains Open / Draft / unmerged / mergeable=false; head `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`. Exact-head RecruitOS CI #1152 (run `53017722147`) and Quality checks #1751 (run `53017722171`) completed successfully.
- PR #334 read-only subscription GET remains Open / Draft / unmerged / mergeable=true; head `e3bfa457dedd1c848e8605b460dd88eb213961a2`; stacked on #333. Exact-head RecruitOS CI #1168 (run `53132010914`) and Quality checks #1767 (run `53132010964`) completed successfully. Preserve #321 → #333 → #334 dependency order.

### New Cloudflare Preview evidence (not an isolation proof)
- Freshly fetched PR #334 discussion includes the Cloudflare Workers bot's deployment record for commit `e3bfa457dedd1c848e8605b460dd88eb213961a2`: status **Deployed**, Preview URL `https://35bc4980-recruitos.recruitos-app.workers.dev`, deployment ID `35bc4980-1c91-4d06-8fdc-562211a51ceb`, updated `2027-01-01T11:28:54Z`.
- This is a GitHub bot deployment record for the PR preview only. No HTTP smoke test was performed in this run; it does not establish Preview DB or tenant isolation and does not authorize Preview writes.
- PR #332's exact-head CI lookup remains empty. Keep the fail-closed isolation gate and Preview read-only.

### Relevant canonical code/config and live project status
- Canonical `worker-api/billingReadRoutes.js` re-fetched; blob `ac20ec34a41d30f0d6a381c554de7fd66c6c4136`. `monthlyAiUsageFromLedger` still aggregates into plain `{}`; PR #333 already contains the null-prototype correction and special-key regression tests. Do not duplicate or cherry-pick it while #333 is blocked on its base.
- Canonical `wrangler.jsonc` re-fetched; blob `80e0797020696a4ee3003b1cabc2602b2c6c0f07`. Worker `recruitos`, entry `worker.js`, compatibility date `2026-11-19`, `nodejs_compat`; checked-in platform-admin, billing-read, backup-read and local-AI route flags remain `false`. This is repository configuration, not live deployment configuration.
- Fresh Supabase project listing: Production `smabksaqfsnycavanyyv` = `INACTIVE`; Development `pwgmfghqmujgvofjmyqf` = `ACTIVE_HEALTHY`; both PostgreSQL `17.12.0.002`, region `ap-south-1`. Metadata listing only; no SQL, schema/security validation, writes or migrations. Migration & Security retains DB/security ownership.
- RecruitOS Cloudflare identity and account API reads both returned non-interactive `User input required`. Live Worker settings, scripts, bindings and secrets remain unverified; no Cloudflare mutation or deployment.

### Execution and safety
- No local checkout/dependency runtime was available; no local tests, build or lint were run. CI evidence is limited to exact PR #333/#334 heads and run IDs above.
- No application source change was made: the identified billing fixes already exist in their review branches, and consolidation/dependency gates remain unresolved. Next safe actions: resolve #321 divergence with Migration & Security coordination; then reconcile #333/#334 bases in order; obtain exact-head CI for #332; prove Preview database/tenant isolation independently; inspect the #334 preview only as non-isolation deployment evidence.
- No merge, rebase, force-push, branch deletion, deployment, DNS/secrets/payment-setting change, live payment action, Production/shared Supabase write or migration. Render and all branches, PRs, worktrees, backups and audit files preserved.


---

## Product integration automation run 11 — 2027-01-02 02:59 IST

### Fresh connected GitHub verification
- Re-fetched this handoff; pre-update blob SHA: `27f3f1faf2eda4fef08595e980ed9116194ce59d`.
- PR #321: Open / Draft / unmerged / mergeable=false; head SHA `93a1b90fe21f7de7851695236aa9d7ae329e0a08`; base `development`; 499 commits / 203 changed files.
- Fresh compare `development...codex/recruitos-clean-consolidation-20261129`: diverged, **499 ahead / 66 behind**, development head `30b8fd8639ec2d5ef5296b82435f3f163700ce5c`, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. No merge/rebase. Sensitive production and Preview deployment workflow changes remain release-review gates.
- Exact-head pull_request workflow lookup for #321 SHA `93a1b90...`: zero runs.

### Product PR state and exact-head CI
- PR #332 Preview isolation: Open / Draft / unmerged / mergeable=true; head `011a706546e0609edb63181e5b65bf6d771a2bb6`; 12 commits / 3 changed files. Exact-head pull_request workflow lookup: zero runs. Changed paths: `worker.js`, `worker.test.js`, and this handoff. Code-level fail-closed protection does not prove actual DB or tenant isolation.
- PR #333 AI task counters: Open / Draft / unmerged / mergeable=false; head `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`. Exact-head RecruitOS CI run `53017722147` and Quality checks run `53017722171` both completed successfully.
- PR #334 read-only subscription GET: Open / Draft / unmerged / mergeable=true; head `e3bfa457dedd1c848e8605b460dd88eb213961a2`; stacked on #333. Exact-head RecruitOS CI run `53132010914` and Quality checks run `53132010964` both completed successfully. Preserve dependency order; no independent merge.
- No workflow was dispatched and no Actions rerun was requested. No local build/test/lint was run.

### Relevant checked-in code and configuration
- Re-fetched canonical `worker.js`; blob SHA `c4ccca742098bc42e97cf6610b67432475d2c832`. It imports Worker-native auth, tenant store, private document, workspace, team, settings, billing/AI, backup, migration and public API modules. Source-level evidence only; no live Worker configuration is inferred.
- Re-fetched canonical `worker-api/billingReadRoutes.js`; blob SHA `ac20ec34a41d30f0d6a381c554de7fd66c6c4136`. The known plain-object AI usage aggregation remains on canonical code; PR #333 already carries the null-prototype fix and special-key tests. Avoid duplication or cherry-pick before resolving its base dependency.
- Re-fetched canonical `wrangler.jsonc`; blob SHA `80e0797020696a4ee3003b1cabc2602b2c6c0f07`. Worker `recruitos`, entry `worker.js`, compatibility date `2026-11-19`, `nodejs_compat`; checked-in platform-admin, billing-read, backup-read and local-AI compatibility route flags remain `false`. Repository configuration is not live Cloudflare configuration.

### Live infrastructure checks
- Supabase project listing and individual project reads succeeded (metadata only):
  - Production `smabksaqfsnycavanyyv` (RecruitOS): `INACTIVE`, PostgreSQL `17.12.0.002`, `ap-south-1`.
  - Development `pwgmfghqmujgvofjmyqf` (RecruitOS-Development): `ACTIVE_HEALTHY`, PostgreSQL `17.12.0.002`, `ap-south-1`.
- No SQL, table, migration, security-advisor or schema operation was run; Migration & Security retains DB/security ownership.
- RecruitOS Cloudflare identity and OpenAPI search were attempted again; both returned `User input required` in this non-interactive run. Actual deployed Worker scripts, bindings, variables and secrets remain unverified. No Cloudflare mutation, deployment or HTTP smoke test.
- Prior #334 Cloudflare bot comment records a deployed PR Preview for commit `e3bfa457...` with URL `https://35bc4980-recruitos.recruitos-app.workers.dev` and deployment ID `35bc4980-1c91-4d06-8fdc-562211a51ceb` (bot updated 2027-01-01T11:28:54Z). This is deployment metadata only; no current-serving smoke test or DB/tenant-isolation proof. Keep Preview read-only.

### Execution and safety
- No trusted local checkout/dependency runtime was available through the connected GitHub environment; no local tests, build or lint were run. Only exact-head CI evidence for #333/#334 above is claimed.
- No application code change: the identified AI/billing corrections already exist in review PRs, #332 lacks exact-head CI and independent isolation evidence, and #321 remains diverged. Next safe action: coordinate the 66-commit divergence and dependency order with Migration & Security, then obtain exact-head CI for #332 and independently prove Preview isolation.
- No merge, rebase, force-push, branch deletion, deployment, DNS/secrets/payment-setting change, live payment action, Production/shared Supabase write or migration. Render and all branches, PRs, worktrees, backups and audit files remain preserved.


---

## Product integration automation run 11 — 2027-01-02 04:04 IST

### Fresh GitHub state and exact dependencies
- Repository metadata rechecked: `recruitosapp-collab/RecruitOS`; default branch `main`; connected RecruitOS GitHub account has admin/push permission.
- Re-fetched this handoff before update; blob SHA: `aa9882980bdcf1e3c5b61280cc81eca82a1b30c6`; file length: 788915 UTF-8 characters.
- PR #321 is Open / Draft / unmerged / mergeable=false; branch `codex/recruitos-clean-consolidation-20261129`, exact head before this documentation update `27a3f87e2052ab2c943d432cec69a6e35292d3b6`; base `development`, base SHA `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; 500 commits / 203 changed files.
- Fresh compare `development...codex/recruitos-clean-consolidation-20261129`: diverged, 500 ahead / 66 behind, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. No merge/rebase. Compare includes production deployment workflow modification and new Preview deployment workflow; these remain release-boundary review items.
- PR #332: Open / Draft / unmerged / mergeable=true; head `011a706546e0609edb63181e5b65bf6d771a2bb6`; 12 commits / 3 files. Exact-head pull_request workflow lookup returned zero runs.
- PR #333: Open / Draft / unmerged / mergeable=false; head `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`. Exact-head RecruitOS CI #1152 (run `53017722147`) and Quality checks #1751 (run `53017722171`) completed successfully.
- PR #334: Open / Draft / unmerged / mergeable=true; head `e3bfa457dedd1c848e8605b460dd88eb213961a2`; base is PR #333 head `12b037be...`. Exact-head RecruitOS CI #1168 (run `53132010914`) and Quality checks #1767 (run `53132010964`) completed successfully. Preserve #321 → #333 → #334 ancestry; no merge or retarget.
- PR #321 and #332 exact-head pull_request workflow lookups returned zero runs. No Actions rerun was requested.

### Code/config review
- Re-fetched `wrangler.jsonc` on candidate branch; blob `80e0797020696a4ee3003b1cabc2602b2c6c0f07`. Worker name `recruitos`, entry `worker.js`, compatibility date `2026-11-19`, `nodejs_compat`; checked-in platform-admin, billing-read, backup-read and local-AI compatibility flags are all `false`. The `previews` object is empty. This is checked-in configuration, not proof of live deployed Preview settings.
- Re-fetched `worker-api/billingReadRoutes.js`; blob `ac20ec34a41d30f0d6a381c554de7fd66c6c4136`. Canonical `monthlyAiUsageFromLedger` still aggregates task keys into a normal `{}` object. PR #333 already carries the `Object.create(null)` correction and special-key regression coverage. Do not duplicate the fix or cherry-pick while #333 is blocked on its base.
- Reviewed `.github/workflows/cloudflare-production-deploy.yml` on candidate branch; blob `6c36fe537721104cd0619d16fea614d5da40f9ee`. It is `workflow_dispatch` only, requires explicit `confirm_production_deploy=true`, and its job is additionally restricted to `refs/heads/main` and the `production` GitHub environment. It runs npm CI/test/lint/build, validates an explicit HTTPS rollback API origin/host, then invokes `wrangler deploy` and smoke probes. No workflow was dispatched. This gate is not a substitute for environment protection review or cutover evidence.
- The new `.github/workflows/recruitos-preview-deploy.yml` is present on the candidate branch (compare reports 48 added lines); fetching the corresponding path from `development` returned 404, consistent with it being newly introduced. No workflow was dispatched and no Preview deployment was initiated.

### Live infrastructure checks
- Fresh Supabase project listing and individual metadata reads:
  - Production `smabksaqfsnycavanyyv`: `INACTIVE`, PostgreSQL `17.12.0.002`, `ap-south-1`.
  - Development `pwgmfghqmujgvofjmyqf`: `ACTIVE_HEALTHY`, PostgreSQL `17.12.0.002`, `ap-south-1`.
- Metadata only. No SQL, schema, migration, RLS, grants, SECURITY DEFINER or data operations. Migration & Security retains those responsibilities.
- RecruitOS Cloudflare identity call returned non-interactive `User input required`; OpenAPI endpoint search also returned the same authorization requirement. Live Worker settings, bindings, secrets and Preview-specific resource mappings remain unverified. No Cloudflare API mutation or deployment.
- Previously observed PR #334 bot record still documents a deployed Preview for exact commit `e3bfa457...`: `https://35bc4980-recruitos.recruitos-app.workers.dev`, deployment ID `35bc4980-1c91-4d06-8fdc-562211a51ceb`. It is historical bot deployment metadata; no current HTTP probe was run and it is not database/tenant isolation proof.
- Current Cloudflare Workers documentation says Previews have their own variables, secrets and bindings, but resource isolation requires binding a separate resource; service bindings can still target a deployed Worker rather than another Preview. See https://developers.cloudflare.com/workers/previews/ and https://developers.cloudflare.com/workers/previews/get-started/. Therefore the existing deployment record and an empty checked-in `previews` block do not establish safe DB isolation. Keep Preview read-only.

### Execution, delivery and safety
- No trusted local checkout/dependency runtime was available. No local tests, build or lint were run. Only the exact-head CI results listed above are claimed.
- No application source change was made: the identified AI counter correction already exists in #333; subscription GET correction exists in #334; #332 lacks exact-head CI and live isolation proof; #321 remains diverged by 66 commits. Avoid speculative/duplicate implementation.
- This run's only repository change is this dated handoff entry. It records current PR/CI state, source/config blob SHAs, workflow boundary review, Supabase project status, Cloudflare authorization failure and Preview isolation limitations.
- No merge, rebase, force-push, branch deletion, deployment, DNS/secrets/payment-setting change, live payment action, Production/shared Supabase write or migration. Render and all branches, PRs, worktrees, backups and audit files preserved.


---

## Product integration automation run 11 — 2027-01-02 04:57 IST

### Fresh repository and PR verification
- Repository metadata: `recruitosapp-collab/RecruitOS`; default branch `main`; connected RecruitOS GitHub account reports admin/push permission.
- Latest handoff fetched at exact pre-update candidate head `ede739ccebeae6ffb5046d7932b472258b9e5c2d`; handoff blob SHA `80d12325372f1f356d41ebb779352ee73688d1ee`.
- PR #321 remains Open / Draft / unmerged / mergeable=false; head branch `codex/recruitos-clean-consolidation-20261129`; exact head `ede739ccebeae6ffb5046d7932b472258b9e5c2d`; base `development`; 501 commits / 203 changed files. Fresh compare `development...${ref}` reports diverged, 501 ahead / 66 behind, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. No merge/rebase.
- PR #332 remains Open / Draft / unmerged / mergeable=true; exact head `011a706546e0609edb63181e5b65bf6d771a2bb6`; 12 commits / 3 changed files. Exact-head pull_request workflow lookup and combined status both returned zero records. Keep its fail-closed Preview isolation gate; no CI pass is claimed.
- PR #333 remains Open / Draft / unmerged / mergeable=false; exact head `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`. Exact-head RecruitOS CI run `53017722147` (#1152) and Quality checks run `53017722171` (#1751) both completed successfully.
- PR #334 remains Open / Draft / unmerged / mergeable=true; exact head `e3bfa457dedd1c848e8605b460dd88eb213961a2`, stacked on #333. Exact-head RecruitOS CI run `53132010914` (#1168) and Quality checks run `53132010964` (#1767) both completed successfully. Preserve dependency order #321 -> #333 -> #334; no merge/retarget.
- Exact-head workflow lookups for #321 and #332 returned zero runs. No workflow was dispatched or rerun.

### Source and configuration evidence
- Re-fetched canonical `worker-api/billingReadRoutes.js` at `ede739ccebeae6ffb5046d7932b472258b9e5c2d`, blob `ac20ec34a41d30f0d6a381c554de7fd66c6c4136`. `monthlyAiUsageFromLedger` still aggregates `byTask` into a plain `{}`; PR #333 contains the `Object.create(null)` fix and regression tests for special task keys. Do not duplicate this existing fix or cherry-pick it while #333 is blocked on the consolidation base.
- Re-fetched canonical `wrangler.jsonc`, blob `80e0797020696a4ee3003b1cabc2602b2c6c0f07`: Worker `recruitos`, entry `worker.js`, compatibility date `2026-11-19`, `nodejs_compat`; platform-admin, billing-read, backup-read and local-AI compatibility flags remain `false`; `previews` is empty. This is checked-in config only, not live deployed configuration.
- Fresh Supabase project listing plus individual project reads: Production `smabksaqfsnycavanyyv` = `INACTIVE`; Development `pwgmfghqmujgvofjmyqf` = `ACTIVE_HEALTHY`; both PostgreSQL `17.12.0.002`, region `ap-south-1`. Metadata only; no SQL/schema/security operations, writes or migrations. Migration & Security retains DB/security ownership.
- RecruitOS-specific Cloudflare `whoami` and OpenAPI endpoint lookup were retried through the connected RecruitOS account and both returned `User input required` in this non-interactive run. Actual deployed Worker scripts, Preview settings, bindings and secrets remain unverified. No Cloudflare mutation or deployment.
- Existing PR #334 Cloudflare bot deployment metadata still records Preview deployment `35bc4980-1c91-4d06-8fdc-562211a51ceb` for commit `e3bfa457...`, URL `https://35bc4980-recruitos.recruitos-app.workers.dev`, updated `2027-01-01T11:28:54Z`. No current HTTP smoke test and no database/tenant-isolation proof; keep Preview read-only.

### Current Cloudflare Preview isolation guidance
- Cloudflare Workers Previews documentation (last updated 2026-11-30) states that each Preview has its own variables, secrets and bindings, but account-level resources are shared when Previews bind the same resource ID/name. The resource isolation guide (last updated 2026-12-16) explicitly requires a separate resource binding for KV/D1/R2 and other account-level resources. Therefore separate Preview Worker configuration or a distinct tenant UUID alone is insufficient proof that the Supabase database is isolated. See https://developers.cloudflare.com/workers/previews/ and https://developers.cloudflare.com/workers/previews/resources/.
- Keep `RECRUITOS_PREVIEW_DB_ISOLATION_CONFIRMED` unset until live Preview binding/secret inspection proves the Preview uses an independently isolated non-production Supabase project and tenant/workspace; then obtain explicit two-tenant access evidence. Do not use the deployed Preview record as isolation proof.

### Execution and safety
- No trusted local checkout/dependency runtime was available; no local tests/build/lint were run. Only exact-head CI evidence for #333/#334 above is claimed.
- No application source change was made: the identified billing/AI fixes already exist in dependent PRs; #332 lacks exact-head CI and independent isolation evidence; #321 remains 66 commits behind development. Avoid duplicate implementation.
- This run updates this handoff only. No merge, rebase, force-push, branch deletion, deployment, DNS/secrets/payment-setting change, live payment action, Production/shared Supabase write or migration. Render and all branches, PRs, worktrees, backups and audit files preserved.


---

## Product integration automation run 11 — 2027-01-02 05:56 IST

### Fresh GitHub verification
- Re-fetched the existing handoff before update; current blob SHA: `f319f6bcb1d29060b2f91cda2e85d180d9432692`.
- PR #321 remains Open / Draft / unmerged / mergeable=false; branch `codex/recruitos-clean-consolidation-20261129`; exact current head before this handoff update: `1a9d6bc76fd61e626b83754468b2c0b0dad8013b`; base `development`, base SHA `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; 502 commits / 203 changed files.
- Fresh compare `development...codex/recruitos-clean-consolidation-20261129`: diverged, **502 ahead / 66 behind**, development head `30b8fd8639ec2d5ef5296b82435f3f163700ce5c`, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. The compare still includes production/Preview deployment workflow changes among the 203 files. No merge/rebase.
- PR #332 Preview isolation: Open / Draft / unmerged / mergeable=true; exact head `011a706546e0609edb63181e5b65bf6d771a2bb6`; exact-head pull_request workflow lookup returned zero runs. No CI pass is claimed.
- PR #333 AI task counters: Open / Draft / unmerged / mergeable=false; exact head `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`; exact-head RecruitOS CI run `53017722147` (#1152) and Quality checks run `53017722171` (#1751) both completed successfully.
- PR #334 read-only subscription GET: Open / Draft / unmerged / mergeable=true; exact head `e3bfa457dedd1c848e8605b460dd88eb213961a2`, stacked on #333; exact-head RecruitOS CI run `53132010914` (#1168) and Quality checks run `53132010964` (#1767) both completed successfully. Preserve #321 → #333 → #334 dependency ancestry; no merge or retarget.

### Source and configuration review
- Re-fetched candidate `wrangler.jsonc`; blob `80e0797020696a4ee3003b1cabc2602b2c6c0f07`. Worker `recruitos`, entry `worker.js`, compatibility date `2026-11-19`, `nodejs_compat`; `previews` remains empty and platform-admin, billing-read, backup-read and local-AI compatibility flags remain `false`. This is checked-in configuration only.
- Re-fetched candidate `worker-api/billingReadRoutes.js`; blob `ac20ec34a41d30f0d6a381c554de7fd66c6c4136`. Canonical `monthlyAiUsageFromLedger` still aggregates task names into a normal `{}`. PR #333 already carries the `Object.create(null)` correction and special-key regression tests; do not duplicate it or cherry-pick while its base is blocked.
- Re-fetched PR #332 `worker.js` (blob `5012a7c1b09d014bd11e42feefb4e07217b0a915`) and `worker.test.js` (blob `3e5479ded1ec69f462b1fd439bc4c031e08b7554`). Its preview gate blocks preview-host API access unless `RECRUITOS_PREVIEW_DB_ISOLATION_CONFIRMED=true`; tests cover the blocked preview path. The gate does not independently prove the configured Supabase URL/resource is non-production. Do not set the confirmation variable.

### Live infrastructure and public documentation
- Fresh Supabase project metadata reads: Production `smabksaqfsnycavanyyv` = `INACTIVE`; Development `pwgmfghqmujgvofjmyqf` = `ACTIVE_HEALTHY`; both PostgreSQL `17.12.0.002`, region `ap-south-1`. Metadata only; no SQL, schema, migration or security validation. Migration & Security retains DB/security ownership.
- RecruitOS Cloudflare connector identity and documentation connector calls both returned non-interactive `User input required`. Live Worker scripts, Preview settings, bindings, variables and secrets remain unverified. No Cloudflare mutation or deployment.
- Current public Cloudflare documentation (Resources and isolation, updated 2026-12-16; Previews, updated 2026-11-30) confirms that Previews sharing the same account-level resource ID/name share data; a separate binding to a different resource is required. Service bindings in a Preview target a deployed Worker, not another Worker’s Preview. Sources: https://developers.cloudflare.com/workers/previews/resources/ and https://developers.cloudflare.com/workers/previews/ . This supports keeping Preview read-only until actual resource mappings are independently inspected.
- PR #334 Cloudflare bot comment records a deployment for commit `e3bfa457...` and deployment ID `35bc4980-1c91-4d06-8fdc-562211a51ceb`; the comment's encoded metadata says `deployment_state: Preview URL unavailable` while its rendered table lists `https://35bc4980-recruitos.recruitos-app.workers.dev`. Treat this as conflicting deployment metadata, not current-serving or isolation evidence. No HTTP smoke test was run.

### Delivery and safety
- No application source change: the existing AI/billing corrections are already in dependent PRs; #332 has no exact-head CI and no live isolation proof; #321 remains 66 commits behind development. No additional independently reviewable product patch was justified by current evidence without crossing the migration/security boundary.
- No trusted local checkout/dependency runtime was available; no local tests, build or lint were run. Only exact-head CI results for #333/#334 above are claimed.
- No merge, rebase, force-push, branch deletion, deployment, DNS/secrets/payment-setting change, live payment action, Production/shared Supabase write or migration. Render and all branches, PRs, worktrees, backups and audit files remain preserved.


---

## Product integration automation run 11 — 2027-01-02 06:59 IST

### Fresh repository and PR verification
- Repository: `recruitosapp-collab/RecruitOS`; scope limited to this repository.
- Re-fetched this handoff before update; verified current blob SHA `d3085e7fa6f58900d41005c658999501a4987a5f`.
- PR #321: Open / Draft / unmerged / mergeable=false; branch `codex/recruitos-clean-consolidation-20261129`; exact head before this handoff-only update `6f00202863b67c01572ca5ecc751fdc3fca5a2d6`; base `development`; 503 commits / 203 changed files. Fresh compare against development: diverged, 503 ahead / 66 behind; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. No merge or rebase.
- PR #332: Open / Draft / unmerged / mergeable=true; exact head `011a706546e0609edb63181e5b65bf6d771a2bb6`; 12 commits / 3 files; exact-head pull_request workflow lookup returned zero runs.
- PR #333: Open / Draft / unmerged / mergeable=false; exact head `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`; exact-head RecruitOS CI run `53017722147` (#1152) and Quality checks run `53017722171` (#1751) completed successfully.
- PR #334: Open / Draft / unmerged / mergeable=true; exact head `e3bfa457dedd1c848e8605b460dd88eb213961a2`, base is PR #333 head `12b037be...`; exact-head RecruitOS CI run `53132010914` (#1168) and Quality checks run `53132010964` (#1767) completed successfully. Preserve dependency chain #321 -> #333 -> #334; do not merge or retarget while parent/base is blocked.
- PR changed-file scope: #332 changes only handoff, `worker.js`, `worker.test.js`; #333 changes handoff, `worker-api/billingReadRoutes.js`, `worker-api/billingReadRoutes.test.js`; #334 changes handoff, those billing files, and `worker-api/publicApiRoutes.test.js`.

### Code and configuration review
- Re-fetched candidate `wrangler.jsonc`, blob `80e0797020696a4ee3003b1cabc2602b2c6c0f07`: Worker `recruitos`, entry `worker.js`, compatibility date `2026-11-19`, `nodejs_compat`; `previews` is empty; platform-admin, billing-read, backup-read and local-AI compatibility flags are `false`. This is repository configuration only, not live Cloudflare state.
- Re-read PR #332 patch: Preview-host API proxy and Worker-native auth/documents/workspace/team/settings routes are fail-closed unless `RECRUITOS_PREVIEW_DB_ISOLATION_CONFIRMED=true`. Regression tests cover blocked Preview requests and no upstream/Supabase call before confirmation. This is a guard, not proof of actual resource isolation; do not set the flag.
- Re-read PR #333 patch: AI usage task aggregation changes from `{}` to `Object.create(null)`, with regression coverage for `__proto__`, `constructor`, and `prototype`. Existing correction; no duplicate patch.
- Re-read PR #334 patch: subscription GET computes the expired/Free projection without persisting expiry or emitting a mutation/audit write; test asserts no subscription mutation/store write. Existing correction; no duplicate patch.

### Infrastructure and current public guidance
- Fresh Supabase project list and individual metadata reads: Production `smabksaqfsnycavanyyv` = `INACTIVE`; Development `pwgmfghqmujgvofjmyqf` = `ACTIVE_HEALTHY`; both PostgreSQL `17.12.0.002`, region `ap-south-1`. Metadata only; no SQL, data, schema, migration, RLS, grants or SECURITY DEFINER operation. Migration & Security owns those checks.
- Retried RecruitOS Cloudflare account identity/API access via connected Cloudflare integration; it again returned non-interactive `User input required`. Live Worker script/config, Preview bindings, variables and secrets therefore remain unverified. No Cloudflare mutation or deployment.
- Cloudflare's current public docs (Previews last updated 2026-11-30; Resources and isolation last updated 2026-12-16) say Preview variables/secrets/bindings are distinct, but two Previews bound to the same account-level resource ID/name share data; isolation requires a separate resource binding. Sources: https://developers.cloudflare.com/workers/previews/ and https://developers.cloudflare.com/workers/previews/resources/ . The checked-in empty `previews` block does not prove isolation.
- PR #334's Cloudflare bot comment is historical and internally conflicting: its encoded metadata says Preview URL unavailable while the rendered table lists `https://35bc4980-recruitos.recruitos-app.workers.dev` for deployment `35bc4980-1c91-4d06-8fdc-562211a51ceb`, commit `e3bfa457...`. No current HTTP smoke test was run. Do not treat this as current runtime or database-isolation evidence.

### Execution and delivery decision
- No trusted local checkout/dependency runtime was available; no local tests, build or lint were run. Only the exact-head CI runs for #333 and #334 above are claimed. #321 and #332 have no exact-head pull_request runs in the lookup.
- No independent application patch was justified this run: #332 already implements the Preview fail-closed gate, #333/#334 already contain the reviewed AI/billing corrections, and their dependency chain remains unintegrated. Avoid speculative duplicate work while the consolidation parent is 66 commits behind.
- This run changes only this handoff. No merge, rebase, force-push, branch deletion, deployment, DNS/secrets/payment-setting change, live payment action, Production/shared Supabase write or migration. Render and all branches, PRs, worktrees, backups and audit files remain preserved.


---

## Product integration automation run 11 — 2027-01-02 08:04 IST

### Fresh GitHub state
- Repository: `recruitosapp-collab/RecruitOS`; only this repository was accessed.
- Pre-update canonical branch `codex/recruitos-clean-consolidation-20261129` / PR #321 head: `de0c984d178235def411babd147c609868c34c04`. PR #321 is Open/Draft/unmerged/mergeable=false, base `development`, 504 commits / 203 changed files. Fresh `development...candidate` compare: diverged, **504 ahead / 66 behind**, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Exact-head combined status and pull_request workflow lookup returned zero records. No merge/rebase.
- PR #332 Preview isolation: Open/Draft/unmerged/mergeable=true, head `011a706546e0609edb63181e5b65bf6d771a2bb6`. Exact-head pull_request workflow lookup returned zero runs. Its Cloudflare bot comment explicitly says **Skipped / Not deployed** for that commit; do not claim a deployed Preview for #332.
- PR #333 AI task counters: Open/Draft/unmerged/mergeable=false, head `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`. Exact-head RecruitOS CI #1152 (run `53017722147`) and Quality checks #1751 (run `53017722171`) completed successfully.
- PR #334 read-only subscription GET: Open/Draft/unmerged/mergeable=true, head `e3bfa457dedd1c848e8605b460dd88eb213961a2`, stacked on #333. Exact-head RecruitOS CI #1168 (run `53132010914`) and Quality checks #1767 (run `53132010964`) completed successfully. Preserve dependency order #321 -> #333 -> #334.
- PR #282 Candidate Intake (Issue #281): Open/Draft/unmerged/mergeable=false; head branch `codex/candidate-intake-cv-bulk-281`, exact head `92e718340e5b4075ac7ce3d55d554f689cd0189c`; base branch is the consolidation branch and PR metadata reports base SHA `cd1b014badfa050fdf91e8ed2acec613d41e069b`; 230 commits / 23 changed files. Exact-head RecruitOS CI #1001 (run `48341019815`) and Quality checks #1600 (run `48341019691`) both completed successfully. Job steps explicitly completed dependency install, `npm test`, production build and lint. The PR remains Draft and not mergeable; do not merge or close Issue #281.

### Product integration discovery — Candidate Intake
- Issue #281 remains Open: [Candidates: CV-assisted profile creation and CSV/Excel bulk import](https://github.com/recruitosapp-collab/RecruitOS/issues/281).
- The current consolidation branch's `src/Candidates.jsx` (blob `167a833c1245f051dec7c4d5a6e694eb11fa1b43`, 248 lines) has no CandidateIntake import or bulk-import UI; `src/candidateBulkImport.js` and `src/CandidateIntake.jsx` are not present at that branch ref.
- PR #282 already contains the separate CandidateIntake implementation: browser-local CV extraction/review, CSV/XLSX import, bounded BIFF8 `.xls` preflight/parser, editable mapping and row preview, duplicate/field validation, explicit confirmation and private-CV linking. Its changed-file patch includes `src/CandidateIntake.jsx`, `src/candidateBulkImport.js`, `src/candidateBiff8Preflight.js`, `src/candidateBiff8Import.js`, `src/candidateIntakePersistence.js` and focused tests/security review. This is existing work; do not duplicate it.
- The next product task is therefore **reconcile and review PR #282 against the current canonical base**, including its parser/security acceptance notes and exact-head CI. It is not safe to merge now because #282 reports mergeable=false and its recorded base SHA is the older `cd1b014...` snapshot. Preserve the PR/branch and keep Issue #281 open until its stated privacy, tenant-isolation and acceptance gates are met.
- The route parity inventory currently reports 43 explicit Node method/path combinations, 33 native Worker parity combinations, 7 source-implemented but gated, 2 edge-only Ollama compatibility handlers, and 0 remaining functional Node route gaps. Do not conflate this route count with completion of UI workflows: candidate bulk intake is a separate frontend/PR integration gap.

### Configuration and infrastructure
- Re-fetched candidate `wrangler.jsonc` (blob `80e0797020696a4ee3003b1cabc2602b2c6c0f07`): `previews` is empty; billing, platform-admin, backup-read and local-AI compatibility flags remain false. Re-fetched `wrangler.preview.jsonc` (blob `dc62db7185412fe70dbb94dcb1c6e277e0790eb0`): it defines the separate `recruitos-platform-preview` Worker and disables billing, platform-admin, backup, AI generation, Gemini and Cashfree routes, but does not itself prove which Supabase URL/tenant credentials are bound at runtime.
- Supabase project metadata freshly re-read: Production `smabksaqfsnycavanyyv` = `INACTIVE`; Development `pwgmfghqmujgvofjmyqf` = `ACTIVE_HEALTHY`; PostgreSQL 17.12.0.002, `ap-south-1`. Metadata only; no SQL, data, schema, migration, RLS, grants or SECURITY DEFINER validation. Migration & Security retains DB/security ownership.
- RecruitOS Cloudflare `whoami` returned non-interactive `User input required`; live Worker settings, secrets and deployed bindings remain unverified. No Cloudflare mutation/deployment.
- Cloudflare public docs rechecked 2027-01-02: Previews use their own vars/secrets/bindings, but account-level resources remain shared when Preview bindings point to the same resource ID/name; separate resources are required for isolation. Docs last updated 2026-11-30 and 2026-12-16: https://developers.cloudflare.com/workers/previews/ and https://developers.cloudflare.com/workers/previews/resources/.
- The #332 Cloudflare bot record is explicitly Skipped / Not deployed for commit `011a706`. The older #334 deployment comment is historical and internally conflicting; no current HTTP smoke test or database-isolation proof is claimed. Preview remains read-only; do not set `RECRUITOS_PREVIEW_DB_ISOLATION_CONFIRMED`.

### Execution and safety
- No trusted local checkout/dependency runtime was available in this run; no local tests/build/lint were run. CI evidence is limited to the exact PR heads and workflow/job steps stated above.
- No application source change was made. Existing AI/billing fixes are in #333/#334; Candidate Intake exists in #282 but is not reconciled to the current base; #332 has no exact-head CI and no deployed Preview evidence. Avoid duplicate or speculative code changes.
- This run updates only this handoff. No merge, rebase, force-push, branch deletion, deployment, DNS/secrets/payment-setting change, live payment action, Production/shared Supabase write or migration. Render and all branches, PRs, worktrees, backups and audit files remain preserved.


---

## Product integration automation run 11 — 2027-01-02 08:59 IST

### Canonical branch and consolidation
- Re-fetched PR #321 and the exact candidate branch ref. PR #321 remains Open / Draft / unmerged / mergeable=false, base `development`, 505 commits / 203 changed files. Exact candidate branch HEAD before this documentation update: `52c4f03fefa7e7c72713779793de789e536c3169`.
- Fresh compare `development...52c4f03...`: diverged, **505 ahead / 66 behind**, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. The 203-path diff still includes production and Preview deployment workflow changes. No merge/rebase.
- Candidate branch is not protected according to the branch API response; this is not a reason to bypass review or push application changes directly.

### Candidate Intake PR #282 — deeper integration review
- PR #282 remains Open / Draft / unmerged / mergeable=false. Branch `codex/candidate-intake-cv-bulk-281`, exact head `92e718340e5b4075ac7ce3d55d554f689cd0189c`, base `codex/recruitos-clean-consolidation-20261129`; PR metadata reports 230 commits / 23 changed files.
- Fresh compare from current canonical HEAD `52c4f03...` to intake head `92e7183...`: diverged, **230 ahead / 310 behind**, common merge base `cd1b014badfa050fdf91e8ed2acec613d41e069b`. Do not merge, retarget, rebase or cherry-pick blindly.
- Exact-head workflow lookup for #282 returned RecruitOS CI run `48341019815` (#1001) and Quality checks run `48341019691` (#1600), both completed successfully. Job detail confirms dependency installation, tests, production build and lint all succeeded. This is historical exact-head CI for `92e7183...`, not validation of any future rebased head.
- PR #282's actual integration point is `src/Candidates.jsx`: it imports `CandidateIntake` and renders it in the candidate page at lines 165–166. The current canonical `src/Candidates.jsx` does not import or render it. `src/App.jsx` on both refs still mounts the Candidates page in the normal route; the missing integration is within the Candidates component, not an App route.
- The intake branch includes CV extraction/review, CSV/XLSX import, a bounded custom BIFF8 preflight/parser, editable row preview, duplicate/field validation, explicit confirmation, recruiter/vendor checks, and private CV persistence. The BIFF8 security review explicitly rejects direct use of TabularJS 2.2.0 due unbounded MiniFAT traversal, directory cycles and partial/truncated workbook acceptance; legacy .xls is only allowed through the custom preflight path. Do not add the rejected parser dependency.
- The migration file `supabase/migrations/20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql` has the same Git blob SHA on the intake branch and current canonical branch (`2322d3aebd7a0afc38df9f39e63d0b80f6b0393a`); no migration-body delta was found for this path. Migration/security validation remains with Migration & Security.
- Decision: keep #282 and Issue #281 open. The 310-commit behind divergence and shared ancestor mismatch make direct merge unsafe. Next safe step is an isolated code/patch reconciliation on a disposable review branch after establishing the correct base and retaining parser tests/security review; do not duplicate the intake implementation.

### Existing dependent product PRs and exact-head CI
- #332 Preview isolation: exact head `011a706546e0609edb63181e5b65bf6d771a2bb6`; Open/Draft/unmerged; exact-head pull_request workflow lookup returned zero runs. Its bot status remains Skipped / Not deployed. No Preview deployment or DB isolation claim.
- #333 AI task counters: exact head `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`; exact-head RecruitOS CI run `53017722147` (#1152) and Quality run `53017722171` (#1751) completed successfully.
- #334 subscription GET: exact head `e3bfa457dedd1c848e8605b460dd88eb213961a2`; exact-head RecruitOS CI run `53132010914` (#1168) and Quality run `53132010964` (#1767) completed successfully. Preserve ancestry #321 → #333 → #334; no merge/retarget.
- Existing #333 and #334 fixes remain in their PRs; do not duplicate the special-key aggregation or read-only subscription projection.

### Configuration and infrastructure
- Re-fetched `wrangler.preview.jsonc` (blob `dc62db7185412fe70dbb94dcb1c6e277e0790eb0`): separate Worker name `recruitos-platform-preview`; billing, platform-admin, backup, local AI, AI generation, Gemini and Cashfree flags are false; Preview allowed origin is the platform-preview Worker URL. This is checked-in configuration only and does not identify live Supabase bindings.
- Re-fetched canonical `worker-api/billingReadRoutes.js` (blob `ac20ec34a41d30f0d6a381c554de7fd66c6c4136`): `monthlyAiUsageFromLedger` still aggregates into `{}`; #333 already contains the `Object.create(null)` correction.
- Fresh Supabase project metadata: Production `smabksaqfsnycavanyyv` = `INACTIVE`; Development `pwgmfghqmujgvofjmyqf` = `ACTIVE_HEALTHY`; both PostgreSQL `17.12.0.002`, region `ap-south-1`. Metadata only; no SQL, writes, migrations, RLS/grants or SECURITY DEFINER validation.
- RecruitOS Cloudflare identity lookup again returned non-interactive `User input required`. Live Worker scripts, bindings, variables and secret metadata remain unverified. No Cloudflare mutation/deployment.
- Current public Cloudflare Previews and Resources/isolation docs were searched this run. The documented distinction remains: Preview configuration is separate, but account-level resources are shared when the same resource ID is bound; separate resource bindings are required for data isolation. References: https://developers.cloudflare.com/workers/previews/ and https://developers.cloudflare.com/workers/previews/resources/ . No live isolation inference is made from the checked-in Wrangler file.

### Execution and safety
- No trusted local checkout/dependency runtime was available; no local tests/build/lint were run. CI evidence is limited to the exact commit workflow runs listed above.
- No application source change was made: candidate intake already exists in #282, and its branch is 310 commits behind the current canonical head; #332 has no exact-head CI; #333/#334 fixes already exist in dependent PRs. A new application patch would duplicate or cross unresolved ancestry/security boundaries.
- This handoff update is documentation-only. No merge, rebase, force-push, branch deletion, deployment, DNS/secrets/payment-setting change, live payment action, Production/shared Supabase write or migration. Render and all branches, PRs, worktrees, backups and audit files remain preserved.


---

## Product integration automation run 11 — 2027-01-02 09:58 IST

### Fresh canonical GitHub verification
- Fetched PR #321 directly from GitHub. It remains Open / Draft / unmerged / mergeable=false; base branch `development`, base SHA `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; head branch `codex/recruitos-clean-consolidation-20261129`, exact head `05eb9246ae9a0b2b0d47454da19b1c10405e222e`; 506 commits / 203 changed files.
- Fresh GitHub compare of the PR's recorded base SHA to exact head returned `diverged`, 506 ahead / 48 behind, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. This supersedes the earlier 505/66 figure recorded before the PR base advanced. Do not compare against an assumed development tip; the directly fetched PR base SHA is the evidence used here.
- Exact-head `pull_request` workflow lookup for #321 returned zero runs; exact-head `push` workflow lookup also returned zero. No fresh tests/build/lint evidence for this head.
- PR #282 remains Open / Draft / unmerged / mergeable=false; head `92e718340e5b4075ac7ce3d55d554f689cd0189c`, base branch candidate consolidation with recorded base SHA `cd1b014badfa050fdf91e8ed2acec613d41e069b`, 230 commits / 23 changed files. Fresh compare from #321 head `05eb924...` to #282 head `92e7183...` returned diverged, 230 ahead / 311 behind, merge base `cd1b014badfa050fdf91e8ed2acec613d41e069b`. Keep #282 and Issue #281 open; do not retarget, rebase, cherry-pick or merge without an isolated reconciliation and exact-head acceptance.
- Exact #282 head workflow lookup returned RecruitOS CI #1001 (run `48341019815`) and Quality checks #1600 (run `48341019691`), both completed successfully. This is historical CI for exact head `92e7183...`, not evidence for a reconciled/new head. Exact #321 head has no workflow runs in the two checked event classes.

### Source and config inspection
- Re-fetched `src/Candidates.jsx` at canonical #321 head `05eb924...`: it does not import/render `CandidateIntake`. Re-fetched the same file at #282 head `92e7183...`: it imports `CandidateIntake`. The integration gap is confirmed, but the ancestry conflict above makes a direct merge unsafe.
- Re-fetched canonical `wrangler.jsonc` at `05eb924...`: Worker `recruitos`, entry `worker.js`, compatibility date `2026-11-19`, `nodejs_compat`; `previews` is empty; platform-admin, billing-read, backup-read and local-AI compatibility flags are false.
- Re-fetched `wrangler.preview.jsonc` at `05eb924...`: separate Worker name `recruitos-platform-preview`; legacy API fallback disabled; health route enabled; platform-admin, billing-read, backup-read, local AI, AI generation, Gemini and Cashfree flags disabled; explicit Preview allowed origin and production-tenant-reference requirement. This checked-in file does not establish the live Supabase URL/tenant binding.
- Fresh Supabase project list and individual metadata reads: Production `smabksaqfsnycavanyyv` = `INACTIVE`; Development `pwgmfghqmujgvofjmyqf` = `ACTIVE_HEALTHY`; both PostgreSQL `17.12.0.002`, region `ap-south-1`. Metadata only; no SQL, data, schema, migration, RLS, grants or SECURITY DEFINER validation. Migration & Security retains DB/security ownership.
- RecruitOS Cloudflare connection's `whoami` and a read-only `GET /accounts?name=RecruitOS` both returned non-interactive `User input required`. Live Worker scripts/configuration, Preview bindings, vars and secret metadata remain unverified. No Cloudflare mutation/deployment.
- Current official Cloudflare docs rechecked 2027-01-02: Preview variables/secrets/bindings are distinct, but account-level resources bound to the same resource ID/name share data/instances; separate resources are required for isolation. Sources (docs last updated 2026-11-30 and 2026-12-16): https://developers.cloudflare.com/workers/previews/ and https://developers.cloudflare.com/workers/previews/resources/ . Do not set the Preview isolation confirmation flag or perform write-capable Preview tests.

### Delivery decision
- No independent source patch was safe in this run: #333/#334 corrections are already in dependent PRs; #282 candidate intake is present but diverges 311 commits from the canonical head; #321 has no exact-head CI; Preview isolation cannot be established because Cloudflare account authorization is blocked and live bindings are unknown.
- No new application code, local tests, build or lint were run. Existing #282 CI is reported only as historical exact-head evidence.
- This entry records corrected current compare figures (506 ahead / 48 behind for PR #321; 230 ahead / 311 behind for #282), avoiding the stale 505/66 and 230/310 values in earlier run notes.
- No merge, rebase, force-push, branch deletion, deployment, DNS/secrets/payment-setting change, live payment action, Production/shared Supabase write or migration. Render and all branches, PRs, worktrees, backups and audit files remain preserved.


---

## Product integration automation run 11 — 2027-01-02 11:01 IST

### Fresh canonical GitHub state
- Fetched PR #321 metadata and compared its recorded base SHA ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6 to exact head 9bc0e1f0bbe2c9d378b2e6432741882cb5bb5fb6. PR #321 remains Open / Draft / unmerged / mergeable=false, base development, 507 commits / 203 changed files. Compare result: diverged, 507 ahead / 48 behind; merge base b714c7a6840ca05a1760b106e3437d2c2667beba. The compare file list includes Cloudflare production and Preview deployment workflows, migration/security paths and Worker API implementation; no blind merge or workflow changes.
- Exact-head pull_request workflow lookup for #321 at 9bc0e1f0bbe2c9d378b2e6432741882cb5bb5fb6 returned zero runs. No current-head tests/build/lint evidence.
- PR #282 remains Open / Draft / unmerged / mergeable=false, head 92e718340e5b4075ac7ce3d55d554f689cd0189c, 230 commits / 23 changed files, base codex/recruitos-clean-consolidation-20261129. Fresh compare from current #321 head to #282 head: diverged, 230 ahead / 312 behind, merge base cd1b014badfa050fdf91e8ed2acec613d41e069b. Preserve PR #282 and Issue #281; no retarget, rebase, cherry-pick or merge.
- PR #332 remains Open/Draft/unmerged, head 011a706546e0609edb63181e5b65bf6d771a2bb6, mergeable=true. PR #333 remains Open/Draft/unmerged, head 12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f, mergeable=false. PR #334 remains Open/Draft/unmerged, head e3bfa457dedd1c848e8605b460dd88eb213961a2, mergeable=true, stacked on #333. Preserve dependency order #321 -> #333 -> #334; no merge or retarget.

### Source and infrastructure verification
- Re-fetched canonical src/Candidates.jsx at #321 head; it still has no CandidateIntake import/render. The integration gap remains real, but #282's 312-commit divergence means no safe direct integration on the current branch. Its historical exact-head CI remains historical and does not validate a reconciled head.
- Re-fetched canonical worker-api/billingReadRoutes.js; monthlyAiUsageFromLedger still aggregates byTask into {}. PR #333 already contains the null-prototype aggregation correction; do not duplicate it on the consolidation branch while #333 is stacked and unmerged.
- Re-fetched wrangler.preview.jsonc: separate recruitos-platform-preview Worker, legacy API fallback disabled, health route enabled, platform-admin/billing/backup/local-AI/AI-generation/Gemini/Cashfree flags disabled, Preview origin allowlisted and production-tenant-reference requirement set. This is checked-in configuration only; it does not prove live resource bindings or database isolation.
- Supabase list_projects freshly returned Production smabksaqfsnycavanyyv = INACTIVE, Development pwgmfghqmujgvofjmyqf = ACTIVE_HEALTHY; both PostgreSQL 17.12.0.002 in ap-south-1. Metadata only; no SQL, data/schema writes, migration, RLS, grants or SECURITY DEFINER validation. Migration & Security retains DB/security ownership.
- Cloudflare connector identity lookup could not execute because its linked-account selector returned 'link_id must identify an eligible linked account'. Live Worker scripts, bindings, variables and secrets therefore remain unverified in this run. No Cloudflare mutation or deployment.
- Official Cloudflare Preview and resource-isolation documentation was searched on this run. Preview config is separate but shared account-level resources remain shared when the same resource is bound; separate resources are required for data isolation. References: https://developers.cloudflare.com/workers/previews/ and https://developers.cloudflare.com/workers/previews/resources/ .

### Delivery decision and safety
- No application source patch was safe: candidate intake remains in #282 with 312 commits of divergence; AI-credit and billing corrections are already in #333/#334; Preview live bindings cannot be verified through the current Cloudflare connection; #321 has no exact-head CI. Avoid duplicate/speculative changes.
- No local checkout/dependency runtime was available; no local tests/build/lint were run. The only CI statement for this exact #321 head is zero pull_request workflow runs.
- This run updates only this handoff. No merge, rebase, force-push, branch deletion, deployment, DNS/secrets/payment-setting change, live payment action, Production/shared Supabase write or migration. Render and all branches, PRs, worktrees, backups and audit files remain preserved.

---

## Product integration automation run 11 — 2027-01-02 11:55 IST (fresh connected-source verification)

### Canonical PR and exact-head evidence
- PR #321 remains Open / Draft / unmerged / mergeable=false; base `development`; head branch `codex/recruitos-clean-consolidation-20261129`; exact pre-update head `23400b1643edffee4b8aa9188c9527bbd7bb8e42`; 508 commits and 203 changed files.
- Fresh GitHub compare of exact head against current `development`: diverged, **508 ahead / 66 behind**; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. The compare includes workflow/deployment changes, worker API, billing/AI, migrations and other product paths; preserve the Draft state and do not merge or rebase.
- Exact-head `pull_request` workflow lookup for `23400b1643edffee4b8aa9188c9527bbd7bb8e42` returned **zero runs**. No exact-head CI, tests, build or lint evidence is available.

### Candidate intake and product PRs
- PR #282 remains Open / Draft / unmerged / mergeable=false; base `codex/recruitos-clean-consolidation-20261129` at `cd1b014badfa050fdf91e8ed2acec613d41e069b`; head `92e718340e5b4075ac7ce3d55d554f689cd0189c`; 230 commits / 23 changed files.
- Fresh compare from PR #321's exact head to #282 head: diverged, **230 ahead / 313 behind**; merge base `cd1b014badfa050fdf91e8ed2acec613d41e069b`. The 23-file diff includes CandidateIntake UI, CV extraction, CSV/XLSX/XLS parsing and BIFF8 preflight, persistence helpers, fixtures/tests, a renamed SQL migration and two billing/API test edits. Canonical `src/Candidates.jsx` still does not import/render `CandidateIntake`. Do not cherry-pick/merge this multi-area branch blindly; retain #282 and issue #281.
- PR #333 remains Open / Draft / unmerged / mergeable=false, 4 commits / 3 files, head `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`. PR #334 remains Open / Draft / unmerged, 26 commits / 4 files, mergeable=true, stacked on #333 at base SHA `12b037be3a68cbeb8f6d9fa4ffcb5fe1516cc30f`, head `e3bfa457dedd1c848e8605b460dd88eb213961a2`. Preserve dependency order; do not duplicate the AI counter correction or read-only subscription change.
- PR #332 remains Open / Draft / unmerged / mergeable=true, head `011a706546e0609edb63181e5b65bf6d771a2bb6`. No current exact-head CI or live Preview proof was established.

### Code and infrastructure checks
- Re-fetched canonical `src/Candidates.jsx`: current file has no CandidateIntake import or render.
- Re-fetched canonical `worker-api/billingReadRoutes.js`: `monthlyAiUsageFromLedger` still uses a normal `{}` accumulator for `byTask`; PR #333 is the existing correction path. Do not duplicate it.
- Re-fetched canonical `wrangler.jsonc`: top-level `previews` is empty; platform-admin, billing-read, backup-read and local-AI compatibility flags are `false`. This is repository configuration only, not live Cloudflare evidence.
- Supabase `list_projects` (read-only) returned Production `smabksaqfsnycavanyyv` = `INACTIVE` and Development `pwgmfghqmujgvofjmyqf` = `ACTIVE_HEALTHY`; both PostgreSQL `17.12.0.002`, `ap-south-1`. No SQL, data, schema, migration, RLS, grants or SECURITY DEFINER operations were run.
- RecruitOS Cloudflare `whoami` and a read-only Worker script listing attempt both stopped with non-interactive `User input required`. Live Worker scripts, Preview bindings, vars and secret metadata remain unverified. No Cloudflare mutation/deployment.
- Official Cloudflare docs rechecked 2027-01-02. Previews have distinct config, but two previews bound to the same account-level resource ID/name share data; isolate with a separate resource. Sources: https://developers.cloudflare.com/workers/previews/ (last updated 2026-11-30) and https://developers.cloudflare.com/workers/previews/resources/ (last updated 2026-12-16).

### Delivery decision and safety
- No source-code patch was safe in this run: #282 is a 23-file, 313-commit-diverged intake/security/migration stack; #333/#334 already contain the scoped AI/billing corrections; #321 has zero exact-head pull_request runs; live Cloudflare bindings are inaccessible. No speculative implementation.
- No local checkout/dependency runtime was available; no local tests/build/lint were run. Exact-head CI result for #321 is zero workflow runs; historical CI on other PR heads is not substituted.
- This entry is documentation-only. No merge, rebase, force-push, branch deletion, deployment, DNS/secrets/payment-setting change, live payment action, Production/shared Supabase write or migration. Render and all branches, PRs, worktrees, backups and audit files remain preserved.
