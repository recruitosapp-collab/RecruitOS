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
- No refund initiation endpoint or Cashfree provider API request is added.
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

The route is registered under RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED and is reserved while disabled, so it fails closed instead of falling through to a legacy handler. The flag remains default-off. No migration is applied and no Preview write is permitted until separate Supabase and tenant isolation are proven.


## Default dual-control policy for interactive refunds

The conservative release default is two-person control:

- The Owner who appends `refund_requested` cannot append `refund_approved` for the same tenant, invoice, payment and refund.
- The distinct approving Owner must be the actor who appends `refund_submitted`. A requester cannot trigger provider submission after another person approves.
- The rule is enforced by a database `BEFORE INSERT` trigger, not only by a Worker/UI check, so another service-role route cannot bypass it.
- Existing historical events are not rewritten. The read-only postflight reports historical same-actor approvals and non-approver submissions for review.
- This change adds no refund-initiation route and makes no Cashfree request. The Cashfree route remains default-off.

A future initiation route must use the fixed sandbox origin only, fail closed unless explicit sandbox credentials are present, derive the merchant order reference and amount from the verified tenant payment registry and approved integer-paise refund, and reuse a stable merchant refund ID plus a UUID `x-idempotency-key` on every retry. It must enforce Cashfree's six-month refund window and never accept an order ID or amount from the browser.

Cashfree's current Create Refund reference documents `POST /pg/orders/{order_id}/refunds`, the UUID `x-idempotency-key` retry header, a 3–40 character merchant `refund_id`, and the six-month transaction-age limit. See the official [Create Refund API](https://www.cashfree.com/docs/api-reference/payments/latest/refunds/create-refund).

Migration: `20261201140000_recruitos_billing_refund_dual_control.sql`. Read-only disposable-database postflight: `supabase/verification/billing_refund_dual_control_postflight.sql`.


Historical same-actor approvals are not rewritten by this migration. The postflight reports them for finance review; because the refund ledger is append-only and approved amounts remain reserved until a terminal failure event, do not auto-submit or silently release these historical approvals. Any remediation needs a separately reviewed, auditable finance decision.
