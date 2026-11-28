# RecruitOS Build-Phase Configuration Snapshot — 2026-11-28

Scope: count-only, read-only inventory of essential configuration and test-data presence. No row payloads, identities, file names, object keys, secret values or Preview tenant data were read.

## Supabase project

| Setting | Observed value |
|---|---|
| Project | RecruitOS |
| Project ref | smabksaqfsnycavanyyv |
| Region | ap-south-1 |
| Status | ACTIVE_HEALTHY |
| PostgreSQL | 17.12 |
| Development branches | 0 |

## Count-only data inventory

| Area | Count |
|---|---:|
| public.agencies | 2 |
| public.workspace_stores | 7 |
| public.workspace_memberships | 0 |
| public.recruitos_sessions | 0 |
| public.ai_credit_ledger | 0 |
| public.platform_admins | 1 |
| public.platform_admin_audit_events | 0 |
| public.platform_workspace_controls | 0 |
| auth.users | 0 |
| auth.identities | 0 |
| auth.sessions | 0 |
| storage.buckets | 1 |
| storage.objects | 0 |

Applied application migrations (10):

- 20261118131529 — recruitos_workspace_store
- 20261120093942 — recruitos_ai_credit_ledger_atomic
- 20261120094115 — recruitos_ai_credit_rpc_validation
- 20261120095807 — recruitos_tenant_admin_foundation
- 20261124092324 — platform_workspace_controls
- 20261124094010 — recruitos_worker_sessions
- 20261124115813 — recruitos_atomic_owner_setup
- 20261124121244 — recruitos_atomic_user_updates
- 20261125063529 — recruitos_cashfree_worker_payments
- 20261125063811 — recruitos_cashfree_worker_payment_fix

## Repository/Worker configuration

- wrangler.jsonc: Worker name recruitos; entrypoint worker.js; compatibility date 2026-11-19; static assets served through ASSETS; no route flags or explicit API-origin variable are defined in this file.
- worker.js on main still contains the hard-coded standby origin https://recruitos-api.onrender.com.
- The runtime fallback switch is RECRUITOS_DISABLE_LEGACY_API_FALLBACK. The previous read-only dashboard inspection recorded it as false; this run did not have access to the RecruitOS Cloudflare control plane, so the live dashboard value was not rechecked.

## Render standby

- Service: recruitos-api
- Service ID: srv-dbuut5jl550s73bocf9g
- Workspace: tea-dbuj5hdg1s2s73c16n20
- Last observed state: active, unsuspended, maintenance mode disabled, one instance, auto-deploy off.
- No service settings, deployment, suspension or deletion were performed.

## Safety notes

- All Supabase queries in this run were SELECT/count-only.
- No migrations were applied and no production DB writes occurred.
- No Preview tenant data was copied to production.
- No customer-data exporter/restore workflow was built; the owner confirmed no client/customer production data exists.
- No secret values, user identities, document names or storage object keys were read.

## Fresh read-only count check — 2026-11-28 13:00 IST

Project `RecruitOS` (`smabksaqfsnycavanyyv`) is `ACTIVE_HEALTHY`, PostgreSQL 17.12, region `ap-south-1`. This update contains counts only; no row payloads, user identities, email addresses, file names, object keys or secret values were read.

| Table | Rows |
|---|---:|
| `public.agencies` | 2 |
| `public.workspace_stores` | 7 |
| `public.ai_credit_ledger` | 0 |
| `public.workspace_memberships` | 0 |
| `public.platform_admins` | 1 (identity not read) |
| `public.platform_admin_audit_events` | 0 |
| `public.platform_workspace_controls` | 0 |
| `public.recruitos_sessions` | 0 |
| `auth.users` | 0 |
| `auth.identities` | 0 |
| `auth.sessions` | 0 |
| `storage.buckets` | 1 |
| `storage.objects` | 0 |

Workspace-store row counts by key (no payloads read): `audit-events=1`, `roles=2`, `sessions=1`, `settings=1`, `users=1`, `workspace=1`; no `documents` store row. Ten application migrations are applied. No migration was applied during this check.

No production writes, Preview data copies or data exports were performed. The owner-confirmed build-phase/no-customer-data scope remains in effect; the two agency rows and seven workspace-store rows were not inspected or classified by content.


## Fresh read-only configuration and standby check — 2026-11-28 13:58 IST

Supabase project `RecruitOS` (`smabksaqfsnycavanyyv`) remains `ACTIVE_HEALTHY`, PostgreSQL 17.12, `ap-south-1`. Ten application migrations are applied; no migration was applied during this check.

| Count-only inventory | Rows |
|---|---:|
| `public.agencies` | 2 |
| `public.workspace_stores` | 7 |
| `public.ai_credit_ledger` | 0 |
| `public.workspace_memberships` | 0 |
| `public.platform_admins` | 1 (identity not read) |
| `public.platform_admin_audit_events` | 0 |
| `public.platform_workspace_controls` | 0 |
| `public.recruitos_sessions` | 0 |
| `auth.users` / `auth.identities` / `auth.sessions` | 0 / 0 / 0 |
| `storage.objects` | 0 |

Workspace-store counts by key only: `audit-events=1`, `roles=2`, `sessions=1`, `settings=1`, `users=1`, `workspace=1`; no documents store row. No payloads, identities, email addresses, filenames, object keys or secrets were read.

Supabase Security Advisor reports eight RLS-enabled public tables with no policies (INFO). These tables are currently intended for service-role-only server access; no direct browser access or new policy was enabled. Performance Advisor reports three unused indexes on memberships, platform-admin audit events and durable sessions; no index was removed in this build-phase/low-traffic state.

### Render read-only status

The exact `recruitos-api` service remains active, unsuspended, maintenance disabled, one instance, auto-deploy off, Node runtime, branch `main`, region Oregon. Latest live deployment is `dep-dc09s6l6e07s73c4e5pg` on `f39904e4f33bd94b488033fe808fb56ef0f3e59a` (20 Nov 2026).

Last-24-hour HTTP request logs and HTTP/CPU/memory/instance metrics returned no samples. This does not prove zero upstream traffic. Six deployments for commit `49da3a27bcbf6578707fc375585223d3f5024480` on 18 Nov had successful build events but ended `nonZeroExit: 1` with `evicted: false`; a later attempt for the same commit succeeded at 18:57 UTC. Exact-window build/app logs were empty, so the non-zero exit source remains unconfirmed.

### Remaining Render references

- `worker.js` still defines `PRODUCTION_API_ORIGIN = https://recruitos-api.onrender.com`, with `RECRUITOS_API_ORIGIN` override and `RECRUITOS_PREVIEW_API_ORIGIN` for preview. The Worker has one generic upstream `fetch(upstreamRequest)` path after native dispatch and fallback guard.
- `.github/workflows/cloudflare-production-deploy.yml` directly curls Render `/api/health` and `/api/auth/setup-status` before deploying the Worker. It triggers on push to `production-readiness` and has a job-level ref guard for that branch. A GitHub ref lookup for `production-readiness` returned 404, so this workflow is not currently usable through that branch push; a `workflow_dispatch` from another ref would also fail the job-level guard. Do not change this release workflow until the isolated staging and rollback contract are accepted.
- `worker.test.js` deliberately asserts the Render rollback origin. README, recovery/launch checklists and production launch plan still describe the outstanding Render dependency.

No production Cloudflare setting was read or changed in this run. The previously recorded fallback switch value remains historical evidence only; it was not rechecked live. No Render setting/deployment, production DB write, migration, Preview-to-production copy or secret read occurred.

## Fresh read-only count check — 2026-11-28 15:02 IST

Supabase project smabksaqfsnycavanyyv is ACTIVE_HEALTHY (PostgreSQL 17.12, ap-south-1). No row payloads, identities, filenames, object keys or secret values were read.

| Inventory | Count |
|---|---:|
| Applied application migrations | 10 |
| Agencies | 2 |
| Workspace-store rows | 7 |
| Workspace memberships | 0 |
| Supabase Auth users | 0 |
| Supabase Auth sessions | 0 |
| RecruitOS durable sessions | 0 |
| AI credit ledger rows | 0 |
| Platform admins/allowlist rows | 1 |
| Platform-admin audit events | 0 |
| Platform workspace controls | 0 |
| Storage buckets | 1 |
| Storage objects | 0 |
| Supabase development branches | 0 |

Workspace-store key counts: audit-events 1, roles 2, sessions 1, settings 1, users 1, workspace 1. No documents store row. All queries were SELECT/count-only; no migration, data write or Preview-to-production copy occurred.

## Run 11 final read-only refresh — 2026-11-28

### Supabase RecruitOS
Project `smabksaqfsnycavanyyv`, ACTIVE_HEALTHY, PostgreSQL 17.12, region ap-south-1. Count-only inventory: 10 applied migrations; 2 agencies; 7 workspace-store rows; 0 Auth users, identities, refresh tokens and sessions; 0 `workspace_memberships`; 0 `recruitos_sessions`; 0 AI-credit rows; 0 platform-admin audit events; 0 workspace controls; 1 platform-admin allowlist row (identity not read); 1 Storage bucket and 0 objects; 0 development branches. Workspace-store keys: audit-events 1, roles 2, sessions 1, settings 1, users 1, workspace 1. No payloads, identities, filenames or secrets read.

### Production Cloudflare Worker
Worker `recruitos` remains unchanged. Read-only settings: compatibility date 2026-11-19; compatibility flags empty; `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`; no `RECRUITOS_WORKER_*` flags. Binding names include ASSETS, Supabase URL/service key, tenant ID, setup token, document encryption key and private-document bucket. Secret values were not read. Observability is not configured on production.

### Isolated Cloudflare preview
`recruitos-cutover-staging-20261128-r11`: deployment `057fcbf8-c518-4a5d-bcc3-133e330c4dc5`, version `dfc348db-9350-4635-8c9e-326992dcbb61`, 18 application modules, workers.dev enabled, preview URLs disabled, Observability enabled. Only synthetic bindings are present (invalid Supabase hostname, synthetic tenant and fake keys); no production DB, secret or storage binding. Fallback is disabled in this preview and the five route flags are enabled for dispatch testing. Real edge HTTP execution remains unverified.

### Render standby
Exact service `srv-dbuut5jl550s73bocf9g` remains active, unsuspended, maintenance disabled, one instance, branch main, auto-deploy off, health check `/api/health`. Event `evt-dc1ke660tbcc73arhrp0` records deletion of `production-readiness` on 22 Nov 2026 and service branch switch to main. 27–28 Nov request logs and HTTP/CPU/memory/instance metrics returned no samples; traffic volume is unknown. No Render setting/deployment changed.



### Latest isolated preview version

The current PR #188 source head `3c0397e679808aeac97ef892636b28007bf97395` is deployed to `recruitos-cutover-staging-20261128-r11` as deployment `61a5ad0d-4d9d-4e9b-8615-25a0aea1671c`, version `17dc47a0-ef63-4de7-9c07-81658e0e1ad2`. The preview uses 18 modules, synthetic-only bindings, `nodejs_compat`, fallback disabled, all five native route flags enabled, workers.dev enabled and preview URLs disabled. No real edge request was observed.

