# RecruitOS Online Launch Checklist

Last source audit: 2026-11-29. Scope: RecruitOS only. This is a release-gate checklist, not a declaration that Production or Preview is ready.

## Source and branch policy

- [x] Repository: `recruitosapp-collab/RecruitOS`.
- [x] `main` is the sole Production branch.
- [x] One integration branch: `codex/recruitos-clean-consolidation-20261129`.
- [x] New integration commits are confined to the clean branch; the old PR #188 branch receives no new commits.
- [x] PR #188 and dependency PRs #276–#280 were re-audited by exact base/head SHA and diff. Useful work already present in the clean branch was preserved; no source PR was closed or merged.
- [x] The clean branch includes the owner-authorized Data Migration RPC wrappers, attachment manifest, export snapshot consistency, Gemini/AI billing work, shared Cashfree webhook validation and webhook delivery claim finalization.
- [x] CI push trigger is restricted to `main`; Production deploy is manual, main-only and requires explicit confirmation; Preview deploy is manual and restricted to the clean branch.
- [x] The clean branch uses the granted `recruitos_verify_integration_owner` preflight RPC; it does not port PR #276's older direct call to the revoked `recruitos_assert_integration_owner` RPC.
- [x] Supabase migration directory contains 34 unique version prefixes. This is a source audit only; no migration was applied.

## Worker and Render

- [x] One `worker.js` dispatcher and one canonical `worker-api/routeConfig.js` registry.
- [x] Nine native route families; 25 of 43 explicit Node method/path combinations have native Worker registrations.
- [x] Native `GET /api/platform-admin/status` added behind an opt-in flag; disabled in both checked-in Production and Preview configs until isolated identity checks pass.
- [ ] Implement and test the remaining 18 combinations: Platform Admin (8), backup/restore (2), billing/Cashfree (6), AI models/generation (2).
- [x] Worker has no hard-coded Render API origin. Legacy fallback requires explicit HTTPS `RECRUITOS_API_ORIGIN` plus exact `RECRUITOS_API_ORIGIN_ALLOWED_HOST`.
- [x] Preview rejects Render-hosted API origins and disables legacy fallback in `wrangler.preview.jsonc`.
- [x] Render service `recruitos-api` (`srv-dbuut5jl550s73bocf9g`) is active, unsuspended, one Node instance, maintenance off and auto-deploy off. It remains standby.
- [ ] Verify live Worker traffic and API behavior before disabling fallback or removing Render.

## Stable Preview

- [x] Existing Preview Worker target is `recruitos-platform-preview`.
- [x] Stable Preview URL: https://recruitos-platform-preview.recruitos-app.workers.dev/
- [x] Checked-in Preview config binds complete `dist/` assets, enables native health, disables legacy fallback, Gemini and Cashfree.
- [ ] Inspect the existing RecruitOS Preview bindings read-only in the correct Cloudflare account before requesting any missing Preview-only credential.
- [ ] Confirm a dedicated Preview Supabase project, distinct tenant, Storage bucket and separate document/backup/webhook keys.
- [ ] Produce a complete reproducible build from the exact clean-branch commit.
- [ ] Deploy the complete frontend assets and Worker modules to the existing Preview Worker only.
- [ ] Verify homepage, `/api/edge-health`, `/api/health` and `/api/edge-config-health` live.
- [ ] Verify login, password compatibility, session revocation and two-tenant isolation.
- [ ] Verify CRM CRUD, clients/vendors/recruiters, candidate pipeline, interview requirement linking, documents, imports/exports, reports, billing sandbox and collections.
- [ ] Run frontend E2E with synthetic Preview data.

The Preview URL is configured in source, but its live homepage and API health have not been verified in this run.

## Database, identity and storage

- [ ] Reconcile all 34 checked-in migration versions with a disposable Preview PostgreSQL schema.
- [ ] Validate RLS, grants, tenant membership, owner revocation and same-transaction Data Migration authorization.
- [ ] Test migration rollback and concurrent operations.
- [x] Source-reviewed Worker password compatibility: 16-byte hex salt and 64-byte scrypt digest match the legacy Node record format; focused tests exist.
- [x] Source-reviewed durable session scoping: token digests and session reads/revocations include the configured tenant; membership revocation is checked.
- [ ] Validate existing password login and durable session migration against isolated Preview PostgreSQL and the live Worker.
- [ ] Verify encrypted document upload/read/replacement/delete and tenant-scoped Storage.
- [x] Add compensating cleanup for private uploads when document metadata writes fail.
- [x] Add ambiguous-write verification: if the Supabase write response is lost, read the tenant document snapshot before deleting uploaded objects; retain objects if the outcome cannot be verified.
- [ ] Execute the new document-route integration tests in the full repository runner.

## Confirmed demo defects

- [x] Reports average-time-to-hire placeholder no longer renders `NaN`; chart width uses a finite value.
- [x] Interview requirement selector and requirement ID linkage are present in current source.
- [x] Dashboard activity deduplication and Vendors badge count derive from the same current collections.
- [x] Collections intentionally accepts only issued/partially paid/overdue invoices; Draft invoices must be approved/sent first.
- [ ] Verify the above behavior in live Preview E2E.
- [ ] Verify document save/read with isolated Preview Storage credentials.

## Tests and release

- [x] Focused Node 22.16.0 tests run locally for API-origin policy, private-file rollback, legacy scrypt password compatibility and platform-admin repository/route behavior: 25/25 passed.
- [ ] Run full `npm test`.
- [ ] Run `npm run lint`.
- [ ] Run `npm run build`.
- [ ] Resume GitHub CI only when Actions quota and runner allocation are available; do not repeatedly retry unavailable runners.
- [ ] Open one clean consolidation PR only after meaningful validated content, full focused checks and a reproducible Preview deployment are available.
- [ ] Verify Production data/auth parity and a rehearsed rollback before any Production Worker or DB change.
- [ ] Disable fallback in controlled stages only after all staging gates pass.
- [ ] Remove Render only after no traffic/background dependency remains and rollback is proven.

## Current execution blockers

- The RecruitOS-specific Cloudflare account/API connector is not available in this execution; the connector for another project is not used.
- No complete local RecruitOS checkout or dependency tree is available, so the full test suite, lint and Vite build were not run.
- No partial Worker or placeholder asset upload was made.
- Render logs and HTTP/latency/CPU/memory/instance metrics returned no samples for the inspected 24-hour window; this does not prove zero traffic or healthy HTTP behavior.

## Safety boundaries

- Do not modify Production Worker `recruitos`, Production DB, DNS or traffic before Preview acceptance.
- Do not copy Production/customer data to Preview.
- Do not send real payments or webhooks.
- Do not suspend/delete Render before acceptance and rollback evidence.
- Never put secret values in Git or chat.
