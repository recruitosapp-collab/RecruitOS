# RecruitOS tenant registry migration preflight

Status: read-only validation artifact. No migration is applied by this script.

## Purpose

Use `supabase/verification/tenant_registry_preflight.sql` to inspect the current schema before applying the draft tenant-registry migration sequence. It checks the legacy source tables, the expected registry/session tables and columns, RLS state, direct table privileges for browser roles, service-role table access, and visibility of Supabase migration history.

The script uses catalog and information-schema reads only. It does not create objects, alter schema, change grants, insert/update/delete rows, or execute application RPCs.

## Safe execution

1. Open the intended **isolated, non-production Supabase project**.
2. Open SQL Editor and run the complete preflight file.
3. Save the result grid with the project ref and check date in the engineering change record. Do not include keys or tokens.
4. Review every `FAIL` before applying anything. `NOT_READY` means the relevant registry/session migration has not created that object yet; it is not proof that the migration is safe.
5. `NOT_VERIFIABLE` for migration history means the current SQL role cannot see `supabase_migrations.schema_migrations`; verify migration versions through the Supabase migration history UI/CLI.
6. Only after the exact migration source and order have been reviewed, apply the draft migrations to the isolated project, rerun this preflight, and then run `tenant_registry_reconciliation.sql` for post-migration data-mapping checks.

## Expected objects

The target registry contract follows these draft migrations on the tenant-isolation workstream:

- `20261121200000_recruitos_saas_platform_foundation.sql`
- `20261121200500_recruitos_tenant_registry_reconciliation.sql`
- `20261121210000_atomic_owner_provisioning.sql`
- `20261121220000_recruitos_tenant_sessions.sql`

The preflight expects `platform_tenant_memberships.email` to be nullable after reconciliation, because legacy workspace membership rows do not guarantee an email value. It also expects the compatibility `platform_plans.limits` JSONB column added by reconciliation.

## Interpretation and limitations

- `PASS`: the inspected catalog property matches the expected contract.
- `FAIL`: a required legacy table/column is absent, a column contract differs, RLS is disabled, client-role table privileges remain, or service-role access is missing.
- `NOT_READY`: a registry/session object expected from the draft migration sequence is not present yet.
- `AVAILABLE`: the migration history relation is visible.
- `NOT_VERIFIABLE`: the migration history relation is not visible to the SQL role.

This is a schema/privilege preflight, not a tenant-isolation proof. It does not verify RLS policy predicates, cross-tenant application authorization, RPC locking/idempotency, session replay behavior, or backup restoration. Those require the post-migration SQL verification plus application-level two-tenant and multi-instance tests.

## Safety boundary

Do not run draft migrations against the shared or production database. No staging Supabase branch/project is currently available in the recorded project assessment, and no production schema change is authorized by this preflight.
