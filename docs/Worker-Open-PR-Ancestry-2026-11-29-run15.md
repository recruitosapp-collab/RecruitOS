# RecruitOS Worker and open-PR ancestry audit — Run 15

**Audit time:** 2026-11-29 01:58 IST  
**Repository:** recruitosapp-collab/RecruitOS  
**Main SHA:** `b714c7a6840ca05a1760b106e3437d2c2667beba`  
**Integration PR:** [#188](https://github.com/recruitosapp-collab/RecruitOS/pull/188)  
**Integration branch:** `codex/worker-cutover-integration-main-20261128-r11`  
**Integration head at audit snapshot:** `7faca9133457f8f15e3ef183902abfb890f0aa34`  
**Exact comparison:** 180 ahead / 0 behind; merge base is the exact main SHA. GitHub reports the PR open, Draft and mergeable.

## Repository-wide open PR graph

Both pages of the GitHub open-pull-request endpoint were read: **200 open PRs**. A title/head/base keyword filter identified **159 Worker/cutover-related PRs**. Exact SHA matching across all 200 open PRs found **174 parent-head to child-base edges and 26 roots**.

The full unchanged edge table from Run 14 remains in [the prior exact ledger](Worker-Open-PR-Ancestry-2026-11-29-run14.md). The exact graph delta in this run is:

| Change | Parent | Child | Exact matching SHA |
|---|---:|---:|---|
| Added | #221 | #223 | `00874e69dd8039d833e5eda6eb1dd8c4a1c3d27f` |
| Added | #219 | #222 | `b1ee774595959eef80bb5774d20e47f2a10365fa` |
| Removed | #20 (no longer open) | #21 | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` |

This produces 174 current edges and 26 roots. The current root set is listed below with each open PR's exact head and base SHA.

### Current dependency roots

| PR | Title | Head SHA | Base SHA |
|---:|---|---|---|
| #188 | Add clean main-based Worker cutover guard, public API reservations and health parity | `7faca9133457f8f15e3ef183902abfb890f0aa34` | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| #137 | Route /api/health to Cloudflare Worker | `984b516f1e0fef8dc13ca75ec1147c6dccb1b2fa` | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| #135 | Define Cloudflare-only backend migration for RecruitOS | `b51e9dfc2ac22ba6213b75dd57b1a65025566a26` | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| #118 | Add durable, tenant-scoped AI credit reservations | `68497f9aad815041cec7ee3058a88313380be78d` | `0af269c83f5012f7c4dfcc06da78f38583be0c1b` |
| #115 | Establish RecruitOS consolidation inventory and release gates | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| #105 | Guard durable session creation with active tenant membership | `a2046f7af7a29dc949855c0726dbca8ad7715b31` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` |
| #104 | Fail closed on incomplete Cashfree payment verification | `50ba8cbe80e245af53872e1cc303a62959d08c86` | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| #102 | Add read-only postflight for live tenant RLS and grants | `18a19af5517ec81a8f515253eb2d2d04354aac64` | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| #93 | Add review-first PDF and DOCX resume text extraction | `d6de7c427c2b42693539fcd6b8499c70178265d1` | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| #76 | Fail closed on invalid plan entitlements and usage limits | `83a3b33bbcf5d9951e31ad542a194b6a85378a65` | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| #69 | Fail closed on cross-tenant Supabase store responses | `5c68e5d2648691f6b48a042a047e1d37b40bb943` | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| #66 | Add review-first DPDP privacy request workflow foundation | `fab59253fb90adef1bac5441a1a9fb32209d4a44` | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| #62 | Reject invalid candidate CV retention dates | `19ea4380f1c334eb803680778ca213d4b3115242` | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| #59 | Enforce audited interview scheduling and outcome lifecycle | `59d1d4e01892714b2a9b7e7b4ebeb9ce7458ef2a` | `90505007498e26181e83f77bea601bd5b638b127` |
| #57 | Gate AI credit Worker routes on verified reservation schema | `f51304c4814b9dec98795bb79ffd28e301e7a65e` | `0fe50a14b4719297ed52207523cb8b41a3da53f0` |
| #54 | Add owner-only AI credit stale-hold reconciliation | `6205e99758883e2685dae9cbc16ae2d2ac2ac579` | `e5c001cb417c5ca7e9f467a60037f7842e42fd31` |
| #53 | Enforce audited replacement guarantee case lifecycle | `379756fa9ce69a78eaa95fa689fad90438ff3650` | `9e409b9856d3d90ff9e5bf2f1fe0cd07761bc0d1` |
| #52 | Fix RecruitOS demo E2E workflow findings | `ee6804301c3b1bebee873bce634025b19ab55a5f` | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| #49 | Require valid, isolated Cloudflare Preview tenant configuration | `d7c3988505baca0cbf94d5b04286e843958f154c` | `5dcabb74e02172d309be22f8e2b25bd09f244002` |
| #37 | Harden collection receipts with audited void and reconciliation lifecycle | `c3c542f7acf62590fd0d40a2a3680f24db228d28` | `c19af4edca0b2fcc9a9a0673b2d1f90321aa3a24` |
| #36 | Fix CV assistant JSX blocking Cloudflare preview builds | `f10d9f7d79fc43c5a4ad241de2181b27522fecfd` | `f0e88a2b6b52712ecbe0f7aaa200d88695c971cb` |
| #34 | Require active tenant membership for durable session creation | `f1d5e766392f9d8785c7e2304a782214955cdd76` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` |
| #28 | Fail closed when cloud persistence lacks tenant context | `9e2646a664dd9c54ca12254bd277eeee6e218606` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` |
| #26 | Add read-only tenant registry migration preflight | `e5fcb06a05d42ad53ef441448a98efabf04283ea` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` |
| #24 | Validate recruiter incentive lifecycle and payment records | `61e8fee80cf0a13446fd4ddd922d73f6b4817b36` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` |
| #21 | Add gated Worker-native workspace backup and restore | `d5dc489c423470431946308530ed4d544936d5ab` | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` |

### Important current dependency paths

- Worker foundation: #170 → #175 → #177 → #179 → #183 → #186 → #187.
- Public API/webhooks: #187 → #191 → #192 → #189 → #193 → #195 → #200 → #201 → #202 → #203 → #205 → #207 → #210 → #212 → #213 → #215 → #217 → #219 → #222.
- Admin Data Migration: #189 → #194 → #196 → #198 → #199 → #204 → #206 → #208 → #211 → #214 → #216 → #218 → #220 → #221 → #223.
- AI consent: #182 → #185 → #197 → #209.
- Core ATS: #143 → #145 → #151 → #155 → #158 → #162 → #165 → #168 → #171 → #174 → #178 → #181.

Do not wholesale-merge #187 or #194: both overlap the canonical Worker entrypoint/route registry. #194 remains the preferred Admin Data Migration line over #190, but its internal owner-session auth must stay separate from Public API bearer-key auth. #151 and #186 still need a single Workspace/Placement handler owner.

## All 61 Worker-named branches compared with main

The 61 branch names were re-enumerated. Every branch was compared against main. **50** have exact main merge base and zero commits behind; **11** are diverged.

### 50 branches with exact main ancestry

All rows below have status `ahead`, behind = 0 and merge base = `b714c7a6840ca05a1760b106e3437d2c2667beba`.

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
| `codex/worker-cutover-integration-main-20261128-r11` | 180 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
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

### 11 diverged branches — keep out of blind integration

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

No branch was force-pushed, rebased or merged as part of this audit. No source PR was closed.

## Integration branch integrity

PR #188 remains a single main-based integration branch. The code head at this audit snapshot is `7faca9133457f8f15e3ef183902abfb890f0aa34`, 180 commits ahead and zero behind main. The report update itself is appended as one separate single-parent documentation commit after this snapshot; it does not alter route code or the exact open-PR dependency edges. The latest tenant-isolation changes were appended by fast-forward updates with the previous head as the sole parent. No source PR head was used as an integration parent.

## Current Worker integration status

- One canonical route registry and one dispatcher.
- Five native route families remain default-off.
- Request tenant context is now resolved once before creating tenant/session/document repositories.
- Preview uses dedicated Preview-only Supabase URL/key, tenant ID, document key and setup token names. Preview requests reject production-named credential bindings and tenant selector overrides.
- Production tenant selection remains default-off; when enabled it requires a Preview tenant exclusion binding and remains an untrusted hint subject to session membership checks.
- Public API v1, owner setup/setup-status, Platform Admin/readiness and Cashfree webhooks cannot use the internal tenant selector.
- Exact method inventory remains 43 Node method/path combinations, 24 native Worker registrations and 19 missing combinations. See [method parity inventory](cloudflare-api-method-parity-2026-11-29.md).
- Generic document metadata/audit/private-file compensation is not complete. Keep Documents disabled.

## Render and fallback snapshot

Read-only Render inspection at 2026-11-29 01:58 IST:

- Service `recruitos-api`, ID `srv-dbuut5jl550s73bocf9g`, remains Node / main / one instance / unsuspended / maintenance off / auto-deploy off.
- Last known live deployment remains `dep-dc09s6l6e07s73c4e5pg`, commit `f39904e4f33bd94b488033fe808fb56ef0f3e59a`.
- Render recorded the deletion of `production-readiness` and branch switch to `main` on 2026-11-22 19:48:40 UTC.
- HTTP, latency, CPU, memory and instance metrics for 2026-11-27 20:28 to 2026-11-28 20:28 UTC returned empty data arrays; application logs were empty. Upstream traffic volume is unknown.
- The hard-coded Render default and one generic upstream fetch remain behind the native route/fallback guard. The exact-host allowlist rejects arbitrary production overrides and requires a separate Preview allowlist. The fallback now enforces an exact HTTPS hostname allowlist: production defaults to recruitos-api.onrender.com, production overrides require RECRUITOS_API_ORIGIN_ALLOWED_HOST, and Preview requires RECRUITOS_PREVIEW_API_ORIGIN_ALLOWED_HOST. No Render mutation or production fallback change was made.

## Validation and deployment

- Focused isolated Node harness: request-tenant tests 15/15 passed; route-config environment-binding tests 7/7 passed. These are focused tests, not a full repository test suite.
- Full `npm test`, Vite build and oxlint remain pending because a complete local checkout/dependency tree is unavailable; GitHub DNS resolution from the container failed.
- PostgreSQL migration compile/replay/rollback/concurrency tests and authenticated two-tenant E2E remain pending.
- The current integration head has not been deployed to an isolated RecruitOS Cloudflare preview and has no current-head edge HTTP/auth/frontend E2E acceptance.
- No GitHub Actions dispatch, rerun or retry was performed.

## Release gates

1. Reconcile #151 Placement Registry with #186 atomic Workspace and complete Platform Admin ownership.
2. Integrate billing/Cashfree, AI, privacy, Public API/webhooks and one Admin import/export chain in exact dependency order.
3. Complete generic document metadata/audit atomicity and private-file staging/compensation/recovery.
4. Run full Node tests, Vite build and oxlint locally.
5. Compile/replay/rollback migrations in disposable PostgreSQL; test concurrency and two-tenant isolation.
6. Deploy the current PR head to isolated RecruitOS staging with separate Preview Supabase credentials and a real static ASSETS build.
7. Prove password compatibility, auth/session, tenant isolation, CRUD, billing/Cashfree, documents, imports/exports, webhooks and frontend E2E; verify Observability and rollback.
8. Only then disable fallback in controlled stages and verify rollback.

No production DB writes/migrations, Preview-to-production copies, Render mutations, source PR closures, force-pushes or Recruzant AI work occurred.
