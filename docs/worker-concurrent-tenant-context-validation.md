# Concurrent Worker tenant-context validation

## Automated Worker regression

The worker.test.js suite now returns the complete PostgREST row shape expected by the hardened tenant repositories:

- Workspace-store fixtures include tenant_id, store_key, and payload.
- Session fixtures include tenant_id, user_id, and expires_at.
- Tenant metadata is derived from the actual tenant_id=eq.<uuid> and store_key=eq.<key> request filters. A missing filter therefore produces an empty metadata value and is rejected by the hardened repository.

The concurrent integration test sends two authenticated Worker requests at the same time with different X-RecruitOS-Tenant-ID values and one shared environment object. It asserts:

- each request returns its own tenant's owner identity;
- exactly three PostgREST reads are made for each tenant (session, users, roles);
- no query uses the deployment default tenant;
- every store query carries the same tenant selected for its session lookup.

This protects the request-local tenant-context contract from accidental module/global state leakage and keeps Worker fixtures compatible with the response-side tenant checks in worker-api/tenantStore.js and worker-api/sessionStore.js.

## What this test does not prove

The Worker test uses a deterministic PostgREST mock. It validates Worker routing and adapter query/response contracts, not PostgreSQL RLS. The Worker uses a server-side service-role credential, which bypasses Supabase RLS; database grants, RPC guards and explicit tenant predicates remain independent security boundaries.

## Disposable staging procedure

Run only after a separate, disposable Supabase project and Preview-only service-role credential have been provisioned:

1. Create two synthetic active tenants, A and B, with separate active owner users and memberships.
2. Apply the tenant registry, workspace-store, durable-session and membership-guard migrations only to that disposable project.
3. Configure the staging Worker with the disposable Supabase URL, its own service-role secret, distinct tenant IDs, and enable only auth/session routes plus the request tenant selector.
4. Create one durable session for each tenant. If validating identical token digests, use a dedicated test harness to create the same synthetic digest under both tenant IDs; never reuse a real bearer token.
5. Send concurrent GET /api/auth/session requests with tenant A/B headers and their corresponding cookies. Confirm every workspace_stores and recruitos_sessions query is filtered by the matching tenant UUID and each response contains only its own user.
6. Replay tenant A's cookie with tenant B's selector; expect unauthenticated rejection and no read of tenant A's user or role stores.
7. Revoke tenant B's session and confirm tenant A's session remains valid. Repeat with user-wide revocation.
8. Run the read-only tenant/session RLS and privilege postflight checks. Capture SQL results and Worker request logs with secrets and bearer tokens redacted.

Do not point Preview at production Supabase, enable the selector in a shared environment, or treat the mock regression as evidence that PostgreSQL RLS has passed.
