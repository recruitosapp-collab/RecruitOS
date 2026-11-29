# Cloudflare API Proxy and Render Migration Status

Last source audit: 2026-11-29. Scope: RecruitOS only.

## Current architecture

- Production branch is `main`; the production Worker remains `recruitos`.
- The one integration branch is `codex/recruitos-clean-consolidation-20261129`.
- The Worker runs native handlers through the canonical `worker-api/routeConfig.js` registry and one `worker.js` dispatcher.
- Eight native route families are registered. Node `server/index.js` currently exposes 43 explicit method/path combinations; 24 have native Worker registrations and 19 remain.
- The remaining Node routes are Platform Admin (9), backup/restore (2), billing/Cashfree (6) and AI models/generation (2).
- Public API v1/integration-management paths and Data Migration paths are reserved as Worker-only; disabled Worker-only paths never fall through to Node/Render.

## Legacy API fallback and Render

The Worker has **no hard-coded Render API origin**.

- Production fallback is available only when both `RECRUITOS_API_ORIGIN` and `RECRUITOS_API_ORIGIN_ALLOWED_HOST` are explicitly configured.
- The origin must be HTTPS, contain no credentials/port/path/query/fragment, and match the exact allowed hostname.
- If either binding is missing or invalid, API proxying fails closed with a no-store `LEGACY_API_ORIGIN_MISSING` or origin-misconfiguration response.
- Preview fallback is disabled in `wrangler.preview.jsonc`. Preview API origins on `*.onrender.com` or the configured Production API origin are rejected.
- Render service `recruitos-api` (`srv-dbuut5jl550s73bocf9g`) remains active as standby. No service setting, DNS/traffic or deployment has been changed.

The explicit Production origin is a temporary rollback/fallback configuration for the remaining 19 Node-parity routes, not a claim that Render has been removed from the deployment.

## Worker and document reliability changes

- `worker-api/apiOriginPolicy.js` centralizes HTTPS origin allowlisting and Preview/Render collision checks.
- `worker-api/documentRoutes.js` now tracks newly uploaded private objects during document metadata writes. If the Supabase metadata write fails, uploaded objects are removed; if the write response is ambiguous, the route reads the tenant document snapshot and confirms the stored references before deciding whether cleanup is safe.
- A failed snapshot verification retains the uploaded objects rather than risking deletion of a file that may already be referenced by committed metadata.
- Cashfree webhook event validation is shared through `shared/cashfreeWebhook.js`; the streaming body-size guard remains in the Worker route.
- Data Migration owner verification uses the explicitly granted `recruitos_verify_integration_owner` RPC for preflight, while every persistence operation uses the same-transaction `*_authorized` RPC wrappers.

## Stable Preview

- Existing Worker: `recruitos-platform-preview`
- URL: https://recruitos-platform-preview.recruitos-app.workers.dev/
- Config: `wrangler.preview.jsonc`
- Legacy fallback: disabled
- Health route: enabled
- Gemini and Cashfree: disabled until Preview-only credentials and end-to-end validation are available
- Supabase Preview tenant/project/storage bindings: must be inspected in the RecruitOS Cloudflare account before enabling data-plane routes

The Preview homepage and live API health have not been freshly verified in this run. Do not treat checked-in configuration as proof of a successful deployment.

## Required release gates

1. Complete the remaining 19 Node method/path combinations, with one implementation per route family.
2. Reconcile all migrations against a disposable Preview PostgreSQL database; test RLS, grants, owner revocation, rollback and concurrent operations.
3. Verify password/session compatibility and tenant isolation with two synthetic Preview tenants.
4. Verify workspace CRUD, document save/read/delete, encrypted Storage, attachment imports, exports, billing sandbox and collections.
5. Run the full repository test suite, lint and Vite build.
6. Deploy a complete frontend `dist/` plus the exact Worker modules to the existing Preview Worker only.
7. Verify homepage, `/api/edge-health`, `/api/health`, `/api/edge-config-health`, login and frontend E2E.
8. Rehearse rollback to the still-active Render standby before any Production traffic change.
9. Only after all gates pass, disable the explicit legacy fallback in controlled stages and verify rollback.

## Safety boundary

- Do not deploy to Production Worker `recruitos` or run Production DB migrations during Preview work.
- Do not copy Production/customer data into Preview or send real payments/webhooks.
- Do not suspend/delete Render or change DNS/traffic before Preview acceptance and rollback evidence.
- Do not put secret values in Git or chat; inspect bindings first.
- Do not use a different project's Cloudflare connection for RecruitOS.
