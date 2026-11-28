# RecruitOS build-phase configuration snapshot

Captured: 2026-11-28 07:41 Asia/Kolkata
Purpose: small read-only configuration and empty-build inventory before Worker migration.
This is an aggregate inventory only, not a data backup or restore artifact.

## Project

- Supabase project: RecruitOS
- Project ref: `smabksaqfsnycavanyyv`
- Region: `ap-south-1` (Mumbai)
- PostgreSQL: `17.12`
- Status at capture: `ACTIVE_HEALTHY`

## Read-only record counts

| Source | Item | Count |
|---|---|---:|
| public | agencies | 2 |
| public.workspace_stores | audit-events | 1 row; 0 audit entries |
| public.workspace_stores | roles | 2 rows; 9 role entries per payload |
| public.workspace_stores | sessions | 1 row; 0 session entries |
| public.workspace_stores | settings | 1 row; 1 top-level key (value not read) |
| public.workspace_stores | users | 1 row; 0 user entries |
| public.workspace_stores | workspace | 1 row; 0 top-level keys |
| auth | auth.users | 0 |
| auth | auth.identities | 0 |
| auth | auth.sessions | 0 |
| public | workspace_memberships | 0 |
| public | recruitos_sessions | 0 |
| public | ai_credit_ledger | 0 |
| public | platform_admins | 1 |
| public | platform_admin_audit_events | 0 |
| storage | recruitos-private-documents bucket | 1 |
| storage | storage.objects | 0 |

Workspace-store counts are store rows, not user/session counts. The users payload is an empty array; the sessions and audit-events payloads are empty arrays. The roles store has two rows with nine entries each. Settings payload values, administrator identities, tenant identifiers and secrets were not read or copied. No documents store row was present; the private Storage bucket contains zero objects.

## Applied migrations

1. `20261118131529` — `recruitos_workspace_store`
2. `20261120093942` — `recruitos_ai_credit_ledger_atomic`
3. `20261120094115` — `recruitos_ai_credit_rpc_validation`
4. `20261120095807` — `recruitos_tenant_admin_foundation`
5. `20261124092324` — `platform_workspace_controls`
6. `20261124094010` — `recruitos_worker_sessions`
7. `20261124115813` — `recruitos_atomic_owner_setup`
8. `20261124121244` — `recruitos_atomic_user_updates`
9. `20261125063529` — `recruitos_cashfree_worker_payments`
10. `20261125063811` — `recruitos_cashfree_worker_payment_fix`

## Safety

- Read-only Supabase inventory; no SQL writes or migrations applied.
- No Preview tenant data copied.
- No customer-data export or restore performed.
- No secret values or personal identities included.
- Recheck counts before any future migration; this file is not proof of production/Preview tenant equivalence.


## Read-only recheck — 2026-11-28 10:08 Asia/Kolkata

Counts rechecked before the data migration foundation work. They are unchanged: 2 agencies, 7 workspace-store rows, 0 Auth users/identities/sessions, 0 workspace memberships, 0 durable RecruitOS sessions, 0 AI credit ledger entries, 1 platform admin, 0 platform admin audit events, 1 Storage bucket and 0 Storage objects. Store payload counts remain: audit-events 0, roles 9 entries in each of 2 rows, sessions 0, settings 1 top-level key, users 0 and workspace 0 top-level keys. No settings values or administrator identity were read. No writes, migrations or data copies were performed.
