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

These structures remain a design target for production rollout. Draft migration 20261127170000 adds the initial Worker-native relational plan/subscription/entitlement/consent/usage foundation, but it has not been applied and no plan versions are seeded. Worker routes fail closed until the exact migration/RPC version and approved plan/consent records are present.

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

### Worker-native billing foundation (draft migration 20261127170000)

| Table | Purpose and key invariants |
|---|---|
| recruitos_plan_versions | Immutable commercial plan versions; draft/active/retired status, INR monthly/annual price in paise, tax basis points, trial days, included AI credits, limits/features JSON, checkout and enforcement gates. New terms require a new version; no plans/prices are seeded by this migration. |
| recruitos_tenant_subscriptions | One current subscription per tenant; plan/version FK, trial-used latch, trial/period dates, cancellation-at-period-end, grace state, gateway references and optimistic version counter. |
| recruitos_entitlement_snapshots | Immutable tenant-bound entitlement snapshot linked to exact plan version and subscription version; includes AI credits, enforcement flag, limits and features. |
| recruitos_subscription_events | Append-only, tenant-scoped idempotent lifecycle history for trial, free transition, cancellation and expiry/grace transitions. |
| recruitos_subject_consents | Tenant-scoped workspace/candidate external-AI processing consent records with version, evidence reference, grant/expiry/withdrawal timestamps. No consent records are seeded. |
| recruitos_ai_processing_audit_events | Append-only metadata-only AI processing audit; unique tenant/generation ID, actor, task, provider, purpose, opaque subject refs and consent refs. Prompt/document/output content is not stored. |
| recruitos_usage_events / recruitos_usage_meters | Append-only idempotent meter events and per-tenant period aggregates for seats, active jobs, storage bytes and AI credits. |
| ai_credit_reservations additions | entitlement_snapshot_id, plan_code and plan_version bind each reservation to the exact immutable entitlement snapshot used for authorization. |

### Worker RPC contracts (draft; not applied)

- recruitos_billing_get_snapshot and recruitos_billing_get_ai_credit_snapshot read durable plan-versioned state; AI snapshot reads first reconcile trial/cancellation/grace expiry and reject inactive subscriptions.
- recruitos_billing_start_trial, recruitos_billing_switch_to_free, recruitos_billing_cancel_at_period_end and recruitos_billing_reconcile_lifecycle use a tenant row lock plus a tenant-scoped advisory transaction lock and idempotency keys. Downgrade transitions preserve workspace data.
- recruitos_billing_record_usage appends an idempotent event and updates a tenant/period meter atomically.
- recruitos_ai_credit_reserve_with_snapshot validates tenant, plan code/version, snapshot ID, included-credit limit and enforcement flag before invoking the existing durable reservation RPC.
- recruitos_authorize_external_ai_processing requires current, non-withdrawn workspace/candidate consent and appends an immutable metadata-only audit event before the Gemini provider can be called.
- All new tables enable and FORCE RLS, revoke public/anon/authenticated access, and grant service-role access only. SECURITY DEFINER RPCs pin search_path to pg_catalog, pg_temp and explicitly grant EXECUTE to service_role.
- A read-only postflight is available at supabase/verification/worker_billing_entitlements_postflight.sql. It must be run only after the migration chain is applied in disposable non-production staging.
- Cashfree order/payment/webhook tables and RPCs, purchased/admin FIFO credit lots and refund reconciliation are not yet included in this draft migration.