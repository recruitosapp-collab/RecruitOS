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
| `role_permissions` | `role_id`, module key, action (`read`, `create`, `update`, `delete`, `approve`, `export`, `manage`), scope (`agency`, `team`, `owned`). The current role-JSON compatibility model also stores an explicit `canApproveFinance` capability; it is effective only when the role can edit and includes Invoices. Owner, Super Admin and Finance Manager retain the legacy default unless the owner explicitly overrides a built-in role. This capability is enforced by the server for invoice approval/issue and credit/debit-note approval/issue; a normalized role-permission row migration remains future work. |
| `sessions` | hashed session token, user, expiry, revocation time, device metadata |
| `audit_events` | tenant, actor, action, entity type/id, changed fields, timestamp, request metadata; append only |

Hierarchy is `users.reports_to_user_id`, constrained to the same tenant and protected against cycles. The owner is an agency-owner capability, not merely a role name; only an owner can manage role definitions and owner succession. Built-in roles are editable by the owner, but the last owner cannot be removed or demoted.

## Commercial CRM

| Table | Core fields and relationships |
| --- | --- |
| `clients` | agency, generated client code, company/legal name, industry, size, source, pipeline status, owner, GSTIN, billing address, notes |
| `client_contacts` | client, name, title, email, phone, decision-maker flag, preferred channel |
| `client_activities` | client, actor, activity type, timestamp, summary, next follow-up |
| `agreements` | tenant-scoped agreement ID/code, composite client FK, type/status, effective/expiry dates, currency, payment terms, fee model, percentage basis points, fixed/retained/staffing/value amounts in minor units, replacement guarantee, current version and server approval/audit metadata |
| `agreement_versions` | tenant/agreement/version number, document asset reference, immutable terms snapshot, status and server creation attribution |
| `agreement_events` | tenant/agreement, append-only submission/approval/revision/expiry event, actor, timestamp and event snapshot |

## Recruitment operations

| Table | Core fields and relationships |
| --- | --- |
| `requirements` | tenant-scoped requirement ID/code, composite client FK, optional composite agreement-version FK, immutable client/agreement terms snapshots, title/JD, skills, experience bounds, location, salary minor units/currency, openings, priority, TAT/due date, recruiter/account-manager references and server audit metadata; write-side projection and append-only `requirement_events` ledger are added, while workspace JSON remains the compatibility read model until relational pagination and submission FK cutover |
| `candidates` | tenant-scoped candidate ID/code, name, contacts, location/experience, source/status, recruiter/vendor and ownership snapshots, consent/retention fields, profile snapshot and server actor/timestamps; draft write-side projection, immutable identity/consent guards and field-name-only `candidate_events` ledger are added, while workspace JSON remains the compatibility read model |
| `candidate_skills` | tenant/candidate composite FK, normalized case-insensitive skill key, display text and position; write-side projection is added |
| `candidate_employments` / `candidate_education` | tenant/candidate composite FK, ordered employer/role/period or institution/qualification/year fields plus original details; write-side projection is added |
| `candidate_documents` | candidate, private document asset, type, uploaded by, consent/retention metadata; normalized relation remains pending |
| `submissions` | candidate, requirement, client, recruiter/vendor source, submitted time, status, ownership/duplicate decision |
| `pipeline_events` | submission, from/to stage, actor, timestamp, notes |
| `interviews` | submission, round, datetime, time zone, interviewer, meeting link, status, feedback and reschedule history |
| `offers` | submission/placement, offered CTC, currency, decision, dates, status, checklist items with stable IDs, required flag, completion state, server completion timestamp and actor; joining requires all required items complete |
| `placements` | candidate, requirement, client, recruiter attribution, offered CTC, joining date, fee snapshot, status |
| `replacement_guarantees` | placement, start/end dates, terms snapshot, claim/status, replacement placement |

## Finance and partner network

| Table | Core fields and relationships |
| --- | --- |
| `invoices` | generated editable number before issue; after issue, invoice number, client, agreement ID, captured agreement version and immutable terms snapshot, billing model (placement/retained/staffing), retained milestone/date/amount or staffing period/quantity/unit/rate, issue/due dates, currency, subtotal/tax/TDS/total/balance, status, approval/sent metadata, manual adjustment reason |
| `invoice_items` | invoice, optional candidate/placement/requirement (required for placement-fee lines), description, quantity, unit, unit rate, amount, tax rate, agreed-term snapshot, manual adjustment reason |

Issued invoice facts are immutable: client and agreement snapshots, line items, original subtotal/tax/TDS/total, currency, issue/due dates and payment terms cannot be edited after issue. Financial corrections must use append-only credit/debit notes with forward-only approval history. New notes store gross amount separately from net receivable impact and snapshot the invoice-level GST/TDS rates using `invoice-rate-proportional-v1`; legacy notes without a tax snapshot retain their historical amount-as-net balance behavior. This single-rate projection does not classify HSN/SAC, place of supply, mixed-rate lines, exemptions or statutory note eligibility and is not a substitute for finance/tax review. Issued or payment/follow-up-referenced invoices cannot be deleted. The current workspace API enforces this contract; relational invoice/client foreign keys, database triggers and the normalized invoice read model remain migration work.
| `invoice_adjustments` | invoice, credit/debit type and number, reason, gross amount, taxable/GST/TDS and net-payable impact snapshots, tax-basis version, date, status/approval events, linked document, issued timestamp and actor; issued net impacts recalculate invoice due/credit balances |
| `payments` | tenant-scoped receipt ID, client snapshot, reference, received date, positive minor-unit amount, currency, method, private receipt asset reference, recorded/voided status, server actor/time and immutable source snapshot |
| `payment_allocations` | tenant/payment key, tenant-local invoice ID and number snapshot, positive minor-unit amount and immutable allocation snapshot; supports partial and split allocation |

The current local JSON compatibility model represents one immutable payment/receipt in `Collections` with an `allocations` array of `{ invoiceId, invoice, amount }` entries. The server validates unique invoice links, same-client and same-currency allocation, exact allocation totals, and per-invoice balance caps. Migration `20261127001000_recruitos_payment_allocation_ledger.sql` adds tenant-scoped `payments`, immutable `payment_allocations`, and append-only `payment_events` with RLS, revoked direct table access, one-way reason-based voiding and service-role-only `recruitos_record_collection_finance`. The RPC compare-and-swaps the workspace and projects all receipts/allocations in one transaction; it composes the bank-statement reconciliation RPC when statement rows change. Bank statement rows gain a tenant-scoped payment foreign key; immutable bank statement events use append-only `bank_statement_event_payment_links` so historical event evidence can be linked without rewriting the original event. Client and invoice IDs remain tenant-local workspace references until `clients` and `invoices` are normalized. The migration is unapplied; existing receipts are projected on the first subsequent collection or bank-statement mutation, and the relational read-side cutover, legacy reconciliation, PostgreSQL concurrency/rollback tests and isolated staging validation remain release gates. Read-only rollout checks are provided in `supabase/verification/payment_allocation_ledger_preflight.sql` and `payment_allocation_ledger_postflight.sql`; the preflight identifies legacy receipt/invoice issues before the first projection, while the postflight reports RLS, grants, append-only triggers and historical bank links still awaiting projection.
| `collection_followups` | invoice/client, owner, due date, note, outcome, next follow-up |
| `bank_statement_imports` | tenant, account label, source file name, currency, import actor/time, reconciliation status and immutable import history |
| `bank_statement_rows` | tenant/import/row key, immutable transaction/value date, narration, normalized reference, amount/balance in minor units, currency, direction, match status and server-attributed decision metadata |
| `bank_statement_events` | tenant/import/row, deterministic event ID, import/match/ignore/reversal action, actor, UTC timestamp and immutable event snapshot |
| `recruiters` | linked user, specialties, targets, incentive rules and status |
| `recruiter_incentives` | recruiter, joined placement, amount, due date, draft/approval/payment status, actor/time history |
| `vendors` | generated code, company/contact, specialty, status, commercial terms |
| `vendor_agreements` | vendor, document/version, commission split, term and payout conditions |
| `vendor_submissions` / `vendor_payouts` | vendor-candidate-requirement attribution, placement, commission, linked vendor invoice asset ID/reference, amount, due date and approval/payment state; prototype enforces the linked bill balance |

The local JSON prototype now represents `collection_followups` as `CollectionFollowUps` workspace records linked to an invoice and client. Each contact outcome is append-only; the workspace API verifies tenant-local invoice/client links and outstanding balances, then stamps owner, contact time, snapshots and audit history server-side. Promise-to-pay dates, disputed/escalated reasons and next-action dates are validated. A dedicated tenant-scoped relational migration and transactional follow-up API remain required before moving this register out of the workspace JSON store.

The compatibility workspace still exposes bank statements through `BankStatementImports`. CSV imports are limited to 2,000 rows per file and one currency per statement. Exact normalized bank reference, amount, currency and a seven-day date window are required for automatic receipt matching; ambiguous rows remain unmatched. Manual matches require a reason and exact amount/currency, duplicate rows are flagged, and only the agency owner can reverse a match. Matching is evidence-only: it never creates, edits or voids a collection receipt or invoice. Draft migration `20261126230000_recruitos_bank_statement_reconciliation.sql` adds tenant-scoped `bank_statement_imports`, `bank_statement_rows` and append-only `bank_statement_events`, RLS, immutable-fact triggers, one-active-match-per-receipt uniqueness and the service-role-only `recruitos_record_bank_statement_reconciliation` RPC. The Node/Cloudflare API calls that RPC for changed bank-statement snapshots; the RPC compare-and-swaps the workspace JSON and updates normalized projections/events in one PostgreSQL transaction. The migration is not applied. Existing workspace imports are projected into the relational tables on the first subsequent bank-statement mutation; migration application does not run an automatic legacy backfill. `matched_collection_id` remains an opaque workspace receipt key until `payments` and `payment_allocations` are normalized; relational read-side cutover, isolated PostgreSQL rollback/concurrency tests and migration application remain release gates.

## Shared services and reporting

`document_assets` stores private file metadata; `notifications` stores event, recipient, channel, scheduled/delivered state; `import_jobs` and `export_jobs` track large transfers; `ai_jobs` stores task, input asset references, model/provider, review state and output provenance. AI results remain drafts until a user accepts them. Reports query indexed operational data and never treat demo seed figures as real totals.

## Critical constraints and indexes

- Unique `(tenant_id, client_code)`, `(tenant_id, candidate_code)`, `(tenant_id, vendor_code)`, `(tenant_id, invoice_number)`.
- Unique email within an agency; a person's multiple agency memberships belong in a separate membership table if cross-agency users are supported.
- Index all tenant-scoped lists by status/date/owner and all foreign keys; candidate search gets a dedicated searchable index and duplicate review workflow.
- Invoice totals, allocated payment balance, and agreement term snapshots are validated transactionally.
- Consent, retention, access logs, encrypted transport, private-file authorization, backup/restore and export are release gates, not optional polish.

## Current implementation gap

The compatibility workspace still stores the complete UI read model in `workspace_stores.payload`. Draft tenant-scoped relational write-side projections now exist for clients, agreements, requirements, finance ledgers and candidate profiles, but their migrations are unapplied and relational read-side cutover is incomplete. A draft migration or source-level test is not evidence of production tenant isolation, encrypted-at-rest storage or automated backup; those claims require isolated PostgreSQL and release verification.




## Candidate ATS registry rollout contract

Migration `20261127053000_recruitos_candidate_registry.sql` creates tenant-scoped `candidates`, `candidate_skills`, `candidate_employments`, `candidate_education` and append-only `candidate_events`. The service-role-only `recruitos_record_candidate_registry` RPC composes the requirement/client/agreement/finance registry transaction and projects all candidate profiles/child rows in the same transaction. The Node workspace API invokes it when candidate profile data changes and fails closed if the RPC is unavailable.

The migration is unapplied. Run `supabase/ops/candidate_registry_preflight.sql` in disposable staging before applying it; the first subsequent candidate mutation projects the full compatibility candidate register (migration application does not backfill). `supabase/ops/candidate_registry_postflight.sql` checks RLS, direct grants, triggers, function grants and projection counts. Workspace JSON remains the read model. Candidate document relations, consent evidence ledger integration, submission/requirement foreign keys, recruiter/vendor foreign keys, relational search/pagination and Worker pipeline composition remain pending; see `docs/RecruitOS-Candidate-Registry-Persistence.md`.

## Invoice registry normalization rollout contract
The current invoice register remains in workspace_stores.payload.workspaceData.Invoices. The payment-allocation ledger currently stores tenant-local invoice_id and invoice-number snapshots without a relational invoice foreign key. Client IDs remain workspace references; no normalized client registry is claimed.

Before the next migration, run supabase/verification/invoice_registry_preflight.sql in a disposable non-production PostgreSQL project after its prerequisite tenant, bank-statement and payment-allocation migrations. The read-only preflight reports duplicate/missing invoice identities, client mapping warnings/conflicts, malformed issued tax snapshots, orphan/mismatched payment allocations and payment/client/currency inconsistencies. It emits only severity, issue code and counts.

The normalized target remains tenant-scoped clients, invoices, invoice_items and invoice_adjustments, with immutable financial snapshots and composite tenant-aware foreign keys. Payment allocations must reference normalized invoices before the relational read-side cutover. Do not backfill by company name alone, rewrite issued invoice facts, or infer missing tax values from current rates. The migration, projection, read model and PostgreSQL rollback/concurrency validation are still pending.


## Client CRM relational projection (2026-11-27)
Migration 20261127022000_recruitos_client_registry.sql adds tenant-scoped clients, client_contacts, client_activities and client_events. Every row uses tenant-aware keys and foreign keys; RLS is enabled and direct table access is revoked. The service-role-only recruitos_record_client_registry RPC compare-and-swaps the workspace and projects client profiles, contacts and append-only activity/event history in one transaction. It composes the existing collection-finance RPC in the same transaction whenever receipts or bank-statement imports change.

The Clients CRM UI continues to read the workspace compatibility snapshot; this is a write-side relational projection, not a relational read-side cutover. Existing clients and historical activities are projected on the first subsequent client, collection or bank-statement mutation. Legacy activity actors are marked legacy-import; new activity actor/time are stamped by the server. Client IDs and assigned client codes are immutable, client records are retained (mark Inactive instead of deleting), additional contacts are append-only, and client activity/event history is append-only.

The migration adds payments_client_fk as NOT VALID so existing payment rows are not silently rewritten or rejected during migration. Run supabase/verification/client_registry_preflight.sql first; resolve all blocker counts and manually review invoice client-ID and historical name-snapshot warnings without matching by company name. Validate the foreign key only after client projection/backfill is complete in a disposable non-production project. Owner/recruiter IDs remain tenant-local compatibility references until those registries are normalized; agreements, requirements and invoice foreign keys are not part of this migration.


## Agreement relational projection contract

The agreement registry migration creates a tenant-scoped write-side projection. `agreements.client_id` references `clients(tenant_id, client_id)`; monetary terms are stored as integer minor units and percentage rates as basis points. `agreement_versions` and `agreement_events` are append-only. The service-role-only `recruitos_record_agreement_registry` RPC composes the client CRM/collection-finance transaction and projects the agreement register in the same PostgreSQL transaction.

Workspace JSON remains the compatibility read model. Requirement write-side projection is implemented in the draft requirement registry increment; relational reads, legacy mapping, candidate-submission FK, invoice foreign keys and migration application are not complete until separately verified.
