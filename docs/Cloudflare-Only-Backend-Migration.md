# RecruitOS Cloudflare-Only Backend Migration

Last verified: 2026-11-27. Scope: `recruitosapp-collab/RecruitOS` only.

## Decision

RecruitOS production backend target is Cloudflare Workers + Supabase. Render is a temporary legacy dependency and must be removed after route parity, persistence, security, deployment and rollback checks pass. Do not add new production features to Render.

## Verified current implementation

- Cloudflare Worker `recruitos` serves the Vite frontend and SPA assets.
- `worker.js` still has a hard-coded `https://recruitos-api.onrender.com` production fallback.
- Worker-native handlers already exist for:
  - auth setup/login/session/logout (gated by `RECRUITOS_WORKER_AUTH_ROUTES_ENABLED`)
  - private documents (gated by `RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED`)
  - workspace (gated by `RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED`)
  - roles, users and audit reads (gated by `RECRUITOS_WORKER_TEAM_ROUTES_ENABLED`)
  - agency settings (gated by `RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED`)
- Those handlers use tenant-scoped Supabase storage and durable sessions, but the production rollout flags and live route parity have not yet been verified.
- The Node API still contains Node-only filesystem persistence and in-memory state. It cannot simply be copied into a Worker.
- Remaining Node route families include platform administration, backup/restore, billing/subscriptions/Cashfree webhooks/AI credit ledger, AI model/generation, plus any endpoints not yet covered by the Worker modules.
- Private document encryption and Supabase Storage handling already have a Worker-compatible module; parity and restore/key-recovery tests remain release gates.

## Migration matrix

| API area | Cloudflare implementation | Remaining work |
|---|---|---|
| Health / edge health | edge health exists | Add backend readiness contract against Supabase dependencies |
| Auth / sessions | Worker-native handlers and durable session table | Verify setup/login/session/logout in production-like staging; remove fallback |
| Roles / users / audit | Worker-native team handler | Verify write paths, role permissions, audit and concurrent updates |
| Workspace | Worker-native handler | Verify full CRUD, tenant isolation and limits |
| Documents / private files | Worker-native route and encrypted Supabase Storage adapter | Verify upload/download/delete/retention, file compatibility and key recovery |
| Agency settings | Worker-native route | Verify all settings fields and permission visibility |
| Platform admin | Node API only in current main | Port tenant registry, workspace controls, plans, trial, credits and admin audit |
| Backup / restore | Node API only in current main | Design Worker-compatible export/restore with strict validation, staged restore and compensation |
| Billing / subscriptions | Node API only in current main | Port entitlements, subscription lifecycle, Cashfree order verification/webhook, invoices and atomic state transitions |
| AI credits / AI generation | Node API only in current main; Ollama path is local Node runtime | Port credit reservation/commit/refund to durable Supabase RPC and Gemini provider to Worker; do not expose API keys |
| Background/scheduled work | Not fully inventoried | Inventory scheduled jobs and move to Cloudflare Queues/Workflows/Cron only where required |

## Execution order

1. **Inventory and freeze new Render-only work.** All new backend work targets Worker-compatible modules.
2. **Verify and test existing native routes.** Run unit/contract tests and staged live checks using synthetic data. Confirm route flags, Supabase URL, service-role secret, tenant ID, encryption key and setup token are present without exposing values.
3. **Port remaining route families** in small PRs: platform admin; billing and AI credits; backup/restore; remaining API routes.
4. **Move Gemini integration to the Worker.** The Cloudflare Worker must read `GEMINI_API_KEY` as a Worker secret. Do not configure Gemini only on Render or expose it to browser code. Preserve durable credit idempotency and refund/release behaviour.
5. **Remove the proxy fallback.** Only after all routes are implemented and tested, remove `PRODUCTION_API_ORIGIN` and make missing backend routes fail closed on the Worker.
6. **Update release automation.** Replace Render preflight/postflight checks with Worker and Supabase readiness checks.
7. **Cut over and prove rollback.** Run full signed-in E2E, tenant-isolation, billing, backup/restore and document-storage tests; monitor that Worker logs show no Render traffic.
8. **Retire Render.** Disable/delete the Render service only after zero-traffic verification and a documented rollback window.

## Explicit non-goals / safety

- Do not change or delete production data during this migration.
- Do not blindly merge the old, highly diverged tenant foundation PR.
- Do not apply draft migrations directly to production before schema reconciliation and staging.
- Do not replace the Render URL with a guessed URL or point the Worker to itself.
- Do not delete Render before Cloudflare parity and rollback are proven.
- Do not put secrets in GitHub, frontend bundles, logs or chat.
- Do not add Recruzant AI code or PRDs; this document is RecruitOS-only.
