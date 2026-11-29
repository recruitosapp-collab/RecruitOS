# Recruiter and Vendor Normalized Ownership

Status: source implementation only; migration is not applied to any shared or production database.

## Purpose

Recruiter and Vendor list/detail reads previously used bounded projections from the tenant workspace JSONB document. This increment introduces tenant-scoped relational master projections and database-enforced assignment references while preserving the workspace document as the current write compatibility contract.

## Relational model

- public.recruiters: tenant + recruiter source ID, recruiter code, status, specialties, target, timestamps, source digest and archive metadata.
- public.vendors: tenant + vendor source ID, vendor code, company name, status, specialty, commission percentage, timestamps, source digest and archive metadata.
- public.recruitos_partner_registry_state: per-tenant projection readiness, source updated_at and source payload digest.

The master projections deliberately exclude recruiter contact details, vendor contact details, GSTIN, billing addresses, private notes and arbitrary nested JSON. Recruiter targets retain their original JSON scalar type. Vendor commission percentage is stored as an unconstrained-precision numeric bounded to 0–100.

Source IDs remain text to preserve existing workspace identifiers. Tenant is part of each primary key and every assignment foreign key. Removed partner rows are soft-archived rather than deleted so historical candidate, submission, placement and incentive attribution remains valid.

## Assignment integrity

Stored generated columns normalize legacy whitespace/empty references without rewriting immutable source IDs. Composite tenant foreign keys now cover:

- Candidates → Recruiter and Vendor.
- Submissions → Recruiter and Vendor.
- Placements → Recruiter and Vendor.
- Requirements → Recruiter.
- Recruiter incentives and incentive events → Recruiter.

A database trigger rejects a new or changed assignment to an archived partner. Unchanged historical attribution remains valid when a partner is later archived. Existing orphan references are preserved as non-public legacy_reference tombstones before foreign keys are validated.

## Transactional synchronization

An AFTER INSERT/UPDATE trigger on the tenant workspace_stores row synchronizes both partner arrays in the same PostgreSQL transaction as the workspace write. The complete source arrays are checked for unique IDs/codes, bounded field types and valid timestamps before any partner rows are changed.

- Valid arrays upsert the relational projections and archive rows removed from the source register.
- Missing, incomplete or malformed arrays set projection_ready=false; they do not publish a partial relational projection.
- The list/detail RPC verifies the state watermark and source payload digest while holding the tenant workspace row lock.
- A not-ready marker permits only the existing complete same-tenant compatibility fallback. RPC errors or malformed projections remain fail-closed.

## Public API v1

The Worker adapter now calls:

- recruitos_list_partner_registry(uuid,text,text,text,integer,integer)
- recruitos_get_partner_registry_record(uuid,text,text)

The response retains the existing allowlisted Public API fields and pagination contract. Detail normalization additionally verifies that the returned ID equals the requested ID. Archived rows are not exposed by list/detail APIs.

## Migration and acceptance

Migration: 20261129150000_recruitos_normalized_partner_ownership.sql. It takes SHARE ROW EXCLUSIVE locks on workspace_stores and the normalized assignment tables across backfill and foreign-key/trigger installation so concurrent source or assignment writes cannot land between the snapshot copy and integrity constraints. Schedule this only in a controlled disposable staging window and review lock duration before any production proposal.

Read-only preflight/postflight and a disposable-staging-only rollback script are under supabase/verification/.

Before merge or deployment:
1. Reconcile the complete parent migration ancestry.
2. Apply in a disposable, isolated PostgreSQL/Supabase project only.
3. Verify backfill counts without selecting PII.
4. Validate every composite foreign key and the archived-assignment guard.
5. Test workspace-first and partner-write-first transaction orderings.
6. Test two tenants with identical source IDs and codes.
7. Revert the Worker adapter before running the guarded rollback.

No production migration, production partner data read, API key creation or deployment is part of this source change.
