# RecruitOS Billing Refund Reconciliation

Status: provider-independent in-memory domain helper plus a prepared PostgreSQL persistence contract; not connected to an API or Cashfree refund API.

## Refund lifecycle

The pure helper in \`server/billingRefundLedger.js\` models an append-only sequence:

1. \`refund_requested\` — records a finance/customer request only; it does not reserve paid balance or contact a provider.
2. \`refund_approved\` — requires an explicit approver identity and approval reference. The amount is reserved against the invoice's remaining paid balance.
3. \`refund_submitted\` — records the provider refund ID and provider idempotency key after an external submission has been separately authorized and performed.
4. \`refund_succeeded\` or \`refund_failed\` — records a verified provider outcome. A failed refund releases the pending amount; only a successful refund reduces the refundable balance.
5. \`refund_tax_reviewed\` — records finance's explicit GST disposition after provider success: credit note issued, no GST adjustment required, or not applicable for a non-GST invoice.

All INR values are parsed into integer paise. Event keys are deterministic per refund transition. A retry with the same transition data is idempotent; reusing a key with different details is rejected. Provider refund IDs and provider idempotency keys cannot be reused by another refund in the same ledger.

## Reconciliation rules

- Requests are linked to a paid INR invoice and its verified payment reference.
- An unapproved request is visible but does not reserve the refundable balance.
- Approved/submitted refunds reserve the amount to prevent a second approval from over-refunding the same paid invoice.
- Successful refunds reduce the remaining refundable amount exactly once.
- A provider failure releases the reserved amount without changing the paid balance.
- A successful refund on an invoice with GST remains tax-review-pending until an explicit tax disposition is recorded.
- A credit-note reference is only a reference supplied by finance; this helper does not verify statutory eligibility, tax rates, place of supply, GST return treatment, or the underlying credit-note document.

## Safety and limitations

- This module makes no HTTP/network calls and does not contain or request Cashfree credentials.
- It does not issue, submit, retry, or execute a refund. Human authorization and the external provider operation remain separate steps.
- The helper is a pure in-memory domain model. It is not a database transaction, distributed lock, tenant store, or durable ledger. Do not use it as production refund authorization until it is persisted behind tenant-scoped database constraints/RPCs with atomic approval and balance reservation.
- The caller must authenticate the requester, verify that \`approvedBy\` is an authorized workspace owner/finance approver, and verify provider outcomes from an authenticated provider response/webhook.
- Do not treat a recorded credit-note reference as statutory tax approval.

## Verification

- \`server/billingRefundLedger.test.js\`: 23 focused Node.js 22 tests.
- No Cashfree sandbox request, real payment credential, production database, migration, deployment, or GitHub Actions workflow was used.
- Full repository test/build/lint remains deferred under the CI hold.

## Persistent ledger follow-up

A separate follow-up now prepares billing_refund_accounts and append-only billing_refund_events, two service-role-only atomic RPCs, a tenant-closed Supabase repository adapter, and a read-only catalog postflight. The adapter is not wired to an API, and the migration is not applied. The immutable payment snapshot remains a bridge until normalized SaaS billing_invoices and billing_payments source tables exist. See docs/RecruitOS-Billing-Refund-Persistence.md for the exact boundary and rollout gates.
