# RecruitOS privacy-request workflow foundation

Status: the domain helper, Worker-only GET/POST/PATCH request API, tenant-scoped request/event tables and service-role RPCs are now in source behind `RECRUITOS_WORKER_PRIVACY_ROUTES_ENABLED`; both `RECRUITOS_PRIVACY_POLICY_VERSION` and `RECRUITOS_PRIVACY_NOTICE_VERSION` must also be configured server-side. The migration is not applied, the route is not deployed, and there is no privacy UI or Node/Render compatibility endpoint. Fulfilment remains fail-closed with HTTP 501 until the real consent, access, correction and erasure executors are connected. This is not yet a production DPDP workflow.

## Scope

The RecruitOS PRD calls for privacy management, consent, retention, audit logs and data export. The roadmap keeps DPDP workflows and export/restore evidence as release gates. The existing agency-owner workspace backup/export is not a verified, subject-scoped response to an individual privacy request.

This slice provides a provider-independent workflow for access, correction, erasure, consent-withdrawal and grievance requests. It does not claim legal compliance or hard-code a statutory response period. Privacy/legal reviewers must approve the notice, legal basis, response timeline, retention rules and reason-code catalogue before rollout. A due date is optional and supplied by an approved policy integration.

## Controls implemented

- Every request is tenant-bound and requires a durable Worker session. The tenant is injected from the Worker request context, never accepted from the browser. POST/PATCH also require an exact same-origin `Origin` header. POST requires an `Idempotency-Key` header; the Worker hashes the normalized request with SHA-256, and the tenant-scoped unique key returns the original request on an exact retry or HTTP 409 when reused for different content. Candidate editors may receive a request and Candidate readers may see summaries; only the workspace owner may view event evidence history or verify, review, approve, reject, cancel or manage legal holds in this first role mapping.
- Requester and subject identifiers, evidence references and source references must be opaque IDs. Unknown request fields, email-like references, free-text reason codes and personal-value fields are rejected. The browser cannot choose request IDs, tenant IDs, policy/notice versions, status or received/due timestamps; versions come from Worker bindings and dueAt remains null until an approved policy integration supplies it.
- Identity verification is a prerequisite for review and approval. Authorised representatives must provide an authority reference and use signed-authority or manual-review verification.
- Request events are stored in a separate append-only `privacy_request_events` table and record actor, role, UTC timestamp, changed field names and bounded reason/evidence references. The request payload and event append are committed by one RPC with expected timestamp/event-count concurrency checks. API summaries omit subject/requester references.
- Access export manifests are scoped to approved categories and contain record references only, never CV bytes or personal-data payloads. Encrypted delivery is required but payload creation and delivery are not implemented.
- Erasure plans classify every record as delete, redact or retain. Financial references and audit metadata cannot enter the default delete list. Legal holds block erasure planning/fulfilment and invalidate any previously approved erasure plan.
- Plan approval and fulfilment are separate explicit actions. The plan marks database and private-file mutation as false and requires human execution. The API currently blocks all fulfilment with HTTP 501; in particular, a consent-withdrawal request cannot be marked fulfilled until candidate consent status and linked-CV review state are changed atomically by a dedicated executor.

## Integration and release gates

1. Obtain legal/privacy approval for notice versioning, policy scope, reason codes, retention basis and response timelines.
2. [x] Add tenant-scoped `privacy_requests` (including unique `(tenant_id, idempotency_key)` and immutable SHA-256 request fingerprint) and `privacy_request_events` tables, composite tenant/request keys, append-only event trigger, RLS and service-role-only RPCs. Migration `20261128070000_recruitos_privacy_request_worker_api.sql` is source-only and unapplied.
3. [x] Add authenticated Worker GET/POST/PATCH adapters that derive actor and tenant from the durable session and Worker tenant binding. The route is Worker-only and never falls through to the Render upstream; its flag is disabled by default.
4. [ ] Add Node compatibility only if it can remain Worker-first without introducing a Render-dependent path; add the privacy request UI and owner workflow.
5. [ ] Connect consent-withdrawal fulfilment to an atomic candidate consent/evidence/CV-retention RPC. Until then, fulfilment is HTTP 501 and no request can be marked fulfilled through this API.
6. [ ] Connect access manifests to tenant/subject-scoped field-level exports, encrypted private-file packaging and short-lived audited delivery.
7. [ ] Connect approved erasure plans to an idempotent human-approved cleanup executor with legal-hold checks, retained-record minimisation, private-file deletion and orphan recovery.
8. [ ] Add disposable-PostgreSQL concurrency, cross-tenant, retry, legal-hold and rollback tests plus signed-in Worker tests.
9. [ ] Rehearse access export and erasure in staging before production approval.

No migration was applied, no live storage operation or customer-data mutation occurred, and no production deployment was made in this increment.
