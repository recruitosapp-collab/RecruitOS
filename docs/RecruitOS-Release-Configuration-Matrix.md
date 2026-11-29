# RecruitOS Release / Configuration Matrix

Canonical source branch: `codex/recruitos-clean-consolidation-20261129`  
Preview source commit: `79355a9a7f57fce052edfee05803bafc600b1846` (complete frontend and Worker build).  
Production base: `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba`.  
The later canonical-branch commits update release documentation only; they do not change the deployed application code. `main` remains the sole Production branch.

## Production vs Preview

| Setting | Production | Stable Preview |
|---|---|---|
| Worker | `recruitos` | `recruitos-platform-preview` |
| URL | Production hostname | https://recruitos-platform-preview.recruitos-app.workers.dev/ |
| Source | `main` only | Canonical consolidation branch |
| Wrangler config | `wrangler.jsonc` | `wrangler.preview.jsonc` |
| Active version | Not changed or deployed in this run | Version **5**, ID `8fcc7ac7-71fb-4319-8e19-370ea30b8e88` |
| Active deployment | Not changed | `aae6c968-569c-45d1-bdcd-6d8ce3e4090a` (100%) |
| Frontend assets | Existing Production assets; unchanged | `ASSETS` binding present; `dist/index.html`, CSS, JS, icons and favicon uploaded |
| Legacy API fallback | Guarded for remaining Node routes; requires explicit HTTPS origin and exact host allowlist | Disabled |
| Tenant references | Production tenant remains on Production | Preview tenant UUID is valid and distinct from the non-secret Production tenant reference |
| Allowed origin | Existing Production configuration; unchanged | Stable Preview URL configured |
| Health route | Existing Production configuration; unchanged | Enabled in Preview configuration |
| Supabase / authentication | Production environment; untouched | Connected Supabase account exposes one RecruitOS project and zero development branches; no isolated Preview project/branch was found, so it was not used. No Preview URL or service-role secret configured; login and tenant-backed CRUD are not ready |
| Documents / encryption | Production environment; untouched | Preview document encryption key and private-storage credentials absent |
| Backup / restore | Existing Node path retained | Backup export flag disabled; restore not implemented natively |
| Billing / Cashfree | Existing Production path untouched | Billing and Cashfree flags disabled; no sandbox credentials configured |
| Gemini / local AI | Existing Production path untouched | Gemini and local-Ollama compatibility flags disabled |
| Production DB / RLS | No change | No connection, migration, RLS change or data copy |

The Preview tenant reference was recovered from the prior Preview Worker version and restored together with the non-secret Production tenant reference. Both UUIDs were validated and compared without printing either value. No Production secret was copied into Preview.

## Preview build and deployment evidence

The existing Cloudflare Workers Builds trigger is attached to the existing Preview Worker only:

- Repository: `recruitosapp-collab/RecruitOS`.
- Watched branch: `codex/recruitos-clean-consolidation-20261129`.
- `previews_enabled=false`; no branch-specific Worker is created.
- Build command: `npm ci && npm test && npm run lint && npm run build`.
- Build image: Node.js `22.23.4`, npm `10.9.2`.
- Deploy command: `npx --yes wrangler@4.169.0 deploy --config wrangler.preview.jsonc`.
- Wrangler config uses `keep_vars=true` to preserve existing dashboard variables; the legacy AI-generation flag is explicitly false.
- Documentation-only paths are excluded from build triggers.
- Existing build trigger and account were reused; no new Worker, trigger, token or paid plan was created.

Successful build: `8a698ef2-36ed-4bcb-96f5-af7a85ce1594`, source commit `79355a9a7f57fce052edfee05803bafc600b1846`.

| Build stage | Verified result |
|---|---|
| `npm ci` | Completed; 0 reported vulnerabilities |
| `npm test` | **870 passed, 0 failed** |
| `npm run lint` | Completed; 14 warnings, 0 errors |
| `npm run build` | Completed |
| Vite assets | 5 files uploaded: HTML, CSS, JS, icons and favicon |
| Upload size | 506.32 KiB total; 105.71 KiB gzip |
| Wrangler deploy | Completed successfully; version 4 uploaded and deployed |
| Final Preview settings | Version 5 created by a Preview-only settings update; version 5 is the active 100% deployment |

The six added Cashfree webhook failure-path tests passed within the 870-test run. They cover verifier exceptions, non-boolean verification results, digest exceptions/invalid digests, failed idempotent database apply, and unknown signed orders. No real payment or webhook was sent.

Cloudflare reports `has_reached_build_minutes_limit=false`. The existing Workers Builds Free allowance was used; no paid build plan or account billing change was made. The Worker's existing `usage_model=standard` was not changed. New spend: **$0**.

## Live Preview bindings — read-only verified

The active Preview Worker has `has_modules=true`, `has_assets=true`, and an `ASSETS` binding.

Verified Preview configuration:
- `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true`.
- `RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED=true`.
- `RECRUITOS_PREVIEW_ALLOWED_ORIGINS` contains the stable Preview origin.
- `RECRUITOS_PREVIEW_TENANT_ID` and `RECRUITOS_TENANT_ID` are valid and distinct.
- Platform Admin, billing, backup, Cashfree, Gemini and local-AI feature flags remain disabled.
- No `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, Production document key, Production setup token, or Production webhook/Cashfree credential is bound to Preview.
- Preview secret inventory is currently empty.

Preview-only bindings required before login and tenant-backed workflows can be enabled (create them in the RecruitOS Cloudflare account; never paste values into chat):
- `RECRUITOS_PREVIEW_SUPABASE_URL` (non-secret Preview project URL).
- `RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY`.
- `RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY`.
- `RECRUITOS_PREVIEW_BACKUP_SIGNING_KEY`.
- `RECRUITOS_PREVIEW_SETUP_TOKEN`.
- `RECRUITOS_PREVIEW_WEBHOOK_ENCRYPTION_KEY`.
- For sandbox billing only: `RECRUITOS_PREVIEW_CASHFREE_ENV=sandbox`, `RECRUITOS_PREVIEW_CASHFREE_CLIENT_ID`, `RECRUITOS_PREVIEW_CASHFREE_CLIENT_SECRET`, and `RECRUITOS_PREVIEW_CASHFREE_WEBHOOK_SECRET`.
- For Gemini only after owner consent: `RECRUITOS_PREVIEW_GEMINI_API_KEY`.

The binding inventory was inspected before identifying these missing values. Do not reuse Production secrets or connect Preview to the shared Production database.

## Worker parity and safety gates

Current route inventory: 43 Node method/path combinations, classified as:
- 33 fully functional native Worker parity registrations.
- 2 edge-only local-Ollama compatibility handlers that fail closed because local Ollama cannot run in Cloudflare.
- 6 source-implemented but feature-gated routes/mutations, including the Cashfree webhook.
- 1 partially implemented route.
- 1 missing native implementation: `POST /api/backup/restore`.

The signed owner-only `GET /api/backup` export is native and opt-in. Native restore remains withheld: the legacy Node restore performs multiple store writes with best-effort compensation, while Worker exports use a tenant-bound signed v2 envelope. A safe restore needs a single tenant-locked database transaction, AI-ledger idempotent merge, private-file upload compensation and ambiguous-write recovery. Do not enable restore or apply its migration until disposable Preview backup/restore and rollback tests pass.

Cashfree webhook source handling is signed, tenant-resolved from the persisted order, amount/provider-order bound and idempotent. It remains disabled until disposable PostgreSQL validation and signed Cashfree sandbox E2E pass. Never send real payment/webhook activity.

Demo fixes already present in source: report `NaN` formatting, scheduled-interview date/status normalization, dashboard activity deduplication, interview requirement association, Draft invoice empty-state handling and vendor-count consistency. Document writes have private-file compensation and ambiguous-write recovery; live Preview Storage acceptance remains pending.

## What is and is not verified

Verified:
- Canonical Cloudflare Workers Build and complete frontend/Worker deployment to the existing Preview Worker.
- Active Preview version 5 and 100% deployment allocation via Cloudflare API.
- ASSETS binding and uploaded frontend files.
- Preview/Production tenant references are valid and distinct.
- Full repository test command: 870/870 passed.
- Lint and Vite build completed.

Not yet verified:
- External HTTP response for homepage, `/api/health`, `/api/edge-health` or `/api/edge-config-health`. The execution environment's web and container egress could not resolve/access the Preview hostname; no HTTP response was obtained.
- Login, two-tenant data isolation, CRM CRUD, document Storage, imports/exports, Cashfree sandbox, or frontend E2E. Preview Supabase and encryption credentials are not configured.
- PostgreSQL migration replay, RLS, backup restore or rollback. No migration was applied and no shared database was modified.

## Production and Render safeguards

- Production Worker `recruitos`: untouched.
- Production database and RLS: untouched; no migrations or customer-data copies.
- DNS and traffic: untouched.
- Render standby `recruitos-api` (`srv-dbuut5jl550s73bocf9g`): freshly verified active/not suspended, Free plan, `main`, one instance, auto-deploy off, maintenance off; latest deployment `dep-dc09s6l6e07s73c4e5pg` remains Live. No service settings or deployments were changed.
- GitHub Actions: no dispatch, retry or rerun.
- No real payment/webhook, no paid plan, no new spend.

Do not enable feature flags, cut Production traffic, disable rollback fallback, or remove Render until Preview secrets are configured, two-tenant isolation and all core workflows pass, and a tested rollback is proven.
