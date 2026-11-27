# Atomic durable-session revocation on tenant membership disable

Status: draft migration and tests prepared; not applied or runtime-validated.

## Scope

Migration:

- \`supabase/migrations/20261127081000_recruitos_membership_disable_revokes_sessions.sql\`

It replaces the existing \`public.recruitos_sync_tenant_membership(uuid, uuid, text, text, text)\` function after the pinned-search-path migration. When \`p_status = 'disabled'\`, the same database transaction:

1. locks the tenant row with \`FOR UPDATE\`;
2. locks the exact \`(tenant_id, app_user_id)\` membership row with \`FOR UPDATE\`;
3. writes the disabled membership state;
4. deletes durable sessions matching both the same tenant and app-user IDs;
5. returns the updated membership.

The function retains \`SECURITY DEFINER\`, \`search_path = pg_catalog, pg_temp\`, schema-qualified application tables, the tenant-first lock order, active-seat plus pending-invitation accounting, and service-role-only EXECUTE grants. Repeated disable calls are idempotent and also clean any stale session rows for that tenant/user pair.

## Why this closes a gap

The existing Worker/Node request middleware rechecks active tenant membership before tenant-scoped handlers run, so a disabled membership is denied even if a stale session row remains. However, the membership-sync RPC previously changed membership state without itself deleting durable sessions. Application-side revocation can be cache-dependent or can fail after membership has already been changed.

This follow-up moves durable cleanup into the membership mutation transaction. It also makes the race with session creation deterministic:

- Session creation takes compatible \`FOR SHARE\` locks on tenant then membership before inserting.
- Membership disable takes \`FOR UPDATE\` locks in the same tenant-then-membership order.
- If session creation wins first, disable waits, then deletes the newly committed session.
- If disable wins first, session creation waits, observes the disabled membership, and fails with the existing active-membership error.

## Files and checks

- \`supabase/verification/tenant_membership_session_revocation_postflight.sql\` is catalog-only and read-only. It checks function existence, SECURITY DEFINER, pinned search path, PUBLIC/browser-role denial, service-role execution, lock order, seat accounting, and the tenant/user-scoped session delete.
- \`supabase/tests/tenant_membership_session_revocation.sql\` is a transaction-scoped PostgreSQL regression test. It creates two test tenants sharing one app-user UUID, creates one durable session in each tenant, disables only Tenant A membership, asserts Tenant A's session is deleted and Tenant B's session remains, then rolls back all fixture rows.
- \`server/tenantMembershipSessionRevocation.test.js\` adds source-contract tests and confirms the test file is included by \`npm test\` (\`node --test server/*.test.js\`).

## Disposable staging procedure

Do not run this against the connected shared/production Supabase project. There is no isolated Supabase development branch recorded in the current reconciliation notes.

1. Provision a disposable non-production PostgreSQL/Supabase project with the same Postgres major version and required Supabase roles.
2. Apply the complete ordered tenant registry/session/membership migration chain, including the parent migrations from PR #3, the active-membership session guard, the membership-sync search-path hardening, and this follow-up.
3. Run the rollback-only functional regression:

   \`\`\`sh
   psql "$RECRUITOS_DISPOSABLE_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/tenant_membership_session_revocation.sql
   \`\`\`

4. Run the read-only catalog postflight:

   \`\`\`sh
   psql "$RECRUITOS_DISPOSABLE_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/verification/tenant_membership_session_revocation_postflight.sql
   \`\`\`

5. Require every returned boolean to be true. Record the database version and migration versions, but do not export customer rows or secrets.

## Two-session concurrency drill

Use dedicated disposable fixture tenants and an app-user UUID, with one active membership and one durable session in each tenant. Use separate database connections.

**Case A — disable obtains the lock first**

- Connection A: \`BEGIN;\` then call \`recruitos_sync_tenant_membership(..., 'disabled')\`; keep the transaction open.
- Connection B: call \`recruitos_upsert_tenant_session(...)\` for that same tenant/user. It must wait for A.
- Commit A. B must then fail because the membership is disabled; it must not create a session.
- Verify no session exists for the disabled tenant/user.

**Case B — session creation obtains the lock first**

- Connection B: \`BEGIN;\` then call \`recruitos_upsert_tenant_session(...)\`; keep the transaction open.
- Connection A: \`BEGIN;\` then call \`recruitos_sync_tenant_membership(..., 'disabled')\`; it must wait for B.
- Commit B. A must complete and delete the just-created session before A commits.
- Verify no session remains for that tenant/user after both transactions commit.

Finally verify a same-user session under a different tenant UUID is unchanged. Remove only the disposable fixture rows after capturing results.

## Explicit limitations

- The migration is a draft and has not been applied, parsed by a live PostgreSQL server, or exercised in Supabase staging.
- The rollback-only SQL test and Node source-contract tests are committed but have not been executed in this run.
- The separate vendor-partner suspension path in \`server/index.js\` currently updates vendor membership rows directly and then calls the session-revocation RPC. This migration does not make that distinct multi-table vendor update atomic; keep that path as a separate follow-up.
- This does not replace request-time tenant membership checks or prove RLS predicates, Worker multi-instance behavior, backup restore correctness, or production readiness.
- No production/shared database, Cloudflare deployment, Render service, secret, customer data, or backup was changed.

## Dependency

This branch is stacked on PR #108, which is stacked on PR #105 and tenant-isolation foundation PR #3. Review and integrate the full dependency chain in order; do not merge this follow-up independently.
