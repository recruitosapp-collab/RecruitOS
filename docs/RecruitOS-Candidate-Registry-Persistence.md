# Candidate ATS relational registry

## Scope

This increment adds a tenant-scoped write-side projection for candidate profiles on top of the draft Client CRM, Agreement and Requirement registry stack. It does not claim that the ATS read model has moved off workspace JSON, and it does not normalize candidate submissions or interview records.

## Persistence model

Migration: `20261127053000_recruitos_candidate_registry.sql`

- `candidates`: tenant/candidate composite identity, immutable candidate code, profile/contact fields, recruiter/vendor attribution snapshots, ownership dates/status, consent/retention fields, source/profile snapshots and server actor/timestamps.
- `candidate_skills`: normalized, case-insensitive skill keys with stable display text and ordering.
- `candidate_employments`: ordered work-history entries. The original entered line is preserved in `details`; the first three middle-dot-separated segments are also projected as employer, role and period.
- `candidate_education`: ordered education entries. The original entered line is preserved in `details`; the first three middle-dot-separated segments are also projected as institution, qualification and year.
- `candidate_events`: append-only profile, consent, ownership and status events. Event payloads store changed field names and an opaque candidate ID/code, not changed PII values.

Every table has RLS enabled and direct access revoked from public, anon, authenticated and service_role. The service-role-only `recruitos_record_candidate_registry` RPC is the write boundary. It composes `recruitos_record_requirement_registry` inside the same PostgreSQL transaction, so client, agreement, requirement, linked finance, candidate profile, child rows, audit events and workspace compare-and-swap either commit together or roll back.

## Server behavior

The Node workspace API now:
1. validates candidate IDs, name/role, email/phone, status, skills, work/education limits, recruiter/vendor membership and active ownership dates;
2. rejects candidate deletion and candidate-code changes;
3. server-stamps candidate creation/update actor and time and replaces browser-authored new activity rows with a server-attributed activity; when the first candidate payload mutation causes relational projection, unchanged legacy profiles are stamped with `legacy-import` provenance so later edits cannot rewrite immutable creator attribution;
4. invokes the candidate registry RPC whenever candidate profile data changes;
5. routes other client/agreement/requirement/finance changes through the existing registry adapters when candidate profiles are unchanged;
6. returns validation errors as 400, known database conflicts as 409 and unavailable durable persistence as 503 without a JSON fallback.

Candidate email is indexed but intentionally not unique in this increment: the current ATS UI explicitly supports an operator-confirmed separate profile after a duplicate warning. Candidate-code and candidate-ID uniqueness remain enforced. A future duplicate merge/review workflow can introduce a stricter identity policy without silently rejecting the existing UI action.

## Rollout order

1. Review/merge the parent registry stack in order: PR #92 (Client CRM) → PR #96 (Agreement Registry) → PR #98 (Requirement Registry).
2. Apply their prerequisite migrations only in a disposable non-production PostgreSQL project.
3. Run `supabase/ops/candidate_registry_preflight.sql` with `--set=tenant_id=<UUID>`. It reports counts only; duplicate email groups are informational, while duplicate IDs/codes, missing identity/profile fields, invalid contact/consent/ownership references and inconsistent audit timestamps require reconciliation.
4. Apply `20261127053000_recruitos_candidate_registry.sql`.
5. Trigger one controlled candidate profile mutation in the disposable environment. The RPC projects all workspace candidates on that first mutation; migration application itself does not backfill.
6. Run `supabase/ops/candidate_registry_postflight.sql` and compare workspace/relational candidate counts.
7. Exercise rollback, concurrent workspace writes, duplicate IDs/codes, invalid ownership, consent-date immutability and append-only event behavior before any production release decision.

## Explicit blockers and follow-up

- Migration is committed but unapplied. No production database was touched.
- Workspace JSON remains the UI/read compatibility model; relational candidate search, pagination and read-side cutover are not included.
- Candidate document metadata/private-file references remain in the existing document subsystem; a normalized `candidate_documents` relation is not included.
- Dedicated candidate consent evidence/withdrawal event integration remains on its separate consent-ledger dependency; this increment records field-name-only candidate events and keeps consent fields guarded.
- Candidate submissions and pipeline events remain on the separate PR #70/#73 stack. This migration does not add submission-to-candidate or submission-to-requirement foreign keys because those relations are not ancestors of this branch. The two PR stacks must be reconciled before the FK and combined candidate/interview transaction cutover.
- Recruiter/vendor IDs are validated against the same workspace snapshot; normalized recruiter/vendor foreign keys await those registries.
- The current branch is based on PR #98. It does not modify Cloudflare routing or tenant-auth foundations. Worker-side candidate registry integration must be reconciled with the separate Worker candidate-pipeline/interview branch before release.

## Verification

Focused Node test files are added for validation, persistence argument binding, migration security contracts and server integration. Static source review is performed without dispatching or rerunning GitHub Actions. Full Node test runner, Vite build, oxlint, PostgreSQL execution and signed-in E2E remain intentionally deferred under the CI hold.
