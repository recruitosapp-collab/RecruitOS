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
