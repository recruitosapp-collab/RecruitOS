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
| Candidates | Searchable ATS register → profile, consent, candidate-ID-linked private resume, skills, employment/education, activity, submissions and duplicate review; submission stage controls follow the PRD path (Submitted → Screening → Shortlisted → Interview → Selected → Offer/Offered → Placed/Joined), show server-attributed immutable history, prevent duplicate candidate/requirement submissions and retain recruiter/vendor ownership; retention review is an explicit owner action and CV deletion is blocked until the recorded retention date and server-attributed review are satisfied |
| Interviews | Calendar/list, linked candidate/requirement/client, named round, local date/time with IANA time zone, duration (default 60 minutes), meeting link, interviewer, status/outcome, feedback, due follow-up queue, reschedule and server-attributed immutable activity history; require dated captured consent and an active submission/open requirement for scheduling, auto-cancel active interviews on consent withdrawal, and block overlapping candidate/interviewer appointments including cross-time-zone overlaps; surface the database-backed conflict response and preserve the existing slot when a save conflicts |
| Placements | Offer/joining tracker with required/optional document checklist, progress counter, completion actor/time, immutable definitions after offer extension and required-document gate before joining; recruiter attribution, fee and replacement guarantee lifecycle; replacement case actions show only valid next statuses, owner-only close actions, required resolution notes and append-only case history |
| Invoices | Register with auto-number, editable line items and multiple candidates, client/agreement mapping, GST/TDS, approval, PDF and status history |
| Collections | Client/invoice ageing, partial payment allocation, receipts, follow-up owner/notes, reconciliation and overdue actions |
| Recruiters | Team profile, owned requirements/candidates, workload, goals and performance breakdown; recruiter incentives are linked to joined placements, use the placement currency, are capped per placement, and move Draft → Pending Approval → Approved → Paid with server-stamped actor/time history. Browser actions submit status intent only. |
| Vendors | Vendor register/detail, agreements, submissions, commission, invoices/payouts and performance |
| Reports | KPI reports with dates/filters and CSV export; dashboard totals link back to source rows |
| Documents | Templates, edit/upload/view/delete, linked entity, version and Word/PDF export; access follows record permissions |
| Settings | Agency/legal/billing defaults; owner-managed role matrix; interactive reporting hierarchy; member add/disable/role/supervisor assignment; audit and export controls |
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

## Accessibility and responsive behavior

Keyboard-operable menus/dialogs, visible focus, labels and validation messages; do not encode status by color alone. On narrow screens, turn wide registers into compact cards or horizontally scrollable tables without hiding key actions.


### Placement persistence and lifecycle behavior

- Offer status, placement commercial terms, checklist items, document-completion events and replacement guarantee events are persisted through one tenant-scoped transaction with the workspace snapshot and audit log.
- A missing placement migration/RPC blocks cloud placement writes with an explicit service-unavailable error; the client must not silently fall back to a non-atomic save.
- Joined placements retain an immutable candidate/client/requirement/recruiter/vendor and commercial snapshot. Replacement claims show the database-backed conflict response and preserve their append-only event history.
- Relational candidate/client/requirement/recruiter/vendor foreign keys and the legacy backfill status remain visible as release blockers until parent tables and an audited migration exist.

## Vendor payout payment capture

The Vendor → Payouts tab shows payable amount, paid-to-date, remaining balance, due date, status and linked invoice. A permitted Vendors editor can create a Draft and request approval. Only the agency owner can approve, cancel an unpaid Draft/Pending Approval payout, or record a payment against an Approved/Partially Paid balance.

Payment capture requires amount, date, method and a transaction reference for non-cash methods. Payment history shows date, method, reference, amount and recorded actor. The UI does not expose a direct Paid status action; Partially Paid/Paid are server-derived from payment entries. This ledger records payment evidence and does not initiate an external bank transfer.


## Vendor invoice documents linked to payouts

Vendor invoice documents remain viewable/downloadable after a payout references them. The document list replaces Edit/Delete actions with a locked-by-payout status and payout reference. The API remains authoritative and returns a conflict for attempts through single-document or bulk endpoints. Creating a new vendor invoice remains available; the lock applies only to an invoice already referenced by payout history.
