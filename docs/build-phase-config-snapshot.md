# RecruitOS build-phase configuration snapshot

**Read-only snapshot date:** 2026-11-27  
**Scope:** essential tenant/configuration/test-user/file inventory only. No customer-data export was performed.

## Owner context

The owner confirmed RecruitOS is still in build phase and has no client/customer production data. This snapshot preserves only one-way tenant fingerprints, configuration-store names/counts, migration count and storage-object counts. It does not contain tenant UUIDs, user emails, store payloads, API keys, encryption keys or other secret values.

## Cloudflare production Worker

Account: RecruitOS Cloudflare account only.  
Production script: **recruitos**.

- **RECRUITOS_TENANT_ID** binding exists as plain text.
- SHA-256 prefix of its value: **2691318abcbe**.
- That fingerprint matches one of the two public.agencies records.
- **RECRUITOS_PREVIEW_TENANT_ID** is not bound on the production Worker.
- **RECRUITOS_DISABLE_LEGACY_API_FALLBACK** binding exists but is currently disabled (false).
- **RECRUITOS_API_ORIGIN** is not bound; current main still has a hard-coded Render fallback.
- Supabase URL, service key, document encryption key and setup token binding names are present. Secret values were not read.
- Production Worker script last modified: 2026-11-25; this run did not modify it.

## Supabase build-phase inventory

Project: **smabksaqfsnycavanyyv** (Mumbai region).  
Applied migrations: **10**. New migrations applied in this run: **0**.

Read-only counts:

| Item | Count |
|---|---:|
| Agency records | 2 |
| Workspace-store rows | 7 |
| auth.users rows | 0 |
| Workspace memberships | 0 |
| Durable sessions | 0 |
| AI credit ledger entries | 0 |
| Platform-admin allowlist rows | 1 |
| Private-document bucket objects | 0 |

### Tenant-scoped store inventory

The Cloudflare production tenant binding matches fingerprint **2691318abcbe**:

| Store key | Payload bytes |
|---|---:|
| roles | 2,906 |
| sessions | 2 |

No users, workspace, documents, settings or audit-events store row currently exists for this tenant. The sessions payload is an empty JSON value; durable session table count is zero.

The other agency fingerprint, **a96e7d2f0473**, has audit-events, roles, settings, users and workspace store rows. This is the separate Preview/build tenant. **No Preview stores or records were copied into the production tenant.**

Aggregate storage inventory contains one bucket, **recruitos-private-documents**, with zero objects. No private-file export or restore was needed or performed.

## Render

Exact service **recruitos-api** remains active and unchanged. The available Render service metadata action does not expose environment-variable values or local disk contents; the Render-side RECRUITOS_TENANT_ID was not read. Since the owner confirmed no client/customer data, no heavyweight export workflow was run. No Render environment or service setting was changed.

## Safety and next steps

- No database rows, stores, migrations, buckets, secrets, production Worker bindings or Render settings were changed.
- Keep Preview fingerprint **a96e7d2f0473** separate; do not seed production from it.
- Implement and test native Worker routes before enabling any production route flag.
- Missing production stores must be created only by a reviewed, tenant-scoped bootstrap that preserves the existing roles and sessions payloads; never overwrite them with empty defaults.
- Keep the legacy fallback until every required API family and isolated staging E2E is proven.
