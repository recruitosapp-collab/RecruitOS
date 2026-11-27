# RecruitOS Online Launch Checklist

Last verified: 2026-11-27. Scope: RecruitOS only. This checklist reflects the connected GitHub, Cloudflare and Supabase state; it is not a declaration that production is ready.

## Verified live state

- [x] GitHub repository: `recruitosapp-collab/RecruitOS`.
- [x] The connected Supabase account exposes one RecruitOS project, ACTIVE_HEALTHY in `ap-south-1` (Mumbai); project discovery was read-only.
- [x] Read-only migration inventory on 2026-11-27 returned ten applied migrations: `20261118131529 recruitos_workspace_store`, `20261120093942 recruitos_ai_credit_ledger_atomic`, `20261120094115 recruitos_ai_credit_rpc_validation`, `20261120095807 recruitos_tenant_admin_foundation`, `20261124092324 platform_workspace_controls`, `20261124094010 recruitos_worker_sessions`, `20261124115813 recruitos_atomic_owner_setup`, `20261124121244 recruitos_atomic_user_updates`, `20261125063529 recruitos_cashfree_worker_payments`, and `20261125063811 recruitos_cashfree_worker_payment_fix`.
- [x] Read-only public-table inventory on 2026-11-27 returned eight tables: `agencies`, `workspace_stores`, `ai_credit_ledger`, `workspace_memberships`, `platform_admins`, `platform_admin_audit_events`, `platform_workspace_controls`, and `recruitos_sessions`.
- [x] RLS is enabled on all eight observed public tables.
- [ ] Supabase Security Advisor returned eight `rls_enabled_no_policy` findings at 2026-11-27 (latest read-only advisor observation 10:32:16 UTC), one for each observed public table. RLS enabled without policies is not proof of tenant isolation; verify grants, intended service-role-only access and application authorization.
- [ ] No Supabase development branches were returned by read-only branch inventory, and project discovery returned no separate disposable RecruitOS staging project. The connected RecruitOS project is therefore not a safe target for draft migration or restore drills; do not apply them there.
- [x] Cloudflare Worker `recruitos` exists, has an ASSETS binding, and serves the frontend/SPA.
- [x] Cloudflare Worker has seven recorded deployments; the latest inspected deployment is 2026-11-22 and serves 100% of traffic.
- [x] Cloudflare API proxy fix PR #4 is merged.
- [x] PR #4 added Worker proxy regression tests, CI checks, and a manually gated production deployment workflow.
- [ ] Confirm the deployed Worker version contains the merged proxy code and that live API health/setup-status checks return expected JSON.
- [ ] Remove the remaining Render API origin from the production path. Current `worker.js` still defaults to `https://recruitos-api.onrender.com`.
- [ ] Migrate the Node API runtime and all API routes to Cloudflare Workers-compatible handlers; changing only the proxy origin is insufficient.
- [ ] Establish a single, reviewed production release branch and automate or document its deployment trigger.

## Tenant isolation and database blockers

- [ ] Review and safely reconcile PR #3 (`codex/tenant-isolation-foundation`) with current `main`; do not merge the highly diverged branch wholesale.
- [x] Reconcile the live tenant registry against the authoritative Database Schema: `public.agencies` is the tenant root, `public.workspace_memberships` stores tenant memberships, and `public.recruitos_sessions` stores durable tenant-scoped sessions. The alternate `platform_tenants` / `platform_tenant_memberships` model is from divergent PR #3 and is not part of the current blueprint; The future SaaS billing target uses `plans`, `plan_versions` and `subscriptions`; `platform_plans` is not part of the authoritative blueprint or the Phase 0 registry.
- [ ] Keep PR #3's alternate schema/migration chain isolated. Reconcile any individual migration against `agencies`, `workspace_memberships` and `recruitos_sessions` in disposable PostgreSQL; never merge or apply that chain wholesale.
- [ ] Validate durable sessions, owner provisioning, invitations, vendor membership, candidate submission and import against real PostgreSQL, including concurrent and cross-tenant cases.
- [ ] Validate draft migration `20261127100000_recruitos_worker_session_membership_guard.sql` in disposable non-production PostgreSQL: existing-user membership backfill, active-member login, inactive-member rejection, concurrent suspension/session creation, digest rebinding, and same-user cross-tenant session isolation. Do not apply to the connected shared/production project.
- [ ] Validate request-scoped tenant selection with two synthetic tenants in a disposable Worker/Supabase environment: concurrent auth requests, same-token cross-tenant rejection, every session/store query bound to one tenant, selector disabled by default, and Preview collision/override rejection. Do not enable the selector in a shared or production environment before this drill.
- [ ] Replace isolate-local login throttling with Cloudflare distributed rate limiting or a tenant-keyed Durable Object before treating brute-force protection as production-grade.
- [ ] Apply candidate pipeline (`20261126140000`), interview (`20261126150000`), placement (`20261126160000`) and recruiter incentive (`20261126170000`) migrations only in disposable non-production PostgreSQL/Supabase; execute rollback/replay/concurrency and cross-tenant tests before any release.
- [ ] Run read-only `supabase/verification/placement_incentive_security_postflight.sql` after those migrations in isolated staging; confirm all seven trigger functions and both placement workflow RPC overloads have the expected trusted search paths and EXECUTE boundaries.
- [ ] Apply AI credit backup import (`20261126221000`), append-only (`20261126223000`) and snapshot export (`20261126233500`) migrations only in disposable non-production Supabase; run `supabase/verification/ai_credit_ledger_append_only_postflight.sql` and verify usage/adjustment/import/export all share the tenant advisory lock.
- [ ] Configure a separate `RECRUITOS_BACKUP_SIGNING_KEY` from the private-document encryption key in isolated staging; verify signed v2 backup export, tampered/cross-tenant rejection before reads/writes, AI-ledger preflight, private-file staging and compensating rollback. Inject multi-file staging failure, workspace write failure, rollback failure, a lost AI-ledger import response and superseded-file deletion failure; verify `BACKUP_RESTORE_ROLLED_BACK`, `BACKUP_RESTORE_ROLLBACK_INCOMPLETE`, `recoveryRequired`, `ledgerImportOutcomeUncertain` and `cleanupPending` semantics. Also verify every staged `privateFileKey` is a UUID, successful restore removes inline `fileData`, and missing/non-UUID metadata returns incomplete recovery without attempting an unsafe object deletion. Keep `RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED` off until the full drill passes.
- [ ] Verify an enabled Worker backup route returns `503 BACKUP_AUTH_STORE_UNAVAILABLE` and makes zero legacy-origin requests when the tenant users store is absent; a configured legacy origin must never receive that signed-backup request.
- [ ] Reconcile tenant authorization and RLS. Supabase Security Advisor currently reports eight public tables with RLS enabled but no policies. Confirm intended service-role-only access, grants, and API authorization before public exposure.
- [ ] Run the read-only `supabase/verification/live_tenant_rls_grants_postflight.sql` in an isolated non-production project; review browser-role privileges, service-role bypass and policy summaries using `docs/live-tenant-rls-postflight.md`. This does not prove tenant predicates or replace two-tenant authorization tests.
- [x] Read-only effective-privilege inspection on 2026-11-27 found no direct table privileges for `anon` or `authenticated` across the eight observed tables. `service_role` has `BYPASSRLS` and broad table privileges that vary by table; this supports a server-only access boundary but does not prove request-scoped tenant predicates or RPC authorization.
- [ ] Read-only `pg_proc` inspection found `recruitos_bootstrap_workspace_owner` and `recruitos_replace_workspace_users` still configured with `search_path=public, pg_temp` in the connected database. PR #115 contains an unapplied migration that changes them to `pg_catalog, public, pg_temp`; verify that migration in disposable staging before any rollout.
- [ ] Re-run Supabase security and performance advisors after policy/schema changes.

## Remaining migration and release work

- [ ] Move private document storage and encryption/key handling to a production-ready Cloudflare/Supabase design; validate tenant-scoped upload, download and deletion.
- [ ] Move sessions and persistent application data off local/process-only stores where still used by the active API.
- [ ] Verify secrets and bindings in the correct RecruitOS Cloudflare account; never commit secrets.
- [ ] Add production health/readiness checks and structured error logging.
- [ ] Run end-to-end tests for login, roles, client/requirement/candidate workflows, vendor portal, finance, exports and AI boundaries.
- [ ] Validate gated Worker billing entitlements/subscription/AI-ledger routes in isolated staging. Keep `RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED` off until trial/subscription writes use durable cross-isolate atomic RPCs and Cashfree checkout/webhook parity is proven.
- [ ] Verify candidate consent/retention dates and batch consent-withdrawal review in signed-in Node/Worker E2E: canonical leap-day/impossible-date cases, 1–100 unique IDs, all-or-nothing missing/unauthorized document rejection, one document-store write, and privacy-safe deletion audit.
- [ ] Verify transient API retry behavior for 429/502/503/504, capped `Retry-After`, non-retry of 401/4xx, and confirm Worker diagnostics never log query parameters, tokens or file data.
- [ ] Demonstrate backup and restore; retain rollback path.
- [ ] Remove Render services/secrets/configuration only after no production request or scheduled job depends on them.
- [ ] Run final production smoke tests and verify there are no Render API requests in browser/network or Worker logs.

## Release rules

1. Keep changes on a focused branch and open a PR; do not force-push or merge the tenant branch blindly.
2. Use synthetic data for staging and migration tests.
3. Do not apply draft tenant migrations directly to production before reconciliation and staging verification.
4. Do not disable or delete the current Render API until Cloudflare backend parity and rollback have been proven.
5. Keep credentials, service-role keys, candidate CVs and customer exports out of GitHub and chat.

## Key references

- Tenant isolation PR: https://github.com/recruitosapp-collab/RecruitOS/pull/3
- Cloudflare proxy PR: https://github.com/recruitosapp-collab/RecruitOS/pull/4
- Cloudflare proxy recovery notes: `docs/cloudflare-api-proxy-recovery.md`
- Implementation roadmap: `docs/RecruitOS-Implementation-Roadmap.md`
- Live tenant RLS/grant postflight: `supabase/verification/live_tenant_rls_grants_postflight.sql`
- Live tenant RLS/grant postflight procedure: `docs/live-tenant-rls-postflight.md`


## 2026-11-27 owner-directed production source and Cloudflare parity recheck

- [x] Read-only Render service metadata rechecked for the exact `recruitos-api` service in workspace `tea-dbuj5hdg1s2s73c16n20`: service exists, is not suspended, uses Node/`npm run api`, deploys from `main` with auto-deploy off, and the latest inspected live deploy is commit `f39904e4f33bd94b488033fe808fb56ef0f3e59a` from 2026-11-20.
- [ ] Production tenant is **not confirmed**: the connected Render tool does not expose environment-variable reads, so `RECRUITOS_TENANT_ID` could not be compared with `public.agencies.id`. Use the exact service Environment page and follow `docs/production-tenant-reconciliation.md`; do not infer that the agency named RecruitOS is production.
- [x] Read-only Supabase inventory: two agencies; the RecruitOS-labeled agency has 2 stores (9 roles, empty sessions store), 0 memberships, 0 durable sessions and 0 ledger entries; the separately named Preview agency has 5 stores, 1 membership, 7 sessions and 0 ledger entries.
- [x] Read-only private bucket inventory: `recruitos-private-documents` is private and has 0 objects / 0 bytes. This does not inspect Render's local private-document directory.
- [ ] Encrypted Render data export, per-store counts and SHA-256 checksums remain pending; no export was attempted because the production tenant and Render filesystem source are unverified.
- [ ] No production data import, Supabase migration, Cloudflare deployment or traffic change is authorized by this inventory.
- [x] Add a source-extracted route parity regression covering every literal Node API path and dynamic route template; selectively port PR #137's `/api/health` Worker alias and no-upstream GET-only tests into the downstream platform branch.
- [ ] Complete remaining platform-admin controls/details/audit, Cashfree, AI/Gemini and sibling-owned ATS/CRM route parity before enabling their Worker flags or removing the fallback.
- [x] Compute read-only SHA-256 fingerprints for all seven current `workspace_stores.payload` JSONB rows using pgcrypto; these are point-in-time inventory fingerprints only, not an encrypted backup or Render filesystem checksum (see `docs/production-tenant-reconciliation.md`).
- [ ] If Render `RECRUITOS_TENANT_ID` matches the RecruitOS-labeled agency, reconcile its missing `users`, `workspace`, `documents`, `audit-events` and `settings` Supabase store rows against the Render local JSON/private-file source before any initialization; missing rows are not proof of empty production data.
