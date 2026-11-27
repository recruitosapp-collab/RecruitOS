# RecruitOS production data-source inventory

**Observed:** 2026-11-27  
**Scope:** read-only metadata inspection of `recruitosapp-collab/RecruitOS` and its connected RecruitOS Supabase/Render resources.  
**Status:** production tenant identity is **not established**. This is not a backup, migration, or cutover approval.

## Executive finding

The Render service configuration and live Supabase tenant registry cannot currently be reconciled because the available Render read API returns service metadata but does not expose environment-variable names or values. In particular, `RECRUITOS_TENANT_ID` could not be read or securely compared with the two agency UUIDs.

Do not infer that either Supabase tenant is production or Preview. Do not copy, restore, overwrite, or initialize any tenant until the Render tenant binding is independently verified.

## Render service metadata

Read-only service lookup:

| Field | Observed value |
|---|---|
| Workspace | `tea-dbuj5hdg1s2s73c16n20` |
| Service | `recruitos-api` |
| Service ID | `srv-dbuut5jl550s73bocf9g` |
| Repository | `https://github.com/recruitosapp-collab/RecruitOS` |
| Branch | `main` |
| Runtime | Node web service |
| URL | `https://recruitos-api.onrender.com` |
| Auto deploy | Disabled |
| Suspended | No |
| Health path | `/api/health` |

The service detail response did not include environment-variable values or a filesystem/disk inventory. No Render environment update was made. No attempt was made to infer `RECRUITOS_TENANT_ID` from logs or application data.

**Exact blocker:** the connected Render toolset has a service read operation but no read-only environment-variable inspection operation. The environment binding must be checked privately in the Render dashboard or through an approved read-only operator path. Do not paste the value into chat, PR comments, logs, or source control.

## Supabase project and migration inventory

| Field | Observed value |
|---|---|
| Project | `RecruitOS` |
| Project ref | `smabksaqfsnycavanyyv` |
| Region | `ap-south-1` |
| Status | `ACTIVE_HEALTHY` |
| PostgreSQL | 17.12 |
| Applied migration history rows | 10 |
| Development branches | 0 |

Applied migration versions observed:

- `20261118131529` — `recruitos_workspace_store`
- `20261120093942` — `recruitos_ai_credit_ledger_atomic`
- `20261120094115` — `recruitos_ai_credit_rpc_validation`
- `20261120095807` — `recruitos_tenant_admin_foundation`
- `20261124092324` — `platform_workspace_controls`
- `20261124094010` — `recruitos_worker_sessions`
- `20261124115813` — `recruitos_atomic_owner_setup`
- `20261124121244` — `recruitos_atomic_user_updates`
- `20261125063529` — `recruitos_cashfree_worker_payments`
- `20261125063811` — `recruitos_cashfree_worker_payment_fix`

The live `agencies` table contains **2 rows**, despite its table comment describing a private single-agency pilot. The comment and row count are therefore not enough to identify the production tenant.

### Tenant/store metadata

Tenant IDs are intentionally not reproduced. Fingerprints are SHA-256 of the UUID text, and payload hashes are SHA-256 of the canonical `jsonb::text` representation returned by PostgreSQL at inspection time.

| Tenant SHA-256 fingerprint | Stores | Memberships | Active memberships | Durable sessions |
|---|---:|---:|---:|---:|
| `a96e7d2f0473a61f2f066e5f8cfbec451416e96a93a44f86183f7ac0f72eda73` | 5 | 1 | 1 | 7 |
| `2691318abcbec94c94189c0502df57a0413250e2a468ac3789b554dde3f9981e` | 2 | 0 | 0 | 0 |
| **Total** | **7** | **1** | **1** | **7** |

Store manifest:

| Tenant fingerprint (prefix) | Store key | Payload bytes | Payload SHA-256 |
|---|---|---:|---|
| `a96e7d2f…` | `audit-events` | 6,084 | `80e06fffd80402d50c5f26d836edcba4f0199f4f94e9c6f3e475f6ea90badd4c` |
| `a96e7d2f…` | `roles` | 951 | `edd682c12e2777f771f4c332a2cff1c6f588bae9a0ece7f3c5d8e1528bf03f27` |
| `a96e7d2f…` | `settings` | 436 | `bee7260e2fb236518b7f21bfd969d21a6bdc682fe88146fa9c0b2e4715c619cd` |
| `a96e7d2f…` | `users` | 419 | `9f57ff1b022245b416e1f3d72c02fd0990be61d20ca58669e522e235a83167de` |
| `a96e7d2f…` | `workspace` | 4,118 | `b0c39f4a897e9e575fba9fa516bcc9ba5c8031c5f420aec29459289bc4696005` |
| `2691318a…` | `roles` | 951 | `edd682c12e2777f771f4c332a2cff1c6f588bae9a0ece7f3c5d8e1528bf03f27` |
| `2691318a…` | `sessions` | 5 | `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` |

Other live table counts observed: `ai_credit_ledger=0`, `platform_admins=1`, `platform_admin_audit_events=0`, `platform_workspace_controls=0`. All seven public tables returned by the schema inventory have RLS enabled. These counts do not prove the intended production tenant or complete application-level authorization.

The first tenant has a populated workspace store, one active membership and seven durable sessions. The second has only role/session stores and no membership/session rows. These are observations only; they do **not** label either tenant as production or Preview.

The two `workspace` payloads were checked using metadata-only JSON queries: neither has a top-level `documents` array, and there is no `documents` store row for either tenant. The query did not recursively scan every arbitrary JSON key for embedded file bytes.

## Private-file inventory

The Supabase Storage inventory returned one bucket:

| Bucket | Public | Objects | Metadata bytes | ETag-bearing objects |
|---|---|---:|---:|---:|
| `recruitos-private-documents` | No | 0 | 0 | 0 |

The SHA-256 metadata-manifest checksum for the empty object set is:

`e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`

This proves only that the queried Supabase bucket had zero object rows at inspection time. It does not inventory Render filesystem files, local uploads, external object stores, or bytes referenced outside Supabase Storage. The Render service detail response did not expose a filesystem/disk inventory.

## Backup status — not created

No encrypted/export backup was generated in this run.

Reasons:
1. The production tenant UUID cannot be matched to Render's `RECRUITOS_TENANT_ID`.
2. The connected Supabase project is treated as shared/live; no disposable staging branch exists.
3. No approved backup-signing or document-encryption key was read or verified.
4. Supabase Storage shows zero objects, but Render/local/external private-file sources have not been inventoried.
5. A metadata checksum is not a restorable backup and does not cover object bytes.

Do not use Preview data to seed production. Do not initialize empty stores over any existing tenant. Do not delete the Render service.

## Required evidence before cutover

1. Privately inspect Render service Environment and compare `RECRUITOS_TENANT_ID` to the Supabase agency UUID. Record only the matching tenant fingerprint in the release evidence; never record the UUID or secret value in GitHub.
2. Inventory all persistent Render disks, local/private file sources, Supabase Storage buckets and external object stores.
3. Generate a signed, encrypted, tenant-scoped export with per-store and per-object SHA-256 checksums, counts, schema/migration version, timestamp and backup identity.
4. Verify the encrypted backup by restoring it into a disposable isolated staging tenant/database and reconciling counts/checksums.
5. Only then proceed to route parity and cutover planning.

## Repeatable read-only query

Run `supabase/verification/production_data_source_inventory.sql` only as read-only metadata inspection. It never exports payload values or file bytes. Its fingerprints/checksums are not a substitute for the encrypted backup described above.

**Cutover decision: BLOCKED.** Production tenant identity, complete private-file inventory, encrypted backup and restore evidence are all outstanding.
