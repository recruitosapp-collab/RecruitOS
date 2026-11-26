# Cloudflare Worker Preview tenant isolation

## Security rule

A Cloudflare Preview deployment is allowed to access tenant-backed APIs only when both `RECRUITOS_PREVIEW_TENANT_ID` and `RECRUITOS_TENANT_ID` are valid UUIDs and they are different. UUID comparison is case-insensitive and trims surrounding whitespace.

The Worker reports one of these non-secret Preview tenant states:

- `preview`: both IDs are valid and distinct.
- `missing-production-tenant` / `invalid-production-tenant`: the production reference cannot be verified.
- `missing-preview-tenant` / `invalid-preview-tenant`: the Preview tenant cannot be selected safely.
- `production-tenant-collision`: both IDs are valid but identify the same tenant.

When the state is not `preview`:

- `/api/edge-config-health` remains available and reports `tenantConfigured: false` plus the specific `tenantSource`.
- Liveness endpoints remain available.
- Other Preview `/api` requests return HTTP 503 with code `PREVIEW_TENANT_NOT_ISOLATED`.
- The request is rejected before a tenant repository is constructed or any Supabase request is made.
- No automatic fallback to Render is attempted.

This is a defensive runtime guard. It does not replace tenant-scoped session validation, database RLS/grant review, or a separate non-production Supabase project.

## Safe manual validation

Perform this only in a local Worker test harness or disposable Preview environment with synthetic identifiers and non-production credentials.

1. Set both tenant IDs to the same synthetic valid UUID. Request `GET /api/edge-config-health`; expect `tenantConfigured: false` and `tenantSource: production-tenant-collision`.
2. Enable a native route flag and request `GET /api/auth/setup-status`; expect HTTP 503 and `PREVIEW_TENANT_NOT_ISOLATED`.
3. Repeat with the production tenant ID missing, malformed, and with the Preview tenant ID missing/malformed. Each case must remain fail-closed and report the corresponding `tenantSource`.
4. In the local harness, assert the mocked `fetch` implementation was never called for rejected API requests. The committed regression tests cover collision normalization and invalid/missing configuration.
5. Configure two different valid synthetic UUIDs. With isolated staging Supabase credentials, verify that the repository query contains exactly `tenant_id=eq.<preview-tenant-uuid>` and never the production tenant UUID.

Do not use the live production tenant ID or production credentials in the collision test. Never point Preview at the production Supabase project as a shortcut.

## Release boundary

The code guard is committed as a draft change only. Actual Cloudflare Preview/production bindings, a disposable PostgreSQL project, and the end-to-end staging check still require an authorized release operator. No migration is needed for this guard. Do not weaken or bypass it to make Preview work; correct the Preview tenant configuration instead.

## Wrangler Preview database boundary

The checked-in `wrangler.jsonc` Preview defaults deliberately set `SUPABASE_URL` to an empty string and keep every tenant-backed Worker route flag disabled. `RECRUITOS_TENANT_ID` is retained in Preview only as the production reference used by the UUID-collision guard; the Worker selects `RECRUITOS_PREVIEW_TENANT_ID` as the Preview runtime tenant. This means the checked-in Preview configuration cannot connect to the production Supabase project even if a service-role secret is accidentally present in the Preview environment.

Do not replace the empty Preview `SUPABASE_URL` with the production project URL. Before enabling any Preview route, provision a separate disposable Supabase project, configure its URL and service-role secret only in the Preview environment, run the tenant registry/RLS/session postflight and cross-tenant tests there, then enable only the specific route group that has passed those checks. The repository does not currently contain verified isolated staging credentials or a staging project URL.
