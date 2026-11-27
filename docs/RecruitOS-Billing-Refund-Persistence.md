# RecruitOS Billing Refund Persistence

Status: prepared PostgreSQL persistence contract; not applied and not connected to an API or payment provider.

## Purpose

This slice moves the provider-independent refund state machine toward durable, tenant-scoped storage without activating checkout, refund submission, or any external payment operation.

## Database objects

- billing_refund_accounts is an immutable server-attested snapshot for one verified INR payment against one subscription invoice. It records tenant, invoice UUID, verified payment reference, paid paise, GST paise and the registering actor.
- billing_refund_events is the append-only event history. Each refund has a monotonic sequence number, a deterministic transition idempotency key, integer-paise amount, actor UUID and only the fields relevant to that transition.
- The account row references public.agencies(id) and the event rows have a composite tenant/invoice/payment foreign key to the account snapshot.
- The current SaaS billing_invoices and billing_payments source tables do not yet exist in the relational schema. The account snapshot is an explicit bridge, not a substitute for those future normalized tables. Add their composite foreign keys in a later migration after those source tables and their verified-payment lifecycle exist.

## Atomic RPC contract

### recruitos_register_billing_refund_account

Registers the verified invoice/payment snapshot once. A retry with identical currency, paid amount and GST amount is idempotent. A conflicting snapshot is rejected. The caller must first load the invoice and verify the paid provider transaction server-side; this RPC does not verify a provider response itself.

### recruitos_apply_billing_refund_event

Appends one state transition under two advisory locks acquired in a fixed order: tenant/refund identity first, then tenant/invoice/payment balance. It then locks the immutable account snapshot row. This prevents the same refund UUID being raced across two payment references while also serializing balance reservations.

- refund_requested records a request only; it does not reserve balance.
- refund_approved reserves the amount atomically against all other approved, pending and successful refunds for the same verified payment.
- refund_submitted records a provider refund reference and provider idempotency key after a separately authorized provider operation.
- refund_succeeded permanently consumes refundable balance once.
- refund_failed releases the approved reservation.
- refund_tax_reviewed requires a successful refund and an explicit GST/credit-note disposition.

The RPC does not call Cashfree, create a provider refund, issue a credit note, or infer finance approval.

## Security boundary

- Both tables have RLS enabled and forced.
- Browser roles (anon, authenticated, public) receive no table access or RPC execution.
- The server-only service_role receives SELECT access and RPC execution; inserts happen inside the SECURITY DEFINER RPCs.
- Privileged functions pin search_path to pg_catalog, pg_temp and schema-qualify application relations.
- Both account snapshots and event history reject UPDATE and DELETE through append-only triggers.
- Provider refund IDs and provider idempotency keys are unique per tenant on submission events.
- The repository closes over one validated tenant UUID, supplies tenant filters on reads, checks returned row scope and limits each read to at most 999 returned rows (fetching one extra row to detect truncation) and marks bounded reads as truncated rather than presenting them as complete.

## Integration gates

This repository adapter is not wired to a route yet. Before enabling it:

1. Implement normalized billing_invoices and billing_payments source-of-truth tables and link refund accounts with tenant-aware composite foreign keys.
2. Add authenticated owner/finance authorization before request approval or any future provider submission.
3. Register an account only from a server-side invoice/payment record whose provider payment was independently verified.
4. Add verified webhook signature/replay handling before recording provider outcomes.
5. Run the migration, read-only postflight, rollback tests and two-session approval/refund race tests in a disposable non-production PostgreSQL/Supabase project.
6. Review GST credit-note eligibility, tax allocation and statutory reporting separately.

## Verification and safety

- server/billingRefundPersistence.test.js: 14 focused Node.js tests using a mocked Supabase client; no network/database connection.
- The SQL received lexical checks for balanced parentheses and three balanced dollar-quoted function bodies, plus source-contract assertions.
- PostgreSQL parsing/execution, RLS runtime tests, rollback/concurrency tests and full repository test/build/lint have not been run.
- Migration and postflight are prepared only. No shared/production database was changed.
- No Cashfree credentials were read and no checkout, refund, webhook, deployment or production operation was performed.

## Normalized invoice/payment source follow-up

A child migration prepares immutable tenant-scoped SaaS invoice and verified-payment tables. Refund accounts gain composite tenant-aware invoice/payment foreign keys (initially NOT VALID) and a BEFORE INSERT guard that requires exact currency, paid amount and GST equality with the registered payment. See docs/RecruitOS-Billing-Invoice-Payment-Registry.md for the source contract and rollout gates.

The registry is not applied or connected to an authenticated API. Payment registration accepts only a server-attested verified capture; it does not call Cashfree or verify a webhook. Existing refund rows must be reconciled with the read-only postflight before FK validation in a separately reviewed disposable-database step.
