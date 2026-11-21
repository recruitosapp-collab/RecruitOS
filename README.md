# RecruitOS

RecruitOS is a local recruitment-agency workspace for CRM, hiring delivery, documents, billing, collections, vendors and reporting.

## Run on Windows

1. Install Node.js 22 or later.
2. Open this folder in VS Code and run `npm install` once.
3. Start the API in one terminal with `npm run api`.
4. Start the web app in a second terminal with `npm run dev`.
5. Open `http://127.0.0.1:5173/`.
6. On first launch, the workspace owner creates the first admin account. Keep the password private and store it in a password manager.

The API binds to `127.0.0.1:4174`. The Vite development server proxies app requests to that local API. Stop both terminals to shut the app down.

## Local data and documents

The API stores workspace records, encrypted document files and the local document key in `data/`. This folder is excluded from Git. Existing inline document files move into the encrypted private store the next time the signed-in document library loads. Back up and restore the whole `data/` folder while the API is stopped; losing the local document key makes encrypted files unreadable. Owner JSON exports are portable backups and contain document contents in readable form, so store them privately. Do not commit real candidate resumes, client agreements, credentials or workspace exports.

## Project notes

- Product requirements: `docs/RecruitOS-PRD-v1.0.txt`
- UI blueprint: `docs/RecruitOS-UI-UX-Blueprint.md`
- Data blueprint: `docs/RecruitOS-Database-Schema.md`
- Delivery status and remaining work: `docs/RecruitOS-Implementation-Roadmap.md`

## Current deployment boundary

The local app remains supported. The tenant-isolation branch now contains draft hosted-SaaS backend foundations for tenant membership, onboarding/owner provisioning, invitations, subscriptions, plan entitlements, storage/job/candidate limits, AI credit reservations/top-ups, platform audit and usage APIs. These are **not production-ready until the draft migrations are applied to an isolated database and the final security/functional test cycle is completed**. The live/shared Supabase project has not been migrated.

### Hosted SaaS environment

Production must configure:
- `SUPABASE_URL` and `SUPABASE_SECRET_KEY` (service-role secret, never exposed to the browser).
- `RECRUITOS_PLATFORM_ADMIN_TENANT_ID` (or the legacy `RECRUITOS_TENANT_ID`) to identify isolated Platform Admin state; production no longer silently falls back to a hard-coded tenant.
- `RECRUITOS_DOCUMENT_ENCRYPTION_KEY` (base64-encoded 32-byte key).
- `RECRUITOS_PRIVATE_DOCUMENTS_BUCKET` and `RECRUITOS_ALLOWED_ORIGINS` as appropriate.
- Platform Admin allowlist/bootstrap configuration.
- Optional Cashfree subscription checkout/webhooks: `RECRUITOS_CASHFREE_CLIENT_ID`, `RECRUITOS_CASHFREE_CLIENT_SECRET`, `RECRUITOS_CASHFREE_ENV` (`sandbox` or `production`), `RECRUITOS_APP_URL`, and optionally `RECRUITOS_CASHFREE_WEBHOOK_SECRET` / `RECRUITOS_CASHFREE_WEBHOOK_URL`. Checkout API: `POST /api/subscription/checkout` with `planCode`, `billingInterval` (`monthly`/`annual`) and a 10-digit `phone`; owner-only. Checkout return page `/billing/return` verifies the order directly with Cashfree using `POST /api/subscription/payments/reconcile` and never trusts redirect query data as payment proof. Payment history: `GET /api/subscription/payments`; active plan catalog: `GET /api/subscription/plans`. Tenant login resolves the workspace slug through `GET /api/tenant/resolve?slug=...`; the client persists the selected tenant context and adds `x-recruitos-tenant-id` to API requests. Webhook: `POST /api/webhooks/cashfree`. Platform Admin monitoring APIs: `GET /api/platform/payments` and `GET /api/platform/payment-events` (optional `status`/`outcome` and `tenantId` filters), plus `POST /api/platform/payments/:paymentId/reconcile` to reconcile a missed webhook against Cashfree's server-side order-payment status. Platform Admin UI includes plan editing, payment/event monitoring, reconciliation and subscription-change request review. Do not set production mode until credentials, webhook URL, and isolated migration validation are approved.
- Optional cloud AI: `RECRUITOS_OPENAI_API_KEY` enables OpenAI model options; optionally set `RECRUITOS_OPENAI_MODEL` or comma-separated `RECRUITOS_OPENAI_MODELS`. OpenAI prompts are sent externally only when a cloud model is selected; local Ollama models remain available and are marked local. CV parsing output can be converted to a candidate draft with duplicate warning; consent is not assumed. Interview notes can be evaluated into evidence-based scorecards and saved as Interview Summary documents linked to candidates/requirements. Agreement/invoice text can be extracted into editable structured JSON and saved as an AI Extraction document (not yet auto-imported into registers), email drafts can be saved without sending, and candidate match reports can be saved against linked requirements. AI credit costs are task-based and failures attempt refunds. Optional email delivery via Resend: `RESEND_API_KEY` and `RECRUITOS_EMAIL_FROM` (server-only). Settings sends team invitations, and Interviews allows user-triggered candidate reminders (blocked when consent is withdrawn). `RESEND_API_KEY` `RECRUITOS_EMAIL_BRAND` optionally customizes the sender brand. Emails link to `/invite/accept?token=...`; the public acceptance page provisions the invited user and establishes tenant context. If email delivery is not configured or fails, invitation tokens are returned for manual sharing.

Do not expose the development server to the public internet. Payment checkout/webhook backend and tenant-facing billing UI are implemented in draft code, along with tenant login selection and invitation acceptance UI. They require credentials, isolated database migrations, provider configuration, and final validation. Request correlation IDs, sanitized API access logs (method/path/status/duration), and baseline security headers are now emitted by the API middleware. Cloud key management, HTTPS termination, backup automation, OpenAI provider configuration/privacy review, migration application and production deployment remain release blockers until implemented and approved.

## Existing project checks

- `npm run build` creates a production front-end build in `dist/`.
- `npm run lint` runs the configured Oxlint checks.
- `npm test` runs isolated storage and finance API validation checks.
