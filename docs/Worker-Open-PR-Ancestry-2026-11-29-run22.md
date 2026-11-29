# RecruitOS Worker / Cloudflare / Render ancestry — Run 22

Snapshot: 2026-11-29 09:04 IST. Repository only: recruitosapp-collab/RecruitOS.

## Integration branch

- PR: https://github.com/recruitosapp-collab/RecruitOS/pull/188
- Branch: `codex/worker-cutover-integration-main-20261128-r11`
- Base: `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba`
- Run-start head: `fdae107c7072a922112b3ebf0209ddececc06c26`
- Run 22 selective port: Node Cashfree sandbox-only guard from #244 (three commits; see below).
- Current head after port: `c0442a1a984709d38cba868fb33af631b2a7fd84`
- Exact main comparison after port: 229 ahead / 0 behind; zero merge commits; GitHub mergeable=true; PR remains open and Draft.
- PR files at that verification: 56 changed, 9,418 additions, 342 deletions.

## Open PR census and exact dependency graph

All three GitHub REST pages of pulls?state=open&per_page=100 were fetched: **223 open PRs**. The related subset is selected when title, base branch or head branch contains worker/cloudflare/render/cutover/migration/api: **136 PRs**.

Exact dependency rule: a child edge exists only when child.base.sha equals parent.head.sha within the related open-PR set.

- Exact parent-head/base-SHA edges: **108**
- Related graph roots: **28**
- Related graph leaves: **46**
- This is a SHA graph, not an inference from branch names.

### Related open PRs — exact base/head snapshot

| PR | Title | Base branch | Base SHA | Head branch | Head SHA |
|---:|---|---|---|---|---|
| #244 | Require explicit Cashfree sandbox mode on the current Worker foundation | `codex/worker-cutover-integration-main-20261128-r11` | `fdae107c7072a922112b3ebf0209ddececc06c26` | `codex/cashfree-sandbox-guard-current-worker-20261129-r1` | `68c66497f91074dae636a969c8917f295eb88571` |
| #243 | Reconcile Data Migration Worker integration with current Platform Foundation | `codex/worker-cutover-integration-main-20261128-r11` | `fdae107c7072a922112b3ebf0209ddececc06c26` | `codex/data-migration-reconcile-current-worker-20261129-r1` | `f7d7c5c4f5aab787c038c773d022bc47822ff8a4` |
| #240 | Integrate tenant-scoped Data Migration into current Cloudflare Worker foundation | `codex/worker-cutover-integration-main-20261128-r11` | `a1e963dfd2319c24259a57dbf0eee6f161cfb2de` | `codex/worker-data-migration-current-foundation-20261129-r1` | `1fb5f39cd4898000da1be296863e4e00fc9b18d0` |
| #239 | Reject service keys and conflicting submission IDs in data exports | `codex/data-migration-preview-tenant-e2e-20261129-r1` | `af1e947bb6ef4eb0be33833b43a71d7935c5d02e` | `codex/data-migration-export-integrity-20261129-r12` | `cc2b8b6f833ca0a400d8f28cf129a6edb8208bf8` |
| #237 | Verify isolated Preview tenant routing for Data Migration | `codex/data-migration-root-attachment-authorization-20261129-r14` | `5ffe5547c49b5a0a6fc532219d62fad0df9fd2e3` | `codex/data-migration-preview-tenant-e2e-20261129-r1` | `af1e947bb6ef4eb0be33833b43a71d7935c5d02e` |
| #235 | Restrict private attachment payloads to the root document field | `codex/data-migration-client-owner-mapping-20261129-r13` | `6a137a3eeefcbd89bd9baf8f3b58aa9ad68e9502` | `codex/data-migration-root-attachment-authorization-20261129-r14` | `5ffe5547c49b5a0a6fc532219d62fad0df9fd2e3` |
| #234 | Add transactional payment receipt and void webhooks | `codex/public-api-finance-detail-20261129` | `27049375822124b7c9d84970653e3c91207649f8` | `codex/payment-ledger-webhook-outbox-20261129` | `45cc2672a1474297b9abee794d78e32bd7e3c9bc` |
| #233 | Allow custom field mapping for client recruiter ownership | `codex/worker-main-data-migration-integration-20261129-r2` | `780f4c736538d365c8d8df975f0b515ad22f4c8c` | `codex/data-migration-client-owner-mapping-20261129-r13` | `6a137a3eeefcbd89bd9baf8f3b58aa9ad68e9502` |
| #232 | Add bounded Public API invoice and collection detail reads | `codex/public-api-agreement-detail-outbox-20261129` | `7a0514e82c5309ad07da06bb2eb0356fd48da198` | `codex/public-api-finance-detail-20261129` | `27049375822124b7c9d84970653e3c91207649f8` |
| #231 | Block production Cashfree access from the Node API fallback | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/cashfree-node-sandbox-only-20261129-r1` | `86ffe6d843a3d0bc2727bdb38e0ef5bc72dc1e5c` |
| #230 | Make Node AI credit reservations durable and Cashfree sandbox-only | `codex/worker-ai-consent-grant-withdraw-20261128-r1` | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` | `codex/node-cloud-ai-credit-reservations-20261129-r1` | `2ffb1e436306d5329072d5e955994a34e28465ae` |
| #229 | Integrate tenant-scoped Data Migration into the main-based Worker | `codex/worker-cutover-integration-main-20261128-r11` | `820a86f6a5b676b53ca992f8df49caf3b4461ebf` | `codex/worker-main-data-migration-integration-20261129-r2` | `780f4c736538d365c8d8df975f0b515ad22f4c8c` |
| #227 | Add normalized agreement detail and transactional lifecycle webhooks | `codex/public-api-placement-detail-outbox-20261129` | `4722481d50b9104887882abc2e9242c8d77a32bc` | `codex/public-api-agreement-detail-outbox-20261129` | `7a0514e82c5309ad07da06bb2eb0356fd48da198` |
| #225 | Preserve recruiter ownership relationships in portable data migration | `codex/data-migration-source-row-errors-20261129-r11` | `83eef2692156e4dfd3578def305edf452eb7c75a` | `codex/data-migration-preserve-business-owner-links-20261129-r12` | `37115e3db9246a3cbdbd93d1bdc7e772e31d96d7` |
| #224 | Add normalized placement detail API and transactional lifecycle webhooks | `codex/public-api-submission-detail-outbox-20261129` | `6cb9c9562571fd665116625e81dc674b8a5ff537` | `codex/public-api-placement-detail-outbox-20261129` | `4722481d50b9104887882abc2e9242c8d77a32bc` |
| #223 | Preserve original CSV and XLSX source rows in migration errors | `codex/data-migration-submission-portability-20261129-r10` | `00874e69dd8039d833e5eda6eb1dd8c4a1c3d27f` | `codex/data-migration-source-row-errors-20261129-r11` | `83eef2692156e4dfd3578def305edf452eb7c75a` |
| #222 | Add normalized Submission detail and transactional pipeline webhooks | `codex/public-api-interview-detail-read-20261129` | `b1ee774595959eef80bb5774d20e47f2a10365fa` | `codex/public-api-submission-detail-outbox-20261129` | `6cb9c9562571fd665116625e81dc674b8a5ff537` |
| #221 | Make candidate submissions a first-class portable data entity | `codex/data-migration-xlsx-xml-boundaries-20261129-r9` | `dea0ba8c8fb8dabc21c0a14a34bbfdd03ba6b5a5` | `codex/data-migration-submission-portability-20261129-r10` | `00874e69dd8039d833e5eda6eb1dd8c4a1c3d27f` |
| #220 | Reject ambiguous XML markup in XLSX data migration imports | `codex/data-migration-xlsx-row-integrity-20261128-r8` | `d745b6eb1ebddfbd6f7d9984dcf60cc9e45ad38f` | `codex/data-migration-xlsx-xml-boundaries-20261129-r9` | `dea0ba8c8fb8dabc21c0a14a34bbfdd03ba6b5a5` |
| #219 | Add normalized Public API interview detail and transactional webhook events | `codex/public-api-candidate-detail-read-20261128` | `23a1d5e32d65f7285a3631f3a7dbb7d2aa5e70f7` | `codex/public-api-interview-detail-read-20261129` | `b1ee774595959eef80bb5774d20e47f2a10365fa` |
| #218 | Reject malformed XLSX row and cell references | `codex/data-migration-tabular-bounds-20261128-r7` | `f9196c48b40d98b764039e004e57b75167b061a1` | `codex/data-migration-xlsx-row-integrity-20261128-r8` | `d745b6eb1ebddfbd6f7d9984dcf60cc9e45ad38f` |
| #217 | Route Public API v1 candidate detail through the bounded tenant registry RPC | `codex/public-api-requirement-detail-read-20261128` | `d226437cc95a0c5d5aa01e0896e74ddf58c70ae0` | `codex/public-api-candidate-detail-read-20261128` | `23a1d5e32d65f7285a3631f3a7dbb7d2aa5e70f7` |
| #216 | Enforce CSV and XLSX tabular bounds symmetrically | `codex/data-migration-csv-parser-strict-20261128-r6` | `2e50a0204a5e59de0a00422e812716fb8a20d674` | `codex/data-migration-tabular-bounds-20261128-r7` | `f9196c48b40d98b764039e004e57b75167b061a1` |
| #215 | Route Public API v1 requirement detail through the bounded tenant registry RPC | `codex/public-api-client-detail-read-20261128` | `db418fddad714bd03fc531ff072c422b2bed6ae8` | `codex/public-api-requirement-detail-read-20261128` | `d226437cc95a0c5d5aa01e0896e74ddf58c70ae0` |
| #214 | Reject malformed and lossy CSV data migration rows | `codex/data-migration-database-manifest-guard-20261128-r5` | `e4e2062d2ab8c2d5c6d4596bf99d7cb11caadfad` | `codex/data-migration-csv-parser-strict-20261128-r6` | `2e50a0204a5e59de0a00422e812716fb8a20d674` |
| #213 | Route client detail GET through bounded tenant registry RPC | `codex/public-api-partner-detail-read-20261128` | `76d3b3c36237aa8826ab1645a5477afd773c0917` | `codex/public-api-client-detail-read-20261128` | `db418fddad714bd03fc531ff072c422b2bed6ae8` |
| #212 | Route recruiter/vendor detail GET through bounded tenant RPC | `codex/public-api-partner-workspace-read-20261128` | `50ecc5d4450acbc6cbe1f5798a22dae47ca68fb0` | `codex/public-api-partner-detail-read-20261128` | `76d3b3c36237aa8826ab1645a5477afd773c0917` |
| #211 | Enforce immutable import source manifests and per-chunk digests in PostgreSQL | `codex/data-migration-source-manifest-idempotency-20261128-r4` | `3da056aecdc3e2729139970743168b94d48e4960` | `codex/data-migration-database-manifest-guard-20261128-r5` | `e4e2062d2ab8c2d5c6d4596bf99d7cb11caadfad` |
| #210 | Route Public API v1 Recruiters and Vendors through bounded tenant reads | `codex/public-api-submission-registry-read-20261128` | `d1e020e53c1baafb2ca3abb9ed944034962b0c93` | `codex/public-api-partner-workspace-read-20261128` | `50ecc5d4450acbc6cbe1f5798a22dae47ca68fb0` |
| #209 | Reuse AI consent idempotency keys after ambiguous UI responses | `codex/worker-ai-consent-grant-withdraw-20261128-r1` | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` | `codex/ai-consent-ui-idempotency-20261128-r1` | `e48a342ccee5c31dfabe1921f93a0799569ae955` |
| #208 | Bind resumable data migration imports to immutable source manifests | `codex/data-migration-serialized-reconcile-20261128-r3` | `a2dac3358301df4fd4d240a951ba7fa386a5d8d4` | `codex/data-migration-source-manifest-idempotency-20261128-r4` | `3da056aecdc3e2729139970743168b94d48e4960` |
| #207 | Route Public API v1 submissions through the normalized pipeline registry | `codex/public-api-client-registry-read-20261128` | `1060ab515f247cc6512bbf3ea97116c713dee0fd` | `codex/public-api-submission-registry-read-20261128` | `d1e020e53c1baafb2ca3abb9ed944034962b0c93` |
| #206 | Serialize data migration import commit reconciliation | `codex/data-migration-ambiguous-commit-recovery-20261128-r2` | `8f54d40522c63dd8499e62f79c35c4a73b502363` | `codex/data-migration-serialized-reconcile-20261128-r3` | `a2dac3358301df4fd4d240a951ba7fa386a5d8d4` |
| #205 | Route Public API v1 clients through the normalized CRM registry | `codex/public-api-normalized-finance-agreement-reads-20261128` | `4cb47aee4adec521ae3db35aecda437b48948deb` | `codex/public-api-client-registry-read-20261128` | `1060ab515f247cc6512bbf3ea97116c713dee0fd` |
| #204 | Retain staged document files after ambiguous import commit reads | `codex/data-migration-attachment-preview-authorization-20261128-r1` | `01e0ff23a8eb95096f45226b77617c51673c1eca` | `codex/data-migration-ambiguous-commit-recovery-20261128-r2` | `8f54d40522c63dd8499e62f79c35c4a73b502363` |
| #203 | Route Public API v1 placements, agreements and finance through tenant registries | `codex/public-api-normalized-ats-reads-20261128` | `92dff5cb84a5ca44958d3c92239c972a5d0d5289` | `codex/public-api-normalized-finance-agreement-reads-20261128` | `4cb47aee4adec521ae3db35aecda437b48948deb` |
| #202 | Route Public API v1 ATS reads through normalized tenant registries | `codex/webhook-receiver-transactional-inbox-20261128` | `2c09a797ce227d724496b1d83f97e71b7003281c` | `codex/public-api-normalized-ats-reads-20261128` | `92dff5cb84a5ca44958d3c92239c972a5d0d5289` |
| #199 | Harden data migration attachments, duplicates and preview integrity | `codex/data-migration-chunk-context-aad-20261128-r1` | `52bf41d5c210fd0e38527561c38e278786300f9f` | `codex/data-migration-attachment-preview-authorization-20261128-r1` | `01e0ff23a8eb95096f45226b77617c51673c1eca` |
| #198 | Bind data-migration chunk ciphertext to tenant and job context | `codex/data-migration-xlsx-bounded-decompression-20261128-r1` | `429ba57b12fcb23fee174f809e9dbb3be470e1e3` | `codex/data-migration-chunk-context-aad-20261128-r1` | `52bf41d5c210fd0e38527561c38e278786300f9f` |
| #197 | Add owner-managed tenant and candidate AI consent lifecycle | `codex/worker-ai-resume-text-extraction-20261128-r1` | `a2d51392b335a5c448516ba82eae57de7a6af180` | `codex/worker-ai-consent-grant-withdraw-20261128-r1` | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` |
| #196 | Bound XLSX decompression and worksheet dimensions | `codex/integrations-data-migration-foundation-20261128-r1` | `034a1f59bf47aced920a73681ac1bee592a1cac2` | `codex/data-migration-xlsx-bounded-decompression-20261128-r1` | `429ba57b12fcb23fee174f809e9dbb3be470e1e3` |
| #195 | Require platform exact-host allowlist for webhook egress | `codex/public-api-validation-contracts-20261128` | `3aa758c0a29bda8e5904696fe9193d13efc866f2` | `codex/webhook-egress-allowlist-20261128` | `784510463a764c9a84f78470fc1a98acd82f9e53` |
| #194 | Add tenant-scoped data migration jobs to Admin Integrations | `codex/admin-integrations-ui-20261128` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | `codex/integrations-data-migration-foundation-20261128-r1` | `034a1f59bf47aced920a73681ac1bee592a1cac2` |
| #193 | Harden public API query and webhook contract validation | `codex/admin-integrations-ui-20261128` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | `codex/public-api-validation-contracts-20261128` | `3aa758c0a29bda8e5904696fe9193d13efc866f2` |
| #192 | Add Worker-native owner role catalog for integrations UI | `codex/public-api-no-legacy-proxy-guard-20261128` | `a0453239972f0fa75cf55272ebfa2f358cd066da` | `codex/integrations-role-catalog-worker-20261128` | `f94517eeee16bace259c322e8c0813f806b1b330` |
| #191 | Reserve Public API routes from legacy proxy | `codex/open-api-webhooks-worker-foundation-20261128` | `6f04c9cd97a315e067e3cee4776b1de575094d85` | `codex/public-api-no-legacy-proxy-guard-20261128` | `a0453239972f0fa75cf55272ebfa2f358cd066da` |
| #190 | Add tenant-scoped import/export jobs and Admin data migration UI | `codex/worker-ai-resume-text-extraction-20261128-r1` | `a2d51392b335a5c448516ba82eae57de7a6af180` | `codex/data-migration-jobs-foundation-20261128-r1` | `7fb45b6e2774b0514aec9da2c792dcb94b12a0ec` |
| #189 | Add owner-only Admin Integrations management UI | `codex/integrations-role-catalog-worker-20261128` | `f94517eeee16bace259c322e8c0813f806b1b330` | `codex/admin-integrations-ui-20261128` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` |
| #188 | RecruitOS: consolidate Cloudflare Worker routes and Preview tenant isolation | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/worker-cutover-integration-main-20261128-r11` | `c0442a1a984709d38cba868fb33af631b2a7fd84` |
| #187 | Add Worker-native public API v1 and webhook delivery foundation | `codex/atomic-workspace-store-audit-20261128-r11` | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` | `codex/open-api-webhooks-worker-foundation-20261128` | `6f04c9cd97a315e067e3cee4776b1de575094d85` |
| #186 | Make generic Worker workspace and audit persistence atomic | `codex/atomic-settings-store-audit-20261128-r11` | `73fe1351c1369ed3dae72b974d8ceb4770aea44c` | `codex/atomic-workspace-store-audit-20261128-r11` | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` |
| #185 | Add separately gated Worker-native UTF-8 TXT resume extraction | `codex/worker-gemini-model-discovery-20261128-r12` | `5fb27698f816505fe0d03dc8adad8edeeca90627` | `codex/worker-ai-resume-text-extraction-20261128-r1` | `a2d51392b335a5c448516ba82eae57de7a6af180` |
| #184 | Wire Interviews UI to tenant Worker registry pagination | `codex/placement-registry-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | `codex/interview-registry-ui-worker-pagination-20261128` | `4fbc20029a04f8d20c99da11c9cf77be0a3736ab` |
| #183 | Make Worker agency settings and audit persistence atomic | `codex/team-api-strict-boolean-validation-20261128-r11` | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` | `codex/atomic-settings-store-audit-20261128-r11` | `73fe1351c1369ed3dae72b974d8ceb4770aea44c` |
| #182 | Register authenticated Worker Gemini model discovery and align AI provider UI | `codex/ai-credit-adjustment-ui-contract-20261128-r1` | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` | `codex/worker-gemini-model-discovery-20261128-r12` | `5fb27698f816505fe0d03dc8adad8edeeca90627` |
| #181 | Add Worker-native DPDP privacy request ledger and guarded API | `codex/candidate-duplicate-phone-review-20261128` | `149b6a8f3da2642a5df5cfda58a03fabb9b6a210` | `codex/privacy-request-worker-api-20261128` | `f8a771f856b2f704c37f9c22dd1aa183478b35e8` |
| #180 | Migrate owner AI credit adjustments to Worker FIFO grant/revoke UI | `codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11` | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` | `codex/ai-credit-adjustment-ui-contract-20261128-r1` | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` |
| #179 | Reject coerced booleans in Worker team mutations | `codex/atomic-team-store-audit-20261128-r11` | `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730` | `codex/team-api-strict-boolean-validation-20261128-r11` | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` |
| #178 | Flag shared candidate phone numbers for duplicate review | `codex/submission-pipeline-ui-worker-pagination-20261128` | `58d814e18870bea2f425633706973740c0d45b31` | `codex/candidate-duplicate-phone-review-20261128` | `149b6a8f3da2642a5df5cfda58a03fabb9b6a210` |
| #177 | Make Worker user, role and audit mutations atomic | `codex/worker-streaming-json-body-limits-20261128-r11` | `c685c57a62b7b89743b0b8cf343421372aafa3e5` | `codex/atomic-team-store-audit-20261128-r11` | `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730` |
| #176 | Harden Worker billing bodies, CSRF and Cashfree webhook signatures | `codex/cashfree-ai-credit-topups-20261128-r1` | `071df2982f3b40f46e9f274050fc9e8ff7a38ad5` | `codex/cashfree-webhook-raw-byte-verification-20261128` | `67f0ae6cba3b6a40d1d19c3a8ddc15a36e1ba585` |
| #175 | Enforce streamed JSON body limits across Worker platform routes | `codex/worker-route-method-fail-closed-20261128-r11` | `932ccf663db70aab91751646b099f7c322ca67a5` | `codex/worker-streaming-json-body-limits-20261128-r11` | `c685c57a62b7b89743b0b8cf343421372aafa3e5` |
| #174 | Wire Candidates module to gated Worker Submission Pipeline pagination | `codex/submission-pipeline-registry-worker-read-20261128` | `2f2df6371a335d18874d27a89a8c6a78854286ec` | `codex/submission-pipeline-ui-worker-pagination-20261128` | `58d814e18870bea2f425633706973740c0d45b31` |
| #173 | Register Worker-native owner AI credit adjustment routes | `codex/ai-credit-fifo-admin-adjustments-20261128-r1` | `67b7cd137a21cc68c8887a5def9cf3a862c89392` | `codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11` | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` |
| #171 | Add tenant-scoped Submission and Pipeline Registry read API | `codex/agreement-ui-export-worker-20261128` | `305bcf1b879ec9119c9bd766458d62f6afcdc718` | `codex/submission-pipeline-registry-worker-read-20261128` | `2f2df6371a335d18874d27a89a8c6a78854286ec` |
| #170 | Prevent unsupported methods from falling through enabled Worker routes | `codex/fix-platform-admin-controls-migration-sql-20261128` | `d618b2224613af38dab26063f0f2c050eeb29478` | `codex/worker-route-method-fail-closed-20261128-r11` | `932ccf663db70aab91751646b099f7c322ca67a5` |
| #169 | Add Worker-native FIFO purchased/admin AI credit allocation and adjustments | `codex/cashfree-contract-fix-on-worker-route-chain-20261128` | `a32d3836b08bbe576f63ed01304f33ed7e85799c` | `codex/ai-credit-fifo-admin-adjustments-20261128-r1` | `67b7cd137a21cc68c8887a5def9cf3a862c89392` |
| #168 | Wire Agreements register to Worker pagination and audited CSV export | `codex/agreement-registry-worker-read-api-20261128` | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` | `codex/agreement-ui-export-worker-20261128` | `305bcf1b879ec9119c9bd766458d62f6afcdc718` |
| #167 | Apply Cashfree webhook and return URL contract fixes to registered Worker routes | `codex/worker-billing-route-registration-20261128-r1` | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` | `codex/cashfree-contract-fix-on-worker-route-chain-20261128` | `a32d3836b08bbe576f63ed01304f33ed7e85799c` |
| #166 | Fix Cashfree webhook event names and checkout return URL contract | `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | `a39e948635b4472674d4119a404e1d133a26231a` | `codex/cashfree-webhook-contract-fix-20261128` | `e409f576d207fa3fe0871bd7ed972d318be6275b` |
| #165 | Add tenant-scoped Agreement Registry read API to Worker | `codex/finance-register-ui-server-pagination-20261128` | `8e43d43a263a126e4c80e5abb2db9bbc037a3486` | `codex/agreement-registry-worker-read-api-20261128` | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` |
| #164 | Register Worker-native subscription, Cashfree and AI refund routes | `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | `a39e948635b4472674d4119a404e1d133a26231a` | `codex/worker-billing-route-registration-20261128-r1` | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` |
| #163 | Fix malformed duplicated Platform Admin controls migration SQL | `codex/platform-admin-atomic-controls-rpc-20261128-r11` | `e91152a2096869189b66c3ce3d035576a8538631` | `codex/fix-platform-admin-controls-migration-sql-20261128` | `d618b2224613af38dab26063f0f2c050eeb29478` |
| #162 | Wire invoice and collections UI to gated Worker pagination | `codex/finance-registry-worker-read-api-20261127` | `383362ba42eeb676f552ae54d6d291ef4698f9e2` | `codex/finance-register-ui-server-pagination-20261128` | `8e43d43a263a126e4c80e5abb2db9bbc037a3486` |
| #161 | Add atomic idempotent Worker platform workspace controls | `codex/platform-admin-readonly-details-and-authorization-20261127` | `d369a02aa693da7d4c3e17f53789cdac47fa15ca` | `codex/platform-admin-atomic-controls-rpc-20261128-r11` | `e91152a2096869189b66c3ce3d035576a8538631` |
| #160 | Add Worker-native subscription lifecycle and Cashfree sandbox billing routes | `codex/worker-ai-billing-native-integration-20261127-r2` | `6289749d8dbe22c2a8445b8822844ef84a9588ab` | `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | `a39e948635b4472674d4119a404e1d133a26231a` |
| #159 | Authorize Platform Admin cross-tenant reads and add read-only workspace details | `codex/ai-worker-legacy-fallback-guard-20261127` | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` | `codex/platform-admin-readonly-details-and-authorization-20261127` | `d369a02aa693da7d4c3e17f53789cdac47fa15ca` |
| #158 | Add Worker-native paginated invoice and collections reads | `codex/vendor-payout-worker-integration-20261127` | `63c0b55e348c094d8a562bad430770a8174c33d5` | `codex/finance-registry-worker-read-api-20261127` | `383362ba42eeb676f552ae54d6d291ef4698f9e2` |
| #157 | Register Worker-native Gemini generation with durable plan-versioned AI credits | `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | `codex/worker-ai-billing-native-integration-20261127-r2` | `6289749d8dbe22c2a8445b8822844ef84a9588ab` |
| #156 | Guard AI Worker chain from legacy API fallback | `codex/worker-ai-billing-native-integration-20261127` | `7cd0150e0975ad2e6972f677758679b70ae93570` | `codex/ai-worker-legacy-fallback-guard-20261127` | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` |
| #155 | Add Worker-native vendor payout and commission ledger | `codex/placement-registry-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | `codex/vendor-payout-worker-integration-20261127` | `63c0b55e348c094d8a562bad430770a8174c33d5` |
| #154 | Port Gemini generation and durable AI billing to Cloudflare Worker routes | `codex/backup-export-quiescence-budget-20261127` | `d8c346a355b05d973fae812e50d3456a72837292` | `codex/worker-ai-billing-native-integration-20261127` | `7cd0150e0975ad2e6972f677758679b70ae93570` |
| #153 | Guard legacy API fallback and reserve AI generation route on Worker | `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | `codex/worker-native-fallback-guard-and-ai-route-registry-20261127` | `612233c317e47e7d2e92ac3ac618d2413bccdf17` |
| #152 | Register Worker-native AI generation and durable billing lifecycle | `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | `codex/worker-ai-entitlements-consent-integration-20261127` | `fe28e94349224ed4bdc95d40f8a75da78ba862ed` |
| #151 | Add tenant-scoped Placement Registry read API to Worker | `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | `codex/placement-registry-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` |
| #150 | Fail closed on missing local backup data and verify private references | `codex/render-backup-source-attestation-20261127` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` | `codex/render-backup-local-source-completeness-20261127` | `b9dacb58d86c153eeb3453c30ce6742f2e0963c3` |
| #148 | Bound Render backup reads and verify tenant export schema scope | `codex/render-backup-source-attestation-20261127` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` | `codex/render-backup-read-budget-and-scope-20261127` | `a8d099d09a4484faeed051502b823ddda62b1a4f` |
| #147 | Require source quiescence and tenant-scoped backup verification | `codex/encrypted-tenant-backup-export-20261127-v2` | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` | `codex/render-backup-source-attestation-20261127` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` |
| #146 | Add encrypted tenant-scoped Render data export and binding checks | `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | `codex/encrypted-tenant-backup-export-20261127-v2` | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` |
| #145 | Add tenant-scoped Interview Registry read API | `codex/core-ats-crm-on-worker-platform-20261127` | `60505cc12a3e647306fbd5129b43eb8c7937924c` | `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` |
| #144 | Add safe Render tenant-binding verification and redact agency identifiers | `codex/fix-worker-route-parity-test-20261127` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` | `codex/render-tenant-binding-safe-check-20261127` | `6d90c25801a4bb0c408b2e04c78f5f3f84f2bbc8` |
| #143 | Integrate Core ATS/CRM registries into the Worker platform chain | `codex/fix-worker-route-parity-test-20261127` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` | `codex/core-ats-crm-on-worker-platform-20261127` | `60505cc12a3e647306fbd5129b43eb8c7937924c` |
| #142 | Fix malformed Worker route parity regression test | `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` | `46c80bc5bc8f57094828d7510904557478f1ae2f` | `codex/fix-worker-route-parity-test-20261127` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` |
| #141 | Audit all Node API routes and reconcile production tenant evidence | `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` | `46c80bc5bc8f57094828d7510904557478f1ae2f` |
| #140 | Inventory production data source and Cloudflare route parity | `codex/recruitos-consolidation-2026-11-27` | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | `codex/cloudflare-route-parity-data-inventory-20261127` | `96ae3925b655a86c0202a6b16492080f35c10c74` |
| #139 | Add fail-closed Worker platform admin and Supabase readiness | `codex/private-file-tenant-prefix-isolation-20261127` | `66567bff750374e6bfe1b41a3bd7c75edf8188a0` | `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` |
| #138 | Reconcile Candidate Registry and Submission/Pipeline on Core ATS chain | `codex/requirements-registry-read-api-20261127` | `82634100d50f701462e04e3b4a5c65b00675ccb8` | `codex/candidate-registry-pipeline-reconciliation-20261127` | `5dab7f4edfc8ab76df3a2ab700d57aa4e854673c` |
| #137 | Route /api/health to Cloudflare Worker | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/cloudflare-api-health-endpoint-20261127` | `984b516f1e0fef8dc13ca75ec1147c6dccb1b2fa` |
| #136 | Add Worker-native Gemini AI generation with durable credit reservations | `codex/ai-credit-ledger-fail-closed-20261127` | `4dab20f1e48ce8e783a76246e1bb6eae2e7665f3` | `codex/worker-native-ai-gemini-reservations-20261127` | `656d07ef7e7c267840f679160dde4e740d042a1b` |
| #135 | Define Cloudflare-only backend migration for RecruitOS | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/cloudflare-only-backend-migration-20261127` | `b51e9dfc2ac22ba6213b75dd57b1a65025566a26` |
| #131 | Add relational Candidate Registry and pipeline-safe tenant reads | `codex/requirements-registry-read-api-20261127` | `82634100d50f701462e04e3b4a5c65b00675ccb8` | `codex/candidate-registry-pipeline-integration-20261127` | `9b3f1bab40f49aad3b8e604f5f44f0a6c8a0b899` |
| #128 | Add tenant-scoped Requirements Registry search and pagination | `codex/core-ats-crm-consolidation-20261127` | `d7687588f18ab2d76f432d5416b36bfedc9ed744` | `codex/requirements-registry-read-api-20261127` | `82634100d50f701462e04e3b4a5c65b00675ccb8` |
| #125 | Reconcile core ATS/CRM migrations onto PR #115 consolidation | `codex/recruitos-consolidation-2026-11-27` | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | `codex/core-ats-crm-consolidation-20261127` | `d7687588f18ab2d76f432d5416b36bfedc9ed744` |
| #122 | Harden full Core CRM/Requirements migration dependency chain | `codex/fix-requirement-registry-sql-delimiters-20261127` | `decc98463866076761477aee5748367567a60d64` | `codex/core-registry-search-path-hardening-20261127` | `0c35df0760774eaa05cdb0670a77c39dcd9c3f2b` |
| #121 | Make Worker backup restore compensation outcomes explicit | `codex/backup-route-fail-closed-no-legacy-fallback-20261127` | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` | `codex/backup-restore-compensation-completeness-20261127` | `79816b1abd22c82d76a72354b524860cade9c7ad` |
| #119 | Fail closed on Worker backup auth-store fallback | `codex/recruitos-consolidation-2026-11-27` | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | `codex/backup-route-fail-closed-no-legacy-fallback-20261127` | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` |
| #116 | Fix malformed requirement registry migration dollar quoting | `codex/requirement-registry-pinned-search-path-20261127` | `8243c5b28f9c4b29e9c662bd858fba3669ef8da3` | `codex/fix-requirement-registry-sql-delimiters-20261127` | `decc98463866076761477aee5748367567a60d64` |
| #112 | Fix placement/incentive migration quoting and harden RPC search paths | `codex/core-recruiter-incentive-ledger-atomic` | `bb99eb74cd98d7533777ea78c7c53823a7aadda6` | `codex/harden-placement-incentive-rpc-search-path-20261127` | `7b0b3419a3d00a931786e3eee16d91250ee29574` |
| #97 | Verify tenant identity across Worker sessions, stores and AI ledger | `codex/tenant-scoped-worker-login-throttle` | `832928d7fde50580504b33bb579e268519a53990` | `codex/verify-worker-session-response-identity` | `f8596554cbbaf8a53274548d07dcabb39eed0771` |
| #94 | Scope Worker login throttling to the resolved tenant | `codex/worker-concurrent-tenant-context-regression` | `51183264ae6d714782bd4373a0af1642b9a2f41b` | `codex/tenant-scoped-worker-login-throttle` | `832928d7fde50580504b33bb579e268519a53990` |
| #89 | Test concurrent Worker tenant-context isolation | `codex/worker-request-scoped-tenant-selector` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | `codex/worker-concurrent-tenant-context-regression` | `51183264ae6d714782bd4373a0af1642b9a2f41b` |
| #78 | Bind Worker backups to tenant and verify HMAC integrity | `codex/worker-request-scoped-tenant-selector` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | `codex/tenant-bound-signed-backups` | `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` |
| #74 | Add owner-only DPDP privacy request management UI | `codex/dpdp-authenticated-privacy-api` | `5b86dffd55a27d283287a367d67204c9b4ebeace` | `codex/dpdp-privacy-request-management-ui` | `f22cda0d998fcaa72cacd7c7dae2c6fdf01bc2bb` |
| #72 | Resolve Worker tenant context per request | `codex/worker-route-config-fail-closed` | `048feddc32e77632254570f74295b294339e8644` | `codex/worker-request-scoped-tenant-selector` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` |
| #71 | Add authenticated DPDP privacy request API | `codex/dpdp-privacy-request-persistence` | `ec8a7d44f9627ac505a37d9c7f9beeee8f64c5ef` | `codex/dpdp-authenticated-privacy-api` | `5b86dffd55a27d283287a367d67204c9b4ebeace` |
| #63 | Fail closed when enabled Worker routes lack runtime configuration | `codex/preview-supabase-isolation-guard-v2` | `b69eb20b514158918c5ca1d73b308a622aa2b938` | `codex/worker-route-config-fail-closed` | `048feddc32e77632254570f74295b294339e8644` |
| #60 | Disconnect Wrangler Preview from production Supabase | `codex/worker-preview-tenant-isolation-guard` | `d7c3988505baca0cbf94d5b04286e843958f154c` | `codex/preview-supabase-isolation-guard-v2` | `b69eb20b514158918c5ca1d73b308a622aa2b938` |
| #58 | Enforce offer document completion across placement APIs | `codex/core-candidate-cv-retention-api-guard` | `e6931ccfeca90dab5c06ae8c33c47dc7292e908c` | `codex/core-offer-document-lifecycle` | `667fd9d72c5c491211d62f2d3862685ba5eb6a0c` |
| #57 | Gate AI credit Worker routes on verified reservation schema | `codex/ai-credit-owner-approved-refunds` | `0fe50a14b4719297ed52207523cb8b41a3da53f0` | `codex/ai-credit-schema-readiness-gate` | `f51304c4814b9dec98795bb79ffd28e301e7a65e` |
| #55 | Require ID-linked candidate CVs and audited retention reviews | `codex/core-replacement-guarantee-lifecycle` | `379756fa9ce69a78eaa95fa689fad90438ff3650` | `codex/core-candidate-cv-retention-api-guard` | `e6931ccfeca90dab5c06ae8c33c47dc7292e908c` |
| #54 | Add owner-only AI credit stale-hold reconciliation | `codex/wire-ai-credit-reservation-worker-flow` | `e5c001cb417c5ca7e9f467a60037f7842e42fd31` | `codex/ai-credit-stale-hold-reconciliation` | `6205e99758883e2685dae9cbc16ae2d2ac2ac579` |
| #51 | Wire Worker AI generation to atomic credit reservations | `codex/supabase-ai-credit-reservation-rpcs` | `6bc062e9b01023c59759245d23af1ca4039607af` | `codex/wire-ai-credit-reservation-worker-flow` | `db9b0335e07a8b1b76ebba24cdb52467ac304ad7` |
| #49 | Require valid, isolated Cloudflare Preview tenant configuration | `codex/worker-no-fallback-rollback-contract` | `5dcabb74e02172d309be22f8e2b25bd09f244002` | `codex/worker-preview-tenant-isolation-guard` | `d7c3988505baca0cbf94d5b04286e843958f154c` |
| #47 | Clarify Worker fail-closed routing and rollback contract | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/worker-no-fallback-rollback-contract` | `47108205d351e7db3e96e983dad69bb452674bc7` |
| #44 | Test Worker platform-admin cross-tenant authorization boundaries | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/platform-admin-cross-tenant-route-denials` | `389cb8f2a0f54aee00f73ac2d6830800b46f7fa2` |
| #41 | Add concurrent cross-tenant storage and session isolation tests | `codex/worker-backup-ledger-integrity` | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` | `codex/worker-cross-tenant-store-session-tests` | `a0cb39d8acfec97e4637ae330a55b01f8b69b4e8` |
| #38 | Prevent partial or truncated Worker backup ledger transfers | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/worker-backup-ledger-integrity` | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` |
| #36 | Fix CV assistant JSX blocking Cloudflare preview builds | `codex/tenant-session-rpc-membership-guard` | `f0e88a2b6b52712ecbe0f7aaa200d88695c971cb` | `codex/fix-ai-assistant-jsx-build-blocker` | `f10d9f7d79fc43c5a4ad241de2181b27522fecfd` |
| #31 | Add Worker-native owner AI credit ledger adjustments | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/worker-ai-credit-ledger-adjustment` | `185b35f2b67d61acefaa848b20fa5f6ba6d41454` |
| #26 | Add read-only tenant registry migration preflight | `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | `codex/tenant-registry-preflight` | `e5fcb06a05d42ad53ef441448a98efabf04283ea` |
| #25 | Harden AI credits and workspace plan entitlement limits | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/fix-ai-credit-month-validation` | `1d9f29e41086f20bd6af0aa74b6144b731a071b5` |
| #23 | Validate Cloudflare Preview runtime configuration | `codex/agency-onboarding-invitations` | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` | `codex/worker-preview-config-validation` | `462036b9a2439ab28611a280bd43176c86b93365` |
| #22 | Add Cloudflare-native agency onboarding and team invitations | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | `codex/agency-onboarding-invitations` | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` |
| #21 | Add gated Worker-native workspace backup and restore | `codex/worker-billing-read-api` | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` | `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` |
| #20 | Add gated Worker billing and subscription read APIs | `main` | `b714c7a6840ca05a1760b106e3437d2c2667beba` | `codex/worker-billing-read-api` | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` |
| #5 | Recover workspace startup from transient API rate limits | `main` | `0cd97f2836372dc1ab495c0718feb73c46d7b749` | `codex/api-rate-limit-recovery` | `7259de3ecf9a1313948c981f7fc09dba52f88be3` |

### Exact dependency edges

| Parent PR | Child PR | Shared exact SHA |
|---:|---:|---|
| #237 | #239 | `af1e947bb6ef4eb0be33833b43a71d7935c5d02e` |
| #235 | #237 | `5ffe5547c49b5a0a6fc532219d62fad0df9fd2e3` |
| #233 | #235 | `6a137a3eeefcbd89bd9baf8f3b58aa9ad68e9502` |
| #232 | #234 | `27049375822124b7c9d84970653e3c91207649f8` |
| #229 | #233 | `780f4c736538d365c8d8df975f0b515ad22f4c8c` |
| #227 | #232 | `7a0514e82c5309ad07da06bb2eb0356fd48da198` |
| #197 | #230 | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` |
| #224 | #227 | `4722481d50b9104887882abc2e9242c8d77a32bc` |
| #223 | #225 | `83eef2692156e4dfd3578def305edf452eb7c75a` |
| #222 | #224 | `6cb9c9562571fd665116625e81dc674b8a5ff537` |
| #221 | #223 | `00874e69dd8039d833e5eda6eb1dd8c4a1c3d27f` |
| #219 | #222 | `b1ee774595959eef80bb5774d20e47f2a10365fa` |
| #220 | #221 | `dea0ba8c8fb8dabc21c0a14a34bbfdd03ba6b5a5` |
| #218 | #220 | `d745b6eb1ebddfbd6f7d9984dcf60cc9e45ad38f` |
| #217 | #219 | `23a1d5e32d65f7285a3631f3a7dbb7d2aa5e70f7` |
| #216 | #218 | `f9196c48b40d98b764039e004e57b75167b061a1` |
| #215 | #217 | `d226437cc95a0c5d5aa01e0896e74ddf58c70ae0` |
| #214 | #216 | `2e50a0204a5e59de0a00422e812716fb8a20d674` |
| #213 | #215 | `db418fddad714bd03fc531ff072c422b2bed6ae8` |
| #211 | #214 | `e4e2062d2ab8c2d5c6d4596bf99d7cb11caadfad` |
| #212 | #213 | `76d3b3c36237aa8826ab1645a5477afd773c0917` |
| #210 | #212 | `50ecc5d4450acbc6cbe1f5798a22dae47ca68fb0` |
| #208 | #211 | `3da056aecdc3e2729139970743168b94d48e4960` |
| #207 | #210 | `d1e020e53c1baafb2ca3abb9ed944034962b0c93` |
| #197 | #209 | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` |
| #206 | #208 | `a2dac3358301df4fd4d240a951ba7fa386a5d8d4` |
| #205 | #207 | `1060ab515f247cc6512bbf3ea97116c713dee0fd` |
| #204 | #206 | `8f54d40522c63dd8499e62f79c35c4a73b502363` |
| #203 | #205 | `4cb47aee4adec521ae3db35aecda437b48948deb` |
| #199 | #204 | `01e0ff23a8eb95096f45226b77617c51673c1eca` |
| #202 | #203 | `92dff5cb84a5ca44958d3c92239c972a5d0d5289` |
| #198 | #199 | `52bf41d5c210fd0e38527561c38e278786300f9f` |
| #196 | #198 | `429ba57b12fcb23fee174f809e9dbb3be470e1e3` |
| #185 | #197 | `a2d51392b335a5c448516ba82eae57de7a6af180` |
| #194 | #196 | `034a1f59bf47aced920a73681ac1bee592a1cac2` |
| #193 | #195 | `3aa758c0a29bda8e5904696fe9193d13efc866f2` |
| #189 | #194 | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` |
| #189 | #193 | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` |
| #191 | #192 | `a0453239972f0fa75cf55272ebfa2f358cd066da` |
| #187 | #191 | `6f04c9cd97a315e067e3cee4776b1de575094d85` |
| #185 | #190 | `a2d51392b335a5c448516ba82eae57de7a6af180` |
| #192 | #189 | `f94517eeee16bace259c322e8c0813f806b1b330` |
| #186 | #187 | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` |
| #183 | #186 | `73fe1351c1369ed3dae72b974d8ceb4770aea44c` |
| #182 | #185 | `5fb27698f816505fe0d03dc8adad8edeeca90627` |
| #151 | #184 | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` |
| #179 | #183 | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` |
| #180 | #182 | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` |
| #178 | #181 | `149b6a8f3da2642a5df5cfda58a03fabb9b6a210` |
| #173 | #180 | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` |
| #177 | #179 | `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730` |
| #174 | #178 | `58d814e18870bea2f425633706973740c0d45b31` |
| #175 | #177 | `c685c57a62b7b89743b0b8cf343421372aafa3e5` |
| #170 | #175 | `932ccf663db70aab91751646b099f7c322ca67a5` |
| #171 | #174 | `2f2df6371a335d18874d27a89a8c6a78854286ec` |
| #169 | #173 | `67b7cd137a21cc68c8887a5def9cf3a862c89392` |
| #168 | #171 | `305bcf1b879ec9119c9bd766458d62f6afcdc718` |
| #163 | #170 | `d618b2224613af38dab26063f0f2c050eeb29478` |
| #167 | #169 | `a32d3836b08bbe576f63ed01304f33ed7e85799c` |
| #165 | #168 | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` |
| #164 | #167 | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` |
| #160 | #166 | `a39e948635b4472674d4119a404e1d133a26231a` |
| #162 | #165 | `8e43d43a263a126e4c80e5abb2db9bbc037a3486` |
| #160 | #164 | `a39e948635b4472674d4119a404e1d133a26231a` |
| #161 | #163 | `e91152a2096869189b66c3ce3d035576a8538631` |
| #158 | #162 | `383362ba42eeb676f552ae54d6d291ef4698f9e2` |
| #159 | #161 | `d369a02aa693da7d4c3e17f53789cdac47fa15ca` |
| #157 | #160 | `6289749d8dbe22c2a8445b8822844ef84a9588ab` |
| #156 | #159 | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` |
| #155 | #158 | `63c0b55e348c094d8a562bad430770a8174c33d5` |
| #139 | #157 | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` |
| #154 | #156 | `7cd0150e0975ad2e6972f677758679b70ae93570` |
| #151 | #155 | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` |
| #145 | #153 | `ce3b671a5d766088a08924b1702dcd78464fb2fb` |
| #139 | #152 | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` |
| #145 | #151 | `ce3b671a5d766088a08924b1702dcd78464fb2fb` |
| #147 | #150 | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` |
| #147 | #148 | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` |
| #146 | #147 | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` |
| #145 | #146 | `ce3b671a5d766088a08924b1702dcd78464fb2fb` |
| #143 | #145 | `60505cc12a3e647306fbd5129b43eb8c7937924c` |
| #142 | #144 | `25c56e95bd08dafadbf66048a9524aaa9dd65019` |
| #142 | #143 | `25c56e95bd08dafadbf66048a9524aaa9dd65019` |
| #141 | #142 | `46c80bc5bc8f57094828d7510904557478f1ae2f` |
| #139 | #141 | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` |
| #128 | #138 | `82634100d50f701462e04e3b4a5c65b00675ccb8` |
| #128 | #131 | `82634100d50f701462e04e3b4a5c65b00675ccb8` |
| #125 | #128 | `d7687588f18ab2d76f432d5416b36bfedc9ed744` |
| #116 | #122 | `decc98463866076761477aee5748367567a60d64` |
| #119 | #121 | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` |
| #94 | #97 | `832928d7fde50580504b33bb579e268519a53990` |
| #89 | #94 | `51183264ae6d714782bd4373a0af1642b9a2f41b` |
| #72 | #89 | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` |
| #72 | #78 | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` |
| #71 | #74 | `5b86dffd55a27d283287a367d67204c9b4ebeace` |
| #63 | #72 | `048feddc32e77632254570f74295b294339e8644` |
| #60 | #63 | `b69eb20b514158918c5ca1d73b308a622aa2b938` |
| #49 | #60 | `d7c3988505baca0cbf94d5b04286e843958f154c` |
| #55 | #58 | `e6931ccfeca90dab5c06ae8c33c47dc7292e908c` |
| #21 | #47 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #21 | #44 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #38 | #41 | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` |
| #21 | #38 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #21 | #31 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #21 | #25 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #22 | #23 | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` |
| #21 | #22 | `d5dc489c423470431946308530ed4d544936d5ab` |
| #20 | #21 | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` |

Roots: #244, #243, #240, #231, #229, #202, #188, #176, #154, #140, #139, #137, #136, #135, #125, #119, #116, #112, #71, #57, #55, #54, #51, #49, #36, #26, #20, #5.

Leaves: #244, #243, #240, #239, #234, #231, #230, #225, #209, #195, #190, #188, #184, #181, #176, #166, #153, #152, #150, #148, #144, #140, #138, #137, #136, #135, #131, #122, #121, #112, #97, #78, #74, #58, #57, #54, #51, #47, #44, #41, #36, #31, #26, #25, #23, #5.

## Worker / Cloudflare / Render branch ancestry

75 unique branch names were collected from branch searches for worker, cloudflare, render and cutover. Every returned branch was compared against main at `b714c7a6840ca05a1760b106e3437d2c2667beba`.

- Main-ancestor branches: **63** (exact main merge base, zero behind).
- Diverged branches: **12** (independent merge base; do not merge wholesale).

| Branch | Ahead of main | Behind main | Exact merge base | Classification |
|---|---:|---:|---|---|
| `codex/agreement-registry-worker-read-api-20261128` | 368 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/agreement-ui-export-worker-20261128` | 400 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/ai-worker-legacy-fallback-guard-20261127` | 346 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/candidate-consent-ledger-worker-parity-20261128` | 496 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/cashfree-contract-fix-on-worker-route-chain-20261128` | 361 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/cashfree-sandbox-guard-current-worker-20261129-r1` | 229 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/cloudflare-api-health-endpoint-20261127` | 2 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/cloudflare-edge-health-route` | 2 | 11 | `7017a2a8e05f3e1eea9d2b910cceeff1cf89ebbd` | diverged; selective reconciliation |
| `codex/cloudflare-only-backend-migration-20261127` | 1 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/cloudflare-route-parity-data-inventory-20261127` | 125 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/core-ats-crm-on-worker-platform-20261127` | 210 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/data-migration-reconcile-current-worker-20261129-r1` | 254 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/data-portability-worker-import-export-20261128-r1` | 623 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` | 205 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/finance-registry-worker-read-api-20261127` | 331 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/fix-worker-route-parity-test-20261127` | 206 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/integrations-role-catalog-worker-20261128` | 614 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/interview-registry-ui-worker-pagination-20261128` | 280 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/node-ai-credit-reservations-current-worker-20261129-r1` | 226 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/open-api-webhooks-worker-foundation-20261128` | 610 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/partner-registry-worker-read-api-20261127` | 261 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/privacy-request-worker-api-20261128` | 499 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/public-api-webhooks-worker-20261128` | 499 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11` | 446 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/render-backup-local-source-completeness-20261127` | 257 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/render-backup-read-budget-and-scope-20261127` | 254 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/render-backup-source-attestation-20261127` | 253 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/render-tenant-binding-safe-check-20261127` | 211 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/submission-pipeline-registry-worker-read-20261128` | 407 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/submission-pipeline-ui-worker-pagination-20261128` | 419 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/tenant-scoped-worker-login-throttle` | 150 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/vendor-payout-worker-integration-20261127` | 293 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/verify-worker-session-response-identity` | 160 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/wire-ai-credit-reservation-worker-flow` | 229 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-ai-billing-native-integration-20261127` | 313 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-ai-billing-native-integration-20261127-r2` | 241 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-ai-billing-rpc-routes-20261127` | 291 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-ai-consent-grant-withdraw-20261128-r1` | 493 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-ai-credit-ledger-adjustment` | 117 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-ai-entitlements-consent-integration-20261127` | 286 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-ai-resume-text-extraction-20261128-r1` | 488 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-api-origin-hardening` | 2 | 14 | `0cd97f2836372dc1ab495c0718feb73c46d7b749` | diverged; selective reconciliation |
| `codex/worker-auth-session-routes` | 8 | 7 | `c0c2e4ff5eb0769bccf07afb0688b88a7efa70be` | diverged; selective reconciliation |
| `codex/worker-backup-ledger-integrity` | 116 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-backup-restore` | 109 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | 295 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-billing-lifecycle-integrated-20261128` | 413 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-billing-read-api` | 10 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-billing-route-registration-20261128-r1` | 356 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-concurrent-tenant-context-regression` | 144 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-cross-tenant-store-session-tests` | 118 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-cutover-integration-main-20261128-r11` | 229 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-data-migration-current-foundation-20261129-r1` | 271 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-document-api` | 7 | 4 | `c48b519249a2c467da38671e75799c68a61b5c56` | diverged; selective reconciliation |
| `codex/worker-gemini-model-discovery-20261128-r12` | 474 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-main-data-migration-integration-20261129-r1` | 213 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-main-data-migration-integration-20261129-r2` | 211 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-native-ai-gemini-reservations-20261127` | 261 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-native-fallback-guard-and-ai-route-registry-20261127` | 247 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-native-login` | 23 | 5 | `844b43e158036f92c7ba70dda871f8fa6e41b03e` | diverged; selective reconciliation |
| `codex/worker-no-fallback-rollback-contract` | 117 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-password-compatibility` | 2 | 6 | `9eec0319f74ac692be08160dc9e5e212ae7a3e40` | diverged; selective reconciliation |
| `codex/worker-platform-admin-readonly-readiness-20261127` | 201 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-preview-config-validation` | 138 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-preview-tenant-isolation-guard` | 117 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-private-document-storage` | 7 | 9 | `6213e82fe23ce3970be7962d68431e0f17903bd3` | diverged; selective reconciliation |
| `codex/worker-request-scoped-tenant-selector` | 141 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-route-config-fail-closed` | 127 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-route-method-fail-closed-20261128-r11` | 442 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-session-store` | 3 | 8 | `651b3edc45803db6bd2fff5a0c914da281cb518a` | diverged; selective reconciliation |
| `codex/worker-settings-api` | 3 | 1 | `dc1c55e057bad5e3959deab03a0c4fb7a8de751d` | diverged; selective reconciliation |
| `codex/worker-streaming-json-body-limits-20261128-r11` | 458 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | main ancestor |
| `codex/worker-supabase-tenant-store` | 3 | 10 | `da13155dd5d87ddb37da4762bd0fc71655c70c1d` | diverged; selective reconciliation |
| `codex/worker-team-read-routes` | 16 | 2 | `12140fa9835e581b6b1420c02e3e6257a7abf3e4` | diverged; selective reconciliation |
| `codex/worker-workspace-api` | 4 | 3 | `a417a537283ea4959e5bf259a9c57b60d063eabd` | diverged; selective reconciliation |

The 12 diverged branches require selective reconciliation; their merge-base SHA is recorded above. The other 63 have main as an ancestor, but this does not imply they are compatible with the current integration branch: many are stacked feature branches hundreds of commits ahead and overlap worker.js / routeConfig.js.

## Current integration decisions

### Selectively ported: PR #244 — Node Cashfree sandbox-only guard

- Source PR #244 was exactly based on Run-start PR #188 head fdae107c7072a922112b3ebf0209ddececc06c26, with 3 commits / 3 files.
- Ported only its two existing Node files and one new contract document into PR #188; PR #244 remains open, Draft and unmerged.
- Integration commits:
  - f4ac4b07eaa710887e862344dd1b68faa5fd18d0 — pin Node Cashfree gateway to explicit sandbox mode.
  - 063eafa59f24d1e4843250ddb709ec71cf906752 — add regression tests preventing production network calls.
  - c0442a1a984709d38cba868fb33af631b2a7fd84 — document the Node fallback contract.
- cashfreeConfig is disabled unless CASHFREE_ENV=sandbox and both client credentials exist; every request is pinned to https://sandbox.cashfree.com/pg; production credentials are not returned; webhook verification is disabled outside explicit sandbox mode.
- Verified that Node exposes checkoutMode but no other repository source consumes it.
- Exact source files from #244 were run with Node 22 node --test: **7/7 focused tests passed**. No Cashfree network call was made.
- Full repository tests/build/lint remain pending; no GitHub Actions run was triggered.

### Held: Data Migration and Public API stacks

- #240: 47 commits ahead / 2 behind current #188; merge base a1e963dfd2319c24259a57dbf0eee6f161cfb2de; 27 changed files. It changes worker.js and routeConfig.js, adds a Data Migration route family, SQL migrations, tests and UI. Not safe for wholesale merge.
- #243: 28 commits ahead / 3 behind current #188; merge base fdae107c7072a922112b3ebf0209ddececc06c26; 27 changed files. It also changes worker.js, routeConfig.js and Wrangler config. It remains a reconciliation candidate, not an accepted integration.
- #239 is 4 commits ahead / 0 behind its immediate #237 base; it is not based on #188. Its export-secret and duplicate-submission protections should be retained when the Data Migration stack is reconciled.
- #230 is 509 ahead / 226 behind current #188, with main as merge base and broad Node/Worker billing, AI, frontend and migration changes. Do not merge wholesale.
- #244 was the only child with a small, exact-base, independently reviewed patch suitable for selective port in this run.

## Source architecture and route parity

- Node source: server/index.js, blob 885d5dd34fe1cff049478f4972e070bdd52223ec.
- Worker source at Run 22: worker.js, blob 857c5e5c3fe88ce1a6be393e03905705e670ec7d.
- Canonical route registry: worker-api/routeConfig.js, blob 77114d5fef58288e01978d330fa2459cf8d5d680.
- Fallback path/normalizer: worker-api/legacyFallback.js, blob 494fbf9c9c0a6c989fae21fdbf9c560a419ae102.
- One Worker dispatcher, one canonical route registry, six existing native route families (health, auth/session, documents, workspace, team, settings), all default-off.
- Node parity inventory: 43 method/path combinations across 32 templates; 24 native registrations (55.8%); 19 gaps: Platform Admin 9, backup/restore 2, billing/Cashfree 6, AI 2.
- Data Migration and Public API are additive Worker-only families, not Node parity rows. They are not registered in current PR #188.
- Generic document CRUD remains blocked on atomic metadata+audit and staged private-file compensation/recovery.
- Method inventory: docs/cloudflare-api-method-parity-2026-11-29.md.

## Cloudflare live read-only snapshot

Account was explicitly verified as the RecruitOS Cloudflare account. No Recruzant environment was accessed.

### Production Worker recruitos

- Version 27, deployed 2026-11-25 08:04 UTC, last deployed from dashboard; ASSETS binding present.
- RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false: legacy fallback is permitted.
- Production bindings include ASSETS, Supabase URL/key, tenant ID, document encryption key, setup token and private-documents bucket. Secret values were not read.
- No RECRUITOS_WORKER_* native route flags are present.
- No RECRUITOS_ALLOWED_ORIGINS binding is present, so the native health route cannot be enabled safely.
- No explicit API-origin override/allowed-host binding is present; the Worker code's hard-coded default remains https://recruitos-api.onrender.com, protected by exact HTTPS hostname validation.
- Production was not modified or deployed in this run.

### Existing isolated PR #188 script recruitos-cutover-pr188-20261128-run11

- Fallback binding is true (disabled).
- It has synthetic SUPABASE_URL, SUPABASE_SECRET_KEY, RECRUITOS_TENANT_ID, RECRUITOS_DOCUMENT_ENCRYPTION_KEY and RECRUITOS_SETUP_TOKEN names instead of Preview-prefixed bindings.
- Supabase URL is .invalid; secrets list is empty; ASSETS binding is absent.
- Current PR #188 Preview collision guard intentionally rejects these production-named bindings before routing. This script is not a valid authenticated staging environment and cannot prove CRUD or frontend E2E.
- PR #244's Cloudflare build/deployment comment reports success at 2026-11-29 03:16 UTC, but the preview URL was inaccessible to the available HTTP client; no Worker invocation/authenticated E2E is claimed.

## Render standby read-only snapshot

Service recruitos-api (srv-dbuut5jl550s73bocf9g):

- Node web service, branch main, URL https://recruitos-api.onrender.com.
- One instance, free plan, unsuspended, maintenance disabled, auto-deploy off, health check /api/health.
- Latest 24-hour query (2026-11-28 03:34 UTC to 2026-11-29 03:34 UTC) returned no request, latency, CPU, memory or instance metric samples; application logs returned no rows. This does not prove zero upstream traffic.
- Render events since 2026-11-22 show branch change/deletion of production-readiness to main; no service mutation was made in this run.
- The hard-coded Render origin and one generic upstream fetch remain as the rollback path. No Render config/deployment was changed.

## Validation and cutover gate

- Focused Node Cashfree tests: **7/7 passed** against exact source fetched from #244.
- Full npm test, Vite build, oxlint, disposable PostgreSQL migration replay/rollback/concurrency, current-head Cloudflare edge smoke, authenticated two-tenant E2E, CRUD, billing, documents, imports/exports and frontend E2E: **pending**.
- Container GitHub DNS resolution failed, so a full checkout/dependency tree could not be obtained for local repository-wide runs.
- No GitHub Actions dispatch/retry/rerun was performed; no quota deliberately consumed.
- Do not disable fallback or change route flags until a valid isolated Preview with dedicated Preview Supabase credentials, tenant, encryption/signing/setup bindings and ASSETS proves all gates. Then verify rollback before controlled fallback disablement.
- No production DB writes/migrations, Preview-to-production data copies, Render mutations, source PR closures, force-pushes or unrelated product work occurred.
