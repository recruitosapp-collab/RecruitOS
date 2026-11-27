# Isolated RecruitOS Worker route-contract preview

This preview is intentionally separate from the production Worker and does not attach application API handlers.

## Deployment

Use the RecruitOS Cloudflare account and the checked-in config:

```sh
npx wrangler deploy --config wrangler.preview.jsonc
```

The deployed script is `recruitos-platform-preview-smoke-20261127`. Its entrypoint is `worker-preview-smoke.js`, which imports `worker-preview.js`; that entrypoint exercises the real `requestTenant.js`, `routeConfig.js` and `legacyFallback.js` helpers.

## Smoke endpoint

`GET /__smoke` runs 11 synthetic route-contract cases inside the Worker runtime:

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

Cloudflare account deployment is verified in the RecruitOS account. Direct HTTPS invocation through the available automation clients is blocked before reaching workers.dev; therefore the deployed `/__smoke` response and invocation logs are not yet verified. The local Node test `worker-api/workerPreviewSmoke.test.js` exercises the same 11-case harness and passed in the isolated test run.

This preview is not application API E2E, signed-in session testing, Supabase staging, or production cutover approval.


## Scheduled-runtime attempt

The smoke entrypoint also exports a `scheduled` handler that runs the same 11-case suite and emits a `RECRUITOS_PREVIEW_SMOKE` invocation log. A temporary every-minute Cron Trigger was added only to this isolated preview script after confirming it had no pre-existing schedules. Cloudflare confirmed the `fetch` and `scheduled` handlers and the schedule configuration, but no invocation events appeared in Observability during the verification window. The temporary schedule was removed and the schedules endpoint was re-read as empty. No recurring trigger remains. Local Node tests invoke the scheduled handler directly and pass; Cloudflare scheduled execution is not claimed.


The 16 cases now also pin the known parity gaps: unregistered `GET /api/ai/models` is blocked by the no-fallback guard; subscription reads return the current 501; Cashfree webhook and subscription creation fail closed when sandbox bindings are missing and return the explicit not-implemented contract when only synthetic bindings are supplied. These are gap assertions, not claims that the endpoints are implemented.
