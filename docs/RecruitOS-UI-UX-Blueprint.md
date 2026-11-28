# RecruitOS UI/UX Blueprint

Status: implementation blueprint based on PRD v1.0 and the owner-managed role hierarchy update.

## Global shell

- Left navigation follows role permissions and highlights the current module. Owner has workspace switcher, team hierarchy and role setup in Settings.
- Top bar provides global search, notifications, user profile and sign out. Preserve current route on refresh and make every view responsive.
- Shared patterns: compact KPI cards, searchable/filterable table, inline row actions, related-record drawer/tabs, accessible forms, empty/loading/error states, confirmation for destructive actions.
- Currency and dates follow agency settings. Generated identifiers remain editable where the PRD requires it, with uniqueness validation.

## Screens and primary flows

| Module | Screens and core flow |
| --- | --- |
| Dashboard | KPI overview; date range; client, recruiter and finance snapshots; drill from each metric to the matching filtered register |
| Client CRM | Compact client register → client detail with Overview, Contacts, Activity, Requirements, Agreements, Invoices, Documents; create lead → track pipeline → convert to client |
| Agreements | Agreement register → client-mapped create/upload/view/edit/version; commercial terms and approval/renewal history |
| Requirements | Searchable, filterable and paginated requirement register; filter by status, priority, client, recruiter, account manager and due-date range; detail view; create from client; assign recruiter/account manager; track TAT and linked candidates, interviews and placements. API permission checks, loading/error/empty/retry states and deterministic ordering are required; relational read cutover waits for exact legacy reconciliation. |
| Candidates | Searchable ATS register → profile, consent, resume, skills, employment/education, activity, submissions and duplicate review |
| Interviews | Calendar/list with conflict-aware slot selection, round detail, interviewer/meeting info, feedback, consent-aware cancellation, reschedule history and follow-up queue |
| Placements | Searchable, filterable and paginated offer/joining register with filters for status, replacement-case status, candidate, client, requirement, recruiter, vendor and offer/join date range; stable ordering; required/optional document checklist, progress counter, completion actor/time and required-document gate before joining; recruiter attribution, fee and replacement guarantee lifecycle with immutable joined terms and append-only case history. |
| Invoices | Register with auto-number, editable line items and multiple candidates, client/agreement mapping, GST/TDS, approval, PDF and status history |
| Collections | Client/invoice ageing, partial payment allocation, receipts, follow-up owner/notes, reconciliation and overdue actions |
| Recruiters | Team profile, owned requirements/candidates, workload, goals and performance breakdown; placement-linked incentive drafts, approval/payment status and event history |
| Vendors | Vendor register/detail, agreements, submissions, commission, invoices/payouts and performance |
| Reports | KPI reports with dates/filters and CSV export; dashboard totals link back to source rows |
| Documents | Templates, edit/upload/view/delete, linked entity, version and Word/PDF export; access follows record permissions |
| Settings | Agency/legal/billing defaults; owner-managed role matrix; interactive reporting hierarchy; member add/disable/role/supervisor assignment; audit and export controls |
| AI workspace | Resume parsing from pasted text or PDF/DOCX/TXT upload, editable extraction preview with warnings, JD drafting, matching and email drafts as reviewable suggestions with source links and accept/reject actions |

## Owner-managed roles and hierarchy

- Team view is a navigable org tree: owner → managers → direct reports, with a compact table fallback for large teams.
- Each team member shows name, role, manager, active status, and workload. Owner can assign a manager and role; prevent self-reporting, cycles, last-owner removal and accidental lockout.
- Role editor lists built-in and custom roles. Owner can create/rename/retire roles and toggle module/action permissions. Show a read-only permission preview before saving.
- Effective permissions are enforced by the API. UI filtering is a convenience, never the only security boundary.

## Shared record UX

- Candidate selection uses searchable checklists with unique ID, email and role to distinguish duplicate names; invoices support many candidate line items and totals.
- Agreement terms auto-fill requirement/invoice defaults but preserve an audited, permission-checked manual override.
- Related records open in the same context so users do not have to find documents in a separate bottom-of-page section.
- Every create/edit/upload flow clearly identifies which client, candidate, vendor or invoice the record will be linked to before save.

## Accessibility and responsive behavior

Keyboard-operable menus/dialogs, visible focus, labels and validation messages; do not encode status by color alone. On narrow screens, turn wide registers into compact cards or horizontally scrollable tables without hiding key actions.


## Candidate ATS registry read-side (2026-11-27)

- Candidate Directory uses the tenant-scoped `view=candidates` endpoint with search, status, recruiter and vendor filters and stable server pagination (25 rows by default).
- Filter changes reset to page one. The list shows loading, refresh, empty, retry and safe unavailable states; profile detail/edit continues to use the authorized workspace snapshot until relational projection is complete.
- Consent status/date remain read-only in profile editing; no client-side consent capture/withdrawal action is exposed until the server-mediated evidence-ledger workflow (#65/#67) is integrated. Candidate retention review dates remain separately validated; consent-linked CV review status is not changed by client-side profile editing.
- A candidate profile edit cannot be combined in the same request with interview, placement or recruiter-incentive changes until the consolidated atomic RPC supports all projections; the API returns a conflict rather than partially persisting the profile.


- Consent status/date are displayed read-only in the profile editor. No client-side consent capture or withdrawal button is exposed until the server-mediated evidence-ledger workflow (#65/#67) is integrated. Candidate submission still requires an existing dated consent snapshot; this compatibility snapshot is not itself evidence. Do not treat it as a completed consent workflow.
- Retention review dates remain validated separately; no client-side action may mark a candidate's consent withdrawn or alter consent-linked CV review status.

## Interviews directory read contract — 2026-11-27

The Interviews directory can request `GET /api/workspace?view=interviews` with search, status, outcome, interview type, candidate, requirement, interviewer and inclusive date filters. Use server pagination (default 25, maximum 50), preserve stable page ordering, reset to page 1 when filters change, and display loading/error/retry/empty states. Do not infer that a relational page is complete unless `projectionReady=true`; the API may return the complete workspace compatibility page while legacy interview IDs are being reconciled. Only users with Interviews module access and current plan entitlement may read it. The current UI cutover remains pending until signed-in Worker staging tests pass.


## Vendor payout workflow

The Vendor detail view should expose a Payouts section with a compact ledger table: payout number, joined placement, commission rate, gross/net amount, invoice reference, due date, paid amount, remaining balance and status. Provide event history and payment history as read-only timelines.

- Vendor/finance editors may create a draft and request approval.
- Only the agency owner may change commission terms, approve/cancel an unpaid payout, or record a payment.
- Partial payment status and outstanding balance are derived from immutable payment entries; users cannot directly set Paid or Partially Paid.
- Require a manual vendor invoice reference until the immutable document-lock workflow is available. Do not offer an uploaded invoice document selector yet.
- Show a clear 503 migration-unavailable state; never fall back to a Render write.

## Invoice and Collections register API contract

The existing workspace route supports paginated reads through GET /api/workspace?view=invoices and GET /api/workspace?view=collections. Both support q, status, clientId, invoiceId, dateFrom, dateTo, page and pageSize; invoice reads additionally support agreementId and candidateId, while collections reads support ownerId, legacy followUpOwner name, followUpFrom and followUpTo. Invoice status filters match the current finance validation enum; collection statuses match the Collections tracker options. Page size is capped at 50 and ordering is deterministic.

The API is available in Worker and Node compatibility source, but the UI still uses the full workspace snapshot. The current RPC reads the tenant-scoped workspace JSONB compatibility register; normalized finance persistence, UI pagination cutover and staging verification remain separate release gates.


## Finance register UI server pagination

The Invoices and Collections register can use the existing tenant-scoped workspace views with 25-row server pages. The browser sends only the view, bounded search/status filters and page metadata; it never supplies a tenant selector. The UI displays loading, retry and empty states and does not fall back to an unbounded local snapshot when the API returns an error. Enable with `VITE_FINANCE_REGISTRY_SERVER_PAGINATION=true` only after the finance read migration is applied and verified in a disposable staging database and signed-in Worker tests pass. The flag is off by default; the existing local workspace register remains the build-phase default until that gate is satisfied.


## Agreements register API contract (2026-11-28)

The Agreements module can request bounded pages through `GET /api/workspace?view=agreements`. Supported filters are full-text query, status, agreement type, client ID, effective-date range and expiry-date range. Responses include commercial summary, client snapshot, current version, approval attribution and version/event counts without exposing source snapshots, client GSTIN/address or document bytes.

The API is implemented in the Node compatibility and Cloudflare Worker source. The Agreements UI and export actions are not yet switched to this endpoint; keep existing UI reads until disposable staging verifies migration replay, signed-in pagination and tenant isolation. The eventual UI should use server totals and stable pages and should request exports through an authorized server-side export path rather than exporting only the currently visible page.


## Agreements register UI pagination and CSV export — 2026-11-28

The Agreements register can use `GET /api/workspace?view=agreements` for 25-row server pages (maximum 50), with bounded full-text search, status and agreement-type filters. The browser sends no tenant selector. Page changes and filter changes use the server total, reset filters to page one, cancel stale requests and show loading, safe error/retry and empty states. Enable only with `VITE_AGREEMENT_REGISTRY_SERVER_PAGINATION=true` after both agreement read/export migrations, signed-in Worker authorization and two-tenant staging checks pass; the flag is off by default.

The Download CSV action requests `GET /api/workspace?view=agreements&export=csv` with the same filters. It requires Agreements export permission (owner or editor under the current role model), is audited, and returns the complete filtered set up to 5,000 records. Larger exports fail with HTTP 413 and no partial file. The server uses a transaction-consistent tenant/workspace-locked RPC, fixed commercial columns, spreadsheet formula neutralization and no client GSTIN/address, source snapshots or private document bytes. The UI must not build an export from only the currently visible page or fall back to the workspace snapshot after an API error.


## Submission Pipeline register UI — 2026-11-28

The Candidates module includes a separate Submission Pipeline tab backed by `GET /api/workspace?view=submissions`. It supports bounded search, stage/source/recruiter/vendor/date filters and 25-row server pagination. The table shows candidate and requirement identity, client, source, recruiter/vendor attribution, current stage, updated timestamp and the latest append-only stage events. Candidate contact details are not included in this register.

The browser client uses same-origin credentials, no-store caching, abortable requests and strict response validation. It never sends a tenant ID and never falls back to the full workspace snapshot after a 503 or malformed response. The tab is gated by `VITE_SUBMISSION_REGISTRY_SERVER_PAGINATION=true`, which is disabled by default; enable only after disposable PostgreSQL replay and signed-in two-tenant Worker staging tests pass. This increment is read-only: submission creation and stage transitions remain on the existing consent-checked server-mediated workflow and are not reimplemented in the browser register.

## Candidate duplicate review UX — 2026-11-28

- A duplicate normalized email is a blocking conflict; direct the user to the existing candidate profile rather than offering a misleading “save anyway” override.
- A shared normalized phone number is a review warning, not an automatic identity match. Require explicit confirmation before saving a separate profile and show a “Needs review” flag for every affected candidate row.
- The server is authoritative: it sets `needs_review` for all profiles sharing the normalized phone and removes the ambiguous `phone_normalized` key. Browser warnings never replace the server check.


## DPDP privacy request API — UI not yet implemented

The Worker API exposes `GET/POST /api/privacy/requests` and `GET/PATCH /api/privacy/requests/:id` behind `RECRUITOS_WORKER_PRIVACY_ROUTES_ENABLED` (default off). The first role mapping permits Candidate editors to receive a request and Candidate readers to see summaries; only the workspace owner may verify identity, start review, request clarification, approve/reject/cancel or manage legal holds. Policy and notice versions, request state and due dates are server-controlled Worker bindings; the browser must not submit them. Unsafe POST/PATCH calls require a same-origin Origin header; request intake must send a stable 8–128 character `Idempotency-Key` and reuse it only for retries of the same normalized request. Non-owner Candidate readers receive summary-only detail; event evidence history is owner-only. List/detail responses omit subject and requester references; event history contains only actor/role, changed field names and opaque evidence references.

Do not add a browser fulfilment button yet. The API deliberately returns HTTP 501 for every fulfilment command until consent-withdrawal, access, correction and erasure executors are connected to atomic tenant-scoped persistence. In particular, consent withdrawal must update the candidate's evidence-owned consent state and linked Candidate CV review status in one verified transaction. Build the owner privacy queue and request detail/history UI only after the migration is replayed in disposable staging and signed-in two-tenant authorization tests pass.
