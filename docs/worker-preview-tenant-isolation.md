# Cloudflare Worker Preview tenant isolation

## Security rule

A Cloudflare Preview deployment must use a tenant UUID that is different from the configured production tenant UUID. The Worker compares normalized UUIDs case-insensitively. A valid Preview tenant ID that reuses the production tenant ID is treated as a configuration collision.

When a collision is detected:

- `/api/edge-config-health` remains available and reports `tenantConfigured: false` with `tenantSource: production-tenant-collision`.
- Liveness endpoints remain available.
- Other Preview `/api` requests return HTTP 503 with code `PREVIEW_TENANT_NOT_ISOLATED`.
- The request is rejected before any tenant repository is constructed or any Supabase request is made.
- No automatic fallback to Render is attempted.

This is a defensive runtime guard. It does not replace tenant-scoped session validation, database RLS/grant review, or a separate non-production Supabase project.

## Safe manual validation

Perform this only in a local Worker test harness or disposable Preview environment with synthetic identifiers and non-production credentials.

1. Configure `RECRUITOS_PREVIEW_TENANT_ID` and `RECRUITOS_TENANT_ID` to the same synthetic, valid UUID. Do not use the live production tenant ID or production credentials.
2. Request `GET /api/edge-config-health`. Expect HTTP 200, `tenantConfigured: false`, and `tenantSource: production-tenant-collision`.
3. With a native route flag enabled, request `GET /api/auth/setup-status`. Expect HTTP 503 and `PREVIEW_TENANT_NOT_ISOLATED`.
4. In the local harness, assert that the mocked `fetch` implementation was never called for the rejected API request. The committed regression test covers this and compares UUIDs case-insensitively.
5. Change the Preview ID to a different synthetic staging tenant UUID. With isolated staging Supabase credentials, verify that the repository query contains exactly `tenant_id=eq.<preview-tenant-uuid>` and never the production tenant UUID.

## Release boundary

The code guard is committed as a draft change only. Actual Cloudflare Preview/production bindings, a disposable PostgreSQL project, and the end-to-end staging check still require an authorized release operator. No migration is needed for this guard. Do not weaken or bypass it to make Preview work; correct the Preview tenant configuration instead.
