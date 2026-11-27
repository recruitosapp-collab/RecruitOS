# Atomic vendor partner status synchronization and session revocation

Status: draft migration, API integration, and tests prepared; PostgreSQL execution remains pending.

## Gap addressed

The workspace API previously changed a vendor partner, vendor-member rows, tenant vendor memberships, and durable sessions through separate PostgREST requests. A failure between requests could leave a partially synchronized authorization graph. Session revocation was also one RPC call per vendor user, outside the membership updates.

## Transaction boundary

Migration: supabase/migrations/20261127082000_recruitos_vendor_partner_session_revocation.sql

The service-role-only public.recruitos_sync_vendor_partner_access(uuid, text, text) RPC:

1. validates the request tenant, vendor record identifier, and target status;
2. locks the active tenant row FOR UPDATE;
3. locks the partner row selected by both tenant_id and vendor_record_id FOR UPDATE;
4. updates the partner and all member rows within that exact tenant/partner;
5. updates only matching role_code = 'vendor' tenant memberships;
6. requires every vendor member to have its corresponding tenant membership, otherwise the entire transaction rolls back;
7. deletes sessions matching the request tenant and the affected vendor user IDs when suspended or removed.

The lock order is tenant first, then partner, then membership/session writes. Session upsert already locks tenant then membership with FOR SHARE, so suspension's tenant FOR UPDATE serializes against new session creation. Reactivation restores membership state but does not recreate deleted sessions; users must authenticate again.

A vendor record without a cloud partner row returns no result, preserving the previous API behavior. The route verifies the returned tenant, vendor record, status, equal vendor-member/tenant-membership counts, and non-negative revocation count before recording the vendor audit event.

## Files

- server/index.js now calls the single tenant-scoped RPC instead of separate partner/member/tenant-membership updates and per-user session-revocation calls.
- supabase/tests/vendor_partner_session_revocation.sql is a rollback-only two-tenant test. It uses the same app-user UUID and vendor-record identifier in two tenants, suspends only Tenant A, checks Tenant B is unchanged, then reactivates A without restoring the old session.
- supabase/verification/vendor_partner_session_sync_postflight.sql is a read-only catalog query for function existence, SECURITY DEFINER, fixed search path, grants, tenant-first lock order, tenant predicates, and the membership mapping guard.
- server/vendorPartnerSessionRevocation.test.js adds source-contract tests; it is included by the existing node --test server/*.test.js command.

## Disposable staging procedure

Do not apply this migration to the connected shared/production Supabase project. The tenant-registry reconciliation record says no isolated Supabase development branch is available.

1. Provision a disposable non-production PostgreSQL/Supabase project with the same PostgreSQL major version and Supabase roles.
2. Apply the complete ordered tenant registry, durable-session, vendor-invitation, active-membership, pinned membership-sync, membership-disable, and vendor-partner session-revocation migrations.
3. Run psql "$RECRUITOS_DISPOSABLE_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/vendor_partner_session_revocation.sql.
4. Run psql "$RECRUITOS_DISPOSABLE_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/verification/vendor_partner_session_sync_postflight.sql.
5. Require all postflight booleans to be true and retain only redacted migration/version evidence.

## Two-session concurrency drill

Suspension wins: Connection A begins a transaction and calls the vendor sync RPC with suspended, keeping the transaction open. Connection B calls recruitos_upsert_tenant_session for the same tenant/user and must wait on the tenant lock. Commit A; B must then fail the active-membership check. Verify no session remains.

Session creation wins: Connection B begins a transaction, calls recruitos_upsert_tenant_session, and keeps it open. Connection A calls the vendor sync RPC with suspended and must wait on the tenant lock. Commit B; A must then disable the vendor memberships and delete the newly committed session. Verify no session remains in that tenant and a same-user session in another tenant is unchanged.

## Explicit limitations

- The migration, SQL regression script, and postflight are review artifacts; none has been applied or executed against PostgreSQL.
- The workspace JSON write occurs before the Supabase RPC and cannot participate in the same PostgreSQL transaction. If the RPC fails, the agency vendor record status is already saved; vendor authentication remains fail-closed because request-time authorization also requires the workspace vendor record to be active. The API returns 503 and no success audit is written.
- This does not prove live RLS policies, Supabase migration compatibility, multi-instance Worker behavior, backup restore correctness, or production readiness.
- No shared/production database, deployment, Render service, secrets, customer data, or backups were changed.

## Dependency

This draft is stacked on PR #111, which is stacked on PR #108, PR #105, and tenant-isolation foundation PR #3. Review and validate the complete parent chain in order; do not merge this change independently.
