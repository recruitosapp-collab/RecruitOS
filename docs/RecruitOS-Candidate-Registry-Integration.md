# RecruitOS Candidate Registry Integration

Status: source implementation in a Draft PR; no database migration has been applied.

## Dependency baseline

This increment is based on PR #128, which descends from PR #125 and the PR #115 consolidation. It reuses the PR #115 candidate submission/pipeline, interview, placement, offer and replacement workflow RPCs rather than copying older PR #70 route implementations.

Required migration order:
1. PR #115 tenant/session and candidate pipeline migrations.
2. PR #125 Client CRM, Agreement, Requirement and registry security migrations.
3. PR #128 Requirement Registry read migration.
4. `20261127110000_recruitos_candidate_registry.sql`.
5. `20261127111000_recruitos_candidate_registry_read_api.sql`.

## Write model

Candidate profile validation runs in both Node and Worker workspace PUT handlers before persistence. A SECURITY DEFINER trigger on the tenant's `workspace_stores` row where `store_key = 'workspace'` synchronizes candidate profiles in the same PostgreSQL transaction as existing writes. This includes workspace saves and existing candidate pipeline, interview, placement and replacement RPCs. It avoids a second non-atomic candidate write after a recruitment workflow has committed.

The trigger upserts candidate identity/profile fields while preserving original candidate code and creation attribution; reconciles skills, work history and education; and inserts server-stamped profile activity as append-only, field-name-only events. It never deletes candidate records or candidate events.

Candidate lifecycle validation preserves existing protections: captured consent evidence cannot be self-asserted or edited in the profile form; an authorized one-way withdrawal is server-stamped with actor/time and cannot be re-enabled without new verified evidence, recruiter/vendor links must resolve uniquely to active workspace records, vendor-sourced candidates require an active vendor, candidate record codes are immutable, duplicate candidate email/code conflicts return 409, and vendor/source attribution cannot change after a requirement submission.

## Read model

The candidate registry RPC is service-role-only and takes tenant ID from the server-side tenant context. Node and Worker routes authenticate the actor and enforce Candidates read permission and plan entitlement before calling it. Search/filter inputs and pagination are bounded. Ordering is stable by creation time and candidate ID. If the candidate table does not exactly match the workspace candidate ID set, the API returns a compatibility page from that tenant's workspace snapshot instead of silently hiding legacy records.

## Foreign-key rollout

The migration adds composite `(tenant_id, candidate_record_id)` foreign keys from `submissions` and `pipeline_events` to `candidates` as `NOT VALID`. Existing orphan rows remain available for reconciliation; new/updated writes are checked. Run the read-only preflight first, reconcile orphan candidate references, then run postflight. Validate constraints only after the reconciliation report is clean.

A submission-to-requirement FK is intentionally deferred: PR #98's relational requirement write-side adapter has not yet been integrated into the PR #115 consolidation, so some valid requirement references may still exist only in the workspace compatibility snapshot.

## Validation instructions

On a disposable non-production PostgreSQL database only:
1. Apply prerequisite migrations in the order above.
2. Run `supabase/verification/candidate_registry_preflight.sql`; resolve duplicate IDs, codes/emails, missing names/codes, invalid consent states and orphan candidate references.
3. Apply the candidate registry migration and then the candidate read API migration.
4. Run `supabase/verification/candidate_registry_postflight.sql` and `candidate_registry_read_postflight.sql`.
5. Exercise two tenants with overlapping candidate IDs, profile edits, pipeline stage changes, interview outcomes and placement updates. Confirm the trigger changes only the tenant row, profile events remain append-only, and candidate foreign keys reject new orphan submissions.
6. Run the focused Node tests. GitHub Actions are intentionally deferred; do not dispatch or rerun workflows.

Unverified: PostgreSQL parser/runtime, migration replay/rollback, query plans, lock/concurrency behavior, RLS/grant runtime, signed-in two-tenant E2E and browser UI cutover.
