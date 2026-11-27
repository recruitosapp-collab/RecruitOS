# Live tenant-table RLS and grant postflight

Scope: RecruitOS only.

## Purpose

The current launch checklist records seven public tables with RLS enabled and no policies. That state is only safe for the current Worker/service-role architecture if browser roles have no direct table privileges and the server-side role can bypass RLS as intended.

`supabase/verification/live_tenant_rls_grants_postflight.sql` is a read-only catalog query for those seven currently recorded tables:

- `agencies`
- `workspace_stores`
- `ai_credit_ledger`
- `workspace_memberships`
- `platform_admins`
- `platform_admin_audit_events`
- `platform_workspace_controls`

It reads PostgreSQL catalogs and privilege metadata only. It does not read application rows, inspect secret values, change grants, alter schema, or apply migrations.

## Safe execution

1. Do not run this as a substitute for the tenant-registry migration preflight.
2. Use only a disposable, non-production Supabase project that reflects the exact migration chain being reviewed.
3. Open the Supabase SQL editor using a read-only database role with permission to inspect the relevant catalogs and effective privileges.
4. Run the complete SQL file without editing the expected table list.
5. Save the seven-row output with the project reference and execution timestamp; do not include API keys, JWTs, customer rows, or personal data.
6. Compare the service-role privilege columns with the actual Worker routes enabled in that environment.
7. Repeat after any migration that changes RLS, table grants, roles, policies, or service-role access.

If an isolated project is not available, keep this as a prepared manual validation step. Do not apply migrations or use a shared/production database as a substitute.

## Result interpretation

- `PASS`: the table exists, RLS is enabled, the `anon` and `authenticated` roles have no effective table privilege across the checked operations, and `service_role` has `BYPASSRLS`.
- `FAIL`: RLS is disabled, a browser role has an effective table privilege, or the server role cannot bypass RLS.
- `REVIEW`: a policy targets `PUBLIC`, `anon`, or `authenticated`. Review it even when direct table grants are absent; a policy alone does not grant SQL privileges.
- `NOT_READY`: an expected table or required database role is missing.

The query also reports the effective `service_role` privileges for SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES and TRIGGER. These values must be reviewed against the operations required by the enabled API routes; the postflight intentionally does not assume every table needs every operation.

## Security boundary and limitations

This postflight is not proof of tenant isolation. Supabase `service_role` normally bypasses RLS, so Worker code and every security-sensitive RPC must still enforce request-scoped tenant identity and authorization. The query does not inspect RPC bodies, membership predicates, session revocation, advisory locks, or cross-tenant behavior.

The current live schema mismatch remains a separate blocker: `platform_tenants`, `platform_tenant_memberships` and `platform_plans` are not part of the seven-table live inventory recorded in `docs/Online-Launch-Checklist.md`. Use the dedicated tenant-registry preflight/reconciliation plan before considering that schema ready.

No migration is included in this increment and no database has been modified.
