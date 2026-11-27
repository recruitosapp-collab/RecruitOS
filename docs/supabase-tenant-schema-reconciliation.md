# RecruitOS tenant schema reconciliation plan

Status: **draft — no live database changes made**  
Inspection date: 2026-11-24  
Target: connected Supabase project `RecruitOS`

## Verified live baseline (rechecked 2026-11-24)

The connected RecruitOS Supabase project is healthy (project ref smabksaqfsnycavanyyv, ap-south-1). Migration history currently contains exactly four applied versions: 20261118131529, 20261120093942, 20261120094115, and 20261120095807. The source file for the last recorded migration is not present in this repository branch, so its exact DDL cannot be reconstructed from Git history alone.

Read-only table inspection confirms the existing agency/workspace schema remains active: 1 agency, 2 workspace-store rows, 0 workspace memberships, 1 active Platform Admin allowlist row, and no platform-admin audit/control rows. There are no Supabase development branches available for safe migration validation. The live database has not been modified during this review.

The current project schema is the agency/workspace model, not the registry model expected by this branch. Migration history records `20261120095807_recruitos_tenant_admin_foundation` as applied, but read-only inspection still shows expected tenant registry, membership, and plan tables absent. The source SQL for that recorded migration was not found in this branch.

Existing tables: `agencies`, `workspace_memberships`, `workspace_stores`, `platform_admins`, `platform_admin_audit_events`, `platform_workspace_controls`, `ai_credit_ledger`.

Missing expected tables: `platform_tenants`, `platform_tenant_memberships`, `platform_plans`, `platform_audit_events`.

Baseline counts: 1 agency; configured tenant UUID matches agency ID; 2 workspace-store rows; 0 workspace memberships; 1 active Platform Admin allowlist record; 0 platform-admin audit events and controls.

## Draft migration sequence (not applied)

1. `20261121200000_recruitos_saas_platform_foundation.sql` creates the canonical registry, membership, and plans schema.
2. `20261121200500_recruitos_tenant_registry_reconciliation.sql` adds the compatibility `limits` field to plans, maps agencies preserving UUIDs, maps only UUID-shaped legacy memberships, and converts inactive legacy memberships to the foundation's supported `disabled` state. Email remains nullable for legacy mappings; no synthetic email is created.
3. `20261121210000_atomic_owner_provisioning.sql` adds the provisioning state and owner RPCs.
4. `20261121220000_recruitos_tenant_sessions.sql` adds durable session records and RPCs.
5. `20261121266000_recruitos_tenant_session_membership_guard.sql` hardens session creation with active tenant/membership row locks, future-expiry and digest-binding checks, and a fixed SECURITY DEFINER search path.
6. `20261127080000_recruitos_membership_sync_search_path_hardening.sql` pins the membership synchronization SECURITY DEFINER function to `pg_catalog, pg_temp`, preserves tenant-first then membership row locking, and restricts execution to `service_role`.

All migrations remain review artifacts. No staging database/branch is available; do not apply to production. The vendor invitation migration contained two literal escaped-newline sequences in SQL source; these have been corrected to actual line breaks in the branch. A Node test now guards migration files against this formatting defect.

## Compatibility fixes identified

- Removed the duplicate migration timestamp; reconciliation is now ordered at 20:05 after foundation.
- Reconciliation no longer re-creates foundation tables with incompatible schemas.
- The legacy membership insert now omits email and maps inactive rows to `disabled`, which is allowed by the foundation schema.

## Verification

Run `supabase/verification/tenant_registry_reconciliation.sql` after the registry migrations in disposable non-production. Run `supabase/verification/tenant_session_rpc_postflight.sql` after the durable session guard, and `supabase/verification/tenant_membership_sync_rpc_postflight.sql` after the membership-sync hardening migration. The new membership postflight reads PostgreSQL catalogs only and reports function existence, SECURITY DEFINER/search-path state, role grants, tenant-first lock order, and seat-reservation checks.

## Required before production

Review exact live migration history/source, test in staging, preserve agency IDs and workspace payloads, test owner provisioning concurrency and rollback, test cross-tenant auth/session isolation, verify backups/restore, reconcile Platform Admin allowlist, and separately approve any production migration.

## Durable session RPC hardening (draft)

The follow-up migration `20261121266000_recruitos_tenant_session_membership_guard.sql` is ordered after the current registry/session/vendor migration chain. It does not create or alter tenant registry data. It replaces only the three session RPC definitions and their execution grants.

The upsert RPC locks the active tenant row and active membership row before creating a session. Revocation remains tenant-scoped and available even after membership is disabled. A catalog-only postflight is provided at `supabase/verification/tenant_session_rpc_postflight.sql`.

This migration remains unapplied. There is no isolated Supabase branch available; do not apply it to the connected shared/production project. The next validation gate is a disposable database concurrency test for membership disable versus session upsert, plus digest-rebinding and cross-tenant revocation checks.

## Membership synchronization RPC hardening (draft)

The original `recruitos_sync_tenant_membership` RPC was SECURITY DEFINER with `search_path = public`. The new follow-up migration replaces it with the fixed `pg_catalog, pg_temp` search path and schema-qualified table references. It retains the tenant-row `FOR UPDATE` lock before the membership-row `FOR UPDATE` lock, so concurrent membership changes serialize against the session-upsert RPC's tenant-first `FOR SHARE` locks. Seat-limit accounting continues to include active members and unexpired pending invitations.

The migration also rejects null tenant/user IDs and invalid role/status values before writing. Execute is revoked from PUBLIC, `anon`, and `authenticated`, and granted only to `service_role`. The catalog-only postflight at `supabase/verification/tenant_membership_sync_rpc_postflight.sql` checks the pinned search path, function privileges, lock ordering, and seat guard.

This migration is not applied. Validate the full ordered migration chain in a disposable PostgreSQL/Supabase environment, including two-session membership disable versus session creation, seat-limit races, and cross-tenant membership RPC denial, before considering production use.
