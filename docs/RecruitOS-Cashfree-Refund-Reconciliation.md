# RecruitOS Cashfree Refund Webhook Reconciliation

Status: source-only implementation; Draft PR; no database migration or Worker deployment has been applied.

## Verified Cashfree contract

Checked against the current Cashfree Payments documentation on 2026-12-01:

- [Refund Status Events](https://www.cashfree.com/docs/api-reference/payments/latest/refunds/webhooks)
- [Create Refund / Refund Entity](https://www.cashfree.com/docs/api-reference/payments/latest/refunds/create-refund)
- [Get Refund](https://www.cashfree.com/docs/api-reference/payments/latest/refunds/get-refund)
- [Webhook Signature Verification](https://www.cashfree.com/docs/api-reference/payments/latest/webhooks/signature-verification)

For a merchant-initiated refund, Cashfree documents:

- Top-level `type: REFUND_STATUS_WEBHOOK`.
- `data.refund` object.
- `data.refund.order_id`: merchant order ID.
- `data.refund.cf_payment_id`: Cashfree payment ID.
- `data.refund.refund_id`: merchant refund ID.
- `data.refund.cf_refund_id`: Cashfree refund ID.
- `data.refund.refund_amount` and `refund_currency`.
- `data.refund.refund_status`.
- `data.refund.refund_type: MERCHANT_INITIATED` and `data.refund.entity: Refund`.
- Top-level `event_time`.

The documented refund statuses are `SUCCESS`, `PENDING`, `PENDING_APPROVAL`, `CANCELLED`, `ONHOLD`, and `REJECTED`. The API does not document `FAILED` as a refund status, so it is rejected.

Cashfree's signature contract uses the unmodified raw request body and the headers `x-webhook-timestamp` and `x-webhook-signature`. The signed bytes are timestamp concatenated with the exact raw body; the expected signature is Base64(HMAC-SHA256(secret, signed bytes)). The existing sandbox provider verifier implements this contract and is reused before JSON parsing.

## RecruitOS field mapping

The normalized Worker adapter passes only these verified fields to the service-role RPC:

| Cashfree field | RecruitOS persisted identity |
|---|---|
| `order_id` | `billing_payments.provider_order_reference` |
| `cf_payment_id` | `billing_payments.payment_reference` |
| `refund_id` | `billing_refund_events.provider_refund_id` on the `refund_submitted` event |
| `cf_refund_id` | Provider-generated refund reference stored in `billing_refund_provider_events.provider_refund_id` |
| `refund_amount` | Converted exactly to integer paise |
| `refund_currency` | Must be `INR` |
| `refund_status` | Strict documented status enum |
| `event_time` | Provider event timestamp |
| Raw body | SHA-256 digest only; raw body is never persisted |

The matching RPC accepts no tenant or actor ID. It resolves exactly one tenant by the combination of Cashfree merchant order ID, Cashfree payment ID, merchant refund ID, a verified payment registry row, and an existing submitted refund. No match is acknowledged as ignored; ambiguous identity or amount/currency mismatch fails closed.

## State mapping

- `SUCCESS` → append one `refund_succeeded` event.
- `CANCELLED` or `REJECTED` → append one `refund_failed` event.
- `PENDING`, `PENDING_APPROVAL`, or `ONHOLD` → append provider evidence only; the refund remains submitted.
- A duplicate raw payload hash returns the existing outcome.
- A repeated terminal status does not append another ledger transition.
- An opposite terminal status is recorded as a conflict and does not reverse the existing terminal event.
- Stale pending or out-of-order events do not regress a terminal refund.

Provider evidence is append-only, tenant-scoped and stores references/status/hash only. It never stores the raw webhook payload. The evidence table has forced RLS and no direct table grants, including to `service_role`; the security-definer reconciliation RPC is the only runtime entry point. Provider outcome rows use `event_source='cashfree_webhook'` with a null human actor ID; this avoids attributing an asynchronous provider event to the Owner who submitted the refund.

The Billing invoice-detail projection now includes the safe `eventSource` label and the UI displays `Cashfree` for provider outcomes versus `Workspace owner` for interactive ledger events. It does not expose actor UUIDs, provider refund IDs or payment references. A durably stored terminal conflict is acknowledged with HTTP 200 and `attentionRequired: true` so Cashfree does not retry the same contradictory event indefinitely; the conflict remains in the append-only provider event history.
Pending provider evidence and conflict outcomes are not yet exposed in the tenant Billing UI or Platform Admin reconciliation queue; they are retained in the restricted provider evidence table for a later read-only, tenant-authorized projection.

## Auto-refunds

Cashfree documents a separate `AUTO_REFUND_STATUS_WEBHOOK` envelope with `data.auto_refund`, including `event: AUTO-REFUND`, a provider refund ID, payment ID, amount/currency, status and auto-refund type. These events may occur before an order exists and do not contain the merchant refund ID used by RecruitOS's manual invoice-refund state machine.

RecruitOS validates the documented auto-refund envelope and acknowledges it as ignored. It does not attach an auto-refund to an invoice, subscription, or AI top-up without an exact persisted mapping. A separate auto-refund reconciliation design is required if those events must be represented in billing history.

## Safety and release gates

- The existing Worker webhook route remains feature-flagged off; this PR does not enable it.
- The RPC is service-role-only and does not accept caller tenant or actor identifiers.
- A source-only, default-off invoice refund route is added on the successor branch. No Cashfree provider request was made during implementation or validation.
- No real payment or refund is performed.
- No SQL migration is applied to Production or shared Preview.
- The read-only postflight is `supabase/verification/cashfree_refund_webhook_postflight.sql`.
- Before any enablement: run the migration chain in disposable PostgreSQL, verify grants/RLS/append-only triggers, test two-tenant ambiguity and idempotency, and run signed sandbox webhook fixtures in a genuinely isolated Preview environment.
- Stable Preview currently shares Supabase with Production; do not enable the route or run write-capable E2E until genuine database and tenant isolation are proven.


## Owner-only pending/conflict evidence read

The current billing branch adds a read-only endpoint:

- GET /api/billing/refund-reconciliation?limit=50
- Requires an authenticated current workspace Owner; the Worker checks the session and calls the current Owner assertion before reading.
- The service-role RPC recruitos_billing_refund_provider_evidence_read repeats the Owner assertion inside the database transaction and pins the query to the configured tenant.
- Returns only invoice number, provider status, pending/conflict outcome, integer-paise amount, currency and event/received timestamps.
- Does not return tenant/actor IDs, merchant/provider refund IDs, order/payment references, idempotency keys or payload hashes.
- Query is bounded to 1–100 rows and rejects duplicate/unknown query parameters.
- The Billing page displays pending provider status and conflicting terminal outcomes as read-only attention items. It does not initiate, retry, reverse or settle refunds.

The payment/refund evidence route is registered under RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED and is reserved while disabled, so it fails closed instead of falling through to a legacy handler. The flag remains default-off. No migration is applied and no Preview write is permitted until separate Supabase and tenant isolation are proven.


## Default dual-control policy for interactive refunds

The conservative release default is two-person control:

- The Owner who appends `refund_requested` cannot append `refund_approved` for the same tenant, invoice, payment and refund.
- The distinct approving Owner must be the actor who appends `refund_submitted`. A requester cannot trigger provider submission after another person approves.
- The rule is enforced by a database `BEFORE INSERT` trigger, not only by a Worker/UI check, so another service-role route cannot bypass it.
- Existing historical events are not rewritten. The read-only postflight reports historical same-actor approvals and non-approver submissions for review.
- PR #303 adds the database dual-control trigger. Its successor PR #304 adds a source-only default-off refund route. No Cashfree request was made during implementation or validation.

The PR #304 route uses the fixed sandbox origin only, fails closed unless explicit sandbox credentials are present, derives the merchant order reference and amount from the verified tenant payment registry and approved integer-paise refund, and reuses a stable merchant refund ID plus a UUID `x-idempotency-key` on every retry. It enforces Cashfree's six-month refund window and never accepts an order ID, payment ID or provider amount from the browser.

Cashfree's current Create Refund reference documents `POST /pg/orders/{order_id}/refunds`, the UUID `x-idempotency-key` retry header, a 3–40 character merchant `refund_id`, and the six-month transaction-age limit. Get Refund is `GET /pg/orders/{order_id}/refunds/{refund_id}` and returns the provider refund status. See the official [Create Refund API](https://www.cashfree.com/docs/api-reference/payments/latest/refunds/create-refund) and [Get Refund API](https://www.cashfree.com/docs/api-reference/payments/latest/refunds/get-refund).

Migration: `20261201140000_recruitos_billing_refund_dual_control.sql`. Read-only disposable-database postflight: `supabase/verification/billing_refund_dual_control_postflight.sql`.


Historical same-actor approvals are not rewritten by this migration. The postflight reports them for finance review; because the refund ledger is append-only and approved amounts remain reserved until a terminal failure event, do not auto-submit or silently release these historical approvals. Any remediation needs a separately reviewed, auditable finance decision.


## Default-off sandbox refund initiation

The successor branch adds `POST /api/billing/invoices/{invoiceId}/refunds` under `RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED`. The route is captured and reserved while the flag is false. It is not deployed or enabled.

The body supports three explicit actions:

- `request`: an active Owner supplies only a client-generated refund UUID, integer paise amount and reason.
- `approve`: a different active Owner supplies the same refund UUID and an internal approval reference. The database dual-control trigger remains authoritative.
- `submit`: only the approving Owner may submit. The route appends `refund_submitted` before the provider call, then uses the same refund UUID as Cashfree's UUID idempotency key and derives a stable merchant refund ID as `rfr` plus the UUID without hyphens.

The client cannot supply tenant, actor, payment reference, order reference, provider refund ID, amount at approval/submission, or provider idempotency key. The route derives payment identity from `recruitos_prepare_cashfree_refund`, which:

- Requires the service role and rechecks current tenant Owner membership.
- Requires exactly one invoice payment that matches the immutable INR invoice, the paid Cashfree order intent, its tax snapshot and an applied signed `PAYMENT_SUCCESS` webhook.
- Rejects cross-tenant ambiguity in both payment and merchant-order identities.
- For a request action, checks the requested integer-paise amount against the verified paid amount before inserting the refund-account snapshot. Enforces the six-calendar-month provider refund window using the verified payment registry's `paid_at` timestamp.
- Registers the immutable refund-account snapshot in the same database transaction; it does not contact Cashfree.

The Worker calls the fixed sandbox provider only after an independent approval and a persisted `refund_submitted` event. A timeout leaves the append-only event pending. On retry, the Worker first calls Get Refund for the same merchant refund ID. A provider 404 is the only condition that permits another Create Refund call, and that call reuses the same refund UUID, merchant refund ID and provider idempotency key. Any other Get Refund failure blocks resubmission. Provider Create/Get responses are checked against the approved order, payment, amount, currency and merchant refund ID. A Get Refund status is informational only: the route never marks a refund successful or failed from a provider read/create response; the signed `REFUND_STATUS_WEBHOOK` reconciliation remains the only terminal settlement path.

The API returns no provider order/payment/refund IDs. Refund request and approval references are internal audit facts, not proof of an external legal or bank approval. PR #305 adds Owner-only Billing UI controls for request, independent approval and sandbox submission. The UI requires complete invoice payment/refund history and exactly one registered Cashfree payment; the Worker/database still enforce current Owner membership, distinct requester/approver, payment identity, remaining balance and state transitions. A submitted refund can be checked/retried with the same refund ID, but provider lookup status is informational only and the signed refund webhook remains the terminal ledger authority. The UI does not verify the external finance approval reference.

Migration: `20261201150000_recruitos_cashfree_refund_payment_context.sql`. Tests added: `cashfreeRefundInitiation.test.js`, `cashfreeRefundProvider.test.js`, `cashfreeRefundRepository.test.js`, `cashfreeRefundInitiationMigration.test.js` and `cashfreeRefundRouteConfig.test.js`.

Release gates remain unchanged: run the complete billing migration chain in disposable PostgreSQL, verify cross-tenant uniqueness and concurrent dual-control behavior, execute the focused Node tests/full suite/build/lint, and prove separate Preview Supabase plus tenant isolation before enabling the route. The Worker flag remains default-off. No provider request, SQL application, deployment or write-capable Preview test occurred in this run.


## Terminal refund event provenance

The append-only refund ledger now enforces the provider/human boundary at the database table:

- `refund_requested`, `refund_approved`, `refund_submitted` and `refund_tax_reviewed` must be `event_source='workspace_owner'` with a non-null authenticated actor.
- `refund_succeeded` and `refund_failed` must be `event_source='cashfree_webhook'`, have a null actor, and include the provider refund ID.
- The generic Owner-authorized `recruitos_apply_billing_refund_event` RPC cannot create terminal outcomes. The signed, tenant-resolving `recruitos_reconcile_cashfree_refund_webhook` RPC remains the only supported terminal path.
- A database `BEFORE INSERT` trigger enforces this boundary independently of Worker route/UI code. Existing historical rows are not rewritten; run the read-only `supabase/verification/billing_refund_terminal_source_guard_postflight.sql` to report any pre-existing source anomalies and trigger readiness.
- Migration: `20261201160000_recruitos_billing_refund_terminal_source_guard.sql`. Source-contract tests: `worker-api/billingRefundTerminalSourceGuardMigration.test.js`.

This is source-only until PostgreSQL replay/rollback and the focused Node test run pass in a disposable validation environment. Do not apply it to Production or shared Preview. The Worker Billing/Cashfree flags remain default-off.


## Refund projection and invoice-detail regression reconciliation — 2026-12-02

PR #306 now carries the reviewed fixes from sibling PR #307. The UI projection accepts the existing refund_tax_reviewed event, validates Owner versus Cashfree webhook provenance, and treats orphan tax-review or mis-sourced terminal events as conflicts. Invoice-detail reads no longer depend on the separate invoice-list method. Focused tests are included in server/billingRefundUi.test.js and worker-api/cashfreeRefundProjection.test.js.

Existing CI evidence for these exact changes is PR #307 runs 46657273516 and 46657273496 (939 passed / 35 failed; no Billing-specific failures). PR #306's prior head still had one Billing-specific failure in run 46759692430 / 46759692597; the fix has been copied into PR #306 with Actions skipped to conserve quota. A new full-suite run on the reconciled PR #306 head has not been executed.
