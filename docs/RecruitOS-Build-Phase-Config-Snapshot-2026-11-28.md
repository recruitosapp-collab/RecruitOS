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
