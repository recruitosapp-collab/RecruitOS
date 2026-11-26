# RecruitOS DPDP Privacy Request API

Status: owner-only authenticated local API and management UI are implemented on a draft branch. Privacy-role permission mapping, encrypted export delivery and fulfilment executors are not released.

## Routes

All routes require an active RecruitOS session and the workspace owner account.

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/privacy/requests?status=&limit=25&offset=0` | PII-minimised queue page |
| POST | `/api/privacy/requests` | Receive a new privacy request |
| GET | `/api/privacy/requests/:requestId` | Read one request and its append-only events |
| POST | `/api/privacy/requests/:requestId/transition` | Apply one review-state transition |

Pagination is bounded to 1–100 records and offsets 0–100000. Supported status filters are `received`, `awaiting_clarification`, `in_review`, `approved`, `rejected`, `cancelled` and `fulfilled`.

## Request intake

The server supplies `tenantId` and `createdBy`; clients cannot override either. Accepted input fields are:

- `id` (optional opaque idempotency reference)
- `subjectRef` and `requesterRef` (opaque internal references only)
- `requesterType`, `authorityEvidenceRef`
- `requestType`, `channel`, `requestedCategories`
- `policyVersion`, `privacyNoticeVersion`
- `sourceReference`, `dueAt`, `reasonCode`

Do not send names, email addresses, phone numbers, CV text, identity documents or other direct personal data in reference fields. The domain and database reject email-shaped and long numeric references.

## Review transitions

Every transition requires `expectedVersion`. The API reads the current durable record, checks the caller's version, applies the domain state machine and submits the next state plus exactly one event through the atomic Supabase RPC. A stale version returns HTTP 409 and cannot overwrite another reviewer's change.

Supported commands are identity verification/failure, review start, clarification, approval, rejection, cancellation, and legal-hold placement/release. All are workspace-owner-only in this first integration. Custom privacy-role permissions are not yet mapped to the role editor.

Fulfilment commands are deliberately rejected with `PRIVACY_FULFILMENT_NOT_READY`. An approved request is not evidence that an export was delivered, a correction was applied, consent was withdrawn in every source, or data was erased. Do not mark a request fulfilled manually through this API.

## Persistence and configuration

The server-only adapter uses:

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`
- `RECRUITOS_TENANT_ID`

The service-role key remains in the Node server process. The browser never receives it. The privacy migration `20261126183500_recruitos_privacy_request_persistence.sql` must be reviewed and applied to an isolated disposable database before these endpoints can operate. If cloud persistence is not configured or the RPCs are unavailable, the API returns HTTP 503 and does not fall back to volatile or local-file storage.

The migration is not applied by this change. No production/shared database or Worker deployment is part of this work. The routes are currently mounted in the local Node API only; Worker API integration is separate.

## Security and release limits

- Tenant identity comes from the server's configured tenant context, never a client header or request body.
- Every route requires an active session and workspace owner.
- The list RPC omits subject/requester references; detail is owner-only and exposes only opaque references and review evidence.
- Event history is persisted by the append-only database event table.
- Origin checks and same-site session cookies remain enforced by the existing API shell.
- Request bodies are limited to 32 KB.
- No export archive, download URL, document deletion, redaction executor or external notification is performed.
- The migration and RPC contract require PostgreSQL execution, tenant-concurrency tests and rollback verification before release.

## Tests

`server/privacyRequestApi.test.js` covers authentication, owner-only access, fail-closed persistence, server-side tenant injection, PII-shaped reference rejection, pagination, PII-minimised list responses, tenant-bound detail, optimistic-version conflicts, disabled fulfilment and unknown paths.

Run the focused test with:

```sh
node --test server/privacyRequestApi.test.js
```

The repository-wide CI workflows are intentionally deferred under the current runner-quota hold.


## Management UI

The owner-only Privacy Requests page is mounted as a dedicated workspace navigation item.

- Register a request using opaque subject/requester references, an approved policy version and an approved privacy-notice version; the UI does not prefill legal version values.
- Filter the bounded queue by status, search and filter due dates within the currently loaded page, and navigate 25 records at a time.
- Open an owner-authorised detail view for opaque references, request scope, identity evidence references, legal-hold state and append-only event history.
- Apply identity verification/failure, review start, clarification, approval, rejection, cancellation and legal-hold actions using the current optimistic version.
- On HTTP 409, refresh the record and require the reviewer to re-check the current state before retrying.
- Fulfilment remains visibly disabled. The UI does not download exports, modify candidate records, propagate consent withdrawal or delete private files.

The management UI is not evidence of DPDP legal compliance. Notice/policy identifiers and operational response rules require privacy/legal approval.
