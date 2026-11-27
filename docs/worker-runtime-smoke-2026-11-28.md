# RecruitOS full Worker runtime smoke — 2026-11-28

This wrapper imports the actual `worker.js` entrypoint and invokes its Fetch handler from a Cloudflare scheduled event. It uses only synthetic tenant IDs, a non-routable Supabase hostname, a placeholder key and default-off/explicit test route flags. It contains no production binding or secret.

## Runtime cases

1. GET edge health → 200.
2. POST edge health → 405.
3. Unsupported GET on enabled auth login → native 501, not proxy.
4. Unsupported POST on enabled audit → native 501 route-not-implemented, not proxy.
5. Settings read without a session → 401.
6. Platform Admin read without a session → 401.
7. AI credit adjustment with unsupported method → 405.
8. AI credit adjustment without a session → 401.
9. Legacy arbitrary-delta AI-ledger POST → 409 migration-required.
10. AI-ledger GET without a session → 401.
11. Unimplemented API path with the global fallback-disable switch → 501 `WORKER_LEGACY_API_FALLBACK_DISABLED`.

The scheduled handler writes one structured `RECRUITOS_APP_RUNTIME_SMOKE` log containing per-case status and pass/fail. It does not make an outbound request. The Cloudflare Cron trigger is temporary and must be removed immediately after one verified run.

## Deployment isolation

- Use a separate RecruitOS-account Worker script named `recruitos-app-migration-preview-20261128-r11`.
- Do not attach Supabase, Cashfree, Gemini, document-encryption, R2, KV, D1 or production secrets.
- Supply only the synthetic tenant and placeholder config embedded in the wrapper.
- Enable workers.dev and disable Preview URLs.
- Do not bind a production route or custom domain.
- Remove the temporary Cron schedule after the run.
