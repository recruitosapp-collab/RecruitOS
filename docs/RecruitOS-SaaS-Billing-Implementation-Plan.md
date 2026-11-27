# RecruitOS SaaS Billing — Implementation Execution Plan

**Status:** Planning baseline; commercial values remain provisional  
**Branch:** `production-readiness`  
**Related source:** `RecruitOS-SaaS-Pricing-and-Billing-Specification.md`

## Guiding decisions
- Do not hard-code plan names, prices, limits, features or AI credit rates in UI/module logic.
- Keep billing/entitlement rules centralized and server-authoritative.
- Pricing and top-up rates are configurable and are not considered approved until validation.
- Billing implementation must not disrupt the current local-only mode.
- No payment gateway or paid external service until provider and commercial terms are explicitly approved.
- Limit enforcement must preserve existing customer data; no automatic deletion on downgrade or overage.

## Work packages and order

### WP0 — Commercial validation and definitions (gate)
- [ ] Validate target agency willingness-to-pay and plan packaging.
- [ ] Model hosting, DB, storage, support, AI provider/model, payment gateway and taxes.
- [ ] Confirm exact definitions: active job statuses, seat counting, storage counting, AI-credit actions, credit expiry, grace period, trial and cancellation.
- [ ] Approve feature matrix and final public prices.
**Exit:** pricing/limits and credit economics are signed off; until then values remain editable configuration.

### WP1 — Billing domain foundation
- [ ] Define plan catalogue, immutable plan versions, feature entitlements and tenant overrides.
- [ ] Define subscription lifecycle state machine and event history.
- [ ] Add schema migration strategy with rollback and seed data for configurable draft plans.
- [ ] Ensure local development retains its current storage path; billing schema is isolated.
**Exit:** domain model and migrations pass schema validation and tests.

### WP2 — Server-side entitlement service
- [ ] Resolve tenant entitlement from active plan/version + overrides.
- [ ] Central API for feature checks and limits; never trust client-side plan state.
- [ ] Support feature flags and safe override expiry.
- [ ] Add audit events for plan/override changes.
**Exit:** module routes use centralized entitlement checks and tests cover allowed/denied cases.

### WP3 — Usage metering
- [ ] Seat meter (active membership definitions).
- [ ] Active job/requirement meter (approved statuses).
- [ ] Storage meter (actual private assets; clarify encrypted-storage accounting).
- [x] Initial AI usage meter: monthly UTC bucket, successful generations counted, task summary shown in Plan & usage. Full provider-cost metering/ledger remains pending.
- [ ] Alerts at configured thresholds; show used/limit/reset date.
**Exit:** usage cannot be bypassed via API and values reconcile with source records.

### WP4 — AI credit ledger
- [x] Append-only ledger foundation for included grants, successful-generation deductions and owner admin adjustments; ledger domain also supports purchase/refund/expiration event types.
- [x] Ledger buckets separate included, purchased, admin-adjustment and unmetered records; paid purchase/top-up flows remain inactive.
- [x] Track one draft credit per successful local Ollama generation; failed/timeout requests do not consume credits.
- [x] Generation idempotency keys prevent duplicate ledger deductions; frontend sends UUID request keys.
- [ ] Refund on failed/aborted eligible tasks, with reason and linked job. Failed/timeout generations currently do not create deductions, so automatic refunds are not needed for this generation path.
- [ ] Bulk estimate + confirmation before execution; no hidden charges.
- [ ] Configure per-task credit rates; keep draft rates editable until cost validation.
**Exit:** domain tests cover idempotency, monthly grants, expiry, bucket balances and adjustments; API concurrency/retry reconciliation and paid top-ups remain pending.

### WP5 — Trial and subscription lifecycle
- [x] Trial start/end, no-card trial policy, auto downgrade to Free and no automatic charge (14-day trial lifecycle, owner API, expiry downgrade, and workspace UI implemented).
- [x] Free downgrade is immediate; paid-plan activation remains blocked until checkout is implemented and approved. Upgrade/downgrade preview and paid effective dates remain pending.
- [ ] Renewal, cancellation, paid-through access and configurable grace period (paid lifecycle pending checkout approval).
- [ ] Payment failure state and owner notifications (gateway-dependent).
- [ ] Preserve data and read/export access when limits are exceeded.
**Exit:** lifecycle tests cover transitions, data preservation and edge cases.

### WP6 — Super Admin console
- [ ] Create/edit/deactivate plans; version published commercial terms.
- [ ] Configure price, billing interval, seats, active jobs, storage, credits, feature entitlements and trial.
- [ ] Set public/private/signup availability.
- [ ] Workspace-specific overrides, trial extension, custom price and audit history.
- [ ] Subscription, usage, AI ledger, billing invoice/payment status views.
- [ ] Price changes: new customers only / renewal with notice / grandfathering / selected workspaces.
**Exit:** permissions protect Super Admin controls; all changes are auditable.

### WP7 — Workspace billing and usage UI
- [ ] Current plan and subscription status.
- [ ] Usage meters and limit/reset dates.
- [ ] Upgrade/downgrade comparison and confirmation.
- [x] Show monthly used/remaining included credits and task breakdown in workspace Plan & usage.
- [x] Owner AI credit ledger history and manual adjustment UI/API; top-up options remain inactive.
- [x] Trial countdown, owner start-trial and end-trial/switch-to-Free controls. Renewal/cancellation of paid subscriptions and payment-failure notices remain pending.
- [ ] Limit reached messaging with no data-loss implications.
**Exit:** user-visible billing state matches API and ledger.

### WP8 — Payment gateway (approval-gated)
- [ ] Select provider after evaluating recurring subscription support, fees, refunds, webhook security and GST invoicing.
- [ ] Implement server-side checkout and signature verification.
- [ ] Idempotent webhooks, retry handling and reconciliation.
- [ ] Billing invoice/receipt, refund and cancellation handling.
- [ ] Never expose secrets or trust frontend payment success alone.
**Exit:** sandbox tests and reconciliation pass; provider integration approved.

### WP9 — QA, security and launch
- [ ] Trial expiry; upgrade/downgrade; cancellation; renewal; payment failure; grace period.
- [ ] Limit overflow for seats/jobs/storage; verify existing data remains accessible.
- [ ] AI ledger concurrency, duplicate requests, refunds and top-up reconciliation.
- [ ] Role/tenant isolation; admin overrides; webhook replay/signature tests.
- [ ] GST, billing terms, privacy, DPDP, retention and refund/cancellation policy review.
- [x] Workspace backup now includes AI credit ledger. Local restore restores the ledger; cloud restore merges entries by tenant-scoped idempotency key and never deletes existing cloud ledger entries (safer than rollback). API test added; local verification pending. Full cloud restore rehearsal remains pending.
**Exit:** release checklist signed off and pilot workspace verified.

## AI Credits Ledger slice delivered (draft)
- Append-only ledger stored in local JSON for development; Supabase cloud persistence uses the dedicated `public.ai_credit_ledger` table with tenant-scoped unique idempotency keys and atomic database RPCs.
- Monthly included grants snapshot the current plan allowance and expire at the next UTC month boundary. On the first ledger grant for a month, the prior monthly meter count is backfilled into included/unmetered history so the new ledger does not reset the apparent balance.
- Successful local Ollama generation records a one-credit deduction with a request idempotency key. Included credits are used first; usage beyond included allowance while enforcement is disabled is recorded as `unmetered`, not a payable overage.
- Owner-only ledger API: read latest 50 records and append manual positive/negative adjustments with a required reason and audit event. Supabase cloud adjustments use an atomic RPC; local mode retains the JSON ledger.
- UI displays bucket balances and recent ledger entries. Purchase, refunds, top-up checkout and automatic purchased-credit consumption are not active.

## Durable AI generation reservations (draft migration)
- A new draft PostgreSQL migration adds tenant-scoped `ai_credit_reservations` with one-credit reservation identity, a bounded 15-minute lease, actor/task provenance, included/unmetered bucket snapshot and terminal state.
- The reserve RPC uses the same tenant advisory lock as the existing AI ledger RPC, expires abandoned reservations, subtracts active included-credit reservations before authorizing another generation, and rejects duplicate generation keys before Ollama is called.
- The settle RPC commits exactly one append-only usage entry on success or releases the reservation on failure. The database guard makes reservation identity immutable and allows only `reserved → committed/released/expired`.
- Cloud generation now reserves before contacting local Ollama and settles afterward; empty model output is not charged. Local JSON mode keeps its existing in-process reservation behaviour.
- The previous post-generation-only cloud usage RPC is revoked from service_role so the cloud path cannot bypass reservation. Purchased top-ups and admin-adjusted credits remain outside the spend policy; only included credits are reserved, with unmetered recording preserved when enforcement is disabled.
- The migration is **draft only**. It has not been applied; disposable PostgreSQL parser/runtime, rollback, two-session concurrency, timeout/retry and signed-in API tests remain release gates.
- Workspace backup/export intentionally carries committed AI ledger history, not in-flight reservations. A restore must not resurrect an active generation lease; abandoned leases expire in the source database and a restored workspace starts from settled ledger history. Database PITR remains a separate database-operator process.

## Remaining AI ledger hardening
- [x] Added a spawned-server API integration test covering unauthenticated denial, non-owner denial, owner read, invalid adjustment, idempotent adjustment retry and audit event. Verified locally: 43/43 tests, lint clean, build successful.
- [x] Supabase cloud ledger concurrency hardening: dedicated table, tenant-scoped advisory lock, unique idempotency constraint, atomic usage/grant/adjustment RPCs, server-role-only access. Deployed and verified concurrent calls with 1 included credit: exactly one usage succeeded and the other was blocked. Test rows were cleaned up.
- [ ] Define and implement the spend policy for admin-adjusted and purchased credits (included credits expire first; no purchased-credit/top-up flow is active).
- [ ] Add automated integration tests against Supabase RPCs and test cloud mode end-to-end in the server API.
- [x] Include AI credits ledger in workspace backup payload and restore; cloud restore performs idempotent append/merge, local restore restores the local ledger.

## First development slice after WP0
Implement **WP1 + WP2 only**: plan/entitlement domain and centralized server-side feature/limit resolution, using draft configurable plan records. Do not add checkout, recurring billing, real charges, or final credit deductions in this slice.

## Suggested milestone commits
1. `billing: add plan and entitlement domain model`
2. `billing: enforce centralized feature entitlements`
3. `billing: add usage meters`
4. `billing: add idempotent AI credit ledger`
5. `billing: add trial and subscription lifecycle`
6. `admin: add plan and workspace override console`
7. `billing: add workspace usage and subscription UI`
8. `billing: integrate approved payment gateway`
9. `release: verify billing and SaaS readiness`

## Working procedure
- Before each slice, inspect current branch, working tree and existing implementation.
- Make small related changes; preserve existing local-mode behavior.
- Run tests, lint and build after meaningful slices.
- Verify API enforcement independently from UI.
- Commit only focused changes and report exact files, tests and commit.
- Stop for explicit decisions, credentials, external/paid actions or unsafe migration steps; otherwise continue to the next planned slice.


## Architecture review — Super Admin prerequisites (2026-11-20)

Repository review of `production-readiness` confirms the current application is **single-workspace**, not yet a multi-tenant SaaS platform:
- Server persistence currently uses one workspace/settings/documents/roles/audit store (local JSON or cloud store keys), and the user directory is scoped to that instance.
- `user.isOwner` is the primary privileged boundary. The built-in `super-admin` role is a workspace role, not a platform-level identity or authorization capability.
- Subscription, trial, plan entitlements, AI ledger and audit events currently operate on the current workspace context; APIs do not accept or resolve a workspace/tenant ID.
- Therefore, a cross-customer Super Admin console cannot safely be implemented by simply exposing current owner endpoints or adding UI controls.

### Required prerequisite work before WP6 console
1. **Tenant/workspace identity model:** introduce stable workspace IDs and membership relationships; migrate existing single workspace/user data to a default tenant without data loss.
2. **Tenant-scoped persistence:** scope workspace data, settings, roles, documents, audit events, subscription and AI-credit ledger to workspace ID. Supabase RLS and server queries must enforce isolation.
3. **Platform admin identity:** create a separate platform-admin authorization boundary (environment/bootstrap-protected first admin, secure promotion process, MFA-ready design); never equate workspace owner or a role named “Super Admin” with platform administrator.
4. **Authorization helpers:** resolve tenant from authenticated membership; separate platform-admin routes from workspace-owner routes; avoid trusting client-supplied tenant IDs without server authorization.
5. **Migration and tests:** backward-compatible migration, tenant isolation tests (cross-tenant read/write denial), backups/restore scoped by tenant, and audit actor/tenant attribution.
6. **Only then implement Super Admin UI/API:** plan catalogue configuration/versioning, workspace list/search, subscription controls, trial extension, feature/limit overrides, AI credit allocation, module toggles and audit views.

### Foundation slice delivered (2026-11-20)
- [x] Additive Supabase schema: `workspace_memberships`, `platform_admins`, and `platform_admin_audit_events`.
- [x] All three tables have RLS enabled and browser roles revoked; service_role grants are server-only.
- [x] Migration applied to connected RecruitOS Supabase project and verified by table inspection.
- [x] Migration recorded as `20261120095807_recruitos_tenant_admin_foundation`.
- [ ] App-level membership lookup, tenant authorization and platform-admin bootstrap are not yet wired.
- [ ] Existing JSON users/workspace records are not yet migrated into memberships; no existing records changed.
- [ ] Cross-tenant isolation tests and application integration remain required.

Supabase security advisor reports the expected informational `RLS Enabled No Policy` notices for private server-only tables. This is intentional at this stage: browser roles have no table grants and server access uses the service role. Do not add browser policies until an authenticated tenant-scoped authorization design is implemented.

### Next milestone (revised)
Implement **server-side identity/membership resolution and secure platform-admin bootstrap** before the Super Admin console. Keep current trial and AI-ledger functionality operational during migration. Do not activate payments or enforcement for commercially unapproved draft plans.


## Platform Admin Foundation (2026-11-20)

- Platform admin authorization is server-side and based on the authenticated RecruitOS account email matching an active row in `platform_admins`; workspace roles and `isOwner` do not grant platform access.
- Bootstrap allowlist environment variable: `RECRUITOS_PLATFORM_ADMIN_EMAILS` (comma-separated email addresses). Startup inserts only missing rows; it does not reactivate revoked rows.
- Current workspace user records are synchronized to `workspace_memberships` at server startup and after user create/update/delete. Removed users are marked suspended.
- API foundation: `GET /api/platform-admin/status` and platform-admin-protected `GET /api/platform-admin/workspaces`. Workspace listing returns tenant metadata only and is audited.
- UI foundation: a Platform section appears only for active platform admins and contains a read-only workspace registry with tenant ID, member count, store count, created date, and last update.
- Platform Admin currently requires Supabase cloud persistence. No cross-tenant data operations, billing changes, plan edits, or payment actions are enabled yet.
- Before deploying, configure `RECRUITOS_PLATFORM_ADMIN_EMAILS` with the exact email of the intended platform admin account in the API hosting environment. Do not use workspace role labels as a substitute.

## Entitlement fail-closed hardening (2026-11-26)

A focused safety slice hardens the existing draft-plan entitlement helpers and the shared Node/Worker entitlement service:

- Unknown module names now deny access; only explicitly mapped modules with a `null` feature mapping are treated as included.
- Unknown feature keys and invalid minimum capability levels deny access.
- A missing, undefined, negative, fractional or malformed seat/job/storage limit is not interpreted as unlimited. Only an explicit `null` limit means unlimited.
- Invalid usage counts cannot authorize additional seats/jobs. Where limit configuration is missing or invalid, non-growth operations (deactivation, closing/filling/cancelling/on-hold jobs) remain possible, but usage increases are denied.
- Usage summaries distinguish invalid/missing limit configuration from explicit unlimited plans and do not advertise additional capacity.
- These guards do not publish or approve draft commercial prices, enable checkout, turn on billing enforcement, or change any workspace plan. Enforcement remains controlled by the existing server-side setting and requires commercial approval plus integration/release validation.

Focused regression coverage is in `server/entitlementSafety.test.js`. GitHub Actions were intentionally deferred under the runner-quota hold; no workflow was dispatched, rerun or retried.

## AI credit reservation backup safety follow-up (2026-11-27)

PR #119 adds backup-only, service-role-only `SECURITY INVOKER` wrappers for AI credit ledger export and restore. Each wrapper acquires the same tenant advisory transaction lock used by reserve/settle, checks for a `reserved` row whose expiry is still in the future, and only then delegates to the existing snapshot export or atomic import RPC. Ordinary billing reads continue to use the regular snapshot RPC and are not blocked by in-flight generation work.

Provider-independent reference-model and SQL source-contract tests cover concurrent reservation caps, duplicate keys, expiry, failure release, successful settlement, tenant isolation, rollback, and backup/restore boundaries. This does not replace disposable-PostgreSQL runtime/concurrency testing. The migration is unapplied and Worker backup/restore remains gated pending staging verification.
