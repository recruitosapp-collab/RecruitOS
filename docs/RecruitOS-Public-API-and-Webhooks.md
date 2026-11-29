# RecruitOS Public API v1 and Webhooks

Status: implementation draft. All new routes are default-off and return a Worker-native disabled response; they never fall through to Render. Do not create production credentials or enable the route flags until the migration and isolated staging gates pass.

## Read-only configuration check

The sanitized 2026-11-28 build-phase snapshot is preserved in docs/RecruitOS-Build-Phase-Config-Snapshot-2026-11-28.json and was rechecked with aggregate-only SQL before implementation. It records two agency rows, seven workspace-store rows, zero Auth users, zero active memberships, zero durable sessions, zero private document objects and zero development branches. It contains aggregate configuration only; no Preview tenant payload was read or copied. There are no existing public API credentials or webhook secrets in the inspected configuration inventory.

No production API key, OAuth token, webhook subscription or delivery was created in this work.

## Base URL and versioning

Production Worker origin:

https://recruitos.recruitos-app.workers.dev

Versioned API prefix:

/api/v1

The first public v1 slice is intentionally read-only. It exposes list and detail GET operations for:

- clients
- requirements
- candidates
- submissions
- interviews
- placements
- invoices
- collections
- agreements
- recruiters
- vendors

GET /api/v1 returns the resource names visible to the credential's scopes and role. List responses use page, per_page (1–100), optional q, status, client_id and requirement_id. Maximum offset is 500,000. Unknown, repeated and overlong query parameters are rejected; each supported filter may appear at most once. Detail GET routes accept no query parameters and reject any query key with `INVALID_QUERY`. Detail IDs are decoded once, limited to 256 characters, and reject encoded path separators and control characters.

The current read adapter uses the tenant-scoped Supabase workspace_stores compatibility snapshot and applies an explicit field projection. It does not yet replace the resource-specific normalized registry RPCs for every module. The next parity increment should prefer each module's relational read projection and retain the complete compatibility fallback only when its reconciliation contract says it is safe.

### Data minimization

Candidate name, email and phone are omitted by default. They require the separate candidates:pii:read scope, in addition to candidates:read. Resume/document content, passwords, private storage keys, GSTIN, billing addresses, webhook secrets and internal source snapshots are not part of the public projection. Candidate and submission `q` searches require the same PII scope because normalized search indexes can include candidate-identifying fields. List query parameters are validated before any tenant store read; unsupported or repeated parameters are rejected without loading tenant records.

The public API currently supports GET only. Write scopes and CRUD routes are not issued or advertised until the relevant domain transaction, idempotency, consent, ownership and audit paths are available.

## Authentication

Send an opaque Bearer credential:

Authorization: Bearer ros_live_<key-uuid>_<random-secret>

Preview credentials use the ros_test_ prefix and are accepted only by an isolated Preview Worker. A production credential is rejected on Preview and a Preview credential is rejected on production.

The Worker parses the credential ID and computes SHA-256 of the random 256-bit secret. Supabase stores only the hash, prefix, tenant, environment, scopes, role, expiry, revocation and usage metadata. The raw token is returned once by the owner-only management endpoint and is never returned by list/rotate metadata or logged.

The credential table supports hashed api_key and oauth_access_token records. API keys remain valid opaque Bearer credentials and can also act as confidential OAuth clients. The Worker now implements the OAuth 2.0 client_credentials grant at POST /api/integrations/oauth/token. The API-key UUID is the client_id and the 43-character random secret portion of the one-time ros_live_/ros_test_ token is the client_secret. Send those values using HTTP Basic authentication; never put the client secret in the form body.

The token endpoint accepts application/x-www-form-urlencoded grant_type=client_credentials and an optional space-separated scope subset. It returns an opaque ros_oauth_ Bearer token with a maximum lifetime of 3600 seconds, further capped by the client API key expiry. The token secret is stored only as SHA-256, and the token inherits the client's tenant, environment, role and per-minute limit. Token issuance consumes the client key's atomic rate-limit bucket. Refresh tokens, authorization-code grants and a separate client-registration UI are not implemented; rotate/revoke the parent API key to invalidate every derived access token. The endpoint is server-to-server and rejects browser Origin headers, query parameters, repeated form fields, body secrets and form bodies larger than 4 KiB.

Example (keep the values in a server-side secret manager):

```bash
curl --request POST \
  --url https://recruitos.recruitos-app.workers.dev/api/integrations/oauth/token \
  --user "$CLIENT_ID:$CLIENT_SECRET" \
  --header 'Content-Type: application/x-www-form-urlencoded' \
  --data-urlencode 'grant_type=client_credentials' \
  --data-urlencode 'scope=requirements:read candidates:read'
```

### Scopes

Available read scopes:

- clients:read
- requirements:read
- candidates:read
- candidates:pii:read
- submissions:read
- interviews:read
- placements:read
- invoices:read
- collections:read
- agreements:read
- recruiters:read
- vendors:read

The selected workspace role must also include the corresponding module. Tenant plan entitlements are checked server-side. Browser tenant selectors are rejected on `/api/v1`: both `x-recruitos-tenant-id` and the legacy `x-tenant-id` headers, as well as tenant-selector query parameters, are rejected. Tenant identity is derived only from the authenticated credential row. The credential is also bound to its creator's active workspace membership; suspending/deleting that membership or changing its role revokes the creator's API keys, derived OAuth access tokens and webhook subscriptions.

### Owner-only credential management

These routes require the RecruitOS owner session, active tenant membership, exact same-origin Origin header on mutations and a default-off Worker route flag. Every owner-only read and mutation, including role discovery, rechecks the active `workspace_memberships` owner row and current active owner record at request time; a stale session cookie or a cached `isOwner` flag alone is insufficient:

- GET /api/integrations/roles (owner-only, minimal role/module projection for credential setup)
- GET /api/integrations/api-keys
- POST /api/integrations/api-keys
- POST /api/integrations/api-keys/{id}/rotate
- DELETE /api/integrations/api-keys/{id}

Creation and rotation return the raw token once. Rotation revokes the previous API key in the same database transaction and creates its replacement. The database audit records lifecycle metadata only, never the token or hash. Revoking or rotating a client API key also revokes all OAuth access tokens issued from that client in the same transaction; derived tokens are not shown in the API-key directory.

Rate limits are per credential and minute, default 60 requests/minute, configurable from 1 to 600. The database atomically increments the bucket and returns remaining/reset metadata. If rate-limit verification fails, the API fails closed with 503.

## Webhooks

### Event registry

The Worker exposes the registry at GET /api/integrations/webhooks/events. The initial event types are:

client.created, client.updated, agreement.created, agreement.updated, agreement.status_changed, requirement.created, requirement.updated, candidate.created, candidate.updated, candidate.consent_withdrawn, submission.created, submission.stage_changed, interview.scheduled, interview.updated, interview.completed, placement.created, placement.updated, placement.joined, invoice.created, invoice.updated, invoice.status_changed, collection.received, recruiter.updated, vendor.updated, test.ping.

A database trigger on the tenant's workspace snapshot emits minimized events into the outbox in the same PostgreSQL transaction as the workspace update. This first trigger covers writes that update the generic workspace_stores snapshot. Specialized normalized lifecycle RPCs that do not update that snapshot still need direct outbox hooks before their event coverage can be called complete. The payload contains record IDs, changed field names and selected non-PII status/reference fields, not candidate contact details or document contents. The outbox is idempotent per tenant and idempotent again per subscription/event delivery. Collection events are emitted only when a collection is created with a received amount/status or when the received amount/status transitions to a received state; changing a follow-up date or note does not emit `collection.received`. A membership role change, suspension or deletion revokes credentials/subscriptions created by that member and fails queued deliveries.

### Owner-only subscription management

- GET /api/integrations/webhooks
- POST /api/integrations/webhooks
- POST /api/integrations/webhooks/{id}/rotate-secret
- POST /api/integrations/webhooks/{id}/test
- GET /api/integrations/webhooks/{id}/deliveries
- DELETE /api/integrations/webhooks/{id}

Only HTTPS destinations on port 443 whose exact hostname appears in the environment-specific `RECRUITOS_WEBHOOK_ALLOWED_HOSTS` allowlist are accepted. URL credentials, query strings, fragments, localhost, local/internal/test names and all IP literals are rejected. Redirects are not followed. The exact-host allowlist is a necessary baseline, not complete DNS-rebinding protection: a hostname can resolve to a private address after validation. A Cloudflare-controlled egress gateway that resolves and pins approved public IPs, rejects private/reserved ranges and revalidates redirects/DNS is still a release blocker before untrusted tenant subscriptions are enabled.

Every subscription stores an explicit `production` or `preview` environment derived from the trusted Worker host, never from request JSON. The delivery claim RPC filters by that environment; production Cron cannot claim Preview deliveries and Preview subscriptions cannot be selected from the production Worker. The production request-tenant resolver also rejects a Preview tenant header and fails closed if the configured production and Preview tenant IDs collide.

A 256-bit signing secret is generated once. It is encrypted with AES-GCM before persistence using the Worker-only RECRUITOS_WEBHOOK_ENCRYPTION_KEY binding (canonical base64 for 32 bytes). The database stores ciphertext, nonce, key version and SHA-256 fingerprint only. The raw signing secret is returned once on create/rotate.

### Signature and replay protection

The sender signs the exact UTF-8 request body using HMAC-SHA256 over:

<unix-timestamp>.<delivery-id>.<raw-body>

Headers:

- X-RecruitOS-Event-Id
- X-RecruitOS-Delivery-Id
- X-RecruitOS-Delivered-At
- X-RecruitOS-Attempt
- X-RecruitOS-Signature: t=<timestamp>,v1=<hex-hmac>

Receivers should:
1. Recompute HMAC over the exact raw body and header timestamp/delivery ID.
2. Compare signatures in constant time.
3. Reject timestamps more than five minutes from local time.
4. Persist and deduplicate X-RecruitOS-Event-Id (and delivery ID) before applying side effects.

A retry keeps the same event and delivery IDs but gets a fresh timestamp and HMAC. Unique tenant/idempotency and subscription/event constraints prevent duplicate outbox rows and duplicate delivery rows.

### Delivery and retries

The delivery engine is implemented in `worker-api/webhookDelivery.js` and exposes `deliverDueWebhooks`, which claims up to 20 due rows with `FOR UPDATE SKIP LOCKED` and a two-minute claim lease. It records HTTP status, duration and a safe error code only; provider response bodies and signing secrets are never stored. The canonical Worker intentionally has no `scheduled` handler or Cron trigger in this branch: Platform Foundation has deferred scheduled execution until a separately reviewed maintenance release has an operational owner and verified production-only bindings. Do not enable delivery until that dispatcher release is accepted.

Transient network failures, timeouts, HTTP 408/425/429 and 5xx are retried with exponential backoff and jitter. The maximum is eight attempts; retry delays begin at 30 seconds and double per attempt. For 429 responses, a valid `Retry-After` value is honored but capped at twelve hours. Provider response bodies are canceled/discarded, never read or persisted. Other 4xx and redirects are terminal. Delivery logs are owner-only. The delivery engine has no global `fetch` fallback: a caller must inject an explicit egress fetch implementation before any rows are claimed. A malformed claimed row with a verifiable delivery ID + claim token is finalized as terminal `INVALID_CLAIM`; rows without a verifiable lease are reported as unconfirmed. Delivery summary counters are based on the database completion RPC result, not merely the remote HTTP response. This is fail-closed plumbing, not DNS pinning: the canonical Worker still has no scheduled dispatcher or DNS-pinned egress binding, so delivery remains disabled until that separate release is implemented and reviewed.

## Worker bindings and release gates

- RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED=true — enables /api/v1 and owner integration routes.
- RECRUITOS_WEBHOOK_ENCRYPTION_KEY — production-only secret, canonical base64 for 32 bytes; required for production webhook create/rotate and delivery.
- RECRUITOS_WEBHOOK_ALLOWED_HOSTS — production-only comma-separated exact public hostnames; required for production subscription creation and delivery.
- Preview uses separate `RECRUITOS_PREVIEW_WEBHOOK_ENCRYPTION_KEY` and `RECRUITOS_PREVIEW_WEBHOOK_ALLOWED_HOSTS`; never copy the production encryption key into a Preview deployment.
- `RECRUITOS_WEBHOOK_DELIVERY_ENABLED` and `RECRUITOS_WEBHOOK_DELIVERY_ENVIRONMENT` are reserved for a separately reviewed dispatcher release; this branch does not register a scheduled handler or Cron trigger.
- Existing SUPABASE_URL and SUPABASE_SECRET_KEY are server-side bindings only. Preview must use `RECRUITOS_PREVIEW_SUPABASE_URL` and `RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY` with its own tenant binding.
- The canonical Wrangler config intentionally has no Cron trigger. A future dispatcher must require an explicit environment, environment-matched Supabase credentials, encryption key and exact-host allowlist, and must reject Preview/production binding collisions.

When the public API flag is off, /api/v1 and /api/integrations return HTTP 501 inside the Worker and do not proxy to Render. When enabled but bindings are missing/invalid, they return 503.

Required migration order:

1. 20261128160000_recruitos_public_api_credentials.sql
2. 20261128161000_recruitos_webhook_delivery.sql
3. 20261128162000_recruitos_webhook_workspace_outbox_trigger.sql
4. 20261129182000_recruitos_oauth_client_credentials.sql

These migrations are source-only in this PR. They have not been applied to the connected Supabase project. After disposable staging replay, use supabase/verification/public_api_webhooks_postflight.sql for metadata-only RLS, grants, trigger, migration-version and row-count checks. No production API key, OAuth token, webhook subscription, Cloudflare deployment or Render change was made.

Before enabling the feature:
- Replay all three migrations in a disposable PostgreSQL branch and verify rollback.
- Create synthetic owner + active membership fixtures only in isolated staging.
- Verify two-tenant key isolation, role/scope/plan enforcement, expiry, revoke, rotation and atomic rate limiting.
- Verify the workspace trigger emits only minimized events and rolls back with the domain write.
- Run a signed webhook receiver E2E for 2xx, 4xx, 5xx, timeout, retry, duplicate event and secret rotation.
- Verify DNS/egress policy and outbound allowlisting.
- Run full Node tests, build and lint.
- Keep production flags off until the above evidence is reviewed.

## Admin UI

The owner-only **Admin > API & Webhooks** page is included in the current canonical Worker integration branch. It consumes the existing owner management routes for role discovery, API-key create/list/rotate/revoke, webhook event discovery, subscription create/list/rotate/test/revoke and delivery history. The UI does not call Supabase directly, does not persist one-time API/signing secrets in local or session storage, and displays a newly issued secret only in component memory until the owner dismisses the notice or leaves the page.

The page is owner-gated in navigation and the server still revalidates the active owner membership for every request; UI gating is not an authorization boundary. When the Worker route flag is off, the UI reports the native 501 disabled response and creates no credentials. A queued test event is explicitly labelled queued, not delivered: the scheduled dispatcher and DNS-pinned egress gateway remain separate release gates.


## Current canonical Worker integration

The Public API and owner-only integration routes are registered as the `public-api` family in `worker-api/routeConfig.js` and dispatched by the existing `worker.js` switch. No second Worker entrypoint or Node/Render route is registered. The Worker-only legacy reservation remains active when the feature flag is off and returns 501 without proxying these paths to the legacy API. Enabled paths validate canonical segments and methods before handler execution.

The route family is default-off. API data requests resolve tenant identity from the authenticated credential row; `x-recruitos-tenant-id` and tenant-selector query parameters are rejected by the public API. Owner management requests use the Worker-bound tenant session and require an active owner membership. The current build-phase configuration has no active workspace memberships, so credential/subscription management must remain unenabled until the isolated owner-bootstrap fixture and membership tests pass.

Subscription creation and the delivery engine use separate production and Preview Supabase bindings, webhook encryption keys and exact-host allowlists. No request bodies, secrets, provider response bodies or destination query strings are logged. The delivery engine has no automatic Worker trigger in this branch; a separately reviewed maintenance dispatcher is still required.

The current Public API read adapter still uses tenant-scoped `workspace_stores` compatibility snapshots with explicit field projections. Normalized resource-specific detail RPCs and direct outbox hooks for specialized lifecycle transactions are subsequent parity work; the generic workspace outbox must not be described as complete coverage of every specialized ATS/CRM write.
