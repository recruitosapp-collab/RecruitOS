# RecruitOS Platform Database Postflight

This is a read-only catalog audit for the RecruitOS Platform Foundation. Run it before enabling tenant-backed Worker routes in a genuinely isolated Preview database.

## Run

Execute the single query in [`scripts/platform-foundation-postflight.sql`](../scripts/platform-foundation-postflight.sql) using the Supabase SQL editor or a read-only database session.

The query reads PostgreSQL catalogs only. It does not read application rows, execute RecruitOS RPCs, or change schema, grants, policies, or data. It reports:

- Public tables: RLS enabled, FORCE RLS, policy count, and SELECT/INSERT/UPDATE privileges for `anon`, `authenticated`, and `service_role`.
- Public SECURITY DEFINER functions: configured search path and EXECUTE privileges for the same roles.
- Role-level RLS bypass and public-schema CREATE/USAGE privileges.

The repository test `server/platformFoundationPostflightSql.test.js` guards the query's read-only shape and required catalog checks.

## Live RecruitOS snapshot — 2026-12-01

Read-only execution against project `smabksaqfsnycavanyyv` returned 17 audit rows:

| Object class | Count |
|---|---:|
| Public tables | 8 |
| SECURITY DEFINER functions | 6 |
| Roles | 3 |

All eight public tables had RLS enabled, zero policies, and FORCE RLS disabled. The checked direct SELECT/INSERT/UPDATE privileges were false for both `anon` and `authenticated`. `service_role` has BYPASSRLS=true and the checked table privileges vary by table. `anon`, `authenticated`, and `service_role` have no CREATE privilege on the public schema.

Two legacy Cashfree SECURITY DEFINER functions still have `search_path=public`:

- `public.recruitos_add_cashfree_pending_payment(uuid,jsonb)`
- `public.recruitos_finalize_cashfree_payment(uuid,text,text,timestamptz,jsonb,jsonb)`

Both deny EXECUTE to `anon` and `authenticated` and grant it to `service_role`. The source-only hardening migration is not applied.

The catalog also reports `public.rls_auto_enable()` with `search_path=pg_catalog`, no EXECUTE for the three checked roles, and no non-internal trigger reference in the current database. Do not remove it without a separate ownership/extension audit.

## Interpretation and release gates

- RLS enabled with zero policies is not proof of tenant isolation.
- `service_role` bypasses RLS, so every Worker repository operation and SECURITY DEFINER RPC still needs explicit tenant and owner predicates.
- A different Preview tenant UUID does not isolate a shared Supabase project.
- Do not apply migrations, change RLS, or run write-capable E2E on the shared RecruitOS project.
- Repeat this audit on a genuinely isolated Preview database, then run two-tenant authorization tests, backup/restore and rollback checks before enabling gated routes.

No Production or shared database writes were made for this snapshot. New spend: **$0**.
