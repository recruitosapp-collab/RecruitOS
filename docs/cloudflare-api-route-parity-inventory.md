# RecruitOS Node-to-Worker Route Parity

Source snapshot: canonical branch `codex/recruitos-clean-consolidation-20261129`, commit `c2705f3c9a913e033cb69a8b78ebea046c4511fa`.

- Node route source: `server/index.js` blob `f02fc15699186e14f8df7c0209d71d5ca4e33348`
- Worker registry: `worker-api/routeConfig.js` blob `9a7bbff4122a1ebf957fc9fa505a656654a95ce9`
- Worker dispatcher: `worker.js` blob `43436f95e389de66e309af6c58ce660c420cd543`

The dispatcher now imports a shared API-origin policy. Legacy fallback has no default Render origin and requires an explicit HTTPS origin plus exact host allowlist. Preview rejects Render-hosted API origins and continues to disable legacy fallback.

## Summary

| Measure | Count |
|---|---:|
| Explicit Node method/path combinations | 43 |
| Native Worker method/path combinations | 29 |
| Remaining Node parity gaps | 14 |
| Canonical Worker route groups | 11 |

The 29 native registrations are the health, platform-admin status/workspace listing/controls/audit/details reads, auth/session, audit/team, roles, users, workspace, documents and settings routes. Platform-admin routes remain disabled in both checked-in configs until isolated tenant bindings and live authentication are verified. The native handler authenticates the current tenant session, checks the global `platform_admins` registry with the server-only service role, and requires an active platform-admin record before listing workspace metadata or reading controls/audit/details. Workspace-list, controls and details views record platform-admin audit events; audit reads are filtered by the target tenant and bounded to 500 events. Details return aggregate workspace, membership, usage and AI-credit summaries, not raw candidate records. Other platform-admin workspace mutation routes remain unported and are reserved as unsupported when the native family flag is enabled. A registration is not proof that its feature flag or required bindings are enabled in Preview.

## Native Worker parity (29)

| Node method/path | Worker group | Coverage |
|---|---|---|
| `GET /api/health` | health | Native |
| `GET /api/platform-admin/status` | platform-admin | Native; opt-in and tenant-authenticated |
| `GET /api/platform-admin/workspaces` | platform-admin | Native; platform-admin-only, metadata projection and audited |
| `GET /api/platform-admin/workspaces/:id/controls` | platform-admin | Native; platform-admin-only, read-only and audited |
| `GET /api/platform-admin/workspaces/:id/audit` | platform-admin | Native; target-tenant filtered and bounded to 500 |
| `GET /api/platform-admin/workspaces/:id/details` | platform-admin | Native; aggregate-only workspace/member/usage/credit summary and audited |
| `GET /api/auth/setup-status` | auth-session | Native |
| `POST /api/auth/setup` | auth-session | Native |
| `POST /api/auth/login` | auth-session | Native |
| `GET /api/auth/session` | auth-session | Native |
| `POST /api/auth/logout` | auth-session | Native |
| `GET /api/audit` | team | Native |
| `GET /api/roles` | team | Native |
| `POST /api/roles` | team | Native |
| `PATCH /api/roles/:id` | team | Native |
| `DELETE /api/roles/:id` | team | Native |
| `GET /api/users` | team | Native |
| `POST /api/users` | team | Native |
| `PATCH /api/users/:id` | team | Native |
| `DELETE /api/users/:id` | team | Native |
| `GET /api/workspace` | workspace | Native |
| `PUT /api/workspace` | workspace | Native |
| `GET /api/documents` | documents | Native |
| `PUT /api/documents` | documents | Native |
| `POST /api/documents` | documents | Native |
| `PATCH /api/documents/:id/retention` | documents | Native |
| `DELETE /api/documents/:id` | documents | Native |
| `GET /api/settings` | settings | Native |
| `PUT /api/settings` | settings | Native |

## Remaining Node parity gaps (14)

### Platform Admin (4)

| Node method/path | Coverage |
|---|---|
| `PATCH /api/platform-admin/workspaces/:id/controls` | Missing |
| `PATCH /api/platform-admin/workspaces/:id/plan` | Missing |
| `PATCH /api/platform-admin/workspaces/:id/trial` | Missing |
| `POST /api/platform-admin/workspaces/:id/credits` | Missing |

### Backup / restore (2)

| Node method/path | Coverage |
|---|---|
| `GET /api/backup` | Missing |
| `POST /api/backup/restore` | Missing |

### Billing / Cashfree (6)

| Node method/path | Coverage |
|---|---|
| `POST /api/billing/cashfree/webhook` | Gated native handler; guarded Node fallback remains when the Worker flag is off |
| `GET /api/billing/subscription` | Missing |
| `POST /api/billing/subscription` | Missing |
| `GET /api/billing/ai-ledger` | Missing |
| `POST /api/billing/ai-ledger` | Missing |
| `GET /api/billing/entitlements` | Missing |

The webhook is registered in the Cashfree Worker family, but it is not accepted as native cutover coverage while the Preview flag is off and sandbox webhook E2E has not passed. Checkout and AI top-up Worker routes are Worker-only paths, not Node parity routes.

### AI models / generation (2)

| Node method/path | Coverage |
|---|---|
| `GET /api/ai/models` | Missing |
| `POST /api/ai/generate` | Missing |

The Gemini Worker routes (`/api/ai/gemini/generate` and `/api/ai/gemini/consent`) are Worker-only paths and do not satisfy the two Node route combinations above.

## Worker-only route groups (not part of the 43 Node routes)

- Public API v1 and integration management/webhooks.
- Data Migration jobs, chunks, preview, commit, download and cancellation.
- Gemini generation and consent.
- Cashfree checkout and AI top-ups.

## Cutover rule

Do not disable the legacy fallback or remove the Render upstream while any of the 14 Node parity gaps remain, or until auth, tenant isolation, CRUD, billing, documents, imports/exports and frontend E2E pass in isolated Preview. The gated Cashfree webhook must also pass signed sandbox event tests before native cutover.
