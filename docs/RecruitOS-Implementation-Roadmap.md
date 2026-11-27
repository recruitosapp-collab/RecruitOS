# RecruitOS Implementation Roadmap

## SaaS backend foundation — current branch implementation
- [ ] Agency vendor portal: draft registry/member/invitation schema added (migration `20261121261000_recruitos_vendor_invitation_foundation.sql`; unapplied); agency-side invite/list/revoke panel, shared acceptance support, restricted vendor portal, opt-in shared requirements, consent-confirmed candidate submission, tenant + requirement + email-digest duplicate guard, agency review queue, vendor-visible review notes, candidate-specific two-way messages, explicit import into the agency Candidates pipeline with optional ownership-valid-until, and review notifications are coded. Vendor record, partner and membership must all be active on every authenticated vendor API request. Live PostgreSQL cross-vendor authorization tests, migration validation and CI verification remain; optional PDF/DOC/DOCX CV attachments use tenant-keyed encrypted private storage, candidate-specific two-way messaging is enabled for vendor members and agency admins, reviewed submissions can be imported into the agency Candidates pipeline with vendor attribution, and agency vendor suspension synchronizes memberships and revokes durable sessions.

- [x] Frontend startup, login, workspace/settings persistence now safely handles non-JSON API responses and HTTP 429 rate limits with a readable retry message instead of a JSON parse crash; added shared API response/error parsing.
- [x] Cloudflare Worker and browser API wrappers validate response bodies (not just content-type), convert malformed/plain-text/HTML errors and rate-limit responses into JSON, preserve `Retry-After`, map non-JSON 2xx responses to HTTP 502, and pass through no-content responses.
- [x] Platform Admin sign-in and initial setup-code attempts are rate-limited per IP and by separate endpoint scope (8 attempts per 60-second window); tenant login throttling also returns `Retry-After`, and successful authentication clears the corresponding counter; throttle maps are bounded.
- [x] Tenant auth-state memory cache is bounded (1,000 tenant states) and evicts least-recently-used inactive tenant contexts; active contexts are protected during concurrent requests.

- [x] Tenant request context and tenant-scoped auth/session state foundation.
- [x] Platform tenant registry, owner provisioning reservation/finalization, and draft schema reconciliation migrations.
- [x] Team-member create/update/deactivate/remove now synchronizes platform membership rows; API rolls back local user changes when membership synchronization fails.
- [x] Tenant invitation API: list/create/revoke; one-time random invitation token with SHA-256 digest persistence; seven-day expiry; atomic invitation acceptance RPC; invited email enforced; tenant must be active; accepted user is provisioned in tenant-local auth state and receives a session.
- [x] Seat reservation and membership synchronization are serialized by tenant-row locks; pending invites reserve seats and direct member creation/reactivation uses atomic membership RPCs.
- [x] Tenant creation atomically creates a 14-day trial subscription through a service-role RPC.
- [x] Platform Admin plan/status/billing-email updates synchronize tenant and subscription records atomically; plan downgrades that exceed active/reserved seats are rejected.
- [x] Platform Admin plan catalog supports create, update, activate/deactivate, and safe seat-limit changes; deactivation is blocked while tenants remain assigned.
- [x] Plan catalog includes Free/Starter/Growth/Professional/Enterprise pricing, annual pricing, active-job/candidate limits, and feature flags; workspace additions enforce job and candidate caps while allowing grandfathered over-limit records. See `docs/RecruitOS-SaaS-Plan-Catalog.md` for the catalog and credit costs.
- [x] Platform Admin audit and usage-summary endpoints expose tenant/subscription counts, plan distribution, active seats, invitations, and monthly AI credits.
- [x] Tenant in-app notification inbox, read/unread APIs, team-member/invitation lifecycle notification events, unread badge refresh on workspace startup and window focus.
- [x] Tenant owners can submit/cancel plan-change requests; Platform Admin can review/approve/reject them. Approval is recorded separately from payment and activation.
- [x] Tenant request authorization resolves plan, subscription, seat limit, storage limit, and AI credit entitlement metadata.
- [x] Tenant subscription/usage endpoint reports seats, pending invitations, AI usage, storage, active jobs, candidates, limits, and feature entitlements.
- [x] Tenant request middleware applies consistent security headers to success/error paths, blocks expired/inactive subscription workspaces from normal tenant APIs while leaving subscription/billing recovery endpoints reachable, and rejects missing tenant context whenever cloud persistence is enabled.
- [x] AI Suite routes are blocked when the tenant plan/subscription does not include AI.
- [x] AI generation reserves monthly credits atomically by task (JD/email 1, CV 2, matching 3); failed local model requests attempt an idempotent ledger refund. Monthly usage is aggregated in a server-side RPC and indexed by tenant/type/time. Platform Admin can issue idempotent monthly AI top-ups.
- [x] Seat limits are enforced for direct team-member creation and invitation creation, with pending invitations reserving seats.
- [x] Tenant storage quota is checked before encrypted document writes and backup restore; storage usage is exposed through the subscription/usage endpoint.
- [x] Vendor management, advanced finance, and team-hierarchy entitlements gate workspace data, documents, backup restore, and member reporting assignments.
- [x] Optional Resend invitation email delivery for tenant owners and team members; sends token only by email when delivery succeeds, returns token for manual delivery on provider/configuration failure. Email configuration documented.
- [x] Public invitation acceptance page (token prefilled from email link, name/password creation, expiry/error handling) and invitation email links; workspace tenant context is stored on acceptance.
- [x] Settings UI for team invitations (role selection, list, expiry/status, revoke, email/manual token delivery) and team hierarchy management.
- [x] Team invitation management UX polish: manual-delivery acceptance links now have a dedicated copy action and clear status text; email-delivered invitations show a confirmation. Final acceptance workflow validation remains.
- [ ] Real database concurrency/idempotency, migration and multi-instance validation. Draft migrations are not applied. Durable session RPC creation now has a follow-up draft migration that locks the active tenant and membership before insert, rejects expired/digest-rebinding requests, and hardens SECURITY DEFINER search paths; catalog postflight and static regression coverage are prepared, but PostgreSQL execution and disposable two-tenant concurrency validation remain pending.
- [x] Cashfree monthly/annual subscription checkout API, payment history API, signature-verified webhook endpoint, idempotent payment-to-subscription activation RPC/migration, Platform Admin payment/event monitoring, and manual Cashfree order reconciliation implemented in draft. Checkout checks target-plan seat, active-job, candidate, and storage usage before creating an order; paid activation is immediate, with no proration.
- [x] Tenant Settings billing panel displays plan/usage/payment history, active plan catalog, monthly/annual selection, and launches Cashfree hosted checkout.
- [ ] Sandbox credential configuration, migration application in isolated staging, payment retries/renewals, refunds, proration, and billing lifecycle validation remain. Storage enforcement and credit-consumption reconciliation also need final review.


Source: `RecruitOS-PRD-v1.0.txt`. Work order resolves the PRD's AI-phase ambiguity by prioritizing the explicit MVP and foundation before advanced intelligence. The PRD's “AI Phase 1” starter tools are staged after the core CRUD and privacy foundations; AI work remains review-first.

## Phase 0 — Product and architecture foundation

- [x] Save PRD and prepare database, UI/UX and delivery blueprints.
- [ ] Finalize agency tenancy, data model and migration plan. SaaS account hierarchy design is documented; hosted bootstrap is now restricted to the configured platform-admin email in production, and initial setup UI identifies this as the platform administrator. The existing storage is still single-tenant; isolation migration is not complete. The local release now has shared server-side agency defaults with owner-only edits and role-filtered reads, plus a versioned owner-only JSON export/import with payload validation, safe rollback, preserved user accounts/sessions and a required pre-restore safety download; a signed-in restore drill and production migration remain.
- [ ] Replace local JSON persistence with a production relational database and private file storage. Local uploads now live in an AES-256-GCM encrypted API-only file store, with per-tenant HKDF-derived encryption keys (RFS2) and RFS1 backward-compatible reads; lazy migration from legacy inline JSON files remains. Production key rotation and managed key service remain.
- [ ] Add tenant isolation, persistent secure sessions and audit events. Sessions persist across restarts using SHA-256 token digests, expire after eight hours, are revoked on user deactivation/removal, and use `Secure` cookies in production. Append-only audit events now cover workspace record changes, linked document create/update/delete and user/role administration, with owner-only audit history in Settings; tenant scoping remains.
- [x] Owner-managed role definitions, editable permission sets and reporting hierarchy.
- Acceptance: two agency fixtures cannot read/write one another; owner can configure role and reporting tree; critical operations are auditable.

## Phase 1 — Core workspace (MVP)

- [x] Dashboard metrics from saved records, pipeline counts, invoice balances and date filters (Today, week, month, quarter, year, custom, all time). New agencies now start with empty records rather than demo seed data, and recent activity is derived from saved workspace changes.
- [x] Dashboard KPI cards link to their corresponding registers (role-aware).
- [x] Client CRM directory, secondary contacts, activity history, lead conversion, linked registers and next-follow-up dates.
- [x] In-app due follow-up reminders, editable staged lead pipeline (including conversion to client) and downloadable client/lead activity CSV.
- [x] Agreement submission/approval actions with an audit history and an in-app due-renewal queue.
- [x] Agreement term version snapshots and visible renewal date warnings.
- [x] Requirements with client/recruiter/account-manager links, skills, experience/salary bounds, billing terms, TAT and candidate pipeline. Candidate submissions carry per-requirement stages/history and advance requirement statuses; open roles approaching or past their target/TAT deadline now appear in a due queue.
- [ ] Resume file lifecycle, detailed work/education history and consent withdrawal/retention controls. Work/education entries, consent status/date, dated consent withdrawal, audit activity and due-retention review count are captured; candidate rows support ID-linked CV create/upload/view/edit/delete; Documents also supports bulk CV upload (up to 25 files, 15 MB each) with exact candidate-name/record-code matching, duplicate detection, per-file skip reasons and partial-result recovery; consent withdrawal automatically flags linked CVs for review, and owners can mark/reopen review with field-name-only audit events. Owner-confirmed CV deletion now requires a linked candidate, a due retention review date, and an active owner review, enforced by the API and recorded in audit history; managed private file storage remains.
- [x] Candidate consent status/date, potential duplicate warning and profile activity history, plus manual candidate ownership vendor/start/valid-until/status tracking with CSV import/export, expired-date display and bulk updates; CSV bulk import with template download, row preview, duplicate detection/skipping and safe defaults for consent; filtered candidate-directory CSV export; multi-select candidates, bulk pipeline status updates, recruiter/vendor mapping and ownership updates with per-candidate activity audit, and bulk submission to a selected requirement with withdrawn-consent and duplicate-submission guards.
- [x] Candidate-to-requirement submissions with per-role stage updates, history and linked candidate lists.
- [ ] Interviews, feedback, reminders and rescheduling. Scheduling, outcome capture, due follow-up queue, candidate/requirement linking, change history, reschedule action and candidate/submission stage updates are implemented; optional user-triggered Resend interview reminder emails are implemented with tenant scoping, consent-withdrawal block, safe meeting-link handling and audit logging; filtered interview schedule CSV export is also implemented; provider setup and final validation remain;
- [ ] Offers, placements and replacement guarantees. Offer stages, candidate/client/recruiter/vendor IDs, compensation/fee, guarantee period and due alerts are implemented; accepted/joined placements update candidate and submission stages when the user can edit Candidates. Placement records now capture a default offer-document checklist with editable labels, per-item completion toggles, completion count, and permission-aware updates; replacement case tracking is integrated into joined placement records with guarantee dates, claim reasons, requested resolutions and resolution notes, protected by existing placement permissions; end-to-end signed-in verification remains.
- Acceptance: an end-to-end test workflow can move from lead → agreement → requirement → candidate submission → interview → offer/joining → placement and read the same links after sign-in from another device.

## Phase 2 — Finance and reporting

- [ ] Agreement-based invoice terms, editable numbering, GST/TDS, approval and final PDF compliance. Active client agreements link to invoices and supply fixed/percentage placement fees; auto numbering, multi-candidate lines, GST/TDS calculation, API-side percentage/total reconciliation, invoice approval and document PDF generation are implemented. Retained/staffing billing models, agreement-specific fee validation and final tax-document review remain.
- [x] Multi-candidate invoice selection, candidate-wise fee line items, automatic total and compact expandable row details.
- [ ] Credit/debit notes, ageing reports and collection follow-ups. Notes are linked per invoice with editable reasons/amounts, generated references, approval history and Draft → Pending Approval → Approved → Issued transitions; issued gross adjustments update invoice totals, dashboard/ageing balances and receipt caps. The API now independently validates invoice arithmetic, adjustment limits and receipt caps. Linked credit/debit document templates are available. Overdue balances are grouped into 0–30/31–60/61–90/90+ day buckets with owner and follow-up queue. Statutory tax validation and note numbering/content, refund execution and full accounting reconciliation remain.
- [x] Invoice-linked receipts with partial allocation, overpayment protection and automatic invoice/receipt status reconciliation.
- [x] Client/recruiter/vendor performance breakdowns linked to source registers; requirement closure, candidate-to-placement conversion and average time-to-hire are included where dated linked records exist; report totals and detail tables export together to CSV.
- [x] Report period filters (week, month, quarter, year, custom, all time) on dated interviews, placements, invoices and receipts.
- [x] Downloadable CSV export for the current business performance report.
- Acceptance: invoice totals and balances reconcile to allocations; report values match source registers.

## Phase 3 — Workforce and vendor operations

- [ ] Recruiter targets, assignments, incentives and productivity reporting. Monthly placement targets, requirement/candidate/placement recruiter links, assigned-candidate and submission counts, period-based joined/fee/incentive summaries, recruiter-linked incentive drafts/approvals/payments and paid-vs-estimated reporting are implemented; Recruiter directory now shows current-month joined placement progress against each monthly target; broader productivity measures remain.
- [ ] Vendor profiles, agreements, submissions, placements, commission, invoices and payouts. Vendor-linked candidate sourcing, agreements, placement attribution, payout drafts/approval/payment tracking, and vendor invoice uploads with reference/amount are implemented. Payouts link to invoice document IDs, enforce the remaining bill balance, and show paid/balance amounts; tax treatment and full accounting reconciliation remain.
- Acceptance: recruiter/vendor attribution flows through to placement and revenue reports.

## Phase 4 — AI and workflow assistance

- [ ] Resume parsing, JD generation, candidate matching and email drafting. The AI module supports Ollama local models and server-configured OpenAI cloud models; provider choice is explicit in UI, cloud prompts carry a privacy notice, and task-based credits/refunds apply. AI interview scorecards summarize transcript evidence with human-review recommendations and can be saved as Interview Summary documents linked to candidates/requirements; agreement/invoice text extraction creates editable AI Extraction documents, and email drafts can be saved as Email Draft documents and candidate match reports can be saved against requirements; structured import into registers, uploaded CV file text extraction and final validation remain pending. Pasted-text CV parsing can now create a recruiter-reviewed candidate record from editable extracted JSON, with duplicate warning and consent left unconfirmed; TXT/RTF/DOCX uploads extract text locally in the browser; bulk analysis processes up to 25 CVs sequentially with per-file status, CSV export, batch report saving, duplicate-safe candidate creation and consent left unconfirmed. JD/email drafts and anonymized matching are editable, saved JDs include model/time provenance, and audit events do not store prompt contents. PDF/legacy DOC text extraction, provider credentials, production policy configuration and final validation remain.
- [ ] Later: agreement/invoice extraction, business assistant, forecasts and collection risk.
- Acceptance: every result is traceable, editable and user-approved before consequential actions. No paid API or external provider is enabled without explicit approval.

## Phase 5 — Reliability, compliance and release

- [ ] Private document storage, encryption in transit/at rest, backup/restore drill and operational error logging. Local uploads now use AES-256-GCM encrypted private files, and owner-only export includes portable document contents; restore validates data and downloads a safety copy first. Signed-in restore drill, cloud key management, HTTPS termination, request correlation IDs, sanitized API request logs and baseline response security headers are now implemented; production log aggregation/alerting and backup automation remain.
- [ ] DPDP consent/retention workflows and GST invoice validation.
- [ ] Search/indexing, pagination, responsive/accessibility review and release checklist. filtered CSV exports are implemented for candidates, interviews, requirements, client directory, lead pipeline, document register and all configurable workspace registers and filtered platform audit log (with separate activity exports); global workspace search now searches loaded client/lead, requirement, candidate, interview, document and workspace-register records and opens the matching module; Ctrl/Cmd+K focuses it, Escape clears it, arrow-key/Enter navigation is supported, client/candidate matches open their selected record detail, and requirement matches pre-filter the requirements register. Shared registers and core lists page 25 records at a time. Server-side indexing, large-dataset search, and accessibility/release review remain.
- Acceptance: restore a backup; export an agency dataset; verify expired/disabled users and role changes take effect; document retention and consent actions are auditable.

## Out of scope until separately approved

Paid services or subscriptions, external account changes, WhatsApp/email/calendar/payment/e-sign integrations, payroll, mobile apps, automatic messages, and production deployment. Pricing and SaaS commercial assumptions require customer validation rather than code implementation.

## Working rule

Continue through the roadmap without asking for another “next” prompt. Stop only for a decision that cannot safely be inferred, a needed credential/permission, an external/paid action, or a genuine blocker. Consolidate related edits and run existing build/lint checks at useful milestones to conserve usage.


## SaaS account hierarchy and isolation (new foundation gate)

- [x] Define Platform Admin vs Agency/Company Owner vs Team User account responsibilities in `docs/RecruitOS-SaaS-Account-Hierarchy.md`.
- [x] Production first-user bootstrap requires the email to be listed in `RECRUITOS_PLATFORM_ADMIN_EMAILS` (in addition to the setup token); the initial account is flagged as platform admin and UI labels it accordingly.
- [ ] Create platform-level tenant/workspace registry, subscriptions/plans/credits and platform-admin console. Draft migrations and owner-only APIs now cover tenant registry, trial subscriptions, editable plan catalog/pricing/limits, AI credit ledger/top-ups, audit and usage summaries; frontend console, migration application and final validation remain.
- [ ] Create tenant-scoped membership model: user ↔ tenant ↔ role; Agency Owner must be tenant-scoped and distinct from Platform Admin. Draft schema, tenant membership resolution, owner provisioning, membership synchronization, invitation acceptance, role/status lifecycle and tenant request context are implemented; migration application and final isolation validation remain.
- [ ] Remove the fixed/default tenant ID; derive tenant context only from authenticated server-side membership and validate all reads/writes against it. Production no longer silently uses the hard-coded tenant: Platform Admin state requires an explicit environment tenant ID, and tenant-scoped routes validate the header against registry membership. Local development retains a fallback; final auth/bootstrap review remains.
- [ ] Migrate workspace stores, users, sessions, documents, audit, settings and billing to tenant-aware tables/storage paths; add RLS and tenant isolation tests.
- [ ] Preview/staging must use a separate Supabase project or explicit isolated tenant and never bootstrap a customer tenant on production data.
- Acceptance: test two tenants and platform admin; tenant A cannot read/write tenant B, platform admin access is audited, subscriptions/credits are isolated, and customer owner cannot access platform controls.



## SaaS platform registry progress (2026-11-21)

- [x] Add additive Supabase schema for platform tenants, memberships, plans, subscriptions, credit ledger and platform audit events.
- [x] Seed draft plan entitlements (Free Starter, Starter, Growth, Professional) into platform plan registry; these remain product assumptions and require commercial approval.
- [x] Add server-side Platform Admin-only API endpoints: tenant list/create/update status/plan/billing email and active plans. All endpoints require authenticated Platform Admin identity and configured cloud persistence.
- [x] Add initial Platform Admin UI for tenant registry and pending tenant creation.
- [ ] Apply migration to a dedicated preview/staging Supabase project, not production/shared tenant database; test authorization, tenant CRUD, slug uniqueness and audit writes.
- [ ] Build owner invitation/activation and tenant membership enforcement. Owner provisioning, Platform Admin owner invitation, owner activation, team invitations, acceptance and membership enforcement are implemented in draft code; Platform Admin manual activation now requires an active owner membership; final validation remains.
- [ ] Tenant-scoped storage migration and cross-tenant isolation tests remain a release blocker. Private object paths now use the active tenant context; API responses also apply baseline security headers (nosniff, frame denial, strict referrer policy, restrictive permissions policy, same-origin resource policy, and production HSTS); JSON workspace-store migration, RLS review, and final tests remain.

- [x] Initial setup screen now only requests the owner setup code when the backend reports production setup requires it; local/test setup does not prompt for an unnecessary code.

- [x] Setup-status response exposes whether a production owner setup code is required; authentication UI consumes this flag so non-production setup is not prompted for an unused secret.
- [x] Preview worker blocks API calls unless an isolated preview API origin is explicitly configured; production API routing is reserved for the production hostname.


- [x] Normalize workspace and document API error handling through the shared API response helper, including HTTP 429 retry messaging and non-JSON response handling for document load/save/delete/retention and workspace/settings operations. This reduces inconsistent raw JSON parsing failures in the frontend; full integration verification remains pending.

- [x] Apply shared response parsing to workspace settings, team, role, subscription, billing, audit, backup/restore and related workspace module API calls so non-JSON/rate-limited responses do not crash response parsing. End-to-end verification remains pending.


## Continued coding follow-up (2026-11-22)
- Fixed a corrupted Platform Admin audit CSV formula caused by a previous automated edit; CSV export now preserves formula-prefix protection and quoting.
- Fixed candidate CSV header matching for names with spaces, hyphens and underscores so aliases normalize consistently.
- Added focused Node test coverage for Cashfree configuration, exact webhook signature validation, payment-event parsing/idempotency keys, payload hashes, checkout order request payload/idempotency headers, and payment-status API error handling. CI execution remains pending until the coding pass is complete.
- Invitation acceptance now handles the rare case where membership/account creation succeeds but durable session creation fails: it returns a successful accepted state with an explicit sign-in fallback instead of a misleading failure after the token is consumed; the acceptance page shows a sign-in continuation. Runtime validation remains pending.
- Added simulated two-instance session lifecycle tests proving simultaneous durable logins keep both records and that revocation from one independent cache is observed by another cache on its next durable lookup; real Supabase multi-instance validation remains a blocker.
- Invitation emails now validate the configured app URL and only create HTTPS acceptance links in production; invalid/insecure URLs fall back to token-only manual acceptance. Added tests for safe URL encoding, HTML escaping, insecure URL fallback, and provider failure handling. CI validation remains pending.
- Added actual API-server HTTP coverage for invitation acceptance, expired-token handling, one-time token reuse rejection, durable session creation, and the recovery path where acceptance succeeds but session persistence fails; test validation is pending.
- Added actual API-server Cashfree webhook coverage for raw-body HMAC signature rejection/acceptance, event forwarding, and repeated-event idempotency behavior using a mock RPC; CI validation remains pending.
- Invitation acceptance now also degrades gracefully when audit persistence fails after the membership transaction is committed: logs a sanitized tenant/invitation reference, still attempts session creation, and returns explicit `auditLogged:false` so the UI offers a continuation rather than falsely failing. HTTP test covers this partial failure.
- Added HTTP tests for guarded recovery of a stuck `provisioning` tenant only when its tenant-local users store is empty, rejection when existing users are present, and successful retry of owner provisioning.
- Fixed tenant entitlement evaluation so future `starts_at` subscriptions do not grant workspace or AI access before their start date. Paid plans with missing subscription records now fail closed while Billing recovery remains reachable. Added middleware tests for missing-subscription billing recovery, inactive-plan denial, AI feature gating, and cancelled-subscription workspace access through the paid period with AI disabled. The atomic AI-credit reservation RPC also rejects future-start subscriptions.

## Membership/session security follow-up (2026-11-27; draft only)

- Durable session creation requires an active tenant and active membership under tenant-first row locks in migration `20261121266000_recruitos_tenant_session_membership_guard.sql`.
- Membership synchronization now uses a pinned SECURITY DEFINER search path and retains tenant-first row locking in migration `20261127080000_recruitos_membership_sync_search_path_hardening.sql`.
- Both migrations are review artifacts only. PostgreSQL execution, cross-tenant runtime authorization, seat-limit race tests, and two-session membership-disable versus session-creation tests remain pending because isolated Supabase staging is unavailable.


## Vendor-partner session security follow-up (2026-11-27; draft only)

- Workspace vendor status changes now use the tenant-scoped recruitos_sync_vendor_partner_access RPC instead of separate partner/member/membership writes and per-user session revocation calls.
- The additive RPC locks tenant then partner, synchronizes vendor-member and tenant-membership status, verifies the membership mapping, and deletes only sessions for the same tenant and affected vendor users when suspended or removed.
- The Worker/Node route verifies the RPC response tenant, vendor record, and status before writing the audit event.
- The migration, rollback-only two-tenant SQL test, read-only postflight, and source-contract tests are review artifacts only. PostgreSQL execution, live RLS, and the two-session concurrency drill remain pending because isolated Supabase staging is unavailable.
