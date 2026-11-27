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
- Those handlers use tenant-scoped Supabase storage and durable sessions. Live Worker settings currently expose none of the ten route flags, so the source modules are not enabled in the deployed configuration.
- The Node API still contains Node-only filesystem persistence and in-memory state. It cannot simply be copied into a Worker.
- Remaining Node-owned or incomplete route families include platform-admin mutations, Cashfree/webhook and durable billing writes, AI model/extract routes and Gemini route registration, plus any endpoint not covered by Worker modules. Core ATS/CRM relational reads and writes are now present in the Worker workspace route source, but remain gated pending migration and staging verification.
- Private document encryption and Supabase Storage handling already have a Worker-compatible module; parity and restore/key-recovery tests remain release gates.

## Migration matrix

| API area | Cloudflare implementation | Remaining work |
|---|---|---|
| Health / edge health | `/api/edge-health` is live-source native; PR #141 adds `/api/health` in source | The deployed Worker still lacks `/api/health`; backend readiness and staging smoke remain pending |
| Auth / sessions | Worker-native handlers and durable session table | Verify setup/login/session/logout in production-like staging; remove fallback |
| Roles / users / audit | Worker-native team handler | Verify write paths, role permissions, audit and concurrent updates |
| Workspace | Worker-native handler; PR #128/#138 adds relational Requirements and Candidate Registry reads/writes through the same route | Verify full CRUD, tenant isolation, legacy projection reconciliation and limits in isolated staging |
| Documents / private files | Worker-native route and encrypted Supabase Storage adapter | Verify upload/download/delete/retention, file compatibility and key recovery |
| Agency settings | Worker-native route | Verify all settings fields and permission visibility |
| Platform admin | Worker read-only GET status/workspaces in PR #139 | Port details/controls/audit; plan/trial/credit mutations remain AI Billing-owned |
| Backup / restore | Worker-native signed handlers exist behind an explicit flag | Live backup signing key is absent; tenant/private-file inventory and signed restore/rollback drill remain blocked |
| Billing / subscriptions | Worker-native read-only subscription/entitlement/ledger reads exist | AI Billing owns durable subscription mutations, Cashfree verification/webhooks and ledger writes; do not enable before its staging contract passes |
| AI credits / AI generation | Gemini Worker module exists in PR #136 but is not registered in this platform branch; live Gemini key binding is absent | AI Billing owns durable credit reservation/settlement; register Gemini only after key and consent prerequisites are verified; never expose keys |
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


## 2026-11-27 live Cloudflare runtime update

The deployed `recruitos` Worker currently has the RecruitOS agency tenant binding and the expected Supabase project/private-bucket bindings, but none of the ten Worker route flags is present. The backup signing key, Gemini key and Preview tenant binding are also absent. The deprecated fallback-disable binding is false and is not referenced by the deployed script. The deployed script still contains the Render origin; the source-only `/api/health` alias has not yet been deployed.

Cloudflare resource inventory returned zero D1 databases, KV namespaces, Durable Object namespaces, Queues and custom Worker domains. R2 is not enabled. The Supabase private bucket has zero objects, but Render's local filesystem remains uninspected.

**Production tenant gate remains blocked:** the Render connector does not expose `RECRUITOS_TENANT_ID`; the Cloudflare Worker match is independent evidence and is not a substitute. Do not migrate stores, create a backup from the Preview tenant, enable route flags, deploy or delete Render until the Render tenant and local private files are verified and an encrypted restore-tested export exists.
