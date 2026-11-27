# RecruitOS Worker runtime configuration snapshot

Read-only snapshot captured 2026-11-27 from the RecruitOS Cloudflare account and connected RecruitOS Supabase project. This is a small configuration/test-fixture snapshot, **not** a customer-data backup.

## Cloudflare Worker

- Worker: `recruitos`
- Workers.dev subdomain: `recruitos-app`
- Latest observed deployed version tag: `825ce64e` (2026-11-25)
- The live Worker `RECRUITOS_TENANT_ID` binding matches the RecruitOS-labelled `agencies` row and does not match RecruitOS Preview.
- No custom Worker domains were returned by the account inventory.
- Binding names observed (values intentionally omitted): `ASSETS`, `RECRUITOS_DISABLE_LEGACY_API_FALLBACK`, `RECRUITOS_DOCUMENT_ENCRYPTION_KEY` (secret), `RECRUITOS_PRIVATE_DOCUMENTS_BUCKET`, `RECRUITOS_SETUP_TOKEN` (secret), `RECRUITOS_TENANT_ID`, `SUPABASE_SECRET_KEY` (secret), `SUPABASE_URL`.
- No `RECRUITOS_WORKER_*_ROUTES_ENABLED` binding was present.
- No `RECRUITOS_PREVIEW_TENANT_ID`, `RECRUITOS_BACKUP_SIGNING_KEY` or `GEMINI_API_KEY` binding was present.
- `RECRUITOS_DISABLE_LEGACY_API_FALLBACK` was false at snapshot time. This repository change does not alter that live value.

## Supabase build-phase inventory

- Project: RecruitOS, region `ap-south-1`, status `ACTIVE_HEALTHY`.
- Applied migration count: 10.
- Agencies: 2 (RecruitOS and RecruitOS Preview); raw UUIDs intentionally omitted.
- RecruitOS tenant stores: `roles` (9 default roles) and `sessions` (empty array). No users, workspace, documents or audit-events store rows.
- RecruitOS Preview stores: `audit-events` (empty array), `roles` (9 default roles), `settings` (configuration object), `users` (empty array), and `workspace` (empty object). Preview data is not production and must never be copied into the RecruitOS tenant.
- Workspace membership rows: 0.
- Durable session rows: 0.
- Private bucket `recruitos-private-documents` objects: 0.
- The single platform-admin row was counted but its identity/details were not read or copied.

## Interpretation and safety

The owner confirmed RecruitOS is still in build phase and has no client/customer production data. This bounded inventory found only default role/configuration/test-fixture state and no private document objects. Do not continue a heavyweight customer-data export/restore workflow unless a later read-only check discovers additional local configuration/test assets that need preservation.

This snapshot contains no tenant UUIDs, user identities, secret values, passwords, tokens, or private file contents. It is not a substitute for the signed backup/restore implementation and does not authorize copying Preview data.


## Isolated Cloudflare preview deployment — 2026-11-27

- Separate Worker script: `recruitos-platform-preview`.
- URL: `https://recruitos-platform-preview.recruitos-app.workers.dev`.
- Deployment ID: `da645bbc-ce2e-4ccc-b689-c076424fc2ee`.
- Version ID: `0a844a1c-436e-4381-9444-5fc7388c5532`.
- Upload source: `worker-preview.js`, `worker-api/routeConfig.js`, `worker-api/requestTenant.js`, and `worker-api/legacyFallback.js` from the platform preview branch.
- Workers.dev subdomain and Preview URLs are enabled for this separate script only.
- The preview uses the distinct RecruitOS and RecruitOS Preview tenant bindings, sets `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true`, and enables only the AI-generation route-configuration guard. It has no Gemini key and does not make Supabase requests.
- `SUPABASE_URL` and `SUPABASE_SECRET_KEY` are explicit non-production placeholders used only to exercise the route-config missing-Gemini branch; they are not real project credentials.
- The preview is a route-contract smoke harness, not the complete RecruitOS application Worker. It does not import the application route handlers, read/write Supabase, or serve frontend assets.
- Cloudflare confirmed the script upload, one 100% deployment, and enabled workers.dev subdomain. Direct HTTP requests to the workers.dev URL were blocked by the available execution clients, so live edge-health/route response smoke tests remain unverified. Do not describe this as a passed live runtime smoke test.
