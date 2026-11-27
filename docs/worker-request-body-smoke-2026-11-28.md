# RecruitOS Worker request-body smoke preview — 2026-11-28

## Deployment

- RecruitOS Cloudflare account ID: `580d769765b42c5eded0b415a5e7ea02`.
- Worker: `recruitos-request-body-smoke-20261128-r11`.
- Deployment ID: `f12df118-08aa-423e-814c-7d209f095617`.
- Version ID: `b17d6a80-81f4-42e7-8c8b-2e2dc3192b42`.
- Script upload accepted by Cloudflare on 2026-11-27 23:03:58 UTC.
- Workers.dev subdomain enabled; Preview URLs disabled.
- Observability enabled with 100% head sampling.
- No bindings, secrets, Supabase access, Render access or production tenant data.
- Synthetic requests and fake headers only.

Preview URL: https://recruitos-request-body-smoke-20261128-r11.recruitos-app.workers.dev/__smoke

The deployed entrypoint exercises the shared committed `readJsonBody.js` parser against ten synthetic cases. Its reproducible source is `worker-api/readJsonBodyPreviewSmoke.js`.

## Runtime verification result

The deployment is confirmed, but a successful live invocation is **not** confirmed:

- The available web client reported the workers.dev URL inaccessible.
- A direct container curl could not resolve the workers.dev hostname.
- Cloudflare Observability telemetry query for this exact service returned zero events.
- A temporary one-minute Cron trigger was added for a short verification window; Cloudflare's usage query still showed zero events for this script. The trigger was removed and the schedules API was read back as an empty list.

Therefore this is a successful script deployment only, not a passing edge-runtime smoke test. Re-run `GET /__smoke` from an allowed network or Cloudflare dashboard before treating the preview as runtime-verified.

## Local validation

The exact committed `readJsonBody.js` and `readJsonBody.test.js` blobs were copied to a temporary Node 22.16 workspace and their Git blob SHA-1 values matched the GitHub blob IDs. Commands:

```bash
node --check worker-api/readJsonBody.js
node --check worker-api/readJsonBody.test.js
node --test worker-api/readJsonBody.test.js
```

Result: 10/10 tests passed. The full application Worker and repository test/build/lint suite remain pending.
