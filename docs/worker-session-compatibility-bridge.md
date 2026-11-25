# Worker session compatibility bridge

The Worker-native session store is not compatible with the legacy Node process's in-memory session map. This bridge allows the Worker to authenticate a durable Supabase session and send the legacy API a short-lived signed identity assertion, so remaining legacy endpoints (currently AI generation and Cashfree checkout/webhook-adjacent flows) can continue to authenticate without sharing raw session tokens.

## Protocol

- Worker validates the HttpOnly `recruitos_session` cookie against the tenant-scoped `recruitos_sessions` table and active `workspace_stores.users` record.
- Worker signs a maximum 60-second HMAC-SHA256 assertion containing tenant UUID, user ID/email/owner state, role permissions, HTTP method, and exact request path/query.
- The Worker removes any client-supplied `x-recruitos-worker-auth` header before adding its own, and strips the native `recruitos_session` cookie before forwarding the request to Render.
- Node verifies the HMAC using constant-time comparison, checks tenant, expiry, method and path, and uses the signed role snapshot for authorization.
- Invalid or expired assertions are rejected as identities; the existing Render cookie-session path remains available for legacy logins.

## Required secret configuration

Generate a random secret with at least 32 bytes, for example:

```bash
openssl rand -base64 48
```

Set the exact same value as:
- Render API environment variable: `RECRUITOS_WORKER_PROXY_AUTH_SECRET`
- Cloudflare Worker secret: `RECRUITOS_WORKER_PROXY_AUTH_SECRET`

Then set the Worker variable `RECRUITOS_WORKER_PROXY_AUTH_BRIDGE_ENABLED=true`. Do not paste the secret into source code, GitHub, Notion, or ChatGPT.

## Rollout

Keep the bridge disabled until the same secret is configured in both environments and the legacy Node release containing `server/workerProxyAuth.js` is deployed. Test a Worker-native login followed by `GET /api/ai/models` and the configured AI generation route. Disable the bridge by setting the Worker flag to `false`; legacy cookie sessions continue to work. The bridge does not make Render removable: AI execution and payment routes still need a Cloudflare-native provider/payment implementation or an approved upstream replacement.
