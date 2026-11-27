# Isolated RecruitOS Worker route-contract preview

This preview is intentionally separate from the production Worker and does not attach application API handlers.

## Deployment

Use the RecruitOS Cloudflare account and the checked-in config:

```sh
npx wrangler deploy --config wrangler.preview.jsonc
```

The deployed script is `recruitos-platform-preview-smoke-20261127`. Its entrypoint is `worker-preview-smoke.js`, which imports `worker-preview.js`; that entrypoint exercises the real `requestTenant.js`, `routeConfig.js` and `legacyFallback.js` helpers.

## Smoke endpoint

`GET /__smoke` runs 16 synthetic route-contract cases inside the Worker runtime:

- Edge health and legacy health alias.
- GET-only health method.
- Unknown API no-fallback behavior.
- AI generation missing-Gemini configuration gate.
- AI generation route registration with a synthetic Gemini placeholder (handler intentionally absent).
- Unsupported AI method no-fallback.
- Production tenant selector rejection.
- Preview tenant selector rejection.
- Separate preview tenant binding.
- Preview/production tenant collision rejection.

The harness uses synthetic UUIDs, invalid `.invalid` API/Supabase origins, a placeholder Supabase key, no Gemini key and no production secrets. It performs no Supabase or Render calls. The `WORKER_ROUTE_NOT_IMPLEMENTED` response is expected for a registered route because this contract harness does not attach application handlers.

## Evidence and limitations

Cloudflare account deployment is verified in the RecruitOS account. Direct HTTPS invocation through the available automation clients is blocked before reaching workers.dev, so the deployed `/__smoke` HTTP response remains unverified. Cloudflare Observability separately confirms a scheduled Worker runtime invocation of the 16-case suite; see the runtime evidence below. The local Node test `worker-api/workerPreviewSmoke.test.js` exercises the same 16-case harness and passed in the isolated test run.

This preview is not application API E2E, signed-in session testing, Supabase staging, or production cutover approval.


## Scheduled-runtime attempt

The smoke entrypoint also exports a `scheduled` handler that runs the same 16-case suite and emits a `RECRUITOS_PREVIEW_SMOKE` invocation log. A temporary every-minute Cron Trigger was added only to this isolated preview script after confirming it had no pre-existing schedules. Cloudflare Observability later recorded a successful scheduled invocation with 16/16 cases passed. The temporary schedule was then removed and the schedules endpoint was re-read as empty. No recurring trigger remains. This confirms scheduled Worker runtime execution, but not direct external HTTP reachability.


The 16 cases now also pin the known parity gaps: unregistered `GET /api/ai/models` is blocked by the no-fallback guard; subscription reads return the current 501; Cashfree webhook and subscription creation fail closed when sandbox bindings are missing and return the explicit not-implemented contract when only synthetic bindings are supplied. These are gap assertions, not claims that the endpoints are implemented.


Current deployed preview URL: https://recruitos-platform-preview-smoke-20261127.recruitos-app.workers.dev/__smoke

Current deployment ID: 7ba8b37c-ce66-421a-94f4-04b49db6a1cf; version ID: cdf5b140-e5d8-4fef-9f46-dd3732f287bb. Direct HTTP invocation is still blocked by the available automation clients. A scheduled Worker runtime invocation was observed with 16/16 cases passed; the temporary cron trigger was removed afterward.

## Cloudflare Observability runtime evidence — 2026-11-27

- Worker script: `recruitos-platform-preview-smoke-20261127` in the RecruitOS Cloudflare account.
- Latest inspected deployment: `7ba8b37c-ce66-421a-94f4-04b49db6a1cf`; version `cdf5b140-e5d8-4fef-9f46-dd3732f287bb`.
- Cloudflare Observability recorded a real scheduled Worker invocation at `2026-11-27T17:54:23.309Z` (`23:24:23.309 IST`) whose `RECRUITOS_PREVIEW_SMOKE` log reports `status=passed`, `passed=16`, `total=16`.
- The 16 cases cover edge/health methods, fail-closed unsupported paths, missing AI/Cashfree bindings, request/preview tenant selector rejection, preview tenant collision and unimplemented AI models/subscription/webhook paths.
- A fresh Cron Schedules API read returned an empty schedule list. The observed scheduled invocation is historical evidence; no recurring trigger remains configured.
- This is actual Cloudflare Worker scheduled-runtime execution of the synthetic route-contract harness. It does not execute the full application `worker.js`, issue external HTTP requests to the Worker, connect to Supabase, or prove application-route E2E. Direct workers.dev HTTP smoke remains pending.
- Worker settings show no bindings. The harness used synthetic upstream configuration and no production secrets or Supabase access.
