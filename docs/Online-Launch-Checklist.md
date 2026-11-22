# RecruitOS Online Launch Checklist

Estimates assume one developer working full time, the existing React/Node app, the verified Supabase RecruitOS project, and no new paid provider plan. Calendar time can increase if provider access, plan limits, DNS, or approval steps delay work.

## Verified

- [x] Supabase RecruitOS project is ACTIVE_HEALTHY in Mumbai.
- [x] Supabase project is linked to recruitosapp-collab/RecruitOS.
- [x] Supabase production database is empty: no migrations or public tables.
- [x] Cloudflare serves the front end at the Workers URL.
- [x] GitHub CI runs tests, build, and lint.
- [ ] Cloudflare front end can reach a production API. The deployed site currently receives HTML where it expects API JSON.
- [ ] Render API service exists. The RecruitOS Render workspace currently has no service.

## Implementation progress

- [x] Added a tenant-scoped, server-only Supabase persistence bridge and deployed its initial schema to the empty RecruitOS project. No local workspace records were copied.
- [x] Added a private Supabase Storage bucket for AES-256-GCM encrypted document blobs; the production encryption key is supplied only as a Render secret.
- [x] Added production-only owner setup-code validation and a Render Blueprint for a manually approved pilot service.
- [ ] Finish normalized agency membership/data tables and Supabase Auth. The current JSONB bridge is an interim single-agency pilot store, not the final SaaS schema.
- [ ] Push and review the API changes, create the Render service, enter its server-only Supabase key, and test the API before wiring Cloudflare.

## Private online pilot — estimated 12–20 working days

| Done | Work | Estimate | Completion check |
| --- | --- | ---: | --- |
| [ ] | Finalize the pilot boundary: start with an empty cloud workspace; keep local records untouched until migration is explicitly chosen. | 0.5–1 day | Local data is backed up and excluded from Git; no private records are copied to staging. |
| [ ] | Design and add versioned Supabase migrations for agency data, memberships, permissions, audit events, sessions, and private document metadata. Enable and review RLS policies. | 3–5 days | Migrations apply cleanly; RLS/advisors reviewed; two-agency isolation checks pass. |
| [ ] | Replace production JSON-file reads/writes with transactional, tenant-scoped database access. Keep local development storage available. | 3–5 days | API restart does not lose cloud data; concurrent edits and restore errors are handled. |
| [ ] | Configure Supabase Auth/session handling and safe first-owner setup. Keep service secrets server-only. | 2–4 days | Public visitors cannot claim the owner account; expiry, revocation, and role checks pass. |
| [ ] | Move CVs and agreements to a private Supabase Storage bucket with tenant authorization, retention review, and tested encryption/key handling. | 2–3 days | Unauthorized users cannot read or delete files; upload/download/delete and retention review pass. |
| [ ] | Deploy the Node API to Render and configure the Cloudflare Worker to proxy /api/* to it. Add production health/readiness behavior and provider secrets through dashboards. | 1–2 days | Cloudflare site returns JSON from the API; login and health checks work over HTTPS. |
| [ ] | Run staging smoke tests, cross-role and cross-tenant checks, backup/restore drill, error-log review, and rollback rehearsal. | 2–3 days | Release checklist passes with synthetic data; restore is demonstrated before production use. |
| [ ] | If requested, migrate local data only after an owner-approved backup and staging reconciliation. | 0.5–2 days | Export/import counts and linked files reconcile; production import is explicitly approved. |

**Pilot total:** about 12–20 working days (roughly 2.5–4 full-time weeks). This launches the core app for a private pilot; it does not complete every SaaS feature in the PRD.

## Remaining PRD work after the pilot — estimated 3–6+ weeks

- [ ] Finish agreement-based invoice validation, monthly staffing billing, statutory tax review, and invoice content review.
- [ ] Complete credit/debit note tax handling, refunds, and accounting reconciliation.
- [ ] Broaden recruiter productivity reporting and finish vendor tax/accounting workflows.
- [ ] Verify review-first AI workflows: TXT/RTF/DOCX extraction and bulk CV analysis (up to 25 files, per-file status, CSV export, report saving, duplicate-safe candidate creation) are implemented; PDF/legacy DOC extraction and end-to-end validation remain. Advanced summaries and forecasting remain later-phase work.
- [ ] Verify candidate ownership workflows: vendor/start/valid-until/status fields, CSV import/export, expiry display, bulk updates and active-ownership date validation are coded; business-policy confirmation and end-to-end validation remain.
- [ ] Complete DPDP retention/consent review, GST validation, searchable lists, accessibility, and responsive-device review.
- [ ] Recheck recovery, retention, operational logs, and backup automation against the final hosting plans.

Invitation email delivery is now implemented as an optional Resend-backed server feature; configure `RESEND_API_KEY` and `RECRUITOS_EMAIL_FROM` in the hosting environment to enable it. WhatsApp/calendar/e-sign/payment integrations and payroll remain separate optional scope; timelines depend on provider approvals and may introduce fees.

## Release sequence

1. Complete the database, auth, and private-storage work on a staging branch.
2. Deploy the API to Render and route Cloudflare /api/* requests to it.
3. Pass the staging gates using synthetic records only.
4. Start production with an empty workspace, or separately approve and reconcile a local-data migration.
5. Continue full-PRD work after the core workflow is stable online.

Never put credentials, service keys, database passwords, candidate CVs, or workspace exports in GitHub or chat. Configure provider secrets in the provider dashboards.
