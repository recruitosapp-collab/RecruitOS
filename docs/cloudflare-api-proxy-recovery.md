# Cloudflare API Proxy and Render Migration Status

Last verified: 2026-11-24. Scope: RecruitOS only.

## What is implemented

- The `recruitos` Cloudflare Worker serves the Vite build through its `ASSETS` binding and handles SPA fallback.
- Worker source routes `/api` and `/api/*` to a configured API origin.
- The proxy converts unexpected non-JSON upstream responses to no-store JSON gateway errors, preserves rate-limit status/Retry-After, and returns a JSON 502 on network failures.
- Preview Workers fail closed unless an isolated `RECRUITOS_PREVIEW_API_ORIGIN` is configured.
- PR #4 added six Worker regression tests and includes them in `npm test`.
- PR #4 added CI for tests, build and lint, plus a manually gated Cloudflare deployment workflow with API preflight and post-deploy checks.
- PR #4 is merged.

## Verified remaining Render dependency

The current `worker.js` on `main` still declares:

```js
const PRODUCTION_API_ORIGIN = 'https://recruitos-api.onrender.com';
```

The Worker uses `env.RECRUITOS_API_ORIGIN` when configured, otherwise it falls back to that Render origin. Therefore the frontend and API proxy are on Cloudflare, but the backend runtime is not fully migrated.

The deployment workflow also checks the Render API before deployment. This is an explicit remaining dependency, not a completed Cloudflare-only architecture.

## Required next steps

1. Inventory every Node API route, middleware, local-file persistence call, session store, upload/download handler, and scheduled/background task.
2. Port the API to Cloudflare Workers-compatible modules. Replace Node-only APIs and local filesystem persistence with supported durable services.
3. Keep business data in the RecruitOS Supabase project. Reconcile the live schema before applying the draft tenant migrations; validate RLS, grants, and tenant authorization in staging.
4. Move encrypted private document storage and key management to a reviewed production design; test tenant-scoped upload, download and deletion.
5. Add the new Cloudflare backend origin/configuration and remove the hard-coded Render fallback only after all API routes are available on the Worker.
6. Update the release workflow to validate the Cloudflare backend rather than Render.
7. Run CI, API contract tests, tenant-isolation tests, login/setup checks, core workflow smoke tests, backup/restore and rollback rehearsal.
8. Search the repository and deployed configuration for Render URLs, service names, secrets and scheduled jobs. Remove them only after confirming no traffic or dependency remains.

## Safety boundary

- Do not simply replace the Render URL with a guessed Worker URL; that would route requests to a backend that may not exist.
- Do not disable or delete Render until Cloudflare backend parity and rollback are verified.
- Do not merge PR #3 wholesale. It is a highly diverged draft and explicitly says its tenant migrations and PostgreSQL behaviour still need staging validation.
- Do not apply draft tenant migrations to production before schema reconciliation.
- Use synthetic staging data. Never commit secrets, service-role keys, candidate CVs or workspace exports.

## References

- PR #4 (merged proxy fix): https://github.com/recruitosapp-collab/RecruitOS/pull/4
- PR #3 (open tenant foundation): https://github.com/recruitosapp-collab/RecruitOS/pull/3
