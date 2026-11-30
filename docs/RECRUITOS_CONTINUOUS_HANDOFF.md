# RecruitOS Continuous Handoff — AI Billing & Release

Last reconciled: 2026-12-01.

## Canonical integration base

The current P0 customer-data portability chain is:

1. PR #188 — Cloudflare Platform Foundation.
2. PR #276 — atomic Data Migration owner authorization.
3. PR #277 — export snapshot consistency.
4. PR #278 — Gemini, AI credits, subscriptions and Cashfree Worker integration.
5. PR #279 — Cashfree webhook hardening.

Current canonical parent for AI Billing follow-up is PR #279, branch `codex/cashfree-webhook-hardening-current-data-migration-20261129-r1`, head `e24519feb682ae2a7b6dae826df0daf5609c55de`.

## Current child branch — PR #291

Review: https://github.com/recruitosapp-collab/RecruitOS/pull/291.  
Branch: `codex/billing-invoice-refund-registry-current-data-migration-20261201-r1`, based directly on PR #279.  
Source implementation commit: `ff81352e7a185c626a0f19a890fdfe32876283df`. PR #291 is Draft; recheck GitHub mergeability before review/merge.

This child selectively ports the existing invoice/payment registry and append-only refund ledger from the separate billing stack, then adds a read-only Cashfree order-status projection:

- `20261130180000_recruitos_billing_refund_ledger.sql`
- `20261130181000_recruitos_billing_invoice_payment_registry.sql`
- `20261201090000_recruitos_cashfree_order_status_read.sql`
- `worker-api/billingRegistryRepository.js`
- Tenant-scoped Owner-only `GET /api/billing/cashfree/orders/{order_id}`
- The order-status RPC reads subscription and AI top-up orders under the configured tenant and current Owner actor. It does not call Cashfree or mutate payment state. Only the signed payment webhook settlement RPCs can change payment state.
- The route is reserved while disabled. When enabled, order-status read needs tenant Supabase bindings but no Cashfree provider credentials. The Cashfree route flag remains default-off.

## Divergent source stack — do not merge directly

PRs #286 → #287 → #289 → #290 form a separate billing stack. PR #290 is mergeable relative to PR #289, but that stack does not include the canonical P0 Data Migration PRs #276/#277/#278/#279. Several files overlap with the canonical branch, including `src/Billing.jsx`, `worker-api/cashfreeBillingRepository.js`, `worker-api/cashfreeBillingRoutes.js`, and `worker-api/routeConfig.js`.

Do not merge PR #290 directly into the release. Treat it as a source/reference stack and selectively port unique work onto the PR #279 chain. The current child branch ports invoice/refund registry and order-status backend only.

Unique work still to port from that source stack:
- Durable Billing read projection and plan-version catalogue from PR #287.
- Platform Admin plan draft/publish workflow and independent business-owner approval controls from PR #289.
- Billing checkout/return UI using the Worker-native checkout and exact order-status read endpoints. The current canonical `src/Billing.jsx` still uses the legacy `verify_checkout` action; do not claim the UI readback is complete until this is removed.

The duplicate migration-version correction on the separate #289 stack renamed its Preview owner-setup reconcile migration from `20261130100000` to `20261130105000`. The canonical #279 chain did not contain that duplicate and does not need that rename.

## Refund lifecycle security gate

The existing `recruitos_apply_billing_refund_event` RPC requires an active Owner assertion for every event. Do not call it directly from a Cashfree webhook. Implement a separate service-role-only webhook reconciliation RPC that:
- Resolves tenant from exact persisted Cashfree order/refund identifiers, never from client input.
- Verifies provider refund ID, order ID, amount and currency against the submitted refund.
- Uses deterministic idempotency keys and append-only terminal events for replay protection.
- Does not require an interactive Owner session after a refund was validly submitted.

The current refund event RPC also does not enforce that requester and approver are different actors. Decide whether dual control is required before exposing refund initiation. Cashfree refund initiation must remain sandbox-only, fixed-origin, signed/replay-safe, and default-off. No provider request has been made.

## Other existing work to reconcile

- PR #257 contains a newer Node/Ollama durable AI reservation implementation, but it is based on a separate Data Migration branch (#256). Port it selectively to the canonical #279 chain; do not merge the old branch wholesale.
- PR #248 is an older Node/Ollama reservation branch and should be treated as superseded unless a unique change is found.
- No open PR was found for AI CV analysis/candidate matching or AI voice/video interview consent. Inspect existing Worker and UI modules before creating new implementations; avoid duplicating existing candidate AI or interview code.

## Safety and release gates

- No Production or shared Preview database migration has been applied.
- Stable Preview shares Supabase with Production. Do not run write-capable E2E or enable DB-writing Worker routes until genuine Preview database isolation and tenant isolation are proven.
- No Cashfree/Gemini provider request or real payment has been made.
- No secret values, Production Worker/DNS changes, paid resources or deployments.
- Focused source-contract checks are not full Node tests. Full Node tests, Vite build, oxlint, disposable PostgreSQL chronological replay/rollback and isolated Preview acceptance remain required.

## Next priorities

1. Finish reviewable invoice/payment/refund registry + order-status backend child PR on #279.
2. Port PR #287 durable Billing read and immutable plan catalogue onto the same canonical chain.
3. Port PR #289 Platform Admin plan publication/approval UI and APIs onto that chain.
4. Replace legacy `verify_checkout` with Worker checkout and exact order-status readback; keep sandbox route flags default-off.
5. Implement the service-role-only refund webhook reconciliation RPC, then sandbox refund initiation and provider outcome reconciliation.
6. Port PR #257 Node/Ollama durable reserve/settle/release.
7. Inspect and implement missing AI CV analysis/matching and consented voice/video interview routes only after checking existing modules.
8. Run full local tests/build/lint and disposable PostgreSQL replay/rollback; only then consider isolated Preview acceptance.
