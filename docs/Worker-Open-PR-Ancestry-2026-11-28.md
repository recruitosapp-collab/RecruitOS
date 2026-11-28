# RecruitOS Worker branches and open-PR ancestry — 2026-11-28

## Snapshot and method

- Repository: `recruitosapp-collab/RecruitOS` only.
- Default branch: `main`.
- Exact main SHA: `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Open PR inventory: GitHub REST open-pull-request pages 1 and 2 returned 192 open PRs in total (page 3 empty).
- Worker/cutover filter: 190 of the 192 open PRs matched the broad title/head-branch/body filter covering worker, cloudflare, cutover, render, integration, billing, cashfree, privacy, webhook, data migration, tenant, document, import and export.
- Exact parent relation is assigned only when a PR base SHA equals another listed open PR head SHA. Fresh matching found 169 exact parent edges and 23 dependency roots across the 190 relevant PRs. A base SHA not matching another open PR head is not assumed to be main.
- Branch search for `worker` returned 61 branches. Each branch was compared against the exact main SHA with GitHub compare.

## Branch ancestry

- 50 branches have merge base exactly `b714c7a6840ca05a1760b106e3437d2c2667beba` and zero commits behind main. Their trees are still not independently mergeable merely because they share main ancestry; many are long stacked histories.
- 11 branches are diverged and must not be fast-forwarded/cherry-picked wholesale.

### Main-ancestor branches

- `codex/agreement-registry-worker-read-api-20261128`
- `codex/agreement-ui-export-worker-20261128`
- `codex/ai-worker-legacy-fallback-guard-20261127`
- `codex/candidate-consent-ledger-worker-parity-20261128`
- `codex/cashfree-contract-fix-on-worker-route-chain-20261128`
- `codex/core-ats-crm-on-worker-platform-20261127`
- `codex/data-portability-worker-import-export-20261128-r1`
- `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127`
- `codex/finance-registry-worker-read-api-20261127`
- `codex/fix-worker-route-parity-test-20261127`
- `codex/integrations-role-catalog-worker-20261128`
- `codex/interview-registry-ui-worker-pagination-20261128`
- `codex/open-api-webhooks-worker-foundation-20261128`
- `codex/partner-registry-worker-read-api-20261127`
- `codex/privacy-request-worker-api-20261128`
- `codex/public-api-webhooks-worker-20261128`
- `codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11`
- `codex/submission-pipeline-registry-worker-read-20261128`
- `codex/submission-pipeline-ui-worker-pagination-20261128`
- `codex/tenant-scoped-worker-login-throttle`
- `codex/vendor-payout-worker-integration-20261127`
- `codex/verify-worker-session-response-identity`
- `codex/wire-ai-credit-reservation-worker-flow`
- `codex/worker-ai-billing-native-integration-20261127-r2`
- `codex/worker-ai-billing-native-integration-20261127`
- `codex/worker-ai-billing-rpc-routes-20261127`
- `codex/worker-ai-consent-grant-withdraw-20261128-r1`
- `codex/worker-ai-credit-ledger-adjustment`
- `codex/worker-ai-entitlements-consent-integration-20261127`
- `codex/worker-ai-resume-text-extraction-20261128-r1`
- `codex/worker-backup-ledger-integrity`
- `codex/worker-backup-restore`
- `codex/worker-billing-lifecycle-cashfree-sandbox-20261127`
- `codex/worker-billing-lifecycle-integrated-20261128`
- `codex/worker-billing-read-api`
- `codex/worker-billing-route-registration-20261128-r1`
- `codex/worker-concurrent-tenant-context-regression`
- `codex/worker-cross-tenant-store-session-tests`
- `codex/worker-cutover-integration-main-20261128-r11`
- `codex/worker-gemini-model-discovery-20261128-r12`
- `codex/worker-native-ai-gemini-reservations-20261127`
- `codex/worker-native-fallback-guard-and-ai-route-registry-20261127`
- `codex/worker-no-fallback-rollback-contract`
- `codex/worker-platform-admin-readonly-readiness-20261127`
- `codex/worker-preview-config-validation`
- `codex/worker-preview-tenant-isolation-guard`
- `codex/worker-request-scoped-tenant-selector`
- `codex/worker-route-config-fail-closed`
- `codex/worker-route-method-fail-closed-20261128-r11`
- `codex/worker-streaming-json-body-limits-20261128-r11`

### Diverged branches

| Branch | Ahead | Behind | Exact merge base |
|---|---:|---:|---|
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

The branch `codex/worker-billing-lifecycle-integrated-20261128` is now resolvable and compares as 413 ahead / 0 behind with main as merge base; an earlier 404 was transient/stale, not evidence of branch deletion.

## Exact open Worker/cutover PR base/head ledger

| PR | Title | Exact parent | Base branch | Base SHA | Head branch | Head SHA |
|---:|---|---:|---|---|---|---|
| #20 | Add gated Worker billing and subscription read APIs | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/worker-billing-read-api` | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` |
| #21 | Add gated Worker-native workspace backup and restore | #20 | `codex/worker-billing-read-api` | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` |
| #22 | Add Cloudflare-native agency onboarding and team invitations | #21 | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/agency-onboarding-invitations` | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` |
| #23 | Validate Cloudflare Preview runtime configuration | #22 | `codex/agency-onboarding-invitations` | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` | `codex/worker-preview-config-validation` | `462036b9a2439ab28611a280bd43176c86b93365` |
| #25 | Harden AI credits and workspace plan entitlement limits | #21 | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/fix-ai-credit-month-validation` | `1d9f29e41086f20bd6af0aa74b6144b731a071b5` |
| #31 | Add Worker-native owner AI credit ledger adjustments | #21 | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/worker-ai-credit-ledger-adjustment` | `185b35f2b67d61acefaa848b20fa5f6ba6d41454` |
| #32 | Add agreement-backed retained and staffing invoice workflows | outside-window | `codex/core-interview-lifecycle-validation` | `59324b0716ef40333b34385c1eaf8861f406cef6` | `codex/core-agreement-invoice-billing-models` | `3ec99bd91c783273846799c08884148fd59186ff` |
| #33 | Add idempotent AI credit reservation and refund ledger helpers | #25 | `codex/fix-ai-credit-month-validation` | `1d9f29e41086f20bd6af0aa74b6144b731a071b5` | `codex/ai-credit-reservation-lifecycle` | `d5fa8b1e2b63277374d4f3814a2b2dfb8dbd37b7` |
| #36 | Fix CV assistant JSX blocking Cloudflare preview builds | outside-window | `codex/tenant-session-rpc-membership-guard` | `f0e88a2b6b52712ecbe0f7aaa200d88695c971cb` | `codex/fix-ai-assistant-jsx-build-blocker` | `f10d9f7d79fc43c5a4ad241de2181b27522fecfd` |
| #38 | Prevent partial or truncated Worker backup ledger transfers | #21 | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/worker-backup-ledger-integrity` | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` |
| #41 | Add concurrent cross-tenant storage and session isolation tests | #38 | `codex/worker-backup-ledger-integrity` | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` | `codex/worker-cross-tenant-store-session-tests` | `a0cb39d8acfec97e4637ae330a55b01f8b69b4e8` |
| #44 | Test Worker platform-admin cross-tenant authorization boundaries | #21 | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/platform-admin-cross-tenant-route-denials` | `389cb8f2a0f54aee00f73ac2d6830800b46f7fa2` |
| #47 | Clarify Worker fail-closed routing and rollback contract | #21 | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/worker-no-fallback-rollback-contract` | `47108205d351e7db3e96e983dad69bb452674bc7` |
| #49 | Require valid, isolated Cloudflare Preview tenant configuration | outside-window | `codex/worker-no-fallback-rollback-contract` | `5dcabb74e02172d309be22f8e2b25bd09f244002` | `codex/worker-preview-tenant-isolation-guard` | `d7c3988505baca0cbf94d5b04286e843958f154c` |
| #51 | Wire Worker AI generation to atomic credit reservations | outside-window | `codex/supabase-ai-credit-reservation-rpcs` | `6bc062e9b01023c59759245d23af1ca4039607af` | `codex/wire-ai-credit-reservation-worker-flow` | `db9b0335e07a8b1b76ebba24cdb52467ac304ad7` |
| #54 | Add owner-only AI credit stale-hold reconciliation | outside-window | `codex/wire-ai-credit-reservation-worker-flow` | `e5c001cb417c5ca7e9f467a60037f7842e42fd31` | `codex/ai-credit-stale-hold-reconciliation` | `6205e99758883e2685dae9cbc16ae2d2ac2ac579` |
| #57 | Gate AI credit Worker routes on verified reservation schema | outside-window | `codex/ai-credit-owner-approved-refunds` | `0fe50a14b4719297ed52207523cb8b41a3da53f0` | `codex/ai-credit-schema-readiness-gate` | `f51304c4814b9dec98795bb79ffd28e301e7a65e` |
| #58 | Enforce offer document completion across placement APIs | outside-window | `codex/core-candidate-cv-retention-api-guard` | `e6931ccfeca90dab5c06ae8c33c47dc7292e908c` | `codex/core-offer-document-lifecycle` | `667fd9d72c5c491211d62f2d3862685ba5eb6a0c` |
| #60 | Disconnect Wrangler Preview from production Supabase | #49 | `codex/worker-preview-tenant-isolation-guard` | `d7c3988505baca0cbf94d5b04286e843958f154c` | `codex/preview-supabase-isolation-guard-v2` | `b69eb20b514158918c5ca1d73b308a622aa2b938` |
| #62 | Reject invalid candidate CV retention dates | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/privacy-retention-date-validation` | `19ea4380f1c334eb803680778ca213d4b3115242` |
| #63 | Fail closed when enabled Worker routes lack runtime configuration | #60 | `codex/preview-supabase-isolation-guard-v2` | `b69eb20b514158918c5ca1d73b308a622aa2b938` | `codex/worker-route-config-fail-closed` | `048feddc32e77632254570f74295b294339e8644` |
| #64 | Persist CV retention reviews and audit events atomically | #62 | `codex/privacy-retention-date-validation` | `19ea4380f1c334eb803680778ca213d4b3115242` | `codex/atomic-cv-retention-audit` | `aa786fbf0d64a11d3292332f5766f97a976deaaf` |
| #65 | Add audited candidate consent capture and withdrawal lifecycle | #62 | `codex/privacy-retention-date-validation` | `19ea4380f1c334eb803680778ca213d4b3115242` | `codex/core-candidate-consent-evidence` | `e7a0286f4d0ba9dfc34f412e13f5e97d16718470` |
| #66 | Add review-first DPDP privacy request workflow foundation | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/dpdp-privacy-request-workflow` | `fab59253fb90adef1bac5441a1a9fb32209d4a44` |
| #68 | Persist DPDP privacy requests with tenant-scoped atomic RPCs | #66 | `codex/dpdp-privacy-request-workflow` | `fab59253fb90adef1bac5441a1a9fb32209d4a44` | `codex/dpdp-privacy-request-persistence` | `ec8a7d44f9627ac505a37d9c7f9beeee8f64c5ef` |
| #69 | Fail closed on cross-tenant Supabase store responses | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/verify-tenant-scope-on-store-responses` | `5c68e5d2648691f6b48a042a047e1d37b40bb943` |
| #70 | Add transactional candidate submission and pipeline lifecycle | outside-window | `codex/core-interview-consent-conflict-guards` | `ffff3d6811cf79553517086edf09c14747df758e` | `codex/core-candidate-submission-pipeline-atomic` | `d9790a4498eb432fe2d5ee9afe79087b951c9a74` |
| #71 | Add authenticated DPDP privacy request API | #68 | `codex/dpdp-privacy-request-persistence` | `ec8a7d44f9627ac505a37d9c7f9beeee8f64c5ef` | `codex/dpdp-authenticated-privacy-api` | `5b86dffd55a27d283287a367d67204c9b4ebeace` |
| #72 | Resolve Worker tenant context per request | #63 | `codex/worker-route-config-fail-closed` | `048feddc32e77632254570f74295b294339e8644` | `codex/worker-request-scoped-tenant-selector` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` |
| #73 | Persist interview scheduling and outcomes atomically | #70 | `codex/core-candidate-submission-pipeline-atomic` | `d9790a4498eb432fe2d5ee9afe79087b951c9a74` | `codex/core-interview-relational-atomic` | `6a97a5cf30f2686e234b281a6b03db2addbac88c` |
| #74 | Add owner-only DPDP privacy request management UI | #71 | `codex/dpdp-authenticated-privacy-api` | `5b86dffd55a27d283287a367d67204c9b4ebeace` | `codex/dpdp-privacy-request-management-ui` | `f22cda0d998fcaa72cacd7c7dae2c6fdf01bc2bb` |
| #76 | Fail closed on invalid plan entitlements and usage limits | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/billing-entitlement-fail-closed-guards` | `83a3b33bbcf5d9951e31ad542a194b6a85378a65` |
| #77 | Persist recruiter incentives with audited approval and payment history | outside-window | `codex/core-placement-guarantee-relational-atomic` | `c601e5bc330ff8ed05cb86233612d2f6a9b7e86c` | `codex/core-recruiter-incentive-ledger-atomic` | `bb99eb74cd98d7533777ea78c7c53823a7aadda6` |
| #78 | Bind Worker backups to tenant and verify HMAC integrity | #72 | `codex/worker-request-scoped-tenant-selector` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | `codex/tenant-bound-signed-backups` | `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` |
| #80 | Lock vendor invoice documents after payout linkage | outside-window | `codex/core-vendor-payout-atomic-ledger` | `48dd35b5bad1c1662e1812b89ec2195ec77d71c0` | `codex/core-vendor-invoice-document-lock` | `fd3ff7bff488fa1b042235c4ae3db9d521efb26f` |
| #81 | Make backup AI credit ledger import atomic and fail closed | #78 | `codex/tenant-bound-signed-backups` | `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` | `codex/atomic-backup-ai-ledger-import` | `ecb4fc65fbc85d13cf2fdd72f94329b0dfbebad0` |
| #83 | Fail closed on truncated AI credit backup exports | #81 | `codex/atomic-backup-ai-ledger-import` | `ecb4fc65fbc85d13cf2fdd72f94329b0dfbebad0` | `codex/ai-credit-backup-export-completeness` | `66fcdfaddb07e4e03b657e6ea54ca29ebd90d225` |
| #85 | Persist payment receipts and invoice allocations atomically | outside-window | `codex/core-bank-statement-atomic-ledger` | `9ebb2a799487d8cd398753ddbb8e5c9d6d8cfad9` | `codex/core-payment-allocation-atomic-ledger` | `bbdd8a738443a8062cf8bb8ae7fc05e990e825a1` |
| #87 | Protect issued invoice facts and audit adjustment lifecycle | #85 | `codex/core-payment-allocation-atomic-ledger` | `bbdd8a738443a8062cf8bb8ae7fc05e990e825a1` | `codex/core-issued-invoice-integrity-guard` | `e6276a466011d637370f46cd973d44937ea640a8` |
| #89 | Test concurrent Worker tenant-context isolation | #72 | `codex/worker-request-scoped-tenant-selector` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | `codex/worker-concurrent-tenant-context-regression` | `51183264ae6d714782bd4373a0af1642b9a2f41b` |
| #94 | Scope Worker login throttling to the resolved tenant | #89 | `codex/worker-concurrent-tenant-context-regression` | `51183264ae6d714782bd4373a0af1642b9a2f41b` | `codex/tenant-scoped-worker-login-throttle` | `832928d7fde50580504b33bb579e268519a53990` |
| #97 | Verify tenant identity across Worker sessions, stores and AI ledger | #94 | `codex/tenant-scoped-worker-login-throttle` | `832928d7fde50580504b33bb579e268519a53990` | `codex/verify-worker-session-response-identity` | `f8596554cbbaf8a53274548d07dcabb39eed0771` |
| #104 | Fail closed on incomplete Cashfree payment verification | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/cashfree-payment-verification-fail-closed` | `50ba8cbe80e245af53872e1cc303a62959d08c86` |
| #107 | Add provider-independent billing refund reconciliation ledger | #104 | `codex/cashfree-payment-verification-fail-closed` | `50ba8cbe80e245af53872e1cc303a62959d08c86` | `codex/cashfree-refund-reconciliation-ledger` | `9034e352dfdec65505d6edc34c52c4103181d233` |
| #110 | Persist SaaS refunds with tenant-scoped atomic ledger RPCs | #107 | `codex/cashfree-refund-reconciliation-ledger` | `9034e352dfdec65505d6edc34c52c4103181d233` | `codex/billing-refund-postgres-ledger` | `32d1386e2c2151c2febed75108df875d682e8ebf` |
| #113 | Add normalized SaaS invoice and verified payment source registry | #110 | `codex/billing-refund-postgres-ledger` | `32d1386e2c2151c2febed75108df875d682e8ebf` | `codex/billing-invoice-payment-source-registry` | `8f1bb911b5576203105a720469352e608c477ce0` |
| #115 | Establish RecruitOS consolidation inventory and release gates | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/recruitos-consolidation-2026-11-27` | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` |
| #119 | Fail closed on Worker backup auth-store fallback | #115 | `codex/recruitos-consolidation-2026-11-27` | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | `codex/backup-route-fail-closed-no-legacy-fallback-20261127` | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` |
| #120 | Harden AI credit reservation backup and restore boundaries | outside-window | `codex/ai-credit-db-reservations-2026-11-27-v3` | `68497f9aad815041cec7ee3058a88313380be78d` | `codex/ai-credit-reservation-backup-quiescence` | `593f28929037d7413292304a59adb46a49379031` |
| #121 | Make Worker backup restore compensation outcomes explicit | #119 | `codex/backup-route-fail-closed-no-legacy-fallback-20261127` | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` | `codex/backup-restore-compensation-completeness-20261127` | `79816b1abd22c82d76a72354b524860cade9c7ad` |
| #123 | Harden AI credit settlement immutable metadata invariants | #120 | `codex/ai-credit-reservation-backup-quiescence` | `593f28929037d7413292304a59adb46a49379031` | `codex/ai-credit-settlement-invariants-20261127` | `6a7c1c32b82ca6b88ae983830857f675665f96a9` |
| #124 | Fix UUID validation for staged backup restore files | #121 | `codex/backup-restore-compensation-completeness-20261127` | `79816b1abd22c82d76a72354b524860cade9c7ad` | `codex/restore-private-file-key-validation-20261127` | `247a3c3cf6b279cb321c9921625bd93c4b646c5b` |
| #125 | Reconcile core ATS/CRM migrations onto PR #115 consolidation | #115 | `codex/recruitos-consolidation-2026-11-27` | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | `codex/core-ats-crm-consolidation-20261127` | `d7687588f18ab2d76f432d5416b36bfedc9ed744` |
| #128 | Add tenant-scoped Requirements Registry search and pagination | #125 | `codex/core-ats-crm-consolidation-20261127` | `d7687588f18ab2d76f432d5416b36bfedc9ed744` | `codex/requirements-registry-read-api-20261127` | `82634100d50f701462e04e3b4a5c65b00675ccb8` |
| #131 | Add relational Candidate Registry and pipeline-safe tenant reads | #128 | `codex/requirements-registry-read-api-20261127` | `82634100d50f701462e04e3b4a5c65b00675ccb8` | `codex/candidate-registry-pipeline-integration-20261127` | `9b3f1bab40f49aad3b8e604f5f44f0a6c8a0b899` |
| #132 | Fail closed on corrupt AI credit ledger accounting | outside-window | `codex/ai-credit-backup-payload-preflight-20261127` | `3c6de1a4637c688ff3c07190fd377469ead20ef7` | `codex/ai-credit-ledger-fail-closed-20261127` | `4dab20f1e48ce8e783a76246e1bb6eae2e7665f3` |
| #135 | Define Cloudflare-only backend migration for RecruitOS | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/cloudflare-only-backend-migration-20261127` | `b51e9dfc2ac22ba6213b75dd57b1a65025566a26` |
| #136 | Add Worker-native Gemini AI generation with durable credit reservations | #132 | `codex/ai-credit-ledger-fail-closed-20261127` | `4dab20f1e48ce8e783a76246e1bb6eae2e7665f3` | `codex/worker-native-ai-gemini-reservations-20261127` | `656d07ef7e7c267840f679160dde4e740d042a1b` |
| #137 | Route /api/health to Cloudflare Worker | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/cloudflare-api-health-endpoint-20261127` | `984b516f1e0fef8dc13ca75ec1147c6dccb1b2fa` |
| #139 | Add fail-closed Worker platform admin and Supabase readiness | outside-window | `codex/private-file-tenant-prefix-isolation-20261127` | `66567bff750374e6bfe1b41a3bd7c75edf8188a0` | `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` |
| #140 | Inventory production data source and Cloudflare route parity | #115 | `codex/recruitos-consolidation-2026-11-27` | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | `codex/cloudflare-route-parity-data-inventory-20261127` | `96ae3925b655a86c0202a6b16492080f35c10c74` |
| #141 | Audit all Node API routes and reconcile production tenant evidence | #139 | `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` | `46c80bc5bc8f57094828d7510904557478f1ae2f` |
| #142 | Fix malformed Worker route parity regression test | #141 | `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` | `46c80bc5bc8f57094828d7510904557478f1ae2f` | `codex/fix-worker-route-parity-test-20261127` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` |
| #143 | Integrate Core ATS/CRM registries into the Worker platform chain | #142 | `codex/fix-worker-route-parity-test-20261127` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` | `codex/core-ats-crm-on-worker-platform-20261127` | `60505cc12a3e647306fbd5129b43eb8c7937924c` |
| #144 | Add safe Render tenant-binding verification and redact agency identifiers | #142 | `codex/fix-worker-route-parity-test-20261127` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` | `codex/render-tenant-binding-safe-check-20261127` | `6d90c25801a4bb0c408b2e04c78f5f3f84f2bbc8` |
| #145 | Add tenant-scoped Interview Registry read API | #143 | `codex/core-ats-crm-on-worker-platform-20261127` | `60505cc12a3e647306fbd5129b43eb8c7937924c` | `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` |
| #146 | Add encrypted tenant-scoped Render data export and binding checks | #145 | `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | `codex/encrypted-tenant-backup-export-20261127-v2` | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` |
| #147 | Require source quiescence and tenant-scoped backup verification | #146 | `codex/encrypted-tenant-backup-export-20261127-v2` | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` | `codex/render-backup-source-attestation-20261127` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` |
| #148 | Bound Render backup reads and verify tenant export schema scope | #147 | `codex/render-backup-source-attestation-20261127` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` | `codex/render-backup-read-budget-and-scope-20261127` | `a8d099d09a4484faeed051502b823ddda62b1a4f` |
| #149 | Require quiescent, size-bounded production tenant backups | #146 | `codex/encrypted-tenant-backup-export-20261127-v2` | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` | `codex/backup-export-quiescence-budget-20261127` | `d8c346a355b05d973fae812e50d3456a72837292` |
| #150 | Fail closed on missing local backup data and verify private references | #147 | `codex/render-backup-source-attestation-20261127` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` | `codex/render-backup-local-source-completeness-20261127` | `b9dacb58d86c153eeb3453c30ce6742f2e0963c3` |
| #151 | Add tenant-scoped Placement Registry read API to Worker | #145 | `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | `codex/placement-registry-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` |
| #152 | Register Worker-native AI generation and durable billing lifecycle | #139 | `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | `codex/worker-ai-entitlements-consent-integration-20261127` | `fe28e94349224ed4bdc95d40f8a75da78ba862ed` |
| #153 | Guard legacy API fallback and reserve AI generation route on Worker | #145 | `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | `codex/worker-native-fallback-guard-and-ai-route-registry-20261127` | `612233c317e47e7d2e92ac3ac618d2413bccdf17` |
| #154 | Port Gemini generation and durable AI billing to Cloudflare Worker routes | #149 | `codex/backup-export-quiescence-budget-20261127` | `d8c346a355b05d973fae812e50d3456a72837292` | `codex/worker-ai-billing-native-integration-20261127` | `7cd0150e0975ad2e6972f677758679b70ae93570` |
| #155 | Add Worker-native vendor payout and commission ledger | #151 | `codex/placement-registry-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | `codex/vendor-payout-worker-integration-20261127` | `63c0b55e348c094d8a562bad430770a8174c33d5` |
| #156 | Guard AI Worker chain from legacy API fallback | #154 | `codex/worker-ai-billing-native-integration-20261127` | `7cd0150e0975ad2e6972f677758679b70ae93570` | `codex/ai-worker-legacy-fallback-guard-20261127` | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` |
| #157 | Register Worker-native Gemini generation with durable plan-versioned AI credits | #139 | `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | `codex/worker-ai-billing-native-integration-20261127-r2` | `6289749d8dbe22c2a8445b8822844ef84a9588ab` |
| #158 | Add Worker-native paginated invoice and collections reads | #155 | `codex/vendor-payout-worker-integration-20261127` | `63c0b55e348c094d8a562bad430770a8174c33d5` | `codex/finance-registry-worker-read-api-20261127` | `383362ba42eeb676f552ae54d6d291ef4698f9e2` |
| #159 | Authorize Platform Admin cross-tenant reads and add read-only workspace details | #156 | `codex/ai-worker-legacy-fallback-guard-20261127` | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` | `codex/platform-admin-readonly-details-and-authorization-20261127` | `d369a02aa693da7d4c3e17f53789cdac47fa15ca` |
| #160 | Add Worker-native subscription lifecycle and Cashfree sandbox billing routes | #157 | `codex/worker-ai-billing-native-integration-20261127-r2` | `6289749d8dbe22c2a8445b8822844ef84a9588ab` | `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | `a39e948635b4472674d4119a404e1d133a26231a` |
| #161 | Add atomic idempotent Worker platform workspace controls | #159 | `codex/platform-admin-readonly-details-and-authorization-20261127` | `d369a02aa693da7d4c3e17f53789cdac47fa15ca` | `codex/platform-admin-atomic-controls-rpc-20261128-r11` | `e91152a2096869189b66c3ce3d035576a8538631` |
| #162 | Wire invoice and collections UI to gated Worker pagination | #158 | `codex/finance-registry-worker-read-api-20261127` | `383362ba42eeb676f552ae54d6d291ef4698f9e2` | `codex/finance-register-ui-server-pagination-20261128` | `8e43d43a263a126e4c80e5abb2db9bbc037a3486` |
| #164 | Register Worker-native subscription, Cashfree and AI refund routes | #160 | `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | `a39e948635b4472674d4119a404e1d133a26231a` | `codex/worker-billing-route-registration-20261128-r1` | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` |
| #165 | Add tenant-scoped Agreement Registry read API to Worker | #162 | `codex/finance-register-ui-server-pagination-20261128` | `8e43d43a263a126e4c80e5abb2db9bbc037a3486` | `codex/agreement-registry-worker-read-api-20261128` | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` |
| #166 | Fix Cashfree webhook event names and checkout return URL contract | #160 | `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | `a39e948635b4472674d4119a404e1d133a26231a` | `codex/cashfree-webhook-contract-fix-20261128` | `e409f576d207fa3fe0871bd7ed972d318be6275b` |
| #167 | Apply Cashfree webhook and return URL contract fixes to registered Worker routes | #164 | `codex/worker-billing-route-registration-20261128-r1` | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` | `codex/cashfree-contract-fix-on-worker-route-chain-20261128` | `a32d3836b08bbe576f63ed01304f33ed7e85799c` |
| #168 | Wire Agreements register to Worker pagination and audited CSV export | #165 | `codex/agreement-registry-worker-read-api-20261128` | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` | `codex/agreement-ui-export-worker-20261128` | `305bcf1b879ec9119c9bd766458d62f6afcdc718` |
| #169 | Add Worker-native FIFO purchased/admin AI credit allocation and adjustments | #167 | `codex/cashfree-contract-fix-on-worker-route-chain-20261128` | `a32d3836b08bbe576f63ed01304f33ed7e85799c` | `codex/ai-credit-fifo-admin-adjustments-20261128-r1` | `67b7cd137a21cc68c8887a5def9cf3a862c89392` |
| #170 | Prevent unsupported methods from falling through enabled Worker routes | outside-window | `codex/fix-platform-admin-controls-migration-sql-20261128` | `d618b2224613af38dab26063f0f2c050eeb29478` | `codex/worker-route-method-fail-closed-20261128-r11` | `932ccf663db70aab91751646b099f7c322ca67a5` |
| #171 | Add tenant-scoped Submission and Pipeline Registry read API | #168 | `codex/agreement-ui-export-worker-20261128` | `305bcf1b879ec9119c9bd766458d62f6afcdc718` | `codex/submission-pipeline-registry-worker-read-20261128` | `2f2df6371a335d18874d27a89a8c6a78854286ec` |
| #172 | Add Cashfree AI credit top-up orders and purchased-credit grants | #169 | `codex/ai-credit-fifo-admin-adjustments-20261128-r1` | `67b7cd137a21cc68c8887a5def9cf3a862c89392` | `codex/cashfree-ai-credit-topups-20261128-r1` | `071df2982f3b40f46e9f274050fc9e8ff7a38ad5` |
| #173 | Register Worker-native owner AI credit adjustment routes | #169 | `codex/ai-credit-fifo-admin-adjustments-20261128-r1` | `67b7cd137a21cc68c8887a5def9cf3a862c89392` | `codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11` | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` |
| #174 | Wire Candidates module to gated Worker Submission Pipeline pagination | #171 | `codex/submission-pipeline-registry-worker-read-20261128` | `2f2df6371a335d18874d27a89a8c6a78854286ec` | `codex/submission-pipeline-ui-worker-pagination-20261128` | `58d814e18870bea2f425633706973740c0d45b31` |
| #175 | Enforce streamed JSON body limits across Worker platform routes | #170 | `codex/worker-route-method-fail-closed-20261128-r11` | `932ccf663db70aab91751646b099f7c322ca67a5` | `codex/worker-streaming-json-body-limits-20261128-r11` | `c685c57a62b7b89743b0b8cf343421372aafa3e5` |
| #176 | Bound Worker AI/billing bodies and verify Cashfree webhook signatures over exact bytes | #172 | `codex/cashfree-ai-credit-topups-20261128-r1` | `071df2982f3b40f46e9f274050fc9e8ff7a38ad5` | `codex/cashfree-webhook-raw-byte-verification-20261128` | `994345e54cb671ff1e9c955143df5e208e15c244` |
| #177 | Make Worker user, role and audit mutations atomic | #175 | `codex/worker-streaming-json-body-limits-20261128-r11` | `c685c57a62b7b89743b0b8cf343421372aafa3e5` | `codex/atomic-team-store-audit-20261128-r11` | `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730` |
| #179 | Reject coerced booleans in Worker team mutations | #177 | `codex/atomic-team-store-audit-20261128-r11` | `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730` | `codex/team-api-strict-boolean-validation-20261128-r11` | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` |
| #180 | Migrate owner AI credit adjustments to Worker FIFO grant/revoke UI | #173 | `codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11` | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` | `codex/ai-credit-adjustment-ui-contract-20261128-r1` | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` |
| #181 | Add Worker-native DPDP privacy request ledger and guarded API | outside-window | `codex/candidate-duplicate-phone-review-20261128` | `149b6a8f3da2642a5df5cfda58a03fabb9b6a210` | `codex/privacy-request-worker-api-20261128` | `f8a771f856b2f704c37f9c22dd1aa183478b35e8` |
| #182 | Register authenticated Worker Gemini model discovery and align AI provider UI | #180 | `codex/ai-credit-adjustment-ui-contract-20261128-r1` | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` | `codex/worker-gemini-model-discovery-20261128-r12` | `5fb27698f816505fe0d03dc8adad8edeeca90627` |
| #183 | Make Worker agency settings and audit persistence atomic | #179 | `codex/team-api-strict-boolean-validation-20261128-r11` | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` | `codex/atomic-settings-store-audit-20261128-r11` | `73fe1351c1369ed3dae72b974d8ceb4770aea44c` |
| #184 | Wire Interviews UI to tenant Worker registry pagination | #151 | `codex/placement-registry-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | `codex/interview-registry-ui-worker-pagination-20261128` | `4fbc20029a04f8d20c99da11c9cf77be0a3736ab` |
| #185 | Add separately gated Worker-native UTF-8 TXT resume extraction | #182 | `codex/worker-gemini-model-discovery-20261128-r12` | `5fb27698f816505fe0d03dc8adad8edeeca90627` | `codex/worker-ai-resume-text-extraction-20261128-r1` | `a2d51392b335a5c448516ba82eae57de7a6af180` |
| #186 | Make generic Worker workspace and audit persistence atomic | #183 | `codex/atomic-settings-store-audit-20261128-r11` | `73fe1351c1369ed3dae72b974d8ceb4770aea44c` | `codex/atomic-workspace-store-audit-20261128-r11` | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` |
| #187 | Add Worker-native public API v1 and webhook delivery foundation | #186 | `codex/atomic-workspace-store-audit-20261128-r11` | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` | `codex/open-api-webhooks-worker-foundation-20261128` | `6f04c9cd97a315e067e3cee4776b1de575094d85` |
| #188 | Add clean main-based Worker cutover guard, public API reservations and health parity | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/worker-cutover-integration-main-20261128-r11` | `8cf5447c6022eada75a1dfd51317991d4b8c7481` |
| #189 | Add owner-only Admin Integrations management UI | #192 | `codex/integrations-role-catalog-worker-20261128` | `f94517eeee16bace259c322e8c0813f806b1b330` | `codex/admin-integrations-ui-20261128` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` |
| #190 | Add tenant-scoped import/export jobs and Admin data migration UI | #185 | `codex/worker-ai-resume-text-extraction-20261128-r1` | `a2d51392b335a5c448516ba82eae57de7a6af180` | `codex/data-migration-jobs-foundation-20261128-r1` | `7fb45b6e2774b0514aec9da2c792dcb94b12a0ec` |
| #191 | Reserve Public API routes from legacy proxy | #187 | `codex/open-api-webhooks-worker-foundation-20261128` | `6f04c9cd97a315e067e3cee4776b1de575094d85` | `codex/public-api-no-legacy-proxy-guard-20261128` | `a0453239972f0fa75cf55272ebfa2f358cd066da` |
| #192 | Add Worker-native owner role catalog for integrations UI | #191 | `codex/public-api-no-legacy-proxy-guard-20261128` | `a0453239972f0fa75cf55272ebfa2f358cd066da` | `codex/integrations-role-catalog-worker-20261128` | `f94517eeee16bace259c322e8c0813f806b1b330` |
| #193 | Harden public API query and webhook contract validation | #189 | `codex/admin-integrations-ui-20261128` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | `codex/public-api-validation-contracts-20261128` | `3aa758c0a29bda8e5904696fe9193d13efc866f2` |
| #194 | Add tenant-scoped data migration jobs to Admin Integrations | #189 | `codex/admin-integrations-ui-20261128` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | `codex/integrations-data-migration-foundation-20261128-r1` | `034a1f59bf47aced920a73681ac1bee592a1cac2` |
| #195 | Require platform exact-host allowlist for webhook egress | #193 | `codex/public-api-validation-contracts-20261128` | `3aa758c0a29bda8e5904696fe9193d13efc866f2` | `codex/webhook-egress-allowlist-20261128` | `784510463a764c9a84f78470fc1a98acd82f9e53` |
| #197 | Add owner-managed tenant and candidate AI consent lifecycle | #185 | `codex/worker-ai-resume-text-extraction-20261128-r1` | `a2d51392b335a5c448516ba82eae57de7a6af180` | `codex/worker-ai-consent-grant-withdraw-20261128-r1` | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` |
| #200 | Add tested Node.js receiver reference for RecruitOS webhooks | #195 | `codex/webhook-egress-allowlist-20261128` | `784510463a764c9a84f78470fc1a98acd82f9e53` | `codex/webhook-node-receiver-reference-20261128` | `af7cf9f1368072fd197b93c005f5ae91a2a1f035` |

## Dependency and conflict notes

- Clean consolidation PR #188 is the only integration branch based directly on main for this cutover. It remains Draft and source PRs remain open.
- Platform atomicity chain: #170 → #175 → #177 → #179 → #183 → #186. PR #188 already implements equivalent fail-closed route-method dispatch, so #170's route registry/entrypoint changes must not be copied wholesale. The bounded JSON reader from #175 is selectively integrated in #188 without importing the unrelated Core ATS, retention, login-throttle or later atomic-write changes from the stacked #175 tree.
- Workspace conflict: #151 Placement Registry and #186 atomic Workspace+Audit both touch `worker-api/workspaceRoutes.js` / `tenantStore.js`; preserve both contracts in one reconciled handler.
- Public API/webhook chain: #187 → #191 → #192 → #189 → #193 → #195 → #200. PR #195 adds exact-host webhook egress allowlisting; #200 is a Node receiver reference example, not a Worker runtime route.
- AI/Billing chain: #157 → #160 → #164 → #167 → #169, with #172 → #176 for Cashfree AI-credit top-ups/raw-byte webhook verification and #173 → #180 → #182 → #185 → #197 for owner adjustments, Gemini model discovery, TXT extraction and consent.
- Import/export candidates: #194 is stacked on #189 and is the Admin Integrations path; #196 adds bounded XLSX decompression, #198 binds encrypted chunks to tenant/job context, and #199 fixes explicitly authorized document attachment preview. #190 is a separate competing import/export implementation on the AI extraction chain. Do not combine both route/migration implementations; select one only after synthetic import/export E2E. The owner-confirmed absence of customer production data means no heavyweight backup/restore exporter work is justified.
- Privacy chain #66 → #68 → #71 → #74 is separate from the Worker privacy API branch #181; reconcile the shared privacy workflow before dispatch integration.
- PR #153 remains excluded pending syntax repair. Its current Worker source has the malformed `if isApiRequest {` declaration/use-before-declaration defect.
- PR #188 current head at this snapshot: `8cf5447c6022eada75a1dfd51317991d4b8c7481`, 47 commits ahead of main, 0 behind. Its base SHA remains the exact main SHA above.

## Safety and validation boundary

- This is ancestry metadata and changed-file review, not an assertion that every listed PR is compatible or production-ready.
- No source PR was merged, closed, rebased or force-pushed.
- No GitHub Actions dispatch/rerun/retry was performed.
- No production database write, migration, Preview-to-production copy, Cloudflare production binding change or Render service mutation occurred.


## Latest integration delta

PR #188 is now at `1c7746db58a3c4f93d441bf8ef61805a3d09bceb`, 45 commits ahead / 0 behind exact main. The additional fallback-path normalization change ensures case-variant and encoded API prefixes are still classified as API requests when the global fallback is disabled. New helper tests were locally executed 8/8; Worker-level no-upstream/no-assets assertions are authored but not executed in the full repository.


Post-port source scan: `authSessionRoutes.js`, `documentRoutes.js`, `settingsRoutes.js`, `teamReadRoutes.js` and `workspaceRoutes.js` each have zero `request.text()` / `request.json()` calls and use the shared bounded reader.
## Run 11 — refreshed ancestry and newest integration dependencies (2026-11-28 15:02 IST)

The current Worker branch search returned 61 branches. All 61 were compared against main at b714c7a6840ca05a1760b106e3437d2c2667beba: 50 have that exact main merge base and zero commits behind; 11 remain diverged. The five additional main-ancestor branches verified in this run were:

| Branch | Ahead | Behind | Merge base |
|---|---:|---:|---|
| codex/worker-ai-consent-grant-withdraw-20261128-r1 | 493 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-ai-credit-ledger-adjustment | 117 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-ai-entitlements-consent-integration-20261127 | 286 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-ai-resume-text-extraction-20261128-r1 | 488 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-billing-lifecycle-integrated-20261128 | 413 | 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |

### Newer public API and webhook chain — exact parent/head equality

| PR | Base branch / SHA | Head branch / SHA | Decision |
|---:|---|---|---|
| #187 | #186 / 53a9bc5c9159a2d2aad3dabd5bba932be384d77f | codex/open-api-webhooks-worker-foundation-20261128 / 6f04c9cd97a315e067e3cee4776b1de575094d85 | Worker foundation; not yet ported |
| #191 | #187 / 6f04c9cd97a315e067e3cee4776b1de575094d85 | codex/public-api-no-legacy-proxy-guard-20261128 / a0453239972f0fa75cf55272ebfa2f358cd066da | Path reservation |
| #192 | #191 / a0453239972f0fa75cf55272ebfa2f358cd066da | codex/integrations-role-catalog-worker-20261128 / f94517eeee16bace259c322e8c0813f806b1b330 | Owner role catalog |
| #189 | #192 / f94517eeee16bace259c322e8c0813f806b1b330 | codex/admin-integrations-ui-20261128 / 0bf5fd032aee55a3eaf4040517f8115931f2a1ba | Admin Integrations UI |
| #193 | #189 / 0bf5fd032aee55a3eaf4040517f8115931f2a1ba | codex/public-api-validation-contracts-20261128 / 3aa758c0a29bda8e5904696fe9193d13efc866f2 | Query/webhook validation |
| #195 | #193 / 3aa758c0a29bda8e5904696fe9193d13efc866f2 | codex/webhook-egress-allowlist-20261128 / 784510463a764c9a84f78470fc1a98acd82f9e53 | Exact-host egress gate |
| #200 | #195 / 784510463a764c9a84f78470fc1a98acd82f9e53 | codex/webhook-node-receiver-reference-20261128 / af7cf9f1368072fd197b93c005f5ae91a2a1f035 | Node receiver example, not Worker dispatch |
| #201 | #200 / af7cf9f1368072fd197b93c005f5ae91a2a1f035 | codex/webhook-receiver-transactional-inbox-20261128 / 2c09a797ce227d724496b1d83f97e71b7003281c | Consumer-side PostgreSQL inbox, not Worker dispatch |

The exact equality of each child base SHA to its immediate parent head SHA was verified from live PR metadata. #200/#201 are useful receiver-contract examples but must not be added as duplicate Worker handlers. #195's exact-host allowlist is a required prerequisite for webhook egress.

### Import/export chain — one candidate only

| PR | Base SHA | Head SHA |
|---:|---|---|
| #194 | #189 head 0bf5fd032aee55a3eaf4040517f8115931f2a1ba | 034a1f59bf47aced920a73681ac1bee592a1cac2 |
| #196 | #194 head 034a1f59bf47aced920a73681ac1bee592a1cac2 | 429ba57b12fcb23fee174f809e9dbb3be470e1e3 |
| #198 | #196 head 429ba57b12fcb23fee174f809e9dbb3be470e1e3 | 52bf41d5c210fd0e38527561c38e278786300f9f |
| #199 | #198 head 52bf41d5c210fd0e38527561c38e278786300f9f | b210777704f0294d068b220fa3692131751b7118 |

#194/#196/#198/#199 is the preferred Admin Integrations path, subject to synthetic import/export E2E. #190 remains a separate competing implementation on an AI-extraction base and is not to be combined with #194. This is product import/export, not the heavyweight backup exporter that the owner has explicitly deprioritized.

### Current clean integration checkpoint

Live PR metadata confirms #188 remains Open/Draft/Mergeable, based directly on main SHA b714c7a6840ca05a1760b106e3437d2c2667beba, at head 9f16c897f5f8cbad9375cbfeda6a71787aae42fa (48 commits ahead, 0 behind). Earlier head values in this document are historical checkpoints.

server/index.js was re-read at blob 3c88910bdd8b1a3c3adacecf091836c0f36818ec (1,350 lines). Main Node routes include health, auth/session, audit, roles, users, platform-admin, backup, billing/Cashfree, settings, AI models/generation, workspace and documents. Main Node workspace supports only GET/PUT on /api/workspace; registry view routes in sibling PRs are additional features, not part of this main baseline.

### Render control-plane finding

Render event evt-dc1ke660tbcc73arhrp0 at 2026-11-22T19:48:40.032239Z records branch_deleted with deletedBranch=production-readiness and newBranch=main. The current Render service is configured to main, but .github/workflows/cloudflare-production-deploy.yml still triggers on production-readiness and its job-level condition requires refs/heads/production-readiness. A live GitHub compare for production-readiness returned 404. This is a release-workflow blocker to repair only in the controlled release phase; the workflow was not changed.

Render API request logs for /api/* from 2026-11-21 through 2026-11-28 returned no rows; HTTP request, latency, CPU, memory and instance metrics also returned no samples. This is an observability gap, not proof of zero upstream traffic. The exact service remains active, one instance, Node, branch main, auto-deploy off, not suspended and maintenance mode disabled. No Render setting was changed.

The current PR #188 head has no GitHub combined status entries and no workflow runs. No Actions dispatch/rerun/retry was performed. No full repository test/build/lint claim is made. No production DB write, migration, production Worker change or Preview-to-production copy occurred.
## Post-update CI and preview checkpoint — 2026-11-28 15:02 IST

Current PR #188 head after the documentation updates is 2bddd5ddc9bd027c4e66322bdc9cbf0dbf8fcce7 (51 ahead / 0 behind main; 19 files; 2,184 additions; 118 deletions). Two automatically associated PR checks failed: RecruitOS CI run 454 / job 140937313201 and Quality checks run 1053 / job 140937313427. Step summaries were empty and log downloads returned 404 BlobNotFound; failure cause remains unknown. No rerun was performed.

Cloudflare bot evidence on PR #188 shows the latest successful preview is the older c6fa005 commit, deployment efe6b9a9-b392-4938-adb7-43a99e10812e. Subsequent listed commits through 9f16c89 were Build: Skipped, and the current 2bddd5d docs head has no recorded preview. The older preview is not current-head validation. Direct HTTP access to the preview was unavailable from this execution environment; no edge smoke claim is made.

## Membership-session PR compatibility review — 2026-11-28

PR #105 is based on `codex/tenant-isolation-foundation`, not main; its draft SQL targets `platform_tenants` and `platform_tenant_memberships`. PR #111 is based on `codex/harden-tenant-membership-sync-search-path-20261127` and is further stacked on the tenant-isolation/membership chain. Those schemas and RPC contracts are not the current main foundation, which uses `agencies`, `workspace_memberships` and `recruitos_sessions`. Neither branch was merged or cherry-picked into the clean main-based integration.

Instead, PR #188 adds a code-level check against the existing main-schema `workspace_memberships` table. This does not claim the database race is solved; atomic membership/session RPC work remains a disposable PostgreSQL staging gate.



## Run 11 final exact ancestry refresh — 2026-11-28

All 61 Worker-named branches returned by the repository branch search were compared against main SHA `b714c7a6840ca05a1760b106e3437d2c2667beba`. 50 have that exact main commit as merge base (0 behind); 11 are diverged and excluded from wholesale integration:

| Branch | Ahead | Behind | Exact merge-base SHA |
|---|---:|---:|---|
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

A fresh read-only GitHub REST inventory returned 182 open PRs total. The explicit Worker/Cloudflare/cutover/Render/Supabase-tenant title-or-branch filter matched 80 PRs. Matching exact base.sha to another relevant PR's head.sha yielded 63 direct dependency edges. Do not treat every search match as a Worker handler or safe merge candidate.

Current dependency order:
- Public API/webhooks: #187 → #191 → #192 → #189 → #193 → #195 → #200 → #201 → #202.
- Admin import/export: #194 → #196 → #198 → #199; #190 is the competing route/migration implementation and remains excluded.
- AI/Billing: #157 → #160 → #164 → #167 → #169 → #172 → #176; parallel AI chain #169 → #173 → #180 → #182 → #185 → #197.
- Workspace: #151 Placement Registry and #186 atomic Workspace+Audit share route/store files and must be reconciled, not independently merged.

PR #105 is based on `codex/tenant-isolation-foundation`; PR #111 is based on `codex/harden-tenant-membership-sync-search-path-20261127`. Their `platform_tenants/platform_tenant_memberships` schema differs from main's `agencies/workspace_memberships/recruitos_sessions`; neither is compatible as a direct cherry-pick.



### Exact membership-session PR ancestry

| PR | Base ref | Base SHA | Head ref | Head SHA |
|---|---|---|---|---|
| #105 | `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | `codex/tenant-session-rpc-active-membership-guard-20261127` | `a2046f7af7a29dc949855c0726dbca8ad7715b31` |
| #111 | `codex/harden-tenant-membership-sync-search-path-20261127` | `726bfad3e51273ae892ebf532ef68494804befb2` | `codex/membership-disable-durable-session-revocation-20261127` | `f5250dc514f72def1316857bb32fd77dbb992a1a` |

The exact SQL confirms #105/#111 operate on `platform_tenants`, `platform_tenant_memberships` and `platform_tenant_sessions`. Main uses `agencies`, `workspace_memberships` and `recruitos_sessions`; importing those migrations would be schema-incompatible. PR #188's membership check deliberately targets the current main schema.



## Fresh open-PR ancestry count — 2026-11-28

A fresh read-only GitHub REST inventory returned 182 open PRs total. Applying the explicit Worker/Cloudflare/cutover/Render/Supabase-tenant title-or-branch filter yielded 80 relevant PRs. Matching each relevant PR's exact base.sha to another relevant PR's exact head.sha yielded 63 direct dependency edges. This supplements the 61-branch comparison above; it does not mean every relevant PR is safe to integrate.

All 61 Worker-named branches were independently compared to main SHA b714c7a6840ca05a1760b106e3437d2c2667beba: 50 have that exact main commit as merge base and 11 are diverged. The 11 divergent branches and their exact merge-base SHAs are listed in the table above. No force-push, source-PR closure or blind merge was performed.

The integration PR #188 remains the only clean main-based release/integration branch. Its current head and commit count must be read from live PR metadata; historical body snapshots are not authoritative.


## Complete exact dependency edges — fresh open-PR snapshot (2026-11-28)

Scope: 182 open PRs total; 80 match the Worker/Cloudflare/cutover/Render/Supabase-tenant title-or-branch filter. An edge is recorded only when a relevant PR's exact base SHA equals another relevant PR's exact head SHA. This yields 63 direct dependency edges. PRs without a matching edge are based on main, an unfiltered branch, or an unavailable/non-matching parent; inspect their own metadata before integration.

| Parent PR | Child PR | Shared parent-head/base SHA | Child head SHA |
|---:|---:|---|---|
| #20 | #21 | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` | `d5dc489c423470431946308530ed4d544936d5ab` |
| #21 | #22 | `d5dc489c423470431946308530ed4d544936d5ab` | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` |
| #21 | #25 | `d5dc489c423470431946308530ed4d544936d5ab` | `1d9f29e41086f20bd6af0aa74b6144b731a071b5` |
| #21 | #31 | `d5dc489c423470431946308530ed4d544936d5ab` | `185b35f2b67d61acefaa848b20fa5f6ba6d41454` |
| #21 | #38 | `d5dc489c423470431946308530ed4d544936d5ab` | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` |
| #21 | #44 | `d5dc489c423470431946308530ed4d544936d5ab` | `389cb8f2a0f54aee00f73ac2d6830800b46f7fa2` |
| #21 | #47 | `d5dc489c423470431946308530ed4d544936d5ab` | `47108205d351e7db3e96e983dad69bb452674bc7` |
| #22 | #23 | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` | `462036b9a2439ab28611a280bd43176c86b93365` |
| #38 | #41 | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` | `a0cb39d8acfec97e4637ae330a55b01f8b69b4e8` |
| #49 | #60 | `d7c3988505baca0cbf94d5b04286e843958f154c` | `b69eb20b514158918c5ca1d73b308a622aa2b938` |
| #60 | #63 | `b69eb20b514158918c5ca1d73b308a622aa2b938` | `048feddc32e77632254570f74295b294339e8644` |
| #63 | #72 | `048feddc32e77632254570f74295b294339e8644` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` |
| #72 | #78 | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` |
| #72 | #89 | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | `51183264ae6d714782bd4373a0af1642b9a2f41b` |
| #89 | #94 | `51183264ae6d714782bd4373a0af1642b9a2f41b` | `832928d7fde50580504b33bb579e268519a53990` |
| #94 | #97 | `832928d7fde50580504b33bb579e268519a53990` | `f8596554cbbaf8a53274548d07dcabb39eed0771` |
| #119 | #121 | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` | `79816b1abd22c82d76a72354b524860cade9c7ad` |
| #139 | #141 | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | `46c80bc5bc8f57094828d7510904557478f1ae2f` |
| #139 | #152 | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | `fe28e94349224ed4bdc95d40f8a75da78ba862ed` |
| #139 | #157 | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | `6289749d8dbe22c2a8445b8822844ef84a9588ab` |
| #141 | #142 | `46c80bc5bc8f57094828d7510904557478f1ae2f` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` |
| #142 | #143 | `25c56e95bd08dafadbf66048a9524aaa9dd65019` | `60505cc12a3e647306fbd5129b43eb8c7937924c` |
| #142 | #144 | `25c56e95bd08dafadbf66048a9524aaa9dd65019` | `6d90c25801a4bb0c408b2e04c78f5f3f84f2bbc8` |
| #143 | #145 | `60505cc12a3e647306fbd5129b43eb8c7937924c` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` |
| #145 | #146 | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` |
| #145 | #151 | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` |
| #145 | #153 | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | `612233c317e47e7d2e92ac3ac618d2413bccdf17` |
| #146 | #147 | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` |
| #147 | #148 | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` | `a8d099d09a4484faeed051502b823ddda62b1a4f` |
| #147 | #150 | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` | `b9dacb58d86c153eeb3453c30ce6742f2e0963c3` |
| #151 | #155 | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | `63c0b55e348c094d8a562bad430770a8174c33d5` |
| #151 | #184 | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | `4fbc20029a04f8d20c99da11c9cf77be0a3736ab` |
| #154 | #156 | `7cd0150e0975ad2e6972f677758679b70ae93570` | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` |
| #155 | #158 | `63c0b55e348c094d8a562bad430770a8174c33d5` | `383362ba42eeb676f552ae54d6d291ef4698f9e2` |
| #156 | #159 | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` | `d369a02aa693da7d4c3e17f53789cdac47fa15ca` |
| #157 | #160 | `6289749d8dbe22c2a8445b8822844ef84a9588ab` | `a39e948635b4472674d4119a404e1d133a26231a` |
| #158 | #162 | `383362ba42eeb676f552ae54d6d291ef4698f9e2` | `8e43d43a263a126e4c80e5abb2db9bbc037a3486` |
| #159 | #161 | `d369a02aa693da7d4c3e17f53789cdac47fa15ca` | `e91152a2096869189b66c3ce3d035576a8538631` |
| #160 | #164 | `a39e948635b4472674d4119a404e1d133a26231a` | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` |
| #160 | #166 | `a39e948635b4472674d4119a404e1d133a26231a` | `e409f576d207fa3fe0871bd7ed972d318be6275b` |
| #162 | #165 | `8e43d43a263a126e4c80e5abb2db9bbc037a3486` | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` |
| #164 | #167 | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` | `a32d3836b08bbe576f63ed01304f33ed7e85799c` |
| #165 | #168 | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` | `305bcf1b879ec9119c9bd766458d62f6afcdc718` |
| #167 | #169 | `a32d3836b08bbe576f63ed01304f33ed7e85799c` | `67b7cd137a21cc68c8887a5def9cf3a862c89392` |
| #168 | #171 | `305bcf1b879ec9119c9bd766458d62f6afcdc718` | `2f2df6371a335d18874d27a89a8c6a78854286ec` |
| #169 | #173 | `67b7cd137a21cc68c8887a5def9cf3a862c89392` | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` |
| #170 | #175 | `932ccf663db70aab91751646b099f7c322ca67a5` | `c685c57a62b7b89743b0b8cf343421372aafa3e5` |
| #171 | #174 | `2f2df6371a335d18874d27a89a8c6a78854286ec` | `58d814e18870bea2f425633706973740c0d45b31` |
| #173 | #180 | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` |
| #174 | #178 | `58d814e18870bea2f425633706973740c0d45b31` | `149b6a8f3da2642a5df5cfda58a03fabb9b6a210` |
| #175 | #177 | `c685c57a62b7b89743b0b8cf343421372aafa3e5` | `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730` |
| #177 | #179 | `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730` | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` |
| #178 | #181 | `149b6a8f3da2642a5df5cfda58a03fabb9b6a210` | `f8a771f856b2f704c37f9c22dd1aa183478b35e8` |
| #179 | #183 | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` | `73fe1351c1369ed3dae72b974d8ceb4770aea44c` |
| #180 | #182 | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` | `5fb27698f816505fe0d03dc8adad8edeeca90627` |
| #182 | #185 | `5fb27698f816505fe0d03dc8adad8edeeca90627` | `a2d51392b335a5c448516ba82eae57de7a6af180` |
| #183 | #186 | `73fe1351c1369ed3dae72b974d8ceb4770aea44c` | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` |
| #185 | #190 | `a2d51392b335a5c448516ba82eae57de7a6af180` | `7fb45b6e2774b0514aec9da2c792dcb94b12a0ec` |
| #185 | #197 | `a2d51392b335a5c448516ba82eae57de7a6af180` | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` |
| #186 | #187 | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` | `6f04c9cd97a315e067e3cee4776b1de575094d85` |
| #187 | #191 | `6f04c9cd97a315e067e3cee4776b1de575094d85` | `a0453239972f0fa75cf55272ebfa2f358cd066da` |
| #191 | #192 | `a0453239972f0fa75cf55272ebfa2f358cd066da` | `f94517eeee16bace259c322e8c0813f806b1b330` |
| #192 | #189 | `f94517eeee16bace259c322e8c0813f806b1b330` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` |

The single clean integration PR #188 remains based on main SHA b714c7a6840ca05a1760b106e3437d2c2667beba and is not a descendant of these stacked source chains.


## Full transitive dependency closure — all Worker-related open PR ancestry (2026-11-28)

The open-PR list contains 183 PRs. The direct Worker/Cloudflare/cutover/Render/Supabase-tenant title-or-branch filter identifies 80 seed PRs. Following exact parent-head/base-SHA matches in both directions through the open-PR set yields 114 PRs in the transitive dependency closure and 104 exact direct edges. This includes adjacent Core ATS, Platform Admin, backup, AI-credit, public API/webhook and import/export dependencies whose own titles/branches do not contain Worker terms. It is an ancestry map, not an instruction to merge every node.

| Parent PR | Child PR | Shared parent-head/base SHA | Child head SHA |
|---:|---:|---|---|
| #20 | #21 | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` | `d5dc489c423470431946308530ed4d544936d5ab` |
| #21 | #22 | `d5dc489c423470431946308530ed4d544936d5ab` | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` |
| #21 | #25 | `d5dc489c423470431946308530ed4d544936d5ab` | `1d9f29e41086f20bd6af0aa74b6144b731a071b5` |
| #21 | #31 | `d5dc489c423470431946308530ed4d544936d5ab` | `185b35f2b67d61acefaa848b20fa5f6ba6d41454` |
| #21 | #38 | `d5dc489c423470431946308530ed4d544936d5ab` | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` |
| #21 | #44 | `d5dc489c423470431946308530ed4d544936d5ab` | `389cb8f2a0f54aee00f73ac2d6830800b46f7fa2` |
| #21 | #47 | `d5dc489c423470431946308530ed4d544936d5ab` | `47108205d351e7db3e96e983dad69bb452674bc7` |
| #22 | #23 | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` | `462036b9a2439ab28611a280bd43176c86b93365` |
| #25 | #33 | `1d9f29e41086f20bd6af0aa74b6144b731a071b5` | `d5fa8b1e2b63277374d4f3814a2b2dfb8dbd37b7` |
| #33 | #43 | `d5fa8b1e2b63277374d4f3814a2b2dfb8dbd37b7` | `38b20250cf543e00bb21eadd305eb2f58419eb5d` |
| #36 | #40 | `f10d9f7d79fc43c5a4ad241de2181b27522fecfd` | `38a98bab9244147591435184b522c86335ec74cd` |
| #38 | #41 | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` | `a0cb39d8acfec97e4637ae330a55b01f8b69b4e8` |
| #43 | #46 | `38b20250cf543e00bb21eadd305eb2f58419eb5d` | `6bc062e9b01023c59759245d23af1ca4039607af` |
| #46 | #51 | `6bc062e9b01023c59759245d23af1ca4039607af` | `db9b0335e07a8b1b76ebba24cdb52467ac304ad7` |
| #49 | #60 | `d7c3988505baca0cbf94d5b04286e843958f154c` | `b69eb20b514158918c5ca1d73b308a622aa2b938` |
| #54 | #56 | `6205e99758883e2685dae9cbc16ae2d2ac2ac579` | `f0bd8750e231c99d4f4e28ca1c1214d056af5c1e` |
| #60 | #63 | `b69eb20b514158918c5ca1d73b308a622aa2b938` | `048feddc32e77632254570f74295b294339e8644` |
| #63 | #72 | `048feddc32e77632254570f74295b294339e8644` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` |
| #72 | #78 | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` |
| #72 | #89 | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | `51183264ae6d714782bd4373a0af1642b9a2f41b` |
| #78 | #81 | `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` | `ecb4fc65fbc85d13cf2fdd72f94329b0dfbebad0` |
| #81 | #83 | `ecb4fc65fbc85d13cf2fdd72f94329b0dfbebad0` | `66fcdfaddb07e4e03b657e6ea54ca29ebd90d225` |
| #83 | #84 | `66fcdfaddb07e4e03b657e6ea54ca29ebd90d225` | `bd8636fabda7d9ff434cd9bc36870f459f06f9a4` |
| #84 | #86 | `bd8636fabda7d9ff434cd9bc36870f459f06f9a4` | `3cd2b8c9f8b8995519559faeb6c361ec9be3232f` |
| #89 | #94 | `51183264ae6d714782bd4373a0af1642b9a2f41b` | `832928d7fde50580504b33bb579e268519a53990` |
| #94 | #97 | `832928d7fde50580504b33bb579e268519a53990` | `f8596554cbbaf8a53274548d07dcabb39eed0771` |
| #115 | #119 | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` |
| #115 | #125 | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | `d7687588f18ab2d76f432d5416b36bfedc9ed744` |
| #115 | #140 | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | `96ae3925b655a86c0202a6b16492080f35c10c74` |
| #119 | #121 | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` | `79816b1abd22c82d76a72354b524860cade9c7ad` |
| #121 | #124 | `79816b1abd22c82d76a72354b524860cade9c7ad` | `247a3c3cf6b279cb321c9921625bd93c4b646c5b` |
| #124 | #126 | `247a3c3cf6b279cb321c9921625bd93c4b646c5b` | `e04498a8ded6d5f06e7b89630ba50ac4b6bf43ca` |
| #124 | #127 | `247a3c3cf6b279cb321c9921625bd93c4b646c5b` | `e4678f7604b29ae2650f65ddb9f98ff0746746ce` |
| #125 | #128 | `d7687588f18ab2d76f432d5416b36bfedc9ed744` | `82634100d50f701462e04e3b4a5c65b00675ccb8` |
| #126 | #129 | `e04498a8ded6d5f06e7b89630ba50ac4b6bf43ca` | `3c6de1a4637c688ff3c07190fd377469ead20ef7` |
| #127 | #130 | `e4678f7604b29ae2650f65ddb9f98ff0746746ce` | `0e5e95ea3c50df4f1dadcc2c6c791673678b24d5` |
| #128 | #131 | `82634100d50f701462e04e3b4a5c65b00675ccb8` | `9b3f1bab40f49aad3b8e604f5f44f0a6c8a0b899` |
| #128 | #138 | `82634100d50f701462e04e3b4a5c65b00675ccb8` | `5dab7f4edfc8ab76df3a2ab700d57aa4e854673c` |
| #129 | #132 | `3c6de1a4637c688ff3c07190fd377469ead20ef7` | `4dab20f1e48ce8e783a76246e1bb6eae2e7665f3` |
| #130 | #133 | `0e5e95ea3c50df4f1dadcc2c6c791673678b24d5` | `66567bff750374e6bfe1b41a3bd7c75edf8188a0` |
| #132 | #136 | `4dab20f1e48ce8e783a76246e1bb6eae2e7665f3` | `656d07ef7e7c267840f679160dde4e740d042a1b` |
| #133 | #139 | `66567bff750374e6bfe1b41a3bd7c75edf8188a0` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` |
| #139 | #141 | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | `46c80bc5bc8f57094828d7510904557478f1ae2f` |
| #139 | #152 | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | `fe28e94349224ed4bdc95d40f8a75da78ba862ed` |
| #139 | #157 | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | `6289749d8dbe22c2a8445b8822844ef84a9588ab` |
| #141 | #142 | `46c80bc5bc8f57094828d7510904557478f1ae2f` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` |
| #142 | #143 | `25c56e95bd08dafadbf66048a9524aaa9dd65019` | `60505cc12a3e647306fbd5129b43eb8c7937924c` |
| #142 | #144 | `25c56e95bd08dafadbf66048a9524aaa9dd65019` | `6d90c25801a4bb0c408b2e04c78f5f3f84f2bbc8` |
| #143 | #145 | `60505cc12a3e647306fbd5129b43eb8c7937924c` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` |
| #145 | #146 | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` |
| #145 | #151 | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` |
| #145 | #153 | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | `612233c317e47e7d2e92ac3ac618d2413bccdf17` |
| #146 | #147 | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` |
| #146 | #149 | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` | `d8c346a355b05d973fae812e50d3456a72837292` |
| #147 | #148 | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` | `a8d099d09a4484faeed051502b823ddda62b1a4f` |
| #147 | #150 | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` | `b9dacb58d86c153eeb3453c30ce6742f2e0963c3` |
| #149 | #154 | `d8c346a355b05d973fae812e50d3456a72837292` | `7cd0150e0975ad2e6972f677758679b70ae93570` |
| #151 | #155 | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | `63c0b55e348c094d8a562bad430770a8174c33d5` |
| #151 | #184 | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | `4fbc20029a04f8d20c99da11c9cf77be0a3736ab` |
| #154 | #156 | `7cd0150e0975ad2e6972f677758679b70ae93570` | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` |
| #155 | #158 | `63c0b55e348c094d8a562bad430770a8174c33d5` | `383362ba42eeb676f552ae54d6d291ef4698f9e2` |
| #156 | #159 | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` | `d369a02aa693da7d4c3e17f53789cdac47fa15ca` |
| #157 | #160 | `6289749d8dbe22c2a8445b8822844ef84a9588ab` | `a39e948635b4472674d4119a404e1d133a26231a` |
| #158 | #162 | `383362ba42eeb676f552ae54d6d291ef4698f9e2` | `8e43d43a263a126e4c80e5abb2db9bbc037a3486` |
| #159 | #161 | `d369a02aa693da7d4c3e17f53789cdac47fa15ca` | `e91152a2096869189b66c3ce3d035576a8538631` |
| #160 | #164 | `a39e948635b4472674d4119a404e1d133a26231a` | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` |
| #160 | #166 | `a39e948635b4472674d4119a404e1d133a26231a` | `e409f576d207fa3fe0871bd7ed972d318be6275b` |
| #161 | #163 | `e91152a2096869189b66c3ce3d035576a8538631` | `d618b2224613af38dab26063f0f2c050eeb29478` |
| #162 | #165 | `8e43d43a263a126e4c80e5abb2db9bbc037a3486` | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` |
| #163 | #170 | `d618b2224613af38dab26063f0f2c050eeb29478` | `932ccf663db70aab91751646b099f7c322ca67a5` |
| #164 | #167 | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` | `a32d3836b08bbe576f63ed01304f33ed7e85799c` |
| #165 | #168 | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` | `305bcf1b879ec9119c9bd766458d62f6afcdc718` |
| #167 | #169 | `a32d3836b08bbe576f63ed01304f33ed7e85799c` | `67b7cd137a21cc68c8887a5def9cf3a862c89392` |
| #168 | #171 | `305bcf1b879ec9119c9bd766458d62f6afcdc718` | `2f2df6371a335d18874d27a89a8c6a78854286ec` |
| #169 | #172 | `67b7cd137a21cc68c8887a5def9cf3a862c89392` | `071df2982f3b40f46e9f274050fc9e8ff7a38ad5` |
| #169 | #173 | `67b7cd137a21cc68c8887a5def9cf3a862c89392` | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` |
| #170 | #175 | `932ccf663db70aab91751646b099f7c322ca67a5` | `c685c57a62b7b89743b0b8cf343421372aafa3e5` |
| #171 | #174 | `2f2df6371a335d18874d27a89a8c6a78854286ec` | `58d814e18870bea2f425633706973740c0d45b31` |
| #172 | #176 | `071df2982f3b40f46e9f274050fc9e8ff7a38ad5` | `67f0ae6cba3b6a40d1d19c3a8ddc15a36e1ba585` |
| #173 | #180 | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` |
| #174 | #178 | `58d814e18870bea2f425633706973740c0d45b31` | `149b6a8f3da2642a5df5cfda58a03fabb9b6a210` |
| #175 | #177 | `c685c57a62b7b89743b0b8cf343421372aafa3e5` | `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730` |
| #177 | #179 | `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730` | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` |
| #178 | #181 | `149b6a8f3da2642a5df5cfda58a03fabb9b6a210` | `f8a771f856b2f704c37f9c22dd1aa183478b35e8` |
| #179 | #183 | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` | `73fe1351c1369ed3dae72b974d8ceb4770aea44c` |
| #180 | #182 | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` | `5fb27698f816505fe0d03dc8adad8edeeca90627` |
| #182 | #185 | `5fb27698f816505fe0d03dc8adad8edeeca90627` | `a2d51392b335a5c448516ba82eae57de7a6af180` |
| #183 | #186 | `73fe1351c1369ed3dae72b974d8ceb4770aea44c` | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` |
| #185 | #190 | `a2d51392b335a5c448516ba82eae57de7a6af180` | `7fb45b6e2774b0514aec9da2c792dcb94b12a0ec` |
| #185 | #197 | `a2d51392b335a5c448516ba82eae57de7a6af180` | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` |
| #186 | #187 | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` | `6f04c9cd97a315e067e3cee4776b1de575094d85` |
| #187 | #191 | `6f04c9cd97a315e067e3cee4776b1de575094d85` | `a0453239972f0fa75cf55272ebfa2f358cd066da` |
| #189 | #193 | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | `3aa758c0a29bda8e5904696fe9193d13efc866f2` |
| #189 | #194 | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | `034a1f59bf47aced920a73681ac1bee592a1cac2` |
| #191 | #192 | `a0453239972f0fa75cf55272ebfa2f358cd066da` | `f94517eeee16bace259c322e8c0813f806b1b330` |
| #192 | #189 | `f94517eeee16bace259c322e8c0813f806b1b330` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` |
| #193 | #195 | `3aa758c0a29bda8e5904696fe9193d13efc866f2` | `784510463a764c9a84f78470fc1a98acd82f9e53` |
| #194 | #196 | `034a1f59bf47aced920a73681ac1bee592a1cac2` | `429ba57b12fcb23fee174f809e9dbb3be470e1e3` |
| #195 | #200 | `784510463a764c9a84f78470fc1a98acd82f9e53` | `af7cf9f1368072fd197b93c005f5ae91a2a1f035` |
| #196 | #198 | `429ba57b12fcb23fee174f809e9dbb3be470e1e3` | `52bf41d5c210fd0e38527561c38e278786300f9f` |
| #198 | #199 | `52bf41d5c210fd0e38527561c38e278786300f9f` | `01e0ff23a8eb95096f45226b77617c51673c1eca` |
| #200 | #201 | `af7cf9f1368072fd197b93c005f5ae91a2a1f035` | `2c09a797ce227d724496b1d83f97e71b7003281c` |
| #201 | #202 | `2c09a797ce227d724496b1d83f97e71b7003281c` | `92dff5cb84a5ca44958d3c92239c972a5d0d5289` |
| #202 | #203 | `92dff5cb84a5ca44958d3c92239c972a5d0d5289` | `4cb47aee4adec521ae3db35aecda437b48948deb` |

The clean release integration PR #188 is separate and based directly on main SHA b714c7a6840ca05a1760b106e3437d2c2667beba. Do not import the backup/export descendants solely because they are in the graph; owner-confirmed build-phase/no-customer-data scope remains in force.


## Fresh exact ancestry recheck — 2026-11-28 17:03 IST

The open-PR REST inventory returned 184 open PRs across two pages. The explicit Worker/Cloudflare/Render/Supabase-tenant/webhook/billing/import-export/privacy/document filter matched 99 PRs. Matching child base SHA to parent head SHA yielded 78 direct dependency edges inside this filtered set. This is a scoped graph count, not a claim that unrelated open PRs have no dependencies.

The Worker branch search returned 61 names. The 11 previously diverged branches were re-compared with main and remain:

| Branch | Ahead | Behind | Exact merge base |
|---|---:|---:|---|
| codex/worker-api-origin-hardening | 2 | 14 | 0cd97f2836372dc1ab495c0718feb73c46d7b749 |
| codex/worker-auth-session-routes | 8 | 7 | c0c2e4ff5eb0769bccf07afb0688b88a7efa70be |
| codex/worker-document-api | 7 | 4 | c48b519249a2c467da38671e75799c68a61b5c56 |
| codex/worker-native-login | 23 | 5 | 844b43e158036f92c7ba70dda871f8fa6e41b03e |
| codex/worker-password-compatibility | 2 | 6 | 9eec0319f74ac692be08160dc9e5e212ae7a3e40 |
| codex/worker-private-document-storage | 7 | 9 | 6213e82fe23ce3970be7962d68431e0f17903bd3 |
| codex/worker-session-store | 3 | 8 | 651b3edc45803db6bd2fff5a0c914da281cb518a |
| codex/worker-settings-api | 3 | 1 | dc1c55e057bad5e3959deab03a0c4fb7a8de751d |
| codex/worker-supabase-tenant-store | 3 | 10 | da13155dd5d87ddb37da4762bd0fc71655c70c1d |
| codex/worker-team-read-routes | 16 | 2 | 12140fa9835e581b6b1420c02e3e6257a7abf3e4 |
| codex/worker-workspace-api | 4 | 3 | a417a537283ea4959e5bf259a9c57b60d063eabd |

The other 50 Worker-named branches were previously compared against the same main SHA and had main as exact merge base (zero behind). No source PR was merged, closed, rebased or force-pushed.

PR #188 remains the only clean integration branch in this cutover effort: main base SHA b714c7a6840ca05a1760b106e3437d2c2667beba; head c8f88d83461d6ab930e0316197dd0a0344c46896; 94 ahead / 0 behind. The new owner setup transaction now includes a prepared Worker session digest and requires session_created=true before the cookie is returned. Tests and PostgreSQL replay remain pending.


## Final integration-head checkpoint — 2026-11-28 17:03 IST

PR #188 is at head 04c1be0312ff6ac37e3f12210f72a928172643de, 96 commits ahead / 0 behind main SHA b714c7a6840ca05a1760b106e3437d2c2667beba. It remains the single main-based Draft integration PR. The four-argument owner bootstrap RPC now includes the prepared Worker session digest; the adapter and auth route require explicit session-persistence confirmation before returning the cookie. These changes are not yet test-executed or PostgreSQL-compiled.

The 11 diverged Worker branches remain excluded. No source PR was merged, closed, rebased or force-pushed.


## Recheck of all 50 main-ancestor Worker branches — 2026-11-28 17:03 IST

Every branch below was compared individually against main at b714c7a6840ca05a1760b106e3437d2c2667beba. All 50 returned ahead with zero commits behind and the exact main SHA as merge base. Ahead counts range from 10 to 623, demonstrating why main ancestry alone is not a safe integration signal.

| Branch | Ahead | Behind |
|---|---:|---:|
| agreement-registry-worker-read-api-20261128 | 368 | 0 |
| agreement-ui-export-worker-20261128 | 400 | 0 |
| ai-worker-legacy-fallback-guard-20261127 | 346 | 0 |
| candidate-consent-ledger-worker-parity-20261128 | 496 | 0 |
| cashfree-contract-fix-on-worker-route-chain-20261128 | 361 | 0 |
| core-ats-crm-on-worker-platform-20261127 | 210 | 0 |
| data-portability-worker-import-export-20261128-r1 | 623 | 0 |
| exhaustive-worker-route-parity-and-tenant-inventory-20261127 | 205 | 0 |
| finance-registry-worker-read-api-20261127 | 331 | 0 |
| fix-worker-route-parity-test-20261127 | 206 | 0 |
| integrations-role-catalog-worker-20261128 | 614 | 0 |
| interview-registry-ui-worker-pagination-20261128 | 280 | 0 |
| open-api-webhooks-worker-foundation-20261128 | 610 | 0 |
| partner-registry-worker-read-api-20261127 | 261 | 0 |
| privacy-request-worker-api-20261128 | 499 | 0 |
| public-api-webhooks-worker-20261128 | 499 | 0 |
| register-ai-credit-admin-adjustment-worker-route-20261128-r11 | 446 | 0 |
| submission-pipeline-registry-worker-read-20261128 | 407 | 0 |
| submission-pipeline-ui-worker-pagination-20261128 | 419 | 0 |
| tenant-scoped-worker-login-throttle | 150 | 0 |
| vendor-payout-worker-integration-20261127 | 293 | 0 |
| verify-worker-session-response-identity | 160 | 0 |
| wire-ai-credit-reservation-worker-flow | 229 | 0 |
| worker-ai-billing-native-integration-20261127-r2 | 241 | 0 |
| worker-ai-billing-native-integration-20261127 | 313 | 0 |
| worker-ai-billing-rpc-routes-20261127 | 291 | 0 |
| worker-ai-consent-grant-withdraw-20261128-r1 | 493 | 0 |
| worker-ai-credit-ledger-adjustment | 117 | 0 |
| worker-ai-entitlements-consent-integration-20261127 | 286 | 0 |
| worker-ai-resume-text-extraction-20261128-r1 | 488 | 0 |
| worker-backup-ledger-integrity | 116 | 0 |
| worker-backup-restore | 109 | 0 |
| worker-billing-lifecycle-cashfree-sandbox-20261127 | 295 | 0 |
| worker-billing-lifecycle-integrated-20261128 | 413 | 0 |
| worker-billing-read-api | 10 | 0 |
| worker-billing-route-registration-20261128-r1 | 356 | 0 |
| worker-concurrent-tenant-context-regression | 144 | 0 |
| worker-cross-tenant-store-session-tests | 118 | 0 |
| worker-cutover-integration-main-20261128-r11 | 119 | 0 |
| worker-gemini-model-discovery-20261128-r12 | 474 | 0 |
| worker-native-ai-gemini-reservations-20261127 | 261 | 0 |
| worker-native-fallback-guard-and-ai-route-registry-20261127 | 247 | 0 |
| worker-no-fallback-rollback-contract | 117 | 0 |
| worker-platform-admin-readonly-readiness-20261127 | 201 | 0 |
| worker-preview-config-validation | 138 | 0 |
| worker-preview-tenant-isolation-guard | 117 | 0 |
| worker-request-scoped-tenant-selector | 141 | 0 |
| worker-route-config-fail-closed | 127 | 0 |
| worker-route-method-fail-closed-20261128-r11 | 442 | 0 |
| worker-streaming-json-body-limits-20261128-r11 | 458 | 0 |

The 11 diverged branch merge bases and ahead/behind counts are recorded in the preceding section. Total remains 61 Worker-named branches.


## Final code-head syntax checkpoint — 2026-11-28 17:03 IST

Last code commit f44a085543cacd153656273f818d94b824c32023 is 99 commits ahead and zero behind main. All 27 modified Worker/Node JavaScript source and test files passed syntax-only V8 parsing after module import/export declarations were removed. The tenantStore adapter test syntax issue was fixed before this parse. No test suite, build, lint or PostgreSQL execution is claimed.


## Fresh complete open-PR ancestry scan — 2026-11-28 18:00 IST

The GitHub REST open-pull-request listing returned 186 open PRs across two pages (100 + 86). Filtering titles and bodies for Worker, Cloudflare, Render, webhook, billing, Cashfree, tenant, import/export, privacy and document scope identified 183 relevant PRs. Matching each relevant PR's exact `base.sha` to another open PR's exact `head.sha` produced 160 parent edges and 23 roots. This is a direct SHA match, not a branch-name guess.

Key exact dependency paths:

- Platform / Worker foundation: `#139 → #141 → #142 → #143 → #145 → #146 → #149 → #154 → #156 → #159 → #161 → #163 → #170 → #175 → #177 → #179 → #183 → #186 → #187`.
- Public API / webhook / registry: `#187 → #191 → #192 → #189 → #193 → #195 → #200 → #201 → #202 → #203 → #205`.
- Admin import/export: `#187 → #191 → #192 → #189 → #194 → #196 → #198 → #199 → #204 → #206`.
- Core ATS / privacy: `#139 → #141 → #142 → #143 → #145 → #151 → #155 → #158 → #162 → #165 → #168 → #171 → #174 → #178 → #181`; #151 also has child #184.
- AI: `#139 → #157 → #160 → #164 → #167 → #169 → #173 → #180 → #182 → #185 → #197`; separate billing hardening path `#169 → #172 → #176`.

PR #188 is an independent root: base `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba`. It is not an ancestry child of #177/#183/#186; the compatible #177/#179 team mutation changes are selectively ported into #188 with explicit reconciliation rather than a blind merge.

All 61 Worker-named branches were compared against the same main SHA: 50 returned main as exact merge base with zero behind; 11 returned non-main merge bases and nonzero behind counts. The 11 diverged branch names and exact ahead/behind values remain in the table above. PR #188's latest head must be refreshed from the live PR metadata after the final commit; its branch remains zero behind main.


## Final exact branch-head refresh — 2026-11-28

- The live PR #188 metadata confirms base `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba`, head `a18ad1ad706de03450ea573b896bae6ace3a2da2`, 119 commits ahead and zero behind. The PR is open, Draft and GitHub reports mergeable=true.
- All 61 Worker-named branch refs were re-compared to the same main SHA: 50 exact main-ancestor / zero-behind; 11 diverged. The 11 diverged ahead/behind values remain in the earlier table.
- The complete open-PR REST listing contains 186 open PRs; 183 match the broad Worker/Cloudflare/Render/integration scope. Exact base-SHA to head-SHA matches form 160 parent edges and 23 roots. PR #188 is a separate main-based root; #177/#179 changes were ported selectively, not merged by ancestry.
- Latest automatic PR checks for head `2f8aa4f5...` are RecruitOS CI run #495 and Quality checks #1094; both failed. Job-log downloads returned `BlobNotFound` 404 and job-step arrays were empty, so the failure cause is unknown. No rerun or manual dispatch was made.


## Final status refresh — 2026-11-28 18:15 IST

- PR #188 current head `a18ad1ad706de03450ea573b896bae6ace3a2da2`; 119 ahead / 0 behind exact main SHA; 36 files, 4,311 additions, 256 deletions; open Draft, mergeable=true.
- Latest automatic PR checks are RecruitOS CI #495 and Quality checks #1094; both failed. Job logs return BlobNotFound 404 and job steps are empty. Root cause unknown; no manual retry/dispatch.
- Atomic team mutations from #177/#179 are selectively ported; #188 remains a separate main-based root. The migration is source-only and tests are authored but unexecuted.


## Fresh exact ancestry audit — 2026-11-28 19:01 IST

A fresh GitHub REST read returned 189 open repository PRs. The explicit Worker/Cloudflare/Render title-or-branch seed set contains 80 PRs. Following exact `base.sha === parent.head.sha` relationships through open PRs yields a 114-PR transitive dependency closure, 104 exact parent edges and 10 dependency roots. PR #188 is an independent root directly on main. New descendants include #208 (parent #206) and #209 (parent #197).

Verified current dependency paths include:

- Core ATS Placement Registry: #145 → #151.
- Platform team/settings/workspace/public API: #175 → #177 → #179 → #183 → #186 → #187 → #191 → #192 → #189 → #193 → #195 → #200 → #201 → #202 → #203 → #205 → #207.
- Admin import/export: #189 → #194 → #196 → #198 → #199 → #204 → #206 → #208.
- AI consent retry: #185 → #197 → #209.
- AI/Billing chain: #139 → #157 → #160 → #164 → #167 → #169 → #172 → #176, with parallel #169 → #173 → #180 → #182 → #185 → #197.

All 61 Worker-named branches were compared against exact `main` in batches. Fifty have `main` as the exact merge base and zero commits behind; 11 are diverged and remain excluded from blind integration:

| Diverged branch | Ahead | Behind | Exact merge base |
|---|---:|---:|---|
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

The other 50 Worker branches are main ancestors but have long inherited histories (ahead counts from 10 to 623). Main ancestry alone is not a reason to cherry-pick or merge a stacked branch. Exact SHA relationships, overlap and release gates still govern selective integration. No source PR was closed, rebased, force-pushed or merged.


## Run 11 superseding broad-scope audit — 2026-11-28 20:12 IST

A fresh two-page GitHub REST read returned **191 open repository PRs**. A broader Worker/cutover/API dependency filter (title or head/base branch containing Worker, Cloudflare, Render, cutover, webhook, billing/Cashfree, tenant, privacy, documents, imports/exports, migration, backup, Platform Admin or session terms) matched **149 PRs**. Exact SHA matching within that filtered set produced **131 parent-head dependency edges and 18 dependency roots**. PR #188 remains an independent root directly based on main.

This broader filter is intentionally wider than the earlier 80 direct seed PRs / 114-PR transitive closure recorded above; the counts are not directly comparable because the filter scope changed. The exact branch-level ancestry classification is unchanged: all 61 Worker-named branches were compared individually against main SHA `b714c7a6840ca05a1760b106e3437d2c2667beba`; 50 have that exact merge base and zero commits behind, while the same 11 diverged branches listed above remain excluded from blind integration.

Current integration PR #188:
- Head: `73f7445809453b95c8c00212c9f88618d02ad148`
- 128 commits ahead / 0 behind
- 40 changed files
- 5,333 additions / 284 deletions
- Open, Draft, GitHub mergeable = true

Selective integration now includes atomic team, settings and workspace/audit mutations plus atomic owner/session bootstrap. Public API/webhook, AI/Billing, Platform Admin, import/export and Placement Registry dependencies remain separately owned and require method/handler reconciliation before integration. No source PR was closed, force-pushed, rebased or merged.


## Run 11 runtime-code head and document blocker — 2026-11-28

The latest deployed application-code snapshot for PR #188 is `7bb941cddb8af3f3bf966e164c4604e0388c57ff`. Subsequent PR commits are documentation-only. The isolated RecruitOS preview deployment is recorded in the route-parity inventory above; it has synthetic bindings and no production data/secrets. Workers.dev HTTP requests are blocked with platform 403 before Worker execution, so no runtime route result is claimed.

The five native route families now fail closed when the tenant users store is missing. Auth setup can bootstrap an absent users store through the atomic owner/session RPC; login/session, Team, Workspace, Settings and Documents do not silently proxy on this condition.

A remaining document-specific integration blocker was found in the exact source: `documentRoutes.js` still separates generic `writeStore('documents')` calls from `persistAudit` and coordinates external private-file writes/deletes. PR #62 adds strict retention-date validation and a consent-withdrawal batch review endpoint; PR #64 makes that specific batch update atomic through `recruitos_update_documents_with_audit`, but does not make generic document create/replace/delete/retention operations atomic. PRs #127/#130/#133 are primarily backup/restore staged-file compensation and private-file tenant-prefix/RLS evidence, not direct fixes to the generic document CRUD handler. Keep the Documents flag off until a general document metadata+audit transaction and explicit staged-file compensation/recovery contract are implemented and tested; track the backup/restore chain separately. All source PRs remain open and unmerged.




## Fresh complete ancestry audit — 2026-11-28 20:23 IST (corrected full branch pagination)

This snapshot was rebuilt from both pages of the open-PR REST collection and all three populated repository branch pages. The branch-name search separately returned the same 61 Worker-named branches. The earlier 20:23 appendix attempt used only the first 100 alphabetical branch records; this corrected appendix replaces that incomplete branch table.

- Open PRs enumerated: **192** (100 + 92).
- Broad Worker/Cloudflare/Render/tenant/billing/Cashfree/webhook/import/export/privacy/document scope: **190 PRs**.
- Exact parent edges: **167**, where a child's base SHA exactly equals an open PR head SHA (parent lookup uses all open PRs, including the two outside the broad filter).
- Dependency roots in the scoped set: **23**. PR #188 is an independent direct-main root.
- Worker-named branches: **61**; all 61 were individually compared against main SHA `b714c7a6840ca05a1760b106e3437d2c2667beba`. **50** have exact main merge-base / zero behind; **11** are diverged.

### Main-ancestor Worker branches

Each branch below returned exact merge base `b714c7a6840ca05a1760b106e3437d2c2667beba` and zero commits behind main. Ahead counts are informational only; long ahead counts are stacked history, not mergeability evidence.

| Branch | Ahead | Behind | Exact merge base |
|---|---:|---:|---|
| `codex/agreement-registry-worker-read-api-20261128` | 368 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/agreement-ui-export-worker-20261128` | 400 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/ai-worker-legacy-fallback-guard-20261127` | 346 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/candidate-consent-ledger-worker-parity-20261128` | 496 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/cashfree-contract-fix-on-worker-route-chain-20261128` | 361 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/core-ats-crm-on-worker-platform-20261127` | 210 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/data-portability-worker-import-export-20261128-r1` | 623 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` | 205 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/finance-registry-worker-read-api-20261127` | 331 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/fix-worker-route-parity-test-20261127` | 206 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/integrations-role-catalog-worker-20261128` | 614 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/interview-registry-ui-worker-pagination-20261128` | 280 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/open-api-webhooks-worker-foundation-20261128` | 610 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/partner-registry-worker-read-api-20261127` | 261 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/privacy-request-worker-api-20261128` | 499 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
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
| `codex/worker-cutover-integration-main-20261128-r11` | moving (see PR #188) | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-gemini-model-discovery-20261128-r12` | 474 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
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

### Diverged Worker branches — do not fast-forward or cherry-pick blindly

| Branch | Ahead | Behind | Exact merge base |
|---|---:|---:|---|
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

### Exact PR ancestry ledger

The parent column is populated only when a current open PR head SHA exactly matches the child's base SHA. `unmatched/external` means no current open PR head matched that base; it is not an inferred dependency. PR #188 is listed separately below because its head moves as this ledger commit is added.

| PR | Exact parent | Base ref | Base SHA | Head ref | Head SHA |
|---:|---|---|---|---|---|
| [#212](https://github.com/recruitosapp-collab/RecruitOS/pull/212) | #210 | `codex/public-api-partner-workspace-read-20261128` | `50ecc5d4450acbc6cbe1f5798a22dae47ca68fb0` | `codex/public-api-partner-detail-read-20261128` | `76d3b3c36237aa8826ab1645a5477afd773c0917` |
| [#211](https://github.com/recruitosapp-collab/RecruitOS/pull/211) | #208 | `codex/data-migration-source-manifest-idempotency-20261128-r4` | `3da056aecdc3e2729139970743168b94d48e4960` | `codex/data-migration-database-manifest-guard-20261128-r5` | `efc91bf9074c755b54d17ecbe52864444a92cb25` |
| [#210](https://github.com/recruitosapp-collab/RecruitOS/pull/210) | #207 | `codex/public-api-submission-registry-read-20261128` | `d1e020e53c1baafb2ca3abb9ed944034962b0c93` | `codex/public-api-partner-workspace-read-20261128` | `50ecc5d4450acbc6cbe1f5798a22dae47ca68fb0` |
| [#209](https://github.com/recruitosapp-collab/RecruitOS/pull/209) | #197 | `codex/worker-ai-consent-grant-withdraw-20261128-r1` | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` | `codex/ai-consent-ui-idempotency-20261128-r1` | `e48a342ccee5c31dfabe1921f93a0799569ae955` |
| [#208](https://github.com/recruitosapp-collab/RecruitOS/pull/208) | #206 | `codex/data-migration-serialized-reconcile-20261128-r3` | `a2dac3358301df4fd4d240a951ba7fa386a5d8d4` | `codex/data-migration-source-manifest-idempotency-20261128-r4` | `3da056aecdc3e2729139970743168b94d48e4960` |
| [#207](https://github.com/recruitosapp-collab/RecruitOS/pull/207) | #205 | `codex/public-api-client-registry-read-20261128` | `1060ab515f247cc6512bbf3ea97116c713dee0fd` | `codex/public-api-submission-registry-read-20261128` | `d1e020e53c1baafb2ca3abb9ed944034962b0c93` |
| [#206](https://github.com/recruitosapp-collab/RecruitOS/pull/206) | #204 | `codex/data-migration-ambiguous-commit-recovery-20261128-r2` | `8f54d40522c63dd8499e62f79c35c4a73b502363` | `codex/data-migration-serialized-reconcile-20261128-r3` | `a2dac3358301df4fd4d240a951ba7fa386a5d8d4` |
| [#205](https://github.com/recruitosapp-collab/RecruitOS/pull/205) | #203 | `codex/public-api-normalized-finance-agreement-reads-20261128` | `4cb47aee4adec521ae3db35aecda437b48948deb` | `codex/public-api-client-registry-read-20261128` | `1060ab515f247cc6512bbf3ea97116c713dee0fd` |
| [#204](https://github.com/recruitosapp-collab/RecruitOS/pull/204) | #199 | `codex/data-migration-attachment-preview-authorization-20261128-r1` | `01e0ff23a8eb95096f45226b77617c51673c1eca` | `codex/data-migration-ambiguous-commit-recovery-20261128-r2` | `8f54d40522c63dd8499e62f79c35c4a73b502363` |
| [#203](https://github.com/recruitosapp-collab/RecruitOS/pull/203) | #202 | `codex/public-api-normalized-ats-reads-20261128` | `92dff5cb84a5ca44958d3c92239c972a5d0d5289` | `codex/public-api-normalized-finance-agreement-reads-20261128` | `4cb47aee4adec521ae3db35aecda437b48948deb` |
| [#202](https://github.com/recruitosapp-collab/RecruitOS/pull/202) | #201 | `codex/webhook-receiver-transactional-inbox-20261128` | `2c09a797ce227d724496b1d83f97e71b7003281c` | `codex/public-api-normalized-ats-reads-20261128` | `92dff5cb84a5ca44958d3c92239c972a5d0d5289` |
| [#201](https://github.com/recruitosapp-collab/RecruitOS/pull/201) | #200 | `codex/webhook-node-receiver-reference-20261128` | `af7cf9f1368072fd197b93c005f5ae91a2a1f035` | `codex/webhook-receiver-transactional-inbox-20261128` | `2c09a797ce227d724496b1d83f97e71b7003281c` |
| [#200](https://github.com/recruitosapp-collab/RecruitOS/pull/200) | #195 | `codex/webhook-egress-allowlist-20261128` | `784510463a764c9a84f78470fc1a98acd82f9e53` | `codex/webhook-node-receiver-reference-20261128` | `af7cf9f1368072fd197b93c005f5ae91a2a1f035` |
| [#199](https://github.com/recruitosapp-collab/RecruitOS/pull/199) | #198 | `codex/data-migration-chunk-context-aad-20261128-r1` | `52bf41d5c210fd0e38527561c38e278786300f9f` | `codex/data-migration-attachment-preview-authorization-20261128-r1` | `01e0ff23a8eb95096f45226b77617c51673c1eca` |
| [#198](https://github.com/recruitosapp-collab/RecruitOS/pull/198) | #196 | `codex/data-migration-xlsx-bounded-decompression-20261128-r1` | `429ba57b12fcb23fee174f809e9dbb3be470e1e3` | `codex/data-migration-chunk-context-aad-20261128-r1` | `52bf41d5c210fd0e38527561c38e278786300f9f` |
| [#197](https://github.com/recruitosapp-collab/RecruitOS/pull/197) | #185 | `codex/worker-ai-resume-text-extraction-20261128-r1` | `a2d51392b335a5c448516ba82eae57de7a6af180` | `codex/worker-ai-consent-grant-withdraw-20261128-r1` | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` |
| [#196](https://github.com/recruitosapp-collab/RecruitOS/pull/196) | #194 | `codex/integrations-data-migration-foundation-20261128-r1` | `034a1f59bf47aced920a73681ac1bee592a1cac2` | `codex/data-migration-xlsx-bounded-decompression-20261128-r1` | `429ba57b12fcb23fee174f809e9dbb3be470e1e3` |
| [#195](https://github.com/recruitosapp-collab/RecruitOS/pull/195) | #193 | `codex/public-api-validation-contracts-20261128` | `3aa758c0a29bda8e5904696fe9193d13efc866f2` | `codex/webhook-egress-allowlist-20261128` | `784510463a764c9a84f78470fc1a98acd82f9e53` |
| [#194](https://github.com/recruitosapp-collab/RecruitOS/pull/194) | #189 | `codex/admin-integrations-ui-20261128` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | `codex/integrations-data-migration-foundation-20261128-r1` | `034a1f59bf47aced920a73681ac1bee592a1cac2` |
| [#193](https://github.com/recruitosapp-collab/RecruitOS/pull/193) | #189 | `codex/admin-integrations-ui-20261128` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | `codex/public-api-validation-contracts-20261128` | `3aa758c0a29bda8e5904696fe9193d13efc866f2` |
| [#192](https://github.com/recruitosapp-collab/RecruitOS/pull/192) | #191 | `codex/public-api-no-legacy-proxy-guard-20261128` | `a0453239972f0fa75cf55272ebfa2f358cd066da` | `codex/integrations-role-catalog-worker-20261128` | `f94517eeee16bace259c322e8c0813f806b1b330` |
| [#191](https://github.com/recruitosapp-collab/RecruitOS/pull/191) | #187 | `codex/open-api-webhooks-worker-foundation-20261128` | `6f04c9cd97a315e067e3cee4776b1de575094d85` | `codex/public-api-no-legacy-proxy-guard-20261128` | `a0453239972f0fa75cf55272ebfa2f358cd066da` |
| [#190](https://github.com/recruitosapp-collab/RecruitOS/pull/190) | #185 | `codex/worker-ai-resume-text-extraction-20261128-r1` | `a2d51392b335a5c448516ba82eae57de7a6af180` | `codex/data-migration-jobs-foundation-20261128-r1` | `7fb45b6e2774b0514aec9da2c792dcb94b12a0ec` |
| [#189](https://github.com/recruitosapp-collab/RecruitOS/pull/189) | #192 | `codex/integrations-role-catalog-worker-20261128` | `f94517eeee16bace259c322e8c0813f806b1b330` | `codex/admin-integrations-ui-20261128` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` |
| [#187](https://github.com/recruitosapp-collab/RecruitOS/pull/187) | #186 | `codex/atomic-workspace-store-audit-20261128-r11` | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` | `codex/open-api-webhooks-worker-foundation-20261128` | `6f04c9cd97a315e067e3cee4776b1de575094d85` |
| [#186](https://github.com/recruitosapp-collab/RecruitOS/pull/186) | #183 | `codex/atomic-settings-store-audit-20261128-r11` | `73fe1351c1369ed3dae72b974d8ceb4770aea44c` | `codex/atomic-workspace-store-audit-20261128-r11` | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` |
| [#185](https://github.com/recruitosapp-collab/RecruitOS/pull/185) | #182 | `codex/worker-gemini-model-discovery-20261128-r12` | `5fb27698f816505fe0d03dc8adad8edeeca90627` | `codex/worker-ai-resume-text-extraction-20261128-r1` | `a2d51392b335a5c448516ba82eae57de7a6af180` |
| [#184](https://github.com/recruitosapp-collab/RecruitOS/pull/184) | #151 | `codex/placement-registry-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | `codex/interview-registry-ui-worker-pagination-20261128` | `4fbc20029a04f8d20c99da11c9cf77be0a3736ab` |
| [#183](https://github.com/recruitosapp-collab/RecruitOS/pull/183) | #179 | `codex/team-api-strict-boolean-validation-20261128-r11` | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` | `codex/atomic-settings-store-audit-20261128-r11` | `73fe1351c1369ed3dae72b974d8ceb4770aea44c` |
| [#182](https://github.com/recruitosapp-collab/RecruitOS/pull/182) | #180 | `codex/ai-credit-adjustment-ui-contract-20261128-r1` | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` | `codex/worker-gemini-model-discovery-20261128-r12` | `5fb27698f816505fe0d03dc8adad8edeeca90627` |
| [#181](https://github.com/recruitosapp-collab/RecruitOS/pull/181) | #178 | `codex/candidate-duplicate-phone-review-20261128` | `149b6a8f3da2642a5df5cfda58a03fabb9b6a210` | `codex/privacy-request-worker-api-20261128` | `f8a771f856b2f704c37f9c22dd1aa183478b35e8` |
| [#180](https://github.com/recruitosapp-collab/RecruitOS/pull/180) | #173 | `codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11` | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` | `codex/ai-credit-adjustment-ui-contract-20261128-r1` | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` |
| [#179](https://github.com/recruitosapp-collab/RecruitOS/pull/179) | #177 | `codex/atomic-team-store-audit-20261128-r11` | `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730` | `codex/team-api-strict-boolean-validation-20261128-r11` | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` |
| [#178](https://github.com/recruitosapp-collab/RecruitOS/pull/178) | #174 | `codex/submission-pipeline-ui-worker-pagination-20261128` | `58d814e18870bea2f425633706973740c0d45b31` | `codex/candidate-duplicate-phone-review-20261128` | `149b6a8f3da2642a5df5cfda58a03fabb9b6a210` |
| [#177](https://github.com/recruitosapp-collab/RecruitOS/pull/177) | #175 | `codex/worker-streaming-json-body-limits-20261128-r11` | `c685c57a62b7b89743b0b8cf343421372aafa3e5` | `codex/atomic-team-store-audit-20261128-r11` | `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730` |
| [#176](https://github.com/recruitosapp-collab/RecruitOS/pull/176) | #172 | `codex/cashfree-ai-credit-topups-20261128-r1` | `071df2982f3b40f46e9f274050fc9e8ff7a38ad5` | `codex/cashfree-webhook-raw-byte-verification-20261128` | `67f0ae6cba3b6a40d1d19c3a8ddc15a36e1ba585` |
| [#175](https://github.com/recruitosapp-collab/RecruitOS/pull/175) | #170 | `codex/worker-route-method-fail-closed-20261128-r11` | `932ccf663db70aab91751646b099f7c322ca67a5` | `codex/worker-streaming-json-body-limits-20261128-r11` | `c685c57a62b7b89743b0b8cf343421372aafa3e5` |
| [#174](https://github.com/recruitosapp-collab/RecruitOS/pull/174) | #171 | `codex/submission-pipeline-registry-worker-read-20261128` | `2f2df6371a335d18874d27a89a8c6a78854286ec` | `codex/submission-pipeline-ui-worker-pagination-20261128` | `58d814e18870bea2f425633706973740c0d45b31` |
| [#173](https://github.com/recruitosapp-collab/RecruitOS/pull/173) | #169 | `codex/ai-credit-fifo-admin-adjustments-20261128-r1` | `67b7cd137a21cc68c8887a5def9cf3a862c89392` | `codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11` | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` |
| [#172](https://github.com/recruitosapp-collab/RecruitOS/pull/172) | #169 | `codex/ai-credit-fifo-admin-adjustments-20261128-r1` | `67b7cd137a21cc68c8887a5def9cf3a862c89392` | `codex/cashfree-ai-credit-topups-20261128-r1` | `071df2982f3b40f46e9f274050fc9e8ff7a38ad5` |
| [#171](https://github.com/recruitosapp-collab/RecruitOS/pull/171) | #168 | `codex/agreement-ui-export-worker-20261128` | `305bcf1b879ec9119c9bd766458d62f6afcdc718` | `codex/submission-pipeline-registry-worker-read-20261128` | `2f2df6371a335d18874d27a89a8c6a78854286ec` |
| [#170](https://github.com/recruitosapp-collab/RecruitOS/pull/170) | #163 | `codex/fix-platform-admin-controls-migration-sql-20261128` | `d618b2224613af38dab26063f0f2c050eeb29478` | `codex/worker-route-method-fail-closed-20261128-r11` | `932ccf663db70aab91751646b099f7c322ca67a5` |
| [#169](https://github.com/recruitosapp-collab/RecruitOS/pull/169) | #167 | `codex/cashfree-contract-fix-on-worker-route-chain-20261128` | `a32d3836b08bbe576f63ed01304f33ed7e85799c` | `codex/ai-credit-fifo-admin-adjustments-20261128-r1` | `67b7cd137a21cc68c8887a5def9cf3a862c89392` |
| [#168](https://github.com/recruitosapp-collab/RecruitOS/pull/168) | #165 | `codex/agreement-registry-worker-read-api-20261128` | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` | `codex/agreement-ui-export-worker-20261128` | `305bcf1b879ec9119c9bd766458d62f6afcdc718` |
| [#167](https://github.com/recruitosapp-collab/RecruitOS/pull/167) | #164 | `codex/worker-billing-route-registration-20261128-r1` | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` | `codex/cashfree-contract-fix-on-worker-route-chain-20261128` | `a32d3836b08bbe576f63ed01304f33ed7e85799c` |
| [#166](https://github.com/recruitosapp-collab/RecruitOS/pull/166) | #160 | `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | `a39e948635b4472674d4119a404e1d133a26231a` | `codex/cashfree-webhook-contract-fix-20261128` | `e409f576d207fa3fe0871bd7ed972d318be6275b` |
| [#165](https://github.com/recruitosapp-collab/RecruitOS/pull/165) | #162 | `codex/finance-register-ui-server-pagination-20261128` | `8e43d43a263a126e4c80e5abb2db9bbc037a3486` | `codex/agreement-registry-worker-read-api-20261128` | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` |
| [#164](https://github.com/recruitosapp-collab/RecruitOS/pull/164) | #160 | `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | `a39e948635b4472674d4119a404e1d133a26231a` | `codex/worker-billing-route-registration-20261128-r1` | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` |
| [#163](https://github.com/recruitosapp-collab/RecruitOS/pull/163) | #161 | `codex/platform-admin-atomic-controls-rpc-20261128-r11` | `e91152a2096869189b66c3ce3d035576a8538631` | `codex/fix-platform-admin-controls-migration-sql-20261128` | `d618b2224613af38dab26063f0f2c050eeb29478` |
| [#162](https://github.com/recruitosapp-collab/RecruitOS/pull/162) | #158 | `codex/finance-registry-worker-read-api-20261127` | `383362ba42eeb676f552ae54d6d291ef4698f9e2` | `codex/finance-register-ui-server-pagination-20261128` | `8e43d43a263a126e4c80e5abb2db9bbc037a3486` |
| [#161](https://github.com/recruitosapp-collab/RecruitOS/pull/161) | #159 | `codex/platform-admin-readonly-details-and-authorization-20261127` | `d369a02aa693da7d4c3e17f53789cdac47fa15ca` | `codex/platform-admin-atomic-controls-rpc-20261128-r11` | `e91152a2096869189b66c3ce3d035576a8538631` |
| [#160](https://github.com/recruitosapp-collab/RecruitOS/pull/160) | #157 | `codex/worker-ai-billing-native-integration-20261127-r2` | `6289749d8dbe22c2a8445b8822844ef84a9588ab` | `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | `a39e948635b4472674d4119a404e1d133a26231a` |
| [#159](https://github.com/recruitosapp-collab/RecruitOS/pull/159) | #156 | `codex/ai-worker-legacy-fallback-guard-20261127` | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` | `codex/platform-admin-readonly-details-and-authorization-20261127` | `d369a02aa693da7d4c3e17f53789cdac47fa15ca` |
| [#158](https://github.com/recruitosapp-collab/RecruitOS/pull/158) | #155 | `codex/vendor-payout-worker-integration-20261127` | `63c0b55e348c094d8a562bad430770a8174c33d5` | `codex/finance-registry-worker-read-api-20261127` | `383362ba42eeb676f552ae54d6d291ef4698f9e2` |
| [#157](https://github.com/recruitosapp-collab/RecruitOS/pull/157) | #139 | `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | `codex/worker-ai-billing-native-integration-20261127-r2` | `6289749d8dbe22c2a8445b8822844ef84a9588ab` |
| [#156](https://github.com/recruitosapp-collab/RecruitOS/pull/156) | #154 | `codex/worker-ai-billing-native-integration-20261127` | `7cd0150e0975ad2e6972f677758679b70ae93570` | `codex/ai-worker-legacy-fallback-guard-20261127` | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` |
| [#155](https://github.com/recruitosapp-collab/RecruitOS/pull/155) | #151 | `codex/placement-registry-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | `codex/vendor-payout-worker-integration-20261127` | `63c0b55e348c094d8a562bad430770a8174c33d5` |
| [#154](https://github.com/recruitosapp-collab/RecruitOS/pull/154) | #149 | `codex/backup-export-quiescence-budget-20261127` | `d8c346a355b05d973fae812e50d3456a72837292` | `codex/worker-ai-billing-native-integration-20261127` | `7cd0150e0975ad2e6972f677758679b70ae93570` |
| [#153](https://github.com/recruitosapp-collab/RecruitOS/pull/153) | #145 | `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | `codex/worker-native-fallback-guard-and-ai-route-registry-20261127` | `612233c317e47e7d2e92ac3ac618d2413bccdf17` |
| [#152](https://github.com/recruitosapp-collab/RecruitOS/pull/152) | #139 | `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | `codex/worker-ai-entitlements-consent-integration-20261127` | `fe28e94349224ed4bdc95d40f8a75da78ba862ed` |
| [#151](https://github.com/recruitosapp-collab/RecruitOS/pull/151) | #145 | `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | `codex/placement-registry-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` |
| [#150](https://github.com/recruitosapp-collab/RecruitOS/pull/150) | #147 | `codex/render-backup-source-attestation-20261127` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` | `codex/render-backup-local-source-completeness-20261127` | `b9dacb58d86c153eeb3453c30ce6742f2e0963c3` |
| [#149](https://github.com/recruitosapp-collab/RecruitOS/pull/149) | #146 | `codex/encrypted-tenant-backup-export-20261127-v2` | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` | `codex/backup-export-quiescence-budget-20261127` | `d8c346a355b05d973fae812e50d3456a72837292` |
| [#148](https://github.com/recruitosapp-collab/RecruitOS/pull/148) | #147 | `codex/render-backup-source-attestation-20261127` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` | `codex/render-backup-read-budget-and-scope-20261127` | `a8d099d09a4484faeed051502b823ddda62b1a4f` |
| [#147](https://github.com/recruitosapp-collab/RecruitOS/pull/147) | #146 | `codex/encrypted-tenant-backup-export-20261127-v2` | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` | `codex/render-backup-source-attestation-20261127` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` |
| [#146](https://github.com/recruitosapp-collab/RecruitOS/pull/146) | #145 | `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | `codex/encrypted-tenant-backup-export-20261127-v2` | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` |
| [#145](https://github.com/recruitosapp-collab/RecruitOS/pull/145) | #143 | `codex/core-ats-crm-on-worker-platform-20261127` | `60505cc12a3e647306fbd5129b43eb8c7937924c` | `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` |
| [#144](https://github.com/recruitosapp-collab/RecruitOS/pull/144) | #142 | `codex/fix-worker-route-parity-test-20261127` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` | `codex/render-tenant-binding-safe-check-20261127` | `6d90c25801a4bb0c408b2e04c78f5f3f84f2bbc8` |
| [#143](https://github.com/recruitosapp-collab/RecruitOS/pull/143) | #142 | `codex/fix-worker-route-parity-test-20261127` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` | `codex/core-ats-crm-on-worker-platform-20261127` | `60505cc12a3e647306fbd5129b43eb8c7937924c` |
| [#142](https://github.com/recruitosapp-collab/RecruitOS/pull/142) | #141 | `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` | `46c80bc5bc8f57094828d7510904557478f1ae2f` | `codex/fix-worker-route-parity-test-20261127` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` |
| [#141](https://github.com/recruitosapp-collab/RecruitOS/pull/141) | #139 | `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` | `46c80bc5bc8f57094828d7510904557478f1ae2f` |
| [#140](https://github.com/recruitosapp-collab/RecruitOS/pull/140) | #115 | `codex/recruitos-consolidation-2026-11-27` | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | `codex/cloudflare-route-parity-data-inventory-20261127` | `96ae3925b655a86c0202a6b16492080f35c10c74` |
| [#139](https://github.com/recruitosapp-collab/RecruitOS/pull/139) | #133 | `codex/private-file-tenant-prefix-isolation-20261127` | `66567bff750374e6bfe1b41a3bd7c75edf8188a0` | `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` |
| [#138](https://github.com/recruitosapp-collab/RecruitOS/pull/138) | #128 | `codex/requirements-registry-read-api-20261127` | `82634100d50f701462e04e3b4a5c65b00675ccb8` | `codex/candidate-registry-pipeline-reconciliation-20261127` | `5dab7f4edfc8ab76df3a2ab700d57aa4e854673c` |
| [#137](https://github.com/recruitosapp-collab/RecruitOS/pull/137) | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/cloudflare-api-health-endpoint-20261127` | `984b516f1e0fef8dc13ca75ec1147c6dccb1b2fa` |
| [#136](https://github.com/recruitosapp-collab/RecruitOS/pull/136) | #132 | `codex/ai-credit-ledger-fail-closed-20261127` | `4dab20f1e48ce8e783a76246e1bb6eae2e7665f3` | `codex/worker-native-ai-gemini-reservations-20261127` | `656d07ef7e7c267840f679160dde4e740d042a1b` |
| [#135](https://github.com/recruitosapp-collab/RecruitOS/pull/135) | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/cloudflare-only-backend-migration-20261127` | `b51e9dfc2ac22ba6213b75dd57b1a65025566a26` |
| [#133](https://github.com/recruitosapp-collab/RecruitOS/pull/133) | #130 | `codex/preserve-staged-files-on-document-rollback-failure-20261127` | `0e5e95ea3c50df4f1dadcc2c6c791673678b24d5` | `codex/private-file-tenant-prefix-isolation-20261127` | `66567bff750374e6bfe1b41a3bd7c75edf8188a0` |
| [#132](https://github.com/recruitosapp-collab/RecruitOS/pull/132) | #129 | `codex/ai-credit-backup-payload-preflight-20261127` | `3c6de1a4637c688ff3c07190fd377469ead20ef7` | `codex/ai-credit-ledger-fail-closed-20261127` | `4dab20f1e48ce8e783a76246e1bb6eae2e7665f3` |
| [#131](https://github.com/recruitosapp-collab/RecruitOS/pull/131) | #128 | `codex/requirements-registry-read-api-20261127` | `82634100d50f701462e04e3b4a5c65b00675ccb8` | `codex/candidate-registry-pipeline-integration-20261127` | `9b3f1bab40f49aad3b8e604f5f44f0a6c8a0b899` |
| [#130](https://github.com/recruitosapp-collab/RecruitOS/pull/130) | #127 | `codex/restore-mixed-file-stage-compensation-20261127` | `e4678f7604b29ae2650f65ddb9f98ff0746746ce` | `codex/preserve-staged-files-on-document-rollback-failure-20261127` | `0e5e95ea3c50df4f1dadcc2c6c791673678b24d5` |
| [#129](https://github.com/recruitosapp-collab/RecruitOS/pull/129) | #126 | `codex/ai-credit-reservation-refresh-20261127` | `e04498a8ded6d5f06e7b89630ba50ac4b6bf43ca` | `codex/ai-credit-backup-payload-preflight-20261127` | `3c6de1a4637c688ff3c07190fd377469ead20ef7` |
| [#128](https://github.com/recruitosapp-collab/RecruitOS/pull/128) | #125 | `codex/core-ats-crm-consolidation-20261127` | `d7687588f18ab2d76f432d5416b36bfedc9ed744` | `codex/requirements-registry-read-api-20261127` | `82634100d50f701462e04e3b4a5c65b00675ccb8` |
| [#127](https://github.com/recruitosapp-collab/RecruitOS/pull/127) | #124 | `codex/restore-private-file-key-validation-20261127` | `247a3c3cf6b279cb321c9921625bd93c4b646c5b` | `codex/restore-mixed-file-stage-compensation-20261127` | `e4678f7604b29ae2650f65ddb9f98ff0746746ce` |
| [#126](https://github.com/recruitosapp-collab/RecruitOS/pull/126) | #124 | `codex/restore-private-file-key-validation-20261127` | `247a3c3cf6b279cb321c9921625bd93c4b646c5b` | `codex/ai-credit-reservation-refresh-20261127` | `e04498a8ded6d5f06e7b89630ba50ac4b6bf43ca` |
| [#125](https://github.com/recruitosapp-collab/RecruitOS/pull/125) | #115 | `codex/recruitos-consolidation-2026-11-27` | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | `codex/core-ats-crm-consolidation-20261127` | `d7687588f18ab2d76f432d5416b36bfedc9ed744` |
| [#124](https://github.com/recruitosapp-collab/RecruitOS/pull/124) | #121 | `codex/backup-restore-compensation-completeness-20261127` | `79816b1abd22c82d76a72354b524860cade9c7ad` | `codex/restore-private-file-key-validation-20261127` | `247a3c3cf6b279cb321c9921625bd93c4b646c5b` |
| [#123](https://github.com/recruitosapp-collab/RecruitOS/pull/123) | #120 | `codex/ai-credit-reservation-backup-quiescence` | `593f28929037d7413292304a59adb46a49379031` | `codex/ai-credit-settlement-invariants-20261127` | `6a7c1c32b82ca6b88ae983830857f675665f96a9` |
| [#122](https://github.com/recruitosapp-collab/RecruitOS/pull/122) | #116 | `codex/fix-requirement-registry-sql-delimiters-20261127` | `decc98463866076761477aee5748367567a60d64` | `codex/core-registry-search-path-hardening-20261127` | `0c35df0760774eaa05cdb0670a77c39dcd9c3f2b` |
| [#121](https://github.com/recruitosapp-collab/RecruitOS/pull/121) | #119 | `codex/backup-route-fail-closed-no-legacy-fallback-20261127` | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` | `codex/backup-restore-compensation-completeness-20261127` | `79816b1abd22c82d76a72354b524860cade9c7ad` |
| [#120](https://github.com/recruitosapp-collab/RecruitOS/pull/120) | #118 | `codex/ai-credit-db-reservations-2026-11-27-v3` | `68497f9aad815041cec7ee3058a88313380be78d` | `codex/ai-credit-reservation-backup-quiescence` | `593f28929037d7413292304a59adb46a49379031` |
| [#119](https://github.com/recruitosapp-collab/RecruitOS/pull/119) | #115 | `codex/recruitos-consolidation-2026-11-27` | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | `codex/backup-route-fail-closed-no-legacy-fallback-20261127` | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` |
| [#118](https://github.com/recruitosapp-collab/RecruitOS/pull/118) | unmatched/external | `codex/recruitos-consolidation-2026-11-27` | `0af269c83f5012f7c4dfcc06da78f38583be0c1b` | `codex/ai-credit-db-reservations-2026-11-27-v3` | `68497f9aad815041cec7ee3058a88313380be78d` |
| [#116](https://github.com/recruitosapp-collab/RecruitOS/pull/116) | #109 | `codex/requirement-registry-pinned-search-path-20261127` | `8243c5b28f9c4b29e9c662bd858fba3669ef8da3` | `codex/fix-requirement-registry-sql-delimiters-20261127` | `decc98463866076761477aee5748367567a60d64` |
| [#115](https://github.com/recruitosapp-collab/RecruitOS/pull/115) | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/recruitos-consolidation-2026-11-27` | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` |
| [#114](https://github.com/recruitosapp-collab/RecruitOS/pull/114) | #111 | `codex/membership-disable-durable-session-revocation-20261127` | `f5250dc514f72def1316857bb32fd77dbb992a1a` | `codex/atomic-vendor-partner-session-revocation-20261127` | `70078f63de95578befe9d75fa7e154d094ee4b14` |
| [#113](https://github.com/recruitosapp-collab/RecruitOS/pull/113) | #110 | `codex/billing-refund-postgres-ledger` | `32d1386e2c2151c2febed75108df875d682e8ebf` | `codex/billing-invoice-payment-source-registry` | `8f1bb911b5576203105a720469352e608c477ce0` |
| [#112](https://github.com/recruitosapp-collab/RecruitOS/pull/112) | #77 | `codex/core-recruiter-incentive-ledger-atomic` | `bb99eb74cd98d7533777ea78c7c53823a7aadda6` | `codex/harden-placement-incentive-rpc-search-path-20261127` | `7b0b3419a3d00a931786e3eee16d91250ee29574` |
| [#111](https://github.com/recruitosapp-collab/RecruitOS/pull/111) | #108 | `codex/harden-tenant-membership-sync-search-path-20261127` | `726bfad3e51273ae892ebf532ef68494804befb2` | `codex/membership-disable-durable-session-revocation-20261127` | `f5250dc514f72def1316857bb32fd77dbb992a1a` |
| [#110](https://github.com/recruitosapp-collab/RecruitOS/pull/110) | #107 | `codex/cashfree-refund-reconciliation-ledger` | `9034e352dfdec65505d6edc34c52c4103181d233` | `codex/billing-refund-postgres-ledger` | `32d1386e2c2151c2febed75108df875d682e8ebf` |
| [#109](https://github.com/recruitosapp-collab/RecruitOS/pull/109) | #98 | `codex/core-requirement-registry-relational-ledger` | `de32f109f9c4a42cf15f16023516fea3cd414b24` | `codex/requirement-registry-pinned-search-path-20261127` | `8243c5b28f9c4b29e9c662bd858fba3669ef8da3` |
| [#108](https://github.com/recruitosapp-collab/RecruitOS/pull/108) | #105 | `codex/tenant-session-rpc-active-membership-guard-20261127` | `a2046f7af7a29dc949855c0726dbca8ad7715b31` | `codex/harden-tenant-membership-sync-search-path-20261127` | `726bfad3e51273ae892ebf532ef68494804befb2` |
| [#107](https://github.com/recruitosapp-collab/RecruitOS/pull/107) | #104 | `codex/cashfree-payment-verification-fail-closed` | `50ba8cbe80e245af53872e1cc303a62959d08c86` | `codex/cashfree-refund-reconciliation-ledger` | `9034e352dfdec65505d6edc34c52c4103181d233` |
| [#106](https://github.com/recruitosapp-collab/RecruitOS/pull/106) | #100 | `codex/core-candidate-profile-relational-ledger` | `d0c92f0f272b9d97fdf8483d4a2c2bdb6f38d5a1` | `codex/core-candidate-registry-owner-filters-20261127` | `35e2b7682997dd7c4551be44dc1a0b92fdffa401` |
| [#105](https://github.com/recruitosapp-collab/RecruitOS/pull/105) | #3 | `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | `codex/tenant-session-rpc-active-membership-guard-20261127` | `a2046f7af7a29dc949855c0726dbca8ad7715b31` |
| [#104](https://github.com/recruitosapp-collab/RecruitOS/pull/104) | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/cashfree-payment-verification-fail-closed` | `50ba8cbe80e245af53872e1cc303a62959d08c86` |
| [#103](https://github.com/recruitosapp-collab/RecruitOS/pull/103) | #100 | `codex/core-candidate-profile-relational-ledger` | `d0c92f0f272b9d97fdf8483d4a2c2bdb6f38d5a1` | `codex/core-candidate-retention-owner-guard-20261127` | `fcbe44ab0f534cfbf9817248e7fbc14514533733` |
| [#102](https://github.com/recruitosapp-collab/RecruitOS/pull/102) | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/live-tenant-rls-grants-postflight` | `18a19af5517ec81a8f515253eb2d2d04354aac64` |
| [#101](https://github.com/recruitosapp-collab/RecruitOS/pull/101) | #100 | `codex/core-candidate-profile-relational-ledger` | `d0c92f0f272b9d97fdf8483d4a2c2bdb6f38d5a1` | `codex/ai-interview-evidence-summaries` | `8be45dc9cadcb9b9cb24f95455e6afb8467b6a9f` |
| [#100](https://github.com/recruitosapp-collab/RecruitOS/pull/100) | #70 | `codex/core-candidate-submission-pipeline-atomic` | `d9790a4498eb432fe2d5ee9afe79087b951c9a74` | `codex/core-candidate-profile-relational-ledger` | `d0c92f0f272b9d97fdf8483d4a2c2bdb6f38d5a1` |
| [#99](https://github.com/recruitosapp-collab/RecruitOS/pull/99) | #95 | `codex/ai-resume-profile-evidence-validation` | `6b3bb1cf3035ced5d4e0b3c6e9f8f3607d8d3974` | `codex/ai-resume-candidate-import-review` | `052ba74ec622eeb227ff331584c656e72f18c1d3` |
| [#98](https://github.com/recruitosapp-collab/RecruitOS/pull/98) | #96 | `codex/core-agreement-relational-ledger` | `8bb326b83602f5dd1917296bf4e9c519431b3fb6` | `codex/core-requirement-registry-relational-ledger` | `de32f109f9c4a42cf15f16023516fea3cd414b24` |
| [#97](https://github.com/recruitosapp-collab/RecruitOS/pull/97) | #94 | `codex/tenant-scoped-worker-login-throttle` | `832928d7fde50580504b33bb579e268519a53990` | `codex/verify-worker-session-response-identity` | `f8596554cbbaf8a53274548d07dcabb39eed0771` |
| [#96](https://github.com/recruitosapp-collab/RecruitOS/pull/96) | #92 | `codex/core-client-crm-relational-ledger` | `892cf6071e4c0838011989a331ab89ef4440db09` | `codex/core-agreement-relational-ledger` | `8bb326b83602f5dd1917296bf4e9c519431b3fb6` |
| [#95](https://github.com/recruitosapp-collab/RecruitOS/pull/95) | #93 | `codex/ai-resume-pdf-docx-extraction` | `d6de7c427c2b42693539fcd6b8499c70178265d1` | `codex/ai-resume-profile-evidence-validation` | `6b3bb1cf3035ced5d4e0b3c6e9f8f3607d8d3974` |
| [#94](https://github.com/recruitosapp-collab/RecruitOS/pull/94) | #89 | `codex/worker-concurrent-tenant-context-regression` | `51183264ae6d714782bd4373a0af1642b9a2f41b` | `codex/tenant-scoped-worker-login-throttle` | `832928d7fde50580504b33bb579e268519a53990` |
| [#93](https://github.com/recruitosapp-collab/RecruitOS/pull/93) | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/ai-resume-pdf-docx-extraction` | `d6de7c427c2b42693539fcd6b8499c70178265d1` |
| [#92](https://github.com/recruitosapp-collab/RecruitOS/pull/92) | #91 | `codex/invoice-registry-preflight` | `69480f9c85e0291cdd8a9bdde1a9666e1290f992` | `codex/core-client-crm-relational-ledger` | `892cf6071e4c0838011989a331ab89ef4440db09` |
| [#91](https://github.com/recruitosapp-collab/RecruitOS/pull/91) | #90 | `codex/finance-approval-permission-guard` | `3bf90ea6d4eb2997708a61f90e1fb6b9a962175c` | `codex/invoice-registry-preflight` | `69480f9c85e0291cdd8a9bdde1a9666e1290f992` |
| [#89](https://github.com/recruitosapp-collab/RecruitOS/pull/89) | #72 | `codex/worker-request-scoped-tenant-selector` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | `codex/worker-concurrent-tenant-context-regression` | `51183264ae6d714782bd4373a0af1642b9a2f41b` |
| [#88](https://github.com/recruitosapp-collab/RecruitOS/pull/88) | #87 | `codex/core-issued-invoice-integrity-guard` | `e6276a466011d637370f46cd973d44937ea640a8` | `codex/credit-note-net-gross-tax-reconciliation` | `4807ea352b4b7018756528ba9abea6c12b012607` |
| [#87](https://github.com/recruitosapp-collab/RecruitOS/pull/87) | #85 | `codex/core-payment-allocation-atomic-ledger` | `bbdd8a738443a8062cf8bb8ae7fc05e990e825a1` | `codex/core-issued-invoice-integrity-guard` | `e6276a466011d637370f46cd973d44937ea640a8` |
| [#86](https://github.com/recruitosapp-collab/RecruitOS/pull/86) | #84 | `codex/ai-credit-backup-snapshot-export` | `bd8636fabda7d9ff434cd9bc36870f459f06f9a4` | `codex/ai-credit-snapshot-lock-contract-postflight` | `3cd2b8c9f8b8995519559faeb6c361ec9be3232f` |
| [#85](https://github.com/recruitosapp-collab/RecruitOS/pull/85) | #82 | `codex/core-bank-statement-atomic-ledger` | `9ebb2a799487d8cd398753ddbb8e5c9d6d8cfad9` | `codex/core-payment-allocation-atomic-ledger` | `bbdd8a738443a8062cf8bb8ae7fc05e990e825a1` |
| [#84](https://github.com/recruitosapp-collab/RecruitOS/pull/84) | #83 | `codex/ai-credit-backup-export-completeness` | `66fcdfaddb07e4e03b657e6ea54ca29ebd90d225` | `codex/ai-credit-backup-snapshot-export` | `bd8636fabda7d9ff434cd9bc36870f459f06f9a4` |
| [#83](https://github.com/recruitosapp-collab/RecruitOS/pull/83) | #81 | `codex/atomic-backup-ai-ledger-import` | `ecb4fc65fbc85d13cf2fdd72f94329b0dfbebad0` | `codex/ai-credit-backup-export-completeness` | `66fcdfaddb07e4e03b657e6ea54ca29ebd90d225` |
| [#82](https://github.com/recruitosapp-collab/RecruitOS/pull/82) | #50 | `codex/core-bank-statement-reconciliation` | `7d5b828c23bc6a9c86f53abf1a08fb307be843a5` | `codex/core-bank-statement-atomic-ledger` | `9ebb2a799487d8cd398753ddbb8e5c9d6d8cfad9` |
| [#81](https://github.com/recruitosapp-collab/RecruitOS/pull/81) | #78 | `codex/tenant-bound-signed-backups` | `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` | `codex/atomic-backup-ai-ledger-import` | `ecb4fc65fbc85d13cf2fdd72f94329b0dfbebad0` |
| [#80](https://github.com/recruitosapp-collab/RecruitOS/pull/80) | #79 | `codex/core-vendor-payout-atomic-ledger` | `48dd35b5bad1c1662e1812b89ec2195ec77d71c0` | `codex/core-vendor-invoice-document-lock` | `fd3ff7bff488fa1b042235c4ae3db9d521efb26f` |
| [#79](https://github.com/recruitosapp-collab/RecruitOS/pull/79) | #77 | `codex/core-recruiter-incentive-ledger-atomic` | `bb99eb74cd98d7533777ea78c7c53823a7aadda6` | `codex/core-vendor-payout-atomic-ledger` | `48dd35b5bad1c1662e1812b89ec2195ec77d71c0` |
| [#78](https://github.com/recruitosapp-collab/RecruitOS/pull/78) | #72 | `codex/worker-request-scoped-tenant-selector` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | `codex/tenant-bound-signed-backups` | `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` |
| [#77](https://github.com/recruitosapp-collab/RecruitOS/pull/77) | #75 | `codex/core-placement-guarantee-relational-atomic` | `c601e5bc330ff8ed05cb86233612d2f6a9b7e86c` | `codex/core-recruiter-incentive-ledger-atomic` | `bb99eb74cd98d7533777ea78c7c53823a7aadda6` |
| [#76](https://github.com/recruitosapp-collab/RecruitOS/pull/76) | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/billing-entitlement-fail-closed-guards` | `83a3b33bbcf5d9951e31ad542a194b6a85378a65` |
| [#75](https://github.com/recruitosapp-collab/RecruitOS/pull/75) | #73 | `codex/core-interview-relational-atomic` | `6a97a5cf30f2686e234b281a6b03db2addbac88c` | `codex/core-placement-guarantee-relational-atomic` | `c601e5bc330ff8ed05cb86233612d2f6a9b7e86c` |
| [#74](https://github.com/recruitosapp-collab/RecruitOS/pull/74) | #71 | `codex/dpdp-authenticated-privacy-api` | `5b86dffd55a27d283287a367d67204c9b4ebeace` | `codex/dpdp-privacy-request-management-ui` | `f22cda0d998fcaa72cacd7c7dae2c6fdf01bc2bb` |
| [#73](https://github.com/recruitosapp-collab/RecruitOS/pull/73) | #70 | `codex/core-candidate-submission-pipeline-atomic` | `d9790a4498eb432fe2d5ee9afe79087b951c9a74` | `codex/core-interview-relational-atomic` | `6a97a5cf30f2686e234b281a6b03db2addbac88c` |
| [#72](https://github.com/recruitosapp-collab/RecruitOS/pull/72) | #63 | `codex/worker-route-config-fail-closed` | `048feddc32e77632254570f74295b294339e8644` | `codex/worker-request-scoped-tenant-selector` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` |
| [#71](https://github.com/recruitosapp-collab/RecruitOS/pull/71) | #68 | `codex/dpdp-privacy-request-persistence` | `ec8a7d44f9627ac505a37d9c7f9beeee8f64c5ef` | `codex/dpdp-authenticated-privacy-api` | `5b86dffd55a27d283287a367d67204c9b4ebeace` |
| [#70](https://github.com/recruitosapp-collab/RecruitOS/pull/70) | #61 | `codex/core-interview-consent-conflict-guards` | `ffff3d6811cf79553517086edf09c14747df758e` | `codex/core-candidate-submission-pipeline-atomic` | `d9790a4498eb432fe2d5ee9afe79087b951c9a74` |
| [#69](https://github.com/recruitosapp-collab/RecruitOS/pull/69) | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/verify-tenant-scope-on-store-responses` | `5c68e5d2648691f6b48a042a047e1d37b40bb943` |
| [#68](https://github.com/recruitosapp-collab/RecruitOS/pull/68) | #66 | `codex/dpdp-privacy-request-workflow` | `fab59253fb90adef1bac5441a1a9fb32209d4a44` | `codex/dpdp-privacy-request-persistence` | `ec8a7d44f9627ac505a37d9c7f9beeee8f64c5ef` |
| [#67](https://github.com/recruitosapp-collab/RecruitOS/pull/67) | #65 | `codex/core-candidate-consent-evidence` | `e7a0286f4d0ba9dfc34f412e13f5e97d16718470` | `codex/core-candidate-consent-ledger-atomic` | `130a347be107e8a35ef460739bc3971ee4235845` |
| [#66](https://github.com/recruitosapp-collab/RecruitOS/pull/66) | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/dpdp-privacy-request-workflow` | `fab59253fb90adef1bac5441a1a9fb32209d4a44` |
| [#65](https://github.com/recruitosapp-collab/RecruitOS/pull/65) | #62 | `codex/privacy-retention-date-validation` | `19ea4380f1c334eb803680778ca213d4b3115242` | `codex/core-candidate-consent-evidence` | `e7a0286f4d0ba9dfc34f412e13f5e97d16718470` |
| [#64](https://github.com/recruitosapp-collab/RecruitOS/pull/64) | #62 | `codex/privacy-retention-date-validation` | `19ea4380f1c334eb803680778ca213d4b3115242` | `codex/atomic-cv-retention-audit` | `aa786fbf0d64a11d3292332f5766f97a976deaaf` |
| [#63](https://github.com/recruitosapp-collab/RecruitOS/pull/63) | #60 | `codex/preview-supabase-isolation-guard-v2` | `b69eb20b514158918c5ca1d73b308a622aa2b938` | `codex/worker-route-config-fail-closed` | `048feddc32e77632254570f74295b294339e8644` |
| [#62](https://github.com/recruitosapp-collab/RecruitOS/pull/62) | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/privacy-retention-date-validation` | `19ea4380f1c334eb803680778ca213d4b3115242` |
| [#61](https://github.com/recruitosapp-collab/RecruitOS/pull/61) | #59 | `codex/core-interview-scheduling-audit` | `59d1d4e01892714b2a9b7e7b4ebeb9ce7458ef2a` | `codex/core-interview-consent-conflict-guards` | `ffff3d6811cf79553517086edf09c14747df758e` |
| [#60](https://github.com/recruitosapp-collab/RecruitOS/pull/60) | #49 | `codex/worker-preview-tenant-isolation-guard` | `d7c3988505baca0cbf94d5b04286e843958f154c` | `codex/preview-supabase-isolation-guard-v2` | `b69eb20b514158918c5ca1d73b308a622aa2b938` |
| [#59](https://github.com/recruitosapp-collab/RecruitOS/pull/59) | unmatched/external | `codex/core-offer-document-lifecycle` | `90505007498e26181e83f77bea601bd5b638b127` | `codex/core-interview-scheduling-audit` | `59d1d4e01892714b2a9b7e7b4ebeb9ce7458ef2a` |
| [#58](https://github.com/recruitosapp-collab/RecruitOS/pull/58) | #55 | `codex/core-candidate-cv-retention-api-guard` | `e6931ccfeca90dab5c06ae8c33c47dc7292e908c` | `codex/core-offer-document-lifecycle` | `667fd9d72c5c491211d62f2d3862685ba5eb6a0c` |
| [#57](https://github.com/recruitosapp-collab/RecruitOS/pull/57) | unmatched/external | `codex/ai-credit-owner-approved-refunds` | `0fe50a14b4719297ed52207523cb8b41a3da53f0` | `codex/ai-credit-schema-readiness-gate` | `f51304c4814b9dec98795bb79ffd28e301e7a65e` |
| [#56](https://github.com/recruitosapp-collab/RecruitOS/pull/56) | #54 | `codex/ai-credit-stale-hold-reconciliation` | `6205e99758883e2685dae9cbc16ae2d2ac2ac579` | `codex/ai-credit-owner-approved-refunds` | `f0bd8750e231c99d4f4e28ca1c1214d056af5c1e` |
| [#55](https://github.com/recruitosapp-collab/RecruitOS/pull/55) | #53 | `codex/core-replacement-guarantee-lifecycle` | `379756fa9ce69a78eaa95fa689fad90438ff3650` | `codex/core-candidate-cv-retention-api-guard` | `e6931ccfeca90dab5c06ae8c33c47dc7292e908c` |
| [#54](https://github.com/recruitosapp-collab/RecruitOS/pull/54) | unmatched/external | `codex/wire-ai-credit-reservation-worker-flow` | `e5c001cb417c5ca7e9f467a60037f7842e42fd31` | `codex/ai-credit-stale-hold-reconciliation` | `6205e99758883e2685dae9cbc16ae2d2ac2ac579` |
| [#53](https://github.com/recruitosapp-collab/RecruitOS/pull/53) | unmatched/external | `fix/demo-e2e-findings-2026-11-26` | `9e409b9856d3d90ff9e5bf2f1fe0cd07761bc0d1` | `codex/core-replacement-guarantee-lifecycle` | `379756fa9ce69a78eaa95fa689fad90438ff3650` |
| [#52](https://github.com/recruitosapp-collab/RecruitOS/pull/52) | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `fix/demo-e2e-findings-2026-11-26` | `ee6804301c3b1bebee873bce634025b19ab55a5f` |
| [#51](https://github.com/recruitosapp-collab/RecruitOS/pull/51) | #46 | `codex/supabase-ai-credit-reservation-rpcs` | `6bc062e9b01023c59759245d23af1ca4039607af` | `codex/wire-ai-credit-reservation-worker-flow` | `db9b0335e07a8b1b76ebba24cdb52467ac304ad7` |
| [#50](https://github.com/recruitosapp-collab/RecruitOS/pull/50) | #48 | `codex/core-collection-followup-event-log` | `a185fb524a269069722872a907101216ce3ae5b4` | `codex/core-bank-statement-reconciliation` | `7d5b828c23bc6a9c86f53abf1a08fb307be843a5` |
| [#49](https://github.com/recruitosapp-collab/RecruitOS/pull/49) | unmatched/external | `codex/worker-no-fallback-rollback-contract` | `5dcabb74e02172d309be22f8e2b25bd09f244002` | `codex/worker-preview-tenant-isolation-guard` | `d7c3988505baca0cbf94d5b04286e843958f154c` |
| [#48](https://github.com/recruitosapp-collab/RecruitOS/pull/48) | #39 | `codex/core-split-payment-allocations` | `2eaecbbae3f0fdc9544f06cb0532d983569bff92` | `codex/core-collection-followup-event-log` | `a185fb524a269069722872a907101216ce3ae5b4` |
| [#47](https://github.com/recruitosapp-collab/RecruitOS/pull/47) | #21 | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/worker-no-fallback-rollback-contract` | `47108205d351e7db3e96e983dad69bb452674bc7` |
| [#46](https://github.com/recruitosapp-collab/RecruitOS/pull/46) | #43 | `codex/wire-ai-generation-reservation-ledger` | `38b20250cf543e00bb21eadd305eb2f58419eb5d` | `codex/supabase-ai-credit-reservation-rpcs` | `6bc062e9b01023c59759245d23af1ca4039607af` |
| [#45](https://github.com/recruitosapp-collab/RecruitOS/pull/45) | #42 | `codex/core-vendor-payout-tax-reconciliation` | `7e7d4644e9b083fbb63daeee70180a2c01ee7c02` | `codex/core-vendor-payout-payment-ledger` | `c21d77f75d83cc49e9af78c1d74c854ba3977338` |
| [#44](https://github.com/recruitosapp-collab/RecruitOS/pull/44) | #21 | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/platform-admin-cross-tenant-route-denials` | `389cb8f2a0f54aee00f73ac2d6830800b46f7fa2` |
| [#43](https://github.com/recruitosapp-collab/RecruitOS/pull/43) | #33 | `codex/ai-credit-reservation-lifecycle` | `d5fa8b1e2b63277374d4f3814a2b2dfb8dbd37b7` | `codex/wire-ai-generation-reservation-ledger` | `38b20250cf543e00bb21eadd305eb2f58419eb5d` |
| [#42](https://github.com/recruitosapp-collab/RecruitOS/pull/42) | #39 | `codex/core-split-payment-allocations` | `2eaecbbae3f0fdc9544f06cb0532d983569bff92` | `codex/core-vendor-payout-tax-reconciliation` | `7e7d4644e9b083fbb63daeee70180a2c01ee7c02` |
| [#41](https://github.com/recruitosapp-collab/RecruitOS/pull/41) | #38 | `codex/worker-backup-ledger-integrity` | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` | `codex/worker-cross-tenant-store-session-tests` | `a0cb39d8acfec97e4637ae330a55b01f8b69b4e8` |
| [#40](https://github.com/recruitosapp-collab/RecruitOS/pull/40) | #36 | `codex/fix-ai-assistant-jsx-build-blocker` | `f10d9f7d79fc43c5a4ad241de2181b27522fecfd` | `codex/harden-ai-cv-document-extraction` | `38a98bab9244147591435184b522c86335ec74cd` |
| [#38](https://github.com/recruitosapp-collab/RecruitOS/pull/38) | #21 | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/worker-backup-ledger-integrity` | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` |
| [#37](https://github.com/recruitosapp-collab/RecruitOS/pull/37) | unmatched/external | `codex/core-offer-document-completion-guard` | `c19af4edca0b2fcc9a9a0673b2d1f90321aa3a24` | `codex/core-collection-receipt-audit-lifecycle` | `c3c542f7acf62590fd0d40a2a3680f24db228d28` |
| [#36](https://github.com/recruitosapp-collab/RecruitOS/pull/36) | unmatched/external | `codex/tenant-session-rpc-membership-guard` | `f0e88a2b6b52712ecbe0f7aaa200d88695c971cb` | `codex/fix-ai-assistant-jsx-build-blocker` | `f10d9f7d79fc43c5a4ad241de2181b27522fecfd` |
| [#34](https://github.com/recruitosapp-collab/RecruitOS/pull/34) | #3 | `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | `codex/tenant-session-rpc-membership-guard` | `f1d5e766392f9d8785c7e2304a782214955cdd76` |
| [#33](https://github.com/recruitosapp-collab/RecruitOS/pull/33) | #25 | `codex/fix-ai-credit-month-validation` | `1d9f29e41086f20bd6af0aa74b6144b731a071b5` | `codex/ai-credit-reservation-lifecycle` | `d5fa8b1e2b63277374d4f3814a2b2dfb8dbd37b7` |
| [#32](https://github.com/recruitosapp-collab/RecruitOS/pull/32) | #30 | `codex/core-interview-lifecycle-validation` | `59324b0716ef40333b34385c1eaf8861f406cef6` | `codex/core-agreement-invoice-billing-models` | `3ec99bd91c783273846799c08884148fd59186ff` |
| [#31](https://github.com/recruitosapp-collab/RecruitOS/pull/31) | #21 | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/worker-ai-credit-ledger-adjustment` | `185b35f2b67d61acefaa848b20fa5f6ba6d41454` |
| [#30](https://github.com/recruitosapp-collab/RecruitOS/pull/30) | #29 | `codex/core-candidate-consent-guard` | `f800e837a9321fe61e296eb35b935c906c875f43` | `codex/core-interview-lifecycle-validation` | `59324b0716ef40333b34385c1eaf8861f406cef6` |
| [#29](https://github.com/recruitosapp-collab/RecruitOS/pull/29) | #27 | `codex/core-placement-lifecycle-validation` | `9d7f010ad1388dfbf3d68affd31a563adefb47ca` | `codex/core-candidate-consent-guard` | `f800e837a9321fe61e296eb35b935c906c875f43` |
| [#28](https://github.com/recruitosapp-collab/RecruitOS/pull/28) | #3 | `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | `codex/fail-closed-cloud-store-context` | `9e2646a664dd9c54ca12254bd277eeee6e218606` |
| [#27](https://github.com/recruitosapp-collab/RecruitOS/pull/27) | #24 | `codex/core-recruiter-incentive-validation` | `61e8fee80cf0a13446fd4ddd922d73f6b4817b36` | `codex/core-placement-lifecycle-validation` | `9d7f010ad1388dfbf3d68affd31a563adefb47ca` |
| [#26](https://github.com/recruitosapp-collab/RecruitOS/pull/26) | #3 | `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | `codex/tenant-registry-preflight` | `e5fcb06a05d42ad53ef441448a98efabf04283ea` |
| [#25](https://github.com/recruitosapp-collab/RecruitOS/pull/25) | #21 | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/fix-ai-credit-month-validation` | `1d9f29e41086f20bd6af0aa74b6144b731a071b5` |
| [#24](https://github.com/recruitosapp-collab/RecruitOS/pull/24) | #3 | `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | `codex/core-recruiter-incentive-validation` | `61e8fee80cf0a13446fd4ddd922d73f6b4817b36` |
| [#23](https://github.com/recruitosapp-collab/RecruitOS/pull/23) | #22 | `codex/agency-onboarding-invitations` | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` | `codex/worker-preview-config-validation` | `462036b9a2439ab28611a280bd43176c86b93365` |
| [#22](https://github.com/recruitosapp-collab/RecruitOS/pull/22) | #21 | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/agency-onboarding-invitations` | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` |
| [#21](https://github.com/recruitosapp-collab/RecruitOS/pull/21) | #20 | `codex/worker-billing-read-api` | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` |
| [#20](https://github.com/recruitosapp-collab/RecruitOS/pull/20) | main | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/worker-billing-read-api` | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` |
| [#5](https://github.com/recruitosapp-collab/RecruitOS/pull/5) | main | `main` | `0cd97f2836372dc1ab495c0718feb73c46d7b749` | `codex/api-rate-limit-recovery` | `7259de3ecf9a1313948c981f7fc09dba52f88be3` |
| [#3](https://github.com/recruitosapp-collab/RecruitOS/pull/3) | main | `main` | `0cd97f2836372dc1ab495c0718feb73c46d7b749` | `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` |

### Clean integration PR #188

- Base is `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba` (exact merge base, zero behind).
- PR #188 remains Open / Draft / mergeable=true. Its live head SHA and ahead/file counts are authoritative in GitHub PR metadata because this appendix commit advances that branch.
- This branch is the only clean integration root for the Worker cutover. All source PRs remain open and unmerged.

### Current dependency decisions

- Public API v1 read chain: #193 → #195 → #200 → #201 → #202 → #203 → #205 → #207 → #210 → #212. Keep exact-method routing and one public-api dispatcher; not integrated into #188.
- Public API/webhook base: #187 → #191 → #192 → #189; keep the egress and transactional inbox descendants in order.
- Admin data migration: #189 → #194 → #196 → #198 → #199 → #204 → #206 → #208 → #211. Prefer this chain over competing #190, subject to synthetic import/export tests and SQL replay.
- AI consent: #185 → #197 → #209. Billing/Cashfree and AI credit routes remain a separate dependency stack.
- Core ATS: #143 → #145 → #151; #151 still overlaps #186's Workspace route/store files. Preserve Placement Registry reads and atomic Workspace/Audit in one handler.
- Documents remain a cutover blocker. #62/#64 cover strict retention dates and an atomic consent-withdrawal batch only; generic document CRUD still separates metadata/audit writes and external private-file side effects. #127/#130/#133 concern backup/restore compensation and private-file tenant/RLS evidence, not the generic document handler. Keep the document flag off until generic CRUD has one atomic metadata+audit contract plus tested file staging/compensation; track backup/restore separately.
- PR #153 remains excluded pending syntax repair. No source PR was merged, closed, rebased or force-pushed.

No production DB writes/migrations, Preview-to-production copies, Render changes or production Worker binding changes occurred during this audit.


## Fresh exact snapshot — 2026-11-28 20:57 IST

- GitHub REST returned 192 open PRs. The broad Worker/cutover filter matched 190. Exact SHA matching found 169 parent-head/base edges and 23 dependency roots.
- All 61 Worker-named branches were compared individually against main at b714c7a6840ca05a1760b106e3437d2c2667beba: 50 have this exact merge base and zero behind; the same 11 diverged branches listed above remain excluded from blind integration.
- The formerly unresolved codex/worker-billing-lifecycle-integrated-20261128 now compares successfully at 413 ahead / 0 behind with exact main merge base. The earlier 404 was transient.
- The last Cloudflare preview build/deployment is for runtime-code commit a8aa01565874819f1a9cd1c7d5fda8d07c5cfde8. Subsequent code commit e2a765b07a6199e612c4a5745c6edfeebf2753eb changes Worker path/method-versus-binding validation order, test commit e73a5ac8a8b354027fa2196f9d9e48042c3cb2b4 adds two regressions, and workflow commit d50098de6528ce18660b24e7362a1fa31e240656 adds lint to the manual release gate; no newer Cloudflare bot deployment record exists for these changes. The a8aa preview is therefore stale for the latest Worker code. Further documentation-only commits followed; use live PR metadata for the final branch head, ahead count and file totals. Base and merge base remain exact main SHA b714c7a6840ca05a1760b106e3437d2c2667beba.
- Current dependency chains confirmed from exact PR metadata: Public API #187 → #191 → #192 → #189 → #193 → #195 → #200 → #201 → #202 → #203 → #205 → #207 → #210 → #212; Admin import/export #189 → #194 → #196 → #198 → #199 → #204 → #206 → #208 → #211; AI consent #185 → #197 → #209; Core ATS #143 → #145 → #151. #151/#186 and #187/#197 remain explicit route/store conflicts; #190 remains a competing importer and is not combined with #194.
- Cloudflare's PR bot confirms current preview build and deployment success for commit a8aa015, deployment 6e605bf4-d232-4966-bcd3-4c2be13d2279. HTTP route smoke remains inaccessible; this is deployment evidence, not authenticated runtime acceptance.
- The production deployment workflow in the PR branch is now manual-only on main, requires explicit boolean confirmation, runs tests/build, deploys and verifies Worker health endpoints. It no longer references deleted production-readiness or calls Render preflight endpoints. It has not been dispatched.
- Render standby remains unchanged; see the current cutover integration document for the fresh service/deploy/metrics evidence.


### Exact ahead counts for all 50 main-ancestor Worker branches

All rows below had merge base exactly b714c7a6840ca05a1760b106e3437d2c2667beba and behind=0 at compare time. Ahead counts are the exact GitHub compare results from this audit; they do not imply independent mergeability.

| Branch (without codex/ prefix) | Ahead | Behind | Merge base |
|---|---:|---:|---|
| agreement-registry-worker-read-api-20261128 | 368 | 0 | main SHA above |
| agreement-ui-export-worker-20261128 | 400 | 0 | main SHA above |
| ai-worker-legacy-fallback-guard-20261127 | 346 | 0 | main SHA above |
| candidate-consent-ledger-worker-parity-20261128 | 496 | 0 | main SHA above |
| cashfree-contract-fix-on-worker-route-chain-20261128 | 361 | 0 | main SHA above |
| core-ats-crm-on-worker-platform-20261127 | 210 | 0 | main SHA above |
| data-portability-worker-import-export-20261128-r1 | 623 | 0 | main SHA above |
| exhaustive-worker-route-parity-and-tenant-inventory-20261127 | 205 | 0 | main SHA above |
| finance-registry-worker-read-api-20261127 | 331 | 0 | main SHA above |
| fix-worker-route-parity-test-20261127 | 206 | 0 | main SHA above |
| integrations-role-catalog-worker-20261128 | 614 | 0 | main SHA above |
| interview-registry-ui-worker-pagination-20261128 | 280 | 0 | main SHA above |
| open-api-webhooks-worker-foundation-20261128 | 610 | 0 | main SHA above |
| partner-registry-worker-read-api-20261127 | 261 | 0 | main SHA above |
| privacy-request-worker-api-20261128 | 499 | 0 | main SHA above |
| public-api-webhooks-worker-20261128 | 499 | 0 | main SHA above |
| register-ai-credit-admin-adjustment-worker-route-20261128-r11 | 446 | 0 | main SHA above |
| submission-pipeline-registry-worker-read-20261128 | 407 | 0 | main SHA above |
| submission-pipeline-ui-worker-pagination-20261128 | 419 | 0 | main SHA above |
| tenant-scoped-worker-login-throttle | 150 | 0 | main SHA above |
| vendor-payout-worker-integration-20261127 | 293 | 0 | main SHA above |
| verify-worker-session-response-identity | 160 | 0 | main SHA above |
| wire-ai-credit-reservation-worker-flow | 229 | 0 | main SHA above |
| worker-ai-billing-native-integration-20261127-r2 | 241 | 0 | main SHA above |
| worker-ai-billing-native-integration-20261127 | 313 | 0 | main SHA above |
| worker-ai-billing-rpc-routes-20261127 | 291 | 0 | main SHA above |
| worker-ai-consent-grant-withdraw-20261128-r1 | 493 | 0 | main SHA above |
| worker-ai-credit-ledger-adjustment | 117 | 0 | main SHA above |
| worker-ai-entitlements-consent-integration-20261127 | 286 | 0 | main SHA above |
| worker-ai-resume-text-extraction-20261128-r1 | 488 | 0 | main SHA above |
| worker-backup-ledger-integrity | 116 | 0 | main SHA above |
| worker-backup-restore | 109 | 0 | main SHA above |
| worker-billing-lifecycle-cashfree-sandbox-20261127 | 295 | 0 | main SHA above |
| worker-billing-lifecycle-integrated-20261128 | 413 | 0 | main SHA above |
| worker-billing-read-api | 10 | 0 | main SHA above |
| worker-billing-route-registration-20261128-r1 | 356 | 0 | main SHA above |
| worker-concurrent-tenant-context-regression | 144 | 0 | main SHA above |
| worker-cross-tenant-store-session-tests | 118 | 0 | main SHA above |
| worker-cutover-integration-main-20261128-r11 | 166 | 0 | main SHA above |
| worker-gemini-model-discovery-20261128-r12 | 474 | 0 | main SHA above |
| worker-native-ai-gemini-reservations-20261127 | 261 | 0 | main SHA above |
| worker-native-fallback-guard-and-ai-route-registry-20261127 | 247 | 0 | main SHA above |
| worker-no-fallback-rollback-contract | 117 | 0 | main SHA above |
| worker-platform-admin-readonly-readiness-20261127 | 201 | 0 | main SHA above |
| worker-preview-config-validation | 138 | 0 | main SHA above |
| worker-preview-tenant-isolation-guard | 117 | 0 | main SHA above |
| worker-request-scoped-tenant-selector | 141 | 0 | main SHA above |
| worker-route-config-fail-closed | 127 | 0 | main SHA above |
| worker-route-method-fail-closed-20261128-r11 | 442 | 0 | main SHA above |
| worker-streaming-json-body-limits-20261128-r11 | 458 | 0 | main SHA above |


## Run 11 exact GitHub REST recheck — 2026-11-28 22:02 IST

- PR #188 at the time of this 22:02 IST ancestry query was `6f274f2eabe89d570b8fea31eb74b84cc9c83b58` (163 ahead / 0 behind). The subsequent ancestry/parity documentation commits advanced the same branch to `9e920da8220be25ca39944edd41a13f64bfc513a`: **165 ahead / 0 behind**, same exact main merge-base, 41 files, 6,093 additions, 323 deletions; open, Draft, GitHub mergeable=true.
- Two GitHub REST pages returned **194 open PRs**. A title/head/base keyword filter found **162 direct Worker/cutover-related PRs**. Across all 194 PRs, exact child-base-SHA to parent-head-SHA matching found **171 dependency edges and 23 roots**; the transitive dependency graph connects all 194 PRs. This is a dependency graph, not permission to merge every PR.
- All **61 Worker-named branch search results** were compared individually with `main`. **50** have the exact main merge-base and zero behind; **11** are diverged. Ahead counts for the 50 main-ancestor branches are recorded in the table above (the integration branch row is corrected to 163).
- The 11 diverged branches, each excluded from blind integration, are:

| Branch | Ahead | Behind | Exact merge base |
|---|---:|---:|---|
| worker-api-origin-hardening | 2 | 14 | `0cd97f2836372dc1ab495c0718feb73c46d7b749` |
| worker-auth-session-routes | 8 | 7 | `c0c2e4ff5eb0769bccf07afb0688b88a7efa70be` |
| worker-document-api | 7 | 4 | `c48b519249a2c467da38671e75799c68a61b5c56` |
| worker-native-login | 23 | 5 | `844b43e158036f92c7ba70dda871f8fa6e41b03e` |
| worker-password-compatibility | 2 | 6 | `9eec0319f74ac692be08160dc9e5e212ae7a3e40` |
| worker-private-document-storage | 7 | 9 | `6213e82fe23ce3970be7962d68431e0f17903bd3` |
| worker-session-store | 3 | 8 | `651b3edc45803db6bd2fff5a0c914da281cb518a` |
| worker-settings-api | 3 | 1 | `dc1c55e057bad5e3959deab03a0c4fb7a8de751d` |
| worker-supabase-tenant-store | 3 | 10 | `da13155dd5d87ddb37da4762bd0fc71655c70c1d` |
| worker-team-read-routes | 16 | 2 | `12140fa9835e581b6b1420c02e3e6257a7abf3e4` |
| worker-workspace-api | 4 | 3 | `a417a537283ea4959e5bf259a9c57b60d063eabd` |

- PR #188 remains the single main-based integration root. The current branch has no source-PR head SHA among the 194 open PR heads; exact dependency relationships remain documented separately. No source PR was merged or closed, and no branch history was rewritten.


## Run 11 fresh ancestry checkpoint — 2026-11-28 23:03 IST

The fresh read-only GitHub REST recheck used the same exact main SHA `b714c7a6840ca05a1760b106e3437d2c2667beba`.

- The repository returned **196 open PRs** across two REST pages.
- A strict title/head/base-reference filter identified **132 Worker/cutover-related PRs**. Exact parent-head SHA to child-base SHA matching found **96 dependency edges and 36 roots within that filtered set**. This filter is narrower than earlier broad scans that included additional PR metadata/body terms; do not compare counts without using the same predicate.
- All **61 Worker-named branches** were compared individually against `main`. **50** have the exact main SHA as merge base and zero commits behind; **11** remain diverged. Their exact ahead/behind counts and merge-base SHAs are in the table above.
- PR #188 remains the single clean main-based integration root: head `8ab9a59af11556f4239803dfa534895eaf28630a`, **166 ahead / 0 behind**, exact merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`, Open/Draft/mergeable.
- Comparing the source branches against PR #188 confirms the Public API and Data Migration stacks are not safe wholesale merges: #187 is **610 ahead / 166 behind** with main as common merge base; #194 is **684 ahead / 166 behind** with the same common merge base. Both change `worker.js` and `worker-api/routeConfig.js`; #194 also adds `worker-api/publicApiRoutes.js` and `worker-api/dataMigrationRoutes.js`. Port only reviewed handler/repository changes into the one canonical dispatcher after tests.
- Data Migration remains a competing-implementation decision: prefer the #194 Admin Integrations design over #190, but do not integrate until its full dependency chain and owner-session authorization are verified. Latest chain extensions include #214 (strict CSV parsing/no truncation) and #216 (symmetric CSV/XLSX tabular bounds).
- Public API child #215 adds the Requirements detail read on top of #213. It reuses the existing public-api handler in its own stack and does not by itself add a Public API dispatcher to PR #188.
- No source PR was merged or closed, no source branch was rewritten, and no production/Preview data was copied.


### Ancestry graph correction — full open-PR set

A follow-up calculation matched every open PR head SHA against every open PR base SHA (not only the Worker/cutover keyword subset). The complete 196-open-PR set has **173 exact parent-head to child-base SHA edges and 23 roots**. The earlier 132-PR / 96-edge / 36-root figure is the narrower title/head/base keyword subset only; it is not the complete graph. All 196 open PRs are retained in the full dependency inventory, with exact SHA matching and no merge instruction implied.

## Fresh verification — 2026-11-29 00:02 IST

This addendum supersedes the earlier PR-count/head snapshots in this file where they differ.

### Worker branch comparison
- Exact main SHA used: `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- All **61 Worker-named branches** were compared individually against `main`.
- **50 branches** have main as the exact merge base and zero commits behind.
- **11 branches** remain diverged with nonzero behind counts; the existing diverged-branch table and exact merge-base evidence remain applicable.
- The integration branch `codex/worker-cutover-integration-main-20261128-r11` is now **173 ahead / 0 behind** after the latest selective route-parity fix and documentation commits.

### Open Worker PR inventory
- A date-partitioned search for `repo:recruitosapp-collab/RecruitOS is:open worker updated:YYYY-MM-DD` across 2026-11-18 through 2026-11-28 returned **163 unique open Worker-matching PRs**.
- A separate six-query search across Worker, Cloudflare, Render, billing, webhook and migration terms found 144 unique PRs; the union with the date-partitioned Worker set is **183 unique open PRs**.
- Exact base branch, base SHA, head branch and head SHA metadata was fetched for all 183. This search union is the reproducible scope used for the current review; it is not a claim that every unrelated open repository PR was included.
- Key exact SHA-linked dependency chains verified from PR base/head metadata:
  - Worker platform/auth/atomic persistence: #170 → #175 → #177 → #179 → #183 → #186 → #187 → #191 → #192 → #189.
  - Public API reads: #193 → #195 → #200 → #201 → #202 → #203 → #205 → #207 → #210 → #212 → #213 → #215 → #217.
  - Admin Data Migration: #189 → #194 → #196 → #198 → #199 → #204 → #206 → #208 → #211 → #214 → #216 → #218.
  - AI consent: #182 → #185 → #197 → #209.
  - Core ATS: #143 → #145 → #151 → #155 → #158 → #162 → #165 → #168 → #171 → #174 → #178 → #181.
- PR #151 and #186 both affect Workspace/Placement ownership; #187 and #197 require one route registry; #194 remains the preferred Admin Integrations migration implementation over #190. These source stacks were not merged into PR #188.

### Current integration PR
- PR #188: [RecruitOS Worker Cutover Integration](https://github.com/recruitosapp-collab/RecruitOS/pull/188)
- Base `main` SHA: `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Current head at this audit: `afcc497966547bfd4aa590cccc1696eca0f685f8`.
- **173 ahead / 0 behind**, 42 files, +6,246 / -323, Open / Draft, GitHub `mergeable=true`.
- No source PR was merged or closed, no force-push/history rewrite occurred, and no other open PR head was introduced by a blind merge.
