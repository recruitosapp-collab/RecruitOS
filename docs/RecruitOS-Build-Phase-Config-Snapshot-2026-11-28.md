# RecruitOS build-phase configuration snapshot — 2026-11-28

Read-only operational snapshot. This is not a customer-data export, encrypted backup, or restore point. No secret values or tenant UUIDs are recorded.

## Supabase project

- Project: `RecruitOS` (`smabksaqfsnycavanyyv`)
- Status: `ACTIVE_HEALTHY`
- Region: `ap-south-1`
- PostgreSQL: `17.12.0.000`

Project-wide counts:
- Agencies: 2
- Workspace-store rows: 7
- Memberships: 0
- Durable sessions: 0
- Platform-admin records: 1
- Objects in `recruitos-private-documents`: 0

Production agency store inventory (selected by the exact agency name `RecruitOS`; Preview was not selected or copied):
- `roles`: 9 entries, 2,906 serialized bytes
- `sessions`: 0 entries, 2 serialized bytes
- No production-agency rows for `users`, `workspace`, `documents`, `audit-events`, or `settings`.

The Preview agency remains separate. No Preview tenant payload was read or migrated into the production agency.

## Render legacy service

- Service: `recruitos-api`
- Service ID: `srv-dbuut5jl550s73bocf9g`
- Workspace: `tea-dbuj5hdg1s2s73c16n20`
- Repository: `recruitosapp-collab/RecruitOS`
- Runtime: Node
- Branch: `main`
- Build: `npm ci`
- Start: `npm run api`
- Auto-deploy: off
- Maintenance mode: disabled
- Suspended: no
- Service remains active and unchanged.

## Cloudflare RecruitOS account

- Account ID: `580d769765b42c5eded0b415a5e7ea02`
- Production Worker `recruitos` was not modified by this run.
- Isolated Worker: `recruitos-team-atomic-runtime-smoke-20261128-r11`
- Deployment: `5d24687207f742ce89b655e2e244004a`
- Version: `5d246872-07f7-42ce-89b6-55e2e244004a`
- workers.dev enabled; Preview URLs disabled
- Zero bindings; synthetic in-memory repository only; no Supabase, production secrets, or Render upstream.
- Direct HTTP smoke was blocked before Worker execution; Cloudflare Observability showed zero request/invocation events in the inspected window.

## Safety and scope

- No secret values read, printed, or changed.
- No SQL migration applied; applied schema unchanged.
- No customer-data export, bulk backup, restore, or import.
- No Preview data copied into production.
- No production Worker deployment or routing change.
- Exact Render service retained; no Render resource deleted.


## Migration inventory

- Applied Supabase migrations: 10 (read-only count from `supabase_migrations.schema_migrations`).
- Migrations applied in this run: 0.
- Proposed source-only migration: `20261128120000_recruitos_atomic_team_store_audit.sql`.
- Git blob SHA for the proposed migration: `2264e011927690ae4f8b57699eb9269629ded573` (Git object ID, not a database checksum).
- No database migration checksum exists for the proposed migration because it has not been applied or compiled against PostgreSQL.


## Read-only refresh — 2026-11-28 00:38 UTC

Supabase project `smabksaqfsnycavanyyv` remains `ACTIVE_HEALTHY` (PostgreSQL 17.12, ap-south-1). Current table inventory:
- `auth.users`: 0; `auth.identities`: 0; `auth.sessions`: 0.
- `public.workspace_memberships`: 0; `public.recruitos_sessions`: 0.
- `public.workspace_stores`: 7 rows across the two agency records.
- `public.ai_credit_ledger`: 0; `public.platform_admin_audit_events`: 0; `public.platform_workspace_controls`: 0.
- `public.platform_admins`: 1 row (identity value intentionally not read).
- `storage.objects`: 0; `storage.buckets`: 1.
- Applied project migrations: 10; development branches: 0.

This is an aggregate inventory only. No row payloads, user identities, secrets, private files or Preview tenant data were read/copied. No production SQL or data mutation was performed.


## Read-only recheck — 2026-11-28 08:03 IST

- Supabase project `smabksaqfsnycavanyyv`: `ACTIVE_HEALTHY`, PostgreSQL 17.12, region `ap-south-1`.
- Applied migrations: 10 (latest applied version `20261125063811`); the proposed settings/audit migration is not applied.
- Public tables: 8; agency rows: 2; workspace-store rows: 7; private Storage objects remain 0 in the last owner-authorized inventory.
- No row payloads, user identities, secret values or Preview data were read/copied for this recheck.
- No production data/schema/configuration was changed. A disposable Supabase branch was not created because the branch compute-cost gate has not been approved.

## Cloudflare production Worker recheck — 2026-11-28 08:03 IST

- Dedicated RecruitOS Cloudflare account inspected read-only.
- Production Worker `recruitos` remains on deployment `4146ca2d-2405-4c8d-a228-719352364bbf`, version `825ce64e-25af-46d2-b423-0546b0b0b0b8`, created 2026-11-25 08:04:02 UTC.
- Eight existing binding names/types were confirmed: ASSETS (assets), RECRUITOS_DISABLE_LEGACY_API_FALLBACK (plain_text), RECRUITOS_DOCUMENT_ENCRYPTION_KEY (secret_text), RECRUITOS_PRIVATE_DOCUMENTS_BUCKET (plain_text), RECRUITOS_SETUP_TOKEN (secret_text), RECRUITOS_TENANT_ID (plain_text), SUPABASE_SECRET_KEY (secret_text), SUPABASE_URL (plain_text).
- No binding values or secret values were read. No production Worker settings, bindings, routes or deployments were changed by this run.

## Test-user and private-file counts — 2026-11-28

A count-only SQL check returned: Auth users 0; agencies 2; workspace-store rows 7; private Storage objects in `recruitos-private-documents` 0; development branches 0. Array counts by store key: audit-events 0, sessions 0, users 0, and roles 9 per tenant (two role-store rows). No user identities, row payloads, filenames or object metadata were read.

Safe non-secret Worker flag values rechecked through the dedicated RecruitOS Cloudflare account: `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`; no `RECRUITOS_WORKER_*` route flags are bound. Only this non-secret fallback flag value was read; secret binding values were not accessed.


## Read-only refresh — 2026-11-28 03:43 UTC

Count-only Supabase query against the RecruitOS project returned:
- Auth users: 0.
- Agencies: 2.
- Workspace-store rows: 7.
- Active workspace memberships: 0.
- Durable RecruitOS sessions: 0.
- Private objects in `recruitos-private-documents`: 0.
- Platform-admin audit events: 0.
- Development branches: 0.

No identities, store payloads, filenames, object metadata, secrets or Preview tenant rows were read. The Preview agency remains separate; no Preview payload was copied.

## Isolated generic workspace atomicity preview — 2026-11-28

- Worker: `recruitos-workspace-atomic-smoke-20261128-r11`.
- Deployment: `b8c675d4-b9d6-4323-a058-1ce87f320358`.
- Version: `ac6e1342-fb2c-422d-97de-d98613d19d3b`.
- Version tag: `279aa608d4f747b38161ca224ea1a810`.
- Nineteen committed local JavaScript modules; `nodejs_compat`; zero bindings and secrets.
- workers.dev enabled; Preview URLs disabled; no Supabase/R2/D1/KV/Render connection.
- A temporary one-minute Cron schedule was removed; the schedules API returned an empty list.
- Direct HTTP invocation was blocked before reaching the Worker, and Observability returned no matching invocation/log events. Deployment/module compilation is verified; runtime route execution remains unverified.

## Proposed workspace migration

- Source-only migration: `20261128140000_recruitos_atomic_workspace_store_audit.sql`.
- Applied migrations remain 10; migrations applied in this run: 0.
- No migration checksum exists because the migration has not been applied or compiled in PostgreSQL.
- The production Worker `recruitos` and its bindings/deployment were not modified.
- The exact RecruitOS Render service remains unchanged and active; no Render routing or deletion action was taken.


## Fresh aggregate-only refresh — 2026-11-28 05:01 UTC

The current Supabase read-only inventory confirms:

- Project status: `ACTIVE_HEALTHY`; PostgreSQL 17.12; region `ap-south-1`.
- Agencies: 2; workspace-store rows: 7; public base tables: 8.
- Store manifest: audit-events 1 row / 0 array items / 5 bytes; roles 2 rows / 9 entries each / 951 bytes each; sessions 1 row / 0 array items / 5 bytes; settings 1 row / 1 object key / 436 bytes; users 1 row / 0 array items / 5 bytes; workspace 1 row / 0 object keys / 5 bytes.
- Auth users, identities and sessions: 0 each.
- Workspace memberships and durable RecruitOS sessions: 0 each.
- Platform-admin allowlist: 1 row (identity not read); platform-admin audit events: 0; platform workspace controls: 0; AI credit ledger: 0.
- Private bucket `recruitos-private-documents`: non-public, 15 MiB limit, 0 objects.
- Applied migrations: 10 (latest `20261125063811`); disposable branches: 0.
- Public API credential and webhook subscription tables are not present in the applied database; their migrations remain source-only.

This refresh uses project-wide aggregate counts only. It does not classify either agency as Production or Preview, read tenant UUIDs, read Auth identities, inspect raw store payload values, or copy data between tenants. The JSON companion file is the current machine-readable aggregate snapshot. Older sections above are historical observations and must not be used to infer current tenant mapping or production binding alignment.


## Read-only inventory refresh — 2026-11-28

Supabase project `smabksaqfsnycavanyyv` was checked with SELECT-only aggregate queries. No payload values, user identities, credential values or private file contents were read.

| Inventory | Count |
|---|---:|
| Agencies | 2 |
| Workspace-store rows | 7 |
| Auth users / identities | 0 / 0 |
| Workspace memberships | 0 |
| RecruitOS durable sessions | 0 |
| AI credit ledger entries | 0 |
| Platform admin records / audit events | 1 / 0 |
| Storage buckets / objects | 1 / 0 |
| Applied migrations | 10 |
| Latest applied migration | `20261125063811` |

Workspace-store rows: `audit-events` 1, `roles` 2, `sessions` 1, `settings` 1, `users` 1, `workspace` 1. Payload entry counts were zero for users, sessions, settings, workspace and audit-events; the two roles rows each contain nine role entries. No user or session payload values were read.

The project reports `ACTIVE_HEALTHY`, PostgreSQL 17.12, region `ap-south-1`. This inventory is not a backup and does not authorize Preview-to-production copying.
