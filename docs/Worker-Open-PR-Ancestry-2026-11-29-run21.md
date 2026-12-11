# RecruitOS Worker / Cloudflare / Render ancestry audit — Run 21

**Snapshot:** 2026-11-29 02:28 UTC. Read-only GitHub ancestry inspection; no source branch was merged or closed.

## Integration PR #188

- PR: https://github.com/recruitosapp-collab/RecruitOS/pull/188
- Base: `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Head branch: `codex/worker-cutover-integration-main-20261128-r11` at `a1e963dfd2319c24259a57dbf0eee6f161cfb2de`.
- Exact compare: **224 ahead / 0 behind**; merge base is exactly `main`.
- PR state: Open, Draft, GitHub mergeable.
- Files changed: 52; additions: 9,070; deletions: 328.
- Current head commit: “Require native Cloudflare API health in production smoke [skip ci]”.
- Combined status is empty and PR-triggered workflow-runs query returned zero for this head. No Actions workflow was dispatched or rerun.

## Open PR census and exact dependency graph

- Open PR pages fetched directly from GitHub REST: **220**.
- Related PRs matched by title/head/base terms `worker|cloudflare|render|cutover|migration|billing|webhook|api`: **144**.
- Exact parent-to-child dependency edges: **117**. An edge exists only when parent `head.sha` equals child `base.sha`.
- Related-graph roots: **27**; leaves: **45**.
- Roots: #5, #20, #26, #32, #36, #49, #51, #54, #55, #57, #71, #76, #107, #112, #116, #119, #125, #135, #136, #137, #139, #140, #154, #176, #188, #229, #231.
- Leaves: #5, #23, #25, #26, #31, #32, #36, #41, #44, #47, #51, #54, #57, #58, #74, #76, #78, #97, #112, #113, #121, #122, #131, #135, #136, #137, #138, #140, #144, #148, #150, #152, #153, #166, #176, #181, #184, #190, #209, #225, #230, #231, #239, #240, #241.

### Exact dependency edges

| Parent PR | Child PR | Matching SHA |
|---:|---:|---|
| #20 | #21 | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` |
| #21 | #22 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #21 | #25 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #21 | #31 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #21 | #38 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #21 | #44 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #21 | #47 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #22 | #23 | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` |
| #38 | #41 | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` |
| #49 | #60 | `d7c3988505baca0cbf94d5b04286e843958f154c` |
| #55 | #58 | `e6931ccfeca90dab5c06ae8c33c47dc7292e908c` |
| #60 | #63 | `b69eb20b514158918c5ca1d73b308a622aa2b938` |
| #63 | #72 | `048feddc32e77632254570f74295b294339e8644` |
| #71 | #74 | `5b86dffd55a27d283287a367d67204c9b4ebeace` |
| #72 | #78 | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` |
| #72 | #89 | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` |
| #89 | #94 | `51183264ae6d714782bd4373a0af1642b9a2f41b` |
| #94 | #97 | `832928d7fde50580504b33bb579e268519a53990` |
| #107 | #110 | `9034e352dfdec65505d6edc34c52c4103181d233` |
| #110 | #113 | `32d1386e2c2151c2febed75108df875d682e8ebf` |
| #116 | #122 | `decc98463866076761477aee5748367567a60d64` |
| #119 | #121 | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` |
| #125 | #128 | `d7687588f18ab2d76f432d5416b36bfedc9ed744` |
| #128 | #131 | `82634100d50f701462e04e3b4a5c65b00675ccb8` |
| #128 | #138 | `82634100d50f701462e04e3b4a5c65b00675ccb8` |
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
| #147 | #148 | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` |
| #147 | #150 | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` |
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
| #188 | #240 | `a1e963dfd2319c24259a57dbf0eee6f161cfb2de` |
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

This graph is ancestry evidence only. It does not establish semantic compatibility, passing tests, tenant safety or release acceptance.

## Worker / Cloudflare / Render branch comparison

- Branch inventory fetched from all three repository branch pages: 258 branches.
- Names matching `worker|cloudflare|render|cutover`: **72** (64 Worker-named + 8 additional Cloudflare/Render names).
- **60** have exact `main` merge base and zero commits behind.
- **12** are diverged and require selective reconciliation.
- Main SHA for all main-ancestor rows: `b714c7a6840ca05a1760b106e3437d2c2667beba`.

| Branch | Exact head SHA | Ahead | Behind | Exact merge-base SHA |
|---|---|---:|---:|---|
| `agreement-registry-worker-read-api-20261128` | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` | 368 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `agreement-ui-export-worker-20261128` | `305bcf1b879ec9119c9bd766458d62f6afcdc718` | 400 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `ai-worker-legacy-fallback-guard-20261127` | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` | 346 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `candidate-consent-ledger-worker-parity-20261128` | `32f6780e167ee386847d51d5690650892241bf77` | 496 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `cashfree-contract-fix-on-worker-route-chain-20261128` | `a32d3836b08bbe576f63ed01304f33ed7e85799c` | 361 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `core-ats-crm-on-worker-platform-20261127` | `60505cc12a3e647306fbd5129b43eb8c7937924c` | 210 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `data-portability-worker-import-export-20261128-r1` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | 623 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `exhaustive-worker-route-parity-and-tenant-inventory-20261127` | `46c80bc5bc8f57094828d7510904557478f1ae2f` | 205 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `finance-registry-worker-read-api-20261127` | `383362ba42eeb676f552ae54d6d291ef4698f9e2` | 331 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `fix-worker-route-parity-test-20261127` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` | 206 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `integrations-role-catalog-worker-20261128` | `f94517eeee16bace259c322e8c0813f806b1b330` | 614 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `interview-registry-ui-worker-pagination-20261128` | `4fbc20029a04f8d20c99da11c9cf77be0a3736ab` | 280 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `open-api-webhooks-worker-foundation-20261128` | `6f04c9cd97a315e067e3cee4776b1de575094d85` | 610 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `partner-registry-worker-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | 261 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `privacy-request-worker-api-20261128` | `f8a771f856b2f704c37f9c22dd1aa183478b35e8` | 499 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `public-api-webhooks-worker-20261128` | `f8a771f856b2f704c37f9c22dd1aa183478b35e8` | 499 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `register-ai-credit-admin-adjustment-worker-route-20261128-r11` | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` | 446 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `submission-pipeline-registry-worker-read-20261128` | `2f2df6371a335d18874d27a89a8c6a78854286ec` | 407 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `submission-pipeline-ui-worker-pagination-20261128` | `58d814e18870bea2f425633706973740c0d45b31` | 419 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `tenant-scoped-worker-login-throttle` | `832928d7fde50580504b33bb579e268519a53990` | 150 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `vendor-payout-worker-integration-20261127` | `63c0b55e348c094d8a562bad430770a8174c33d5` | 293 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `verify-worker-session-response-identity` | `f8596554cbbaf8a53274548d07dcabb39eed0771` | 160 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `wire-ai-credit-reservation-worker-flow` | `db9b0335e07a8b1b76ebba24cdb52467ac304ad7` | 229 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-ai-billing-native-integration-20261127-r2` | `6289749d8dbe22c2a8445b8822844ef84a9588ab` | 241 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-ai-billing-native-integration-20261127` | `7cd0150e0975ad2e6972f677758679b70ae93570` | 313 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-ai-billing-rpc-routes-20261127` | `ceac71c7b7f30069d730f7abb2e355db38b51f24` | 291 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-ai-consent-grant-withdraw-20261128-r1` | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` | 493 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-ai-credit-ledger-adjustment` | `185b35f2b67d61acefaa848b20fa5f6ba6d41454` | 117 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-ai-entitlements-consent-integration-20261127` | `fe28e94349224ed4bdc95d40f8a75da78ba862ed` | 286 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-ai-resume-text-extraction-20261128-r1` | `a2d51392b335a5c448516ba82eae57de7a6af180` | 488 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-api-origin-hardening` | `9db19d1492bb5258ad88c45c51a1cc64afc34347` | 2 | 14 | `0cd97f2836372dc1ab495c0718feb73c46d7b749` |
| `worker-auth-session-routes` | `d9058931da99ab0181cd2c9713913cc65c081b87` | 8 | 7 | `c0c2e4ff5eb0769bccf07afb0688b88a7efa70be` |
| `worker-backup-ledger-integrity` | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` | 116 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | 109 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-billing-lifecycle-cashfree-sandbox-20261127` | `a39e948635b4472674d4119a404e1d133a26231a` | 295 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-billing-lifecycle-integrated-20261128` | `00bed96ca5339020630e74fd8f730047d4173c12` | 413 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-billing-read-api` | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` | 10 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-billing-route-registration-20261128-r1` | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` | 356 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-concurrent-tenant-context-regression` | `51183264ae6d714782bd4373a0af1642b9a2f41b` | 144 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-cross-tenant-store-session-tests` | `a0cb39d8acfec97e4637ae330a55b01f8b69b4e8` | 118 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-cutover-integration-main-20261128-r11` | `a1e963dfd2319c24259a57dbf0eee6f161cfb2de` | 224 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-data-migration-current-foundation-20261129-r1` | `1fb5f39cd4898000da1be296863e4e00fc9b18d0` | 271 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-document-api` | `7c4f698b7d857fa45608bb95f1f8973058eff356` | 7 | 4 | `c48b519249a2c467da38671e75799c68a61b5c56` |
| `worker-gemini-model-discovery-20261128-r12` | `5fb27698f816505fe0d03dc8adad8edeeca90627` | 474 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-main-data-migration-integration-20261129-r1` | `ad54683d81788fd74f5a4e47e9421147f7e3a277` | 213 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-main-data-migration-integration-20261129-r2` | `780f4c736538d365c8d8df975f0b515ad22f4c8c` | 211 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-native-ai-gemini-reservations-20261127` | `656d07ef7e7c267840f679160dde4e740d042a1b` | 261 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-native-fallback-guard-and-ai-route-registry-20261127` | `612233c317e47e7d2e92ac3ac618d2413bccdf17` | 247 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-native-login` | `404cc9f6821fc2aa857767643a22d1effdabf324` | 23 | 5 | `844b43e158036f92c7ba70dda871f8fa6e41b03e` |
| `worker-no-fallback-rollback-contract` | `47108205d351e7db3e96e983dad69bb452674bc7` | 117 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-password-compatibility` | `fba8d5442172ed6ebfc0fd56409c4e288d8e0d8a` | 2 | 6 | `9eec0319f74ac692be08160dc9e5e212ae7a3e40` |
| `worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | 201 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-preview-config-validation` | `462036b9a2439ab28611a280bd43176c86b93365` | 138 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-preview-tenant-isolation-guard` | `d7c3988505baca0cbf94d5b04286e843958f154c` | 117 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-private-document-storage` | `07cf7d38afbdfb64d27ebba3519f53e824538eef` | 7 | 9 | `6213e82fe23ce3970be7962d68431e0f17903bd3` |
| `worker-request-scoped-tenant-selector` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | 141 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-route-config-fail-closed` | `048feddc32e77632254570f74295b294339e8644` | 127 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-route-method-fail-closed-20261128-r11` | `932ccf663db70aab91751646b099f7c322ca67a5` | 442 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-session-store` | `39da20bf4b057d91354da33d1826b21376659bae` | 3 | 8 | `651b3edc45803db6bd2fff5a0c914da281cb518a` |
| `worker-settings-api` | `f925c9a1d597daeda157b28dea551ab293c1205c` | 3 | 1 | `dc1c55e057bad5e3959deab03a0c4fb7a8de751d` |
| `worker-streaming-json-body-limits-20261128-r11` | `c685c57a62b7b89743b0b8cf343421372aafa3e5` | 458 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `worker-supabase-tenant-store` | `71696a10a801d79c20b198f2ef80c99c0ad7ed5f` | 3 | 10 | `da13155dd5d87ddb37da4762bd0fc71655c70c1d` |
| `worker-team-read-routes` | `ac36fd512e2db97d886a910d26bec7ad79c15632` | 16 | 2 | `12140fa9835e581b6b1420c02e3e6257a7abf3e4` |
| `worker-workspace-api` | `f3f9b3abb702a0760d4f95419a23ba6b1d82ac1a` | 4 | 3 | `a417a537283ea4959e5bf259a9c57b60d063eabd` |
| `cloudflare-api-health-endpoint-20261127` | `984b516f1e0fef8dc13ca75ec1147c6dccb1b2fa` | 2 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `cloudflare-edge-health-route` | `f344fa11e22c4f3549b0ea1cd46757b7cf6cc67b` | 2 | 11 | `7017a2a8e05f3e1eea9d2b910cceeff1cf89ebbd` |
| `cloudflare-only-backend-migration-20261127` | `b51e9dfc2ac22ba6213b75dd57b1a65025566a26` | 1 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `cloudflare-route-parity-data-inventory-20261127` | `96ae3925b655a86c0202a6b16492080f35c10c74` | 125 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `render-backup-local-source-completeness-20261127` | `b9dacb58d86c153eeb3453c30ce6742f2e0963c3` | 257 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `render-backup-read-budget-and-scope-20261127` | `a8d099d09a4484faeed051502b823ddda62b1a4f` | 254 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `render-backup-source-attestation-20261127` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` | 253 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `render-tenant-binding-safe-check-20261127` | `6d90c25801a4bb0c408b2e04c78f5f3f84f2bbc8` | 211 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |

### Diverged branches — do not blindly merge

- `worker-api-origin-hardening`: 2 ahead / 14 behind; merge base `0cd97f2836372dc1ab495c0718feb73c46d7b749`; head `9db19d1492bb5258ad88c45c51a1cc64afc34347`.
- `worker-auth-session-routes`: 8 ahead / 7 behind; merge base `c0c2e4ff5eb0769bccf07afb0688b88a7efa70be`; head `d9058931da99ab0181cd2c9713913cc65c081b87`.
- `worker-document-api`: 7 ahead / 4 behind; merge base `c48b519249a2c467da38671e75799c68a61b5c56`; head `7c4f698b7d857fa45608bb95f1f8973058eff356`.
- `worker-native-login`: 23 ahead / 5 behind; merge base `844b43e158036f92c7ba70dda871f8fa6e41b03e`; head `404cc9f6821fc2aa857767643a22d1effdabf324`.
- `worker-password-compatibility`: 2 ahead / 6 behind; merge base `9eec0319f74ac692be08160dc9e5e212ae7a3e40`; head `fba8d5442172ed6ebfc0fd56409c4e288d8e0d8a`.
- `worker-private-document-storage`: 7 ahead / 9 behind; merge base `6213e82fe23ce3970be7962d68431e0f17903bd3`; head `07cf7d38afbdfb64d27ebba3519f53e824538eef`.
- `worker-session-store`: 3 ahead / 8 behind; merge base `651b3edc45803db6bd2fff5a0c914da281cb518a`; head `39da20bf4b057d91354da33d1826b21376659bae`.
- `worker-settings-api`: 3 ahead / 1 behind; merge base `dc1c55e057bad5e3959deab03a0c4fb7a8de751d`; head `f925c9a1d597daeda157b28dea551ab293c1205c`.
- `worker-supabase-tenant-store`: 3 ahead / 10 behind; merge base `da13155dd5d87ddb37da4762bd0fc71655c70c1d`; head `71696a10a801d79c20b198f2ef80c99c0ad7ed5f`.
- `worker-team-read-routes`: 16 ahead / 2 behind; merge base `12140fa9835e581b6b1420c02e3e6257a7abf3e4`; head `ac36fd512e2db97d886a910d26bec7ad79c15632`.
- `worker-workspace-api`: 4 ahead / 3 behind; merge base `a417a537283ea4959e5bf259a9c57b60d063eabd`; head `f3f9b3abb702a0760d4f95419a23ba6b1d82ac1a`.
- `cloudflare-edge-health-route`: 2 ahead / 11 behind; merge base `7017a2a8e05f3e1eea9d2b910cceeff1cf89ebbd`; head `f344fa11e22c4f3549b0ea1cd46757b7cf6cc67b`.

## Current route / dispatcher findings

- `worker.js` has one dispatcher and one `switch(routeConfig.group)`.
- `worker-api/routeConfig.js` is the canonical route registry for the existing health, auth/session, documents, workspace, team and settings families.
- Current PR #188 Node parity inventory: 43 method/path combinations across 32 templates; 24 native registrations; 19 missing combinations (Platform Admin 9, backup/restore 2, billing/Cashfree 6, AI 2).
- All six native route flags remain default-off.
- `GET /api/health` is opt-in and Node-compatible for Origin plus configured-tenant `x-tenant-id`; it carries `X-RecruitOS-API-Runtime: cloudflare-worker`. `/api/edge-health` remains separate edge liveness.
- One generic Render upstream fetch and the hard-coded default `https://recruitos-api.onrender.com` remain behind the fallback guard and exact HTTPS hostname allowlist. Keep this rollback path until staging acceptance.
- Encoded paths and noncanonical separators fail closed. Public `/api/v1` and `/api/integrations` paths are reserved from legacy proxying.
- Generic document CRUD remains release-gated: metadata/audit and private-file side effects still need accepted atomicity, staging, compensation and recovery.

## Data Migration PR #240 — reviewed, not integrated

- PR: https://github.com/recruitosapp-collab/RecruitOS/pull/240
- Exact child of #188 at base SHA `a1e963dfd2319c24259a57dbf0eee6f161cfb2de`; head `1fb5f39cd4898000da1be296863e4e00fc9b18d0`.
- Compare against #188: **47 ahead / 0 behind**, 27 files, +6,836 / -9.
- GitHub Preview comment reports successful build/deployment at 2026-11-29 02:21:27 UTC: https://12ab8dd8-recruitos.recruitos-app.workers.dev. Direct HTTP verification from the available client was blocked; this is deployment evidence, not authenticated E2E.
- Existing GitHub CI runs #617 (RecruitOS CI) and #1216 (Quality checks) both concluded failure. Their jobs had no steps and log retrieval returned BlobNotFound; the cause is unconfirmed and no test/build/lint execution is evidenced.
- PR comments report 40 focused callbacks passed in isolated V8 harnesses (13 SQL contract + 6 adapter + 15 migration/repository + 6 route-config); this is not the full Node runner or PostgreSQL replay.
- Code review found one duplicated Data Migration path-family matcher in `worker.js` (`dataMigrationRoot/isDataMigrationPath`) in addition to `routeConfig.js`. Centralize the disabled-route reservation in the canonical registry/fallback contract before integration.
- `wrangler.jsonc` adds an hourly `0 * * * *` trigger while retention is default-off. A disabled flag still means a scheduled invocation occurs hourly; defer the trigger until retention is approved or document/measure the invocation impact.
- Four SQL migrations remain source-only and unapplied. Full `npm test`, Vite build, oxlint, disposable PostgreSQL replay/rollback and authenticated two-tenant E2E remain pending.
- Decision: **do not fast-forward #240 into #188 yet**. Preserve the source PR and port only after the duplicate matcher is removed, the scheduled-trigger side effect is resolved, CI is understood, and database/tenant tests pass.

## Render standby and fallback

- Last verified prior snapshot (Run 20) recorded service `recruitos-api`, ID `srv-dbuut5jl550s73bocf9g`, as Node / `main` / one instance / unsuspended / maintenance off / auto-deploy off. This service state was **not re-read in Run 21** because no Render workspace was selected.
- Last recorded live deployment is `dep-dc09s6l6e07s73c4e5pg`, commit `f39904e4f33bd94b488033fe808fb56ef0f3e59a`; it was not re-verified in Run 21.
- Six historical 2026-11-18 deploy attempts for `49da3a27bcbf6578707fc375585223d3f5024480` ended `update_failed` after successful builds; a later attempt for the same commit succeeded. Failure-window logs are unavailable, so the exact process exit cause is unknown.
- Render logs/metrics were not queried in this run because no workspace was selected; do not infer zero traffic or current service health.
- No Render service settings or deployments were changed.
- The last recorded production Cloudflare snapshot (2026-11-29 Run 20) had `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`, no native route flags, and production still on the 2026-11-25 Worker deployment. These Cloudflare bindings were not freshly re-read in Run 21.
- No current-head authenticated Cloudflare edge test, two-tenant CRUD, billing, documents, import/export or frontend E2E is accepted. The PR #240 preview URL could not be fetched by the available web client.

## Release gates

1. Reconcile Workspace/Placement and Platform Admin route ownership without duplicate handlers.
2. Review and selectively port Data Migration after centralizing route reservation and deferring/approving its cron.
3. Integrate Public API/webhooks, billing/Cashfree and AI routes in exact dependency order.
4. Complete generic document CRUD atomicity and private-file compensation/recovery.
5. Run full repository tests/build/lint locally in a complete checkout; do not spend Actions quota.
6. Replay/rollback migrations in disposable PostgreSQL and run concurrency plus two-tenant authorization tests.
7. Deploy current code to isolated RecruitOS staging with dedicated Preview Supabase/tenant/encryption/signing/setup bindings and real `ASSETS`.
8. Prove password compatibility, auth/session, tenant isolation, CRUD, billing, documents, imports/exports, webhook behavior and frontend E2E.
9. Verify observability and rollback to the live Render standby.
10. Only after every gate passes, disable fallback in controlled stages and verify rollback.

No production DB writes/migrations, Preview-to-production copies, Render mutations, Cloudflare setting changes, source-PR merges/closures, force-pushes or Recruzant AI work occurred.
