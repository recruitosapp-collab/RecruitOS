# RecruitOS Database Schema Blueprint

Status: proposed implementation target derived from PRD v1.0 and the approved owner-managed team hierarchy update.

## Data rules

- Every business table is scoped by `tenant_id`; a user can never read or write another agency's rows.
- Primary keys use UUIDs. Human-readable client, candidate, vendor, placement and invoice references are unique within an agency.
- Store money as integer minor units plus an ISO currency code. Store timestamps in UTC and render them in the agency time zone.
- Keep signed documents and resumes in private object storage; database rows keep metadata, storage keys, checksums, access policy and retention state.
- Business changes record `created_at`, `updated_at`, `created_by` and `updated_by`. Important changes also create append-only audit events.
- Use foreign keys and tenant-aware unique constraints. Soft deletion is reserved for records that need retention; never cascade-delete financial or signed agreement history.

## Identity, tenancy and permissions

| Table | Core fields and relationships |
| --- | --- |
| `agencies` | `id`, `name`, `legal_name`, GSTIN, billing address, currency, time zone, fiscal year, settings, status. Local prototype persists shared settings server-side; owner writes them while API reads are field-filtered by role. |
| `users` | `id`, `tenant_id`, name, email, password hash / identity provider subject, status, `role_id`, `reports_to_user_id`, last login |
| `roles` | `id`, `tenant_id`, name, description, built-in flag, active flag; owner can create, rename and retire custom roles |
| `role_permissions` | `role_id`, module key, action (`read`, `create`, `update`, `delete`, `approve`, `export`, `manage`), scope (`agency`, `team`, `owned`) |
| `sessions` | hashed session token, user, expiry, revocation time, device metadata |
| `audit_events` | tenant, actor, action, entity type/id, changed fields, timestamp, request metadata; append only |

Hierarchy is `users.reports_to_user_id`, constrained to the same tenant and protected against cycles. The owner is an agency-owner capability, not merely a role name; only an owner can manage role definitions and owner succession. Built-in roles are editable by the owner, but the last owner cannot be removed or demoted.

## Commercial CRM

| Table | Core fields and relationships |
| --- | --- |
| `clients` | agency, generated client code, company/legal name, industry, size, source, pipeline status, owner, GSTIN, billing address, notes |
| `client_contacts` | client, name, title, email, phone, decision-maker flag, preferred channel |
| `client_activities` | client, actor, activity type, timestamp, summary, next follow-up |
| `agreements` | client, type (MSA/NDA/SOW), status, effective/expiry dates, currency, payment terms, fee model/rate, replacement guarantee, current version |
| `agreement_versions` | agreement, version number, document asset, terms snapshot, submitted/approved/signed metadata |

## Recruitment operations

| Table | Core fields and relationships |
| --- | --- |
| `requirements` | client, agreement, generated code, title, JD, skills, experience bounds, location, salary bounds, openings, priority, TAT, assigned account manager/recruiter, status |
| `candidates` | generated code, name, contacts, current/preferred location, experience, current/expected CTC, notice period, consent state/date, assigned recruiter, status |
| `candidate_skills` | candidate, normalized skill, proficiency/years |
| `candidate_employments` / `candidate_education` | candidate, employer/school, dates, role/degree, details |
| `candidate_documents` | candidate, private document asset, type, uploaded by, consent/retention metadata |
| `submissions` | candidate, requirement, client, recruiter/vendor source, submitted time, status, ownership/duplicate decision |
| `pipeline_events` | submission, from/to stage, actor, timestamp, notes |
| `interviews` | submission, round, datetime, time zone, interviewer, meeting link, status, feedback and reschedule history |
| `offers` | submission/placement, offered CTC, currency, decision, dates, status, checklist |
| `placements` | candidate, requirement, client, recruiter attribution, offered CTC, joining date, fee snapshot, status |
| `replacement_guarantees` | placement, start/end dates, terms snapshot, claim/status, replacement placement |

## Finance and partner network

| Table | Core fields and relationships |
| --- | --- |
| `invoices` | generated editable number, client, agreement, issue/due dates, currency, subtotal/tax/TDS/total/balance, status, approval/sent metadata |
| `invoice_items` | invoice, candidate/placement/requirement, description, quantity, unit amount, tax rate, agreed-term snapshot, manual adjustment reason |
| `invoice_adjustments` | invoice, credit/debit type and number, reason, gross amount/tax treatment, date, status/approval events, linked document, issued timestamp and actor; issued amounts recalculate invoice due/credit balances |
| `payments` | client, reference, date, amount, currency, method, receipt document |
| `payment_allocations` | payment, invoice, amount; supports partial and split allocation |
| `collection_followups` | invoice/client, owner, due date, note, outcome, next follow-up |
| `recruiters` | linked user, specialties, targets, incentive rules and status |
| `recruiter_incentives` | recruiter, joined placement, amount, due date, draft/approval/payment status, actor/time history |
| `vendors` | generated code, company/contact, specialty, status, commercial terms |
| `vendor_agreements` | vendor, document/version, commission split, term and payout conditions |
| `vendor_submissions` / `vendor_payouts` | vendor-candidate-requirement attribution, placement, commission, linked vendor invoice asset ID/reference, amount, due date and approval/payment state; prototype enforces the linked bill balance |

## Shared services and reporting

`document_assets` stores private file metadata; `notifications` stores event, recipient, channel, scheduled/delivered state; `import_jobs` and `export_jobs` track large transfers; `ai_jobs` stores task, input asset references, model/provider, review state and output provenance. AI results remain drafts until a user accepts them. Reports query indexed operational data and never treat demo seed figures as real totals.

## Critical constraints and indexes

- Unique `(tenant_id, client_code)`, `(tenant_id, candidate_code)`, `(tenant_id, vendor_code)`, `(tenant_id, invoice_number)`.
- Unique email within an agency; a person's multiple agency memberships belong in a separate membership table if cross-agency users are supported.
- Index all tenant-scoped lists by status/date/owner and all foreign keys; candidate search gets a dedicated searchable index and duplicate review workflow.
- Invoice totals, allocated payment balance, and agreement term snapshots are validated transactionally.
- Consent, retention, access logs, encrypted transport, private-file authorization, backup/restore and export are release gates, not optional polish.

## Current implementation gap

The current RecruitOS prototype stores records in local JSON files behind a local Node API. It is a development persistence layer, not a production relational database. This blueprint is the migration target; do not claim tenant isolation, encrypted-at-rest storage or automated backup until implemented and verified.


## SaaS billing, entitlements and AI credits (proposed target)

These structures are a design target only; the current local JSON prototype does not implement subscriptions or plan enforcement.

| Table | Core fields and relationships |
| --- | --- |
| `plans` | plan code/name, description, public/active flags, monthly and annual price, currency, trial duration, seats, active-job limit, storage limit, included monthly AI credits, feature-entitlement JSON/version, created/updated timestamps |
| `plan_versions` | plan, version, effective date, immutable snapshot of price/limits/features, grandfathering policy |
| `subscriptions` | tenant, plan/version, status (trialing/active/past_due/grace_period/cancelled/expired/suspended), billing interval, start/end/renewal/paid-through dates, gateway/customer/subscription references, cancellation metadata |
| `subscription_events` | subscription, event type, actor/source, timestamp, safe metadata, immutable lifecycle history |
| `tenant_entitlement_overrides` | tenant, override key/value, reason, effective dates, actor, audit reference; supports seats/jobs/storage/credits/features/custom price/trial extension |
| `usage_meters` | tenant, meter key, period start/end, used amount, limit snapshot, last updated; supports seats, active jobs, storage and AI usage |
| `ai_credit_ledger` | tenant, user, job/idempotency key, event type (grant/purchase/deduction/refund/adjustment/expiry), credits (+/-), balance snapshot, source plan/top-up, reason, timestamp; append-only |
| `ai_credit_reservations` | tenant, generation ID, UTC month, task, actor, included/unmetered bucket, one credit, reserved/committed/released/expired status, processing and credit expiry, linked ledger entry, timestamps; unique `(tenant_id, generation_id)`, RLS + FORCE RLS, service-role RPC only |
| `ai_credit_purchases` | tenant, package, credits, amount, currency, gateway payment reference, status, purchased/remaining credits, expiry policy, invoice reference |
| `billing_invoices` / `billing_payments` | subscription invoice/receipt, gateway refs, amount/tax/status/due/paid dates, payment attempts and refund linkage |
| `plan_change_events` | tenant, from/to plan, requested/effective date, proration snapshot, confirmation, actor and audit trail |

### Billing constraints
- Entitlements are resolved from the active plan/version plus explicit tenant overrides; do not hard-code plan limits throughout modules.
- Plan versions preserve the commercial terms applied to existing subscriptions.
- Credit deductions and refunds are transactional and idempotent. A failed AI job refunds its charge; retries cannot double-charge.
- Monthly included credits and purchased top-ups use separate balances/ledger sources. Top-up expiry policy must be displayed and implemented consistently.
- Limit overages never delete data. Existing data remains viewable/exportable where authorized; only new restricted operations are blocked.
- Subscription, invoice, payment, credit, override and plan-change events are auditable.
- Gateway webhooks require signature verification, idempotency and safe retry handling.
- Plan deletion should be soft/deactivation only when subscriptions or historical invoices reference it.


## Worker session and membership enforcement

The platform foundation includes `workspace_memberships(tenant_id, user_id, role_key, status)` with server-only service-role access. Owner bootstrap creates the active owner membership; user-store replacement synchronizes active/suspended membership rows.

The Worker session repository treats that table as an authorization source: session creation requires an active row matching both the configured tenant and user, and every durable-session lookup rechecks the same pair. Missing or suspended membership denies the request and revokes the stale session. A membership in another tenant must never satisfy the check.

These code-level checks do not replace disposable PostgreSQL concurrency tests. Atomic membership disable/session revocation and session creation still require staged transaction design and two-tenant race tests before route flags can be enabled.



## First-owner bootstrap audit and session transaction — proposed migration 20261128150000

The Worker setup path uses the proposed RPC:

- Function: public.recruitos_bootstrap_workspace_owner_with_audit(uuid, jsonb, jsonb, jsonb).
- Inputs: tenant UUID, owner user JSON object, owner-bound audit event JSON object and a nullable prepared-session JSON object.
- Worker session object: only token_hash (lowercase SHA-256 digest) and expires_at; the raw bearer token never enters the RPC or database payload.
- Worker preparation: sessions.prepare() generates the raw token and digest without a database write. The RPC inserts the durable recruitos_sessions row in the same transaction as the owner user store, active workspace_memberships row and appended audit-events store.
- Rollback: invalid session metadata, duplicate token digest, owner validation failure or audit insertion failure rolls back the owner, membership, session and audit writes together.
- Node standby compatibility: server/cloudStore.js explicitly passes p_session: null; Node retains its existing session-store contract while sharing the owner/membership/audit transaction.
- Audit contract: actorId and entityId equal the new owner UUID; actorName equals the owner name; action is initialized; entityType is WorkspaceOwner; changedFields is exactly account and owner_role; timestamp must parse as timestamptz.
- Security: SECURITY DEFINER, pinned search_path pg_catalog, pg_temp, explicit public schema qualification, execution revoked from public/anon/authenticated and granted only to service_role.

The migration file is present in the integration branch but has not been applied. It must be compiled/replayed in disposable PostgreSQL, with invalid-session and invalid-audit rollback, concurrent-first-owner and cross-tenant tests before any production deployment.


### Owner-bootstrap email validation correction — 2026-11-28

The initial source-only owner-bootstrap migration used a doubled backslash before the domain dot in its PostgreSQL regular expression. That pattern would require a literal backslash in ordinary email addresses. The migration now uses the POSIX bracket expression `[.]`, which matches a literal dot without string-escape ambiguity. `worker-api/ownerBootstrapAtomicity.test.js` now asserts the corrected SQL pattern and uniqueness of the email-validation predicate. A local Node equivalent-pattern check passed 6/6 positive/negative cases. This is not PostgreSQL compilation or migration execution; the migration remains unapplied pending disposable PostgreSQL validation.


## Atomic Worker team user/role and audit persistence — proposed migration 20261128120000

The clean main-based Worker integration selectively ports the compatible user/role/audit transaction from the #177/#179 dependency chain, without importing their stacked branch history or unrelated tenant-store code.

- `public.recruitos_replace_workspace_users_with_audit(uuid, uuid, jsonb, jsonb, jsonb)` composes the existing `recruitos_replace_workspace_users` membership reconciliation with the matching audit append in one transaction.
- The wrapper deletes durable sessions for tenant users whose membership is no longer active after user deactivation/removal; this is explicit in the same transaction rather than relying on an optional trigger migration.
- `public.recruitos_replace_workspace_roles_with_audit(uuid, uuid, jsonb, jsonb, jsonb)` locks the tenant, checks the active owner snapshot, compares expected roles, validates role/module/boolean payloads and appends audit atomically.
- `public.recruitos_append_workspace_audit_events` validates the single event and takes `FOR SHARE` on the actor's active `workspace_memberships` row so membership revocation cannot race through the audit commit.
- Existing `recruitos_replace_workspace_users` is altered to pin `search_path` to `pg_catalog, pg_temp`; wrapper functions are SECURITY DEFINER, explicitly schema-qualified, revoked from public/anon/authenticated and granted only to `service_role`. The internal audit helper is not executable by service_role directly.
- Worker team routes no longer split user/role writes from audit persistence. User and role snapshots are passed as expected/current state for optimistic conflict handling. User session deletion is performed by the transaction.

This migration is source-only and has not been applied. Compile/replay it in disposable PostgreSQL, then test audit-failure rollback, membership-revocation locking, concurrent user/role updates, session deletion and cross-tenant isolation before staging acceptance. No production DB write was made.


## Atomic Worker settings and workspace audit transactions — proposed migrations 20261128130000 / 20261128140000

The clean main-based Worker integration selectively ports the compatible settings and generic workspace transaction contracts from #183 and #186. These are separate from the atomic team migration and first-owner bootstrap migration.

### Settings transaction

- Function: `public.recruitos_replace_workspace_settings_with_audit(uuid, uuid, jsonb, jsonb, jsonb)`.
- Locks the tenant agency row and active owner membership; verifies the active owner in the tenant user store.
- Compare-and-swaps the expected settings snapshot, preserves all non-editable/server-owned keys, validates the ordered allowlist and requires exactly one audit event whose changed fields match the settings delta.
- Upserts the settings snapshot and audit-events store in the same PostgreSQL transaction.
- Worker route returns 409 for a stale snapshot, 503 if the atomic adapter is unavailable or fails, and performs no write for a no-op. Missing user store fails closed rather than returning null to the legacy proxy.

### Workspace transaction

- Function: `public.recruitos_replace_workspace_with_audit(uuid, uuid, text, jsonb, jsonb, jsonb)`.
- Locks the tenant, active membership, actor user, role snapshot, workspace snapshot and audit store.
- Verifies actor role identity, `canEdit`, module permissions, owner-only workspace metadata, audit actor/time/field constraints and unique event IDs.
- Compare-and-swaps the expected workspace and appends all matching audit events in the same transaction. A no-op is accepted only with an empty audit batch.
- Worker route returns 409 for a stale snapshot and 503 when atomic persistence is missing or fails; no separate workspace or audit write is permitted. Metadata changes receive an owner-only Workspace audit event even when entity changes occur in the same request.

Both migrations use SECURITY DEFINER with pinned `search_path = pg_catalog, pg_temp`, explicit schema qualification, execution revoked from public/anon/authenticated and granted only to service_role. The source files are present in PR #188 but have not been applied. The migration order is team `20261128120000`, settings `20261128130000`, workspace `20261128140000`, owner/session bootstrap `20261128150000`. Compile/replay all four in disposable PostgreSQL and test rollback, optimistic conflicts, concurrent updates, membership revocation and two-tenant isolation before enabling any route flag.


## Public API credentials and webhook persistence — proposed migrations 20261128160000 / 20261128161000 / 20261128162000

### API credential tables

- `public.recruitos_public_api_keys`: tenant-scoped credential metadata, SHA-256 secret hash, non-secret prefix, credential type, environment, role, scopes, creator, rate limit, expiry, last-use and revocation timestamps. Raw bearer tokens are never stored.
- `public.recruitos_public_api_rate_limits`: atomic per-tenant/per-key minute buckets and request counters.
- `public.recruitos_integration_audit_events`: owner actions for API key and webhook lifecycle; metadata only, never raw secrets or secret hashes.

### Webhook tables

- `public.recruitos_webhook_subscriptions`: tenant/environment-scoped endpoint, event allowlist, active/revoked state, encrypted signing-secret ciphertext, IV, key version and SHA-256 fingerprint.
- `public.recruitos_webhook_events`: idempotent tenant-scoped outbox with minimized event payload and resource identity.
- `public.recruitos_webhook_deliveries`: per-subscription delivery queue, stable event/delivery IDs, attempt count, next-attempt time, claim token/lease and terminal status.
- `public.recruitos_webhook_delivery_attempts`: append-only delivery metadata (HTTP status, duration, safe error code); no response bodies or signing secrets.

### Service-role RPC surface

Credential lifecycle/authentication:
`recruitos_assert_integration_owner`, `recruitos_create_public_api_key`, `recruitos_list_public_api_keys`, `recruitos_rotate_public_api_key`, `recruitos_revoke_public_api_key`, `recruitos_authenticate_public_api_credential`, `recruitos_consume_public_api_rate_limit`.

Webhook lifecycle/delivery:
`recruitos_create_webhook_subscription`, `recruitos_list_webhook_subscriptions`, `recruitos_rotate_webhook_secret`, `recruitos_revoke_webhook_subscription`, `recruitos_enqueue_webhook_event`, `recruitos_claim_due_webhook_deliveries`, `recruitos_complete_webhook_delivery`, `recruitos_list_webhook_deliveries`.

Functions use SECURITY DEFINER with pinned `search_path = pg_catalog, pg_temp`, explicit schema qualification, and execution revoked from public/anon/authenticated then granted only to `service_role`. Owner RPCs require an active `workspace_memberships` owner row and active owner user snapshot. Authentication rejects revoked/expired credentials, inactive creator membership and environment mismatch. The Worker enforces role/module and plan entitlements after credential authentication.

### Migration order and release status

1. `20261128160000_recruitos_public_api_credentials.sql`
2. `20261128161000_recruitos_webhook_delivery.sql`
3. `20261128162000_recruitos_webhook_workspace_outbox_trigger.sql`

These migrations are source-only and unapplied. Replay and rollback in disposable PostgreSQL, then verify RLS/grants, membership locking, key rotation atomicity, rate-limit concurrency, outbox rollback, delivery leases and two-tenant isolation before any environment flag is enabled. The current generic outbox trigger observes workspace snapshot writes only; specialized normalized lifecycle transactions require their own direct outbox hooks.


### Draft reservation migration note (2026-11-29)
- Draft migrations `20261127110000` and `20261127133000` add the durable `ai_credit_reservations` lifecycle and bounded ledger event semantics. They are not applied to Production.
- `recruitos_ai_credit_reserve` and `recruitos_ai_credit_settle_reservation` share the tenant advisory-lock namespace, pin tenant identity in the server adapter, reserve before local Ollama generation, and commit/release idempotently by generation ID.
- The ledger semantics check is installed `NOT VALID`: new writes are constrained while existing history is left untouched pending separate read-only reconciliation. Do not validate or rewrite legacy rows as part of this migration rollout.
- Purchased/admin FIFO allocations, immutable plan-version snapshots, Gemini consent and Cashfree top-ups remain separate dependent increments; this Node reservation change does not claim those lifecycles are complete.


### Worker AI/Billing lifecycle schema (draft migrations, 2026-11-29)

The following source migrations are staged but have not been applied to any database:

1. `20261127110000` — tenant-scoped AI reservations and reserve/settle RPCs.
2. `20261127133000` — bounded ledger event semantics; the constraint is `NOT VALID` to preserve existing history until separately reconciled.
3. `20261127200000` — immutable plan versions, subscriptions, entitlement snapshots, versioned AI reservation links and metadata-only AI authorization tables.
4. `20261127210000` — tenant-locked subscription lifecycle and Cashfree sandbox order/webhook intent persistence.
5. `20261128010000` — owner-only tenant-locked billing/AI-credit read projection.
6. `20261128030000` — FIFO included/purchased/admin reservation allocations, explicit lot expiry and owner grant/revoke RPCs.
7. `20261128040000` — versioned AI top-up packages, tenant order intents, purchase events and verified-payment grant RPCs; no package or price rows are seeded.
8. `20261128050000` — idempotent tenant/candidate AI consent grant/withdraw and authorization audit lifecycle.

Additional tenant-scoped tables include `cashfree_order_intents`, `cashfree_webhook_events`, `ai_credit_reservation_entitlement_links`, `ai_credit_reservation_audit_events`, `ai_credit_reservation_allocations`, `ai_credit_topup_package_versions`, `cashfree_ai_credit_topup_order_intents`, `ai_credit_purchases`, `ai_credit_purchase_events`, and `ai_processing_consent_events`. These histories use RLS + FORCE RLS, direct browser grants are revoked, and mutation is restricted to reviewed service-role RPCs.

The FIFO reservation policy consumes included credits first, then unexpired purchased grants, then unexpired admin grants. Purchased/admin lots require explicit expiry and stable FIFO ordering; unlinked historical usage fails closed. Consent audit rows store bounded references/hashes and authorization metadata, never prompts or document content. Cashfree top-ups grant credits only after a verified sandbox payment; missing sandbox configuration or secrets must disable provider operations.

This is a database/RPC source foundation only. Worker Gemini, consent, subscription, billing-read, credit-adjustment and Cashfree top-up routes/UI still require selective current-Worker integration and authenticated staging. Do not seed commercial packages/prices, apply these migrations to Production, or treat source-contract tests as PostgreSQL validation.

- Follow-up migration `20261128060000_recruitos_subscription_owner_role_guard.sql` replaces the shared subscription/billing owner assertion with an active `workspace_memberships.role_key = 'owner'` check and a `FOR SHARE` membership lock, while retaining the same-tenant active owner snapshot. It is source-only and must be replayed after `20261128050000` in disposable PostgreSQL before any billing/consent route is enabled.
- The same owner-role hardening migration also replaces `recruitos_set_ai_processing_consent`; tenant-wide and candidate-scoped consent grant/withdraw operations now invoke the shared owner assertion under the tenant AI-credit lock. Consent reads remain available to active members.
