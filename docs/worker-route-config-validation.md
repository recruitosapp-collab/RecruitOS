# Cloudflare Worker route configuration validation

## Runtime contract

Every enabled Worker-native API route group is checked before its handler is constructed. The check returns only missing/invalid binding names; it never includes binding values or secrets.

All enabled route groups require:

- `SUPABASE_URL`: an HTTPS Supabase project origin with no credentials, path, query or fragment.
- `SUPABASE_SECRET_KEY`: a non-empty service-role key.
- A valid request runtime tenant UUID. Production requests use `RECRUITOS_TENANT_ID`; Preview requests use the already-isolated `RECRUITOS_PREVIEW_TENANT_ID`.

Additional requirements:

| Route group | Additional bindings |
| --- | --- |
| Documents | `RECRUITOS_DOCUMENT_ENCRYPTION_KEY` |
| Backup / restore | `RECRUITOS_DOCUMENT_ENCRYPTION_KEY` |
| Cashfree checkout / webhook | `CASHFREE_CLIENT_ID`, `CASHFREE_CLIENT_SECRET` |
| Auth, AI usage, Platform Admin, workspace, team, settings, billing read | None beyond the shared Supabase and tenant bindings |

The Worker checks only a route group whose own feature flag is exactly `true`. A disabled route remains fail-closed with `501 CLOUDFLARE_ROUTE_NOT_IMPLEMENTED`.

If an enabled route is missing or has invalid configuration:

- The Worker returns HTTP `503`.
- Auth preserves `WORKER_AUTH_CONFIGURATION_INCOMPLETE`.
- Other groups return `WORKER_ROUTE_CONFIGURATION_INCOMPLETE` and a non-secret `routeGroup`, `missingBindings`, and `invalidBindings` list.
- No route handler, Supabase repository request, upstream fetch, or SPA asset fallback is invoked.

Preview tenant collision/missing-ID validation runs earlier and remains a separate guard. This preflight does not replace database RLS, request-scoped authorization, staging migration checks, or a real Supabase connectivity test.

## Safe manual validation

Use a local Worker harness or disposable non-production environment only.

1. For each route group, set its feature flag to `true`, use a synthetic valid tenant UUID, and omit `SUPABASE_URL` / `SUPABASE_SECRET_KEY`. Expect HTTP 503 and the correct route group; assert mocked `fetch` and `ASSETS.fetch` are not called.
2. Set `SUPABASE_URL` to an `http://` URL or a URL with a path/query, and use a malformed tenant UUID. Expect the corresponding binding names in `invalidBindings`; no values should appear in the response.
3. Enable Documents or Backup without `RECRUITOS_DOCUMENT_ENCRYPTION_KEY`. Expect HTTP 503.
4. Enable Cashfree without its client ID or secret. Expect HTTP 503.
5. Disable a route flag and request its API path. Expect the existing fail-closed 501 response, not an upstream proxy.
6. Repeat Preview tests only with distinct synthetic Preview/production UUIDs. Do not point Preview at production Supabase.

The committed unit tests cover route matching, shared/additional binding requirements, invalid origins/tenant IDs, Preview binding labels and disabled-route behavior. The Worker integration test covers all ten route groups and asserts no upstream or asset fallback on incomplete configuration.

## Release boundary

No live Cloudflare binding, Supabase project, database, secret, deployment or Render service is changed by this code. A disposable Supabase project and Preview-only credentials are still required for actual staging validation.
