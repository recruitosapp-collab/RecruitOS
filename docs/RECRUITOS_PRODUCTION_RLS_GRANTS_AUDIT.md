# RecruitOS Production RLS and Grants Read-Only Audit

Audit date: 2026-12-07
Repository: `recruitosapp-collab/RecruitOS`
Project: RecruitOS Production (`smabksaqfsnycavanyyv`)
Method: read-only PostgreSQL catalog queries through the Supabase connection. No SQL writes, migrations, grants, policies or data were changed.

## Scope

This audit checks the eight public tables reported by the Supabase Security Advisor as RLS-enabled without policies. It inspects direct table privileges for `anon`, `authenticated` and `service_role`, RLS flags and policy counts. It also inventories public SECURITY DEFINER functions, their fixed function settings and direct EXECUTE privileges, plus CREATE privilege on the public schema.

This is a bounded catalog review, not a complete application authorization or penetration test.

## Table access results

All eight tables have RLS enabled, RLS is not forced, and policy count is zero:

- `agencies`
- `ai_credit_ledger`
- `platform_admin_audit_events`
- `platform_admins`
- `platform_workspace_controls`
- `recruitos_sessions`
- `workspace_memberships`
- `workspace_stores`

For every one of these eight tables, direct `SELECT`, `INSERT`, `UPDATE` and `DELETE` privileges are false for both `anon` and `authenticated`. The catalog query therefore did not find direct table grants to either client role on these tables.

The `service_role` has table privileges, with narrower exceptions:

| Table | service_role privileges observed |
|---|---|
| `agencies` | SELECT, INSERT, UPDATE, DELETE |
| `ai_credit_ledger` | SELECT, INSERT |
| `platform_admin_audit_events` | SELECT, INSERT |
| `platform_admins` | SELECT, INSERT, UPDATE, DELETE |
| `platform_workspace_controls` | SELECT, INSERT, UPDATE |
| `recruitos_sessions` | SELECT, INSERT, UPDATE, DELETE |
| `workspace_memberships` | SELECT, INSERT, UPDATE, DELETE |
| `workspace_stores` | SELECT, INSERT, UPDATE, DELETE |

RLS is not forced on these tables. Service-role access is privileged and must remain behind the Worker/server authorization boundary. Do not treat the absence of client-role table grants as proof that every API path is safe.

## SECURITY DEFINER function inventory

The read-only catalog query returned these public SECURITY DEFINER functions:

| Function | Fixed search_path | anon EXECUTE | authenticated EXECUTE | service_role EXECUTE |
|---|---|---:|---:|---:|
| `recruitos_add_cashfree_pending_payment` | `public` | No | No | Yes |
| `recruitos_bootstrap_workspace_owner` | `public, pg_temp` | No | No | Yes |
| `recruitos_bootstrap_workspace_owner_with_audit` | `public, pg_temp` | No | No | Yes |
| `recruitos_finalize_cashfree_payment` | `public` | No | No | Yes |
| `recruitos_replace_workspace_users` | `public, pg_temp` | No | No | Yes |
| `rls_auto_enable` | `pg_catalog` | No | No | No |

The public schema CREATE privilege query returned false for `anon`, `authenticated` and `service_role`. USAGE was true for those roles. This reduces one class of object-shadowing risk, but does not replace function-body review, ownership review, extension/operator resolution review or checks of other schemas.

## Interpretation

- The eight Advisor findings are confirmed as RLS enabled with zero policies.
- The inspected client roles also have no direct table DML privileges on those eight tables. These findings are not, by themselves, evidence that anon/authenticated can directly read or write these tables.
- The Worker uses privileged server-side access. Every endpoint must enforce authentication, tenant/workspace authorization, membership status, ownership and operation-specific constraints before invoking service-role queries or SECURITY DEFINER RPCs.
- RLS not forced means table owners and privileged roles can bypass RLS. Do not add broad policies or force RLS without reviewing the migration chain and all server-side access paths.
- Two payment SECURITY DEFINER functions use `search_path=public` rather than including `pg_temp`. The public schema CREATE privilege is false for the inspected API roles, but function bodies and object references still require source-level review before changing their configuration.
- `rls_auto_enable` is not executable by the three inspected API roles; its owner/administrative invocation path still needs source and migration review.

## Remaining checks before any remediation

1. Inspect exact migration SQL bodies and function definitions from the pinned RecruitOS source history.
2. Review every Worker/API caller of the service-role tables and RPCs, including tenant ID derivation and membership revalidation.
3. Inspect inherited role memberships, default privileges, views/materialized views, triggers and all non-public schemas.
4. Add negative/positive authorization tests in an isolated disposable database; never use shared Production/Stable Preview for write tests.
5. Propose least-privilege policy/grant changes only after full route parity and migration replay/rollback are proven.

## Explicit non-actions

- No Production or Development database writes or migrations.
- No grants, policies, functions, schemas or data changed.
- No Worker, DNS, route, deployment or secret changes.
- No credentials or secret values retrieved.
- No paid resources created.
