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

## Integration and release gates

1. Obtain legal/privacy approval for notice versioning, policy scope, reason codes, retention basis and response timelines.
2. **Partially implemented in this branch:** tenant-scoped `privacy_requests` and `privacy_request_events`, composite tenant/request foreign key, tenant-aware uniqueness, append-only trigger, RLS/direct-access revocation, service-role-only create/get/list and optimistic-version transition RPCs. Erasure-plan/item tables and atomic plan approval remain outstanding. The migration is not applied.
3. Add authenticated local API and Worker adapters that derive actor and tenant from the server session, not the request body. A server-only Supabase RPC adapter now exists as an isolated module; no route calls it yet.
4. Connect access manifests to tenant/subject-scoped field-level exports, encrypted private-file packaging and short-lived audited delivery.
5. Connect approved erasure plans to an idempotent human-approved cleanup executor with legal-hold checks, retained-record minimisation, private-file deletion and orphan recovery.
6. Add disposable-PostgreSQL concurrency, cross-tenant, retry, legal-hold and rollback tests plus signed-in browser tests.
7. Rehearse backup, access export and erasure in staging before production approval.

No migration, live storage operation, customer-data mutation or production deployment is part of this increment.
