# Worker session compatibility bridge

## Status: dormant / not wired into the Worker router

The current Worker revision in this branch does **not** proxy API requests to Render and does not activate a Worker-to-legacy session bridge.

Two helper modules exist:

- `worker-api/proxyAuth.js` can create a short-lived, method/path-bound HMAC assertion.
- `server/workerProxyAuth.js` can verify that assertion inside the legacy Node API.

However, `worker.js` does not import or call the signing helper, and the bridge-specific proxy tests in `worker.test.js` are skipped. The presence of these helpers is not evidence of an active bridge. Do not configure `RECRUITOS_WORKER_PROXY_AUTH_BRIDGE_ENABLED` or `RECRUITOS_WORKER_PROXY_AUTH_SECRET` on the assumption that this Worker forwards authenticated requests.

## Actual request behavior

- Worker-native API handlers run only when their own feature flag and required bindings are configured.
- A request not handled by an enabled native route returns `501 CLOUDFLARE_ROUTE_NOT_IMPLEMENTED`.
- The Worker does not read a legacy API origin, forward the session cookie, or fetch Render.
- Disabling a native route flag therefore produces a fail-closed 501 response; it does not restore legacy API behavior.

This is intentional for the Render-removal workstream. Do not wire the compatibility bridge as a shortcut around missing Worker-native routes.

## Future bridge requirements (only if separately approved)

If a temporary bridge is ever required for a staged migration, implement it as a separate reviewed change. It must include active Worker routing, assertion signing, client-header stripping, raw session-cookie stripping, tenant/user/method/path binding, expiry enforcement, legacy-side signature verification, and non-skipped end-to-end tests. It must not be represented as a completed Render cutover or as a rollback mechanism.
