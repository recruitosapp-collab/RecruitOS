# RecruitOS Node / Cloudflare Worker API route-parity inventory

**Snapshot:** `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba` (2026-11-28 review).  
**Sources:** `server/index.js` (Node compatibility API) and `worker.js` (Cloudflare entrypoint).

This inventory describes the checked-in `main` baseline and the small main-based integration increment in PR #188. It does not treat unmerged sibling PR code as deployed or enabled.

## Current Worker dispatch on main

The main Worker has five explicit feature-flagged native route families:

| Worker route family | Paths / methods dispatched | Required flag |
|---|---|---|
| Auth/session | `POST /api/auth/setup`, `POST /api/auth/login`, `GET /api/auth/setup-status`, `GET /api/auth/session`, `POST /api/auth/logout` | `RECRUITOS_WORKER_AUTH_ROUTES_ENABLED` |
| Documents/private files | `/api/documents` and `/api/documents/*` | `RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED` |
| Workspace | `/api/workspace` | `RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED` |
| Team/users/roles/audit | `/api/roles*`, `/api/users*`, `GET /api/audit` | `RECRUITOS_WORKER_TEAM_ROUTES_ENABLED` |
| Settings | `/api/settings` | `RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED` |

The Worker also has a direct `GET /api/edge-health` endpoint. PR #188 aliases `GET /api/health` to the same local response, preserving the health-check contract without calling an upstream.

The main branch does not contain `worker-api/routeConfig.js`; route selection is currently explicit in `worker.js`. Each native family is default-off unless its binding is exactly `true`.

## Node API route matrix

| Node route family | Node methods and paths | Worker-native on main / PR #188 | Current gap |
|---|---|---|---|
| Health | `GET /api/health` | Yes, direct Worker response | Health parity added by PR #188 |
| Auth/session | `GET /api/auth/setup-status`, `POST /api/auth/setup`, `POST /api/auth/login`, `GET /api/auth/session`, `POST /api/auth/logout` | Yes, behind auth flag | Full authenticated staging still required |
| Audit | `GET /api/audit` | Yes, behind team flag | Unsupported methods are not explicitly dispatched by the main condition |
| Roles | `GET/POST /api/roles`, `PATCH/DELETE /api/roles/:id` | Yes, behind team flag | Full role CRUD and session-revocation E2E pending |
| Users | `GET/POST /api/users`, `PATCH/DELETE /api/users/:id` | Yes, behind team flag | Full user CRUD and membership E2E pending |
| Platform Admin | `GET /api/platform-admin/status`, `GET /api/platform-admin/workspaces`, `GET/PATCH /api/platform-admin/workspaces/:tenantId/controls`, `PATCH .../plan`, `PATCH .../trial`, `POST .../credits`, `GET .../audit`, `GET .../details` | No | Legacy Render path on main; open PR chain is not yet staging-accepted |
| Backup | `GET /api/backup`, `POST /api/backup/restore` | No | Keep separate; owner confirmed no customer data and no need for exporter polish absent new local assets |
| Billing | `POST /api/billing/cashfree/webhook`, `GET/POST /api/billing/subscription`, `GET/POST /api/billing/ai-ledger`, `GET /api/billing/entitlements` | No | Billing/Cashfree PR chain remains default-off and staging-gated |
| Settings | `GET/PUT /api/settings` | Yes, behind settings flag | Atomic settings + audit migration remains source-only and staging-gated |
| AI | `GET /api/ai/models`, `POST /api/ai/generate` | No | Node implementation calls local Ollama at `127.0.0.1:11434`; Cloudflare needs the separate Gemini implementation. No `/api/ai/extract-resume` handler exists on main |
| Workspace / ATS | `GET/PUT /api/workspace` | Yes, behind workspace flag | Relational registry views and atomic generic workspace integration must be reconciled with Core ATS siblings |
| Documents/private files | `GET/PUT/POST /api/documents`, `PATCH /api/documents/:id/retention`, `DELETE /api/documents/:id` | Yes, behind documents flag | Metadata/audit and Storage compensation still need full staging verification |

## Legacy fallback behavior

On main, any `/api` request not returned by an enabled native handler is sent to the configured API origin. Production defaults to the hard-coded `https://recruitos-api.onrender.com`; preview requires `RECRUITOS_PREVIEW_API_ORIGIN`.

PR #188 adds an opt-in guard after native dispatch and before origin validation or `fetch`:

- When `RECRUITOS_DISABLE_LEGACY_API_FALLBACK !== 'true'`, existing fallback behavior is unchanged.
- When the binding is exactly `true`, any still-unhandled `/api` path returns HTTP 501 `WORKER_LEGACY_FALLBACK_DISABLED` with `Cache-Control: no-store`.
- The guard does not block Worker-native routes such as `/api/health`.
- The guard is a staging/release gate, not a production cutover. Production binding remains unchanged and Render remains available as standby.

## Release gaps

1. Platform Admin native route chain and its SQL migration require disposable PostgreSQL replay, rollback and two-tenant authorization tests.
2. Generic workspace/settings/team atomic RPC migrations remain source-only until disposable staging verifies transaction rollback and concurrency.
3. Documents require authenticated upload/download, metadata/audit atomicity and post-commit Storage cleanup compensation.
4. Billing/Cashfree requires raw-byte signature verification, webhook replay/idempotency, subscription and AI-credit lifecycle staging.
5. AI models/resume extraction must use Worker-native providers; Node-only Ollama endpoints cannot be assumed available in Workers.
6. Public API/webhooks, privacy requests and normalized registry read APIs remain separate default-off sibling increments.
7. Full repository Node tests, Vite build, lint, authenticated CRUD, two-tenant isolation and frontend E2E must pass before disabling fallback.

No route flag, secret, production Worker, Supabase migration or Render setting was changed by PR #188.
