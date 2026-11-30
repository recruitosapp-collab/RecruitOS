# RecruitOS Node-to-Worker Route Parity

Source snapshot: Node route baseline at pre-change HEAD `3a3959f103f217425a809dfa465b90b74d75da14`. Worker implementation snapshot is candidate commit `b946a13fb15d3240808882cd7b4e3fb777989458` (nine commits ahead of canonical HEAD; not yet integrated or deployed).

- Node route source: `server/index.js` blob `f02fc15699186e14f8df7c0209d71d5ca4e33348`
- Worker registry: `worker-api/routeConfig.js` blob `e510ba334476aa09bb467371fd892c27699e9ab6`
- Worker dispatcher: `worker.js` blob `c4ccca742098bc42e97cf6610b67432475d2c832`
- Billing read routes: `worker-api/billingReadRoutes.js` blob `b7d78e79b6211e72e899d9ff060b265f58b108a0`
- Tenant store: `worker-api/tenantStore.js` blob `33990bf0fd71bbd883c3c9d1e84e3d6a1326babf`
- Cashfree billing/verification handler: `worker-api/cashfreeBillingRoutes.js` blob `2a422a3db40780f2a0b604cc63d406da2e6fc176`
- Cashfree billing/verification tests: `worker-api/cashfreeBillingRoutes.test.js` blob `4d1ecf0503820316d2cc47c66df3a8081a98835e`
- Cashfree sandbox provider: `worker-api/cashfreeSandboxProvider.js` blob `c94524683d47ef64b69d8eeccc0af13fc6dca011`
- Cashfree sandbox provider tests: `worker-api/cashfreeSandboxProvider.test.js` blob `9cd92a8ae3548e857904b70f11400ba928a4df30`
- Billing UI: `src/Billing.jsx` blob `31e60d5402696a2f3c868b713d87410695ca0bf2`
- Published plan catalogue migration: `supabase/migrations/20261129196500_recruitos_published_plan_catalog.sql` blob `523ef1dd92a28df05b9c85bb25ddbfb9a62e550f`
- Owner subscription atomic migration: `supabase/migrations/20261130140000_recruitos_owner_subscription_atomic.sql` blob `fa9c4ac92e00b3082c9b45b4db50677941654842`

The dispatcher now imports a shared API-origin policy. Legacy fallback has no default Render origin and requires an explicit HTTPS origin plus exact host allowlist. Preview rejects Render-hosted API origins and continues to disable legacy fallback.

## Summary

| Measure | Count |
|---|---:|
| Explicit Node method/path combinations | 43 |
| Fully functional native Worker parity combinations | 33 |
| Additional edge-only compatibility handlers | 2 |
| Source-implemented but gated pending migration/Preview validation | 7 |
| Partially implemented native Node method/path | 1 |
| Remaining functional Node parity gaps | 0 |
| Canonical Worker route groups | 14 |

The 33 native registrations are the health, platform-admin status/workspace listing/controls/audit/details reads, auth/session, audit/team, roles, users, workspace, documents, settings, billing-read routes and signed workspace backup export. Platform-admin routes remain disabled in both checked-in configs until isolated tenant bindings and live authentication are verified. The native handler authenticates the current tenant session, checks the global `platform_admins` registry with the server-only service role, and requires an active platform-admin record before listing workspace metadata or reading controls/audit/details. Workspace-list, controls and details views record platform-admin audit events; audit reads are filtered by the target tenant and bounded to 500 events. Details return aggregate workspace, membership, usage and AI-credit summaries, not raw candidate records. Billing reads are opt-in: entitlements is available to authenticated members, subscription and AI-ledger reads require the active workspace owner. Expired-trial GET persistence now uses the owner-checked atomic subscription RPC and appends its audit event in the same transaction; the migration remains source-only and unapplied, and the billing Worker flag remains off. `POST /api/billing/ai-ledger` now has a source implementation using a new owner-checked atomic RPC with a tenant advisory lock, immutable idempotency matching and a non-negative admin-balance guard. The POST is reserved with HTTP 501 while the shared billing Worker flag is off; GET continues to use the legacy rollback path while that flag is off. Its migration is source-only and has not been applied, so the POST is not counted as accepted native parity. Platform-admin plan and trial mutations now have source handlers and a dedicated atomic SQL RPC migration; they remain disabled until disposable PostgreSQL replay/rollback and isolated Preview tests pass. The platform-admin plan, trial and credits mutations are source-implemented but remain disabled until disposable PostgreSQL replay/rollback and isolated Preview tests pass. The Cashfree webhook is source-implemented and registered, but remains gated until disposable PostgreSQL replay/rollback and signed Cashfree sandbox E2E pass. Its handler fails closed on signature-verification exceptions, requires a literal boolean result, validates a 64-character SHA-256 fingerprint and returns 503 when idempotent database apply fails. Candidate commit `f5f25e4` adds an owner-only `POST /api/billing/cashfree/verify` Worker endpoint: it resolves the stored order, binds it to the authenticated workspace, calls the fixed Cashfree sandbox Get Payments for an Order API, requires one captured SUCCESS payment with exact stored INR order/payment amounts, fingerprints a stable payment projection and applies the success event through the existing idempotent RPC. Cashfree's documented payment response can omit `order_currency`; the handler requires `payment_currency=INR` and rejects a non-INR `order_currency` when that optional field is present ([Cashfree payment response](https://github.com/cashfree/cashfree-pg/blob/main/docs/Payments.md)). The Billing UI now targets the Worker checkout/verify paths, retains an idempotency key across retries, rotates it after confirmed payment and refuses to charge draft plans without a published `planVersionId`. The UI therefore remains disabled while the API exposes only draft prices. Ten verification regression tests and three provider tests were added but have not run under the repository Node test runner. An isolated V8 harness executed 13 route scenarios, three provider lookup cases and three route-configuration cases. A route registration is not proof that the feature flag or credentials are enabled in Preview.

## Native Worker parity (33)

| Node method/path | Worker group | Coverage |
|---|---|---|
| `GET /api/health` | health | Native |
| `GET /api/platform-admin/status` | platform-admin | Native; opt-in and tenant-authenticated |
| `GET /api/platform-admin/workspaces` | platform-admin | Native; platform-admin-only, metadata projection and audited |
| `GET /api/platform-admin/workspaces/:id/controls` | platform-admin | Native; platform-admin-only, read-only and audited |
| `GET /api/platform-admin/workspaces/:id/audit` | platform-admin | Native; target-tenant filtered and bounded to 500 |
| `GET /api/platform-admin/workspaces/:id/details` | platform-admin | Native; aggregate-only workspace/member/usage/credit summary and audited |
| `GET /api/billing/entitlements` | billing-read | Native; authenticated tenant member, read-only |
| `GET /api/billing/subscription` | billing-read | Native; active workspace owner; expired trials persist through the tenant-locked settings+audit RPC; opt-in, flag off |
| `GET /api/billing/ai-ledger` | billing-read | Native; active workspace owner, tenant-bound ledger projection |
| `GET /api/auth/setup-status` | auth-session | Native |
| `POST /api/auth/setup` | auth-session | Native |
| `POST /api/auth/login` | auth-session | Native |
| `GET /api/auth/session` | auth-session | Native |
| `POST /api/auth/logout` | auth-session | Native |
| `GET /api/audit` | team | Native |
| `GET /api/roles` | team | Native |
| `POST /api/roles` | team | Native |
| `PATCH /api/roles/:id` | team | Native |
| `DELETE /api/roles/:id` | team | Native |
| `GET /api/users` | team | Native |
| `POST /api/users` | team | Native |
| `PATCH /api/users/:id` | team | Native |
| `DELETE /api/users/:id` | team | Native |
| `GET /api/workspace` | workspace | Native |
| `PUT /api/workspace` | workspace | Native |
| `GET /api/documents` | documents | Native |
| `PUT /api/documents` | documents | Native |
| `POST /api/documents` | documents | Native |
| `PATCH /api/documents/:id/retention` | documents | Native |
| `DELETE /api/documents/:id` | documents | Native |
| `GET /api/backup` | backup-read | Native; owner-only, tenant-bound signed export; opt-in |
| `GET /api/settings` | settings | Native |
| `PUT /api/settings` | settings | Native |

## Edge-only compatibility handlers (2; not full feature parity)

These legacy Node routes depend on an Ollama process at `127.0.0.1:11434`. A Cloudflare Worker cannot reach a user's device or run that local process. The Worker now reserves both paths and returns `LOCAL_AI_PROVIDER_UNAVAILABLE` instead of proxying to Render or implying that a local model is available.

| Node method/path | Worker group | Coverage |
|---|---|---|
| `GET /api/ai/models` | local-ai-compat | Native authenticated fail-closed response; no model discovery |
| `POST /api/ai/generate` | local-ai-compat | Native authenticated fail-closed response; no prompt forwarding or credit reservation |

The separate Gemini job-description flow remains available only through its own consented Worker endpoints. It does not silently substitute for candidate matching, CV parsing or email generation.

## Source-implemented but gated (7)

| Node method/path | Worker group | Status |
|---|---|---|
| `POST /api/billing/ai-ledger` | billing-read | Owner-only, same-origin, bounded JSON, session-derived actor and stable idempotency; reserved with HTTP 501 while the billing flag is off |
| `PATCH /api/platform-admin/workspaces/:id/controls` | platform-admin | Same-origin, bounded JSON, session-derived global-admin email; atomic controls/settings/audit RPC; platform-admin flag remains off so Node fallback continues |
| `PATCH /api/platform-admin/workspaces/:id/plan` | platform-admin | Session-derived global-admin email; new atomic subscription/plan RPC locks active admin, target agency and settings row, then writes settings plus platform audit; migration is source-only and route remains flag-gated |
| `PATCH /api/platform-admin/workspaces/:id/trial` | platform-admin | Session-derived global-admin email; same atomic RPC validates active-trial extension/end and writes settings plus platform audit; migration is source-only and route remains flag-gated |
| `POST /api/platform-admin/workspaces/:id/credits` | platform-admin | Session-derived global-admin email; dedicated atomic RPC locks active admin/tenant/ledger, enforces non-negative admin balance, idempotency and same-transaction platform audit; migration is source-only and route remains flag-gated |
| `POST /api/billing/cashfree/webhook` | cashfree-billing | Signed sandbox event only; strict event/status validation; persisted-order tenant resolution; amount/provider-order matching; idempotent database apply; feature flag remains off pending disposable PostgreSQL and sandbox E2E |
| `POST /api/backup/restore` | backup-read | Signed same-tenant v2 only; owner session and same-origin; encrypted attachment uploads precede one compare-and-swap store/ledger/audit RPC; migration source-only, flag remains off pending disposable PostgreSQL replay/rollback and isolated Preview E2E |

The AI-ledger source calls `recruitos_ai_credit_adjust_as_owner`, which verifies active owner membership inside the same transaction, serializes tenant ledger changes, rejects idempotency-key reuse with different content and prevents the admin credit bucket from becoming negative. Migration `20261130110000_recruitos_ai_credit_adjust_owner_atomic.sql` is not applied. Its POST is reserved with HTTP 501 while the billing flag is off. The platform-controls source calls `recruitos_platform_admin_update_workspace_controls`, which rechecks the active global platform-admin registry, locks the target tenant and writes controls, settings overrides and the `update_workspace_controls` audit event in one transaction. Migration `20261130120000_recruitos_platform_admin_controls_atomic.sql` is not applied. It rechecks and locks the active global platform-admin row, locks the target agency and controls/settings rows, fails closed on malformed settings payloads, and writes the controls, settings overrides and the legacy-compatible `update_workspace_controls` audit event in one transaction. Its Worker flag is off and the Node fallback remains active. Do not enable these Worker mutations until their disposable PostgreSQL migration replay/rollback, tenant isolation and authenticated Preview tests pass.

## Partially implemented native Node method/path (1)

`POST /api/billing/subscription` remains partially implemented: owner-authorized trial start and Free-plan downgrade use the tenant-locked settings+audit RPC, while paid checkout and verification are not native. The subscription GET expiry behavior is documented in the native route inventory; its migration remains source-only until disposable PostgreSQL replay/rollback and isolated Preview tests pass. Paid checkout/verification are now separate Worker-only Cashfree endpoints in the candidate source; the legacy Node POST remains partially implemented for Node method/path parity.

| Node method/path | Current native behavior | Remaining limitation |
|---|---|---|
| `POST /api/billing/subscription` | Owner-authorized `start_trial`, `switch_to_free` and `change_plan: free` use a tenant-locked settings+audit RPC. Route flag remains off so the existing Node fallback is preserved. | The Node-compatible POST still does not implement paid checkout/verification. The Billing UI uses separate Worker-only Cashfree endpoints; those are candidate-only and remain gated. |

## Remaining functional Node parity gaps (0)

### Platform Admin (0)

All four platform-admin write method/path combinations now have source handlers. The three new mutation handlers and the existing controls mutation remain flag-gated until their atomic migrations pass disposable PostgreSQL replay/rollback and isolated Preview authorization tests.

### Backup / restore (0 missing source implementations)

`POST /api/backup/restore` now has a native source handler and route registration. It is listed under source-implemented but gated, not accepted as cutover parity: the signed v2 restore contract, atomic service-role RPC and encrypted-file compensation must pass disposable PostgreSQL replay/rollback and isolated Preview E2E. The migration is source-only and unapplied. Legacy v1 backups remain on the existing Node compatibility path while the Worker flag is disabled.

### Billing / Cashfree (0 missing source implementations)

The webhook has a source implementation and is listed under gated routes above; it is not accepted as native cutover coverage until the Cashfree flag is enabled in isolated Preview and signed sandbox webhook E2E passes. Checkout and AI top-up Worker routes are Worker-only paths, not Node parity routes.

## Worker-only route groups (not part of the 43 Node routes)

- Public API v1 and integration management/webhooks.
- Data Migration jobs, chunks, preview, commit, download and cancellation.
- Gemini generation and consent.
- Cashfree checkout, payment verification and AI top-ups. The verification endpoint is owner-only, same-origin and tenant-bound; it reads only from the fixed sandbox API and applies only a captured, amount-matched INR SUCCESS payment through the idempotent database RPC. It is feature-gated and candidate-only.

## Cutover rule

Do not disable the legacy fallback or remove the Render upstream while partial subscription checkout/verification remains, backup restore is not enabled and proven in disposable PostgreSQL plus isolated Preview, or until auth, tenant isolation, CRUD, billing, documents, imports/exports and frontend E2E pass in isolated Preview. The two local Ollama compatibility routes must remain explicitly fail-closed on Cloudflare, and the gated Cashfree webhook must pass signed sandbox event tests before native cutover.

- Backup export handler: `worker-api/backupRoutes.js` blob `ffbf8a446ca68218b35396af7c99bc4eabf87857`
- Backup restore handler: `worker-api/backupRestoreRoutes.js` blob `379f0ae533d4688e4c31fa60b6f96a1e237b4f78`
- Backup restore atomic migration: `supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql` blob `443af6d0bb9c677ea5b330638dc50f22f12300b6` (candidate syntax correction; source-only; not applied)
- Backup restore migration tests: `worker-api/backupRestoreMigration.test.js` blob `533c4e7c5e67110eac08d1c41f3721f68c49b76c` (candidate-only; PostgreSQL validation pending)

## Backup restore source implementation

The native POST /api/backup/restore handler accepts signed, tenant-bound v2 backups only. It verifies the active owner identity and HMAC before encrypted attachment uploads, then calls one tenant-locked compare-and-swap RPC to replace workspace stores, merge AI-credit history idempotently and append the restore audit event. It preserves current billing settings, user accounts, sessions and existing audit history. The restore migration is source-only and has not been applied; the existing backup feature flag remains off. See `docs/RecruitOS-Backup-Restore-Contract.md`.


## Published plan catalogue candidate (not counted as a Node route)

Candidate commit `b946a13fb15d3240808882cd7b4e3fb777989458` adds `public.recruitos_published_plan_catalog(integer)`, a service-role-only RPC that returns the latest currently effective published version for each active plan. It does not seed prices or change RLS. The Worker tenant repository validates the response, and both `GET /api/billing/subscription` and `GET /api/billing/entitlements` now expose only published catalogue rows rather than draft price data. The Billing UI requires a positive price for the selected interval and a valid published plan version before checkout. This is an internal RPC/read-path improvement, not an additional Node method/path, so the 43-route count is unchanged.

The subscription-source mismatch is corrected in the current candidate: subscription GET reconciles expiry and reads the owner-checked `recruitos_billing_read` projection, so successful Cashfree reconciliation is reflected from `public.subscriptions`. The billing flag remains disabled until disposable Preview PostgreSQL replay/rollback and isolated tenant E2E pass.


## Subscription projection integration (candidate, not deployed)

The billing subscription GET path now calls the tenant-bound `recruitos_subscription_reconcile_expiry` RPC and then the owner-checked `recruitos_billing_read` projection. It sources paid subscription state from `public.subscriptions`, the same table updated by Cashfree payment reconciliation, and fails closed if reconciliation/projection is unavailable. Published plan-version entitlements are used when the database projection says entitlements are active; expired/cancelled states receive Free entitlements. The Worker billing route flag remains disabled pending isolated Preview database, backup and rollback verification.


The owner-setup reconciliation migration source is restored under the already-applied version `20261130084827`; the previous duplicate candidate filename is removed. The function was verified read-only in the shared database; no migration was applied.


## Latest verified stable Preview artifact (2026-11-30)

Commit `17bc983f68ba7ae986fb0219f108ae8abeec857f` passed the full Cloudflare Workers Builds command (915/915 tests, lint with 18 warnings/0 errors, Vite production build) and deployed to the existing stable Preview Worker. Worker version 13 `73d019df-cc4e-4f6d-9c8c-82e3191fce39` is allocated 100% under deployment `8ca3ae70-cf15-4cff-895f-21ca921fd4fa`. HTTP smoke tests remain unverified because workers.dev requests are blocked by the execution environment. Preview and Production share a Supabase project URL; no database writes or migrations were performed.
