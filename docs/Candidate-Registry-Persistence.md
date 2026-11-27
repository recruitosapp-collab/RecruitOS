# Candidate Profile Registry Persistence

Status: implementation committed on \`codex/core-candidate-profile-relational-ledger\`, stacked on the candidate submission pipeline branch. This is a write-side relational increment; it is not a production rollout.

## Scope

The candidate directory remains the workspace JSON compatibility read model. This increment adds a tenant-scoped relational projection for candidate profiles, skills, employment history, education history and field-name-only activity events.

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
6. Missing RPC/migration fails closed; stale snapshots return 409. Local Node JSON persistence remains a development compatibility path and is not transactionally equivalent.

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
- Relational read APIs, candidate search/pagination and read-side cutover remain pending.
- Candidate documents/private storage rows and normalized recruiter/vendor foreign keys are not included.
- Consent evidence still depends on the separate consent lifecycle/ledger PR chain (#65/#67); profile consent snapshots are not proof of consent.
- Local Node JSON storage is not equivalent to the Worker/Supabase transaction.
- Full repository Node tests, Vite build, oxlint and signed-in multi-role E2E remain release gates.

No production database, customer data, deployment or CI workflow is touched by this implementation.
# Candidate Profile Registry Persistence

Status: backend integration staged on `codex/candidate-registry-integration-20261127`, based on the Requirements Registry read branch. No production rollout.

The normalized profile write/read APIs are now connected to the PR #115 candidate submission, interview, placement and recruiter-incentive workflow branches. Candidate profile, submission and downstream interview/placement projections are sent through service-role-only RPCs. Composite wrapper RPCs keep the candidate projection and downstream writes in one PostgreSQL transaction, so a later conflict rolls back the candidate change.

The Candidate directory now uses the tenant-scoped paginated read API with recruiter/vendor filters and falls back to the workspace compatibility model only while the relational projection is incomplete. The app bootstrap still loads the full candidate array for detail/edit compatibility; a dedicated candidate detail/write API is required before that payload can be removed. Consent status/date are read-only in profile editing. Withdrawal is a separate server-stamped action that adds an append-only field-name event, blocks new submissions and cancels scheduled interviews. Consent capture still requires a verified evidence workflow and cannot be self-asserted. Historical FK validation, PostgreSQL replay, concurrency and multi-tenant E2E remain unverified.
