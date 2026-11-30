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
