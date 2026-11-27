# Platform Admin atomic controls preview — 2026-11-28

Repository scope: `recruitosapp-collab/RecruitOS` only.

## Deployed isolated Worker

- Cloudflare account: RecruitOS.
- Script: `recruitos-platform-admin-controls-smoke-20261128`.
- Latest deployment ID: `558864aaf06c4cf1a9165d6d64d0efcf`.
- Version tag: `d708055e3aeb4c3a918e09425bbf1751`.
- workers.dev subdomain: enabled.
- Preview URLs: disabled.
- Bindings: none.
- Supabase connection: none.
- Production/Preview secrets: none.
- Test data: synthetic tenant/user identifiers and fake in-memory repositories only.
- HTTP entrypoint: `GET /__smoke`; it exercises the committed `worker-api/platformAdminRoutes.js` handler and repository adapter.

Preview URL: https://recruitos-platform-admin-controls-smoke-20261128.recruitos-app.workers.dev/__smoke

## Runtime verification boundary

The Worker upload/deployment and subdomain configuration were confirmed through the RecruitOS Cloudflare account. A direct HTTPS invocation from the available execution clients returned an outbound `Forbidden` response before a Worker response could be observed. Cloudflare Observability showed zero events for the script in the inspected window. Therefore **no live HTTP/runtime smoke pass is claimed**.

A temporary one-minute Cron schedule was configured for a runtime attempt, then removed. The schedules API was re-read and returned an empty schedule list. No recurring trigger remains.

## Local/isolated validation

- 27/27 Platform Admin route/repository test functions executed in an isolated V8 harness using compatibility shims; this is not the repository's Node test runner.
- 9/9 SQL source-contract assertions passed.
- Full `npm test`, build, lint, PostgreSQL compilation and Supabase staging execution remain pending.
- Migration `20261128100000_recruitos_platform_workspace_controls_atomic.sql` is source-only and unapplied.

## Release safety

- No production Worker was changed or deployed.
- No production route flags or secrets were changed.
- No Supabase data/schema was mutated.
- No Render configuration or service was changed.
- Keep Platform Admin UI mutations disabled until the migration is compiled/applied in disposable staging and concurrency, idempotency, rollback and cross-tenant checks pass.


## Second isolated Worker harness — 2026-11-28

- Script: `recruitos-platform-admin-runtime-smoke-20261128` in the RecruitOS Cloudflare account only.
- Deployment ID: `43012a8f-3e75-4d4f-8262-6609dd76429a`; version ID: `8d3b89ee-7bee-4053-a688-ce7405cd60f7`.
- Source is committed as `worker-api/platformAdminRuntimeSmokePreview.js` and imports the exact `platformAdminRoutes.js` module from this PR branch.
- No bindings, secrets, Supabase connection or production tenant data. All users, tenants and repository responses are synthetic/in-memory.
- Observability and invocation logs were enabled. A temporary `* * * * *` Cron schedule was set and then cleared; the schedules API confirmed an empty list.
- The available Cloudflare execution client returned a sandbox-level 403 before an HTTP request could reach the Worker; the Workers Observability query returned zero events for this script. Therefore the new 14-case Worker harness is deployed but **has not been proven to execute at the edge**. Do not count it as a live runtime smoke pass.
- The 14-case harness and its Node test are committed for repeatable local execution. workers.dev is enabled for this isolated script (account subdomain `recruitos-app`); Preview URLs remain disabled. URL: `https://recruitos-platform-admin-runtime-smoke-20261128.recruitos-app.workers.dev/__smoke`. The focused migration regression test was executed separately: 8/8 passed in Node 22.16 against exact GitHub blobs.


## Follow-up test status — 2026-11-28

- Exact committed migration/test blobs were copied into a temporary Node 22.16 test workspace; `node --test` passed 8/8.
- Exact committed route-parity and preview-test source files pass `node --check`.
- Source-contract assertions against GitHub blobs passed 8/8 for route parity and 9/9 for the existing document-retention handler.
- The 14-case preview Worker test itself has not yet been executed by Node or observed at the Cloudflare edge. The deployment's Observability query returned zero events; direct HTTP clients were blocked before reaching the Worker.
