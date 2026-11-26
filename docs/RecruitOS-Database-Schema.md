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
| `candidate_documents` | tenant-scoped candidate foreign key, private document asset/storage key and checksum, document type, uploader, consent/retention metadata, retention review timestamp and owner actor; candidate link is immutable after upload and must resolve within the same tenant |
| `submissions` | tenant + submission key, candidate/requirement/client record IDs, recruiter/vendor attribution, source, stage, notes, submitted/created/updated actor and timestamps, version, server-created flag and partial unique tenant/candidate/requirement key; parent IDs remain tenant-bound workspace references until candidates and requirements are normalized |
| `pipeline_events` | tenant + UUID event key, submission, candidate/requirement/client record IDs, from/to stage, action, authenticated actor, timestamp and notes; append-only with tenant + submission/time indexes |
| `interviews` | tenant, generated interview reference, candidate, optional requirement/client, round, local date/time and IANA time zone, duration in minutes (15–480, default 60), derived UTC start/end instants, normalized interviewer key, meeting link, status/outcome, feedback, follow-up date, server-owned consent cancellation reason, created/updated actor and timestamps. New/rescheduled slots require dated captured candidate consent and one active submission against an open requirement. Active `Scheduled` intervals must not overlap for the same tenant + candidate or tenant + normalized interviewer; migration `20261126150000_recruitos_interview_lifecycle_atomic.sql` enforces this with tenant-scoped GiST exclusion constraints over half-open UTC ranges for candidate and non-null interviewer keys, while the API maps database conflicts to readable HTTP 409 responses. Reject ambiguous/nonexistent daylight-saving local times. |
| `interview_events` | tenant + UUID event key, composite tenant/interview reference, action, changed-field list, before/after snapshots, actor and timestamp; append-only, with tenant + interview + timestamp index. Direct table access is revoked; writes use the service-role-only atomic recruitment RPC. |
| `offers` | submission/placement, offered CTC, currency, decision, dates, status, checklist |
| `placements` | candidate, requirement, client, recruiter attribution, offered CTC, joining date, fee snapshot, status |
| `placement_offer_documents` | tenant, placement, stable document ID, label, required flag, completion state/time/actor; unique tenant + placement + document ID |
| `placement_offer_document_events` | tenant, placement, document, actor, action, timestamp and safe metadata; append-only completion history |
| `replacement_guarantees` | tenant, placement, immutable agreement/guarantee term snapshot, guarantee start/end dates, case reference, reported/opened/closed actor and timestamps, claim reason, requested resolution, resolution notes, current status; append-only `replacement_guarantee_events` store from/to status, note, actor and timestamp. The local JSON prototype currently nests this lifecycle in the placement record; these are the relational migration targets. |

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
| `recruiter_incentives` | tenant + incentive ID/reference; recruiter workspace record ID; composite tenant + joined-placement FK; candidate record ID; amount in minor units; ISO currency; due date/note; Draft/Approval/Paid status; server-stamped creator/updater and version |\n| `recruiter_incentive_events` | tenant + event UUID; incentive/recruiter link; created/status-changed action; from/to status; authenticated actor, timestamp and note; append-only |
| `vendors` | generated code, company/contact, specialty, status, commercial terms |
| `vendor_agreements` | vendor, document/version, commission split, term and payout conditions |
| `vendor_submissions` / `vendor_payouts` | vendor-candidate-requirement attribution, placement, commission, linked vendor invoice asset ID/reference, amount, due date and approval/payment state; prototype enforces the linked bill balance |



Offer checklist runtime note: the current workspace JSON prototype stores `offerChecklist` and `offerChecklistHistory` inside each placement record. The two relational tables above are the migration target only; no migration or production database change is included in this PR. Required documents must be complete before an accepted offer can become Joined. Document IDs and completion actor/time are server-generated.

## Shared services and reporting

`document_assets` stores private file metadata; `notifications` stores event, recipient, channel, scheduled/delivered state; `import_jobs` and `export_jobs` track large transfers; `ai_jobs` stores task, input asset references, model/provider, review state and output provenance. AI results remain drafts until a user accepts them. Reports query indexed operational data and never treat demo seed figures as real totals.

Interview runtime note: the current local and Worker workspace APIs persist interview records and nested activity history in the tenant workspace JSON store. The `interview_events` table above is the relational migration target only; no migration, RLS policy or relational write path is included in the interview lifecycle increment.\n\nCandidate submission runtime note: the local JSON API still persists the workspace snapshot and audit file separately. The tenant Worker and cloud-enabled Node API use `recruitos_record_candidate_pipeline` for pipeline changes, atomically compare-and-swap the workspace snapshot, upsert changed `submissions`, append immutable `pipeline_events`, and append workspace audit events. The migration is not yet applied, so the Worker intentionally returns a fail-closed 503 for new submission/stage changes until the migration is applied in a non-production database. Secure consent evidence capture/withdrawal remains a separate prerequisite in the candidate-consent PR chain (#65/#67); the submission helper currently validates the dated Captured state but does not treat a manually edited status as evidence. Candidate and requirement parent tables/foreign keys, relational read-side cutover and transactional E2E verification remain.\n\nRecruiter incentive runtime note: the compatibility workspace snapshot still contains recruiter profiles and nested incentive rows. Migration `20261126170000_recruitos_recruiter_incentive_ledger.sql` adds a tenant-scoped relational incentive ledger and append-only event table, linked by composite tenant/placement FK to a joined placement. The extended `recruitos_record_placement_workflow` overload composes incentive rows/events with the existing placement, offer-document, replacement-guarantee, pipeline, interview and workspace-audit transaction; incentive-only changes use the same compare-and-swap path. Node and Worker adapters fail closed if the migration/RPC is unavailable. A database trigger prevents a linked placement from leaving Joined or changing candidate/client/requirement/recruiter attribution while an incentive exists. Recruiter profiles and candidate records remain workspace references (no normalized recruiter/candidate FK yet); the migration is unapplied and the read-side remains the workspace snapshot.\n\n## Critical constraints and indexes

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


Interview persistence note: The committed migration adds tenant-scoped `interviews` and append-only `interview_events`, RLS, revoked direct grants, and a service-role-only RPC that composes candidate pipeline and interview changes in one PostgreSQL transaction. Candidate, requirement and client references remain workspace record IDs until their parent tables are normalized. The migration has not been applied to a database.


## Offer, placement and replacement guarantee persistence

The migration 20261126160000_recruitos_placement_lifecycle_atomic.sql defines the following tenant-scoped projections. It is committed but has **not** been applied to any database.

| Table | Core fields and relationships |
| --- | --- |
| placements | tenant + placement ID; record code; candidate/client/requirement/recruiter/vendor workspace record IDs and display snapshots; offer status/dates; offered salary and placement fee in minor units; currency; guarantee terms; immutable creation attribution; validated JSON snapshot |
| placement_offer_documents | tenant + placement + document ID; label; required flag; completion flag; server-stamped completion actor/time; composite FK to placements |
| placement_offer_document_events | tenant + event UUID; placement/document link; action, label, actor and timestamp; append-only |
| replacement_guarantees | tenant + placement; candidate/client/requirement IDs; guarantee start/end/days; terms snapshot; case ID/status; reported/opened/updated/closed attribution; claim reason, requested resolution and resolution notes |
| replacement_guarantee_events | tenant + event UUID; placement link; from/to case status; action, reason, resolution, note, actor and timestamp; append-only |

recruitos_record_placement_workflow is a service-role-only SECURITY DEFINER RPC. It validates that every relational placement/document/guarantee projection exactly matches the server-validated workspace snapshot, composes the existing candidate-pipeline or interview transaction RPC when those events are present, and otherwise locks the tenant and performs a workspace compare-and-swap. The same transaction writes placement projections and the append-only workspace audit store. Event replays are idempotent; reuse of an event UUID with different metadata returns a conflict. Missing migration/RPC errors must fail closed.

RLS is enabled on all five tables and direct access is revoked from public, anon, authenticated and service_role; writes are exposed only through the RPC. Database triggers protect completed offer documents, joined placement terms, replacement claim terms/status transitions and append-only lifecycle events.

Candidate/client/requirement/recruiter/vendor references are currently workspace record IDs stored as text because their normalized parent tables are not yet implemented. Foreign keys to those parent entities and bounded legacy backfill remain pending. The migration must first be applied and verified in isolated non-production staging; do not infer successful deployment from source-level checks.

## Vendor payout relational ledger

The compatibility write model remains `workspaceData.Vendors[].payouts`. The migration target is:

| Table | Key fields and guarantees |
|---|---|
| `vendor_payouts` | Tenant + payout ID; unique payout number; vendor record ID; joined placement and candidate link; amount in minor units; immutable commission-rate snapshot; currency; due date; linked vendor invoice asset/reference; Draft/Pending Approval/Approved/Partially Paid/Paid/Cancelled state; cumulative paid amount; paid timestamp; created/updated actor and version; JSON snapshot. |
| `vendor_payout_payments` | Tenant + payment ID; payout link; positive amount in minor units; paid date; currency; method; optional cash reference / required non-cash transaction reference; actor and recorded timestamp. Payments are append-only; transaction references are unique case-insensitively within a tenant. |
| `vendor_payout_events` | Tenant + event ID; payout/vendor links; created/status-changed/cancelled/payment-recorded action; from/to state; actor, timestamp, note and optional payment link. Events are append-only. |

All three tables enable RLS and revoke direct table access. The service-role-only 19-argument overload of `recruitos_record_placement_workflow` calls the existing placement/incentive transaction and then writes payout, payment, event, workspace snapshot and audit rows in the same PostgreSQL transaction. The SQL guard protects placement vendor/candidate attribution once a payout exists. Vendor and candidate profile tables are not yet normalized; their record IDs remain workspace references.

Migration file: `supabase/migrations/20261126180000_recruitos_vendor_payout_ledger.sql`. It is committed but not applied. Legacy payout import/backfill and relational read-side cutover are separate release tasks; historical bank references are never invented.


## Vendor invoice evidence locks

`vendor_invoice_document_locks` stores one immutable tenant/payout/document snapshot for every payout-linked vendor invoice. It includes invoice metadata/private-file identity, a digest for inline bytes, and the lock timestamp. The ledger is RLS-enabled, inaccessible to browser roles and append-only. A payout insert verifies the invoice snapshot against the current tenant `workspace_stores.documents` row while locking that row; a workspace-store trigger rejects subsequent edits, replacement, deletion or mismatched restore payloads. The lock survives payout cancellation.

New payout-linked invoices must already be in private document storage. Existing relational payouts are backfilled only when the invoice resolves exactly once and matches vendor, currency and gross amount; the combined non-cancelled payout allocation must not exceed invoice gross. Missing, duplicate, inline-only or inconsistent evidence aborts the migration for manual reconciliation.
