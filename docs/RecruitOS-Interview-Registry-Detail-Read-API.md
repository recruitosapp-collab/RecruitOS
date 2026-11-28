# RecruitOS Public API v1 — Interview Detail Read

## Endpoint

GET /api/v1/interviews/{id}

The endpoint uses the tenant-scoped recruitos_get_interview_registry_record(uuid,text,boolean) RPC when the complete relational interview projection reconciles with the tenant workspace snapshot.

## Authorization and privacy

- Requires interviews:read, an active workspace role with the Interviews module, and the current plan entitlement when plan enforcement is enabled.
- Candidate name is returned only when the same verified API credential has candidates:read and candidates:pii:read and the current workspace role and plan permit the Candidates module. The Worker passes the boolean to the database RPC; the RPC omits the candidate-name key when the scope is absent.
- Candidate ID and candidate code remain available without candidate PII scope.
- Feedback, meeting link, interviewer and schedule are interview-module data. Candidate email, phone, location, resume bytes, private document keys, actor IDs, event snapshots and free-form history reasons are not returned.
- Tenant ID comes only from the verified bearer credential and immutable Worker tenant-store closure. No query/header tenant selector is accepted.

## Response

The item contains interview ID/reference, candidate/requirement/client IDs, role, round, local date/time/time zone, UTC interval, duration, interview type, interviewer, meeting link, status, outcome, feedback, follow-up date, cancellation reason, created/updated timestamps and up to 50 recent metadata-only history events.

History events contain only event ID, action, changed field names and timestamp. They do not contain actor identifiers/names, from/to snapshots or free-form reason text.

## Relational consistency

The RPC:
- Locks the agency and workspace snapshot for a consistent read.
- Reconciles the complete workspace interview ID set against public.interviews.
- Compares every persisted interview scalar field with its source snapshot.
- Reconciles every workspace history event against append-only public.interview_events, including event identity, action, changed fields, snapshots, actor provenance and timestamp.
- Returns one bounded record only after all checks pass.
- Returns an empty projection_ready=false marker for an incomplete projection; only that marker permits a complete same-tenant compatibility fallback.
- Raises on database/configuration errors; the Worker returns HTTP 503 without fallback.

Migration: supabase/migrations/20261129010000_recruitos_interview_registry_detail_read.sql.

Read-only preflight/postflight scripts are in supabase/verification/. The rollback script is explicitly for disposable staging only.

## Validation still required

The migration is source-only and has not been applied. Run the new focused Node tests and full repository test/build/lint suite, then replay the ordered interview lifecycle/read migrations in disposable PostgreSQL. Verify query plans, complete/incomplete projection behavior, event-history reconciliation, rollback, concurrency and signed-in two-tenant Cloudflare Worker E2E before enabling any public API or webhook production flag.
