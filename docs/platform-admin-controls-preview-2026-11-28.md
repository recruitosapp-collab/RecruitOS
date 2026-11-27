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
