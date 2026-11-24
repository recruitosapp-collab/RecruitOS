# RecruitOS Production Launch and Render-to-Cloudflare Migration Plan

Last verified: 2026-11-24. Scope: RecruitOS only.

## Current state

- The repository is `recruitosapp-collab/RecruitOS`.
- The front end is built with Vite/React and served by the Cloudflare Worker `recruitos` through its `ASSETS` binding.
- The Worker proxies `/api` and `/api/*` to an upstream API. The current source still falls back to `https://recruitos-api.onrender.com`; backend hosting has not migrated off Render.
- Cloudflare Worker API proxy fix PR #4 is merged. It added regression tests, CI coverage and a manually gated deployment workflow.
- Supabase RecruitOS is ACTIVE_HEALTHY in Mumbai. Four migrations are recorded as applied and seven public tables are present.
- The live database has a tenant-schema mismatch: PR #3 reports that the expected `platform_tenants`, `platform_tenant_memberships` and `platform_plans` registry tables are absent despite a tenant-admin foundation migration being recorded.
- PR #3 contains substantial tenant, durable-session and vendor portal code, but is open/draft. Its own description states that migrations remain unapplied and real PostgreSQL/staging validation is incomplete.
- Supabase Security Advisor reports RLS enabled without policies on the seven public tables. Confirm intended service-role-only grants and application authorization before exposure.
- No production data migration or Render service deletion is authorized by this plan.

## Target architecture

- Cloudflare Workers: frontend delivery, API handlers, authentication/session middleware and server-side business logic.
- Supabase: PostgreSQL business data, validated Auth integration and private object storage, with tenant-aware access controls.
- GitHub: source of truth, pull-request CI, reviewed release branches and controlled deployments.
- Render: no production dependency after parity, migration, smoke tests and rollback verification are complete.

## Work sequence and release gates

### 1. Stabilize source and branches

- Keep work on focused branches and run tests, build and lint on every PR.
- Review PR #3 against current `main`; do not merge its highly diverged branch wholesale.
- Reconcile schema and API assumptions before accepting tenant implementation.
- Keep credentials, service-role keys, real CVs and workspace exports out of Git.

Gate: clean diff, passing CI, documented migration plan and reviewable PR boundaries.

### 2. Complete backend migration to Cloudflare

- Inventory every Node API route, middleware, local-file persistence operation, session store, upload/download handler and scheduled/background task.
- Port routes to Cloudflare Workers-compatible modules and replace Node-only runtime dependencies.
- Replace local JSON/process memory persistence with durable, tenant-scoped Supabase operations.
- Move private documents to a reviewed storage and encryption/key-management design.
- Add Worker bindings/secrets and explicit production API routing.
- Remove the hard-coded Render origin fallback only after all required API routes exist on Cloudflare.
- Update release preflight and post-deploy checks to validate the Cloudflare backend, not Render.

Gate: API contract tests pass; no production API request depends on Render; login, setup status, health and core workflows return expected JSON.

### 3. Reconcile Supabase and tenant security

- Compare all applied migration versions with the actual live schema.
- Review PR #3 draft migrations against the live schema and apply first to a non-production database.
- Validate tenant registry, membership, owner provisioning, durable sessions and vendor lifecycle against real PostgreSQL.
- Test concurrent operations, session revocation, invitation expiry/reuse, duplicate candidate prevention and cross-tenant/vendor access.
- Review RLS, grants, service-role boundaries and Supabase advisors. Do not rely on RLS being enabled alone.
- Re-run security/performance advisors after changes.

Gate: migration history matches schema; all required policies/grants are reviewed; multi-tenant isolation tests pass against PostgreSQL, not only mocks.

### 4. Production reliability

- Add health/readiness checks, structured logs and actionable error handling.
- Demonstrate backup and restore, including private documents and encryption key recovery.
- Verify upload/download/delete authorization and retention handling.
- Run end-to-end tests for login, roles, clients, requirements, candidates, interviews, offers, placements, vendor portal, finance, exports and AI safeguards.
- Document rollback and release approval.

Gate: staging checklist passes with synthetic data and restore is demonstrated.

### 5. Remove Render

Only after all gates pass:
- Confirm Worker traffic and background tasks no longer call Render.
- Search source, workflow files, secrets and deployed configuration for Render origins/service identifiers.
- Remove Render preflight steps and stale environment variables.
- Keep the Render service available during a defined rollback window; disable/delete it only after the owner-approved cutover and no-traffic verification.

## Safety boundaries

- Do not replace the Render URL with a guessed Worker URL.
- Do not delete or disable the current Render service before Cloudflare backend parity and rollback are proven.
- Do not apply PR #3 draft migrations directly to production before reconciliation and staging validation.
- Do not merge PR #3 wholesale.
- Use synthetic data in staging. Do not copy local candidate/client data without explicit migration approval.
- No paid resources, DNS changes, or destructive production actions are implied by this plan.

## Source references

- PR #3 tenant isolation: https://github.com/recruitosapp-collab/RecruitOS/pull/3
- PR #4 Cloudflare proxy: https://github.com/recruitosapp-collab/RecruitOS/pull/4
- Online launch checklist: `docs/Online-Launch-Checklist.md`
- Proxy/migration notes: `docs/cloudflare-api-proxy-recovery.md`
