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


## Candidate Directory API Contract

The authenticated Candidates module exposes `GET /api/workspace?view=candidates` with bounded search, status, recruiter and vendor filters and stable pagination (25 rows per UI page; API maximum 50). Node and Worker routes enforce role permission and plan entitlement before querying the server-derived tenant. The Candidate directory now fetches server-side pages from this API and uses the workspace JSON compatibility model only when the relational projection is incomplete. The global workspace bootstrap still carries candidate JSON for detail/edit compatibility; reducing that payload is a separate follow-up. Consent capture/withdrawal is not editable in the candidate profile form and must use the server-mediated privacy evidence workflow.
