# RecruitOS Worker / Cloudflare / Render ancestry audit — Run 29

Snapshot date: 2026-11-29. Repository: `recruitosapp-collab/RecruitOS` only.

## Census
- Open repository PRs: **242**.
- Related open Worker/API/Cloudflare/cutover/migration/tenant/auth/session/document/billing/webhook PRs: **205**.
- Repository branches inspected: **287**.
- Related branch refs: **209**.
- Related branch refs with no matching open PR head: **31**.
- Exact parent-head / child-base SHA edges: **162**.
- Dependency graph roots: **43**.
- Root PR heads plus orphan branch heads compared directly with main: **74**.
- Of those 74 root/orphan targets: **53** have merge base `b714c7a6840ca05a1760b106e3437d2c2667beba` and zero commits behind; **21** are diverged and listed below.

The exact dependency graph is built by equality of a parent PR `head.sha` and a child PR `base.sha`. Descendant branches are linked to their parent PRs; the main-ancestry comparison is performed at each graph root and each related branch without an open matching PR. Branch names alone are not treated as ancestry evidence.

## Diverged roots / orphan branches
| PR / kind | Branch | Head SHA | Ahead | Behind | Exact merge-base SHA |
|---|---|---|---:|---:|---|
| #116 | `codex/fix-requirement-registry-sql-delimiters-20261127` | `decc98463866076761477aee5748367567a60d64` | 1291 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| #98 | `codex/core-requirement-registry-relational-ledger` | `de32f109f9c4a42cf15f16023516fea3cd414b24` | 1279 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| #92 | `codex/core-client-crm-relational-ledger` | `892cf6071e4c0838011989a331ab89ef4440db09` | 1161 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| #37 | `codex/core-collection-receipt-audit-lifecycle` | `c3c542f7acf62590fd0d40a2a3680f24db228d28` | 941 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| #36 | `codex/fix-ai-assistant-jsx-build-blocker` | `f10d9f7d79fc43c5a4ad241de2181b27522fecfd` | 810 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| #32 | `codex/core-agreement-invoice-billing-models` | `3ec99bd91c783273846799c08884148fd59186ff` | 896 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| #5 | `codex/api-rate-limit-recovery` | `7259de3ecf9a1313948c981f7fc09dba52f88be3` | 7 | 14 | `0cd97f2836372dc1ab495c0718feb73c46d7b749` |
| #3 | `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | 804 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| branch | `codex/cloudflare-edge-health-route` | `f344fa11e22c4f3549b0ea1cd46757b7cf6cc67b` | 2 | 11 | `7017a2a8e05f3e1eea9d2b910cceeff1cf89ebbd` |
| branch | `codex/core-offer-document-completion-guard` | `c19af4edca0b2fcc9a9a0673b2d1f90321aa3a24` | 912 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| branch | `codex/worker-api-origin-hardening` | `9db19d1492bb5258ad88c45c51a1cc64afc34347` | 2 | 14 | `0cd97f2836372dc1ab495c0718feb73c46d7b749` |
| branch | `codex/worker-auth-session-routes` | `d9058931da99ab0181cd2c9713913cc65c081b87` | 8 | 7 | `c0c2e4ff5eb0769bccf07afb0688b88a7efa70be` |
| branch | `codex/worker-document-api` | `7c4f698b7d857fa45608bb95f1f8973058eff356` | 7 | 4 | `c48b519249a2c467da38671e75799c68a61b5c56` |
| branch | `codex/worker-native-login` | `404cc9f6821fc2aa857767643a22d1effdabf324` | 23 | 5 | `844b43e158036f92c7ba70dda871f8fa6e41b03e` |
| branch | `codex/worker-password-compatibility` | `fba8d5442172ed6ebfc0fd56409c4e288d8e0d8a` | 2 | 6 | `9eec0319f74ac692be08160dc9e5e212ae7a3e40` |
| branch | `codex/worker-private-document-storage` | `07cf7d38afbdfb64d27ebba3519f53e824538eef` | 7 | 9 | `6213e82fe23ce3970be7962d68431e0f17903bd3` |
| branch | `codex/worker-session-store` | `39da20bf4b057d91354da33d1826b21376659bae` | 3 | 8 | `651b3edc45803db6bd2fff5a0c914da281cb518a` |
| branch | `codex/worker-settings-api` | `f925c9a1d597daeda157b28dea551ab293c1205c` | 3 | 1 | `dc1c55e057bad5e3959deab03a0c4fb7a8de751d` |
| branch | `codex/worker-supabase-tenant-store` | `71696a10a801d79c20b198f2ef80c99c0ad7ed5f` | 3 | 10 | `da13155dd5d87ddb37da4762bd0fc71655c70c1d` |
| branch | `codex/worker-team-read-routes` | `ac36fd512e2db97d886a910d26bec7ad79c15632` | 16 | 2 | `12140fa9835e581b6b1420c02e3e6257a7abf3e4` |
| branch | `codex/worker-workspace-api` | `f3f9b3abb702a0760d4f95419a23ba6b1d82ac1a` | 4 | 3 | `a417a537283ea4959e5bf259a9c57b60d063eabd` |

## Related open PRs — exact base/head refs and SHAs
| PR | Title | Draft | Base branch | Base SHA | Head branch | Head SHA | Parent PR(s) |
|---:|---|---|---|---|---|---|---|
| #3 | Tenant isolation foundation: async context and cloud store scoping | yes | `main` | `0cd97f2836372dc1ab495c0718feb73c46d7b749` | `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | root |
| #5 | Recover workspace startup from transient API rate limits | yes | `main` | `0cd97f2836372dc1ab495c0718feb73c46d7b749` | `codex/api-rate-limit-recovery` | `7259de3ecf9a1313948c981f7fc09dba52f88be3` | root |
| #20 | Add gated Worker billing and subscription read APIs | no | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/worker-billing-read-api` | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` | root |
| #21 | Add gated Worker-native workspace backup and restore | no | `codex/worker-billing-read-api` | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | #20 |
| #22 | Add Cloudflare-native agency onboarding and team invitations | yes | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/agency-onboarding-invitations` | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` | #21 |
| #23 | Validate Cloudflare Preview runtime configuration | yes | `codex/agency-onboarding-invitations` | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` | `codex/worker-preview-config-validation` | `462036b9a2439ab28611a280bd43176c86b93365` | #22 |
| #24 | Validate recruiter incentive lifecycle and payment records | yes | `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | `codex/core-recruiter-incentive-validation` | `61e8fee80cf0a13446fd4ddd922d73f6b4817b36` | #3 |
| #25 | Harden AI credits and workspace plan entitlement limits | yes | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/fix-ai-credit-month-validation` | `1d9f29e41086f20bd6af0aa74b6144b731a071b5` | #21 |
| #26 | Add read-only tenant registry migration preflight | yes | `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | `codex/tenant-registry-preflight` | `e5fcb06a05d42ad53ef441448a98efabf04283ea` | #3 |
| #28 | Fail closed when cloud persistence lacks tenant context | yes | `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | `codex/fail-closed-cloud-store-context` | `9e2646a664dd9c54ca12254bd277eeee6e218606` | #3 |
| #31 | Add Worker-native owner AI credit ledger adjustments | yes | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/worker-ai-credit-ledger-adjustment` | `185b35f2b67d61acefaa848b20fa5f6ba6d41454` | #21 |
| #32 | Add agreement-backed retained and staffing invoice workflows | yes | `codex/core-interview-lifecycle-validation` | `59324b0716ef40333b34385c1eaf8861f406cef6` | `codex/core-agreement-invoice-billing-models` | `3ec99bd91c783273846799c08884148fd59186ff` | root |
| #33 | Add idempotent AI credit reservation and refund ledger helpers | yes | `codex/fix-ai-credit-month-validation` | `1d9f29e41086f20bd6af0aa74b6144b731a071b5` | `codex/ai-credit-reservation-lifecycle` | `d5fa8b1e2b63277374d4f3814a2b2dfb8dbd37b7` | #25 |
| #34 | Require active tenant membership for durable session creation | yes | `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | `codex/tenant-session-rpc-membership-guard` | `f1d5e766392f9d8785c7e2304a782214955cdd76` | #3 |
| #36 | Fix CV assistant JSX blocking Cloudflare preview builds | yes | `codex/tenant-session-rpc-membership-guard` | `f0e88a2b6b52712ecbe0f7aaa200d88695c971cb` | `codex/fix-ai-assistant-jsx-build-blocker` | `f10d9f7d79fc43c5a4ad241de2181b27522fecfd` | root |
| #37 | Harden collection receipts with audited void and reconciliation lifecycle | yes | `codex/core-offer-document-completion-guard` | `c19af4edca0b2fcc9a9a0673b2d1f90321aa3a24` | `codex/core-collection-receipt-audit-lifecycle` | `c3c542f7acf62590fd0d40a2a3680f24db228d28` | root |
| #38 | Prevent partial or truncated Worker backup ledger transfers | yes | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/worker-backup-ledger-integrity` | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` | #21 |
| #40 | Harden local CV document extraction against unsafe DOCX archives | yes | `codex/fix-ai-assistant-jsx-build-blocker` | `f10d9f7d79fc43c5a4ad241de2181b27522fecfd` | `codex/harden-ai-cv-document-extraction` | `38a98bab9244147591435184b522c86335ec74cd` | #36 |
| #41 | Add concurrent cross-tenant storage and session isolation tests | yes | `codex/worker-backup-ledger-integrity` | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` | `codex/worker-cross-tenant-store-session-tests` | `a0cb39d8acfec97e4637ae330a55b01f8b69b4e8` | #38 |
| #43 | Wire local AI generation to durable credit reservations | yes | `codex/ai-credit-reservation-lifecycle` | `d5fa8b1e2b63277374d4f3814a2b2dfb8dbd37b7` | `codex/wire-ai-generation-reservation-ledger` | `38b20250cf543e00bb21eadd305eb2f58419eb5d` | #33 |
| #44 | Test Worker platform-admin cross-tenant authorization boundaries | yes | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/platform-admin-cross-tenant-route-denials` | `389cb8f2a0f54aee00f73ac2d6830800b46f7fa2` | #21 |
| #46 | Add tenant-atomic Supabase AI credit reservation RPCs | yes | `codex/wire-ai-generation-reservation-ledger` | `38b20250cf543e00bb21eadd305eb2f58419eb5d` | `codex/supabase-ai-credit-reservation-rpcs` | `6bc062e9b01023c59759245d23af1ca4039607af` | #43 |
| #47 | Clarify Worker fail-closed routing and rollback contract | yes | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/worker-no-fallback-rollback-contract` | `47108205d351e7db3e96e983dad69bb452674bc7` | #21 |
| #49 | Require valid, isolated Cloudflare Preview tenant configuration | yes | `codex/worker-no-fallback-rollback-contract` | `5dcabb74e02172d309be22f8e2b25bd09f244002` | `codex/worker-preview-tenant-isolation-guard` | `d7c3988505baca0cbf94d5b04286e843958f154c` | root |
| #51 | Wire Worker AI generation to atomic credit reservations | yes | `codex/supabase-ai-credit-reservation-rpcs` | `6bc062e9b01023c59759245d23af1ca4039607af` | `codex/wire-ai-credit-reservation-worker-flow` | `db9b0335e07a8b1b76ebba24cdb52467ac304ad7` | #46 |
| #54 | Add owner-only AI credit stale-hold reconciliation | yes | `codex/wire-ai-credit-reservation-worker-flow` | `e5c001cb417c5ca7e9f467a60037f7842e42fd31` | `codex/ai-credit-stale-hold-reconciliation` | `6205e99758883e2685dae9cbc16ae2d2ac2ac579` | root |
| #56 | Add owner-approved AI credit refund lifecycle | yes | `codex/ai-credit-stale-hold-reconciliation` | `6205e99758883e2685dae9cbc16ae2d2ac2ac579` | `codex/ai-credit-owner-approved-refunds` | `f0bd8750e231c99d4f4e28ca1c1214d056af5c1e` | #54 |
| #57 | Gate AI credit Worker routes on verified reservation schema | yes | `codex/ai-credit-owner-approved-refunds` | `0fe50a14b4719297ed52207523cb8b41a3da53f0` | `codex/ai-credit-schema-readiness-gate` | `f51304c4814b9dec98795bb79ffd28e301e7a65e` | root |
| #58 | Enforce offer document completion across placement APIs | yes | `codex/core-candidate-cv-retention-api-guard` | `e6931ccfeca90dab5c06ae8c33c47dc7292e908c` | `codex/core-offer-document-lifecycle` | `667fd9d72c5c491211d62f2d3862685ba5eb6a0c` | root |
| #59 | Enforce audited interview scheduling and outcome lifecycle | yes | `codex/core-offer-document-lifecycle` | `90505007498e26181e83f77bea601bd5b638b127` | `codex/core-interview-scheduling-audit` | `59d1d4e01892714b2a9b7e7b4ebeb9ce7458ef2a` | root |
| #60 | Disconnect Wrangler Preview from production Supabase | yes | `codex/worker-preview-tenant-isolation-guard` | `d7c3988505baca0cbf94d5b04286e843958f154c` | `codex/preview-supabase-isolation-guard-v2` | `b69eb20b514158918c5ca1d73b308a622aa2b938` | #49 |
| #63 | Fail closed when enabled Worker routes lack runtime configuration | yes | `codex/preview-supabase-isolation-guard-v2` | `b69eb20b514158918c5ca1d73b308a622aa2b938` | `codex/worker-route-config-fail-closed` | `048feddc32e77632254570f74295b294339e8644` | #60 |
| #68 | Persist DPDP privacy requests with tenant-scoped atomic RPCs | yes | `codex/dpdp-privacy-request-workflow` | `fab59253fb90adef1bac5441a1a9fb32209d4a44` | `codex/dpdp-privacy-request-persistence` | `ec8a7d44f9627ac505a37d9c7f9beeee8f64c5ef` | root |
| #69 | Fail closed on cross-tenant Supabase store responses | yes | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/verify-tenant-scope-on-store-responses` | `5c68e5d2648691f6b48a042a047e1d37b40bb943` | root |
| #71 | Add authenticated DPDP privacy request API | yes | `codex/dpdp-privacy-request-persistence` | `ec8a7d44f9627ac505a37d9c7f9beeee8f64c5ef` | `codex/dpdp-authenticated-privacy-api` | `5b86dffd55a27d283287a367d67204c9b4ebeace` | #68 |
| #72 | Resolve Worker tenant context per request | yes | `codex/worker-route-config-fail-closed` | `048feddc32e77632254570f74295b294339e8644` | `codex/worker-request-scoped-tenant-selector` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | #63 |
| #74 | Add owner-only DPDP privacy request management UI | yes | `codex/dpdp-authenticated-privacy-api` | `5b86dffd55a27d283287a367d67204c9b4ebeace` | `codex/dpdp-privacy-request-management-ui` | `f22cda0d998fcaa72cacd7c7dae2c6fdf01bc2bb` | #71 |
| #76 | Fail closed on invalid plan entitlements and usage limits | yes | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/billing-entitlement-fail-closed-guards` | `83a3b33bbcf5d9951e31ad542a194b6a85378a65` | root |
| #78 | Bind Worker backups to tenant and verify HMAC integrity | yes | `codex/worker-request-scoped-tenant-selector` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | `codex/tenant-bound-signed-backups` | `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` | #72 |
| #80 | Lock vendor invoice documents after payout linkage | yes | `codex/core-vendor-payout-atomic-ledger` | `48dd35b5bad1c1662e1812b89ec2195ec77d71c0` | `codex/core-vendor-invoice-document-lock` | `fd3ff7bff488fa1b042235c4ae3db9d521efb26f` | root |
| #81 | Make backup AI credit ledger import atomic and fail closed | yes | `codex/tenant-bound-signed-backups` | `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` | `codex/atomic-backup-ai-ledger-import` | `ecb4fc65fbc85d13cf2fdd72f94329b0dfbebad0` | #78 |
| #83 | Fail closed on truncated AI credit backup exports | yes | `codex/atomic-backup-ai-ledger-import` | `ecb4fc65fbc85d13cf2fdd72f94329b0dfbebad0` | `codex/ai-credit-backup-export-completeness` | `66fcdfaddb07e4e03b657e6ea54ca29ebd90d225` | #81 |
| #84 | Make AI credit backup export transactionally snapshot-consistent | yes | `codex/ai-credit-backup-export-completeness` | `66fcdfaddb07e4e03b657e6ea54ca29ebd90d225` | `codex/ai-credit-backup-snapshot-export` | `bd8636fabda7d9ff434cd9bc36870f459f06f9a4` | #83 |
| #86 | Verify shared tenant lock contract for AI ledger snapshots | yes | `codex/ai-credit-backup-snapshot-export` | `bd8636fabda7d9ff434cd9bc36870f459f06f9a4` | `codex/ai-credit-snapshot-lock-contract-postflight` | `3cd2b8c9f8b8995519559faeb6c361ec9be3232f` | #84 |
| #89 | Test concurrent Worker tenant-context isolation | yes | `codex/worker-request-scoped-tenant-selector` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | `codex/worker-concurrent-tenant-context-regression` | `51183264ae6d714782bd4373a0af1642b9a2f41b` | #72 |
| #92 | Add tenant-scoped relational Client CRM persistence | yes | `codex/invoice-registry-preflight` | `69480f9c85e0291cdd8a9bdde1a9666e1290f992` | `codex/core-client-crm-relational-ledger` | `892cf6071e4c0838011989a331ab89ef4440db09` | root |
| #94 | Scope Worker login throttling to the resolved tenant | yes | `codex/worker-concurrent-tenant-context-regression` | `51183264ae6d714782bd4373a0af1642b9a2f41b` | `codex/tenant-scoped-worker-login-throttle` | `832928d7fde50580504b33bb579e268519a53990` | #89 |
| #97 | Verify tenant identity across Worker sessions, stores and AI ledger | yes | `codex/tenant-scoped-worker-login-throttle` | `832928d7fde50580504b33bb579e268519a53990` | `codex/verify-worker-session-response-identity` | `f8596554cbbaf8a53274548d07dcabb39eed0771` | #94 |
| #98 | Add tenant-scoped relational requirement registry and event ledger | yes | `codex/core-agreement-relational-ledger` | `8bb326b83602f5dd1917296bf4e9c519431b3fb6` | `codex/core-requirement-registry-relational-ledger` | `de32f109f9c4a42cf15f16023516fea3cd414b24` | root |
| #102 | Add read-only postflight for live tenant RLS and grants | yes | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/live-tenant-rls-grants-postflight` | `18a19af5517ec81a8f515253eb2d2d04354aac64` | root |
| #103 | Restrict candidate retention-date changes to workspace owners | yes | `codex/core-candidate-profile-relational-ledger` | `d0c92f0f272b9d97fdf8483d4a2c2bdb6f38d5a1` | `codex/core-candidate-retention-owner-guard-20261127` | `fcbe44ab0f534cfbf9817248e7fbc14514533733` | root |
| #104 | Fail closed on incomplete Cashfree payment verification | yes | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/cashfree-payment-verification-fail-closed` | `50ba8cbe80e245af53872e1cc303a62959d08c86` | root |
| #105 | Guard durable session creation with active tenant membership | yes | `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | `codex/tenant-session-rpc-active-membership-guard-20261127` | `a2046f7af7a29dc949855c0726dbca8ad7715b31` | #3 |
| #106 | Add tenant-scoped paginated candidate registry reads | yes | `codex/core-candidate-profile-relational-ledger` | `d0c92f0f272b9d97fdf8483d4a2c2bdb6f38d5a1` | `codex/core-candidate-registry-owner-filters-20261127` | `35e2b7682997dd7c4551be44dc1a0b92fdffa401` | root |
| #107 | Add provider-independent billing refund reconciliation ledger | yes | `codex/cashfree-payment-verification-fail-closed` | `50ba8cbe80e245af53872e1cc303a62959d08c86` | `codex/cashfree-refund-reconciliation-ledger` | `9034e352dfdec65505d6edc34c52c4103181d233` | #104 |
| #108 | Harden tenant membership sync SECURITY DEFINER search path | yes | `codex/tenant-session-rpc-active-membership-guard-20261127` | `a2046f7af7a29dc949855c0726dbca8ad7715b31` | `codex/harden-tenant-membership-sync-search-path-20261127` | `726bfad3e51273ae892ebf532ef68494804befb2` | #105 |
| #110 | Persist SaaS refunds with tenant-scoped atomic ledger RPCs | yes | `codex/cashfree-refund-reconciliation-ledger` | `9034e352dfdec65505d6edc34c52c4103181d233` | `codex/billing-refund-postgres-ledger` | `32d1386e2c2151c2febed75108df875d682e8ebf` | #107 |
| #111 | Revoke tenant sessions atomically when membership is disabled | yes | `codex/harden-tenant-membership-sync-search-path-20261127` | `726bfad3e51273ae892ebf532ef68494804befb2` | `codex/membership-disable-durable-session-revocation-20261127` | `f5250dc514f72def1316857bb32fd77dbb992a1a` | #108 |
| #112 | Fix placement/incentive migration quoting and harden RPC search paths | yes | `codex/core-recruiter-incentive-ledger-atomic` | `bb99eb74cd98d7533777ea78c7c53823a7aadda6` | `codex/harden-placement-incentive-rpc-search-path-20261127` | `7b0b3419a3d00a931786e3eee16d91250ee29574` | root |
| #113 | Add normalized SaaS invoice and verified payment source registry | yes | `codex/billing-refund-postgres-ledger` | `32d1386e2c2151c2febed75108df875d682e8ebf` | `codex/billing-invoice-payment-source-registry` | `8f1bb911b5576203105a720469352e608c477ce0` | #110 |
| #114 | Synchronize vendor suspension and durable sessions atomically | yes | `codex/membership-disable-durable-session-revocation-20261127` | `f5250dc514f72def1316857bb32fd77dbb992a1a` | `codex/atomic-vendor-partner-session-revocation-20261127` | `70078f63de95578befe9d75fa7e154d094ee4b14` | #111 |
| #116 | Fix malformed requirement registry migration dollar quoting | yes | `codex/requirement-registry-pinned-search-path-20261127` | `8243c5b28f9c4b29e9c662bd858fba3669ef8da3` | `codex/fix-requirement-registry-sql-delimiters-20261127` | `decc98463866076761477aee5748367567a60d64` | root |
| #118 | Add durable, tenant-scoped AI credit reservations | yes | `codex/recruitos-consolidation-2026-11-27` | `0af269c83f5012f7c4dfcc06da78f38583be0c1b` | `codex/ai-credit-db-reservations-2026-11-27-v3` | `68497f9aad815041cec7ee3058a88313380be78d` | root |
| #119 | Fail closed on Worker backup auth-store fallback | yes | `codex/recruitos-consolidation-2026-11-27` | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | `codex/backup-route-fail-closed-no-legacy-fallback-20261127` | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` | root |
| #120 | Harden AI credit reservation backup and restore boundaries | yes | `codex/ai-credit-db-reservations-2026-11-27-v3` | `68497f9aad815041cec7ee3058a88313380be78d` | `codex/ai-credit-reservation-backup-quiescence` | `593f28929037d7413292304a59adb46a49379031` | #118 |
| #121 | Make Worker backup restore compensation outcomes explicit | yes | `codex/backup-route-fail-closed-no-legacy-fallback-20261127` | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` | `codex/backup-restore-compensation-completeness-20261127` | `79816b1abd22c82d76a72354b524860cade9c7ad` | #119 |
| #122 | Harden full Core CRM/Requirements migration dependency chain | yes | `codex/fix-requirement-registry-sql-delimiters-20261127` | `decc98463866076761477aee5748367567a60d64` | `codex/core-registry-search-path-hardening-20261127` | `0c35df0760774eaa05cdb0670a77c39dcd9c3f2b` | #116 |
| #123 | Harden AI credit settlement immutable metadata invariants | yes | `codex/ai-credit-reservation-backup-quiescence` | `593f28929037d7413292304a59adb46a49379031` | `codex/ai-credit-settlement-invariants-20261127` | `6a7c1c32b82ca6b88ae983830857f675665f96a9` | #120 |
| #124 | Fix UUID validation for staged backup restore files | yes | `codex/backup-restore-compensation-completeness-20261127` | `79816b1abd22c82d76a72354b524860cade9c7ad` | `codex/restore-private-file-key-validation-20261127` | `247a3c3cf6b279cb321c9921625bd93c4b646c5b` | #121 |
| #125 | Reconcile core ATS/CRM migrations onto PR #115 consolidation | yes | `codex/recruitos-consolidation-2026-11-27` | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | `codex/core-ats-crm-consolidation-20261127` | `d7687588f18ab2d76f432d5416b36bfedc9ed744` | root |
| #126 | Refresh durable AI credit reservation safety on current consolidation base | yes | `codex/restore-private-file-key-validation-20261127` | `247a3c3cf6b279cb321c9921625bd93c4b646c5b` | `codex/ai-credit-reservation-refresh-20261127` | `e04498a8ded6d5f06e7b89630ba50ac4b6bf43ca` | #124 |
| #127 | Test mixed private-file restore staging compensation | yes | `codex/restore-private-file-key-validation-20261127` | `247a3c3cf6b279cb321c9921625bd93c4b646c5b` | `codex/restore-mixed-file-stage-compensation-20261127` | `e4678f7604b29ae2650f65ddb9f98ff0746746ce` | #124 |
| #128 | Add tenant-scoped Requirements Registry search and pagination | yes | `codex/core-ats-crm-consolidation-20261127` | `d7687588f18ab2d76f432d5416b36bfedc9ed744` | `codex/requirements-registry-read-api-20261127` | `82634100d50f701462e04e3b4a5c65b00675ccb8` | #125 |
| #129 | Harden AI credit ledger event semantics and restore preflight | yes | `codex/ai-credit-reservation-refresh-20261127` | `e04498a8ded6d5f06e7b89630ba50ac4b6bf43ca` | `codex/ai-credit-backup-payload-preflight-20261127` | `3c6de1a4637c688ff3c07190fd377469ead20ef7` | #126 |
| #130 | Preserve staged private files when document rollback fails | yes | `codex/restore-mixed-file-stage-compensation-20261127` | `e4678f7604b29ae2650f65ddb9f98ff0746746ce` | `codex/preserve-staged-files-on-document-rollback-failure-20261127` | `0e5e95ea3c50df4f1dadcc2c6c791673678b24d5` | #127 |
| #131 | Add relational Candidate Registry and pipeline-safe tenant reads | yes | `codex/requirements-registry-read-api-20261127` | `82634100d50f701462e04e3b4a5c65b00675ccb8` | `codex/candidate-registry-pipeline-integration-20261127` | `9b3f1bab40f49aad3b8e604f5f44f0a6c8a0b899` | #128 |
| #132 | Fail closed on corrupt AI credit ledger accounting | yes | `codex/ai-credit-backup-payload-preflight-20261127` | `3c6de1a4637c688ff3c07190fd377469ead20ef7` | `codex/ai-credit-ledger-fail-closed-20261127` | `4dab20f1e48ce8e783a76246e1bb6eae2e7665f3` | #129 |
| #133 | Verify tenant-scoped private storage and session RLS inventory | yes | `codex/preserve-staged-files-on-document-rollback-failure-20261127` | `0e5e95ea3c50df4f1dadcc2c6c791673678b24d5` | `codex/private-file-tenant-prefix-isolation-20261127` | `66567bff750374e6bfe1b41a3bd7c75edf8188a0` | #130 |
| #135 | Define Cloudflare-only backend migration for RecruitOS | yes | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/cloudflare-only-backend-migration-20261127` | `b51e9dfc2ac22ba6213b75dd57b1a65025566a26` | root |
| #136 | Add Worker-native Gemini AI generation with durable credit reservations | yes | `codex/ai-credit-ledger-fail-closed-20261127` | `4dab20f1e48ce8e783a76246e1bb6eae2e7665f3` | `codex/worker-native-ai-gemini-reservations-20261127` | `656d07ef7e7c267840f679160dde4e740d042a1b` | #132 |
| #137 | Route /api/health to Cloudflare Worker | yes | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/cloudflare-api-health-endpoint-20261127` | `984b516f1e0fef8dc13ca75ec1147c6dccb1b2fa` | root |
| #139 | Add fail-closed Worker platform admin and Supabase readiness | yes | `codex/private-file-tenant-prefix-isolation-20261127` | `66567bff750374e6bfe1b41a3bd7c75edf8188a0` | `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | #133 |
| #140 | Inventory production data source and Cloudflare route parity | yes | `codex/recruitos-consolidation-2026-11-27` | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | `codex/cloudflare-route-parity-data-inventory-20261127` | `96ae3925b655a86c0202a6b16492080f35c10c74` | root |
| #141 | Audit all Node API routes and reconcile production tenant evidence | yes | `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` | `46c80bc5bc8f57094828d7510904557478f1ae2f` | #139 |
| #142 | Fix malformed Worker route parity regression test | yes | `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` | `46c80bc5bc8f57094828d7510904557478f1ae2f` | `codex/fix-worker-route-parity-test-20261127` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` | #141 |
| #143 | Integrate Core ATS/CRM registries into the Worker platform chain | yes | `codex/fix-worker-route-parity-test-20261127` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` | `codex/core-ats-crm-on-worker-platform-20261127` | `60505cc12a3e647306fbd5129b43eb8c7937924c` | #142 |
| #144 | Add safe Render tenant-binding verification and redact agency identifiers | yes | `codex/fix-worker-route-parity-test-20261127` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` | `codex/render-tenant-binding-safe-check-20261127` | `6d90c25801a4bb0c408b2e04c78f5f3f84f2bbc8` | #142 |
| #145 | Add tenant-scoped Interview Registry read API | yes | `codex/core-ats-crm-on-worker-platform-20261127` | `60505cc12a3e647306fbd5129b43eb8c7937924c` | `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | #143 |
| #146 | Add encrypted tenant-scoped Render data export and binding checks | yes | `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | `codex/encrypted-tenant-backup-export-20261127-v2` | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` | #145 |
| #147 | Require source quiescence and tenant-scoped backup verification | yes | `codex/encrypted-tenant-backup-export-20261127-v2` | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` | `codex/render-backup-source-attestation-20261127` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` | #146 |
| #148 | Bound Render backup reads and verify tenant export schema scope | yes | `codex/render-backup-source-attestation-20261127` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` | `codex/render-backup-read-budget-and-scope-20261127` | `a8d099d09a4484faeed051502b823ddda62b1a4f` | #147 |
| #149 | Require quiescent, size-bounded production tenant backups | yes | `codex/encrypted-tenant-backup-export-20261127-v2` | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` | `codex/backup-export-quiescence-budget-20261127` | `d8c346a355b05d973fae812e50d3456a72837292` | #146 |
| #150 | Fail closed on missing local backup data and verify private references | yes | `codex/render-backup-source-attestation-20261127` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` | `codex/render-backup-local-source-completeness-20261127` | `b9dacb58d86c153eeb3453c30ce6742f2e0963c3` | #147 |
| #151 | Add tenant-scoped Placement Registry read API to Worker | yes | `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | `codex/placement-registry-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | #145 |
| #152 | Register Worker-native AI generation and durable billing lifecycle | yes | `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | `codex/worker-ai-entitlements-consent-integration-20261127` | `fe28e94349224ed4bdc95d40f8a75da78ba862ed` | #139 |
| #153 | Guard legacy API fallback and reserve AI generation route on Worker | yes | `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | `codex/worker-native-fallback-guard-and-ai-route-registry-20261127` | `612233c317e47e7d2e92ac3ac618d2413bccdf17` | #145 |
| #154 | Port Gemini generation and durable AI billing to Cloudflare Worker routes | yes | `codex/backup-export-quiescence-budget-20261127` | `d8c346a355b05d973fae812e50d3456a72837292` | `codex/worker-ai-billing-native-integration-20261127` | `7cd0150e0975ad2e6972f677758679b70ae93570` | #149 |
| #155 | Add Worker-native vendor payout and commission ledger | yes | `codex/placement-registry-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | `codex/vendor-payout-worker-integration-20261127` | `63c0b55e348c094d8a562bad430770a8174c33d5` | #151 |
| #156 | Guard AI Worker chain from legacy API fallback | yes | `codex/worker-ai-billing-native-integration-20261127` | `7cd0150e0975ad2e6972f677758679b70ae93570` | `codex/ai-worker-legacy-fallback-guard-20261127` | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` | #154 |
| #157 | Register Worker-native Gemini generation with durable plan-versioned AI credits | yes | `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | `codex/worker-ai-billing-native-integration-20261127-r2` | `6289749d8dbe22c2a8445b8822844ef84a9588ab` | #139 |
| #158 | Add Worker-native paginated invoice and collections reads | yes | `codex/vendor-payout-worker-integration-20261127` | `63c0b55e348c094d8a562bad430770a8174c33d5` | `codex/finance-registry-worker-read-api-20261127` | `383362ba42eeb676f552ae54d6d291ef4698f9e2` | #155 |
| #159 | Authorize Platform Admin cross-tenant reads and add read-only workspace details | yes | `codex/ai-worker-legacy-fallback-guard-20261127` | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` | `codex/platform-admin-readonly-details-and-authorization-20261127` | `d369a02aa693da7d4c3e17f53789cdac47fa15ca` | #156 |
| #160 | Add Worker-native subscription lifecycle and Cashfree sandbox billing routes | yes | `codex/worker-ai-billing-native-integration-20261127-r2` | `6289749d8dbe22c2a8445b8822844ef84a9588ab` | `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | `a39e948635b4472674d4119a404e1d133a26231a` | #157 |
| #161 | Add atomic idempotent Worker platform workspace controls | yes | `codex/platform-admin-readonly-details-and-authorization-20261127` | `d369a02aa693da7d4c3e17f53789cdac47fa15ca` | `codex/platform-admin-atomic-controls-rpc-20261128-r11` | `e91152a2096869189b66c3ce3d035576a8538631` | #159 |
| #162 | Wire invoice and collections UI to gated Worker pagination | yes | `codex/finance-registry-worker-read-api-20261127` | `383362ba42eeb676f552ae54d6d291ef4698f9e2` | `codex/finance-register-ui-server-pagination-20261128` | `8e43d43a263a126e4c80e5abb2db9bbc037a3486` | #158 |
| #163 | Fix malformed duplicated Platform Admin controls migration SQL | yes | `codex/platform-admin-atomic-controls-rpc-20261128-r11` | `e91152a2096869189b66c3ce3d035576a8538631` | `codex/fix-platform-admin-controls-migration-sql-20261128` | `d618b2224613af38dab26063f0f2c050eeb29478` | #161 |
| #164 | Register Worker-native subscription, Cashfree and AI refund routes | yes | `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | `a39e948635b4472674d4119a404e1d133a26231a` | `codex/worker-billing-route-registration-20261128-r1` | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` | #160 |
| #165 | Add tenant-scoped Agreement Registry read API to Worker | yes | `codex/finance-register-ui-server-pagination-20261128` | `8e43d43a263a126e4c80e5abb2db9bbc037a3486` | `codex/agreement-registry-worker-read-api-20261128` | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` | #162 |
| #166 | Fix Cashfree webhook event names and checkout return URL contract | yes | `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | `a39e948635b4472674d4119a404e1d133a26231a` | `codex/cashfree-webhook-contract-fix-20261128` | `e409f576d207fa3fe0871bd7ed972d318be6275b` | #160 |
| #167 | Apply Cashfree webhook and return URL contract fixes to registered Worker routes | yes | `codex/worker-billing-route-registration-20261128-r1` | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` | `codex/cashfree-contract-fix-on-worker-route-chain-20261128` | `a32d3836b08bbe576f63ed01304f33ed7e85799c` | #164 |
| #168 | Wire Agreements register to Worker pagination and audited CSV export | yes | `codex/agreement-registry-worker-read-api-20261128` | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` | `codex/agreement-ui-export-worker-20261128` | `305bcf1b879ec9119c9bd766458d62f6afcdc718` | #165 |
| #169 | Add Worker-native FIFO purchased/admin AI credit allocation and adjustments | yes | `codex/cashfree-contract-fix-on-worker-route-chain-20261128` | `a32d3836b08bbe576f63ed01304f33ed7e85799c` | `codex/ai-credit-fifo-admin-adjustments-20261128-r1` | `67b7cd137a21cc68c8887a5def9cf3a862c89392` | #167 |
| #170 | Prevent unsupported methods from falling through enabled Worker routes | yes | `codex/fix-platform-admin-controls-migration-sql-20261128` | `d618b2224613af38dab26063f0f2c050eeb29478` | `codex/worker-route-method-fail-closed-20261128-r11` | `932ccf663db70aab91751646b099f7c322ca67a5` | #163 |
| #171 | Add tenant-scoped Submission and Pipeline Registry read API | yes | `codex/agreement-ui-export-worker-20261128` | `305bcf1b879ec9119c9bd766458d62f6afcdc718` | `codex/submission-pipeline-registry-worker-read-20261128` | `2f2df6371a335d18874d27a89a8c6a78854286ec` | #168 |
| #172 | Add Cashfree AI credit top-up orders and purchased-credit grants | yes | `codex/ai-credit-fifo-admin-adjustments-20261128-r1` | `67b7cd137a21cc68c8887a5def9cf3a862c89392` | `codex/cashfree-ai-credit-topups-20261128-r1` | `071df2982f3b40f46e9f274050fc9e8ff7a38ad5` | #169 |
| #173 | Register Worker-native owner AI credit adjustment routes | yes | `codex/ai-credit-fifo-admin-adjustments-20261128-r1` | `67b7cd137a21cc68c8887a5def9cf3a862c89392` | `codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11` | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` | #169 |
| #174 | Wire Candidates module to gated Worker Submission Pipeline pagination | yes | `codex/submission-pipeline-registry-worker-read-20261128` | `2f2df6371a335d18874d27a89a8c6a78854286ec` | `codex/submission-pipeline-ui-worker-pagination-20261128` | `58d814e18870bea2f425633706973740c0d45b31` | #171 |
| #175 | Enforce streamed JSON body limits across Worker platform routes | yes | `codex/worker-route-method-fail-closed-20261128-r11` | `932ccf663db70aab91751646b099f7c322ca67a5` | `codex/worker-streaming-json-body-limits-20261128-r11` | `c685c57a62b7b89743b0b8cf343421372aafa3e5` | #170 |
| #176 | Harden Worker billing bodies, CSRF and Cashfree webhook signatures | yes | `codex/cashfree-ai-credit-topups-20261128-r1` | `071df2982f3b40f46e9f274050fc9e8ff7a38ad5` | `codex/cashfree-webhook-raw-byte-verification-20261128` | `67f0ae6cba3b6a40d1d19c3a8ddc15a36e1ba585` | #172 |
| #177 | Make Worker user, role and audit mutations atomic | yes | `codex/worker-streaming-json-body-limits-20261128-r11` | `c685c57a62b7b89743b0b8cf343421372aafa3e5` | `codex/atomic-team-store-audit-20261128-r11` | `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730` | #175 |
| #178 | Flag shared candidate phone numbers for duplicate review | yes | `codex/submission-pipeline-ui-worker-pagination-20261128` | `58d814e18870bea2f425633706973740c0d45b31` | `codex/candidate-duplicate-phone-review-20261128` | `149b6a8f3da2642a5df5cfda58a03fabb9b6a210` | #174 |
| #179 | Reject coerced booleans in Worker team mutations | yes | `codex/atomic-team-store-audit-20261128-r11` | `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730` | `codex/team-api-strict-boolean-validation-20261128-r11` | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` | #177 |
| #180 | Migrate owner AI credit adjustments to Worker FIFO grant/revoke UI | yes | `codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11` | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` | `codex/ai-credit-adjustment-ui-contract-20261128-r1` | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` | #173 |
| #181 | Add Worker-native DPDP privacy request ledger and guarded API | yes | `codex/candidate-duplicate-phone-review-20261128` | `149b6a8f3da2642a5df5cfda58a03fabb9b6a210` | `codex/privacy-request-worker-api-20261128` | `f8a771f856b2f704c37f9c22dd1aa183478b35e8` | #178 |
| #182 | Register authenticated Worker Gemini model discovery and align AI provider UI | yes | `codex/ai-credit-adjustment-ui-contract-20261128-r1` | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` | `codex/worker-gemini-model-discovery-20261128-r12` | `5fb27698f816505fe0d03dc8adad8edeeca90627` | #180 |
| #183 | Make Worker agency settings and audit persistence atomic | yes | `codex/team-api-strict-boolean-validation-20261128-r11` | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` | `codex/atomic-settings-store-audit-20261128-r11` | `73fe1351c1369ed3dae72b974d8ceb4770aea44c` | #179 |
| #184 | Wire Interviews UI to tenant Worker registry pagination | yes | `codex/placement-registry-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | `codex/interview-registry-ui-worker-pagination-20261128` | `4fbc20029a04f8d20c99da11c9cf77be0a3736ab` | #151 |
| #185 | Add separately gated Worker-native UTF-8 TXT resume extraction | yes | `codex/worker-gemini-model-discovery-20261128-r12` | `5fb27698f816505fe0d03dc8adad8edeeca90627` | `codex/worker-ai-resume-text-extraction-20261128-r1` | `a2d51392b335a5c448516ba82eae57de7a6af180` | #182 |
| #186 | Make generic Worker workspace and audit persistence atomic | yes | `codex/atomic-settings-store-audit-20261128-r11` | `73fe1351c1369ed3dae72b974d8ceb4770aea44c` | `codex/atomic-workspace-store-audit-20261128-r11` | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` | #183 |
| #187 | Add Worker-native public API v1 and webhook delivery foundation | yes | `codex/atomic-workspace-store-audit-20261128-r11` | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` | `codex/open-api-webhooks-worker-foundation-20261128` | `6f04c9cd97a315e067e3cee4776b1de575094d85` | #186 |
| #188 | RecruitOS: consolidate Cloudflare Worker routes and Preview tenant isolation | yes | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/worker-cutover-integration-main-20261128-r11` | `24bf676a47a70d2b2316b48137842758173dad0e` | root |
| #189 | Add owner-only Admin Integrations management UI | yes | `codex/integrations-role-catalog-worker-20261128` | `f94517eeee16bace259c322e8c0813f806b1b330` | `codex/admin-integrations-ui-20261128` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | #192 |
| #190 | Add tenant-scoped import/export jobs and Admin data migration UI | yes | `codex/worker-ai-resume-text-extraction-20261128-r1` | `a2d51392b335a5c448516ba82eae57de7a6af180` | `codex/data-migration-jobs-foundation-20261128-r1` | `7fb45b6e2774b0514aec9da2c792dcb94b12a0ec` | #185 |
| #191 | Reserve Public API routes from legacy proxy | yes | `codex/open-api-webhooks-worker-foundation-20261128` | `6f04c9cd97a315e067e3cee4776b1de575094d85` | `codex/public-api-no-legacy-proxy-guard-20261128` | `a0453239972f0fa75cf55272ebfa2f358cd066da` | #187 |
| #192 | Add Worker-native owner role catalog for integrations UI | yes | `codex/public-api-no-legacy-proxy-guard-20261128` | `a0453239972f0fa75cf55272ebfa2f358cd066da` | `codex/integrations-role-catalog-worker-20261128` | `f94517eeee16bace259c322e8c0813f806b1b330` | #191 |
| #193 | Harden public API query and webhook contract validation | yes | `codex/admin-integrations-ui-20261128` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | `codex/public-api-validation-contracts-20261128` | `3aa758c0a29bda8e5904696fe9193d13efc866f2` | #189 |
| #194 | Add tenant-scoped data migration jobs to Admin Integrations | yes | `codex/admin-integrations-ui-20261128` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | `codex/integrations-data-migration-foundation-20261128-r1` | `034a1f59bf47aced920a73681ac1bee592a1cac2` | #189 |
| #195 | Require platform exact-host allowlist for webhook egress | yes | `codex/public-api-validation-contracts-20261128` | `3aa758c0a29bda8e5904696fe9193d13efc866f2` | `codex/webhook-egress-allowlist-20261128` | `784510463a764c9a84f78470fc1a98acd82f9e53` | #193 |
| #196 | Bound XLSX decompression and worksheet dimensions | yes | `codex/integrations-data-migration-foundation-20261128-r1` | `034a1f59bf47aced920a73681ac1bee592a1cac2` | `codex/data-migration-xlsx-bounded-decompression-20261128-r1` | `429ba57b12fcb23fee174f809e9dbb3be470e1e3` | #194 |
| #197 | Add owner-managed tenant and candidate AI consent lifecycle | yes | `codex/worker-ai-resume-text-extraction-20261128-r1` | `a2d51392b335a5c448516ba82eae57de7a6af180` | `codex/worker-ai-consent-grant-withdraw-20261128-r1` | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` | #185 |
| #198 | Bind data-migration chunk ciphertext to tenant and job context | yes | `codex/data-migration-xlsx-bounded-decompression-20261128-r1` | `429ba57b12fcb23fee174f809e9dbb3be470e1e3` | `codex/data-migration-chunk-context-aad-20261128-r1` | `52bf41d5c210fd0e38527561c38e278786300f9f` | #196 |
| #199 | Harden data migration attachments, duplicates and preview integrity | yes | `codex/data-migration-chunk-context-aad-20261128-r1` | `52bf41d5c210fd0e38527561c38e278786300f9f` | `codex/data-migration-attachment-preview-authorization-20261128-r1` | `01e0ff23a8eb95096f45226b77617c51673c1eca` | #198 |
| #200 | Add tested Node.js receiver reference for RecruitOS webhooks | yes | `codex/webhook-egress-allowlist-20261128` | `784510463a764c9a84f78470fc1a98acd82f9e53` | `codex/webhook-node-receiver-reference-20261128` | `af7cf9f1368072fd197b93c005f5ae91a2a1f035` | #195 |
| #201 | Add transactional PostgreSQL inbox for webhook receivers | yes | `codex/webhook-node-receiver-reference-20261128` | `af7cf9f1368072fd197b93c005f5ae91a2a1f035` | `codex/webhook-receiver-transactional-inbox-20261128` | `2c09a797ce227d724496b1d83f97e71b7003281c` | #200 |
| #202 | Route Public API v1 ATS reads through normalized tenant registries | yes | `codex/webhook-receiver-transactional-inbox-20261128` | `2c09a797ce227d724496b1d83f97e71b7003281c` | `codex/public-api-normalized-ats-reads-20261128` | `92dff5cb84a5ca44958d3c92239c972a5d0d5289` | #201 |
| #203 | Route Public API v1 placements, agreements and finance through tenant registries | yes | `codex/public-api-normalized-ats-reads-20261128` | `92dff5cb84a5ca44958d3c92239c972a5d0d5289` | `codex/public-api-normalized-finance-agreement-reads-20261128` | `4cb47aee4adec521ae3db35aecda437b48948deb` | #202 |
| #204 | Retain staged document files after ambiguous import commit reads | yes | `codex/data-migration-attachment-preview-authorization-20261128-r1` | `01e0ff23a8eb95096f45226b77617c51673c1eca` | `codex/data-migration-ambiguous-commit-recovery-20261128-r2` | `8f54d40522c63dd8499e62f79c35c4a73b502363` | #199 |
| #205 | Route Public API v1 clients through the normalized CRM registry | yes | `codex/public-api-normalized-finance-agreement-reads-20261128` | `4cb47aee4adec521ae3db35aecda437b48948deb` | `codex/public-api-client-registry-read-20261128` | `1060ab515f247cc6512bbf3ea97116c713dee0fd` | #203 |
| #206 | Serialize data migration import commit reconciliation | yes | `codex/data-migration-ambiguous-commit-recovery-20261128-r2` | `8f54d40522c63dd8499e62f79c35c4a73b502363` | `codex/data-migration-serialized-reconcile-20261128-r3` | `a2dac3358301df4fd4d240a951ba7fa386a5d8d4` | #204 |
| #207 | Route Public API v1 submissions through the normalized pipeline registry | yes | `codex/public-api-client-registry-read-20261128` | `1060ab515f247cc6512bbf3ea97116c713dee0fd` | `codex/public-api-submission-registry-read-20261128` | `d1e020e53c1baafb2ca3abb9ed944034962b0c93` | #205 |
| #208 | Bind resumable data migration imports to immutable source manifests | yes | `codex/data-migration-serialized-reconcile-20261128-r3` | `a2dac3358301df4fd4d240a951ba7fa386a5d8d4` | `codex/data-migration-source-manifest-idempotency-20261128-r4` | `3da056aecdc3e2729139970743168b94d48e4960` | #206 |
| #209 | Reuse AI consent idempotency keys after ambiguous UI responses | yes | `codex/worker-ai-consent-grant-withdraw-20261128-r1` | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` | `codex/ai-consent-ui-idempotency-20261128-r1` | `e48a342ccee5c31dfabe1921f93a0799569ae955` | #197 |
| #210 | Route Public API v1 Recruiters and Vendors through bounded tenant reads | yes | `codex/public-api-submission-registry-read-20261128` | `d1e020e53c1baafb2ca3abb9ed944034962b0c93` | `codex/public-api-partner-workspace-read-20261128` | `50ecc5d4450acbc6cbe1f5798a22dae47ca68fb0` | #207 |
| #211 | Enforce immutable import source manifests and per-chunk digests in PostgreSQL | yes | `codex/data-migration-source-manifest-idempotency-20261128-r4` | `3da056aecdc3e2729139970743168b94d48e4960` | `codex/data-migration-database-manifest-guard-20261128-r5` | `e4e2062d2ab8c2d5c6d4596bf99d7cb11caadfad` | #208 |
| #212 | Route recruiter/vendor detail GET through bounded tenant RPC | yes | `codex/public-api-partner-workspace-read-20261128` | `50ecc5d4450acbc6cbe1f5798a22dae47ca68fb0` | `codex/public-api-partner-detail-read-20261128` | `76d3b3c36237aa8826ab1645a5477afd773c0917` | #210 |
| #213 | Route client detail GET through bounded tenant registry RPC | yes | `codex/public-api-partner-detail-read-20261128` | `76d3b3c36237aa8826ab1645a5477afd773c0917` | `codex/public-api-client-detail-read-20261128` | `db418fddad714bd03fc531ff072c422b2bed6ae8` | #212 |
| #214 | Reject malformed and lossy CSV data migration rows | yes | `codex/data-migration-database-manifest-guard-20261128-r5` | `e4e2062d2ab8c2d5c6d4596bf99d7cb11caadfad` | `codex/data-migration-csv-parser-strict-20261128-r6` | `2e50a0204a5e59de0a00422e812716fb8a20d674` | #211 |
| #215 | Route Public API v1 requirement detail through the bounded tenant registry RPC | yes | `codex/public-api-client-detail-read-20261128` | `db418fddad714bd03fc531ff072c422b2bed6ae8` | `codex/public-api-requirement-detail-read-20261128` | `d226437cc95a0c5d5aa01e0896e74ddf58c70ae0` | #213 |
| #216 | Enforce CSV and XLSX tabular bounds symmetrically | yes | `codex/data-migration-csv-parser-strict-20261128-r6` | `2e50a0204a5e59de0a00422e812716fb8a20d674` | `codex/data-migration-tabular-bounds-20261128-r7` | `f9196c48b40d98b764039e004e57b75167b061a1` | #214 |
| #217 | Route Public API v1 candidate detail through the bounded tenant registry RPC | yes | `codex/public-api-requirement-detail-read-20261128` | `d226437cc95a0c5d5aa01e0896e74ddf58c70ae0` | `codex/public-api-candidate-detail-read-20261128` | `23a1d5e32d65f7285a3631f3a7dbb7d2aa5e70f7` | #215 |
| #218 | Reject malformed XLSX row and cell references | yes | `codex/data-migration-tabular-bounds-20261128-r7` | `f9196c48b40d98b764039e004e57b75167b061a1` | `codex/data-migration-xlsx-row-integrity-20261128-r8` | `d745b6eb1ebddfbd6f7d9984dcf60cc9e45ad38f` | #216 |
| #219 | Add normalized Public API interview detail and transactional webhook events | yes | `codex/public-api-candidate-detail-read-20261128` | `23a1d5e32d65f7285a3631f3a7dbb7d2aa5e70f7` | `codex/public-api-interview-detail-read-20261129` | `b1ee774595959eef80bb5774d20e47f2a10365fa` | #217 |
| #220 | Reject ambiguous XML markup in XLSX data migration imports | yes | `codex/data-migration-xlsx-row-integrity-20261128-r8` | `d745b6eb1ebddfbd6f7d9984dcf60cc9e45ad38f` | `codex/data-migration-xlsx-xml-boundaries-20261129-r9` | `dea0ba8c8fb8dabc21c0a14a34bbfdd03ba6b5a5` | #218 |
| #221 | Make candidate submissions a first-class portable data entity | yes | `codex/data-migration-xlsx-xml-boundaries-20261129-r9` | `dea0ba8c8fb8dabc21c0a14a34bbfdd03ba6b5a5` | `codex/data-migration-submission-portability-20261129-r10` | `00874e69dd8039d833e5eda6eb1dd8c4a1c3d27f` | #220 |
| #222 | Add normalized Submission detail and transactional pipeline webhooks | yes | `codex/public-api-interview-detail-read-20261129` | `b1ee774595959eef80bb5774d20e47f2a10365fa` | `codex/public-api-submission-detail-outbox-20261129` | `6cb9c9562571fd665116625e81dc674b8a5ff537` | #219 |
| #223 | Preserve original CSV and XLSX source rows in migration errors | yes | `codex/data-migration-submission-portability-20261129-r10` | `00874e69dd8039d833e5eda6eb1dd8c4a1c3d27f` | `codex/data-migration-source-row-errors-20261129-r11` | `83eef2692156e4dfd3578def305edf452eb7c75a` | #221 |
| #224 | Add normalized placement detail API and transactional lifecycle webhooks | yes | `codex/public-api-submission-detail-outbox-20261129` | `6cb9c9562571fd665116625e81dc674b8a5ff537` | `codex/public-api-placement-detail-outbox-20261129` | `4722481d50b9104887882abc2e9242c8d77a32bc` | #222 |
| #225 | Preserve recruiter ownership relationships in portable data migration | yes | `codex/data-migration-source-row-errors-20261129-r11` | `83eef2692156e4dfd3578def305edf452eb7c75a` | `codex/data-migration-preserve-business-owner-links-20261129-r12` | `37115e3db9246a3cbdbd93d1bdc7e772e31d96d7` | #223 |
| #226 | Validate AI credit ledger calendar months and safe limits | yes | `codex/ai-credit-fifo-admin-adjustments-20261128-r1` | `67b7cd137a21cc68c8887a5def9cf3a862c89392` | `codex/ai-credit-ledger-month-validation-20261129-r1` | `c31d748308f5a1089f24766510af8ad65eb2881a` | #169 |
| #227 | Add normalized agreement detail and transactional lifecycle webhooks | yes | `codex/public-api-placement-detail-outbox-20261129` | `4722481d50b9104887882abc2e9242c8d77a32bc` | `codex/public-api-agreement-detail-outbox-20261129` | `7a0514e82c5309ad07da06bb2eb0356fd48da198` | #224 |
| #229 | Integrate tenant-scoped Data Migration into the main-based Worker | yes | `codex/worker-cutover-integration-main-20261128-r11` | `820a86f6a5b676b53ca992f8df49caf3b4461ebf` | `codex/worker-main-data-migration-integration-20261129-r2` | `780f4c736538d365c8d8df975f0b515ad22f4c8c` | root |
| #230 | Make Node AI credit reservations durable and Cashfree sandbox-only | yes | `codex/worker-ai-consent-grant-withdraw-20261128-r1` | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` | `codex/node-cloud-ai-credit-reservations-20261129-r1` | `2ffb1e436306d5329072d5e955994a34e28465ae` | #197 |
| #231 | Block production Cashfree access from the Node API fallback | yes | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/cashfree-node-sandbox-only-20261129-r1` | `86ffe6d843a3d0bc2727bdb38e0ef5bc72dc1e5c` | root |
| #232 | Add bounded Public API invoice and collection detail reads | yes | `codex/public-api-agreement-detail-outbox-20261129` | `7a0514e82c5309ad07da06bb2eb0356fd48da198` | `codex/public-api-finance-detail-20261129` | `27049375822124b7c9d84970653e3c91207649f8` | #227 |
| #233 | Allow custom field mapping for client recruiter ownership | yes | `codex/worker-main-data-migration-integration-20261129-r2` | `780f4c736538d365c8d8df975f0b515ad22f4c8c` | `codex/data-migration-client-owner-mapping-20261129-r13` | `6a137a3eeefcbd89bd9baf8f3b58aa9ad68e9502` | #229 |
| #234 | Add transactional payment receipt and void webhooks | yes | `codex/public-api-finance-detail-20261129` | `27049375822124b7c9d84970653e3c91207649f8` | `codex/payment-ledger-webhook-outbox-20261129` | `45cc2672a1474297b9abee794d78e32bd7e3c9bc` | #232 |
| #235 | Restrict private attachment payloads to the root document field | yes | `codex/data-migration-client-owner-mapping-20261129-r13` | `6a137a3eeefcbd89bd9baf8f3b58aa9ad68e9502` | `codex/data-migration-root-attachment-authorization-20261129-r14` | `5ffe5547c49b5a0a6fc532219d62fad0df9fd2e3` | #233 |
| #236 | Normalize invoice, adjustment, and collection follow-up persistence | yes | `codex/payment-ledger-webhook-outbox-20261129` | `45cc2672a1474297b9abee794d78e32bd7e3c9bc` | `codex/normalized-invoice-followup-ledger-20261129` | `326bb2d1c1f3cee30d57dcc094155e09b78d2004` | #234 |
| #237 | Verify isolated Preview tenant routing for Data Migration | yes | `codex/data-migration-root-attachment-authorization-20261129-r14` | `5ffe5547c49b5a0a6fc532219d62fad0df9fd2e3` | `codex/data-migration-preview-tenant-e2e-20261129-r1` | `af1e947bb6ef4eb0be33833b43a71d7935c5d02e` | #235 |
| #238 | Add transactional invoice and adjustment webhooks | yes | `codex/normalized-invoice-followup-ledger-20261129` | `326bb2d1c1f3cee30d57dcc094155e09b78d2004` | `codex/invoice-adjustment-webhook-outbox-20261129` | `87893da0a4f873872d798d6d8b1ab915c39e9b2a` | #236 |
| #239 | Reject service keys and conflicting submission IDs in data exports | yes | `codex/data-migration-preview-tenant-e2e-20261129-r1` | `af1e947bb6ef4eb0be33833b43a71d7935c5d02e` | `codex/data-migration-export-integrity-20261129-r12` | `cc2b8b6f833ca0a400d8f28cf129a6edb8208bf8` | #237 |
| #240 | Integrate tenant-scoped Data Migration into current Cloudflare Worker foundation | yes | `codex/worker-cutover-integration-main-20261128-r11` | `a1e963dfd2319c24259a57dbf0eee6f161cfb2de` | `codex/worker-data-migration-current-foundation-20261129-r1` | `1fb5f39cd4898000da1be296863e4e00fc9b18d0` | root |
| #241 | Add precise recruiter and vendor lifecycle webhooks | yes | `codex/invoice-adjustment-webhook-outbox-20261129` | `87893da0a4f873872d798d6d8b1ab915c39e9b2a` | `codex/normalized-partner-registry-webhooks-20261129` | `0c2c001e266622a1fe7a2154212384fdcc09a529` | #238 |
| #242 | Normalize recruiter/vendor ownership and tenant assignments | yes | `codex/normalized-partner-registry-webhooks-20261129` | `f52c61317bf3cb9968b784eed8a05eb5e9093b18` | `codex/normalized-partner-ownership-20261129` | `1faf0586054842e08b5a77408fae71ff60f8c196` | root |
| #243 | Reconcile Data Migration Worker integration with current Platform Foundation | yes | `codex/worker-cutover-integration-main-20261128-r11` | `fdae107c7072a922112b3ebf0209ddececc06c26` | `codex/data-migration-reconcile-current-worker-20261129-r1` | `f7d7c5c4f5aab787c038c773d022bc47822ff8a4` | root |
| #244 | Require explicit Cashfree sandbox mode on the current Worker foundation | yes | `codex/worker-cutover-integration-main-20261128-r11` | `fdae107c7072a922112b3ebf0209ddececc06c26` | `codex/cashfree-sandbox-guard-current-worker-20261129-r1` | `68c66497f91074dae636a969c8917f295eb88571` | root |
| #246 | Combine tenant-scoped Data Migration with canonical Public API Worker routes | yes | `codex/public-api-current-worker-integration-20261129-r1` | `a53e2d11101265868e45b8adf9facaa5c6f7ed25` | `codex/data-migration-public-api-integration-20261129-r1` | `3d6c2f5fe509802ebc93841fb249d7e0ba339d19` | root |
| #247 | Reject conflicting duplicate Candidate Submission imports | yes | `codex/data-migration-public-api-integration-20261129-r1` | `3d6c2f5fe509802ebc93841fb249d7e0ba339d19` | `codex/data-migration-import-submission-conflicts-20261129-r1` | `09f710ad5cc12f2b0c528ed950506f06d9961b08` | #246 |
| #248 | Use durable tenant-scoped reservations for Node AI generation | yes | `codex/worker-cutover-integration-main-20261128-r11` | `0ade86a3a43147a1968301ed05c05454950fc397` | `codex/node-ai-credit-reservations-current-migration-stack-20261129-r1` | `8d009029a8c9b09a196e1cb9ded88a69cee3e9e3` | root |
| #249 | Recheck active owner membership on Public API integration reads | yes | `codex/data-migration-import-submission-conflicts-20261129-r1` | `09f710ad5cc12f2b0c528ed950506f06d9961b08` | `codex/public-api-active-owner-membership-guard-20261129-r1` | `c43184799fe72d68c608f150d3cbf4f0e7ea4c69` | #247 |
| #250 | Add tenant-scoped AI entitlements, subscriptions and FIFO billing RPCs | yes | `codex/node-ai-credit-reservations-current-migration-stack-20261129-r1` | `8d009029a8c9b09a196e1cb9ded88a69cee3e9e3` | `codex/ai-entitlements-and-fifo-credit-migrations-20261129-r1` | `25725d1761ca10d49880e2785ebd85dd5a7cd933` | #248 |
| #251 | Require active workspace owner membership for Data Migration jobs | yes | `codex/data-migration-public-api-integration-20261129-r1` | `3d6c2f5fe509802ebc93841fb249d7e0ba339d19` | `codex/data-migration-active-owner-membership-guard-20261129-r1` | `f16b97ef00e7bf86a439a9fe250135f53283a107` | #246 |
| #252 | Require active owner role for subscription, billing and AI consent mutations | yes | `codex/ai-entitlements-and-fifo-credit-migrations-20261129-r1` | `25725d1761ca10d49880e2785ebd85dd5a7cd933` | `codex/ai-billing-owner-role-lock-20261129-r1` | `3d9adf876a0e938cb9caf6564570cf7d5b3e958d` | #250 |
| #253 | Add executable webhook receiver HMAC and replay-protection tests | yes | `codex/worker-cutover-integration-main-20261128-r11` | `0ade86a3a43147a1968301ed05c05454950fc397` | `codex/webhook-receiver-replay-tests-20261129-r1` | `767d722698a395f4716bef6cbfab918d53c317d2` | root |
| #255 | Fix webhook 204 success response test fixture | yes | `codex/worker-cutover-integration-main-20261128-r11` | `f16b5a142ff4df0efd7a00e26f8d6df184009cae` | `codex/webhook-204-response-test-fix-20261129-r1` | `2367271f43cfc3a8814b62b5da76ad7290dcee0e` | root |
| #256 | Make Data Migration owner authorization atomic with every RPC | yes | `codex/worker-cutover-integration-main-20261128-r11` | `f16b5a142ff4df0efd7a00e26f8d6df184009cae` | `codex/data-migration-atomic-owner-rpc-guard-20261129-r1` | `8b37c5ff499786c5163936ee9c3fdce3932bf0d1` | root |
| #257 | Port durable tenant-scoped AI credit reservations to current foundation | yes | `codex/data-migration-atomic-owner-rpc-guard-20261129-r1` | `8b37c5ff499786c5163936ee9c3fdce3932bf0d1` | `codex/node-ai-credit-reservations-atomic-data-migration-base-20261129-r1` | `e979a1ec1945e6d76dbcdc3dd73df0223d3e5f17` | #256 |
| #259 | Make private attachment imports crash-resumable and idempotent | yes | `codex/data-migration-atomic-owner-rpc-guard-20261129-r1` | `8b37c5ff499786c5163936ee9c3fdce3932bf0d1` | `codex/data-migration-durable-attachment-resume-20261129-r1` | `d5030ad4ff7ee905cee79887c44c2384611f73be` | #256 |
| #260 | Port tenant-scoped Gemini generation and durable AI credits to current Worker | yes | `codex/data-migration-durable-attachment-resume-20261129-r1` | `d5030ad4ff7ee905cee79887c44c2384611f73be` | `codex/worker-gemini-current-data-migration-20261129-r1` | `49b64ea00c7bd41113cf395276d1bb54648b1f7e` | #259 |
| #262 | Integrate atomic Data Migration authorization and resumable attachments on current API Worker | yes | `codex/data-migration-active-owner-membership-guard-20261129-r1` | `f16b97ef00e7bf86a439a9fe250135f53283a107` | `codex/data-migration-atomic-attachments-current-api-20261129-r1` | `9a806dec566eb693dff11d428727f3ac73b4fa10` | #251 |
| #263 | Port atomic Data Migration authorization and resumable attachments onto current Worker foundation | yes | `codex/worker-cutover-integration-main-20261128-r11` | `bac75d8d7efc07e1aede6740a02244d5a106fafa` | `codex/data-migration-current-platform-owner-attachments-20261129-r3` | `d015deffddb960c8d817edfedb0b1a87216d95ed` | root |
| #264 | Port owner-only API & Webhooks UI onto current Platform Foundation | yes | `codex/worker-cutover-integration-main-20261128-r11` | `bac75d8d7efc07e1aede6740a02244d5a106fafa` | `codex/public-api-admin-ui-current-platform-20261129-r3` | `d4fa2af79d8e4bdc95512f9394cc24b55fcc5a88` | root |
| #265 | Port Worker-native Gemini generation and durable AI credits onto current platform | yes | `codex/data-migration-current-platform-owner-attachments-20261129-r3` | `d015deffddb960c8d817edfedb0b1a87216d95ed` | `codex/worker-gemini-current-platform-data-migration-20261129-r4` | `1cb38ef70ef58f1cdd50bbb2bb2094e426160d72` | #263 |
| #266 | Add tenant-scoped subscription, FIFO credits and Cashfree lifecycle persistence | yes | `codex/worker-gemini-current-platform-data-migration-20261129-r4` | `1cb38ef70ef58f1cdd50bbb2bb2094e426160d72` | `codex/worker-billing-subscription-cashfree-current-20261129-r5` | `443a71b879c4ac2407f6969cd7fbbcf58342e3bb` | #265 |
| #267 | Add tenant-scoped Cashfree sandbox checkout and webhook Worker routes | yes | `codex/worker-billing-subscription-cashfree-current-20261129-r5` | `443a71b879c4ac2407f6969cd7fbbcf58342e3bb` | `codex/worker-cashfree-sandbox-routes-20261129-r1` | `a1ec3d790305d1c056807ddf8fb86ed999ef9367` | #266 |

## Exact dependency edges
| Parent PR | Child PR | Exact shared SHA (`parent.head.sha = child.base.sha`) |
|---:|---:|---|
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
| #25 | #33 | `1d9f29e41086f20bd6af0aa74b6144b731a071b5` |
| #33 | #43 | `d5fa8b1e2b63277374d4f3814a2b2dfb8dbd37b7` |
| #36 | #40 | `f10d9f7d79fc43c5a4ad241de2181b27522fecfd` |
| #38 | #41 | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` |
| #43 | #46 | `38b20250cf543e00bb21eadd305eb2f58419eb5d` |
| #46 | #51 | `6bc062e9b01023c59759245d23af1ca4039607af` |
| #49 | #60 | `d7c3988505baca0cbf94d5b04286e843958f154c` |
| #54 | #56 | `6205e99758883e2685dae9cbc16ae2d2ac2ac579` |
| #60 | #63 | `b69eb20b514158918c5ca1d73b308a622aa2b938` |
| #63 | #72 | `048feddc32e77632254570f74295b294339e8644` |
| #68 | #71 | `ec8a7d44f9627ac505a37d9c7f9beeee8f64c5ef` |
| #71 | #74 | `5b86dffd55a27d283287a367d67204c9b4ebeace` |
| #72 | #78 | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` |
| #72 | #89 | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` |
| #78 | #81 | `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` |
| #81 | #83 | `ecb4fc65fbc85d13cf2fdd72f94329b0dfbebad0` |
| #83 | #84 | `66fcdfaddb07e4e03b657e6ea54ca29ebd90d225` |
| #84 | #86 | `bd8636fabda7d9ff434cd9bc36870f459f06f9a4` |
| #89 | #94 | `51183264ae6d714782bd4373a0af1642b9a2f41b` |
| #94 | #97 | `832928d7fde50580504b33bb579e268519a53990` |
| #104 | #107 | `50ba8cbe80e245af53872e1cc303a62959d08c86` |
| #105 | #108 | `a2046f7af7a29dc949855c0726dbca8ad7715b31` |
| #107 | #110 | `9034e352dfdec65505d6edc34c52c4103181d233` |
| #108 | #111 | `726bfad3e51273ae892ebf532ef68494804befb2` |
| #110 | #113 | `32d1386e2c2151c2febed75108df875d682e8ebf` |
| #111 | #114 | `f5250dc514f72def1316857bb32fd77dbb992a1a` |
| #116 | #122 | `decc98463866076761477aee5748367567a60d64` |
| #118 | #120 | `68497f9aad815041cec7ee3058a88313380be78d` |
| #119 | #121 | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` |
| #120 | #123 | `593f28929037d7413292304a59adb46a49379031` |
| #121 | #124 | `79816b1abd22c82d76a72354b524860cade9c7ad` |
| #124 | #126 | `247a3c3cf6b279cb321c9921625bd93c4b646c5b` |
| #124 | #127 | `247a3c3cf6b279cb321c9921625bd93c4b646c5b` |
| #125 | #128 | `d7687588f18ab2d76f432d5416b36bfedc9ed744` |
| #126 | #129 | `e04498a8ded6d5f06e7b89630ba50ac4b6bf43ca` |
| #127 | #130 | `e4678f7604b29ae2650f65ddb9f98ff0746746ce` |
| #128 | #131 | `82634100d50f701462e04e3b4a5c65b00675ccb8` |
| #129 | #132 | `3c6de1a4637c688ff3c07190fd377469ead20ef7` |
| #130 | #133 | `0e5e95ea3c50df4f1dadcc2c6c791673678b24d5` |
| #132 | #136 | `4dab20f1e48ce8e783a76246e1bb6eae2e7665f3` |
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
| #169 | #172 | `67b7cd137a21cc68c8887a5def9cf3a862c89392` |
| #169 | #173 | `67b7cd137a21cc68c8887a5def9cf3a862c89392` |
| #169 | #226 | `67b7cd137a21cc68c8887a5def9cf3a862c89392` |
| #170 | #175 | `932ccf663db70aab91751646b099f7c322ca67a5` |
| #171 | #174 | `2f2df6371a335d18874d27a89a8c6a78854286ec` |
| #172 | #176 | `071df2982f3b40f46e9f274050fc9e8ff7a38ad5` |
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
| #247 | #249 | `09f710ad5cc12f2b0c528ed950506f06d9961b08` |
| #248 | #250 | `8d009029a8c9b09a196e1cb9ded88a69cee3e9e3` |
| #250 | #252 | `25725d1761ca10d49880e2785ebd85dd5a7cd933` |
| #251 | #262 | `f16b97ef00e7bf86a439a9fe250135f53283a107` |
| #256 | #257 | `8b37c5ff499786c5163936ee9c3fdce3932bf0d1` |
| #256 | #259 | `8b37c5ff499786c5163936ee9c3fdce3932bf0d1` |
| #259 | #260 | `d5030ad4ff7ee905cee79887c44c2384611f73be` |
| #263 | #265 | `d015deffddb960c8d817edfedb0b1a87216d95ed` |
| #265 | #266 | `1cb38ef70ef58f1cdd50bbb2bb2094e426160d72` |
| #266 | #267 | `443a71b879c4ac2407f6969cd7fbbcf58342e3bb` |

## Relevant branch refs without a matching open PR head
| Branch | Head SHA |
|---|---|
| `codex/ai-billing-current-worker-integration-20261129-r1` | `3362f3519ca22391e8756e45183de40f0e8210f8` |
| `codex/ai-credit-db-reservations-2026-11-27` | `c814b0c6673f9ece21f877904a0b2195f27ec58a` |
| `codex/ai-credit-db-reservations-2026-11-27-v2` | `287aa11a8a2cad4ddec42b28227002960f1b739c` |
| `codex/ai-credit-purchased-admin-spend-order` | `d0035d98b7a3950f4dd4c35c9c73f7699e847932` |
| `codex/candidate-consent-ledger-worker-parity-20261128` | `32f6780e167ee386847d51d5690650892241bf77` |
| `codex/cloudflare-edge-health-route` | `f344fa11e22c4f3549b0ea1cd46757b7cf6cc67b` |
| `codex/core-candidate-document-ledger` | `de5a8d4b8540f69505f28f0565308cbef4a0debc` |
| `codex/core-offer-document-completion-guard` | `c19af4edca0b2fcc9a9a0673b2d1f90321aa3a24` |
| `codex/data-migration-same-environment-archive-guard-20261129-r1` | `4e7e5d4752b55af26c299f2f1e151f8f3ee3b065` |
| `codex/data-migration-security-hardening-20261128-r1` | `f8e2c845ea62b10044f96679ef08dd8d7063db42` |
| `codex/encrypted-tenant-backup-export-20261127` | `2ed053fba7b630e36543baba771142eb59b0fd41` |
| `codex/gemini-api-integration-20261127` | `fefb91f24b85919b13fe3dbe4137fcc79743a1df` |
| `codex/node-ai-credit-reservations-current-worker-20261129-r1` | `fdae107c7072a922112b3ebf0209ddececc06c26` |
| `codex/public-api-admin-ui-canonical-20261129-r2` | `f2960b1ab14fd0d6b5e8613f2a7a8494f8e143a1` |
| `codex/public-api-current-worker-integration-20261129-r1` | `a53e2d11101265868e45b8adf9facaa5c6f7ed25` |
| `codex/public-api-integrations-ui-20261129-r1` | `4ac3a17d3935c9599add73f5033f472a57a8aaec` |
| `codex/worker-ai-billing-rpc-routes-20261127` | `ceac71c7b7f30069d730f7abb2e355db38b51f24` |
| `codex/worker-api-origin-hardening` | `9db19d1492bb5258ad88c45c51a1cc64afc34347` |
| `codex/worker-auth-session-routes` | `d9058931da99ab0181cd2c9713913cc65c081b87` |
| `codex/worker-billing-lifecycle-integrated-20261128` | `00bed96ca5339020630e74fd8f730047d4173c12` |
| `codex/worker-document-api` | `7c4f698b7d857fa45608bb95f1f8973058eff356` |
| `codex/worker-gemini-current-public-api-stack-20261129-r1` | `d5a0dc3eec29f55076b8b6cad98fdaed54e57d67` |
| `codex/worker-main-data-migration-integration-20261129-r1` | `ad54683d81788fd74f5a4e47e9421147f7e3a277` |
| `codex/worker-native-login` | `404cc9f6821fc2aa857767643a22d1effdabf324` |
| `codex/worker-password-compatibility` | `fba8d5442172ed6ebfc0fd56409c4e288d8e0d8a` |
| `codex/worker-private-document-storage` | `07cf7d38afbdfb64d27ebba3519f53e824538eef` |
| `codex/worker-session-store` | `39da20bf4b057d91354da33d1826b21376659bae` |
| `codex/worker-settings-api` | `f925c9a1d597daeda157b28dea551ab293c1205c` |
| `codex/worker-supabase-tenant-store` | `71696a10a801d79c20b198f2ef80c99c0ad7ed5f` |
| `codex/worker-team-read-routes` | `ac36fd512e2db97d886a910d26bec7ad79c15632` |
| `codex/worker-workspace-api` | `f3f9b3abb702a0760d4f95419a23ba6b1d82ac1a` |

## Current integration PR
- PR: [#188](https://github.com/recruitosapp-collab/RecruitOS/pull/188).
- Base: `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Current Run 29 integration head before this audit document commit: `24bf676a47a70d2b2316b48137842758173dad0e`.
- The selective #264 Admin UI/Public API header patch is represented by commit `24bf676a47a70d2b2316b48137842758173dad0e`; source PR #264 remains open. No source branch was used as a fast-forward target.
- No force-push, rebase, source PR closure, production DB write, or Preview-to-production copy was performed in Run 29.
