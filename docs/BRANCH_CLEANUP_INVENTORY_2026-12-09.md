# RecruitOS Branch Cleanup Inventory

Audit date: 2026-12-09 (GitHub API snapshot)
Repository: `recruitosapp-collab/RecruitOS`

## Safety policy

- `main` is the production baseline and must remain untouched during consolidation.
- `development` is the single fresh integration branch, initially created from the same commit as `main`.
- No additional branches or PR branches may be created.
- Do not delete a branch until every unique commit/file change is either integrated and verified on `development` or explicitly archived.
- A branch with no matching PR is NOT automatically redundant.
- PR mergeability alone does not establish test, security, migration, or release readiness.

## Snapshot totals

- Branches: **341**
- Pull requests returned by API snapshot: **300** (281 open, 10 merged, 9 closed without merge).
- Open Draft PRs: **279**
- Open non-Draft PRs: **2**
- Branches with at least one open PR head: **281**
- Branches with no matching PR head in returned PR pages: **41** (review individually; not safe to auto-delete).

## Branch-by-branch evidence

| Branch | Head SHA | PR(s) / state |
|---|---|---|
| `codex/admin-integrations-ui-20261128` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | #189 open (Draft) → `codex/integrations-role-catalog-worker-20261128` |
| `codex/agency-onboarding-invitations` | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` | #22 open (Draft) → `codex/worker-backup-restore` |
| `codex/agreement-registry-worker-read-api-20261128` | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` | #165 open (Draft) → `codex/finance-register-ui-server-pagination-20261128` |
| `codex/agreement-ui-export-worker-20261128` | `305bcf1b879ec9119c9bd766458d62f6afcdc718` | #168 open (Draft) → `codex/agreement-registry-worker-read-api-20261128` |
| `codex/ai-billing-current-worker-integration-20261129-r1` | `3362f3519ca22391e8756e45183de40f0e8210f8` | No matching PR head found |
| `codex/ai-billing-owner-role-lock-20261129-r1` | `3d9adf876a0e938cb9caf6564570cf7d5b3e958d` | #252 open (Draft) → `codex/ai-entitlements-and-fifo-credit-migrations-20261129-r1` |
| `codex/ai-consent-ui-idempotency-20261128-r1` | `e48a342ccee5c31dfabe1921f93a0799569ae955` | #209 open (Draft) → `codex/worker-ai-consent-grant-withdraw-20261128-r1` |
| `codex/ai-credit-adjustment-ui-contract-20261128-r1` | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` | #180 open (Draft) → `codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11` |
| `codex/ai-credit-backup-export-completeness` | `66fcdfaddb07e4e03b657e6ea54ca29ebd90d225` | #83 open (Draft) → `codex/atomic-backup-ai-ledger-import` |
| `codex/ai-credit-backup-payload-preflight-20261127` | `3c6de1a4637c688ff3c07190fd377469ead20ef7` | #129 open (Draft) → `codex/ai-credit-reservation-refresh-20261127` |
| `codex/ai-credit-backup-snapshot-export` | `bd8636fabda7d9ff434cd9bc36870f459f06f9a4` | #84 open (Draft) → `codex/ai-credit-backup-export-completeness` |
| `codex/ai-credit-db-reservations-2026-11-27` | `c814b0c6673f9ece21f877904a0b2195f27ec58a` | #117 closed (Draft) → `codex/recruitos-consolidation-2026-11-27` |
| `codex/ai-credit-db-reservations-2026-11-27-v2` | `287aa11a8a2cad4ddec42b28227002960f1b739c` | No matching PR head found |
| `codex/ai-credit-db-reservations-2026-11-27-v3` | `68497f9aad815041cec7ee3058a88313380be78d` | #118 open (Draft) → `codex/recruitos-consolidation-2026-11-27` |
| `codex/ai-credit-fifo-admin-adjustments-20261128-r1` | `67b7cd137a21cc68c8887a5def9cf3a862c89392` | #169 open (Draft) → `codex/cashfree-contract-fix-on-worker-route-chain-20261128` |
| `codex/ai-credit-ledger-fail-closed-20261127` | `4dab20f1e48ce8e783a76246e1bb6eae2e7665f3` | #132 open (Draft) → `codex/ai-credit-backup-payload-preflight-20261127` |
| `codex/ai-credit-ledger-month-validation-20261129-r1` | `c31d748308f5a1089f24766510af8ad65eb2881a` | #226 open (Draft) → `codex/ai-credit-fifo-admin-adjustments-20261128-r1` |
| `codex/ai-credit-owner-approved-refunds` | `f0bd8750e231c99d4f4e28ca1c1214d056af5c1e` | #56 open (Draft) → `codex/ai-credit-stale-hold-reconciliation` |
| `codex/ai-credit-purchased-admin-spend-order` | `d0035d98b7a3950f4dd4c35c9c73f7699e847932` | No matching PR head found |
| `codex/ai-credit-reservation-backup-quiescence` | `593f28929037d7413292304a59adb46a49379031` | #120 open (Draft) → `codex/ai-credit-db-reservations-2026-11-27-v3` |
| `codex/ai-credit-reservation-lifecycle` | `d5fa8b1e2b63277374d4f3814a2b2dfb8dbd37b7` | #33 open (Draft) → `codex/fix-ai-credit-month-validation` |
| `codex/ai-credit-reservation-refresh-20261127` | `e04498a8ded6d5f06e7b89630ba50ac4b6bf43ca` | #126 open (Draft) → `codex/restore-private-file-key-validation-20261127` |
| `codex/ai-credit-schema-readiness-gate` | `f51304c4814b9dec98795bb79ffd28e301e7a65e` | #57 open (Draft) → `codex/ai-credit-owner-approved-refunds` |
| `codex/ai-credit-settlement-invariants-20261127` | `6a7c1c32b82ca6b88ae983830857f675665f96a9` | #123 open (Draft) → `codex/ai-credit-reservation-backup-quiescence` |
| `codex/ai-credit-snapshot-lock-contract-postflight` | `3cd2b8c9f8b8995519559faeb6c361ec9be3232f` | #86 open (Draft) → `codex/ai-credit-backup-snapshot-export` |
| `codex/ai-credit-stale-hold-reconciliation` | `6205e99758883e2685dae9cbc16ae2d2ac2ac579` | #54 open (Draft) → `codex/wire-ai-credit-reservation-worker-flow` |
| `codex/ai-entitlements-and-fifo-credit-migrations-20261129-r1` | `25725d1761ca10d49880e2785ebd85dd5a7cd933` | #250 open (Draft) → `codex/node-ai-credit-reservations-current-migration-stack-20261129-r1` |
| `codex/ai-interview-evidence-summaries` | `8be45dc9cadcb9b9cb24f95455e6afb8467b6a9f` | #101 open (Draft) → `codex/core-candidate-profile-relational-ledger` |
| `codex/ai-resume-candidate-import-review` | `052ba74ec622eeb227ff331584c656e72f18c1d3` | #99 open (Draft) → `codex/ai-resume-profile-evidence-validation` |
| `codex/ai-resume-pdf-docx-extraction` | `d6de7c427c2b42693539fcd6b8499c70178265d1` | #93 open (Draft) → `main` |
| `codex/ai-resume-profile-evidence-validation` | `6b3bb1cf3035ced5d4e0b3c6e9f8f3607d8d3974` | #95 open (Draft) → `codex/ai-resume-pdf-docx-extraction` |
| `codex/ai-worker-legacy-fallback-guard-20261127` | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` | #156 open (Draft) → `codex/worker-ai-billing-native-integration-20261127` |
| `codex/api-rate-limit-recovery` | `7259de3ecf9a1313948c981f7fc09dba52f88be3` | No matching PR head found |
| `codex/atomic-backup-ai-ledger-import` | `ecb4fc65fbc85d13cf2fdd72f94329b0dfbebad0` | #81 open (Draft) → `codex/tenant-bound-signed-backups` |
| `codex/atomic-cv-retention-audit` | `aa786fbf0d64a11d3292332f5766f97a976deaaf` | #64 open (Draft) → `codex/privacy-retention-date-validation` |
| `codex/atomic-settings-store-audit-20261128-r11` | `73fe1351c1369ed3dae72b974d8ceb4770aea44c` | #183 open (Draft) → `codex/team-api-strict-boolean-validation-20261128-r11` |
| `codex/atomic-team-store-audit-20261128-r11` | `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730` | #177 open (Draft) → `codex/worker-streaming-json-body-limits-20261128-r11` |
| `codex/atomic-vendor-partner-session-revocation-20261127` | `70078f63de95578befe9d75fa7e154d094ee4b14` | #114 open (Draft) → `codex/membership-disable-durable-session-revocation-20261127` |
| `codex/atomic-workspace-store-audit-20261128-r11` | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` | #186 open (Draft) → `codex/atomic-settings-store-audit-20261128-r11` |
| `codex/backup-export-quiescence-budget-20261127` | `d8c346a355b05d973fae812e50d3456a72837292` | #149 open (Draft) → `codex/encrypted-tenant-backup-export-20261127-v2` |
| `codex/backup-restore-compensation-completeness-20261127` | `79816b1abd22c82d76a72354b524860cade9c7ad` | #121 open (Draft) → `codex/backup-route-fail-closed-no-legacy-fallback-20261127` |
| `codex/backup-route-fail-closed-no-legacy-fallback-20261127` | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` | #119 open (Draft) → `codex/recruitos-consolidation-2026-11-27` |
| `codex/billing-durable-read-plan-catalogue-current-data-migration-20261201-r1` | `428c88b400226259b1410441e3fd55788a85eb18` | #292 open (Draft) → `codex/billing-invoice-refund-registry-current-data-migration-20261201-r1` |
| `codex/billing-durable-read-projection-20261130-r1` | `554556629f55b4f55adecafa54292c131767a6c0` | #287 open (Draft) → `codex/billing-owner-read-draft-catalogue-guard-20261130` |
| `codex/billing-entitlement-fail-closed-guards` | `83a3b33bbcf5d9951e31ad542a194b6a85378a65` | #76 open (Draft) → `main` |
| `codex/billing-invoice-payment-source-registry` | `8f1bb911b5576203105a720469352e608c477ce0` | #113 open (Draft) → `codex/billing-refund-postgres-ledger` |
| `codex/billing-invoice-refund-registry-current-data-migration-20261201-r1` | `b37bdc01140b44876ad6fb7f690e7ad535f2d995` | #291 open (Draft) → `codex/cashfree-webhook-hardening-current-data-migration-20261129-r1` |
| `codex/billing-invoice-refund-registry-worker-20261201-r1` | `57b9f207644bc253b61f8476c425f3b309a53402` | #290 open (Draft) → `codex/platform-admin-plan-catalogue-20261201-r1` |
| `codex/billing-invoice-registry-read-ui-current-data-migration-20261201-r1` | `6ec1a1e69db53757f7242618708b67b0683ad213` | #294 open (Draft) → `codex/platform-admin-plan-catalogue-current-data-migration-20261201-r2` |
| `codex/billing-owner-read-draft-catalogue-guard-20261130` | `6501d7006e942b753e978912dbb8a17d08dab5eb` | #286 open (Draft) → `codex/billing-preview-draft-catalogue-clean-20261130` |
| `codex/billing-postgres-verification-bootstrap-20261202-r1` | `c18cbf3e16a6cc2264f60f89c87aeb458ead3b5d` | #308 open (Draft) → `main` |
| `codex/billing-preview-draft-catalogue-20261130` | `ff668207f2b3f1bc2f2bc13b84136f36c3a02603` | #283 closed (Draft) → `codex/candidate-intake-cv-bulk-281` |
| `codex/billing-preview-draft-catalogue-clean-20261130` | `b5c3b05480b4a59d97b95ea6f80fad86530f4557` | #284 open (Draft) → `codex/recruitos-clean-consolidation-20261129` |
| `codex/billing-refund-postgres-ledger` | `32d1386e2c2151c2febed75108df875d682e8ebf` | #110 open (Draft) → `codex/cashfree-refund-reconciliation-ledger` |
| `codex/billing-refund-tax-review-ui-20261201-r1` | `75147116fc09666816ea5d93f2081bce2a5488ff` | #307 open (Draft) → `codex/cashfree-refund-billing-ui-20261201-r1` |
| `codex/candidate-consent-ledger-worker-parity-20261128` | `32f6780e167ee386847d51d5690650892241bf77` | No matching PR head found |
| `codex/candidate-consent-relational-ledger-20261128` | `3f5a3028c07664dd2d71596b00f1c2b5f81a4c8c` | No matching PR head found |
| `codex/candidate-duplicate-phone-review-20261128` | `149b6a8f3da2642a5df5cfda58a03fabb9b6a210` | #178 open (Draft) → `codex/submission-pipeline-ui-worker-pagination-20261128` |
| `codex/candidate-intake-cv-bulk-281` | `92e718340e5b4075ac7ce3d55d554f689cd0189c` | #282 open (Draft) → `codex/recruitos-clean-consolidation-20261129` |
| `codex/candidate-registry-ats-reconciliation-20261127` | `16c69e8c676b9e328c776aa005f489b1272d97c4` | No matching PR head found |
| `codex/candidate-registry-integration-20261127` | `06dc8f7271bda4058c6ca835664d87ad27bee763` | No matching PR head found |
| `codex/candidate-registry-pipeline-integration-20261127` | `9b3f1bab40f49aad3b8e604f5f44f0a6c8a0b899` | #131 open (Draft) → `codex/requirements-registry-read-api-20261127` |
| `codex/candidate-registry-pipeline-reconciliation-20261127` | `5dab7f4edfc8ab76df3a2ab700d57aa4e854673c` | #138 open (Draft) → `codex/requirements-registry-read-api-20261127` |
| `codex/cashfree-ai-credit-topups-20261128-r1` | `071df2982f3b40f46e9f274050fc9e8ff7a38ad5` | #172 open (Draft) → `codex/ai-credit-fifo-admin-adjustments-20261128-r1` |
| `codex/cashfree-contract-fix-on-worker-route-chain-20261128` | `a32d3836b08bbe576f63ed01304f33ed7e85799c` | #167 open (Draft) → `codex/worker-billing-route-registration-20261128-r1` |
| `codex/cashfree-node-sandbox-only-20261129-r1` | `86ffe6d843a3d0bc2727bdb38e0ef5bc72dc1e5c` | #231 open (Draft) → `main` |
| `codex/cashfree-payment-evidence-read-20261201-r1` | `213ef50a501b296c0d5862cfa64f4d71e3047491` | #302 open (Draft) → `codex/cashfree-subscription-tax-snapshot-20261201-r1` |
| `codex/cashfree-payment-verification-fail-closed` | `50ba8cbe80e245af53872e1cc303a62959d08c86` | #104 open (Draft) → `main` |
| `codex/cashfree-refund-billing-ui-20261201-r1` | `9568ec6fe90c2487f48415f901c6009f7d85a81f` | #305 open (Draft) → `codex/cashfree-refund-initiation-20261201-r1` |
| `codex/cashfree-refund-dual-control-20261201-r1` | `739577a4f62441b26a4b53a86f0efc85770f85c1` | #303 open (Draft) → `codex/cashfree-payment-evidence-read-20261201-r1` |
| `codex/cashfree-refund-evidence-read-20261201-r1` | `e26f497050a015421253caf7fe148d9a66b2b738` | #300 open (Draft) → `codex/cashfree-refund-webhook-reconciliation-current-billing-20261201-r1` |
| `codex/cashfree-refund-evidence-read-projection-20261201-r1` | `39f4208257e9bcc034f91fc8c2dabbd4bb4e9463` | No matching PR head found |
| `codex/cashfree-refund-initiation-20261201-r1` | `674df50a92e6a34de60c21955b77fdeda0f20cd7` | #304 open (Draft) → `codex/cashfree-refund-dual-control-20261201-r1` |
| `codex/cashfree-refund-raw-body-signature-tests-20261202-r1` | `2dc0cdfad2740321e60e5c30e3bfa94c288ec945` | #312 open (Draft) → `codex/cashfree-refund-terminal-source-guard-20261201-r1` |
| `codex/cashfree-refund-reconciliation-ledger` | `9034e352dfdec65505d6edc34c52c4103181d233` | #107 open (Draft) → `codex/cashfree-payment-verification-fail-closed` |
| `codex/cashfree-refund-terminal-source-guard-20261201-r1` | `b9bbe0d5aca93e196c193b6b35823f09a056fa2c` | #306 open (Draft) → `codex/cashfree-refund-billing-ui-20261201-r1` |
| `codex/cashfree-refund-webhook-reconciliation-current-billing-20261201-r1` | `bbd686f57414677e79224112578f47ac83ba113e` | #299 open (Draft) → `codex/local-ai-candidate-consent-matching-20261201-r1` |
| `codex/cashfree-sandbox-guard-current-worker-20261129-r1` | `68c66497f91074dae636a969c8917f295eb88571` | #244 open (Draft) → `codex/worker-cutover-integration-main-20261128-r11` |
| `codex/cashfree-subscription-tax-snapshot-20261201-r1` | `eb296ab1ec1605b6a2388ee08f07267d657c3067` | #301 open (Draft) → `codex/cashfree-refund-evidence-read-20261201-r1` |
| `codex/cashfree-webhook-contract-fix-20261128` | `e409f576d207fa3fe0871bd7ed972d318be6275b` | #166 open (Draft) → `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` |
| `codex/cashfree-webhook-event-status-consistency-20261129-r1` | `c130d8a711b1e1eb04cdbdfc012d86b8f005871f` | #272 open (Draft) → `codex/worker-ai-billing-current-data-migration-20261129-r2` |
| `codex/cashfree-webhook-hardening-current-data-migration-20261129-r1` | `e24519feb682ae2a7b6dae826df0daf5609c55de` | #279 open (Draft) → `codex/worker-ai-billing-current-data-migration-main-20261129-r1` |
| `codex/cashfree-webhook-raw-byte-verification-20261128` | `67f0ae6cba3b6a40d1d19c3a8ddc15a36e1ba585` | #176 open (Draft) → `codex/cashfree-ai-credit-topups-20261128-r1` |
| `codex/client-inactive-status-edit-20261202` | `4633308cce36c3779c2094a149ebe9de3cdb34c2` | #310 open (Draft) → `codex/recruitos-clean-consolidation-20261129` |
| `codex/cloudflare-api-health-endpoint-20261127` | `984b516f1e0fef8dc13ca75ec1147c6dccb1b2fa` | #137 open (Draft) → `main` |
| `codex/cloudflare-edge-health-route` | `f344fa11e22c4f3549b0ea1cd46757b7cf6cc67b` | No matching PR head found |
| `codex/cloudflare-only-backend-migration-20261127` | `b51e9dfc2ac22ba6213b75dd57b1a65025566a26` | #135 open (Draft) → `main` |
| `codex/cloudflare-route-parity-data-inventory-20261127` | `96ae3925b655a86c0202a6b16492080f35c10c74` | #140 open (Draft) → `codex/recruitos-consolidation-2026-11-27` |
| `codex/collections-issued-invoice-guard-20261201` | `a2dc0b3f8e7f025bd8642300a0160959272a790b` | #297 open (Draft) → `codex/recruitos-clean-consolidation-20261129` |
| `codex/concurrent-tenant-store-session-isolation-v2` | `5c68e5d2648691f6b48a042a047e1d37b40bb943` | No matching PR head found |
| `codex/core-agreement-invoice-billing-models` | `3ec99bd91c783273846799c08884148fd59186ff` | #32 open (Draft) → `codex/core-interview-lifecycle-validation` |
| `codex/core-agreement-relational-ledger` | `8bb326b83602f5dd1917296bf4e9c519431b3fb6` | #96 open (Draft) → `codex/core-client-crm-relational-ledger` |
| `codex/core-ats-crm-consolidation-20261127` | `d7687588f18ab2d76f432d5416b36bfedc9ed744` | #125 open (Draft) → `codex/recruitos-consolidation-2026-11-27` |
| `codex/core-ats-crm-on-worker-platform-20261127` | `60505cc12a3e647306fbd5129b43eb8c7937924c` | #143 open (Draft) → `codex/fix-worker-route-parity-test-20261127` |
| `codex/core-bank-statement-atomic-ledger` | `9ebb2a799487d8cd398753ddbb8e5c9d6d8cfad9` | #82 open (Draft) → `codex/core-bank-statement-reconciliation` |
| `codex/core-bank-statement-reconciliation` | `7d5b828c23bc6a9c86f53abf1a08fb307be843a5` | #50 open (Draft) → `codex/core-collection-followup-event-log` |
| `codex/core-candidate-consent-evidence` | `e7a0286f4d0ba9dfc34f412e13f5e97d16718470` | #65 open (Draft) → `codex/privacy-retention-date-validation` |
| `codex/core-candidate-consent-guard` | `f800e837a9321fe61e296eb35b935c906c875f43` | #29 open (Draft) → `codex/core-placement-lifecycle-validation` |
| `codex/core-candidate-consent-ledger-atomic` | `130a347be107e8a35ef460739bc3971ee4235845` | #67 open (Draft) → `codex/core-candidate-consent-evidence` |
| `codex/core-candidate-cv-retention-api-guard` | `e6931ccfeca90dab5c06ae8c33c47dc7292e908c` | #55 open (Draft) → `codex/core-replacement-guarantee-lifecycle` |
| `codex/core-candidate-document-ledger` | `de5a8d4b8540f69505f28f0565308cbef4a0debc` | No matching PR head found |
| `codex/core-candidate-profile-relational-ledger` | `d0c92f0f272b9d97fdf8483d4a2c2bdb6f38d5a1` | #100 open (Draft) → `codex/core-candidate-submission-pipeline-atomic` |
| `codex/core-candidate-registry-owner-filters-20261127` | `35e2b7682997dd7c4551be44dc1a0b92fdffa401` | #106 open (Draft) → `codex/core-candidate-profile-relational-ledger` |
| `codex/core-candidate-registry-paginated-read` | `7a2a148a2eae2e1a1d82cdecb86bb2ba776be1e4` | No matching PR head found |
| `codex/core-candidate-registry-relational` | `0ec20d37cfc06575a804b9f239645cf01aed187e` | No matching PR head found |
| `codex/core-candidate-retention-owner-guard-20261127` | `fcbe44ab0f534cfbf9817248e7fbc14514533733` | #103 open (Draft) → `codex/core-candidate-profile-relational-ledger` |
| `codex/core-candidate-submission-pipeline-atomic` | `d9790a4498eb432fe2d5ee9afe79087b951c9a74` | #70 open (Draft) → `codex/core-interview-consent-conflict-guards` |
| `codex/core-client-crm-relational-ledger` | `892cf6071e4c0838011989a331ab89ef4440db09` | #92 open (Draft) → `codex/invoice-registry-preflight` |
| `codex/core-collection-followup-event-log` | `a185fb524a269069722872a907101216ce3ae5b4` | #48 open (Draft) → `codex/core-split-payment-allocations` |
| `codex/core-collection-receipt-audit-lifecycle` | `c3c542f7acf62590fd0d40a2a3680f24db228d28` | #37 open (Draft) → `codex/core-offer-document-completion-guard` |
| `codex/core-interview-consent-conflict-guards` | `ffff3d6811cf79553517086edf09c14747df758e` | #61 open (Draft) → `codex/core-interview-scheduling-audit` |
| `codex/core-interview-lifecycle-validation` | `59324b0716ef40333b34385c1eaf8861f406cef6` | #30 open (Draft) → `codex/core-candidate-consent-guard` |
| `codex/core-interview-relational-atomic` | `6a97a5cf30f2686e234b281a6b03db2addbac88c` | #73 open (Draft) → `codex/core-candidate-submission-pipeline-atomic` |
| `codex/core-interview-scheduling-audit` | `59d1d4e01892714b2a9b7e7b4ebeb9ce7458ef2a` | #59 open (Draft) → `codex/core-offer-document-lifecycle` |
| `codex/core-issued-invoice-integrity-guard` | `e6276a466011d637370f46cd973d44937ea640a8` | #87 open (Draft) → `codex/core-payment-allocation-atomic-ledger` |
| `codex/core-offer-document-completion-guard` | `c19af4edca0b2fcc9a9a0673b2d1f90321aa3a24` | #35 closed (Draft) → `codex/core-agreement-invoice-billing-models` |
| `codex/core-offer-document-lifecycle` | `667fd9d72c5c491211d62f2d3862685ba5eb6a0c` | #58 open (Draft) → `codex/core-candidate-cv-retention-api-guard` |
| `codex/core-payment-allocation-atomic-ledger` | `bbdd8a738443a8062cf8bb8ae7fc05e990e825a1` | #85 open (Draft) → `codex/core-bank-statement-atomic-ledger` |
| `codex/core-placement-guarantee-relational-atomic` | `c601e5bc330ff8ed05cb86233612d2f6a9b7e86c` | #75 open (Draft) → `codex/core-interview-relational-atomic` |
| `codex/core-placement-lifecycle-validation` | `9d7f010ad1388dfbf3d68affd31a563adefb47ca` | #27 open (Draft) → `codex/core-recruiter-incentive-validation` |
| `codex/core-recruiter-incentive-ledger-atomic` | `bb99eb74cd98d7533777ea78c7c53823a7aadda6` | #77 open (Draft) → `codex/core-placement-guarantee-relational-atomic` |
| `codex/core-recruiter-incentive-validation` | `61e8fee80cf0a13446fd4ddd922d73f6b4817b36` | #24 open (Draft) → `codex/tenant-isolation-foundation` |
| `codex/core-registry-search-path-hardening-20261127` | `0c35df0760774eaa05cdb0670a77c39dcd9c3f2b` | #122 open (Draft) → `codex/fix-requirement-registry-sql-delimiters-20261127` |
| `codex/core-replacement-guarantee-lifecycle` | `379756fa9ce69a78eaa95fa689fad90438ff3650` | #53 open (Draft) → `fix/demo-e2e-findings-2026-11-26` |
| `codex/core-reporting-regressions-20261130` | `0fdf388c4d8d4df3338d6efab6749ccf801cc48b` | #285 open (Draft) → `codex/recruitos-clean-consolidation-20261129` |
| `codex/core-requirement-registry-relational-ledger` | `de32f109f9c4a42cf15f16023516fea3cd414b24` | #98 open (Draft) → `codex/core-agreement-relational-ledger` |
| `codex/core-split-payment-allocations` | `2eaecbbae3f0fdc9544f06cb0532d983569bff92` | #39 open (Draft) → `codex/core-collection-receipt-audit-lifecycle` |
| `codex/core-vendor-invoice-document-lock` | `fd3ff7bff488fa1b042235c4ae3db9d521efb26f` | #80 open (Draft) → `codex/core-vendor-payout-atomic-ledger` |
| `codex/core-vendor-payout-atomic-ledger` | `48dd35b5bad1c1662e1812b89ec2195ec77d71c0` | #79 open (Draft) → `codex/core-recruiter-incentive-ledger-atomic` |
| `codex/core-vendor-payout-ledger-reconciliation` | `685e32441cc609c267450e8f35038c37517bf0bf` | No matching PR head found |
| `codex/core-vendor-payout-payment-ledger` | `c21d77f75d83cc49e9af78c1d74c854ba3977338` | #45 open (Draft) → `codex/core-vendor-payout-tax-reconciliation` |
| `codex/core-vendor-payout-tax-reconciliation` | `7e7d4644e9b083fbb63daeee70180a2c01ee7c02` | #42 open (Draft) → `codex/core-split-payment-allocations` |
| `codex/credit-note-net-gross-tax-reconciliation` | `4807ea352b4b7018756528ba9abea6c12b012607` | #88 open (Draft) → `codex/core-issued-invoice-integrity-guard` |
| `codex/data-migration-active-owner-membership-guard-20261129-r1` | `f16b97ef00e7bf86a439a9fe250135f53283a107` | #251 open (Draft) → `codex/data-migration-public-api-integration-20261129-r1` |
| `codex/data-migration-ambiguous-commit-recovery-20261128-r2` | `8f54d40522c63dd8499e62f79c35c4a73b502363` | #204 open (Draft) → `codex/data-migration-attachment-preview-authorization-20261128-r1` |
| `codex/data-migration-atomic-attachments-current-api-20261129-r1` | `9a806dec566eb693dff11d428727f3ac73b4fa10` | #262 open (Draft) → `codex/data-migration-active-owner-membership-guard-20261129-r1` |
| `codex/data-migration-atomic-owner-rpc-guard-20261129-r1` | `8b37c5ff499786c5163936ee9c3fdce3932bf0d1` | #256 open (Draft) → `codex/worker-cutover-integration-main-20261128-r11` |
| `codex/data-migration-attachment-preview-authorization-20261128-r1` | `01e0ff23a8eb95096f45226b77617c51673c1eca` | #199 open (Draft) → `codex/data-migration-chunk-context-aad-20261128-r1` |
| `codex/data-migration-chunk-context-aad-20261128-r1` | `52bf41d5c210fd0e38527561c38e278786300f9f` | #198 open (Draft) → `codex/data-migration-xlsx-bounded-decompression-20261128-r1` |
| `codex/data-migration-client-owner-mapping-20261129-r13` | `6a137a3eeefcbd89bd9baf8f3b58aa9ad68e9502` | #233 open (Draft) → `codex/worker-main-data-migration-integration-20261129-r2` |
| `codex/data-migration-csv-parser-strict-20261128-r6` | `2e50a0204a5e59de0a00422e812716fb8a20d674` | #214 open (Draft) → `codex/data-migration-database-manifest-guard-20261128-r5` |
| `codex/data-migration-csv-spreadsheet-formula-guard-20261129-r1` | `b8bd60c2acd51865cbaf779cdb98e488699e9a2e` | #274 open (Draft) → `codex/data-migration-export-snapshot-consistency-20261129-r1` |
| `codex/data-migration-current-platform-owner-attachments-20261129-r3` | `d015deffddb960c8d817edfedb0b1a87216d95ed` | #263 open (Draft) → `codex/worker-cutover-integration-main-20261128-r11` |
| `codex/data-migration-database-manifest-guard-20261128-r5` | `e4e2062d2ab8c2d5c6d4596bf99d7cb11caadfad` | #211 open (Draft) → `codex/data-migration-source-manifest-idempotency-20261128-r4` |
| `codex/data-migration-durable-attachment-resume-20261129-r1` | `d5030ad4ff7ee905cee79887c44c2384611f73be` | #259 open (Draft) → `codex/data-migration-atomic-owner-rpc-guard-20261129-r1` |
| `codex/data-migration-export-integrity-20261129-r12` | `cc2b8b6f833ca0a400d8f28cf129a6edb8208bf8` | #239 open (Draft) → `codex/data-migration-preview-tenant-e2e-20261129-r1` |
| `codex/data-migration-export-snapshot-consistency-20261129-r1` | `366beaaec78b8647adcd24c3f2ad73763801bc12` | #273 open (Draft) → `codex/worker-ai-billing-current-data-migration-20261129-r2` |
| `codex/data-migration-export-snapshot-current-main-20261129-r1` | `edb6796542f1946de9f6b7dab1846fbda1bcfb25` | #277 open (Draft) → `codex/data-migration-owner-attachments-current-main-20261129-r1` |
| `codex/data-migration-import-submission-conflicts-20261129-r1` | `09f710ad5cc12f2b0c528ed950506f06d9961b08` | #247 open (Draft) → `codex/data-migration-public-api-integration-20261129-r1` |
| `codex/data-migration-jobs-foundation-20261128-r1` | `7fb45b6e2774b0514aec9da2c792dcb94b12a0ec` | #190 open (Draft) → `codex/worker-ai-resume-text-extraction-20261128-r1` |
| `codex/data-migration-owner-attachments-current-main-20261129-r1` | `e7860e7c0cf003c77e2796d16264bdbbbd6919eb` | #276 open (Draft) → `codex/worker-cutover-integration-main-20261128-r11` |
| `codex/data-migration-owner-attachments-main-r1-20261129` | `0094bb907267c2cee92581fab922dfeff2b967de` | #269 open (Draft) → `codex/worker-cutover-integration-main-20261128-r11` |
| `codex/data-migration-preserve-business-owner-links-20261129-r12` | `37115e3db9246a3cbdbd93d1bdc7e772e31d96d7` | #225 open (Draft) → `codex/data-migration-source-row-errors-20261129-r11` |
| `codex/data-migration-preview-tenant-e2e-20261129-r1` | `af1e947bb6ef4eb0be33833b43a71d7935c5d02e` | #237 open (Draft) → `codex/data-migration-root-attachment-authorization-20261129-r14` |
| `codex/data-migration-public-api-integration-20261129-r1` | `3d6c2f5fe509802ebc93841fb249d7e0ba339d19` | #246 open (Draft) → `codex/public-api-current-worker-integration-20261129-r1` |
| `codex/data-migration-reconcile-current-worker-20261129-r1` | `f7d7c5c4f5aab787c038c773d022bc47822ff8a4` | #243 open (Draft) → `codex/worker-cutover-integration-main-20261128-r11` |
| `codex/data-migration-root-attachment-authorization-20261129-r14` | `5ffe5547c49b5a0a6fc532219d62fad0df9fd2e3` | #235 open (Draft) → `codex/data-migration-client-owner-mapping-20261129-r13` |
| `codex/data-migration-same-environment-archive-guard-20261129-r1` | `4e7e5d4752b55af26c299f2f1e151f8f3ee3b065` | #254 closed (Draft) (merged) → `codex/worker-cutover-integration-main-20261128-r11` |
| `codex/data-migration-security-hardening-20261128-r1` | `f8e2c845ea62b10044f96679ef08dd8d7063db42` | No matching PR head found |
| `codex/data-migration-serialized-reconcile-20261128-r3` | `a2dac3358301df4fd4d240a951ba7fa386a5d8d4` | #206 open (Draft) → `codex/data-migration-ambiguous-commit-recovery-20261128-r2` |
| `codex/data-migration-source-manifest-idempotency-20261128-r4` | `3da056aecdc3e2729139970743168b94d48e4960` | #208 open (Draft) → `codex/data-migration-serialized-reconcile-20261128-r3` |
| `codex/data-migration-source-row-errors-20261129-r11` | `83eef2692156e4dfd3578def305edf452eb7c75a` | #223 open (Draft) → `codex/data-migration-submission-portability-20261129-r10` |
| `codex/data-migration-submission-portability-20261129-r10` | `00874e69dd8039d833e5eda6eb1dd8c4a1c3d27f` | #221 open (Draft) → `codex/data-migration-xlsx-xml-boundaries-20261129-r9` |
| `codex/data-migration-tabular-bounds-20261128-r7` | `f9196c48b40d98b764039e004e57b75167b061a1` | #216 open (Draft) → `codex/data-migration-csv-parser-strict-20261128-r6` |
| `codex/data-migration-xlsx-bounded-decompression-20261128-r1` | `429ba57b12fcb23fee174f809e9dbb3be470e1e3` | #196 open (Draft) → `codex/integrations-data-migration-foundation-20261128-r1` |
| `codex/data-migration-xlsx-row-integrity-20261128-r8` | `d745b6eb1ebddfbd6f7d9984dcf60cc9e45ad38f` | #218 open (Draft) → `codex/data-migration-tabular-bounds-20261128-r7` |
| `codex/data-migration-xlsx-xml-boundaries-20261129-r9` | `dea0ba8c8fb8dabc21c0a14a34bbfdd03ba6b5a5` | #220 open (Draft) → `codex/data-migration-xlsx-row-integrity-20261128-r8` |
| `codex/data-portability-worker-import-export-20261128-r1` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | No matching PR head found |
| `codex/document-save-encryption-preflight-20261201` | `f4251d08f052973859932290a54e75359cd9a436` | #288 open (Draft) → `codex/recruitos-clean-consolidation-20261129` |
| `codex/dpdp-authenticated-privacy-api` | `5b86dffd55a27d283287a367d67204c9b4ebeace` | #71 open (Draft) → `codex/dpdp-privacy-request-persistence` |
| `codex/dpdp-privacy-request-management-ui` | `f22cda0d998fcaa72cacd7c7dae2c6fdf01bc2bb` | #74 open (Draft) → `codex/dpdp-authenticated-privacy-api` |
| `codex/dpdp-privacy-request-persistence` | `ec8a7d44f9627ac505a37d9c7f9beeee8f64c5ef` | #68 open (Draft) → `codex/dpdp-privacy-request-workflow` |
| `codex/dpdp-privacy-request-workflow` | `fab59253fb90adef1bac5441a1a9fb32209d4a44` | #66 open (Draft) → `main` |
| `codex/encrypted-tenant-backup-export-20261127` | `2ed053fba7b630e36543baba771142eb59b0fd41` | No matching PR head found |
| `codex/encrypted-tenant-backup-export-20261127-v2` | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` | #146 open (Draft) → `codex/interview-registry-read-api-20261127` |
| `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` | `46c80bc5bc8f57094828d7510904557478f1ae2f` | #141 open (Draft) → `codex/worker-platform-admin-readonly-readiness-20261127` |
| `codex/fail-closed-cloud-store-context` | `9e2646a664dd9c54ca12254bd277eeee6e218606` | #28 open (Draft) → `codex/tenant-isolation-foundation` |
| `codex/finance-approval-permission-guard` | `3bf90ea6d4eb2997708a61f90e1fb6b9a962175c` | #90 open (Draft) → `codex/credit-note-net-gross-tax-reconciliation` |
| `codex/finance-register-ui-server-pagination-20261128` | `8e43d43a263a126e4c80e5abb2db9bbc037a3486` | #162 open (Draft) → `codex/finance-registry-worker-read-api-20261127` |
| `codex/finance-registry-worker-read-api-20261127` | `383362ba42eeb676f552ae54d6d291ef4698f9e2` | #158 open (Draft) → `codex/vendor-payout-worker-integration-20261127` |
| `codex/fix-ai-assistant-jsx-build-blocker` | `f10d9f7d79fc43c5a4ad241de2181b27522fecfd` | #36 open (Draft) → `codex/tenant-session-rpc-membership-guard` |
| `codex/fix-ai-credit-month-validation` | `1d9f29e41086f20bd6af0aa74b6144b731a071b5` | #25 open (Draft) → `codex/worker-backup-restore` |
| `codex/fix-platform-admin-controls-migration-sql-20261128` | `d618b2224613af38dab26063f0f2c050eeb29478` | #163 open (Draft) → `codex/platform-admin-atomic-controls-rpc-20261128-r11` |
| `codex/fix-requirement-registry-sql-delimiters-20261127` | `decc98463866076761477aee5748367567a60d64` | #116 open (Draft) → `codex/requirement-registry-pinned-search-path-20261127` |
| `codex/fix-worker-route-parity-test-20261127` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` | #142 open (Draft) → `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` |
| `codex/gemini-api-integration-20261127` | `fefb91f24b85919b13fe3dbe4137fcc79743a1df` | #134 closed (Draft) → `main` |
| `codex/harden-ai-cv-document-extraction` | `38a98bab9244147591435184b522c86335ec74cd` | #40 open (Draft) → `codex/fix-ai-assistant-jsx-build-blocker` |
| `codex/harden-placement-incentive-rpc-search-path-20261127` | `7b0b3419a3d00a931786e3eee16d91250ee29574` | #112 open (Draft) → `codex/core-recruiter-incentive-ledger-atomic` |
| `codex/harden-tenant-membership-sync-search-path-20261127` | `726bfad3e51273ae892ebf532ef68494804befb2` | #108 open (Draft) → `codex/tenant-session-rpc-active-membership-guard-20261127` |
| `codex/integrations-data-migration-foundation-20261128-r1` | `034a1f59bf47aced920a73681ac1bee592a1cac2` | #194 open (Draft) → `codex/admin-integrations-ui-20261128` |
| `codex/integrations-role-catalog-worker-20261128` | `f94517eeee16bace259c322e8c0813f806b1b330` | #192 open (Draft) → `codex/public-api-no-legacy-proxy-guard-20261128` |
| `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | #145 open (Draft) → `codex/core-ats-crm-on-worker-platform-20261127` |
| `codex/interview-registry-ui-worker-pagination-20261128` | `4fbc20029a04f8d20c99da11c9cf77be0a3736ab` | #184 open (Draft) → `codex/placement-registry-read-api-20261127` |
| `codex/interview-requirement-lifecycle-20261201` | `8e3899d0f865baf45fc6864d6e6207d31f59bd7a` | #298 open (Draft) → `codex/recruitos-clean-consolidation-20261129` |
| `codex/invoice-adjustment-webhook-outbox-20261129` | `87893da0a4f873872d798d6d8b1ab915c39e9b2a` | #238 open (Draft) → `codex/normalized-invoice-followup-ledger-20261129` |
| `codex/invoice-registry-preflight` | `69480f9c85e0291cdd8a9bdde1a9666e1290f992` | #91 open (Draft) → `codex/finance-approval-permission-guard` |
| `codex/live-tenant-rls-grants-postflight` | `18a19af5517ec81a8f515253eb2d2d04354aac64` | #102 open (Draft) → `main` |
| `codex/local-ai-candidate-consent-matching-20261201-r1` | `213a091963a38bccda174804e586a0ae304db844` | #296 open (Draft) → `codex/node-ai-credit-reservations-current-billing-registry-20261201-r1` |
| `codex/membership-disable-durable-session-revocation-20261127` | `f5250dc514f72def1316857bb32fd77dbb992a1a` | #111 open (Draft) → `codex/harden-tenant-membership-sync-search-path-20261127` |
| `codex/membership-empty-state-reconciliation` | `9e8c11161d308852008b41a4027bf6a2aa56a58c` | No matching PR head found |
| `codex/node-ai-credit-reservations-atomic-data-migration-base-20261129-r1` | `e979a1ec1945e6d76dbcdc3dd73df0223d3e5f17` | #257 open (Draft) → `codex/data-migration-atomic-owner-rpc-guard-20261129-r1` |
| `codex/node-ai-credit-reservations-current-billing-registry-20261201-r1` | `1fc437c1241beaef879b36812bbb5f39a352e031` | #295 open (Draft) → `codex/billing-invoice-registry-read-ui-current-data-migration-20261201-r1` |
| `codex/node-ai-credit-reservations-current-migration-stack-20261129-r1` | `8d009029a8c9b09a196e1cb9ded88a69cee3e9e3` | #248 open (Draft) → `codex/worker-cutover-integration-main-20261128-r11` |
| `codex/node-ai-credit-reservations-current-worker-20261129-r1` | `fdae107c7072a922112b3ebf0209ddececc06c26` | No matching PR head found |
| `codex/node-ai-credit-reservations-versioned-current-data-migration-20261201-r1` | `a0660d24bc9e498db228d9cd6c337cd78ca0f476` | No matching PR head found |
| `codex/node-cloud-ai-credit-reservations-20261129-r1` | `2ffb1e436306d5329072d5e955994a34e28465ae` | #230 open (Draft) → `codex/worker-ai-consent-grant-withdraw-20261128-r1` |
| `codex/normalized-invoice-followup-ledger-20261129` | `326bb2d1c1f3cee30d57dcc094155e09b78d2004` | #236 open (Draft) → `codex/payment-ledger-webhook-outbox-20261129` |
| `codex/normalized-partner-ownership-20261129` | `1faf0586054842e08b5a77408fae71ff60f8c196` | #242 open (Draft) → `codex/normalized-partner-registry-webhooks-20261129` |
| `codex/normalized-partner-registry-webhooks-20261129` | `0c2c001e266622a1fe7a2154212384fdcc09a529` | #241 open (Draft) → `codex/invoice-adjustment-webhook-outbox-20261129` |
| `codex/open-api-webhooks-worker-foundation-20261128` | `6f04c9cd97a315e067e3cee4776b1de575094d85` | #187 open (Draft) → `codex/atomic-workspace-store-audit-20261128-r11` |
| `codex/partner-registry-worker-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | No matching PR head found |
| `codex/payment-ledger-webhook-outbox-20261129` | `45cc2672a1474297b9abee794d78e32bd7e3c9bc` | #234 open (Draft) → `codex/public-api-finance-detail-20261129` |
| `codex/placement-registry-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | #151 open (Draft) → `codex/interview-registry-read-api-20261127` |
| `codex/platform-admin-atomic-controls-rpc-20261128-r11` | `e91152a2096869189b66c3ce3d035576a8538631` | #161 open (Draft) → `codex/platform-admin-readonly-details-and-authorization-20261127` |
| `codex/platform-admin-cross-tenant-route-denials` | `389cb8f2a0f54aee00f73ac2d6830800b46f7fa2` | #44 open (Draft) → `codex/worker-backup-restore` |
| `codex/platform-admin-plan-catalogue-20261201-r1` | `eb84290e535bcf63581d7132ade1398a83963655` | #289 open (Draft) → `codex/billing-durable-read-projection-20261130-r1` |
| `codex/platform-admin-plan-catalogue-current-data-migration-20261201-r2` | `9a89195a7f6a0d357433ae99474c4fec6afd0a5a` | #293 open (Draft) → `codex/billing-durable-read-plan-catalogue-current-data-migration-20261201-r1` |
| `codex/platform-admin-readonly-details-and-authorization-20261127` | `d369a02aa693da7d4c3e17f53789cdac47fa15ca` | #159 open (Draft) → `codex/ai-worker-legacy-fallback-guard-20261127` |
| `codex/platform-foundation-migration-ledger-reconcile-20261130` | `9bbf862c2a8376b296d95825da678373c7799494` | No matching PR head found |
| `codex/platform-foundation-production-env-marker-20261202` | `65cada9ad244bb971577223edee610c2712fe8cf` | No matching PR head found |
| `codex/platform-foundation-storage-security-postflight-20261201` | `05c2a7c7cd18a141ab9bc891da70f71be0907e81` | No matching PR head found |
| `codex/preserve-staged-files-on-document-rollback-failure-20261127` | `0e5e95ea3c50df4f1dadcc2c6c791673678b24d5` | #130 open (Draft) → `codex/restore-mixed-file-stage-compensation-20261127` |
| `codex/preview-shared-db-write-guard-20261202-r1` | `18cce8a8449691bb5e17ce5436ea025ac7a91e8a` | #309 open (Draft) → `codex/cashfree-refund-terminal-source-guard-20261201-r1` |
| `codex/preview-supabase-isolation-guard-v2` | `b69eb20b514158918c5ca1d73b308a622aa2b938` | #60 closed (Draft) → `codex/worker-preview-tenant-isolation-guard` |
| `codex/privacy-request-worker-api-20261128` | `f8a771f856b2f704c37f9c22dd1aa183478b35e8` | #181 open (Draft) → `codex/candidate-duplicate-phone-review-20261128` |
| `codex/privacy-retention-date-validation` | `19ea4380f1c334eb803680778ca213d4b3115242` | #62 open (Draft) → `main` |
| `codex/private-document-storage-overhead-guard-20261202-r1` | `7521336d1498f7a989c2e01bb37967ce2844f3da` | No matching PR head found |
| `codex/private-file-tenant-prefix-isolation-20261127` | `66567bff750374e6bfe1b41a3bd7c75edf8188a0` | #133 open (Draft) → `codex/preserve-staged-files-on-document-rollback-failure-20261127` |
| `codex/public-api-active-owner-membership-guard-20261129-r1` | `c43184799fe72d68c608f150d3cbf4f0e7ea4c69` | #249 open (Draft) → `codex/data-migration-import-submission-conflicts-20261129-r1` |
| `codex/public-api-admin-ui-canonical-20261129-r2` | `f2960b1ab14fd0d6b5e8613f2a7a8494f8e143a1` | #261 closed (Draft) → `codex/worker-cutover-integration-main-20261128-r11` |
| `codex/public-api-admin-ui-current-platform-20261129-r3` | `d4fa2af79d8e4bdc95512f9394cc24b55fcc5a88` | #264 open (Draft) → `codex/worker-cutover-integration-main-20261128-r11` |
| `codex/public-api-agreement-detail-outbox-20261129` | `7a0514e82c5309ad07da06bb2eb0356fd48da198` | #227 open (Draft) → `codex/public-api-placement-detail-outbox-20261129` |
| `codex/public-api-candidate-detail-read-20261128` | `23a1d5e32d65f7285a3631f3a7dbb7d2aa5e70f7` | #217 open (Draft) → `codex/public-api-requirement-detail-read-20261128` |
| `codex/public-api-client-detail-read-20261128` | `db418fddad714bd03fc531ff072c422b2bed6ae8` | #213 open (Draft) → `codex/public-api-partner-detail-read-20261128` |
| `codex/public-api-client-registry-read-20261128` | `1060ab515f247cc6512bbf3ea97116c713dee0fd` | #205 open (Draft) → `codex/public-api-normalized-finance-agreement-reads-20261128` |
| `codex/public-api-current-worker-integration-20261129-r1` | `a53e2d11101265868e45b8adf9facaa5c6f7ed25` | #245 closed (Draft) (merged) → `codex/worker-cutover-integration-main-20261128-r11` |
| `codex/public-api-detail-query-guards-20261129-r1` | `d1a7998376c4372bd9aaf8fbcb6f97e5d8a79f8e` | #271 open (Draft) → `codex/worker-cutover-integration-main-20261128-r11` |
| `codex/public-api-duplicate-query-guards-20261129-r1` | `259a5be999cb6883d19f430808d38001e7880509` | #268 open (Draft) → `codex/worker-cutover-integration-main-20261128-r11` |
| `codex/public-api-finance-detail-20261129` | `27049375822124b7c9d84970653e3c91207649f8` | #232 open (Draft) → `codex/public-api-agreement-detail-outbox-20261129` |
| `codex/public-api-integrations-ui-20261129-r1` | `4ac3a17d3935c9599add73f5033f472a57a8aaec` | #258 closed (Draft) → `codex/worker-cutover-integration-main-20261128-r11` |
| `codex/public-api-interview-detail-read-20261129` | `b1ee774595959eef80bb5774d20e47f2a10365fa` | #219 open (Draft) → `codex/public-api-candidate-detail-read-20261128` |
| `codex/public-api-no-legacy-proxy-guard-20261128` | `a0453239972f0fa75cf55272ebfa2f358cd066da` | #191 open (Draft) → `codex/open-api-webhooks-worker-foundation-20261128` |
| `codex/public-api-normalized-ats-reads-20261128` | `92dff5cb84a5ca44958d3c92239c972a5d0d5289` | #202 open (Draft) → `codex/webhook-receiver-transactional-inbox-20261128` |
| `codex/public-api-normalized-finance-agreement-reads-20261128` | `4cb47aee4adec521ae3db35aecda437b48948deb` | #203 open (Draft) → `codex/public-api-normalized-ats-reads-20261128` |
| `codex/public-api-normalized-registry-reads-20261128` | `784510463a764c9a84f78470fc1a98acd82f9e53` | No matching PR head found |
| `codex/public-api-partner-detail-read-20261128` | `76d3b3c36237aa8826ab1645a5477afd773c0917` | #212 open (Draft) → `codex/public-api-partner-workspace-read-20261128` |
| `codex/public-api-partner-workspace-read-20261128` | `50ecc5d4450acbc6cbe1f5798a22dae47ca68fb0` | #210 open (Draft) → `codex/public-api-submission-registry-read-20261128` |
| `codex/public-api-placement-detail-outbox-20261129` | `4722481d50b9104887882abc2e9242c8d77a32bc` | #224 open (Draft) → `codex/public-api-submission-detail-outbox-20261129` |
| `codex/public-api-query-preflight-20261129-r1` | `bb479e5e8d71124896fcae68ac9ad68248641a11` | #275 closed (merged) → `codex/worker-cutover-integration-main-20261128-r11` |
| `codex/public-api-requirement-detail-read-20261128` | `d226437cc95a0c5d5aa01e0896e74ddf58c70ae0` | #215 open (Draft) → `codex/public-api-client-detail-read-20261128` |
| `codex/public-api-submission-detail-outbox-20261129` | `6cb9c9562571fd665116625e81dc674b8a5ff537` | #222 open (Draft) → `codex/public-api-interview-detail-read-20261129` |
| `codex/public-api-submission-registry-read-20261128` | `d1e020e53c1baafb2ca3abb9ed944034962b0c93` | #207 open (Draft) → `codex/public-api-client-registry-read-20261128` |
| `codex/public-api-validation-contracts-20261128` | `3aa758c0a29bda8e5904696fe9193d13efc866f2` | #193 open (Draft) → `codex/admin-integrations-ui-20261128` |
| `codex/public-api-webhooks-worker-20261128` | `f8a771f856b2f704c37f9c22dd1aa183478b35e8` | No matching PR head found |
| `codex/recruitos-clean-consolidation-20261129` | `cd1b014badfa050fdf91e8ed2acec613d41e069b` | No matching PR head found |
| `codex/recruitos-consolidation-2026-11-27` | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | #115 open (Draft) → `main` |
| `codex/recruitos-current-status-docs` | `4835be99cc7cba3ca3bade3033d454bde0064288` | No matching PR head found |
| `codex/recruitos-phase0-baseline-20261205` | `f3b03e304faf8a1d9485cf11dfaebd402b3e40b9` | #313 open (Draft) → `codex/recruitos-clean-consolidation-20261129` |
| `codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11` | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` | #173 open (Draft) → `codex/ai-credit-fifo-admin-adjustments-20261128-r1` |
| `codex/render-backup-local-source-completeness-20261127` | `b9dacb58d86c153eeb3453c30ce6742f2e0963c3` | #150 open (Draft) → `codex/render-backup-source-attestation-20261127` |
| `codex/render-backup-read-budget-and-scope-20261127` | `a8d099d09a4484faeed051502b823ddda62b1a4f` | #148 open (Draft) → `codex/render-backup-source-attestation-20261127` |
| `codex/render-backup-source-attestation-20261127` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` | #147 open (Draft) → `codex/encrypted-tenant-backup-export-20261127-v2` |
| `codex/render-tenant-binding-safe-check-20261127` | `6d90c25801a4bb0c408b2e04c78f5f3f84f2bbc8` | #144 open (Draft) → `codex/fix-worker-route-parity-test-20261127` |
| `codex/requirement-registry-pinned-search-path-20261127` | `8243c5b28f9c4b29e9c662bd858fba3669ef8da3` | #109 open (Draft) → `codex/core-requirement-registry-relational-ledger` |
| `codex/requirements-registry-read-api-20261127` | `82634100d50f701462e04e3b4a5c65b00675ccb8` | #128 open (Draft) → `codex/core-ats-crm-consolidation-20261127` |
| `codex/requirements-safe-tat-deadline-20261202` | `839fdcc87f62576a886421ff5445f8e512f57d00` | #311 open (Draft) → `codex/recruitos-clean-consolidation-20261129` |
| `codex/restore-mixed-file-stage-compensation-20261127` | `e4678f7604b29ae2650f65ddb9f98ff0746746ce` | #127 open (Draft) → `codex/restore-private-file-key-validation-20261127` |
| `codex/restore-private-file-key-validation-20261127` | `247a3c3cf6b279cb321c9921625bd93c4b646c5b` | #124 open (Draft) → `codex/backup-restore-compensation-completeness-20261127` |
| `codex/submission-pipeline-registry-worker-read-20261128` | `2f2df6371a335d18874d27a89a8c6a78854286ec` | #171 open (Draft) → `codex/agreement-ui-export-worker-20261128` |
| `codex/submission-pipeline-ui-worker-pagination-20261128` | `58d814e18870bea2f425633706973740c0d45b31` | #174 open (Draft) → `codex/submission-pipeline-registry-worker-read-20261128` |
| `codex/supabase-ai-credit-reservation-rpcs` | `6bc062e9b01023c59759245d23af1ca4039607af` | #46 open (Draft) → `codex/wire-ai-generation-reservation-ledger` |
| `codex/team-api-strict-boolean-validation-20261128-r11` | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` | #179 open (Draft) → `codex/atomic-team-store-audit-20261128-r11` |
| `codex/tenant-bound-signed-backups` | `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` | #78 open (Draft) → `codex/worker-request-scoped-tenant-selector` |
| `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | No matching PR head found |
| `codex/tenant-registry-preflight` | `e5fcb06a05d42ad53ef441448a98efabf04283ea` | #26 open (Draft) → `codex/tenant-isolation-foundation` |
| `codex/tenant-scoped-worker-login-throttle` | `832928d7fde50580504b33bb579e268519a53990` | #94 open (Draft) → `codex/worker-concurrent-tenant-context-regression` |
| `codex/tenant-session-rpc-active-membership-guard-20261127` | `a2046f7af7a29dc949855c0726dbca8ad7715b31` | #105 open (Draft) → `codex/tenant-isolation-foundation` |
| `codex/tenant-session-rpc-membership-guard` | `f1d5e766392f9d8785c7e2304a782214955cdd76` | #34 open (Draft) → `codex/tenant-isolation-foundation` |
| `codex/vendor-payout-worker-integration-20261127` | `63c0b55e348c094d8a562bad430770a8174c33d5` | #155 open (Draft) → `codex/placement-registry-read-api-20261127` |
| `codex/verify-tenant-scope-on-store-responses` | `5c68e5d2648691f6b48a042a047e1d37b40bb943` | #69 open (Draft) → `main` |
| `codex/verify-worker-session-response-identity` | `f8596554cbbaf8a53274548d07dcabb39eed0771` | #97 open (Draft) → `codex/tenant-scoped-worker-login-throttle` |
| `codex/webhook-204-response-test-fix-20261129-r1` | `2367271f43cfc3a8814b62b5da76ad7290dcee0e` | #255 open (Draft) → `codex/worker-cutover-integration-main-20261128-r11` |
| `codex/webhook-claim-finalization-20261129-r1` | `09b43c1a2dda1f70475c89e07ffd81a281324ee9` | #280 open (Draft) → `codex/worker-cutover-integration-main-20261128-r11` |
| `codex/webhook-egress-allowlist-20261128` | `784510463a764c9a84f78470fc1a98acd82f9e53` | #195 open (Draft) → `codex/public-api-validation-contracts-20261128` |
| `codex/webhook-node-receiver-reference-20261128` | `af7cf9f1368072fd197b93c005f5ae91a2a1f035` | #200 open (Draft) → `codex/webhook-egress-allowlist-20261128` |
| `codex/webhook-receiver-replay-tests-20261129-r1` | `767d722698a395f4716bef6cbfab918d53c317d2` | #253 open (Draft) → `codex/worker-cutover-integration-main-20261128-r11` |
| `codex/webhook-receiver-transactional-inbox-20261128` | `2c09a797ce227d724496b1d83f97e71b7003281c` | #201 open (Draft) → `codex/webhook-node-receiver-reference-20261128` |
| `codex/wire-ai-credit-reservation-worker-flow` | `db9b0335e07a8b1b76ebba24cdb52467ac304ad7` | #51 open (Draft) → `codex/supabase-ai-credit-reservation-rpcs` |
| `codex/wire-ai-generation-reservation-ledger` | `38b20250cf543e00bb21eadd305eb2f58419eb5d` | #43 open (Draft) → `codex/ai-credit-reservation-lifecycle` |
| `codex/worker-ai-billing-current-data-migration-20261129-r1` | `cbec03aa9228997d7e0f8f8b0444194a6b4a32cc` | No matching PR head found |
| `codex/worker-ai-billing-current-data-migration-20261129-r2` | `218b33782eeb457b24fc6c09e953d2fc813ec9b4` | #270 open (Draft) → `codex/data-migration-owner-attachments-main-r1-20261129` |
| `codex/worker-ai-billing-current-data-migration-main-20261129-r1` | `310dd9cef76f25c27f56a5a9fd051200df732356` | #278 open (Draft) → `codex/data-migration-export-snapshot-current-main-20261129-r1` |
| `codex/worker-ai-billing-native-integration-20261127` | `7cd0150e0975ad2e6972f677758679b70ae93570` | #154 open (Draft) → `codex/backup-export-quiescence-budget-20261127` |
| `codex/worker-ai-billing-native-integration-20261127-r2` | `6289749d8dbe22c2a8445b8822844ef84a9588ab` | #157 open (Draft) → `codex/worker-platform-admin-readonly-readiness-20261127` |
| `codex/worker-ai-billing-rpc-routes-20261127` | `ceac71c7b7f30069d730f7abb2e355db38b51f24` | No matching PR head found |
| `codex/worker-ai-consent-grant-withdraw-20261128-r1` | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` | #197 open (Draft) → `codex/worker-ai-resume-text-extraction-20261128-r1` |
| `codex/worker-ai-credit-ledger-adjustment` | `185b35f2b67d61acefaa848b20fa5f6ba6d41454` | #31 open (Draft) → `codex/worker-backup-restore` |
| `codex/worker-ai-entitlements-consent-integration-20261127` | `fe28e94349224ed4bdc95d40f8a75da78ba862ed` | #152 open (Draft) → `codex/worker-platform-admin-readonly-readiness-20261127` |
| `codex/worker-ai-resume-text-extraction-20261128-r1` | `a2d51392b335a5c448516ba82eae57de7a6af180` | #185 open (Draft) → `codex/worker-gemini-model-discovery-20261128-r12` |
| `codex/worker-api-origin-hardening` | `9db19d1492bb5258ad88c45c51a1cc64afc34347` | No matching PR head found |
| `codex/worker-auth-session-routes` | `d9058931da99ab0181cd2c9713913cc65c081b87` | #13 closed (merged) → `main` |
| `codex/worker-backup-ledger-integrity` | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` | #38 open (Draft) → `codex/worker-backup-restore` |
| `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | #21 open → `codex/worker-billing-read-api` |
| `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | `a39e948635b4472674d4119a404e1d133a26231a` | #160 open (Draft) → `codex/worker-ai-billing-native-integration-20261127-r2` |
| `codex/worker-billing-lifecycle-integrated-20261128` | `00bed96ca5339020630e74fd8f730047d4173c12` | No matching PR head found |
| `codex/worker-billing-read-api` | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` | #20 open → `main` |
| `codex/worker-billing-route-registration-20261128-r1` | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` | #164 open (Draft) → `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` |
| `codex/worker-billing-subscription-cashfree-current-20261129-r5` | `443a71b879c4ac2407f6969cd7fbbcf58342e3bb` | #266 open (Draft) → `codex/worker-gemini-current-platform-data-migration-20261129-r4` |
| `codex/worker-cashfree-sandbox-routes-20261129-r1` | `7f211eda489a4d08d30bcde04e5ce3965828c489` | #267 open (Draft) → `codex/worker-billing-subscription-cashfree-current-20261129-r5` |
| `codex/worker-concurrent-tenant-context-regression` | `51183264ae6d714782bd4373a0af1642b9a2f41b` | #89 open (Draft) → `codex/worker-request-scoped-tenant-selector` |
| `codex/worker-cross-tenant-store-session-tests` | `a0cb39d8acfec97e4637ae330a55b01f8b69b4e8` | #41 open (Draft) → `codex/worker-backup-ledger-integrity` |
| `codex/worker-cutover-integration-main-20261128-r11` | `4eb618f521d1a27c8f26f8987e486da5af175876` | #188 open (Draft) → `main` |
| `codex/worker-data-migration-current-foundation-20261129-r1` | `1fb5f39cd4898000da1be296863e4e00fc9b18d0` | #240 open (Draft) → `codex/worker-cutover-integration-main-20261128-r11` |
| `codex/worker-document-api` | `7c4f698b7d857fa45608bb95f1f8973058eff356` | #16 closed (merged) → `main` |
| `codex/worker-gemini-current-data-migration-20261129-r1` | `49b64ea00c7bd41113cf395276d1bb54648b1f7e` | #260 open (Draft) → `codex/data-migration-durable-attachment-resume-20261129-r1` |
| `codex/worker-gemini-current-platform-data-migration-20261129-r4` | `1cb38ef70ef58f1cdd50bbb2bb2094e426160d72` | #265 open (Draft) → `codex/data-migration-current-platform-owner-attachments-20261129-r3` |
| `codex/worker-gemini-current-public-api-stack-20261129-r1` | `d5a0dc3eec29f55076b8b6cad98fdaed54e57d67` | No matching PR head found |
| `codex/worker-gemini-model-discovery-20261128-r12` | `5fb27698f816505fe0d03dc8adad8edeeca90627` | #182 open (Draft) → `codex/ai-credit-adjustment-ui-contract-20261128-r1` |
| `codex/worker-main-data-migration-integration-20261129-r1` | `ad54683d81788fd74f5a4e47e9421147f7e3a277` | #228 closed (Draft) → `codex/worker-cutover-integration-main-20261128-r11` |
| `codex/worker-main-data-migration-integration-20261129-r2` | `780f4c736538d365c8d8df975f0b515ad22f4c8c` | #229 open (Draft) → `codex/worker-cutover-integration-main-20261128-r11` |
| `codex/worker-native-ai-gemini-reservations-20261127` | `656d07ef7e7c267840f679160dde4e740d042a1b` | #136 open (Draft) → `codex/ai-credit-ledger-fail-closed-20261127` |
| `codex/worker-native-fallback-guard-and-ai-route-registry-20261127` | `612233c317e47e7d2e92ac3ac618d2413bccdf17` | #153 open (Draft) → `codex/interview-registry-read-api-20261127` |
| `codex/worker-native-login` | `404cc9f6821fc2aa857767643a22d1effdabf324` | #15 closed (merged) → `main` |
| `codex/worker-no-fallback-rollback-contract` | `47108205d351e7db3e96e983dad69bb452674bc7` | #47 open (Draft) → `codex/worker-backup-restore` |
| `codex/worker-password-compatibility` | `fba8d5442172ed6ebfc0fd56409c4e288d8e0d8a` | #14 closed (merged) → `main` |
| `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | #139 open (Draft) → `codex/private-file-tenant-prefix-isolation-20261127` |
| `codex/worker-preview-config-validation` | `462036b9a2439ab28611a280bd43176c86b93365` | #23 open (Draft) → `codex/agency-onboarding-invitations` |
| `codex/worker-preview-tenant-isolation-guard` | `d7c3988505baca0cbf94d5b04286e843958f154c` | #49 open (Draft) → `codex/worker-no-fallback-rollback-contract` |
| `codex/worker-private-document-storage` | `07cf7d38afbdfb64d27ebba3519f53e824538eef` | No matching PR head found |
| `codex/worker-request-scoped-tenant-selector` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | #72 open (Draft) → `codex/worker-route-config-fail-closed` |
| `codex/worker-route-config-fail-closed` | `048feddc32e77632254570f74295b294339e8644` | #63 closed (Draft) → `codex/preview-supabase-isolation-guard-v2` |
| `codex/worker-route-method-fail-closed-20261128-r11` | `932ccf663db70aab91751646b099f7c322ca67a5` | #170 open (Draft) → `codex/fix-platform-admin-controls-migration-sql-20261128` |
| `codex/worker-session-store` | `39da20bf4b057d91354da33d1826b21376659bae` | No matching PR head found |
| `codex/worker-settings-api` | `f925c9a1d597daeda157b28dea551ab293c1205c` | #19 closed (merged) → `main` |
| `codex/worker-streaming-json-body-limits-20261128-r11` | `c685c57a62b7b89743b0b8cf343421372aafa3e5` | #175 open (Draft) → `codex/worker-route-method-fail-closed-20261128-r11` |
| `codex/worker-supabase-tenant-store` | `71696a10a801d79c20b198f2ef80c99c0ad7ed5f` | No matching PR head found |
| `codex/worker-team-read-routes` | `ac36fd512e2db97d886a910d26bec7ad79c15632` | #18 closed (merged) → `main` |
| `codex/worker-workspace-api` | `f3f9b3abb702a0760d4f95419a23ba6b1d82ac1a` | #17 closed (merged) → `main` |
| `development` | `c2c47cbd062e3427bb21c05bebce2554c35290d6` | No matching PR head found |
| `fix/demo-e2e-findings-2026-11-26` | `ee6804301c3b1bebee873bce634025b19ab55a5f` | #52 open (Draft) → `main` |
| `main` | `c2c47cbd062e3427bb21c05bebce2554c35290d6` | No matching PR head found |

## High-priority consolidation candidates (not approved for merge)
- `codex/recruitos-clean-consolidation-20261129` — compare against `main`: 195 commits ahead, 1 behind; 189 changed files. Diverged; requires careful tree-level reconciliation.
- `codex/recruitos-consolidation-2026-11-27` / PR #115 — open Draft; 108 changed files; mergeable metadata is not release approval.
- `codex/candidate-intake-cv-bulk-281` / PR #282 — open Draft; 23 changed files; current parser and acceptance gates must be verified.
- PR #285 — reporting/dashboard regression work; open Draft.
- PR #288 — document storage hardening; open Draft.
- PR #312 — Cashfree webhook verification; open Draft.
- PR #313 — phase-zero baseline docs; open Draft.

## Next execution sequence
1. Reconcile the canonical consolidation tree and current `main` tip without force-updating `development`.
2. Transfer only reviewed, unique feature changes onto `development`; keep a source-commit ledger.
3. Run focused tests and full tests/build/lint where a local checkout is available; record exact results.
4. Verify Preview only after separate Supabase isolation is proven.
5. Only after code preservation and verification, bulk-delete redundant branches and close obsolete PRs. The currently connected GitHub action set has no confirmed branch-delete operation; use an approved GitHub UI/API bulk operation after the preservation audit.

## Important limitation
This is an inventory snapshot, not a statement that all listed branches are useful or that any are safe to delete. PR API pages were sampled through page 3 (100 per page); all 281 open PRs and the 19 closed PRs were included in this snapshot. Re-run the inventory immediately before deletion.
