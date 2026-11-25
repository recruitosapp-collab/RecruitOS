# Cloudflare Worker platform administration routes

The Worker-native platform-admin API is gated and disabled by default with `RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED`.

It preserves the existing server API surface:

- `GET /api/platform-admin/status`
- `GET /api/platform-admin/workspaces`
- `GET /api/platform-admin/workspaces/:tenantId/details`
- `GET/PATCH /api/platform-admin/workspaces/:tenantId/controls`
- `PATCH /api/platform-admin/workspaces/:tenantId/plan`
- `PATCH /api/platform-admin/workspaces/:tenantId/trial`
- `POST /api/platform-admin/workspaces/:tenantId/credits`
- `GET /api/platform-admin/workspaces/:tenantId/audit`

Every non-status operation verifies the signed-in account against the service-role-only `platform_admins` table. Workspace reads and writes are explicitly filtered by the target tenant UUID. Plan, trial, feature-control, suspension and AI-credit changes preserve the existing validation and write platform-admin audit events.

Required Worker values are `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, and `RECRUITOS_TENANT_ID`. Keep the feature flag off until the auth/session cutover is complete and the platform-admin regression suite and end-to-end checks pass. Roll back by setting the flag to `false`; the Worker then leaves these routes on the legacy API origin.
