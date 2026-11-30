# RecruitOS Continuous Handoff — AI Billing & Release

Last reviewed: 2026-11-30
Repository: `recruitosapp-collab/RecruitOS`
Workstream: AI Billing & Release

## Canonical repository state

- The active integration base for this work is `codex/billing-preview-draft-catalogue-clean-20261130`, at base commit `b5c3b05480b4a59d97b95ea6f80fad86530f4557`.
- This is a long-lived integration branch, not the default branch. Keep billing follow-up PRs based on this branch until the integration chain is reconciled with `main`; do not recreate its existing Worker, migration, or UI layers.
- Separate candidate branches exist for invoice/payment source registry and refund-ledger work: `codex/billing-invoice-payment-source-registry`, `codex/billing-refund-postgres-ledger`, and `codex/cashfree-refund-reconciliation-ledger`. They are not part of the current billing integration base. Inspect and reconcile their migrations/RPCs before porting anything; do not create duplicate invoice or refund tables.
- The repository did not contain `docs/RECRUITOS_CONTINUOUS_HANDOFF.md` on the default branch or current integration base before this work. This file is the durable handoff record.
- The only open issue surfaced by the current repository issue search is [#281 — CV-assisted candidate profile creation and CSV/Excel bulk import](https://github.com/recruitosapp-collab/RecruitOS/issues/281). Treat its Preview tenant-isolation acceptance criterion as blocked until a genuinely isolated Preview Supabase project is proven.

## Changes in the current review branch

Branch: `codex/billing-owner-read-draft-catalogue-guard-20261130`

Base: `codex/billing-preview-draft-catalogue-clean-20261130`

- Billing owner-only reads and mutations now require the existing database-backed `aiCredits.assertOwner({ actorId })` check after the session-derived user snapshot check. The result must explicitly be `{ allowed: true }`; missing, false, revoked, or unavailable assertions fail closed before subscription settings or the AI ledger are read.
- The assertion RPC requires an active `workspace_memberships.role_key = 'owner'` row and a matching active owner snapshot, with a row lock. A cached `users.isOwner` value alone is not treated as sufficient authorization.
- The subscription response now exposes `catalogue.version`, `catalogue.draft`, and `catalogue.publicPlans`. Checkout is reported available only when the catalogue is explicitly published and the sandbox provider is ready.
- The Billing UI treats missing publication metadata as draft, removes its duplicated hard-coded draft plan fallback, labels draft totals as not payable, hides payment-phone collection while the catalogue is draft, and disables checkout.
- When a published plan is eventually supplied, the UI uses the Cashfree Worker checkout contract (`planVersionId`, billing interval, normalized phone, and a UUID idempotency key) and requires `mode = sandbox` plus a non-empty payment session.
- The old `POST /api/billing/subscription` `start_checkout` / `verify_checkout` calls were incompatible with the Worker routes. Checkout now targets `POST /api/billing/cashfree/checkout`. Payment return/refresh is read-only and never claims payment success; it waits for the signed server-side webhook to update subscription state.
- Regression coverage was added for stale/demoted owner membership, missing or negative owner assertions, draft catalogue checkout blocking, Cashfree request shape, and read-only payment-return behavior.

## Current Worker and release posture

- The Worker has separate `billing-read`, `cashfree-billing`, and `ai-generation` dispatch groups.
- `wrangler.jsonc` and `wrangler.preview.jsonc` keep billing, Gemini, Cashfree, and other customer-facing Worker route flags disabled by default. Do not enable them as part of this handoff.
- Preview config has dedicated binding names and a production-tenant-reference guard, but this is not proof of independent Supabase storage. Stable Preview must be treated as sharing Production Supabase until a separate Preview Supabase project and tenant isolation are proven.
- No write-capable Preview E2E, database migration, deployment, production mutation, DNS change, secret change, paid resource, or payment was performed.

## Verified implementation boundaries

- Worker Gemini is currently limited to tenant-owned job-description generation. The Worker explicitly rejects candidate CV parsing, candidate matching, and recruitment-email tasks; those remain local-only. Do not enable candidate-bearing Gemini prompts without record-bound candidate consent, tenant-owned source resolution, PII minimization, and audit evidence.
- The current Worker route registry does not contain AI voice/video interview endpoints. The existing Interviews UI is scheduling/record management, not an AI interview provider integration.
- Node/Ollama durable reserve-before-generation parity is not yet fully ported to the current Worker integration chain.
- Platform Admin has workspace-level plan overrides and AI credit adjustments. A global plan catalogue draft/edit/publish UI and API are not yet verified.
- The current public plan list is a draft proposal, not an approved commercial catalogue. No plan prices, limits, or credit quantities should be treated as approved or used to create Cashfree orders until immutable published `plan_versions` are exposed to the Billing UI.
- The database has a durable `recruitos_billing_read` projection RPC, but the current Worker billing-read route still uses legacy workspace settings for the subscription screen. Wire the durable projection and published plan catalogue into the route before enabling billing.
- Cashfree checkout and signed webhook persistence are present behind disabled flags. The Billing UI now uses the checkout endpoint contract, but checkout intentionally remains unavailable while the catalogue is draft. Exact order-status readback and provider refund lifecycle still need a tenant-scoped design.
- Invoice/payment registry and refund-ledger work exists on separate branches; reconcile it against the current integration base before adding further invoice or refund migrations.

## Next priorities

1. Wire the existing tenant-locked `recruitos_billing_read` RPC into the Worker Billing read route and add a tenant-scoped published-plan catalogue read projection that returns immutable `planVersionId` values. Keep checkout disabled until published versions exist.
2. Add a Platform Admin global plan catalogue workflow: draft, validate, publish immutable version, audit actor/reason, and never publish commercial values without explicit business approval.
3. Add a tenant-scoped Cashfree order-status read projection so the return page can show the exact order's pending/paid/failed state without mutating payment state. Continue to treat only signed webhooks as payment authority.
4. Reconcile invoice/payment registry and refund-ledger candidate branches; then implement sandbox-only refund initiation, webhook reconciliation, replay protection, and idempotent ledger reversal.
5. Port Node/Ollama durable reservation/settlement without weakening current tenant and idempotency guarantees.
6. Implement candidate CV analysis/matching only after server-side record binding, candidate consent, redaction, retention controls, and reviewer approval are complete. Track issue #281 without using shared-Preview write tests.
7. Design AI voice/video interview routes only with explicit participant consent, retention/deletion controls, and tenant-scoped recording access.
8. Run focused local Node tests, full test/build/lint when available, and chronological disposable-PostgreSQL replay/rollback. Do not use shared stable Preview for write-capable E2E.
9. Only after release evidence is complete, plan a separate Worker cutover/rollback review. Do not remove Render in this workstream without a verified rollback path.

## Latest review evidence

- Draft PR: [#286](https://github.com/recruitosapp-collab/RecruitOS/pull/286), targeting `codex/billing-preview-draft-catalogue-clean-20261130`.
- The branch currently compares as 10 commits ahead and 0 behind its base. GitHub's PR creation response reported `mergeable: false`; do not merge until a fresh PR status confirms the reason is resolved.
- Focused source-contract review: 10/10 checks passed. This is not a Node test run.
- PR-triggered GitHub Actions runs #807 (RecruitOS CI) and #1406 (Quality checks) completed with failure. Their jobs returned `steps: null` and `logs_url: null`; no test/build/lint command execution is evidenced. No rerun was started to conserve Actions quota.
- No local Node test runner, Vite build, oxlint, PostgreSQL replay, or deployment was executed in this run.

## Test and evidence policy

- Source-contract checks are not full Node tests. Report them separately.
- Do not claim GitHub Actions, build, lint, PostgreSQL replay, or deployment succeeded unless an actual run/result is available.
- Conserve Actions quota; prefer focused local tests and inspect runner/job evidence before any rerun.
- Never copy Preview data into Production or mutate Production.
- Never export passwords, session tokens, API secrets, or another tenant's data.
- No real payments. Cashfree remains sandbox-only and fail-closed when configuration or published plan versions are absent.
