# RecruitOS tenant registry migration preflight

Status: read-only validation artifacts. No migration is applied by either script.

## Purpose

Use `supabase/verification/tenant_registry_preflight.sql` to inspect the current schema before applying the draft tenant-registry migration sequence. It checks the legacy source tables, the expected registry/session tables and columns, RLS state, direct table privileges for browser roles, service-role table access, and visibility of Supabase migration history.

Use `supabase/verification/tenant_registry_data_preflight.sql` to inspect legacy rows that the reconciliation migration could skip, collapse, or downgrade. It checks orphaned workspace-store and membership tenant IDs, duplicate mappable membership keys, non-UUID user IDs, fallback role mappings, and non-active membership statuses.

The schema and data preflight scripts are single read-only queries. They do not create objects, alter schema, change grants, insert/update/delete rows, or execute application RPCs. The postflight script is also a single read-only catalog query and checks the security configuration after the reviewed migrations have been applied.

## Safe execution

1. Open the intended **isolated, non-production Supabase project**.
2. Run the complete `tenant_registry_preflight.sql` first. Do not run the data query unless its required legacy source tables and columns are reported as `PASS`.
3. Run the complete `tenant_registry_data_preflight.sql` and save the result grid with the project ref and check date in the engineering change record. Do not include keys or tokens.
4. Resolve every `FAIL`. In particular, orphaned workspace stores/memberships and duplicate mappable membership keys mean the registry migration could lose or nondeterministically collapse source rows.
5. Resolve every `REVIEW_REQUIRED` result with an explicit mapping decision. The current reconciliation migration skips non-UUID user IDs, maps unrecognized roles to `recruiter`, and maps every non-`active` membership status to `disabled`; do not treat these transformations as implicitly approved.
6. Review every schema-preflight `FAIL` before applying anything. `NOT_READY` means the relevant registry/session migration has not created that object yet; it is not proof that the migration is safe.
7. `NOT_VERIFIABLE` for migration history means the current SQL role cannot see `supabase_migrations.schema_migrations`; verify applied versions through the Supabase migration history UI/CLI.
8. Only after the exact migration source and order have been reviewed and all data findings have an approved disposition, apply the draft migrations to the isolated project, rerun the schema preflight, and then run `tenant_registry_reconciliation.sql` for post-migration data-mapping checks.\n9. Run `tenant_registry_security_postflight.sql`. Every RLS, client-policy, and RPC check must be `PASS`; any `FAIL` or `NOT_READY` blocks enabling tenant-backed Worker routes.

## Expected objects

The target registry contract follows these draft migrations on the tenant-isolation workstream:

- `20261121200000_recruitos_saas_platform_foundation.sql`
- `20261121200500_recruitos_tenant_registry_reconciliation.sql`
- `20261121210000_atomic_owner_provisioning.sql`
- `20261121220000_recruitos_tenant_sessions.sql`

The schema preflight expects `platform_tenant_memberships.email` to be nullable after reconciliation, because legacy workspace membership rows do not guarantee an email value. It also expects the compatibility `platform_plans.limits` JSONB column added by reconciliation.

## Interpretation and limitations

Schema preflight statuses:

- `PASS`: the inspected catalog property matches the expected contract.
- `FAIL`: a required legacy table/column is absent, a column contract differs, RLS is disabled, client-role table privileges remain, or service-role access is missing.
- `NOT_READY`: a registry/session object expected from the draft migration sequence is not present yet.
- `AVAILABLE`: the migration history relation is visible.
- `NOT_VERIFIABLE`: the migration history relation is not visible to the SQL role.

Data preflight statuses:

- `PASS`: no rows were found for that mapping hazard.
- `FAIL`: one or more source rows/groups could be orphaned or nondeterministically collapsed by the current reconciliation SQL.
- `REVIEW_REQUIRED`: one or more source rows use an intentionally lossy mapping that requires an explicit, recorded decision.

These are migration preflights, not tenant-isolation proofs. They do not verify RLS policy predicates, cross-tenant application authorization, RPC locking/idempotency, session replay behavior, or backup restoration. Those require post-migration SQL verification plus application-level two-tenant and multi-instance tests.

## Safety boundary

Do not run draft migrations against the shared or production database. No isolated staging Supabase branch/project is available in the recorded project assessment, and no production schema change is authorized by these preflights.


## Post-migration security postflight

Run `supabase/verification/tenant_registry_security_postflight.sql` only after the complete tenant-registry, invitation, owner-provisioning, and durable-session migration chain has been applied to an isolated, non-production Supabase project.

The single read-only catalog query checks:

- RLS is enabled on the legacy workspace tables and tenant registry/session tables.
- No RLS policy targets `PUBLIC`, `anon`, or `authenticated` on those server-only tables.
- The owner-provisioning, durable-session, membership-sync, invitation, and tenant-admin RPCs exist.
- Every matching RPC overload is `SECURITY DEFINER` and pins `search_path` to `public` (optionally with `pg_temp`).
- Browser roles have no `EXECUTE` grant, while `service_role` has an explicit `EXECUTE` grant.

Interpretation:

- `PASS`: the catalog property matches the server-only migration contract.
- `FAIL`: an existing object violates the expected RLS/policy/RPC security contract.
- `NOT_READY`: an expected table or RPC is not present yet; this is not a pass.

This postflight verifies database object configuration, not row-level tenant predicates or the application request context. The Worker uses the Supabase service role, which bypasses RLS; therefore every storage request must still apply the authenticated request's `tenant_id`, and cross-tenant API/session tests plus real PostgreSQL concurrency tests remain mandatory. The query does not prove those runtime properties.

Do not use this script as permission to apply migrations to a shared or production database. Save the isolated project's check output with the migration review record; do not include credentials or tokens.
