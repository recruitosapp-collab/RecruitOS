# RecruitOS Production Launch and Render-to-Cloudflare Migration Plan

Last source audit: 2026-11-29. Scope: RecruitOS only.

## Current state

- `main` is the sole Production branch; the Production Worker is `recruitos`.
- All new integration work goes only to `codex/recruitos-clean-consolidation-20261129`. The old PR #188 branch is not receiving new commits.
- The stable Preview Worker is `recruitos-platform-preview` at https://recruitos-platform-preview.recruitos-app.workers.dev/.
- Worker architecture has one dispatcher, one canonical route registry and eight native route families.
- Native Worker coverage is 24/43 explicit Node method/path combinations. The remaining 19 are Platform Admin (9), backup/restore (2), billing/Cashfree (6) and AI models/generation (2).
- The Worker has no hard-coded Render origin. A guarded legacy fallback remains for unported routes only when an explicit HTTPS `RECRUITOS_API_ORIGIN` and exact `RECRUITOS_API_ORIGIN_ALLOWED_HOST` are configured.
- Render `recruitos-api` (`srv-dbuut5jl550s73bocf9g`) remains active as standby. It must remain available until Preview acceptance and rollback are proven.
- Full repository tests/build/lint and live Preview deployment have not yet been verified in this run. Do not treat source-level tests or configuration as deployment evidence.

## Target architecture

One RecruitOS SaaS, one login/workspace and one backend architecture:

- Cloudflare Workers: frontend delivery, API handlers, authentication/session middleware and server-side business logic.
- Supabase: PostgreSQL business data, tenant-scoped sessions, RLS/grants and encrypted private object storage.
- GitHub: `main` as Production; the one clean consolidation branch as the only integration target; reviewed release to Production after acceptance.
- Render: temporary standby/rollback only; remove after parity, live Worker tests and rollback verification.

Recruitment CRM, clients/vendors/recruiters, candidate pipeline, interviews/AI, documents, billing/collections, reports and admin remain modules in one integrated workspace.

## Work sequence and release gates

### 1. Finish the clean consolidation

- Selectively port only compatible changes from PR #188 and dependency successors.
- Preserve the stronger owner-verification wrapper rather than the older direct `recruitos_assert_integration_owner` preflight call.
- Keep export snapshot consistency, attachment resumability, Cashfree webhook validation and webhook claim finalization when already present; avoid duplicate implementations.
- Finish the 19 remaining Node route combinations, keeping one handler per route family.

Gate: exact ancestry and source diff reviewed; one route registry/dispatcher; focused tests pass.

### 2. Reconcile database and identity

- Compare every checked-in migration with a disposable Preview PostgreSQL database.
- Validate migration ordering, RLS, grants, same-transaction owner checks, concurrent owner revocation and rollback.
- Validate existing password compatibility, session migration/revocation and tenant membership isolation.
- Never apply draft migrations to Production during Preview work.

Gate: two synthetic tenants cannot read or mutate each other's data; auth and owner revocation tests pass against PostgreSQL.

### 3. Complete storage, imports/exports and billing

- Verify encrypted Supabase Storage upload, read, replacement, delete and recovery.
- Verify document metadata/storage compensation and ambiguous-write reconciliation.
- Verify resumable private attachments and data-migration rollback.
- Verify export snapshot consistency, CSV/XLSX formula safety and round-trip import.
- Verify Cashfree sandbox checkout/webhook idempotency and billing/AI credit ledger reconciliation; no real payment/webhook.

Gate: all workflows pass against isolated Preview data and sandbox providers.

### 4. Deploy and test the stable Preview

- Inspect existing Preview bindings before requesting any missing Preview-only credential.
- Build the complete frontend `dist/` and exact Worker modules from the canonical branch.
- Deploy only to the existing `recruitos-platform-preview` Worker.
- Verify homepage, edge health, API health, configuration diagnostics, login, two-tenant isolation, CRUD, documents, imports/exports, billing test mode and frontend E2E.

Gate: live Preview behavior verified, not merely source configuration.

### 5. Production release and Render removal

- Keep Production branch `main`; require explicit release approval.
- Verify Production data/auth parity and a rollback path before changing Production traffic.
- Disable the legacy fallback in controlled stages only after every required API route is native and staging acceptance passes.
- Rehearse rollback to Render while the service remains active.
- Confirm no Worker traffic, scheduled jobs or background tasks depend on Render.
- Only then propose the exact Render shutdown sequence and execute it through the approved release process.

Gate: no customer data loss, auth/session parity, all core E2E pass, rollback verified, and zero Render dependency observed.

## Release safety boundaries

- Do not modify Production Worker `recruitos`, Production DB, DNS or traffic before Preview gates pass.
- Do not copy Production/customer data to Preview.
- Do not send real Cashfree payments or webhooks.
- Do not suspend, delete or reconfigure Render before rollback evidence.
- Do not use another project's Cloudflare connection or secrets.
- Never put secret values in source or chat.
