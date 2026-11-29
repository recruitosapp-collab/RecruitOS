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
| `20261129050000_recruitos_placement_registry_detail_read.sql` | `recruitos_get_placement_registry_record(uuid,text,boolean)` | Reuses complete tenant placement reconciliation and returns one allowlisted placement detail; candidate name is omitted unless the Worker passes the separate candidate PII authorization flag | 
| `20261129060000_recruitos_placement_webhook_outbox.sql` | `placements` trigger and workspace outbox trigger | Emits `placement.created`, `placement.updated` and `placement.joined` in the placement transaction, replacing/suppressing generic workspace duplicates in either write ordering |
| `20261129130000_recruitos_invoice_adjustment_webhook_outbox.sql` | `invoice_events` and `invoice_adjustment_events` triggers | Emits precise invoice and credit/debit adjustment events in the normalized finance transaction and keeps generic workspace invoice events as a deduplicated compatibility fallback |
| `20261126170000_recruitos_recruiter_incentive_ledger.sql` | `recruiter_incentives`, `recruiter_incentive_events` | A second `recruitos_record_placement_workflow` overload composes incentive approvals/payment history with the placement transaction |

The placement and incentive migrations pin all seven trigger helpers and both placement workflow RPC overloads to `search_path = pg_catalog, pg_temp`; relations and `auth.role()` are schema-qualified. Trigger helper EXECUTE is revoked from application roles, while the workflow RPC overloads are service-role-only. A read-only catalog postflight exists at `supabase/verification/placement_incentive_security_postflight.sql`.

Candidate/client/requirement/recruiter/vendor references in the early lifecycle migrations remain source IDs stored as text. The new source migration 20261129150000_recruitos_normalized_partner_ownership.sql adds tenant-scoped recruiters/vendors master projections, transactional workspace synchronization, archived legacy-reference tombstones and composite tenant foreign keys for candidate, submission, placement, requirement and recruiter incentive attribution. Client/agreement parent references remain a separate follow-on. The source-level migrations, tests and postflight are committed, but no migration has been applied or database runtime test executed. Apply and verify only in a disposable non-production PostgreSQL/Supabase environment after confirming migration history.

## Finance and partner network

| Table | Core fields and relationships |
| --- | --- |
| `invoices` | tenant/invoice ID, unique invoice number, client/agreement IDs and client-name snapshot, issue/due dates, ISO currency, subtotal/tax/TDS/total in integer minor units, status, actor/timestamps, source digest and draft archive marker; outstanding balance and credit balance are derived, not stored |
| `invoice_items` | tenant/invoice/item ID, candidate ID, optional placement/requirement IDs, description, line amount in minor units, source digest and archive marker; quantity/tax-rate/agreed-term snapshots remain a follow-on schema increment |
| `invoice_adjustments` | tenant/invoice/adjustment ID, unique optional number, Credit/Debit kind, reason, amount in minor units, date, monotonic Draft → Pending Approval → Approved → Issued status, issued timestamp, actor/timestamps and source digest |
| `invoice_events` / `invoice_adjustment_events` | append-only invoice change and credit/debit approval history; stores changed-field/status metadata and actor/time, not private source snapshots |
| `payments` | immutable tenant receipt ledger: client, reference, date, amount in minor units, currency, method, status and private receipt metadata |
| `payment_allocations` | payment, invoice, amount in minor units and invoice-number snapshot; supports partial/split allocation and now has a validated composite tenant/invoice foreign key |
| `collection_followups` / `collection_followup_events` | payment-linked owner ID/name snapshot, follow-up date/note/outcome, status and next-follow-up time, with append-only change history |
| `recruitos_finance_registry_state` | tenant workspace timestamp and invoice/collection projection counts used to fail closed on stale normalized finance reads |
| `recruiters` | linked user, specialties, targets, incentive rules and status |
| `recruiter_incentives` | recruiter, joined placement, amount, due date, draft/approval/payment status, actor/time history |
| `vendors` | generated code, company/contact, specialty, status, commercial terms |
| `vendor_agreements` | vendor, document/version, commission split, term and payout conditions |
| `vendor_submissions` / `vendor_payouts` | vendor-candidate-requirement attribution, placement, commission, linked vendor invoice asset ID/reference, amount, due date and approval/payment state; prototype enforces the linked bill balance |

Implementation status (2026-11-29): source migrations `20261129110000_recruitos_normalized_invoice_collection_registry.sql` and `20261129120000_recruitos_normalized_finance_api_reads.sql` now define tenant-scoped `invoices`, `invoice_items`, `invoice_adjustments`, append-only invoice/adjustment events and normalized `collection_followups` linked to the immutable `payments` ledger. Workspace writes project finance changes into those tables in the same transaction; issued invoice facts/lines and issued notes are immutable, payment allocations gain a validated `(tenant_id, invoice_id)` foreign key, and Public API list/detail RPCs read the normalized tables with a stale-projection fail-closed check. The migration includes an atomic source backfill, read-only preflight/postflight and disposable-only rollback. It is source-only and unapplied: PostgreSQL replay/backfill/rollback, query-plan, concurrency and two-tenant Worker verification remain release gates. Do not call Finance production-ready until those gates pass.

Invoice lifecycle webhook source migration `20261129130000_recruitos_invoice_adjustment_webhook_outbox.sql` adds AFTER INSERT hooks to append-only `invoice_events` and `invoice_adjustment_events`. It emits `invoice.created`, `invoice.updated` or `invoice.status_changed` from invoice history and `invoice.adjustment.status_changed` from credit/debit approval history. The direct events use immutable event UUIDs and minimized financial metadata; candidate IDs/names, client names, GSTIN, addresses, free-text adjustment reasons, actor IDs and document references are excluded. The workspace invoice compatibility emitter suppresses a generic event when the matching precise invoice event is already queued; the row trigger replaces only same-transaction generic deliveries with zero attempts and no claim. The migration also updates the webhook table constraint, enqueue allowlist and subscription allowlist together. It is source-only and unapplied; replay, both write orderings, rollback, concurrent delivery and two-tenant verification remain release gates.

Payment lifecycle webhook source migration `20261129100000_recruitos_payment_webhook_outbox.sql` adds a direct trigger to append-only `payment_events`. It emits `collection.received` for a recorded receipt and `collection.voided` for the one-way void transition through the existing tenant-scoped outbox. The workspace compatibility trigger filters payment-backed receipt IDs and retains generic events only for legacy collections that have no normalized payment event. The first `legacy-import` projection of a historical receipt is intentionally silent; a later user-attributed void still emits `collection.voided`. Both write orderings remove only same-transaction generic events with zero attempts; the precise event is keyed by the immutable payment event ID. The migration is source-only and unapplied; replay, rollback, concurrent delivery and two-tenant verification remain release gates.

## Shared services and reporting

`document_assets` stores private file metadata; `notifications` stores event, recipient, channel, scheduled/delivered state; `import_jobs` and `export_jobs` track large transfers; `ai_jobs` stores task, input asset references, model/provider, review state and output provenance. AI results remain drafts until a user accepts them. Reports query indexed operational data and never treat demo seed figures as real totals.

## Critical constraints and indexes

- Unique `(tenant_id, client_code)`, `(tenant_id, candidate_code)`, `(tenant_id, vendor_code)`, `(tenant_id, invoice_number)`.
- Unique email within an agency; a person's multiple agency memberships belong in a separate membership table if cross-agency users are supported.
- Index all tenant-scoped lists by status/date/owner and all foreign keys; candidate search gets a dedicated searchable index and duplicate review workflow.
- Invoice totals, allocated payment balance, and agreement term snapshots are validated transactionally.
- Consent, retention, access logs, encrypted transport, private-file authorization, backup/restore and export are release gates, not optional polish.

## Current implementation gap

The workspace JSONB store remains the compatibility write boundary for existing UI flows. The normalized finance overlay is now defined in source and synchronized transactionally, but its migration/backfill has not been applied or replayed in PostgreSQL staging. Do not claim production relational persistence, verified tenant isolation, encrypted-at-rest storage or automated backup until the ordered migrations, backfill, rollback and two-tenant Worker checks pass.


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


## Placement detail read and lifecycle outbox (2026-11-29)

The source-only migration `20261129050000_recruitos_placement_registry_detail_read.sql` adds the service-role-only `recruitos_get_placement_registry_record(uuid,text,boolean)` RPC. It first locks the agency and workspace row, locates one source placement by exact ID, then reuses `recruitos_list_placement_registry` to reconcile the complete tenant placement ID set, source snapshots, normalized columns, offer checklist rows/events and replacement guarantee history. The RPC returns an explicit empty `projection_ready=false` marker if it cannot prove the exact relational record; only that marker permits the complete same-tenant compatibility fallback. The allowlisted detail includes company/role/relationship IDs, offer and fee amounts, dates, guarantee state, checklist metadata and up to 20 offer/replacement events. Candidate name is returned only when the Worker has verified both candidate scopes and current Candidates role/plan access. Actor IDs/names, contact data, private checklist actors, replacement reasons, notes and resolution text are excluded.

The source-only migration `20261129060000_recruitos_placement_webhook_outbox.sql` adds an AFTER INSERT/UPDATE trigger on `public.placements` and replaces the placement branch of the workspace outbox trigger. It emits the existing `placement.created`, `placement.updated` and `placement.joined` event types in the same transaction as the normalized placement write. The precise row event and compatibility helper suppress/replace generic workspace events for both event-first and workspace-first ordering. Payloads contain only stable relationship IDs, status/date/currency/guarantee metadata and allowlisted changed-field names; no candidate or actor PII, reasons, notes or resolution text are sent.

Neither migration has been applied to shared or production Supabase. Disposable PostgreSQL migration replay/rollback, both transaction orderings, duplicate-delivery behavior, query plans and signed-in two-tenant Worker validation remain required.
## Requirements detail read projection (2026-11-28)

The source-only migration `20261128220000_recruitos_requirement_registry_detail_read.sql` adds the service-role-only `recruitos_get_requirement_registry_record(uuid,text)` RPC. It uses the existing `agencies` tenant key, takes shared locks on the agency and workspace snapshot, reconciles the complete requirement ID set and exact source snapshots/key normalized columns, then returns at most one allowlisted row. The detail includes the job description, billing terms, salary minor-unit values, workflow counts and up to 50 append-only `requirement_events` entries containing event ID/type, status transition, changed field names and timestamp only. Actor IDs and event snapshots are not projected. An explicit empty `projection_ready=false` marker is the only compatibility fallback signal; database errors and malformed responses fail closed. The function is SECURITY DEFINER with `search_path = pg_catalog, pg_temp` and executable only by `service_role`. It has not been applied to any shared or production database; disposable PostgreSQL replay, rollback, query-plan, concurrency and two-tenant Worker tests remain required.

## Candidate profile registry (2026-11-27)

- `candidates` uses the composite primary key `(tenant_id, candidate_record_id)`; normalized skills, employment and education rows use the same tenant-composite candidate foreign key.
- `candidate_events` is append-only and stores field names only, plus server-owned actor and occurrence time.
- `submissions` and `pipeline_events` gain tenant-composite candidate foreign keys as `NOT VALID`. Do not validate until candidate preflight reports zero orphan references after legacy backfill.
- Candidate profile writes use `recruitos_record_candidate_workflow`, which compares the expected workspace snapshot, writes profile/child rows, appends profile events and delegates submission/pipeline changes to the existing consolidated candidate-pipeline RPC in the same transaction.
- Candidate reads use `recruitos_list_candidate_registry`; the API supplies the server-resolved tenant, enforces Candidates permission/entitlement and falls back to the complete workspace snapshot while the relational ID set is incomplete.
- Search uses GIN full-text indexes over candidate profile fields and normalized skill labels. Ordering is `created_at DESC NULLS LAST, candidate_record_id ASC`.
- Candidate workflow/read functions are service-role-only SECURITY DEFINER RPCs with `search_path = pg_catalog, pg_temp`; trigger helpers are not directly executable by application roles.
- Candidate consent fields remain evidence-workflow-owned. The profile editor cannot change consent status/date; vendor/source attribution is immutable after the first requirement submission.

## Submission/Pipeline registry read projection — 2026-11-28

Migration `20261128190000_recruitos_submission_registry_read_api.sql` adds tenant-prefixed indexes and the service-role-only `recruitos_list_submission_registry` RPC. It locks the agency and workspace snapshot for a consistent read, reconciles the complete workspace submission ID set and persisted attribution/lifecycle fields against `public.submissions`, then reconciles every append-only `pipeline_events` ID and field against each submission's `stageHistory`. An incomplete or mismatched projection returns only an empty `projection_ready=false` marker. The Worker may use the complete compatibility register only for that marker; RPC errors or malformed responses fail closed. The public list response contains stable relationship IDs and up to 20 stage/action/timestamp events, but no candidate names, contact details, pipeline notes or actor names. The migration is source-only and unapplied; replay, rollback, query-plan and two-tenant validation remain release gates. See `docs/RecruitOS-Submission-Pipeline-Read-API.md`.

## Interview registry read projection — 2026-11-27

The additive migration `20261127072000_recruitos_interview_registry_read_api.sql` adds the tenant-scoped `recruitos_list_interview_registry` read RPC and tenant-prefixed indexes for schedule ordering, local-date filtering, type, requirement and full-text search. The RPC compares the complete workspace interview ID set with relational interview IDs while holding the agency/workspace rows for share; incomplete projections return an explicit compatibility marker. It returns a bounded page and the latest 20 append-only events per interview. The function is SECURITY DEFINER with `search_path = pg_catalog, pg_temp`, fully tenant-filtered, and executable only by `service_role`. This is a draft source migration, not applied database state.


## Worker AI entitlement, consent and refund overlay — migration 20261127160000

The source-only migration 20261127160000_recruitos_worker_ai_billing.sql depends on the durable reservation migration 20261127110000_recruitos_ai_credit_reservations.sql and ledger semantics migration 20261127133000_recruitos_ai_credit_ledger_semantics.sql.

New tenant-scoped, forced-RLS tables:

- recruitos_ai_entitlement_snapshots: immutable monthly plan ID/version, included-credit limit, prior-usage snapshot, enforcement flag, effective/expiry times, creator and idempotency key.
- recruitos_external_ai_consent_events: append-only granted/withdrawn events with opaque subject reference, source event, evidence reference, actor and idempotency key.
- recruitos_ai_processing_audit_events: append-only metadata-only authorization decision keyed by tenant/generation/purpose; prompts and document content are never stored.
- recruitos_ai_credit_refund_audit_events: append-only owner refund audit linked to its compensating ledger entry.

ai_credit_reservations and ai_credit_ledger gain entitlement_snapshot_id, plan_id and plan_version. The reservation update guard permits one-time snapshot binding while the reservation is still reserved; terminal status transitions preserve those fields. The usage ledger insert trigger copies provenance from the reservation.

Service-role-only SECURITY DEFINER RPCs with search_path = pg_catalog, pg_temp:

- recruitos_create_ai_entitlement_snapshot
- recruitos_get_ai_entitlement_snapshot
- recruitos_ai_credit_reserve_versioned
- recruitos_record_external_ai_consent_event
- recruitos_authorize_external_ai_processing
- recruitos_ai_credit_refund_generation
- recruitos_list_ai_credit_ledger

Snapshot creation, versioned reservation and refund use the same ai-credit-ledger tenant advisory lock as the existing reserve/settle RPCs. Consent grant/withdraw and authorization serialize on the same sorted subject-specific consent locks. Generation IDs, snapshot IDs, plan versions and idempotency metadata are validated inside RPCs; a superseded snapshot cannot be used for a new reservation. Finite-credit snapshots must have enforcement enabled; only an explicit null-credit unmetered snapshot may disable enforcement. The versioned reserve RPC compares existing monthly included-grant and legacy-usage idempotency metadata and fails closed on mid-month entitlement/prior-usage changes until the subscription/proration lifecycle is implemented.

The consent event RPC is not exposed as a public endpoint and must only be called by the server-mediated Core Modules consent workflow after explicit candidate consent evidence is captured. No consent is synthesized. Missing or withdrawn consent denies Gemini processing and causes the reserved credit to be released.

The owner-only Worker refund route appends a positive refund ledger entry for a previously committed, versioned generation; it never updates or deletes ledger history. The refund preserves the original bucket and expiry, so an already-expired credit does not become spendable again.

This is a plan-versioned AI snapshot foundation, not the full subscription system. No commercial plan versions are seeded because PRD pricing is explicitly proposed and not approved. Subscription lifecycle, Cashfree order/webhook tables, purchased/admin FIFO and usage-meter publication remain separate work. The migration is not applied to shared/production Supabase; run supabase/verification/worker_ai_billing_postflight.sql only after replay in disposable staging.


## Platform Admin atomic workspace controls (draft migration, not applied)

Migration `20261128100000_recruitos_platform_workspace_controls_atomic.sql` adds an idempotency key, request hash and result snapshot to `platform_admin_audit_events`, then defines the service-role-only `recruitos_update_platform_workspace_controls` RPC. The SECURITY DEFINER function pins `search_path = pg_catalog, pg_temp` (excluding `public`) and schema-qualifies every application relation, matching the safer pattern used by the other Worker RPCs.

The RPC rechecks the active platform-admin allowlist entry inside the transaction, serializes retries with a tenant/actor/idempotency advisory lock, locks the target agency and controls row, and atomically updates `platform_workspace_controls`, the `settings.billing.platformEntitlementOverrides.features` projection (when supplied), and the append-only platform audit event. A repeated key with the same request hash returns the stored result; reuse with a different hash returns `IDEMPOTENCY_KEY_REUSED`.

The migration is source-only and has not been applied to the shared RecruitOS Supabase project. Source review found the PR #161 draft contained malformed regex quoting and duplicated trailing function fragments; PR #163 corrects the migration and adds lexical/structure regression tests. Only the corrected version may proceed to disposable staging. PostgreSQL compilation, transaction rollback, concurrent idempotency and cross-tenant tests must pass before any shared-project application.


## Worker team and audit atomicity (draft migration)

Migration `20261128120000_recruitos_atomic_team_store_audit.sql` adds service-role-only RPCs:

- `recruitos_replace_workspace_users_with_audit`: wraps the existing optimistic user replacement and membership reconciliation, then appends the matching user audit event in the same transaction. The existing membership-status trigger revokes durable sessions atomically when a member is deactivated or removed.
- `recruitos_replace_workspace_roles_with_audit`: verifies an active workspace owner, compares the expected role snapshot under tenant serialization, replaces role definitions, and appends the role audit event in the same transaction.
- `recruitos_append_workspace_audit_events`: validates event shape and active tenant membership, locks the tenant's audit store, and appends the event.

The Worker no longer performs a separate `writeStore('roles')` followed by `writeStore('audit-events')` for role changes, or a user replacement followed by a separate audit write. Any audit failure rolls back the associated store mutation. The migration is source-only and unapplied; verify in disposable PostgreSQL before any route flag is enabled.


## Worker settings atomic persistence — 2026-11-28

The Worker-native `PUT /api/settings` contract uses `public.recruitos_replace_workspace_settings_with_audit(uuid, uuid, jsonb, jsonb, jsonb)` rather than independent settings and audit writes. The RPC locks the tenant agency row, verifies the actor is still an active workspace owner, compares the expected settings snapshot, preserves all non-editable metadata, validates the exact allowlisted settings diff against one audit event, and upserts both `settings` and `audit-events` in the same transaction. Only `service_role` may execute it; its SECURITY DEFINER search path is pinned to `pg_catalog, pg_temp`.

The RPC locks and rechecks the tenant's active `workspace_memberships` row with `role_key = 'owner'` (`FOR SHARE`) and then requires JSON boolean `active: true` and `isOwner: true` in the tenant users store (string values such as `"true"` are not accepted). The migration is proposed source only and has not been applied. PostgreSQL compilation, rollback, same-tenant concurrency and two-tenant staging remain release gates.


## Generic Worker workspace snapshot + audit transaction (draft migration)

Migration `20261128140000_recruitos_atomic_workspace_store_audit.sql` adds the service-role-only SECURITY DEFINER RPC `recruitos_replace_workspace_with_audit`. It serializes writes on the tenant agency row, locks and revalidates the active workspace membership, active user and current role snapshot, then compare-and-swaps the complete `workspace` compatibility payload. It validates each audit event against the authenticated actor and current role's module permissions, and writes the workspace and append-only audit store in the same PostgreSQL transaction. Workspace initialization and otherwise-unclassified workspace metadata changes are owner-only. A no-op snapshot performs no writes; a stale expected snapshot returns a conflict. The function pins `search_path = pg_catalog, pg_temp`, revokes execution from browser/public roles and grants only `service_role`.

The migration is source-only and unapplied. It must be compiled and replayed in a disposable PostgreSQL/Supabase environment with audit-failure rollback, same-tenant concurrency, role-revocation, no-op and two-tenant isolation tests before enabling the Worker workspace flag. Candidate, interview, submission, placement and incentive changes continue to use their existing specialized relational RPCs; this generic RPC is only the remaining compatibility-snapshot branch.


Read-only staging postflight: `supabase/verification/workspace_atomic_postflight.sql` checks the function signature, SECURITY DEFINER flag, pinned `search_path`, execution grants and applied migration version. It contains SELECT statements only and must be run only against the disposable staging database after the reviewed migration is applied.


## Public API and Webhook Persistence (source migrations; not yet applied)

Migrations:
1. 20261128160000_recruitos_public_api_credentials.sql
2. 20261128161000_recruitos_webhook_delivery.sql
3. 20261128162000_recruitos_webhook_workspace_outbox_trigger.sql
4. 20261128201000_recruitos_partner_registry_detail_read.sql
5. 20261128210000_recruitos_client_registry_detail_read.sql
6. 20261129130000_recruitos_invoice_adjustment_webhook_outbox.sql

New tables:
- recruitos_public_api_keys: tenant, credential type, environment, SHA-256 secret hash, prefix, scopes, role, rate limit, expiry, revocation, rotation lineage and last-used metadata. Raw tokens are never stored.
- recruitos_public_api_rate_limits: atomic per-key minute buckets.
- recruitos_integration_audit_events: lifecycle metadata only; no token hashes, signing secrets or payload bodies.
- recruitos_webhook_subscriptions: tenant- and environment-scoped HTTPS destination (`production` or `preview`), event types and AES-GCM encrypted signing secret plus nonce, fingerprint and key version.
- recruitos_webhook_events: tenant-scoped idempotent outbox with minimized JSON payload.
- recruitos_webhook_deliveries: stable subscription/event delivery ID, status, attempt count, claim token/lease, next attempt and last safe result metadata.
- recruitos_webhook_delivery_attempts: append-only attempt metadata, response status, error code and duration; no response body.

All new tables enable RLS and revoke direct table privileges from public, anon, authenticated and service_role. Access is through SECURITY DEFINER RPCs with pinned search_path and service_role-only EXECUTE grants. Owner management RPCs validate active tenant membership and active owner identity against tenant-scoped workspace state. An AFTER UPDATE/DELETE trigger on workspace_memberships automatically revokes API keys and webhook subscriptions created by a member whose membership becomes inactive or whose role changes, and fails its pending deliveries. The workspace outbox trigger calls the event enqueue function inside the same PostgreSQL transaction as compatibility workspace snapshot writes. Direct transactional hooks now cover normalized candidate pipeline, interview, placement, agreement, payment, invoice and credit/debit adjustment lifecycle history; remaining normalized recruiter/vendor and other lifecycle writers require their own outbox hooks before complete event coverage can be claimed.

RPCs include public API credential authenticate/create/list/rotate/revoke, atomic rate-limit consume, webhook subscription create/list/rotate/revoke, idempotent event enqueue, environment-filtered SKIP LOCKED due-delivery claim, claim-token-checked delivery completion and owner-only delivery listing.

The SQL is source-only. Do not mark these tables or functions as applied until a disposable PostgreSQL replay and rollback succeeds.

The source-only 20261128201000_recruitos_partner_registry_detail_read.sql migration adds the service-role-only recruitos_get_partner_workspace_record(uuid,text,text) RPC. It locks the configured tenant/workspace rows, validates the complete recruiter/vendor source ID and code sets, and returns at most one non-contact projection. The Worker uses this bounded RPC for partner detail GET routes; only an explicit empty incomplete-projection marker permits the complete same-tenant compatibility snapshot fallback. This does not create normalized recruiter/vendor tables or prove profile ownership relations.

The source-only 20261128210000_recruitos_client_registry_detail_read.sql migration adds recruitos_get_client_registry_record(uuid,text), a service-role-only exact-ID client detail RPC. It locks the tenant and workspace rows, reconciles the complete client source snapshot against the normalized clients table (including private source fields), and returns at most one company-only projection. Contact, GSTIN, billing address and notes are used only for reconciliation and are never returned. The Worker uses the complete compatibility snapshot only for an explicit empty incomplete-projection marker; RPC errors and malformed responses fail closed.

Webhook subscription creation stores the trusted Worker environment; the scheduled claim RPC requires `p_environment` and returns only matching subscriptions. The production Worker cannot select the configured Preview tenant, and a production/Preview tenant-binding collision fails closed. The workspace outbox emits `collection.received` only for a positive received amount, a received timestamp, or a transition into a received/collected/paid state; unrelated collection edits do not emit payment-received events.


## Admin Integrations UI — 2026-11-28

The owner-only Admin > Integrations screen is a client of the existing Worker management RPCs and introduces no tables, columns, migrations or direct database access. It calls the existing API key and webhook management routes with same-origin session credentials; tenant identity and actor authorization remain server-derived. Plaintext API tokens and webhook signing secrets are displayed once in ephemeral component state only. The UI never receives the Supabase service-role key, credential hash, encrypted signing secret, webhook payload body or delivery claim token. HTTP 501 means the Worker feature flag is disabled; HTTP 503 is an unavailable persistence/configuration state and must not fall back to Node/Render.


The Admin > Integrations role selector reads the active tenant role catalog through `GET /api/integrations/roles`, returning only role ID, display name and module list. This adds no schema object and does not read or expose user rows.


## Public API v1 normalized ATS read adapters (2026-11-28)

The public Worker API list endpoints use the existing tenant-scoped recruitos_list_requirement_registry, recruitos_list_candidate_registry and recruitos_list_interview_registry read RPCs for those three resources. Detail GET endpoints for most resources still use the complete workspace compatibility snapshot until normalized detail RPCs are added. Recruiter/vendor detail routes are an exception: they use recruitos_get_partner_workspace_record and fall back only on its explicit empty incomplete-projection marker. The tenant is resolved from the verified API credential and supplied by the Worker-owned tenant store; no request field or header can override it. Each RPC retains its full workspace-ID-set reconciliation check and returns an explicit incomplete-projection marker. The API may use the complete compatibility workspace only for that marker; RPC failure, a missing adapter or an invalid page returns a safe 503. Candidate/submission full-text query search requires the separate candidates:pii:read scope because the underlying indexes include candidate-identifying fields. Public interview free-text search is disabled because its shared index also searches private feedback. These migrations remain source-only until disposable PostgreSQL replay, query-plan, rollback and two-tenant tests pass.


## Public API registry read extensions — 2026-11-28

The public API list adapters now cover the existing normalized requirement, candidate, interview, placement and agreement registries, plus bounded invoice/collection workspace reads.

Source-only additive migrations:

- `20261127073000_recruitos_placement_registry_read_api.sql`: tenant-scoped `recruitos_list_placement_registry`; reconciles every workspace placement ID against the relational placement register before returning rows.
- `20261128010000_recruitos_agreement_registry_read_api.sql`: tenant-scoped `recruitos_list_agreement_registry`; reconciles the complete workspace agreement ID set, unique codes and current agreement versions against `agreements`, `agreement_versions` and `agreement_events`.
- `20261127200000_recruitos_finance_workspace_registry_read.sql`: tenant-scoped `recruitos_list_finance_workspace_registry`; bounded, indexed JSONB reads for invoices and collections from the workspace compatibility store. This is not a normalized finance-table migration.

All RPCs are SECURITY DEFINER, pin `search_path = pg_catalog, pg_temp`, require `service_role`, validate bounded filters and pagination, and are granted only to `service_role`. Placement/agreement projection mismatch returns an empty `projection_ready=false` marker; only that marker permits a complete compatibility-register fallback. RPC failure, malformed pages or missing adapters must return 503 without fallback. Finance pages are read and filtered inside the tenant-scoped RPC and return only the bounded page.

The public API resolves tenant identity from the hashed API credential and passes that tenant through the Worker-owned repository closure. Candidate-identifying `q` searches for placements and invoices require `candidates:pii:read`; placement responses do not project candidate names.

These migrations and postflight scripts are source-only and have not been applied. Disposable PostgreSQL replay/rollback, query-plan, concurrent-read and two-tenant signed-in Worker tests remain mandatory before any route flag is enabled.


## Public API v1 — normalized Client CRM list read (source migration)

Migration `20261128180000_recruitos_client_registry_read_api.sql` adds the service-role-only RPC `recruitos_list_client_registry` over the existing tenant-scoped `clients` projection. It locks the agency and compatibility workspace for a consistent read, verifies the complete client ID set and exact `source_snapshot`/normalized-field agreement, then applies bounded status, lead-stage, owner and follow-up filters with deterministic pagination.

The public projection intentionally excludes primary/additional contact data, GSTIN, billing address and notes. Search is indexed only over company and non-contact metadata. The RPC pins `search_path = pg_catalog, pg_temp`, requires `auth.role() = service_role`, and grants execution only to `service_role`. An incomplete projection returns an empty `projection_ready=false` marker; API fallback is permitted only for that explicit marker. The migration and read-only postflight are source-only and have not been applied to the shared Supabase project.


## Recruiter/Vendor public list read projection — 2026-11-28

Migration `20261128200000_recruitos_partner_workspace_registry_read.sql` adds a tenant-scoped, service-role-only `recruitos_list_partner_workspace_registry` RPC and a tenant-local GIN prefilter over the existing `workspace_stores` JSONB compatibility payload. It locks the agency and workspace row, validates the complete recruiter/vendor ID set and tenant-local codes, applies status/search/pagination in PostgreSQL, and returns an explicit field projection. Recruiter names and vendor contact names, email, phone, GSTIN, address and notes are omitted. The GIN index is a coarse prefilter only; final per-record search is limited to allowlisted non-contact fields. This is not normalized recruiter/vendor persistence and does not enforce normalized user/owner foreign keys. Dedicated profile tables, assignment ownership, vendor agreement relations, detail RPCs and atomic write/outbox integration remain pending. The migration is source-only and unapplied; see `docs/RecruitOS-Partner-Registry-Read-API.md`, `supabase/verification/partner_workspace_registry_read_postflight.sql` and the disposable-only `supabase/verification/partner_workspace_registry_read_rollback.sql`.


## Public API v1 — normalized Interview detail read

Migration 20261129010000_recruitos_interview_registry_detail_read.sql adds the tenant-scoped service-role-only RPC recruitos_get_interview_registry_record(uuid,text,boolean). It locks the agency and workspace snapshot, reconciles the complete interview ID set against public.interviews, compares every persisted schedule/lifecycle/audit scalar with the source snapshot, and reconciles every workspace history event against append-only public.interview_events before returning one record. The response includes at most 50 metadata-only history events and excludes actor identifiers/names, event snapshots and free-form reasons.

The include-candidate-PII boolean is supplied only by the Worker after checking both candidates:read and candidates:pii:read plus the current Candidates role and plan entitlement. When false, the database does not include the candidate-name key. The same scope gate is applied to Public API interview list and detail projections. Candidate IDs/codes remain available without candidate PII scope.

The RPC pins search_path to pg_catalog, pg_temp, requires auth.role() = service_role and grants execution only to service_role. An incomplete projection returns an empty projection_ready=false marker; only that marker permits a complete same-tenant compatibility fallback. RPC errors and malformed results fail closed. The migration and read-only preflight/postflight plus disposable-only rollback scripts are source-only and have not been applied to the shared Supabase project.


## Interview lifecycle webhook outbox

Migration 20261129020000_recruitos_interview_webhook_outbox.sql adds an AFTER INSERT trigger on public.interview_events and a tenant-scoped event mapper. It emits interview.scheduled, interview.updated or interview.completed through recruitos_enqueue_webhook_event in the same transaction as the interview lifecycle event. The minimized payload contains interview ID/reference, candidate/requirement/client IDs, changed field names, status, outcome, round and date. Candidate name/contact details, feedback, meeting links, actor information and event snapshots are excluded.

The workspace compatibility trigger delegates Interview changes to a per-record fallback. If the precise interview event has already been emitted, it suppresses the generic event. If the candidate-pipeline atomic path writes the workspace first, the later interview-event trigger replaces the uncommitted generic outbox event and its zero-attempt deliveries with the precise event before commit. Legacy workspace-only changes without a persisted event retain the generic fallback. The migration is source-only and unapplied; disposable PostgreSQL tests must prove both write orderings, deduplication, rollback and tenant isolation before production enablement.


## Public API v1 — normalized Submission detail read and pipeline outbox

Migration 20261129030000_recruitos_submission_registry_detail_read.sql adds the service-role-only recruitos_get_submission_registry_record(uuid,text,boolean) RPC. It locks the tenant agency and workspace snapshot, reconciles the complete workspace submission ID set and all persisted submission fields against public.submissions, and reconciles every workspace stageHistory entry against append-only public.pipeline_events before returning one record. It returns at most 50 metadata-only pipeline history events; notes, actor identifiers/names and event snapshots are excluded. Candidate name is included only when the Worker passes the explicit PII authorization decision and the normalized candidate profile still matches the workspace candidate name. The migration is source-only and unapplied.

Migration 20261129040000_recruitos_submission_webhook_outbox.sql adds an AFTER INSERT trigger on public.pipeline_events. It emits submission.created for submitted events and submission.stage_changed for stage_changed events through the existing tenant-scoped webhook outbox in the same transaction. The workspace compatibility trigger delegates submissions to a per-record helper that suppresses a generic event when the precise pipeline event is already queued, or preserves a generic fallback for legacy workspace-only changes. The precise trigger replaces an uncommitted generic event and its zero-attempt deliveries when the workspace write occurs first. Payloads contain stable IDs, stage and allowlisted changed-field names only; notes and actor information are excluded. Both migrations and verification scripts are source-only and must be replayed, postflight-checked and rolled back only in disposable PostgreSQL before any route or delivery flag is enabled.


## Agreement detail and transactional webhook outbox (2026-11-29)

- 20261129070000_recruitos_agreement_registry_detail_read.sql adds recruitos_get_agreement_registry_record(uuid,text). It locks the agency/workspace, reconciles the full tenant agreement ID set and exact source snapshot/normalized columns, then reconciles every immutable version row and append-only approval event before returning one allowlisted agreement detail. Up to 50 safe commercial version summaries and 50 metadata-only status/time history entries are returned. Client address/GSTIN, document asset IDs, actors, event snapshots and source snapshots are excluded.
- 20261129080000_recruitos_agreement_webhook_outbox.sql adds an AFTER INSERT/UPDATE trigger on public.agreements and replaces the agreement branch of the workspace outbox trigger. It emits agreement.created, agreement.updated and agreement.status_changed transactionally, replacing/suppressing unattempted generic workspace duplicates in both write orderings.
- The agreement detail RPC and trigger helpers use SECURITY DEFINER where required, pin search_path = pg_catalog, pg_temp, revoke direct application execution and grant the detail RPC only to service_role.
- Both migrations are source-only. Do not mark them applied until disposable PostgreSQL replay/rollback, both webhook orderings, duplicate-delivery behavior and two-tenant isolation tests pass.


## Recruiter/vendor integration lifecycle (source-only)

The current recruiter and vendor profile source remains the tenant workspace JSONB register. Public API list/detail RPCs return a bounded non-contact projection only: recruiter code/status/specialties/target, and vendor code/company/status/specialty/commission percentage. Personal names, email, phone, GSTIN, addresses, contact details and notes are excluded. Normalized recruiter/vendor master tables and tenant-aware assignment foreign keys remain a future migration increment; recruiter incentive and vendor payout ledgers continue to hold workspace record IDs as text.

Migration `20261129140000_recruitos_partner_lifecycle_webhooks.sql` adds precise `recruiter.created`, `recruiter.updated`, `recruiter.status_changed`, `recruiter.archived`, `vendor.created`, `vendor.updated`, `vendor.status_changed` and `vendor.archived` event types. It uses an explicit public projection and deterministic idempotency keys inside the existing workspace transaction/outbox. No profile/contact values or actor identity are copied into webhook payloads. The migration is source-only and unapplied; PostgreSQL replay, rollback, delivery idempotency and two-tenant validation remain release gates.


## Normalized recruiter/vendor ownership (source migration, not applied)

The recruiter and vendor master projections are stored in `public.recruiters` and `public.vendors`, keyed by `(tenant_id, recruiter_id)` and `(tenant_id, vendor_id)`. They contain only non-contact fields used by the Public API. A transactional `workspace_stores` trigger maintains the projection and a per-tenant readiness watermark. Invalid or incomplete source arrays mark the projection not-ready; Public API may then use only its complete same-tenant compatibility fallback. Composite foreign keys connect candidates, submissions, placements, requirements and recruiter incentive records to the correct tenant partner. Removed partner records are archived as historical references; new assignments to archived partners are rejected. See `docs/RecruitOS-Normalized-Partner-Ownership.md` and migration `20261129150000_recruitos_normalized_partner_ownership.sql`.
