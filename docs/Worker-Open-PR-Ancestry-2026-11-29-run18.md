# RecruitOS Worker / Cloudflare / Render ancestry audit — Run 18

Snapshot: 2026-11-29 (Asia/Kolkata). Repository only: recruitosapp-collab/RecruitOS.

## Integration PR

- PR #188: https://github.com/recruitosapp-collab/RecruitOS/pull/188
- Branch: codex/worker-cutover-integration-main-20261128-r11; base main at b714c7a6840ca05a1760b106e3437d2c2667beba.
- Original source snapshot before Run 18 documentation updates: eec845c4f43128aa37122563499788b34af09f80, 191 ahead / 0 behind main. Current PR #188 head after Run 18 documentation corrections: 15a8cecd64756239cc4b172765fd091a00096122, 196 ahead / 0 behind; exact merge base remains main.
- PR remains Open / Draft / mergeable. No source PR is merged or closed. No force-push or rebase.

## Branch ancestry — all 63 Worker-named branches

Fresh branch search returned 63 names. Every branch was compared directly against main using GitHub's compare endpoint. 52 are main-ancestor branches (0 behind; merge base exactly b714c7a6840ca05a1760b106e3437d2c2667beba). 11 are diverged and remain excluded from blind integration.

| Branch | Ahead of main | Behind main | Exact merge base |
|---|---:|---:|---|
| codex/agreement-registry-worker-read-api-20261128 | 368 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/agreement-ui-export-worker-20261128 | 400 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/ai-worker-legacy-fallback-guard-20261127 | 346 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/candidate-consent-ledger-worker-parity-20261128 | 496 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/cashfree-contract-fix-on-worker-route-chain-20261128 | 361 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/core-ats-crm-on-worker-platform-20261127 | 210 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/data-portability-worker-import-export-20261128-r1 | 623 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127 | 205 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/finance-registry-worker-read-api-20261127 | 331 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/fix-worker-route-parity-test-20261127 | 206 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/integrations-role-catalog-worker-20261128 | 614 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/interview-registry-ui-worker-pagination-20261128 | 280 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/open-api-webhooks-worker-foundation-20261128 | 610 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/partner-registry-worker-read-api-20261127 | 261 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/privacy-request-worker-api-20261128 | 499 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/public-api-webhooks-worker-20261128 | 499 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11 | 446 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/submission-pipeline-registry-worker-read-20261128 | 407 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/submission-pipeline-ui-worker-pagination-20261128 | 419 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/tenant-scoped-worker-login-throttle | 150 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/vendor-payout-worker-integration-20261127 | 293 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/verify-worker-session-response-identity | 160 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/wire-ai-credit-reservation-worker-flow | 229 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-ai-billing-native-integration-20261127-r2 | 241 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-ai-billing-native-integration-20261127 | 313 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-ai-billing-rpc-routes-20261127 | 291 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-ai-consent-grant-withdraw-20261128-r1 | 493 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-ai-credit-ledger-adjustment | 117 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-ai-entitlements-consent-integration-20261127 | 286 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-ai-resume-text-extraction-20261128-r1 | 488 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-api-origin-hardening | 2 | 14 | 0cd97f2836372dc1ab495c0718feb73c46d7b749 |
| codex/worker-auth-session-routes | 8 | 7 | c0c2e4ff5eb0769bccf07afb0688b88a7efa70be |
| codex/worker-backup-ledger-integrity | 116 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-backup-restore | 109 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-billing-lifecycle-cashfree-sandbox-20261127 | 295 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-billing-lifecycle-integrated-20261128 | 413 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-billing-read-api | 10 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-billing-route-registration-20261128-r1 | 356 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-concurrent-tenant-context-regression | 144 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-cross-tenant-store-session-tests | 118 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-cutover-integration-main-20261128-r11 | 191 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-document-api | 7 | 4 | c48b519249a2c467da38671e75799c68a61b5c56 |
| codex/worker-gemini-model-discovery-20261128-r12 | 474 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-main-data-migration-integration-20261129-r1 | 213 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-main-data-migration-integration-20261129-r2 | 211 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-native-ai-gemini-reservations-20261127 | 261 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-native-fallback-guard-and-ai-route-registry-20261127 | 247 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-native-login | 23 | 5 | 844b43e158036f92c7ba70dda871f8fa6e41b03e |
| codex/worker-no-fallback-rollback-contract | 117 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-password-compatibility | 2 | 6 | 9eec0319f74ac692be08160dc9e5e212ae7a3e40 |
| codex/worker-platform-admin-readonly-readiness-20261127 | 201 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-preview-config-validation | 138 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-preview-tenant-isolation-guard | 117 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-private-document-storage | 7 | 9 | 6213e82fe23ce3970be7962d68431e0f17903bd3 |
| codex/worker-request-scoped-tenant-selector | 141 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-route-config-fail-closed | 127 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-route-method-fail-closed-20261128-r11 | 442 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-session-store | 3 | 8 | 651b3edc45803db6bd2fff5a0c914da281cb518a |
| codex/worker-settings-api | 3 | 1 | dc1c55e057bad5e3959deab03a0c4fb7a8de751d |
| codex/worker-streaming-json-body-limits-20261128-r11 | 458 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-supabase-tenant-store | 3 | 10 | da13155dd5d87ddb37da4762bd0fc71655c70c1d |
| codex/worker-team-read-routes | 16 | 2 | 12140fa9835e581b6b1420c02e3e6257a7abf3e4 |
| codex/worker-workspace-api | 4 | 3 | a417a537283ea4959e5bf259a9c57b60d063eabd |

## Open PR census and exact SHA dependency graph

- Repository open-PR pages 1 and 2 were fetched directly: **200 unique open PRs**.
- A case-insensitive title/head/base search for Worker, Cloudflare, Render, cutover, migration, webhook, Cashfree or billing matched **116 PRs**.
- Exact dependency edges are derived only when a child PR's base.sha equals another open PR's head.sha. Full-repository exact edges: **171**. Edges where both endpoints are in the related set: **90**.
- Related graph roots: **26**. Related graph leaves: **39**.
- This is ancestry evidence only; it does not establish semantic compatibility or test acceptance.

### Related PR inventory

| PR | Title | Base ref @ SHA prefix | Head ref @ SHA prefix | Exact parent PR(s) |
|---:|---|---|---|---|
| #32 | Add agreement-backed retained and staffing invoice workflows | codex/core-interview-lifecycle-validation @ 59324b0716ef | codex/core-agreement-invoice-billing-models @ 3ec99bd91c78 | — |
| #36 | Fix CV assistant JSX blocking Cloudflare preview builds | codex/tenant-session-rpc-membership-guard @ f0e88a2b6b52 | codex/fix-ai-assistant-jsx-build-blocker @ f10d9f7d79fc | — |
| #38 | Prevent partial or truncated Worker backup ledger transfers | codex/worker-backup-restore @ d5dc489c4234 | codex/worker-backup-ledger-integrity @ f5594cdf3ec6 | — |
| #41 | Add concurrent cross-tenant storage and session isolation tests | codex/worker-backup-ledger-integrity @ f5594cdf3ec6 | codex/worker-cross-tenant-store-session-tests @ a0cb39d8acfe | 38 |
| #44 | Test Worker platform-admin cross-tenant authorization boundaries | codex/worker-backup-restore @ d5dc489c4234 | codex/platform-admin-cross-tenant-route-denials @ 389cb8f2a0f5 | — |
| #47 | Clarify Worker fail-closed routing and rollback contract | codex/worker-backup-restore @ d5dc489c4234 | codex/worker-no-fallback-rollback-contract @ 47108205d351 | — |
| #49 | Require valid, isolated Cloudflare Preview tenant configuration | codex/worker-no-fallback-rollback-contract @ 5dcabb74e021 | codex/worker-preview-tenant-isolation-guard @ d7c3988505ba | — |
| #51 | Wire Worker AI generation to atomic credit reservations | codex/supabase-ai-credit-reservation-rpcs @ 6bc062e9b010 | codex/wire-ai-credit-reservation-worker-flow @ db9b0335e07a | — |
| #54 | Add owner-only AI credit stale-hold reconciliation | codex/wire-ai-credit-reservation-worker-flow @ e5c001cb417c | codex/ai-credit-stale-hold-reconciliation @ 6205e9975888 | — |
| #57 | Gate AI credit Worker routes on verified reservation schema | codex/ai-credit-owner-approved-refunds @ 0fe50a14b471 | codex/ai-credit-schema-readiness-gate @ f51304c4814b | — |
| #60 | Disconnect Wrangler Preview from production Supabase | codex/worker-preview-tenant-isolation-guard @ d7c3988505ba | codex/preview-supabase-isolation-guard-v2 @ b69eb20b5141 | 49 |
| #63 | Fail closed when enabled Worker routes lack runtime configuration | codex/preview-supabase-isolation-guard-v2 @ b69eb20b5141 | codex/worker-route-config-fail-closed @ 048feddc32e7 | 60 |
| #72 | Resolve Worker tenant context per request | codex/worker-route-config-fail-closed @ 048feddc32e7 | codex/worker-request-scoped-tenant-selector @ a25fa3664544 | 63 |
| #76 | Fail closed on invalid plan entitlements and usage limits | main @ b714c7a6840c | codex/billing-entitlement-fail-closed-guards @ 83a3b33bbcf5 | — |
| #78 | Bind Worker backups to tenant and verify HMAC integrity | codex/worker-request-scoped-tenant-selector @ a25fa3664544 | codex/tenant-bound-signed-backups @ b92ee0869b37 | 72 |
| #89 | Test concurrent Worker tenant-context isolation | codex/worker-request-scoped-tenant-selector @ a25fa3664544 | codex/worker-concurrent-tenant-context-regression @ 51183264ae6d | 72 |
| #94 | Scope Worker login throttling to the resolved tenant | codex/worker-concurrent-tenant-context-regression @ 51183264ae6d | codex/tenant-scoped-worker-login-throttle @ 832928d7fde5 | 89 |
| #97 | Verify tenant identity across Worker sessions, stores and AI ledger | codex/tenant-scoped-worker-login-throttle @ 832928d7fde5 | codex/verify-worker-session-response-identity @ f8596554cbba | 94 |
| #104 | Fail closed on incomplete Cashfree payment verification | main @ b714c7a6840c | codex/cashfree-payment-verification-fail-closed @ 50ba8cbe80e2 | — |
| #107 | Add provider-independent billing refund reconciliation ledger | codex/cashfree-payment-verification-fail-closed @ 50ba8cbe80e2 | codex/cashfree-refund-reconciliation-ledger @ 9034e352dfde | 104 |
| #110 | Persist SaaS refunds with tenant-scoped atomic ledger RPCs | codex/cashfree-refund-reconciliation-ledger @ 9034e352dfde | codex/billing-refund-postgres-ledger @ 32d1386e2c21 | 107 |
| #112 | Fix placement/incentive migration quoting and harden RPC search paths | codex/core-recruiter-incentive-ledger-atomic @ bb99eb74cd98 | codex/harden-placement-incentive-rpc-search-path-20261127 @ 7b0b3419a3d0 | — |
| #113 | Add normalized SaaS invoice and verified payment source registry | codex/billing-refund-postgres-ledger @ 32d1386e2c21 | codex/billing-invoice-payment-source-registry @ 8f1bb911b557 | 110 |
| #116 | Fix malformed requirement registry migration dollar quoting | codex/requirement-registry-pinned-search-path-20261127 @ 8243c5b28f9c | codex/fix-requirement-registry-sql-delimiters-20261127 @ decc98463866 | — |
| #119 | Fail closed on Worker backup auth-store fallback | codex/recruitos-consolidation-2026-11-27 @ d3fff523ef4f | codex/backup-route-fail-closed-no-legacy-fallback-20261127 @ 4bc07569beb6 | — |
| #121 | Make Worker backup restore compensation outcomes explicit | codex/backup-route-fail-closed-no-legacy-fallback-20261127 @ 4bc07569beb6 | codex/backup-restore-compensation-completeness-20261127 @ 79816b1abd22 | 119 |
| #122 | Harden full Core CRM/Requirements migration dependency chain | codex/fix-requirement-registry-sql-delimiters-20261127 @ decc98463866 | codex/core-registry-search-path-hardening-20261127 @ 0c35df076077 | 116 |
| #125 | Reconcile core ATS/CRM migrations onto PR #115 consolidation | codex/recruitos-consolidation-2026-11-27 @ d3fff523ef4f | codex/core-ats-crm-consolidation-20261127 @ d7687588f18a | — |
| #135 | Define Cloudflare-only backend migration for RecruitOS | main @ b714c7a6840c | codex/cloudflare-only-backend-migration-20261127 @ b51e9dfc2ac2 | — |
| #136 | Add Worker-native Gemini AI generation with durable credit reservations | codex/ai-credit-ledger-fail-closed-20261127 @ 4dab20f1e48c | codex/worker-native-ai-gemini-reservations-20261127 @ 656d07ef7e7c | — |
| #137 | Route /api/health to Cloudflare Worker | main @ b714c7a6840c | codex/cloudflare-api-health-endpoint-20261127 @ 984b516f1e0f | — |
| #139 | Add fail-closed Worker platform admin and Supabase readiness | codex/private-file-tenant-prefix-isolation-20261127 @ 66567bff7503 | codex/worker-platform-admin-readonly-readiness-20261127 @ 09ad1bf5d185 | — |
| #140 | Inventory production data source and Cloudflare route parity | codex/recruitos-consolidation-2026-11-27 @ d3fff523ef4f | codex/cloudflare-route-parity-data-inventory-20261127 @ 96ae3925b655 | — |
| #141 | Audit all Node API routes and reconcile production tenant evidence | codex/worker-platform-admin-readonly-readiness-20261127 @ 09ad1bf5d185 | codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127 @ 46c80bc5bc8f | 139 |
| #142 | Fix malformed Worker route parity regression test | codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127 @ 46c80bc5bc8f | codex/fix-worker-route-parity-test-20261127 @ 25c56e95bd08 | 141 |
| #143 | Integrate Core ATS/CRM registries into the Worker platform chain | codex/fix-worker-route-parity-test-20261127 @ 25c56e95bd08 | codex/core-ats-crm-on-worker-platform-20261127 @ 60505cc12a3e | 142 |
| #144 | Add safe Render tenant-binding verification and redact agency identifiers | codex/fix-worker-route-parity-test-20261127 @ 25c56e95bd08 | codex/render-tenant-binding-safe-check-20261127 @ 6d90c25801a4 | 142 |
| #145 | Add tenant-scoped Interview Registry read API | codex/core-ats-crm-on-worker-platform-20261127 @ 60505cc12a3e | codex/interview-registry-read-api-20261127 @ ce3b671a5d76 | 143 |
| #146 | Add encrypted tenant-scoped Render data export and binding checks | codex/interview-registry-read-api-20261127 @ ce3b671a5d76 | codex/encrypted-tenant-backup-export-20261127-v2 @ fcfd399f8124 | 145 |
| #147 | Require source quiescence and tenant-scoped backup verification | codex/encrypted-tenant-backup-export-20261127-v2 @ fcfd399f8124 | codex/render-backup-source-attestation-20261127 @ 56f6b62ad489 | 146 |
| #148 | Bound Render backup reads and verify tenant export schema scope | codex/render-backup-source-attestation-20261127 @ 56f6b62ad489 | codex/render-backup-read-budget-and-scope-20261127 @ a8d099d09a44 | 147 |
| #150 | Fail closed on missing local backup data and verify private references | codex/render-backup-source-attestation-20261127 @ 56f6b62ad489 | codex/render-backup-local-source-completeness-20261127 @ b9dacb58d86c | 147 |
| #151 | Add tenant-scoped Placement Registry read API to Worker | codex/interview-registry-read-api-20261127 @ ce3b671a5d76 | codex/placement-registry-read-api-20261127 @ 0dfe41bc1992 | 145 |
| #152 | Register Worker-native AI generation and durable billing lifecycle | codex/worker-platform-admin-readonly-readiness-20261127 @ 09ad1bf5d185 | codex/worker-ai-entitlements-consent-integration-20261127 @ fe28e9434922 | 139 |
| #153 | Guard legacy API fallback and reserve AI generation route on Worker | codex/interview-registry-read-api-20261127 @ ce3b671a5d76 | codex/worker-native-fallback-guard-and-ai-route-registry-20261127 @ 612233c317e4 | 145 |
| #154 | Port Gemini generation and durable AI billing to Cloudflare Worker routes | codex/backup-export-quiescence-budget-20261127 @ d8c346a355b0 | codex/worker-ai-billing-native-integration-20261127 @ 7cd0150e0975 | — |
| #155 | Add Worker-native vendor payout and commission ledger | codex/placement-registry-read-api-20261127 @ 0dfe41bc1992 | codex/vendor-payout-worker-integration-20261127 @ 63c0b55e348c | 151 |
| #156 | Guard AI Worker chain from legacy API fallback | codex/worker-ai-billing-native-integration-20261127 @ 7cd0150e0975 | codex/ai-worker-legacy-fallback-guard-20261127 @ faf2a7e8b656 | 154 |
| #157 | Register Worker-native Gemini generation with durable plan-versioned AI credits | codex/worker-platform-admin-readonly-readiness-20261127 @ 09ad1bf5d185 | codex/worker-ai-billing-native-integration-20261127-r2 @ 6289749d8dbe | 139 |
| #158 | Add Worker-native paginated invoice and collections reads | codex/vendor-payout-worker-integration-20261127 @ 63c0b55e348c | codex/finance-registry-worker-read-api-20261127 @ 383362ba42ee | 155 |
| #159 | Authorize Platform Admin cross-tenant reads and add read-only workspace details | codex/ai-worker-legacy-fallback-guard-20261127 @ faf2a7e8b656 | codex/platform-admin-readonly-details-and-authorization-20261127 @ d369a02aa693 | 156 |
| #160 | Add Worker-native subscription lifecycle and Cashfree sandbox billing routes | codex/worker-ai-billing-native-integration-20261127-r2 @ 6289749d8dbe | codex/worker-billing-lifecycle-cashfree-sandbox-20261127 @ a39e948635b4 | 157 |
| #161 | Add atomic idempotent Worker platform workspace controls | codex/platform-admin-readonly-details-and-authorization-20261127 @ d369a02aa693 | codex/platform-admin-atomic-controls-rpc-20261128-r11 @ e91152a20968 | 159 |
| #162 | Wire invoice and collections UI to gated Worker pagination | codex/finance-registry-worker-read-api-20261127 @ 383362ba42ee | codex/finance-register-ui-server-pagination-20261128 @ 8e43d43a263a | 158 |
| #163 | Fix malformed duplicated Platform Admin controls migration SQL | codex/platform-admin-atomic-controls-rpc-20261128-r11 @ e91152a20968 | codex/fix-platform-admin-controls-migration-sql-20261128 @ d618b2224613 | 161 |
| #164 | Register Worker-native subscription, Cashfree and AI refund routes | codex/worker-billing-lifecycle-cashfree-sandbox-20261127 @ a39e948635b4 | codex/worker-billing-route-registration-20261128-r1 @ 7106cbb8202f | 160 |
| #165 | Add tenant-scoped Agreement Registry read API to Worker | codex/finance-register-ui-server-pagination-20261128 @ 8e43d43a263a | codex/agreement-registry-worker-read-api-20261128 @ ae32fc4eb18e | 162 |
| #166 | Fix Cashfree webhook event names and checkout return URL contract | codex/worker-billing-lifecycle-cashfree-sandbox-20261127 @ a39e948635b4 | codex/cashfree-webhook-contract-fix-20261128 @ e409f576d207 | 160 |
| #167 | Apply Cashfree webhook and return URL contract fixes to registered Worker routes | codex/worker-billing-route-registration-20261128-r1 @ 7106cbb8202f | codex/cashfree-contract-fix-on-worker-route-chain-20261128 @ a32d3836b08b | 164 |
| #168 | Wire Agreements register to Worker pagination and audited CSV export | codex/agreement-registry-worker-read-api-20261128 @ ae32fc4eb18e | codex/agreement-ui-export-worker-20261128 @ 305bcf1b879e | 165 |
| #169 | Add Worker-native FIFO purchased/admin AI credit allocation and adjustments | codex/cashfree-contract-fix-on-worker-route-chain-20261128 @ a32d3836b08b | codex/ai-credit-fifo-admin-adjustments-20261128-r1 @ 67b7cd137a21 | 167 |
| #170 | Prevent unsupported methods from falling through enabled Worker routes | codex/fix-platform-admin-controls-migration-sql-20261128 @ d618b2224613 | codex/worker-route-method-fail-closed-20261128-r11 @ 932ccf663db7 | 163 |
| #171 | Add tenant-scoped Submission and Pipeline Registry read API | codex/agreement-ui-export-worker-20261128 @ 305bcf1b879e | codex/submission-pipeline-registry-worker-read-20261128 @ 2f2df6371a33 | 168 |
| #172 | Add Cashfree AI credit top-up orders and purchased-credit grants | codex/ai-credit-fifo-admin-adjustments-20261128-r1 @ 67b7cd137a21 | codex/cashfree-ai-credit-topups-20261128-r1 @ 071df2982f3b | 169 |
| #173 | Register Worker-native owner AI credit adjustment routes | codex/ai-credit-fifo-admin-adjustments-20261128-r1 @ 67b7cd137a21 | codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11 @ 978efefc7aa5 | 169 |
| #174 | Wire Candidates module to gated Worker Submission Pipeline pagination | codex/submission-pipeline-registry-worker-read-20261128 @ 2f2df6371a33 | codex/submission-pipeline-ui-worker-pagination-20261128 @ 58d814e18870 | 171 |
| #175 | Enforce streamed JSON body limits across Worker platform routes | codex/worker-route-method-fail-closed-20261128-r11 @ 932ccf663db7 | codex/worker-streaming-json-body-limits-20261128-r11 @ c685c57a62b7 | 170 |
| #176 | Harden Worker billing bodies, CSRF and Cashfree webhook signatures | codex/cashfree-ai-credit-topups-20261128-r1 @ 071df2982f3b | codex/cashfree-webhook-raw-byte-verification-20261128 @ 67f0ae6cba3b | 172 |
| #177 | Make Worker user, role and audit mutations atomic | codex/worker-streaming-json-body-limits-20261128-r11 @ c685c57a62b7 | codex/atomic-team-store-audit-20261128-r11 @ 7550840e8a92 | 175 |
| #178 | Flag shared candidate phone numbers for duplicate review | codex/submission-pipeline-ui-worker-pagination-20261128 @ 58d814e18870 | codex/candidate-duplicate-phone-review-20261128 @ 149b6a8f3da2 | 174 |
| #179 | Reject coerced booleans in Worker team mutations | codex/atomic-team-store-audit-20261128-r11 @ 7550840e8a92 | codex/team-api-strict-boolean-validation-20261128-r11 @ cf875ce6d238 | 177 |
| #180 | Migrate owner AI credit adjustments to Worker FIFO grant/revoke UI | codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11 @ 978efefc7aa5 | codex/ai-credit-adjustment-ui-contract-20261128-r1 @ 1a9073b26dcd | 173 |
| #181 | Add Worker-native DPDP privacy request ledger and guarded API | codex/candidate-duplicate-phone-review-20261128 @ 149b6a8f3da2 | codex/privacy-request-worker-api-20261128 @ f8a771f856b2 | 178 |
| #182 | Register authenticated Worker Gemini model discovery and align AI provider UI | codex/ai-credit-adjustment-ui-contract-20261128-r1 @ 1a9073b26dcd | codex/worker-gemini-model-discovery-20261128-r12 @ 5fb27698f816 | 180 |
| #183 | Make Worker agency settings and audit persistence atomic | codex/team-api-strict-boolean-validation-20261128-r11 @ cf875ce6d238 | codex/atomic-settings-store-audit-20261128-r11 @ 73fe1351c136 | 179 |
| #184 | Wire Interviews UI to tenant Worker registry pagination | codex/placement-registry-read-api-20261127 @ 0dfe41bc1992 | codex/interview-registry-ui-worker-pagination-20261128 @ 4fbc20029a04 | 151 |
| #185 | Add separately gated Worker-native UTF-8 TXT resume extraction | codex/worker-gemini-model-discovery-20261128-r12 @ 5fb27698f816 | codex/worker-ai-resume-text-extraction-20261128-r1 @ a2d51392b335 | 182 |
| #186 | Make generic Worker workspace and audit persistence atomic | codex/atomic-settings-store-audit-20261128-r11 @ 73fe1351c136 | codex/atomic-workspace-store-audit-20261128-r11 @ 53a9bc5c9159 | 183 |
| #187 | Add Worker-native public API v1 and webhook delivery foundation | codex/atomic-workspace-store-audit-20261128-r11 @ 53a9bc5c9159 | codex/open-api-webhooks-worker-foundation-20261128 @ 6f04c9cd97a3 | 186 |
| #188 | RecruitOS: consolidate Cloudflare Worker routes and Preview tenant isolation | main @ b714c7a6840c | codex/worker-cutover-integration-main-20261128-r11 @ eec845c4f431 | — |
| #189 | Add owner-only Admin Integrations management UI | codex/integrations-role-catalog-worker-20261128 @ f94517eeee16 | codex/admin-integrations-ui-20261128 @ 0bf5fd032aee | 192 |
| #190 | Add tenant-scoped import/export jobs and Admin data migration UI | codex/worker-ai-resume-text-extraction-20261128-r1 @ a2d51392b335 | codex/data-migration-jobs-foundation-20261128-r1 @ 7fb45b6e2774 | 185 |
| #191 | Reserve Public API routes from legacy proxy | codex/open-api-webhooks-worker-foundation-20261128 @ 6f04c9cd97a3 | codex/public-api-no-legacy-proxy-guard-20261128 @ a0453239972f | 187 |
| #192 | Add Worker-native owner role catalog for integrations UI | codex/public-api-no-legacy-proxy-guard-20261128 @ a0453239972f | codex/integrations-role-catalog-worker-20261128 @ f94517eeee16 | 191 |
| #193 | Harden public API query and webhook contract validation | codex/admin-integrations-ui-20261128 @ 0bf5fd032aee | codex/public-api-validation-contracts-20261128 @ 3aa758c0a29b | 189 |
| #194 | Add tenant-scoped data migration jobs to Admin Integrations | codex/admin-integrations-ui-20261128 @ 0bf5fd032aee | codex/integrations-data-migration-foundation-20261128-r1 @ 034a1f59bf47 | 189 |
| #195 | Require platform exact-host allowlist for webhook egress | codex/public-api-validation-contracts-20261128 @ 3aa758c0a29b | codex/webhook-egress-allowlist-20261128 @ 784510463a76 | 193 |
| #196 | Bound XLSX decompression and worksheet dimensions | codex/integrations-data-migration-foundation-20261128-r1 @ 034a1f59bf47 | codex/data-migration-xlsx-bounded-decompression-20261128-r1 @ 429ba57b12fc | 194 |
| #197 | Add owner-managed tenant and candidate AI consent lifecycle | codex/worker-ai-resume-text-extraction-20261128-r1 @ a2d51392b335 | codex/worker-ai-consent-grant-withdraw-20261128-r1 @ d7f9fa696f41 | 185 |
| #198 | Bind data-migration chunk ciphertext to tenant and job context | codex/data-migration-xlsx-bounded-decompression-20261128-r1 @ 429ba57b12fc | codex/data-migration-chunk-context-aad-20261128-r1 @ 52bf41d5c210 | 196 |
| #199 | Harden data migration attachments, duplicates and preview integrity | codex/data-migration-chunk-context-aad-20261128-r1 @ 52bf41d5c210 | codex/data-migration-attachment-preview-authorization-20261128-r1 @ 01e0ff23a8eb | 198 |
| #200 | Add tested Node.js receiver reference for RecruitOS webhooks | codex/webhook-egress-allowlist-20261128 @ 784510463a76 | codex/webhook-node-receiver-reference-20261128 @ af7cf9f13680 | 195 |
| #201 | Add transactional PostgreSQL inbox for webhook receivers | codex/webhook-node-receiver-reference-20261128 @ af7cf9f13680 | codex/webhook-receiver-transactional-inbox-20261128 @ 2c09a797ce22 | 200 |
| #202 | Route Public API v1 ATS reads through normalized tenant registries | codex/webhook-receiver-transactional-inbox-20261128 @ 2c09a797ce22 | codex/public-api-normalized-ats-reads-20261128 @ 92dff5cb84a5 | 201 |
| #204 | Retain staged document files after ambiguous import commit reads | codex/data-migration-attachment-preview-authorization-20261128-r1 @ 01e0ff23a8eb | codex/data-migration-ambiguous-commit-recovery-20261128-r2 @ 8f54d40522c6 | 199 |
| #206 | Serialize data migration import commit reconciliation | codex/data-migration-ambiguous-commit-recovery-20261128-r2 @ 8f54d40522c6 | codex/data-migration-serialized-reconcile-20261128-r3 @ a2dac3358301 | 204 |
| #208 | Bind resumable data migration imports to immutable source manifests | codex/data-migration-serialized-reconcile-20261128-r3 @ a2dac3358301 | codex/data-migration-source-manifest-idempotency-20261128-r4 @ 3da056aecdc3 | 206 |
| #209 | Reuse AI consent idempotency keys after ambiguous UI responses | codex/worker-ai-consent-grant-withdraw-20261128-r1 @ d7f9fa696f41 | codex/ai-consent-ui-idempotency-20261128-r1 @ e48a342ccee5 | 197 |
| #211 | Enforce immutable import source manifests and per-chunk digests in PostgreSQL | codex/data-migration-source-manifest-idempotency-20261128-r4 @ 3da056aecdc3 | codex/data-migration-database-manifest-guard-20261128-r5 @ e4e2062d2ab8 | 208 |
| #214 | Reject malformed and lossy CSV data migration rows | codex/data-migration-database-manifest-guard-20261128-r5 @ e4e2062d2ab8 | codex/data-migration-csv-parser-strict-20261128-r6 @ 2e50a0204a5e | 211 |
| #216 | Enforce CSV and XLSX tabular bounds symmetrically | codex/data-migration-csv-parser-strict-20261128-r6 @ 2e50a0204a5e | codex/data-migration-tabular-bounds-20261128-r7 @ f9196c48b40d | 214 |
| #218 | Reject malformed XLSX row and cell references | codex/data-migration-tabular-bounds-20261128-r7 @ f9196c48b40d | codex/data-migration-xlsx-row-integrity-20261128-r8 @ d745b6eb1ebd | 216 |
| #219 | Add normalized Public API interview detail and transactional webhook events | codex/public-api-candidate-detail-read-20261128 @ 23a1d5e32d65 | codex/public-api-interview-detail-read-20261129 @ b1ee77459595 | — |
| #220 | Reject ambiguous XML markup in XLSX data migration imports | codex/data-migration-xlsx-row-integrity-20261128-r8 @ d745b6eb1ebd | codex/data-migration-xlsx-xml-boundaries-20261129-r9 @ dea0ba8c8fb8 | 218 |
| #221 | Make candidate submissions a first-class portable data entity | codex/data-migration-xlsx-xml-boundaries-20261129-r9 @ dea0ba8c8fb8 | codex/data-migration-submission-portability-20261129-r10 @ 00874e69dd80 | 220 |
| #222 | Add normalized Submission detail and transactional pipeline webhooks | codex/public-api-interview-detail-read-20261129 @ b1ee77459595 | codex/public-api-submission-detail-outbox-20261129 @ 6cb9c9562571 | 219 |
| #223 | Preserve original CSV and XLSX source rows in migration errors | codex/data-migration-submission-portability-20261129-r10 @ 00874e69dd80 | codex/data-migration-source-row-errors-20261129-r11 @ 83eef2692156 | 221 |
| #224 | Add normalized placement detail API and transactional lifecycle webhooks | codex/public-api-submission-detail-outbox-20261129 @ 6cb9c9562571 | codex/public-api-placement-detail-outbox-20261129 @ 4722481d50b9 | 222 |
| #225 | Preserve recruiter ownership relationships in portable data migration | codex/data-migration-source-row-errors-20261129-r11 @ 83eef2692156 | codex/data-migration-preserve-business-owner-links-20261129-r12 @ 37115e3db924 | 223 |
| #227 | Add normalized agreement detail and transactional lifecycle webhooks | codex/public-api-placement-detail-outbox-20261129 @ 4722481d50b9 | codex/public-api-agreement-detail-outbox-20261129 @ 7a0514e82c53 | 224 |
| #229 | Integrate tenant-scoped Data Migration into the main-based Worker | codex/worker-cutover-integration-main-20261128-r11 @ 820a86f6a5b6 | codex/worker-main-data-migration-integration-20261129-r2 @ 780f4c736538 | — |
| #230 | Make Node AI credit reservations durable and Cashfree sandbox-only | codex/worker-ai-consent-grant-withdraw-20261128-r1 @ d7f9fa696f41 | codex/node-cloud-ai-credit-reservations-20261129-r1 @ 2ffb1e436306 | 197 |
| #231 | Block production Cashfree access from the Node API fallback | main @ b714c7a6840c | codex/cashfree-node-sandbox-only-20261129-r1 @ 86ffe6d843a3 | — |
| #233 | Allow custom field mapping for client recruiter ownership | codex/worker-main-data-migration-integration-20261129-r2 @ 780f4c736538 | codex/data-migration-client-owner-mapping-20261129-r13 @ 6a137a3eeefc | 229 |
| #234 | Add transactional payment receipt and void webhooks | codex/public-api-finance-detail-20261129 @ 270493758221 | codex/payment-ledger-webhook-outbox-20261129 @ 45cc2672a147 | — |
| #235 | Restrict private attachment payloads to the root document field | codex/data-migration-client-owner-mapping-20261129-r13 @ 6a137a3eeefc | codex/data-migration-root-attachment-authorization-20261129-r14 @ 5ffe5547c49b | 233 |

### Exact parent-head / child-base edges

| Parent PR | Child PR | Exact matched SHA |
|---:|---:|---|
| #38 | #41 | f5594cdf3ec62dde6e57ab2a02d925a1ed757282 |
| #49 | #60 | d7c3988505baca0cbf94d5b04286e843958f154c |
| #60 | #63 | b69eb20b514158918c5ca1d73b308a622aa2b938 |
| #63 | #72 | 048feddc32e77632254570f74295b294339e8644 |
| #72 | #78 | a25fa3664544fb97de946fb7d5383dbb71a5a60a |
| #72 | #89 | a25fa3664544fb97de946fb7d5383dbb71a5a60a |
| #89 | #94 | 51183264ae6d714782bd4373a0af1642b9a2f41b |
| #94 | #97 | 832928d7fde50580504b33bb579e268519a53990 |
| #104 | #107 | 50ba8cbe80e245af53872e1cc303a62959d08c86 |
| #107 | #110 | 9034e352dfdec65505d6edc34c52c4103181d233 |
| #110 | #113 | 32d1386e2c2151c2febed75108df875d682e8ebf |
| #119 | #121 | 4bc07569beb61ffac8ae2c5d8fa461dcab75243c |
| #116 | #122 | decc98463866076761477aee5748367567a60d64 |
| #139 | #141 | 09ad1bf5d185ca62aee1c692d3513f1a4b0ad047 |
| #141 | #142 | 46c80bc5bc8f57094828d7510904557478f1ae2f |
| #142 | #143 | 25c56e95bd08dafadbf66048a9524aaa9dd65019 |
| #142 | #144 | 25c56e95bd08dafadbf66048a9524aaa9dd65019 |
| #143 | #145 | 60505cc12a3e647306fbd5129b43eb8c7937924c |
| #145 | #146 | ce3b671a5d766088a08924b1702dcd78464fb2fb |
| #146 | #147 | fcfd399f812486b25aa3445a0e60b68ed8cdbf3b |
| #147 | #148 | 56f6b62ad489354bbafb335da66f6b6b4756b0b7 |
| #147 | #150 | 56f6b62ad489354bbafb335da66f6b6b4756b0b7 |
| #145 | #151 | ce3b671a5d766088a08924b1702dcd78464fb2fb |
| #139 | #152 | 09ad1bf5d185ca62aee1c692d3513f1a4b0ad047 |
| #145 | #153 | ce3b671a5d766088a08924b1702dcd78464fb2fb |
| #151 | #155 | 0dfe41bc19922b1beee7690aa2c8a8cb2435b463 |
| #154 | #156 | 7cd0150e0975ad2e6972f677758679b70ae93570 |
| #139 | #157 | 09ad1bf5d185ca62aee1c692d3513f1a4b0ad047 |
| #155 | #158 | 63c0b55e348c094d8a562bad430770a8174c33d5 |
| #156 | #159 | faf2a7e8b6561f1670e06f6fed46ec9b7984b55b |
| #157 | #160 | 6289749d8dbe22c2a8445b8822844ef84a9588ab |
| #159 | #161 | d369a02aa693da7d4c3e17f53789cdac47fa15ca |
| #158 | #162 | 383362ba42eeb676f552ae54d6d291ef4698f9e2 |
| #161 | #163 | e91152a2096869189b66c3ce3d035576a8538631 |
| #160 | #164 | a39e948635b4472674d4119a404e1d133a26231a |
| #162 | #165 | 8e43d43a263a126e4c80e5abb2db9bbc037a3486 |
| #160 | #166 | a39e948635b4472674d4119a404e1d133a26231a |
| #164 | #167 | 7106cbb8202f88ae1d9bd2d00765f8a788073e1b |
| #165 | #168 | ae32fc4eb18e2bf8390e603803046e48d8a68a3d |
| #167 | #169 | a32d3836b08bbe576f63ed01304f33ed7e85799c |
| #163 | #170 | d618b2224613af38dab26063f0f2c050eeb29478 |
| #168 | #171 | 305bcf1b879ec9119c9bd766458d62f6afcdc718 |
| #169 | #172 | 67b7cd137a21cc68c8887a5def9cf3a862c89392 |
| #169 | #173 | 67b7cd137a21cc68c8887a5def9cf3a862c89392 |
| #171 | #174 | 2f2df6371a335d18874d27a89a8c6a78854286ec |
| #170 | #175 | 932ccf663db70aab91751646b099f7c322ca67a5 |
| #172 | #176 | 071df2982f3b40f46e9f274050fc9e8ff7a38ad5 |
| #175 | #177 | c685c57a62b7b89743b0b8cf343421372aafa3e5 |
| #174 | #178 | 58d814e18870bea2f425633706973740c0d45b31 |
| #177 | #179 | 7550840e8a92f98f7a11ebe04e92ccbf2ad5e730 |
| #173 | #180 | 978efefc7aa550b06cc7ee3dce719bd821d36a5b |
| #178 | #181 | 149b6a8f3da2642a5df5cfda58a03fabb9b6a210 |
| #180 | #182 | 1a9073b26dcd8dff6f25b5140d53398a2bced9ec |
| #179 | #183 | cf875ce6d238e485cf7ff93ab6e9fe04f4b94307 |
| #151 | #184 | 0dfe41bc19922b1beee7690aa2c8a8cb2435b463 |
| #182 | #185 | 5fb27698f816505fe0d03dc8adad8edeeca90627 |
| #183 | #186 | 73fe1351c1369ed3dae72b974d8ceb4770aea44c |
| #186 | #187 | 53a9bc5c9159a2d2aad3dabd5bba932be384d77f |
| #192 | #189 | f94517eeee16bace259c322e8c0813f806b1b330 |
| #185 | #190 | a2d51392b335a5c448516ba82eae57de7a6af180 |
| #187 | #191 | 6f04c9cd97a315e067e3cee4776b1de575094d85 |
| #191 | #192 | a0453239972f0fa75cf55272ebfa2f358cd066da |
| #189 | #193 | 0bf5fd032aee55a3eaf4040517f8115931f2a1ba |
| #189 | #194 | 0bf5fd032aee55a3eaf4040517f8115931f2a1ba |
| #193 | #195 | 3aa758c0a29bda8e5904696fe9193d13efc866f2 |
| #194 | #196 | 034a1f59bf47aced920a73681ac1bee592a1cac2 |
| #185 | #197 | a2d51392b335a5c448516ba82eae57de7a6af180 |
| #196 | #198 | 429ba57b12fcb23fee174f809e9dbb3be470e1e3 |
| #198 | #199 | 52bf41d5c210fd0e38527561c38e278786300f9f |
| #195 | #200 | 784510463a764c9a84f78470fc1a98acd82f9e53 |
| #200 | #201 | af7cf9f1368072fd197b93c005f5ae91a2a1f035 |
| #201 | #202 | 2c09a797ce227d724496b1d83f97e71b7003281c |
| #199 | #204 | 01e0ff23a8eb95096f45226b77617c51673c1eca |
| #204 | #206 | 8f54d40522c63dd8499e62f79c35c4a73b502363 |
| #206 | #208 | a2dac3358301df4fd4d240a951ba7fa386a5d8d4 |
| #197 | #209 | d7f9fa696f41dc95e49ea47bca9a3ff418cef87c |
| #208 | #211 | 3da056aecdc3e2729139970743168b94d48e4960 |
| #211 | #214 | e4e2062d2ab8c2d5c6d4596bf99d7cb11caadfad |
| #214 | #216 | 2e50a0204a5e59de0a00422e812716fb8a20d674 |
| #216 | #218 | f9196c48b40d98b764039e004e57b75167b061a1 |
| #218 | #220 | d745b6eb1ebddfbd6f7d9984dcf60cc9e45ad38f |
| #220 | #221 | dea0ba8c8fb8dabc21c0a14a34bbfdd03ba6b5a5 |
| #219 | #222 | b1ee774595959eef80bb5774d20e47f2a10365fa |
| #221 | #223 | 00874e69dd8039d833e5eda6eb1dd8c4a1c3d27f |
| #222 | #224 | 6cb9c9562571fd665116625e81dc674b8a5ff537 |
| #223 | #225 | 83eef2692156e4dfd3578def305edf452eb7c75a |
| #224 | #227 | 4722481d50b9104887882abc2e9242c8d77a32bc |
| #197 | #230 | d7f9fa696f41dc95e49ea47bca9a3ff418cef87c |
| #229 | #233 | 780f4c736538d365c8d8df975f0b515ad22f4c8c |
| #233 | #235 | 6a137a3eeefcbd89bd9baf8f3b58aa9ad68e9502 |

## Critical integration decisions

### Data Migration stack

- PR #229 is based on PR #188's earlier head 820a86f6a5b676b53ca992f8df49caf3b4461ebf; its head is 780f4c736538d365c8d8df975f0b515ad22f4c8c.
- Current PR #188 head 15a8cecd64756239cc4b172765fd091a00096122 vs #229 head: 26 ahead / 11 behind, merge base 820a86f6a5b676b53ca992f8df49caf3b4461ebf. Not a fast-forward.
- #233 is an exact child of #229 (base SHA equals #229 head), adds entity-aware client owner mapping, and is 32 ahead / 11 behind current PR #188 (same merge base 820a86f6a5b676b53ca992f8df49caf3b4461ebf).
- #235 is an exact child of #233 and restricts attachmentDataUrl to the root document field. This closes a real risk where nested attachment payloads could remain in ordinary metadata when attachment authorization was enabled.
- Latest #235 head 5ffe5547c49b5a0a6fc532219d62fad0df9fd2e3 vs current PR #188: 35 ahead / 11 behind, same merge base 820a86f6a5b676b53ca992f8df49caf3b4461ebf.
- #229/#233/#235 modify worker.js, worker-api/routeConfig.js, worker.test.js, Data Migration modules, migrations, wrangler.jsonc and UI. They must be selectively ported/reconciled; do not merge the source stack wholesale or close source PRs.
- The separate #211 → #214 → #216 → #218 → #220 → #221 → #223 → #225 Data Migration chain is not an ancestor of #229. Reconcile parser, source-row diagnostics, submission portability, recruiter ownership relationships and attachment authorization before enabling imports/exports.

### Public API / webhooks

- #187 → #191 → #192 and #189 branches share route ownership and Admin Integrations dependencies; #193/#195 and #200/#201 add validation/egress/receiver foundations.
- #202–#224 add normalized registry reads and transactional outbox events. Exact SHA edges are in the inventory; do not wholesale merge competing dispatcher branches.
- Keep Public API bearer-key authentication distinct from owner-session Admin Data Migration.

### Cashfree / AI

- #231 is an independent main-based Node fallback hardening PR (3 commits ahead / 0 behind main; only server/cashfreeGateway.js, its tests and a safety doc). It removes Cashfree production origin and requires explicit sandbox mode. It was not ported because it changes payment-mode behavior and needs the sandbox-only release policy to remain explicit.
- #230 is stacked on #197 and changes Node AI credit reservation/Cashfree fallback behavior; it is not a standalone Worker-only patch.

## Health-route parity correction

PR #137 is an independent main-based source PR (head 984b516f1e0fef8dc13ca75ec1147c6dccb1b2fa; 2 ahead / 0 behind). It aliases /api/health to /api/edge-health and tests that no upstream call occurs. This is incompatible with Node's configured-tenant x-tenant-id health contract and is intentionally not integrated or closed.

The previous PR description overstated Node's /api/health behavior. Exact source inspection of the PR #188 blobs shows:

- server/tenantIsolation.js validates x-tenant-id against the configured process tenant and returns 403 on mismatch.
- server/index.js explicitly excludes /api/health from the platform_workspace_controls suspension middleware. Health performs tenant-header validation, but does not perform workspace-suspension enforcement.
- Worker requestTenant.js uses a different opt-in header, x-recruitos-tenant-id; it does not yet reproduce Node's x-tenant-id health contract.
- Therefore GET /api/health remains Node-backed until a native Worker handler reproduces the configured-tenant header semantics. GET /api/edge-health is Worker liveness only and is not API/DB health.
- The production deploy workflow currently probes both /api/health and /api/edge-health. When RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true, the current Worker returns 501 for the Node-backed /api/health path. The final Cloudflare-only deploy workflow must be updated or a native parity handler added before fallback is disabled.

## Worker route parity and fallback

- Node inventory: 43 method/path combinations across 32 templates.
- Worker route registry: 23 native method/path registrations (53.5%).
- 20 Node combinations are not native: health remains Node-backed; 19 others are Platform Admin (9), backup/restore (2), billing/Cashfree (6), AI (2).
- Five native route families remain default-off: auth/session, documents/private files, workspace, users/roles/audit, settings.
- Generic document CRUD still needs accepted metadata/audit atomicity and private-file staging/compensation/recovery.
- worker.js retains one generic upstream fetch and hard-coded default https://recruitos-api.onrender.com behind the exact HTTPS host allowlist and fallback guard. Keep this path until cutover and rollback are proven.

## Render standby — fresh read-only check

- Service recruitos-api, ID srv-dbuut5jl550s73bocf9g, remains Node / main / one instance / unsuspended / maintenance off / auto-deploy off; health path /api/health.
- Latest live deployment: dep-dc09s6l6e07s73c4e5pg, commit f39904e4f33bd94b488033fe808fb56ef0f3e59a.
- 2026-11-18: six failed attempts for commit 49da3a27bcbf6578707fc375585223d3f5024480 ended update_failed after successful builds; every failure event reports nonZeroExit=1 and evicted=false. Failed deploy IDs/times UTC: dep-dbuut5rl550s73bocfs0 (18:29:43), dep-dbuv1vom7kps73e8p9ig (18:39:59), dep-dbuv4gutlv9c73c5lm70 (18:45:23), dep-dbuv66uk1f9s73apmol0 (18:48:59), dep-dbuv6ou1egvs739orqqg (18:50:11), dep-dbuv8d6k1f9s73aptjgg (18:53:41). A later attempt for the same commit succeeded at 18:57:30 UTC (dep-dbuv9vutlv9c73c65s20). Failure-window application logs are unavailable, so the precise runtime exit cause remains unconfirmed.
- 2026-11-27 23:30 UTC through 2026-11-28 23:35 UTC: Render returned no application/request logs and no HTTP request, latency, CPU, memory or instance metric samples. This does not prove zero upstream traffic.
- No Render setting or deployment was changed.

## Validation / deployment status

- Full repository checkout/dependency tree is unavailable in this execution environment; full npm test, Vite build and oxlint were not run.
- No GitHub Actions dispatch, rerun or retry. Current PR head had no combined status entries and no PR workflow runs at the time of check.
- The latest PR #188 runtime was not deployed to isolated RecruitOS Cloudflare staging. No current-head authenticated HTTP, two-tenant CRUD, billing, documents, import/export or frontend E2E is claimed.
- No production database writes/migrations, Preview-to-production copies, Render changes, source PR merges/closures, force-pushes or Recruzant AI work occurred.
