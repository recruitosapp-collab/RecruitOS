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
| Interviews | Calendar/list with conflict-aware slot selection, round detail, interviewer/meeting info, feedback, consent-aware cancellation, reschedule history and follow-up queue |
| Placements | Offer/joining tracker with required/optional document checklist, progress counter, completion actor/time and required-document gate before joining; recruiter attribution, fee and replacement guarantee lifecycle with immutable joined terms and append-only case history |
| Invoices | Register with auto-number, editable line items and multiple candidates, client/agreement mapping, GST/TDS, approval, PDF and status history |
| Collections | Client/invoice ageing, partial payment allocation, receipts, follow-up owner/notes, reconciliation and overdue actions |
| Recruiters | Team profile, owned requirements/candidates, workload, goals and performance breakdown; placement-linked incentive drafts, approval/payment status and event history |
| Vendors | Vendor register/detail, agreements, submissions, commission, invoices/payouts and performance |
| Reports | KPI reports with dates/filters and CSV export; dashboard totals link back to source rows |
| Documents | Templates, edit/upload/view/delete, linked entity, version and Word/PDF export; access follows record permissions |
| Settings | Agency/legal/billing defaults; owner-managed role matrix; interactive reporting hierarchy; member add/disable/role/supervisor assignment; audit and export controls |
| AI workspace | Provider-aware model discovery; Cloudflare mode uses the configured Gemini Worker after durable consent and credit checks, while explicit Node rollback uses Ollama. Worker mode currently enables JD drafts only; candidate-linked CV/matching/email tasks stay disabled until the screen supplies durable subject references. Worker resume extraction is separately gated and accepts bounded UTF-8 TXT locally (no file persistence or Gemini call); PDF/DOCX remain Node-rollback-only. All outputs remain reviewable drafts with source links and accept/reject actions |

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


## AI Assistant — external processing consent

- Workspace owners can review and record tenant-level external-AI consent and candidate-specific consent from the AI Assistant privacy panel.
- Grant/withdraw actions require a consent-version label, a non-PII evidence reference and explicit confirmation; the screen records an existing consent and must never imply that it collected a candidate's consent.
- Candidate choices are limited to records with stable UUID references. The panel shows current grant/withdraw/missing status without exposing evidence references.
- Consent administration is separately feature-gated and does not require Gemini credentials. AI generation remains independently gated by tenant consent, candidate consent where applicable, published entitlements, credit reservation and the Gemini Worker secret.
