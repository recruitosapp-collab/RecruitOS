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
| Candidates | Searchable ATS register → profile, consent, resume, skills, employment/education, activity, submissions and duplicate review; server-stamped profile audit and tenant-scoped relational write-side projection are added, while workspace JSON remains the read model until search/pagination cutover |
| Interviews | Calendar/list, round detail, interviewer/meeting info, feedback, reminders and reschedule history |
| Placements | Offer/joining tracker, required-document checklist with server-audited completion time/actor and a complete-before-Joined gate, recruiter attribution, fee and replacement guarantee lifecycle |
| Invoices | Register with auto-number, client/agreement mapping and GST/TDS; placement-fee candidate lines, retained-search milestone/date/amount capture, contract-staffing billing period/quantity/unit/rate, documented manual adjustments, approval and PDF; issued invoice facts are read-only and corrections use append-only credit/debit notes with separate gross amount, GST/TDS allocation and net payable impact review |
| Collections | Client/invoice ageing, immutable receipts, same-client/same-currency split payment allocation, allocation breakdown, payment date/method/reference and receipt evidence, reason-based void/correction, server-attributed payment event history, invoice-linked follow-ups, promise-to-pay/dispute queue, CSV bank statement review, exact-reference auto-match, manual matching and owner-only reversal; bank matches link to normalized payments |
| Recruiters | Team profile, owned requirements/candidates, workload, goals and performance breakdown |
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


## Collections persistence contract

- A payment receipt is one immutable financial record; split allocations are displayed as invoice-linked child rows and their total must equal the receipt amount.
- Voiding requires a reason and shows the original receipt plus its append-only event history; allocation evidence is retained and excluded from active invoice balances.
- Bank statement matches display the normalized payment reference while preserving the imported statement row as immutable evidence.
- Until relational read-side cutover is complete, the workspace remains the compatibility display model; the payment ledger is a write-side projection and must not be presented as a fully reconciled accounting ledger.


## Finance approval permissions
- The owner-managed role editor exposes a separate `Can approve and issue invoices and credit/debit notes` capability. It can be enabled only when the role also has invoice access and record-edit permission.
- Invoice editors may create drafts and request approval. Only finance approvers can approve invoices or mark them sent; only finance approvers can approve or issue credit/debit notes. The API enforces the same boundary even if a client forges a status transition.
- Legacy built-in Owner, Super Admin and Finance Manager roles retain their approval capability unless the owner explicitly disables it. Custom roles default to no finance approval.


## Client CRM persistence and history contract
- Clients and Leads & CRM continue to use the workspace compatibility snapshot until the relational read API is separately reviewed and cut over.
- Client ID and assigned client code are stable. A relationship is retained and moved to Inactive rather than deleted.
- Additional contacts are retained as append-only records; removal is represented by deactivation, not deletion. Primary contact details remain editable on the client profile.
- Client activity is append-only. The server stamps actor and time for new activities and returns the normalized client snapshot so the browser synchronizes generated IDs and audit metadata.
- Client writes and simultaneous collection/bank-statement changes share one tenant-scoped database transaction. If durable persistence is unavailable or the workspace snapshot changed concurrently, the API fails closed and reports the conflict.


## Agreement registry and approval contract

- Agreement creation and editing must select a client by stable Client ID from the tenant Client CRM; company-name matching is not a persistence key.
- New agreements start in Draft. Editors may request approval; only roles with the separate `canApproveAgreements` capability may approve Pending → Active.
- The owner-managed role editor can grant agreement approval only when the role also has Agreements module access and record-edit permission. Agency Owner and Super Admin retain the default capability; custom roles default to no approval.
- Material edits to an Active agreement create a new terms version and return the agreement to Pending. Existing invoice terms snapshots remain unchanged. Expired agreements are not reopened; renewal creates a new agreement.
- Approval and version history is server-attributed and append-only. Browser-provided actor names/timestamps are not authoritative.
- Agreement register reads remain on the workspace compatibility snapshot until a separately reviewed tenant-scoped relational read API is delivered. The relational tables are a write-side projection only.


## Requirement-to-agreement linkage

- Requirement creation selects a client by stable Client ID and may select an Active agreement for that same client. Free-text company-name matching is not a relationship key.
- New links to Pending, Expired or another client's agreement are rejected by the API. Once a requirement is linked, the agreement reference and client attribution cannot be silently removed or reassigned.
- The server captures the agreement version and terms snapshot when the requirement is linked. Existing requirements retain that original snapshot when an agreement is revised and returned to Pending; new requirements cannot use the revised terms until reapproval.
- Requirements remain in the workspace compatibility store; normalized requirement tables and relational foreign keys are still a separate release gate.


## Requirement registry persistence contract

- Requirement creation selects a stable Client ID; company-name matching is never a relationship key.
- A requirement may link only to an Active agreement belonging to the same tenant client. The server captures an immutable agreement version and terms snapshot; existing links cannot be removed, reassigned or silently upgraded.
- Requirement ID/code, client mapping, captured agreement terms and creator attribution are immutable. Close/cancel rather than delete.
- Filled, Closed and Cancelled are terminal; API validation and database triggers enforce the same forward-only status allowlist.
- Salary is persisted in integer minor units with an ISO currency code; experience bounds use decimal years.
- Requirement edits, assignments and status changes append server-attributed events. Relational writes compose with client, agreement and linked finance changes in one transaction.
- Requirement reads remain on the workspace compatibility snapshot until tenant-scoped relational search and pagination are separately verified.
