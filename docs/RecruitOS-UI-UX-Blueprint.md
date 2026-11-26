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
| Requirements | Requirement list and detail; create from client; assign recruiter/account manager; track TAT and linked candidates, interviews and placements |
| Candidates | Searchable ATS register → profile, consent, resume, skills, employment/education, activity, submissions and duplicate review |
| Interviews | Calendar/list, round detail, interviewer/meeting info, feedback, reminders and reschedule history |
| Placements | Offer/joining tracker, document checklist, recruiter attribution, fee and replacement guarantee lifecycle |
| Invoices | Register with auto-number, editable line items and multiple candidates, client/agreement mapping, GST/TDS, approval, PDF and status history |
| Collections | Client/invoice ageing, partial payment allocation, receipts, follow-up owner/notes, reconciliation and overdue actions |
| Recruiters | Team profile, owned requirements/candidates, workload, goals and performance breakdown |
| Vendors | Vendor register/detail, agreements, submissions, commission, invoices/payouts and performance |
| Reports | KPI reports with dates/filters and CSV export; dashboard totals link back to source rows |
| Documents | Templates, edit/upload/view/delete, linked entity, version and Word/PDF export; access follows record permissions |
| Settings | Agency/legal/billing defaults; owner-managed role matrix; interactive reporting hierarchy; member add/disable/role/supervisor assignment; audit and export controls |
| Privacy Requests | Owner-only queue with status filters, bounded pagination and PII-minimised list rows; request intake using opaque internal references and approved policy/notice version identifiers; detail review for requested categories, identity evidence, append-only event history and legal-hold state; optimistic-version review actions for verification, clarification, approval, rejection, cancellation and hold placement/release. Export, correction, consent propagation and erasure fulfilment remain disabled until secure executors are released. |
| AI workspace | Resume parsing, JD drafting, matching and email drafts as reviewable suggestions with source links and accept/reject actions |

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

## Privacy request interaction rules

- Never show subject/requester contact values in the queue; use opaque request references only in an authorized detail view.
- Identity verification must be completed before review/approval actions are enabled. Approval and fulfilment remain separate actions.
- Legal holds display a persistent warning and disable erasure planning/fulfilment. A hold release requires reason and evidence.
- Export and erasure controls remain disabled until encrypted delivery, durable plan persistence, human approval and recovery behavior are implemented. The current owner-only UI uses the authenticated local API, same-origin session credentials and optimistic request versions; it never displays subject/requester references in queue rows.
- Use explicit labels and text statuses; do not rely on colour alone for received, in-review, approved, held, fulfilled or rejected states.

The Privacy Requests page provides labelled intake/review forms, visible validation and status text, keyboard-operable controls, bounded pagination, empty/loading/error states and a single-column detail layout on narrower screens. Due-date filtering is explicitly limited to the loaded page because the current API does not yet expose a due-date query.

## Accessibility and responsive behavior

Keyboard-operable menus/dialogs, visible focus, labels and validation messages; do not encode status by color alone. On narrow screens, turn wide registers into compact cards or horizontally scrollable tables without hiding key actions.
