# RecruitOS Worker / Cloudflare open-PR and branch ancestry — Run 24

Snapshot: 2026-11-29 11:03 Asia/Kolkata. Repository scope: `recruitosapp-collab/RecruitOS` only.

## Current integration

- Integration PR: #188, base `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Current head: `505466a09b54d913df7c9ef5a48410684de6827e`.
- GitHub comparison: 328 ahead, 0 behind; merge base is exactly main.
- PR remains open and Draft; GitHub mergeability is clean.
- The current integration branch contains 328 commits and 101 changed files.
- No force-push, rebase, source-PR merge or source-PR closure was performed.

## Census and exact graph method

- Open repository PRs fetched from all three REST pages: 230.
- Related Worker/Cloudflare/Render/API/migration/webhook/route/billing/tenant/document/workspace PRs: 184.
- Repository branches fetched from all three REST pages: 271.
- Related branch refs individually compared with main: 168.
- Branch comparisons used base SHA `b714c7a6840ca05a1760b106e3437d2c2667beba` and each exact branch-head SHA.
- 146 related branches have main as exact merge base and 0 commits behind.
- 22 related branches have a different merge base and are not safe for blind integration.
- Exact PR dependency edges are computed only where a parent PR `head.sha` equals a child PR `base.sha`: 142.
- Related graph roots: 42; leaves: 67.
- All source PRs remain open; graph relationships are evidence for selective integration, not an instruction to merge every branch.

## Diverged branch matrix

| Branch | Head SHA | Ahead of main | Behind main | Exact merge base |
|---|---|---:|---:|---|
| `codex/api-rate-limit-recovery` | `7259de3ecf9a1313948c981f7fc09dba52f88be3` | 7 | 14 | `0cd97f2836372dc1ab495c0718feb73c46d7b749` |
| `codex/cloudflare-edge-health-route` | `f344fa11e22c4f3549b0ea1cd46757b7cf6cc67b` | 2 | 11 | `7017a2a8e05f3e1eea9d2b910cceeff1cf89ebbd` |
| `codex/core-agreement-invoice-billing-models` | `3ec99bd91c783273846799c08884148fd59186ff` | 896 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/core-offer-document-completion-guard` | `c19af4edca0b2fcc9a9a0673b2d1f90321aa3a24` | 912 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/core-placement-lifecycle-validation` | `9d7f010ad1388dfbf3d68affd31a563adefb47ca` | 835 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/harden-ai-cv-document-extraction` | `38a98bab9244147591435184b522c86335ec74cd` | 817 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/harden-tenant-membership-sync-search-path` | `726bfad3e51273ae892ebf532ef68494804befb2` | 830 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | 804 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/tenant-registry-preflight` | `e5fcb06a05d42ad53ef441448a98efabf04283ea` | 813 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/tenant-session-rpc-active-membership-guard` | `a2046f7af7a29dc949855c0726dbca8ad7715b31` | 821 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/tenant-session-rpc-membership-guard` | `f1d5e766392f9d8785c7e2304a782214955cdd76` | 819 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/worker-api-origin-hardening` | `9db19d1492bb5258ad88c45c51a1cc64afc34347` | 2 | 14 | `0cd97f2836372dc1ab495c0718feb73c46d7b749` |
| `codex/worker-auth-session-routes` | `d9058931da99ab0181cd2c9713913cc65c081b87` | 8 | 7 | `c0c2e4ff5eb0769bccf07afb0688b88a7efa70be` |
| `codex/worker-document-api` | `7c4f698b7d857fa45608bb95f1f8973058eff356` | 7 | 4 | `c48b519249a2c467da38671e75799c68a61b5c56` |
| `codex/worker-native-login` | `404cc9f6821fc2aa857767643a22d1effdabf324` | 23 | 5 | `844b43e158036f92c7ba70dda871f8fa6e41b03e` |
| `codex/worker-password-compatibility` | `fba8d5442172ed6ebfc0fd56409c4e288d8e0d8a` | 2 | 6 | `9eec0319f74ac692be08160dc9e5e212ae7a3e40` |
| `codex/worker-private-document-storage` | `07cf7d38afbdfb64d27ebba3519f53e824538eef` | 7 | 9 | `6213e82fe23ce3970be7962d68431e0f17903bd3` |
| `codex/worker-session-store` | `39da20bf4b057d91354da33d1826b21376659bae` | 3 | 8 | `651b3edc45803db6bd2fff5a0c914da281cb518a` |
| `codex/worker-settings-api` | `f925c9a1d597daeda157b28dea551ab293c1205c` | 3 | 1 | `dc1c55e057bad5e3959deab03a0c4fb7a8de751d` |
| `codex/worker-supabase-tenant-store` | `71696a10a801d79c20b198f2ef80c99c0ad7ed5f` | 3 | 10 | `da13155dd5d87ddb37da4762bd0fc71655c70c1d` |
| `codex/worker-team-read-routes` | `ac36fd512e2db97d886a910d26bec7ad79c15632` | 16 | 2 | `12140fa9835e581b6b1420c02e3e6257a7abf3e4` |
| `codex/worker-workspace-api` | `f3f9b3abb702a0760d4f95419a23ba6b1d82ac1a` | 4 | 3 | `a417a537283ea4959e5bf259a9c57b60d063eabd` |

## All 168 related branch refs

The branch status column is exact: any name not in the diverged matrix above has the main SHA as its merge base and zero commits behind.

| Branch | Exact head SHA | Main ancestry |
|---|---|---|
| `codex/agreement-registry-worker-read-api-20261128` | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` | Main ancestor; 0 behind |
| `codex/agreement-ui-export-worker-20261128` | `305bcf1b879ec9119c9bd766458d62f6afcdc718` | Main ancestor; 0 behind |
| `codex/ai-billing-current-worker-integration-20261129-r1` | `3362f3519ca22391e8756e45183de40f0e8210f8` | Main ancestor; 0 behind |
| `codex/ai-billing-owner-role-lock-20261129-r1` | `3d9adf876a0e938cb9caf6564570cf7d5b3e958d` | Main ancestor; 0 behind |
| `codex/ai-entitlements-and-fifo-credit-migrations-20261129-r1` | `25725d1761ca10d49880e2785ebd85dd5a7cd933` | Main ancestor; 0 behind |
| `codex/ai-worker-legacy-fallback-guard-20261127` | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` | Main ancestor; 0 behind |
| `codex/api-rate-limit-recovery` | `7259de3ecf9a1313948c981f7fc09dba52f88be3` | Diverged — see table below |
| `codex/atomic-workspace-store-audit-20261128-r11` | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` | Main ancestor; 0 behind |
| `codex/backup-route-fail-closed-no-legacy-fallback-20261127` | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` | Main ancestor; 0 behind |
| `codex/billing-entitlement-fail-closed-guards` | `83a3b33bbcf5d9951e31ad542a194b6a85378a65` | Main ancestor; 0 behind |
| `codex/billing-invoice-payment-source-registry` | `8f1bb911b5576203105a720469352e608c477ce0` | Main ancestor; 0 behind |
| `codex/billing-refund-postgres-ledger` | `32d1386e2c2151c2febed75108df875d682e8ebf` | Main ancestor; 0 behind |
| `codex/candidate-consent-ledger-worker-parity-20261128` | `32f6780e167ee386847d51d5690650892241bf77` | Main ancestor; 0 behind |
| `codex/cashfree-contract-fix-on-worker-route-chain-20261128` | `a32d3836b08bbe576f63ed01304f33ed7e85799c` | Main ancestor; 0 behind |
| `codex/cashfree-sandbox-guard-current-worker-20261129-r1` | `68c66497f91074dae636a969c8917f295eb88571` | Main ancestor; 0 behind |
| `codex/cashfree-webhook-contract-fix-20261128` | `e409f576d207fa3fe0871bd7ed972d318be6275b` | Main ancestor; 0 behind |
| `codex/cashfree-webhook-raw-byte-verification-20261128` | `67f0ae6cba3b6a40d1d19c3a8ddc15a36e1ba585` | Main ancestor; 0 behind |
| `codex/cloudflare-api-health-endpoint-20261127` | `984b516f1e0fef8dc13ca75ec1147c6dccb1b2fa` | Main ancestor; 0 behind |
| `codex/cloudflare-edge-health-route` | `f344fa11e22c4f3549b0ea1cd46757b7cf6cc67b` | Diverged — see table below |
| `codex/cloudflare-only-backend-migration-20261127` | `b51e9dfc2ac22ba6213b75dd57b1a65025566a26` | Main ancestor; 0 behind |
| `codex/cloudflare-route-parity-data-inventory-20261127` | `96ae3925b655a86c0202a6b16492080f35c10c74` | Main ancestor; 0 behind |
| `codex/concurrent-tenant-store-session-isolation-v2` | `5c68e5d2648691f6b48a042a047e1d37b40bb943` | Main ancestor; 0 behind |
| `codex/core-agreement-invoice-billing-models` | `3ec99bd91c783273846799c08884148fd59186ff` | Diverged — see table below |
| `codex/core-ats-crm-on-worker-platform-20261127` | `60505cc12a3e647306fbd5129b43eb8c7937924c` | Main ancestor; 0 behind |
| `codex/core-candidate-cv-retention-api-guard` | `e6931ccfeca90dab5c06ae8c33c47dc7292e908c` | Main ancestor; 0 behind |
| `codex/core-candidate-document-ledger` | `de5a8d4b8540f69505f28f0565308cbef4a0debc` | Main ancestor; 0 behind |
| `codex/core-offer-document-completion-guard` | `c19af4edca0b2fcc9a9a0673b2d1f90321aa3a24` | Diverged — see table below |
| `codex/core-offer-document-lifecycle` | `667fd9d72c5c491211d62f2d3862685ba5eb6a0c` | Main ancestor; 0 behind |
| `codex/core-placement-guarantee-relational-atomic` | `c601e5bc330ff8ed05cb86233612d2f6a9b7e86c` | Main ancestor; 0 behind |
| `codex/core-placement-lifecycle-validation` | `9d7f010ad1388dfbf3d68affd31a563adefb47ca` | Diverged — see table below |
| `codex/core-replacement-guarantee-lifecycle` | `379756fa9ce69a78eaa95fa689fad90438ff3650` | Main ancestor; 0 behind |
| `codex/core-vendor-invoice-document-lock` | `fd3ff7bff488fa1b042235c4ae3db9d521efb26f` | Main ancestor; 0 behind |
| `codex/data-migration-active-owner-membership-guard-20261129-r1` | `f16b97ef00e7bf86a439a9fe250135f53283a107` | Main ancestor; 0 behind |
| `codex/data-migration-ambiguous-commit-recovery-20261128-r2` | `8f54d40522c63dd8499e62f79c35c4a73b502363` | Main ancestor; 0 behind |
| `codex/data-migration-attachment-preview-authorization-20261128-r1` | `01e0ff23a8eb95096f45226b77617c51673c1eca` | Main ancestor; 0 behind |
| `codex/data-migration-chunk-context-aad-20261128-r1` | `52bf41d5c210fd0e38527561c38e278786300f9f` | Main ancestor; 0 behind |
| `codex/data-migration-client-owner-mapping-20261129-r13` | `6a137a3eeefcbd89bd9baf8f3b58aa9ad68e9502` | Main ancestor; 0 behind |
| `codex/data-migration-csv-parser-strict-20261128-r6` | `2e50a0204a5e59de0a00422e812716fb8a20d674` | Main ancestor; 0 behind |
| `codex/data-migration-database-manifest-guard-20261128-r5` | `e4e2062d2ab8c2d5c6d4596bf99d7cb11caadfad` | Main ancestor; 0 behind |
| `codex/data-migration-export-integrity-20261129-r12` | `cc2b8b6f833ca0a400d8f28cf129a6edb8208bf8` | Main ancestor; 0 behind |
| `codex/data-migration-import-submission-conflicts-20261129-r1` | `09f710ad5cc12f2b0c528ed950506f06d9961b08` | Main ancestor; 0 behind |
| `codex/data-migration-jobs-foundation-20261128-r1` | `7fb45b6e2774b0514aec9da2c792dcb94b12a0ec` | Main ancestor; 0 behind |
| `codex/data-migration-preserve-business-owner-links-20261129-r12` | `37115e3db9246a3cbdbd93d1bdc7e772e31d96d7` | Main ancestor; 0 behind |
| `codex/data-migration-preview-tenant-e2e-20261129-r1` | `af1e947bb6ef4eb0be33833b43a71d7935c5d02e` | Main ancestor; 0 behind |
| `codex/data-migration-public-api-integration-20261129-r1` | `3d6c2f5fe509802ebc93841fb249d7e0ba339d19` | Main ancestor; 0 behind |
| `codex/data-migration-reconcile-current-worker-20261129-r1` | `f7d7c5c4f5aab787c038c773d022bc47822ff8a4` | Main ancestor; 0 behind |
| `codex/data-migration-root-attachment-authorization-20261129-r14` | `5ffe5547c49b5a0a6fc532219d62fad0df9fd2e3` | Main ancestor; 0 behind |
| `codex/data-migration-security-hardening-20261128-r1` | `f8e2c845ea62b10044f96679ef08dd8d7063db42` | Main ancestor; 0 behind |
| `codex/data-migration-serialized-reconcile-20261128-r3` | `a2dac3358301df4fd4d240a951ba7fa386a5d8d4` | Main ancestor; 0 behind |
| `codex/data-migration-source-manifest-idempotency-20261128-r4` | `3da056aecdc3e2729139970743168b94d48e4960` | Main ancestor; 0 behind |
| `codex/data-migration-source-row-errors-20261129-r11` | `83eef2692156e4dfd3578def305edf452eb7c75a` | Main ancestor; 0 behind |
| `codex/data-migration-submission-portability-20261129-r10` | `00874e69dd8039d833e5eda6eb1dd8c4a1c3d27f` | Main ancestor; 0 behind |
| `codex/data-migration-tabular-bounds-20261128-r7` | `f9196c48b40d98b764039e004e57b75167b061a1` | Main ancestor; 0 behind |
| `codex/data-migration-xlsx-bounded-decompression-20261128-r1` | `429ba57b12fcb23fee174f809e9dbb3be470e1e3` | Main ancestor; 0 behind |
| `codex/data-migration-xlsx-row-integrity-20261128-r8` | `d745b6eb1ebddfbd6f7d9984dcf60cc9e45ad38f` | Main ancestor; 0 behind |
| `codex/data-migration-xlsx-xml-boundaries-20261129-r9` | `dea0ba8c8fb8dabc21c0a14a34bbfdd03ba6b5a5` | Main ancestor; 0 behind |
| `codex/data-portability-worker-import-export-20261128-r1` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | Main ancestor; 0 behind |
| `codex/dpdp-authenticated-privacy-api` | `5b86dffd55a27d283287a367d67204c9b4ebeace` | Main ancestor; 0 behind |
| `codex/encrypted-tenant-backup-export-20261127` | `2ed053fba7b630e36543baba771142eb59b0fd41` | Main ancestor; 0 behind |
| `codex/encrypted-tenant-backup-export-20261127-v2` | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` | Main ancestor; 0 behind |
| `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` | `46c80bc5bc8f57094828d7510904557478f1ae2f` | Main ancestor; 0 behind |
| `codex/finance-registry-worker-read-api-20261127` | `383362ba42eeb676f552ae54d6d291ef4698f9e2` | Main ancestor; 0 behind |
| `codex/fix-platform-admin-controls-migration-sql-20261128` | `d618b2224613af38dab26063f0f2c050eeb29478` | Main ancestor; 0 behind |
| `codex/fix-worker-route-parity-test-20261127` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` | Main ancestor; 0 behind |
| `codex/gemini-api-integration-20261127` | `fefb91f24b85919b13fe3dbe4137fcc79743a1df` | Main ancestor; 0 behind |
| `codex/harden-ai-cv-document-extraction` | `38a98bab9244147591435184b522c86335ec74cd` | Diverged — see table below |
| `codex/harden-placement-incentive-rpc-search-path-20261127` | `7b0b3419a3d00a931786e3eee16d91250ee29574` | Main ancestor; 0 behind |
| `codex/harden-tenant-membership-sync-search-path-20261127` | `726bfad3e51273ae892ebf532ef68494804befb2` | Main ancestor; 0 behind |
| `codex/integrations-data-migration-foundation-20261128-r1` | `034a1f59bf47aced920a73681ac1bee592a1cac2` | Main ancestor; 0 behind |
| `codex/integrations-role-catalog-worker-20261128` | `f94517eeee16bace259c322e8c0813f806b1b330` | Main ancestor; 0 behind |
| `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | Main ancestor; 0 behind |
| `codex/interview-registry-ui-worker-pagination-20261128` | `4fbc20029a04f8d20c99da11c9cf77be0a3736ab` | Main ancestor; 0 behind |
| `codex/invoice-adjustment-webhook-outbox-20261129` | `87893da0a4f873872d798d6d8b1ab915c39e9b2a` | Main ancestor; 0 behind |
| `codex/live-tenant-rls-grants-postflight` | `18a19af5517ec81a8f515253eb2d2d04354aac64` | Main ancestor; 0 behind |
| `codex/node-ai-credit-reservations-current-migration-stack-20261129-r1` | `8d009029a8c9b09a196e1cb9ded88a69cee3e9e3` | Main ancestor; 0 behind |
| `codex/node-ai-credit-reservations-current-worker-20261129-r1` | `fdae107c7072a922112b3ebf0209ddececc06c26` | Main ancestor; 0 behind |
| `codex/normalized-partner-registry-webhooks-20261129` | `0c2c001e266622a1fe7a2154212384fdcc09a529` | Main ancestor; 0 behind |
| `codex/open-api-webhooks-worker-foundation-20261128` | `6f04c9cd97a315e067e3cee4776b1de575094d85` | Main ancestor; 0 behind |
| `codex/partner-registry-worker-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | Main ancestor; 0 behind |
| `codex/payment-ledger-webhook-outbox-20261129` | `45cc2672a1474297b9abee794d78e32bd7e3c9bc` | Main ancestor; 0 behind |
| `codex/placement-registry-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | Main ancestor; 0 behind |
| `codex/platform-admin-cross-tenant-route-denials` | `389cb8f2a0f54aee00f73ac2d6830800b46f7fa2` | Main ancestor; 0 behind |
| `codex/preserve-staged-files-on-document-rollback-failure-20261127` | `0e5e95ea3c50df4f1dadcc2c6c791673678b24d5` | Main ancestor; 0 behind |
| `codex/privacy-request-worker-api-20261128` | `f8a771f856b2f704c37f9c22dd1aa183478b35e8` | Main ancestor; 0 behind |
| `codex/private-file-tenant-prefix-isolation-20261127` | `66567bff750374e6bfe1b41a3bd7c75edf8188a0` | Main ancestor; 0 behind |
| `codex/public-api-active-owner-membership-guard-20261129-r1` | `c43184799fe72d68c608f150d3cbf4f0e7ea4c69` | Main ancestor; 0 behind |
| `codex/public-api-agreement-detail-outbox-20261129` | `7a0514e82c5309ad07da06bb2eb0356fd48da198` | Main ancestor; 0 behind |
| `codex/public-api-candidate-detail-read-20261128` | `23a1d5e32d65f7285a3631f3a7dbb7d2aa5e70f7` | Main ancestor; 0 behind |
| `codex/public-api-client-detail-read-20261128` | `db418fddad714bd03fc531ff072c422b2bed6ae8` | Main ancestor; 0 behind |
| `codex/public-api-client-registry-read-20261128` | `1060ab515f247cc6512bbf3ea97116c713dee0fd` | Main ancestor; 0 behind |
| `codex/public-api-current-worker-integration-20261129-r1` | `a53e2d11101265868e45b8adf9facaa5c6f7ed25` | Main ancestor; 0 behind |
| `codex/public-api-finance-detail-20261129` | `27049375822124b7c9d84970653e3c91207649f8` | Main ancestor; 0 behind |
| `codex/public-api-interview-detail-read-20261129` | `b1ee774595959eef80bb5774d20e47f2a10365fa` | Main ancestor; 0 behind |
| `codex/public-api-no-legacy-proxy-guard-20261128` | `a0453239972f0fa75cf55272ebfa2f358cd066da` | Main ancestor; 0 behind |
| `codex/public-api-normalized-ats-reads-20261128` | `92dff5cb84a5ca44958d3c92239c972a5d0d5289` | Main ancestor; 0 behind |
| `codex/public-api-normalized-finance-agreement-reads-20261128` | `4cb47aee4adec521ae3db35aecda437b48948deb` | Main ancestor; 0 behind |
| `codex/public-api-normalized-registry-reads-20261128` | `784510463a764c9a84f78470fc1a98acd82f9e53` | Main ancestor; 0 behind |
| `codex/public-api-partner-detail-read-20261128` | `76d3b3c36237aa8826ab1645a5477afd773c0917` | Main ancestor; 0 behind |
| `codex/public-api-partner-workspace-read-20261128` | `50ecc5d4450acbc6cbe1f5798a22dae47ca68fb0` | Main ancestor; 0 behind |
| `codex/public-api-placement-detail-outbox-20261129` | `4722481d50b9104887882abc2e9242c8d77a32bc` | Main ancestor; 0 behind |
| `codex/public-api-requirement-detail-read-20261128` | `d226437cc95a0c5d5aa01e0896e74ddf58c70ae0` | Main ancestor; 0 behind |
| `codex/public-api-submission-detail-outbox-20261129` | `6cb9c9562571fd665116625e81dc674b8a5ff537` | Main ancestor; 0 behind |
| `codex/public-api-submission-registry-read-20261128` | `d1e020e53c1baafb2ca3abb9ed944034962b0c93` | Main ancestor; 0 behind |
| `codex/public-api-validation-contracts-20261128` | `3aa758c0a29bda8e5904696fe9193d13efc866f2` | Main ancestor; 0 behind |
| `codex/public-api-webhooks-worker-20261128` | `f8a771f856b2f704c37f9c22dd1aa183478b35e8` | Main ancestor; 0 behind |
| `codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11` | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` | Main ancestor; 0 behind |
| `codex/render-backup-local-source-completeness-20261127` | `b9dacb58d86c153eeb3453c30ce6742f2e0963c3` | Main ancestor; 0 behind |
| `codex/render-backup-read-budget-and-scope-20261127` | `a8d099d09a4484faeed051502b823ddda62b1a4f` | Main ancestor; 0 behind |
| `codex/render-backup-source-attestation-20261127` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` | Main ancestor; 0 behind |
| `codex/render-tenant-binding-safe-check-20261127` | `6d90c25801a4bb0c408b2e04c78f5f3f84f2bbc8` | Main ancestor; 0 behind |
| `codex/requirements-registry-read-api-20261127` | `82634100d50f701462e04e3b4a5c65b00675ccb8` | Main ancestor; 0 behind |
| `codex/submission-pipeline-registry-worker-read-20261128` | `2f2df6371a335d18874d27a89a8c6a78854286ec` | Main ancestor; 0 behind |
| `codex/submission-pipeline-ui-worker-pagination-20261128` | `58d814e18870bea2f425633706973740c0d45b31` | Main ancestor; 0 behind |
| `codex/team-api-strict-boolean-validation-20261128-r11` | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` | Main ancestor; 0 behind |
| `codex/tenant-bound-signed-backups` | `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` | Main ancestor; 0 behind |
| `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | Diverged — see table below |
| `codex/tenant-registry-preflight` | `e5fcb06a05d42ad53ef441448a98efabf04283ea` | Diverged — see table below |
| `codex/tenant-scoped-worker-login-throttle` | `832928d7fde50580504b33bb579e268519a53990` | Main ancestor; 0 behind |
| `codex/tenant-session-rpc-active-membership-guard-20261127` | `a2046f7af7a29dc949855c0726dbca8ad7715b31` | Main ancestor; 0 behind |
| `codex/tenant-session-rpc-membership-guard` | `f1d5e766392f9d8785c7e2304a782214955cdd76` | Diverged — see table below |
| `codex/vendor-payout-worker-integration-20261127` | `63c0b55e348c094d8a562bad430770a8174c33d5` | Main ancestor; 0 behind |
| `codex/verify-tenant-scope-on-store-responses` | `5c68e5d2648691f6b48a042a047e1d37b40bb943` | Main ancestor; 0 behind |
| `codex/verify-worker-session-response-identity` | `f8596554cbbaf8a53274548d07dcabb39eed0771` | Main ancestor; 0 behind |
| `codex/webhook-egress-allowlist-20261128` | `784510463a764c9a84f78470fc1a98acd82f9e53` | Main ancestor; 0 behind |
| `codex/webhook-node-receiver-reference-20261128` | `af7cf9f1368072fd197b93c005f5ae91a2a1f035` | Main ancestor; 0 behind |
| `codex/webhook-receiver-transactional-inbox-20261128` | `2c09a797ce227d724496b1d83f97e71b7003281c` | Main ancestor; 0 behind |
| `codex/wire-ai-credit-reservation-worker-flow` | `db9b0335e07a8b1b76ebba24cdb52467ac304ad7` | Main ancestor; 0 behind |
| `codex/worker-ai-billing-native-integration-20261127` | `7cd0150e0975ad2e6972f677758679b70ae93570` | Main ancestor; 0 behind |
| `codex/worker-ai-billing-native-integration-20261127-r2` | `6289749d8dbe22c2a8445b8822844ef84a9588ab` | Main ancestor; 0 behind |
| `codex/worker-ai-billing-rpc-routes-20261127` | `ceac71c7b7f30069d730f7abb2e355db38b51f24` | Main ancestor; 0 behind |
| `codex/worker-ai-consent-grant-withdraw-20261128-r1` | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` | Main ancestor; 0 behind |
| `codex/worker-ai-credit-ledger-adjustment` | `185b35f2b67d61acefaa848b20fa5f6ba6d41454` | Main ancestor; 0 behind |
| `codex/worker-ai-entitlements-consent-integration-20261127` | `fe28e94349224ed4bdc95d40f8a75da78ba862ed` | Main ancestor; 0 behind |
| `codex/worker-ai-resume-text-extraction-20261128-r1` | `a2d51392b335a5c448516ba82eae57de7a6af180` | Main ancestor; 0 behind |
| `codex/worker-api-origin-hardening` | `9db19d1492bb5258ad88c45c51a1cc64afc34347` | Diverged — see table below |
| `codex/worker-auth-session-routes` | `d9058931da99ab0181cd2c9713913cc65c081b87` | Diverged — see table below |
| `codex/worker-backup-ledger-integrity` | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` | Main ancestor; 0 behind |
| `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | Main ancestor; 0 behind |
| `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | `a39e948635b4472674d4119a404e1d133a26231a` | Main ancestor; 0 behind |
| `codex/worker-billing-lifecycle-integrated-20261128` | `00bed96ca5339020630e74fd8f730047d4173c12` | Main ancestor; 0 behind |
| `codex/worker-billing-read-api` | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` | Main ancestor; 0 behind |
| `codex/worker-billing-route-registration-20261128-r1` | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` | Main ancestor; 0 behind |
| `codex/worker-concurrent-tenant-context-regression` | `51183264ae6d714782bd4373a0af1642b9a2f41b` | Main ancestor; 0 behind |
| `codex/worker-cross-tenant-store-session-tests` | `a0cb39d8acfec97e4637ae330a55b01f8b69b4e8` | Main ancestor; 0 behind |
| `codex/worker-cutover-integration-main-20261128-r11` | `505466a09b54d913df7c9ef5a48410684de6827e` | Main ancestor; 0 behind |
| `codex/worker-data-migration-current-foundation-20261129-r1` | `1fb5f39cd4898000da1be296863e4e00fc9b18d0` | Main ancestor; 0 behind |
| `codex/worker-document-api` | `7c4f698b7d857fa45608bb95f1f8973058eff356` | Diverged — see table below |
| `codex/worker-gemini-model-discovery-20261128-r12` | `5fb27698f816505fe0d03dc8adad8edeeca90627` | Main ancestor; 0 behind |
| `codex/worker-main-data-migration-integration-20261129-r1` | `ad54683d81788fd74f5a4e47e9421147f7e3a277` | Main ancestor; 0 behind |
| `codex/worker-main-data-migration-integration-20261129-r2` | `780f4c736538d365c8d8df975f0b515ad22f4c8c` | Main ancestor; 0 behind |
| `codex/worker-native-ai-gemini-reservations-20261127` | `656d07ef7e7c267840f679160dde4e740d042a1b` | Main ancestor; 0 behind |
| `codex/worker-native-fallback-guard-and-ai-route-registry-20261127` | `612233c317e47e7d2e92ac3ac618d2413bccdf17` | Main ancestor; 0 behind |
| `codex/worker-native-login` | `404cc9f6821fc2aa857767643a22d1effdabf324` | Diverged — see table below |
| `codex/worker-no-fallback-rollback-contract` | `47108205d351e7db3e96e983dad69bb452674bc7` | Main ancestor; 0 behind |
| `codex/worker-password-compatibility` | `fba8d5442172ed6ebfc0fd56409c4e288d8e0d8a` | Diverged — see table below |
| `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | Main ancestor; 0 behind |
| `codex/worker-preview-config-validation` | `462036b9a2439ab28611a280bd43176c86b93365` | Main ancestor; 0 behind |
| `codex/worker-preview-tenant-isolation-guard` | `d7c3988505baca0cbf94d5b04286e843958f154c` | Main ancestor; 0 behind |
| `codex/worker-private-document-storage` | `07cf7d38afbdfb64d27ebba3519f53e824538eef` | Diverged — see table below |
| `codex/worker-request-scoped-tenant-selector` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | Main ancestor; 0 behind |
| `codex/worker-route-config-fail-closed` | `048feddc32e77632254570f74295b294339e8644` | Main ancestor; 0 behind |
| `codex/worker-route-method-fail-closed-20261128-r11` | `932ccf663db70aab91751646b099f7c322ca67a5` | Main ancestor; 0 behind |
| `codex/worker-session-store` | `39da20bf4b057d91354da33d1826b21376659bae` | Diverged — see table below |
| `codex/worker-settings-api` | `f925c9a1d597daeda157b28dea551ab293c1205c` | Diverged — see table below |
| `codex/worker-streaming-json-body-limits-20261128-r11` | `c685c57a62b7b89743b0b8cf343421372aafa3e5` | Main ancestor; 0 behind |
| `codex/worker-supabase-tenant-store` | `71696a10a801d79c20b198f2ef80c99c0ad7ed5f` | Diverged — see table below |
| `codex/worker-team-read-routes` | `ac36fd512e2db97d886a910d26bec7ad79c15632` | Diverged — see table below |
| `codex/worker-workspace-api` | `f3f9b3abb702a0760d4f95419a23ba6b1d82ac1a` | Diverged — see table below |

## All 184 related open PRs

Each row records the exact PR head and base refs/SHAs observed in the open-PR snapshot.

| PR | Title | Head branch | Head SHA | Base branch | Base SHA | State |
|---|---|---|---|---|---|---|
| #3 | Tenant isolation foundation: async context and cloud store scoping | `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | `main` | `0cd97f2836372dc1ab495c0718feb73c46d7b749` | Draft |
| #5 | Recover workspace startup from transient API rate limits | `codex/api-rate-limit-recovery` | `7259de3ecf9a1313948c981f7fc09dba52f88be3` | `main` | `0cd97f2836372dc1ab495c0718feb73c46d7b749` | Draft |
| #20 | Add gated Worker billing and subscription read APIs | `codex/worker-billing-read-api` | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | Ready |
| #21 | Add gated Worker-native workspace backup and restore | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/worker-billing-read-api` | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` | Ready |
| #22 | Add Cloudflare-native agency onboarding and team invitations | `codex/agency-onboarding-invitations` | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | Draft |
| #23 | Validate Cloudflare Preview runtime configuration | `codex/worker-preview-config-validation` | `462036b9a2439ab28611a280bd43176c86b93365` | `codex/agency-onboarding-invitations` | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` | Draft |
| #24 | Validate recruiter incentive lifecycle and payment records | `codex/core-recruiter-incentive-validation` | `61e8fee80cf0a13446fd4ddd922d73f6b4817b36` | `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | Draft |
| #25 | Harden AI credits and workspace plan entitlement limits | `codex/fix-ai-credit-month-validation` | `1d9f29e41086f20bd6af0aa74b6144b731a071b5` | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | Draft |
| #26 | Add read-only tenant registry migration preflight | `codex/tenant-registry-preflight` | `e5fcb06a05d42ad53ef441448a98efabf04283ea` | `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | Draft |
| #27 | Validate offer, placement and replacement guarantee lifecycle | `codex/core-placement-lifecycle-validation` | `9d7f010ad1388dfbf3d68affd31a563adefb47ca` | `codex/core-recruiter-incentive-validation` | `61e8fee80cf0a13446fd4ddd922d73f6b4817b36` | Draft |
| #28 | Fail closed when cloud persistence lacks tenant context | `codex/fail-closed-cloud-store-context` | `9e2646a664dd9c54ca12254bd277eeee6e218606` | `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | Draft |
| #29 | Enforce candidate consent before recruitment submissions | `codex/core-candidate-consent-guard` | `f800e837a9321fe61e296eb35b935c906c875f43` | `codex/core-placement-lifecycle-validation` | `9d7f010ad1388dfbf3d68affd31a563adefb47ca` | Draft |
| #31 | Add Worker-native owner AI credit ledger adjustments | `codex/worker-ai-credit-ledger-adjustment` | `185b35f2b67d61acefaa848b20fa5f6ba6d41454` | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | Draft |
| #32 | Add agreement-backed retained and staffing invoice workflows | `codex/core-agreement-invoice-billing-models` | `3ec99bd91c783273846799c08884148fd59186ff` | `codex/core-interview-lifecycle-validation` | `59324b0716ef40333b34385c1eaf8861f406cef6` | Draft |
| #34 | Require active tenant membership for durable session creation | `codex/tenant-session-rpc-membership-guard` | `f1d5e766392f9d8785c7e2304a782214955cdd76` | `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | Draft |
| #36 | Fix CV assistant JSX blocking Cloudflare preview builds | `codex/fix-ai-assistant-jsx-build-blocker` | `f10d9f7d79fc43c5a4ad241de2181b27522fecfd` | `codex/tenant-session-rpc-membership-guard` | `f0e88a2b6b52712ecbe0f7aaa200d88695c971cb` | Draft |
| #37 | Harden collection receipts with audited void and reconciliation lifecycle | `codex/core-collection-receipt-audit-lifecycle` | `c3c542f7acf62590fd0d40a2a3680f24db228d28` | `codex/core-offer-document-completion-guard` | `c19af4edca0b2fcc9a9a0673b2d1f90321aa3a24` | Draft |
| #38 | Prevent partial or truncated Worker backup ledger transfers | `codex/worker-backup-ledger-integrity` | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | Draft |
| #40 | Harden local CV document extraction against unsafe DOCX archives | `codex/harden-ai-cv-document-extraction` | `38a98bab9244147591435184b522c86335ec74cd` | `codex/fix-ai-assistant-jsx-build-blocker` | `f10d9f7d79fc43c5a4ad241de2181b27522fecfd` | Draft |
| #41 | Add concurrent cross-tenant storage and session isolation tests | `codex/worker-cross-tenant-store-session-tests` | `a0cb39d8acfec97e4637ae330a55b01f8b69b4e8` | `codex/worker-backup-ledger-integrity` | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` | Draft |
| #44 | Test Worker platform-admin cross-tenant authorization boundaries | `codex/platform-admin-cross-tenant-route-denials` | `389cb8f2a0f54aee00f73ac2d6830800b46f7fa2` | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | Draft |
| #46 | Add tenant-atomic Supabase AI credit reservation RPCs | `codex/supabase-ai-credit-reservation-rpcs` | `6bc062e9b01023c59759245d23af1ca4039607af` | `codex/wire-ai-generation-reservation-ledger` | `38b20250cf543e00bb21eadd305eb2f58419eb5d` | Draft |
| #47 | Clarify Worker fail-closed routing and rollback contract | `codex/worker-no-fallback-rollback-contract` | `47108205d351e7db3e96e983dad69bb452674bc7` | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | Draft |
| #49 | Require valid, isolated Cloudflare Preview tenant configuration | `codex/worker-preview-tenant-isolation-guard` | `d7c3988505baca0cbf94d5b04286e843958f154c` | `codex/worker-no-fallback-rollback-contract` | `5dcabb74e02172d309be22f8e2b25bd09f244002` | Draft |
| #51 | Wire Worker AI generation to atomic credit reservations | `codex/wire-ai-credit-reservation-worker-flow` | `db9b0335e07a8b1b76ebba24cdb52467ac304ad7` | `codex/supabase-ai-credit-reservation-rpcs` | `6bc062e9b01023c59759245d23af1ca4039607af` | Draft |
| #53 | Enforce audited replacement guarantee case lifecycle | `codex/core-replacement-guarantee-lifecycle` | `379756fa9ce69a78eaa95fa689fad90438ff3650` | `fix/demo-e2e-findings-2026-11-26` | `9e409b9856d3d90ff9e5bf2f1fe0cd07761bc0d1` | Draft |
| #54 | Add owner-only AI credit stale-hold reconciliation | `codex/ai-credit-stale-hold-reconciliation` | `6205e99758883e2685dae9cbc16ae2d2ac2ac579` | `codex/wire-ai-credit-reservation-worker-flow` | `e5c001cb417c5ca7e9f467a60037f7842e42fd31` | Draft |
| #55 | Require ID-linked candidate CVs and audited retention reviews | `codex/core-candidate-cv-retention-api-guard` | `e6931ccfeca90dab5c06ae8c33c47dc7292e908c` | `codex/core-replacement-guarantee-lifecycle` | `379756fa9ce69a78eaa95fa689fad90438ff3650` | Draft |
| #57 | Gate AI credit Worker routes on verified reservation schema | `codex/ai-credit-schema-readiness-gate` | `f51304c4814b9dec98795bb79ffd28e301e7a65e` | `codex/ai-credit-owner-approved-refunds` | `0fe50a14b4719297ed52207523cb8b41a3da53f0` | Draft |
| #58 | Enforce offer document completion across placement APIs | `codex/core-offer-document-lifecycle` | `667fd9d72c5c491211d62f2d3862685ba5eb6a0c` | `codex/core-candidate-cv-retention-api-guard` | `e6931ccfeca90dab5c06ae8c33c47dc7292e908c` | Draft |
| #59 | Enforce audited interview scheduling and outcome lifecycle | `codex/core-interview-scheduling-audit` | `59d1d4e01892714b2a9b7e7b4ebeb9ce7458ef2a` | `codex/core-offer-document-lifecycle` | `90505007498e26181e83f77bea601bd5b638b127` | Draft |
| #60 | Disconnect Wrangler Preview from production Supabase | `codex/preview-supabase-isolation-guard-v2` | `b69eb20b514158918c5ca1d73b308a622aa2b938` | `codex/worker-preview-tenant-isolation-guard` | `d7c3988505baca0cbf94d5b04286e843958f154c` | Draft |
| #63 | Fail closed when enabled Worker routes lack runtime configuration | `codex/worker-route-config-fail-closed` | `048feddc32e77632254570f74295b294339e8644` | `codex/preview-supabase-isolation-guard-v2` | `b69eb20b514158918c5ca1d73b308a622aa2b938` | Draft |
| #68 | Persist DPDP privacy requests with tenant-scoped atomic RPCs | `codex/dpdp-privacy-request-persistence` | `ec8a7d44f9627ac505a37d9c7f9beeee8f64c5ef` | `codex/dpdp-privacy-request-workflow` | `fab59253fb90adef1bac5441a1a9fb32209d4a44` | Draft |
| #69 | Fail closed on cross-tenant Supabase store responses | `codex/verify-tenant-scope-on-store-responses` | `5c68e5d2648691f6b48a042a047e1d37b40bb943` | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | Draft |
| #71 | Add authenticated DPDP privacy request API | `codex/dpdp-authenticated-privacy-api` | `5b86dffd55a27d283287a367d67204c9b4ebeace` | `codex/dpdp-privacy-request-persistence` | `ec8a7d44f9627ac505a37d9c7f9beeee8f64c5ef` | Draft |
| #72 | Resolve Worker tenant context per request | `codex/worker-request-scoped-tenant-selector` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | `codex/worker-route-config-fail-closed` | `048feddc32e77632254570f74295b294339e8644` | Draft |
| #74 | Add owner-only DPDP privacy request management UI | `codex/dpdp-privacy-request-management-ui` | `f22cda0d998fcaa72cacd7c7dae2c6fdf01bc2bb` | `codex/dpdp-authenticated-privacy-api` | `5b86dffd55a27d283287a367d67204c9b4ebeace` | Draft |
| #75 | Persist offer, placement and replacement guarantees atomically | `codex/core-placement-guarantee-relational-atomic` | `c601e5bc330ff8ed05cb86233612d2f6a9b7e86c` | `codex/core-interview-relational-atomic` | `6a97a5cf30f2686e234b281a6b03db2addbac88c` | Draft |
| #76 | Fail closed on invalid plan entitlements and usage limits | `codex/billing-entitlement-fail-closed-guards` | `83a3b33bbcf5d9951e31ad542a194b6a85378a65` | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | Draft |
| #77 | Persist recruiter incentives with audited approval and payment history | `codex/core-recruiter-incentive-ledger-atomic` | `bb99eb74cd98d7533777ea78c7c53823a7aadda6` | `codex/core-placement-guarantee-relational-atomic` | `c601e5bc330ff8ed05cb86233612d2f6a9b7e86c` | Draft |
| #78 | Bind Worker backups to tenant and verify HMAC integrity | `codex/tenant-bound-signed-backups` | `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` | `codex/worker-request-scoped-tenant-selector` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | Draft |
| #80 | Lock vendor invoice documents after payout linkage | `codex/core-vendor-invoice-document-lock` | `fd3ff7bff488fa1b042235c4ae3db9d521efb26f` | `codex/core-vendor-payout-atomic-ledger` | `48dd35b5bad1c1662e1812b89ec2195ec77d71c0` | Draft |
| #81 | Make backup AI credit ledger import atomic and fail closed | `codex/atomic-backup-ai-ledger-import` | `ecb4fc65fbc85d13cf2fdd72f94329b0dfbebad0` | `codex/tenant-bound-signed-backups` | `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` | Draft |
| #86 | Verify shared tenant lock contract for AI ledger snapshots | `codex/ai-credit-snapshot-lock-contract-postflight` | `3cd2b8c9f8b8995519559faeb6c361ec9be3232f` | `codex/ai-credit-backup-snapshot-export` | `bd8636fabda7d9ff434cd9bc36870f459f06f9a4` | Draft |
| #89 | Test concurrent Worker tenant-context isolation | `codex/worker-concurrent-tenant-context-regression` | `51183264ae6d714782bd4373a0af1642b9a2f41b` | `codex/worker-request-scoped-tenant-selector` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | Draft |
| #92 | Add tenant-scoped relational Client CRM persistence | `codex/core-client-crm-relational-ledger` | `892cf6071e4c0838011989a331ab89ef4440db09` | `codex/invoice-registry-preflight` | `69480f9c85e0291cdd8a9bdde1a9666e1290f992` | Draft |
| #94 | Scope Worker login throttling to the resolved tenant | `codex/tenant-scoped-worker-login-throttle` | `832928d7fde50580504b33bb579e268519a53990` | `codex/worker-concurrent-tenant-context-regression` | `51183264ae6d714782bd4373a0af1642b9a2f41b` | Draft |
| #97 | Verify tenant identity across Worker sessions, stores and AI ledger | `codex/verify-worker-session-response-identity` | `f8596554cbbaf8a53274548d07dcabb39eed0771` | `codex/tenant-scoped-worker-login-throttle` | `832928d7fde50580504b33bb579e268519a53990` | Draft |
| #98 | Add tenant-scoped relational requirement registry and event ledger | `codex/core-requirement-registry-relational-ledger` | `de32f109f9c4a42cf15f16023516fea3cd414b24` | `codex/core-agreement-relational-ledger` | `8bb326b83602f5dd1917296bf4e9c519431b3fb6` | Draft |
| #102 | Add read-only postflight for live tenant RLS and grants | `codex/live-tenant-rls-grants-postflight` | `18a19af5517ec81a8f515253eb2d2d04354aac64` | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | Draft |
| #103 | Restrict candidate retention-date changes to workspace owners | `codex/core-candidate-retention-owner-guard-20261127` | `fcbe44ab0f534cfbf9817248e7fbc14514533733` | `codex/core-candidate-profile-relational-ledger` | `d0c92f0f272b9d97fdf8483d4a2c2bdb6f38d5a1` | Draft |
| #105 | Guard durable session creation with active tenant membership | `codex/tenant-session-rpc-active-membership-guard-20261127` | `a2046f7af7a29dc949855c0726dbca8ad7715b31` | `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | Draft |
| #106 | Add tenant-scoped paginated candidate registry reads | `codex/core-candidate-registry-owner-filters-20261127` | `35e2b7682997dd7c4551be44dc1a0b92fdffa401` | `codex/core-candidate-profile-relational-ledger` | `d0c92f0f272b9d97fdf8483d4a2c2bdb6f38d5a1` | Draft |
| #107 | Add provider-independent billing refund reconciliation ledger | `codex/cashfree-refund-reconciliation-ledger` | `9034e352dfdec65505d6edc34c52c4103181d233` | `codex/cashfree-payment-verification-fail-closed` | `50ba8cbe80e245af53872e1cc303a62959d08c86` | Draft |
| #108 | Harden tenant membership sync SECURITY DEFINER search path | `codex/harden-tenant-membership-sync-search-path-20261127` | `726bfad3e51273ae892ebf532ef68494804befb2` | `codex/tenant-session-rpc-active-membership-guard-20261127` | `a2046f7af7a29dc949855c0726dbca8ad7715b31` | Draft |
| #110 | Persist SaaS refunds with tenant-scoped atomic ledger RPCs | `codex/billing-refund-postgres-ledger` | `32d1386e2c2151c2febed75108df875d682e8ebf` | `codex/cashfree-refund-reconciliation-ledger` | `9034e352dfdec65505d6edc34c52c4103181d233` | Draft |
| #111 | Revoke tenant sessions atomically when membership is disabled | `codex/membership-disable-durable-session-revocation-20261127` | `f5250dc514f72def1316857bb32fd77dbb992a1a` | `codex/harden-tenant-membership-sync-search-path-20261127` | `726bfad3e51273ae892ebf532ef68494804befb2` | Draft |
| #112 | Fix placement/incentive migration quoting and harden RPC search paths | `codex/harden-placement-incentive-rpc-search-path-20261127` | `7b0b3419a3d00a931786e3eee16d91250ee29574` | `codex/core-recruiter-incentive-ledger-atomic` | `bb99eb74cd98d7533777ea78c7c53823a7aadda6` | Draft |
| #113 | Add normalized SaaS invoice and verified payment source registry | `codex/billing-invoice-payment-source-registry` | `8f1bb911b5576203105a720469352e608c477ce0` | `codex/billing-refund-postgres-ledger` | `32d1386e2c2151c2febed75108df875d682e8ebf` | Draft |
| #116 | Fix malformed requirement registry migration dollar quoting | `codex/fix-requirement-registry-sql-delimiters-20261127` | `decc98463866076761477aee5748367567a60d64` | `codex/requirement-registry-pinned-search-path-20261127` | `8243c5b28f9c4b29e9c662bd858fba3669ef8da3` | Draft |
| #118 | Add durable, tenant-scoped AI credit reservations | `codex/ai-credit-db-reservations-2026-11-27-v3` | `68497f9aad815041cec7ee3058a88313380be78d` | `codex/recruitos-consolidation-2026-11-27` | `0af269c83f5012f7c4dfcc06da78f38583be0c1b` | Draft |
| #119 | Fail closed on Worker backup auth-store fallback | `codex/backup-route-fail-closed-no-legacy-fallback-20261127` | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` | `codex/recruitos-consolidation-2026-11-27` | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | Draft |
| #121 | Make Worker backup restore compensation outcomes explicit | `codex/backup-restore-compensation-completeness-20261127` | `79816b1abd22c82d76a72354b524860cade9c7ad` | `codex/backup-route-fail-closed-no-legacy-fallback-20261127` | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` | Draft |
| #122 | Harden full Core CRM/Requirements migration dependency chain | `codex/core-registry-search-path-hardening-20261127` | `0c35df0760774eaa05cdb0670a77c39dcd9c3f2b` | `codex/fix-requirement-registry-sql-delimiters-20261127` | `decc98463866076761477aee5748367567a60d64` | Draft |
| #125 | Reconcile core ATS/CRM migrations onto PR #115 consolidation | `codex/core-ats-crm-consolidation-20261127` | `d7687588f18ab2d76f432d5416b36bfedc9ed744` | `codex/recruitos-consolidation-2026-11-27` | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | Draft |
| #128 | Add tenant-scoped Requirements Registry search and pagination | `codex/requirements-registry-read-api-20261127` | `82634100d50f701462e04e3b4a5c65b00675ccb8` | `codex/core-ats-crm-consolidation-20261127` | `d7687588f18ab2d76f432d5416b36bfedc9ed744` | Draft |
| #130 | Preserve staged private files when document rollback fails | `codex/preserve-staged-files-on-document-rollback-failure-20261127` | `0e5e95ea3c50df4f1dadcc2c6c791673678b24d5` | `codex/restore-mixed-file-stage-compensation-20261127` | `e4678f7604b29ae2650f65ddb9f98ff0746746ce` | Draft |
| #131 | Add relational Candidate Registry and pipeline-safe tenant reads | `codex/candidate-registry-pipeline-integration-20261127` | `9b3f1bab40f49aad3b8e604f5f44f0a6c8a0b899` | `codex/requirements-registry-read-api-20261127` | `82634100d50f701462e04e3b4a5c65b00675ccb8` | Draft |
| #133 | Verify tenant-scoped private storage and session RLS inventory | `codex/private-file-tenant-prefix-isolation-20261127` | `66567bff750374e6bfe1b41a3bd7c75edf8188a0` | `codex/preserve-staged-files-on-document-rollback-failure-20261127` | `0e5e95ea3c50df4f1dadcc2c6c791673678b24d5` | Draft |
| #135 | Define Cloudflare-only backend migration for RecruitOS | `codex/cloudflare-only-backend-migration-20261127` | `b51e9dfc2ac22ba6213b75dd57b1a65025566a26` | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | Draft |
| #136 | Add Worker-native Gemini AI generation with durable credit reservations | `codex/worker-native-ai-gemini-reservations-20261127` | `656d07ef7e7c267840f679160dde4e740d042a1b` | `codex/ai-credit-ledger-fail-closed-20261127` | `4dab20f1e48ce8e783a76246e1bb6eae2e7665f3` | Draft |
| #137 | Route /api/health to Cloudflare Worker | `codex/cloudflare-api-health-endpoint-20261127` | `984b516f1e0fef8dc13ca75ec1147c6dccb1b2fa` | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | Draft |
| #138 | Reconcile Candidate Registry and Submission/Pipeline on Core ATS chain | `codex/candidate-registry-pipeline-reconciliation-20261127` | `5dab7f4edfc8ab76df3a2ab700d57aa4e854673c` | `codex/requirements-registry-read-api-20261127` | `82634100d50f701462e04e3b4a5c65b00675ccb8` | Draft |
| #139 | Add fail-closed Worker platform admin and Supabase readiness | `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | `codex/private-file-tenant-prefix-isolation-20261127` | `66567bff750374e6bfe1b41a3bd7c75edf8188a0` | Draft |
| #140 | Inventory production data source and Cloudflare route parity | `codex/cloudflare-route-parity-data-inventory-20261127` | `96ae3925b655a86c0202a6b16492080f35c10c74` | `codex/recruitos-consolidation-2026-11-27` | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | Draft |
| #141 | Audit all Node API routes and reconcile production tenant evidence | `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` | `46c80bc5bc8f57094828d7510904557478f1ae2f` | `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | Draft |
| #142 | Fix malformed Worker route parity regression test | `codex/fix-worker-route-parity-test-20261127` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` | `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` | `46c80bc5bc8f57094828d7510904557478f1ae2f` | Draft |
| #143 | Integrate Core ATS/CRM registries into the Worker platform chain | `codex/core-ats-crm-on-worker-platform-20261127` | `60505cc12a3e647306fbd5129b43eb8c7937924c` | `codex/fix-worker-route-parity-test-20261127` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` | Draft |
| #144 | Add safe Render tenant-binding verification and redact agency identifiers | `codex/render-tenant-binding-safe-check-20261127` | `6d90c25801a4bb0c408b2e04c78f5f3f84f2bbc8` | `codex/fix-worker-route-parity-test-20261127` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` | Draft |
| #145 | Add tenant-scoped Interview Registry read API | `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | `codex/core-ats-crm-on-worker-platform-20261127` | `60505cc12a3e647306fbd5129b43eb8c7937924c` | Draft |
| #146 | Add encrypted tenant-scoped Render data export and binding checks | `codex/encrypted-tenant-backup-export-20261127-v2` | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` | `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | Draft |
| #147 | Require source quiescence and tenant-scoped backup verification | `codex/render-backup-source-attestation-20261127` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` | `codex/encrypted-tenant-backup-export-20261127-v2` | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` | Draft |
| #148 | Bound Render backup reads and verify tenant export schema scope | `codex/render-backup-read-budget-and-scope-20261127` | `a8d099d09a4484faeed051502b823ddda62b1a4f` | `codex/render-backup-source-attestation-20261127` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` | Draft |
| #149 | Require quiescent, size-bounded production tenant backups | `codex/backup-export-quiescence-budget-20261127` | `d8c346a355b05d973fae812e50d3456a72837292` | `codex/encrypted-tenant-backup-export-20261127-v2` | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` | Draft |
| #150 | Fail closed on missing local backup data and verify private references | `codex/render-backup-local-source-completeness-20261127` | `b9dacb58d86c153eeb3453c30ce6742f2e0963c3` | `codex/render-backup-source-attestation-20261127` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` | Draft |
| #151 | Add tenant-scoped Placement Registry read API to Worker | `codex/placement-registry-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | Draft |
| #152 | Register Worker-native AI generation and durable billing lifecycle | `codex/worker-ai-entitlements-consent-integration-20261127` | `fe28e94349224ed4bdc95d40f8a75da78ba862ed` | `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | Draft |
| #153 | Guard legacy API fallback and reserve AI generation route on Worker | `codex/worker-native-fallback-guard-and-ai-route-registry-20261127` | `612233c317e47e7d2e92ac3ac618d2413bccdf17` | `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | Draft |
| #154 | Port Gemini generation and durable AI billing to Cloudflare Worker routes | `codex/worker-ai-billing-native-integration-20261127` | `7cd0150e0975ad2e6972f677758679b70ae93570` | `codex/backup-export-quiescence-budget-20261127` | `d8c346a355b05d973fae812e50d3456a72837292` | Draft |
| #155 | Add Worker-native vendor payout and commission ledger | `codex/vendor-payout-worker-integration-20261127` | `63c0b55e348c094d8a562bad430770a8174c33d5` | `codex/placement-registry-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | Draft |
| #156 | Guard AI Worker chain from legacy API fallback | `codex/ai-worker-legacy-fallback-guard-20261127` | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` | `codex/worker-ai-billing-native-integration-20261127` | `7cd0150e0975ad2e6972f677758679b70ae93570` | Draft |
| #157 | Register Worker-native Gemini generation with durable plan-versioned AI credits | `codex/worker-ai-billing-native-integration-20261127-r2` | `6289749d8dbe22c2a8445b8822844ef84a9588ab` | `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | Draft |
| #158 | Add Worker-native paginated invoice and collections reads | `codex/finance-registry-worker-read-api-20261127` | `383362ba42eeb676f552ae54d6d291ef4698f9e2` | `codex/vendor-payout-worker-integration-20261127` | `63c0b55e348c094d8a562bad430770a8174c33d5` | Draft |
| #159 | Authorize Platform Admin cross-tenant reads and add read-only workspace details | `codex/platform-admin-readonly-details-and-authorization-20261127` | `d369a02aa693da7d4c3e17f53789cdac47fa15ca` | `codex/ai-worker-legacy-fallback-guard-20261127` | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` | Draft |
| #160 | Add Worker-native subscription lifecycle and Cashfree sandbox billing routes | `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | `a39e948635b4472674d4119a404e1d133a26231a` | `codex/worker-ai-billing-native-integration-20261127-r2` | `6289749d8dbe22c2a8445b8822844ef84a9588ab` | Draft |
| #161 | Add atomic idempotent Worker platform workspace controls | `codex/platform-admin-atomic-controls-rpc-20261128-r11` | `e91152a2096869189b66c3ce3d035576a8538631` | `codex/platform-admin-readonly-details-and-authorization-20261127` | `d369a02aa693da7d4c3e17f53789cdac47fa15ca` | Draft |
| #162 | Wire invoice and collections UI to gated Worker pagination | `codex/finance-register-ui-server-pagination-20261128` | `8e43d43a263a126e4c80e5abb2db9bbc037a3486` | `codex/finance-registry-worker-read-api-20261127` | `383362ba42eeb676f552ae54d6d291ef4698f9e2` | Draft |
| #163 | Fix malformed duplicated Platform Admin controls migration SQL | `codex/fix-platform-admin-controls-migration-sql-20261128` | `d618b2224613af38dab26063f0f2c050eeb29478` | `codex/platform-admin-atomic-controls-rpc-20261128-r11` | `e91152a2096869189b66c3ce3d035576a8538631` | Draft |
| #164 | Register Worker-native subscription, Cashfree and AI refund routes | `codex/worker-billing-route-registration-20261128-r1` | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` | `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | `a39e948635b4472674d4119a404e1d133a26231a` | Draft |
| #165 | Add tenant-scoped Agreement Registry read API to Worker | `codex/agreement-registry-worker-read-api-20261128` | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` | `codex/finance-register-ui-server-pagination-20261128` | `8e43d43a263a126e4c80e5abb2db9bbc037a3486` | Draft |
| #166 | Fix Cashfree webhook event names and checkout return URL contract | `codex/cashfree-webhook-contract-fix-20261128` | `e409f576d207fa3fe0871bd7ed972d318be6275b` | `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | `a39e948635b4472674d4119a404e1d133a26231a` | Draft |
| #167 | Apply Cashfree webhook and return URL contract fixes to registered Worker routes | `codex/cashfree-contract-fix-on-worker-route-chain-20261128` | `a32d3836b08bbe576f63ed01304f33ed7e85799c` | `codex/worker-billing-route-registration-20261128-r1` | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` | Draft |
| #168 | Wire Agreements register to Worker pagination and audited CSV export | `codex/agreement-ui-export-worker-20261128` | `305bcf1b879ec9119c9bd766458d62f6afcdc718` | `codex/agreement-registry-worker-read-api-20261128` | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` | Draft |
| #169 | Add Worker-native FIFO purchased/admin AI credit allocation and adjustments | `codex/ai-credit-fifo-admin-adjustments-20261128-r1` | `67b7cd137a21cc68c8887a5def9cf3a862c89392` | `codex/cashfree-contract-fix-on-worker-route-chain-20261128` | `a32d3836b08bbe576f63ed01304f33ed7e85799c` | Draft |
| #170 | Prevent unsupported methods from falling through enabled Worker routes | `codex/worker-route-method-fail-closed-20261128-r11` | `932ccf663db70aab91751646b099f7c322ca67a5` | `codex/fix-platform-admin-controls-migration-sql-20261128` | `d618b2224613af38dab26063f0f2c050eeb29478` | Draft |
| #171 | Add tenant-scoped Submission and Pipeline Registry read API | `codex/submission-pipeline-registry-worker-read-20261128` | `2f2df6371a335d18874d27a89a8c6a78854286ec` | `codex/agreement-ui-export-worker-20261128` | `305bcf1b879ec9119c9bd766458d62f6afcdc718` | Draft |
| #173 | Register Worker-native owner AI credit adjustment routes | `codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11` | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` | `codex/ai-credit-fifo-admin-adjustments-20261128-r1` | `67b7cd137a21cc68c8887a5def9cf3a862c89392` | Draft |
| #174 | Wire Candidates module to gated Worker Submission Pipeline pagination | `codex/submission-pipeline-ui-worker-pagination-20261128` | `58d814e18870bea2f425633706973740c0d45b31` | `codex/submission-pipeline-registry-worker-read-20261128` | `2f2df6371a335d18874d27a89a8c6a78854286ec` | Draft |
| #175 | Enforce streamed JSON body limits across Worker platform routes | `codex/worker-streaming-json-body-limits-20261128-r11` | `c685c57a62b7b89743b0b8cf343421372aafa3e5` | `codex/worker-route-method-fail-closed-20261128-r11` | `932ccf663db70aab91751646b099f7c322ca67a5` | Draft |
| #176 | Harden Worker billing bodies, CSRF and Cashfree webhook signatures | `codex/cashfree-webhook-raw-byte-verification-20261128` | `67f0ae6cba3b6a40d1d19c3a8ddc15a36e1ba585` | `codex/cashfree-ai-credit-topups-20261128-r1` | `071df2982f3b40f46e9f274050fc9e8ff7a38ad5` | Draft |
| #177 | Make Worker user, role and audit mutations atomic | `codex/atomic-team-store-audit-20261128-r11` | `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730` | `codex/worker-streaming-json-body-limits-20261128-r11` | `c685c57a62b7b89743b0b8cf343421372aafa3e5` | Draft |
| #178 | Flag shared candidate phone numbers for duplicate review | `codex/candidate-duplicate-phone-review-20261128` | `149b6a8f3da2642a5df5cfda58a03fabb9b6a210` | `codex/submission-pipeline-ui-worker-pagination-20261128` | `58d814e18870bea2f425633706973740c0d45b31` | Draft |
| #179 | Reject coerced booleans in Worker team mutations | `codex/team-api-strict-boolean-validation-20261128-r11` | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` | `codex/atomic-team-store-audit-20261128-r11` | `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730` | Draft |
| #180 | Migrate owner AI credit adjustments to Worker FIFO grant/revoke UI | `codex/ai-credit-adjustment-ui-contract-20261128-r1` | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` | `codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11` | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` | Draft |
| #181 | Add Worker-native DPDP privacy request ledger and guarded API | `codex/privacy-request-worker-api-20261128` | `f8a771f856b2f704c37f9c22dd1aa183478b35e8` | `codex/candidate-duplicate-phone-review-20261128` | `149b6a8f3da2642a5df5cfda58a03fabb9b6a210` | Draft |
| #182 | Register authenticated Worker Gemini model discovery and align AI provider UI | `codex/worker-gemini-model-discovery-20261128-r12` | `5fb27698f816505fe0d03dc8adad8edeeca90627` | `codex/ai-credit-adjustment-ui-contract-20261128-r1` | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` | Draft |
| #183 | Make Worker agency settings and audit persistence atomic | `codex/atomic-settings-store-audit-20261128-r11` | `73fe1351c1369ed3dae72b974d8ceb4770aea44c` | `codex/team-api-strict-boolean-validation-20261128-r11` | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` | Draft |
| #184 | Wire Interviews UI to tenant Worker registry pagination | `codex/interview-registry-ui-worker-pagination-20261128` | `4fbc20029a04f8d20c99da11c9cf77be0a3736ab` | `codex/placement-registry-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | Draft |
| #185 | Add separately gated Worker-native UTF-8 TXT resume extraction | `codex/worker-ai-resume-text-extraction-20261128-r1` | `a2d51392b335a5c448516ba82eae57de7a6af180` | `codex/worker-gemini-model-discovery-20261128-r12` | `5fb27698f816505fe0d03dc8adad8edeeca90627` | Draft |
| #186 | Make generic Worker workspace and audit persistence atomic | `codex/atomic-workspace-store-audit-20261128-r11` | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` | `codex/atomic-settings-store-audit-20261128-r11` | `73fe1351c1369ed3dae72b974d8ceb4770aea44c` | Draft |
| #187 | Add Worker-native public API v1 and webhook delivery foundation | `codex/open-api-webhooks-worker-foundation-20261128` | `6f04c9cd97a315e067e3cee4776b1de575094d85` | `codex/atomic-workspace-store-audit-20261128-r11` | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` | Draft |
| #188 | RecruitOS: consolidate Cloudflare Worker routes and Preview tenant isolation | `codex/worker-cutover-integration-main-20261128-r11` | `505466a09b54d913df7c9ef5a48410684de6827e` | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | Draft |
| #189 | Add owner-only Admin Integrations management UI | `codex/admin-integrations-ui-20261128` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | `codex/integrations-role-catalog-worker-20261128` | `f94517eeee16bace259c322e8c0813f806b1b330` | Draft |
| #190 | Add tenant-scoped import/export jobs and Admin data migration UI | `codex/data-migration-jobs-foundation-20261128-r1` | `7fb45b6e2774b0514aec9da2c792dcb94b12a0ec` | `codex/worker-ai-resume-text-extraction-20261128-r1` | `a2d51392b335a5c448516ba82eae57de7a6af180` | Draft |
| #191 | Reserve Public API routes from legacy proxy | `codex/public-api-no-legacy-proxy-guard-20261128` | `a0453239972f0fa75cf55272ebfa2f358cd066da` | `codex/open-api-webhooks-worker-foundation-20261128` | `6f04c9cd97a315e067e3cee4776b1de575094d85` | Draft |
| #192 | Add Worker-native owner role catalog for integrations UI | `codex/integrations-role-catalog-worker-20261128` | `f94517eeee16bace259c322e8c0813f806b1b330` | `codex/public-api-no-legacy-proxy-guard-20261128` | `a0453239972f0fa75cf55272ebfa2f358cd066da` | Draft |
| #193 | Harden public API query and webhook contract validation | `codex/public-api-validation-contracts-20261128` | `3aa758c0a29bda8e5904696fe9193d13efc866f2` | `codex/admin-integrations-ui-20261128` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | Draft |
| #194 | Add tenant-scoped data migration jobs to Admin Integrations | `codex/integrations-data-migration-foundation-20261128-r1` | `034a1f59bf47aced920a73681ac1bee592a1cac2` | `codex/admin-integrations-ui-20261128` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | Draft |
| #195 | Require platform exact-host allowlist for webhook egress | `codex/webhook-egress-allowlist-20261128` | `784510463a764c9a84f78470fc1a98acd82f9e53` | `codex/public-api-validation-contracts-20261128` | `3aa758c0a29bda8e5904696fe9193d13efc866f2` | Draft |
| #196 | Bound XLSX decompression and worksheet dimensions | `codex/data-migration-xlsx-bounded-decompression-20261128-r1` | `429ba57b12fcb23fee174f809e9dbb3be470e1e3` | `codex/integrations-data-migration-foundation-20261128-r1` | `034a1f59bf47aced920a73681ac1bee592a1cac2` | Draft |
| #197 | Add owner-managed tenant and candidate AI consent lifecycle | `codex/worker-ai-consent-grant-withdraw-20261128-r1` | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` | `codex/worker-ai-resume-text-extraction-20261128-r1` | `a2d51392b335a5c448516ba82eae57de7a6af180` | Draft |
| #198 | Bind data-migration chunk ciphertext to tenant and job context | `codex/data-migration-chunk-context-aad-20261128-r1` | `52bf41d5c210fd0e38527561c38e278786300f9f` | `codex/data-migration-xlsx-bounded-decompression-20261128-r1` | `429ba57b12fcb23fee174f809e9dbb3be470e1e3` | Draft |
| #199 | Harden data migration attachments, duplicates and preview integrity | `codex/data-migration-attachment-preview-authorization-20261128-r1` | `01e0ff23a8eb95096f45226b77617c51673c1eca` | `codex/data-migration-chunk-context-aad-20261128-r1` | `52bf41d5c210fd0e38527561c38e278786300f9f` | Draft |
| #200 | Add tested Node.js receiver reference for RecruitOS webhooks | `codex/webhook-node-receiver-reference-20261128` | `af7cf9f1368072fd197b93c005f5ae91a2a1f035` | `codex/webhook-egress-allowlist-20261128` | `784510463a764c9a84f78470fc1a98acd82f9e53` | Draft |
| #201 | Add transactional PostgreSQL inbox for webhook receivers | `codex/webhook-receiver-transactional-inbox-20261128` | `2c09a797ce227d724496b1d83f97e71b7003281c` | `codex/webhook-node-receiver-reference-20261128` | `af7cf9f1368072fd197b93c005f5ae91a2a1f035` | Draft |
| #202 | Route Public API v1 ATS reads through normalized tenant registries | `codex/public-api-normalized-ats-reads-20261128` | `92dff5cb84a5ca44958d3c92239c972a5d0d5289` | `codex/webhook-receiver-transactional-inbox-20261128` | `2c09a797ce227d724496b1d83f97e71b7003281c` | Draft |
| #203 | Route Public API v1 placements, agreements and finance through tenant registries | `codex/public-api-normalized-finance-agreement-reads-20261128` | `4cb47aee4adec521ae3db35aecda437b48948deb` | `codex/public-api-normalized-ats-reads-20261128` | `92dff5cb84a5ca44958d3c92239c972a5d0d5289` | Draft |
| #204 | Retain staged document files after ambiguous import commit reads | `codex/data-migration-ambiguous-commit-recovery-20261128-r2` | `8f54d40522c63dd8499e62f79c35c4a73b502363` | `codex/data-migration-attachment-preview-authorization-20261128-r1` | `01e0ff23a8eb95096f45226b77617c51673c1eca` | Draft |
| #205 | Route Public API v1 clients through the normalized CRM registry | `codex/public-api-client-registry-read-20261128` | `1060ab515f247cc6512bbf3ea97116c713dee0fd` | `codex/public-api-normalized-finance-agreement-reads-20261128` | `4cb47aee4adec521ae3db35aecda437b48948deb` | Draft |
| #206 | Serialize data migration import commit reconciliation | `codex/data-migration-serialized-reconcile-20261128-r3` | `a2dac3358301df4fd4d240a951ba7fa386a5d8d4` | `codex/data-migration-ambiguous-commit-recovery-20261128-r2` | `8f54d40522c63dd8499e62f79c35c4a73b502363` | Draft |
| #207 | Route Public API v1 submissions through the normalized pipeline registry | `codex/public-api-submission-registry-read-20261128` | `d1e020e53c1baafb2ca3abb9ed944034962b0c93` | `codex/public-api-client-registry-read-20261128` | `1060ab515f247cc6512bbf3ea97116c713dee0fd` | Draft |
| #208 | Bind resumable data migration imports to immutable source manifests | `codex/data-migration-source-manifest-idempotency-20261128-r4` | `3da056aecdc3e2729139970743168b94d48e4960` | `codex/data-migration-serialized-reconcile-20261128-r3` | `a2dac3358301df4fd4d240a951ba7fa386a5d8d4` | Draft |
| #209 | Reuse AI consent idempotency keys after ambiguous UI responses | `codex/ai-consent-ui-idempotency-20261128-r1` | `e48a342ccee5c31dfabe1921f93a0799569ae955` | `codex/worker-ai-consent-grant-withdraw-20261128-r1` | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` | Draft |
| #210 | Route Public API v1 Recruiters and Vendors through bounded tenant reads | `codex/public-api-partner-workspace-read-20261128` | `50ecc5d4450acbc6cbe1f5798a22dae47ca68fb0` | `codex/public-api-submission-registry-read-20261128` | `d1e020e53c1baafb2ca3abb9ed944034962b0c93` | Draft |
| #211 | Enforce immutable import source manifests and per-chunk digests in PostgreSQL | `codex/data-migration-database-manifest-guard-20261128-r5` | `e4e2062d2ab8c2d5c6d4596bf99d7cb11caadfad` | `codex/data-migration-source-manifest-idempotency-20261128-r4` | `3da056aecdc3e2729139970743168b94d48e4960` | Draft |
| #212 | Route recruiter/vendor detail GET through bounded tenant RPC | `codex/public-api-partner-detail-read-20261128` | `76d3b3c36237aa8826ab1645a5477afd773c0917` | `codex/public-api-partner-workspace-read-20261128` | `50ecc5d4450acbc6cbe1f5798a22dae47ca68fb0` | Draft |
| #213 | Route client detail GET through bounded tenant registry RPC | `codex/public-api-client-detail-read-20261128` | `db418fddad714bd03fc531ff072c422b2bed6ae8` | `codex/public-api-partner-detail-read-20261128` | `76d3b3c36237aa8826ab1645a5477afd773c0917` | Draft |
| #214 | Reject malformed and lossy CSV data migration rows | `codex/data-migration-csv-parser-strict-20261128-r6` | `2e50a0204a5e59de0a00422e812716fb8a20d674` | `codex/data-migration-database-manifest-guard-20261128-r5` | `e4e2062d2ab8c2d5c6d4596bf99d7cb11caadfad` | Draft |
| #215 | Route Public API v1 requirement detail through the bounded tenant registry RPC | `codex/public-api-requirement-detail-read-20261128` | `d226437cc95a0c5d5aa01e0896e74ddf58c70ae0` | `codex/public-api-client-detail-read-20261128` | `db418fddad714bd03fc531ff072c422b2bed6ae8` | Draft |
| #216 | Enforce CSV and XLSX tabular bounds symmetrically | `codex/data-migration-tabular-bounds-20261128-r7` | `f9196c48b40d98b764039e004e57b75167b061a1` | `codex/data-migration-csv-parser-strict-20261128-r6` | `2e50a0204a5e59de0a00422e812716fb8a20d674` | Draft |
| #217 | Route Public API v1 candidate detail through the bounded tenant registry RPC | `codex/public-api-candidate-detail-read-20261128` | `23a1d5e32d65f7285a3631f3a7dbb7d2aa5e70f7` | `codex/public-api-requirement-detail-read-20261128` | `d226437cc95a0c5d5aa01e0896e74ddf58c70ae0` | Draft |
| #218 | Reject malformed XLSX row and cell references | `codex/data-migration-xlsx-row-integrity-20261128-r8` | `d745b6eb1ebddfbd6f7d9984dcf60cc9e45ad38f` | `codex/data-migration-tabular-bounds-20261128-r7` | `f9196c48b40d98b764039e004e57b75167b061a1` | Draft |
| #219 | Add normalized Public API interview detail and transactional webhook events | `codex/public-api-interview-detail-read-20261129` | `b1ee774595959eef80bb5774d20e47f2a10365fa` | `codex/public-api-candidate-detail-read-20261128` | `23a1d5e32d65f7285a3631f3a7dbb7d2aa5e70f7` | Draft |
| #220 | Reject ambiguous XML markup in XLSX data migration imports | `codex/data-migration-xlsx-xml-boundaries-20261129-r9` | `dea0ba8c8fb8dabc21c0a14a34bbfdd03ba6b5a5` | `codex/data-migration-xlsx-row-integrity-20261128-r8` | `d745b6eb1ebddfbd6f7d9984dcf60cc9e45ad38f` | Draft |
| #221 | Make candidate submissions a first-class portable data entity | `codex/data-migration-submission-portability-20261129-r10` | `00874e69dd8039d833e5eda6eb1dd8c4a1c3d27f` | `codex/data-migration-xlsx-xml-boundaries-20261129-r9` | `dea0ba8c8fb8dabc21c0a14a34bbfdd03ba6b5a5` | Draft |
| #222 | Add normalized Submission detail and transactional pipeline webhooks | `codex/public-api-submission-detail-outbox-20261129` | `6cb9c9562571fd665116625e81dc674b8a5ff537` | `codex/public-api-interview-detail-read-20261129` | `b1ee774595959eef80bb5774d20e47f2a10365fa` | Draft |
| #223 | Preserve original CSV and XLSX source rows in migration errors | `codex/data-migration-source-row-errors-20261129-r11` | `83eef2692156e4dfd3578def305edf452eb7c75a` | `codex/data-migration-submission-portability-20261129-r10` | `00874e69dd8039d833e5eda6eb1dd8c4a1c3d27f` | Draft |
| #224 | Add normalized placement detail API and transactional lifecycle webhooks | `codex/public-api-placement-detail-outbox-20261129` | `4722481d50b9104887882abc2e9242c8d77a32bc` | `codex/public-api-submission-detail-outbox-20261129` | `6cb9c9562571fd665116625e81dc674b8a5ff537` | Draft |
| #225 | Preserve recruiter ownership relationships in portable data migration | `codex/data-migration-preserve-business-owner-links-20261129-r12` | `37115e3db9246a3cbdbd93d1bdc7e772e31d96d7` | `codex/data-migration-source-row-errors-20261129-r11` | `83eef2692156e4dfd3578def305edf452eb7c75a` | Draft |
| #227 | Add normalized agreement detail and transactional lifecycle webhooks | `codex/public-api-agreement-detail-outbox-20261129` | `7a0514e82c5309ad07da06bb2eb0356fd48da198` | `codex/public-api-placement-detail-outbox-20261129` | `4722481d50b9104887882abc2e9242c8d77a32bc` | Draft |
| #229 | Integrate tenant-scoped Data Migration into the main-based Worker | `codex/worker-main-data-migration-integration-20261129-r2` | `780f4c736538d365c8d8df975f0b515ad22f4c8c` | `codex/worker-cutover-integration-main-20261128-r11` | `820a86f6a5b676b53ca992f8df49caf3b4461ebf` | Draft |
| #230 | Make Node AI credit reservations durable and Cashfree sandbox-only | `codex/node-cloud-ai-credit-reservations-20261129-r1` | `2ffb1e436306d5329072d5e955994a34e28465ae` | `codex/worker-ai-consent-grant-withdraw-20261128-r1` | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` | Draft |
| #231 | Block production Cashfree access from the Node API fallback | `codex/cashfree-node-sandbox-only-20261129-r1` | `86ffe6d843a3d0bc2727bdb38e0ef5bc72dc1e5c` | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | Draft |
| #232 | Add bounded Public API invoice and collection detail reads | `codex/public-api-finance-detail-20261129` | `27049375822124b7c9d84970653e3c91207649f8` | `codex/public-api-agreement-detail-outbox-20261129` | `7a0514e82c5309ad07da06bb2eb0356fd48da198` | Draft |
| #233 | Allow custom field mapping for client recruiter ownership | `codex/data-migration-client-owner-mapping-20261129-r13` | `6a137a3eeefcbd89bd9baf8f3b58aa9ad68e9502` | `codex/worker-main-data-migration-integration-20261129-r2` | `780f4c736538d365c8d8df975f0b515ad22f4c8c` | Draft |
| #234 | Add transactional payment receipt and void webhooks | `codex/payment-ledger-webhook-outbox-20261129` | `45cc2672a1474297b9abee794d78e32bd7e3c9bc` | `codex/public-api-finance-detail-20261129` | `27049375822124b7c9d84970653e3c91207649f8` | Draft |
| #235 | Restrict private attachment payloads to the root document field | `codex/data-migration-root-attachment-authorization-20261129-r14` | `5ffe5547c49b5a0a6fc532219d62fad0df9fd2e3` | `codex/data-migration-client-owner-mapping-20261129-r13` | `6a137a3eeefcbd89bd9baf8f3b58aa9ad68e9502` | Draft |
| #236 | Normalize invoice, adjustment, and collection follow-up persistence | `codex/normalized-invoice-followup-ledger-20261129` | `326bb2d1c1f3cee30d57dcc094155e09b78d2004` | `codex/payment-ledger-webhook-outbox-20261129` | `45cc2672a1474297b9abee794d78e32bd7e3c9bc` | Draft |
| #237 | Verify isolated Preview tenant routing for Data Migration | `codex/data-migration-preview-tenant-e2e-20261129-r1` | `af1e947bb6ef4eb0be33833b43a71d7935c5d02e` | `codex/data-migration-root-attachment-authorization-20261129-r14` | `5ffe5547c49b5a0a6fc532219d62fad0df9fd2e3` | Draft |
| #238 | Add transactional invoice and adjustment webhooks | `codex/invoice-adjustment-webhook-outbox-20261129` | `87893da0a4f873872d798d6d8b1ab915c39e9b2a` | `codex/normalized-invoice-followup-ledger-20261129` | `326bb2d1c1f3cee30d57dcc094155e09b78d2004` | Draft |
| #239 | Reject service keys and conflicting submission IDs in data exports | `codex/data-migration-export-integrity-20261129-r12` | `cc2b8b6f833ca0a400d8f28cf129a6edb8208bf8` | `codex/data-migration-preview-tenant-e2e-20261129-r1` | `af1e947bb6ef4eb0be33833b43a71d7935c5d02e` | Draft |
| #240 | Integrate tenant-scoped Data Migration into current Cloudflare Worker foundation | `codex/worker-data-migration-current-foundation-20261129-r1` | `1fb5f39cd4898000da1be296863e4e00fc9b18d0` | `codex/worker-cutover-integration-main-20261128-r11` | `a1e963dfd2319c24259a57dbf0eee6f161cfb2de` | Draft |
| #241 | Add precise recruiter and vendor lifecycle webhooks | `codex/normalized-partner-registry-webhooks-20261129` | `0c2c001e266622a1fe7a2154212384fdcc09a529` | `codex/invoice-adjustment-webhook-outbox-20261129` | `87893da0a4f873872d798d6d8b1ab915c39e9b2a` | Draft |
| #242 | Normalize recruiter/vendor ownership and tenant assignments | `codex/normalized-partner-ownership-20261129` | `1faf0586054842e08b5a77408fae71ff60f8c196` | `codex/normalized-partner-registry-webhooks-20261129` | `f52c61317bf3cb9968b784eed8a05eb5e9093b18` | Draft |
| #243 | Reconcile Data Migration Worker integration with current Platform Foundation | `codex/data-migration-reconcile-current-worker-20261129-r1` | `f7d7c5c4f5aab787c038c773d022bc47822ff8a4` | `codex/worker-cutover-integration-main-20261128-r11` | `fdae107c7072a922112b3ebf0209ddececc06c26` | Draft |
| #244 | Require explicit Cashfree sandbox mode on the current Worker foundation | `codex/cashfree-sandbox-guard-current-worker-20261129-r1` | `68c66497f91074dae636a969c8917f295eb88571` | `codex/worker-cutover-integration-main-20261128-r11` | `fdae107c7072a922112b3ebf0209ddececc06c26` | Draft |
| #246 | Combine tenant-scoped Data Migration with canonical Public API Worker routes | `codex/data-migration-public-api-integration-20261129-r1` | `3d6c2f5fe509802ebc93841fb249d7e0ba339d19` | `codex/public-api-current-worker-integration-20261129-r1` | `a53e2d11101265868e45b8adf9facaa5c6f7ed25` | Draft |
| #247 | Reject conflicting duplicate Candidate Submission imports | `codex/data-migration-import-submission-conflicts-20261129-r1` | `09f710ad5cc12f2b0c528ed950506f06d9961b08` | `codex/data-migration-public-api-integration-20261129-r1` | `3d6c2f5fe509802ebc93841fb249d7e0ba339d19` | Draft |
| #248 | Use durable tenant-scoped reservations for Node AI generation | `codex/node-ai-credit-reservations-current-migration-stack-20261129-r1` | `8d009029a8c9b09a196e1cb9ded88a69cee3e9e3` | `codex/data-migration-import-submission-conflicts-20261129-r1` | `09f710ad5cc12f2b0c528ed950506f06d9961b08` | Draft |
| #249 | Recheck active owner membership on Public API integration reads | `codex/public-api-active-owner-membership-guard-20261129-r1` | `c43184799fe72d68c608f150d3cbf4f0e7ea4c69` | `codex/data-migration-import-submission-conflicts-20261129-r1` | `09f710ad5cc12f2b0c528ed950506f06d9961b08` | Draft |
| #250 | Add tenant-scoped AI entitlements, subscriptions and FIFO billing RPCs | `codex/ai-entitlements-and-fifo-credit-migrations-20261129-r1` | `25725d1761ca10d49880e2785ebd85dd5a7cd933` | `codex/node-ai-credit-reservations-current-migration-stack-20261129-r1` | `8d009029a8c9b09a196e1cb9ded88a69cee3e9e3` | Draft |
| #251 | Require active workspace owner membership for Data Migration jobs | `codex/data-migration-active-owner-membership-guard-20261129-r1` | `f16b97ef00e7bf86a439a9fe250135f53283a107` | `codex/data-migration-public-api-integration-20261129-r1` | `3d6c2f5fe509802ebc93841fb249d7e0ba339d19` | Draft |
| #252 | Require active owner role for subscription, billing and AI consent mutations | `codex/ai-billing-owner-role-lock-20261129-r1` | `3d9adf876a0e938cb9caf6564570cf7d5b3e958d` | `codex/ai-entitlements-and-fifo-credit-migrations-20261129-r1` | `25725d1761ca10d49880e2785ebd85dd5a7cd933` | Draft |

## Exact parent-child PR dependency edges (142)

An edge exists only when the child base SHA exactly equals the parent head SHA.

| Parent | Child | Shared SHA |
|---|---|---|
| #3 | #24 | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` |
| #3 | #26 | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` |
| #3 | #28 | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` |
| #3 | #34 | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` |
| #3 | #105 | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` |
| #20 | #21 | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` |
| #21 | #22 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #21 | #25 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #21 | #31 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #21 | #38 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #21 | #44 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #21 | #47 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #22 | #23 | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` |
| #24 | #27 | `61e8fee80cf0a13446fd4ddd922d73f6b4817b36` |
| #27 | #29 | `9d7f010ad1388dfbf3d68affd31a563adefb47ca` |
| #36 | #40 | `f10d9f7d79fc43c5a4ad241de2181b27522fecfd` |
| #38 | #41 | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` |
| #46 | #51 | `6bc062e9b01023c59759245d23af1ca4039607af` |
| #49 | #60 | `d7c3988505baca0cbf94d5b04286e843958f154c` |
| #53 | #55 | `379756fa9ce69a78eaa95fa689fad90438ff3650` |
| #55 | #58 | `e6931ccfeca90dab5c06ae8c33c47dc7292e908c` |
| #60 | #63 | `b69eb20b514158918c5ca1d73b308a622aa2b938` |
| #63 | #72 | `048feddc32e77632254570f74295b294339e8644` |
| #68 | #71 | `ec8a7d44f9627ac505a37d9c7f9beeee8f64c5ef` |
| #71 | #74 | `5b86dffd55a27d283287a367d67204c9b4ebeace` |
| #72 | #78 | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` |
| #72 | #89 | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` |
| #75 | #77 | `c601e5bc330ff8ed05cb86233612d2f6a9b7e86c` |
| #77 | #112 | `bb99eb74cd98d7533777ea78c7c53823a7aadda6` |
| #78 | #81 | `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` |
| #89 | #94 | `51183264ae6d714782bd4373a0af1642b9a2f41b` |
| #94 | #97 | `832928d7fde50580504b33bb579e268519a53990` |
| #105 | #108 | `a2046f7af7a29dc949855c0726dbca8ad7715b31` |
| #107 | #110 | `9034e352dfdec65505d6edc34c52c4103181d233` |
| #108 | #111 | `726bfad3e51273ae892ebf532ef68494804befb2` |
| #110 | #113 | `32d1386e2c2151c2febed75108df875d682e8ebf` |
| #116 | #122 | `decc98463866076761477aee5748367567a60d64` |
| #119 | #121 | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` |
| #125 | #128 | `d7687588f18ab2d76f432d5416b36bfedc9ed744` |
| #128 | #131 | `82634100d50f701462e04e3b4a5c65b00675ccb8` |
| #128 | #138 | `82634100d50f701462e04e3b4a5c65b00675ccb8` |
| #130 | #133 | `0e5e95ea3c50df4f1dadcc2c6c791673678b24d5` |
| #133 | #139 | `66567bff750374e6bfe1b41a3bd7c75edf8188a0` |
| #139 | #141 | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` |
| #139 | #152 | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` |
| #139 | #157 | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` |
| #141 | #142 | `46c80bc5bc8f57094828d7510904557478f1ae2f` |
| #142 | #143 | `25c56e95bd08dafadbf66048a9524aaa9dd65019` |
| #142 | #144 | `25c56e95bd08dafadbf66048a9524aaa9dd65019` |
| #143 | #145 | `60505cc12a3e647306fbd5129b43eb8c7937924c` |
| #145 | #146 | `ce3b671a5d766088a08924b1702dcd78464fb2fb` |
| #145 | #151 | `ce3b671a5d766088a08924b1702dcd78464fb2fb` |
| #145 | #153 | `ce3b671a5d766088a08924b1702dcd78464fb2fb` |
| #146 | #147 | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` |
| #146 | #149 | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` |
| #147 | #148 | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` |
| #147 | #150 | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` |
| #149 | #154 | `d8c346a355b05d973fae812e50d3456a72837292` |
| #151 | #155 | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` |
| #151 | #184 | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` |
| #154 | #156 | `7cd0150e0975ad2e6972f677758679b70ae93570` |
| #155 | #158 | `63c0b55e348c094d8a562bad430770a8174c33d5` |
| #156 | #159 | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` |
| #157 | #160 | `6289749d8dbe22c2a8445b8822844ef84a9588ab` |
| #158 | #162 | `383362ba42eeb676f552ae54d6d291ef4698f9e2` |
| #159 | #161 | `d369a02aa693da7d4c3e17f53789cdac47fa15ca` |
| #160 | #164 | `a39e948635b4472674d4119a404e1d133a26231a` |
| #160 | #166 | `a39e948635b4472674d4119a404e1d133a26231a` |
| #161 | #163 | `e91152a2096869189b66c3ce3d035576a8538631` |
| #162 | #165 | `8e43d43a263a126e4c80e5abb2db9bbc037a3486` |
| #163 | #170 | `d618b2224613af38dab26063f0f2c050eeb29478` |
| #164 | #167 | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` |
| #165 | #168 | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` |
| #167 | #169 | `a32d3836b08bbe576f63ed01304f33ed7e85799c` |
| #168 | #171 | `305bcf1b879ec9119c9bd766458d62f6afcdc718` |
| #169 | #173 | `67b7cd137a21cc68c8887a5def9cf3a862c89392` |
| #170 | #175 | `932ccf663db70aab91751646b099f7c322ca67a5` |
| #171 | #174 | `2f2df6371a335d18874d27a89a8c6a78854286ec` |
| #173 | #180 | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` |
| #174 | #178 | `58d814e18870bea2f425633706973740c0d45b31` |
| #175 | #177 | `c685c57a62b7b89743b0b8cf343421372aafa3e5` |
| #177 | #179 | `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730` |
| #178 | #181 | `149b6a8f3da2642a5df5cfda58a03fabb9b6a210` |
| #179 | #183 | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` |
| #180 | #182 | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` |
| #182 | #185 | `5fb27698f816505fe0d03dc8adad8edeeca90627` |
| #183 | #186 | `73fe1351c1369ed3dae72b974d8ceb4770aea44c` |
| #185 | #190 | `a2d51392b335a5c448516ba82eae57de7a6af180` |
| #185 | #197 | `a2d51392b335a5c448516ba82eae57de7a6af180` |
| #186 | #187 | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` |
| #187 | #191 | `6f04c9cd97a315e067e3cee4776b1de575094d85` |
| #189 | #193 | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` |
| #189 | #194 | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` |
| #191 | #192 | `a0453239972f0fa75cf55272ebfa2f358cd066da` |
| #192 | #189 | `f94517eeee16bace259c322e8c0813f806b1b330` |
| #193 | #195 | `3aa758c0a29bda8e5904696fe9193d13efc866f2` |
| #194 | #196 | `034a1f59bf47aced920a73681ac1bee592a1cac2` |
| #195 | #200 | `784510463a764c9a84f78470fc1a98acd82f9e53` |
| #196 | #198 | `429ba57b12fcb23fee174f809e9dbb3be470e1e3` |
| #197 | #209 | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` |
| #197 | #230 | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` |
| #198 | #199 | `52bf41d5c210fd0e38527561c38e278786300f9f` |
| #199 | #204 | `01e0ff23a8eb95096f45226b77617c51673c1eca` |
| #200 | #201 | `af7cf9f1368072fd197b93c005f5ae91a2a1f035` |
| #201 | #202 | `2c09a797ce227d724496b1d83f97e71b7003281c` |
| #202 | #203 | `92dff5cb84a5ca44958d3c92239c972a5d0d5289` |
| #203 | #205 | `4cb47aee4adec521ae3db35aecda437b48948deb` |
| #204 | #206 | `8f54d40522c63dd8499e62f79c35c4a73b502363` |
| #205 | #207 | `1060ab515f247cc6512bbf3ea97116c713dee0fd` |
| #206 | #208 | `a2dac3358301df4fd4d240a951ba7fa386a5d8d4` |
| #207 | #210 | `d1e020e53c1baafb2ca3abb9ed944034962b0c93` |
| #208 | #211 | `3da056aecdc3e2729139970743168b94d48e4960` |
| #210 | #212 | `50ecc5d4450acbc6cbe1f5798a22dae47ca68fb0` |
| #211 | #214 | `e4e2062d2ab8c2d5c6d4596bf99d7cb11caadfad` |
| #212 | #213 | `76d3b3c36237aa8826ab1645a5477afd773c0917` |
| #213 | #215 | `db418fddad714bd03fc531ff072c422b2bed6ae8` |
| #214 | #216 | `2e50a0204a5e59de0a00422e812716fb8a20d674` |
| #215 | #217 | `d226437cc95a0c5d5aa01e0896e74ddf58c70ae0` |
| #216 | #218 | `f9196c48b40d98b764039e004e57b75167b061a1` |
| #217 | #219 | `23a1d5e32d65f7285a3631f3a7dbb7d2aa5e70f7` |
| #218 | #220 | `d745b6eb1ebddfbd6f7d9984dcf60cc9e45ad38f` |
| #219 | #222 | `b1ee774595959eef80bb5774d20e47f2a10365fa` |
| #220 | #221 | `dea0ba8c8fb8dabc21c0a14a34bbfdd03ba6b5a5` |
| #221 | #223 | `00874e69dd8039d833e5eda6eb1dd8c4a1c3d27f` |
| #222 | #224 | `6cb9c9562571fd665116625e81dc674b8a5ff537` |
| #223 | #225 | `83eef2692156e4dfd3578def305edf452eb7c75a` |
| #224 | #227 | `4722481d50b9104887882abc2e9242c8d77a32bc` |
| #227 | #232 | `7a0514e82c5309ad07da06bb2eb0356fd48da198` |
| #229 | #233 | `780f4c736538d365c8d8df975f0b515ad22f4c8c` |
| #232 | #234 | `27049375822124b7c9d84970653e3c91207649f8` |
| #233 | #235 | `6a137a3eeefcbd89bd9baf8f3b58aa9ad68e9502` |
| #234 | #236 | `45cc2672a1474297b9abee794d78e32bd7e3c9bc` |
| #235 | #237 | `5ffe5547c49b5a0a6fc532219d62fad0df9fd2e3` |
| #236 | #238 | `326bb2d1c1f3cee30d57dcc094155e09b78d2004` |
| #237 | #239 | `af1e947bb6ef4eb0be33833b43a71d7935c5d02e` |
| #238 | #241 | `87893da0a4f873872d798d6d8b1ab915c39e9b2a` |
| #246 | #247 | `3d6c2f5fe509802ebc93841fb249d7e0ba339d19` |
| #246 | #251 | `3d6c2f5fe509802ebc93841fb249d7e0ba339d19` |
| #247 | #248 | `09f710ad5cc12f2b0c528ed950506f06d9961b08` |
| #247 | #249 | `09f710ad5cc12f2b0c528ed950506f06d9961b08` |
| #248 | #250 | `8d009029a8c9b09a196e1cb9ded88a69cee3e9e3` |
| #250 | #252 | `25725d1761ca10d49880e2785ebd85dd5a7cd933` |

## Selected integration stack and decisions

| Source PR | Exact base → head | Decision |
|---|---|---|
| #245 Public API v1/webhooks | `a6aed7fc6416a070a0391442627ad2082355b7e1` → `a53e2d11101265868e45b8adf9facaa5c6f7ed25` | Fast-forwarded as the first dependency layer |
| #246 Data Migration + canonical Public API dispatcher | `a53e2d11101265868e45b8adf9facaa5c6f7ed25` → `3d6c2f5fe509802ebc93841fb249d7e0ba339d19` | Fast-forwarded after #245 |
| #247 conflicting duplicate submissions | `3d6c2f5fe509802ebc93841fb249d7e0ba339d19` → `09f710ad5cc12f2b0c528ed950506f06d9961b08` | Fast-forwarded after #246 |
| #249 Public API active-owner membership guard | `09f710ad5cc12f2b0c528ed950506f06d9961b08` → `c43184799fe72d68c608f150d3cbf4f0e7ea4c69` | Fast-forwarded after #247 |
| #251 Data Migration active-owner membership guard | `3d6c2f5fe509802ebc93841fb249d7e0ba339d19` → `f16b97ef00e7bf86a439a9fe250135f53283a107` | Selectively ported after #249; sibling branch was not merged wholesale |

The #251 port is commit `505466a09b54d913df7c9ef5a48410684de6827e`. It adds the tenant-pinned `recruitos_assert_integration_owner` check before every Data Migration operation, preserves #247's compatible/conflicting duplicate-submission tests, adds repository assertion tests and documents the authorization invariant.

PR #231's `server/cashfreeGateway.js` and test blobs are byte-identical to the current #188 files (blob SHAs `96aefa72da62cc02a233016ad8c58a9d6e997041` and `03c0453e2b6274c178bd8fd745a2d4da0c7a15cb` respectively), so it was not duplicated.

AI/billing follow-ups #248, #250 and #252 remain separate; they were not folded into this Worker route consolidation.

## Validation limits

- #246 reports 27/27 focused route-config tests and 6/6 template tests plus dispatch/binding and CSV/XLSX smoke checks; these are branch-reported focused checks, not the full repository suite.
- #247's two regression tests, #249's Node tests and #251's Node tests are authored but not executed with the repository test runner.
- Full `npm test`, Vite build, oxlint and disposable PostgreSQL replay/rollback remain pending.
- No GitHub Actions workflow was manually dispatched or rerun.
- No production DB write/migration or Preview-to-production data copy occurred.


## Post-snapshot status update — 2026-11-29 05:39:20 UTC

GitHub now records PR #245 as merged by `recruitosapp-collab` at `2026-11-29T05:39:20Z`, with merge commit/head `a53e2d11101265868e45b8adf9facaa5c6f7ed25`. This commit was already an ancestor of the integration branch after the Run 24 fast-forward to #249; this automation run did not call a PR merge operation. The #245 source PR is therefore no longer open. PRs #246, #247, #249 and #251 remain open and Draft. No other source PR was closed by this run.
