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

GET /api/v1 returns the resource names visible to the credential's scopes and role. List responses use page, per_page (1–50), optional q and resource-specific filters. Maximum offset is 500,000. Unknown or resource-inapplicable query parameters, repeated query parameters (including duplicate page/filter keys), invalid dates and overlong values are rejected to avoid ambiguous proxy/cache interpretation.

Resource filters:
- Requirements: status, priority, client_id, recruiter_id, account_manager_id, due_from and due_to.
- Candidates: status, recruiter_id and vendor_id.
- Clients: status, lead_stage, owner_id, follow_up_from and follow_up_to. The client search index excludes contact details, GSTIN, billing address and notes.
- Submissions: status, client_id, requirement_id, candidate_id, recruiter_id and vendor_id; free-text search is disabled.
- Interviews: status, outcome, type, candidate_id, requirement_id, interviewer, date_from and date_to.
- Invoices: status, client_id, invoice_id, agreement_id, candidate_id, date_from and date_to; responses include `balance` and `creditBalance`.
- Collections: status (including `Voided`), client_id, invoice_id, owner_id, date_from, date_to, follow_up_from and follow_up_to; owner names and follow-up notes are not searchable or returned.
- Other list resources retain the documented status/client_id/requirement_id filters where applicable.

List endpoints for requirements, candidates, interviews and submissions use their tenant-scoped normalized registry read RPCs. Placements and agreements use normalized relational registry RPCs; each compares the complete workspace ID set and persisted lifecycle fields with the relational projection and returns an explicit `projectionReady=false` marker while reconciliation is incomplete. Only that empty marker permits a complete compatibility-register fallback. Invoices and collections use bounded tenant-scoped RPCs over normalized `invoices`, `invoice_items`, `invoice_adjustments`, `payments`, `payment_allocations` and `collection_followups` tables. Invoice responses include both outstanding `balance` and adjustment-derived `creditBalance`; collection search excludes private owner names and follow-up notes and accepts owner IDs only. The workspace JSONB payload remains a compatibility write boundary; an in-transaction projection trigger keeps the relational finance registry synchronized. The migration is source-only and must pass disposable PostgreSQL replay/backfill/rollback and two-tenant Worker checks before enabling the finance routes. Missing RPC adapters, database errors or malformed pages return HTTP 503 and never fall back to partial/stale data. Detail GET endpoints for most resources still use the complete tenant workspace compatibility snapshot with an explicit field projection. Recruiter and vendor detail GET now use the recruitos_get_partner_workspace_record RPC, which validates the complete tenant-local partner ID/code set and returns one allowlisted record. Only its explicit empty projection_ready=false marker permits the complete same-tenant snapshot fallback; RPC errors or malformed rows return HTTP 503. Client list and detail reads use the tenant-scoped `recruitos_list_client_registry` and `recruitos_get_client_registry_record` RPCs with exact source-snapshot reconciliation and safe company-only projection. Client detail GET returns at most one row and omits contact names, email, phone, GSTIN, billing address and notes; only an explicit empty incomplete-projection marker permits the complete same-tenant compatibility snapshot fallback. Submission list reads use `recruitos_list_submission_registry`, which reconciles every submission ID and append-only pipeline event before returning a bounded page; it projects stage/action/time history only, never notes or candidate names. Recruiter and vendor list reads now use the tenant-scoped `recruitos_list_partner_workspace_registry` RPC. This is a bounded workspace JSONB compatibility read, not normalized recruiter/vendor profile persistence. The RPC validates the complete ID set and tenant-local codes, applies filters/pagination in PostgreSQL, and returns only non-contact fields. Recruiter names and vendor contact names, email, phone, GSTIN, address and notes are omitted because dedicated PII scopes and normalized profile ownership tables do not yet exist. The GIN index is only a coarse prefilter; final search predicates use allowlisted non-contact fields. Recruiter/vendor detail GET uses the bounded recruitos_get_partner_workspace_record RPC and returns the same non-contact projection as the list API. The detail RPC validates the complete source register and only returns a row after identity/code reconciliation; only an explicit empty incomplete marker permits the complete compatibility fallback. Requirements detail GET now uses the tenant-scoped `recruitos_get_requirement_registry_record` RPC, which reconciles the complete requirement source register and exact source snapshots/key normalized columns before returning one record. It includes the job description, billing terms, salary minor-unit values, workflow counts and up to 50 metadata-only history events; actor IDs and event snapshots are excluded. Candidate detail GET now uses `recruitos_get_candidate_registry_record`, which reconciles the full tenant candidate ID set, exact profile snapshot, normalized skills/employment/education child rows, normalized scalar columns and append-only profile activity. Only an explicit empty `projection_ready=false` marker permits the complete same-tenant compatibility fallback. Interview detail GET now uses `recruitos_get_interview_registry_record`, which reconciles the complete tenant interview projection and returns at most one interview with metadata-only history; candidate name is gated by the separate candidate PII scopes and Candidates role/plan permission, while feedback and actor details remain excluded. Placement detail GET now uses `recruitos_get_placement_registry_record`, which reuses the complete tenant placement reconciliation and returns one allowlisted record with offer checklist and replacement history metadata only. Candidate name is included only with `candidates:read` and `candidates:pii:read` plus current Candidates role/plan permission. Invoice and collection detail GET use a bounded exact-ID RPC over the workspace JSONB compatibility source; they do not load the full workspace into the Worker, but they are not normalized invoice/collection table reads. Agreement detail uses its normalized registry RPC.

Candidate, placement and invoice `q` searches can include candidate-identifying information and therefore require `candidates:pii:read`; without that scope the request is rejected before any registry or workspace read. Submission free-text search is disabled and callers filter by stable relationship IDs. Interview free-text search is not exposed because its shared index also searches private feedback. Candidate name/email/phone fields remain omitted from candidate/submission responses unless the separate PII scope is granted. Placement candidate names are also omitted unless both candidate scopes and the current Candidates role/plan permission are present; placement histories never expose actor IDs, names, reasons, notes or resolution text.


### Additional bounded list filters

- Placements: `case_status`, `candidate_id`, `client_id`, `requirement_id`, `recruiter_id`, `vendor_id`, `date_from`, `date_to`.
- Agreements: `type`, `client_id`, `effective_from`, `effective_to`, `expiry_from`, `expiry_to`.
- Invoices: `client_id`, `invoice_id`, `agreement_id`, `candidate_id`, `date_from`, `date_to`.
- Collections: `client_id`, `invoice_id`, `owner_id`, `owner`, `date_from`, `date_to`, `follow_up_from`, `follow_up_to`.

All query keys are single-valued; duplicate parameters are rejected. Pagination remains bounded to 1–50 rows per page and a maximum offset of 500,000. The OpenAPI 3.1 document lists the resource-specific filters and their date/enum constraints.

### Data minimization

Candidate name, email and phone are omitted by default. They require the separate candidates:pii:read scope, in addition to candidates:read. Candidate `q` search requires that scope; submission free-text search is disabled in favor of stable relationship-ID filters. Interview free-text search is disabled until the shared registry can exclude private feedback from its search index. Resume/document content, passwords, private storage keys, GSTIN, billing addresses, webhook secrets and internal source snapshots are not part of the public projection.

The public API currently supports GET only. Write scopes and CRUD routes are not issued or advertised until the relevant domain transaction, idempotency, consent, ownership and audit paths are available.

### Placement detail and transactional lifecycle webhooks

- `GET /api/v1/placements/{id}` uses `recruitos_get_placement_registry_record`. It verifies the complete tenant placement projection through the existing list reconciliation RPC, then returns at most one exact ID. If the bounded record-code search cannot prove the exact row, the database returns only an empty `projection_ready=false` marker and the Worker may use the complete same-tenant compatibility register; database errors and malformed results return HTTP 503.
- The detail projection includes placement/client/requirement/recruiter/vendor IDs, role, compensation and fee, offer/joining dates, currency, guarantee terms, offer checklist and the latest 20 metadata-only offer/replacement events. Candidate name is database-gated by the separate candidate PII scopes. Recruiter/vendor personal names, contact data, private checklist actors, replacement reasons/notes and resolution text are excluded.
- Source migration `20261129060000_recruitos_placement_webhook_outbox.sql` emits the existing `placement.created`, `placement.updated` and `placement.joined` event types from the normalized `public.placements` write transaction. The row trigger replaces any unattempted generic workspace event; the workspace helper suppresses a generic event if the precise row event already exists. This covers both event-first and workspace-first write orderings.
- Placement webhook payloads contain stable relationship IDs, status/date/currency/guarantee metadata and allowlisted changed-field names only. Candidate names, contact fields, actor IDs/names, replacement reasons, notes and resolution text are never included.
- Both migrations are source-only and unapplied. Disposable PostgreSQL replay/rollback, both transaction orderings, duplicate-delivery checks and signed-in two-tenant Worker tests remain release gates.
### Recruiter and vendor lists

See `docs/RecruitOS-Partner-Registry-Read-API.md`. `GET /api/v1/recruiters` and `GET /api/v1/vendors` use bounded, tenant-scoped database-side JSONB list reads with status/search/pagination. Search excludes personal contact names and data; recruiter names and vendor contact fields are not returned. This is a Worker payload reduction and safe projection, not normalized profile ownership or normalized relational persistence.

## Authentication

Send an opaque Bearer credential:

Authorization: Bearer ros_live_<key-uuid>_<random-secret>

Preview credentials use the ros_test_ prefix and are accepted only by an isolated Preview Worker. A production credential is rejected on Preview and a Preview credential is rejected on production.

The Worker parses the credential ID and computes SHA-256 of the random 256-bit secret. Supabase stores only the hash, prefix, tenant, environment, scopes, role, expiry, revocation and usage metadata. The raw token is returned once by the owner-only management endpoint and is never returned by list/rotate metadata or logged.

The credential table supports api_key and oauth_access_token types and the API accepts opaque Bearer token transport. The OAuth access-token introspection contract is prepared, but this increment does not implement an OAuth authorization server, client-credentials grant, consent screen or token issuance. Until that issuer exists, use API keys only.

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

The selected workspace role must also include the corresponding module. Tenant plan entitlements are checked server-side. A browser tenant selector is rejected on /api/v1; the tenant is derived only from the authenticated credential row. The credential is also bound to its creator's active workspace membership; suspending/deleting that membership or changing its role revokes the creator's API keys and webhook subscriptions.

### Owner-only credential management

These routes require the RecruitOS owner session, active tenant membership, exact same-origin Origin header on mutations and a default-off Worker route flag:

- GET /api/integrations/api-keys
- POST /api/integrations/api-keys
- POST /api/integrations/api-keys/{id}/rotate
- DELETE /api/integrations/api-keys/{id}

Creation and rotation return the raw token once. Rotation revokes the previous API key in the same database transaction and creates its replacement. The database audit records lifecycle metadata only, never the token or hash.

Rate limits are per credential and minute, default 60 requests/minute, configurable from 1 to 600. The database atomically increments the bucket and returns remaining/reset metadata. If rate-limit verification fails, the API fails closed with 503.

## Webhooks

### Event registry

The Worker exposes the registry at GET /api/integrations/webhooks/events. The initial event types are:

client.created, client.updated, agreement.created, agreement.updated, agreement.status_changed, requirement.created, requirement.updated, candidate.created, candidate.updated, candidate.consent_withdrawn, submission.created, submission.stage_changed, interview.scheduled, interview.updated, interview.completed, placement.created, placement.updated, placement.joined, invoice.created, invoice.updated, invoice.status_changed, invoice.adjustment.status_changed, collection.received, collection.voided, recruiter.created, recruiter.updated, recruiter.status_changed, recruiter.archived, vendor.created, vendor.updated, vendor.status_changed, vendor.archived, test.ping.

A database trigger on the tenant's workspace snapshot emits minimized compatibility events into the outbox in the same PostgreSQL transaction as the workspace update. Normalized Finance invoice and credit/debit adjustment history now also has direct transactional outbox hooks: invoice.created, invoice.updated and invoice.status_changed come from append-only invoice_events, while invoice.adjustment.status_changed comes from invoice_adjustment_events. These use immutable event IDs for idempotency, replace only same-transaction generic invoice events with no attempt/claim, and leave the workspace emitter as the compatibility fallback when no precise invoice event exists. Adjustment payloads contain invoice/adjustment IDs, number, kind, amount in minor units, currency, status and event time; free-text reason, actor identity, client names, candidate data and document references are excluded. Normalized payment receipts also have a direct AFTER INSERT hook on append-only `payment_events`: `recorded` emits `collection.received` and the one-way `voided` action emits `collection.voided`. The payment event ID is the outbox idempotency source; payloads contain payment/client/invoice IDs, amount in minor units, currency, method, date, status and event time only. Actor IDs, client names, free-text void reasons, receipt document IDs and source/event snapshots are excluded. The payment hook and workspace compatibility producer suppress/replace duplicates in event-first and workspace-first transaction orderings. The first `legacy-import` projection of historical receipts does not synthesize a new `collection.received` event; legacy workspace-only collections without a normalized payment event continue through the generic workspace producer. The workspace trigger remains the compatibility path for writes that update the generic workspace_stores snapshot. Direct transactional hooks now cover normalized interview, submission/pipeline, placement, agreement, payment, invoice and adjustment lifecycle history; recruiter/vendor normalized profile writes and remaining lifecycle writers still need their own hooks before complete event coverage can be claimed. The payload contains record IDs, changed field names and selected non-PII status/reference fields, not candidate contact details or document contents. The outbox is idempotent per tenant and idempotent again per subscription/event delivery. Collection events are emitted only when a collection is created with a received amount/status or when the received amount/status transitions to a received state; changing a follow-up date or note does not emit `collection.received`. A membership role change, suspension or deletion revokes credentials/subscriptions created by that member and fails queued deliveries.

### Owner-only subscription management

- GET /api/integrations/webhooks
- POST /api/integrations/webhooks
- POST /api/integrations/webhooks/{id}/rotate-secret
- POST /api/integrations/webhooks/{id}/test
- GET /api/integrations/webhooks/{id}/deliveries
- DELETE /api/integrations/webhooks/{id}

Only HTTPS destinations on port 443 are accepted. URL credentials, query strings, fragments, localhost, local/internal/test names and all IP literals are rejected. Redirects are not followed. In addition, the exact hostname must appear in the platform-controlled, comma-separated `RECRUITOS_WEBHOOK_ALLOWED_HOSTS` Worker binding. Entries must be exact public FQDNs; wildcards, suffix matching, ports, URL paths, duplicate entries and reserved/internal suffixes are rejected. Subscription creation and test enqueue check the allowlist, and the scheduled dispatcher rechecks it immediately before each outbound request. Removing a hostname therefore blocks already-queued deliveries to that destination.

This exact-host policy limits the outbound destination set but is not DNS pinning: a trusted allowlisted hostname can still be changed to resolve to a private address after configuration. Do not treat the allowlist alone as complete SSRF protection. Production enablement still requires a Cloudflare outbound egress firewall/controlled proxy or dedicated integration gateway that resolves and blocks private, loopback, link-local and reserved IPv4/IPv6 destinations at connection time. Keep the dispatcher disabled until that infrastructure and its DNS-rebinding tests are accepted.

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

A one-minute Worker Cron invokes the scheduled handler only when RECRUITOS_WEBHOOK_DELIVERY_ENABLED=true. Each tick claims up to 20 due rows with FOR UPDATE SKIP LOCKED and a two-minute claim lease. It records HTTP status, duration and a safe error code only; provider response bodies and signing secrets are never stored.

Transient network failures, timeouts, HTTP 408/425/429 and 5xx are retried with exponential backoff and jitter. The maximum is eight attempts; retry delays begin at 30 seconds and double per attempt. For 429 responses, a valid `Retry-After` value is honored but capped at twelve hours. Provider response bodies are canceled/discarded, never read or persisted. Other 4xx and redirects are terminal. Delivery logs are owner-only.

## Worker bindings and release gates

- RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED=true — enables /api/v1 and owner integration routes.
- RECRUITOS_WEBHOOK_ENCRYPTION_KEY — secret, 32 bytes canonical base64; required for webhook management.
- RECRUITOS_WEBHOOK_ALLOWED_HOSTS — non-secret, comma-separated list of exact public FQDNs approved by the platform for webhook egress. No wildcards or suffix matching. Configure independently for production and isolated Preview; missing/invalid values block subscription creation, test enqueue and scheduled claims.
- RECRUITOS_WEBHOOK_DELIVERY_ENABLED=true — enables the scheduled dispatcher; leave unset/false until staging acceptance.
- RECRUITOS_WEBHOOK_DELIVERY_ENVIRONMENT=production|preview — required exact environment for scheduled claims; missing/invalid values leave the dispatcher inert. Set `production` only on the production deployment; use `preview` only on an isolated Preview dispatcher.
- Existing SUPABASE_URL and SUPABASE_SECRET_KEY are server-side bindings only.
- The Wrangler config schedules one-minute Cron invocations; the handler is inert unless the delivery flag, explicit delivery environment and required bindings are present.

When the public API flag is off, /api/v1 and /api/integrations return HTTP 501 inside the Worker and do not proxy to Render. When enabled but bindings are missing/invalid, they return 503.

Required migration order:

1. 20261128160000_recruitos_public_api_credentials.sql
2. 20261128161000_recruitos_webhook_delivery.sql
3. 20261128162000_recruitos_webhook_workspace_outbox_trigger.sql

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

## Admin > Integrations UI

The workspace owner can manage credentials and webhook subscriptions from the owner-only Integrations page in the RecruitOS sidebar. The screen uses the existing Worker routes listed above; it does not call Supabase directly and does not add a Node/Render endpoint.

- API keys: choose a role, select only scopes included in that role's modules, optionally set an expiry (maximum 365 days), and set 1–600 requests/minute. Candidate contact details remain a separate opt-in scope and require `candidates:read`.
- Webhooks: select event types and an HTTPS destination. The UI includes `test.ping` in new subscriptions so the owner can queue a test delivery. Delivery is asynchronous; a queued test is not proof of successful receiver delivery.
- One-time display: the raw API token or signing secret appears only in the immediate create/rotate response and ephemeral page state. It is not persisted to localStorage, workspace JSON, logs or analytics. Closing the one-time notice or leaving the page discards the display.
- Browser security: management calls use same-origin session credentials only. The browser does not send tenant IDs, API bearer tokens, service-role keys, encrypted signing-secret material or delivery response bodies.
- Disabled/unavailable states: HTTP 501 means the Worker integration route flag is off; HTTP 503 means required configuration/persistence is unavailable. The UI does not fall back to the Node/Render API and does not create credentials locally.

The UI warns that URL parsing/HTTPS checks are not a complete SSRF defence. Production webhook delivery must remain disabled until outbound egress allowlisting and DNS-rebinding controls are reviewed. Public API v1 remains read-only; OAuth token issuance remains unimplemented.


### Disabled route behavior and legacy proxy isolation

`/api/v1` and `/api/integrations` are Worker-only path families. If `RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED` is not enabled, the Worker returns HTTP 501 with `WORKER_PUBLIC_API_NOT_ENABLED` before considering the legacy API proxy. These paths never fall through to Node/Render, even while the global legacy fallback remains available for other not-yet-migrated API families. When the public-api route flag is enabled but required Supabase or webhook-encryption bindings are missing, the Worker returns HTTP 503 without proxying.


### Owner role catalog for credential management

`GET /api/integrations/roles` is an owner-session-only management route used by Admin > Integrations. It returns only active tenant role IDs, display names and module lists so the UI can filter credential scopes before submission. It does not expose user records, internal role metadata or permissions outside the module list. The route is part of the existing Worker `public-api` route group and never falls through to Node/Render while disabled.


### Node.js receiver reference

A Node.js receiver reference now includes exact raw-body HMAC verification plus a PostgreSQL inbox processor in [RecruitOS Webhook Receiver — Node.js](RecruitOS-Webhook-Receiver-Node.md). `examples/webhooks/inbox-handler.mjs` provides a node-postgres-compatible adapter: it inserts the inbox row, runs the consumer's parameterized business writes through the same transaction client, and marks the event processed before commit. Unique `(consumer_id, event_id)` and `(consumer_id, delivery_id)` constraints make either replay a duplicate; a failed business transaction rolls back the inbox claim so a sender retry can run again. The companion `examples/webhooks/postgres-inbox.sql` is for the receiving application's own database, not RecruitOS Supabase. It stores no payload, signature or secret. Run the receiver tests with `node --test worker-api/webhookReceiverExample.test.js worker-api/webhookInboxExample.test.js`. The receiver must still validate allowed event types and event fields, acknowledge duplicates with 2xx, and place external side effects in its own transactional outbox.


### Requirements detail projection

`GET /api/v1/requirements/{id}` uses the bounded tenant-scoped `recruitos_get_requirement_registry_record` RPC. The RPC locks the agency and workspace snapshot for a consistent read, reconciles the complete requirement ID set and exact source snapshots against `public.requirements`, and returns at most one allowlisted requirement projection. The detail includes job description, billing terms, salary minor-unit values plus currency, submission/interview counts, and up to 50 recent requirement history events (event ID, type, from/to status, changed field names and timestamp). Actor IDs and event snapshots are never projected.

Only the explicit empty `projection_ready=false` marker permits the complete same-tenant workspace compatibility fallback. A missing record returns 404; RPC errors, malformed envelopes and inconsistent non-empty projections return 503 without fallback. The source-only migration is `20261128220000_recruitos_requirement_registry_detail_read.sql`; its read-only postflight and disposable-staging-only rollback are under `supabase/verification/`. The migration has not been applied to a shared or production database. PostgreSQL replay/rollback, query-plan, concurrency and signed-in two-tenant Worker validation remain release gates.

### Client CRM list projection

`GET /api/v1/clients` uses the tenant-scoped normalized Client CRM registry when its complete workspace ID set and immutable source snapshots reconcile. The service-role-only RPC returns company name/code, industry, company size, status, lead stage, owner ID, source and timestamps. It deliberately omits primary/additional contact details, GSTIN, billing address and free-form notes. Search uses only company and non-contact metadata; it does not search email, phone, tax identifiers or notes.

The source-only migration is `20261128180000_recruitos_client_registry_read_api.sql`. An explicit empty `projection_ready=false` marker is the only condition that permits the complete tenant workspace compatibility reader. Missing adapters, SQL errors, malformed pages or partial/inconsistent snapshots return HTTP 503 without fallback. The migration has not been applied; disposable PostgreSQL replay, query-plan, rollback and two-tenant Worker verification remain release gates.


## 2026-11-28 — Normalized Submission/Pipeline list read

`GET /api/v1/submissions` now uses the tenant-scoped `recruitos_list_submission_registry` RPC when the full workspace submission and pipeline-event projections reconcile exactly. The RPC supports stage, client, requirement, candidate, recruiter and vendor filters with page sizes 1–50 and maximum offset 500,000. It compares the complete submission ID set, persisted lifecycle/attribution fields and append-only pipeline event IDs/fields under tenant/workspace shared locks. A partial projection returns only an empty `projection_ready=false` marker; the Worker then uses the complete compatibility register. RPC errors, malformed pages and incomplete non-empty markers fail closed with HTTP 503.

The public response includes stable relationship IDs and up to 20 recent pipeline transitions per submission (event ID, from/to stage, action and timestamp). It does not expose pipeline notes, actor names, candidate names or contact details. Free-text submission search is disabled; candidate names from the compatibility projection require the separate `candidates:pii:read` scope. The source migration is `20261128190000_recruitos_submission_registry_read_api.sql` and remains unapplied pending disposable PostgreSQL replay/rollback, postflight, query-plan and two-tenant signed-in Worker verification.

### Candidate detail projection

The versioned \`GET /api/v1/candidates/{id}\` endpoint now uses the bounded tenant-scoped \`recruitos_get_candidate_registry_record(uuid,text,boolean)\` RPC when the complete candidate projection reconciles. The RPC locks the tenant agency and workspace snapshot for a consistent read, verifies the complete candidate ID set, compares the exact \`profile_snapshot\` and normalized scalar columns, and checks the ordered \`candidate_skills\`, \`candidate_employments\` and \`candidate_education\` child rows against the workspace profile. It also reconciles append-only \`candidate_events\` with the matching \`ACT-<event UUID>\` profile activities before returning one record.

The Worker passes \`p_include_pii=true\` only when the authenticated API credential has both \`candidates:read\` and \`candidates:pii:read\`. Without the PII scope, the database RPC does not return candidate name, email, phone, location, work history, education, consent-withdrawal timestamp or retention date. With the PII scope, those fields are available; current/expected CTC, notice period, resume bytes and private document storage keys are not part of this normalized candidate registry projection and are not advertised. Consent status/date are compatibility snapshots, not proof of the separate consent evidence workflow.

The response includes at most 50 recent profile events with event ID, \`created\`/\`updated\` action, changed field names and timestamp only. Actor IDs, actor names, free-form activity details, pipeline notes and document metadata are excluded. A missing candidate in a complete projection returns 404. Only an explicit empty \`projection_ready=false\` marker permits the complete same-tenant compatibility snapshot fallback; RPC errors, malformed envelopes or inconsistent non-empty projections return 503 without fallback.

The source-only migration is \`20261128230000_recruitos_candidate_registry_detail_read.sql\`. Run \`supabase/verification/candidate_registry_detail_read_preflight.sql\` before replay, and use the metadata-only postflight plus disposable-staging-only rollback scripts afterward. The migration has not been applied to any shared or production database. PostgreSQL replay/rollback, query-plan/concurrency checks and signed-in two-tenant Worker E2E remain release gates.


### Interview detail projection

The versioned GET /api/v1/interviews/{id} endpoint uses the tenant-scoped recruitos_get_interview_registry_record(uuid,text,boolean) RPC when the complete interview projection and event history reconcile. It returns one bounded interview record, including schedule, round, interviewer, meeting link, outcome, feedback and up to 50 recent metadata-only history events.

Candidate name is a PII field: it is omitted from both interview list and detail responses unless the verified credential has candidates:read and candidates:pii:read and the current workspace role and plan permit the Candidates module. The Worker passes the complete authorization decision to the RPC; the database omits the candidate-name key when the scope is absent. Candidate ID and candidate code remain available. History exposes only event ID, action, changed field names and timestamp; actor IDs/names, from/to snapshots and free-form reasons are excluded.

The RPC locks the agency and workspace snapshot, reconciles the complete interview ID set, compares every persisted scalar field and reconciles all append-only interview_events with workspace history before returning the detail record. An incomplete projection returns only an empty projection_ready=false marker; only that marker permits a complete same-tenant compatibility fallback. RPC errors and malformed responses fail closed with HTTP 503.

The source-only migration is supabase/migrations/20261129010000_recruitos_interview_registry_detail_read.sql. Its preflight, metadata-only postflight and disposable-staging-only rollback scripts are under supabase/verification/. The migration has not been applied to any shared or production database. PostgreSQL replay/rollback, query-plan/concurrency checks and signed-in two-tenant Worker E2E remain release gates.


## Transactional interview webhook events

The interview lifecycle event registry now has a specialized transactional outbox hook. Inserts into append-only public.interview_events are mapped to interview.scheduled, interview.updated or interview.completed and enqueued through the existing tenant-scoped webhook event/delivery tables. The payload contains interview ID/reference, candidate/requirement/client IDs, changed field names, status, outcome, round and date only; candidate name/contact data, feedback, meeting links, actor names and event snapshots are excluded.

The compatibility workspace trigger now checks for a newly persisted interview event whose event-specific outbox idempotency key exists. It suppresses its generic interview event when the precise event was already emitted. If the workspace update occurs before the specialized interview event insert (the candidate-pipeline atomic path), the precise event trigger replaces the uncommitted generic row and its zero-attempt deliveries in the same transaction. This avoids duplicate deliveries while retaining a generic fallback for legacy workspace writes without a persisted interview event.

The source-only migration is supabase/migrations/20261129020000_recruitos_interview_webhook_outbox.sql. Run the read-only preflight/postflight scripts in supabase/verification/ and use the rollback only in disposable staging. It has not been applied to a shared or production database.


## Submission detail and transactional pipeline webhooks

The versioned GET /api/v1/submissions/{id} endpoint uses the tenant-scoped recruitos_get_submission_registry_record(uuid,text,boolean) RPC. It reconciles the complete workspace submission ID set, all persisted submission scalar fields and every append-only pipeline_events entry before returning one submission. The response includes up to 50 metadata-only pipeline history entries: event ID, from/to stage, action and timestamp. Notes, actor IDs/names and event snapshots are excluded.

Candidate name is returned only when the verified API credential has submissions:read and candidates:read plus candidates:pii:read, and the current Candidates role and plan permit the module. The Worker passes the authorization decision to the RPC; when false, the database does not return the candidateName key. Candidate ID remains available without PII scope.

The source-only detail migration is supabase/migrations/20261129030000_recruitos_submission_registry_detail_read.sql. The pipeline webhook migration is supabase/migrations/20261129040000_recruitos_submission_webhook_outbox.sql. The detail RPC fails closed on incomplete/mismatched projections; only its explicit empty projection_ready=false marker permits the complete same-tenant compatibility fallback. The preflight, metadata-only postflight and disposable-staging-only rollback scripts are under supabase/verification/.

The pipeline_events AFTER INSERT trigger emits submission.created for submitted actions and submission.stage_changed for stage_changed actions in the same transaction as the append-only event. Payloads contain stable submission/candidate/requirement/client IDs, stage and allowlisted changed-field names only; notes and actor information are excluded. The workspace compatibility trigger suppresses generic events when a precise pipeline event has already been enqueued. If the workspace write occurs first, the precise trigger replaces the uncommitted generic event and its zero-attempt deliveries in the same transaction. Legacy workspace-only changes without a persisted pipeline event retain the generic fallback. Both transaction orderings, deduplication, rollback and tenant isolation must be verified in disposable PostgreSQL before enabling delivery.


### Agreement detail and transactional lifecycle webhooks

- GET /api/v1/agreements/{id} now uses the recruitos_get_agreement_registry_record RPC. The RPC locks the tenant and workspace rows, reconciles the complete tenant Agreement ID set, exact source_snapshot, normalized commercial columns, immutable agreement_versions rows and append-only agreement_events snapshots before returning one exact record.
- The detail projection includes the agreement's commercial terms, current version, up to 50 safe version summaries and up to 50 metadata-only approval-history entries. It excludes client address/GSTIN, private document asset IDs, source snapshots, actor IDs/names and event snapshots. No document bytes or signed-file URLs are returned.
- The only compatibility fallback signal is an empty projection_ready=false marker. Database failures, malformed pages and mismatched IDs return HTTP 503; a reconciled missing ID returns HTTP 404.
- Source migration 20261129080000_recruitos_agreement_webhook_outbox.sql emits agreement.created, agreement.updated and agreement.status_changed from the normalized public.agreements transaction. The workspace compatibility emitter uses the same event classification and suppresses a generic event when the precise row event already exists; the row trigger replaces an unattempted generic event when the workspace write happened first.
- Agreement webhook payloads contain stable agreement/client IDs, agreement code, allowlisted commercial terms, status/version and changed-field names. They never include client address/GSTIN, private document asset IDs, actor IDs/names, notes or source snapshots.
- Both migrations are source-only and unapplied. Disposable PostgreSQL replay/rollback, exact version/event reconciliation, both outbox write orderings, duplicate-delivery checks, query plans and signed-in two-tenant Worker tests remain release gates.


## Finance detail reads — 2026-11-29

- `GET /api/v1/invoices/{id}` and `GET /api/v1/collections/{id}` call the fixed-tenant `recruitos_get_finance_workspace_record(uuid,text,text)` RPC. The Worker passes only the resource kind and exact record ID; tenant identity comes from the authenticated credential's server-bound tenant-store closure.
- The RPC locks the agency and workspace row, validates the complete resource ID set and unique invoice numbers, then returns one allowlisted scalar projection. It does not return the workspace payload or nested invoice line items/adjustments.
- Invoice detail includes invoice number, client/agreement IDs, issue/due dates, currency, subtotal/tax/TDS/total/balance, status and line-item/adjustment counts. It excludes client names, GSTIN, billing addresses, candidate names/IDs, line-item descriptions, document references and internal notes.
- Collection detail includes invoice/client IDs, payment reference, received amount, currency, payment method, status, received timestamp and follow-up owner ID/date. It excludes owner names, follow-up notes, client/contact details and receipt document keys.
- A reconciled missing ID returns 404. Database errors, malformed projections, mismatched IDs and an explicit incomplete marker return 503; these detail routes never fall back to reading the full workspace snapshot.
- This is a bounded database-side read over the current workspace JSONB compatibility source, not normalized `invoices`, `invoice_items`, `invoice_adjustments` or `collection_followups` persistence. The normalized `payments` / `payment_allocations` ledger does not yet replace the invoice and collection registers.
- Source migration: `20261129090000_recruitos_finance_registry_detail_read.sql`. Run the read-only preflight/postflight and disposable-staging-only rollback scripts in `supabase/verification/`. No shared or production migration is applied.


### Recruiter and vendor lifecycle events

The source-only migration `20261129140000_recruitos_partner_lifecycle_webhooks.sql` replaces the previous generic partner update emission with precise `recruiter.created`, `recruiter.updated`, `recruiter.status_changed`, `recruiter.archived`, `vendor.created`, `vendor.updated`, `vendor.status_changed` and `vendor.archived` events. These are enqueued by the existing `workspace_stores` transaction trigger, so profile changes and outbox records commit or roll back together. A deterministic tenant/resource/event idempotency key prevents duplicate outbox rows for repeated processing of the same public projection.

Payloads use an explicit allowlist only. Recruiter events contain recruiter ID/code, status, specialties, target, changed-field names and event time. Vendor events contain vendor ID/code, company name, status, specialty, commission percentage, changed-field names and event time. Removed records emit an archive event without deleting historical workspace data. Names, email, phone, GSTIN, addresses, contact details, free-text notes and actor identity are excluded. Existing `recruiters:read` and `vendors:read` API scopes continue to govern the corresponding list/detail reads.

Recruiter/vendor list and detail APIs remain bounded tenant-scoped workspace compatibility reads; this increment does not claim normalized recruiter/vendor master tables or assignment foreign keys. The migration has not been applied to any database. Run its prerequisite checks and verify event classification, idempotency, subscription matching, rollback and two-tenant isolation in disposable PostgreSQL before enabling delivery.


## Recruiter/Vendor relational registry update (2026-11-29)

Recruiter and Vendor Public API list/detail reads now use the tenant-scoped relational RPCs `recruitos_list_partner_registry` and `recruitos_get_partner_registry_record`. The new source migration creates `public.recruiters` and `public.vendors`, synchronizes their non-contact fields transactionally from the workspace compatibility write source, and validates the source watermark before serving rows. Tenant-composite foreign keys connect Candidate, Submission, Placement, Requirement and Recruiter Incentive attribution. Removed partners remain archived for historical attribution, and new assignments to archived partners are rejected. The Public API projection continues to omit contact details, GSTIN, billing addresses and private notes. The migration is not applied; disposable PostgreSQL replay/rollback and two-tenant E2E remain release gates. See `docs/RecruitOS-Normalized-Partner-Ownership.md`.
