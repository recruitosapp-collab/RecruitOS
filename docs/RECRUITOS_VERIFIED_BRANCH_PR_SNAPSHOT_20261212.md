# RecruitOS verified branch and PR snapshot — 2026-12-12 05:02 IST

Repository: `recruitosapp-collab/RecruitOS`
Inventory target: `codex/recruitos-clean-consolidation-20261129`
Source: GitHub REST branch listing (4 pages, per_page=100), paginated repository PR listing (limit=1000), GitHub compare API, combined commit status API.
This snapshot supersedes earlier name-only inventory notes. It is an exact point-in-time snapshot; branch refs can move later.

## Executive counts

- Branch refs: **330** (pages 100 + 100 + 100 + 30).
- Unique branch HEAD SHAs: **325**.
- Same-HEAD groups: **5** groups covering 10 refs.
- Pull requests returned: **313**.
- PR state: 281 open (279 draft, 2 ready); 20 merged; 12 closed without merge.
- Protected branch refs reported by GitHub: 0. Do not infer this means main/development are expendable; preserve them explicitly.
- No branch was deleted, no PR was merged/retargeted/closed, and no production/runtime/database/payment action was taken.

## Integration comparison

- Integration ref HEAD: `1eab610ff9d67870b7ef30dc2ca77fd260a7a831`.
- Against main: **diverged, 238 ahead / 1 behind**; main `c2c47cbd062e3427bb21c05bebce2554c35290d6`; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Against development: **diverged, 238 ahead / 48 behind**; development `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Combined status at integration HEAD: [].
- Both comparisons diverge. Preserve both histories; no automatic merge/reset/rebase decision is authorized.

## Confirmed same-HEAD branch groups

These refs currently point to the exact same commit SHA. This proves identical current tip, not necessarily that deletion is safe: open PRs, refs in workflow/deployment config, branch protection, ownership and unique historical commits still need review.

- SHA `0bf5fd032aee55a3eaf4040517f8115931f2a1ba`: `codex/admin-integrations-ui-20261128`, `codex/data-portability-worker-import-export-20261128-r1`; no PR head reference in the 313-record snapshot
- SHA `5c68e5d2648691f6b48a042a047e1d37b40bb943`: `codex/concurrent-tenant-store-session-isolation-v2`, `codex/verify-tenant-scope-on-store-responses`; no PR head reference in the 313-record snapshot
- SHA `0dfe41bc19922b1beee7690aa2c8a8cb2435b463`: `codex/partner-registry-worker-read-api-20261127`, `codex/placement-registry-read-api-20261127`; no PR head reference in the 313-record snapshot
- SHA `f8a771f856b2f704c37f9c22dd1aa183478b35e8`: `codex/privacy-request-worker-api-20261128`, `codex/public-api-webhooks-worker-20261128`; no PR head reference in the 313-record snapshot
- SHA `784510463a764c9a84f78470fc1a98acd82f9e53`: `codex/public-api-normalized-registry-reads-20261128`, `codex/webhook-egress-allowlist-20261128`; no PR head reference in the 313-record snapshot

## Pull request dependency / decision notes

- #313 is merged (merged_at `2026-12-11T11:20:35Z`); merge_commit_sha is null in the returned PR object. Its body records Phase 0 migration-source correction and successful exact-head CI for `495e415c7a3eb4f12170aaba825f65dd934ef799`; it explicitly says disposable PostgreSQL replay and release gates remain outstanding.
- #314 is closed without merge. It was a one-file main handoff sync, head `main`, and is not a merged integration change.
- The prior direct SHA chain recorded in handoff remains: #296 → #299 → #300 → #301 → #302 → #303 → #304 → #305 → #306; #307 is based on #305; #309 and #312 are based on #306. Refresh exact current metadata before any PR state change.
- #308 is a separate main-based disposable PostgreSQL verification PR; its test workflow must pass before considering merge.
- #282, #288, #285, #297, #298, #310 and #311 are open/draft in this snapshot. Do not infer merge readiness from `mergeable=true`; review exact diff, dependencies, current-head CI and base SHA.
- Duplicate PRs are not inferred from same branch-tip SHA alone.

## PR inventory — all 313 records returned

| PR | Title | State | Head ref | Head SHA | Base ref | Base SHA | Merge SHA |
|---:|---|---|---|---|---|---|---|
| #1 | Prepare RecruitOS production launch plan and CI | closed / merged |  |  |  |  |  |
| #4 | Fix RecruitOS Cloudflare API proxy and release checks | closed / merged |  |  |  |  |  |
| #6 | docs: reconcile RecruitOS launch status with live infrastructure | closed / merged |  |  |  |  |  |
| #7 | fix(worker): validate configured API origin | closed / merged |  |  |  |  |  |
| #8 | fix: reconcile stale memberships for empty workspaces | closed / merged |  |  |  |  |  |
| #9 | feat: add Cloudflare edge runtime health endpoint | closed / merged |  |  |  |  |  |
| #10 | feat: add Worker-native tenant-scoped Supabase store adapter | closed / merged |  |  |  |  |  |
| #11 | Add Cloudflare-compatible encrypted private document storage | closed / merged |  |  |  |  |  |
| #12 | Add tenant-scoped durable Worker sessions | closed / merged |  |  |  |  |  |
| #13 | Migrate auth session reads and logout to Cloudflare Worker | closed / merged |  |  |  |  |  |
| #14 | Add legacy-compatible Worker password authentication primitives | closed / merged |  |  |  |  |  |
| #15 | Migrate RecruitOS authentication and atomic owner setup to Cloudflare | closed / merged |  |  |  |  |  |
| #16 | Wire encrypted private document API into Cloudflare Worker | closed / merged |  |  |  |  |  |
| #17 | Add gated Worker-native workspace API | closed / merged |  |  |  |  |  |
| #18 | Add Worker team, role and audit APIs with atomic user updates | closed / merged |  |  |  |  |  |
| #19 | Add gated Worker-native agency settings API | closed / merged |  |  |  |  |  |
| #245 | Integrate Public API v1 and webhooks into canonical Worker | closed / merged / draft |  |  |  |  |  |
| #254 | Reject signed data archives across Preview and Production boundaries | closed / merged / draft |  |  |  |  |  |
| #275 | Reject invalid Public API list queries before tenant reads | closed / merged |  |  |  |  |  |
| #313 | Phase 0: RecruitOS baseline and phased development plan | closed / merged |  |  |  |  |  |
| #2 | Route RecruitOS API through Cloudflare Worker | closed |  |  |  |  |  |
| #35 | Require audited offer documents before placement joining | closed / draft |  |  |  |  |  |
| #60 | Disconnect Wrangler Preview from production Supabase | closed / draft |  |  |  |  |  |
| #63 | Fail closed when enabled Worker routes lack runtime configuration | closed / draft |  |  |  |  |  |
| #117 | Add durable, tenant-scoped AI credit reservations | closed / draft |  |  |  |  |  |
| #134 | Add Google Gemini provider to RecruitOS AI Assistant | closed / draft |  |  |  |  |  |
| #228 | Integrate tenant-scoped Data Migration into the main-based Worker | closed / draft |  |  |  |  |  |
| #246 | Combine tenant-scoped Data Migration with canonical Public API Worker routes | closed / draft |  |  |  |  |  |
| #258 | Add owner-only Admin API and Webhooks management UI | closed / draft |  |  |  |  |  |
| #261 | Port API & Webhooks Admin UI to latest canonical Worker branch | closed / draft |  |  |  |  |  |
| #283 | Billing Preview: show proposed plans while publication is pending | closed / draft |  |  |  |  |  |
| #314 | Sync latest main handoff into RecruitOS consolidation | closed |  |  |  |  |  |
| #3 | Tenant isolation foundation: async context and cloud store scoping | open / draft |  |  |  |  |  |
| #5 | Recover workspace startup from transient API rate limits | open / draft |  |  |  |  |  |
| #20 | Add gated Worker billing and subscription read APIs | open |  |  |  |  |  |
| #21 | Add gated Worker-native workspace backup and restore | open |  |  |  |  |  |
| #22 | Add Cloudflare-native agency onboarding and team invitations | open / draft |  |  |  |  |  |
| #23 | Validate Cloudflare Preview runtime configuration | open / draft |  |  |  |  |  |
| #24 | Validate recruiter incentive lifecycle and payment records | open / draft |  |  |  |  |  |
| #25 | Harden AI credits and workspace plan entitlement limits | open / draft |  |  |  |  |  |
| #26 | Add read-only tenant registry migration preflight | open / draft |  |  |  |  |  |
| #27 | Validate offer, placement and replacement guarantee lifecycle | open / draft |  |  |  |  |  |
| #28 | Fail closed when cloud persistence lacks tenant context | open / draft |  |  |  |  |  |
| #29 | Enforce candidate consent before recruitment submissions | open / draft |  |  |  |  |  |
| #30 | Validate interview scheduling, outcomes and consent lifecycle | open / draft |  |  |  |  |  |
| #31 | Add Worker-native owner AI credit ledger adjustments | open / draft |  |  |  |  |  |
| #32 | Add agreement-backed retained and staffing invoice workflows | open / draft |  |  |  |  |  |
| #33 | Add idempotent AI credit reservation and refund ledger helpers | open / draft |  |  |  |  |  |
| #34 | Require active tenant membership for durable session creation | open / draft |  |  |  |  |  |
| #36 | Fix CV assistant JSX blocking Cloudflare preview builds | open / draft |  |  |  |  |  |
| #37 | Harden collection receipts with audited void and reconciliation lifecycle | open / draft |  |  |  |  |  |
| #38 | Prevent partial or truncated Worker backup ledger transfers | open / draft |  |  |  |  |  |
| #39 | Support audited split payment allocations across invoices | open / draft |  |  |  |  |  |
| #40 | Harden local CV document extraction against unsafe DOCX archives | open / draft |  |  |  |  |  |
| #41 | Add concurrent cross-tenant storage and session isolation tests | open / draft |  |  |  |  |  |
| #42 | Add audited vendor payout GST/TDS and invoice reconciliation | open / draft |  |  |  |  |  |
| #43 | Wire local AI generation to durable credit reservations | open / draft |  |  |  |  |  |
| #44 | Test Worker platform-admin cross-tenant authorization boundaries | open / draft |  |  |  |  |  |
| #45 | Add audited partial vendor payout payment ledger | open / draft |  |  |  |  |  |
| #46 | Add tenant-atomic Supabase AI credit reservation RPCs | open / draft |  |  |  |  |  |
| #47 | Clarify Worker fail-closed routing and rollback contract | open / draft |  |  |  |  |  |
| #48 | Add audited invoice collection follow-up log and next-action queue | open / draft |  |  |  |  |  |
| #49 | Require valid, isolated Cloudflare Preview tenant configuration | open / draft |  |  |  |  |  |
| #50 | Add audited bank statement import and reconciliation review | open / draft |  |  |  |  |  |
| #51 | Wire Worker AI generation to atomic credit reservations | open / draft |  |  |  |  |  |
| #52 | Fix RecruitOS demo E2E workflow findings | open / draft |  |  |  |  |  |
| #53 | Enforce audited replacement guarantee case lifecycle | open / draft |  |  |  |  |  |
| #54 | Add owner-only AI credit stale-hold reconciliation | open / draft |  |  |  |  |  |
| #55 | Require ID-linked candidate CVs and audited retention reviews | open / draft |  |  |  |  |  |
| #56 | Add owner-approved AI credit refund lifecycle | open / draft |  |  |  |  |  |
| #57 | Gate AI credit Worker routes on verified reservation schema | open / draft |  |  |  |  |  |
| #58 | Enforce offer document completion across placement APIs | open / draft |  |  |  |  |  |
| #59 | Enforce audited interview scheduling and outcome lifecycle | open / draft |  |  |  |  |  |
| #61 | Require candidate consent and prevent interview double-booking | open / draft |  |  |  |  |  |
| #62 | Reject invalid candidate CV retention dates | open / draft |  |  |  |  |  |
| #64 | Persist CV retention reviews and audit events atomically | open / draft |  |  |  |  |  |
| #65 | Add audited candidate consent capture and withdrawal lifecycle | open / draft |  |  |  |  |  |
| #66 | Add review-first DPDP privacy request workflow foundation | open / draft |  |  |  |  |  |
| #67 | Persist candidate consent and audit events atomically | open / draft |  |  |  |  |  |
| #68 | Persist DPDP privacy requests with tenant-scoped atomic RPCs | open / draft |  |  |  |  |  |
| #69 | Fail closed on cross-tenant Supabase store responses | open / draft |  |  |  |  |  |
| #70 | Add transactional candidate submission and pipeline lifecycle | open / draft |  |  |  |  |  |
| #71 | Add authenticated DPDP privacy request API | open / draft |  |  |  |  |  |
| #72 | Resolve Worker tenant context per request | open / draft |  |  |  |  |  |
| #73 | Persist interview scheduling and outcomes atomically | open / draft |  |  |  |  |  |
| #74 | Add owner-only DPDP privacy request management UI | open / draft |  |  |  |  |  |
| #75 | Persist offer, placement and replacement guarantees atomically | open / draft |  |  |  |  |  |
| #76 | Fail closed on invalid plan entitlements and usage limits | open / draft |  |  |  |  |  |
| #77 | Persist recruiter incentives with audited approval and payment history | open / draft |  |  |  |  |  |
| #78 | Bind Worker backups to tenant and verify HMAC integrity | open / draft |  |  |  |  |  |
| #79 | Add audited vendor payout and partial-payment ledger | open / draft |  |  |  |  |  |
| #80 | Lock vendor invoice documents after payout linkage | open / draft |  |  |  |  |  |
| #81 | Make backup AI credit ledger import atomic and fail closed | open / draft |  |  |  |  |  |
| #82 | Persist bank statement reconciliation rows and events atomically | open / draft |  |  |  |  |  |
| #83 | Fail closed on truncated AI credit backup exports | open / draft |  |  |  |  |  |
| #84 | Make AI credit backup export transactionally snapshot-consistent | open / draft |  |  |  |  |  |
| #85 | Persist payment receipts and invoice allocations atomically | open / draft |  |  |  |  |  |
| #86 | Verify shared tenant lock contract for AI ledger snapshots | open / draft |  |  |  |  |  |
| #87 | Protect issued invoice facts and audit adjustment lifecycle | open / draft |  |  |  |  |  |
| #88 | Reconcile credit-note gross value and net receivable after TDS | open / draft |  |  |  |  |  |
| #89 | Test concurrent Worker tenant-context isolation | open / draft |  |  |  |  |  |
| #90 | Enforce finance approval permissions for invoices and adjustment notes | open / draft |  |  |  |  |  |
| #91 | Add a safe invoice registry normalization preflight | open / draft |  |  |  |  |  |
| #92 | Add tenant-scoped relational Client CRM persistence | open / draft |  |  |  |  |  |
| #93 | Add review-first PDF and DOCX resume text extraction | open / draft |  |  |  |  |  |
| #94 | Scope Worker login throttling to the resolved tenant | open / draft |  |  |  |  |  |
| #95 | Validate structured resume drafts against source evidence | open / draft |  |  |  |  |  |
| #96 | Add relational agreement registry and versioned requirement/invoice links | open / draft |  |  |  |  |  |
| #97 | Verify tenant identity across Worker sessions, stores and AI ledger | open / draft |  |  |  |  |  |
| #98 | Add tenant-scoped relational requirement registry and event ledger | open / draft |  |  |  |  |  |
| #99 | Prepare review-first resume candidate import plans | open / draft |  |  |  |  |  |
| #100 | Add relational candidate profile registry and atomic ATS profile writes | open / draft |  |  |  |  |  |
| #101 | Add evidence-linked AI interview feedback summaries | open / draft |  |  |  |  |  |
| #102 | Add read-only postflight for live tenant RLS and grants | open / draft |  |  |  |  |  |
| #103 | Restrict candidate retention-date changes to workspace owners | open / draft |  |  |  |  |  |
| #104 | Fail closed on incomplete Cashfree payment verification | open / draft |  |  |  |  |  |
| #105 | Guard durable session creation with active tenant membership | open / draft |  |  |  |  |  |
| #106 | Add tenant-scoped paginated candidate registry reads | open / draft |  |  |  |  |  |
| #107 | Add provider-independent billing refund reconciliation ledger | open / draft |  |  |  |  |  |
| #108 | Harden tenant membership sync SECURITY DEFINER search path | open / draft |  |  |  |  |  |
| #109 | Pin requirement registry SECURITY DEFINER search paths | open / draft |  |  |  |  |  |
| #110 | Persist SaaS refunds with tenant-scoped atomic ledger RPCs | open / draft |  |  |  |  |  |
| #111 | Revoke tenant sessions atomically when membership is disabled | open / draft |  |  |  |  |  |
| #112 | Fix placement/incentive migration quoting and harden RPC search paths | open / draft |  |  |  |  |  |
| #113 | Add normalized SaaS invoice and verified payment source registry | open / draft |  |  |  |  |  |
| #114 | Synchronize vendor suspension and durable sessions atomically | open / draft |  |  |  |  |  |
| #115 | Establish RecruitOS consolidation inventory and release gates | open / draft |  |  |  |  |  |
| #116 | Fix malformed requirement registry migration dollar quoting | open / draft |  |  |  |  |  |
| #118 | Add durable, tenant-scoped AI credit reservations | open / draft |  |  |  |  |  |
| #119 | Fail closed on Worker backup auth-store fallback | open / draft |  |  |  |  |  |
| #120 | Harden AI credit reservation backup and restore boundaries | open / draft |  |  |  |  |  |
| #121 | Make Worker backup restore compensation outcomes explicit | open / draft |  |  |  |  |  |
| #122 | Harden full Core CRM/Requirements migration dependency chain | open / draft |  |  |  |  |  |
| #123 | Harden AI credit settlement immutable metadata invariants | open / draft |  |  |  |  |  |
| #124 | Fix UUID validation for staged backup restore files | open / draft |  |  |  |  |  |
| #125 | Reconcile core ATS/CRM migrations onto PR #115 consolidation | open / draft |  |  |  |  |  |
| #126 | Refresh durable AI credit reservation safety on current consolidation base | open / draft |  |  |  |  |  |
| #127 | Test mixed private-file restore staging compensation | open / draft |  |  |  |  |  |
| #128 | Add tenant-scoped Requirements Registry search and pagination | open / draft |  |  |  |  |  |
| #129 | Harden AI credit ledger event semantics and restore preflight | open / draft |  |  |  |  |  |
| #130 | Preserve staged private files when document rollback fails | open / draft |  |  |  |  |  |
| #131 | Add relational Candidate Registry and pipeline-safe tenant reads | open / draft |  |  |  |  |  |
| #132 | Fail closed on corrupt AI credit ledger accounting | open / draft |  |  |  |  |  |
| #133 | Verify tenant-scoped private storage and session RLS inventory | open / draft |  |  |  |  |  |
| #135 | Define Cloudflare-only backend migration for RecruitOS | open / draft |  |  |  |  |  |
| #136 | Add Worker-native Gemini AI generation with durable credit reservations | open / draft |  |  |  |  |  |
| #137 | Route /api/health to Cloudflare Worker | open / draft |  |  |  |  |  |
| #138 | Reconcile Candidate Registry and Submission/Pipeline on Core ATS chain | open / draft |  |  |  |  |  |
| #139 | Add fail-closed Worker platform admin and Supabase readiness | open / draft |  |  |  |  |  |
| #140 | Inventory production data source and Cloudflare route parity | open / draft |  |  |  |  |  |
| #141 | Audit all Node API routes and reconcile production tenant evidence | open / draft |  |  |  |  |  |
| #142 | Fix malformed Worker route parity regression test | open / draft |  |  |  |  |  |
| #143 | Integrate Core ATS/CRM registries into the Worker platform chain | open / draft |  |  |  |  |  |
| #144 | Add safe Render tenant-binding verification and redact agency identifiers | open / draft |  |  |  |  |  |
| #145 | Add tenant-scoped Interview Registry read API | open / draft |  |  |  |  |  |
| #146 | Add encrypted tenant-scoped Render data export and binding checks | open / draft |  |  |  |  |  |
| #147 | Require source quiescence and tenant-scoped backup verification | open / draft |  |  |  |  |  |
| #148 | Bound Render backup reads and verify tenant export schema scope | open / draft |  |  |  |  |  |
| #149 | Require quiescent, size-bounded production tenant backups | open / draft |  |  |  |  |  |
| #150 | Fail closed on missing local backup data and verify private references | open / draft |  |  |  |  |  |
| #151 | Add tenant-scoped Placement Registry read API to Worker | open / draft |  |  |  |  |  |
| #152 | Register Worker-native AI generation and durable billing lifecycle | open / draft |  |  |  |  |  |
| #153 | Guard legacy API fallback and reserve AI generation route on Worker | open / draft |  |  |  |  |  |
| #154 | Port Gemini generation and durable AI billing to Cloudflare Worker routes | open / draft |  |  |  |  |  |
| #155 | Add Worker-native vendor payout and commission ledger | open / draft |  |  |  |  |  |
| #156 | Guard AI Worker chain from legacy API fallback | open / draft |  |  |  |  |  |
| #157 | Register Worker-native Gemini generation with durable plan-versioned AI credits | open / draft |  |  |  |  |  |
| #158 | Add Worker-native paginated invoice and collections reads | open / draft |  |  |  |  |  |
| #159 | Authorize Platform Admin cross-tenant reads and add read-only workspace details | open / draft |  |  |  |  |  |
| #160 | Add Worker-native subscription lifecycle and Cashfree sandbox billing routes | open / draft |  |  |  |  |  |
| #161 | Add atomic idempotent Worker platform workspace controls | open / draft |  |  |  |  |  |
| #162 | Wire invoice and collections UI to gated Worker pagination | open / draft |  |  |  |  |  |
| #163 | Fix malformed duplicated Platform Admin controls migration SQL | open / draft |  |  |  |  |  |
| #164 | Register Worker-native subscription, Cashfree and AI refund routes | open / draft |  |  |  |  |  |
| #165 | Add tenant-scoped Agreement Registry read API to Worker | open / draft |  |  |  |  |  |
| #166 | Fix Cashfree webhook event names and checkout return URL contract | open / draft |  |  |  |  |  |
| #167 | Apply Cashfree webhook and return URL contract fixes to registered Worker routes | open / draft |  |  |  |  |  |
| #168 | Wire Agreements register to Worker pagination and audited CSV export | open / draft |  |  |  |  |  |
| #169 | Add Worker-native FIFO purchased/admin AI credit allocation and adjustments | open / draft |  |  |  |  |  |
| #170 | Prevent unsupported methods from falling through enabled Worker routes | open / draft |  |  |  |  |  |
| #171 | Add tenant-scoped Submission and Pipeline Registry read API | open / draft |  |  |  |  |  |
| #172 | Add Cashfree AI credit top-up orders and purchased-credit grants | open / draft |  |  |  |  |  |
| #173 | Register Worker-native owner AI credit adjustment routes | open / draft |  |  |  |  |  |
| #174 | Wire Candidates module to gated Worker Submission Pipeline pagination | open / draft |  |  |  |  |  |
| #175 | Enforce streamed JSON body limits across Worker platform routes | open / draft |  |  |  |  |  |
| #176 | Harden Worker billing bodies, CSRF and Cashfree webhook signatures | open / draft |  |  |  |  |  |
| #177 | Make Worker user, role and audit mutations atomic | open / draft |  |  |  |  |  |
| #178 | Flag shared candidate phone numbers for duplicate review | open / draft |  |  |  |  |  |
| #179 | Reject coerced booleans in Worker team mutations | open / draft |  |  |  |  |  |
| #180 | Migrate owner AI credit adjustments to Worker FIFO grant/revoke UI | open / draft |  |  |  |  |  |
| #181 | Add Worker-native DPDP privacy request ledger and guarded API | open / draft |  |  |  |  |  |
| #182 | Register authenticated Worker Gemini model discovery and align AI provider UI | open / draft |  |  |  |  |  |
| #183 | Make Worker agency settings and audit persistence atomic | open / draft |  |  |  |  |  |
| #184 | Wire Interviews UI to tenant Worker registry pagination | open / draft |  |  |  |  |  |
| #185 | Add separately gated Worker-native UTF-8 TXT resume extraction | open / draft |  |  |  |  |  |
| #186 | Make generic Worker workspace and audit persistence atomic | open / draft |  |  |  |  |  |
| #187 | Add Worker-native public API v1 and webhook delivery foundation | open / draft |  |  |  |  |  |
| #188 | RecruitOS: consolidate Cloudflare Worker routes and Preview tenant isolation | open / draft |  |  |  |  |  |
| #189 | Add owner-only Admin Integrations management UI | open / draft |  |  |  |  |  |
| #190 | Add tenant-scoped import/export jobs and Admin data migration UI | open / draft |  |  |  |  |  |
| #191 | Reserve Public API routes from legacy proxy | open / draft |  |  |  |  |  |
| #192 | Add Worker-native owner role catalog for integrations UI | open / draft |  |  |  |  |  |
| #193 | Harden public API query and webhook contract validation | open / draft |  |  |  |  |  |
| #194 | Add tenant-scoped data migration jobs to Admin Integrations | open / draft |  |  |  |  |  |
| #195 | Require platform exact-host allowlist for webhook egress | open / draft |  |  |  |  |  |
| #196 | Bound XLSX decompression and worksheet dimensions | open / draft |  |  |  |  |  |
| #197 | Add owner-managed tenant and candidate AI consent lifecycle | open / draft |  |  |  |  |  |
| #198 | Bind data-migration chunk ciphertext to tenant and job context | open / draft |  |  |  |  |  |
| #199 | Harden data migration attachments, duplicates and preview integrity | open / draft |  |  |  |  |  |
| #200 | Add tested Node.js receiver reference for RecruitOS webhooks | open / draft |  |  |  |  |  |
| #201 | Add transactional PostgreSQL inbox for webhook receivers | open / draft |  |  |  |  |  |
| #202 | Route Public API v1 ATS reads through normalized tenant registries | open / draft |  |  |  |  |  |
| #203 | Route Public API v1 placements, agreements and finance through tenant registries | open / draft |  |  |  |  |  |
| #204 | Retain staged document files after ambiguous import commit reads | open / draft |  |  |  |  |  |
| #205 | Route Public API v1 clients through the normalized CRM registry | open / draft |  |  |  |  |  |
| #206 | Serialize data migration import commit reconciliation | open / draft |  |  |  |  |  |
| #207 | Route Public API v1 submissions through the normalized pipeline registry | open / draft |  |  |  |  |  |
| #208 | Bind resumable data migration imports to immutable source manifests | open / draft |  |  |  |  |  |
| #209 | Reuse AI consent idempotency keys after ambiguous UI responses | open / draft |  |  |  |  |  |
| #210 | Route Public API v1 Recruiters and Vendors through bounded tenant reads | open / draft |  |  |  |  |  |
| #211 | Enforce immutable import source manifests and per-chunk digests in PostgreSQL | open / draft |  |  |  |  |  |
| #212 | Route recruiter/vendor detail GET through bounded tenant RPC | open / draft |  |  |  |  |  |
| #213 | Route client detail GET through bounded tenant registry RPC | open / draft |  |  |  |  |  |
| #214 | Reject malformed and lossy CSV data migration rows | open / draft |  |  |  |  |  |
| #215 | Route Public API v1 requirement detail through the bounded tenant registry RPC | open / draft |  |  |  |  |  |
| #216 | Enforce CSV and XLSX tabular bounds symmetrically | open / draft |  |  |  |  |  |
| #217 | Route Public API v1 candidate detail through the bounded tenant registry RPC | open / draft |  |  |  |  |  |
| #218 | Reject malformed XLSX row and cell references | open / draft |  |  |  |  |  |
| #219 | Add normalized Public API interview detail and transactional webhook events | open / draft |  |  |  |  |  |
| #220 | Reject ambiguous XML markup in XLSX data migration imports | open / draft |  |  |  |  |  |
| #221 | Make candidate submissions a first-class portable data entity | open / draft |  |  |  |  |  |
| #222 | Add normalized Submission detail and transactional pipeline webhooks | open / draft |  |  |  |  |  |
| #223 | Preserve original CSV and XLSX source rows in migration errors | open / draft |  |  |  |  |  |
| #224 | Add normalized placement detail API and transactional lifecycle webhooks | open / draft |  |  |  |  |  |
| #225 | Preserve recruiter ownership relationships in portable data migration | open / draft |  |  |  |  |  |
| #226 | Validate AI credit ledger calendar months and safe limits | open / draft |  |  |  |  |  |
| #227 | Add normalized agreement detail and transactional lifecycle webhooks | open / draft |  |  |  |  |  |
| #229 | Integrate tenant-scoped Data Migration into the main-based Worker | open / draft |  |  |  |  |  |
| #230 | Make Node AI credit reservations durable and Cashfree sandbox-only | open / draft |  |  |  |  |  |
| #231 | Block production Cashfree access from the Node API fallback | open / draft |  |  |  |  |  |
| #232 | Add bounded Public API invoice and collection detail reads | open / draft |  |  |  |  |  |
| #233 | Allow custom field mapping for client recruiter ownership | open / draft |  |  |  |  |  |
| #234 | Add transactional payment receipt and void webhooks | open / draft |  |  |  |  |  |
| #235 | Restrict private attachment payloads to the root document field | open / draft |  |  |  |  |  |
| #236 | Normalize invoice, adjustment, and collection follow-up persistence | open / draft |  |  |  |  |  |
| #237 | Verify isolated Preview tenant routing for Data Migration | open / draft |  |  |  |  |  |
| #238 | Add transactional invoice and adjustment webhooks | open / draft |  |  |  |  |  |
| #239 | Reject service keys and conflicting submission IDs in data exports | open / draft |  |  |  |  |  |
| #240 | Integrate tenant-scoped Data Migration into current Cloudflare Worker foundation | open / draft |  |  |  |  |  |
| #241 | Add precise recruiter and vendor lifecycle webhooks | open / draft |  |  |  |  |  |
| #242 | Normalize recruiter/vendor ownership and tenant assignments | open / draft |  |  |  |  |  |
| #243 | Reconcile Data Migration Worker integration with current Platform Foundation | open / draft |  |  |  |  |  |
| #244 | Require explicit Cashfree sandbox mode on the current Worker foundation | open / draft |  |  |  |  |  |
| #247 | Reject conflicting duplicate Candidate Submission imports | open / draft |  |  |  |  |  |
| #248 | Use durable tenant-scoped reservations for Node AI generation | open / draft |  |  |  |  |  |
| #249 | Recheck active owner membership on Public API integration reads | open / draft |  |  |  |  |  |
| #250 | Add tenant-scoped AI entitlements, subscriptions and FIFO billing RPCs | open / draft |  |  |  |  |  |
| #251 | Require active workspace owner membership for Data Migration jobs | open / draft |  |  |  |  |  |
| #252 | Require active owner role for subscription, billing and AI consent mutations | open / draft |  |  |  |  |  |
| #253 | Add executable webhook receiver HMAC and replay-protection tests | open / draft |  |  |  |  |  |
| #255 | Fix webhook 204 success response test fixture | open / draft |  |  |  |  |  |
| #256 | Make Data Migration owner authorization atomic with every RPC | open / draft |  |  |  |  |  |
| #257 | Port durable tenant-scoped AI credit reservations to current foundation | open / draft |  |  |  |  |  |
| #259 | Make private attachment imports crash-resumable and idempotent | open / draft |  |  |  |  |  |
| #260 | Port tenant-scoped Gemini generation and durable AI credits to current Worker | open / draft |  |  |  |  |  |
| #262 | Integrate atomic Data Migration authorization and resumable attachments on current API Worker | open / draft |  |  |  |  |  |
| #263 | Port atomic Data Migration authorization and resumable attachments onto current Worker foundation | open / draft |  |  |  |  |  |
| #264 | Port owner-only API & Webhooks UI onto current Platform Foundation | open / draft |  |  |  |  |  |
| #265 | Port Worker-native Gemini generation and durable AI credits onto current platform | open / draft |  |  |  |  |  |
| #266 | Add tenant-scoped subscription, FIFO credits and Cashfree lifecycle persistence | open / draft |  |  |  |  |  |
| #267 | Add tenant-scoped Cashfree sandbox checkout and webhook Worker routes | open / draft |  |  |  |  |  |
| #268 | Reject duplicate Public API v1 list query parameters | open / draft |  |  |  |  |  |
| #269 | Port atomic owner authorization and resumable attachment recovery onto current Data Migration Worker | open / draft |  |  |  |  |  |
| #270 | Port Gemini, AI credits, subscriptions and Cashfree sandbox routes onto current Data Migration foundation | open / draft |  |  |  |  |  |
| #271 | Reject unsupported query parameters on Public API detail routes | open / draft |  |  |  |  |  |
| #272 | Fail closed on contradictory Cashfree webhook events and bound request reads | open / draft |  |  |  |  |  |
| #273 | Reject data migration exports assembled from changing tenant snapshots | open / draft |  |  |  |  |  |
| #274 | Harden Data Migration CSV exports against spreadsheet formula injection | open / draft |  |  |  |  |  |
| #276 | Integrate atomic owner authorization and resumable attachment recovery into current Worker release branch | open / draft |  |  |  |  |  |
| #277 | Reject Data Migration exports assembled from changing tenant snapshots | open / draft |  |  |  |  |  |
| #278 | Integrate Gemini, AI credits, subscriptions and Cashfree sandbox on current Data Migration base | open / draft |  |  |  |  |  |
| #279 | Harden Cashfree webhook event validation and bounded request reads on current AI/Billing branch | open / draft |  |  |  |  |  |
| #280 | Fail closed on malformed webhook delivery claims | open / draft |  |  |  |  |  |
| #282 | Candidates: CV-assisted intake and CSV bulk import | open / draft |  |  |  |  |  |
| #284 | Billing Preview: show proposed plans while publication is pending | open / draft |  |  |  |  |  |
| #285 | Add reporting and dashboard activity regression coverage | open / draft |  |  |  |  |  |
| #286 | Require current owner membership for billing and keep draft plans non-purchasable | open / draft |  |  |  |  |  |
| #287 | Wire tenant-locked billing reads and published plan catalogue | open / draft |  |  |  |  |  |
| #288 | Harden document storage readiness and ambiguous write verification | open / draft |  |  |  |  |  |
| #289 | feat: add gated Platform Admin global plan catalogue workflow | open / draft |  |  |  |  |  |
| #290 | Add tenant-scoped billing invoice/refund registry and Cashfree order status | open / draft |  |  |  |  |  |
| #291 | Port invoice/refund registry and Cashfree order status onto Data Migration release chain | open / draft |  |  |  |  |  |
| #292 | Port durable billing reads and published plan catalogue onto canonical billing chain | open / draft |  |  |  |  |  |
| #293 | Port Platform Admin plan catalogue workflow onto canonical billing chain | open / draft |  |  |  |  |  |
| #294 | Add tenant-scoped invoice, payment and refund history to Billing | open / draft |  |  |  |  |  |
| #295 | Port durable Node/Ollama AI credit reservations to current billing chain | open / draft |  |  |  |  |  |
| #296 | Gate local candidate CV analysis and matching on explicit AI consent | open / draft |  |  |  |  |  |
| #297 | Enforce issued-invoice eligibility for Collections receipts | open / draft |  |  |  |  |  |
| #298 | Show all non-terminal requirements in interview linking | open / draft |  |  |  |  |  |
| #299 | Add Cashfree refund webhook reconciliation (sandbox-only, default-off) | open / draft |  |  |  |  |  |
| #300 | Expose Owner-only Cashfree refund reconciliation evidence in Billing | open / draft |  |  |  |  |  |
| #301 | Fix Cashfree subscription GST snapshot and billing release regressions | open / draft |  |  |  |  |  |
| #302 | Add Owner-only Cashfree payment reconciliation evidence read | open / draft |  |  |  |  |  |
| #303 | Enforce two-Owner control for billing refunds | open / draft |  |  |  |  |  |
| #304 | Add default-off Cashfree refund initiation with dual-owner control | open / draft |  |  |  |  |  |
| #305 | Add Owner Billing refund request, approval and sandbox submission UI | open / draft |  |  |  |  |  |
| #306 | Enforce webhook-only terminal refund outcomes | open / draft |  |  |  |  |  |
| #307 | Fix Billing refund detail and tax-review projections | open / draft |  |  |  |  |  |
| #308 | Make disposable billing PostgreSQL verification manually dispatchable | open / draft |  |  |  |  |  |
| #309 | Fail closed Preview database writes until isolation is verified | open / draft |  |  |  |  |  |
| #310 | Preserve Inactive status when editing CRM clients | open / draft |  |  |  |  |  |
| #311 | Make requirement TAT deadlines safe for malformed dates | open / draft |  |  |  |  |  |
| #312 | Fail closed on Cashfree webhook verification and digest errors | open / draft |  |  |  |  |  |

## Complete branch ref inventory — 330 refs

| Branch | HEAD SHA | Protected |
|---|---|---|
| `codex/admin-integrations-ui-20261128` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | false |
| `codex/agency-onboarding-invitations` | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` | false |
| `codex/agreement-registry-worker-read-api-20261128` | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` | false |
| `codex/agreement-ui-export-worker-20261128` | `305bcf1b879ec9119c9bd766458d62f6afcdc718` | false |
| `codex/ai-billing-current-worker-integration-20261129-r1` | `3362f3519ca22391e8756e45183de40f0e8210f8` | false |
| `codex/ai-billing-owner-role-lock-20261129-r1` | `3d9adf876a0e938cb9caf6564570cf7d5b3e958d` | false |
| `codex/ai-consent-ui-idempotency-20261128-r1` | `e48a342ccee5c31dfabe1921f93a0799569ae955` | false |
| `codex/ai-credit-adjustment-ui-contract-20261128-r1` | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` | false |
| `codex/ai-credit-backup-export-completeness` | `66fcdfaddb07e4e03b657e6ea54ca29ebd90d225` | false |
| `codex/ai-credit-backup-payload-preflight-20261127` | `3c6de1a4637c688ff3c07190fd377469ead20ef7` | false |
| `codex/ai-credit-backup-snapshot-export` | `bd8636fabda7d9ff434cd9bc36870f459f06f9a4` | false |
| `codex/ai-credit-db-reservations-2026-11-27-v2` | `287aa11a8a2cad4ddec42b28227002960f1b739c` | false |
| `codex/ai-credit-db-reservations-2026-11-27-v3` | `68497f9aad815041cec7ee3058a88313380be78d` | false |
| `codex/ai-credit-db-reservations-2026-11-27` | `c814b0c6673f9ece21f877904a0b2195f27ec58a` | false |
| `codex/ai-credit-fifo-admin-adjustments-20261128-r1` | `67b7cd137a21cc68c8887a5def9cf3a862c89392` | false |
| `codex/ai-credit-ledger-fail-closed-20261127` | `4dab20f1e48ce8e783a76246e1bb6eae2e7665f3` | false |
| `codex/ai-credit-ledger-month-validation-20261129-r1` | `c31d748308f5a1089f24766510af8ad65eb2881a` | false |
| `codex/ai-credit-owner-approved-refunds` | `f0bd8750e231c99d4f4e28ca1c1214d056af5c1e` | false |
| `codex/ai-credit-purchased-admin-spend-order` | `d0035d98b7a3950f4dd4c35c9c73f7699e847932` | false |
| `codex/ai-credit-reservation-backup-quiescence` | `593f28929037d7413292304a59adb46a49379031` | false |
| `codex/ai-credit-reservation-lifecycle` | `d5fa8b1e2b63277374d4f3814a2b2dfb8dbd37b7` | false |
| `codex/ai-credit-reservation-refresh-20261127` | `e04498a8ded6d5f06e7b89630ba50ac4b6bf43ca` | false |
| `codex/ai-credit-schema-readiness-gate` | `f51304c4814b9dec98795bb79ffd28e301e7a65e` | false |
| `codex/ai-credit-settlement-invariants-20261127` | `6a7c1c32b82ca6b88ae983830857f675665f96a9` | false |
| `codex/ai-credit-snapshot-lock-contract-postflight` | `3cd2b8c9f8b8995519559faeb6c361ec9be3232f` | false |
| `codex/ai-credit-stale-hold-reconciliation` | `6205e99758883e2685dae9cbc16ae2d2ac2ac579` | false |
| `codex/ai-entitlements-and-fifo-credit-migrations-20261129-r1` | `25725d1761ca10d49880e2785ebd85dd5a7cd933` | false |
| `codex/ai-interview-evidence-summaries` | `8be45dc9cadcb9b9cb24f95455e6afb8467b6a9f` | false |
| `codex/ai-resume-candidate-import-review` | `052ba74ec622eeb227ff331584c656e72f18c1d3` | false |
| `codex/ai-resume-pdf-docx-extraction` | `d6de7c427c2b42693539fcd6b8499c70178265d1` | false |
| `codex/ai-resume-profile-evidence-validation` | `6b3bb1cf3035ced5d4e0b3c6e9f8f3607d8d3974` | false |
| `codex/ai-worker-legacy-fallback-guard-20261127` | `faf2a7e8b6561f1670e06f6fed46ec9b7984b55b` | false |
| `codex/api-rate-limit-recovery` | `7259de3ecf9a1313948c981f7fc09dba52f88be3` | false |
| `codex/atomic-backup-ai-ledger-import` | `ecb4fc65fbc85d13cf2fdd72f94329b0dfbebad0` | false |
| `codex/atomic-cv-retention-audit` | `aa786fbf0d64a11d3292332f5766f97a976deaaf` | false |
| `codex/atomic-settings-store-audit-20261128-r11` | `73fe1351c1369ed3dae72b974d8ceb4770aea44c` | false |
| `codex/atomic-team-store-audit-20261128-r11` | `7550840e8a92f98f7a11ebe04e92ccbf2ad5e730` | false |
| `codex/atomic-vendor-partner-session-revocation-20261127` | `70078f63de95578befe9d75fa7e154d094ee4b14` | false |
| `codex/atomic-workspace-store-audit-20261128-r11` | `53a9bc5c9159a2d2aad3dabd5bba932be384d77f` | false |
| `codex/backup-export-quiescence-budget-20261127` | `d8c346a355b05d973fae812e50d3456a72837292` | false |
| `codex/backup-restore-compensation-completeness-20261127` | `79816b1abd22c82d76a72354b524860cade9c7ad` | false |
| `codex/backup-route-fail-closed-no-legacy-fallback-20261127` | `4bc07569beb61ffac8ae2c5d8fa461dcab75243c` | false |
| `codex/billing-durable-read-plan-catalogue-current-data-migration-20261201-r1` | `428c88b400226259b1410441e3fd55788a85eb18` | false |
| `codex/billing-durable-read-projection-20261130-r1` | `554556629f55b4f55adecafa54292c131767a6c0` | false |
| `codex/billing-entitlement-fail-closed-guards` | `83a3b33bbcf5d9951e31ad542a194b6a85378a65` | false |
| `codex/billing-invoice-payment-source-registry` | `8f1bb911b5576203105a720469352e608c477ce0` | false |
| `codex/billing-invoice-refund-registry-current-data-migration-20261201-r1` | `b37bdc01140b44876ad6fb7f690e7ad535f2d995` | false |
| `codex/billing-invoice-refund-registry-worker-20261201-r1` | `57b9f207644bc253b61f8476c425f3b309a53402` | false |
| `codex/billing-invoice-registry-read-ui-current-data-migration-20261201-r1` | `6ec1a1e69db53757f7242618708b67b0683ad213` | false |
| `codex/billing-owner-read-draft-catalogue-guard-20261130` | `6501d7006e942b753e978912dbb8a17d08dab5eb` | false |
| `codex/billing-postgres-verification-bootstrap-20261202-r1` | `c18cbf3e16a6cc2264f60f89c87aeb458ead3b5d` | false |
| `codex/billing-preview-draft-catalogue-20261130` | `ff668207f2b3f1bc2f2bc13b84136f36c3a02603` | false |
| `codex/billing-preview-draft-catalogue-clean-20261130` | `b5c3b05480b4a59d97b95ea6f80fad86530f4557` | false |
| `codex/billing-refund-postgres-ledger` | `32d1386e2c2151c2febed75108df875d682e8ebf` | false |
| `codex/billing-refund-tax-review-ui-20261201-r1` | `75147116fc09666816ea5d93f2081bce2a5488ff` | false |
| `codex/candidate-consent-ledger-worker-parity-20261128` | `32f6780e167ee386847d51d5690650892241bf77` | false |
| `codex/candidate-consent-relational-ledger-20261128` | `3f5a3028c07664dd2d71596b00f1c2b5f81a4c8c` | false |
| `codex/candidate-duplicate-phone-review-20261128` | `149b6a8f3da2642a5df5cfda58a03fabb9b6a210` | false |
| `codex/candidate-intake-cv-bulk-281` | `92e718340e5b4075ac7ce3d55d554f689cd0189c` | false |
| `codex/candidate-registry-ats-reconciliation-20261127` | `16c69e8c676b9e328c776aa005f489b1272d97c4` | false |
| `codex/candidate-registry-integration-20261127` | `06dc8f7271bda4058c6ca835664d87ad27bee763` | false |
| `codex/candidate-registry-pipeline-integration-20261127` | `9b3f1bab40f49aad3b8e604f5f44f0a6c8a0b899` | false |
| `codex/candidate-registry-pipeline-reconciliation-20261127` | `5dab7f4edfc8ab76df3a2ab700d57aa4e854673c` | false |
| `codex/cashfree-ai-credit-topups-20261128-r1` | `071df2982f3b40f46e9f274050fc9e8ff7a38ad5` | false |
| `codex/cashfree-contract-fix-on-worker-route-chain-20261128` | `a32d3836b08bbe576f63ed01304f33ed7e85799c` | false |
| `codex/cashfree-node-sandbox-only-20261129-r1` | `86ffe6d843a3d0bc2727bdb38e0ef5bc72dc1e5c` | false |
| `codex/cashfree-payment-evidence-read-20261201-r1` | `213ef50a501b296c0d5862cfa64f4d71e3047491` | false |
| `codex/cashfree-payment-verification-fail-closed` | `50ba8cbe80e245af53872e1cc303a62959d08c86` | false |
| `codex/cashfree-refund-billing-ui-20261201-r1` | `9568ec6fe90c2487f48415f901c6009f7d85a81f` | false |
| `codex/cashfree-refund-dual-control-20261201-r1` | `739577a4f62441b26a4b53a86f0efc85770f85c1` | false |
| `codex/cashfree-refund-evidence-read-20261201-r1` | `e26f497050a015421253caf7fe148d9a66b2b738` | false |
| `codex/cashfree-refund-evidence-read-projection-20261201-r1` | `39f4208257e9bcc034f91fc8c2dabbd4bb4e9463` | false |
| `codex/cashfree-refund-initiation-20261201-r1` | `674df50a92e6a34de60c21955b77fdeda0f20cd7` | false |
| `codex/cashfree-refund-raw-body-signature-tests-20261202-r1` | `2dc0cdfad2740321e60e5c30e3bfa94c288ec945` | false |
| `codex/cashfree-refund-reconciliation-ledger` | `9034e352dfdec65505d6edc34c52c4103181d233` | false |
| `codex/cashfree-refund-terminal-source-guard-20261201-r1` | `b9bbe0d5aca93e196c193b6b35823f09a056fa2c` | false |
| `codex/cashfree-refund-webhook-reconciliation-current-billing-20261201-r1` | `bbd686f57414677e79224112578f47ac83ba113e` | false |
| `codex/cashfree-sandbox-guard-current-worker-20261129-r1` | `68c66497f91074dae636a969c8917f295eb88571` | false |
| `codex/cashfree-subscription-tax-snapshot-20261201-r1` | `eb296ab1ec1605b6a2388ee08f07267d657c3067` | false |
| `codex/cashfree-webhook-contract-fix-20261128` | `e409f576d207fa3fe0871bd7ed972d318be6275b` | false |
| `codex/cashfree-webhook-event-status-consistency-20261129-r1` | `c130d8a711b1e1eb04cdbdfc012d86b8f005871f` | false |
| `codex/cashfree-webhook-hardening-current-data-migration-20261129-r1` | `e24519feb682ae2a7b6dae826df0daf5609c55de` | false |
| `codex/cashfree-webhook-raw-byte-verification-20261128` | `67f0ae6cba3b6a40d1d19c3a8ddc15a36e1ba585` | false |
| `codex/client-inactive-status-edit-20261202` | `4633308cce36c3779c2094a149ebe9de3cdb34c2` | false |
| `codex/cloudflare-api-health-endpoint-20261127` | `984b516f1e0fef8dc13ca75ec1147c6dccb1b2fa` | false |
| `codex/cloudflare-edge-health-route` | `f344fa11e22c4f3549b0ea1cd46757b7cf6cc67b` | false |
| `codex/cloudflare-only-backend-migration-20261127` | `b51e9dfc2ac22ba6213b75dd57b1a65025566a26` | false |
| `codex/cloudflare-route-parity-data-inventory-20261127` | `96ae3925b655a86c0202a6b16492080f35c10c74` | false |
| `codex/collections-issued-invoice-guard-20261201` | `a2dc0b3f8e7f025bd8642300a0160959272a790b` | false |
| `codex/concurrent-tenant-store-session-isolation-v2` | `5c68e5d2648691f6b48a042a047e1d37b40bb943` | false |
| `codex/core-agreement-invoice-billing-models` | `3ec99bd91c783273846799c08884148fd59186ff` | false |
| `codex/core-agreement-relational-ledger` | `8bb326b83602f5dd1917296bf4e9c519431b3fb6` | false |
| `codex/core-ats-crm-consolidation-20261127` | `d7687588f18ab2d76f432d5416b36bfedc9ed744` | false |
| `codex/core-ats-crm-on-worker-platform-20261127` | `60505cc12a3e647306fbd5129b43eb8c7937924c` | false |
| `codex/core-bank-statement-atomic-ledger` | `9ebb2a799487d8cd398753ddbb8e5c9d6d8cfad9` | false |
| `codex/core-bank-statement-reconciliation` | `7d5b828c23bc6a9c86f53abf1a08fb307be843a5` | false |
| `codex/core-candidate-consent-evidence` | `e7a0286f4d0ba9dfc34f412e13f5e97d16718470` | false |
| `codex/core-candidate-consent-guard` | `f800e837a9321fe61e296eb35b935c906c875f43` | false |
| `codex/core-candidate-consent-ledger-atomic` | `130a347be107e8a35ef460739bc3971ee4235845` | false |
| `codex/core-candidate-cv-retention-api-guard` | `e6931ccfeca90dab5c06ae8c33c47dc7292e908c` | false |
| `codex/core-candidate-document-ledger` | `de5a8d4b8540f69505f28f0565308cbef4a0debc` | false |
| `codex/core-candidate-profile-relational-ledger` | `d0c92f0f272b9d97fdf8483d4a2c2bdb6f38d5a1` | false |
| `codex/core-candidate-registry-owner-filters-20261127` | `35e2b7682997dd7c4551be44dc1a0b92fdffa401` | false |
| `codex/core-candidate-registry-paginated-read` | `7a2a148a2eae2e1a1d82cdecb86bb2ba776be1e4` | false |
| `codex/core-candidate-registry-relational` | `0ec20d37cfc06575a804b9f239645cf01aed187e` | false |
| `codex/core-candidate-retention-owner-guard-20261127` | `fcbe44ab0f534cfbf9817248e7fbc14514533733` | false |
| `codex/core-candidate-submission-pipeline-atomic` | `d9790a4498eb432fe2d5ee9afe79087b951c9a74` | false |
| `codex/core-client-crm-relational-ledger` | `892cf6071e4c0838011989a331ab89ef4440db09` | false |
| `codex/core-collection-followup-event-log` | `a185fb524a269069722872a907101216ce3ae5b4` | false |
| `codex/core-collection-receipt-audit-lifecycle` | `c3c542f7acf62590fd0d40a2a3680f24db228d28` | false |
| `codex/core-interview-consent-conflict-guards` | `ffff3d6811cf79553517086edf09c14747df758e` | false |
| `codex/core-interview-lifecycle-validation` | `59324b0716ef40333b34385c1eaf8861f406cef6` | false |
| `codex/core-interview-relational-atomic` | `6a97a5cf30f2686e234b281a6b03db2addbac88c` | false |
| `codex/core-interview-scheduling-audit` | `59d1d4e01892714b2a9b7e7b4ebeb9ce7458ef2a` | false |
| `codex/core-issued-invoice-integrity-guard` | `e6276a466011d637370f46cd973d44937ea640a8` | false |
| `codex/core-offer-document-completion-guard` | `c19af4edca0b2fcc9a9a0673b2d1f90321aa3a24` | false |
| `codex/core-offer-document-lifecycle` | `667fd9d72c5c491211d62f2d3862685ba5eb6a0c` | false |
| `codex/core-payment-allocation-atomic-ledger` | `bbdd8a738443a8062cf8bb8ae7fc05e990e825a1` | false |
| `codex/core-placement-guarantee-relational-atomic` | `c601e5bc330ff8ed05cb86233612d2f6a9b7e86c` | false |
| `codex/core-placement-lifecycle-validation` | `9d7f010ad1388dfbf3d68affd31a563adefb47ca` | false |
| `codex/core-recruiter-incentive-ledger-atomic` | `bb99eb74cd98d7533777ea78c7c53823a7aadda6` | false |
| `codex/core-recruiter-incentive-validation` | `61e8fee80cf0a13446fd4ddd922d73f6b4817b36` | false |
| `codex/core-registry-search-path-hardening-20261127` | `0c35df0760774eaa05cdb0670a77c39dcd9c3f2b` | false |
| `codex/core-replacement-guarantee-lifecycle` | `379756fa9ce69a78eaa95fa689fad90438ff3650` | false |
| `codex/core-reporting-regressions-20261130` | `0fdf388c4d8d4df3338d6efab6749ccf801cc48b` | false |
| `codex/core-requirement-registry-relational-ledger` | `de32f109f9c4a42cf15f16023516fea3cd414b24` | false |
| `codex/core-split-payment-allocations` | `2eaecbbae3f0fdc9544f06cb0532d983569bff92` | false |
| `codex/core-vendor-invoice-document-lock` | `fd3ff7bff488fa1b042235c4ae3db9d521efb26f` | false |
| `codex/core-vendor-payout-atomic-ledger` | `48dd35b5bad1c1662e1812b89ec2195ec77d71c0` | false |
| `codex/core-vendor-payout-ledger-reconciliation` | `685e32441cc609c267450e8f35038c37517bf0bf` | false |
| `codex/core-vendor-payout-payment-ledger` | `c21d77f75d83cc49e9af78c1d74c854ba3977338` | false |
| `codex/core-vendor-payout-tax-reconciliation` | `7e7d4644e9b083fbb63daeee70180a2c01ee7c02` | false |
| `codex/credit-note-net-gross-tax-reconciliation` | `4807ea352b4b7018756528ba9abea6c12b012607` | false |
| `codex/data-migration-active-owner-membership-guard-20261129-r1` | `f16b97ef00e7bf86a439a9fe250135f53283a107` | false |
| `codex/data-migration-ambiguous-commit-recovery-20261128-r2` | `8f54d40522c63dd8499e62f79c35c4a73b502363` | false |
| `codex/data-migration-atomic-attachments-current-api-20261129-r1` | `9a806dec566eb693dff11d428727f3ac73b4fa10` | false |
| `codex/data-migration-atomic-owner-rpc-guard-20261129-r1` | `8b37c5ff499786c5163936ee9c3fdce3932bf0d1` | false |
| `codex/data-migration-attachment-preview-authorization-20261128-r1` | `01e0ff23a8eb95096f45226b77617c51673c1eca` | false |
| `codex/data-migration-chunk-context-aad-20261128-r1` | `52bf41d5c210fd0e38527561c38e278786300f9f` | false |
| `codex/data-migration-client-owner-mapping-20261129-r13` | `6a137a3eeefcbd89bd9baf8f3b58aa9ad68e9502` | false |
| `codex/data-migration-csv-parser-strict-20261128-r6` | `2e50a0204a5e59de0a00422e812716fb8a20d674` | false |
| `codex/data-migration-csv-spreadsheet-formula-guard-20261129-r1` | `b8bd60c2acd51865cbaf779cdb98e488699e9a2e` | false |
| `codex/data-migration-current-platform-owner-attachments-20261129-r3` | `d015deffddb960c8d817edfedb0b1a87216d95ed` | false |
| `codex/data-migration-database-manifest-guard-20261128-r5` | `e4e2062d2ab8c2d5c6d4596bf99d7cb11caadfad` | false |
| `codex/data-migration-durable-attachment-resume-20261129-r1` | `d5030ad4ff7ee905cee79887c44c2384611f73be` | false |
| `codex/data-migration-export-integrity-20261129-r12` | `cc2b8b6f833ca0a400d8f28cf129a6edb8208bf8` | false |
| `codex/data-migration-export-snapshot-consistency-20261129-r1` | `366beaaec78b8647adcd24c3f2ad73763801bc12` | false |
| `codex/data-migration-export-snapshot-current-main-20261129-r1` | `edb6796542f1946de9f6b7dab1846fbda1bcfb25` | false |
| `codex/data-migration-import-submission-conflicts-20261129-r1` | `09f710ad5cc12f2b0c528ed950506f06d9961b08` | false |
| `codex/data-migration-jobs-foundation-20261128-r1` | `7fb45b6e2774b0514aec9da2c792dcb94b12a0ec` | false |
| `codex/data-migration-owner-attachments-current-main-20261129-r1` | `e7860e7c0cf003c77e2796d16264bdbbbd6919eb` | false |
| `codex/data-migration-owner-attachments-main-r1-20261129` | `0094bb907267c2cee92581fab922dfeff2b967de` | false |
| `codex/data-migration-preserve-business-owner-links-20261129-r12` | `37115e3db9246a3cbdbd93d1bdc7e772e31d96d7` | false |
| `codex/data-migration-preview-tenant-e2e-20261129-r1` | `af1e947bb6ef4eb0be33833b43a71d7935c5d02e` | false |
| `codex/data-migration-public-api-integration-20261129-r1` | `3d6c2f5fe509802ebc93841fb249d7e0ba339d19` | false |
| `codex/data-migration-reconcile-current-worker-20261129-r1` | `f7d7c5c4f5aab787c038c773d022bc47822ff8a4` | false |
| `codex/data-migration-root-attachment-authorization-20261129-r14` | `5ffe5547c49b5a0a6fc532219d62fad0df9fd2e3` | false |
| `codex/data-migration-security-hardening-20261128-r1` | `f8e2c845ea62b10044f96679ef08dd8d7063db42` | false |
| `codex/data-migration-serialized-reconcile-20261128-r3` | `a2dac3358301df4fd4d240a951ba7fa386a5d8d4` | false |
| `codex/data-migration-source-manifest-idempotency-20261128-r4` | `3da056aecdc3e2729139970743168b94d48e4960` | false |
| `codex/data-migration-source-row-errors-20261129-r11` | `83eef2692156e4dfd3578def305edf452eb7c75a` | false |
| `codex/data-migration-submission-portability-20261129-r10` | `00874e69dd8039d833e5eda6eb1dd8c4a1c3d27f` | false |
| `codex/data-migration-tabular-bounds-20261128-r7` | `f9196c48b40d98b764039e004e57b75167b061a1` | false |
| `codex/data-migration-xlsx-bounded-decompression-20261128-r1` | `429ba57b12fcb23fee174f809e9dbb3be470e1e3` | false |
| `codex/data-migration-xlsx-row-integrity-20261128-r8` | `d745b6eb1ebddfbd6f7d9984dcf60cc9e45ad38f` | false |
| `codex/data-migration-xlsx-xml-boundaries-20261129-r9` | `dea0ba8c8fb8dabc21c0a14a34bbfdd03ba6b5a5` | false |
| `codex/data-portability-worker-import-export-20261128-r1` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | false |
| `codex/document-save-encryption-preflight-20261201` | `f4251d08f052973859932290a54e75359cd9a436` | false |
| `codex/dpdp-authenticated-privacy-api` | `5b86dffd55a27d283287a367d67204c9b4ebeace` | false |
| `codex/dpdp-privacy-request-management-ui` | `f22cda0d998fcaa72cacd7c7dae2c6fdf01bc2bb` | false |
| `codex/dpdp-privacy-request-persistence` | `ec8a7d44f9627ac505a37d9c7f9beeee8f64c5ef` | false |
| `codex/dpdp-privacy-request-workflow` | `fab59253fb90adef1bac5441a1a9fb32209d4a44` | false |
| `codex/encrypted-tenant-backup-export-20261127-v2` | `fcfd399f812486b25aa3445a0e60b68ed8cdbf3b` | false |
| `codex/encrypted-tenant-backup-export-20261127` | `2ed053fba7b630e36543baba771142eb59b0fd41` | false |
| `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` | `46c80bc5bc8f57094828d7510904557478f1ae2f` | false |
| `codex/fail-closed-cloud-store-context` | `9e2646a664dd9c54ca12254bd277eeee6e218606` | false |
| `codex/finance-approval-permission-guard` | `3bf90ea6d4eb2997708a61f90e1fb6b9a962175c` | false |
| `codex/finance-register-ui-server-pagination-20261128` | `8e43d43a263a126e4c80e5abb2db9bbc037a3486` | false |
| `codex/finance-registry-worker-read-api-20261127` | `383362ba42eeb676f552ae54d6d291ef4698f9e2` | false |
| `codex/fix-ai-assistant-jsx-build-blocker` | `f10d9f7d79fc43c5a4ad241de2181b27522fecfd` | false |
| `codex/fix-ai-credit-month-validation` | `1d9f29e41086f20bd6af0aa74b6144b731a071b5` | false |
| `codex/fix-platform-admin-controls-migration-sql-20261128` | `d618b2224613af38dab26063f0f2c050eeb29478` | false |
| `codex/fix-requirement-registry-sql-delimiters-20261127` | `decc98463866076761477aee5748367567a60d64` | false |
| `codex/fix-worker-route-parity-test-20261127` | `25c56e95bd08dafadbf66048a9524aaa9dd65019` | false |
| `codex/gemini-api-integration-20261127` | `fefb91f24b85919b13fe3dbe4137fcc79743a1df` | false |
| `codex/harden-ai-cv-document-extraction` | `38a98bab9244147591435184b522c86335ec74cd` | false |
| `codex/harden-placement-incentive-rpc-search-path-20261127` | `7b0b3419a3d00a931786e3eee16d91250ee29574` | false |
| `codex/harden-tenant-membership-sync-search-path-20261127` | `726bfad3e51273ae892ebf532ef68494804befb2` | false |
| `codex/integrations-data-migration-foundation-20261128-r1` | `034a1f59bf47aced920a73681ac1bee592a1cac2` | false |
| `codex/integrations-role-catalog-worker-20261128` | `f94517eeee16bace259c322e8c0813f806b1b330` | false |
| `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | false |
| `codex/interview-registry-ui-worker-pagination-20261128` | `4fbc20029a04f8d20c99da11c9cf77be0a3736ab` | false |
| `codex/interview-requirement-lifecycle-20261201` | `8e3899d0f865baf45fc6864d6e6207d31f59bd7a` | false |
| `codex/invoice-adjustment-webhook-outbox-20261129` | `87893da0a4f873872d798d6d8b1ab915c39e9b2a` | false |
| `codex/invoice-registry-preflight` | `69480f9c85e0291cdd8a9bdde1a9666e1290f992` | false |
| `codex/live-tenant-rls-grants-postflight` | `18a19af5517ec81a8f515253eb2d2d04354aac64` | false |
| `codex/local-ai-candidate-consent-matching-20261201-r1` | `213a091963a38bccda174804e586a0ae304db844` | false |
| `codex/membership-disable-durable-session-revocation-20261127` | `f5250dc514f72def1316857bb32fd77dbb992a1a` | false |
| `codex/membership-empty-state-reconciliation` | `9e8c11161d308852008b41a4027bf6a2aa56a58c` | false |
| `codex/node-ai-credit-reservations-atomic-data-migration-base-20261129-r1` | `e979a1ec1945e6d76dbcdc3dd73df0223d3e5f17` | false |
| `codex/node-ai-credit-reservations-current-billing-registry-20261201-r1` | `1fc437c1241beaef879b36812bbb5f39a352e031` | false |
| `codex/node-ai-credit-reservations-current-migration-stack-20261129-r1` | `8d009029a8c9b09a196e1cb9ded88a69cee3e9e3` | false |
| `codex/node-ai-credit-reservations-current-worker-20261129-r1` | `fdae107c7072a922112b3ebf0209ddececc06c26` | false |
| `codex/node-ai-credit-reservations-versioned-current-data-migration-20261201-r1` | `a0660d24bc9e498db228d9cd6c337cd78ca0f476` | false |
| `codex/node-cloud-ai-credit-reservations-20261129-r1` | `2ffb1e436306d5329072d5e955994a34e28465ae` | false |
| `codex/normalized-invoice-followup-ledger-20261129` | `326bb2d1c1f3cee30d57dcc094155e09b78d2004` | false |
| `codex/normalized-partner-ownership-20261129` | `1faf0586054842e08b5a77408fae71ff60f8c196` | false |
| `codex/normalized-partner-registry-webhooks-20261129` | `0c2c001e266622a1fe7a2154212384fdcc09a529` | false |
| `codex/open-api-webhooks-worker-foundation-20261128` | `6f04c9cd97a315e067e3cee4776b1de575094d85` | false |
| `codex/partner-registry-worker-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | false |
| `codex/payment-ledger-webhook-outbox-20261129` | `45cc2672a1474297b9abee794d78e32bd7e3c9bc` | false |
| `codex/placement-registry-read-api-20261127` | `0dfe41bc19922b1beee7690aa2c8a8cb2435b463` | false |
| `codex/platform-admin-atomic-controls-rpc-20261128-r11` | `e91152a2096869189b66c3ce3d035576a8538631` | false |
| `codex/platform-admin-cross-tenant-route-denials` | `389cb8f2a0f54aee00f73ac2d6830800b46f7fa2` | false |
| `codex/platform-admin-plan-catalogue-20261201-r1` | `eb84290e535bcf63581d7132ade1398a83963655` | false |
| `codex/platform-admin-plan-catalogue-current-data-migration-20261201-r2` | `9a89195a7f6a0d357433ae99474c4fec6afd0a5a` | false |
| `codex/platform-admin-readonly-details-and-authorization-20261127` | `d369a02aa693da7d4c3e17f53789cdac47fa15ca` | false |
| `codex/platform-foundation-migration-ledger-reconcile-20261130` | `9bbf862c2a8376b296d95825da678373c7799494` | false |
| `codex/platform-foundation-production-env-marker-20261202` | `65cada9ad244bb971577223edee610c2712fe8cf` | false |
| `codex/platform-foundation-storage-security-postflight-20261201` | `05c2a7c7cd18a141ab9bc891da70f71be0907e81` | false |
| `codex/preserve-staged-files-on-document-rollback-failure-20261127` | `0e5e95ea3c50df4f1dadcc2c6c791673678b24d5` | false |
| `codex/preview-shared-db-write-guard-20261202-r1` | `18cce8a8449691bb5e17ce5436ea025ac7a91e8a` | false |
| `codex/preview-supabase-isolation-guard-v2` | `b69eb20b514158918c5ca1d73b308a622aa2b938` | false |
| `codex/privacy-request-worker-api-20261128` | `f8a771f856b2f704c37f9c22dd1aa183478b35e8` | false |
| `codex/privacy-retention-date-validation` | `19ea4380f1c334eb803680778ca213d4b3115242` | false |
| `codex/private-document-storage-overhead-guard-20261202-r1` | `7521336d1498f7a989c2e01bb37967ce2844f3da` | false |
| `codex/private-file-tenant-prefix-isolation-20261127` | `66567bff750374e6bfe1b41a3bd7c75edf8188a0` | false |
| `codex/public-api-active-owner-membership-guard-20261129-r1` | `c43184799fe72d68c608f150d3cbf4f0e7ea4c69` | false |
| `codex/public-api-admin-ui-canonical-20261129-r2` | `f2960b1ab14fd0d6b5e8613f2a7a8494f8e143a1` | false |
| `codex/public-api-admin-ui-current-platform-20261129-r3` | `d4fa2af79d8e4bdc95512f9394cc24b55fcc5a88` | false |
| `codex/public-api-agreement-detail-outbox-20261129` | `7a0514e82c5309ad07da06bb2eb0356fd48da198` | false |
| `codex/public-api-candidate-detail-read-20261128` | `23a1d5e32d65f7285a3631f3a7dbb7d2aa5e70f7` | false |
| `codex/public-api-client-detail-read-20261128` | `db418fddad714bd03fc531ff072c422b2bed6ae8` | false |
| `codex/public-api-client-registry-read-20261128` | `1060ab515f247cc6512bbf3ea97116c713dee0fd` | false |
| `codex/public-api-detail-query-guards-20261129-r1` | `d1a7998376c4372bd9aaf8fbcb6f97e5d8a79f8e` | false |
| `codex/public-api-duplicate-query-guards-20261129-r1` | `259a5be999cb6883d19f430808d38001e7880509` | false |
| `codex/public-api-finance-detail-20261129` | `27049375822124b7c9d84970653e3c91207649f8` | false |
| `codex/public-api-integrations-ui-20261129-r1` | `4ac3a17d3935c9599add73f5033f472a57a8aaec` | false |
| `codex/public-api-interview-detail-read-20261129` | `b1ee774595959eef80bb5774d20e47f2a10365fa` | false |
| `codex/public-api-no-legacy-proxy-guard-20261128` | `a0453239972f0fa75cf55272ebfa2f358cd066da` | false |
| `codex/public-api-normalized-ats-reads-20261128` | `92dff5cb84a5ca44958d3c92239c972a5d0d5289` | false |
| `codex/public-api-normalized-finance-agreement-reads-20261128` | `4cb47aee4adec521ae3db35aecda437b48948deb` | false |
| `codex/public-api-normalized-registry-reads-20261128` | `784510463a764c9a84f78470fc1a98acd82f9e53` | false |
| `codex/public-api-partner-detail-read-20261128` | `76d3b3c36237aa8826ab1645a5477afd773c0917` | false |
| `codex/public-api-partner-workspace-read-20261128` | `50ecc5d4450acbc6cbe1f5798a22dae47ca68fb0` | false |
| `codex/public-api-placement-detail-outbox-20261129` | `4722481d50b9104887882abc2e9242c8d77a32bc` | false |
| `codex/public-api-requirement-detail-read-20261128` | `d226437cc95a0c5d5aa01e0896e74ddf58c70ae0` | false |
| `codex/public-api-submission-detail-outbox-20261129` | `6cb9c9562571fd665116625e81dc674b8a5ff537` | false |
| `codex/public-api-submission-registry-read-20261128` | `d1e020e53c1baafb2ca3abb9ed944034962b0c93` | false |
| `codex/public-api-validation-contracts-20261128` | `3aa758c0a29bda8e5904696fe9193d13efc866f2` | false |
| `codex/public-api-webhooks-worker-20261128` | `f8a771f856b2f704c37f9c22dd1aa183478b35e8` | false |
| `codex/recruitos-clean-consolidation-20261129` | `1eab610ff9d67870b7ef30dc2ca77fd260a7a831` | false |
| `codex/recruitos-consolidation-2026-11-27` | `d3fff523ef4f3a681fb0dfec975b230d3a94681f` | false |
| `codex/recruitos-current-status-docs` | `4835be99cc7cba3ca3bade3033d454bde0064288` | false |
| `codex/register-ai-credit-admin-adjustment-worker-route-20261128-r11` | `978efefc7aa550b06cc7ee3dce719bd821d36a5b` | false |
| `codex/render-backup-local-source-completeness-20261127` | `b9dacb58d86c153eeb3453c30ce6742f2e0963c3` | false |
| `codex/render-backup-read-budget-and-scope-20261127` | `a8d099d09a4484faeed051502b823ddda62b1a4f` | false |
| `codex/render-backup-source-attestation-20261127` | `56f6b62ad489354bbafb335da66f6b6b4756b0b7` | false |
| `codex/render-tenant-binding-safe-check-20261127` | `6d90c25801a4bb0c408b2e04c78f5f3f84f2bbc8` | false |
| `codex/requirement-registry-pinned-search-path-20261127` | `8243c5b28f9c4b29e9c662bd858fba3669ef8da3` | false |
| `codex/requirements-registry-read-api-20261127` | `82634100d50f701462e04e3b4a5c65b00675ccb8` | false |
| `codex/requirements-safe-tat-deadline-20261202` | `839fdcc87f62576a886421ff5445f8e512f57d00` | false |
| `codex/restore-mixed-file-stage-compensation-20261127` | `e4678f7604b29ae2650f65ddb9f98ff0746746ce` | false |
| `codex/restore-private-file-key-validation-20261127` | `247a3c3cf6b279cb321c9921625bd93c4b646c5b` | false |
| `codex/submission-pipeline-registry-worker-read-20261128` | `2f2df6371a335d18874d27a89a8c6a78854286ec` | false |
| `codex/submission-pipeline-ui-worker-pagination-20261128` | `58d814e18870bea2f425633706973740c0d45b31` | false |
| `codex/supabase-ai-credit-reservation-rpcs` | `6bc062e9b01023c59759245d23af1ca4039607af` | false |
| `codex/team-api-strict-boolean-validation-20261128-r11` | `cf875ce6d238e485cf7ff93ab6e9fe04f4b94307` | false |
| `codex/tenant-bound-signed-backups` | `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` | false |
| `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | false |
| `codex/tenant-registry-preflight` | `e5fcb06a05d42ad53ef441448a98efabf04283ea` | false |
| `codex/tenant-scoped-worker-login-throttle` | `832928d7fde50580504b33bb579e268519a53990` | false |
| `codex/tenant-session-rpc-active-membership-guard-20261127` | `a2046f7af7a29dc949855c0726dbca8ad7715b31` | false |
| `codex/tenant-session-rpc-membership-guard` | `f1d5e766392f9d8785c7e2304a782214955cdd76` | false |
| `codex/vendor-payout-worker-integration-20261127` | `63c0b55e348c094d8a562bad430770a8174c33d5` | false |
| `codex/verify-tenant-scope-on-store-responses` | `5c68e5d2648691f6b48a042a047e1d37b40bb943` | false |
| `codex/verify-worker-session-response-identity` | `f8596554cbbaf8a53274548d07dcabb39eed0771` | false |
| `codex/webhook-204-response-test-fix-20261129-r1` | `2367271f43cfc3a8814b62b5da76ad7290dcee0e` | false |
| `codex/webhook-claim-finalization-20261129-r1` | `09b43c1a2dda1f70475c89e07ffd81a281324ee9` | false |
| `codex/webhook-egress-allowlist-20261128` | `784510463a764c9a84f78470fc1a98acd82f9e53` | false |
| `codex/webhook-node-receiver-reference-20261128` | `af7cf9f1368072fd197b93c005f5ae91a2a1f035` | false |
| `codex/webhook-receiver-replay-tests-20261129-r1` | `767d722698a395f4716bef6cbfab918d53c317d2` | false |
| `codex/webhook-receiver-transactional-inbox-20261128` | `2c09a797ce227d724496b1d83f97e71b7003281c` | false |
| `codex/wire-ai-credit-reservation-worker-flow` | `db9b0335e07a8b1b76ebba24cdb52467ac304ad7` | false |
| `codex/wire-ai-generation-reservation-ledger` | `38b20250cf543e00bb21eadd305eb2f58419eb5d` | false |
| `codex/worker-ai-billing-current-data-migration-20261129-r1` | `cbec03aa9228997d7e0f8f8b0444194a6b4a32cc` | false |
| `codex/worker-ai-billing-current-data-migration-20261129-r2` | `218b33782eeb457b24fc6c09e953d2fc813ec9b4` | false |
| `codex/worker-ai-billing-current-data-migration-main-20261129-r1` | `310dd9cef76f25c27f56a5a9fd051200df732356` | false |
| `codex/worker-ai-billing-native-integration-20261127-r2` | `6289749d8dbe22c2a8445b8822844ef84a9588ab` | false |
| `codex/worker-ai-billing-native-integration-20261127` | `7cd0150e0975ad2e6972f677758679b70ae93570` | false |
| `codex/worker-ai-billing-rpc-routes-20261127` | `ceac71c7b7f30069d730f7abb2e355db38b51f24` | false |
| `codex/worker-ai-consent-grant-withdraw-20261128-r1` | `d7f9fa696f41dc95e49ea47bca9a3ff418cef87c` | false |
| `codex/worker-ai-credit-ledger-adjustment` | `185b35f2b67d61acefaa848b20fa5f6ba6d41454` | false |
| `codex/worker-ai-entitlements-consent-integration-20261127` | `fe28e94349224ed4bdc95d40f8a75da78ba862ed` | false |
| `codex/worker-ai-resume-text-extraction-20261128-r1` | `a2d51392b335a5c448516ba82eae57de7a6af180` | false |
| `codex/worker-api-origin-hardening` | `9db19d1492bb5258ad88c45c51a1cc64afc34347` | false |
| `codex/worker-backup-ledger-integrity` | `f5594cdf3ec62dde6e57ab2a02d925a1ed757282` | false |
| `codex/worker-backup-restore` | `d5dc489c423470431946308530ed4d544936d5ab` | false |
| `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | `a39e948635b4472674d4119a404e1d133a26231a` | false |
| `codex/worker-billing-lifecycle-integrated-20261128` | `00bed96ca5339020630e74fd8f730047d4173c12` | false |
| `codex/worker-billing-read-api` | `96f1d08044f210f9bf55a481ad6a415e558d1bf5` | false |
| `codex/worker-billing-route-registration-20261128-r1` | `7106cbb8202f88ae1d9bd2d00765f8a788073e1b` | false |
| `codex/worker-billing-subscription-cashfree-current-20261129-r5` | `443a71b879c4ac2407f6969cd7fbbcf58342e3bb` | false |
| `codex/worker-cashfree-sandbox-routes-20261129-r1` | `7f211eda489a4d08d30bcde04e5ce3965828c489` | false |
| `codex/worker-concurrent-tenant-context-regression` | `51183264ae6d714782bd4373a0af1642b9a2f41b` | false |
| `codex/worker-cross-tenant-store-session-tests` | `a0cb39d8acfec97e4637ae330a55b01f8b69b4e8` | false |
| `codex/worker-cutover-integration-main-20261128-r11` | `4eb618f521d1a27c8f26f8987e486da5af175876` | false |
| `codex/worker-data-migration-current-foundation-20261129-r1` | `1fb5f39cd4898000da1be296863e4e00fc9b18d0` | false |
| `codex/worker-gemini-current-data-migration-20261129-r1` | `49b64ea00c7bd41113cf395276d1bb54648b1f7e` | false |
| `codex/worker-gemini-current-platform-data-migration-20261129-r4` | `1cb38ef70ef58f1cdd50bbb2bb2094e426160d72` | false |
| `codex/worker-gemini-current-public-api-stack-20261129-r1` | `d5a0dc3eec29f55076b8b6cad98fdaed54e57d67` | false |
| `codex/worker-gemini-model-discovery-20261128-r12` | `5fb27698f816505fe0d03dc8adad8edeeca90627` | false |
| `codex/worker-main-data-migration-integration-20261129-r1` | `ad54683d81788fd74f5a4e47e9421147f7e3a277` | false |
| `codex/worker-main-data-migration-integration-20261129-r2` | `780f4c736538d365c8d8df975f0b515ad22f4c8c` | false |
| `codex/worker-native-ai-gemini-reservations-20261127` | `656d07ef7e7c267840f679160dde4e740d042a1b` | false |
| `codex/worker-native-fallback-guard-and-ai-route-registry-20261127` | `612233c317e47e7d2e92ac3ac618d2413bccdf17` | false |
| `codex/worker-no-fallback-rollback-contract` | `47108205d351e7db3e96e983dad69bb452674bc7` | false |
| `codex/worker-platform-admin-readonly-readiness-20261127` | `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` | false |
| `codex/worker-preview-config-validation` | `462036b9a2439ab28611a280bd43176c86b93365` | false |
| `codex/worker-preview-tenant-isolation-guard` | `d7c3988505baca0cbf94d5b04286e843958f154c` | false |
| `codex/worker-private-document-storage` | `07cf7d38afbdfb64d27ebba3519f53e824538eef` | false |
| `codex/worker-request-scoped-tenant-selector` | `a25fa3664544fb97de946fb7d5383dbb71a5a60a` | false |
| `codex/worker-route-config-fail-closed` | `048feddc32e77632254570f74295b294339e8644` | false |
| `codex/worker-route-method-fail-closed-20261128-r11` | `932ccf663db70aab91751646b099f7c322ca67a5` | false |
| `codex/worker-session-store` | `39da20bf4b057d91354da33d1826b21376659bae` | false |
| `codex/worker-streaming-json-body-limits-20261128-r11` | `c685c57a62b7b89743b0b8cf343421372aafa3e5` | false |
| `codex/worker-supabase-tenant-store` | `71696a10a801d79c20b198f2ef80c99c0ad7ed5f` | false |
| `development` | `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6` | false |
| `fix/demo-e2e-findings-2026-11-26` | `ee6804301c3b1bebee873bce634025b19ab55a5f` | false |
| `main` | `c2c47cbd062e3427bb21c05bebce2554c35290d6` | false |

## Classification

- **Merged:** 20 PRs listed above; each has non-null `merged_at`.
- **Pending:** 281 open PRs listed above.
- **Closed, not merged:** 12 PRs listed above.
- **Confirmed duplicate branch tips:** 5 same-HEAD groups listed above. Treat as same-tip aliases, not blanket deletion authorization.
- **Confirmed safe-to-clean branches:** **0 approved**. Same-HEAD candidates require checking branch-specific PR links, protections, deployment/workflow references, backup/rollback use and commit ancestry before deletion.
- **Blocked/staged:** refund chain #296–#306 and children #307/#309/#312; #308 requires disposable PostgreSQL verification; other open drafts remain pending until exact-head CI/review gates pass.

## Migration and billing issue ownership

This inventory task does not duplicate the separate CI-fix/validation workstream. The #313 PR body records the prior duplicate migration prefix `20261130100000` and a historical time-dependent billing test failure at earlier head `89653fb44b023beee66bea92975e93bdf5544b31`; it also records later green CI at `495e415c7a3eb4f12170aaba825f65dd934ef799`. Green CI does not prove disposable PostgreSQL replay. No tests or migrations were run in this inventory task.

## Safety / next actions

1. Keep `main`, `development`, this integration ref and all backup/rollback refs.
2. Review each same-HEAD group for PR ownership and branch-specific references; do not delete in bulk.
3. Obtain full per-PR diffs and current exact-head CI before any retarget/merge.
4. Let the separate CI workstream report migration replay, billing test, full suite/build/lint and disposable DB evidence.
5. No production deploy, production DB write/migration, live payment, secret, DNS or branch deletion is performed by this snapshot.
