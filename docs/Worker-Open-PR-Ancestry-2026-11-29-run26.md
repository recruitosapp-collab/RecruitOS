# RecruitOS Worker / Cloudflare branch ancestry — Run 26

Date: 2026-11-29 (Asia/Kolkata)

Scope: individually compared 79 branch refs selected from current Worker, Cloudflare, tenant-security and agreement/billing branch searches. Every row is an exact GitHub compare against `main`; no branch was merged as part of this audit.

## Summary

- Main SHA: `b714c7a6840ca05a1760b106e3437d2c2667beba`
- Worker-named refs: 69; 58 have main as exact merge base and 0 behind; 11 diverged.
- Cloudflare-named refs: 4; 3 have main as exact merge base and 0 behind; 1 diverged.
- Additional tenant/core-agreement refs: 6; all 6 diverged.
- Total individually compared in this run: 79; 61 exact main-ancestor / zero-behind; 18 diverged.
- The previous Run 25 broader keyword-sliced ledger covered 148 unique refs. This Run 26 file records the 79 refs re-compared here; it does not claim the other 69 were re-fetched in this run.

## Exact comparison matrix

Ahead/behind counts are relative to `main`. Main-ancestor rows use the exact main SHA as merge base. Diverged rows include their individual merge-base SHA.

| Branch | Ahead | Behind | Exact merge base |
|---|---:|---:|---|
| `codex/ai-billing-current-worker-integration-20261129-r1` | 398 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/ai-worker-legacy-fallback-guard-20261127` | 346 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/candidate-consent-ledger-worker-parity-20261128` | 496 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/cashfree-contract-fix-on-worker-route-chain-20261128` | 361 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/cashfree-sandbox-guard-current-worker-20261129-r1` | 229 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/core-ats-crm-on-worker-platform-20261127` | 210 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/data-migration-reconcile-current-worker-20261129-r1` | 254 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/data-portability-worker-import-export-20261128-r1` | 623 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` | 205 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/finance-registry-worker-read-api-20261127` | 331 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/fix-worker-route-parity-test-20261127` | 206 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/integrations-role-catalog-worker-20261128` | 614 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/interview-registry-ui-worker-pagination-20261128` | 280 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/node-ai-credit-reservations-current-worker-20261129-r1` | 226 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/open-api-webhooks-worker-foundation-20261128` | 610 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/partner-registry-worker-read-api-20261127` | 261 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/privacy-request-worker-api-20261128` | 499 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/public-api-current-worker-integration-20261129-r1` | 285 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/public-api-webhooks-worker-20261128` | 499 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11` | 446 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/submission-pipeline-registry-worker-read-20261128` | 407 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/submission-pipeline-ui-worker-pagination-20261128` | 419 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/tenant-scoped-worker-login-throttle` | 150 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/vendor-payout-worker-integration-20261127` | 293 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/verify-worker-session-response-identity` | 160 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/wire-ai-credit-reservation-worker-flow` | 229 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-ai-billing-native-integration-20261127-r2` | 241 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-ai-billing-native-integration-20261127` | 313 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-ai-billing-rpc-routes-20261127` | 291 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-ai-consent-grant-withdraw-20261128-r1` | 493 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-ai-credit-ledger-adjustment` | 117 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-ai-entitlements-consent-integration-20261127` | 286 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-ai-resume-text-extraction-20261128-r1` | 488 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-backup-ledger-integrity` | 116 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-backup-restore` | 109 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | 295 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-billing-lifecycle-integrated-20261128` | 413 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-billing-read-api` | 10 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-billing-route-registration-20261128-r1` | 356 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-concurrent-tenant-context-regression` | 144 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-cross-tenant-store-session-tests` | 118 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-cutover-integration-main-20261128-r11` | 339 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-data-migration-current-foundation-20261129-r1` | 271 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-gemini-model-discovery-20261128-r12` | 474 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-main-data-migration-integration-20261129-r1` | 213 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-main-data-migration-integration-20261129-r2` | 211 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-native-ai-gemini-reservations-20261127` | 261 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-native-fallback-guard-and-ai-route-registry-20261127` | 247 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-no-fallback-rollback-contract` | 117 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-platform-admin-readonly-readiness-20261127` | 201 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-preview-config-validation` | 138 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-preview-tenant-isolation-guard` | 117 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-request-scoped-tenant-selector` | 141 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-route-config-fail-closed` | 127 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-route-method-fail-closed-20261128-r11` | 442 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-streaming-json-body-limits-20261128-r11` | 458 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/agreement-registry-worker-read-api-20261128` | 368 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/agreement-ui-export-worker-20261128` | 400 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/cloudflare-api-health-endpoint-20261127` | 2 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/cloudflare-only-backend-migration-20261127` | 1 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/cloudflare-route-parity-data-inventory-20261127` | 125 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-api-origin-hardening` | 2 | 14 | `0cd97f2836372dc1ab495c0718feb73c46d7b749` |
| `codex/worker-auth-session-routes` | 8 | 7 | `c0c2e4ff5eb0769bccf07afb0688b88a7efa70be` |
| `codex/worker-document-api` | 7 | 4 | `c48b519249a2c467da38671e75799c68a61b5c56` |
| `codex/worker-native-login` | 23 | 5 | `844b43e158036f92c7ba70dda871f8fa6e41b03e` |
| `codex/worker-password-compatibility` | 2 | 6 | `9eec0319f74ac692be08160dc9e5e212ae7a3e40` |
| `codex/worker-private-document-storage` | 7 | 9 | `6213e82fe23ce3970be7962d68431e0f17903bd3` |
| `codex/worker-session-store` | 3 | 8 | `651b3edc45803db6bd2fff5a0c914da281cb518a` |
| `codex/worker-settings-api` | 3 | 1 | `dc1c55e057bad5e3959deab03a0c4fb7a8de751d` |
| `codex/worker-supabase-tenant-store` | 3 | 10 | `da13155dd5d87ddb37da4762bd0fc71655c70c1d` |
| `codex/worker-team-read-routes` | 16 | 2 | `12140fa9835e581b6b1420c02e3e6257a7abf3e4` |
| `codex/worker-workspace-api` | 4 | 3 | `a417a537283ea4959e5bf259a9c57b60d063eabd` |
| `codex/cloudflare-edge-health-route` | 2 | 11 | `7017a2a8e05f3e1eea9d2b910cceeff1cf89ebbd` |
| `codex/harden-tenant-membership-sync-search-path-20261127` | 830 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/tenant-isolation-foundation` | 804 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/tenant-registry-preflight` | 813 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/tenant-session-rpc-active-membership-guard-20261127` | 821 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/tenant-session-rpc-membership-guard` | 819 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/core-agreement-invoice-billing-models` | 896 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |

## Current integration PR and direct source dependencies

- PR #188 base: `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Current Run 26 integration head before this audit document: `d4e9d7b4712433c09e3cb058cb3c1f174dffd88b`; 339 ahead / 0 behind.
- PR #255 is a one-commit child of the prior #188 head `f16b5a142ff4df0efd7a00e26f8d6df184009cae`. Its only change is a Fetch API HTTP 204 test fixture correction. The same file blob was selectively ported into #188 as a new commit; #255 remains open.
- PR #253 is an eight-commit branch based on older #188 ancestor `0ade86a3a43147a1968301ed05c05454950fc397`, 8 ahead / 6 behind the prior #188 head. Its two test files were selectively ported after verifying the imported receiver/inbox implementation and SQL dependency blobs are identical to #188. #253 remains open.
- PR #256 is a direct nine-commit child of #188 head `f16b5a142ff4df0efd7a00e26f8d6df184009cae`. It adds transaction-level active-owner authorization wrappers for Data Migration. Held pending real disposable PostgreSQL replay, rollback, RLS and concurrent revocation tests.
- PR #257 is stacked on #256, 23 commits beyond #256 and 32 commits beyond #188. Held until #256 passes PostgreSQL validation and AI reservation/settlement concurrency checks.
- PRs #246 and #247 branch heads are ancestors of #188 (0 ahead, respectively 21 and 19 behind the prior #188 head); they remain open and were not closed by this run.
- PR #249 branch head is an ancestor of #188 (0 ahead / 10 behind); it remains open.
- PR #251 branch head is an ancestor of #188 (0 ahead / 21 behind); it remains open.
- PR #254 was unintentionally auto-marked merged by GitHub after a previous fast-forward. That exception is documented in the Run 25 PR body; no further source branch was fast-forwarded.

## Worker routing / Node parity

Current #188 source has one `worker.js` dispatcher and one `worker-api/routeConfig.js` registry. Data Migration precedes the broader Public API `/api/integrations` family; `legacyFallback.js` reserves Worker-only public API paths from Render proxying.

The current Node inventory remains 43 method/path combinations in `server/index.js`, with 24 native Worker registrations (55.8%). Remaining 19 Node gaps: Platform Admin 9, backup/restore 2, billing/Cashfree 6, AI generation/models 2. The detailed route inventory remains in `docs/cloudflare-api-method-parity-2026-11-29-run24.md`; a source comparison from that inventory's snapshot to the Run 25 source found no changes to `server/index.js`, `worker.js`, `worker-api/routeConfig.js` or `worker-api/legacyFallback.js`.

## Live infrastructure read-only findings

### Cloudflare RecruitOS account

- Production Worker `recruitos`, version 27, 100% traffic allocation; active deployment created 2026-11-25 08:04:02 UTC.
- ASSETS binding present.
- `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`: fallback is permitted.
- All eight native route flags are absent.
- `RECRUITOS_ALLOWED_ORIGINS` is absent; native health cannot be enabled safely yet.
- `RECRUITOS_TENANT_ID`, `SUPABASE_URL`, Supabase secret, document-encryption key and setup token bindings are present (secret values were not read).
- The hard-coded default remains `https://recruitos-api.onrender.com`; the active Worker has no API-origin override binding.
- The production Worker is not running the current PR #188 source.
- Existing staging/cutover scripts do not have a complete real-ASSETS plus isolated Preview credential configuration. No current-head authenticated staging acceptance is established.

### Render standby

- Service `recruitos-api`, ID `srv-dbuut5jl550s73bocf9g`, is active and unsuspended.
- Node runtime, branch `main`, one instance, maintenance disabled, auto-deploy off, Free plan.
- Latest live deployment: `dep-dc09s6l6e07s73bocf9g`, commit `f39904e4f33bd94b488033fe808fb56ef0f3e59a`.
- Event history returned the 22 November branch change from `production-readiness` to `main`.
- Render logs/metrics were not queried in this run because the Render connector requires an explicitly selected workspace for those endpoints. Service metadata and deployment history were read only.
- No Render setting, deployment or service state was changed.

## Validation and safety

- Node 22.16.0 HTTP 204 fixture contract: 2/2 passed (old body-bearing 204 response throws; bodyless 204 response succeeds).
- PR #255 reports a 25/25 isolated webhook delivery/receiver/inbox harness. The exact two PR #253 test files and their three implementation/SQL dependencies were blob-checked; all dependencies are identical to #188.
- Full `npm test`, Vite build, oxlint and disposable PostgreSQL replay/rollback/concurrency remain pending.
- Current PR #188 head has no combined status entries and no associated workflow runs. No GitHub Actions workflow was manually dispatched, rerun or retried. Run 26 commits use `[skip ci]`.
- No production database writes/migrations, Preview-to-production data copies, production Cloudflare deployment/binding changes, Render changes, force-pushes or Recruzant AI work occurred.
- Production has not switched to Cloudflare-only mode.
