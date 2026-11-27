# RecruitOS full Worker runtime smoke — 2026-11-28

This wrapper imports the actual `worker.js` entrypoint. Both the isolated `/__smoke`/root fetch path and the temporary scheduled event invoke the same Worker handler matrix. The tests execute inside Cloudflare Workers, not a local mock.

## Runtime cases (16)

1. GET edge health → 200.
2. POST edge health → 405.
3. Unsupported GET on enabled auth login → native 501, not proxy.
4. Unsupported POST on enabled audit → native 501, not proxy.
5. Team roles without a session → 401.
6. Settings without a session → 401.
7. Platform Admin without a session → 401.
8. Documents without a session → 401.
9. Workspace without a session → 401.
10. Backup without a session → 401.
11. AI generation without a session → 401.
12. AI-credit adjustment with unsupported method → 405.
13. AI-credit adjustment without a session → 401.
14. Legacy arbitrary-delta AI-ledger POST → 409 migration-required.
15. AI-ledger GET without a session → 401.
16. Unimplemented API path with global fallback disabled → 501 `WORKER_LEGACY_API_FALLBACK_DISABLED`.

The wrapper logs one structured `RECRUITOS_APP_RUNTIME_SMOKE` event with per-case status and pass/fail. During the matrix it temporarily replaces the global outbound `fetch` with a rejecting counter, restores it in `finally`, and records the exact upstream-request count. All calls use synthetic tenant IDs, a non-routable Supabase hostname and placeholder values; no database request is expected. The Worker is deployed without Cloudflare bindings or production secrets.

## Deployment isolation

- Separate RecruitOS-account Worker: `recruitos-app-migration-preview-20261128-r11`.
- No Supabase, Cashfree, Gemini, document-encryption, R2, KV, D1 or production secret binding.
- Synthetic tenant/config values are embedded in the smoke wrapper only.
- workers.dev enabled; Preview URLs disabled.
- No production route or custom domain.
- Temporary Cron schedule must be removed after runtime evidence is collected.


## Verified Cloudflare runtime result — 2026-11-28 22:50 UTC

<badge>Deployment evidence</badge>

- RecruitOS Cloudflare account: `580d769765b42c5eded0b415a5e7ea02`.
- Script: `recruitos-app-migration-preview-20261128-r11b`.
- Deployment ID: `cfe7b66c-2b2a-46d1-9a31-ec6400541f72`.
- Version ID: `005844d6-2671-4f94-a686-7669ba668918`.
- Observed runtime event: `2026-11-27T22:49:36.173Z` (`GET /` returned HTTP 200).
- Main module: `worker-runtime-smoke.js`; 40 JavaScript modules uploaded.
- Compatibility: `2026-11-19`, `nodejs_compat`.
- Bindings: zero. No Supabase, R2, KV, D1, Cashfree, Gemini or production secret bindings.
- workers.dev enabled; Preview URLs disabled; no production route or custom domain.
- Cloudflare Observability dataset `cloudflare-workers` recorded a real `GET /` fetch event with HTTP 200 and the structured smoke log.

**Latest actual Worker-runtime result: 16/16 route cases passed.** A separate authenticated synthetic owner-grant integration also passed through the real Worker handler and mocked Supabase transport.

- Edge health and method guard.
- Auth and team method-family fail-closed routing.
- Team roles, settings, platform admin, documents, workspace and backup session requirements.
- AI generation session requirement.
- AI-credit adjustment method/session checks.
- Legacy arbitrary-delta ledger POST remains HTTP 409.
- Billing ledger read requires a session.
- Unimplemented API path returns HTTP 501 with the global fallback-disable code.

**Outbound fetch interception:** the harness temporarily replaced global `fetch` with a rejecting counter and restored it in `finally`. Latest telemetry summary: `upstreamRequestCount: 0`, `noUpstream: true`, `upstreamCalls: []`. No Supabase or Render request was attempted.

The first harness revision passed 15/16 because its expected fallback error-code string was wrong; the assertion was corrected and the latest deployed version passed 16/16.

The temporary Cron schedules were removed and both schedule lists verified empty. The earlier temporary script `recruitos-app-migration-preview-20261128-r11` was deleted; the verified `r11b` preview remains deployed.

**Scope limitation:** all data routes were intentionally tested without a session, so this proves real Worker routing, response contracts and fail-closed behavior only. It does not prove authenticated CRUD, Supabase RPC persistence, uploads/downloads, two-tenant isolation or full application E2E.


## Compatibility note

The smoke matrix verifies that legacy arbitrary-delta `POST /api/billing/ai-ledger` returns HTTP 409 and never performs a write. The current Node API and `src/WorkspaceModules.jsx` still use the old `creditsDelta` payload. Keep the new adjustment flag off until the workspace UI is migrated to explicit FIFO grant/revoke actions and its contract tests pass. This smoke result does not establish frontend compatibility.


## Authenticated synthetic grant integration

The smoke wrapper also runs one owner-grant request through the real Cloudflare Worker entrypoint with a deterministic mock of the Supabase REST/RPC transport:

- Session lookup is filtered by the synthetic preview tenant ID and SHA-256 token digest.
- Workspace user lookup is filtered by the same tenant ID and the `users` store.
- The RPC is `recruitos_ai_credit_grant_admin`; its payload is asserted for tenant, actor, amount, idempotency key and expiry.
- Expected transport: exactly 3 synthetic requests (session SELECT, users SELECT, one RPC), zero Render calls, zero non-synthetic origins.
- This is a real Worker-runtime integration against a mocked Supabase transport, **not** a real PostgreSQL/Supabase staging write.
