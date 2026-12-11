# RecruitOS Branch and PR Map — 2026-12-11 18:00 IST

Repository: `recruitosapp-collab/RecruitOS` (only). This is a read-only inventory snapshot; it does not authorize cleanup.

## Integration baseline

- Continue on existing `codex/recruitos-clean-consolidation-20261129`; do not create a replacement branch.
- Last known canonical HEAD in durable handoff: `cd1b014badfa050fdf91e8ed2acec613d41e069b` (re-fetch/compare before any write).
- Fresh compare against `main`: canonical integration branch is **196 commits ahead / 1 behind**, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Do not reset or force-update.
- `development` and `main` are both present; preserve both. Do not switch integration target to `development` for this branch-cleanup workstream.

## Complete branch-name inventory

GitHub branch search pagination returned 100 + 100 + 100 + 30 = **330 branch names**, then an empty page and null cursor. This is the complete result of that query at this snapshot. It is not a branch-commit/ancestry audit; exact heads must be captured before any cleanup decision.

### Integration / baseline

`codex/recruitos-clean-consolidation-20261129`, `codex/recruitos-consolidation-2026-11-27`, `codex/recruitos-current-status-docs`, `development`, `main`

### Candidate intake / ATS

`codex/candidate-intake-cv-bulk-281`, `codex/ai-resume-candidate-import-review`, `codex/ai-resume-pdf-docx-extraction`, `codex/ai-resume-profile-evidence-validation`, `codex/candidate-registry-ats-reconciliation-20261127`, `codex/candidate-registry-integration-20261127`, `codex/candidate-registry-pipeline-integration-20261127`, `codex/candidate-registry-pipeline-reconciliation-20261127`

### Core CRM / finance / interviews

`codex/core-ats-crm-consolidation-20261127`, `codex/core-ats-crm-on-worker-platform-20261127`, `codex/core-client-crm-relational-ledger`, `codex/core-interview-relational-atomic`, `codex/core-requirement-registry-relational-ledger`, `codex/core-agreement-invoice-billing-models`, `codex/core-agreement-relational-ledger`, `codex/core-reporting-regressions-20261130`, `codex/collections-issued-invoice-guard-20261201`, `codex/interview-requirement-lifecycle-20261201`

### Documents / privacy

`codex/document-save-encryption-preflight-20261201`, `codex/worker-private-document-storage`, `codex/private-file-tenant-prefix-isolation-20261127`, `codex/atomic-cv-retention-audit`

### Billing / Cashfree

`codex/billing-postgres-verification-bootstrap-20261202-r1`, `codex/cashfree-refund-terminal-source-guard-20261201-r1`, `codex/cashfree-refund-raw-body-signature-tests-20261202-r1`, `codex/cashfree-webhook-hardening-current-data-migration-20261129-r1`, `codex/worker-ai-billing-current-data-migration-20261129-r1`

### All branch names (alphabetical API order)

- `codex/admin-integrations-ui-20261128`
- `codex/agency-onboarding-invitations`
- `codex/agreement-registry-worker-read-api-20261128`
- `codex/agreement-ui-export-worker-20261128`
- `codex/ai-billing-current-worker-integration-20261129-r1`
- `codex/ai-billing-owner-role-lock-20261129-r1`
- `codex/ai-consent-ui-idempotency-20261128-r1`
- `codex/ai-credit-adjustment-ui-contract-20261128-r1`
- `codex/ai-credit-backup-export-completeness`
- `codex/ai-credit-backup-payload-preflight-20261127`
- `codex/ai-credit-backup-snapshot-export`
- `codex/ai-credit-db-reservations-2026-11-27-v2`
- `codex/ai-credit-db-reservations-2026-11-27-v3`
- `codex/ai-credit-db-reservations-2026-11-27`
- `codex/ai-credit-fifo-admin-adjustments-20261128-r1`
- `codex/ai-credit-ledger-fail-closed-20261127`
- `codex/ai-credit-ledger-month-validation-20261129-r1`
- `codex/ai-credit-owner-approved-refunds`
- `codex/ai-credit-purchased-admin-spend-order`
- `codex/ai-credit-reservation-backup-quiescence`
- `codex/ai-credit-reservation-lifecycle`
- `codex/ai-credit-reservation-refresh-20261127`
- `codex/ai-credit-schema-readiness-gate`
- `codex/ai-credit-settlement-invariants-20261127`
- `codex/ai-credit-snapshot-lock-contract-postflight`
- `codex/ai-credit-stale-hold-reconciliation`
- `codex/ai-entitlements-and-fifo-credit-migrations-20261129-r1`
- `codex/ai-interview-evidence-summaries`
- `codex/ai-resume-candidate-import-review`
- `codex/ai-resume-pdf-docx-extraction`
- `codex/ai-resume-profile-evidence-validation`
- `codex/ai-worker-legacy-fallback-guard-20261127`
- `codex/api-rate-limit-recovery`
- `codex/atomic-backup-ai-ledger-import`
- `codex/atomic-cv-retention-audit`
- `codex/atomic-settings-store-audit-20261128-r11`
- `codex/atomic-team-store-audit-20261128-r11`
- `codex/atomic-vendor-partner-session-revocation-20261127`
- `codex/atomic-workspace-store-audit-20261128-r11`
- `codex/backup-export-quiescence-budget-20261127`
- `codex/backup-restore-compensation-completeness-20261127`
- `codex/backup-route-fail-closed-no-legacy-fallback-20261127`
- `codex/billing-durable-read-plan-catalogue-current-data-migration-20261201-r1`
- `codex/billing-durable-read-projection-20261130-r1`
- `codex/billing-entitlement-fail-closed-guards`
- `codex/billing-invoice-payment-source-registry`
- `codex/billing-invoice-refund-registry-current-data-migration-20261201-r1`
- `codex/billing-invoice-refund-registry-worker-20261201-r1`
- `codex/billing-invoice-registry-read-ui-current-data-migration-20261201-r1`
- `codex/billing-owner-read-draft-catalogue-guard-20261130`
- `codex/billing-postgres-verification-bootstrap-20261202-r1`
- `codex/billing-preview-draft-catalogue-20261130`
- `codex/billing-preview-draft-catalogue-clean-20261130`
- `codex/billing-refund-postgres-ledger`
- `codex/billing-refund-tax-review-ui-20261201-r1`
- `codex/candidate-consent-ledger-worker-parity-20261128`
- `codex/candidate-consent-relational-ledger-20261128`
- `codex/candidate-duplicate-phone-review-20261128`
- `codex/candidate-intake-cv-bulk-281`
- `codex/candidate-registry-ats-reconciliation-20261127`
- `codex/candidate-registry-integration-20261127`
- `codex/candidate-registry-pipeline-integration-20261127`
- `codex/candidate-registry-pipeline-reconciliation-20261127`
- `codex/cashfree-ai-credit-topups-20261128-r1`
- `codex/cashfree-contract-fix-on-worker-route-chain-20261128`
- `codex/cashfree-node-sandbox-only-20261129-r1`
- `codex/cashfree-payment-evidence-read-20261201-r1`
- `codex/cashfree-payment-verification-fail-closed`
- `codex/cashfree-refund-billing-ui-20261201-r1`
- `codex/cashfree-refund-dual-control-20261201-r1`
- `codex/cashfree-refund-evidence-read-20261201-r1`
- `codex/cashfree-refund-evidence-read-projection-20261201-r1`
- `codex/cashfree-refund-initiation-20261201-r1`
- `codex/cashfree-refund-raw-body-signature-tests-20261202-r1`
- `codex/cashfree-refund-reconciliation-ledger`
- `codex/cashfree-refund-terminal-source-guard-20261201-r1`
- `codex/cashfree-refund-webhook-reconciliation-current-billing-20261201-r1`
- `codex/cashfree-sandbox-guard-current-worker-20261129-r1`
- `codex/cashfree-subscription-tax-snapshot-20261201-r1`
- `codex/cashfree-webhook-contract-fix-20261128`
- `codex/cashfree-webhook-event-status-consistency-20261129-r1`
- `codex/cashfree-webhook-hardening-current-data-migration-20261129-r1`
- `codex/cashfree-webhook-raw-byte-verification-20261128`
- `codex/client-inactive-status-edit-20261202`
- `codex/cloudflare-api-health-endpoint-20261127`
- `codex/cloudflare-edge-health-route`
- `codex/cloudflare-only-backend-migration-20261127`
- `codex/cloudflare-route-parity-data-inventory-20261127`
- `codex/collections-issued-invoice-guard-20261201`
- `codex/concurrent-tenant-store-session-isolation-v2`
- `codex/core-agreement-invoice-billing-models`
- `codex/core-agreement-relational-ledger`
- `codex/core-ats-crm-consolidation-20261127`
- `codex/core-ats-crm-on-worker-platform-20261127`
- `codex/core-bank-statement-atomic-ledger`
- `codex/core-bank-statement-reconciliation`
- `codex/core-candidate-consent-evidence`
- `codex/core-candidate-consent-guard`
- `codex/core-candidate-consent-ledger-atomic`
- `codex/core-candidate-cv-retention-api-guard`
- `codex/core-candidate-document-ledger`
- `codex/core-candidate-profile-relational-ledger`
- `codex/core-candidate-registry-owner-filters-20261127`
- `codex/core-candidate-registry-paginated-read`
- `codex/core-candidate-registry-relational`
- `codex/core-candidate-retention-owner-guard-20261127`
- `codex/core-candidate-submission-pipeline-atomic`
- `codex/core-client-crm-relational-ledger`
- `codex/core-collection-followup-event-log`
- `codex/core-collection-receipt-audit-lifecycle`
- `codex/core-interview-consent-conflict-guards`
- `codex/core-interview-lifecycle-validation`
- `codex/core-interview-relational-atomic`
- `codex/core-interview-scheduling-audit`
- `codex/core-issued-invoice-integrity-guard`
- `codex/core-offer-document-completion-guard`
- `codex/core-offer-document-lifecycle`
- `codex/core-payment-allocation-atomic-ledger`
- `codex/core-placement-guarantee-relational-atomic`
- `codex/core-placement-lifecycle-validation`
- `codex/core-recruiter-incentive-ledger-atomic`
- `codex/core-recruiter-incentive-validation`
- `codex/core-registry-search-path-hardening-20261127`
- `codex/core-replacement-guarantee-lifecycle`
- `codex/core-reporting-regressions-20261130`
- `codex/core-requirement-registry-relational-ledger`
- `codex/core-split-payment-allocations`
- `codex/core-vendor-invoice-document-lock`
- `codex/core-vendor-payout-atomic-ledger`
- `codex/core-vendor-payout-ledger-reconciliation`
- `codex/core-vendor-payout-payment-ledger`
- `codex/core-vendor-payout-tax-reconciliation`
- `codex/credit-note-net-gross-tax-reconciliation`
- `codex/data-migration-active-owner-membership-guard-20261129-r1`
- `codex/data-migration-ambiguous-commit-recovery-20261128-r2`
- `codex/data-migration-atomic-attachments-current-api-20261129-r1`
- `codex/data-migration-atomic-owner-rpc-guard-20261129-r1`
- `codex/data-migration-attachment-preview-authorization-20261128-r1`
- `codex/data-migration-chunk-context-aad-20261128-r1`
- `codex/data-migration-client-owner-mapping-20261129-r13`
- `codex/data-migration-csv-parser-strict-20261128-r6`
- `codex/data-migration-csv-spreadsheet-formula-guard-20261129-r1`
- `codex/data-migration-current-platform-owner-attachments-20261129-r3`
- `codex/data-migration-database-manifest-guard-20261128-r5`
- `codex/data-migration-durable-attachment-resume-20261129-r1`
- `codex/data-migration-export-integrity-20261129-r12`
- `codex/data-migration-export-snapshot-consistency-20261129-r1`
- `codex/data-migration-export-snapshot-current-main-20261129-r1`
- `codex/data-migration-import-submission-conflicts-20261129-r1`
- `codex/data-migration-jobs-foundation-20261128-r1`
- `codex/data-migration-owner-attachments-current-main-20261129-r1`
- `codex/data-migration-owner-attachments-main-r1-20261129`
- `codex/data-migration-preserve-business-owner-links-20261129-r12`
- `codex/data-migration-preview-tenant-e2e-20261129-r1`
- `codex/data-migration-public-api-integration-20261129-r1`
- `codex/data-migration-reconcile-current-worker-20261129-r1`
- `codex/data-migration-root-attachment-authorization-20261129-r14`
- `codex/data-migration-security-hardening-20261128-r1`
- `codex/data-migration-serialized-reconcile-20261128-r3`
- `codex/data-migration-source-manifest-idempotency-20261128-r4`
- `codex/data-migration-source-row-errors-20261129-r11`
- `codex/data-migration-submission-portability-20261129-r10`
- `codex/data-migration-tabular-bounds-20261128-r7`
- `codex/data-migration-xlsx-bounded-decompression-20261128-r1`
- `codex/data-migration-xlsx-row-integrity-20261128-r8`
- `codex/data-migration-xlsx-xml-boundaries-20261129-r9`
- `codex/data-portability-worker-import-export-20261128-r1`
- `codex/document-save-encryption-preflight-20261201`
- `codex/dpdp-authenticated-privacy-api`
- `codex/dpdp-privacy-request-management-ui`
- `codex/dpdp-privacy-request-persistence`
- `codex/dpdp-privacy-request-workflow`
- `codex/encrypted-tenant-backup-export-20261127-v2`
- `codex/encrypted-tenant-backup-export-20261127`
- `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127`
- `codex/fail-closed-cloud-store-context`
- `codex/finance-approval-permission-guard`
- `codex/finance-register-ui-server-pagination-20261128`
- `codex/finance-registry-worker-read-api-20261127`
- `codex/fix-ai-assistant-jsx-build-blocker`
- `codex/fix-ai-credit-month-validation`
- `codex/fix-platform-admin-controls-migration-sql-20261128`
- `codex/fix-requirement-registry-sql-delimiters-20261127`
- `codex/fix-worker-route-parity-test-20261127`
- `codex/gemini-api-integration-20261127`
- `codex/harden-ai-cv-document-extraction`
- `codex/harden-placement-incentive-rpc-search-path-20261127`
- `codex/harden-tenant-membership-sync-search-path-20261127`
- `codex/integrations-data-migration-foundation-20261128-r1`
- `codex/integrations-role-catalog-worker-20261128`
- `codex/interview-registry-read-api-20261127`
- `codex/interview-registry-ui-worker-pagination-20261128`
- `codex/interview-requirement-lifecycle-20261201`
- `codex/invoice-adjustment-webhook-outbox-20261129`
- `codex/invoice-registry-preflight`
- `codex/live-tenant-rls-grants-postflight`
- `codex/local-ai-candidate-consent-matching-20261201-r1`
- `codex/membership-disable-durable-session-revocation-20261127`
- `codex/membership-empty-state-reconciliation`
- `codex/node-ai-credit-reservations-atomic-data-migration-base-20261129-r1`
- `codex/node-ai-credit-reservations-current-billing-registry-20261201-r1`
- `codex/node-ai-credit-reservations-current-migration-stack-20261129-r1`
- `codex/node-ai-credit-reservations-current-worker-20261129-r1`
- `codex/node-ai-credit-reservations-versioned-current-data-migration-20261201-r1`
- `codex/node-cloud-ai-credit-reservations-20261129-r1`
- `codex/normalized-invoice-followup-ledger-20261129`
- `codex/normalized-partner-ownership-20261129`
- `codex/normalized-partner-registry-webhooks-20261129`
- `codex/open-api-webhooks-worker-foundation-20261128`
- `codex/partner-registry-worker-read-api-20261127`
- `codex/payment-ledger-webhook-outbox-20261129`
- `codex/placement-registry-read-api-20261127`
- `codex/platform-admin-atomic-controls-rpc-20261128-r11`
- `codex/platform-admin-cross-tenant-route-denials`
- `codex/platform-admin-plan-catalogue-20261201-r1`
- `codex/platform-admin-plan-catalogue-current-data-migration-20261201-r2`
- `codex/platform-admin-readonly-details-and-authorization-20261127`
- `codex/platform-foundation-migration-ledger-reconcile-20261130`
- `codex/platform-foundation-production-env-marker-20261202`
- `codex/platform-foundation-storage-security-postflight-20261201`
- `codex/preserve-staged-files-on-document-rollback-failure-20261127`
- `codex/preview-shared-db-write-guard-20261202-r1`
- `codex/preview-supabase-isolation-guard-v2`
- `codex/privacy-request-worker-api-20261128`
- `codex/privacy-retention-date-validation`
- `codex/private-document-storage-overhead-guard-20261202-r1`
- `codex/private-file-tenant-prefix-isolation-20261127`
- `codex/public-api-active-owner-membership-guard-20261129-r1`
- `codex/public-api-admin-ui-canonical-20261129-r2`
- `codex/public-api-admin-ui-current-platform-20261129-r3`
- `codex/public-api-agreement-detail-outbox-20261129`
- `codex/public-api-candidate-detail-read-20261128`
- `codex/public-api-client-detail-read-20261128`
- `codex/public-api-client-registry-read-20261128`
- `codex/public-api-detail-query-guards-20261129-r1`
- `codex/public-api-duplicate-query-guards-20261129-r1`
- `codex/public-api-finance-detail-20261129`
- `codex/public-api-integrations-ui-20261129-r1`
- `codex/public-api-interview-detail-read-20261129`
- `codex/public-api-no-legacy-proxy-guard-20261128`
- `codex/public-api-normalized-ats-reads-20261128`
- `codex/public-api-normalized-finance-agreement-reads-20261128`
- `codex/public-api-normalized-registry-reads-20261128`
- `codex/public-api-partner-detail-read-20261128`
- `codex/public-api-partner-workspace-read-20261128`
- `codex/public-api-placement-detail-outbox-20261129`
- `codex/public-api-requirement-detail-read-20261128`
- `codex/public-api-submission-detail-outbox-20261129`
- `codex/public-api-submission-registry-read-20261128`
- `codex/public-api-validation-contracts-20261128`
- `codex/public-api-webhooks-worker-20261128`
- `codex/recruitos-clean-consolidation-20261129`
- `codex/recruitos-consolidation-2026-11-27`
- `codex/recruitos-current-status-docs`
- `codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11`
- `codex/render-backup-local-source-completeness-20261127`
- `codex/render-backup-read-budget-and-scope-20261127`
- `codex/render-backup-source-attestation-20261127`
- `codex/render-tenant-binding-safe-check-20261127`
- `codex/requirement-registry-pinned-search-path-20261127`
- `codex/requirements-registry-read-api-20261127`
- `codex/requirements-safe-tat-deadline-20261202`
- `codex/restore-mixed-file-stage-compensation-20261127`
- `codex/restore-private-file-key-validation-20261127`
- `codex/submission-pipeline-registry-worker-read-20261128`
- `codex/submission-pipeline-ui-worker-pagination-20261128`
- `codex/supabase-ai-credit-reservation-rpcs`
- `codex/team-api-strict-boolean-validation-20261128-r11`
- `codex/tenant-bound-signed-backups`
- `codex/tenant-isolation-foundation`
- `codex/tenant-registry-preflight`
- `codex/tenant-scoped-worker-login-throttle`
- `codex/tenant-session-rpc-active-membership-guard-20261127`
- `codex/tenant-session-rpc-membership-guard`
- `codex/vendor-payout-worker-integration-20261127`
- `codex/verify-tenant-scope-on-store-responses`
- `codex/verify-worker-session-response-identity`
- `codex/webhook-204-response-test-fix-20261129-r1`
- `codex/webhook-claim-finalization-20261129-r1`
- `codex/webhook-egress-allowlist-20261128`
- `codex/webhook-node-receiver-reference-20261128`
- `codex/webhook-receiver-replay-tests-20261129-r1`
- `codex/webhook-receiver-transactional-inbox-20261128`
- `codex/wire-ai-credit-reservation-worker-flow`
- `codex/wire-ai-generation-reservation-ledger`
- `codex/worker-ai-billing-current-data-migration-20261129-r1`
- `codex/worker-ai-billing-current-data-migration-20261129-r2`
- `codex/worker-ai-billing-current-data-migration-main-20261129-r1`
- `codex/worker-ai-billing-native-integration-20261127-r2`
- `codex/worker-ai-billing-native-integration-20261127`
- `codex/worker-ai-billing-rpc-routes-20261127`
- `codex/worker-ai-consent-grant-withdraw-20261128-r1`
- `codex/worker-ai-credit-ledger-adjustment`
- `codex/worker-ai-entitlements-consent-integration-20261127`
- `codex/worker-ai-resume-text-extraction-20261128-r1`
- `codex/worker-api-origin-hardening`
- `codex/worker-backup-ledger-integrity`
- `codex/worker-backup-restore`
- `codex/worker-billing-lifecycle-cashfree-sandbox-20261127`
- `codex/worker-billing-lifecycle-integrated-20261128`
- `codex/worker-billing-read-api`
- `codex/worker-billing-route-registration-20261128-r1`
- `codex/worker-billing-subscription-cashfree-current-20261129-r5`
- `codex/worker-cashfree-sandbox-routes-20261129-r1`
- `codex/worker-concurrent-tenant-context-regression`
- `codex/worker-cross-tenant-store-session-tests`
- `codex/worker-cutover-integration-main-20261128-r11`
- `codex/worker-data-migration-current-foundation-20261129-r1`
- `codex/worker-gemini-current-data-migration-20261129-r1`
- `codex/worker-gemini-current-platform-data-migration-20261129-r4`
- `codex/worker-gemini-current-public-api-stack-20261129-r1`
- `codex/worker-gemini-model-discovery-20261128-r12`
- `codex/worker-main-data-migration-integration-20261129-r1`
- `codex/worker-main-data-migration-integration-20261129-r2`
- `codex/worker-native-ai-gemini-reservations-20261127`
- `codex/worker-native-fallback-guard-and-ai-route-registry-20261127`
- `codex/worker-no-fallback-rollback-contract`
- `codex/worker-platform-admin-readonly-readiness-20261127`
- `codex/worker-preview-config-validation`
- `codex/worker-preview-tenant-isolation-guard`
- `codex/worker-private-document-storage`
- `codex/worker-request-scoped-tenant-selector`
- `codex/worker-route-config-fail-closed`
- `codex/worker-route-method-fail-closed-20261128-r11`
- `codex/worker-session-store`
- `codex/worker-streaming-json-body-limits-20261128-r11`
- `codex/worker-supabase-tenant-store`
- `development`
- `fix/demo-e2e-findings-2026-11-26`
- `main`

## Pull request status snapshot

Search returned 100 PR records (the search API result cap is 100; treat this as a bounded PR inventory, not proof that older PRs do not exist). Key directly fetched PR metadata:

| PR | State | Base | Head | Exact head SHA | Decision |
|---:|---|---|---|---|---|
| #313 | Merged | `codex/recruitos-clean-consolidation-20261129` | `codex/recruitos-phase0-baseline-20261205` | `f3b03e304faf8a1d9485cf11dfaebd402b3e40b9` | Merged baseline; retain merge ancestry. Exact-head workflow runs 47979928144 and 47979928240 both completed success. |
| #314 | Closed, not merged | `codex/recruitos-clean-consolidation-20261129` | `main` | `c2c47cbd062e3427bb21c05bebce2554c35290d6` | Do not treat as integrated. It attempted one-file handoff sync; preserve main and inspect its diff/closure reason. |
| #282 | Open, Draft | `codex/recruitos-clean-consolidation-20261129` | `codex/candidate-intake-cv-bulk-281` | `92e718340e5b4075ac7ce3d55d554f689cd0189c` | Candidate Intake; 23 files; mergeable false. Selective review required. |
| #288 | Open, Draft | `codex/recruitos-clean-consolidation-20261129` | `codex/document-save-encryption-preflight-20261201` | `f4251d08f052973859932290a54e75359cd9a436` | Document storage; mergeable false; review dependency before retarget. |
| #306 | Open, Draft | `codex/cashfree-refund-billing-ui-20261201-r1` | `codex/cashfree-refund-terminal-source-guard-20261201-r1` | `b9bbe0d5aca93e196c193b6b35823f09a056fa2c` | Stacked refund control; preserve ancestry. |
| #308 | Open, Draft | `main` | `codex/billing-postgres-verification-bootstrap-20261202-r1` | `c18cbf3e16a6cc2264f60f89c87aeb458ead3b5d` | One-file manual-only disposable local PostgreSQL workflow; no workflow run found for this head. |
| #309 | Open, Draft | `codex/cashfree-refund-terminal-source-guard-20261201-r1` | `codex/preview-shared-db-write-guard-20261202-r1` | `18cce8a8449691bb5e17ce5436ea025ac7a91e8a` | Stacked Preview write guard; do not retarget/merge independently. |
| #312 | Open, Draft | `codex/cashfree-refund-terminal-source-guard-20261201-r1` | `codex/cashfree-refund-raw-byte-signature-tests-20261202-r1` | `2dc0cdfad2740321e60e5c30e3bfa94c288ec945` | Stacked webhook hardening; preserve ancestry. |
| #284 | Open | — | — | — | Billing Preview; inspect full PR metadata before classification. |
| #285 | Open | — | — | — | Reporting/dashboard regression coverage; inspect full PR metadata. |
| #297 | Open | — | — | — | Issued-invoice eligibility for Collections. |
| #298 | Open | — | — | — | Interview requirement linking. |
| #310 | Open | — | — | — | CRM inactive status preservation. |
| #311 | Open | — | — | — | Requirement TAT malformed-date safety. |

### Other PR numbers returned by bounded search

- #284 — open — Billing Preview: show proposed plans while publication is pending (https://github.com/recruitosapp-collab/RecruitOS/pull/284)
- #285 — open — Add reporting and dashboard activity regression coverage (https://github.com/recruitosapp-collab/RecruitOS/pull/285)
- #311 — open — Make requirement TAT deadlines safe for malformed dates (https://github.com/recruitosapp-collab/RecruitOS/pull/311)
- #310 — open — Preserve Inactive status when editing CRM clients (https://github.com/recruitosapp-collab/RecruitOS/pull/310)
- #314 — closed — Sync latest main handoff into RecruitOS consolidation (https://github.com/recruitosapp-collab/RecruitOS/pull/314)
- #313 — closed — Phase 0: RecruitOS baseline and phased development plan (https://github.com/recruitosapp-collab/RecruitOS/pull/313)
- #115 — open — Establish RecruitOS consolidation inventory and release gates (https://github.com/recruitosapp-collab/RecruitOS/pull/115)
- #17 — closed — Add gated Worker-native workspace API (https://github.com/recruitosapp-collab/RecruitOS/pull/17)
- #18 — closed — Add Worker team, role and audit APIs with atomic user updates (https://github.com/recruitosapp-collab/RecruitOS/pull/18)
- #19 — closed — Add gated Worker-native agency settings API (https://github.com/recruitosapp-collab/RecruitOS/pull/19)
- #14 — closed — Add legacy-compatible Worker password authentication primitives (https://github.com/recruitosapp-collab/RecruitOS/pull/14)
- #15 — closed — Migrate RecruitOS authentication and atomic owner setup to Cloudflare (https://github.com/recruitosapp-collab/RecruitOS/pull/15)
- #16 — closed — Wire encrypted private document API into Cloudflare Worker (https://github.com/recruitosapp-collab/RecruitOS/pull/16)
- #13 — closed — Migrate auth session reads and logout to Cloudflare Worker (https://github.com/recruitosapp-collab/RecruitOS/pull/13)
- #275 — closed — Reject invalid Public API list queries before tenant reads (https://github.com/recruitosapp-collab/RecruitOS/pull/275)
- #245 — closed — Integrate Public API v1 and webhooks into canonical Worker (https://github.com/recruitosapp-collab/RecruitOS/pull/245)
- #246 — closed — Combine tenant-scoped Data Migration with canonical Public API Worker routes (https://github.com/recruitosapp-collab/RecruitOS/pull/246)
- #254 — closed — Reject signed data archives across Preview and Production boundaries (https://github.com/recruitosapp-collab/RecruitOS/pull/254)
- #312 — open — Fail closed on Cashfree webhook verification and digest errors (https://github.com/recruitosapp-collab/RecruitOS/pull/312)
- #282 — open — Candidates: CV-assisted intake and CSV bulk import (https://github.com/recruitosapp-collab/RecruitOS/pull/282)
- #309 — open — Fail closed Preview database writes until isolation is verified (https://github.com/recruitosapp-collab/RecruitOS/pull/309)
- #288 — open — Harden document storage readiness and ambiguous write verification (https://github.com/recruitosapp-collab/RecruitOS/pull/288)
- #306 — open — Enforce webhook-only terminal refund outcomes (https://github.com/recruitosapp-collab/RecruitOS/pull/306)
- #308 — open — Make disposable billing PostgreSQL verification manually dispatchable (https://github.com/recruitosapp-collab/RecruitOS/pull/308)
- #297 — open — Enforce issued-invoice eligibility for Collections receipts (https://github.com/recruitosapp-collab/RecruitOS/pull/297)
- #298 — open — Show all non-terminal requirements in interview linking (https://github.com/recruitosapp-collab/RecruitOS/pull/298)
- #307 — open — Fix Billing refund detail and tax-review projections (https://github.com/recruitosapp-collab/RecruitOS/pull/307)
- #304 — open — Add default-off Cashfree refund initiation with dual-owner control (https://github.com/recruitosapp-collab/RecruitOS/pull/304)
- #305 — open — Add Owner Billing refund request, approval and sandbox submission UI (https://github.com/recruitosapp-collab/RecruitOS/pull/305)
- #303 — open — Enforce two-Owner control for billing refunds (https://github.com/recruitosapp-collab/RecruitOS/pull/303)
- #302 — open — Add Owner-only Cashfree payment reconciliation evidence read (https://github.com/recruitosapp-collab/RecruitOS/pull/302)
- #299 — open — Add Cashfree refund webhook reconciliation (sandbox-only, default-off) (https://github.com/recruitosapp-collab/RecruitOS/pull/299)
- #300 — open — Expose Owner-only Cashfree refund reconciliation evidence in Billing (https://github.com/recruitosapp-collab/RecruitOS/pull/300)
- #301 — open — Fix Cashfree subscription GST snapshot and billing release regressions (https://github.com/recruitosapp-collab/RecruitOS/pull/301)
- #296 — open — Gate local candidate CV analysis and matching on explicit AI consent (https://github.com/recruitosapp-collab/RecruitOS/pull/296)
- #52 — open — Fix RecruitOS demo E2E workflow findings (https://github.com/recruitosapp-collab/RecruitOS/pull/52)
- #295 — open — Port durable Node/Ollama AI credit reservations to current billing chain (https://github.com/recruitosapp-collab/RecruitOS/pull/295)
- #292 — open — Port durable billing reads and published plan catalogue onto canonical billing chain (https://github.com/recruitosapp-collab/RecruitOS/pull/292)
- #294 — open — Add tenant-scoped invoice, payment and refund history to Billing (https://github.com/recruitosapp-collab/RecruitOS/pull/294)
- #293 — open — Port Platform Admin plan catalogue workflow onto canonical billing chain (https://github.com/recruitosapp-collab/RecruitOS/pull/293)
- #289 — open — feat: add gated Platform Admin global plan catalogue workflow (https://github.com/recruitosapp-collab/RecruitOS/pull/289)
- #290 — open — Add tenant-scoped billing invoice/refund registry and Cashfree order status (https://github.com/recruitosapp-collab/RecruitOS/pull/290)
- #291 — open — Port invoice/refund registry and Cashfree order status onto Data Migration release chain (https://github.com/recruitosapp-collab/RecruitOS/pull/291)
- #287 — open — Wire tenant-locked billing reads and published plan catalogue (https://github.com/recruitosapp-collab/RecruitOS/pull/287)
- #286 — open — Require current owner membership for billing and keep draft plans non-purchasable (https://github.com/recruitosapp-collab/RecruitOS/pull/286)
- #188 — open — RecruitOS: consolidate Cloudflare Worker routes and Preview tenant isolation (https://github.com/recruitosapp-collab/RecruitOS/pull/188)
- #283 — closed — Billing Preview: show proposed plans while publication is pending (https://github.com/recruitosapp-collab/RecruitOS/pull/283)
- #278 — open — Integrate Gemini, AI credits, subscriptions and Cashfree sandbox on current Data Migration base (https://github.com/recruitosapp-collab/RecruitOS/pull/278)
- #276 — open — Integrate atomic owner authorization and resumable attachment recovery into current Worker release branch (https://github.com/recruitosapp-collab/RecruitOS/pull/276)
- #60 — closed — Disconnect Wrangler Preview from production Supabase (https://github.com/recruitosapp-collab/RecruitOS/pull/60)
- #63 — closed — Fail closed when enabled Worker routes lack runtime configuration (https://github.com/recruitosapp-collab/RecruitOS/pull/63)
- #137 — open — Route /api/health to Cloudflare Worker (https://github.com/recruitosapp-collab/RecruitOS/pull/137)
- #23 — open — Validate Cloudflare Preview runtime configuration (https://github.com/recruitosapp-collab/RecruitOS/pull/23)
- #280 — open — Fail closed on malformed webhook delivery claims (https://github.com/recruitosapp-collab/RecruitOS/pull/280)
- #277 — open — Reject Data Migration exports assembled from changing tenant snapshots (https://github.com/recruitosapp-collab/RecruitOS/pull/277)
- #279 — open — Harden Cashfree webhook event validation and bounded request reads on current AI/Billing branch (https://github.com/recruitosapp-collab/RecruitOS/pull/279)
- #270 — open — Port Gemini, AI credits, subscriptions and Cashfree sandbox routes onto current Data Migration foundation (https://github.com/recruitosapp-collab/RecruitOS/pull/270)
- #269 — open — Port atomic owner authorization and resumable attachment recovery onto current Data Migration Worker (https://github.com/recruitosapp-collab/RecruitOS/pull/269)
- #274 — open — Harden Data Migration CSV exports against spreadsheet formula injection (https://github.com/recruitosapp-collab/RecruitOS/pull/274)
- #273 — open — Reject data migration exports assembled from changing tenant snapshots (https://github.com/recruitosapp-collab/RecruitOS/pull/273)
- #272 — open — Fail closed on contradictory Cashfree webhook events and bound request reads (https://github.com/recruitosapp-collab/RecruitOS/pull/272)
- #271 — open — Reject unsupported query parameters on Public API detail routes (https://github.com/recruitosapp-collab/RecruitOS/pull/271)
- #268 — open — Reject duplicate Public API v1 list query parameters (https://github.com/recruitosapp-collab/RecruitOS/pull/268)
- #187 — open — Add Worker-native public API v1 and webhook delivery foundation (https://github.com/recruitosapp-collab/RecruitOS/pull/187)
- #267 — open — Add tenant-scoped Cashfree sandbox checkout and webhook Worker routes (https://github.com/recruitosapp-collab/RecruitOS/pull/267)
- #266 — open — Add tenant-scoped subscription, FIFO credits and Cashfree lifecycle persistence (https://github.com/recruitosapp-collab/RecruitOS/pull/266)
- #265 — open — Port Worker-native Gemini generation and durable AI credits onto current platform (https://github.com/recruitosapp-collab/RecruitOS/pull/265)
- #263 — open — Port atomic Data Migration authorization and resumable attachments onto current Worker foundation (https://github.com/recruitosapp-collab/RecruitOS/pull/263)
- #264 — open — Port owner-only API & Webhooks UI onto current Platform Foundation (https://github.com/recruitosapp-collab/RecruitOS/pull/264)
- #244 — open — Require explicit Cashfree sandbox mode on the current Worker foundation (https://github.com/recruitosapp-collab/RecruitOS/pull/244)
- #250 — open — Add tenant-scoped AI entitlements, subscriptions and FIFO billing RPCs (https://github.com/recruitosapp-collab/RecruitOS/pull/250)
- #260 — open — Port tenant-scoped Gemini generation and durable AI credits to current Worker (https://github.com/recruitosapp-collab/RecruitOS/pull/260)
- #262 — open — Integrate atomic Data Migration authorization and resumable attachments on current API Worker (https://github.com/recruitosapp-collab/RecruitOS/pull/262)
- #261 — closed — Port API & Webhooks Admin UI to latest canonical Worker branch (https://github.com/recruitosapp-collab/RecruitOS/pull/261)
- #256 — open — Make Data Migration owner authorization atomic with every RPC (https://github.com/recruitosapp-collab/RecruitOS/pull/256)
- #251 — open — Require active workspace owner membership for Data Migration jobs (https://github.com/recruitosapp-collab/RecruitOS/pull/251)
- #252 — open — Require active owner role for subscription, billing and AI consent mutations (https://github.com/recruitosapp-collab/RecruitOS/pull/252)
- #259 — open — Make private attachment imports crash-resumable and idempotent (https://github.com/recruitosapp-collab/RecruitOS/pull/259)
- #258 — closed — Add owner-only Admin API and Webhooks management UI (https://github.com/recruitosapp-collab/RecruitOS/pull/258)
- #257 — open — Port durable tenant-scoped AI credit reservations to current foundation (https://github.com/recruitosapp-collab/RecruitOS/pull/257)
- #253 — open — Add executable webhook receiver HMAC and replay-protection tests (https://github.com/recruitosapp-collab/RecruitOS/pull/253)
- #255 — open — Fix webhook 204 success response test fixture (https://github.com/recruitosapp-collab/RecruitOS/pull/255)
- #172 — open — Add Cashfree AI credit top-up orders and purchased-credit grants (https://github.com/recruitosapp-collab/RecruitOS/pull/172)
- #169 — open — Add Worker-native FIFO purchased/admin AI credit allocation and adjustments (https://github.com/recruitosapp-collab/RecruitOS/pull/169)
- #197 — open — Add owner-managed tenant and candidate AI consent lifecycle (https://github.com/recruitosapp-collab/RecruitOS/pull/197)
- #157 — open — Register Worker-native Gemini generation with durable plan-versioned AI credits (https://github.com/recruitosapp-collab/RecruitOS/pull/157)
- #248 — open — Use durable tenant-scoped reservations for Node AI generation (https://github.com/recruitosapp-collab/RecruitOS/pull/248)
- #249 — open — Recheck active owner membership on Public API integration reads (https://github.com/recruitosapp-collab/RecruitOS/pull/249)
- #247 — open — Reject conflicting duplicate Candidate Submission imports (https://github.com/recruitosapp-collab/RecruitOS/pull/247)
- #243 — open — Reconcile Data Migration Worker integration with current Platform Foundation (https://github.com/recruitosapp-collab/RecruitOS/pull/243)
- #240 — open — Integrate tenant-scoped Data Migration into current Cloudflare Worker foundation (https://github.com/recruitosapp-collab/RecruitOS/pull/240)
- #230 — open — Make Node AI credit reservations durable and Cashfree sandbox-only (https://github.com/recruitosapp-collab/RecruitOS/pull/230)
- #242 — open — Normalize recruiter/vendor ownership and tenant assignments (https://github.com/recruitosapp-collab/RecruitOS/pull/242)
- #241 — open — Add precise recruiter and vendor lifecycle webhooks (https://github.com/recruitosapp-collab/RecruitOS/pull/241)
- #231 — open — Block production Cashfree access from the Node API fallback (https://github.com/recruitosapp-collab/RecruitOS/pull/231)
- #239 — open — Reject service keys and conflicting submission IDs in data exports (https://github.com/recruitosapp-collab/RecruitOS/pull/239)
- #229 — open — Integrate tenant-scoped Data Migration into the main-based Worker (https://github.com/recruitosapp-collab/RecruitOS/pull/229)
- #238 — open — Add transactional invoice and adjustment webhooks (https://github.com/recruitosapp-collab/RecruitOS/pull/238)
- #236 — open — Normalize invoice, adjustment, and collection follow-up persistence (https://github.com/recruitosapp-collab/RecruitOS/pull/236)
- #237 — open — Verify isolated Preview tenant routing for Data Migration (https://github.com/recruitosapp-collab/RecruitOS/pull/237)

## Migration collision finding

The exact source file `supabase/migrations/20261128120000_recruitos_migration_version_collision_marker.sql` on the canonical integration branch has blob `4cc8a496d22884cbef26a08c99b78a7a9f68f669`. It is a marker only. Its comments record that the two former duplicate-prefix migration bodies were moved to unique versions:

- `20261128121000_recruitos_atomic_team_store_audit.sql`
- `20261128122000_recruitos_data_migration_commit_reconciliation.sql`

The pinned Phase 0 manifest lists unique ascending 14-digit prefixes across 41 files, including the marker and both moved files. This supports that the duplicate-prefix correction is represented in that manifest; it does **not** establish that all migration ancestry or Production ledger lineage is reconciled. Do not alter migration files without the full ordered source and replay evidence.

## Billing test / verification blocker

PR #308 adds a manually dispatched workflow only. Its diff refuses linked Supabase projects, clears hosted credentials, disables local seed, starts a disposable local Supabase stack, replays migrations, records local status, runs read-only billing/refund postflights, and stops the stack. No workflow run was returned for exact head `c18cbf3e16a6cc2264f60f89c87aeb458ead3b5d`. Therefore there is no verified current billing-test failure to patch from this PR; do not invent a fix or trigger an Actions run without a diagnosed failure. The older handoff records two Production-only Cashfree migration versions still unrecovered: `20261125063529` and `20261125063811`; this remains a lineage blocker, not permission to reconstruct SQL.

## Duplicate / cleanup classification

- **Confirmed integrated:** PR #313 merged into the canonical branch. Preserve its ancestry.
- **Closed but not merged:** PR #314. Its main-to-canonical documentation sync did not merge; do not call it integrated or delete main.
- **Open/pending:** #282, #288, #306, #308, #309, #312 and the other open PRs listed above.
- **Potential duplicate families (NOT confirmed duplicates):** AI credit reservation v2/v3/base variants; worker AI billing r1/r2/main variants; Data Migration current/main/r-number variants; Cashfree refund evidence/read/registry variants; candidate registry integration/reconciliation variants. Each requires head SHA, merge-base, changed-path and unique-commit comparison before any safe-to-clean label.
- **Safe-to-clean branches:** none established in this run. No branch deletion is authorized by name similarity or closed PR state.

## Unavoidable blockers / next actions

1. Capture exact HEAD SHA for all 330 branches and map each open/closed PR to its head/base SHA; record merge commit for merged PRs.
2. Fetch all PR patches and branch-vs-canonical comparisons for each family; identify unique commits and file blobs before marking duplicates.
3. Recover the two missing Production Cashfree migration SQL sources from RecruitOS-owned history/tags/backups; preserve exact blob IDs.
4. Run PR #308 workflow only after checking its workflow security and exact current head; no production/shared DB credentials are allowed.
5. Keep Production, main, development, backups, Render rollback, Supabase data and all branches unchanged until review and rollback gates pass.

No PR was created, retargeted, merged or closed. No branch was deleted. No database write/migration, payment action, deployment, secret read or Actions rerun was performed.


## Fresh reconciliation — 2026-12-11 18:59 IST

- Current integration branch head: `26ba7f9442833e771cea526dec0fbcf2b9cb105b` (parent `f2f7b3fe329480539b8b80fc8e13c1902efa22b6`). Prior `cd1b014...` head in this map is stale.
- Current compare against main: 198 ahead / 1 behind; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`. Branch is divergent; preserve both histories.
- Branch-name pagination snapshot remains **330**, not 341: 100 + 100 + 100 + 30 then empty cursor. This does not include exact branch HEAD/ancestry audit.
- PR #282: Open/Draft; 23 files; base this integration branch at `cd1b014badfa050fdf91e8ed2acec613d41e069b`; head `92e718340e5b4075ac7ce3d55d554f689cd0189c`; mergeable=false. Its description records successful full CI at earlier head `732cb34549264fe1d5cb888b7000bbec6c7808ef`; current head is newer, so no current-head pass inferred.
- PR #313 merged 2026-12-11; preserve. PR #314 closed unmerged; not integrated.
- PR #310/#311 historical CI notes report two failures on their then-current heads: duplicate prefix `20261130100000` and billing read expected 3/actual 0. These are historical, superseded neither by assumption nor by blind patch; inspect current tree and run current-head tests before changing source.
- PR search result cap was 100, so full PR pagination remains incomplete. No safe-to-clean branch has yet been proven; all cleanup remains blocked pending exact branch SHA, PR ancestry and unique-commit/file audit.


## Verification follow-up — 2026-12-11 19:05 IST

- The map update produced commit `34cd6964ff271866bb6a691c9fa4d204f9172f3a`; the continuous handoff update produced `85f434b6b1eebbe2a856f7eb5025c0be730124f6`. Therefore current branch head after both documentation commits is `85f434b6b1eebbe2a856f7eb5025c0be730124f6`, not the pre-update `26ba7f...` noted above. Branch ref was re-fetched and confirmed at this SHA.
- Re-fetched current integration `supabase/migrations/`: **41 SQL files, zero duplicate 14-digit prefixes**. Specifically, `20261130100000_recruitos_ai_entitlement_period_fail_closed.sql` occurs once. The uniqueness regression `server/migrationVersionUniqueness.test.js` checks all migration filenames. This verifies source-tree uniqueness only; no database replay or migration apply was performed. The older duplicate-prefix CI failure recorded in PR #310/#311 is historical for those heads and is not reproduced by this current tree inventory.
- Re-fetched `worker-api/billingReadRoutes.test.js` (blob `123820c424788414200a8705dd2974756ec6b412`). The entitlement test now injects `now = 2026-11-30T12:00:00Z`, matching its November ledger fixture and pre-expiry grant; this directly removes the observed wall-clock drift in that test setup. Route source blob: `ac20ec34a41d30f0d6a381c554de7fd66c6c4136`. This is a source-level deterministic-fixture correction already present on this branch, not a test execution result. No local Node test or CI rerun was run here; do not claim the billing failure has passed on current head.
- PR #282 metadata was freshly re-fetched: Open/Draft, head `92e718340e5b4075ac7ce3d55d554f689cd0189c`, base SHA `cd1b014badfa050fdf91e8ed2acec613d41e069b`, 23 files, mergeable=false. Keep pending; its last recorded green full CI was on earlier head `732cb34549264fe1d5cb888b7000bbec6c7808ef`.

## Fresh automation reconciliation — 2026-12-11 20:28 IST

- The prior 330-name paginated inventory remains the last completed full branch-name snapshot. A fresh branch-search call returned only the first 100 codex-prefixed entries plus a cursor; it is partial, not a new complete count. Exact HEAD SHAs for all 330 names are still missing.
- Fresh compare: integration branch vs main = 201 ahead / 1 behind, diverged. Main SHA: c2c47cbd062e3427bb21c05bebce2554c35290d6; merge base: b714c7a6840ca05a1760b106e3437d2c2667beba.
- Fresh compare: integration branch vs development = 201 ahead / 48 behind, diverged. Development SHA: ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6; same merge base. Do not merge or reset automatically.
- Compare diff against main includes substantial billing/Cashfree/AI-credit code, migrations, Worker routes, workflow changes and docs. The integration branch is not merely documentation and cannot be discarded as redundant.
- Combined commit-status query for historical SHA 85f434b6b1eebbe2a856f7eb5025c0be730124f6 returned an empty statuses array. This is not a green CI result and the SHA was not independently verified as the current branch head.
- Current open/closed PR issue searches were incomplete: open returned only issue #281; closed returned none. The existing PR rows are a historical snapshot, not fresh PR state. Exact PR head/base SHA, mergeability and CI still need a reliable paginated PR read.
- The 41-file migration manifest records zero duplicate 14-digit prefixes in its pinned source tree. The marker documents moved migration bodies at 20261128121000 and 20261128122000. This is filename evidence only, not SQL replay/rollback or Production ledger reconciliation. Billing fixture correction is source-level evidence only; no test was executed here.
- Merged/pending/closed-unmerged classifications remain historical. No new merge state was verified. Duplicate families remain candidates, not proven duplicates. Safe-to-clean branches: none proven.
- No branch, PR, workflow, Worker, database, payment or Production state was changed. Next: obtain complete PR metadata and all branch heads, compare unique commits and patch-equivalent files, map dependencies and CI, then publish cleanup candidates.

## Automation reconciliation — 2026-12-11 21:00 IST

- Fresh compare of `codex/recruitos-clean-consolidation-20261129` against `main`: **203 ahead / 1 behind**, diverged; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`. This supersedes prior 198/201/197/198/201 counts in older notes. Do not merge/reset automatically.
- Re-fetched PR #282 with current metadata: Open, Draft, mergeable=false; head `92e718340e5b4075ac7ce3d55d554f689cd0189c`; base integration branch at `cd1b014badfa050fdf91e8ed2acec613d41e069b`; 23 changed files. Its body confirms the BIFF8 path is explicitly not release-accepted. The latest cited green full CI is for earlier code head `732cb34549264fe1d5cb888b7000bbec6c7808ef`, not current PR head. Keep pending.
- Current branch-search API uses cursor pagination and this run's correctly scoped query returned first 100 branch names with cursor `MTAw`; this is a partial refresh, not a new complete branch inventory. The prior 330-name snapshot remains the only completed full name inventory. The connector's branch search returns names only, not branch HEAD SHAs; exact all-branch SHA inventory remains unproven.
- The previous 313-PR count is a historical complete snapshot claim in the handoff, but this run did not obtain a fresh paginated PR listing. Current PR status totals must not be repeated as freshly verified. PR #313 historical merged baseline is preserved; PR #314 historical closed-unmerged remains not integrated pending diff/unique-commit review.
- The integration-vs-main diff contains substantial workflow, Worker, Cashfree, AI-credit, migration, data-migration, and Core Modules changes. This is not a disposable documentation branch. Preserve its rollback history.
- Duplicate migration prefix is resolved at current source-tree filename level (41-file manifest, unique 14-digit prefixes); no migration replay performed. Billing date fixture correction is present in source but no current-head test execution/CI pass was obtained.
- No exact branch HEAD/ancestry audit, duplicate-family proof, unique-code preservation audit, or safe-to-clean branch decision is complete. Safe-to-clean remains **none proven**.
- No PR was merged, retargeted, closed, or created; no branch deleted; no main/development/backup ref changed; no workflow rerun, database write/migration, payment action, deployment, or secret operation performed.


## Automation refresh — 2026-12-11 21:33 IST

### Branch-name inventory
- Re-ran unfiltered branch search with page size 100. Pages returned 100, 100, 100 and 30 names (cursor sequence MTAw, MjAw, MzAw, MzMw); the next page at cursor MzMw returned 0 names and cursor null. This confirms a complete **330 branch-name snapshot** for this query at this time. The returned branch API exposes names only, not HEAD SHAs; per-branch SHA/ancestry preservation audit remains incomplete.
- The repository's non-codex refs in the final page include `development` and `main`; both are preserved. No branch is marked safe to delete.

### Pull request search snapshot
- Fresh open PR search returned 100 records (API request cap 100); this is a bounded result, not proof that the repository has only 100 open PRs. Latest returned entries include:
#284 open draft — Billing Preview: show proposed plans while publication is pending
#285 open draft — Add reporting and dashboard activity regression coverage
#311 open draft — Make requirement TAT deadlines safe for malformed dates
#310 open draft — Preserve Inactive status when editing CRM clients
#115 open draft — Establish RecruitOS consolidation inventory and release gates
#312 open draft — Fail closed on Cashfree webhook verification and digest errors
#282 open draft — Candidates: CV-assisted intake and CSV bulk import
#309 open draft — Fail closed Preview database writes until isolation is verified
#288 open draft — Harden document storage readiness and ambiguous write verification
#306 open draft — Enforce webhook-only terminal refund outcomes
#308 open draft — Make disposable billing PostgreSQL verification manually dispatchable
#297 open draft — Enforce issued-invoice eligibility for Collections receipts
#298 open draft — Show all non-terminal requirements in interview linking
#307 open draft — Fix Billing refund detail and tax-review projections
#304 open draft — Add default-off Cashfree refund initiation with dual-owner control
#305 open draft — Add Owner Billing refund request, approval and sandbox submission UI
#303 open draft — Enforce two-Owner control for billing refunds
#302 open draft — Add Owner-only Cashfree payment reconciliation evidence read
#299 open draft — Add Cashfree refund webhook reconciliation (sandbox-only, default-off)
#300 open draft — Expose Owner-only Cashfree refund reconciliation evidence in Billing
#301 open draft — Fix Cashfree subscription GST snapshot and billing release regressions
#296 open draft — Gate local candidate CV analysis and matching on explicit AI consent
#52 open draft — Fix RecruitOS demo E2E workflow findings
#295 open draft — Port durable Node/Ollama AI credit reservations to current billing chain
#292 open draft — Port durable billing reads and published plan catalogue onto canonical billing chain
#294 open draft — Add tenant-scoped invoice, payment and refund history to Billing
#293 open draft — Port Platform Admin plan catalogue workflow onto canonical billing chain
#289 open draft — feat: add gated Platform Admin global plan catalogue workflow
#290 open draft — Add tenant-scoped billing invoice/refund registry and Cashfree order status
#291 open draft — Port invoice/refund registry and Cashfree order status onto Data Migration release chain
#287 open draft — Wire tenant-locked billing reads and published plan catalogue
#286 open draft — Require current owner membership for billing and keep draft plans non-purchasable
#188 open draft — RecruitOS: consolidate Cloudflare Worker routes and Preview tenant isolation
#278 open draft — Integrate Gemini, AI credits, subscriptions and Cashfree sandbox on current Data Migration base
#276 open draft — Integrate atomic owner authorization and resumable attachment recovery into current Worker release branch
#137 open draft — Route /api/health to Cloudflare Worker
#23 open draft — Validate Cloudflare Preview runtime configuration
#280 open draft — Fail closed on malformed webhook delivery claims
#277 open draft — Reject Data Migration exports assembled from changing tenant snapshots
#279 open draft — Harden Cashfree webhook event validation and bounded request reads on current AI/Billing branch
#270 open draft — Port Gemini, AI credits, subscriptions and Cashfree sandbox routes onto current Data Migration foundation
#269 open draft — Port atomic owner authorization and resumable attachment recovery onto current Data Migration Worker
#274 open draft — Harden Data Migration CSV exports against spreadsheet formula injection
#273 open draft — Reject data migration exports assembled from changing tenant snapshots
#272 open draft — Fail closed on contradictory Cashfree webhook events and bound request reads
#271 open draft — Reject unsupported query parameters on Public API detail routes
#268 open draft — Reject duplicate Public API v1 list query parameters
#187 open draft — Add Worker-native public API v1 and webhook delivery foundation
#267 open draft — Add tenant-scoped Cashfree sandbox checkout and webhook Worker routes
#266 open draft — Add tenant-scoped subscription, FIFO credits and Cashfree lifecycle persistence
#265 open draft — Port Worker-native Gemini generation and durable AI credits onto current platform
#263 open draft — Port atomic Data Migration authorization and resumable attachments onto current Worker foundation
#264 open draft — Port owner-only API & Webhooks UI onto current Platform Foundation
#244 open draft — Require explicit Cashfree sandbox mode on the current Worker foundation
#250 open draft — Add tenant-scoped AI entitlements, subscriptions and FIFO billing RPCs
#260 open draft — Port tenant-scoped Gemini generation and durable AI credits to current Worker
#262 open draft — Integrate atomic Data Migration authorization and resumable attachments on current API Worker
#256 open draft — Make Data Migration owner authorization atomic with every RPC
#251 open draft — Require active workspace owner membership for Data Migration jobs
#252 open draft — Require active owner role for subscription, billing and AI consent mutations
#259 open draft — Make private attachment imports crash-resumable and idempotent
#257 open draft — Port durable tenant-scoped AI credit reservations to current foundation
#253 open draft — Add executable webhook receiver HMAC and replay-protection tests
#255 open draft — Fix webhook 204 success response test fixture
#172 open draft — Add Cashfree AI credit top-up orders and purchased-credit grants
#169 open draft — Add Worker-native FIFO purchased/admin AI credit allocation and adjustments
#197 open draft — Add owner-managed tenant and candidate AI consent lifecycle
#157 open draft — Register Worker-native Gemini generation with durable plan-versioned AI credits
#248 open draft — Use durable tenant-scoped reservations for Node AI generation
#249 open draft — Recheck active owner membership on Public API integration reads
#247 open draft — Reject conflicting duplicate Candidate Submission imports
#243 open draft — Reconcile Data Migration Worker integration with current Platform Foundation
#240 open draft — Integrate tenant-scoped Data Migration into current Cloudflare Worker foundation
#230 open draft — Make Node AI credit reservations durable and Cashfree sandbox-only
#242 open draft — Normalize recruiter/vendor ownership and tenant assignments
#241 open draft — Add precise recruiter and vendor lifecycle webhooks
#231 open draft — Block production Cashfree access from the Node API fallback
#239 open draft — Reject service keys and conflicting submission IDs in data exports
#229 open draft — Integrate tenant-scoped Data Migration into the main-based Worker
#238 open draft — Add transactional invoice and adjustment webhooks
#236 open draft — Normalize invoice, adjustment, and collection follow-up persistence
#237 open draft — Verify isolated Preview tenant routing for Data Migration
#234 open draft — Add transactional payment receipt and void webhooks
#235 open draft — Restrict private attachment payloads to the root document field
#232 open draft — Add bounded Public API invoice and collection detail reads
#233 open draft — Allow custom field mapping for client recruiter ownership
#227 open draft — Add normalized agreement detail and transactional lifecycle webhooks
#224 open draft — Add normalized placement detail API and transactional lifecycle webhooks
#226 open draft — Validate AI credit ledger calendar months and safe limits
#225 open draft — Preserve recruiter ownership relationships in portable data migration
#223 open draft — Preserve original CSV and XLSX source rows in migration errors
#222 open draft — Add normalized Submission detail and transactional pipeline webhooks
#194 open draft — Add tenant-scoped data migration jobs to Admin Integrations
#221 open draft — Make candidate submissions a first-class portable data entity
#219 open draft — Add normalized Public API interview detail and transactional webhook events
#220 open draft — Reject ambiguous XML markup in XLSX data migration imports
#217 open draft — Route Public API v1 candidate detail through the bounded tenant registry RPC
#218 open draft — Reject malformed XLSX row and cell references
#216 open draft — Enforce CSV and XLSX tabular bounds symmetrically
#215 open draft — Route Public API v1 requirement detail through the bounded tenant registry RPC
- Fresh closed PR search returned 32 records (API request cap 100); this is also bounded and not exhaustive. First 25 returned:
#314 closed closed/unmerged — Sync latest main handoff into RecruitOS consolidation
#313 closed merged 2026-12-11T11:20:35Z — Phase 0: RecruitOS baseline and phased development plan
#17 closed merged 2026-11-24T12:05:55Z — Add gated Worker-native workspace API
#18 closed merged 2026-11-24T12:12:30Z — Add Worker team, role and audit APIs with atomic user updates
#19 closed merged 2026-11-24T12:15:46Z — Add gated Worker-native agency settings API
#14 closed merged 2026-11-24T11:48:38Z — Add legacy-compatible Worker password authentication primitives
#15 closed merged 2026-11-24T11:58:01Z — Migrate RecruitOS authentication and atomic owner setup to Cloudflare
#16 closed merged 2026-11-24T12:03:07Z — Wire encrypted private document API into Cloudflare Worker
#13 closed merged 2026-11-24T09:43:16Z — Migrate auth session reads and logout to Cloudflare Worker
#275 closed merged 2026-11-29T15:07:01Z — Reject invalid Public API list queries before tenant reads
#245 closed merged 2026-11-29T05:39:20Z — Integrate Public API v1 and webhooks into canonical Worker
#246 closed closed/unmerged — Combine tenant-scoped Data Migration with canonical Public API Worker routes
#254 closed merged 2026-11-29T06:28:14Z — Reject signed data archives across Preview and Production boundaries
#283 closed closed/unmerged — Billing Preview: show proposed plans while publication is pending
#60 closed closed/unmerged — Disconnect Wrangler Preview from production Supabase
#63 closed closed/unmerged — Fail closed when enabled Worker routes lack runtime configuration
#261 closed closed/unmerged — Port API & Webhooks Admin UI to latest canonical Worker branch
#258 closed closed/unmerged — Add owner-only Admin API and Webhooks management UI
#228 closed closed/unmerged — Integrate tenant-scoped Data Migration into the main-based Worker
#134 closed closed/unmerged — Add Google Gemini provider to RecruitOS AI Assistant
#117 closed closed/unmerged — Add durable, tenant-scoped AI credit reservations
#35 closed closed/unmerged — Require audited offer documents before placement joining
#11 closed merged 2026-11-24T09:38:19Z — Add Cloudflare-compatible encrypted private document storage
#12 closed merged 2026-11-24T09:39:48Z — Add tenant-scoped durable Worker sessions
#10 closed merged 2026-11-24T09:29:45Z — feat: add Worker-native tenant-scoped Supabase store adapter
- Search metadata does not expose authoritative head/base refs or merge commit SHAs in this connector response. Therefore PR-to-branch dependency graph and exact merge ancestry are still blocked. Existing #313 merged and #314 closed-unmerged entries are corroborated by the earlier PR records in this handoff, but this search snapshot alone does not provide merge SHA.

### Integration comparison
- Fresh compare `main...`codex/recruitos-clean-consolidation-20261129`: 205 ahead / 1 behind; status diverged; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`. The branch is divergent; preserve both histories and do not merge/reset automatically.

### Classification / next action
- **Merged:** #313 (prior direct PR record says merged 2026-12-11; retain its ancestry; obtain merge SHA from direct PR metadata before final map sign-off).
- **Closed unmerged:** #314 (prior direct PR record says closed without merge; its main-to-integration sync is not considered integrated).
- **Pending:** the bounded fresh open results above; all remain unmerged in this search snapshot. Billing/Cashfree dependency stack (#299–#312 and #286–#295) must be reviewed parent-first; do not retarget/merge by title alone.
- **Duplicate candidates only:** AI credit reservation variants, Worker AI billing r1/r2/main variants, Cashfree refund evidence/registry variants, and migration current/main variants. No duplicate is proven without branch heads, commit ancestry and patch/blob equality.
- **Safe-to-clean:** none proven.
- No PR/branch/ref mutation, Actions rerun, database operation, payment, deployment or secret operation was performed. The CI-fix task owns test/build/lint and verified CI blockers; this inventory task does not duplicate those changes.


## Branch/PR automation refresh — 2026-12-11 22:01 IST

- Fresh comparison against `main`: `codex/recruitos-clean-consolidation-20261129` is **207 commits ahead / 1 behind**, status `diverged`, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. The comparison reports 198 changed files. Preserve both histories; do not reset or merge automatically.
- Branch-name pagination was resumed from the prior durable inventory rather than restarted: pages returned 100 (cursor `MTAw`), 100 (cursor `MjAw`), and 30 (cursor `MzMw`). A final request using cursor `MzMw` is required to confirm terminal pagination; this run received 30 entries and cursor `MzMw`, so the terminal empty-page check is still pending. The earlier 330-name snapshot remains the latest completed terminal inventory. Search results contain branch names only, not HEAD SHAs.
- Fresh PR search: 100 open records returned (connector topn cap; therefore open inventory is incomplete) and 32 closed records returned. Search result metadata did not expose authoritative head/base refs, merge commit SHAs, or pagination cursor. Do not infer complete PR count from these bounded results. #313 remains previously verified merged; #314 remains previously verified closed-unmerged. #282 remains a draft candidate-intake PR in the prior direct metadata record.
- Exact branch HEAD SHA inventory, complete PR head/base mapping, unique-commit/patch-equivalence analysis and safe-to-clean classification remain blocked by the available connector's branch-search and PR-search response fields. No duplicate or safe-to-clean branch is proven.
- Migration and billing source/test validation belongs to the separate CI-fix workstream; this inventory run did not change those files or rerun CI.
- No branch/PR mutation, deployment, database write/migration, payment action, secret operation or branch deletion was performed.


## Branch/PR automation — 2026-12-11 22:30 IST (direct metadata refresh)

### Integration reference
- Fresh compare `main...codex/recruitos-clean-consolidation-20261129`: **209 ahead / 1 behind**, status diverged; main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. This supersedes prior 207/205/203 snapshots. Do not reset, force-update, or merge automatically.

### Directly fetched PR metadata (2026-12-11 22:30 IST)
| PR | State | Base | Head | Decision |
|---|---|---|---|---|
| #282 | Open, Draft, mergeable=false | integration at `cd1b014badfa050fdf91e8ed2acec613d41e069b` | candidate-intake at `92e718340e5b4075ac7ce3d55d554f689cd0189c` | Pending; base SHA is stale vs current integration, keep draft |
| #306 | Open, Draft, mergeable=true | #305 refund billing UI branch at `9568ec6fe90c2487f48415f901c6009f7d85a81f` | terminal-source guard at `b9bbe0d5aca93e196c193b6b35823f09a056fa2c` | Pending, stacked dependency |
| #308 | Open, Draft, mergeable=true | main at merge-base `b714c7a6840ca05a1760b106e3437d2c2667beba` | billing PostgreSQL verifier at `c18cbf3e16a6cc2264f60f89c87aeb458ead3b5d` | Independent workflow candidate; no current-head run found in prior check |
| #309 | Open, Draft, mergeable=true | #306 head branch at `b9bbe0d5aca93e196c193b6b35823f09a056fa2c` | Preview shared-DB write guard at `18cce8a8449691bb5e17ce5436ea025ac7a91e8a` | Stacked on #306; do not retarget independently |
| #310 | Open, Draft, mergeable=true | integration at `e854cf5a5f0448aee8ad3c26fa71ecbabe345e99` | client inactive status at `4633308cce36c3779c2094a149ebe9de3cdb34c2` | Independent candidate, but base SHA stale; rebase/CI evidence needed |
| #311 | Open, Draft, mergeable=true | integration at `e854cf5a5f0448aee8ad3c26fa71ecbabe345e99` | safe TAT deadline at `839fdcc87f62576a886421ff5445f8e512f57d00` | Independent candidate, but base SHA stale; rebase/CI evidence needed |
| #312 | Open, Draft, mergeable=true | #306 head branch at `b9bbe0d5aca93e196c193b6b35823f09a056fa2c` | raw-body signature tests at `2dc0cdfad2740321e60e5c30e3bfa94c288ec945` | Stacked on #306; preserve ancestry |
| #313 | Closed, merged | integration | merged head `f3b03e304faf8a1d9485cf11dfaebd402b3e40b9` | Merged 2026-12-11; retain ancestry |
| #314 | Closed, not merged | integration | main `c2c47cbd062e3427bb21c05bebce2554c35290d6` | Closed-unmerged documentation sync; not integrated |

### Classification
- **Merged:** #313 (direct metadata confirms merged); do not count #314.
- **Pending:** #282, #306, #308, #309, #310, #311, #312.
- **Dependency-blocked:** #309 and #312 depend on #306; #306 depends on #305. #282/#310/#311 have base SHAs older than current integration.
- **Duplicate:** none proven. Candidate families still require branch-head SHA/patch/unique-commit comparison.
- **Safe-to-clean:** none proven.
- The current PR search endpoint is not exhaustive; the above is a directly fetched priority subset, not the full PR inventory. Branch search returns names only, not per-branch HEAD SHA. No cleanup decision is authorized from names alone.
- No branch/PR/ref mutation, CI rerun, DB write/migration, payment, deployment or secret operation performed.


## Branch/PR automation refresh — 2026-12-11 23:00 IST

### Fresh integration comparison
- Re-ran GitHub compare for `main...${branch}`: **211 commits ahead / 1 behind**, status `diverged`; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`. This supersedes prior 207/209 counts. Do not reset, force-update, or merge automatically.

### Branch pagination continuation
- Resumed from the durable cursor rather than restarting: cursor `MTAw` returned 100 (next `MjAw`); `MjAw` returned 100 (next `MzAw`); `MzAw` returned 30 (next `MzMw`); final request with `MzMw` returned **0 branches and null cursor**. This confirms the saved 330-name inventory is terminal for the unfiltered branch search at this run.
- The connector returns branch names only, not branch HEAD SHAs. Exact branch HEAD/ancestry and unique-commit comparison remain unavailable through this search surface; do not claim those audits complete.

### Fresh PR search snapshot
- Fresh repository-scoped PR search returned 100 mixed-state records, including open and closed PRs. The endpoint response exposed titles, states, draft flags and URLs, but did not provide pagination metadata or authoritative head/base refs/SHAs/merge SHAs for the complete result set. This is a bounded snapshot, not an exhaustive PR inventory.
- Direct metadata captured in the prior durable handoff remains the strongest evidence for priority PRs: #313 merged; #314 closed-unmerged; #282, #306, #308, #309, #310, #311, #312 open/draft. #306 is stacked on #305; #309 and #312 are stacked on #306. #282/#310/#311 have stale integration base SHAs in the prior direct snapshot and require revalidation before merge.
- Current search additionally surfaces core PRs #285 (reporting/dashboard), #288 (document persistence), #297 (issued-invoice eligibility), #298 (interview requirement linking), and #310 (client inactive status) as open/draft. Search listing alone is not merge/CI approval.

### Classification and ownership
- Merged: #313 confirmed in prior direct metadata; retain its ancestry.
- Closed unmerged: #314 confirmed in prior direct metadata; not part of integration ancestry.
- Pending: open PRs; prioritize #282 and core-module fixes, but do not merge without exact current head/base, dependency and CI evidence.
- Blocked/stacked: #306 -> #305; #309 and #312 -> #306. Other stale-base PRs require rebase/base refresh and exact-head checks.
- Duplicate branches: no duplicates proven. Similar names are candidates only until exact commits/patches are compared.
- Safe-to-clean: **none approved**. Preserve main, development, backups and all branch refs.

### Coordination boundary
- This workstream owns branch/PR inventory, dependency mapping, duplicate detection and cleanup decisions. CI blocker fixes and integration validation remain assigned to the separate CI-fix workstream; no CI rerun or source change was made here.
- No PR/ref/branch mutation, deployment, database write/migration, payment action, secret operation or branch deletion was performed.
## Branch inventory automation — 2026-12-11 23:30 IST

- Fresh compare `main...codex/recruitos-clean-consolidation-20261129`: **213 ahead / 1 behind**, status diverged. Main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. This supersedes earlier 211/209/207 snapshots. Integration HEAD was not mutated.
- Resumed from the saved branch cursor: terminal page had 0 results and null cursor after 100 + 100 + 30. Confirmed **330 branch names** in that unfiltered search. The endpoint exposes names only, not exact branch HEAD SHAs; unique-commit/patch equivalence remains incomplete.
- Fresh repository-scoped PR search (`state=all`, sorted updated) returned 100 mixed-state records. The connector exposes no pagination cursor and this is not exhaustive. Newly visible open items include Billing Preview plan publication, reporting/dashboard regression coverage, malformed requirement TAT dates, client inactive-status editing, consolidation inventory, Cashfree webhook fail-closed, candidate CV intake, Preview shared-DB write guard, private document persistence, refund terminal outcome, disposable billing PostgreSQL verifier, issued-invoice Collections eligibility, interview requirement linking, refund tax projections, dual-owner refund controls, Cashfree refund reconciliation, subscription tax snapshot, AI consent-gated CV matching and billing/Worker integration ports. Search listing alone does not prove PR numbers, exact base/head SHAs, mergeability or CI.
- Strongest direct priority-PR metadata retained from the earlier exact fetch: #313 merged; #314 closed without merge; #282/#306/#308/#309/#310/#311/#312 open/draft. Dependency stack: #305 -> #306 -> (#309, #312). #282/#310/#311 had stale integration base SHAs at that direct fetch and require current-head refresh before any merge. Treat this as prior direct evidence, not a fresh re-fetch in this run.
- Classification: merged #313; closed-unmerged #314; pending open PRs; dependency-blocked #306/#309/#312 stack and stale-base candidates; duplicate confirmed none; safe-to-clean branches none. No branch is eligible for deletion from name-only evidence.
- Ownership: inventory/dependency/duplicate/cleanup only. CI blocker fixes, migration/test changes and integration test validation remain with the separate CI-fix workstream. No CI rerun, branch/PR mutation, deployment, DB write/migration, payment action, secret operation or deletion performed.


## Automation refresh — 2026-12-12 00:04 IST

Repository-scoped refresh from the existing integration branch; no new branch or PR created.

- Fresh compare against main: **215 commits ahead / 1 behind**, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; main SHA observed: `c2c47cbd062e3427bb21c05bebce2554c35290d6`. The integration branch is diverged; do not reset or force-update.
- Branch-name pagination resumed from prior cursor: first page returned 100 names and continuation cursor `MTAw`. This confirms the previous 330-name snapshot is not a current full refresh; exact branch-head SHAs remain unavailable from this search result shape. Do not infer deletion eligibility.
- Fresh PR search: open query returned 100 records (bounded result); closed query returned 32. The connector response does not expose a complete pagination cursor for PR search. Treat these as query snapshots, not an exhaustive current PR census.
- Fresh closed records include merged baseline PRs and closed-unmerged items. PR #313 is not in this bounded current result excerpt; preserve prior verified merged evidence but re-fetch exact metadata before any decision. A closed item titled “Sync latest main handoff into RecruitOS consolidation” is closed without a merged timestamp in this result; do not call it merged.
- Fresh open records confirm Candidate Intake, document persistence, Preview write guard, Collections invoice eligibility, interview requirement linking, Cashfree webhook hardening, disposable PostgreSQL verification and reporting/dashboard regression work remain represented as open items. Search results did not include numeric PR identifiers in the normalized payload; do not assign numbers based on ordering.
- No PR retarget/merge/close, branch deletion, production operation, migration execution, payment action, or deployment performed.

### Classification at this refresh

- **Merged:** only PRs with explicit `merged_at` evidence in fetched records; preserve existing merged baseline.
- **Pending:** current open PR search results; 100-result cap means more may exist.
- **Closed, unmerged:** closed records with no `merged_at`; preserve their heads until unique-code audit.
- **Duplicate candidates:** similarly named AI-credit reservation, Worker billing/data-migration, Cashfree refund/webhook and candidate-registry branch families. These are candidates only; no patch-equivalence proof yet.
- **Confirmed duplicate branches:** none established.
- **Safe-to-clean:** none approved. Exact branch HEAD SHA, PR ancestry, unique commits, and backup references must be reconciled first.

### Evidence limitation / next action

The branch search tool returns branch names only (no object SHA); this run returned 100 names with cursor `MTAw`. PR search returned bounded result arrays without a continuation token. Obtain exact refs and exhaustive PR pagination through a GitHub endpoint/tool that exposes them before claiming a verified commit-level branch map. Continue from this snapshot rather than restarting prior name inventory.


## Automation refresh — 2026-12-12 00:27 IST

### Fresh integration comparison
- GitHub compare `main...${branch}`: **217 ahead / 1 behind**, status `diverged`; main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. This supersedes the 215-ahead snapshot. No reset/force-update/merge is safe from this comparison alone.
- Compare `development...${branch}` was also fetched; its file list is large and confirms substantial overlapping application, Worker and migration paths. Do not merge either integration direction without commit-level reconciliation.

### Fresh complete branch-name pagination
- Continued the saved unfiltered branch search cursor: page 2 = 100 (next `MjAw`), page 3 = 100 (next `MzAw`), page 4 = 30 (next `MzMw`), terminal page = 0 and null cursor.
- Combined with page 1 = 100, this confirms **330 branch names** in this unfiltered search snapshot. Names include `main`, `development`, `fix/demo-e2e-findings-2026-11-26` and 327 `codex/*` branches.
- Connector returns names only, not branch HEAD SHAs. Thus the 330-name inventory is complete, but commit ancestry, unique-code preservation and safe deletion remain unverified.

### Fresh PR search snapshot
- Repository-scoped `state=all`, sorted by updated, returned 100 records. The search tool exposes no pagination cursor; this is a bounded snapshot, not the full PR inventory.
- Explicit state evidence in returned records: #313 merged (merged_at 2026-12-11T11:20:35Z); #314 closed without merged_at; #17, #18, #19, #14, #15, #16, #13, #275, #245, #254 are merged; #246 closed without merged_at. Do not count closed-unmerged PRs as integrated.
- Open/draft records include #284 billing preview proposed plans, #285 reporting/dashboard regression coverage, #311 requirement TAT, #310 inactive client status, #115 consolidation inventory, #312 Cashfree webhook verification, #282 candidate intake, #309 Preview write guard, #288 document persistence, #306 refund terminal outcome, #308 disposable billing PostgreSQL verifier, #297 Collections issued-invoice eligibility, #298 interview requirement linking, #307 refund tax projections, #304/#305/#303/#302/#299/#300/#301 Cashfree refund and reconciliation, #296 consent-gated CV matching, #295/#292/#293/#289/#290/#291/#287/#286 billing/plan registry work, and additional Worker/AI-credit/Cashfree branches listed in the search response.
- Strongest previously direct-fetched dependency evidence remains: #305 -> #306 -> (#309, #312). Do not retarget children independently. #282/#310/#311 require fresh direct base/head SHA verification before integration.

### Classification
- **Merged:** PRs with explicit `merged_at` in the fresh search subset, including #313 and the listed historical merged PRs.
- **Closed, unmerged:** #314 and #246 among the returned records.
- **Pending:** open PRs above; the 100-result cap means further open PRs may exist.
- **Blocked/stacked:** #306 depends on #305; #309 and #312 depend on #306. Other PRs need direct current head/base SHA, changed-file and CI checks.
- **Confirmed duplicates:** none established by exact patch/commit equivalence.
- **Safe-to-clean:** none proven; preserve main, development, backup refs and every unclassified branch.

### Evidence limitations and ownership
- Search PR records do not expose complete head/base refs or pagination; branch search does not expose branch HEAD SHAs. No exact branch-to-PR ancestry matrix can honestly be claimed from these endpoints.
- This automation owns inventory/dependency/duplicate/cleanup decisions. Migration/test fixes and integration validation remain with the separate CI-fix task; no source changes or CI reruns were made here.
- No PR/branch mutation, deployment, database write/migration, payment action or secret operation occurred.


## Branch/PR automation — 2026-12-12 01:02 IST (fresh continuation)

- Continued from the existing integration branch and the saved cursor; did not restart the inventory. Fresh unfiltered branch pagination: first page 100 (cursor MTAw), then 100 (cursor MjAw), 100 (cursor MzAw), 30 (cursor MzMw), then 0 (cursor null). Total = 330 branch names. The current result confirms the prior 330-name snapshot; exact HEAD SHAs remain unavailable from the branch-search response.
- Fresh comparison request against main returned: status=diverged, ahead_by=219, behind_by=1, merge_base=b714c7a6840ca05a1760b106e3437d2c2667beba, head=codex/recruitos-clean-consolidation-20261129, base=main. Treat these returned values as the current comparison evidence.
- Refreshed branch map and handoff from the integration branch before appending this record. PR search remains bounded at 100 records with no continuation cursor exposed; the earlier 313-record count is not independently revalidated as exhaustive. Use the existing direct PR evidence and dependency #305 -> #306 -> (#309, #312) without broadening claims.
- Classification remains: merged only where merged_at was explicitly returned; closed-unmerged separately; open PRs pending; #306/#309/#312 stacked as above; no confirmed duplicate branches; no safe-to-clean branches. Similar names are candidates only.
- Inventory/decision ownership remains here; the other RecruitOS task owns CI fixes and integration validation. No source changes, test runs, CI reruns, PR/ref mutations, deployments, database writes/migrations, payment actions, or secret changes in this run.


## Branch/PR inventory refresh — 2026-12-12 01:32 IST

### Integration reference
- Fresh compare `main...codex/recruitos-clean-consolidation-20261129`: status **diverged**, **221 ahead / 1 behind**; main/base SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`, integration head `codex/recruitos-clean-consolidation-20261129`, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. This is the current verified comparison. Preserve divergence; no reset/force update.

### Direct PR metadata inventory (latest-updated 100-record slice)
- Used the repository's paginating recent-PR listing with limit 100, not the bounded search endpoint. It returned 100 PR records; this is a recent slice, not proof that the repository has only 100 PRs.
- Direct records include explicit number, title, state, merged flag/timestamp, base branch/SHA, head branch/SHA, draft and mergeable fields. Examples and exact dependency chain:
  - #313 **merged** at 2026-12-11T11:20:35Z; #314 **closed, not merged**.
  - #312 open/draft: base #306 head `b9bbe0d5aca93e196c193b6b35823f09a056fa2c`; head `2dc0cdfad2740321e60e5c30e3bfa94c288ec945`.
  - #309 open/draft: same #306 base SHA `b9bbe0d5aca93e196c193b6b35823f09a056fa2c`; head `18cce8a8449691bb5e17ce5436ea025ac7a91e8a`.
  - #306 open/draft: base #305 head `9568ec6fe90c2487f48415f901c6009f7d85a81f`; head `b9bbe0d5aca93e196c193b6b35823f09a056fa2c`.
  - #305 open/draft: base #304 head `674df50a92e6a34de60c21955b77fdeda0f20cd7`; head `9568ec6fe90c2487f48415f901c6009f7d85a81f`.
  - #304 -> #303 -> #302 -> #301 -> #300 -> #299 form the earlier Cashfree evidence/reconciliation chain (each child's base SHA matches its parent's head SHA in returned metadata).
  - #308 is open/draft, independently based on `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba`; head `c18cbf3e16a6cc2264f60f89c87aeb458ead3b5d`.
  - #282, #284, #285, #288, #297, #298, #310, #311 and the billing/AI/Cashfree PRs #286–#307 are present in the returned open set. #282/#284/#285/#288/#297/#298/#310/#311 have exact refs in the fetched record; review them individually before any retarget/merge.
  - Other explicitly merged PRs in the returned slice: #17, #18, #19, #14, #15, #16, #13, #275, #245, #254. Closed-unmerged examples: #246 and #314.
- This is materially better than title-only search: 100 PR records now carry direct base/head refs. It is still not an exhaustive all-time PR census; do not invent a total count.

### Exact-head CI evidence checked
- Queried combined commit status for #306 head `b9bbe0d5aca93e196c193b6b35823f09a056fa2c`, #308 head `c18cbf3e16a6cc2264f60f89c87aeb458ead3b5d`, #309 head `18cce8a8449691bb5e17ce5436ea025ac7a91e8a`, and #312 head `2dc0cdfad2740321e60e5c30e3bfa94c288ec945`. Results are recorded as returned by GitHub; absence of a status entry is not a pass and PR mergeable=true is not CI approval.

### Branch inventory and classification
- Previously completed unfiltered branch pagination: 330 names (327 `codex/*` plus `main`, `development`, and `fix/demo-e2e-findings-2026-11-26`). The branch-search response has names only; exact branch head SHAs are still not available from this endpoint.
- **Merged:** only PRs with explicit `merged=true` / `merged_at` in returned metadata (list above).
- **Closed, unmerged:** #246 and #314 among the returned records; do not count as integrated.
- **Pending:** returned open PRs, including #282, #284–#312.
- **Dependency-blocked/stacked:** #296→#299→#300→#301→#302→#303→#304→#305→#306, with #307 also based on #305; #309 and #312 both based on #306. Do not retarget/merge children independently.
- **Duplicate confirmed:** none. AI-credit, Worker billing, Cashfree and migration branch families remain candidates until exact branch refs/patches/unique commits are compared.
- **Safe-to-clean:** none proven. Preserve main, development, backup branches and rollback refs.

### Ownership and safety
- This task owns branch/PR inventory, dependency mapping, duplicate detection and cleanup decisions. The separate RecruitOS task owns CI blocker fixes and integration-branch test validation; no source/test fix was duplicated here.
- No PR/base/ref mutation, branch deletion, CI rerun, production deployment, DB write/migration, payment action or secret operation was performed.


## Branch/PR inventory automation — 2026-12-12 01:59 IST

### Fresh integration comparison
- GitHub compare `main...codex/recruitos-clean-consolidation-20261129" reports status `diverged`, ahead_by=225, behind_by=1; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`.
- This supersedes the prior handoff's 221-ahead observation. Do not infer an exact integration HEAD SHA from compare output; the compare response did not return it.

### Fresh PR snapshot and dependency evidence
- Repository-scoped PR search returned 100 most recently updated records. This is a bounded recent slice, not a complete all-time PR census; no cursor was supplied by this search operation.
- Search results identify the current open work areas: Candidate CV intake (#282), Preview DB write guard (#309), document persistence (#288), Collections issued-invoice eligibility (#297), interview requirement linking (#298), refund stack (#296–#307/#306/#309/#312), reporting/dashboard regressions, requirement TAT and CRM inactive status. Re-fetch individual PR metadata/diffs before any state change.
- Existing recorded direct-ref chain remains: #296 → #299 → #300 → #301 → #302 → #303 → #304 → #305 → #306; #307 also bases on #305; #309 and #312 base on #306. #308 is a separate disposable PostgreSQL verifier based on main. These dependency assertions are inherited from the previous exact head/base SHA inspection; refresh them before retarget/merge.
- Merged PRs in the previously retrieved records include #313, #17, #18, #19, #14, #15, #16, #13, #275, #245 and #254. Closed-unmerged examples include #314 and #246. Do not treat closed-unmerged work as integrated.

### Branch inventory limits
- Complete prior branch-name pagination remains 330 names (327 codex/* plus main, development, and fix/demo-e2e-findings-2026-11-26). Fresh pagination has now restarted at 100 names with cursor `MTAw`; continue from that cursor rather than restarting.
- Branch search returns names only, not branch HEAD SHAs. The exact 330-ref SHA/ancestry audit therefore remains blocked on an endpoint that enumerates refs with object SHAs (or an equivalent repository Git refs API).
- Confirmed duplicate branches: none. Duplicate candidates: AI-credit reservations, Worker billing, Cashfree refund/webhook and data-migration families. Safe-to-clean branches: none approved.

### Ownership and safety
- This workstream owns inventory, dependency mapping, duplicate detection and cleanup decisions. The other RecruitOS workstream owns CI fixes and integration validation.
- No PR retarget/merge/close, branch deletion, CI rerun, production deployment, database write/migration, live payment action or secret operation was performed.


## Automation verification — 2026-12-12 02:35 IST

### Repository and integration ref
- Repository metadata confirms public repository `recruitosapp-collab/RecruitOS`, default branch `main`; connected account has admin/maintain/push permissions.
- Fresh compare `main...codex/recruitos-clean-consolidation-20261129`: diverged, **227 ahead / 1 behind**. Main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Compare lists broad runtime, worker, migration, workflow and docs changes; this is not a docs-only branch. Preserve its rollback history; do not reset or merge into main automatically.

### Branch names
- Re-ran the unfiltered branch search and exhausted pagination: 100 + 100 + 100 + 30 + 0; terminal cursor null. **330 branch names** confirmed: 327 `codex/*`, plus `development`, `fix/demo-e2e-findings-2026-11-26`, and `main`.
- The branch-search connector returns names only, not object SHAs. Therefore this is a complete name inventory, not an exact-ref SHA/ancestry inventory. No branch can be certified duplicate or safe-to-delete from this response.

### Direct PR metadata snapshot (100 most-recent PR records; not all-time exhaustive)
The following exact head/base refs and SHAs were freshly returned:
- #313 merged 2026-12-11; head `codex/recruitos-phase0-baseline-20261205` at `f3b03e304faf8a1d9485cf11dfaebd402b3e40b9`; base integration at `cd1b014badfa050fdf91e8ed2acec613d41e069b`. Connector response did not provide a merge commit SHA; merged_at/state establish merged status.
- #314 closed unmerged; head `main` at `c2c47cbd062e3427bb21c05bebce2554c35290d6`; base integration at `e854cf5a5f0448aee8ad3c26fa71ecbabe345e99`. Do not count as integrated.
- #282 open/Draft, non-mergeable; head `codex/candidate-intake-cv-bulk-281` `92e718340e5b4075ac7ce3d55d554f689cd0189c`; base integration `cd1b014badfa050fdf91e8ed2acec613d41e069b`.
- #296 open/Draft; head local AI consent matching `213a091963a38bccda174804e586a0ae304db844`; base node AI credit reservations `1fc437c1241beaef879b36812bbb5f39a352e031`.
- #299 open/Draft; head Cashfree refund webhook reconciliation `bbd686f57414677e79224112578f47ac83ba113e`; base #296 head `213a091963a38bccda174804e586a0ae304db844`.
- #300 head refund evidence read `e26f497050a015421253caf7fe148d9a66b2b738`, base #299 head `bbd686f57414677e79224112578f47ac83ba113e`.
- #301 head subscription tax snapshot `eb296ab1ec1605b6a2388ee08f07267d657c3067`, base #300 head `e26f497050a015421253caf7fe148d9a66b2b738`.
- #302 head payment evidence read `213ef50a501b296c0d5862cfa64f4d71e3047491`, base #301 head `eb296ab1ec1605b6a2388ee08f07267d657c3067`.
- #303 head dual-control `739577a4f62441b26a4b53a86f0efc85770f85c1`, base #302 head `213ef50a501b296c0d5862cfa64f4d71e3047491`.
- #304 head refund initiation `674df50a92e6a34de60c21955b77fdeda0f20cd7`, base #303 head `739577a4f62441b26a4b53a86f0efc85770f85c1`.
- #305 head refund billing UI `9568ec6fe90c2487f48415f901c6009f7d85a81f`, base #304 head `674df50a92e6a34de60c21955b77fdeda0f20cd7`.
- #306 head terminal source guard `b9bbe0d5aca93e196c193b6b35823f09a056fa2c`, base #305 head `9568ec6fe90c2487f48415f901c6009f7d85a81f`.
- #307 head refund tax review UI `75147116fc09666816ea5d93f2081bce2a5488ff`, base #305 head `9568ec6fe90c2487f48415f901c6009f7d85a81f`.
- #309 head Preview shared-DB write guard `18cce8a8449691bb5e17ce5436ea025ac7a91e8a`, base #306 head `b9bbe0d5aca93e196c193b6b35823f09a056fa2c`.
- #312 head raw-body signature tests `2dc0cdfad2740321e60e5c30e3bfa94c288ec945`, base #306 head `b9bbe0d5aca93e196c193b6b35823f09a056fa2c`.
- #308 is open/Draft, base `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba`, head disposable PostgreSQL verifier `c18cbf3e16a6cc2264f60f89c87aeb458ead3b5d`; separate candidate, but no fresh passing CI was established here.
- #310 open/Draft, head client inactive status `4633308cce36c3779c2094a149ebe9de3cdb34c2`, base integration at `e854cf5a5f0448aee8ad3c26fa71ecbabe345e99`.
- #311 open/Draft, head requirements TAT `839fdcc87f62576a886421ff5445f8e512f57d00`, same older integration base `e854cf5a5f0448aee8ad3c26fa71ecbabe345e99`.

### Dependency conclusions
- Exact SHA equality confirms the stack #296 → #299 → #300 → #301 → #302 → #303 → #304 → #305 → #306. #307 is also based on #305; #309 and #312 are children of #306. These are not independent merge candidates.
- #308 is separate from this stack and targets main; still requires its disposable-DB verifier CI and source review before any merge decision.
- #282, #310 and #311 target an older integration base SHA; do not retarget without reviewing diffs and fresh exact-head CI.
- The previously asserted dependency #305→#306→#309/#312 is valid, but #296–#304 are the additional parent chain now proven by exact SHA matching.

### Classification / safety
- Merged in this fresh slice: #313. Closed unmerged: #314. Pending: #282 and #296–#312 as returned open in this snapshot.
- Confirmed duplicate branches: none. Similar AI-credit, billing, Cashfree and migration branch names remain candidates only; patch equivalence/unique commits have not been established.
- Safe-to-clean branches: none. Exact branch object SHAs are not available from the branch search. Preserve main, development, the demo backup branch and all unclassified refs.
- CI-fix ownership remains with the separate validation workstream. No tests or CI were run here; no PR retarget/merge/close, branch deletion, DB/migration/payment/deployment/secret action was performed.


## Automation reconciliation — 2026-12-12 03:05 IST

### Fresh integration comparison
- GitHub compare of `main` to `codex/recruitos-clean-consolidation-20261129` reports **diverged, 229 ahead / 1 behind**.
- Main SHA: `c2c47cbd062e3427bb21c05bebce2554c35290d6`.
- Merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Do not merge/reset the integration branch automatically. Earlier hourly reports' ahead counts are superseded by this direct compare.

### Fresh PR search snapshot (not exhaustive)
- Repository-scoped open-PR search returned 100 records; closed-PR search returned 32 records. Search response did not provide a continuation cursor, so these are bounded snapshots, not a proven total PR count.
- Open snapshot includes Candidate Intake, document readiness, reporting/dashboard, requirement TAT, CRM inactive status, Collections invoice eligibility, interview requirement linking, disposable PostgreSQL billing verifier, Preview shared-DB write guard, Cashfree webhook validation and the refund stack.
- Closed snapshot includes the Phase 0 baseline and several previously integrated Worker/API/data-migration changes. Search result titles/states alone do not prove merge status for every closed item; fetch individual PR metadata before classifying a closed PR as merged or unmerged.

### Corrected evidence boundaries
- The current compare lists 100+ changed files, including the migration collision marker and later numbered migrations, plus migration uniqueness tests. This establishes source-tree contents only; it does not prove a real database replay or Production migration-history reconciliation.
- No test, CI workflow, build or lint was executed in this inventory run. The billing date-fixture correction remains source-level evidence only until the separate validation workstream reports an exact-head passing run.
- Branch-search API exposes branch names but not branch object SHAs. The previously recorded 330-name pagination is a name inventory, not a SHA/ancestry audit. Do not certify duplicates or safe-to-delete refs from names alone.
- Exact parent/child PR head/base SHA relationships already recorded above remain the dependency evidence; do not retarget or merge that stack without fresh diff and CI review.

### Decisions
- Preserve `main`, `development`, the consolidation branch and all backup/rollback refs.
- Confirmed duplicate branches: none established. Duplicate candidates remain unproven.
- Safe-to-clean branches: none approved.
- No PR state/base mutation, branch deletion, code merge, test execution, database/migration/payment/deployment/secret action occurred in this run.


## Branch/PR automation refresh — 2026-12-12 03:30 IST

### Fresh integration comparisons
- `main...codex/recruitos-clean-consolidation-20261129`: **diverged, 231 ahead / 1 behind**. Main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- `development...codex/recruitos-clean-consolidation-20261129`: **diverged, 231 ahead / 48 behind**. Development SHA `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; merge base is the same `b714c7a...`. This is not a safe direct merge/reset relationship. Preserve both refs.
- Compare lists broad Worker, billing, migration, workflow, tenant and docs changes; the consolidation branch is not a documentation-only branch.

### Branch names
- Resumed the saved unfiltered branch cursor and exhausted pages: 100 + 100 + 30 + terminal 0; combined with first page 100, total **330 names** (327 `codex/*`, plus `development`, `fix/demo-e2e-findings-2026-11-26`, `main`).
- Branch search exposes names only, not ref object SHAs. Exact 330-ref SHA/ancestry and unique-commit comparison remain unavailable from this endpoint. Do not certify duplicate or safe-to-delete branches from name similarity.

### PR and CI evidence
- Fresh repository-scoped search returned 100 most recently updated PR records, without a continuation cursor; this is a bounded recent slice, not an exhaustive all-time PR inventory.
- Direct metadata already recorded above remains the strongest dependency evidence: #313 merged; #314 closed unmerged; #296 → #299 → #300 → #301 → #302 → #303 → #304 → #305 → #306; #307 also bases on #305; #309 and #312 base on #306; #308 is the separate main-based disposable PostgreSQL verifier.
- Fresh PR search content for #311 reports its exact historical CI run #46885755317 had 884/886 tests passing, with two failures: duplicate migration prefix `20261130100000` and billing entitlement expected 3/actual 0. This is historical evidence attached to that PR, not proof of current integration-head status. The integration compare shows migration-collision marker/renumbering files and uniqueness tests, but no migration replay or current full-suite CI was executed by this inventory task.
- Separate CI-validation workstream owns fixing and verifying those two blockers. Do not duplicate its source changes or claim the fix passed without current-head evidence.

### Classification and safety
- Merged: #313 and the other individually verified merged PRs already listed in the prior evidence. Closed unmerged: #314 (and #246 from prior direct metadata). Open PRs remain pending unless individually proven merged.
- Stacked/dependency-blocked: #296–#306 chain and child PRs #307/#309/#312; #308 remains a separate verifier requiring its own disposable-DB CI evidence.
- Confirmed duplicate branches: none. Duplicate candidates remain AI-credit reservation, billing registry/worker migration, Cashfree and data-migration families pending exact ref SHA and patch-equivalence evidence.
- Safe-to-clean branches: none approved. Preserve `main`, `development`, consolidation, demo backup and all unclassified refs.
- No PR retarget/merge/close, branch deletion, CI rerun, database/migration/payment/deployment/secret action occurred in this inventory run.


## Automation reconciliation — 2026-12-12 04:05 IST

### Fresh integration compare (direct GitHub compare)
- `main...codex/recruitos-clean-consolidation-20261129`: **diverged, 233 ahead / 1 behind**; main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- This supersedes the 231-ahead and earlier hourly figures. Do not merge/reset automatically; preserve main, development, integration and backups.
- Compare reports a broad integration delta (Worker/API, billing, Cashfree, data migrations, workflows, tenant isolation, docs and UI), not a docs-only branch.

### Fresh branch pagination
- New page 1 returned 100 names with cursor `MTAw`; page 2 resumed at that cursor and returned 100 with cursor `MjAw`; page 3 resumed at `MjAw` and returned 100 names with cursor `MzAw`.
- Branch search exposes branch names only, not branch object/HEAD SHAs. The historical 330-name pagination is not a commit ancestry or patch-equivalence audit. Exact ref SHA audit remains unverified; no duplicate or safe-to-clean branch is certified.

### PR and migration evidence boundaries
- Fresh open-PR search returned 100 records without a continuation cursor; this is a recent bounded slice, not a complete PR census. Do not infer total PR counts or classify every closed PR from search snippets.
- Exact SHA dependency evidence already recorded for refund stack: #296 → #299 → #300 → #301 → #302 → #303 → #304 → #305 → #306; #307 also bases on #305; #309 and #312 base on #306. #308 is a separate main-based disposable PostgreSQL verifier. Preserve the stack order.
- Current integration compare includes collision marker `20261128120000`, renumbered `20261128121000` and `20261128122000` migrations and `server/migrationVersionUniqueness.test.js`. The test asserts unique 14-digit prefixes across migration filenames. This is source-tree evidence only; no full SQL replay or production migration reconciliation occurred.
- Historical #311 CI run #46885755317 reported 884/886 tests passing, with duplicate prefix `20261130100000` and billing expected 3/actual 0. This is historical PR-body evidence, not a current-head result. CI-fix ownership remains with the separate validation workstream; no tests or CI were run in this inventory run.

### Classification / safety
- Merged: #313 is directly established in prior PR metadata. Closed unmerged: #314 is directly established. Other PRs must be fetched individually before definitive merged/closed classification.
- Pending: open PRs from the bounded search, including the candidate intake, document, reporting, collections, interview, billing verifier and Cashfree work.
- Dependency blocked/stacked: #296–#306 chain and children #307/#309/#312. #308 remains independent but gated on disposable PostgreSQL verification. Older-base PRs require fresh diff and CI before retargeting.
- Confirmed duplicate branches: none. Similar AI credit reservation, billing migration/worker, Cashfree and candidate-registry branch families remain unproven candidates.
- Safe-to-clean branches: none approved. Branch endpoint supplies no HEAD SHAs; preserve main, development, integration, backup and all unclassified refs.
- No PR retarget/merge/close, branch deletion, test/CI rerun, database/migration/payment/deployment/secret action occurred.


## Final pagination and cross-branch reconciliation — 2026-12-12 04:07 IST

- Branch pagination from saved cursor completed: page counts 100 + 100 + 100 + 30 + terminal 0; final cursor null. **330 branch names** confirmed in this pass. This is names-only; no HEAD SHA or ancestry claim.
- Fresh direct compare integration vs main: **233 ahead / 1 behind**, diverged; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; main `c2c47cbd062e3427bb21c05bebce2554c35290d6`.
- Fresh direct compare integration vs development: **235 ahead / 48 behind**, diverged; development `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; same merge base. Do not merge/reset either ref automatically.
- Open PR search is a bounded 100-record recent slice without cursor; not an exhaustive census. Prior exact SHA chain and migration/test evidence remain as recorded above.
- Confirmed duplicates: none. Safe-to-clean refs: none. Keep main, development, consolidation and backup/rollback refs intact.


## Branch/PR automation — 2026-12-12 04:33 IST

- Fresh direct compare: integration `codex/recruitos-clean-consolidation-20261129` vs main: status `diverged`, 237 ahead / 1 behind; main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`, integration head `codex/recruitos-clean-consolidation-20261129`, merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. This supersedes the prior 233/1 snapshot if the returned comparison differs.
- Fresh direct compare vs development: status `diverged`, 237 ahead / 48 behind; development SHA `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`, same merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Fresh unfiltered branch page returned 100 names and continuation cursor `MTAw`. Search response contains branch names only, not ref HEAD SHAs. Existing completed 330-name pagination remains the latest full-name census; this page is a refresh, not a new full census.
- Fresh repository PR search returned 100 recently updated mixed-state records with no pagination cursor. Treat as a bounded recent slice, not exhaustive. It confirms active draft work includes reporting/dashboard (#285), client status (#310), malformed TAT dates (#311), and billing preview (#284); older direct exact-SHA dependency chain remains recorded in the map. Search snippets do not establish current mergeability or CI.
- Decision unchanged: #313 merged and #314 closed-unmerged from prior direct PR evidence; open PRs remain pending; #296→#299→#300→#301→#302→#303→#304→#305→#306 with #307 based on #305 and #309/#312 based on #306 remain stacked until direct current-head metadata/diff/CI reconciliation. #308 is the independent disposable PostgreSQL verifier; do not infer it is ready to merge.
- Confirmed duplicate branches: none. Safe-to-clean branches: none. Exact branch HEAD SHAs/ancestry and full PR pagination remain unavailable from the search operations used; preserve main, development, integration and backups.
- Inventory workstream only. No migration/test/CI execution (owned by the separate validation task), no PR retarget/merge/close, no branch deletion, no database write/migration, payment or deployment.


## Authoritative refresh — 2026-12-12 05:26 IST

Repository: `recruitosapp-collab/RecruitOS`. This section supersedes earlier approximate counts/status notes where they conflict.

### Branch-name inventory
- `search_branches` pagination returned 100 + 100 + 100 + 30 + 0 = **330 branch names**, with terminal cursor null on the final page.
- This verifies names only. The branch-search result schema returns no commit SHA, so a 330-branch HEAD/ancestry/unique-commit audit is **not** verified. No branch is certified safe to delete.

### Consolidation ref comparison
- `codex/recruitos-clean-consolidation-20261129` vs `main`: **239 ahead / 1 behind**, status `diverged`, common base `b714c7a6840ca05a1760b106e3437d2c2667beba`, compare returned 199 changed files.
- Same integration ref vs `development`: **239 ahead / 48 behind**, status `diverged`, same common base, compare returned 199 changed files.
- These counts include documentation commits made on the integration ref; do not reset it or infer it can be merged wholesale.

### PR inventory snapshot
- `get_users_recent_prs_in_repo(state=all, limit=300)` returned 300 PR records: 279 open, 21 closed; among those 21 closed, 10 have a merge timestamp and 11 are closed-unmerged. This is the returned 300-record window, not a proven repository-wide total.
- Direct PR metadata was fetched for #115 and #284–#314 (selected relevant range). Current decisive records:
  - **#313 merged** at 2026-12-11 11:20:35Z; base `codex/recruitos-clean-consolidation-20261129` at `cd1b014badfa050fdf91e8ed2acec613d41e069b`; head `codex/recruitos-phase0-baseline-20261205` at `f3b03e304faf8a1d9485cf11dfaebd402b3e40b9`; merge commit `e854cf5a5f0448aee8ad3c26fa71ecbabe345e99`.
  - **#314 closed, not merged**; it attempted to sync `main` into the integration branch. Do not count as integrated.
  - **#115 remains open** and targets `main`, not the clean-consolidation branch: head `codex/recruitos-consolidation-2026-11-27` at `d3fff523ef4f3a681fb0dfec975b230d3a94681f`, base SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`. It is a separate main-based consolidation candidate with substantial prior selective integrations and deferred dependencies; it is not the same branch as the 2026-11-29 integration branch.
  - **#284 and #285** are open, base integration branch at old base SHA `e854cf5a5f0448aee8ad3c26fa71ecbabe345e99`; heads respectively `b5c3b05480b4a59d97b95ea6f80fad86530f4557` and `0fdf388c4d8d4df3338d6efab6749ccf801cc48b`.
  - **#310 and #311** are open, same integration base SHA `e854cf5a5f0448aee8ad3c26fa71ecbabe345e99`; heads `4633308cce36c3779c2094a149ebe9de3cdb34c2` and `839fdcc87f62576a886421ff5445f8e512f57d00`.
  - **#308** is open and targets `main`; head `c18cbf3e16a6cc2264f60f89c87aeb458ead3b5d`. It is a disposable PostgreSQL verification workflow candidate, not evidence of a passing integration CI run.

### Exact stacked dependency chain
Direct base/head metadata confirms:
- #296 head `213a091963a38bccda174804e586a0ae304db844` → #299 base at that exact SHA.
- #299 head `bbd686f57414677e79224112578f47ac83ba113e` → #300 base at that exact SHA.
- #300 head `e26f497050a015421253caf7fe148d9a66b2b738` → #301 base at that exact SHA.
- #301 head `eb296ab1ec1605b6a2388ee08f07267d657c3067` → #302 base at that exact SHA.
- #302 head `213ef50a501b296c0d5862cfa64f4d71e3047491` → #303 base at that exact SHA.
- #303 head `739577a4f62441b26a4b53a86f0efc85770f85c1` → #304 base at that exact SHA.
- #304 head `674df50a92e6a34de60c21955b77fdeda0f20cd7` → #305 base at that exact SHA.
- #305 head `9568ec6fe90c2487f48415f901c6009f7d85a81f` → #306 base at that exact SHA; #307 also branches from this same #305 head.
- #306 head `b9bbe0d5aca93e196c193b6b35823f09a056fa2c` → #309 and #312 base at that exact SHA.
- All listed PRs #296–#312 remain open at this snapshot. Their API `mergeable=true` flags are not CI evidence and do not remove the stacked dependency order.

### CI blocker ownership and duplicate status
- The #311 description records an older #313-head CI run with 880/881 passing and a stale billing entitlement fixture; it also says the 41-file migration tree had unique prefixes. That older failure is superseded by #313's later exact-head CI note: both RecruitOS CI and Quality checks passed at head `495e415c7a3eb4f12170aaba825f65dd934ef799` on 2026-12-06. This does not prove the current consolidation head passes.
- The inventory task did not modify migration SQL, billing tests, or rerun CI. CI-fix/validation remains the separate workstream.
- Confirmed duplicate **branches**: none proven. Duplicate migration prefix was previously identified in an older source snapshot and #313's merged PR description records renaming the owner-setup migration to `20261130084827`; current integration-tree ordering still needs the CI-validation workstream to inspect. Do not repeat the old claim that this exact duplicate remains unresolved without current source evidence.

### Decision
- Merged: #313 (and older merged PRs only where individually verified; do not extrapolate the 300-window count into a full list here).
- Closed-unmerged: #314.
- Pending: #115, #284–#312 (all direct metadata above where fetched show open); broader open PR set also exists in the 300-record window.
- Dependency-blocked for independent merge: #299–#306 stacked chain; #307 branches from #305; #309/#312 branch from #306. #296 is the parent root of this chain.
- Duplicate branches: none confirmed.
- Safe-to-clean branches: **none proven** because per-branch SHA/unique commit audit is unavailable.
- Preserve `main`, `development`, integration, and backups. No merge/retarget/close/delete, production migration/write, payment, or deployment was performed.

### Unavoidable remaining evidence
The GitHub branch search returns branch names only; it does not expose branch HEAD SHAs. A complete safe-cleanup decision requires a GitHub refs/heads listing with object SHAs (or equivalent per-branch metadata) and unique commit/patch comparison. Full PR pagination beyond the returned 300 records also remains unproven.
