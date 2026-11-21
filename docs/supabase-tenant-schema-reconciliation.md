# RecruitOS tenant schema reconciliation plan

Status: **draft — no live database changes made**  
Inspection date: 2026-11-21  
Target: connected Supabase project `RecruitOS`

## Verified live baseline

The current project schema is the agency/workspace model, not the registry model expected by the tenant-isolation branch. Supabase migration history records `20261120095807_recruitos_tenant_admin_foundation` as applied, but read-only inspection still shows that the tenant registry, membership, and plan tables are absent. The corresponding SQL source was not found in the current branch path, so the migration's exact intended effects need source reconciliation rather than assumptions.

Existing tables:
- `agencies`
- `workspace_memberships`
- `workspace_stores`
- `platform_admins`
- `platform_admin_audit_events`
- `platform_workspace_controls`
- `ai_credit_ledger`

Missing tables required by the branch (despite the applied foundation migration history entry):
- `platform_tenants`
- `platform_tenant_memberships`
- `platform_plans`
- `platform_audit_events`

Read-only baseline checks:
- One agency exists.
- The configured legacy tenant UUID matches that agency's ID.
- Two `workspace_stores` rows exist under that tenant.
- No `workspace_memberships` rows exist.
- One active `platform_admins` allowlist record exists.
- `platform_admin_audit_events` and `platform_workspace_controls` currently contain zero rows.

Do not run the tenant provisioning migration against this schema until its prerequisite registry tables exist.

A draft additive migration has now been added at `supabase/migrations/20261121200000_recruitos_tenant_registry_reconciliation.sql`. It creates the plan/tenant/membership tables, seeds the Free plan, maps agencies by preserving IDs, maps UUID-shaped legacy memberships only, and restricts access to the service role. The following owner-provisioning RPC migration is timestamped after it. This migration has **not** been applied or validated against a staging database; it is a review artifact, not an approved deployment. A read-only verification script is also available at `supabase/verification/tenant_registry_reconciliation.sql` to check agency/store/plan/membership mappings, RLS, and grants after staging.

## Recommended reconciliation

1. **Preserve tenant identity.** Create the registry row using the existing `agencies.id` as `platform_tenants.id`, so current `workspace_stores.tenant_id` values continue to resolve without rewriting user/workspace data.
2. **Plans.** Add `platform_plans` with a unique plan code and active flag. Seed only the agreed Free plan initially; do not invent paid plan entitlements/pricing during the migration.
3. **Tenant registry.** Create `platform_tenants` with name, unique slug, plan code, billing email, status, created-by admin email, and timestamps. Map the existing agency to an active tenant; preserve its UUID.
4. **Memberships.** Create `platform_tenant_memberships` with tenant ID, app-user ID, email, role code, status, and a tenant/user uniqueness constraint. Map existing `workspace_memberships` rows. Current count is zero, but migration must be repeatable and verify counts.
5. **Audit compatibility.** Prefer adapting API writes to the existing append-only `platform_admin_audit_events` schema (actor, action, entity type/id, target tenant, details) rather than silently introducing a second audit stream. If a new `platform_audit_events` table is retained, explicitly document why and provide a migration/compatibility mapping.
6. **RPCs.** Add begin/reserve, finalize-owner, and cancel-provisioning RPCs only after registry/membership tables exist. Finalization must row-lock the tenant, require `provisioning`, insert exactly one active owner membership, and activate the tenant in the same transaction.
7. **Security.** Keep the new registry, membership, plan, and audit tables RLS-enabled with no public policies; grant the server service role only. Verify the secret key is server-only and every API query includes tenant filters.
8. **Admin allowlist.** Reconcile the existing `platform_admins` table with the API's `RECRUITOS_PLATFORM_ADMIN_EMAILS` allowlist. Define one authoritative source and revocation behavior before onboarding.
9. **Staging validation.** There is currently no Supabase development branch. Create/choose a non-production environment only after its cost and setup are understood. Run migrations there, seed fake tenants, test owner provisioning concurrency/rollback/recovery, cross-tenant access, and data-preservation queries.
10. **Production gate.** Review the migration diff, backup/restore plan, RLS/grants, test evidence, and rollback plan. Production migration must be a separate explicit action.

## Verification queries (read-only)

Before migration:
- Count agencies, workspace stores, workspace memberships, active platform admins.
- Confirm the existing configured tenant ID maps to the agency row.
- Record current tenant/store counts and backup status.

After staging migration:
- Verify each existing agency maps to one active platform tenant.
- Verify every existing store row retains its tenant ID and payload.
- Verify membership counts and role mappings.
- Verify no duplicate slugs or plan references.
- Verify registry and audit tables are inaccessible to anon/authenticated and available only to service-role server calls.
- Verify owner provisioning creates membership and activates the tenant atomically; failure leaves no owner record and returns tenant to pending (or produces a documented recovery state).

## Current blockers

- Migration history contains a foundation migration record, but expected registry tables are absent; inspect/reconcile the migration source and live schema drift.
- The recorded foundation migration's SQL source/path remains unavailable in the current branch; the new additive reconciliation draft must be reviewed against the live schema and migration history before staging.
- No staging Supabase branch is currently available.
- Cross-instance auth/session cache consistency is not solved.
- No migration was applied and no production data was changed during this investigation.
