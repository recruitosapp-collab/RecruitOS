# RecruitOS Worker route-method smoke — 2026-11-28

## Scope

This is an isolated Cloudflare Worker smoke harness for the exact route-config and legacy-fallback modules in the PR #170 branch. It is not the full application Worker and does not connect to Supabase, Render, Gemini or Cashfree.

## Source and deployment

- Repository: recruitosapp-collab/RecruitOS
- Branch: codex/worker-route-method-fail-closed-20261128-r11
- Entry point: worker-route-method-smoke-preview.js
- Imported modules: worker-api/routeConfig.js and worker-api/legacyFallback.js
- Module count: 3
- Uploaded source size: 12,201 bytes
- Cloudflare script: recruitos-route-method-smoke-20261128-r11
- Deployment ID: 28090c26-8db1-4a75-ab64-98d97560b3eb
- Version ID: bc4e0b15-af5b-48cf-b7b8-57b918ae0805
- Compatibility date: 2026-11-19
- Observability: enabled
- Bindings/secrets: none
- Workers.dev subdomain: recruitos-app

The harness uses only a synthetic tenant UUID, route flags and deliberately missing Supabase bindings. It does not contain or access production secrets or data.

## Checks covered

Eight scenarios cover:
1. Unsupported GET on auth login remains in the auth route family.
2. Unsupported POST on audit remains in the team route family.
3. Unsupported GET on AI generation remains in the AI-generation route family.
4. Unsupported GET on Cashfree subscription remains in the Cashfree route family.
5. GET subscription selects billing-read when both billing flags are enabled.
6. POST subscription selects Cashfree when both billing flags are enabled.
7. Unknown auth paths remain unmatched and are blocked by the global no-legacy guard.
8. Missing Supabase configuration returns a fail-closed 503 before proxying.

## Validation

- Node 22.16 isolated workspace: 10/10 focused tests passed using the exact committed routeConfig, legacyFallback, smoke harness and smoke test contents.
- Direct HTTPS invocation of the workers.dev URL was blocked by the execution network policy with HTTP 403 before the request reached Cloudflare.
- Cloudflare Observability usage and event queries for the test window returned zero events. No live edge HTTP or Cron invocation pass is claimed.
- A temporary one-minute Cron trigger was created for an invocation attempt, then removed. The schedules API confirmed an empty list afterward.

## Release consequence

This validates route-config selection and the fallback helper in Node, and confirms Cloudflare accepted the isolated script deployment. It does not prove full application Worker runtime behavior, Supabase staging, live API smoke, or complete route parity. Keep production route flags disabled, retain the Render rollback path, and do not delete the Render service until full staging gates pass.


## Additional source-order assertions

Six source-contract assertions against the exact branch files passed (6/6):
- route configuration resolves before the generic route guard;
- the generic enabled-route guard precedes the legacy fallback helper;
- the fallback helper precedes the upstream fetch;
- exact method matching precedes path-family fallback;
- billing GET/POST precedence is covered;
- all three Worker-level zero-upstream test cases are present in source.

These are static source assertions, not live Worker execution.
