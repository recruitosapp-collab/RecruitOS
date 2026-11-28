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

## Relational lifecycle migration increments (draft, not applied)

The following tenant-scoped tables and service-role-only atomic RPCs now have source migrations in the repository. They are a more concrete implementation layer for the logical entities above; they do not mean the migrations have been applied or production persistence is live.

| Migration | Tables | Atomic boundary |
| --- | --- | --- |
| `20261126140000_recruitos_candidate_pipeline_atomic.sql` | `submissions`, `pipeline_events` | `recruitos_record_candidate_pipeline` writes the workspace snapshot, candidate submission projection, pipeline events and audit events together with optimistic workspace conflict detection |
| `20261126150000_recruitos_interview_lifecycle_atomic.sql` | `interviews`, `interview_events` | `recruitos_record_recruitment_workflow` composes candidate pipeline and interview projections, with database-level schedule conflict checks |
| `20261126160000_recruitos_placement_lifecycle_atomic.sql` | `placements`, `placement_offer_documents`, `placement_offer_document_events`, `replacement_guarantees`, `replacement_guarantee_events` | `recruitos_record_placement_workflow` composes candidate/interview state, placement identity, required offer documents, guarantee terms/history and audit events |
| `20261126170000_recruitos_recruiter_incentive_ledger.sql` | `recruiter_incentives`, `recruiter_incentive_events` | A second `recruitos_record_placement_workflow` overload composes incentive approvals/payment history with the placement transaction |

The placement and incentive migrations pin all seven trigger helpers and both placement workflow RPC overloads to `search_path = pg_catalog, pg_temp`; relations and `auth.role()` are schema-qualified. Trigger helper EXECUTE is revoked from application roles, while the workflow RPC overloads are service-role-only. A read-only catalog postflight exists at `supabase/verification/placement_incentive_security_postflight.sql`.

Candidate/client/requirement/recruiter/vendor references in these early relational migrations remain workspace record IDs stored as text because their normalized parent tables are not yet integrated. Foreign keys to those parent entities and bounded legacy backfill remain pending. The source-level migrations, tests and postflight are committed, but no migration has been applied or database runtime test executed. Apply and verify only in a disposable non-production PostgreSQL/Supabase environment after confirming migration history.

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
| `ai_credit_ledger` | tenant, user, job/idempotency key, event type (grant/purchase/deduction/refund/adjustment/expiry), credits (+/-), balance snapshot, source plan/top-up, reason, timestamp; append-only. Worker export uses the service-role-only `recruitos_export_ai_credit_ledger` snapshot RPC under the tenant advisory lock; import uses `recruitos_import_ai_credit_ledger` under the same lock. UPDATE/DELETE are rejected by a fixed-path trigger, and service-role grants are limited to SELECT/INSERT. |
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


### Worker-native AI and plan-versioned billing additions

The Worker AI integration adds the following durable target structures in migration 20261127200000_recruitos_worker_ai_entitlement_consent.sql:

| Table | Purpose |
| --- | --- |
| plans / plan_versions | Immutable commercial and entitlement versions; no draft prices are seeded or published by the migration |
| subscriptions | Tenant subscription status pinned to one plan version and monotonically increasing revision |
| subscription_events | Append-only lifecycle audit with tenant-scoped idempotency |
| tenant_entitlement_overrides | Effective-dated, reasoned, actor-attributed overrides |
| usage_meters | Tenant/meter/period counters with immutable limit snapshots |
| ai_credit_entitlement_snapshots | Immutable tenant/actor/month snapshot of plan version, included credits and enforcement state; `prior_usage_credits` remains zero because current usage is calculated from the append-only ledger, with no legacy JSON import |
| ai_credit_reservation_entitlement_links | Immutable binding from a durable generation reservation to the exact entitlement snapshot |
| ai_credit_reservation_audit_events | Append-only reserved/committed/released/expired/refunded lifecycle audit |
| tenant_ai_processing_consents | Tenant-level approval for external AI processing, including non-candidate drafts |
| ai_processing_consents | Per-subject consent state for external AI processing of opaque candidate references |
| ai_processing_audit_events | Metadata-only consent decisions; prompt and document content are excluded |
| cashfree_order_intents | Tenant-scoped immutable plan-version/INR amount checkout intent, idempotency key, provider order/payment reference and lifecycle status |
| cashfree_webhook_events | Append-only verified Cashfree webhook event key, payment reference, payload SHA-256, outcome and tenant/order linkage; raw payload is not retained |

Worker-only RPCs:
- `recruitos_get_ai_credit_snapshot`
- `recruitos_authorize_ai_processing`
- `recruitos_ai_credit_reserve_versioned`
- `recruitos_ai_credit_settle_versioned`
- `recruitos_ai_credit_refund`
- `recruitos_subscription_read`, `recruitos_subscription_start_trial`, `recruitos_subscription_cancel`, `recruitos_subscription_switch_free`, `recruitos_subscription_reconcile_expiry`, `recruitos_billing_read`
- `recruitos_cashfree_create_order_intent`, `recruitos_cashfree_attach_provider_order`, `recruitos_cashfree_resolve_webhook_order`, `recruitos_cashfree_apply_payment_event`

The draft Worker billing migration `20261127210000_recruitos_worker_subscription_cashfree_lifecycle.sql` adds the Cashfree tables and tenant-locked lifecycle RPCs. The follow-on read projection migration `20261128010000_recruitos_worker_billing_read_projection.sql` adds the owner-only `recruitos_billing_read` RPC: it uses the same tenant advisory key in shared-lock mode, validates the active workspace owner, reads immutable plan-versioned entitlements and the append-only AI ledger, returns bounded recent entries and month-scoped included usage summaries, leaves purchased/admin/unmetered spendable balances null until FIFO/expiry reconciliation is implemented, gates entitlements on started/unexpired trial or paid/grace periods, and is SELECT-only with execute granted only to `service_role`. Subscription, order-intent and webhook mutations use the same `ai-credit-ledger:<tenant>` advisory transaction lock. New Cashfree tables use RLS + FORCE RLS with direct grants revoked from browser roles and `service_role`; access is through pinned-search-path, service-role-only RPCs. Subscription and webhook event histories reject UPDATE/DELETE. Active-period and grace-period constraints are `NOT VALID` so historical rows are not silently rewritten; a postflight must reconcile and validate them before release.

PR #160 also replaces the AI snapshot RPC to remove the legacy JSON usage fallback and keep `prior_usage_credits=0`, avoiding double-counting because the base reservation RPC computes current included usage from the append-only ledger. These migrations are draft and unapplied to shared Supabase. Coordinated child PR #164 registers the PR #160 Worker handlers in `worker.js` and `routeConfig.js`: subscription lifecycle has a separate flag without payment-credential gating, Cashfree webhook dispatch requires `CASHFREE_ENV=sandbox` and the existing client ID/client secret Worker bindings, and owner-only AI refund has its own flag. Signed Cashfree webhooks resolve tenant identity only from the verified durable order intent and are rejected on Preview Workers or with a tenant-selector header. All new route flags remain off. `GET /api/billing/entitlements` and `GET /api/billing/ai-ledger` are registered through `recruitos_billing_read`; an unprovisioned entitlement returns 503 rather than inventing a Free plan. The new owner-approved adjustment contract is `POST /api/billing/ai-credits/admin-adjustment`; its handler is drafted in PR #169 and requires a separate default-off Platform Foundation route flag. `GET /api/billing/ai-ledger` remains on the billing-read handler. The legacy arbitrary-delta `POST /api/billing/ai-ledger` returns 409 until the UI migrates to explicit grant/revoke semantics with an expiry and grant-lot reference. All AI/billing routes without a registered native handler fail closed before the legacy Render fallback. The client secret signs webhooks per the current provider contract, and provider verification must confirm the sandbox order and payment list before settlement. No Cashfree credentials or payment requests have been used.

Still separate: normalized `billing_invoices`/`billing_payments` registration from PR #113, SaaS payment refunds from PR #110, Cashfree provider refund submission, and full recurring subscription auto-charge. Purchased/admin FIFO and owner adjustment RPCs are drafted in the child AI/Billing PR but remain unapplied; purchased-credit grant creation still requires a verified Cashfree top-up flow. The owner-approved AI-generation credit refund route is implemented in PR #160 and registered in coordinated child PR #164; its Worker flag remains off pending disposable staging and owner-approval verification.


## Worker-native AI credit FIFO and admin adjustments — draft, unapplied

The next billing migration, `20261128030000_recruitos_ai_credit_fifo_admin_adjustments.sql`, extends the durable reservation bucket set to `included`, `purchased`, `admin`, and `unmetered`.

- Spending priority is included plan credits first, then purchased lots, then owner-adjusted admin lots.
- Purchased/admin lots require an explicit expiry; expired or non-expiring legacy lots are not spendable. Earliest expiry wins, with `created_at` and UUID as deterministic FIFO tie-breakers.
- `ai_credit_reservation_allocations` links each purchased/admin reservation to one exact positive grant ledger row. The allocation table is tenant-scoped, RLS + FORCE RLS, and append-only.
- Active reservations hold a lot allocation. Failed/released/expired reservations free it. Successful settlement keeps it consumed. An append-only refund for the same generation restores the allocation only until the original grant expiry.
- A reservation also expires when its credit lot expires, even if its processing TTL has not elapsed.
- Owner-approved admin grants require a positive bounded amount, reason, idempotency key and explicit future expiry. Future Cashfree top-up grants must also persist an explicit package expiry before becoming spendable. Revocation is tied to one grant lot and cannot exceed its unspent balance.
- Legacy unlinked debits or usage in a purchased/admin bucket make that bucket fail closed until reconciled; they are never silently assigned to a lot.
- The billing read projection calls the same per-lot availability helper as reservation spending, so displayed purchased/admin balances include expiry, revocation, refund and active-reservation accounting without double subtraction. No plan prices, grants, purchases or tenant data are seeded.

The Worker adjustment handler and tenant-bound RPC adapter are drafted in the AI/Billing child PR. Route registration must be coordinated with Platform Foundation; no UI integration is included. This migration has not been applied or runtime-tested. Purchased-credit grant creation still requires a verified Cashfree top-up flow; the current Cashfree checkout is for subscription plan versions only.


## Tenant-scoped data migration jobs — 2026-11-28 (draft, unapplied)

Migration: `20261128100000_recruitos_data_migration_jobs.sql`.

- `data_migration_jobs` stores tenant-bound job metadata, operation/format, actor, idempotency key and request hash, source label, schema version, status, progress, validation report, result and expiry. A unique tenant + idempotency key prevents duplicate job creation.
- `data_migration_job_chunks` stores ordered, append-only source, preview and export-artifact chunks. The Worker encrypts raw source/artifact bytes and canonical preview JSON with AES-256-GCM using the document-encryption key before persistence; only the plaintext SHA-256 checksum, random 96-bit IV and ciphertext envelope are stored. The same index + plaintext checksum is idempotent even when a retry uses a fresh IV; a different checksum is rejected. Chunk indexes must be contiguous. Encrypted JSONB payloads are capped at 450 KB and chunk indexes at 0–999.
- `data_migration_job_events` is append-only job audit history. The Worker also appends a workspace audit event on successful import.
- All three tables use RLS + FORCE RLS. Direct table access is revoked from browser roles and service_role; service_role can call only the tenant-parameterized SECURITY DEFINER RPCs with pinned search_path.
- RPCs: `recruitos_create_data_migration_job`, `recruitos_get_data_migration_job`, `recruitos_list_data_migration_jobs`, `recruitos_read_data_migration_store_snapshot`, `recruitos_append_data_migration_chunk`, `recruitos_read_data_migration_chunks`, `recruitos_read_data_migration_job_events`, `recruitos_update_data_migration_job`, `recruitos_apply_data_migration_import`, and service-role-only `recruitos_purge_expired_data_migration_payloads`.
- `recruitos_read_data_migration_store_snapshot` accepts only `workspace`, `documents` and `audit-events`, and returns the current tenant payload plus `updatedAt`; the Worker does not query `workspace_stores` directly for migration snapshots. The import-apply RPC checks all three timestamps in one transaction.
- Import commit writes the workspace, documents and audit stores in one database transaction with optimistic `updated_at` checks. A concurrent edit causes the commit to fail rather than overwrite newer workspace data. Repeated commit after success returns the completed job idempotently.
- The migration is source-only and has not been applied. No package, job, chunk or customer data is seeded. Jobs expire after seven days. An hourly Cloudflare Cron invokes the service-role-only purge RPC, which removes expired encrypted payload chunks, clears row-level error/mapping/result payloads, marks jobs expired and preserves minimal append-only audit/job metadata.
- The current storage bridge is still JSONB `workspace_stores`; migration code imports/exports the supported workspace collections and does not copy user accounts, password hashes, sessions, API secrets, role definitions, settings, audit history or AI credit balances.
