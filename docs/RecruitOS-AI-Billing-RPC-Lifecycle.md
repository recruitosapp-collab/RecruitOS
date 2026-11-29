# RecruitOS AI/Billing RPC lifecycle — draft integration contract

## Scope

This document records the database/RPC foundation staged on the current RecruitOS integration chain. The SQL files are source-only drafts; none has been applied to Preview or Production. No plan packages, prices, credit quantities, subscriptions, customer rows or payment records are seeded.

## Migration order

Apply only in a disposable non-production PostgreSQL database, in this exact order:

Prerequisites already present on the current Platform Foundation base include `20261128160000_recruitos_public_api_credentials.sql` (the transaction-locked active-owner assertion) and `20261129160000_recruitos_integration_owner_membership_check.sql`.

1. `20261129170000_recruitos_data_migration_atomic_owner_guard.sql`
2. `20261129180000_recruitos_data_migration_attachment_manifest.sql`
3. `20261129190000_recruitos_ai_credit_reservations.sql`
4. `20261129191000_recruitos_ai_credit_ledger_semantics.sql`
5. `20261129192000_recruitos_worker_ai_entitlement_consent.sql`
6. `20261129193000_recruitos_worker_ai_tenant_consent.sql`
7. `20261129194000_recruitos_ai_credit_refund_owner_guard.sql`
8. `20261129195000_recruitos_worker_subscription_cashfree_lifecycle.sql`
9. `20261129196000_recruitos_worker_billing_read_projection.sql`
10. `20261129197000_recruitos_ai_credit_fifo_admin_adjustments.sql`
11. `20261129198000_recruitos_cashfree_ai_credit_topups.sql`
12. `20261129199000_recruitos_subscription_owner_role_guard.sql`

The AI/Billing migrations include dependency checks where required; apply the complete chain in this exact order and do not skip or reorder it. The ledger semantics check is `NOT VALID`: new writes are constrained, while legacy rows are not rewritten or validated during rollout.

## Tenant and credit invariants

- Every write RPC accepts an explicit tenant ID and takes the shared `ai-credit-ledger:<tenant UUID>` advisory transaction lock before reservation, settlement, grant, revoke, refund or related ledger mutation.
- Node/Worker repositories pin tenant identity from the authenticated runtime; browser payloads cannot choose a tenant.
- Direct table access is revoked from `public`, `anon` and `authenticated`; protected tables use RLS + FORCE RLS and reviewed service-role RPCs.
- Generation IDs and provider/event idempotency keys are unique within tenant scope. Ambiguous retries return the existing durable outcome or fail closed; they do not create a second debit/grant.
- FIFO reservation order is included credits, then unexpired purchased lots, then unexpired admin lots. Purchased/admin lots require an explicit expiry and deterministic `expires_at, created_at, id` ordering.
- Expired reservations and lots cannot settle as successful usage. Refunds must reference the original committed usage and cannot restore expired grant value.
- Existing unlinked historical usage that cannot be reconciled to a reservation/grant lot is not silently allocated.

## RPC families

- **AI reservation:** `recruitos_ai_credit_reserve`, `recruitos_ai_credit_settle_reservation`.
- **Plan/version snapshot and external-AI authorization:** `recruitos_get_ai_credit_snapshot`, `recruitos_authorize_ai_processing`, `recruitos_ai_credit_reserve_versioned`, `recruitos_ai_credit_settle_versioned`, `recruitos_ai_credit_refund`.
- **Subscription/Cashfree lifecycle:** `recruitos_assert_subscription_owner`, `recruitos_subscription_read`, `recruitos_subscription_start_trial`, `recruitos_subscription_cancel`, `recruitos_subscription_switch_free`, `recruitos_subscription_reconcile_expiry`, `recruitos_cashfree_create_order_intent`, `recruitos_cashfree_attach_provider_order`, `recruitos_cashfree_resolve_webhook_order`, `recruitos_cashfree_apply_payment_event`.
- **Billing projection and FIFO grants:** `recruitos_billing_read`, `recruitos_ai_credit_grant_available`, `recruitos_ai_credit_grant_admin`, `recruitos_ai_credit_revoke_admin`.
- **AI top-ups:** `recruitos_cashfree_create_ai_credit_topup_intent`, `recruitos_cashfree_attach_ai_credit_topup_provider_order`, `recruitos_cashfree_resolve_webhook_order`, `recruitos_cashfree_apply_ai_credit_topup_payment_event`.
- **Consent lifecycle:** `recruitos_set_ai_processing_consent`, `recruitos_read_ai_processing_consent`, `recruitos_authorize_ai_processing`.

All provider settlement is separate from order-intent creation. Browser-supplied price/credit amounts are ignored; immutable published plan/package versions determine amounts and validity. Top-up grants occur only after the verified Cashfree sandbox payment event is accepted by the tenant-locked RPC.

## Safety and current integration limits

- Cashfree provider operations remain explicit sandbox-only; missing sandbox mode, credentials, safe URLs or required bindings disable operations. No real payments are allowed.
- Consent audit stores bounded evidence references/hashes and authorization metadata, not prompt or document contents.
- The current draft stack now contains Worker-native Gemini generation/consent routes and Cashfree checkout/top-up/webhook routes, all behind separate default-off flags. Remaining product/API work includes subscription read/mutation, entitlement read, AI ledger read/adjustment, refund provider lifecycle and customer-facing billing/top-up UI. The existing Node/Ollama fallback remains separate. Its durable reserve-before-generation successor is not included in this current-Worker port; do not rely on the Node AI billing path until that successor is selectively ported and validated.
- All Worker flags remain default-off. Public API bearer keys must not gain owner-only billing, consent, migration or private-document access.
- No Production migration, Preview-to-Production copy, customer-data mutation, provider request, secret change or deployment is authorized by these source changes.

## Required release gates

1. Run all Node tests, Vite build and oxlint in a complete checkout.
2. Replay the eight migrations in order in disposable PostgreSQL; test rollback/reapply, RLS/FORCE RLS, grants, no-seed assertions and tenant isolation.
3. Exercise concurrent reserve/settle/refund/grant/revoke and Cashfree webhook replay under two synthetic tenants.
4. Integrate routes with owner-session auth and verify separate Preview credentials/tenant bindings.
5. Keep all flags off until authenticated Cloudflare Preview E2E and rollback evidence exist.

## Subscription and billing owner-role hardening — migration 20261129199000

The initial subscription owner assertion checked that the actor had an active tenant membership and a matching active `users.isOwner` snapshot, but it did not require `workspace_memberships.role_key = 'owner'`. A stale owner snapshot could therefore keep billing, subscription, AI grant/revoke mutations available after the membership role had been changed to a non-owner role.

The follow-up migration replaces the same RPC signature and requires all of the following before owner-only billing and consent mutations:
- The actor belongs to the requested tenant.
- The actor membership is active and has `role_key = 'owner'`.
- The matching tenant `users` snapshot is still active and marked owner.
- The membership row is locked `FOR SHARE` during the transaction so a concurrent role change cannot race the privileged operation.

This migration is source-only and unapplied. It must run after `20261129198000` and be tested in disposable PostgreSQL with owner, active-member, revoked-member, stale-owner-snapshot and two-tenant fixtures. Do not enable billing or consent routes until that validation passes.

The same migration also replaces `recruitos_set_ai_processing_consent` so both tenant-wide and candidate-scoped consent grant/withdraw operations call the shared owner assertion under the existing tenant AI-credit advisory lock. The separate consent-read RPC remains available to active tenant members; only consent mutations are owner-managed.
