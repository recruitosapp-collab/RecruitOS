# RecruitOS Cloudflare API cutover runbook

Status: implementation branch only; production API cutover is not approved.

## Verified deployment state (2026-11-24)

- Cloudflare account: RecruitOS account (account ID 580d769765b42c5eded0b415a5e7ea02).
- Worker: recruitos.
- Current Worker compatibility date: 2026-11-19. This date is after Cloudflare's 2026-08-04 Node.js compatibility default, so supported Node.js APIs are available without an explicit compatibility flag.
- Current Worker bindings: ASSETS only.
- Current Worker secrets: none.
- The Cloudflare API route switch is not enabled. The Worker still uses its Render API fallback for production API requests.
- Historical build 015ba631-54ed-4716-9ff1-b4ce2abdd213 completed successfully on 2026-11-21, but it only ran npm run build and npx wrangler preview; it did not run the API test suite or prove the native Worker API path. Its old preview trigger was deleted on 2026-11-22.
- Supabase project: smabksaqfsnycavanyyv (ap-south-1), status ACTIVE_HEALTHY.
- Existing agency UUID: 9d2aa51c-c29c-4602-8d2c-60a19c482218. Current workspace store rows are roles and sessions only; the private documents bucket exists, is non-public, has a 15 MiB limit, and currently contains zero objects.

## Required Worker configuration before enabling native API routing

Set these values in the RecruitOS Worker environment. Do not put secret values in Git.

| Name | Type | Purpose |
|---|---|---|
| RECRUITOS_CLOUDFLARE_API | Variable | Must be the string true to route /api requests into the Worker runtime |
| SUPABASE_URL | Variable | https://smabksaqfsnycavanyyv.supabase.co |
| SUPABASE_SECRET_KEY | Secret | Supabase server-side secret/service key; never use the publishable or anon key |
| RECRUITOS_PLATFORM_ADMIN_TENANT_ID | Variable | Existing agency UUID: 9d2aa51c-c29c-4602-8d2c-60a19c482218 |
| RECRUITOS_DOCUMENT_ENCRYPTION_KEY | Secret | Base64-encoded 32-byte encryption key; preserve the existing production key if one already protects uploaded files |
| RECRUITOS_PRIVATE_DOCUMENTS_BUCKET | Variable (optional) | Defaults to recruitos-private-documents |

Configure the applicable existing integration secrets separately when those features are enabled: RECRUITOS_OPENAI_API_KEY, RESEND_API_KEY, Cashfree client ID/secret and webhook secret. Keep RECRUITOS_SETUP_TOKEN and RECRUITOS_PLATFORM_ADMIN_EMAILS restricted to the platform-admin setup policy.

Do not generate a replacement document-encryption key if production files were encrypted with an existing key. Losing or replacing that key would make existing encrypted documents unreadable.

## Runtime compatibility findings

Cloudflare's current Node.js compatibility documentation lists crypto, Buffer, filesystem, path, HTTP, process, and async-context APIs as supported. The existing scrypt password hashing and AES-GCM document encryption do not require an immediate algorithm rewrite for this Worker compatibility date.

The Workers filesystem is virtual and ephemeral. RecruitOS must therefore keep cloud persistence enabled in production. The API startup code already avoids creating local data directories when Supabase cloud persistence is active, and private documents use the Supabase Storage branch. Do not use the Worker filesystem as durable application storage.

## Database prerequisites

The currently connected production database has only the original four migration versions recorded. The platform registry, memberships, plans, durable tenant sessions, invitations, and other SaaS migrations in this branch are not yet applied. The migration history includes a recorded legacy version whose SQL file is absent from this repository branch.

The migration chain must first be applied and validated in a separate non-production Supabase database/branch. No development branches currently exist for this project. Do not apply the draft migration chain to production until the source of the recorded legacy migration is reconciled and the non-production verification suite passes.

## Cutover gates

1. Reconcile and validate the complete SQL migration chain in non-production, including tenant registry mapping and the durable session RPCs.
2. Verify that the existing agency UUID and all workspace-store payloads remain intact.
3. Validate owner login, tenant membership, invitation acceptance, session create/revoke/revoke-all, expiry, and cross-tenant cookie replay against real PostgreSQL.
4. Validate private document upload/download/delete and confirm the encryption key matches the existing encrypted-file key.
5. Build the frontend assets and run the complete Node test, build, and lint suite on the exact candidate commit.
6. Deploy the candidate Worker with required bindings and secrets, but keep the API switch disabled until smoke tests pass.
7. Enable RECRUITOS_CLOUDFLARE_API=true, run authenticated API smoke tests, then monitor errors and latency before removing Render fallback.
8. Retain a tested rollback route to the previous API until the Cloudflare deployment has proven stable.

## Current blockers

- No Worker API secrets or environment variables are configured. The native Worker API now returns HTTP 503 (no-store) unless the Supabase URL/secret, existing tenant UUID, and document-encryption key are all present; it will not silently fall back to ephemeral local persistence when the native route is switched on.
- No Supabase development branch/non-production database is available.
- The production database is missing the tenant registry and durable session schema expected by the new API.
- The 2026-11-24 code follow-up adds Fetch-adapter tests for multiple Set-Cookie headers, handler-error responses, and bodyless 204 responses, plus Worker routing tests proving previews fail closed without an explicitly configured isolated API origin. These tests are committed but have not yet executed in CI.
- GitHub Actions has no run associated with the latest branch commits; the repository's recent successful CI runs belong to a different PR/branch and do not validate this candidate.
- PR #3 remains draft and non-mergeable.

## Validation update — 2026-11-24

- Rechecked the RecruitOS Supabase project: status ACTIVE_HEALTHY; migration history still contains only versions 20261118131529, 20261120093942, 20261120094115, and 20261120095807.
- Rechecked Supabase development branches: none exist. Creating a development branch requires a cost-confirmation ID; no branch was created and no production SQL was applied.
- PR #3 head is 242ced40758e4e64edbf8f37959d723edf5d764b. The latest CI run found in GitHub is for older commit b2371a9aeddbaf27f0f0b7bcf697c6b3bfc3be0c and failed 5 of 77 tests. Subsequent commits include test-fixture/expectation fixes, but the exact PR head has no fresh CI evidence. Do not treat the old failures as current results or the later untested commits as verified.
- PR #5 head is 7259de3ecf9a1313948c981f7fc09dba52f88be3. Added the missing empty previews block to wrangler.jsonc on that PR branch only. Cloudflare preview build ea00399c-9e16-4987-a5cd-17ef278066fa completed successfully and produced https://codex-api-rate-limit-recovery-recruitos.recruitos-app.workers.dev. This is a feature-branch preview, not a production deployment and not a native API cutover.
- Keep PR #5 separate from PR #3 until branch dependencies and merge order are reviewed. Do not merge either PR solely because a preview build succeeds.
