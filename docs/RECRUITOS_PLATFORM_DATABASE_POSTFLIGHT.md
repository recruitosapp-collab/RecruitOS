# RecruitOS Platform Database Postflight

This is a read-only catalog audit for the RecruitOS Platform Foundation. Run it before enabling tenant-backed Worker routes in a genuinely isolated Preview database.

## Run

Execute the single query in scripts/platform-foundation-postflight.sql using the Supabase SQL editor or a read-only database session.

The query reads PostgreSQL catalogs and Storage bucket metadata only. It does not read application records, inspect storage.objects rows or file metadata, execute RecruitOS RPCs, or change schema, grants, policies, bucket settings, or data. It reports:

- Public tables: RLS enabled, FORCE RLS, policy count, and SELECT/INSERT/UPDATE privileges for anon, authenticated, and service_role.
- Storage buckets and objects tables: RLS, FORCE RLS, complete policy metadata (command, roles, USING and WITH CHECK expressions), and SELECT/INSERT/UPDATE/DELETE privileges for anon, authenticated, and service_role.
- Storage buckets: public/private flag, configured file-size limit, and allowed MIME types. No object names, object metadata, or file contents are queried.
- Public SECURITY DEFINER functions: configured search path and EXECUTE privileges for the same roles.
- Role-level RLS bypass and public/Storage schema CREATE/USAGE privileges.

The repository test server/platformFoundationPostflightSql.test.js guards the query's read-only shape, catalog coverage, Storage policy/grant coverage, and the boundary that prevents reading Storage object rows. A focused Node.js v22.16.0 run against the exact committed SQL/test files in a temporary fixture passed 6/6; this is not a full repository test run.

## Live RecruitOS snapshot — 2026-12-01

The original public-only query returned 17 audit rows. The extended query returns 20 rows: 8 public tables, 2 Storage tables, 1 Storage bucket, 6 SECURITY DEFINER functions, and 3 roles. The original public-only breakdown was:

| Object class | Count |
|---|---:|
| Public tables | 8 |
| SECURITY DEFINER functions | 6 |
| Roles | 3 |

All eight public tables had RLS enabled, zero policies, and FORCE RLS disabled. The checked direct SELECT/INSERT/UPDATE privileges were false for both anon and authenticated. service_role has BYPASSRLS=true and the checked table privileges vary by table. anon, authenticated, and service_role have no CREATE privilege on the public schema.

Two legacy Cashfree SECURITY DEFINER functions still have search_path=public:

- public.recruitos_add_cashfree_pending_payment(uuid,jsonb)
- public.recruitos_finalize_cashfree_payment(uuid,text,text,timestamptz,jsonb,jsonb)

Both deny EXECUTE to anon and authenticated and grant it to service_role. The source-only hardening migration is not applied.

The catalog also reports public.rls_auto_enable() with search_path=pg_catalog, no EXECUTE for the three checked roles, and no non-internal trigger reference in the current database. Do not remove it without a separate ownership/extension audit.

## Private Storage snapshot — 2026-12-01

A separate read-only query against the same RecruitOS project verified the following bucket metadata:

| Property | Actual value |
|---|---|
| Bucket | recruitos-private-documents |
| Public bucket | false |
| File-size limit | 15,728,640 bytes (15 MiB) |
| Allowed MIME types | application/octet-stream |

The bucket is configured as private and accepts opaque binary payloads. This is consistent with an encrypted-object storage design, but bucket metadata alone does not prove that the Worker encrypts every object before upload or decrypts only after authorization.

Source inspection of the current Worker adapter (not a live E2E test) shows:
- worker-api/privateFileStorage.js caps input at 15 * 1024 * 1024 bytes, exactly matching the bucket's 15,728,640-byte limit.
- The adapter uploads encrypted bytes with Content-Type application/octet-stream, matching the bucket allowlist.
- It uses AES-GCM with a 32-byte environment-specific key and random 12-byte IV; object paths are tenant-prefixed and use a SHA-256 digest of the document UUID.
- The document GET handler authenticates the session and filters documents through the actor's module permissions before calling the hydration/decryption function.

These are source-level controls only. They do not replace tenant-isolation tests, ciphertext round-trip tests, negative authorization tests, or backup/restore verification in an isolated database.

Storage access-control catalog results:

| Object | RLS | FORCE RLS | Policies |
|---|---:|---:|---:|
| storage.buckets | Enabled | No | 0 |
| storage.objects | Enabled | No | 0 |

The direct table grants for anon and authenticated include SELECT, INSERT, UPDATE and DELETE on both Storage tables. service_role also has those privileges and BYPASSRLS. With RLS enabled and no policies, the browser roles currently have no row-level policy permitting access; do not interpret their table grants as usable access. The Worker service role bypasses RLS, so the application must continue to enforce authenticated actor, tenant, document ownership, and private-object key checks before every read, write, or delete.

The query reads only the bucket configuration row and PostgreSQL catalogs. It does not query storage.objects rows, object names, metadata, or file content. No Storage setting, policy, grant, or object was changed.

## Interpretation and release gates

- RLS enabled with zero policies is not proof of tenant isolation.
- Table grants and RLS policies are separate controls; review both.
- service_role bypasses RLS, so every Worker repository operation and SECURITY DEFINER RPC still needs explicit tenant and owner predicates.
- A different Preview tenant UUID does not isolate a shared Supabase project.
- A private bucket does not prove application-level encryption, tenant path isolation, or authorization-before-decryption.
- The Worker document encryption key must be environment-specific and validated before the document handler runs.
- Do not apply migrations, change RLS, change Storage policies/settings, or run write-capable E2E on the shared RecruitOS project.
- Repeat this audit on a genuinely isolated Preview database, then run two-tenant authorization tests, encrypted-document round-trip tests, backup/restore and rollback checks before enabling gated routes.

No Production or shared database writes were made for these snapshots. New spend: **$0**.
