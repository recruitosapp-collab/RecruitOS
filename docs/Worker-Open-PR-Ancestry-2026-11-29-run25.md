# RecruitOS Worker branch ancestry — Run 25

Snapshot: 2026-11-29 11:56 IST. Repository: recruitosapp-collab/RecruitOS.

## Scope and method

- GitHub branch search for "worker" returned 69 Worker-named branch refs; each was compared directly with main.
- All 69 comparisons returned an exact merge-base SHA and ahead/behind count.
- 58 branches have main as exact merge base and are 0 commits behind.
- 11 branches have a different merge base and remain excluded from wholesale integration.
- A separate nine-keyword open-PR search (worker, cloudflare, tenant, migration, public-api, webhook, billing, route, cutover) returned 165 unique open PR matches. Exact PR base/head SHAs were inspected for the current dependency chain below; this is not a claim that every one of those 165 PR metadata records was fetched.
- Exact dependency rule: child PR base_sha equals parent PR head_sha.

## Integration branch snapshot

- Integration branch: codex/worker-cutover-integration-main-20261128-r11.
- Main base SHA: b714c7a6840ca05a1760b106e3437d2c2667beba.
- Before documentation commits, code head: 4e7e5d4752b55af26c299f2f1e151f8f3ee3b065.
- Exact compare to main after the archive-guard fast-forward: 334 ahead / 0 behind; merge base equals main.
- PR #188 remains the single open Draft integration/release PR.

## All 69 Worker-named branch comparisons

| Branch | Ahead | Behind | Exact merge base | Result |
|---|---:|---:|---|---|
| codex/agreement-registry-worker-read-api-20261128 | 368 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/agreement-ui-export-worker-20261128 | 400 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/ai-billing-current-worker-integration-20261129-r1 | 398 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/ai-worker-legacy-fallback-guard-20261127 | 346 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/candidate-consent-ledger-worker-parity-20261128 | 496 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/cashfree-contract-fix-on-worker-route-chain-20261128 | 361 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/cashfree-sandbox-guard-current-worker-20261129-r1 | 229 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/core-ats-crm-on-worker-platform-20261127 | 210 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/data-migration-reconcile-current-worker-20261129-r1 | 254 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/data-portability-worker-import-export-20261128-r1 | 623 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127 | 205 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/finance-registry-worker-read-api-20261127 | 331 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/fix-worker-route-parity-test-20261127 | 206 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/integrations-role-catalog-worker-20261128 | 614 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/interview-registry-ui-worker-pagination-20261128 | 280 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/node-ai-credit-reservations-current-worker-20261129-r1 | 226 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/open-api-webhooks-worker-foundation-20261128 | 610 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/partner-registry-worker-read-api-20261127 | 261 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/privacy-request-worker-api-20261128 | 499 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/public-api-current-worker-integration-20261129-r1 | 285 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/public-api-webhooks-worker-20261128 | 499 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11 | 446 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/submission-pipeline-registry-worker-read-20261128 | 407 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/submission-pipeline-ui-worker-pagination-20261128 | 419 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/tenant-scoped-worker-login-throttle | 150 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/vendor-payout-worker-integration-20261127 | 293 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/verify-worker-session-response-identity | 160 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/wire-ai-credit-reservation-worker-flow | 229 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-ai-billing-native-integration-20261127-r2 | 241 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-ai-billing-native-integration-20261127 | 313 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-ai-billing-rpc-routes-20261127 | 291 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-ai-consent-grant-withdraw-20261128-r1 | 493 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-ai-credit-ledger-adjustment | 117 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-ai-entitlements-consent-integration-20261127 | 286 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-ai-resume-text-extraction-20261128-r1 | 488 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-api-origin-hardening | 2 | 14 | 0cd97f2836372dc1ab495c0718feb73c46d7b749 | diverged |
| codex/worker-auth-session-routes | 8 | 7 | c0c2e4ff5eb0769bccf07afb0688b88a7efa70be | diverged |
| codex/worker-backup-ledger-integrity | 116 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-backup-restore | 109 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-billing-lifecycle-cashfree-sandbox-20261127 | 295 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-billing-lifecycle-integrated-20261128 | 413 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-billing-read-api | 10 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-billing-route-registration-20261128-r1 | 356 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-concurrent-tenant-context-regression | 144 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-cross-tenant-store-session-tests | 118 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-cutover-integration-main-20261128-r11 | 334 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-data-migration-current-foundation-20261129-r1 | 271 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-document-api | 7 | 4 | c48b519249a2c467da38671e75799c68a61b5c56 | diverged |
| codex/worker-gemini-model-discovery-20261128-r12 | 474 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-main-data-migration-integration-20261129-r1 | 213 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-main-data-migration-integration-20261129-r2 | 211 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-native-ai-gemini-reservations-20261127 | 261 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-native-fallback-guard-and-ai-route-registry-20261127 | 247 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-native-login | 23 | 5 | 844b43e158036f92c7ba70dda871f8fa6e41b03e | diverged |
| codex/worker-no-fallback-rollback-contract | 117 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-password-compatibility | 2 | 6 | 9eec0319f74ac692be08160dc9e5e212ae7a3e40 | diverged |
| codex/worker-platform-admin-readonly-readiness-20261127 | 201 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-preview-config-validation | 138 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-preview-tenant-isolation-guard | 117 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-private-document-storage | 7 | 9 | 6213e82fe23ce3970be7962d68431e0f17903bd3 | diverged |
| codex/worker-request-scoped-tenant-selector | 141 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-route-config-fail-closed | 127 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-route-method-fail-closed-20261128-r11 | 442 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-session-store | 3 | 8 | 651b3edc45803db6bd2fff5a0c914da281cb518a | diverged |
| codex/worker-settings-api | 3 | 1 | dc1c55e057bad5e3959deab03a0c4fb7a8de751d | diverged |
| codex/worker-streaming-json-body-limits-20261128-r11 | 458 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba | main ancestor |
| codex/worker-supabase-tenant-store | 3 | 10 | da13155dd5d87ddb37da4762bd0fc71655c70c1d | diverged |
| codex/worker-team-read-routes | 16 | 2 | 12140fa9835e581b6b1420c02e3e6257a7abf3e4 | diverged |
| codex/worker-workspace-api | 4 | 3 | a417a537283ea4959e5bf259a9c57b60d063eabd | diverged |

## Exact current PR dependency edges

| Parent → child | Exact SHA relationship | Decision |
|---|---|---|
| #245 → #246 | #246 base a53e2d11101265868e45b8adf9facaa5c6f7ed25 = #245 head | #245 merged; #246 open |
| #246 → #247 | #247 base 3d6c2f5fe509802ebc93841fb2497d3a634d6137 = #246 head | #247 open |
| #247 → #249 | #249 base 09f710ad5cc12f2b0c528ed950506f06d9961b08 = #247 head | #249 open |
| #246 → #251 | #251 base 3d6c2f5fe509802ebc93841fb2497d3a634d6137 = #246 head | #251 open |
| #188 pre-archive head → #254 | #254 base 0ade86a3a43147a1968301ed05c05454950fc397; head 4e7e5d4752b55af26c299f2f1e151f8f3ee3b065 | Fast-forwarded into #188 |
| #188 pre-archive head → #253 | #253 base 0ade86a3a43147a1968301ed05c05454950fc397; head 767d722698a395f4716bef6cbfab918d53c317d2 | 8 ahead / 3 behind current #188; held |
| #188 pre-archive head → #248 → #250 → #252 | #248 base 0ade86a3a43147a1968301ed05c05454950fc397; #250 base 8d009029a8c9b09a196e1cb9ded88a69cee3e9e3; #252 base 25725d1761ca10d49880e2785ebd85dd5a7cd933 | AI/Billing stack held |

## Source-PR state note

The integration branch was fast-forwarded from 0ade86a3a43147a1968301ed05c05454950fc397 to #254 head 4e7e5d4752b55af26c299f2f1e151f8f3ee3b065 with force=false and expected-SHA protection. Because #254 used the integration branch as its base, GitHub automatically marked #254 merged at 2026-11-29T06:28:14Z with merge SHA equal to its head. No merge API or close action was invoked, but this did close the source PR. This was an unintended side effect; do not repeat this pattern. Future ports must use new commits on the integration branch that do not advance a source PR base to its head.

## Safety

- No force-push or non-fast-forward update.
- No other source PR was merged or closed by this run.
- No production DB writes/migrations or Preview-to-production data copy.
- No Render or Cloudflare production settings/deployments changed.


## Expanded keyword-sliced branch comparison

A second pass searched branch names under worker, cloudflare, tenant, migration, public-api, webhook, billing, route and cutover. The union contained 148 unique branch refs; all were compared with main. Across this expanded set, 130 have main as exact merge base and 0 behind; 18 are diverged. The 69 Worker-named subset above remains 58 main-ancestor / 11 diverged.

The 7 additional diverged refs outside the Worker-named subset are:

| Branch | Ahead | Behind | Exact merge base |
|---|---:|---:|---|
| codex/harden-tenant-membership-sync-search-path-20261127 | 830 | 190 | 49da3a27bcbf6578707fc375585223d3f5024480 |
| codex/tenant-isolation-foundation | 804 | 190 | 49da3a27bcbf6578707fc375585223d3f5024480 |
| codex/tenant-registry-preflight | 813 | 190 | 49da3a27bcbf6578707fc375585223d3f5024480 |
| codex/tenant-session-rpc-active-membership-guard-20261127 | 821 | 190 | 49da3a27bcbf6578707fc375585223d3f5024480 |
| codex/tenant-session-rpc-membership-guard | 819 | 190 | 49da3a27bcbf6578707fc375585223d3f5024480 |
| codex/core-agreement-invoice-billing-models | 896 | 190 | 49da3a27bcbf6578707fc375585223d3f5024480 |
| codex/cloudflare-edge-health-route | 2 | 11 | 7017a2a8e05f3e1eea9d2b910cceeff1cf89ebbd |

The remaining keyword-matched branches outside the 69 Worker-named subset share the exact main merge base and have 0 behind. Duplicate branch names across search slices were counted once. No branch was merged as part of this comparison.
