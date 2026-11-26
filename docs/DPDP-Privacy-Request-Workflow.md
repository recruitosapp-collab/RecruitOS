# RecruitOS privacy-request workflow foundation

Status: review-first domain helper plus proposed tenant-scoped relational persistence adapter/migration and contract tests. It is still not wired to an authenticated API, Worker route, management UI, or document-storage operation and must not be exposed as a production DPDP workflow. The migration is unapplied.

## Scope

The RecruitOS PRD calls for privacy management, consent, retention, audit logs and data export. The roadmap keeps DPDP workflows and export/restore evidence as release gates. The existing agency-owner workspace backup/export is not a verified, subject-scoped response to an individual privacy request.

This slice provides a provider-independent workflow for access, correction, erasure, consent-withdrawal and grievance requests. It does not claim legal compliance or hard-code a statutory response period. Privacy/legal reviewers must approve the notice, legal basis, response timeline, retention rules and reason-code catalogue before rollout. A due date is optional and supplied by an approved policy integration.

## Controls implemented

- Every request is tenant-bound and requires an authenticated actor with an explicit privacy permission. The owner capability bypasses individual permissions; other roles need the exact receive, verify, review, approve, fulfil, manage or legal-hold permission.
- Requester and subject identifiers, evidence references and source references must be opaque IDs. Unknown request fields, email-like references, free-text reason codes and personal-value fields are rejected.
- Identity verification is a prerequisite for review and approval. Authorised representatives must provide an authority reference and use signed-authority or manual-review verification.
- Request events are append-only at the domain-helper level and record actor, role, UTC timestamp, changed field names and bounded reason/evidence references. Summaries omit subject/requester references.
- Access export manifests are scoped to approved categories and contain record references only, never CV bytes or personal-data payloads. Encrypted delivery is required but payload creation and delivery are not implemented.
- Erasure plans classify every record as delete, redact or retain. Financial references and audit metadata cannot enter the default delete list. Legal holds block erasure planning/fulfilment and invalidate any previously approved erasure plan.
- Plan approval and fulfilment are separate explicit actions. The plan marks database and private-file mutation as false and requires human execution. No data is deleted by this helper.
- The proposed persistence layer stores only opaque subject/requester references and a bounded request payload in tenant-scoped `privacy_requests`; `privacy_request_events` is append-only, has RLS enabled, and denies direct browser/service-role table access. Server-only RPCs create a request with its initial event atomically, compare-and-swap transitions by version, and provide bounded list/get reads.
- The persistence RPC enforces immutable request scope, chronological transitions, one-time identity verification, event idempotency, legal-hold evidence and secure delivery mode metadata. Erasure fulfilment is explicitly rejected until erasure plans are persisted and separately approved.

## Durable persistence increment

The proposed migration `supabase/migrations/20261126183500_recruitos_privacy_request_persistence.sql` adds:

- Tenant-scoped `privacy_requests` with opaque subject/requester references, a bounded JSON payload, indexed status/date fields and an optimistic version.
- Tenant-scoped `privacy_request_events` with a composite tenant/request foreign key, unique tenant/event ID and an append-only UPDATE/DELETE trigger.
- RLS on both tables, direct table privileges revoked from `public`, `anon`, `authenticated` and `service_role`, and fixed-search-path SECURITY DEFINER RPCs granted only to `service_role`.
- Atomic request creation plus the initial event; versioned compare-and-swap transitions; idempotent event replay; bounded list summaries that omit subject/requester references; and authorized server-side get.
- Database-side immutable request scope, event changed-field/state-delta matching, one-time identity verification, event-type-specific evidence changes and legal-hold checks.

The server-only `server/privacyRequestStore.js` adapter exposes create, transition, get and bounded list operations. It binds every call to the configured tenant, keeps the service-role key in a closure, sends only RPC requests and does not expose the secret to callers. It is not imported by browser code and no authenticated API/Worker route calls it yet.

Identity-verification and fulfilment audit fields in the domain helper were corrected so `verificationMethod`, `fulfilmentAction` and `deliveryMode` are included in the append-only event's changed-field list.

**Deliberate blocker:** erasure-plan records and approval persistence are not implemented. The database RPC rejects erasure fulfilment even if a caller supplies an execution reference. Access fulfilment requires a secure delivery mode; this migration does not generate an export archive or deliver data.

### Verification evidence

- `server/privacyRequestStore.test.js`: 12/12 tests passed in an isolated Node.js 22.16.0 harness using a mocked Supabase RPC transport.
- `server/privacyRequestMigration.test.js`: 13 PostgreSQL migration contract tests added; they are committed but were not run against PostgreSQL in this environment.
- Fetched-source checks verified tenant keys/FK, RLS/revocations, append-only trigger, fixed search paths, atomic create, version CAS, idempotency, state-delta auditing, legal-hold/erasure guards, bounded PII-minimised listing and service-role grants.
- PostgreSQL syntax/execution, transaction rollback, two-session concurrency and cross-tenant isolation remain unverified. The migration has not been applied.

## Integration and release gates

1. Obtain legal/privacy approval for notice versioning, policy scope, reason codes, retention basis and response timelines.
2. **Partially implemented in this branch:** tenant-scoped `privacy_requests` and `privacy_request_events`, composite tenant/request foreign key, tenant-aware uniqueness, append-only trigger, RLS/direct-access revocation, service-role-only create/get/list and optimistic-version transition RPCs. Erasure-plan/item tables and atomic plan approval remain outstanding. The migration is not applied.
3. Add authenticated local API and Worker adapters that derive actor and tenant from the server session, not the request body. A server-only Supabase RPC adapter now exists as an isolated module; no route calls it yet.
4. Connect access manifests to tenant/subject-scoped field-level exports, encrypted private-file packaging and short-lived audited delivery.
5. Connect approved erasure plans to an idempotent human-approved cleanup executor with legal-hold checks, retained-record minimisation, private-file deletion and orphan recovery.
6. Add disposable-PostgreSQL concurrency, cross-tenant, retry, legal-hold and rollback tests plus signed-in browser tests.
7. Rehearse backup, access export and erasure in staging before production approval.

No migration, live storage operation, customer-data mutation or production deployment is part of this increment.
