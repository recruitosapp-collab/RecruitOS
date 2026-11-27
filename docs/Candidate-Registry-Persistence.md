# Candidate Profile Registry Persistence

Status: implementation committed on \`codex/core-candidate-profile-relational-ledger\`, stacked on the candidate submission pipeline branch. This is a write-side relational increment; it is not a production rollout.

## Scope

The candidate directory now uses a permission-checked, server-paginated read contract. It reads the tenant-scoped relational projection for candidate profiles, skills, employment history and education history when the candidate ID set exactly matches the workspace snapshot. While the projection is incomplete, the API falls back to the full workspace compatibility register so legacy candidates are never silently hidden. The relational tables remain the durable write-side source.

## Tables

- \`candidates\`: immutable tenant/candidate key, unique generated code, unique normalized email, name, role, contacts, location, experience text, source/status, recruiter/vendor attribution, consent/retention compatibility snapshot, full profile snapshot, review flag and server-owned create/update metadata.
- \`candidate_skills\`: normalized unique skill keys and display labels.
- \`candidate_employments\` and \`candidate_education\`: ordered legacy text entries under a composite tenant/candidate foreign key.
- \`candidate_events\`: append-only create/update event ledger with changed field names only, actor and UTC time.

The migration adds composite candidate foreign keys to \`submissions\` and \`pipeline_events\` as NOT VALID. New rows are checked immediately; historical rows are not declared valid until preflight and reconciliation finish.

## Request lifecycle

1. The workspace API merges role-authorized fields and runs the existing replacement, offer, submission and interview lifecycle validators.
2. \`applyCandidateRegistryLifecycle\` validates candidate identity, code, email/phone, status, bounded skills/history and workspace-local recruiter/vendor references. It ignores client-supplied activity and audit metadata, then stamps the actor, time and activity event.
3. The candidate projection builder emits candidate, skill, employment, education and field-name-only event rows.
4. Node cloud persistence and the tenant Worker adapter call \`recruitos_record_candidate_workflow\`.
5. The RPC locks the tenant/workspace, compare-and-swaps the expected snapshot, writes candidate rows and child rows, appends candidate events, and invokes the existing candidate-pipeline RPC in the same PostgreSQL transaction when pipeline events are present. A pipeline failure rolls back the candidate projection too.
6. Missing write RPC/migration fails closed; stale snapshots return 409. Local Node JSON persistence remains a development compatibility path and is not transactionally equivalent.

## Paginated read contract

The authenticated API exposes `GET /api/workspace?view=candidates&q=...&status=...&recruiterId=...&vendorId=...&page=1&pageSize=25`. The Node and Worker implementations require Candidates read permission and enforce the Candidates plan entitlement before calling the service-role-only `recruitos_list_candidate_registry` RPC. The tenant ID comes from server configuration/resolved Worker context, never from query parameters. The RPC takes a shared lock on the tenant agency row, matching the candidate workflow writer's update lock, so projection readiness and the returned page cannot straddle a concurrent candidate commit.

- Search text is trimmed and limited to 120 characters.
- Status is restricted to the candidate registry status set.
- Recruiter/vendor filters are bounded tenant-local IDs.
- Page size is 1–50; offset is bounded; order is `created_at DESC NULLS LAST, candidate_record_id ASC`.
- The response contains summary fields only; profile detail and workflow writes continue through the existing authenticated workspace lifecycle.
- The RPC checks exact candidate ID-set coverage against the workspace snapshot. If incomplete, it returns a compatibility marker and the API filters/paginates the workspace snapshot instead of serving a partial relational register. The SECURITY DEFINER function uses `search_path = pg_catalog, pg_temp` and fully qualified application objects.
- The ATS directory consumes this API with search plus status, recruiter and vendor selectors; changing any filter resets pagination to page one and requests a fresh server page. It shows loading, retry and empty states. The broader workspace compatibility payload remains for other modules until their read-side cutovers.

## Validation and audit rules

- Candidate IDs and established record codes cannot be changed or reused.
- New candidate record codes use the \`CND-\` prefix.
- Email is normalized to lowercase and unique within a tenant; legacy duplicate/invalid contacts are projected with normalized keys withheld and \`needs_review=true\`.
- Phone values are normalized to 7–15 digits when valid.
- Skills are deduplicated case-insensitively; skills, work history and education are bounded.
- Recruiter and vendor references must resolve in the current tenant workspace; new assignments must be active.
- Vendor/source attribution cannot change after a candidate has a requirement submission; submission-level recruiter/vendor snapshots remain independently immutable.
- Candidate profile events contain field names, not before/after PII values. Client-supplied activities and created/updated metadata are ignored.
- Candidate rows cannot be deleted or re-keyed; profile removal is not exposed by the current UI.
- Profile editing cannot assert captured or withdrawn consent. Consent status/date remain read-only compatibility snapshots until the server-mediated consent workflow and append-only evidence ledger in PRs #65/#67 are integrated.

## Legacy rollout

Run \`supabase/verification/candidate_registry_preflight.sql\` in a disposable non-production database before applying the migration. Reconcile missing IDs/names, duplicate candidate IDs/codes/emails, invalid contacts, captured-consent dates and orphan submission/pipeline references. Apply the migration only after the candidate pipeline migration. Then run \`candidate_registry_postflight.sql\`, test rollback/concurrency/idempotent replay, backfill/reconcile historical candidate rows and only then validate the two candidate foreign keys.

## Explicit gaps

- The migration is not applied to any database; PostgreSQL runtime/rollback tests remain pending.
- The paginated relational read API and ATS search/pagination are implemented. Full relational read-side cutover remains gated on legacy ID-set reconciliation; the API deliberately uses the workspace compatibility register while the projection is incomplete.
- Candidate documents/private storage rows and normalized recruiter/vendor foreign keys are not included.
- Consent evidence still depends on the separate consent lifecycle/ledger PR chain (#65/#67); profile consent snapshots are not proof of consent.
- Local Node JSON storage is not equivalent to the Worker/Supabase transaction.
- Full repository Node tests, Vite build, oxlint and signed-in multi-role E2E remain release gates.

No production database, customer data, deployment or CI workflow is touched by this implementation.


## Consolidated branch integration notes

- This implementation is layered on PR #128 / PR #125 / PR #115; the candidate registry migration follows the consolidated candidate-pipeline migration and the read migration follows the profile migration.
- Apply `20261127071000_recruitos_candidate_registry_search_security.sql` only after the profile and read migrations. It adds the GIN search indexes, replaces the read predicate with indexed full-text search, pins all candidate SECURITY DEFINER/trigger function search paths and removes direct execution from application roles.
- The candidate write adapter sends candidate profile rows, child rows, profile events and submission/pipeline events to one service-role-only RPC. Candidate profile changes mixed with interview/placement/incentive changes return HTTP 409 until a combined transaction exists; save the candidate profile first, then record the interview or placement action.
- The existing PR #115 interview lifecycle remains authoritative for dated consent, schedule overlap, interviewer conflict and immutable interview outcomes. Candidate profile consent snapshots remain read-only until the separate candidate evidence-ledger chain (#65/#67) is integrated.
- Before merge, run the preflight SQL in a disposable database, apply the ordered migrations there, run both postflight scripts, reconcile legacy candidate IDs/duplicates/orphan submission references, validate the foreign keys, then run rollback/replay and two-tenant tests. No shared or production database has been modified.


- Candidate profile consent status/date are read-only in the UI and preserved from the existing workspace snapshot. There is no client-side consent capture/withdrawal action while the evidence ledger (#65/#67) is pending. Candidate submissions continue to require an existing dated captured-consent snapshot, but that snapshot alone is not evidence and must not be treated as the completed consent workflow.
- Retention review dates remain separately validated. Consent-linked CV retention status is not changed by client-side profile editing.
