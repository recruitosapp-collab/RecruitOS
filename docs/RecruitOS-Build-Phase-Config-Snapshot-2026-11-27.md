# RecruitOS build-phase configuration snapshot — 2026-11-27

Scope: quick read-only configuration/test-user/private-file inventory, per owner confirmation that RecruitOS remains in build phase and has no client/customer production data.

Supabase project: RecruitOS (ap-south-1, PostgreSQL 17.12). No SQL writes, migrations, storage mutations, tenant changes or exports of raw payload values were performed.

## Aggregate inventory

| Item | Read-only result |
|---|---:|
| Agencies | 2 |
| Workspace-store rows | 7 |
| Public base tables | 8 |
| Workspace memberships | 0 |
| Durable sessions (recruitos_sessions) | 0 |
| Platform admins | 1 (identity not read) |
| Platform admin audit events | 0 |
| Platform workspace controls | 0 |
| AI credit ledger entries | 0 |
| Users in users store | 0 |
| Private Storage buckets | 1 |
| Private Storage objects | 0 |
| Private Storage bytes | 0 |

The only bucket is recruitos-private-documents, with public=false, zero objects and zero reported bytes. No private document payloads exist in the current Supabase inventory.

## Tenant-scoped store manifest

Tenant IDs are not copied. SHA-256 fingerprints identify the two agency tenants without exposing their UUIDs.

### Fingerprint a96e7d2f0473a61f…0f72eda73

| Store | Payload bytes | SHA-256 |
|---|---:|---|
| audit-events | 5 | 4f53cda18c2baa0c0354bbf9a3ecbe5ed12ab4d8e11ba873c2f11161202b945 |
| roles | 951 | edd682c12e2777f771f4c332a2cff1c6f588bae9a0ece7f3c5d8e1528bf03f27 |
| settings | 436 | bee7260e2fb236518b7f21bfd969d21a6bdc682fe88146fa9c0b2e4715c619cd |
| users | 5 | 4f53cda18c2baa0c0354bbf9a3ecbe5ed12ab4d8e11ba873c2f11161202b945 |
| workspace | 5 | 44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a |
| **Total** | **1,402** | — |

The settings store contains only a billing object at the top level. Its nested keys are planId (string) and subscription (object). Values are intentionally not copied into this snapshot. The users, audit-events and workspace payloads are empty JSON arrays/objects. The roles store contains nine configuration roles: Account Manager, Agency Owner, Business Development Manager, Finance Manager, Operations Executive, Recruiter, Recruitment Manager, Super Admin and Viewer.

### Fingerprint 2691318abcbec94c…d3f9981e

| Store | Payload bytes | SHA-256 |
|---|---:|---|
| roles | 951 | edd682c12e2777f771f4c332a2cff1c6f588bae9a0ece7f3c5d8e1528bf03f27 |
| sessions | 5 | 4f53cda18c2baa0c0354bbf9a3ecbe5ed12ab4d8e11ba873c2f11161202b945 |
| **Total** | **956** | — |

The sessions store is empty. The same nine role configuration names are present.

## Interpretation and boundaries

- This is a small metadata/checksum snapshot, not an encrypted customer-data backup. No customer/candidate files or user records were found in the current Supabase workspace stores or private bucket.
- The single platform_admins row is counted only; its email and identity were not read.
- No membership or durable session rows exist. There are no test users available for signed-in staging.
- Owner confirmation says there is no client/customer production data. The two agency fingerprints are not classified as production or Preview; no Preview data is copied.
- Render RECRUITOS_TENANT_ID was not read or matched. Production routing remains unchanged.
- This snapshot does not cover a Render disk, external file source or other external storage not connected to this Supabase project. Because the owner explicitly confirmed build phase and no customer data, the heavyweight encrypted customer export/restore workflow is deferred rather than polished.

## Read-only RecruitOS build-phase inventory refresh — 2026-11-27

Owner-confirmed scope: RecruitOS remains in build phase and has no client/customer production data. This is a lightweight configuration/test-fixture inventory only; no heavyweight export/restore workflow was run.

- Cloudflare production Worker: `recruitos` in the RecruitOS account.
- The configured `RECRUITOS_TENANT_ID` matched exactly one `public.agencies` row in the configured Supabase project; the `SUPABASE_URL` host matched the expected RecruitOS project. The UUID is intentionally not recorded here.
- Essential secret binding names are present: `SUPABASE_SECRET_KEY`, `RECRUITOS_SETUP_TOKEN`, `RECRUITOS_DOCUMENT_ENCRYPTION_KEY`. Values were not read.
- Native route flags: none configured on the live Worker.
- `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`; the Render rollback path remains active.
- Production-tenant stores: `roles` (9 default roles) and `sessions` (0 entries). No `users`, `workspace`, `documents`, `audit-events` or `settings` store rows were found for this tenant.
- Production-tenant memberships: 0; durable sessions: 0; private document objects in the configured tenant prefix: 0.
- Preview tenant data was not queried for import and was not copied. No production writes, migrations, exports or secret changes were performed.

These counts confirm a small build-phase configuration footprint, not a customer-data backup. Recheck the small inventory before enabling native routes or changing production routing.


## Read-only configuration refresh — 2026-11-28

Owner-confirmed build-phase scope retained. This refresh reads only aggregate configuration/test-fixture counts and binding metadata; it does not export payloads or customer files.

### Supabase

- Project status: ACTIVE_HEALTHY; PostgreSQL 17.12; region ap-south-1.
- Applied migration count: 10.
- Public tables: 8; RLS enabled on all 8.
- Agencies: 2; workspace-store rows: 7.
- Workspace memberships: 0; durable sessions: 0.
- Platform admins: 1 (identity not read); platform admin audit events: 0; platform workspace controls: 0.
- AI credit ledger rows: 0.
- Private bucket: recruitos-private-documents, public=false, object count=0.
- No Preview rows were copied or used to initialize the RecruitOS tenant.

### Cloudflare production Worker

- Worker: recruitos; compatibility date 2026-11-19.
- Binding names present: ASSETS, RECRUITOS_DISABLE_LEGACY_API_FALLBACK, RECRUITOS_DOCUMENT_ENCRYPTION_KEY, RECRUITOS_PRIVATE_DOCUMENTS_BUCKET, RECRUITOS_SETUP_TOKEN, RECRUITOS_TENANT_ID, SUPABASE_SECRET_KEY, SUPABASE_URL.
- Secret values were not read. Only names/types were inspected.
- RECRUITOS_TENANT_ID binding is present and UUID-shaped; raw value not recorded.
- RECRUITOS_DISABLE_LEGACY_API_FALLBACK remains false.
- No RECRUITOS_API_ORIGIN binding is configured.
- No RECRUITOS_WORKER_*_ROUTES_ENABLED flags are configured.

### Exact Render rollback service

- Service: recruitos-api; ID: srv-dbuut5jl550s73bocf9g; workspace: tea-dbuj5hdg1s2s73c16n20.
- Service is not suspended; auto-deploy is off; branch main; health path /api/health.
- No Render environment-variable values were read. The connector does not expose the environment through this read-only service detail.
- Service remains intact until Cloudflare route parity, staging and smoke gates pass.

### Current run boundary

No migrations, database writes, tenant changes, secret changes, production Worker deployments, Preview imports, Render environment changes, or customer-data exports were performed. The isolated route-method smoke deployment is documented separately in docs/worker-route-method-smoke-2026-11-28.md.
