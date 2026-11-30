# RecruitOS Release / Configuration Matrix

Canonical source branch: `codex/recruitos-clean-consolidation-20261129` at `c2d6260e7b4736c1b42d70c3b83d7dce49f33c1d` (194 commits ahead of main, 0 behind at last branch read).  
Production base: `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba`.  
Unintegrated candidate chain (9 commits): `ec8d05bac027041dcc6dc2c74d9cdd663c8bf3cd` → `6ca0b7e3a677d936d5047864cd674fc20a1a94e9` → `c716b7a28a139d9643c94bef5cf998eb04fc8689` → `6478863335037c9c8028fe0377c7d063cbc9d501` → `f5f25e4611281e7b6e78787d95640b1a74cda8bc` → `75bd01cfefe3674cab085fe27af923516e7bc7ff` → `08cc8be170baddbf4c4ff65784d4f4e5cd83aa88` → `05a412e8af5038dce6c6e90c1c43a1f65d6fb182` → `b946a13fb15d3240808882cd7b4e3fb777989458`; these nine commits are not on the canonical branch and have not been deployed. `main` remains the sole Production branch.

## Production vs Preview

| Setting | Production | Stable Preview |
|---|---|---|
| Worker | `recruitos` | `recruitos-platform-preview` |
| URL | Production hostname | https://recruitos-platform-preview.recruitos-app.workers.dev/ |
| Source | `main` only | Canonical consolidation branch |
| Wrangler config | `wrangler.jsonc` | `wrangler.preview.jsonc` |
| Last recorded version | Not changed or deployed in this run | `de8f171b-b8b4-40ea-9da5-54a8da236e6f` (not freshly revalidated in this run) |
| Last recorded deployment | Not changed | `aae6c968-569c-45d1-bdcd-6d8ce3e4090a` (previously reported 100%; not freshly revalidated) |
| Frontend assets | Existing Production assets; unchanged | `ASSETS` binding present; `dist/index.html`, CSS, JS, icons and favicon uploaded |
| Legacy API fallback | Guarded for remaining Node routes; requires explicit HTTPS origin and exact host allowlist | Disabled |
| Tenant references | Production tenant remains on Production | Preview tenant UUID is valid and distinct from the non-secret Production tenant reference |
| Allowed origin | Existing Production configuration; unchanged | Stable Preview URL configured |
| Health route | Existing Production configuration; unchanged | Enabled in Preview configuration |
| Supabase / authentication | Production environment; untouched | Connected Supabase account exposes one RecruitOS project and zero development branches; no isolated Preview project/branch was found, so it was not used. No Preview URL or service-role secret configured; login and tenant-backed CRUD are not ready |
| Documents / encryption | Production environment; untouched | Preview document encryption key and private-storage credentials absent |
| Backup / restore | Existing Node path retained | Backup export/restore flags disabled; restore handler is source-implemented but its SQL correction is only in the unintegrated candidate chain. No PostgreSQL replay or rollback has passed. |
| Billing / Cashfree | Existing Production path untouched | Billing and Cashfree flags disabled; no sandbox credentials configured. Candidate adds owner-only Cashfree sandbox payment verification and a service-role-only published-plan catalogue RPC. Worker billing reads now expose only active plans with currently effective published versions; draft prices are not returned. The UI requires a valid published `planVersionId` and a positive price for the selected interval; custom-price Enterprise is not self-service. The new catalogue migration is source-only and has not been applied. Payment verification still needs the database subscription projection wired into the billing GET response, so a confirmed payment may not yet be reflected in the current settings-based plan display. |
| Gemini / local AI | Existing Production path untouched | Gemini and local-Ollama compatibility flags disabled |
| Production DB / RLS | No change | No connection, migration, RLS change or data copy |

The Preview tenant reference was recovered from the prior Preview Worker version and restored together with the non-secret Production tenant reference. Both UUIDs were validated and compared without printing either value. No Production secret was copied into Preview.

## Preview build and deployment evidence

The existing Cloudflare Workers Builds trigger is attached to the existing Preview Worker only:

- Repository: `recruitosapp-collab/RecruitOS`.
- Watched branch: `codex/recruitos-clean-consolidation-20261129`.
- Production-service branch-preview setting is not freshly verified. A previous run observed an extra non-production branch-preview build under the existing `recruitos` service. Do not push the candidate chain until the owner confirms that service's Preview Builds are disabled; keep the existing `recruitos-platform-preview` as the only approved Preview target.
- Build command: `npm ci && npm test && npm run lint && npm run build`.
- Build image: Node.js `22.23.4`, npm `10.9.2`.
- Deploy command: `npx --yes wrangler@4.169.0 deploy --config wrangler.preview.jsonc`.
- Wrangler config uses `keep_vars=true` to preserve existing dashboard variables; the legacy AI-generation flag is explicitly false.
- Documentation-only paths are excluded from build triggers.
- Existing build trigger and account were reused; no new Worker, trigger, token or paid plan was created.

Last recorded successful build: `893a12c9-5def-44d1-8e19-370ea30b8e88`, source commit `c2d6260e7b4736c1b42d70c3b83d7dce49f33c1d`, version `de8f171b-b8b4-40ea-9da5-54a8da236e6f`. This deployment record was not freshly verified in the current run. The candidate chain ending at `b946a13` has not been built or deployed.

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

Current Node route inventory remains 43 method/path combinations, classified as:
- 33 fully functional native Worker parity registrations.
- 2 edge-only local-Ollama compatibility handlers that fail closed because local Ollama cannot run in Cloudflare.
- 7 source-implemented but feature-gated routes/mutations, including the Cashfree webhook and backup restore.
- 1 partially implemented Node route: `POST /api/billing/subscription`.
- 0 missing source implementations. The backup restore and Cashfree verify handlers are present in the unintegrated candidate chain, but their database/Preview acceptance gates remain open.

The signed owner-only `GET /api/backup` export is native and opt-in. The `POST /api/backup/restore` handler is source-implemented in the canonical branch, and the SQL syntax/billing-preservation correction is in the unintegrated candidate chain. Restore remains disabled: a safe restore needs a single tenant-locked transaction, AI-ledger idempotent merge, private-file upload compensation and ambiguous-write recovery. Do not apply the migration or enable restore until disposable Preview backup/restore and rollback tests pass.

Cashfree webhook source handling is signed, tenant-resolved from the persisted order, amount/provider-order bound and idempotent. Candidate `f5f25e4` adds a separate owner-only `POST /api/billing/cashfree/verify` endpoint using the official sandbox Get Payments for an Order API; it validates tenant, captured SUCCESS, payment currency, exact amount and any reported order currency, then idempotently persists the result. Both routes remain disabled until disposable PostgreSQL validation and signed Cashfree sandbox E2E pass. The UI refuses checkout while plans are draft-only and no published `planVersionId` is returned. Never send real payment/webhook activity.

Demo fixes already present in source: report `NaN` formatting, scheduled-interview date/status normalization, dashboard activity deduplication, interview requirement association, Draft invoice empty-state handling and vendor-count consistency. Document writes have private-file compensation and ambiguous-write recovery; live Preview Storage acceptance remains pending.

## What is and is not verified

Previously verified (not freshly revalidated in this run):
- Cloudflare Workers Build and complete frontend/Worker deployment to the existing stable Preview Worker.
- Last recorded Preview version `de8f171b-b8b4-40ea-9da5-54a8da236e6f` and deployment ID `aae6c968-569c-45d1-bdcd-6d8ce3e4090a`.
- ASSETS binding and uploaded frontend files.
- Preview/Production tenant references were valid and distinct.
- Full repository test command: 870/870 passed on deployed source commit `79355a9a7f57fce052edfee05803bafc600b1846`, not on the candidate chain.
- Lint and Vite build completed for that earlier deployed source.

Verified in the current run against unintegrated candidate source (no deployment):
- Cashfree verification handler executed in an isolated V8 harness across 13 scenarios: captured success with the documented response shape (no `order_currency`), cross-tenant denial, pending, amount mismatch, multiple-success conflict, already-paid recovery without provider credentials, provider failure, database failure, invalid client fields, unauthenticated, cross-origin and explicit non-INR order-currency rejection.
- Provider lookup used the fixed `https://sandbox.cashfree.com/pg/orders/{order_id}/payments` endpoint with mocked fetch; success, invalid order ID and malformed response cases were exercised without a real Cashfree request.
- Route registry recognized POST verify, rejected GET and kept the route disabled unless the explicit Preview sandbox flag/bindings were supplied.

Not yet verified:
- External HTTP response for homepage, `/api/health`, `/api/edge-health` or `/api/edge-config-health`. The execution environment's web and container egress could not resolve/access the Preview hostname; no HTTP response was obtained.
- Login, two-tenant data isolation, CRM CRUD, document Storage, imports/exports, Cashfree sandbox, or frontend E2E. Preview Supabase and encryption credentials are not configured.
- PostgreSQL migration replay, RLS, backup restore or rollback. No migration was applied and no shared database was modified.
- Candidate Billing.jsx Vite/JSX build and the full repository test/lint/build suite. The candidate chain has not been built or deployed.

## Production and Render safeguards

- Production Worker `recruitos`: untouched.
- Production database and RLS: untouched; no migrations or customer-data copies.
- DNS and traffic: untouched.
- Render standby `recruitos-api` (`srv-dbuut5jl550s73bocf9g`): last reported active/not suspended, Free plan, `main`, one instance, auto-deploy off, maintenance off; not freshly reverified in this run. No service settings or deployments were changed.
- GitHub Actions: no dispatch, retry or rerun.
- No real payment/webhook, no paid plan, no new spend.

Do not enable feature flags, cut Production traffic, disable rollback fallback, or remove Render until Preview secrets are configured, two-tenant isolation and all core workflows pass, and a tested rollback is proven.


## Published plan catalogue candidate (not deployed)

Candidate commit: `b946a13fb15d3240808882cd7b4e3fb777989458` (nine commits ahead of the canonical branch; no branch ref update).

- New source-only migration: `supabase/migrations/20261129196500_recruitos_published_plan_catalog.sql`.
- New RPC: `public.recruitos_published_plan_catalog(integer)`; returns only active plans with the latest currently effective published plan version, bounded to 50 rows.
- RPC execution is revoked from public, anon, authenticated and service_role, then granted only to service_role.
- No plan prices are seeded. No RLS/table changes are included.
- `worker-api/tenantStore.js` validates plan IDs, version UUIDs, INR currency, prices, trial days, duplicate plan IDs and published status.
- `worker-api/billingReadRoutes.js` uses published plans for both subscription and entitlements reads; catalogue failures fail closed and checkout requires a paid published plan plus an explicitly sandbox-ready provider.
- `src/Billing.jsx` hides draft prices, refuses free/custom-price/zero-price checkout, and only offers a plan when the selected monthly/annual interval has a positive published price.
- A published plan catalogue does not complete billing cutover: subscription GET still needs to read the database subscription projection updated by Cashfree reconciliation, rather than relying only on workspace settings.

Local isolated validation: 4 migration contract tests and 4 repository-method harness tests passed. These are not the full repository Node test suite or PostgreSQL execution. Full `npm test`, lint, build, PostgreSQL replay and Preview E2E remain pending.


## Preview data boundary verified on 2026-11-30

The stable `recruitos-platform-preview` Worker has a dedicated Preview tenant UUID and a configured Preview secret binding, but its `RECRUITOS_PREVIEW_SUPABASE_URL` is the same Supabase project URL used by the Production `recruitos` Worker. The tenant UUIDs differ; the database project does not. Therefore this Preview environment is not an isolated database. Do not create synthetic rows, run write-capable E2E, apply migrations, or change RLS there until tenant isolation, backup and rollback are proven. Current Preview auth/workspace flags are enabled, so avoid interactive/write flows; billing, Cashfree, backup, Platform Admin and AI generation flags remain disabled.

The stable Preview Worker's Workers Builds configuration is attached to the canonical branch, has `previews_enabled=false`, and uses the complete test/lint/build command before deploying with `wrangler.preview.jsonc`. The separate Production Worker `recruitos` has `previews_enabled=true`; its configuration was read only and was not changed. Use the stable Preview Worker's existing build trigger with a commit-hash build when a verified candidate is ready, rather than pushing a branch that could create an unwanted Production-service branch preview.


The owner-setup reconciliation migration source is restored under `20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql`, matching the already-applied Supabase migration version/name. Read-only Supabase metadata confirms this version is present and the function exists as SECURITY DEFINER with `search_path=public, pg_temp`, executable by `service_role` but not `anon` or `authenticated`. The source file was missing from the prior repository tree and is restored for history consistency; no migration was applied.


## Stable Preview deployment verified on 2026-11-30

- Stable Worker: `recruitos-platform-preview`
- URL: `https://recruitos-platform-preview.recruitos-app.workers.dev/`
- Cloudflare Workers Build: `90a44c65-7c2c-4818-adae-018f1928e85d`
- Source commit built: `17bc983f68ba7ae986fb0219f108ae8abeec857f`
- Worker version: `73d019df-cc4e-4f6d-9c8c-82e3191fce39` (version 13)
- Deployment: `8ca3ae70-cf15-4cff-895f-21ca921fd4fa`, 100% traffic allocation
- Build command: `npm ci && npm test && npm run lint && npm run build` — 915/915 tests passed; lint 18 warnings and 0 errors; Vite build succeeded.
- Worker upload: 543.49 KiB total / 112.48 KiB gzip; 6 asset files read, 2 uploaded, 3 already present; Worker startup 19 ms.
- Deploy command: `npx --yes wrangler@4.169.0 deploy --config wrangler.preview.jsonc` — successful.
- Preview setup-token and Supabase secret bindings remained present after deployment. Billing, Cashfree, backup, Platform Admin and AI route flags remain disabled.

The stable Preview and Production Workers use the same Supabase project URL, although their configured tenant UUIDs differ. No Preview data was written and no login/CRUD/billing E2E was run. Do not use this Preview for write-capable testing until an isolated database is available and tenant isolation, backup and rollback are proven. Direct HTTP smoke tests of the workers.dev hostname were blocked by the execution environment's DNS/egress policy; deployment/version evidence is verified, application HTTP responses are not.

The Production Worker `recruitos` remained on version `825ce64e-25af-46d2-b423-0546b0b0b0b8` at 100% traffic, last deployed 2026-11-25. Its Workers Builds config still has `previews_enabled=true`; the stable Preview Worker config has `previews_enabled=false`. Neither config was modified. The candidate was built by commit hash directly against the stable Preview Worker, avoiding a branch push and any Production-service preview build.


## Migration history reconciliation (read-only)

Supabase project `smabksaqfsnycavanyyv` reports applied migration `20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile`. A read-only catalog check confirmed `public.recruitos_bootstrap_workspace_owner_with_audit(uuid,jsonb,jsonb,jsonb)` exists, is SECURITY DEFINER with `search_path=public, pg_temp`, grants EXECUTE to `service_role`, and denies EXECUTE to `anon` and `authenticated`. The source migration is restored under that exact applied version so future migration history does not attempt to apply a second version of the same owner-setup function. No SQL was executed against the database other than read-only catalog queries.
