# Candidate Registry Consolidation

Status: backend integration staged on `codex/candidate-registry-integration-20261127`, based on the Requirements Registry read branch. No production rollout.

## Integrated dependencies

- PR #115 consolidation supplies the tenant model (`agencies`, `workspace_stores`, `workspace_memberships`) and existing candidate submission, interview, placement and recruiter-incentive workflows.
- Candidate profile registry migration `20261127060000` is ported from the candidate profile branch and adds normalized candidate, skill, employment, education and append-only event tables.
- Candidate read migration `20261127065000` adds the tenant-scoped candidate list RPC and stable, bounded pagination.
- Requirements Registry read migration `20261127070000` remains unchanged.
- Candidate workflow composition migration `20261127072000` adds atomic candidate+interview and candidate+placement RPCs.

## Tenant and consent controls

- Node and Worker read endpoints authenticate the actor, enforce Candidates role permission and plan entitlement, and derive tenant ID from server-side session/configuration only.
- Database RPCs are service-role-only; profile tables have RLS enabled and direct table grants revoked.
- Candidate/submission and candidate/pipeline-event composite foreign keys are added NOT VALID. New writes are checked; historical rows require reconciliation before validation.
- Candidate IDs, record codes and creation attribution are immutable; candidate event rows are append-only.
- Profile edits cannot self-assert consent capture or withdrawal. Consent evidence remains server-mediated. Submission lifecycle still rejects unconsented candidates and preserves duplicate/conflict protections.
- Recruiter/vendor attribution must resolve uniquely to active records in the same workspace; source/vendor attribution is immutable after submission.

## Atomic workflow composition

The original candidate workflow RPC writes the normalized candidate projection and, when present, the candidate submission/pipeline delta. New wrapper RPCs then call the existing interview or placement workflow against the just-written workspace snapshot, with an empty second audit/pipeline delta. The wrapper uses a PL/pgSQL exception subtransaction so a downstream conflict rolls back the preceding candidate write instead of leaving partial state.

## Migration order

1. Existing PR #115 platform prerequisites and candidate pipeline migration.
2. Existing interview, placement and recruiter-incentive migrations.
3. Existing PR #125 Core CRM/Agreement/Requirement chain.
4. `20261127060000_recruitos_candidate_registry.sql`.
5. `20261127065000_recruitos_candidate_registry_read_api.sql`.
6. `20261127070000_recruitos_requirement_registry_read_api.sql`.
7. `20261127072000_recruitos_candidate_workflow_composition.sql`.

The composition migration preflights all required parent functions and fails closed if any are missing.

## Validation still required

Run the Node test files, parse/replay migrations in a disposable PostgreSQL instance, inspect EXPLAIN plans, exercise two-tenant read/write isolation and concurrency, and run signed-in browser tests. Do not apply to shared/production Supabase. Candidate directory UI now uses server-side search, recruiter/vendor filters and pagination. The legacy workspace JSON read model is used only while the relational projection is incomplete. The application bootstrap still includes the full workspace candidate array for detail/edit compatibility, so payload reduction requires a separate candidate detail/write API cutover. Browser E2E remains unverified; the consent-capture evidence workflow and its UI remain follow-up work.
