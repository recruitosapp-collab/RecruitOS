# RecruitOS Settings Atomicity Cloudflare Preview — 2026-11-28

## Deployment identity

- Cloudflare account: RecruitOS (the dedicated RecruitOS Cloudflare connection only).
- Worker: `recruitos-settings-atomic-smoke-20261128-r11`.
- Deployment ID: `0a8de169-69c8-4736-b698-c5cdb409e665`.
- Version ID: `cb22114b-aaab-4987-93eb-eefa59eff4d1`.
- Entry point: `worker-api/settingsAtomicPreviewWorker.js`.
- workers.dev subdomain enabled; Preview URLs disabled.
- Compatibility date: `2026-11-19`.
- Bindings: none. Secrets: none. Assets: none.
- Observability and invocation logs enabled; query-string redaction enabled.

## Scope

This is an isolated synthetic route harness, not the full RecruitOS application Worker. It imports the committed `settingsRoutes.js`, `readJsonBody.js`, and `settingsAtomicRuntimeSmoke.js` modules. It uses only in-memory synthetic owner/recruiter identities, settings and audit arrays. It has no Supabase, R2, D1, KV, Render, production tenant, or Preview tenant connection.

The ten smoke scenarios cover owner read, atomic-adapter dispatch, stale-snapshot conflict, RPC failure handling, non-owner rejection, oversized-body rejection, missing-adapter fail-closed behavior, no-op behavior, unsupported-method rejection before storage access, and cross-origin rejection.

## Deployment and local validation

- Upload succeeded through the dedicated RecruitOS Cloudflare connection.
- Cloudflare deployment allocation: 100% on this separate Worker only.
- Focused Node 22.16 harness: 22/22 tests passed across settings route, RPC adapter contract, migration source contract and ten-case preview smoke contract.
- Exact Git blob identity was checked for the settings route, route tests, bounded JSON reader, migration, migration tests and preview harness.

## Runtime verification status

The Workers.dev URL was not reachable from the available HTTP client. A temporary `*/1 * * * *` Cron trigger was added to the isolated Worker so its scheduled handler could run the ten-case smoke and throw on any failure. Cloudflare Analytics GraphQL queries for scheduled invocations returned no rows in the inspected window. The temporary schedule was then removed; a follow-up Workers API GET confirmed an empty schedule list. Do not mark edge runtime smoke as passed until a successful scheduled invocation or direct HTTP response is observed.

## Safety

No production Worker was changed, no production binding or secret was modified, no Supabase migration was applied, no Preview data was copied, no Render routing was changed, and no Render service was deleted.
