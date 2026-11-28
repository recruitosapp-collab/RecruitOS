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
| Placements | Offer/joining tracker with required/optional document checklist, progress counter, completion actor/time and required-document gate before joining; recruiter attribution, fee and replacement guarantee lifecycle with immutable joined terms and append-only case history |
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


## Admin > Integrations (owner-only UI; Worker management API)

The owner-only Admin > Integrations screen consumes the existing Worker management routes; it does not add or register API endpoints. Navigation is visible only to the authenticated workspace owner.

Implemented sections:
- API Keys: create with name, active role, read scopes, optional expiry and rate limit; reveal the token once in an in-memory notice; list only prefix/metadata; rotate or revoke with confirmation.
- Webhooks: create HTTPS destination and select event types; include `test.ping` for endpoint verification; reveal the signing secret once; rotate, send a test event, inspect metadata-only delivery attempts, and revoke.
- Security & docs: explain tenant/environment binding, PII scope separation, HMAC/replay guidance, read-only v1 and the current release gates; link to the OpenAPI 3.1 spec and integration guide.
- Browser requests use same-origin credentials and never send a tenant selector, service-role key, API bearer token, encrypted signing-secret material or webhook response body.
- Raw API and webhook secrets are held only in component memory for the one-time display. They are not written to localStorage, workspace state, telemetry or logs. Closing the notice or leaving the page discards the display.
- API management is owner-only. The Worker remains authoritative for owner/membership validation, scope/role checks, rate limiting, one-time secret generation and persistence. The role selector loads only the owner-scoped `GET /api/integrations/roles` catalog from the same Worker route group, not the legacy `/api/roles` route.
- If the Worker feature flag is off, the screen shows an explicit HTTP 501 disabled state. HTTP 503 is shown as unavailable; the UI does not fall back to Node/Render or create credentials locally.
- The webhook form warns that HTTPS/port checks are only a baseline; DNS-rebinding controls and production egress allowlisting remain release gates. Keep production delivery disabled until accepted.


## Admin > Integrations > Data Migration (owner-only)

Data Migration is a first-class tab in the existing Admin > Integrations screen; it does not create a second admin navigation tree or a separate API dispatcher.

- Job controls: Import/Export, CSV/XLSX/JSON, non-document entity selection for tabular files, Generic/custom, Generic ATS, Generic HRMS and Generic CRM adapters, custom source-header → RecruitOS-field mapping, template loader and blank CSV template download.
- Generic adapters are vendor-neutral aliases only. The UI must not display a named vendor as connected or imply a verified connector without authoritative source mappings.
- Import workflow: resumable chunk upload, job progress, dry-run preview, valid/duplicate/error counts, relationship errors, paginated row-level error report with full CSV download and explicit owner commit confirmation. Existing records are skipped, never overwritten.
- Export workflow: stable record IDs, external references, nested fields and relationship IDs are preserved in CSV/XLSX record_json or versioned signed JSON archive. Download is resumable by artifact chunk.
- Document metadata and attachments are separate opt-ins available only in signed JSON archives. Attachment transfer requires include-documents, include-attachments and explicit sensitive-data confirmation; source keys are never exported.
- The UI explains that passwords/hashes, sessions/tokens, API secrets, tenant/user/actor IDs, owner permissions, roles, memberships, settings, audit history and AI credit/payment balances are excluded.
- Source, preview and export job chunks use tenant-derived AES-256-GCM at rest and are purged after seven days; minimal job/audit history remains.
- The data-migration route flag is separate and default-off. HTTP 501 means disabled; HTTP 503 means configuration/persistence unavailable. Never fall back to Node/Render.
