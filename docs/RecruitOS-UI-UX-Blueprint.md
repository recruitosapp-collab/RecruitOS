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


## Admin · Integrations & Data Migration

- Owner-only panel inside Settings. Show recent jobs, operation, format, source label, status, progress, validation errors and duplicate counts.
- Export choices: signed versioned JSON archive for all supported collections; CSV/XLSX template for one selected entity. JSON can optionally include document metadata and private attachments only after explicit sensitive-data confirmation.
- Import choices: vendor-neutral Generic ATS, Generic HRMS, Generic CRM or Generic/custom adapter; CSV/XLSX/JSON format; entity selection for tabular files; starter source-header → RecruitOS-field mappings; editable mapping JSON; blank CSV template download; resumable chunk upload and dry-run preview. Do not label any vendor as connected until mappings are verified.
- Preview shows valid rows, duplicates to skip, relationship errors and a bounded row-level error report. No data changes during upload or preview. Commit requires a separate explicit confirmation and is merge-only; existing records are never overwritten.
- Preserve stable IDs and relationship references. A concurrent workspace edit after preview blocks commit and requires a fresh import job/preview.
- Never expose passwords/hashes, sessions/tokens, API secrets, tenant/user/actor IDs, owner permissions, roles, memberships, settings or AI credit/payment balances. Document metadata and attachments require separate explicit authorization; attachment job payloads are encrypted at rest and re-encrypted under the destination tenant key. Preview-origin signed exports cannot be imported into production. Expired source/preview/export chunks are purged hourly after seven days while minimal audit history remains.
- Generic templates are the only initial adapter. Do not label any ATS/HRMS/CRM vendor as connected until its field and relationship mappings have been verified.
