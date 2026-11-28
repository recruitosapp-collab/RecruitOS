# RecruitOS Worker / Cloudflare PR ancestry audit — 2026-11-29 (Run 14)

**Scope:** Only `recruitosapp-collab/RecruitOS`. Read-only GitHub REST snapshot plus exact SHA comparisons. No PR was merged or closed.

## Main integration PR

- PR: [#188](https://github.com/recruitosapp-collab/RecruitOS/pull/188)
- Base: `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba`
- Head: `fc379e63e7629d82a61f18d1bcd3922c427fd164`
- Exact compare: **174 ahead / 0 behind**, merge base equals main SHA above.
- GitHub metadata: Open, Draft, mergeable; **42 files, +6,276 / -323**.
- The existing main-based integration PR is retained; no duplicate integration branch or PR was created.

## Open pull request graph

Fetched both pages of `GET /pulls?state=open&per_page=100`:

- **200 open PRs** in the repository.
- **154** match Worker/Cloudflare/Render/billing/Cashfree/webhook/tenant/import/export/privacy/document/cutover/migration terms in title or head/base branch.
- **173 exact dependency edges** where a child PR's `base.sha` exactly equals another open PR's `head.sha`.
- **27 roots** have no exact parent-head match among the open PRs.
- The edge table below records the exact shared SHA. It is an ancestry relation, not permission to merge the source PRs.

### Exact dependency edges

| Parent PR | Child PR | Child base SHA = parent head SHA |
|---:|---:|---|
| #20 | #21 | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` |
| #21 | #22 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #21 | #25 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #21 | #31 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #21 | #38 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #21 | #44 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #21 | #47 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #22 | #23 | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` |
| #24 | #27 | `61e8fee80cf0a13446fd4ddd922d73f6b4817b36` |
| #25 | #33 | `1d9f29e41086f20bd6af0aa74b6144b731a071b5` |
| #27 | #29 | `9d7f010ad1388dfbf3d68affd31a563adefb47ca` |
| #29 | #30 | `f800e837a9321fe61e296eb35b935c906c875f43` |
| #30 | #32 | `59324b0716ef40333b34385c1eaf8861f406cef6` |
| #33 | #43 | `d5fa8b1e2b63277374d4f3814a2b2dfb8dbd37b7` |
| #36 | #40 | `f10d9f7d79fc43c5a4ad241de2181b27522fecfd` |
| #37 | #39 | `c3c542f7acf62590fd0d40a2a3680f24db228d28` |
| #38 | #41 | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` |
| #39 | #42 | `2eaecbbae3f0fdc9544f06cb0532d983569bff92` |
| #39 | #48 | `2eaecbbae3f0fdc9544f06cb0532d983569bff92` |
| #42 | #45 | `7e7d4644e9b083fbb63daeee70180a2c01ee7c02` |
| #43 | #46 | `38b20250cf543e00bb21eadd305eb2f58419eb5d` |
| #46 | #51 | `6bc062e9b01023c59759245d23af1ca4039607af` |
| #48 | #50 | `a185fb524a269069722872a907101216ce3ae5b4` |
| #49 | #60 | `d7c3988505baca0cbf94d5b04286e843958f154c` |
| #50 | #82 | `7d5b828c23bc6a9c86f53abf1a08fb307be843a5` |
| #53 | #55 | `379756fa9ce69a78eaa95fa689fad90438ff3650` |
| #54 | #56 | `6205e99758883e2685dae9cbc16ae2d2ac2ac579` |
| #55 | #58 | `e6931ccfeca90dab5c06ae8c33c47dc7292e908c` |
| #59 | #61 | `59d1d4e01892714b2a9b7e7b4ebeb9ce7458ef2a` |
| #60 | #63 | `b69eb20b514158918c5ca1d73b308a622aa2b938` |
| #61 | #70 | `ffff3d6811cf79553517086edf09c14747df758e` |
| #62 | #64 | `19ea4380f1c334eb803680778ca213d4b3115242` |
| #62 | #65 | `19ea4380f1c334eb803680778ca213d4b3115242` |
| #63 | #72 | `048feddc32e77632254570f74295b294339e8644` |
| #65 | #67 | `e7a0286f4d0ba9dfc34f412e13f5e97d16718470` |
| #66 | #68 | `fab59253fb90adef1bac5441a1a9fb32209d4a44` |
| #68 | #71 | `ec8a7d44f9627ac505a37d9c7f9beeee8f64c5ef` |
| #70 | #73 | `d9790a4498eb432fe2d5ee9afe79087b951c9a74` |
| #70 | #100 | `d9790a4498eb432fe2d5ee9afe79087b951c9a74` |
| #71 | #74 | `5b86dffd55a27d283287a367d67204c9b4ebeace` |
| #72 | #78 | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` |
| #72 | #89 | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` |
| #73 | #75 | `6a97a5cf30f2686e234b281a6b03db2addbac88c` |
| #75 | #77 | `c601e5bc330ff8ed05cb86233612d2f6a9b7e86c` |
| #77 | #79 | `bb99eb74cd98d7533777ea78c7c53823a7aadda6` |
| #77 | #112 | `bb99eb74cd98d7533777ea78c7c53823a7aadda6` |
| #78 | #81 | `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` |
| #79 | #80 | `48dd35b5bad1c1662e1812b89ec2195ec77d71c0` |
| #81 | #83 | `ecb4fc65fbc85d13cf2fdd72f94329b0dfbebad0` |
| #82 | #85 | `9ebb2a799487d8cd398753ddbb8e5c9d6d8cfad9` |
| #83 | #84 | `66fcdfaddb07e4e03b657e6ea54ca29ebd90d225` |
| #84 | #86 | `bd8636fabda7d9ff434cd9bc36870f459f06f9a4` |
| #85 | #87 | `bbdd8a738443a8062cf8bb8ae7fc05e990e825a1` |
| #87 | #88 | `e6276a466011d637370f46cd973d44937ea640a8` |
| #88 | #90 | `4807ea352b4b7018756528ba9abea6c12b012607` |
| #89 | #94 | `51183264ae6d714782bd4373a0af1642b9a2f41b` |
| #90 | #91 | `3bf90ea6d4eb2997708a61f90e1fb6b9a962175c` |
| #91 | #92 | `69480f9c85e0291cdd8a9bdde1a9666e1290f992` |
| #92 | #96 | `892cf6071e4c0838011989a331ab89ef4440db09` |
| #93 | #95 | `d6de7c427c2b42693539fcd6b8499c70178265d1` |
| #94 | #97 | `832928d7fde50580504b33bb579e268519a53990` |
| #95 | #99 | `6b3bb1cf3035ced5d4e0b3c6e9f8f3607d8d3974` |
| #96 | #98 | `8bb326b83602f5dd1917296bf4e9c519431b3fb6` |
| #98 | #109 | `de32f109f9c4a42cf15f16023516fea3cd414b24` |
| #100 | #101 | `d0c92f0f272b9d97fdf8483d4a2c2bdb6f38d5a1` |
| #100 | #103 | `d0c92f0f272b9d97fdf8483d4a2c2bdb6f38d5a1` |
| #100 | #106 | `d0c92f0f272b9d97fdf8483d4a2c2bdb6f38d5a1` |
| #104 | #107 | `50ba8cbe80e245af53872e1cc303a62959d08c86` |
| #105 | #108 | `a2046f7af7a29dc949855c0726dbca8ad7715b31` |
| #107 | #110 | `9034e352dfdec65505d6edc34c52c4103181d233` |
| #108 | #111 | `726bfad3e51273ae892ebf532ef68494804befb2` |
| #109 | #116 | `8243c5b28f9c4b29e9c662bd858fba3669ef8da3` |
| #110 | #113 | `32d1386e2c2151c2febed75108df875d682e8ebf` |
| #111 | #114 | `f5250dc514f72def1316857bb32fd77dbb992a1a` |
| #115 | #119 | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` |
| #115 | #125 | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` |
| #115 | #140 | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` |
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
| #128 | #138 | `82634100d50f701462e04e3b4a5c65b00675ccb8` |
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
| #220 | #221 | `dea0ba8c8fb8dabc21c0a14a34bbfdd03ba6b5a5` |

### Root PRs

#188 — Add clean main-based Worker cutover guard, public API reservations and health parity (head `fc379e63e7629d82a61f18d1bcd3922c427fd164`, base `b714c7a6840ca05a1760b106e3437d2c2667beba`)
#137 — Route /api/health to Cloudflare Worker (head `984b516f1e0fef8dc13ca75ec1147c6dccb1b2fa`, base `b714c7a6840ca05a1760b106e3437d2c2667beba`)
#135 — Define Cloudflare-only backend migration for RecruitOS (head `b51e9dfc2ac22ba6213b75dd57b1a65025566a26`, base `b714c7a6840ca05a1760b106e3437d2c2667beba`)
#118 — Add durable, tenant-scoped AI credit reservations (head `68497f9aad815041cec7ee3058a88313380be78d`, base `0af269c83f5012f7c4dfcc06da78f38583be0c1b`)
#115 — Establish RecruitOS consolidation inventory and release gates (head `d3fff523ef4f3a681fb0dfec975b230d3a94681f`, base `b714c7a6840ca05a1760b106e3437d2c2667beba`)
#105 — Guard durable session creation with active tenant membership (head `a2046f7af7a29dc949855c0726dbca8ad7715b31`, base `669808e2373fc6a8729bff1a3ea7269cd6a061e9`)
#104 — Fail closed on incomplete Cashfree payment verification (head `50ba8cbe80e245af53872e1cc303a62959d08c86`, base `b714c7a6840ca05a1760b106e3437d2c2667beba`)
#102 — Add read-only postflight for live tenant RLS and grants (head `18a19af5517ec81a8f515253eb2d2d04354aac64`, base `b714c7a6840ca05a1760b106e3437d2c2667beba`)
#93 — Add review-first PDF and DOCX resume text extraction (head `d6de7c427c2b42693539fcd6b8499c70178265d1`, base `b714c7a6840ca05a1760b106e3437d2c2667beba`)
#76 — Fail closed on invalid plan entitlements and usage limits (head `83a3b33bbcf5d9951e31ad542a194b6a85378a65`, base `b714c7a6840ca05a1760b106e3437d2c2667beba`)
#69 — Fail closed on cross-tenant Supabase store responses (head `5c68e5d2648691f6b48a042a047e1d37b40bb943`, base `b714c7a6840ca05a1760b106e3437d2c2667beba`)
#66 — Add review-first DPDP privacy request workflow foundation (head `fab59253fb90adef1bac5441a1a9fb32209d4a44`, base `b714c7a6840ca05a1760b106e3437d2c2667beba`)
#62 — Reject invalid candidate CV retention dates (head `19ea4380f1c334eb803680778ca213d4b3115242`, base `b714c7a6840ca05a1760b106e3437d2c2667beba`)
#59 — Enforce audited interview scheduling and outcome lifecycle (head `59d1d4e01892714b2a9b7e7b4ebeb9ce7458ef2a`, base `90505007498e26181e83f77bea601bd5b638b127`)
#57 — Gate AI credit Worker routes on verified reservation schema (head `f51304c4814b9dec98795bb79ffd28e301e7a65e`, base `0fe50a14b4719297ed52207523cb8b41a3da53f0`)
#54 — Add owner-only AI credit stale-hold reconciliation (head `6205e99758883e2685dae9cbc16ae2d2ac2ac579`, base `e5c001cb417c5ca7e9f467a60037f7842e42fd31`)
#53 — Enforce audited replacement guarantee case lifecycle (head `379756fa9ce69a78eaa95fa689fad90438ff3650`, base `9e409b9856d3d90ff9e5bf2f1fe0cd07761bc0d1`)
#52 — Fix RecruitOS demo E2E workflow findings (head `ee6804301c3b1bebee873bce634025b19ab55a5f`, base `b714c7a6840ca05a1760b106e3437d2c2667beba`)
#49 — Require valid, isolated Cloudflare Preview tenant configuration (head `d7c3988505baca0cbf94d5b04286e843958f154c`, base `5dcabb74e02172d309be22f8e2b25bd09f244002`)
#37 — Harden collection receipts with audited void and reconciliation lifecycle (head `c3c542f7acf62590fd0d40a2a3680f24db228d28`, base `c19af4edca0b2fcc9a9a0673b2d1f90321aa3a24`)
#36 — Fix CV assistant JSX blocking Cloudflare preview builds (head `f10d9f7d79fc43c5a4ad241de2181b27522fecfd`, base `f0e88a2b6b52712ecbe0f7aaa200d88695c971cb`)
#34 — Require active tenant membership for durable session creation (head `f1d5e766392f9d8785c7e2304a782214955cdd76`, base `669808e2373fc6a8729bff1a3ea7269cd6a061e9`)
#28 — Fail closed when cloud persistence lacks tenant context (head `9e2646a664dd9c54ca12254bd277eeee6e218606`, base `669808e2373fc6a8729bff1a3ea7269cd6a061e9`)
#26 — Add read-only tenant registry migration preflight (head `e5fcb06a05d42ad53ef441448a98efabf04283ea`, base `669808e2373fc6a8729bff1a3ea7269cd6a061e9`)
#24 — Validate recruiter incentive lifecycle and payment records (head `61e8fee80cf0a13446fd4ddd922d73f6b4817b36`, base `669808e2373fc6a8729bff1a3ea7269cd6a061e9`)
#20 — Add gated Worker billing and subscription read APIs (head `96f1d08044f210f9bf55a481ad6a415e558d1bf5`, base `b714c7a6840ca05a1760b106e3437d2c2667beba`)
#5 — Recover workspace startup from transient API rate limits (head `7259de3ecf9a1313948c981f7fc09dba52f88be3`, base `0cd97f2836372dc1ab495c0718feb73c46d7b749`)

## Worker-named branch ancestry

All **61** branches returned by repository branch search `worker` were compared individually against `main`.

- **50** have exact main merge base and zero commits behind.
- **11** are diverged and must not be blindly merged.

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
| `codex/worker-api-origin-hardening` | 2 | 14 | `0cd97f2836372dc1ab495c0718feb73c46d7b749` |
| `codex/worker-auth-session-routes` | 8 | 7 | `c0c2e4ff5eb0769bccf07afb0688b88a7efa70be` |
| `codex/worker-backup-ledger-integrity` | 116 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-backup-restore` | 109 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | 295 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-billing-lifecycle-integrated-20261128` | 413 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-billing-read-api` | 10 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-billing-route-registration-20261128-r1` | 356 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-concurrent-tenant-context-regression` | 144 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-cross-tenant-store-session-tests` | 118 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-cutover-integration-main-20261128-r11` | 174 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-document-api` | 7 | 4 | `c48b519249a2c467da38671e75799c68a61b5c56` |
| `codex/worker-gemini-model-discovery-20261128-r12` | 474 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-native-ai-gemini-reservations-20261127` | 261 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-native-fallback-guard-and-ai-route-registry-20261127` | 247 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-native-login` | 23 | 5 | `844b43e158036f92c7ba70dda871f8fa6e41b03e` |
| `codex/worker-no-fallback-rollback-contract` | 117 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-password-compatibility` | 2 | 6 | `9eec0319f74ac692be08160dc9e5e212ae7a3e40` |
| `codex/worker-platform-admin-readonly-readiness-20261127` | 201 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-preview-config-validation` | 138 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-preview-tenant-isolation-guard` | 117 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-private-document-storage` | 7 | 9 | `6213e82fe23ce3970be7962d68431e0f17903bd3` |
| `codex/worker-request-scoped-tenant-selector` | 141 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-route-config-fail-closed` | 127 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-route-method-fail-closed-20261128-r11` | 442 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-session-store` | 3 | 8 | `651b3edc45803db6bd2fff5a0c914da281cb518a` |
| `codex/worker-settings-api` | 3 | 1 | `dc1c55e057bad5e3959deab03a0c4fb7a8de751d` |
| `codex/worker-streaming-json-body-limits-20261128-r11` | 458 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/worker-supabase-tenant-store` | 3 | 10 | `da13155dd5d87ddb37da4762bd0fc71655c70c1d` |
| `codex/worker-team-read-routes` | 16 | 2 | `12140fa9835e581b6b1420c02e3e6257a7abf3e4` |
| `codex/worker-workspace-api` | 4 | 3 | `a417a537283ea4959e5bf259a9c57b60d063eabd` |

## Key dependency chains

- Worker route/foundation: #170 → #175 → #177 → #179 → #183 → #186 → #187.
- Public API/webhooks: #187 → #191 → #192 → #189 → #193 → #195 → #200 → #201 → #202 → #203 → #205 → #207 → #210 → #212 → #213 → #215 → #217 → #219.
- Admin Data Migration: #189 → #194 → #196 → #198 → #199 → #204 → #206 → #208 → #211 → #214 → #216 → #218 → #220 → #221.
- AI consent: #185 → #197 → #209.
- Core ATS: #143 → #145 → #151 → #155 → #158 → #162 → #165 → #168 → #171 → #174 → #178 → #181.

## Integration decisions

1. Keep PR #188 as the sole canonical dispatcher branch; it is based directly on main.
2. Do not merge #187 or #194 wholesale: both introduce competing Worker route/entrypoint changes. Selectively port their handlers only after reviewing dependencies and route ownership.
3. Reconcile #151 Placement Registry with #186 atomic Workspace before either is enabled.
4. Keep Public API key authentication separate from internal owner-session Data Migration.
5. Keep generic Documents and backup/restore separately gated until atomic metadata/audit and file compensation/recovery tests pass.
6. No production DB writes/migrations, no Preview-to-production data copy, no Render mutation, no source PR closure, and no Recruzant AI work.

## Runtime / release status at this snapshot

- Canonical Worker dispatcher: one `routeConfig.js` registry, one `worker.js` dispatcher, five native route families, all default-off.
- Exact Node/Worker method inventory: 43 Node method/path combinations; 24 native registrations; 19 missing (Platform Admin 9, backup 2, billing 6, AI 2). See [method parity inventory](cloudflare-api-method-parity-2026-11-29.md).
- Hard-coded Render fallback origin and one generic upstream fetch remain behind the fallback guard.
- Render service `srv-dbuut5jl550s73bocf9g` remains active as standby; no configuration or deployment changes were made.
- Full `npm test`, Vite build, oxlint, PostgreSQL migration replay/rollback/concurrency and authenticated staging E2E remain pending. No GitHub Actions run was manually dispatched or retried.
- Cloudflare production/preview live settings were not re-read in this run because the only available Cloudflare connector is scoped to Recruzant Preview and was intentionally not used. Do not infer current production bindings from this GitHub snapshot.
