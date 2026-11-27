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

## Core CRM and requirements relational overlay (2026-11-27)

The consolidation branch adds these tenant-scoped write-side projections on the existing `agencies` tenant key and `workspace_stores` compatibility snapshot:

- Bank statement imports, rows and append-only reconciliation events.
- Payments, payment allocations and append-only payment events, with statement-to-payment linkage.
- Clients, contacts, activities and append-only client events. Payment-to-client linkage is introduced as a NOT VALID composite foreign key until legacy invoice/payment client IDs are reconciled.
- Agreements, immutable agreement versions and append-only agreement events, linked to stable tenant client IDs.
- Requirements and append-only requirement events, linked to tenant client IDs and immutable agreement-version terms.

The migration order is bank statement reconciliation → payment allocation → client registry → agreement registry → requirement registry → additive 23-function SECURITY DEFINER search-path hardening. The core chain intentionally uses the current `agencies` / `workspace_stores` model and does not import the separate `platform_tenants` model from the divergent source branch.

Workspace JSON remains the compatibility read model for these registries. The requirement relational read/search/pagination API is a separate P0-2 task; candidate profile relational registry/read and submission foreign-key reconciliation are P0-3. Preflight, postflight, legacy mapping, migration replay/rollback, concurrency and two-tenant tests are required before any non-disposable rollout. No migration has been applied to a database by this overlay.

The P0-2 read-side source migration `20261127070000_recruitos_requirement_registry_read_api.sql` adds tenant-prefixed B-tree filter/order indexes, a GIN full-text search index and `recruitos_list_requirement_registry`. The SECURITY DEFINER RPC is service-role-only with `search_path = pg_catalog, pg_temp`, locks the tenant row FOR SHARE, validates bounded filters/page size and returns tenant-scoped submission/interview counts. The API authenticates and checks Requirements role/plan access before calling it; tenant IDs come only from the server-side tenant context. It compares the full workspace requirement ID set with the relational table and explicitly falls back to the complete compatibility register when projection is incomplete. Ordering is deterministic (`updated_at DESC, requirement_id ASC`). The migration is source-only; PostgreSQL runtime, query-plan, concurrency and two-tenant validation remain pending. See `docs/RecruitOS-Requirement-Registry-Read-API.md`.


## Candidate profile registry (2026-11-27)

- `candidates` uses the composite primary key `(tenant_id, candidate_record_id)`; normalized skills, employment and education rows use the same tenant-composite candidate foreign key.
- `candidate_events` is append-only and stores field names only, plus server-owned actor and occurrence time.
- `submissions` and `pipeline_events` gain tenant-composite candidate foreign keys as `NOT VALID`. Do not validate until candidate preflight reports zero orphan references after legacy backfill.
- Candidate profile writes use `recruitos_record_candidate_workflow`, which compares the expected workspace snapshot, writes profile/child rows, appends profile events and delegates submission/pipeline changes to the existing consolidated candidate-pipeline RPC in the same transaction.
- Candidate reads use `recruitos_list_candidate_registry`; the API supplies the server-resolved tenant, enforces Candidates permission/entitlement and falls back to the complete workspace snapshot while the relational ID set is incomplete.
- Search uses GIN full-text indexes over candidate profile fields and normalized skill labels. Ordering is `created_at DESC NULLS LAST, candidate_record_id ASC`.
- Candidate workflow/read functions are service-role-only SECURITY DEFINER RPCs with `search_path = pg_catalog, pg_temp`; trigger helpers are not directly executable by application roles.
- Candidate consent fields remain evidence-workflow-owned. The profile editor cannot change consent status/date; vendor/source attribution is immutable after the first requirement submission.

## Interview registry read projection — 2026-11-27

The additive migration `20261127072000_recruitos_interview_registry_read_api.sql` adds the tenant-scoped `recruitos_list_interview_registry` read RPC and tenant-prefixed indexes for schedule ordering, local-date filtering, type, requirement and full-text search. The RPC compares the complete workspace interview ID set with relational interview IDs while holding the agency/workspace rows for share; incomplete projections return an explicit compatibility marker. It returns a bounded page and the latest 20 append-only events per interview. The function is SECURITY DEFINER with `search_path = pg_catalog, pg_temp`, fully tenant-filtered, and executable only by `service_role`. This is a draft source migration, not applied database state.


## Worker-native billing, entitlements and AI consent — 2026-11-27

Draft migration: \`20261127150000_recruitos_worker_billing_lifecycle.sql\`.

The migration adds:

- \`plans\` and immutable \`plan_versions\`. Plan identities are seeded, but no prices or plan versions are published. Draft versions cannot authorize AI generation or checkout.
- \`subscriptions\` and append-only \`subscription_events\`, with durable one-trial tracking, paid-through cancellation, grace expiry, downgrade scheduling and Cashfree renewal/payment reconciliation.
- \`tenant_entitlement_overrides\` and \`usage_meters\` for durable entitlement overrides and metering.
- \`billing_orders\` and append-only \`billing_webhook_events\`. Webhook rows store only event identity, order reference and SHA-256 digest; raw webhook bodies and payment credentials are not stored.
- \`ai_credit_entitlement_snapshots\`, binding monthly included-credit/usage/enforcement values to one immutable plan version.
- \`ai_processing_consents\` and append-only \`ai_processing_audit_events\`. Consent is checked before Gemini is called; prompts, resume text and generated content are not stored in audit rows.
- \`billing_audit_events\`, append-only for subscription, payment and AI-credit adjustments.
- Nullable \`plan_version_id\` and \`entitlement_snapshot_id\` on legacy reservations. The Worker-only versioned reservation RPC requires and binds both fields once before provider execution.

Worker RPC contracts:

- \`recruitos_get_billing_snapshot_v1\`
- \`recruitos_get_ai_credit_entitlement_snapshot_v1\`
- \`recruitos_authorize_ai_processing_v1\`
- \`recruitos_ai_credit_reserve_versioned_v1\`
- \`recruitos_subscription_start_trial_v1\`
- \`recruitos_subscription_cancel_v1\`
- \`recruitos_subscription_switch_free_v1\`
- \`recruitos_billing_prepare_cashfree_order_v1\`
- \`recruitos_billing_attach_cashfree_order_v1\`
- \`recruitos_billing_fail_cashfree_order_v1\`
- \`recruitos_cashfree_webhook_apply_v1\`
- \`recruitos_ai_credit_refund_v1\`
- \`recruitos_ai_credit_adjust_v1\`

Every RPC is SECURITY INVOKER with \`search_path = pg_catalog, pg_temp\`, explicit tenant checks, and service-role-only execution. Subscription and AI ledger mutations use tenant-scoped transaction advisory locks. Cashfree webhooks do not accept a tenant ID; the RPC resolves the tenant from the durable order ID after Worker HMAC verification. Cashfree checkout is restricted to the sandbox host and \`CASHFREE_ENV=sandbox\`; production Cashfree mode is rejected.

Current deliberate gates/limitations:

- No published plan version is seeded. Billing snapshots report unavailable and AI generation/checkout fail closed until an approved version is published.
- No external-AI consent records are seeded. Gemini generation fails closed until the DPDP consent evidence workflow records an active consent.
- Cashfree refund/chargeback webhooks are not applied yet; full-refund amount and order reconciliation must be implemented before changing subscription state.
- AI refunds can only return credits against a committed usage ledger entry and cannot exceed its original charge. Failed-generation reservations are released, not refunded.
- Purchased/admin credit FIFO lot allocation and expiry-aware spending remain pending; the current reservation lifecycle supports included and unmetered buckets only.
- The migration is draft code and has not been applied to the shared/live Supabase project. Validate on disposable PostgreSQL first.
