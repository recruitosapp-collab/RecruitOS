# RecruitOS — Complete Branch SHA and PR Census

Snapshot: 2026-12-12 07:26–07:30 IST
Repository: `recruitosapp-collab/RecruitOS`
Branch inventory source: GitHub REST `git/refs/heads` (all 330 refs returned in one response).
PR inventory source: GitHub REST `pulls?state=all`, pages 1–4 (100 + 100 + 100 + 13 = 313).

## Executive summary

- Branch refs: **330**; unique HEAD SHAs: **325**.
- Exact same-HEAD branch pairs/groups: **5 groups** (listed below). Same SHA proves identical tip commit at snapshot time; it does NOT prove branch is safe to delete or that branch histories/PR references are dispensable.
- PRs: **313** total; **281 open**, **20 merged**, **12 closed without merge**.
- Integration branch HEAD: `548585d88a8da12f41b775901ef6983b2128ea9b`.
- Protected refs preserved: `main` = `c2c47cbd062e3427bb21c05bebce2554c35290d6`; `development` = `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; `fix/demo-e2e-findings-2026-11-26` = `ee6804301c3b1bebee873bce634025b19ab55a5f`.

## Exact same-HEAD branch groups

- SHA `0bf5fd032aee55a3eaf4040517f8115931f2a1ba`: `codex/admin-integrations-ui-20261128` and `codex/data-portability-worker-import-export-20261128-r1`
- SHA `5c68e5d2648691f6b48a042a047e1d37b40bb943`: `codex/concurrent-tenant-store-session-isolation-v2` and `codex/verify-tenant-scope-on-store-responses`
- SHA `0dfe41bc19922b1beee7690aa2c8a8cb2435b463`: `codex/partner-registry-worker-read-api-20261127` and `codex/placement-registry-read-api-20261127`
- SHA `f8a771f856b2f704c37f9c22dd1aa183478b35e8`: `codex/privacy-request-worker-api-20261128` and `codex/public-api-webhooks-worker-20261128`
- SHA `784510463a764c9a84f78470fc1a98acd82f9e53`: `codex/public-api-normalized-registry-reads-20261128` and `codex/webhook-egress-allowlist-20261128`

These five groups are the only confirmed duplicate *tips* in this snapshot. No branch is marked safe-to-delete: before cleanup, inspect open PR base/head references, branch protection, backup/rollback role, and whether refs are intentionally retained.

## All branch refs and exact HEAD SHA

| Branch | HEAD SHA |
|---|---|
| `codex/admin-integrations-ui-20261128` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` |
| `codex/agency-onboarding-invitations` | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` |
| `codex/agreement-registry-worker-read-api-20261128` | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` |
| `codex/agreement-ui-export-worker-20261128` | `305bcf1b879ec9119c9bd766458d62f6afcdc718` |
| `codex/ai-billing-current-worker-integration-20261129-r1` | `3362f3519ca22391e8756e45183de40f0e8210f8` |
| `codex/ai-billing-owner-role-lock-20261129-r1` | `3d9adf876a0e938cb9caf6564570cf7d5b3e958d` |
| `codex/ai-consent-ui-idempotency-20261128-r1` | `e48a342ccee5c31dfabe1921f93a0799569ae955` |
| `codex/ai-credit-adjustment-ui-contract-20261128-r1` | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` |
| `codex/ai-credit-backup-export-completeness` | `66fcdfaddb07e4e03b657e6ea54ca29ebd90d225` |
| `codex/ai-credit-backup-payload-preflight-20261127` | `3c6de1a4637c688ff3c07190fd377469ead20ef7` |
| `codex/ai-credit-backup-snapshot-export` | `bd8636fabda7d9ff434cd9bc36870f459f06f9a4` |
| `codex/ai-credit-db-reservations-2026-11-27` | `c814b0c6673f9ece21f877904a0b2195f27ec58a` |
| `codex/ai-credit-db-reservations-2026-11-27-v2` | `287aa11a8a2cad4ddec42b28227002960f1b739c` |
| `codex/ai-credit-db-reservations-2026-11-27-v3` | `68497f9aad815041cec7ee3058a88313380be78d` |
| `codex/ai-credit-fifo-admin-adjustments-20261128-r1` | `67b7cd137a21cc68c8887a5def9cf3a862c89392` |
| `codex/ai-credit-ledger-fail-closed-20261127` | `4dab20f1e48ce8e783a76246e1bb6eae2e7665f3` |
| `codex/ai-credit-ledger-month-validation-20261129-r1` | `c31d748308f5a1089f24766510af8ad65eb2881a` |
| `codex/ai-credit-owner-approved-refunds` | `f0bd8750e231c99d4f4e28ca1c1214d056af5c1e` |
| `codex/ai-credit-purchased-admin-spend-order` | `d0035d98b7a3950f4dd4c35c9c73f7699e847932` |
| `codex/ai-credit-reservation-backup-quiescence` | `593f28929037d7413292304a59adb46a49379031` |
| `codex/ai-credit-reservation-lifecycle` | `d5fa8b1e2b63277374d4f3814a2b2dfb8dbd37b7` |
| `codex/ai-credit-reservation-refresh-20261127` | `e04498a8ded6d5f06e7b89630ba50ac4b6bf43ca` |
| `codex/ai-credit-schema-readiness-gate` | `f51304c4814b9dec98795bb79ffd28e301e7a65e` |
| `codex/ai-credit-settlement-invariants-20261127` | `6a7c1c32b82ca6b88ae983830857f675665f96a9` |
| `codex/ai-credit-snapshot-lock-contract-postflight` | `3cd2b8c9f8b8995519559faeb6c361ec9be3232f` |
| `codex/ai-credit-stale-hold-reconciliation` | `6205e99758883e2685dae9cbc16ae2d2ac2ac579` |
| `codex/ai-entitlements-and-fifo-credit-migrations-20261129-r1` | `25725d1761ca10d49880e2785ebd85dd5a7cd933` |
| `codex/ai-interview-evidence-summaries` | `8be45dc9cadcb9b9cb24f95455e6afb8467b6a9f` |
| `codex/ai-resume-candidate-import-review` | `052ba74ec622eeb227ff331584c656e72f18c1d3` |
| `codex/ai-resume-pdf-docx-extraction` | `d6de7c427c2b42693539fcd6b8499c70178265d1` |
| `codex/ai-resume-profile-evidence-validation` | `6b3bb1cf3035ced5d4e0b3c6e9f8f3607d8d3974` |
| `codex/ai-worker-legacy-fallback-guard-20261127` | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` |
| `codex/api-rate-limit-recovery` | `7259de3ecf9a1313948c981f7fc09dba52f88be3` |
| `codex/atomic-backup-ai-ledger-import` | `ecb4fc65fbc85d13cf2fdd72f94329b0dfbebad0` |
| `codex/atomic-cv-retention-audit` | `aa786fbf0d64a11d3292332f5766f97a976deaaf` |
| `codex/atomic-settings-store-audit-20261128-r11` | `73fe1351c1369ed3dae72b974d8ceb4770aea44c` |
| `codex/atomic-team-store-audit-20261128-r11` | `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730` |
| `codex/atomic-vendor-partner-session-revocation-20261127` | `70078f63de95578befe9d75fa7e154d094ee4b14` |
| `codex/atomic-workspace-store-audit-20261128-r11` | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` |
| `codex/backup-export-quiescence-budget-20261127` | `d8c346a355b05d973fae812e50d3456a72837292` |
| `codex/backup-restore-compensation-completeness-20261127` | `79816b1abd22c82d76a72354b524860cade9c7ad` |
| `codex/backup-route-fail-closed-no-legacy-fallback-20261127` | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` |
| `codex/billing-durable-read-plan-catalogue-current-data-migration-20261201-r1` | `428c88b400226259b1410441e3fd55788a85eb18` |
| `codex/billing-durable-read-projection-20261130-r1` | `554556629f55b4f55adecafa54292c131767a6c0` |
| `codex/billing-entitlement-fail-closed-guards` | `83a3b33bbcf5d9951e31ad542a194b6a85378a65` |
| `codex/billing-invoice-payment-source-registry` | `8f1bb911b5576203105a720469352e608c477ce0` |
| `codex/billing-invoice-refund-registry-current-data-migration-20261201-r1` | `b37bdc01140b44876ad6fb7f690e7ad535f2d995` |
| `codex/billing-invoice-refund-registry-worker-20261201-r1` | `57b9f207644bc253b61f8476c425f3b309a53402` |
| `codex/billing-invoice-registry-read-ui-current-data-migration-20261201-r1` | `6ec1a1e69db53757f7242618708b67b0683ad213` |
| `codex/billing-owner-read-draft-catalogue-guard-20261130` | `6501d7006e942b753e978912dbb8a17d08dab5eb` |
| `codex/billing-postgres-verification-bootstrap-20261202-r1` | `c18cbf3e16a6cc2264f60f89c87aeb458ead3b5d` |
| `codex/billing-preview-draft-catalogue-20261130` | `ff668207f2b3f1bc2f2bc13b84136f36c3a02603` |
| `codex/billing-preview-draft-catalogue-clean-20261130` | `b5c3b05480b4a59d97b95ea6f80fad86530f4557` |
| `codex/billing-refund-postgres-ledger` | `32d1386e2c2151c2febed75108df875d682e8ebf` |
| `codex/billing-refund-tax-review-ui-20261201-r1` | `75147116fc09666816ea5d93f2081bce2a5488ff` |
| `codex/candidate-consent-ledger-worker-parity-20261128` | `32f6780e167ee386847d51d5690650892241bf77` |
| `codex/candidate-consent-relational-ledger-20261128` | `3f5a3028c07664dd2d71596b00f1c2b5f81a4c8c` |
| `codex/candidate-duplicate-phone-review-20261128` | `149b6a8f3da2642a5df5cfda58a03fabb9b6a210` |
| `codex/candidate-intake-cv-bulk-281` | `92e718340e5b4075ac7ce3d55d554f689cd0189c` |
| `codex/candidate-registry-ats-reconciliation-20261127` | `16c69e8c676b9e328c776aa005f489b1272d97c4` |
| `codex/candidate-registry-integration-20261127` | `06dc8f7271bda4058c6ca835664d87ad27bee763` |
| `codex/candidate-registry-pipeline-integration-20261127` | `9b3f1bab40f49aad3b8e604f5f44f0a6c8a0b899` |
| `codex/candidate-registry-pipeline-reconciliation-20261127` | `5dab7f4edfc8ab76df3a2ab700d57aa4e854673c` |
| `codex/cashfree-ai-credit-topups-20261128-r1` | `071df2982f3b40f46e9f274050fc9e8ff7a38ad5` |
| `codex/cashfree-contract-fix-on-worker-route-chain-20261128` | `a32d3836b08bbe576f63ed01304f33ed7e85799c` |
| `codex/cashfree-node-sandbox-only-20261129-r1` | `86ffe6d843a3d0bc2727bdb38e0ef5bc72dc1e5c` |
| `codex/cashfree-payment-evidence-read-20261201-r1` | `213ef50a501b296c0d5862cfa64f4d71e3047491` |
| `codex/cashfree-payment-verification-fail-closed` | `50ba8cbe80e245af53872e1cc303a62959d08c86` |
| `codex/cashfree-refund-billing-ui-20261201-r1` | `9568ec6fe90c2487f48415f901c6009f7d85a81f` |
| `codex/cashfree-refund-dual-control-20261201-r1` | `739577a4f62441b26a4b53a86f0efc85770f85c1` |
| `codex/cashfree-refund-evidence-read-20261201-r1` | `e26f497050a015421253caf7fe148d9a66b2b738` |
| `codex/cashfree-refund-evidence-read-projection-20261201-r1` | `39f4208257e9bcc034f91fc8c2dabbd4bb4e9463` |
| `codex/cashfree-refund-initiation-20261201-r1` | `674df50a92e6a34de60c21955b77fdeda0f20cd7` |
| `codex/cashfree-refund-raw-body-signature-tests-20261202-r1` | `2dc0cdfad2740321e60e5c30e3bfa94c288ec945` |
| `codex/cashfree-refund-reconciliation-ledger` | `9034e352dfdec65505d6edc34c52c4103181d233` |
| `codex/cashfree-refund-terminal-source-guard-20261201-r1` | `b9bbe0d5aca93e196c193b6b35823f09a056fa2c` |
| `codex/cashfree-refund-webhook-reconciliation-current-billing-20261201-r1` | `bbd686f57414677e79224112578f47ac83ba113e` |
| `codex/cashfree-sandbox-guard-current-worker-20261129-r1` | `68c66497f91074dae636a969c8917f295eb88571` |
| `codex/cashfree-subscription-tax-snapshot-20261201-r1` | `eb296ab1ec1605b6a2388ee08f07267d657c3067` |
| `codex/cashfree-webhook-contract-fix-20261128` | `e409f576d207fa3fe0871bd7ed972d318be6275b` |
| `codex/cashfree-webhook-event-status-consistency-20261129-r1` | `c130d8a711b1e1eb04cdbdfc012d86b8f005871f` |
| `codex/cashfree-webhook-hardening-current-data-migration-20261129-r1` | `e24519feb682ae2a7b6dae826df0daf5609c55de` |
| `codex/cashfree-webhook-raw-byte-verification-20261128` | `67f0ae6cba3b6a40d1d19c3a8ddc15a36e1ba585` |
| `codex/client-inactive-status-edit-20261202` | `4633308cce36c3779c2094a149ebe9de3cdb34c2` |
| `codex/cloudflare-api-health-endpoint-20261127` | `984b516f1e0fef8dc13ca75ec1147c6dccb1b2fa` |
| `codex/cloudflare-edge-health-route` | `f344fa11e22c4f3549b0ea1cd46757b7cf6cc67b` |
| `codex/cloudflare-only-backend-migration-20261127` | `b51e9dfc2ac22ba6213b75dd57b1a65025566a26` |
| `codex/cloudflare-route-parity-data-inventory-20261127` | `96ae3925b655a86c0202a6b16492080f35c10c74` |
| `codex/collections-issued-invoice-guard-20261201` | `a2dc0b3f8e7f025bd8642300a0160959272a790b` |
| `codex/concurrent-tenant-store-session-isolation-v2` | `5c68e5d2648691f6b48a042a047e1d37b40bb943` |
| `codex/core-agreement-invoice-billing-models` | `3ec99bd91c783273846799c08884148fd59186ff` |
| `codex/core-agreement-relational-ledger` | `8bb326b83602f5dd1917296bf4e9c519431b3fb6` |
| `codex/core-ats-crm-consolidation-20261127` | `d7687588f18ab2d76f432d5416b36bfedc9ed744` |
| `codex/core-ats-crm-on-worker-platform-20261127` | `60505cc12a3e647306fbd5129b43eb8c7937924c` |
| `codex/core-bank-statement-atomic-ledger` | `9ebb2a799487d8cd398753ddbb8e5c9d6d8cfad9` |
| `codex/core-bank-statement-reconciliation` | `7d5b828c23bc6a9c86f53abf1a08fb307be843a5` |
| `codex/core-candidate-consent-evidence` | `e7a0286f4d0ba9dfc34f412e13f5e97d16718470` |
| `codex/core-candidate-consent-guard` | `f800e837a9321fe61e296eb35b935c906c875f43` |
| `codex/core-candidate-consent-ledger-atomic` | `130a347be107e8a35ef460739bc3971ee4235845` |
| `codex/core-candidate-cv-retention-api-guard` | `e6931ccfeca90dab5c06ae8c33c47dc7292e908c` |
| `codex/core-candidate-document-ledger` | `de5a8d4b8540f69505f28f0565308cbef4a0debc` |
| `codex/core-candidate-profile-relational-ledger` | `d0c92f0f272b9d97fdf8483d4a2c2bdb6f38d5a1` |
| `codex/core-candidate-registry-owner-filters-20261127` | `35e2b7682997dd7c4551be44dc1a0b92fdffa401` |
| `codex/core-candidate-registry-paginated-read` | `7a2a148a2eae2e1a1d82cdecb86bb2ba776be1e4` |
| `codex/core-candidate-registry-relational` | `0ec20d37cfc06575a804b9f239645cf01aed187e` |
| `codex/core-candidate-retention-owner-guard-20261127` | `fcbe44ab0f534cfbf9817248e7fbc14514533733` |
| `codex/core-candidate-submission-pipeline-atomic` | `d9790a4498eb432fe2d5ee9afe79087b951c9a74` |
| `codex/core-client-crm-relational-ledger` | `892cf6071e4c0838011989a331ab89ef4440db09` |
| `codex/core-collection-followup-event-log` | `a185fb524a269069722872a907101216ce3ae5b4` |
| `codex/core-collection-receipt-audit-lifecycle` | `c3c542f7acf62590fd0d40a2a3680f24db228d28` |
| `codex/core-interview-consent-conflict-guards` | `ffff3d6811cf79553517086edf09c14747df758e` |
| `codex/core-interview-lifecycle-validation` | `59324b0716ef40333b34385c1eaf8861f406cef6` |
| `codex/core-interview-relational-atomic` | `6a97a5cf30f2686e234b281a6b03db2addbac88c` |
| `codex/core-interview-scheduling-audit` | `59d1d4e01892714b2a9b7e7b4ebeb9ce7458ef2a` |
| `codex/core-issued-invoice-integrity-guard` | `e6276a466011d637370f46cd973d44937ea640a8` |
| `codex/core-offer-document-completion-guard` | `c19af4edca0b2fcc9a9a0673b2d1f90321aa3a24` |
| `codex/core-offer-document-lifecycle` | `667fd9d72c5c491211d62f2d3862685ba5eb6a0c` |
| `codex/core-payment-allocation-atomic-ledger` | `bbdd8a738443a8062cf8bb8ae7fc05e990e825a1` |
| `codex/core-placement-guarantee-relational-atomic` | `c601e5bc330ff8ed05cb86233612d2f6a9b7e86c` |
| `codex/core-placement-lifecycle-validation` | `9d7f010ad1388dfbf3d68affd31a563adefb47ca` |
| `codex/core-recruiter-incentive-ledger-atomic` | `bb99eb74cd98d7533777ea78c7c53823a7aadda6` |
| `codex/core-recruiter-incentive-validation` | `61e8fee80cf0a13446fd4ddd922d73f6b4817b36` |
| `codex/core-registry-search-path-hardening-20261127` | `0c35df0760774eaa05cdb0670a77c39dcd9c3f2b` |
| `codex/core-replacement-guarantee-lifecycle` | `379756fa9ce69a78eaa95fa689fad90438ff3650` |
| `codex/core-reporting-regressions-20261130` | `0fdf388c4d8d4df3338d6efab6749ccf801cc48b` |
| `codex/core-requirement-registry-relational-ledger` | `de32f109f9c4a42cf15f16023516fea3cd414b24` |
| `codex/core-split-payment-allocations` | `2eaecbbae3f0fdc9544f06cb0532d983569bff92` |
| `codex/core-vendor-invoice-document-lock` | `fd3ff7bff488fa1b042235c4ae3db9d521efb26f` |
| `codex/core-vendor-payout-atomic-ledger` | `48dd35b5bad1c1662e1812b89ec2195ec77d71c0` |
| `codex/core-vendor-payout-ledger-reconciliation` | `685e32441cc609c267450e8f35038c37517bf0bf` |
| `codex/core-vendor-payout-payment-ledger` | `c21d77f75d83cc49e9af78c1d74c854ba3977338` |
| `codex/core-vendor-payout-tax-reconciliation` | `7e7d4644e9b083fbb63daeee70180a2c01ee7c02` |
| `codex/credit-note-net-gross-tax-reconciliation` | `4807ea352b4b7018756528ba9abea6c12b012607` |
| `codex/data-migration-active-owner-membership-guard-20261129-r1` | `f16b97ef00e7bf86a439a9fe250135f53283a107` |
| `codex/data-migration-ambiguous-commit-recovery-20261128-r2` | `8f54d40522c63dd8499e62f79c35c4a73b502363` |
| `codex/data-migration-atomic-attachments-current-api-20261129-r1` | `9a806dec566eb693dff11d428727f3ac73b4fa10` |
| `codex/data-migration-atomic-owner-rpc-guard-20261129-r1` | `8b37c5ff499786c5163936ee9c3fdce3932bf0d1` |
| `codex/data-migration-attachment-preview-authorization-20261128-r1` | `01e0ff23a8eb95096f45226b77617c51673c1eca` |
| `codex/data-migration-chunk-context-aad-20261128-r1` | `52bf41d5c210fd0e38527561c38e278786300f9f` |
| `codex/data-migration-client-owner-mapping-20261129-r13` | `6a137a3eeefcbd89bd9baf8f3b58aa9ad68e9502` |
| `codex/data-migration-csv-parser-strict-20261128-r6` | `2e50a0204a5e59de0a00422e812716fb8a20d674` |
| `codex/data-migration-csv-spreadsheet-formula-guard-20261129-r1` | `b8bd60c2acd51865cbaf779cdb98e488699e9a2e` |
| `codex/data-migration-current-platform-owner-attachments-20261129-r3` | `d015deffddb960c8d817edfedb0b1a87216d95ed` |
| `codex/data-migration-database-manifest-guard-20261128-r5` | `e4e2062d2ab8c2d5c6d4596bf99d7cb11caadfad` |
| `codex/data-migration-durable-attachment-resume-20261129-r1` | `d5030ad4ff7ee905cee79887c44c2384611f73be` |
| `codex/data-migration-export-integrity-20261129-r12` | `cc2b8b6f833ca0a400d8f28cf129a6edb8208bf8` |
| `codex/data-migration-export-snapshot-consistency-20261129-r1` | `366beaaec78b8647adcd24c3f2ad73763801bc12` |
| `codex/data-migration-export-snapshot-current-main-20261129-r1` | `edb6796542f1946de9f6b7dab1846fbda1bcfb25` |
| `codex/data-migration-import-submission-conflicts-20261129-r1` | `09f710ad5cc12f2b0c528ed950506f06d9961b08` |
| `codex/data-migration-jobs-foundation-20261128-r1` | `7fb45b6e2774b0514aec9da2c792dcb94b12a0ec` |
| `codex/data-migration-owner-attachments-current-main-20261129-r1` | `e7860e7c0cf003c77e2796d16264bdbbbd6919eb` |
| `codex/data-migration-owner-attachments-main-r1-20261129` | `0094bb907267c2cee92581fab922dfeff2b967de` |
| `codex/data-migration-preserve-business-owner-links-20261129-r12` | `37115e3db9246a3cbdbd93d1bdc7e772e31d96d7` |
| `codex/data-migration-preview-tenant-e2e-20261129-r1` | `af1e947bb6ef4eb0be33833b43a71d7935c5d02e` |
| `codex/data-migration-public-api-integration-20261129-r1` | `3d6c2f5fe509802ebc93841fb249d7e0ba339d19` |
| `codex/data-migration-reconcile-current-worker-20261129-r1` | `f7d7c5c4f5aab787c038c773d022bc47822ff8a4` |
| `codex/data-migration-root-attachment-authorization-20261129-r14` | `5ffe5547c49b5a0a6fc532219d62fad0df9fd2e3` |
| `codex/data-migration-security-hardening-20261128-r1` | `f8e2c845ea62b10044f96679ef08dd8d7063db42` |
| `codex/data-migration-serialized-reconcile-20261128-r3` | `a2dac3358301df4fd4d240a951ba7fa386a5d8d4` |
| `codex/data-migration-source-manifest-idempotency-20261128-r4` | `3da056aecdc3e2729139970743168b94d48e4960` |
| `codex/data-migration-source-row-errors-20261129-r11` | `83eef2692156e4dfd3578def305edf452eb7c75a` |
| `codex/data-migration-submission-portability-20261129-r10` | `00874e69dd8039d833e5eda6eb1dd8c4a1c3d27f` |
| `codex/data-migration-tabular-bounds-20261128-r7` | `f9196c48b40d98b764039e004e57b75167b061a1` |
| `codex/data-migration-xlsx-bounded-decompression-20261128-r1` | `429ba57b12fcb23fee174f809e9dbb3be470e1e3` |
| `codex/data-migration-xlsx-row-integrity-20261128-r8` | `d745b6eb1ebddfbd6f7d9984dcf60cc9e45ad38f` |
| `codex/data-migration-xlsx-xml-boundaries-20261129-r9` | `dea0ba8c8fb8dabc21c0a14a34bbfdd03ba6b5a5` |
| `codex/data-portability-worker-import-export-20261128-r1` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` |
| `codex/document-save-encryption-preflight-20261201` | `f4251d08f052973859932290a54e75359cd9a436` |
| `codex/dpdp-authenticated-privacy-api` | `5b86dffd55a27d283287a367d67204c9b4ebeace` |
| `codex/dpdp-privacy-request-management-ui` | `f22cda0d998fcaa72cacd7c7dae2c6fdf01bc2bb` |
| `codex/dpdp-privacy-request-persistence` | `ec8a7d44f9627ac505a37d9c7f9beeee8f64c5ef` |
| `codex/dpdp-privacy-request-workflow` | `fab59253fb90adef1bac5441a1a9fb32209d4a44` |
| `codex/encrypted-tenant-backup-export-20261127` | `2ed053fba7b630e36543baba771142eb59b0fd41` |
| `codex/encrypted-tenant-backup-export-20261127-v2` | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` |
| `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` | `46c80bc5bc8f57094828d7510904557478f1ae2f` |
| `codex/fail-closed-cloud-store-context` | `9e2646a664dd9c54ca12254bd277eeee6e218606` |
| `codex/finance-approval-permission-guard` | `3bf90ea6d4eb2997708a61f90e1fb6b9a962175c` |
| `codex/finance-register-ui-server-pagination-20261128` | `8e43d43a263a126e4c80e5abb2db9bbc037a3486` |
| `codex/finance-registry-worker-read-api-20261127` | `383362ba42eeb676f552ae54d6d291ef4698f9e2` |
| `codex/fix-ai-assistant-jsx-build-blocker` | `f10d9f7d79fc43c5a4ad241de2181b27522fecfd` |
| `codex/fix-ai-credit-month-validation` | `1d9f29e41086f20bd6af0aa74b6144b731a071b5` |
| `codex/fix-platform-admin-controls-migration-sql-20261128` | `d618b2224613af38dab26063f0f2c050eeb29478` |
| `codex/fix-requirement-registry-sql-delimiters-20261127` | `decc98463866076761477aee5748367567a60d64` |
| `codex/fix-worker-route-parity-test-20261127` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` |
| `codex/gemini-api-integration-20261127` | `fefb91f24b85919b13fe3dbe4137fcc79743a1df` |
| `codex/harden-ai-cv-document-extraction` | `38a98bab9244147591435184b522c86335ec74cd` |
| `codex/harden-placement-incentive-rpc-search-path-20261127` | `7b0b3419a3d00a931786e3eee16d91250ee29574` |
| `codex/harden-tenant-membership-sync-search-path-20261127` | `726bfad3e51273ae892ebf532ef68494804befb2` |
| `codex/integrations-data-migration-foundation-20261128-r1` | `034a1f59bf47aced920a73681ac1bee592a1cac2` |
| `codex/integrations-role-catalog-worker-20261128` | `f94517eeee16bace259c322e8c0813f806b1b330` |
| `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` |
| `codex/interview-registry-ui-worker-pagination-20261128` | `4fbc20029a04f8d20c99da11c9cf77be0a3736ab` |
| `codex/interview-requirement-lifecycle-20261201` | `8e3899d0f865baf45fc6864d6e6207d31f59bd7a` |
| `codex/invoice-adjustment-webhook-outbox-20261129` | `87893da0a4f873872d798d6d8b1ab915c39e9b2a` |
| `codex/invoice-registry-preflight` | `69480f9c85e0291cdd8a9bdde1a9666e1290f992` |
| `codex/live-tenant-rls-grants-postflight` | `18a19af5517ec81a8f515253eb2d2d04354aac64` |
| `codex/local-ai-candidate-consent-matching-20261201-r1` | `213a091963a38bccda174804e586a0ae304db844` |
| `codex/membership-disable-durable-session-revocation-20261127` | `f5250dc514f72def1316857bb32fd77dbb992a1a` |
| `codex/membership-empty-state-reconciliation` | `9e8c11161d308852008b41a4027bf6a2aa56a58c` |
| `codex/node-ai-credit-reservations-atomic-data-migration-base-20261129-r1` | `e979a1ec1945e6d76dbcdc3dd73df0223d3e5f17` |
| `codex/node-ai-credit-reservations-current-billing-registry-20261201-r1` | `1fc437c1241beaef879b36812bbb5f39a352e031` |
| `codex/node-ai-credit-reservations-current-migration-stack-20261129-r1` | `8d009029a8c9b09a196e1cb9ded88a69cee3e9e3` |
| `codex/node-ai-credit-reservations-current-worker-20261129-r1` | `fdae107c7072a922112b3ebf0209ddececc06c26` |
| `codex/node-ai-credit-reservations-versioned-current-data-migration-20261201-r1` | `a0660d24bc9e498db228d9cd6c337cd78ca0f476` |
| `codex/node-cloud-ai-credit-reservations-20261129-r1` | `2ffb1e436306d5329072d5e955994a34e28465ae` |
| `codex/normalized-invoice-followup-ledger-20261129` | `326bb2d1c1f3cee30d57dcc094155e09b78d2004` |
| `codex/normalized-partner-ownership-20261129` | `1faf0586054842e08b5a77408fae71ff60f8c196` |
| `codex/normalized-partner-registry-webhooks-20261129` | `0c2c001e266622a1fe7a2154212384fdcc09a529` |
| `codex/open-api-webhooks-worker-foundation-20261128` | `6f04c9cd97a315e067e3cee4776b1de575094d85` |
| `codex/partner-registry-worker-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` |
| `codex/payment-ledger-webhook-outbox-20261129` | `45cc2672a1474297b9abee794d78e32bd7e3c9bc` |
| `codex/placement-registry-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` |
| `codex/platform-admin-atomic-controls-rpc-20261128-r11` | `e91152a2096869189b66c3ce3d035576a8538631` |
| `codex/platform-admin-cross-tenant-route-denials` | `389cb8f2a0f54aee00f73ac2d6830800b46f7fa2` |
| `codex/platform-admin-plan-catalogue-20261201-r1` | `eb84290e535bcf63581d7132ade1398a83963655` |
| `codex/platform-admin-plan-catalogue-current-data-migration-20261201-r2` | `9a89195a7f6a0d357433ae99474c4fec6afd0a5a` |
| `codex/platform-admin-readonly-details-and-authorization-20261127` | `d369a02aa693da7d4c3e17f53789cdac47fa15ca` |
| `codex/platform-foundation-migration-ledger-reconcile-20261130` | `9bbf862c2a8376b296d95825da678373c7799494` |
| `codex/platform-foundation-production-env-marker-20261202` | `65cada9ad244bb971577223edee610c2712fe8cf` |
| `codex/platform-foundation-storage-security-postflight-20261201` | `05c2a7c7cd18a141ab9bc891da70f71be0907e81` |
| `codex/preserve-staged-files-on-document-rollback-failure-20261127` | `0e5e95ea3c50df4f1dadcc2c6c791673678b24d5` |
| `codex/preview-shared-db-write-guard-20261202-r1` | `18cce8a8449691bb5e17ce5436ea025ac7a91e8a` |
| `codex/preview-supabase-isolation-guard-v2` | `b69eb20b514158918c5ca1d73b308a622aa2b938` |
| `codex/privacy-request-worker-api-20261128` | `f8a771f856b2f704c37f9c22dd1aa183478b35e8` |
| `codex/privacy-retention-date-validation` | `19ea4380f1c334eb803680778ca213d4b3115242` |
| `codex/private-document-storage-overhead-guard-20261202-r1` | `7521336d1498f7a989c2e01bb37967ce2844f3da` |
| `codex/private-file-tenant-prefix-isolation-20261127` | `66567bff750374e6bfe1b41a3bd7c75edf8188a0` |
| `codex/public-api-active-owner-membership-guard-20261129-r1` | `c43184799fe72d68c608f150d3cbf4f0e7ea4c69` |
| `codex/public-api-admin-ui-canonical-20261129-r2` | `f2960b1ab14fd0d6b5e8613f2a7a8494f8e143a1` |
| `codex/public-api-admin-ui-current-platform-20261129-r3` | `d4fa2af79d8e4bdc95512f9394cc24b55fcc5a88` |
| `codex/public-api-agreement-detail-outbox-20261129` | `7a0514e82c5309ad07da06bb2eb0356fd48da198` |
| `codex/public-api-candidate-detail-read-20261128` | `23a1d5e32d65f7285a3631f3a7dbb7d2aa5e70f7` |
| `codex/public-api-client-detail-read-20261128` | `db418fddad714bd03fc531ff072c422b2bed6ae8` |
| `codex/public-api-client-registry-read-20261128` | `1060ab515f247cc6512bbf3ea97116c713dee0fd` |
| `codex/public-api-detail-query-guards-20261129-r1` | `d1a7998376c4372bd9aaf8fbcb6f97e5d8a79f8e` |
| `codex/public-api-duplicate-query-guards-20261129-r1` | `259a5be999cb6883d19f430808d38001e7880509` |
| `codex/public-api-finance-detail-20261129` | `27049375822124b7c9d84970653e3c91207649f8` |
| `codex/public-api-integrations-ui-20261129-r1` | `4ac3a17d3935c9599add73f5033f472a57a8aaec` |
| `codex/public-api-interview-detail-read-20261129` | `b1ee774595959eef80bb5774d20e47f2a10365fa` |
| `codex/public-api-no-legacy-proxy-guard-20261128` | `a0453239972f0fa75cf55272ebfa2f358cd066da` |
| `codex/public-api-normalized-ats-reads-20261128` | `92dff5cb84a5ca44958d3c92239c972a5d0d5289` |
| `codex/public-api-normalized-finance-agreement-reads-20261128` | `4cb47aee4adec521ae3db35aecda437b48948deb` |
| `codex/public-api-normalized-registry-reads-20261128` | `784510463a764c9a84f78470fc1a98acd82f9e53` |
| `codex/public-api-partner-detail-read-20261128` | `76d3b3c36237aa8826ab1645a5477afd773c0917` |
| `codex/public-api-partner-workspace-read-20261128` | `50ecc5d4450acbc6cbe1f5798a22dae47ca68fb0` |
| `codex/public-api-placement-detail-outbox-20261129` | `4722481d50b9104887882abc2e9242c8d77a32bc` |
| `codex/public-api-requirement-detail-read-20261128` | `d226437cc95a0c5d5aa01e0896e74ddf58c70ae0` |
| `codex/public-api-submission-detail-outbox-20261129` | `6cb9c9562571fd665116625e81dc674b8a5ff537` |
| `codex/public-api-submission-registry-read-20261128` | `d1e020e53c1baafb2ca3abb9ed944034962b0c93` |
| `codex/public-api-validation-contracts-20261128` | `3aa758c0a29bda8e5904696fe9193d13efc866f2` |
| `codex/public-api-webhooks-worker-20261128` | `f8a771f856b2f704c37f9c22dd1aa183478b35e8` |
| `codex/recruitos-clean-consolidation-20261129` | `548585d88a8da12f41b775901ef6983b2128ea9b` |
| `codex/recruitos-consolidation-2026-11-27` | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` |
| `codex/recruitos-current-status-docs` | `4835be99cc7cba3ca3bade3033d454bde0064288` |
| `codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11` | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` |
| `codex/render-backup-local-source-completeness-20261127` | `b9dacb58d86c153eeb3453c30ce6742f2e0963c3` |
| `codex/render-backup-read-budget-and-scope-20261127` | `a8d099d09a4484faeed051502b823ddda62b1a4f` |
| `codex/render-backup-source-attestation-20261127` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` |
| `codex/render-tenant-binding-safe-check-20261127` | `6d90c25801a4bb0c408b2e04c78f5f3f84f2bbc8` |
| `codex/requirement-registry-pinned-search-path-20261127` | `8243c5b28f9c4b29e9c662bd858fba3669ef8da3` |
| `codex/requirements-registry-read-api-20261127` | `82634100d50f701462e04e3b4a5c65b00675ccb8` |
| `codex/requirements-safe-tat-deadline-20261202` | `839fdcc87f62576a886421ff5445f8e512f57d00` |
| `codex/restore-mixed-file-stage-compensation-20261127` | `e4678f7604b29ae2650f65ddb9f98ff0746746ce` |
| `codex/restore-private-file-key-validation-20261127` | `247a3c3cf6b279cb321c9921625bd93c4b646c5b` |
| `codex/submission-pipeline-registry-worker-read-20261128` | `2f2df6371a335d18874d27a89a8c6a78854286ec` |
| `codex/submission-pipeline-ui-worker-pagination-20261128` | `58d814e18870bea2f425633706973740c0d45b31` |
| `codex/supabase-ai-credit-reservation-rpcs` | `6bc062e9b01023c59759245d23af1ca4039607af` |
| `codex/team-api-strict-boolean-validation-20261128-r11` | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` |
| `codex/tenant-bound-signed-backups` | `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` |
| `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` |
| `codex/tenant-registry-preflight` | `e5fcb06a05d42ad53ef441448a98efabf04283ea` |
| `codex/tenant-scoped-worker-login-throttle` | `832928d7fde50580504b33bb579e268519a53990` |
| `codex/tenant-session-rpc-active-membership-guard-20261127` | `a2046f7af7a29dc949855c0726dbca8ad7715b31` |
| `codex/tenant-session-rpc-membership-guard` | `f1d5e766392f9d8785c7e2304a782214955cdd76` |
| `codex/vendor-payout-worker-integration-20261127` | `63c0b55e348c094d8a562bad430770a8174c33d5` |
| `codex/verify-tenant-scope-on-store-responses` | `5c68e5d2648691f6b48a042a047e1d37b40bb943` |
| `codex/verify-worker-session-response-identity` | `f8596554cbbaf8a53274548d07dcabb39eed0771` |
| `codex/webhook-204-response-test-fix-20261129-r1` | `2367271f43cfc3a8814b62b5da76ad7290dcee0e` |
| `codex/webhook-claim-finalization-20261129-r1` | `09b43c1a2dda1f70475c89e07ffd81a281324ee9` |
| `codex/webhook-egress-allowlist-20261128` | `784510463a764c9a84f78470fc1a98acd82f9e53` |
| `codex/webhook-node-receiver-reference-20261128` | `af7cf9f1368072fd197b93c005f5ae91a2a1f035` |
| `codex/webhook-receiver-replay-tests-20261129-r1` | `767d722698a395f4716bef6cbfab918d53c317d2` |
| `codex/webhook-receiver-transactional-inbox-20261128` | `2c09a797ce227d724496b1d83f97e71b7003281c` |
| `codex/wire-ai-credit-reservation-worker-flow` | `db9b0335e07a8b1b76ebba24cdb52467ac304ad7` |
| `codex/wire-ai-generation-reservation-ledger` | `38b20250cf543e00bb21eadd305eb2f58419eb5d` |
| `codex/worker-ai-billing-current-data-migration-20261129-r1` | `cbec03aa9228997d7e0f8f8b0444194a6b4a32cc` |
| `codex/worker-ai-billing-current-data-migration-20261129-r2` | `218b33782eeb457b24fc6c09e953d2fc813ec9b4` |
| `codex/worker-ai-billing-current-data-migration-main-20261129-r1` | `310dd9cef76f25c27f56a5a9fd051200df732356` |
| `codex/worker-ai-billing-native-integration-20261127` | `7cd0150e0975ad2e6972f677758679b70ae93570` |
| `codex/worker-ai-billing-native-integration-20261127-r2` | `6289749d8dbe22c2a8445b8822844ef84a9588ab` |
| `codex/worker-ai-billing-rpc-routes-20261127` | `ceac71c7b7f30069d730f7abb2e355db38b51f24` |
| `codex/worker-ai-consent-grant-withdraw-20261128-r1` | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` |
| `codex/worker-ai-credit-ledger-adjustment` | `185b35f2b67d61acefaa848b20fa5f6ba6d41454` |
| `codex/worker-ai-entitlements-consent-integration-20261127` | `fe28e94349224ed4bdc95d40f8a75da78ba862ed` |
| `codex/worker-ai-resume-text-extraction-20261128-r1` | `a2d51392b335a5c448516ba82eae57de7a6af180` |
| `codex/worker-api-origin-hardening` | `9db19d1492bb5258ad88c45c51a1cc64afc34347` |
| `codex/worker-backup-ledger-integrity` | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` |
| `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` |
| `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | `a39e948635b4472674d4119a404e1d133a26231a` |
| `codex/worker-billing-lifecycle-integrated-20261128` | `00bed96ca5339020630e74fd8f730047d4173c12` |
| `codex/worker-billing-read-api` | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` |
| `codex/worker-billing-route-registration-20261128-r1` | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` |
| `codex/worker-billing-subscription-cashfree-current-20261129-r5` | `443a71b879c4ac2407f6969cd7fbbcf58342e3bb` |
| `codex/worker-cashfree-sandbox-routes-20261129-r1` | `7f211eda489a4d08d30bcde04e5ce3965828c489` |
| `codex/worker-concurrent-tenant-context-regression` | `51183264ae6d714782bd4373a0af1642b9a2f41b` |
| `codex/worker-cross-tenant-store-session-tests` | `a0cb39d8acfec97e4637ae330a55b01f8b69b4e8` |
| `codex/worker-cutover-integration-main-20261128-r11` | `4eb618f521d1a27c8f26f8987e486da5af175876` |
| `codex/worker-data-migration-current-foundation-20261129-r1` | `1fb5f39cd4898000da1be296863e4e00fc9b18d0` |
| `codex/worker-gemini-current-data-migration-20261129-r1` | `49b64ea00c7bd41113cf395276d1bb54648b1f7e` |
| `codex/worker-gemini-current-platform-data-migration-20261129-r4` | `1cb38ef70ef58f1cdd50bbb2bb2094e426160d72` |
| `codex/worker-gemini-current-public-api-stack-20261129-r1` | `d5a0dc3eec29f55076b8b6cad98fdaed54e57d67` |
| `codex/worker-gemini-model-discovery-20261128-r12` | `5fb27698f816505fe0d03dc8adad8edeeca90627` |
| `codex/worker-main-data-migration-integration-20261129-r1` | `ad54683d81788fd74f5a4e47e9421147f7e3a277` |
| `codex/worker-main-data-migration-integration-20261129-r2` | `780f4c736538d365c8d8df975f0b515ad22f4c8c` |
| `codex/worker-native-ai-gemini-reservations-20261127` | `656d07ef7e7c267840f679160dde4e740d042a1b` |
| `codex/worker-native-fallback-guard-and-ai-route-registry-20261127` | `612233c317e47e7d2e92ac3ac618d2413bccdf17` |
| `codex/worker-no-fallback-rollback-contract` | `47108205d351e7db3e96e983dad69bb452674bc7` |
| `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` |
| `codex/worker-preview-config-validation` | `462036b9a2439ab28611a280bd43176c86b93365` |
| `codex/worker-preview-tenant-isolation-guard` | `d7c3988505baca0cbf94d5b04286e843958f154c` |
| `codex/worker-private-document-storage` | `07cf7d38afbdfb64d27ebba3519f53e824538eef` |
| `codex/worker-request-scoped-tenant-selector` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` |
| `codex/worker-route-config-fail-closed` | `048feddc32e77632254570f74295b294339e8644` |
| `codex/worker-route-method-fail-closed-20261128-r11` | `932ccf663db70aab91751646b099f7c322ca67a5` |
| `codex/worker-session-store` | `39da20bf4b057d91354da33d1826b21376659bae` |
| `codex/worker-streaming-json-body-limits-20261128-r11` | `c685c57a62b7b89743b0b8cf343421372aafa3e5` |
| `codex/worker-supabase-tenant-store` | `71696a10a801d79c20b198f2ef80c99c0ad7ed5f` |
| `development` | `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6` |
| `fix/demo-e2e-findings-2026-11-26` | `ee6804301c3b1bebee873bce634025b19ab55a5f` |
| `main` | `c2c47cbd062e3427bb21c05bebce2554c35290d6` |

## PR census

### Merged PRs

- [#313 Phase 0: RecruitOS baseline and phased development plan](https://github.com/recruitosapp-collab/RecruitOS/pull/313) — merged 2026-12-11T11:20:35Z; merge commit `e854cf5a5f0448aee8ad3c26fa71ecbabe345e99`; codex/recruitos-clean-consolidation-20261129 ← codex/recruitos-phase0-baseline-20261205.
- [#275 Reject invalid Public API list queries before tenant reads](https://github.com/recruitosapp-collab/RecruitOS/pull/275) — merged 2026-11-29T15:07:01Z; merge commit `80264f35e950b8c932c06d58e4c41031f7c94d61`; codex/worker-cutover-integration-main-20261128-r11 ← codex/public-api-query-preflight-20261129-r1.
- [#254 Reject signed data archives across Preview and Production boundaries](https://github.com/recruitosapp-collab/RecruitOS/pull/254) — merged 2026-11-29T06:28:14Z; merge commit `4e7e5d4752b55af26c299f2f1e151f8f3ee3b065`; codex/worker-cutover-integration-main-20261128-r11 ← codex/data-migration-same-environment-archive-guard-20261129-r1.
- [#245 Integrate Public API v1 and webhooks into canonical Worker](https://github.com/recruitosapp-collab/RecruitOS/pull/245) — merged 2026-11-29T05:39:20Z; merge commit `a53e2d11101265868e45b8adf9facaa5c6f7ed25`; codex/worker-cutover-integration-main-20261128-r11 ← codex/public-api-current-worker-integration-20261129-r1.
- [#19 Add gated Worker-native agency settings API](https://github.com/recruitosapp-collab/RecruitOS/pull/19) — merged 2026-11-24T12:15:46Z; merge commit `b714c7a6840ca05a1760b106e3437d2c2667beba`; main ← codex/worker-settings-api.
- [#18 Add Worker team, role and audit APIs with atomic user updates](https://github.com/recruitosapp-collab/RecruitOS/pull/18) — merged 2026-11-24T12:12:30Z; merge commit `dc1c55e057bad5e3959deab03a0c4fb7a8de751d`; main ← codex/worker-team-read-routes.
- [#17 Add gated Worker-native workspace API](https://github.com/recruitosapp-collab/RecruitOS/pull/17) — merged 2026-11-24T12:05:55Z; merge commit `12140fa9835e581b6b1420c02e3e6257a7abf3e4`; main ← codex/worker-workspace-api.
- [#16 Wire encrypted private document API into Cloudflare Worker](https://github.com/recruitosapp-collab/RecruitOS/pull/16) — merged 2026-11-24T12:03:07Z; merge commit `a417a537283ea4959e5bf259a9c57b60d063eabd`; main ← codex/worker-document-api.
- [#15 Migrate RecruitOS authentication and atomic owner setup to Cloudflare](https://github.com/recruitosapp-collab/RecruitOS/pull/15) — merged 2026-11-24T11:58:01Z; merge commit `c48b519249a2c467da38671e75799c68a61b5c56`; main ← codex/worker-native-login.
- [#14 Add legacy-compatible Worker password authentication primitives](https://github.com/recruitosapp-collab/RecruitOS/pull/14) — merged 2026-11-24T11:48:38Z; merge commit `844b43e158036f92c7ba70dda871f8fa6e41b03e`; main ← codex/worker-password-compatibility.
- [#13 Migrate auth session reads and logout to Cloudflare Worker](https://github.com/recruitosapp-collab/RecruitOS/pull/13) — merged 2026-11-24T09:43:16Z; merge commit `9eec0319f74ac692be08160dc9e5e212ae7a3e40`; main ← codex/worker-auth-session-routes.
- [#12 Add tenant-scoped durable Worker sessions](https://github.com/recruitosapp-collab/RecruitOS/pull/12) — merged 2026-11-24T09:39:48Z; merge commit `c0c2e4ff5eb0769bccf07afb0688b88a7efa70be`; main ← codex/worker-session-store.
- [#11 Add Cloudflare-compatible encrypted private document storage](https://github.com/recruitosapp-collab/RecruitOS/pull/11) — merged 2026-11-24T09:38:19Z; merge commit `651b3edc45803db6bd2fff5a0c914da281cb518a`; main ← codex/worker-private-document-storage.
- [#10 feat: add Worker-native tenant-scoped Supabase store adapter](https://github.com/recruitosapp-collab/RecruitOS/pull/10) — merged 2026-11-24T09:29:45Z; merge commit `6213e82fe23ce3970be7962d68431e0f17903bd3`; main ← codex/worker-supabase-tenant-store.
- [#9 feat: add Cloudflare edge runtime health endpoint](https://github.com/recruitosapp-collab/RecruitOS/pull/9) — merged 2026-11-24T09:27:56Z; merge commit `da13155dd5d87ddb37da4762bd0fc71655c70c1d`; main ← codex/cloudflare-edge-health-route.
- [#8 fix: reconcile stale memberships for empty workspaces](https://github.com/recruitosapp-collab/RecruitOS/pull/8) — merged 2026-11-24T09:26:50Z; merge commit `7017a2a8e05f3e1eea9d2b910cceeff1cf89ebbd`; main ← codex/membership-empty-state-reconciliation.
- [#7 fix(worker): validate configured API origin](https://github.com/recruitosapp-collab/RecruitOS/pull/7) — merged 2026-11-24T09:22:41Z; merge commit `5cea598a0a4ed20579ac753c6a4badea2915ade4`; main ← codex/worker-api-origin-hardening.
- [#6 docs: reconcile RecruitOS launch status with live infrastructure](https://github.com/recruitosapp-collab/RecruitOS/pull/6) — merged 2026-11-24T09:22:56Z; merge commit `e43a5c12402a189df246cff03b88bb999a352b0c`; main ← codex/recruitos-current-status-docs.
- [#4 Fix RecruitOS Cloudflare API proxy and release checks](https://github.com/recruitosapp-collab/RecruitOS/pull/4) — merged 2026-11-22T17:53:03Z; merge commit `deffba8430f43d1a56992315f5419309486592b5`; production-readiness ← codex/cloudflare-api-proxy-release.
- [#1 Prepare RecruitOS production launch plan and CI](https://github.com/recruitosapp-collab/RecruitOS/pull/1) — merged 2026-11-22T19:01:37Z; merge commit `0cd97f2836372dc1ab495c0718feb73c46d7b749`; main ← production-readiness.

### Closed without merge

- [#314 Sync latest main handoff into RecruitOS consolidation](https://github.com/recruitosapp-collab/RecruitOS/pull/314) — closed without merge; base `codex/recruitos-clean-consolidation-20261129`, head `main`.
- [#283 Billing Preview: show proposed plans while publication is pending](https://github.com/recruitosapp-collab/RecruitOS/pull/283) — closed without merge; base `codex/candidate-intake-cv-bulk-281`, head `codex/billing-preview-draft-catalogue-20261130`.
- [#261 Port API & Webhooks Admin UI to latest canonical Worker branch](https://github.com/recruitosapp-collab/RecruitOS/pull/261) — closed without merge; base `codex/worker-cutover-integration-main-20261128-r11`, head `codex/public-api-admin-ui-canonical-20261129-r2`.
- [#258 Add owner-only Admin API and Webhooks management UI](https://github.com/recruitosapp-collab/RecruitOS/pull/258) — closed without merge; base `codex/worker-cutover-integration-main-20261128-r11`, head `codex/public-api-integrations-ui-20261129-r1`.
- [#246 Combine tenant-scoped Data Migration with canonical Public API Worker routes](https://github.com/recruitosapp-collab/RecruitOS/pull/246) — closed without merge; base `codex/public-api-current-worker-integration-20261129-r1`, head `codex/data-migration-public-api-integration-20261129-r1`.
- [#228 Integrate tenant-scoped Data Migration into the main-based Worker](https://github.com/recruitosapp-collab/RecruitOS/pull/228) — closed without merge; base `codex/worker-cutover-integration-main-20261128-r11`, head `codex/worker-main-data-migration-integration-20261129-r1`.
- [#134 Add Google Gemini provider to RecruitOS AI Assistant](https://github.com/recruitosapp-collab/RecruitOS/pull/134) — closed without merge; base `main`, head `codex/gemini-api-integration-20261127`.
- [#117 Add durable, tenant-scoped AI credit reservations](https://github.com/recruitosapp-collab/RecruitOS/pull/117) — closed without merge; base `codex/recruitos-consolidation-2026-11-27`, head `codex/ai-credit-db-reservations-2026-11-27`.
- [#63 Fail closed when enabled Worker routes lack runtime configuration](https://github.com/recruitosapp-collab/RecruitOS/pull/63) — closed without merge; base `codex/preview-supabase-isolation-guard-v2`, head `codex/worker-route-config-fail-closed`.
- [#60 Disconnect Wrangler Preview from production Supabase](https://github.com/recruitosapp-collab/RecruitOS/pull/60) — closed without merge; base `codex/worker-preview-tenant-isolation-guard`, head `codex/preview-supabase-isolation-guard-v2`.
- [#35 Require audited offer documents before placement joining](https://github.com/recruitosapp-collab/RecruitOS/pull/35) — closed without merge; base `codex/core-agreement-invoice-billing-models`, head `codex/core-offer-document-completion-guard`.
- [#2 Route RecruitOS API through Cloudflare Worker](https://github.com/recruitosapp-collab/RecruitOS/pull/2) — closed without merge; base `production-readiness`, head `codex/cloudflare-api-proxy`.

### Open / pending PRs

- [#312 Fail closed on Cashfree webhook verification and digest errors](https://github.com/recruitosapp-collab/RecruitOS/pull/312) — Draft; `codex/cashfree-refund-raw-body-signature-tests-20261202-r1` → `codex/cashfree-refund-terminal-source-guard-20261201-r1`; head `2dc0cdfad2740321e60e5c30e3bfa94c288ec945`; base `b9bbe0d5aca93e196c193b6b35823f09a056fa2c`.
- [#311 Make requirement TAT deadlines safe for malformed dates](https://github.com/recruitosapp-collab/RecruitOS/pull/311) — Draft; `codex/requirements-safe-tat-deadline-20261202` → `codex/recruitos-clean-consolidation-20261129`; head `839fdcc87f62576a886421ff5445f8e512f57d00`; base `e854cf5a5f0448aee8ad3c26fa71ecbabe345e99`.
- [#310 Preserve Inactive status when editing CRM clients](https://github.com/recruitosapp-collab/RecruitOS/pull/310) — Draft; `codex/client-inactive-status-edit-20261202` → `codex/recruitos-clean-consolidation-20261129`; head `4633308cce36c3779c2094a149ebe9de3cdb34c2`; base `e854cf5a5f0448aee8ad3c26fa71ecbabe345e99`.
- [#309 Fail closed Preview database writes until isolation is verified](https://github.com/recruitosapp-collab/RecruitOS/pull/309) — Draft; `codex/preview-shared-db-write-guard-20261202-r1` → `codex/cashfree-refund-terminal-source-guard-20261201-r1`; head `18cce8a8449691bb5e17ce5436ea025ac7a91e8a`; base `b9bbe0d5aca93e196c193b6b35823f09a056fa2c`.
- [#308 Make disposable billing PostgreSQL verification manually dispatchable](https://github.com/recruitosapp-collab/RecruitOS/pull/308) — Draft; `codex/billing-postgres-verification-bootstrap-20261202-r1` → `main`; head `c18cbf3e16a6cc2264f60f89c87aeb458ead3b5d`; base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- [#307 Fix Billing refund detail and tax-review projections](https://github.com/recruitosapp-collab/RecruitOS/pull/307) — Draft; `codex/billing-refund-tax-review-ui-20261201-r1` → `codex/cashfree-refund-billing-ui-20261201-r1`; head `75147116fc09666816ea5d93f2081bce2a5488ff`; base `9568ec6fe90c2487f48415f901c6009f7d85a81f`.
- [#306 Enforce webhook-only terminal refund outcomes](https://github.com/recruitosapp-collab/RecruitOS/pull/306) — Draft; `codex/cashfree-refund-terminal-source-guard-20261201-r1` → `codex/cashfree-refund-billing-ui-20261201-r1`; head `b9bbe0d5aca93e196c193b6b35823f09a056fa2c`; base `9568ec6fe90c2487f48415f901c6009f7d85a81f`.
- [#305 Add Owner Billing refund request, approval and sandbox submission UI](https://github.com/recruitosapp-collab/RecruitOS/pull/305) — Draft; `codex/cashfree-refund-billing-ui-20261201-r1` → `codex/cashfree-refund-initiation-20261201-r1`; head `9568ec6fe90c2487f48415f901c6009f7d85a81f`; base `674df50a92e6a34de60c21955b77fdeda0f20cd7`.
- [#304 Add default-off Cashfree refund initiation with dual-owner control](https://github.com/recruitosapp-collab/RecruitOS/pull/304) — Draft; `codex/cashfree-refund-initiation-20261201-r1` → `codex/cashfree-refund-dual-control-20261201-r1`; head `674df50a92e6a34de60c21955b77fdeda0f20cd7`; base `739577a4f62441b26a4b53a86f0efc85770f85c1`.
- [#303 Enforce two-Owner control for billing refunds](https://github.com/recruitosapp-collab/RecruitOS/pull/303) — Draft; `codex/cashfree-refund-dual-control-20261201-r1` → `codex/cashfree-payment-evidence-read-20261201-r1`; head `739577a4f62441b26a4b53a86f0efc85770f85c1`; base `213ef50a501b296c0d5862cfa64f4d71e3047491`.
- [#302 Add Owner-only Cashfree payment reconciliation evidence read](https://github.com/recruitosapp-collab/RecruitOS/pull/302) — Draft; `codex/cashfree-payment-evidence-read-20261201-r1` → `codex/cashfree-subscription-tax-snapshot-20261201-r1`; head `213ef50a501b296c0d5862cfa64f4d71e3047491`; base `eb296ab1ec1605b6a2388ee08f07267d657c3067`.
- [#301 Fix Cashfree subscription GST snapshot and billing release regressions](https://github.com/recruitosapp-collab/RecruitOS/pull/301) — Draft; `codex/cashfree-subscription-tax-snapshot-20261201-r1` → `codex/cashfree-refund-evidence-read-20261201-r1`; head `eb296ab1ec1605b6a2388ee08f07267d657c3067`; base `e26f497050a015421253caf7fe148d9a66b2b738`.
- [#300 Expose Owner-only Cashfree refund reconciliation evidence in Billing](https://github.com/recruitosapp-collab/RecruitOS/pull/300) — Draft; `codex/cashfree-refund-evidence-read-20261201-r1` → `codex/cashfree-refund-webhook-reconciliation-current-billing-20261201-r1`; head `e26f497050a015421253caf7fe148d9a66b2b738`; base `bbd686f57414677e79224112578f47ac83ba113e`.
- [#299 Add Cashfree refund webhook reconciliation (sandbox-only, default-off)](https://github.com/recruitosapp-collab/RecruitOS/pull/299) — Draft; `codex/cashfree-refund-webhook-reconciliation-current-billing-20261201-r1` → `codex/local-ai-candidate-consent-matching-20261201-r1`; head `bbd686f57414677e79224112578f47ac83ba113e`; base `213a091963a38bccda174804e586a0ae304db844`.
- [#298 Show all non-terminal requirements in interview linking](https://github.com/recruitosapp-collab/RecruitOS/pull/298) — Draft; `codex/interview-requirement-lifecycle-20261201` → `codex/recruitos-clean-consolidation-20261129`; head `8e3899d0f865baf45fc6864d6e6207d31f59bd7a`; base `cd1b014badfa050fdf91e8ed2acec613d41e069b`.
- [#297 Enforce issued-invoice eligibility for Collections receipts](https://github.com/recruitosapp-collab/RecruitOS/pull/297) — Draft; `codex/collections-issued-invoice-guard-20261201` → `codex/recruitos-clean-consolidation-20261129`; head `a2dc0b3f8e7f025bd8642300a0160959272a790b`; base `cd1b014badfa050fdf91e8ed2acec613d41e069b`.
- [#296 Gate local candidate CV analysis and matching on explicit AI consent](https://github.com/recruitosapp-collab/RecruitOS/pull/296) — Draft; `codex/local-ai-candidate-consent-matching-20261201-r1` → `codex/node-ai-credit-reservations-current-billing-registry-20261201-r1`; head `213a091963a38bccda174804e586a0ae304db844`; base `1fc437c1241beaef879b36812bbb5f39a352e031`.
- [#295 Port durable Node/Ollama AI credit reservations to current billing chain](https://github.com/recruitosapp-collab/RecruitOS/pull/295) — Draft; `codex/node-ai-credit-reservations-current-billing-registry-20261201-r1` → `codex/billing-invoice-registry-read-ui-current-data-migration-20261201-r1`; head `1fc437c1241beaef879b36812bbb5f39a352e031`; base `6ec1a1e69db53757f7242618708b67b0683ad213`.
- [#294 Add tenant-scoped invoice, payment and refund history to Billing](https://github.com/recruitosapp-collab/RecruitOS/pull/294) — Draft; `codex/billing-invoice-registry-read-ui-current-data-migration-20261201-r1` → `codex/platform-admin-plan-catalogue-current-data-migration-20261201-r2`; head `6ec1a1e69db53757f7242618708b67b0683ad213`; base `9a89195a7f6a0d357433ae99474c4fec6afd0a5a`.
- [#293 Port Platform Admin plan catalogue workflow onto canonical billing chain](https://github.com/recruitosapp-collab/RecruitOS/pull/293) — Draft; `codex/platform-admin-plan-catalogue-current-data-migration-20261201-r2` → `codex/billing-durable-read-plan-catalogue-current-data-migration-20261201-r1`; head `9a89195a7f6a0d357433ae99474c4fec6afd0a5a`; base `428c88b400226259b1410441e3fd55788a85eb18`.
- [#292 Port durable billing reads and published plan catalogue onto canonical billing chain](https://github.com/recruitosapp-collab/RecruitOS/pull/292) — Draft; `codex/billing-durable-read-plan-catalogue-current-data-migration-20261201-r1` → `codex/billing-invoice-refund-registry-current-data-migration-20261201-r1`; head `428c88b400226259b1410441e3fd55788a85eb18`; base `b37bdc01140b44876ad6fb7f690e7ad535f2d995`.
- [#291 Port invoice/refund registry and Cashfree order status onto Data Migration release chain](https://github.com/recruitosapp-collab/RecruitOS/pull/291) — Draft; `codex/billing-invoice-refund-registry-current-data-migration-20261201-r1` → `codex/cashfree-webhook-hardening-current-data-migration-20261129-r1`; head `b37bdc01140b44876ad6fb7f690e7ad535f2d995`; base `e24519feb682ae2a7b6dae826df0daf5609c55de`.
- [#290 Add tenant-scoped billing invoice/refund registry and Cashfree order status](https://github.com/recruitosapp-collab/RecruitOS/pull/290) — Draft; `codex/billing-invoice-refund-registry-worker-20261201-r1` → `codex/platform-admin-plan-catalogue-20261201-r1`; head `57b9f207644bc253b61f8476c425f3b309a53402`; base `eb84290e535bcf63581d7132ade1398a83963655`.
- [#289 feat: add gated Platform Admin global plan catalogue workflow](https://github.com/recruitosapp-collab/RecruitOS/pull/289) — Draft; `codex/platform-admin-plan-catalogue-20261201-r1` → `codex/billing-durable-read-projection-20261130-r1`; head `eb84290e535bcf63581d7132ade1398a83963655`; base `554556629f55b4f55adecafa54292c131767a6c0`.
- [#288 Harden document storage readiness and ambiguous write verification](https://github.com/recruitosapp-collab/RecruitOS/pull/288) — Draft; `codex/document-save-encryption-preflight-20261201` → `codex/recruitos-clean-consolidation-20261129`; head `f4251d08f052973859932290a54e75359cd9a436`; base `cd1b014badfa050fdf91e8ed2acec613d41e069b`.
- [#287 Wire tenant-locked billing reads and published plan catalogue](https://github.com/recruitosapp-collab/RecruitOS/pull/287) — Draft; `codex/billing-durable-read-projection-20261130-r1` → `codex/billing-owner-read-draft-catalogue-guard-20261130`; head `554556629f55b4f55adecafa54292c131767a6c0`; base `6501d7006e942b753e978912dbb8a17d08dab5eb`.
- [#286 Require current owner membership for billing and keep draft plans non-purchasable](https://github.com/recruitosapp-collab/RecruitOS/pull/286) — Draft; `codex/billing-owner-read-draft-catalogue-guard-20261130` → `codex/billing-preview-draft-catalogue-clean-20261130`; head `6501d7006e942b753e978912dbb8a17d08dab5eb`; base `b5c3b05480b4a59d97b95ea6f80fad86530f4557`.
- [#285 Add reporting and dashboard activity regression coverage](https://github.com/recruitosapp-collab/RecruitOS/pull/285) — Draft; `codex/core-reporting-regressions-20261130` → `codex/recruitos-clean-consolidation-20261129`; head `0fdf388c4d8d4df3338d6efab6749ccf801cc48b`; base `e854cf5a5f0448aee8ad3c26fa71ecbabe345e99`.
- [#284 Billing Preview: show proposed plans while publication is pending](https://github.com/recruitosapp-collab/RecruitOS/pull/284) — Draft; `codex/billing-preview-draft-catalogue-clean-20261130` → `codex/recruitos-clean-consolidation-20261129`; head `b5c3b05480b4a59d97b95ea6f80fad86530f4557`; base `e854cf5a5f0448aee8ad3c26fa71ecbabe345e99`.
- [#282 Candidates: CV-assisted intake and CSV bulk import](https://github.com/recruitosapp-collab/RecruitOS/pull/282) — Draft; `codex/candidate-intake-cv-bulk-281` → `codex/recruitos-clean-consolidation-20261129`; head `92e718340e5b4075ac7ce3d55d554f689cd0189c`; base `cd1b014badfa050fdf91e8ed2acec613d41e069b`.
- [#280 Fail closed on malformed webhook delivery claims](https://github.com/recruitosapp-collab/RecruitOS/pull/280) — Draft; `codex/webhook-claim-finalization-20261129-r1` → `codex/worker-cutover-integration-main-20261128-r11`; head `09b43c1a2dda1f70475c89e07ffd81a281324ee9`; base `484ab3141d7652bc01736bcb41f888daa8c2a51a`.
- [#279 Harden Cashfree webhook event validation and bounded request reads on current AI/Billing branch](https://github.com/recruitosapp-collab/RecruitOS/pull/279) — Draft; `codex/cashfree-webhook-hardening-current-data-migration-20261129-r1` → `codex/worker-ai-billing-current-data-migration-main-20261129-r1`; head `e24519feb682ae2a7b6dae826df0daf5609c55de`; base `310dd9cef76f25c27f56a5a9fd051200df732356`.
- [#278 Integrate Gemini, AI credits, subscriptions and Cashfree sandbox on current Data Migration base](https://github.com/recruitosapp-collab/RecruitOS/pull/278) — Draft; `codex/worker-ai-billing-current-data-migration-main-20261129-r1` → `codex/data-migration-export-snapshot-current-main-20261129-r1`; head `310dd9cef76f25c27f56a5a9fd051200df732356`; base `edb6796542f1946de9f6b7dab1846fbda1bcfb25`.
- [#277 Reject Data Migration exports assembled from changing tenant snapshots](https://github.com/recruitosapp-collab/RecruitOS/pull/277) — Draft; `codex/data-migration-export-snapshot-current-main-20261129-r1` → `codex/data-migration-owner-attachments-current-main-20261129-r1`; head `edb6796542f1946de9f6b7dab1846fbda1bcfb25`; base `e7860e7c0cf003c77e2796d16264bdbbbd6919eb`.
- [#276 Integrate atomic owner authorization and resumable attachment recovery into current Worker release branch](https://github.com/recruitosapp-collab/RecruitOS/pull/276) — Draft; `codex/data-migration-owner-attachments-current-main-20261129-r1` → `codex/worker-cutover-integration-main-20261128-r11`; head `e7860e7c0cf003c77e2796d16264bdbbbd6919eb`; base `f329d6dfb4e06ec8086f68a4d8d8c4f29c9241c0`.
- [#274 Harden Data Migration CSV exports against spreadsheet formula injection](https://github.com/recruitosapp-collab/RecruitOS/pull/274) — Draft; `codex/data-migration-csv-spreadsheet-formula-guard-20261129-r1` → `codex/data-migration-export-snapshot-consistency-20261129-r1`; head `b8bd60c2acd51865cbaf779cdb98e488699e9a2e`; base `366beaaec78b8647adcd24c3f2ad73763801bc12`.
- [#273 Reject data migration exports assembled from changing tenant snapshots](https://github.com/recruitosapp-collab/RecruitOS/pull/273) — Draft; `codex/data-migration-export-snapshot-consistency-20261129-r1` → `codex/worker-ai-billing-current-data-migration-20261129-r2`; head `366beaaec78b8647adcd24c3f2ad73763801bc12`; base `218b33782eeb457b24fc6c09e953d2fc813ec9b4`.
- [#272 Fail closed on contradictory Cashfree webhook events and bound request reads](https://github.com/recruitosapp-collab/RecruitOS/pull/272) — Draft; `codex/cashfree-webhook-event-status-consistency-20261129-r1` → `codex/worker-ai-billing-current-data-migration-20261129-r2`; head `c130d8a711b1e1eb04cdbdfc012d86b8f005871f`; base `218b33782eeb457b24fc6c09e953d2fc813ec9b4`.
- [#271 Reject unsupported query parameters on Public API detail routes](https://github.com/recruitosapp-collab/RecruitOS/pull/271) — Draft; `codex/public-api-detail-query-guards-20261129-r1` → `codex/worker-cutover-integration-main-20261128-r11`; head `d1a7998376c4372bd9aaf8fbcb6f97e5d8a79f8e`; base `afb3688dc5bdb75e1692d450b7971515ca02d518`.
- [#270 Port Gemini, AI credits, subscriptions and Cashfree sandbox routes onto current Data Migration foundation](https://github.com/recruitosapp-collab/RecruitOS/pull/270) — Draft; `codex/worker-ai-billing-current-data-migration-20261129-r2` → `codex/data-migration-owner-attachments-main-r1-20261129`; head `218b33782eeb457b24fc6c09e953d2fc813ec9b4`; base `0094bb907267c2cee92581fab922dfeff2b967de`.
- [#269 Port atomic owner authorization and resumable attachment recovery onto current Data Migration Worker](https://github.com/recruitosapp-collab/RecruitOS/pull/269) — Draft; `codex/data-migration-owner-attachments-main-r1-20261129` → `codex/worker-cutover-integration-main-20261128-r11`; head `0094bb907267c2cee92581fab922dfeff2b967de`; base `dff287bc0527034171720f20397907ffa10b2061`.
- [#268 Reject duplicate Public API v1 list query parameters](https://github.com/recruitosapp-collab/RecruitOS/pull/268) — Draft; `codex/public-api-duplicate-query-guards-20261129-r1` → `codex/worker-cutover-integration-main-20261128-r11`; head `259a5be999cb6883d19f430808d38001e7880509`; base `dff287bc0527034171720f20397907ffa10b2061`.
- [#267 Add tenant-scoped Cashfree sandbox checkout and webhook Worker routes](https://github.com/recruitosapp-collab/RecruitOS/pull/267) — Draft; `codex/worker-cashfree-sandbox-routes-20261129-r1` → `codex/worker-billing-subscription-cashfree-current-20261129-r5`; head `7f211eda489a4d08d30bcde04e5ce3965828c489`; base `443a71b879c4ac2407f6969cd7fbbcf58342e3bb`.
- [#266 Add tenant-scoped subscription, FIFO credits and Cashfree lifecycle persistence](https://github.com/recruitosapp-collab/RecruitOS/pull/266) — Draft; `codex/worker-billing-subscription-cashfree-current-20261129-r5` → `codex/worker-gemini-current-platform-data-migration-20261129-r4`; head `443a71b879c4ac2407f6969cd7fbbcf58342e3bb`; base `1cb38ef70ef58f1cdd50bbb2bb2094e426160d72`.
- [#265 Port Worker-native Gemini generation and durable AI credits onto current platform](https://github.com/recruitosapp-collab/RecruitOS/pull/265) — Draft; `codex/worker-gemini-current-platform-data-migration-20261129-r4` → `codex/data-migration-current-platform-owner-attachments-20261129-r3`; head `1cb38ef70ef58f1cdd50bbb2bb2094e426160d72`; base `d015deffddb960c8d817edfedb0b1a87216d95ed`.
- [#264 Port owner-only API & Webhooks UI onto current Platform Foundation](https://github.com/recruitosapp-collab/RecruitOS/pull/264) — Draft; `codex/public-api-admin-ui-current-platform-20261129-r3` → `codex/worker-cutover-integration-main-20261128-r11`; head `d4fa2af79d8e4bdc95512f9394cc24b55fcc5a88`; base `bac75d8d7efc07e1aede6740a02244d5a106fafa`.
- [#263 Port atomic Data Migration authorization and resumable attachments onto current Worker foundation](https://github.com/recruitosapp-collab/RecruitOS/pull/263) — Draft; `codex/data-migration-current-platform-owner-attachments-20261129-r3` → `codex/worker-cutover-integration-main-20261128-r11`; head `d015deffddb960c8d817edfedb0b1a87216d95ed`; base `bac75d8d7efc07e1aede6740a02244d5a106fafa`.
- [#262 Integrate atomic Data Migration authorization and resumable attachments on current API Worker](https://github.com/recruitosapp-collab/RecruitOS/pull/262) — Draft; `codex/data-migration-atomic-attachments-current-api-20261129-r1` → `codex/data-migration-active-owner-membership-guard-20261129-r1`; head `9a806dec566eb693dff11d428727f3ac73b4fa10`; base `f16b97ef00e7bf86a439a9fe250135f53283a107`.
- [#260 Port tenant-scoped Gemini generation and durable AI credits to current Worker](https://github.com/recruitosapp-collab/RecruitOS/pull/260) — Draft; `codex/worker-gemini-current-data-migration-20261129-r1` → `codex/data-migration-durable-attachment-resume-20261129-r1`; head `49b64ea00c7bd41113cf395276d1bb54648b1f7e`; base `d5030ad4ff7ee905cee79887c44c2384611f73be`.
- [#259 Make private attachment imports crash-resumable and idempotent](https://github.com/recruitosapp-collab/RecruitOS/pull/259) — Draft; `codex/data-migration-durable-attachment-resume-20261129-r1` → `codex/data-migration-atomic-owner-rpc-guard-20261129-r1`; head `d5030ad4ff7ee905cee79887c44c2384611f73be`; base `8b37c5ff499786c5163936ee9c3fdce3932bf0d1`.
- [#257 Port durable tenant-scoped AI credit reservations to current foundation](https://github.com/recruitosapp-collab/RecruitOS/pull/257) — Draft; `codex/node-ai-credit-reservations-atomic-data-migration-base-20261129-r1` → `codex/data-migration-atomic-owner-rpc-guard-20261129-r1`; head `e979a1ec1945e6d76dbcdc3dd73df0223d3e5f17`; base `8b37c5ff499786c5163936ee9c3fdce3932bf0d1`.
- [#256 Make Data Migration owner authorization atomic with every RPC](https://github.com/recruitosapp-collab/RecruitOS/pull/256) — Draft; `codex/data-migration-atomic-owner-rpc-guard-20261129-r1` → `codex/worker-cutover-integration-main-20261128-r11`; head `8b37c5ff499786c5163936ee9c3fdce3932bf0d1`; base `f16b5a142ff4df0efd7a00e26f8d6df184009cae`.
- [#255 Fix webhook 204 success response test fixture](https://github.com/recruitosapp-collab/RecruitOS/pull/255) — Draft; `codex/webhook-204-response-test-fix-20261129-r1` → `codex/worker-cutover-integration-main-20261128-r11`; head `2367271f43cfc3a8814b62b5da76ad7290dcee0e`; base `f16b5a142ff4df0efd7a00e26f8d6df184009cae`.
- [#253 Add executable webhook receiver HMAC and replay-protection tests](https://github.com/recruitosapp-collab/RecruitOS/pull/253) — Draft; `codex/webhook-receiver-replay-tests-20261129-r1` → `codex/worker-cutover-integration-main-20261128-r11`; head `767d722698a395f4716bef6cbfab918d53c317d2`; base `0ade86a3a43147a1968301ed05c05454950fc397`.
- [#252 Require active owner role for subscription, billing and AI consent mutations](https://github.com/recruitosapp-collab/RecruitOS/pull/252) — Draft; `codex/ai-billing-owner-role-lock-20261129-r1` → `codex/ai-entitlements-and-fifo-credit-migrations-20261129-r1`; head `3d9adf876a0e938cb9caf6564570cf7d5b3e958d`; base `25725d1761ca10d49880e2785ebd85dd5a7cd933`.
- [#251 Require active workspace owner membership for Data Migration jobs](https://github.com/recruitosapp-collab/RecruitOS/pull/251) — Draft; `codex/data-migration-active-owner-membership-guard-20261129-r1` → `codex/data-migration-public-api-integration-20261129-r1`; head `f16b97ef00e7bf86a439a9fe250135f53283a107`; base `3d6c2f5fe509802ebc93841fb249d7e0ba339d19`.
- [#250 Add tenant-scoped AI entitlements, subscriptions and FIFO billing RPCs](https://github.com/recruitosapp-collab/RecruitOS/pull/250) — Draft; `codex/ai-entitlements-and-fifo-credit-migrations-20261129-r1` → `codex/node-ai-credit-reservations-current-migration-stack-20261129-r1`; head `25725d1761ca10d49880e2785ebd85dd5a7cd933`; base `8d009029a8c9b09a196e1cb9ded88a69cee3e9e3`.
- [#249 Recheck active owner membership on Public API integration reads](https://github.com/recruitosapp-collab/RecruitOS/pull/249) — Draft; `codex/public-api-active-owner-membership-guard-20261129-r1` → `codex/data-migration-import-submission-conflicts-20261129-r1`; head `c43184799fe72d68c608f150d3cbf4f0e7ea4c69`; base `09f710ad5cc12f2b0c528ed950506f06d9961b08`.
- [#248 Use durable tenant-scoped reservations for Node AI generation](https://github.com/recruitosapp-collab/RecruitOS/pull/248) — Draft; `codex/node-ai-credit-reservations-current-migration-stack-20261129-r1` → `codex/worker-cutover-integration-main-20261128-r11`; head `8d009029a8c9b09a196e1cb9ded88a69cee3e9e3`; base `0ade86a3a43147a1968301ed05c05454950fc397`.
- [#247 Reject conflicting duplicate Candidate Submission imports](https://github.com/recruitosapp-collab/RecruitOS/pull/247) — Draft; `codex/data-migration-import-submission-conflicts-20261129-r1` → `codex/data-migration-public-api-integration-20261129-r1`; head `09f710ad5cc12f2b0c528ed950506f06d9961b08`; base `3d6c2f5fe509802ebc93841fb249d7e0ba339d19`.
- [#244 Require explicit Cashfree sandbox mode on the current Worker foundation](https://github.com/recruitosapp-collab/RecruitOS/pull/244) — Draft; `codex/cashfree-sandbox-guard-current-worker-20261129-r1` → `codex/worker-cutover-integration-main-20261128-r11`; head `68c66497f91074dae636a969c8917f295eb88571`; base `fdae107c7072a922112b3ebf0209ddececc06c26`.
- [#243 Reconcile Data Migration Worker integration with current Platform Foundation](https://github.com/recruitosapp-collab/RecruitOS/pull/243) — Draft; `codex/data-migration-reconcile-current-worker-20261129-r1` → `codex/worker-cutover-integration-main-20261128-r11`; head `f7d7c5c4f5aab787c038c773d022bc47822ff8a4`; base `fdae107c7072a922112b3ebf0209ddececc06c26`.
- [#242 Normalize recruiter/vendor ownership and tenant assignments](https://github.com/recruitosapp-collab/RecruitOS/pull/242) — Draft; `codex/normalized-partner-ownership-20261129` → `codex/normalized-partner-registry-webhooks-20261129`; head `1faf0586054842e08b5a77408fae71ff60f8c196`; base `f52c61317bf3cb9968b784eed8a05eb5e9093b18`.
- [#241 Add precise recruiter and vendor lifecycle webhooks](https://github.com/recruitosapp-collab/RecruitOS/pull/241) — Draft; `codex/normalized-partner-registry-webhooks-20261129` → `codex/invoice-adjustment-webhook-outbox-20261129`; head `0c2c001e266622a1fe7a2154212384fdcc09a529`; base `87893da0a4f873872d798d6d8b1ab915c39e9b2a`.
- [#240 Integrate tenant-scoped Data Migration into current Cloudflare Worker foundation](https://github.com/recruitosapp-collab/RecruitOS/pull/240) — Draft; `codex/worker-data-migration-current-foundation-20261129-r1` → `codex/worker-cutover-integration-main-20261128-r11`; head `1fb5f39cd4898000da1be296863e4e00fc9b18d0`; base `a1e963dfd2319c24259a57dbf0eee6f161cfb2de`.
- [#239 Reject service keys and conflicting submission IDs in data exports](https://github.com/recruitosapp-collab/RecruitOS/pull/239) — Draft; `codex/data-migration-export-integrity-20261129-r12` → `codex/data-migration-preview-tenant-e2e-20261129-r1`; head `cc2b8b6f833ca0a400d8f28cf129a6edb8208bf8`; base `af1e947bb6ef4eb0be33833b43a71d7935c5d02e`.
- [#238 Add transactional invoice and adjustment webhooks](https://github.com/recruitosapp-collab/RecruitOS/pull/238) — Draft; `codex/invoice-adjustment-webhook-outbox-20261129` → `codex/normalized-invoice-followup-ledger-20261129`; head `87893da0a4f873872d798d6d8b1ab915c39e9b2a`; base `326bb2d1c1f3cee30d57dcc094155e09b78d2004`.
- [#237 Verify isolated Preview tenant routing for Data Migration](https://github.com/recruitosapp-collab/RecruitOS/pull/237) — Draft; `codex/data-migration-preview-tenant-e2e-20261129-r1` → `codex/data-migration-root-attachment-authorization-20261129-r14`; head `af1e947bb6ef4eb0be33833b43a71d7935c5d02e`; base `5ffe5547c49b5a0a6fc532219d62fad0df9fd2e3`.
- [#236 Normalize invoice, adjustment, and collection follow-up persistence](https://github.com/recruitosapp-collab/RecruitOS/pull/236) — Draft; `codex/normalized-invoice-followup-ledger-20261129` → `codex/payment-ledger-webhook-outbox-20261129`; head `326bb2d1c1f3cee30d57dcc094155e09b78d2004`; base `45cc2672a1474297b9abee794d78e32bd7e3c9bc`.
- [#235 Restrict private attachment payloads to the root document field](https://github.com/recruitosapp-collab/RecruitOS/pull/235) — Draft; `codex/data-migration-root-attachment-authorization-20261129-r14` → `codex/data-migration-client-owner-mapping-20261129-r13`; head `5ffe5547c49b5a0a6fc532219d62fad0df9fd2e3`; base `6a137a3eeefcbd89bd9baf8f3b58aa9ad68e9502`.
- [#234 Add transactional payment receipt and void webhooks](https://github.com/recruitosapp-collab/RecruitOS/pull/234) — Draft; `codex/payment-ledger-webhook-outbox-20261129` → `codex/public-api-finance-detail-20261129`; head `45cc2672a1474297b9abee794d78e32bd7e3c9bc`; base `27049375822124b7c9d84970653e3c91207649f8`.
- [#233 Allow custom field mapping for client recruiter ownership](https://github.com/recruitosapp-collab/RecruitOS/pull/233) — Draft; `codex/data-migration-client-owner-mapping-20261129-r13` → `codex/worker-main-data-migration-integration-20261129-r2`; head `6a137a3eeefcbd89bd9baf8f3b58aa9ad68e9502`; base `780f4c736538d365c8d8df975f0b515ad22f4c8c`.
- [#232 Add bounded Public API invoice and collection detail reads](https://github.com/recruitosapp-collab/RecruitOS/pull/232) — Draft; `codex/public-api-finance-detail-20261129` → `codex/public-api-agreement-detail-outbox-20261129`; head `27049375822124b7c9d84970653e3c91207649f8`; base `7a0514e82c5309ad07da06bb2eb0356fd48da198`.
- [#231 Block production Cashfree access from the Node API fallback](https://github.com/recruitosapp-collab/RecruitOS/pull/231) — Draft; `codex/cashfree-node-sandbox-only-20261129-r1` → `main`; head `86ffe6d843a3d0bc2727bdb38e0ef5bc72dc1e5c`; base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- [#230 Make Node AI credit reservations durable and Cashfree sandbox-only](https://github.com/recruitosapp-collab/RecruitOS/pull/230) — Draft; `codex/node-cloud-ai-credit-reservations-20261129-r1` → `codex/worker-ai-consent-grant-withdraw-20261128-r1`; head `2ffb1e436306d5329072d5e955994a34e28465ae`; base `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c`.
- [#229 Integrate tenant-scoped Data Migration into the main-based Worker](https://github.com/recruitosapp-collab/RecruitOS/pull/229) — Draft; `codex/worker-main-data-migration-integration-20261129-r2` → `codex/worker-cutover-integration-main-20261128-r11`; head `780f4c736538d365c8d8df975f0b515ad22f4c8c`; base `820a86f6a5b676b53ca992f8df49caf3b4461ebf`.
- [#227 Add normalized agreement detail and transactional lifecycle webhooks](https://github.com/recruitosapp-collab/RecruitOS/pull/227) — Draft; `codex/public-api-agreement-detail-outbox-20261129` → `codex/public-api-placement-detail-outbox-20261129`; head `7a0514e82c5309ad07da06bb2eb0356fd48da198`; base `4722481d50b9104887882abc2e9242c8d77a32bc`.
- [#226 Validate AI credit ledger calendar months and safe limits](https://github.com/recruitosapp-collab/RecruitOS/pull/226) — Draft; `codex/ai-credit-ledger-month-validation-20261129-r1` → `codex/ai-credit-fifo-admin-adjustments-20261128-r1`; head `c31d748308f5a1089f24766510af8ad65eb2881a`; base `67b7cd137a21cc68c8887a5def9cf3a862c89392`.
- [#225 Preserve recruiter ownership relationships in portable data migration](https://github.com/recruitosapp-collab/RecruitOS/pull/225) — Draft; `codex/data-migration-preserve-business-owner-links-20261129-r12` → `codex/data-migration-source-row-errors-20261129-r11`; head `37115e3db9246a3cbdbd93d1bdc7e772e31d96d7`; base `83eef2692156e4dfd3578def305edf452eb7c75a`.
- [#224 Add normalized placement detail API and transactional lifecycle webhooks](https://github.com/recruitosapp-collab/RecruitOS/pull/224) — Draft; `codex/public-api-placement-detail-outbox-20261129` → `codex/public-api-submission-detail-outbox-20261129`; head `4722481d50b9104887882abc2e9242c8d77a32bc`; base `6cb9c9562571fd665116625e81dc674b8a5ff537`.
- [#223 Preserve original CSV and XLSX source rows in migration errors](https://github.com/recruitosapp-collab/RecruitOS/pull/223) — Draft; `codex/data-migration-source-row-errors-20261129-r11` → `codex/data-migration-submission-portability-20261129-r10`; head `83eef2692156e4dfd3578def305edf452eb7c75a`; base `00874e69dd8039d833e5eda6eb1dd8c4a1c3d27f`.
- [#222 Add normalized Submission detail and transactional pipeline webhooks](https://github.com/recruitosapp-collab/RecruitOS/pull/222) — Draft; `codex/public-api-submission-detail-outbox-20261129` → `codex/public-api-interview-detail-read-20261129`; head `6cb9c9562571fd665116625e81dc674b8a5ff537`; base `b1ee774595959eef80bb5774d20e47f2a10365fa`.
- [#221 Make candidate submissions a first-class portable data entity](https://github.com/recruitosapp-collab/RecruitOS/pull/221) — Draft; `codex/data-migration-submission-portability-20261129-r10` → `codex/data-migration-xlsx-xml-boundaries-20261129-r9`; head `00874e69dd8039d833e5eda6eb1dd8c4a1c3d27f`; base `dea0ba8c8fb8dabc21c0a14a34bbfdd03ba6b5a5`.
- [#220 Reject ambiguous XML markup in XLSX data migration imports](https://github.com/recruitosapp-collab/RecruitOS/pull/220) — Draft; `codex/data-migration-xlsx-xml-boundaries-20261129-r9` → `codex/data-migration-xlsx-row-integrity-20261128-r8`; head `dea0ba8c8fb8dabc21c0a14a34bbfdd03ba6b5a5`; base `d745b6eb1ebddfbd6f7d9984dcf60cc9e45ad38f`.
- [#219 Add normalized Public API interview detail and transactional webhook events](https://github.com/recruitosapp-collab/RecruitOS/pull/219) — Draft; `codex/public-api-interview-detail-read-20261129` → `codex/public-api-candidate-detail-read-20261128`; head `b1ee774595959eef80bb5774d20e47f2a10365fa`; base `23a1d5e32d65f7285a3631f3a7dbb7d2aa5e70f7`.
- [#218 Reject malformed XLSX row and cell references](https://github.com/recruitosapp-collab/RecruitOS/pull/218) — Draft; `codex/data-migration-xlsx-row-integrity-20261128-r8` → `codex/data-migration-tabular-bounds-20261128-r7`; head `d745b6eb1ebddfbd6f7d9984dcf60cc9e45ad38f`; base `f9196c48b40d98b764039e004e57b75167b061a1`.
- [#217 Route Public API v1 candidate detail through the bounded tenant registry RPC](https://github.com/recruitosapp-collab/RecruitOS/pull/217) — Draft; `codex/public-api-candidate-detail-read-20261128` → `codex/public-api-requirement-detail-read-20261128`; head `23a1d5e32d65f7285a3631f3a7dbb7d2aa5e70f7`; base `d226437cc95a0c5d5aa01e0896e74ddf58c70ae0`.
- [#216 Enforce CSV and XLSX tabular bounds symmetrically](https://github.com/recruitosapp-collab/RecruitOS/pull/216) — Draft; `codex/data-migration-tabular-bounds-20261128-r7` → `codex/data-migration-csv-parser-strict-20261128-r6`; head `f9196c48b40d98b764039e004e57b75167b061a1`; base `2e50a0204a5e59de0a00422e812716fb8a20d674`.
- [#215 Route Public API v1 requirement detail through the bounded tenant registry RPC](https://github.com/recruitosapp-collab/RecruitOS/pull/215) — Draft; `codex/public-api-requirement-detail-read-20261128` → `codex/public-api-client-detail-read-20261128`; head `d226437cc95a0c5d5aa01e0896e74ddf58c70ae0`; base `db418fddad714bd03fc531ff072c422b2bed6ae8`.
- [#214 Reject malformed and lossy CSV data migration rows](https://github.com/recruitosapp-collab/RecruitOS/pull/214) — Draft; `codex/data-migration-csv-parser-strict-20261128-r6` → `codex/data-migration-database-manifest-guard-20261128-r5`; head `2e50a0204a5e59de0a00422e812716fb8a20d674`; base `e4e2062d2ab8c2d5c6d4596bf99d7cb11caadfad`.
- [#213 Route client detail GET through bounded tenant registry RPC](https://github.com/recruitosapp-collab/RecruitOS/pull/213) — Draft; `codex/public-api-client-detail-read-20261128` → `codex/public-api-partner-detail-read-20261128`; head `db418fddad714bd03fc531ff072c422b2bed6ae8`; base `76d3b3c36237aa8826ab1645a5477afd773c0917`.
- [#212 Route recruiter/vendor detail GET through bounded tenant RPC](https://github.com/recruitosapp-collab/RecruitOS/pull/212) — Draft; `codex/public-api-partner-detail-read-20261128` → `codex/public-api-partner-workspace-read-20261128`; head `76d3b3c36237aa8826ab1645a5477afd773c0917`; base `50ecc5d4450acbc6cbe1f5798a22dae47ca68fb0`.
- [#211 Enforce immutable import source manifests and per-chunk digests in PostgreSQL](https://github.com/recruitosapp-collab/RecruitOS/pull/211) — Draft; `codex/data-migration-database-manifest-guard-20261128-r5` → `codex/data-migration-source-manifest-idempotency-20261128-r4`; head `e4e2062d2ab8c2d5c6d4596bf99d7cb11caadfad`; base `3da056aecdc3e2729139970743168b94d48e4960`.
- [#210 Route Public API v1 Recruiters and Vendors through bounded tenant reads](https://github.com/recruitosapp-collab/RecruitOS/pull/210) — Draft; `codex/public-api-partner-workspace-read-20261128` → `codex/public-api-submission-registry-read-20261128`; head `50ecc5d4450acbc6cbe1f5798a22dae47ca68fb0`; base `d1e020e53c1baafb2ca3abb9ed944034962b0c93`.
- [#209 Reuse AI consent idempotency keys after ambiguous UI responses](https://github.com/recruitosapp-collab/RecruitOS/pull/209) — Draft; `codex/ai-consent-ui-idempotency-20261128-r1` → `codex/worker-ai-consent-grant-withdraw-20261128-r1`; head `e48a342ccee5c31dfabe1921f93a0799569ae955`; base `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c`.
- [#208 Bind resumable data migration imports to immutable source manifests](https://github.com/recruitosapp-collab/RecruitOS/pull/208) — Draft; `codex/data-migration-source-manifest-idempotency-20261128-r4` → `codex/data-migration-serialized-reconcile-20261128-r3`; head `3da056aecdc3e2729139970743168b94d48e4960`; base `a2dac3358301df4fd4d240a951ba7fa386a5d8d4`.
- [#207 Route Public API v1 submissions through the normalized pipeline registry](https://github.com/recruitosapp-collab/RecruitOS/pull/207) — Draft; `codex/public-api-submission-registry-read-20261128` → `codex/public-api-client-registry-read-20261128`; head `d1e020e53c1baafb2ca3abb9ed944034962b0c93`; base `1060ab515f247cc6512bbf3ea97116c713dee0fd`.
- [#206 Serialize data migration import commit reconciliation](https://github.com/recruitosapp-collab/RecruitOS/pull/206) — Draft; `codex/data-migration-serialized-reconcile-20261128-r3` → `codex/data-migration-ambiguous-commit-recovery-20261128-r2`; head `a2dac3358301df4fd4d240a951ba7fa386a5d8d4`; base `8f54d40522c63dd8499e62f79c35c4a73b502363`.
- [#205 Route Public API v1 clients through the normalized CRM registry](https://github.com/recruitosapp-collab/RecruitOS/pull/205) — Draft; `codex/public-api-client-registry-read-20261128` → `codex/public-api-normalized-finance-agreement-reads-20261128`; head `1060ab515f247cc6512bbf3ea97116c713dee0fd`; base `4cb47aee4adec521ae3db35aecda437b48948deb`.
- [#204 Retain staged document files after ambiguous import commit reads](https://github.com/recruitosapp-collab/RecruitOS/pull/204) — Draft; `codex/data-migration-ambiguous-commit-recovery-20261128-r2` → `codex/data-migration-attachment-preview-authorization-20261128-r1`; head `8f54d40522c63dd8499e62f79c35c4a73b502363`; base `01e0ff23a8eb95096f45226b77617c51673c1eca`.
- [#203 Route Public API v1 placements, agreements and finance through tenant registries](https://github.com/recruitosapp-collab/RecruitOS/pull/203) — Draft; `codex/public-api-normalized-finance-agreement-reads-20261128` → `codex/public-api-normalized-ats-reads-20261128`; head `4cb47aee4adec521ae3db35aecda437b48948deb`; base `92dff5cb84a5ca44958d3c92239c972a5d0d5289`.
- [#202 Route Public API v1 ATS reads through normalized tenant registries](https://github.com/recruitosapp-collab/RecruitOS/pull/202) — Draft; `codex/public-api-normalized-ats-reads-20261128` → `codex/webhook-receiver-transactional-inbox-20261128`; head `92dff5cb84a5ca44958d3c92239c972a5d0d5289`; base `2c09a797ce227d724496b1d83f97e71b7003281c`.
- [#201 Add transactional PostgreSQL inbox for webhook receivers](https://github.com/recruitosapp-collab/RecruitOS/pull/201) — Draft; `codex/webhook-receiver-transactional-inbox-20261128` → `codex/webhook-node-receiver-reference-20261128`; head `2c09a797ce227d724496b1d83f97e71b7003281c`; base `af7cf9f1368072fd197b93c005f5ae91a2a1f035`.
- [#200 Add tested Node.js receiver reference for RecruitOS webhooks](https://github.com/recruitosapp-collab/RecruitOS/pull/200) — Draft; `codex/webhook-node-receiver-reference-20261128` → `codex/webhook-egress-allowlist-20261128`; head `af7cf9f1368072fd197b93c005f5ae91a2a1f035`; base `784510463a764c9a84f78470fc1a98acd82f9e53`.
- [#199 Harden data migration attachments, duplicates and preview integrity](https://github.com/recruitosapp-collab/RecruitOS/pull/199) — Draft; `codex/data-migration-attachment-preview-authorization-20261128-r1` → `codex/data-migration-chunk-context-aad-20261128-r1`; head `01e0ff23a8eb95096f45226b77617c51673c1eca`; base `52bf41d5c210fd0e38527561c38e278786300f9f`.
- [#198 Bind data-migration chunk ciphertext to tenant and job context](https://github.com/recruitosapp-collab/RecruitOS/pull/198) — Draft; `codex/data-migration-chunk-context-aad-20261128-r1` → `codex/data-migration-xlsx-bounded-decompression-20261128-r1`; head `52bf41d5c210fd0e38527561c38e278786300f9f`; base `429ba57b12fcb23fee174f809e9dbb3be470e1e3`.
- [#197 Add owner-managed tenant and candidate AI consent lifecycle](https://github.com/recruitosapp-collab/RecruitOS/pull/197) — Draft; `codex/worker-ai-consent-grant-withdraw-20261128-r1` → `codex/worker-ai-resume-text-extraction-20261128-r1`; head `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c`; base `a2d51392b335a5c448516ba82eae57de7a6af180`.
- [#196 Bound XLSX decompression and worksheet dimensions](https://github.com/recruitosapp-collab/RecruitOS/pull/196) — Draft; `codex/data-migration-xlsx-bounded-decompression-20261128-r1` → `codex/integrations-data-migration-foundation-20261128-r1`; head `429ba57b12fcb23fee174f809e9dbb3be470e1e3`; base `034a1f59bf47aced920a73681ac1bee592a1cac2`.
- [#195 Require platform exact-host allowlist for webhook egress](https://github.com/recruitosapp-collab/RecruitOS/pull/195) — Draft; `codex/webhook-egress-allowlist-20261128` → `codex/public-api-validation-contracts-20261128`; head `784510463a764c9a84f78470fc1a98acd82f9e53`; base `3aa758c0a29bda8e5904696fe9193d13efc866f2`.
- [#194 Add tenant-scoped data migration jobs to Admin Integrations](https://github.com/recruitosapp-collab/RecruitOS/pull/194) — Draft; `codex/integrations-data-migration-foundation-20261128-r1` → `codex/admin-integrations-ui-20261128`; head `034a1f59bf47aced920a73681ac1bee592a1cac2`; base `0bf5fd032aee55a3eaf4040517f8115931f2a1ba`.
- [#193 Harden public API query and webhook contract validation](https://github.com/recruitosapp-collab/RecruitOS/pull/193) — Draft; `codex/public-api-validation-contracts-20261128` → `codex/admin-integrations-ui-20261128`; head `3aa758c0a29bda8e5904696fe9193d13efc866f2`; base `0bf5fd032aee55a3eaf4040517f8115931f2a1ba`.
- [#192 Add Worker-native owner role catalog for integrations UI](https://github.com/recruitosapp-collab/RecruitOS/pull/192) — Draft; `codex/integrations-role-catalog-worker-20261128` → `codex/public-api-no-legacy-proxy-guard-20261128`; head `f94517eeee16bace259c322e8c0813f806b1b330`; base `a0453239972f0fa75cf55272ebfa2f358cd066da`.
- [#191 Reserve Public API routes from legacy proxy](https://github.com/recruitosapp-collab/RecruitOS/pull/191) — Draft; `codex/public-api-no-legacy-proxy-guard-20261128` → `codex/open-api-webhooks-worker-foundation-20261128`; head `a0453239972f0fa75cf55272ebfa2f358cd066da`; base `6f04c9cd97a315e067e3cee4776b1de575094d85`.
- [#190 Add tenant-scoped import/export jobs and Admin data migration UI](https://github.com/recruitosapp-collab/RecruitOS/pull/190) — Draft; `codex/data-migration-jobs-foundation-20261128-r1` → `codex/worker-ai-resume-text-extraction-20261128-r1`; head `7fb45b6e2774b0514aec9da2c792dcb94b12a0ec`; base `a2d51392b335a5c448516ba82eae57de7a6af180`.
- [#189 Add owner-only Admin Integrations management UI](https://github.com/recruitosapp-collab/RecruitOS/pull/189) — Draft; `codex/admin-integrations-ui-20261128` → `codex/integrations-role-catalog-worker-20261128`; head `0bf5fd032aee55a3eaf4040517f8115931f2a1ba`; base `f94517eeee16bace259c322e8c0813f806b1b330`.
- [#188 RecruitOS: consolidate Cloudflare Worker routes and Preview tenant isolation](https://github.com/recruitosapp-collab/RecruitOS/pull/188) — Draft; `codex/worker-cutover-integration-main-20261128-r11` → `main`; head `4eb618f521d1a27c8f26f8987e486da5af175876`; base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- [#187 Add Worker-native public API v1 and webhook delivery foundation](https://github.com/recruitosapp-collab/RecruitOS/pull/187) — Draft; `codex/open-api-webhooks-worker-foundation-20261128` → `codex/atomic-workspace-store-audit-20261128-r11`; head `6f04c9cd97a315e067e3cee4776b1de575094d85`; base `53a9bc5c9159a2d2aad3dabd5bba932be384d77f`.
- [#186 Make generic Worker workspace and audit persistence atomic](https://github.com/recruitosapp-collab/RecruitOS/pull/186) — Draft; `codex/atomic-workspace-store-audit-20261128-r11` → `codex/atomic-settings-store-audit-20261128-r11`; head `53a9bc5c9159a2d2aad3dabd5bba932be384d77f`; base `73fe1351c1369ed3dae72b974d8ceb4770aea44c`.
- [#185 Add separately gated Worker-native UTF-8 TXT resume extraction](https://github.com/recruitosapp-collab/RecruitOS/pull/185) — Draft; `codex/worker-ai-resume-text-extraction-20261128-r1` → `codex/worker-gemini-model-discovery-20261128-r12`; head `a2d51392b335a5c448516ba82eae57de7a6af180`; base `5fb27698f816505fe0d03dc8adad8edeeca90627`.
- [#184 Wire Interviews UI to tenant Worker registry pagination](https://github.com/recruitosapp-collab/RecruitOS/pull/184) — Draft; `codex/interview-registry-ui-worker-pagination-20261128` → `codex/placement-registry-read-api-20261127`; head `4fbc20029a04f8d20c99da11c9cf77be0a3736ab`; base `0dfe41bc19922b1beee7690aa2c8a8cb2435b463`.
- [#183 Make Worker agency settings and audit persistence atomic](https://github.com/recruitosapp-collab/RecruitOS/pull/183) — Draft; `codex/atomic-settings-store-audit-20261128-r11` → `codex/team-api-strict-boolean-validation-20261128-r11`; head `73fe1351c1369ed3dae72b974d8ceb4770aea44c`; base `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307`.
- [#182 Register authenticated Worker Gemini model discovery and align AI provider UI](https://github.com/recruitosapp-collab/RecruitOS/pull/182) — Draft; `codex/worker-gemini-model-discovery-20261128-r12` → `codex/ai-credit-adjustment-ui-contract-20261128-r1`; head `5fb27698f816505fe0d03dc8adad8edeeca90627`; base `1a9073b26dcd8dff6f25b5140d53398a2bced9ec`.
- [#181 Add Worker-native DPDP privacy request ledger and guarded API](https://github.com/recruitosapp-collab/RecruitOS/pull/181) — Draft; `codex/privacy-request-worker-api-20261128` → `codex/candidate-duplicate-phone-review-20261128`; head `f8a771f856b2f704c37f9c22dd1aa183478b35e8`; base `149b6a8f3da2642a5df5cfda58a03fabb9b6a210`.
- [#180 Migrate owner AI credit adjustments to Worker FIFO grant/revoke UI](https://github.com/recruitosapp-collab/RecruitOS/pull/180) — Draft; `codex/ai-credit-adjustment-ui-contract-20261128-r1` → `codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11`; head `1a9073b26dcd8dff6f25b5140d53398a2bced9ec`; base `978efefc7aa550b06cc7ee3dce719bd821d36a5b`.
- [#179 Reject coerced booleans in Worker team mutations](https://github.com/recruitosapp-collab/RecruitOS/pull/179) — Draft; `codex/team-api-strict-boolean-validation-20261128-r11` → `codex/atomic-team-store-audit-20261128-r11`; head `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307`; base `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730`.
- [#178 Flag shared candidate phone numbers for duplicate review](https://github.com/recruitosapp-collab/RecruitOS/pull/178) — Draft; `codex/candidate-duplicate-phone-review-20261128` → `codex/submission-pipeline-ui-worker-pagination-20261128`; head `149b6a8f3da2642a5df5cfda58a03fabb9b6a210`; base `58d814e18870bea2f425633706973740c0d45b31`.
- [#177 Make Worker user, role and audit mutations atomic](https://github.com/recruitosapp-collab/RecruitOS/pull/177) — Draft; `codex/atomic-team-store-audit-20261128-r11` → `codex/worker-streaming-json-body-limits-20261128-r11`; head `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730`; base `c685c57a62b7b89743b0b8cf343421372aafa3e5`.
- [#176 Harden Worker billing bodies, CSRF and Cashfree webhook signatures](https://github.com/recruitosapp-collab/RecruitOS/pull/176) — Draft; `codex/cashfree-webhook-raw-byte-verification-20261128` → `codex/cashfree-ai-credit-topups-20261128-r1`; head `67f0ae6cba3b6a40d1d19c3a8ddc15a36e1ba585`; base `071df2982f3b40f46e9f274050fc9e8ff7a38ad5`.
- [#175 Enforce streamed JSON body limits across Worker platform routes](https://github.com/recruitosapp-collab/RecruitOS/pull/175) — Draft; `codex/worker-streaming-json-body-limits-20261128-r11` → `codex/worker-route-method-fail-closed-20261128-r11`; head `c685c57a62b7b89743b0b8cf343421372aafa3e5`; base `932ccf663db70aab91751646b099f7c322ca67a5`.
- [#174 Wire Candidates module to gated Worker Submission Pipeline pagination](https://github.com/recruitosapp-collab/RecruitOS/pull/174) — Draft; `codex/submission-pipeline-ui-worker-pagination-20261128` → `codex/submission-pipeline-registry-worker-read-20261128`; head `58d814e18870bea2f425633706973740c0d45b31`; base `2f2df6371a335d18874d27a89a8c6a78854286ec`.
- [#173 Register Worker-native owner AI credit adjustment routes](https://github.com/recruitosapp-collab/RecruitOS/pull/173) — Draft; `codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11` → `codex/ai-credit-fifo-admin-adjustments-20261128-r1`; head `978efefc7aa550b06cc7ee3dce719bd821d36a5b`; base `67b7cd137a21cc68c8887a5def9cf3a862c89392`.
- [#172 Add Cashfree AI credit top-up orders and purchased-credit grants](https://github.com/recruitosapp-collab/RecruitOS/pull/172) — Draft; `codex/cashfree-ai-credit-topups-20261128-r1` → `codex/ai-credit-fifo-admin-adjustments-20261128-r1`; head `071df2982f3b40f46e9f274050fc9e8ff7a38ad5`; base `67b7cd137a21cc68c8887a5def9cf3a862c89392`.
- [#171 Add tenant-scoped Submission and Pipeline Registry read API](https://github.com/recruitosapp-collab/RecruitOS/pull/171) — Draft; `codex/submission-pipeline-registry-worker-read-20261128` → `codex/agreement-ui-export-worker-20261128`; head `2f2df6371a335d18874d27a89a8c6a78854286ec`; base `305bcf1b879ec9119c9bd766458d62f6afcdc718`.
- [#170 Prevent unsupported methods from falling through enabled Worker routes](https://github.com/recruitosapp-collab/RecruitOS/pull/170) — Draft; `codex/worker-route-method-fail-closed-20261128-r11` → `codex/fix-platform-admin-controls-migration-sql-20261128`; head `932ccf663db70aab91751646b099f7c322ca67a5`; base `d618b2224613af38dab26063f0f2c050eeb29478`.
- [#169 Add Worker-native FIFO purchased/admin AI credit allocation and adjustments](https://github.com/recruitosapp-collab/RecruitOS/pull/169) — Draft; `codex/ai-credit-fifo-admin-adjustments-20261128-r1` → `codex/cashfree-contract-fix-on-worker-route-chain-20261128`; head `67b7cd137a21cc68c8887a5def9cf3a862c89392`; base `a32d3836b08bbe576f63ed01304f33ed7e85799c`.
- [#168 Wire Agreements register to Worker pagination and audited CSV export](https://github.com/recruitosapp-collab/RecruitOS/pull/168) — Draft; `codex/agreement-ui-export-worker-20261128` → `codex/agreement-registry-worker-read-api-20261128`; head `305bcf1b879ec9119c9bd766458d62f6afcdc718`; base `ae32fc4eb18e2bf8390e603803046e48d8a68a3d`.
- [#167 Apply Cashfree webhook and return URL contract fixes to registered Worker routes](https://github.com/recruitosapp-collab/RecruitOS/pull/167) — Draft; `codex/cashfree-contract-fix-on-worker-route-chain-20261128` → `codex/worker-billing-route-registration-20261128-r1`; head `a32d3836b08bbe576f63ed01304f33ed7e85799c`; base `7106cbb8202f88ae1d9bd2d00765f8a788073e1b`.
- [#166 Fix Cashfree webhook event names and checkout return URL contract](https://github.com/recruitosapp-collab/RecruitOS/pull/166) — Draft; `codex/cashfree-webhook-contract-fix-20261128` → `codex/worker-billing-lifecycle-cashfree-sandbox-20261127`; head `e409f576d207fa3fe0871bd7ed972d318be6275b`; base `a39e948635b4472674d4119a404e1d133a26231a`.
- [#165 Add tenant-scoped Agreement Registry read API to Worker](https://github.com/recruitosapp-collab/RecruitOS/pull/165) — Draft; `codex/agreement-registry-worker-read-api-20261128` → `codex/finance-register-ui-server-pagination-20261128`; head `ae32fc4eb18e2bf8390e603803046e48d8a68a3d`; base `8e43d43a263a126e4c80e5abb2db9bbc037a3486`.
- [#164 Register Worker-native subscription, Cashfree and AI refund routes](https://github.com/recruitosapp-collab/RecruitOS/pull/164) — Draft; `codex/worker-billing-route-registration-20261128-r1` → `codex/worker-billing-lifecycle-cashfree-sandbox-20261127`; head `7106cbb8202f88ae1d9bd2d00765f8a788073e1b`; base `a39e948635b4472674d4119a404e1d133a26231a`.
- [#163 Fix malformed duplicated Platform Admin controls migration SQL](https://github.com/recruitosapp-collab/RecruitOS/pull/163) — Draft; `codex/fix-platform-admin-controls-migration-sql-20261128` → `codex/platform-admin-atomic-controls-rpc-20261128-r11`; head `d618b2224613af38dab26063f0f2c050eeb29478`; base `e91152a2096869189b66c3ce3d035576a8538631`.
- [#162 Wire invoice and collections UI to gated Worker pagination](https://github.com/recruitosapp-collab/RecruitOS/pull/162) — Draft; `codex/finance-register-ui-server-pagination-20261128` → `codex/finance-registry-worker-read-api-20261127`; head `8e43d43a263a126e4c80e5abb2db9bbc037a3486`; base `383362ba42eeb676f552ae54d6d291ef4698f9e2`.
- [#161 Add atomic idempotent Worker platform workspace controls](https://github.com/recruitosapp-collab/RecruitOS/pull/161) — Draft; `codex/platform-admin-atomic-controls-rpc-20261128-r11` → `codex/platform-admin-readonly-details-and-authorization-20261127`; head `e91152a2096869189b66c3ce3d035576a8538631`; base `d369a02aa693da7d4c3e17f53789cdac47fa15ca`.
- [#160 Add Worker-native subscription lifecycle and Cashfree sandbox billing routes](https://github.com/recruitosapp-collab/RecruitOS/pull/160) — Draft; `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` → `codex/worker-ai-billing-native-integration-20261127-r2`; head `a39e948635b4472674d4119a404e1d133a26231a`; base `6289749d8dbe22c2a8445b8822844ef84a9588ab`.
- [#159 Authorize Platform Admin cross-tenant reads and add read-only workspace details](https://github.com/recruitosapp-collab/RecruitOS/pull/159) — Draft; `codex/platform-admin-readonly-details-and-authorization-20261127` → `codex/ai-worker-legacy-fallback-guard-20261127`; head `d369a02aa693da7d4c3e17f53789cdac47fa15ca`; base `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b`.
- [#158 Add Worker-native paginated invoice and collections reads](https://github.com/recruitosapp-collab/RecruitOS/pull/158) — Draft; `codex/finance-registry-worker-read-api-20261127` → `codex/vendor-payout-worker-integration-20261127`; head `383362ba42eeb676f552ae54d6d291ef4698f9e2`; base `63c0b55e348c094d8a562bad430770a8174c33d5`.
- [#157 Register Worker-native Gemini generation with durable plan-versioned AI credits](https://github.com/recruitosapp-collab/RecruitOS/pull/157) — Draft; `codex/worker-ai-billing-native-integration-20261127-r2` → `codex/worker-platform-admin-readonly-readiness-20261127`; head `6289749d8dbe22c2a8445b8822844ef84a9588ab`; base `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047`.
- [#156 Guard AI Worker chain from legacy API fallback](https://github.com/recruitosapp-collab/RecruitOS/pull/156) — Draft; `codex/ai-worker-legacy-fallback-guard-20261127` → `codex/worker-ai-billing-native-integration-20261127`; head `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b`; base `7cd0150e0975ad2e6972f677758679b70ae93570`.
- [#155 Add Worker-native vendor payout and commission ledger](https://github.com/recruitosapp-collab/RecruitOS/pull/155) — Draft; `codex/vendor-payout-worker-integration-20261127` → `codex/placement-registry-read-api-20261127`; head `63c0b55e348c094d8a562bad430770a8174c33d5`; base `0dfe41bc19922b1beee7690aa2c8a8cb2435b463`.
- [#154 Port Gemini generation and durable AI billing to Cloudflare Worker routes](https://github.com/recruitosapp-collab/RecruitOS/pull/154) — Draft; `codex/worker-ai-billing-native-integration-20261127` → `codex/backup-export-quiescence-budget-20261127`; head `7cd0150e0975ad2e6972f677758679b70ae93570`; base `d8c346a355b05d973fae812e50d3456a72837292`.
- [#153 Guard legacy API fallback and reserve AI generation route on Worker](https://github.com/recruitosapp-collab/RecruitOS/pull/153) — Draft; `codex/worker-native-fallback-guard-and-ai-route-registry-20261127` → `codex/interview-registry-read-api-20261127`; head `612233c317e47e7d2e92ac3ac618d2413bccdf17`; base `ce3b671a5d766088a08924b1702dcd78464fb2fb`.
- [#152 Register Worker-native AI generation and durable billing lifecycle](https://github.com/recruitosapp-collab/RecruitOS/pull/152) — Draft; `codex/worker-ai-entitlements-consent-integration-20261127` → `codex/worker-platform-admin-readonly-readiness-20261127`; head `fe28e94349224ed4bdc95d40f8a75da78ba862ed`; base `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047`.
- [#151 Add tenant-scoped Placement Registry read API to Worker](https://github.com/recruitosapp-collab/RecruitOS/pull/151) — Draft; `codex/placement-registry-read-api-20261127` → `codex/interview-registry-read-api-20261127`; head `0dfe41bc19922b1beee7690aa2c8a8cb2435b463`; base `ce3b671a5d766088a08924b1702dcd78464fb2fb`.
- [#150 Fail closed on missing local backup data and verify private references](https://github.com/recruitosapp-collab/RecruitOS/pull/150) — Draft; `codex/render-backup-local-source-completeness-20261127` → `codex/render-backup-source-attestation-20261127`; head `b9dacb58d86c153eeb3453c30ce6742f2e0963c3`; base `56f6b62ad489354bbafb335da66f6b6b4756b0b7`.
- [#149 Require quiescent, size-bounded production tenant backups](https://github.com/recruitosapp-collab/RecruitOS/pull/149) — Draft; `codex/backup-export-quiescence-budget-20261127` → `codex/encrypted-tenant-backup-export-20261127-v2`; head `d8c346a355b05d973fae812e50d3456a72837292`; base `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b`.
- [#148 Bound Render backup reads and verify tenant export schema scope](https://github.com/recruitosapp-collab/RecruitOS/pull/148) — Draft; `codex/render-backup-read-budget-and-scope-20261127` → `codex/render-backup-source-attestation-20261127`; head `a8d099d09a4484faeed051502b823ddda62b1a4f`; base `56f6b62ad489354bbafb335da66f6b6b4756b0b7`.
- [#147 Require source quiescence and tenant-scoped backup verification](https://github.com/recruitosapp-collab/RecruitOS/pull/147) — Draft; `codex/render-backup-source-attestation-20261127` → `codex/encrypted-tenant-backup-export-20261127-v2`; head `56f6b62ad489354bbafb335da66f6b6b4756b0b7`; base `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b`.
- [#146 Add encrypted tenant-scoped Render data export and binding checks](https://github.com/recruitosapp-collab/RecruitOS/pull/146) — Draft; `codex/encrypted-tenant-backup-export-20261127-v2` → `codex/interview-registry-read-api-20261127`; head `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b`; base `ce3b671a5d766088a08924b1702dcd78464fb2fb`.
- [#145 Add tenant-scoped Interview Registry read API](https://github.com/recruitosapp-collab/RecruitOS/pull/145) — Draft; `codex/interview-registry-read-api-20261127` → `codex/core-ats-crm-on-worker-platform-20261127`; head `ce3b671a5d766088a08924b1702dcd78464fb2fb`; base `60505cc12a3e647306fbd5129b43eb8c7937924c`.
- [#144 Add safe Render tenant-binding verification and redact agency identifiers](https://github.com/recruitosapp-collab/RecruitOS/pull/144) — Draft; `codex/render-tenant-binding-safe-check-20261127` → `codex/fix-worker-route-parity-test-20261127`; head `6d90c25801a4bb0c408b2e04c78f5f3f84f2bbc8`; base `25c56e95bd08dafadbf66048a9524aaa9dd65019`.
- [#143 Integrate Core ATS/CRM registries into the Worker platform chain](https://github.com/recruitosapp-collab/RecruitOS/pull/143) — Draft; `codex/core-ats-crm-on-worker-platform-20261127` → `codex/fix-worker-route-parity-test-20261127`; head `60505cc12a3e647306fbd5129b43eb8c7937924c`; base `25c56e95bd08dafadbf66048a9524aaa9dd65019`.
- [#142 Fix malformed Worker route parity regression test](https://github.com/recruitosapp-collab/RecruitOS/pull/142) — Draft; `codex/fix-worker-route-parity-test-20261127` → `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127`; head `25c56e95bd08dafadbf66048a9524aaa9dd65019`; base `46c80bc5bc8f57094828d7510904557478f1ae2f`.
- [#141 Audit all Node API routes and reconcile production tenant evidence](https://github.com/recruitosapp-collab/RecruitOS/pull/141) — Draft; `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` → `codex/worker-platform-admin-readonly-readiness-20261127`; head `46c80bc5bc8f57094828d7510904557478f1ae2f`; base `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047`.
- [#140 Inventory production data source and Cloudflare route parity](https://github.com/recruitosapp-collab/RecruitOS/pull/140) — Draft; `codex/cloudflare-route-parity-data-inventory-20261127` → `codex/recruitos-consolidation-2026-11-27`; head `96ae3925b655a86c0202a6b16492080f35c10c74`; base `d3fff523ef4f3a681fb0dfec975b230d3a94681f`.
- [#139 Add fail-closed Worker platform admin and Supabase readiness](https://github.com/recruitosapp-collab/RecruitOS/pull/139) — Draft; `codex/worker-platform-admin-readonly-readiness-20261127` → `codex/private-file-tenant-prefix-isolation-20261127`; head `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047`; base `66567bff750374e6bfe1b41a3bd7c75edf8188a0`.
- [#138 Reconcile Candidate Registry and Submission/Pipeline on Core ATS chain](https://github.com/recruitosapp-collab/RecruitOS/pull/138) — Draft; `codex/candidate-registry-pipeline-reconciliation-20261127` → `codex/requirements-registry-read-api-20261127`; head `5dab7f4edfc8ab76df3a2ab700d57aa4e854673c`; base `82634100d50f701462e04e3b4a5c65b00675ccb8`.
- [#137 Route /api/health to Cloudflare Worker](https://github.com/recruitosapp-collab/RecruitOS/pull/137) — Draft; `codex/cloudflare-api-health-endpoint-20261127` → `main`; head `984b516f1e0fef8dc13ca75ec1147c6dccb1b2fa`; base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- [#136 Add Worker-native Gemini AI generation with durable credit reservations](https://github.com/recruitosapp-collab/RecruitOS/pull/136) — Draft; `codex/worker-native-ai-gemini-reservations-20261127` → `codex/ai-credit-ledger-fail-closed-20261127`; head `656d07ef7e7c267840f679160dde4e740d042a1b`; base `4dab20f1e48ce8e783a76246e1bb6eae2e7665f3`.
- [#135 Define Cloudflare-only backend migration for RecruitOS](https://github.com/recruitosapp-collab/RecruitOS/pull/135) — Draft; `codex/cloudflare-only-backend-migration-20261127` → `main`; head `b51e9dfc2ac22ba6213b75dd57b1a65025566a26`; base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- [#133 Verify tenant-scoped private storage and session RLS inventory](https://github.com/recruitosapp-collab/RecruitOS/pull/133) — Draft; `codex/private-file-tenant-prefix-isolation-20261127` → `codex/preserve-staged-files-on-document-rollback-failure-20261127`; head `66567bff750374e6bfe1b41a3bd7c75edf8188a0`; base `0e5e95ea3c50df4f1dadcc2c6c791673678b24d5`.
- [#132 Fail closed on corrupt AI credit ledger accounting](https://github.com/recruitosapp-collab/RecruitOS/pull/132) — Draft; `codex/ai-credit-ledger-fail-closed-20261127` → `codex/ai-credit-backup-payload-preflight-20261127`; head `4dab20f1e48ce8e783a76246e1bb6eae2e7665f3`; base `3c6de1a4637c688ff3c07190fd377469ead20ef7`.
- [#131 Add relational Candidate Registry and pipeline-safe tenant reads](https://github.com/recruitosapp-collab/RecruitOS/pull/131) — Draft; `codex/candidate-registry-pipeline-integration-20261127` → `codex/requirements-registry-read-api-20261127`; head `9b3f1bab40f49aad3b8e604f5f44f0a6c8a0b899`; base `82634100d50f701462e04e3b4a5c65b00675ccb8`.
- [#130 Preserve staged private files when document rollback fails](https://github.com/recruitosapp-collab/RecruitOS/pull/130) — Draft; `codex/preserve-staged-files-on-document-rollback-failure-20261127` → `codex/restore-mixed-file-stage-compensation-20261127`; head `0e5e95ea3c50df4f1dadcc2c6c791673678b24d5`; base `e4678f7604b29ae2650f65ddb9f98ff0746746ce`.
- [#129 Harden AI credit ledger event semantics and restore preflight](https://github.com/recruitosapp-collab/RecruitOS/pull/129) — Draft; `codex/ai-credit-backup-payload-preflight-20261127` → `codex/ai-credit-reservation-refresh-20261127`; head `3c6de1a4637c688ff3c07190fd377469ead20ef7`; base `e04498a8ded6d5f06e7b89630ba50ac4b6bf43ca`.
- [#128 Add tenant-scoped Requirements Registry search and pagination](https://github.com/recruitosapp-collab/RecruitOS/pull/128) — Draft; `codex/requirements-registry-read-api-20261127` → `codex/core-ats-crm-consolidation-20261127`; head `82634100d50f701462e04e3b4a5c65b00675ccb8`; base `d7687588f18ab2d76f432d5416b36bfedc9ed744`.
- [#127 Test mixed private-file restore staging compensation](https://github.com/recruitosapp-collab/RecruitOS/pull/127) — Draft; `codex/restore-mixed-file-stage-compensation-20261127` → `codex/restore-private-file-key-validation-20261127`; head `e4678f7604b29ae2650f65ddb9f98ff0746746ce`; base `247a3c3cf6b279cb321c9921625bd93c4b646c5b`.
- [#126 Refresh durable AI credit reservation safety on current consolidation base](https://github.com/recruitosapp-collab/RecruitOS/pull/126) — Draft; `codex/ai-credit-reservation-refresh-20261127` → `codex/restore-private-file-key-validation-20261127`; head `e04498a8ded6d5f06e7b89630ba50ac4b6bf43ca`; base `247a3c3cf6b279cb321c9921625bd93c4b646c5b`.
- [#125 Reconcile core ATS/CRM migrations onto PR #115 consolidation](https://github.com/recruitosapp-collab/RecruitOS/pull/125) — Draft; `codex/core-ats-crm-consolidation-20261127` → `codex/recruitos-consolidation-2026-11-27`; head `d7687588f18ab2d76f432d5416b36bfedc9ed744`; base `d3fff523ef4f3a681fb0dfec975b230d3a94681f`.
- [#124 Fix UUID validation for staged backup restore files](https://github.com/recruitosapp-collab/RecruitOS/pull/124) — Draft; `codex/restore-private-file-key-validation-20261127` → `codex/backup-restore-compensation-completeness-20261127`; head `247a3c3cf6b279cb321c9921625bd93c4b646c5b`; base `79816b1abd22c82d76a72354b524860cade9c7ad`.
- [#123 Harden AI credit settlement immutable metadata invariants](https://github.com/recruitosapp-collab/RecruitOS/pull/123) — Draft; `codex/ai-credit-settlement-invariants-20261127` → `codex/ai-credit-reservation-backup-quiescence`; head `6a7c1c32b82ca6b88ae983830857f675665f96a9`; base `593f28929037d7413292304a59adb46a49379031`.
- [#122 Harden full Core CRM/Requirements migration dependency chain](https://github.com/recruitosapp-collab/RecruitOS/pull/122) — Draft; `codex/core-registry-search-path-hardening-20261127` → `codex/fix-requirement-registry-sql-delimiters-20261127`; head `0c35df0760774eaa05cdb0670a77c39dcd9c3f2b`; base `decc98463866076761477aee5748367567a60d64`.
- [#121 Make Worker backup restore compensation outcomes explicit](https://github.com/recruitosapp-collab/RecruitOS/pull/121) — Draft; `codex/backup-restore-compensation-completeness-20261127` → `codex/backup-route-fail-closed-no-legacy-fallback-20261127`; head `79816b1abd22c82d76a72354b524860cade9c7ad`; base `4bc07569beb61ffac8ae2c5d8fa461dcab75243c`.
- [#120 Harden AI credit reservation backup and restore boundaries](https://github.com/recruitosapp-collab/RecruitOS/pull/120) — Draft; `codex/ai-credit-reservation-backup-quiescence` → `codex/ai-credit-db-reservations-2026-11-27-v3`; head `593f28929037d7413292304a59adb46a49379031`; base `68497f9aad815041cec7ee3058a88313380be78d`.
- [#119 Fail closed on Worker backup auth-store fallback](https://github.com/recruitosapp-collab/RecruitOS/pull/119) — Draft; `codex/backup-route-fail-closed-no-legacy-fallback-20261127` → `codex/recruitos-consolidation-2026-11-27`; head `4bc07569beb61ffac8ae2c5d8fa461dcab75243c`; base `d3fff523ef4f3a681fb0dfec975b230d3a94681f`.
- [#118 Add durable, tenant-scoped AI credit reservations](https://github.com/recruitosapp-collab/RecruitOS/pull/118) — Draft; `codex/ai-credit-db-reservations-2026-11-27-v3` → `codex/recruitos-consolidation-2026-11-27`; head `68497f9aad815041cec7ee3058a88313380be78d`; base `0af269c83f5012f7c4dfcc06da78f38583be0c1b`.
- [#116 Fix malformed requirement registry migration dollar quoting](https://github.com/recruitosapp-collab/RecruitOS/pull/116) — Draft; `codex/fix-requirement-registry-sql-delimiters-20261127` → `codex/requirement-registry-pinned-search-path-20261127`; head `decc98463866076761477aee5748367567a60d64`; base `8243c5b28f9c4b29e9c662bd858fba3669ef8da3`.
- [#115 Establish RecruitOS consolidation inventory and release gates](https://github.com/recruitosapp-collab/RecruitOS/pull/115) — Draft; `codex/recruitos-consolidation-2026-11-27` → `main`; head `d3fff523ef4f3a681fb0dfec975b230d3a94681f`; base `c2c47cbd062e3427bb21c05bebce2554c35290d6`.
- [#114 Synchronize vendor suspension and durable sessions atomically](https://github.com/recruitosapp-collab/RecruitOS/pull/114) — Draft; `codex/atomic-vendor-partner-session-revocation-20261127` → `codex/membership-disable-durable-session-revocation-20261127`; head `70078f63de95578befe9d75fa7e154d094ee4b14`; base `f5250dc514f72def1316857bb32fd77dbb992a1a`.
- [#113 Add normalized SaaS invoice and verified payment source registry](https://github.com/recruitosapp-collab/RecruitOS/pull/113) — Draft; `codex/billing-invoice-payment-source-registry` → `codex/billing-refund-postgres-ledger`; head `8f1bb911b5576203105a720469352e608c477ce0`; base `32d1386e2c2151c2febed75108df875d682e8ebf`.
- [#112 Fix placement/incentive migration quoting and harden RPC search paths](https://github.com/recruitosapp-collab/RecruitOS/pull/112) — Draft; `codex/harden-placement-incentive-rpc-search-path-20261127` → `codex/core-recruiter-incentive-ledger-atomic`; head `7b0b3419a3d00a931786e3eee16d91250ee29574`; base `bb99eb74cd98d7533777ea78c7c53823a7aadda6`.
- [#111 Revoke tenant sessions atomically when membership is disabled](https://github.com/recruitosapp-collab/RecruitOS/pull/111) — Draft; `codex/membership-disable-durable-session-revocation-20261127` → `codex/harden-tenant-membership-sync-search-path-20261127`; head `f5250dc514f72def1316857bb32fd77dbb992a1a`; base `726bfad3e51273ae892ebf532ef68494804befb2`.
- [#110 Persist SaaS refunds with tenant-scoped atomic ledger RPCs](https://github.com/recruitosapp-collab/RecruitOS/pull/110) — Draft; `codex/billing-refund-postgres-ledger` → `codex/cashfree-refund-reconciliation-ledger`; head `32d1386e2c2151c2febed75108df875d682e8ebf`; base `9034e352dfdec65505d6edc34c52c4103181d233`.
- [#109 Pin requirement registry SECURITY DEFINER search paths](https://github.com/recruitosapp-collab/RecruitOS/pull/109) — Draft; `codex/requirement-registry-pinned-search-path-20261127` → `codex/core-requirement-registry-relational-ledger`; head `8243c5b28f9c4b29e9c662bd858fba3669ef8da3`; base `de32f109f9c4a42cf15f16023516fea3cd414b24`.
- [#108 Harden tenant membership sync SECURITY DEFINER search path](https://github.com/recruitosapp-collab/RecruitOS/pull/108) — Draft; `codex/harden-tenant-membership-sync-search-path-20261127` → `codex/tenant-session-rpc-active-membership-guard-20261127`; head `726bfad3e51273ae892ebf532ef68494804befb2`; base `a2046f7af7a29dc949855c0726dbca8ad7715b31`.
- [#107 Add provider-independent billing refund reconciliation ledger](https://github.com/recruitosapp-collab/RecruitOS/pull/107) — Draft; `codex/cashfree-refund-reconciliation-ledger` → `codex/cashfree-payment-verification-fail-closed`; head `9034e352dfdec65505d6edc34c52c4103181d233`; base `50ba8cbe80e245af53872e1cc303a62959d08c86`.
- [#106 Add tenant-scoped paginated candidate registry reads](https://github.com/recruitosapp-collab/RecruitOS/pull/106) — Draft; `codex/core-candidate-registry-owner-filters-20261127` → `codex/core-candidate-profile-relational-ledger`; head `35e2b7682997dd7c4551be44dc1a0b92fdffa401`; base `d0c92f0f272b9d97fdf8483d4a2c2bdb6f38d5a1`.
- [#105 Guard durable session creation with active tenant membership](https://github.com/recruitosapp-collab/RecruitOS/pull/105) — Draft; `codex/tenant-session-rpc-active-membership-guard-20261127` → `codex/tenant-isolation-foundation`; head `a2046f7af7a29dc949855c0726dbca8ad7715b31`; base `669808e2373fc6a8729bff1a3ea7269cd6a061e9`.
- [#104 Fail closed on incomplete Cashfree payment verification](https://github.com/recruitosapp-collab/RecruitOS/pull/104) — Draft; `codex/cashfree-payment-verification-fail-closed` → `main`; head `50ba8cbe80e245af53872e1cc303a62959d08c86`; base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- [#103 Restrict candidate retention-date changes to workspace owners](https://github.com/recruitosapp-collab/RecruitOS/pull/103) — Draft; `codex/core-candidate-retention-owner-guard-20261127` → `codex/core-candidate-profile-relational-ledger`; head `fcbe44ab0f534cfbf9817248e7fbc14514533733`; base `d0c92f0f272b9d97fdf8483d4a2c2bdb6f38d5a1`.
- [#102 Add read-only postflight for live tenant RLS and grants](https://github.com/recruitosapp-collab/RecruitOS/pull/102) — Draft; `codex/live-tenant-rls-grants-postflight` → `main`; head `18a19af5517ec81a8f515253eb2d2d04354aac64`; base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- [#101 Add evidence-linked AI interview feedback summaries](https://github.com/recruitosapp-collab/RecruitOS/pull/101) — Draft; `codex/ai-interview-evidence-summaries` → `codex/core-candidate-profile-relational-ledger`; head `8be45dc9cadcb9b9cb24f95455e6afb8467b6a9f`; base `d0c92f0f272b9d97fdf8483d4a2c2bdb6f38d5a1`.
- [#100 Add relational candidate profile registry and atomic ATS profile writes](https://github.com/recruitosapp-collab/RecruitOS/pull/100) — Draft; `codex/core-candidate-profile-relational-ledger` → `codex/core-candidate-submission-pipeline-atomic`; head `d0c92f0f272b9d97fdf8483d4a2c2bdb6f38d5a1`; base `d9790a4498eb432fe2d5ee9afe79087b951c9a74`.
- [#99 Prepare review-first resume candidate import plans](https://github.com/recruitosapp-collab/RecruitOS/pull/99) — Draft; `codex/ai-resume-candidate-import-review` → `codex/ai-resume-profile-evidence-validation`; head `052ba74ec622eeb227ff331584c656e72f18c1d3`; base `6b3bb1cf3035ced5d4e0b3c6e9f8f3607d8d3974`.
- [#98 Add tenant-scoped relational requirement registry and event ledger](https://github.com/recruitosapp-collab/RecruitOS/pull/98) — Draft; `codex/core-requirement-registry-relational-ledger` → `codex/core-agreement-relational-ledger`; head `de32f109f9c4a42cf15f16023516fea3cd414b24`; base `8bb326b83602f5dd1917296bf4e9c519431b3fb6`.
- [#97 Verify tenant identity across Worker sessions, stores and AI ledger](https://github.com/recruitosapp-collab/RecruitOS/pull/97) — Draft; `codex/verify-worker-session-response-identity` → `codex/tenant-scoped-worker-login-throttle`; head `f8596554cbbaf8a53274548d07dcabb39eed0771`; base `832928d7fde50580504b33bb579e268519a53990`.
- [#96 Add relational agreement registry and versioned requirement/invoice links](https://github.com/recruitosapp-collab/RecruitOS/pull/96) — Draft; `codex/core-agreement-relational-ledger` → `codex/core-client-crm-relational-ledger`; head `8bb326b83602f5dd1917296bf4e9c519431b3fb6`; base `892cf6071e4c0838011989a331ab89ef4440db09`.
- [#95 Validate structured resume drafts against source evidence](https://github.com/recruitosapp-collab/RecruitOS/pull/95) — Draft; `codex/ai-resume-profile-evidence-validation` → `codex/ai-resume-pdf-docx-extraction`; head `6b3bb1cf3035ced5d4e0b3c6e9f8f3607d8d3974`; base `d6de7c427c2b42693539fcd6b8499c70178265d1`.
- [#94 Scope Worker login throttling to the resolved tenant](https://github.com/recruitosapp-collab/RecruitOS/pull/94) — Draft; `codex/tenant-scoped-worker-login-throttle` → `codex/worker-concurrent-tenant-context-regression`; head `832928d7fde50580504b33bb579e268519a53990`; base `51183264ae6d714782bd4373a0af1642b9a2f41b`.
- [#93 Add review-first PDF and DOCX resume text extraction](https://github.com/recruitosapp-collab/RecruitOS/pull/93) — Draft; `codex/ai-resume-pdf-docx-extraction` → `main`; head `d6de7c427c2b42693539fcd6b8499c70178265d1`; base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- [#92 Add tenant-scoped relational Client CRM persistence](https://github.com/recruitosapp-collab/RecruitOS/pull/92) — Draft; `codex/core-client-crm-relational-ledger` → `codex/invoice-registry-preflight`; head `892cf6071e4c0838011989a331ab89ef4440db09`; base `69480f9c85e0291cdd8a9bdde1a9666e1290f992`.
- [#91 Add a safe invoice registry normalization preflight](https://github.com/recruitosapp-collab/RecruitOS/pull/91) — Draft; `codex/invoice-registry-preflight` → `codex/finance-approval-permission-guard`; head `69480f9c85e0291cdd8a9bdde1a9666e1290f992`; base `3bf90ea6d4eb2997708a61f90e1fb6b9a962175c`.
- [#90 Enforce finance approval permissions for invoices and adjustment notes](https://github.com/recruitosapp-collab/RecruitOS/pull/90) — Draft; `codex/finance-approval-permission-guard` → `codex/credit-note-net-gross-tax-reconciliation`; head `3bf90ea6d4eb2997708a61f90e1fb6b9a962175c`; base `4807ea352b4b7018756528ba9abea6c12b012607`.
- [#89 Test concurrent Worker tenant-context isolation](https://github.com/recruitosapp-collab/RecruitOS/pull/89) — Draft; `codex/worker-concurrent-tenant-context-regression` → `codex/worker-request-scoped-tenant-selector`; head `51183264ae6d714782bd4373a0af1642b9a2f41b`; base `a25fa3664544fb97de946fb7d5383dbb71a5a60a`.
- [#88 Reconcile credit-note gross value and net receivable after TDS](https://github.com/recruitosapp-collab/RecruitOS/pull/88) — Draft; `codex/credit-note-net-gross-tax-reconciliation` → `codex/core-issued-invoice-integrity-guard`; head `4807ea352b4b7018756528ba9abea6c12b012607`; base `e6276a466011d637370f46cd973d44937ea640a8`.
- [#87 Protect issued invoice facts and audit adjustment lifecycle](https://github.com/recruitosapp-collab/RecruitOS/pull/87) — Draft; `codex/core-issued-invoice-integrity-guard` → `codex/core-payment-allocation-atomic-ledger`; head `e6276a466011d637370f46cd973d44937ea640a8`; base `bbdd8a738443a8062cf8bb8ae7fc05e990e825a1`.
- [#86 Verify shared tenant lock contract for AI ledger snapshots](https://github.com/recruitosapp-collab/RecruitOS/pull/86) — Draft; `codex/ai-credit-snapshot-lock-contract-postflight` → `codex/ai-credit-backup-snapshot-export`; head `3cd2b8c9f8b8995519559faeb6c361ec9be3232f`; base `bd8636fabda7d9ff434cd9bc36870f459f06f9a4`.
- [#85 Persist payment receipts and invoice allocations atomically](https://github.com/recruitosapp-collab/RecruitOS/pull/85) — Draft; `codex/core-payment-allocation-atomic-ledger` → `codex/core-bank-statement-atomic-ledger`; head `bbdd8a738443a8062cf8bb8ae7fc05e990e825a1`; base `9ebb2a799487d8cd398753ddbb8e5c9d6d8cfad9`.
- [#84 Make AI credit backup export transactionally snapshot-consistent](https://github.com/recruitosapp-collab/RecruitOS/pull/84) — Draft; `codex/ai-credit-backup-snapshot-export` → `codex/ai-credit-backup-export-completeness`; head `bd8636fabda7d9ff434cd9bc36870f459f06f9a4`; base `66fcdfaddb07e4e03b657e6ea54ca29ebd90d225`.
- [#83 Fail closed on truncated AI credit backup exports](https://github.com/recruitosapp-collab/RecruitOS/pull/83) — Draft; `codex/ai-credit-backup-export-completeness` → `codex/atomic-backup-ai-ledger-import`; head `66fcdfaddb07e4e03b657e6ea54ca29ebd90d225`; base `ecb4fc65fbc85d13cf2fdd72f94329b0dfbebad0`.
- [#82 Persist bank statement reconciliation rows and events atomically](https://github.com/recruitosapp-collab/RecruitOS/pull/82) — Draft; `codex/core-bank-statement-atomic-ledger` → `codex/core-bank-statement-reconciliation`; head `9ebb2a799487d8cd398753ddbb8e5c9d6d8cfad9`; base `7d5b828c23bc6a9c86f53abf1a08fb307be843a5`.
- [#81 Make backup AI credit ledger import atomic and fail closed](https://github.com/recruitosapp-collab/RecruitOS/pull/81) — Draft; `codex/atomic-backup-ai-ledger-import` → `codex/tenant-bound-signed-backups`; head `ecb4fc65fbc85d13cf2fdd72f94329b0dfbebad0`; base `b92ee0869b3750d9ef367ff958d1231a1ba9d04d`.
- [#80 Lock vendor invoice documents after payout linkage](https://github.com/recruitosapp-collab/RecruitOS/pull/80) — Draft; `codex/core-vendor-invoice-document-lock` → `codex/core-vendor-payout-atomic-ledger`; head `fd3ff7bff488fa1b042235c4ae3db9d521efb26f`; base `48dd35b5bad1c1662e1812b89ec2195ec77d71c0`.
- [#79 Add audited vendor payout and partial-payment ledger](https://github.com/recruitosapp-collab/RecruitOS/pull/79) — Draft; `codex/core-vendor-payout-atomic-ledger` → `codex/core-recruiter-incentive-ledger-atomic`; head `48dd35b5bad1c1662e1812b89ec2195ec77d71c0`; base `bb99eb74cd98d7533777ea78c7c53823a7aadda6`.
- [#78 Bind Worker backups to tenant and verify HMAC integrity](https://github.com/recruitosapp-collab/RecruitOS/pull/78) — Draft; `codex/tenant-bound-signed-backups` → `codex/worker-request-scoped-tenant-selector`; head `b92ee0869b3750d9ef367ff958d1231a1ba9d04d`; base `a25fa3664544fb97de946fb7d5383dbb71a5a60a`.
- [#77 Persist recruiter incentives with audited approval and payment history](https://github.com/recruitosapp-collab/RecruitOS/pull/77) — Draft; `codex/core-recruiter-incentive-ledger-atomic` → `codex/core-placement-guarantee-relational-atomic`; head `bb99eb74cd98d7533777ea78c7c53823a7aadda6`; base `c601e5bc330ff8ed05cb86233612d2f6a9b7e86c`.
- [#76 Fail closed on invalid plan entitlements and usage limits](https://github.com/recruitosapp-collab/RecruitOS/pull/76) — Draft; `codex/billing-entitlement-fail-closed-guards` → `main`; head `83a3b33bbcf5d9951e31ad542a194b6a85378a65`; base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- [#75 Persist offer, placement and replacement guarantees atomically](https://github.com/recruitosapp-collab/RecruitOS/pull/75) — Draft; `codex/core-placement-guarantee-relational-atomic` → `codex/core-interview-relational-atomic`; head `c601e5bc330ff8ed05cb86233612d2f6a9b7e86c`; base `6a97a5cf30f2686e234b281a6b03db2addbac88c`.
- [#74 Add owner-only DPDP privacy request management UI](https://github.com/recruitosapp-collab/RecruitOS/pull/74) — Draft; `codex/dpdp-privacy-request-management-ui` → `codex/dpdp-authenticated-privacy-api`; head `f22cda0d998fcaa72cacd7c7dae2c6fdf01bc2bb`; base `5b86dffd55a27d283287a367d67204c9b4ebeace`.
- [#73 Persist interview scheduling and outcomes atomically](https://github.com/recruitosapp-collab/RecruitOS/pull/73) — Draft; `codex/core-interview-relational-atomic` → `codex/core-candidate-submission-pipeline-atomic`; head `6a97a5cf30f2686e234b281a6b03db2addbac88c`; base `d9790a4498eb432fe2d5ee9afe79087b951c9a74`.
- [#72 Resolve Worker tenant context per request](https://github.com/recruitosapp-collab/RecruitOS/pull/72) — Draft; `codex/worker-request-scoped-tenant-selector` → `codex/worker-route-config-fail-closed`; head `a25fa3664544fb97de946fb7d5383dbb71a5a60a`; base `048feddc32e77632254570f74295b294339e8644`.
- [#71 Add authenticated DPDP privacy request API](https://github.com/recruitosapp-collab/RecruitOS/pull/71) — Draft; `codex/dpdp-authenticated-privacy-api` → `codex/dpdp-privacy-request-persistence`; head `5b86dffd55a27d283287a367d67204c9b4ebeace`; base `ec8a7d44f9627ac505a37d9c7f9beeee8f64c5ef`.
- [#70 Add transactional candidate submission and pipeline lifecycle](https://github.com/recruitosapp-collab/RecruitOS/pull/70) — Draft; `codex/core-candidate-submission-pipeline-atomic` → `codex/core-interview-consent-conflict-guards`; head `d9790a4498eb432fe2d5ee9afe79087b951c9a74`; base `ffff3d6811cf79553517086edf09c14747df758e`.
- [#69 Fail closed on cross-tenant Supabase store responses](https://github.com/recruitosapp-collab/RecruitOS/pull/69) — Draft; `codex/verify-tenant-scope-on-store-responses` → `main`; head `5c68e5d2648691f6b48a042a047e1d37b40bb943`; base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- [#68 Persist DPDP privacy requests with tenant-scoped atomic RPCs](https://github.com/recruitosapp-collab/RecruitOS/pull/68) — Draft; `codex/dpdp-privacy-request-persistence` → `codex/dpdp-privacy-request-workflow`; head `ec8a7d44f9627ac505a37d9c7f9beeee8f64c5ef`; base `fab59253fb90adef1bac5441a1a9fb32209d4a44`.
- [#67 Persist candidate consent and audit events atomically](https://github.com/recruitosapp-collab/RecruitOS/pull/67) — Draft; `codex/core-candidate-consent-ledger-atomic` → `codex/core-candidate-consent-evidence`; head `130a347be107e8a35ef460739bc3971ee4235845`; base `e7a0286f4d0ba9dfc34f412e13f5e97d16718470`.
- [#66 Add review-first DPDP privacy request workflow foundation](https://github.com/recruitosapp-collab/RecruitOS/pull/66) — Draft; `codex/dpdp-privacy-request-workflow` → `main`; head `fab59253fb90adef1bac5441a1a9fb32209d4a44`; base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- [#65 Add audited candidate consent capture and withdrawal lifecycle](https://github.com/recruitosapp-collab/RecruitOS/pull/65) — Draft; `codex/core-candidate-consent-evidence` → `codex/privacy-retention-date-validation`; head `e7a0286f4d0ba9dfc34f412e13f5e97d16718470`; base `19ea4380f1c334eb803680778ca213d4b3115242`.
- [#64 Persist CV retention reviews and audit events atomically](https://github.com/recruitosapp-collab/RecruitOS/pull/64) — Draft; `codex/atomic-cv-retention-audit` → `codex/privacy-retention-date-validation`; head `aa786fbf0d64a11d3292332f5766f97a976deaaf`; base `19ea4380f1c334eb803680778ca213d4b3115242`.
- [#62 Reject invalid candidate CV retention dates](https://github.com/recruitosapp-collab/RecruitOS/pull/62) — Draft; `codex/privacy-retention-date-validation` → `main`; head `19ea4380f1c334eb803680778ca213d4b3115242`; base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- [#61 Require candidate consent and prevent interview double-booking](https://github.com/recruitosapp-collab/RecruitOS/pull/61) — Draft; `codex/core-interview-consent-conflict-guards` → `codex/core-interview-scheduling-audit`; head `ffff3d6811cf79553517086edf09c14747df758e`; base `59d1d4e01892714b2a9b7e7b4ebeb9ce7458ef2a`.
- [#59 Enforce audited interview scheduling and outcome lifecycle](https://github.com/recruitosapp-collab/RecruitOS/pull/59) — Draft; `codex/core-interview-scheduling-audit` → `codex/core-offer-document-lifecycle`; head `59d1d4e01892714b2a9b7e7b4ebeb9ce7458ef2a`; base `90505007498e26181e83f77bea601bd5b638b127`.
- [#58 Enforce offer document completion across placement APIs](https://github.com/recruitosapp-collab/RecruitOS/pull/58) — Draft; `codex/core-offer-document-lifecycle` → `codex/core-candidate-cv-retention-api-guard`; head `667fd9d72c5c491211d62f2d3862685ba5eb6a0c`; base `e6931ccfeca90dab5c06ae8c33c47dc7292e908c`.
- [#57 Gate AI credit Worker routes on verified reservation schema](https://github.com/recruitosapp-collab/RecruitOS/pull/57) — Draft; `codex/ai-credit-schema-readiness-gate` → `codex/ai-credit-owner-approved-refunds`; head `f51304c4814b9dec98795bb79ffd28e301e7a65e`; base `0fe50a14b4719297ed52207523cb8b41a3da53f0`.
- [#56 Add owner-approved AI credit refund lifecycle](https://github.com/recruitosapp-collab/RecruitOS/pull/56) — Draft; `codex/ai-credit-owner-approved-refunds` → `codex/ai-credit-stale-hold-reconciliation`; head `f0bd8750e231c99d4f4e28ca1c1214d056af5c1e`; base `6205e99758883e2685dae9cbc16ae2d2ac2ac579`.
- [#55 Require ID-linked candidate CVs and audited retention reviews](https://github.com/recruitosapp-collab/RecruitOS/pull/55) — Draft; `codex/core-candidate-cv-retention-api-guard` → `codex/core-replacement-guarantee-lifecycle`; head `e6931ccfeca90dab5c06ae8c33c47dc7292e908c`; base `379756fa9ce69a78eaa95fa689fad90438ff3650`.
- [#54 Add owner-only AI credit stale-hold reconciliation](https://github.com/recruitosapp-collab/RecruitOS/pull/54) — Draft; `codex/ai-credit-stale-hold-reconciliation` → `codex/wire-ai-credit-reservation-worker-flow`; head `6205e99758883e2685dae9cbc16ae2d2ac2ac579`; base `e5c001cb417c5ca7e9f467a60037f7842e42fd31`.
- [#53 Enforce audited replacement guarantee case lifecycle](https://github.com/recruitosapp-collab/RecruitOS/pull/53) — Draft; `codex/core-replacement-guarantee-lifecycle` → `fix/demo-e2e-findings-2026-11-26`; head `379756fa9ce69a78eaa95fa689fad90438ff3650`; base `9e409b9856d3d90ff9e5bf2f1fe0cd07761bc0d1`.
- [#52 Fix RecruitOS demo E2E workflow findings](https://github.com/recruitosapp-collab/RecruitOS/pull/52) — Draft; `fix/demo-e2e-findings-2026-11-26` → `main`; head `ee6804301c3b1bebee873bce634025b19ab55a5f`; base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- [#51 Wire Worker AI generation to atomic credit reservations](https://github.com/recruitosapp-collab/RecruitOS/pull/51) — Draft; `codex/wire-ai-credit-reservation-worker-flow` → `codex/supabase-ai-credit-reservation-rpcs`; head `db9b0335e07a8b1b76ebba24cdb52467ac304ad7`; base `6bc062e9b01023c59759245d23af1ca4039607af`.
- [#50 Add audited bank statement import and reconciliation review](https://github.com/recruitosapp-collab/RecruitOS/pull/50) — Draft; `codex/core-bank-statement-reconciliation` → `codex/core-collection-followup-event-log`; head `7d5b828c23bc6a9c86f53abf1a08fb307be843a5`; base `a185fb524a269069722872a907101216ce3ae5b4`.
- [#49 Require valid, isolated Cloudflare Preview tenant configuration](https://github.com/recruitosapp-collab/RecruitOS/pull/49) — Draft; `codex/worker-preview-tenant-isolation-guard` → `codex/worker-no-fallback-rollback-contract`; head `d7c3988505baca0cbf94d5b04286e843958f154c`; base `5dcabb74e02172d309be22f8e2b25bd09f244002`.
- [#48 Add audited invoice collection follow-up log and next-action queue](https://github.com/recruitosapp-collab/RecruitOS/pull/48) — Draft; `codex/core-collection-followup-event-log` → `codex/core-split-payment-allocations`; head `a185fb524a269069722872a907101216ce3ae5b4`; base `2eaecbbae3f0fdc9544f06cb0532d983569bff92`.
- [#47 Clarify Worker fail-closed routing and rollback contract](https://github.com/recruitosapp-collab/RecruitOS/pull/47) — Draft; `codex/worker-no-fallback-rollback-contract` → `codex/worker-backup-restore`; head `47108205d351e7db3e96e983dad69bb452674bc7`; base `d5dc489c423470431946308530ed4d544936d5ab`.
- [#46 Add tenant-atomic Supabase AI credit reservation RPCs](https://github.com/recruitosapp-collab/RecruitOS/pull/46) — Draft; `codex/supabase-ai-credit-reservation-rpcs` → `codex/wire-ai-generation-reservation-ledger`; head `6bc062e9b01023c59759245d23af1ca4039607af`; base `38b20250cf543e00bb21eadd305eb2f58419eb5d`.
- [#45 Add audited partial vendor payout payment ledger](https://github.com/recruitosapp-collab/RecruitOS/pull/45) — Draft; `codex/core-vendor-payout-payment-ledger` → `codex/core-vendor-payout-tax-reconciliation`; head `c21d77f75d83cc49e9af78c1d74c854ba3977338`; base `7e7d4644e9b083fbb63daeee70180a2c01ee7c02`.
- [#44 Test Worker platform-admin cross-tenant authorization boundaries](https://github.com/recruitosapp-collab/RecruitOS/pull/44) — Draft; `codex/platform-admin-cross-tenant-route-denials` → `codex/worker-backup-restore`; head `389cb8f2a0f54aee00f73ac2d6830800b46f7fa2`; base `d5dc489c423470431946308530ed4d544936d5ab`.
- [#43 Wire local AI generation to durable credit reservations](https://github.com/recruitosapp-collab/RecruitOS/pull/43) — Draft; `codex/wire-ai-generation-reservation-ledger` → `codex/ai-credit-reservation-lifecycle`; head `38b20250cf543e00bb21eadd305eb2f58419eb5d`; base `d5fa8b1e2b63277374d4f3814a2b2dfb8dbd37b7`.
- [#42 Add audited vendor payout GST/TDS and invoice reconciliation](https://github.com/recruitosapp-collab/RecruitOS/pull/42) — Draft; `codex/core-vendor-payout-tax-reconciliation` → `codex/core-split-payment-allocations`; head `7e7d4644e9b083fbb63daeee70180a2c01ee7c02`; base `2eaecbbae3f0fdc9544f06cb0532d983569bff92`.
- [#41 Add concurrent cross-tenant storage and session isolation tests](https://github.com/recruitosapp-collab/RecruitOS/pull/41) — Draft; `codex/worker-cross-tenant-store-session-tests` → `codex/worker-backup-ledger-integrity`; head `a0cb39d8acfec97e4637ae330a55b01f8b69b4e8`; base `f5594cdf3ec62dde6e57ab2a02d925a1ed757282`.
- [#40 Harden local CV document extraction against unsafe DOCX archives](https://github.com/recruitosapp-collab/RecruitOS/pull/40) — Draft; `codex/harden-ai-cv-document-extraction` → `codex/fix-ai-assistant-jsx-build-blocker`; head `38a98bab9244147591435184b522c86335ec74cd`; base `f10d9f7d79fc43c5a4ad241de2181b27522fecfd`.
- [#39 Support audited split payment allocations across invoices](https://github.com/recruitosapp-collab/RecruitOS/pull/39) — Draft; `codex/core-split-payment-allocations` → `codex/core-collection-receipt-audit-lifecycle`; head `2eaecbbae3f0fdc9544f06cb0532d983569bff92`; base `c3c542f7acf62590fd0d40a2a3680f24db228d28`.
- [#38 Prevent partial or truncated Worker backup ledger transfers](https://github.com/recruitosapp-collab/RecruitOS/pull/38) — Draft; `codex/worker-backup-ledger-integrity` → `codex/worker-backup-restore`; head `f5594cdf3ec62dde6e57ab2a02d925a1ed757282`; base `d5dc489c423470431946308530ed4d544936d5ab`.
- [#37 Harden collection receipts with audited void and reconciliation lifecycle](https://github.com/recruitosapp-collab/RecruitOS/pull/37) — Draft; `codex/core-collection-receipt-audit-lifecycle` → `codex/core-offer-document-completion-guard`; head `c3c542f7acf62590fd0d40a2a3680f24db228d28`; base `c19af4edca0b2fcc9a9a0673b2d1f90321aa3a24`.
- [#36 Fix CV assistant JSX blocking Cloudflare preview builds](https://github.com/recruitosapp-collab/RecruitOS/pull/36) — Draft; `codex/fix-ai-assistant-jsx-build-blocker` → `codex/tenant-session-rpc-membership-guard`; head `f10d9f7d79fc43c5a4ad241de2181b27522fecfd`; base `f0e88a2b6b52712ecbe0f7aaa200d88695c971cb`.
- [#34 Require active tenant membership for durable session creation](https://github.com/recruitosapp-collab/RecruitOS/pull/34) — Draft; `codex/tenant-session-rpc-membership-guard` → `codex/tenant-isolation-foundation`; head `f1d5e766392f9d8785c7e2304a782214955cdd76`; base `669808e2373fc6a8729bff1a3ea7269cd6a061e9`.
- [#33 Add idempotent AI credit reservation and refund ledger helpers](https://github.com/recruitosapp-collab/RecruitOS/pull/33) — Draft; `codex/ai-credit-reservation-lifecycle` → `codex/fix-ai-credit-month-validation`; head `d5fa8b1e2b63277374d4f3814a2b2dfb8dbd37b7`; base `1d9f29e41086f20bd6af0aa74b6144b731a071b5`.
- [#32 Add agreement-backed retained and staffing invoice workflows](https://github.com/recruitosapp-collab/RecruitOS/pull/32) — Draft; `codex/core-agreement-invoice-billing-models` → `codex/core-interview-lifecycle-validation`; head `3ec99bd91c783273846799c08884148fd59186ff`; base `59324b0716ef40333b34385c1eaf8861f406cef6`.
- [#31 Add Worker-native owner AI credit ledger adjustments](https://github.com/recruitosapp-collab/RecruitOS/pull/31) — Draft; `codex/worker-ai-credit-ledger-adjustment` → `codex/worker-backup-restore`; head `185b35f2b67d61acefaa848b20fa5f6ba6d41454`; base `d5dc489c423470431946308530ed4d544936d5ab`.
- [#30 Validate interview scheduling, outcomes and consent lifecycle](https://github.com/recruitosapp-collab/RecruitOS/pull/30) — Draft; `codex/core-interview-lifecycle-validation` → `codex/core-candidate-consent-guard`; head `59324b0716ef40333b34385c1eaf8861f406cef6`; base `f800e837a9321fe61e296eb35b935c906c875f43`.
- [#29 Enforce candidate consent before recruitment submissions](https://github.com/recruitosapp-collab/RecruitOS/pull/29) — Draft; `codex/core-candidate-consent-guard` → `codex/core-placement-lifecycle-validation`; head `f800e837a9321fe61e296eb35b935c906c875f43`; base `9d7f010ad1388dfbf3d68affd31a563adefb47ca`.
- [#28 Fail closed when cloud persistence lacks tenant context](https://github.com/recruitosapp-collab/RecruitOS/pull/28) — Draft; `codex/fail-closed-cloud-store-context` → `codex/tenant-isolation-foundation`; head `9e2646a664dd9c54ca12254bd277eeee6e218606`; base `669808e2373fc6a8729bff1a3ea7269cd6a061e9`.
- [#27 Validate offer, placement and replacement guarantee lifecycle](https://github.com/recruitosapp-collab/RecruitOS/pull/27) — Draft; `codex/core-placement-lifecycle-validation` → `codex/core-recruiter-incentive-validation`; head `9d7f010ad1388dfbf3d68affd31a563adefb47ca`; base `61e8fee80cf0a13446fd4ddd922d73f6b4817b36`.
- [#26 Add read-only tenant registry migration preflight](https://github.com/recruitosapp-collab/RecruitOS/pull/26) — Draft; `codex/tenant-registry-preflight` → `codex/tenant-isolation-foundation`; head `e5fcb06a05d42ad53ef441448a98efabf04283ea`; base `669808e2373fc6a8729bff1a3ea7269cd6a061e9`.
- [#25 Harden AI credits and workspace plan entitlement limits](https://github.com/recruitosapp-collab/RecruitOS/pull/25) — Draft; `codex/fix-ai-credit-month-validation` → `codex/worker-backup-restore`; head `1d9f29e41086f20bd6af0aa74b6144b731a071b5`; base `d5dc489c423470431946308530ed4d544936d5ab`.
- [#24 Validate recruiter incentive lifecycle and payment records](https://github.com/recruitosapp-collab/RecruitOS/pull/24) — Draft; `codex/core-recruiter-incentive-validation` → `codex/tenant-isolation-foundation`; head `61e8fee80cf0a13446fd4ddd922d73f6b4817b36`; base `669808e2373fc6a8729bff1a3ea7269cd6a061e9`.
- [#23 Validate Cloudflare Preview runtime configuration](https://github.com/recruitosapp-collab/RecruitOS/pull/23) — Draft; `codex/worker-preview-config-validation` → `codex/agency-onboarding-invitations`; head `462036b9a2439ab28611a280bd43176c86b93365`; base `033c6aa6422ebf4ddfab1a76c170001c6bd461a2`.
- [#22 Add Cloudflare-native agency onboarding and team invitations](https://github.com/recruitosapp-collab/RecruitOS/pull/22) — Draft; `codex/agency-onboarding-invitations` → `codex/worker-backup-restore`; head `033c6aa6422ebf4ddfab1a76c170001c6bd461a2`; base `d5dc489c423470431946308530ed4d544936d5ab`.
- [#21 Add gated Worker-native workspace backup and restore](https://github.com/recruitosapp-collab/RecruitOS/pull/21) — Ready; `codex/worker-backup-restore` → `codex/worker-billing-read-api`; head `d5dc489c423470431946308530ed4d544936d5ab`; base `96f1d08044f210f9bf55a481ad6a415e558d1bf5`.
- [#20 Add gated Worker billing and subscription read APIs](https://github.com/recruitosapp-collab/RecruitOS/pull/20) — Ready; `codex/worker-billing-read-api` → `main`; head `96f1d08044f210f9bf55a481ad6a415e558d1bf5`; base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- [#5 Recover workspace startup from transient API rate limits](https://github.com/recruitosapp-collab/RecruitOS/pull/5) — Draft; `codex/api-rate-limit-recovery` → `main`; head `7259de3ecf9a1313948c981f7fc09dba52f88be3`; base `0cd97f2836372dc1ab495c0718feb73c46d7b749`.
- [#3 Tenant isolation foundation: async context and cloud store scoping](https://github.com/recruitosapp-collab/RecruitOS/pull/3) — Draft; `codex/tenant-isolation-foundation` → `main`; head `669808e2373fc6a8729bff1a3ea7269cd6a061e9`; base `0cd97f2836372dc1ab495c0718feb73c46d7b749`.

## Integration comparison and merge policy

- `main...codex/recruitos-clean-consolidation-20261129`: diverged, 242 ahead / 1 behind; main HEAD `c2c47cbd062e3427bb21c05bebce2554c35290d6`; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- `development...codex/recruitos-clean-consolidation-20261129`: diverged, 242 ahead / 48 behind; development HEAD `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; same merge base.
- Do not reset, force-push, or wholesale-merge the integration branch into main/development. It contains application/API, migration, billing, security, CI/deployment and documentation changes.

## Dependency and cleanup decisions

- Cashfree refund work is stacked: #299 → #300 → #301 → #302 → #303 → #304 → #305 → #306; #307 is based on #305; #309 and #312 are based on #306. #296 and #295/#294/#293/#292/#291/#290/#289/#287/#286 form the upstream AI-credit/billing registry chain; see each PR's exact base/head above.
- #308 is main-based and independent in ancestry, but its disposable PostgreSQL workflow evidence is still required before calling it merge-ready.
- #313 is merged; #314 is closed unmerged. #115 is open and main-based, a separate consolidation candidate; do not confuse it with the 2026-11-29 integration branch.
- Confirmed duplicate branches: only the five identical-tip groups above. Other similarly named AI-credit, billing, Cashfree, data-migration and Worker branches are candidates only unless identical SHA or patch equivalence is established.
- Safe-to-delete branches: **none certified**. Exact HEAD SHAs now exist, but deletion still requires checking PR references, unique commits/patches, protection, and rollback retention. Preserve main, development, the integration branch, and demo backup.

## CI and migration ownership

- This inventory workstream did not change migration SQL/tests or run CI. The separate CI-validation workstream owns exact-source migration-order inspection, any verified duplicate-prefix fix, billing entitlement test repair, and exact-head CI validation.
- Historical #311 failure notes are not proof of current integration-head failure. The current branch compare shows migration uniqueness tests and collision-marker/renumbered migrations; current-head CI must decide status.

## Actions deliberately not taken

No PR merge/retarget/close, branch deletion, CI rerun, production migration/write, live payment/refund, or deployment was performed.
