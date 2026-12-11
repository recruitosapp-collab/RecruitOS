# Worker cutover integration review — 2026-11-28

## Integration branch

- Base branch: `main`
- Exact base SHA: `b714c7a6840ca05a1760b106e3437d2c2667beba`
- Branch: `codex/worker-cutover-integration-main-20261128-r11`
- Scope: one main-based Worker consolidation candidate: canonical route registry/dispatcher, five default-off native route families, bounded request parsing/path normalization, fail-closed handler behavior, atomic owner/team/settings/workspace persistence adapters and source-only migrations, health parity, public-path no-proxy reservations and an opt-in global fallback guard.
- No source PR was merged, rebased, force-pushed, closed or rewritten.

## Repository and branch inventory

Fresh GitHub REST inventory returned 192 open PRs; 190 match the broad Worker/cutover scope. Exact parent-head/base-SHA matching found 169 dependency edges and 23 roots. The worker branch search returned 61 branches; every branch was compared individually against exact main.

### Branch ancestry against main

- 50 branches have merge base exactly `b714c7a6840ca05a1760b106e3437d2c2667beba` and zero commits behind. Many are 100–600 commits ahead because they are stacked on long unmerged dependency chains; their trees are not independent feature increments.
- 11 branches are diverged and must not be fast-forwarded or cherry-picked blindly:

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

The branch `codex/worker-billing-lifecycle-integrated-20261128` now resolves successfully at 413 ahead / 0 behind with exact main merge base; its earlier compare 404 was transient.

## Active dependency chains and conflicts

### Platform foundation / fallback / admin

- PR #115 is a direct child of main (122 commits, exact base SHA above); PR #119 is a direct child of #115 at its exact head `d3fff523ef4f3a681fb0dfec975b230d3a94681f`.
- Platform/admin chain: #156 → #159 → #161 → #163 → #170 → #175 → #177 → #179 → #183 → #186 → #187. Each child base SHA was checked against its immediate parent head.
- PR #153 is a separate child of PR #145 and also edits `worker.js`, `routeConfig.js` and the fallback helper. Its current `worker.js` diff contains the invalid statement `if isApiRequest {` and references `isApiRequest` in the preview guard before its later `const` declaration. It is not safe to integrate wholesale.
- PR #156 contains a later fallback-guard implementation, but its branch includes a large upstream dependency chain. PR #188 ports only the small standalone helper/guard contract, not that branch's whole tree.
- PR #137 is a clean two-commit PR directly based on the exact main SHA. Its one-line `/api/health` alias and two tests are compatible and are included in PR #188.

### Core ATS/CRM and workspace conflicts

- #139 → #141 → #142 → #143 → #145 → #151; #184 is the Interviews UI child of #151.
- #151 and #186 both change `worker-api/workspaceRoutes.js` and `worker-api/tenantStore.js`. The final integration must preserve both `listPlacementRegistry` and `replaceWorkspaceWithAudit`; neither source branch was merged here.
- #165/#168 agreement registry and UI, #158/#162 invoice/collections reads/UI, and #171/#174 submission registry/UI form additional dependent read-side chains. UI flags remain default-off pending staging.

### AI / billing / Cashfree

- #157 → #160 → #164 → #167 → #169, with #172 → #176 for Cashfree AI-credit top-ups/raw-byte webhook verification and #173 → #180 → #182 → #185 for adjustment UI, Gemini model discovery and UTF-8 TXT extraction.
- #154 → #156 is a parallel AI/billing/fallback ancestry; it must be reconciled with the #157/#160 billing chain before the shared `worker.js` and route registry can be consolidated.
- #164/#173/#182/#185 all change Worker route registration/dispatch. #176 owns exact-byte Cashfree verification and must not be replaced with the general JSON reader.

### Privacy and public integrations

- #178 → #181 is the privacy-request chain; #181 modifies `worker.js`, `routeConfig.js` and Worker tests but remains default-off and its migration is unapplied.
- #186 → #187 adds public API/webhooks. #187 modifies `worker.js`, `routeConfig.js` and `wrangler.jsonc`, including a scheduled dispatcher. Its three SQL migrations are source-only; public reads still use compatibility snapshots, specialized normalized writes are not all wired to the outbox, and endpoint DNS-rebinding/egress controls remain release gates. It must be integrated only after the platform route registry and single scheduled-handler contract are reconciled.

## Included in this clean main-based increment

1. Route `GET /api/health` to the existing Worker health response, reusing PR #137's compatible behavior.
2. Add `worker-api/legacyFallback.js` and call it after all currently native handlers but before API-origin validation and upstream `fetch`.
3. Keep the Render origin and proxy code unchanged. The guard activates only when `RECRUITOS_DISABLE_LEGACY_API_FALLBACK === 'true'`; production remains on the current fallback until staging acceptance.
4. Add helper and Worker regression tests proving the explicit guard returns a no-store 501 and makes zero upstream calls, while native health remains available.
5. Add the route-parity inventory and this ancestry/compatibility review.

## Explicitly not integrated

- No wholesale branch or merge commit from any stacked PR.
- No `routeConfig.js` port yet: main does not contain it, and the open branches have overlapping route families, method-family matching, billing/public API registrations and a scheduled webhook handler that need one reviewed canonical dispatcher.
- No Platform Admin, billing/Cashfree, AI, privacy, public API, webhook, backup, registry UI or normalized registry migration code copied into this branch.
- No migration applied, no production Worker deployment, no route flag/secret change, no Render configuration change or deletion.

## Render standby evidence (read-only)

The exact Render service `srv-dbuut5jl550s73bocf9g` in workspace `tea-dbuj5hdg1s2s73c16n20` remains a live standby:

- Service name `recruitos-api`, URL `https://recruitos-api.onrender.com`.
- Branch `main`; Node runtime; one instance; not suspended; maintenance mode disabled.
- Auto-deploy is off.
- Latest listed live deployment: `dep-dc09s6l6e07s73c4e5pg`, commit `f39904e4f33bd94b488033fe808fb56ef0f3e59a`, started 2026-11-20 and finished 2026-11-20.
- Service metadata last updated 2026-11-22. No service setting or deployment was changed.

## Release gates

Do not disable fallback in production or delete/suspend/modify the standby service until all Worker route families pass disposable staging: auth/session, tenant isolation, users/roles/audit, workspace CRUD, private documents and storage compensation, platform admin, billing/Cashfree, AI, imports/exports, normalized registry reads/writes, webhook delivery, privacy workflows, and frontend/browser E2E. Verify rollback by re-enabling the standby path before any final cutover. Do not claim production has switched until the production Worker configuration and smoke evidence confirm it.

## Exact open-PR parent/head SHA ledger

Each row records the PR's GitHub base SHA and head SHA at this review. For stacked PRs, the child base SHA equals the immediately preceding parent's head SHA.

| Chain | PR | Base SHA | Head SHA |
|---|---:|---|---|
| Consolidation | #115 | `b714c7a6840ca05a1760b106e3437d2c2667beba` (main) | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` |
| Consolidation | #119 | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` (#115) | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` |
| Health parity | #137 | `b714c7a6840ca05a1760b106e3437d2c2667beba` (main) | `984b516f1e0fef8dc13ca75ec1147c6dccb1b2fa` |
| Core ATS / placement | #143 | `25c56e95bd08dafadbf66048a9524aaa9dd65019` (#142) | `60505cc12a3e647306fbd5129b43eb8c7937924c` |
| Core ATS / interview | #145 | `60505cc12a3e647306fbd5129b43eb8c7937924c` (#143) | `ce3b671a5d766088a08924b1702dcd78464fb2fb` |
| Core ATS / placement | #151 | `ce3b671a5d766088a08924b1702dcd78464fb2fb` (#145) | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` |
| Core ATS / interview UI | #184 | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` (#151) | `4fbc20029a04f8d20c99da11c9cf77be0a3736ab` |
| Separate fallback / AI registry | #153 | `ce3b671a5d766088a08924b1702dcd78464fb2fb` (#145) | `612233c317e47e7d2e92ac3ac618d2413bccdf17` |
| Billing foundation | #154 | `d8c346a355b05d973fae812e50d3456a72837292` (backup-quiescence branch) | `7cd0150e0975ad2e6972f677758679b70ae93570` |
| Fallback / Platform Admin | #156 | `7cd0150e0975ad2e6972f677758679b70ae93570` (#154) | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` |
| Platform Admin | #159 | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` (#156) | `d369a02aa693da7d4c3e17f53789cdac47fa15ca` |
| Platform Admin controls | #161 | `d369a02aa693da7d4c3e17f53789cdac47fa15ca` (#159) | `e91152a2096869189b66c3ce3d035576a8538631` |
| Platform Admin SQL fix | #163 | `e91152a2096869189b66c3ce3d035576a8538631` (#161) | `d618b2224613af38dab26063f0f2c050eeb29478` |
| Route method guard | #170 | `d618b2224613af38dab26063f0f2c050eeb29478` (#163) | `932ccf663db70aab91751646b099f7c322ca67a5` |
| Streamed body limits | #175 | `932ccf663db70aab91751646b099f7c322ca67a5` (#170) | `c685c57a62b7b89743b0b8cf343421372aafa3e5` |
| Atomic team/audit | #177 | `c685c57a62b7b89743b0b8cf343421372aafa3e5` (#175) | `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730` |
| Strict team booleans | #179 | `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730` (#177) | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` |
| Atomic settings/audit | #183 | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` (#179) | `73fe1351c1369ed3dae72b974d8ceb4770aea44c` |
| Atomic workspace/audit | #186 | `73fe1351c1369ed3dae72b974d8ceb4770aea44c` (#183) | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` |
| Public API/webhooks | #187 | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` (#186) | `6f04c9cd97a315e067e3cee4776b1de575094d85` |
| Gemini/billing | #157 | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` (#139) | `6289749d8dbe22c2a8445b8822844ef84a9588ab` |
| Cashfree lifecycle | #160 | `6289749d8dbe22c2a8445b8822844ef84a9588ab` (#157) | `a39e948635b4472674d4119a404e1d133a26231a` |
| Billing route registration | #164 | `a39e948635b4472674d4119a404e1d133a26231a` (#160) | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` |
| Cashfree contract | #167 | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` (#164) | `a32d3836b08bbe576f63ed01304f33ed7e85799c` |
| FIFO credit allocation | #169 | `a32d3836b08bbe576f63ed01304f33ed7e85799c` (#167) | `67b7cd137a21cc68c8887a5def9cf3a862c89392` |
| AI credit top-up | #172 | `67b7cd137a21cc68c8887a5def9cf3a862c89392` (#169) | `071df2982f3b40f46e9f274050fc9e8ff7a38ad5` |
| Raw-byte webhook | #176 | `071df2982f3b40f46e9f274050fc9e8ff7a38ad5` (#172) | `994345e54cb671ff1e9c955143df5e208e15c244` |
| AI credit adjustment route | #173 | `67b7cd137a21cc68c8887a5def9cf3a862c89392` (#169) | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` |
| AI credit UI | #180 | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` (#173) | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` |
| Gemini model discovery | #182 | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` (#180) | `5fb27698f816505fe0d03dc8adad8edeeca90627` |
| TXT resume extraction | #185 | `5fb27698f816505fe0d03dc8adad8edeeca90627` (#182) | `a2d51392b335a5c448516ba82eae57de7a6af180` |
| Candidate duplicate/privacy | #178 | `58d814e18870bea2f425633706973740c0d45b31` (submission UI branch) | `149b6a8f3da2642a5df5cfda58a03fabb9b6a210` |
| DPDP privacy API | #181 | `149b6a8f3da2642a5df5cfda58a03fabb9b6a210` (#178) | `f8a771f856b2f704c37f9c22dd1aa183478b35e8` |

The branch heads above are snapshots at review time; if a source PR advances, refresh this ledger before attempting any integration.

### Additional early Worker / route-parity ancestry

| PR | Base branch / exact base SHA | Head branch / exact head SHA | Review note |
|---:|---|---|---|
| #3 | `main` at `0cd97f2836372dc1ab495c0718feb73c46d7b749` | `codex/tenant-isolation-foundation` at `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | 804 commits; stale base and GitHub reports not mergeable |
| #20 | `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/worker-billing-read-api` at `96f1d08044f210f9bf55a481ad6a415e558d1bf5` | Direct-main billing-read foundation |
| #21 | `codex/worker-billing-read-api` at `96f1d08044f210f9bf55a481ad6a415e558d1bf5` | `codex/worker-backup-restore` at `d5dc489c423470431946308530ed4d544936d5ab` | Child of #20 |
| #47 | `codex/worker-backup-restore` at `d5dc489c423470431946308530ed4d544936d5ab` | `codex/worker-no-fallback-rollback-contract` at `47108205d351e7db3e96e983dad69bb452674bc7` | Child of #21 |
| #63 | `codex/preview-supabase-isolation-guard-v2` at `b69eb20b514158918c5ca1d73b308a622aa2b938` | `codex/worker-route-config-fail-closed` at `048feddc32e77632254570f74295b294339e8644` | Route configuration prerequisite |
| #72 | `codex/worker-route-config-fail-closed` at `048feddc32e77632254570f74295b294339e8644` | `codex/worker-request-scoped-tenant-selector` at `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | Child of #63 |
| #78 | `codex/worker-request-scoped-tenant-selector` at `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | `codex/tenant-bound-signed-backups` at `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` | Child of #72 |
| #94 | `codex/worker-concurrent-tenant-context-regression` at `51183264ae6d714782bd4373a0af1642b9a2f41b` | `codex/tenant-scoped-worker-login-throttle` at `832928d7fde50580504b33bb579e268519a53990` | Separate tenant-throttle chain |
| #139 | `codex/private-file-tenant-prefix-isolation` at `66567bff750374e6bfe1b41a3bd7c75edf8188a0` | `codex/worker-platform-admin-readonly-readiness-20261127` at `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | Parent for platform readiness, Core ATS and Gemini chains |
| #140 | `codex/recruitos-consolidation-2026-11-27` at `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | `codex/cloudflare-route-parity-data-inventory-20261127` at `96ae3925b655a86c0202a6b16492080f35c10c74` | Separate inventory child of #115 |
| #141 | `codex/worker-platform-admin-readonly-readiness-20261127` at `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` at `46c80bc5bc8f57094828d7510904557478f1ae2f` | Child of #139 |
| #142 | `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` at `46c80bc5bc8f57094828d7510904557478f1ae2f` | `codex/fix-worker-route-parity-test-20261127` at `25c56e95bd08dafadbf66048a9524aaa9dd65019` | Child of #141 |


## Fresh revalidation — 2026-11-28 10:56 IST

### Current repository snapshot

- Default branch: `main`
- Exact main SHA: `b714c7a6840ca05a1760b106e3437d2c2667beba`
- Open Worker-related PR search: 100 results returned (search cap: 100); PR metadata was fetched for the full returned set. This is a search-window count, not a claim that the repository has only 100 open PRs.
- Worker-named branch search: 60 branches, all compared with `main` using the GitHub compare endpoint.
- Result: 49 branches are ahead with merge base exactly equal to main and zero behind; 11 branches are diverged. All 60 returned branches resolved during this review; no stale/404 branch was found.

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

### Main-ancestor Worker branches

The remaining 49 branches all have merge base `b714c7a6840ca05a1760b106e3437d2c2667beba` and zero commits behind main. Their ahead counts are not a compatibility signal: several branches contain 300–623 commits because they carry stacked PR dependency histories.

- Agreement / registry / UI: `agreement-registry-worker-read-api` 368; `agreement-ui-export-worker` 400; `finance-registry-worker-read-api` 331; `interview-registry-ui-worker-pagination` 280; `partner-registry-worker-read-api` 261; `submission-pipeline-registry-worker-read` 407; `submission-pipeline-ui-worker-pagination` 419.
- Platform / route / tenant: `ai-worker-legacy-fallback-guard` 346; `core-ats-crm-on-worker-platform` 210; `exhaustive-worker-route-parity-and-tenant-inventory` 205; `fix-worker-route-parity-test` 206; `tenant-scoped-worker-login-throttle` 150; `verify-worker-session-response-identity` 160; `worker-backup-ledger-integrity` 116; `worker-backup-restore` 109; `worker-concurrent-tenant-context-regression` 144; `worker-cross-tenant-store-session-tests` 118; `worker-cutover-integration-main-20261128-r11` 5; `worker-no-fallback-rollback-contract` 117; `worker-platform-admin-readonly-readiness` 201; `worker-preview-config-validation` 138; `worker-preview-tenant-isolation-guard` 117; `worker-request-scoped-tenant-selector` 141; `worker-route-config-fail-closed` 127; `worker-route-method-fail-closed-20261128-r11` 442; `worker-streaming-json-body-limits-20261128-r11` 458.
- AI / billing: `cashfree-contract-fix-on-worker-route-chain` 361; `data-portability-worker-import-export` 623; `integrations-role-catalog-worker` 614; `open-api-webhooks-worker-foundation` 610; `public-api-webhooks-worker` 499; `register-ai-credit-admin-adjustment-worker-route` 446; `vendor-payout-worker-integration` 293; `wire-ai-credit-reservation-worker-flow` 229; `worker-ai-billing-native-integration-r2` 241; `worker-ai-billing-native-integration` 313; `worker-ai-billing-rpc-routes` 291; `worker-ai-credit-ledger-adjustment` 117; `worker-ai-entitlements-consent-integration` 286; `worker-ai-resume-text-extraction` 488; `worker-billing-lifecycle-cashfree-sandbox` 295; `worker-billing-lifecycle-integrated` 413; `worker-billing-read-api` 10; `worker-billing-route-registration` 356; `worker-gemini-model-discovery` 474; `worker-native-ai-gemini-reservations` 261; `worker-native-fallback-guard-and-ai-route-registry` 247.
- Documents / privacy / remaining: `candidate-consent-ledger-worker-parity` 496; `privacy-request-worker-api` 499; `worker-document-api` is diverged (listed above); `worker-private-document-storage` is diverged (listed above); `worker-settings-api` is diverged (listed above).

### Refreshed dependency order

- Clean cutover PR: #188 remains a direct child of main; #137 is the independent health-only source PR whose compatible change is already ported.
- Core ATS/CRM: #139 → #141 → #142 → #143 → #145 → #151 → #184.
- Separate Platform Admin / fallback / atomic workspace chain: #154 → #156 → #159 → #161 → #163 → #170 → #175 → #177 → #179 → #183 → #186 → #187 → #191 → #192 → #189.
- AI / Cashfree chain: #139 → #157 → #160 → #164 → #167 → #169 → #172 → #176; parallel child #169 → #173 → #180 → #182 → #185 → #190.
- Privacy chain: #174 → #178 → #181.
- Backup ancestry (#20/#21/#47/#63/#72/#78/#81/#84/#115/#119) remains separate; owner-confirmed no customer production data means do not spend this cutover run on exporter/restore polish or import/export PR #190.

### Newly inspected blockers and safe port

- Current PR #153 head `612233c317e47e7d2e92ac3ac618d2413bccdf17` still has parse-invalid `if isApiRequest {` and references `isApiRequest` in the preview guard before its declaration. It is excluded.
- PR #191's public-path reservation is useful, but its current `startsWith('/api/v1')` / `startsWith('/api/integrations')` checks also match similarly named paths such as `/api/v10` and `/api/integrations-extra`. PR #188 ports the behavior with strict segment boundaries, case normalization, repeated-separator normalization and bounded percent-decoding tests instead of copying the helper verbatim.
- Main has no `worker-api/routeConfig.js`; `worker.js` contains one inline dispatcher. Route registries exist only in stacked source branches. Do not add a second dispatcher; reconcile a single registry only after the source PR dependency chain is tested together.


## Public API reservation and isolated preview — 2026-11-28 10:56 IST

### Updated clean integration PR

- PR #188 remains based directly on main SHA `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Current head: `18d3ce32012ed68edb133fa9ace085317967bcb7`; 11 commits ahead, zero behind.
- Compatible health behavior from #137 is retained.
- The path reservation from #191 is ported into the existing fallback helper with strict segment boundaries; #191 remains open and unchanged.

### Exact current public API dependency ancestry

| PR | Exact base SHA | Exact head SHA | Integration decision |
|---:|---|---|---|
| #187 | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` (#186) | `6f04c9cd97a315e067e3cee4776b1de575094d85` | Defer full public API/webhook handler until dependencies and staging pass |
| #191 | `6f04c9cd97a315e067e3cee4776b1de575094d85` (#187) | `a0453239972f0fa75cf55272ebfa2f358cd066da` | Port only safe path reservation; keep source PR open |
| #192 | `a0453239972f0fa75cf55272ebfa2f358cd066da` (#191) | `f94517eeee16bace259c322e8c0813f806b1b330` | Defer role catalog until backend handler is integrated |
| #189 | `f94517eeee16bace259c322e8c0813f806b1b330` (#192) | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | Defer UI until role catalog/API staging passes |
| #190 | `a2d51392b335a5c448516ba82eae57de7a6af180` (#185) | `7fb45b6e2774b0514aec9da2c792dcb94b12a0ec` | Excluded from cutover: owner confirmed no customer production data; no exporter polish needed |
| #153 | `ce3b671a5d766088a08924b1702dcd78464fb2fb` (#145) | `612233c317e47e7d2e92ac3ac618d2413bccdf17` | Excluded: current Worker entrypoint is syntax-invalid |

### Local validation

- `node --test worker-api/legacyFallback.test.js`: 9/9 passed on Node 22.16 against exact committed Git blobs.
- `node --check` passed for `worker.js`, `worker-api/legacyFallback.js` and `worker-api/legacyFallback.test.js`.
- Local Git blob SHA-1 matched the committed helper, test and Worker source exactly.
- Full repository `npm test`, `npm run build` and `npm run lint` were not run because a complete local repository checkout/dependency tree was not available. No GitHub Actions workflow was dispatched or retried.

### Isolated Cloudflare preview

- Account: RecruitOS Cloudflare account only.
- Worker: `recruitos-cutover-public-path-smoke-20261128-r12`.
- Deployment ID: `9e7811b4-aa0e-471c-927e-cd554160d1d5`.
- Version ID: `32dc8c14-d6a9-4497-863a-e4a7fa178dc5`.
- Deployment created: `2026-11-28T05:32:46Z`.
- workers.dev enabled; Preview URLs disabled.
- Zero bindings/secrets; no Supabase, R2, D1, KV, Render or production route.
- Observability and invocation logs enabled; no scheduled triggers were configured.
- Direct HTTPS invocation was inaccessible from both the web and container clients (web client inaccessible; container DNS resolution failed). Therefore deployment is confirmed but Cloudflare edge execution is not claimed.


## Run 11 — canonical route dispatcher and fresh Render diagnosis (2026-11-28)

### Main-based integration branch

PR #188 remains based directly on main at b714c7a6840ca05a1760b106e3437d2c2667beba. Its code checkpoint before this documentation refresh was c4528205cd213aefd78a502b616a73661a8a98d2; the branch now includes the following additional consolidation:

- worker-api/routeConfig.js is the single path/method registry for the five Worker-native families already present on main: auth/session, documents/private files, workspace, users/roles/audit and settings.
- worker.js now uses one route-family switch. Duplicate inline path predicates were removed from the entrypoint.
- legacyFallback.js exports the shared bounded path normalizer used by both route resolution and /api/v1 + /api/integrations reservation.
- Enabled route families fail closed for missing bindings (503), unsupported paths (404) and unsupported methods (405/Allow) without an upstream fetch.
- Feature flags remain default-off. If an existing handler returns null because its tenant store is not yet migrated, the legacy fallback remains available until the global guard is enabled after staging.
- Three Worker-level zero-upstream regression tests were added. Existing proxy tests were corrected to use non-health paths because GET /api/health is now intentionally local to Cloudflare.

Current route registry covers only the native families already on main. It does not claim Platform Admin, billing/Cashfree, AI, privacy, public API/webhooks, backup or imports/exports parity.

### Local validation

- node --test worker-api/routeConfig.test.js: 11/11 passed in an isolated Node 22.16 test workspace using a local mirror of the committed route-registry implementation.
- Exact committed legacyFallback.js, routeConfig.js, routeConfig.test.js, worker.js and worker.test.js blobs passed V8 syntax parsing after stripping module import/export wrappers.
- The exact committed legacyFallback.js blob SHA was also matched in the isolated Node workspace.
- Full worker.test.js, full repository npm test, Vite build and oxlint remain unexecuted because a complete local repository checkout/dependency tree is not available in this run. No GitHub Actions workflow was dispatched, rerun or retried.
- This run did not deploy a new Cloudflare Worker: the available Cloudflare connector is tied to a different Recruzant Preview account and was intentionally not used. The previously recorded RecruitOS isolated public-path smoke deployment remains deployment-only evidence; its HTTP invocation was inaccessible, so edge execution is still unverified.

### Open Worker PR/branch audit

- 54 open PRs matched worker in the title; 8 additional/overlapping PRs matched cloudflare in the title.
- 60 branches matched worker in the branch name. The branch search was paginated; the second page returned no additional branches. The preceding ancestry comparison classified 49 as main-ancestor branches and 11 as diverged.
- Exact base/head metadata was re-fetched for the 54 Worker-titled PRs. Stacked PRs were kept separate; no blind merge, force-push, rebase or source-PR closure was performed.
- PR #188 is the only clean integration PR in this set based directly on main.

Verified active dependency chain (base SHA of each child equals the prior PR head SHA):

| PR | Base SHA | Head SHA |
|---|---|---|
| #170 | d618b2224613af38dab26063f0f2c050eeb29478 | 932ccf663db70aab91751646b099f7c322ca67a5 |
| #175 | 932ccf663db70aab91751646b099f7c322ca67a5 | c685c57a62b7b89743b0b8cf343421372aafa3e5 |
| #177 | c685c57a62b7b89743b0b8cf343421372aafa3e5 | 7550840e8a92f98f7a11ebe04e92ccbf2ad5e730 |
| #179 | 7550840e8a92f98f7a11ebe04e92ccbf2ad5e730 | cf875ce6d238e485cf7ff93ab6e9fe04f4b94307 |
| #183 | cf875ce6d238e485cf7ff93ab6e9fe04f4b94307 | 73fe1351c1369ed3dae72b974d8ceb4770aea44c |
| #186 | 73fe1351c1369ed3dae72b974d8ceb4770aea44c | 53a9bc5c9159a2d2aad3dabd5bba932be384d77f |
| #187 | 53a9bc5c9159a2d2aad3dabd5bba932be384d77f | 6f04c9cd97a315e067e3cee4776b1de575094d85 |
| #191 | 6f04c9cd97a315e067e3cee4776b1de575094d85 | a0453239972f0fa75cf55272ebfa2f358cd066da |
| #192 | a0453239972f0fa75cf55272ebfa2f358cd066da | f94517eeee16bace259c322e8c0813f806b1b330 |
| #189 | f94517eeee16bace259c322e8c0813f806b1b330 | 0bf5fd032aee55a3eaf4040517f8115931f2a1ba |
| #193 | 0bf5fd032aee55a3eaf4040517f8115931f2a1ba | 3aa758c0a29bda8e5904696fe9193d13efc866f2 |

Other important stacks remain separate:
- Core ATS: #139 → #141 → #142 → #143 → #145 → #151, with #184 as a child of #151.
- Billing/Cashfree: #157 → #160 → #164 → #167 → #169 → #172 → #176.
- AI credit/admin: #169 → #173 → #180 → #182 → #185.
- Privacy: #171 → #174 → #178 → #181.
- #190 and #194 are competing data-migration/import-export implementations with the same migration path and route module; do not integrate both. #194 plus #196 is the preferred candidate for synthetic import/export staging, but remains unintegrated pending tests. Owner-confirmed no-customer-data scope means no heavyweight backup/restore or production data transfer work.
- #153 remains excluded pending its parse-invalid if isApiRequest { and declaration-order defect.
- #151/#186 workspace and tenant-store overlaps remain unresolved.

### Render standby diagnosis

Read-only inspection of the exact service srv-dbuut5jl550s73bocf9g in workspace tea-dbuj5hdg1s2s73c16n20:

- Service remains active, unsuspended, maintenance mode disabled, one instance, auto-deploy off.
- Latest live deploy: dep-dc09s6l6e07s73c4e5pg, commit f39904e4f33bd94b488033fe808fb56ef0f3e59a (Clean Billing React effect lint warnings), completed 2026-11-20T19:23:43Z.
- Earlier 2026-11-18T18:30Z–18:54Z update attempts for commit 49da3a27bcbf6578707fc375585223d3f5024480 repeatedly ended update_failed with nonZeroExit: 1. The event payload did not report OOM/eviction. Build/app logs for that exact window were empty, so the exit cause is not established.
- Later deploys on 18 Nov 18:57 UTC and 20 Nov 19:23 UTC succeeded. App logs show normal node server/index.js startup and “RecruitOS API listening on port 10000” messages through 24 Nov.
- No request logs were returned for the last 30 days; HTTP request-count and latency metrics were empty. CPU/memory samples were present. This is insufficient to conclude that there was no Render traffic; upstream volume remains unmeasured.
- No error/fatal app logs were returned for the last 30 days.

The Worker still contains https://recruitos-api.onrender.com as its hard-coded standby origin. Production fallback remains enabled (RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false) and no production Worker route flags are enabled. No Render service setting, deployment, suspension or deletion was performed.

### Cutover decision

Do not disable fallback yet. The full Worker route surface, authenticated CRUD, two-tenant isolation, billing/Cashfree, private documents, imports/exports where required, webhook egress safety, frontend E2E and rollback drill are not all proven. The exact Render service remains live as standby.


### Read-only build-phase configuration snapshot

The RecruitOS Supabase project was rechecked count-only: 2 agencies, 7 workspace-store rows, 0 memberships, 0 durable sessions, 0 AI credit ledger rows, 1 platform-admin allowlist row, 0 platform-admin audit events, 0 platform controls, 0 Auth users/identities/sessions, 1 Storage bucket and 0 Storage objects. Ten application migrations are applied; no development branches exist. The detailed non-secret inventory is preserved in docs/RecruitOS-Build-Phase-Config-Snapshot-2026-11-28.md. No production DB writes or migration applications occurred.


PR #188 remains based on main at SHA b714c7a6840ca05a1760b106e3437d2c2667beba and is Open/Draft/Mergeable. The live PR metadata is authoritative for its current head SHA and commit/file counts. No source PRs were closed.


## Automation run 11 — full Worker ancestry and cutover review (2026-11-28 13:00 IST)

### Open PR and branch search scope

- Queried the first 100 open PR results for `worker` and the first 100 for `cloudflare` (122 unique PR numbers across the two search windows).
- Compared exact base/head metadata for 59 Worker-title matches and 22 additional Cloudflare-only matches (81 unique PRs). Thirteen older dependency PRs (#3, #20, #21, #22, #23, #28, #31, #36, #38, #41, #44, #49, #57) were also inspected and compared.
- Queried Worker-named branches: 60 branches total; no additional page results. Compared each branch against current `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- 49 branches have `main` as merge-base and 0 commits behind. 11 branches are diverged and excluded from blind integration:

| Diverged branch | Ahead | Behind |
|---|---:|---:|
| `worker-api-origin-hardening` | 2 | 14 |
| `worker-auth-session-routes` | 8 | 7 |
| `worker-document-api` | 7 | 4 |
| `worker-native-login` | 23 | 5 |
| `worker-password-compatibility` | 2 | 6 |
| `worker-private-document-storage` | 7 | 9 |
| `worker-session-store` | 3 | 8 |
| `worker-settings-api` | 3 | 1 |
| `worker-supabase-tenant-store` | 3 | 10 |
| `worker-team-read-routes` | 16 | 2 |
| `worker-workspace-api` | 4 | 3 |

### Exact dependency and collision findings

- PR #188 remains the one clean main-based integration branch: base SHA `b714c7a6840ca05a1760b106e3437d2c2667beba`, head `35a33119a0201dac96545e83e091c1a2a156f7f6`, 36 ahead / 0 behind, 10 files. It remains Open/Draft/Mergeable.
- Public API/webhook stack: #187 → #191 → #192 → #189 → #193 → #195. PR #187 itself is based on #186. #195 adds exact-host webhook egress checks and must follow #193.
- AI/billing stack: #169 → #173 → #180 → #182 → #185 → #197, with the earlier reservation/lifecycle chain #157 → #160 → #164 → #167 → #169 → #172 → #176. PR #187 and #197 share base #139 head `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` but diverge substantially (292 vs 409 commits from the common base) and both replace `worker.js` / `routeConfig.js`.
- The #187 and #197 registries already use exact-method match before path-family fallback. Keep that precedence for GET vs POST on `/api/billing/ai-ledger` and `/api/billing/subscription`; consolidate into one registry and one dispatcher, not two handlers.
- Core ATS/CRM stack includes #143 → #145 → #151. PR #151 and #186 diverge from common base `ce3b671a5d766088a08924b1702dcd78464fb2fb` and overlap `worker-api/workspaceRoutes.js` and `worker-api/tenantStore.js`. Reconcile Placement Registry reads with atomic Workspace+Audit persistence explicitly.
- Import/export collision: #190 and #194 both add migration `20261128100000_recruitos_data_migration_jobs.sql` and `worker-api/dataMigrationRoutes.js`, but use different route roots and dispatcher ownership. #190 uses `/api/data-migration` as a separate route group; #194 uses `/api/integrations/data-migration` within the public integrations family. Do not integrate both. Preferred candidate is #194 plus #196's XLSX decompression/worksheet bounds, subject to Node/SQL/isolated Worker tests. This is not a reason to build a heavyweight customer backup/restore workflow; synthetic import/export acceptance remains required if this product capability is in release scope.
- PR #153 current head `612233c317e47e7d2e92ac3ac618d2413bccdf17` still fails V8 parse with `Unexpected identifier 'isApiRequest'`; it contains `if isApiRequest {` and use before declaration. Excluded.
- PR #188 includes the compatible health alias from #137 and safe public path reservations. No source PR was closed, rebased or force-pushed.

### PR #188 validation and CI

- 10/10 source assertions passed: one resolver import, one route-family switch, five native families, shared path normalizer, permanent public-path reservation, fallback guard ordering, zero upstream ordering, retained standby origin and regression test presence.
- Exact committed `worker.js`, `worker-api/routeConfig.js` and `worker-api/legacyFallback.js` parsed in the V8 syntax harness. Test and source blob SHAs were recorded in the run output.
- Existing PR-triggered runs for head `35a33119a0201dac96545e83e091c1a2a156f7f6`: RecruitOS CI run 430 (run ID `46118477183`) failed; Quality checks run 1029 (run ID `46118477182`) failed. Each had one failed job. Job-log downloads returned 404/BlobNotFound and step summaries were empty, so failure causes remain unknown. No workflow dispatch, rerun or retry was performed.
- Full `npm test`, Vite build and oxlint were not run: the private repository is not mounted in the local execution environment. Do not mark full suite green based on source assertions.

### Cloudflare preview access

No new deployment was made in this run. The only Cloudflare connector visible in this session is explicitly named for Recruzant Preview; it was not used because the user restricts work to RecruitOS. No RecruitOS-specific Cloudflare control-plane tool is exposed here. The previously recorded isolated RecruitOS smoke deployment remains deployment-only evidence; direct HTTP edge invocation was not verified. Production Worker and bindings were not changed.

### Render standby — fresh read-only evidence

Service `recruitos-api` (`srv-dbuut5jl550s73bocf9g`) in workspace `tea-dbuj5hdg1s2s73c16n20` remains active, unsuspended, maintenance mode disabled, one instance, auto-deploy off, branch `main`, plan `free`. Latest live deployment remains `dep-dc09s6l6e07s73c4e5pg`, commit `f39904e4f33bd94b488033fe808fb56ef0f3e59a`, completed 2026-11-20 19:23:43 UTC.

- On 2026-11-18, six deployment attempts for commit `49da3a27bcbf6578707fc375585223d3f5024480` ended `update_failed` with `nonZeroExit: 1`; corresponding build events were succeeded and no OOM/eviction was reported. Exact-window logs were empty, so the exit source remains unproven.
- Later 18 Nov and 20 Nov deployments succeeded.
- Last-24-hour HTTP request count, latency, CPU, memory and instance metrics returned empty arrays; request/app logs were empty. This does not prove zero traffic or upstream volume.
- Worker source still contains `https://recruitos-api.onrender.com` as standby origin. The last recorded Cloudflare dashboard snapshot had `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`; the live Cloudflare setting was not rechecked in this run.
- No Render service settings, deploys, suspension or deletion were performed.

### Cutover decision

Do not disable fallback. Do not claim production switched. Remaining release gates: integrate Platform Admin, billing/Cashfree, AI, privacy, public API/webhooks and the selected import/export path; run full Node tests/build/lint; replay and rollback migrations in disposable PostgreSQL; deploy the full application to isolated RecruitOS Cloudflare staging; prove auth, two-tenant isolation, CRUD, billing, documents, imports/exports, webhook egress and frontend E2E; obtain real edge HTTP/Observability evidence; then test controlled fallback disablement and rollback. Keep Render live as standby.

No production database writes, migrations, Preview-to-production data copy, Render modifications, or Recruzant AI changes occurred.


## Fresh cutover consolidation audit — 2026-11-28 13:58 IST

- Current main SHA remains `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- PR #188 remains a clean direct child of main. After the selective body-reader integration, its head is `21a218f0a91eb2dcfa9b8234948bc507e5775e90`, 43 commits ahead / 0 behind.
- Selectively integrated PR #175's bounded JSON streaming reader: new `worker-api/readJsonBody.js` and ten parser tests; only body parsing was changed in auth/session, documents, settings, users/roles and workspace handlers. Added an oversized role/user mutation test. The route registry and `worker.js` were not changed by this increment.
- This is not a wholesale cherry-pick of PR #175: its unrelated candidate retention, Core ATS, login-throttle, document-consent and other stacked changes were excluded.
- Body limits: auth/team 16 KiB, settings 100 KiB, workspace 10 MB, documents 24 MB. Full route and repository tests remain pending.
- Fresh open-PR inventory: 180 open PRs across the two REST pages; 116 matched the documented Worker/cutover filter. Exact base/head SHA and parent matching are recorded in [the open-PR ancestry ledger](Worker-Open-PR-Ancestry-2026-11-28.md).
- Fresh Worker branch inventory: 61 branches; 50 have exact main merge base and zero behind; 11 are diverged and excluded from wholesale integration. The exact branch list and divergent merge bases are in the ancestry ledger.
- `codex/worker-billing-lifecycle-integrated-20261128` now resolves (413 ahead / 0 behind); earlier 404 was transient/stale.
- Import/export review: #194 + #196 + #198 + #199 is the preferred Admin Integrations chain for synthetic import/export acceptance; #190 is a separate competing implementation. No backup exporter/restore polish is being added absent customer data.
- Render read-only inspection still shows the exact `recruitos-api` service active, unsuspended, maintenance disabled, one instance, auto-deploy off. No HTTP/CPU/memory metric samples were returned in the queried interval, so zero upstream traffic is not established.
- Production Cloudflare control-plane access was not available in this run; production fallback binding was not changed or newly verified. Keep fallback enabled until all staging gates pass.
- No production DB writes/migrations, Preview-to-production copy, Render changes, Cloudflare production changes, source PR closure or GitHub Actions rerun/dispatch occurred.


## Fresh fallback-normalization and Render diagnosis — 2026-11-28 13:58 IST

- [x] Updated `isApiRequestPath` to use the same bounded, case-insensitive, percent-decoding path candidates as the route registry and Worker-only public-path reservation.
- [x] Added helper regressions for uppercase, encoded-prefix, encoded-separator and repeated-separator API paths. The fallback-disabled response is a no-store 501 rather than allowing the request to be served as SPA assets.
- [x] Added Worker-level regression coverage asserting these noncanonical API paths produce 501 before either ASSETS or upstream fetch.
- [x] Locally executed the exact shared JSON-reader test logic: 10/10 passed. Locally executed the fallback helper tests excluding the two repository-source assertions that require a complete checkout: 8/8 passed.
- [ ] Execute the Worker-level test and all repository tests/build/lint in a complete checkout.
- [ ] Replace the workflow's direct Render health/setup-status preflight only after Cloudflare staging has authenticated route parity and rollback evidence.
- [ ] Keep the hard-coded Render origin and fallback unchanged until release gates pass.


## Final bounded-body scan — 2026-11-28

A post-port scan found one remaining direct `request.json()` in the Role PATCH handler. It was replaced with the shared 16 KiB reader and the existing oversized Role PATCH test now covers it. Final source scan of all five route modules confirms zero `request.text()` and zero `request.json()` calls; each imports/uses `readJsonObject`. The team route test file includes a no-write assertion for oversized role/user mutations, but that route suite has not yet been executed in a complete repository checkout. Current PR #188 head is `8cf5447c6022eada75a1dfd51317991d4b8c7481`, 47 ahead / 0 behind main.
## Run 11 — current consolidation and Render release blockers (2026-11-28 15:02 IST)

### Live branch state

PR #188 remains the one clean main-based integration PR:
- Base SHA: b714c7a6840ca05a1760b106e3437d2c2667beba
- Current head: 9f16c897f5f8cbad9375cbfeda6a71787aae42fa
- 48 commits ahead / 0 behind
- 19 changed files; Open, Draft, Mergeable

The 61 Worker-named branches were all compared with main: 50 have the exact main merge base and zero behind; 11 are diverged. Their ancestry ledger is in docs/Worker-Open-PR-Ancestry-2026-11-28.md. Long main-ancestor branches are still stacked feature histories, not safe wholesale merge candidates.

### Canonical Worker audit

- worker.js uses one routeConfig.group switch.
- worker-api/routeConfig.js resolves the five current native families exactly once: auth/session, documents/private files, workspace, users/roles/audit, and settings.
- worker-api/legacyFallback.js owns shared bounded path normalization, public-path reservation and the global fallback guard.
- The five route modules import/use the shared streaming JSON reader. A fresh source scan found no direct request.text() or request.json() calls in those modules.
- All five native route flags remain default-off. The hard-coded Render origin and generic upstream fetch remain intentionally available for rollback.
- Platform Admin, billing/Cashfree, AI, privacy, public API/webhooks and product import/export are not yet fully integrated into this clean dispatcher. Do not mark route parity complete.

### New dependency findings

- Public API/webhook chain exact parent/head SHA equality is recorded in the ancestry ledger: #187 → #191 → #192 → #189 → #193 → #195 → #200 → #201. #200 and #201 are Node receiver/inbox examples, not Worker route handlers. #195 exact-host egress control must precede webhook delivery.
- Preferred product import/export chain is #194 → #196 → #198 → #199, all exact-parent-linked. #190 is a competing route/migration implementation and remains excluded. Synthetic import/export E2E is still a release gate if this product feature is in scope.
- PR #153 remains excluded because its current Worker source has the malformed if isApiRequest { statement and declaration-order defect.
- Platform atomic-write PRs #177/#179/#183/#186 remain source-only dependencies. Current PR #188's minimal team/settings/workspace handlers still use separate store and audit writes; the atomic RPC chain has not been imported or staging-verified. Do not enable those native flags until the corresponding migration/rollback tests pass.

### Render and workflow evidence

Fresh Render read-only service inspection confirms recruitos-api (srv-dbuut5jl550s73bocf9g, workspace tea-dbuj5hdg1s2s73c16n20) remains active on branch main, Node runtime, one instance, auto-deploy off, not suspended, maintenance mode disabled. Latest live deploy remains dep-dc09s6l6e07s73c4e5pg at commit f39904e4f33bd94b488033fe808fb56ef0f3e59a.

Render event evt-dc1ke660tbcc73arhrp0 on 22 November 2026 records deletion of branch production-readiness and service branch change to main. The current production Cloudflare deploy workflow still requires production-readiness both in its push trigger and job condition; GitHub compare for that ref returns 404. This workflow cannot be treated as release-ready until repaired. No workflow change or deploy was made.

Render /api/* request logs from 21–28 November returned no rows; HTTP/CPU/memory/instance metrics returned no samples. Do not infer zero upstream traffic from missing observability. The 18 November non-zero-exit deployment attempts have no retained failure logs; the later live deployment succeeded, so the precise failure root cause remains unknown.

### Verification boundary

- Local exact-source tests: shared JSON reader 10/10; fallback helper 8/8.
- Current PR #188 combined status: no status entries; workflow runs: none.
- Full repository npm test, Vite build and oxlint not executed in a complete checkout.
- No RecruitOS Cloudflare account control-plane connector was available in this run; the only listed Cloudflare connection is Recruzant Preview and was not used. No Cloudflare deployment or edge-runtime claim is made.
- No production Worker/binding changes, database writes/migrations, Render mutations, source PR closures or GitHub Actions reruns occurred.
## Post-update CI and Cloudflare preview verification — 2026-11-28 15:02 IST

After the documentation-only update, live PR metadata shows current head 2bddd5ddc9bd027c4e66322bdc9cbf0dbf8fcce7, 51 commits ahead / 0 behind main, 19 changed files, 2,184 additions and 118 deletions. PR remains Open/Draft/Mergeable.

Two PR-triggered GitHub Actions runs are now associated with this head: RecruitOS CI run 454 (run ID 46131458127, job verify) and Quality checks run 1053 (run ID 46131458164, job checks). Both completed with failure. The jobs endpoint returned the job IDs, but step summaries were empty and both job-log downloads returned 404 BlobNotFound. The failure cause is therefore unconfirmed. No rerun, retry or manual dispatch was performed.

The Cloudflare Pages/Workers bot comment on PR #188 records the latest successful preview build/deployment at earlier commit c6fa005, deployment efe6b9a9-b392-4938-adb7-43a99e10812e, URL https://efe6b9a9-recruitos.recruitos-app.workers.dev, under the RecruitOS account/service. Every later listed commit through 9f16c89 shows Build: Skipped; current docs head 2bddd5d is not listed. This preview is stale and does not verify the current routeConfig/streaming-reader integration. Direct web and container HTTP requests to the preview were inaccessible (tool internal error / DNS resolution failure), so no edge smoke result is claimed.

The only available Cloudflare connector in this session is for Recruzant Preview and was not used. No RecruitOS Cloudflare control-plane deployment was attempted. Do not use the earlier c6fa005 preview as release acceptance evidence.
## Team mutation validation and tenant-membership gap — 2026-11-28 15:02 IST

A fresh review of PR #188 found that the minimal Worker team handler still used Boolean(input.active), Boolean(input.canEdit) and Boolean(input.canManageTeam). This allowed string values such as 'false' to be coerced to true.

The clean integration branch now rejects non-boolean user active flags and role permission flags before mutation, and assigns only validated booleans. Two regression tests were added: five invalid active values (strings, numbers and null) and four invalid role-permission values. The updated route and test files passed V8 syntax parsing; the Node test file was not executed in a complete checkout.

The atomic persistence stack #177/#179/#183/#186 remains separate. The minimal PR #188 team, settings and workspace handlers still have separate data/audit writes. Do not enable those route flags until atomic RPC migrations, rollback/concurrency tests and disposable PostgreSQL staging pass.

Fresh Supabase count-only inventory also confirms public.workspace_memberships has 0 rows. The table comment says it is not yet wired into application routes. Current auth/session, team, settings, workspace and document handlers validate a session through the Worker-bound tenant-scoped session store and active user in the tenant users store; they do not query workspace_memberships. This is tenant-bound storage isolation, but membership revocation is not yet enforced on read requests. Before multi-tenant cutover, integrate membership creation during owner bootstrap and a shared membership-aware authentication check; validate it in two-tenant staging. No membership rows were inserted.

## Run 11 — strict permissions and active membership revalidation

The shared Worker authorization helper treats owner, canEdit and canManageTeam as strict JSON booleans and validates module access from an array. Auth/session, team, workspace, settings and documents handlers use this helper rather than JavaScript truthiness coercion.

The durable session repository checks the active `workspace_memberships` row scoped by `tenant_id` and `user_id` before session creation and on every session read. Missing/inactive membership causes denial and stale-session revocation. The existing owner-bootstrap and user-replacement RPCs already create/synchronize this table, so this increment adds no SQL migration.

Validation remains incomplete: regression tests are authored but not run in a complete repository checkout; database concurrency, membership disable/session creation race, full two-tenant E2E and current-head Cloudflare edge tests remain release gates. All production route flags and fallback settings remain unchanged.



## Run 11 final — current integration and release evidence

PR #188 now contains the strict-boolean authorization helper and membership-aware session repository. Owner/edit/team permissions require actual JSON boolean true; active membership is checked by tenant and user before session creation and on every session lookup, with stale-session revocation. Regression tests are authored but not executed in a complete checkout.

All 61 Worker branches were compared with main: 50 main ancestors and 11 diverged. 129 unique open PR search candidates were identified across worker/cloudflare/cutover searches; exact base/head SHAs were refreshed for the critical dependency chains. The 11 diverged branch merge bases and PR dependency order are in the ancestry ledger.

Isolated full application preview deployment: `recruitos-cutover-staging-20261128-r11`, deployment `057fcbf8-c518-4a5d-bcc3-133e330c4dc5`, version `dfc348db-9350-4635-8c9e-326992dcbb61`. It uses only synthetic bindings and has fallback disabled. Observability is enabled. Direct edge HTTP access was blocked by the execution client; no real request/route smoke is claimed. The temporary scheduled smoke worker yielded no telemetry; its cron schedule and temporary worker were removed.

Production Worker read-only state: fallback-disable flag is `false`, no native route flags enabled, compatibility flags empty. `passwordAuth.js` imports Node crypto/scrypt; the preview used `nodejs_compat` but production does not. Prove scrypt in the exact Cloudflare runtime or replace it before enabling auth. The production Worker was not changed.

Render `recruitos-api` remains active standby: Node, main branch, one instance, unsuspended, maintenance disabled, auto-deploy off. The service's production-readiness branch was deleted 22 Nov 2026; the Cloudflare production deployment workflow still references it. Recent logs/metrics have no samples, so actual upstream traffic is unknown.

No production database writes/migrations, Preview-to-production data copy, Render mutations, production Cloudflare changes, source PR closures, force-pushes or Actions reruns. Full repository tests/build/lint and current-head real edge E2E remain release gates.



### Current-head preview deployment refresh

After the explicit returned-tenant-ID check was added to `sessionStore.js`, the full application preview was uploaded again from PR #188 head `3c0397e679808aeac97ef892636b28007bf97395`:

- Latest deployment: `61a5ad0d-4d9d-4e9b-8615-25a0aea1671c`.
- Latest Worker version: `17dc47a0-ef63-4de7-9c07-81658e0e1ad2`.
- 18 modules; 100% deployment; `nodejs_compat` enabled only in this isolated preview.
- workers.dev enabled; preview URLs disabled; Observability enabled.
- Synthetic bindings only; fallback disabled in preview.
- Direct edge HTTP remains inaccessible to this execution client, so this is deployment/module-graph evidence only, not route-smoke acceptance.



### Targeted local tests after membership tenant-ID hardening

The exact committed Git blobs for `authorization.js`, `authorization.test.js`, `sessionStore.js` and `sessionStore.test.js` were copied into an isolated Node 22.16 test directory and their Git blob SHAs matched the PR files. `node --test authorization.test.js sessionStore.test.js` passed 13/13 tests, including active membership, missing/inactive membership, wrong-tenant membership rejection, token hashing, expiry and revocation. This is focused source-level testing only; the five route-handler suites and full repository tests/build/lint remain pending.



## Additional P0 finding — owner bootstrap audit atomicity (2026-11-28)

The previous Worker setup path called the owner bootstrap RPC to commit the user and active membership, then read and upserted audit-events in a separate request. If that second request failed, the owner remained created while setup returned 503 and did not issue a session. Retrying setup then returned 409. This was a genuine partial-commit defect.

The integration branch now adds migration 20261128150000_recruitos_atomic_owner_setup_audit.sql and uses recruitos_bootstrap_workspace_owner_with_audit from both the Worker and Node cloud-persistence path. The new transaction locks the agency and both store rows, validates actual JSON booleans and an owner-bound audit event, and writes users, active membership and audit history together. It is SECURITY DEFINER with pg_catalog, pg_temp search path and service-role-only execution. The old RPC is retained for compatibility.

Focused Worker and Node route tests were updated to assert that no separate audit-store read/write occurs and no session is issued when the atomic RPC fails. A migration contract test was added. These tests have not yet been executed in a complete checkout; the SQL has not been compiled or replayed in disposable PostgreSQL. No production migration was applied.

## Cloudflare Node compatibility correction

The authoritative wrangler.jsonc compatibility date is 2026-11-19. Cloudflare documents that Workers with compatibility dates on or after 2026-08-04 enable Node.js compatibility by default; the node:crypto APIs are fully supported except for explicitly listed exceptions, and scrypt is not one of them. Therefore the absence of an explicit nodejs_compat flag is not, by itself, a production configuration blocker. Real Worker login/hash verification remains an edge-runtime acceptance test, not a configuration assumption. References: https://developers.cloudflare.com/workers/runtime-apis/nodejs/ and https://developers.cloudflare.com/workers/runtime-apis/nodejs/crypto/.

## Fresh read-only inventory refresh

- 61 Worker-named branches compared against main SHA b714c7a6840ca05a1760b106e3437d2c2667beba: 50 have main as exact merge base; 11 diverged.
- The repository had 183 open PRs across two REST pages. 80 matched the explicit Worker/Cloudflare/cutover/Render/Supabase-tenant title-or-branch filter. Following exact base/head SHA relationships through the open-PR set yielded a 114-PR transitive dependency closure and 104 direct parent-head edges; the complete SHA table is in the ancestry ledger.
- Render recruitos-api remains active, Node/main, one instance, unsuspended, maintenance disabled, auto-deploy off. Latest live deployment remains dep-dc09s6l6e07s73c4e5pg at commit f39904e4f33bd94b488033fe808fb56ef0f3e59a. Five 18-Nov deployment attempts failed with nonZeroExit: 1 despite successful build events; a later attempt for the same commit succeeded. No eviction/OOM is recorded. 28-Nov metrics returned no samples, so upstream traffic volume is unknown.
- The previously deployed preview used application commit 3c0397e679808aeac97ef892636b28007bf97395. The owner-bootstrap changes in this update are newer and are not deployed to that preview. Direct workers.dev HTTP remained inaccessible to the execution client; no edge route smoke is claimed.
- Render service and production Cloudflare settings remain unchanged. No production DB writes/migrations or Preview-to-production data copies occurred.


## Owner bootstrap atomicity — implementation and focused validation (2026-11-28)

The integration branch adds migration 20261128150000_recruitos_atomic_owner_setup_audit.sql and RPC recruitos_bootstrap_workspace_owner_with_audit. The Worker auth setup, Node cloud-persistence setup and tenant-store adapter now send the owner and its audit event together. The RPC locks the agency and user/audit store rows, validates strict JSON booleans and an audit event bound to the owner, then writes the user store, active membership and audit store in one PostgreSQL transaction. The old owner-bootstrap RPC remains for compatibility. No migration was applied.

The new migration-contract test was executed in an isolated Node 22.16 harness: 3/3 passed. V8 syntax parsing passed for the changed Worker/Node source and test modules. This is not PostgreSQL compilation or transaction execution. Full auth/session route suites, full repository npm test, Vite build, oxlint and disposable-Postgres rollback/concurrency tests remain pending.

Two automatic PR checks were triggered by earlier branch commits: Quality checks run 1076 and RecruitOS CI run 477. Both failed. Their job-log downloads returned 404 BlobNotFound, so the failure cause is unknown. No workflow was manually dispatched or rerun. Subsequent documentation commits use [skip ci].

The last recorded Cloudflare preview predates this owner-bootstrap code update; current-head edge execution remains unverified.


## Current integration checkpoint — 2026-11-28

PR #188 remains the only clean main-based Worker integration branch. Latest verified head: c1cd3aaff31aba79ddef31a17fe78c56d01754e6; 89 commits ahead / 0 behind exact main SHA b714c7a6840ca05a1760b106e3437d2c2667beba; 34 files changed; 3,311 additions / 200 deletions; Open/Draft/Mergeable.

The exact Node route scan found 22 equality routes in server/index.js; 12 have Worker-native coverage in the current five families plus local health. Platform Admin, backup, billing/Cashfree, AI, privacy, public API/webhooks and import/export remain missing or unintegrated. The full exact-path table is in docs/cloudflare-api-route-parity-inventory.md.

The owner-bootstrap audit migration contract test passed 3/3 in isolated Node 22.16. V8 syntax parsing passed for modified Worker/Node modules. New auth-route/adapter integration tests, PostgreSQL compilation/replay/rollback/concurrency, full npm test, Vite build, oxlint and current-head edge HTTP remain pending. Two automatic Actions checks failed with unavailable job logs (404 BlobNotFound); no rerun was performed. The latest docs-only head uses [skip ci] and has no workflow runs/status.

The last recorded Cloudflare preview is stale relative to the owner-bootstrap code update. Render recruitos-api remains active standby and unchanged; production fallback remains unchanged. No production DB write/migration, Preview-to-production copy or production Cloudflare change occurred.


## Run 11 follow-up — atomic owner session and fresh ancestry (2026-11-28 17:03 IST)

### Owner setup transaction extension

A second partial-commit window was found after the earlier owner + membership + audit RPC: the Worker created its durable session in a separate REST request after the owner transaction. If that request failed, setup could return 503 after the owner had already committed. A subsequent role-store read could also fail after a session had been created but before the cookie was returned.

PR #188 now prepares the raw bearer token and SHA-256 digest without writing to Supabase, resolves the owner role catalog before commit, and passes only { token_hash, expires_at } into the owner bootstrap RPC. The SQL transaction writes the owner user store, active membership, durable recruitos_sessions row and audit store together. The cookie is returned only after the RPC confirms commit. Any SQL validation, session insert or audit failure rolls back all four writes. Node cloud persistence passes p_session: null and retains its current Node session-store behavior.

The migration is still source-only. No PostgreSQL compilation/replay or database write has occurred. New route/session/migration tests were added but have not been executed in a complete checkout.

### Fresh repository inventory

- 184 open PRs were returned across two REST pages.
- 99 PRs matched the explicit Worker/Cloudflare/Render/Supabase-tenant/webhook/billing/import-export/privacy/document scope filter; 78 exact parent-head SHA edges were found within that filtered set.
- 61 Worker-named branches were returned by branch search. The 11 previously diverged Worker branches were re-compared against main and remain diverged; the other 50 were previously verified with main as exact merge base.
- PR #188 remains based directly on main SHA b714c7a6840ca05a1760b106e3437d2c2667beba; current head is 7ba41530a33352f370dfe05c7c8aae879fbd0982, 92 commits ahead and 0 behind. It remains Open/Draft/Mergeable.
- No source PR was merged, closed, rebased or force-pushed. The public API/webhook, AI/Billing, Core ATS and Admin import/export chains remain separately dependency-ordered.

### Verification boundary

The branch has no workflow runs or combined status entries at the latest code head because the commit used [skip ci]. Full npm test, Vite build, oxlint, PostgreSQL migration replay/rollback/concurrency and current-head Cloudflare edge HTTP remain pending. The previously recorded RecruitOS preview predates this update and direct workers.dev access remains unverified.

Render service srv-dbuut5jl550s73bocf9g remains active standby and unchanged. Its last live deployment is still dep-dc09s6l6e07s73c4e5pg at f39904e4f33bd94b488033fe808fb56ef0f3e59a; the 28-Nov metrics/log query returned no samples, so upstream traffic volume is unknown. The hard-coded Render origin and generic fallback fetch remain in Worker source. Production fallback and production Cloudflare bindings were not changed.

No production DB writes/migrations, Preview-to-production copies, Render mutations or Recruzant AI changes occurred.


## Latest source and ancestry recheck — 2026-11-28 17:03 IST

- PR #188 latest code head: c8f88d83461d6ab930e0316197dd0a0344c46896; 94 commits ahead / 0 behind exact main SHA b714c7a6840ca05a1760b106e3437d2c2667beba; 34 files changed; 3,512 additions / 221 deletions. Open/Draft/Mergeable.
- The tenant-store adapter now requires the RPC response to confirm session_created=true before it returns a successful owner bootstrap. The auth route independently checks sessionCreated before issuing the cookie. This prevents a false-success response from delivering a cookie whose digest was not persisted.
- A regression test was added for the RPC returning created=true but session_created=false. The route, adapter and session tests remain unexecuted locally.
- Current open-PR inventory: 184 open PRs; 99 matched the explicit Worker/Cloudflare/Render/Supabase-tenant/webhook/billing/import-export/privacy/document filter; 78 exact parent-head SHA edges within that filtered set.
- Current Worker branch search returns 61 names. The 11 previously diverged branches were re-compared with main and all remain diverged; the remaining 50 had previously been verified with main as exact merge base.
- No workflow was dispatched. The latest commit used [skip ci], so no Actions quota was spent. Full local tests/build/lint and current-head Cloudflare edge smoke remain pending.


## Final source checkpoint — 2026-11-28 17:03 IST

- PR #188 current head: 04c1be0312ff6ac37e3f12210f72a928172643de; 96 commits ahead / 0 behind main SHA b714c7a6840ca05a1760b106e3437d2c2667beba; 34 files changed; 3,581 additions / 221 deletions.
- The tenant-store adapter now rejects created=true unless the RPC explicitly returns session_created=true. The auth route also checks sessionCreated before returning the HttpOnly cookie.
- Tests were added for RPC session persistence confirmation, missing session preparation and no cookie when persistence is unconfirmed. They have not been executed.
- The previous 3/3 owner migration contract test predates the four-argument session extension and is not evidence for the current migration.
- Static route audit: one Worker route-family switch, five registered families, zero inline route-family predicates, one generic upstream fetch, one hard-coded Render origin reference, and no direct request.json()/request.text() calls in the five native route modules.
- Node server/index.js still has 22 exact pathname equality routes; Worker covers 12/22. Platform Admin, backup, billing/Cashfree, AI, privacy, public API/webhooks and Admin import/export remain incomplete.
- Production workflow still has three production-readiness branch references and two direct Render health/setup-status curls.
- Render standby remains active and unchanged; the latest 12-hour metrics and log query returned no samples, so upstream traffic volume is unknown.
- No full repository tests/build/lint, PostgreSQL replay or current-head Cloudflare edge HTTP has been executed. No production or Render changes occurred.


## Final exact branch recheck — 2026-11-28 17:03 IST

All 50 Worker branches previously classified as main-ancestor branches were re-compared individually with GitHub's compare endpoint. Every one returned status ahead, behind 0, and merge_base b714c7a6840ca05a1760b106e3437d2c2667beba. The 11 diverged branches were also re-compared and all retained their distinct merge bases and nonzero behind counts. The branch search still returns exactly 61 Worker-named branches.

This ancestry does not make 50 branches safe to merge wholesale: many are long stacked descendants and several modify the same Worker dispatcher, route registry, tenant store, migration filenames or UI surfaces. File/route ownership and tests remain the integration criteria.

The latest exact route source audit found one route-family switch, five family registrations, zero inline family predicates, one generic upstream fetch and one hard-coded Render origin reference. The five native route modules have no direct request.json() or request.text() calls. The Node source has 22 exact pathname equality routes; the Worker inventory marks 12 covered. The production deploy workflow still has three production-readiness references and two direct Render health/setup-status curls.


## Final syntax and code-head checkpoint — 2026-11-28 17:03 IST

- Last code commit: f44a085543cacd153656273f818d94b824c32023; 99 commits ahead / 0 behind main; 34 files changed; 3,682 additions / 221 deletions at the previous PR metadata refresh.
- A syntax error introduced in the new tenantStore adapter test's Authorization assertion was caught by the V8 parser and corrected to a simple string concatenation.
- All 27 modified Worker/Node JavaScript source and test files then passed syntax-only parsing in the V8 harness after removing ESM import/export declarations. This is not test execution, module-resolution validation, a Vite build or oxlint.
- The current four-argument owner bootstrap SQL remains uncompiled/unreplayed. The route, session and adapter test suites remain unexecuted.
- No current-head Cloudflare deployment or real edge HTTP smoke has been performed. Production fallback, production Worker and Render standby remain unchanged.


## Focused in-memory validation — 2026-11-28 17:03 IST

- 7/7 focused V8 harness checks passed against the committed routeConfig and legacyFallback source, using minimal URL/Response shims: native auth route, method rejection, malformed path rejection, default-off behavior, noncanonical path rejection, global fallback-disabled 501/no-store and public API path reservation.
- 11/11 static SQL contract assertions passed against the current owner-bootstrap migration and existing session/membership schema: four-argument signature, SHA-256 digest-only session column, session insert, membership insert, audit ordering, session validation before writes, pinned search_path, four-argument revoke/grant and unique membership constraint.
- 27/27 modified Worker/Node JavaScript source and test files passed syntax-only V8 parsing after ESM import/export declarations were removed.
- These checks are focused harness/static checks only. No full Node test suite, Vite build, oxlint, PostgreSQL compile/replay/rollback/concurrency or real Cloudflare Worker edge HTTP was run.


## Latest integration review — 2026-11-28 17:58 IST

- Fixed a doubled-backslash in the owner-bootstrap SQL email-domain regex. The previous PostgreSQL pattern would require a literal backslash before the domain separator; the corrected POSIX `[.]` expression accepts ordinary dotted domains without escape ambiguity.
- Added a regression assertion to `worker-api/ownerBootstrapAtomicity.test.js` for the exact SQL predicate and uniqueness.
- Local Node equivalent-pattern check: 6/6 cases passed (valid dotted domains, malformed/no-dot addresses and surrounding whitespace). This does not substitute for PostgreSQL parser/replay testing.
- The migration remains source-only and unapplied. Full repository tests/build/lint, PostgreSQL replay/rollback/concurrency and current-head Cloudflare edge smoke remain release blockers.
- Render service `srv-dbuut5jl550s73bocf9g` remains active standby; no Render, production Cloudflare or production database mutation was performed.


## Latest P0 integration — atomic team mutations and ancestry refresh

- Selectively ported the compatible user/role/audit transaction contract from the #177/#179 dependency chain into this clean main-based integration branch. The branch does not inherit those source PR commits; their code was reviewed and ported selectively because #188 is intentionally based directly on main.
- Added `20261128120000_recruitos_atomic_team_store_audit.sql`, tenant-bound `replaceUsersWithAudit` / `replaceRolesWithAudit` adapters and Worker team-route changes. Separate `persistAudit` and `writeStore('roles')` calls have been removed from team mutations.
- User membership reconciliation and deletion of durable sessions for suspended/removed users occur in the same SQL transaction. The audit helper holds the actor's active membership row `FOR SHARE` through commit. Role mutations compare expected role snapshots and validate role/module/boolean payloads.
- Non-GET `/api/audit` requests now receive a native 405 with `Allow: GET`.
- Tests authored: 20 team route cases (including atomic-failure, optimistic-conflict, unsupported-method and strict-boolean regressions) and 8 adapter/migration contract cases. They have not been executed in a full local repository checkout. PostgreSQL compilation/replay/rollback/concurrency and real Cloudflare edge tests remain pending.
- Also corrected the owner-bootstrap migration's doubled-backslash email-domain regex to `[.]`; the regression assertion is present and the local equivalent-pattern check passed 6/6.
- The migration `20261128120000` is source-only and unapplied. All five Worker route flags remain default-off.
- No production DB, production Worker, Cloudflare binding, Render service or source PR was mutated. Render remains active standby.


## Final run update — 2026-11-28 18:15 IST

- Current PR #188 head is `a18ad1ad706de03450ea573b896bae6ace3a2da2`, 119 ahead / 0 behind main; 36 files changed, 4,311 additions and 256 deletions. It remains Draft and mergeable.
- Selectively integrated the #177/#179 atomic team user/role/audit contract. The new migration locks active membership `FOR SHARE`, reconciles memberships, deletes sessions for inactive/removed members and appends audit in the same transaction. Migration remains unapplied.
- Team route tests: 20 authored; adapter/migration tests: 8 authored. Exact-source static assertion harness passed 20/20. Full Node tests, PostgreSQL replay/rollback/concurrency remain pending.
- Latest automatic PR checks #495 (RecruitOS CI) and #1094 (Quality checks) both failed. Job-log downloads return BlobNotFound 404; root cause unknown. No manual dispatch or retry.
- Route parity is 12/22 Node API path families. Current-head Cloudflare edge smoke and full frontend E2E are not available; production fallback remains enabled as last recorded, and Render stays active standby.


## Current-head isolated Cloudflare preview — 2026-11-28 19:04 IST

The current PR #188 source commit `58e90a1276e0adb927934356e05f4a74e77a4880` was uploaded as a separate Worker in the RecruitOS Cloudflare account only:

- Script: `recruitos-cutover-pr188-20261128-run11`
- URL: https://recruitos-cutover-pr188-20261128-run11.recruitos-app.workers.dev
- Deployment record: `179c6c42-a145-4024-91f8-8d98d778ab46`
- Version: `440231ac-1367-47ba-8a26-79dce2634fae` (version 1)
- Upload accepted at `2026-11-28T13:34:26Z`; Cloudflare reported 13 ms startup and 18 ES modules.
- Compatibility date `2026-11-19`, `nodejs_compat`; Workers.dev enabled, Preview URLs disabled.
- Observability and persisted invocation logs enabled at 100%; query strings redacted.
- Synthetic-only bindings: Supabase URL `https://recruitos-staging.invalid`, placeholder key/setup/encryption values, synthetic tenant UUID, fallback disabled. No production Supabase, production secret, R2, D1, KV or ASSETS binding. All five native route flags are omitted/default-off.
- This is a full current-head Worker module upload/compile/deployment check, not authenticated application staging.

The HTTP smoke attempt to `GET /api/health` was blocked before Worker execution: Cloudflare execution returned 403 for the external workers.dev request, the web reader could not access the URL, and the container resolver could not resolve the hostname. Therefore no successful edge HTTP response, CRUD or auth result is claimed.

## Fresh production Worker and Render read-only inspection — 2026-11-28

Production Worker `recruitos` was read through the RecruitOS Cloudflare account. Its current settings show `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`, no `RECRUITOS_WORKER_*` route flags, and the expected server-side secret binding names (values not read). The latest production version is version 27 (`825ce64e-25af-46d2-b423-0546b0b0b0b8`), deployed 2026-11-25 08:04 UTC. No production binding or deployment was changed.

Render `recruitos-api` (`srv-dbuut5jl550s73bocf9g`) remains unsuspended, maintenance disabled, one instance, branch `main`, auto-deploy off. Latest live deployment remains `dep-dc09s6l6e07s73c4e5pg`, commit `f39904e4f33bd94b488033fe808fb56ef0f3e59a`.

The 24-hour Render request/application logs and HTTP/CPU/memory/instance metrics returned no samples; upstream traffic volume is unknown. A focused 18-Nov event review found five failed deployment attempts for commit `49da3a27bcbf6578707fc375585223d3f5024480`; each had a successful build followed by `nonZeroExit: 1`, `evicted: false`. A later attempt for the same commit succeeded. Failure-window logs were empty, so the precise runtime exit cause remains unconfirmed. Render event history also confirms the `production-readiness` branch was deleted on 22-Nov and the service branch changed to `main`; the production Cloudflare workflow still references the deleted branch.

No Render setting, deployment, suspension or deletion was performed. The hard-coded Render origin and generic upstream fetch remain in Worker source until all cutover gates pass.


## Run 12 — exact GitHub, preview and Render checkpoint — 2026-11-28 20:57 IST

### PR and ancestry

- PR #188 remains Open / Draft / mergeable. Exact base and merge base: b714c7a6840ca05a1760b106e3437d2c2667beba. Runtime-code snapshot: a8aa01565874819f1a9cd1c7d5fda8d07c5cfde8. Documentation-only commits were added after that runtime snapshot; use live PR metadata for the final branch head, ahead count and file totals.
- Fresh open-PR inventory: 192 open PRs, 190 broad Worker/cutover matches, 169 exact parent-head/base-SHA edges, 23 roots. Fresh branch comparison: 61 Worker branches, 50 exact-main-ancestor / zero-behind, 11 diverged. The formerly unresolved billing-lifecycle branch now compares 413 ahead / 0 behind.
- Exact active dependency chains: Public API #187 → #191 → #192 → #189 → #193 → #195 → #200 → #201 → #202 → #203 → #205 → #207 → #210 → #212; Admin import/export #189 → #194 → #196 → #198 → #199 → #204 → #206 → #208 → #211; AI consent #185 → #197 → #209; Core ATS #143 → #145 → #151. Do not merge the competing #190 importer. Reconcile #151/#186 workspace route/store overlap and #187/#197 registry ownership before integrating those stacks.

### Current Worker architecture

- One worker-api/routeConfig.js resolver and one switch(routeConfig.group) dispatcher in worker.js; five native families (auth/session, documents, workspace, team, settings), all default-off.
- Latest code change e2a765b07a6199e612c4a5745c6edfeebf2753eb validates path shape and method before checking required runtime bindings. Malformed subpaths therefore remain 404 and unsupported methods 405 even when bindings are missing, avoiding a configuration-readiness signal for invalid requests. Two worker.test.js regressions were added; not yet executed.
- One generic upstream fetch remains behind the native dispatcher and global fallback guard. The hard-coded rollback origin remains https://recruitos-api.onrender.com; validApiOrigin accepts HTTPS only.
- Registered route handlers returning no Response fail closed with 501 WORKER_ROUTE_HANDLER_UNAVAILABLE; malformed/unregistered subpaths within an enabled family return 404; neither calls upstream.
- Node route coverage remains source-level 12/22. Platform Admin, billing/Cashfree, AI, privacy, Public API/webhooks and Admin import/export remain unintegrated. Generic document CRUD still separates metadata/audit writes and external private-file side effects; Documents flag stays off.

### Production deploy workflow in this PR branch

The branch changes .github/workflows/cloudflare-production-deploy.yml to manual workflow_dispatch only, with required boolean confirm_cloudflare_only; the job is restricted to main, runs npm ci, npm test, npm run lint, npm run build, deploys Worker/assets, then checks /api/health and /api/edge-health. It removes the deleted production-readiness push/checkout dependency and direct Render health/setup-status preflight curls. This workflow has not been dispatched and is not production cutover evidence.

### Current preview evidence

Cloudflare's PR bot confirms Build Success and Deployment Success for runtime-code commit a8aa015: deployment 6e605bf4-d232-4966-bcd3-4c2be13d2279, URL https://codex-worker-cutover-integration-main-20261128-r11-recruitos.recruitos-app.workers.dev. The later route-precedence code commit e2a765b and lint-workflow commit d50098d have no newer bot deployment record, so the preview is stale for those changes. Direct GETs to /api/health and /api/edge-health were inaccessible to the available web client; no route execution/auth/CRUD E2E is claimed. Preview binding isolation must be confirmed before sensitive testing.

### Validation and CI

The current PR head has no combined status entries or workflow runs. Earlier associated PR workflows Quality checks #1112 and RecruitOS CI #513 completed failed; job-log downloads returned 404 BlobNotFound, so root cause is unknown. No manual workflow dispatch, rerun or retry was made. Full npm test, Vite build, oxlint and PostgreSQL migration compile/replay/rollback/concurrency remain pending; a complete local checkout/dependency tree is unavailable in this execution environment.

### Render standby

Fresh read-only service state: recruitos-api / srv-dbuut5jl550s73bocf9g, Node, main, one instance, unsuspended, maintenance off, auto-deploy off. Latest live deployment dep-dc09s6l6e07s73c4e5pg from f39904e4f33bd94b488033fe808fb56ef0f3e59a. Five 18-Nov attempts for 49da3a27bcbf6578707fc375585223d3f5024480 failed after successful builds with nonZeroExit: 1 and evicted=false; later retry succeeded; failure-window logs unavailable. 28-Nov 00:00–15:30 UTC logs and HTTP/CPU/memory/instance metrics returned no samples, so upstream traffic volume is unknown.

No Render service change, production Worker binding/deployment, production DB write/migration, Preview-to-production copy, source PR closure, force-push or Recruzant AI work occurred.


## Run 17 — 2026-11-29 API health parity and dependency delta

### API health parity correction

A fresh read of main server/index.js confirms that GET /api/health is reached only after request tenant resolution and, when cloud persistence is enabled, workspace-suspension/control checks. The earlier Worker-local /api/health alias could therefore report a healthy API while bypassing a suspended workspace or a failed Node upstream.

PR #188 now keeps GET /api/health and non-GET /api/health methods on the normal guarded Node/Render fallback path until a native Worker handler reproduces Node's tenant and workspace-control semantics. Only GET /api/edge-health is Worker-local liveness. The production workflow's /api/health check now verifies the API path rather than masking it with an edge-only response.

Regression tests were added for:
- Preview production-credential collisions on both health paths (fail closed before upstream/assets).
- GET /api/health forwarding to Node.
- Non-GET /api/health forwarding so Node owns method semantics.
- /api/health returning 501 with no upstream request when fallback is disabled before native health parity exists.

The new tests are committed but have not been executed in a complete checkout.

### Exact method-level route parity

The refreshed Node inventory has 43 method/path combinations across 32 path templates. PR #188 has 23 native route-registry registrations (53.5%). GET /api/health intentionally remains Node-backed, leaving 20 combinations without native Worker handlers: health plus Platform Admin (9), backup (2), billing/Cashfree (6) and AI (2). Privacy, Public API/webhooks and Admin Data Migration remain separate Worker workstreams.

See:
- docs/cloudflare-api-method-parity-2026-11-29.md
- docs/cloudflare-api-route-parity-inventory.md

### Run 17 branch and PR dependency delta

A fresh branch search found 63 Worker-named branches: the 61 names in Run 15 plus two new Data Migration integration candidates. Both new candidates have main as exact merge base but are stale/diverged relative to the current PR #188 head; they both change worker.js and routeConfig.js and must not be merged wholesale. Exact SHA comparisons and the current #151/#186/#187/#194/#190/#197/#222/#223 metadata are in docs/Worker-Open-PR-Ancestry-2026-11-29-run17.md.

The key dependency facts:
- #187 base SHA equals #186 head SHA.
- #151 and #186 both modify workspaceRoutes.js and tenantStore.js; Placement Registry read logic must be reconciled with atomic Workspace/audit persistence.
- #194 and #193 share a base and are siblings, not direct parent/child.
- #190 and #197 share the AI resume extraction base and are siblings.
- #187, #194, #190 and #197 all modify worker.js/routeConfig.js; port their route modules into the single existing dispatcher rather than replacing it.

### Current release status

At the start of this Run 17 update, PR #188 was 190 ahead / 0 behind main, Open, Draft and mergeable. All five native route-family flags remain default-off. Four SQL migrations remain source-only and unapplied. Generic document CRUD still needs metadata/audit atomicity and private-file staging/compensation/recovery.

Render recruitos-api (srv-dbuut5jl550s73bocf9g) remains active as standby: Node/main, one instance, unsuspended, maintenance off, auto-deploy off. Latest live deployment remains dep-dc09s6l6e07s73c4e5pg at f39904e4f33bd94b488033fe808fb56ef0f3e59a. Five failed 18-Nov attempts ended update_failed; a later attempt for the same commit succeeded; failure-window logs are unavailable. Render logs and HTTP/latency/CPU/memory/instance metrics for 28-Nov 00:00–22:26 UTC returned no samples, so upstream traffic volume is unknown.

The hard-coded HTTPS Render default and one guarded generic upstream fetch remain. The current PR head has not been deployed to RecruitOS Cloudflare staging; the available Cloudflare connector is not scoped to RecruitOS, and the previous preview is stale and lacks a real ASSETS build/binding. No current-head edge HTTP, authenticated CRUD or frontend E2E is claimed.

No full npm test, Vite build or oxlint run was possible without a complete local checkout/dependency tree. No GitHub Actions workflow was manually dispatched, rerun or retried. No production DB writes/migrations, Preview-to-production copies, Render mutations, source PR merges/closures, force-pushes or Recruzant AI work occurred.


## Run 20 — opt-in Node-compatible health handler (2026-11-29)

The canonical route registry now includes `GET /api/health` behind `RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED`, default-off. It requires only environment-specific tenant and allowed-origin bindings (production: `RECRUITOS_TENANT_ID` + `RECRUITOS_ALLOWED_ORIGINS`; Preview: `RECRUITOS_PREVIEW_TENANT_ID` + `RECRUITOS_PREVIEW_ALLOWED_ORIGINS`). It does not require Supabase because Node's health route does not query storage.

The Worker checks Origin first, then trimmed `x-tenant-id` against the configured tenant, matching `server/index.js` and `server/tenantIsolation.js`. It deliberately does not add workspace-suspension enforcement because Node explicitly excludes `/api/health` from `platform_workspace_controls`. Unsupported methods return 404. With the flag off or required bindings missing, requests stay on the normal guarded Node/Render fallback. `/api/edge-health` remains separate Worker-local liveness.

Focused current-source Worker-entrypoint harness: 10/10 passed across production health success, Origin rejection, tenant mismatch, unsupported-method 404, Origin/tenant validation before unmatched method/path responses, Preview health with dedicated bindings, Preview-to-production API-origin rejection, Preview tenant collision rejection and missing allowed-origin fail-closed. Route-config harness: 5/5 passed for default-off, production bindings, Preview bindings, missing-origin fail-closed and method behavior. This is focused harness validation, not the full repository test suite.

Current Node inventory: 43 method/path combinations across 32 templates. PR #188 now has 24 native registrations (55.8%); 19 remain missing (Platform Admin 9, backup 2, billing 6, AI 2). The health flag remains absent in production and has not been enabled.


## Run 20 follow-up — Preview legacy fallback tenant pinning

Before a non-native Preview API path can use the isolated Preview upstream, `RECRUITOS_PREVIEW_TENANT_ID` must be present. A caller-supplied `x-tenant-id` that differs from that binding is rejected before upstream access. Accepted Preview fallback requests inject the bound Preview tenant into `x-tenant-id`, forcing the Preview Node process to validate that its configured tenant matches. This closes the fallback-only tenant-selection gap; `/api/edge-health` remains local and tenant-independent.

Focused current-source Worker-entrypoint proxy harness: **5/5 passed**. This is not a full repository test run.
