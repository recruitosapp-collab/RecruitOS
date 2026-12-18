### Exact alternative branch HEADs — verified by self-compare
- `codex/data-migration-xlsx-xml-boundaries-20261129-r9`: `dea0ba8c8fb8dabc21c0a14a34bbfdd03ba6b5a5`
- `codex/data-portability-worker-import-export-20261128-r1`: `0bf5fd032aee55a3eaf4040517f8115931f2a1ba`
- `codex/document-save-encryption-preflight-20261201`: `f4251d08f052973859932290a54e75359cd9a436`
- `codex/dpdp-authenticated-privacy-api`: `5b86dffd55a27d283287a367d67204c9b4ebeace`
- `codex/dpdp-privacy-request-management-ui`: `f22cda0d998fcaa72cacd7c7dae2c6fdf01bc2bb`
- `codex/dpdp-privacy-request-persistence`: `ec8a7d44f9627ac505a37d9c7f9beeee8f64c5ef`
- `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127`: `46c80bc5bc8f57094828d7510904557478f1ae2f`
- `codex/finance-register-ui-server-pagination-20261128`: `8e43d43a263a126e4c80e5abb2db9bbc037a3486`

## Automation run 11 — eight new alternative comparisons (2026-12-18 20:24 IST)

Candidate at comparison time: `a9fbd0d4ede1b27f78fe0a895dee7ff5efbb0347` on `codex/recruitos-clean-consolidation-20261129`; candidate vs main 467/1, vs development 467/48; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. PR #321 Open/Draft, base development, same head SHA, 467 commits, 202 files, mergeable=false.

| Alternative branch | Head SHA | Ahead | Behind | Merge base | Paths | SQL | Test/spec | New reference |
|---|---|---:|---:|---|---:|---:|---:|---|
| `codex/data-migration-xlsx-xml-boundaries-20261129-r9` | see branch ref | 767 | 467 | `b714c7a...` | 284 | 57 | 99 | Yes |
| `codex/data-portability-worker-import-export-20261128-r1` | see branch ref | 623 | 467 | `b714c7a...` | 266 | 53 | 91 | Yes |
| `codex/document-save-encryption-preflight-20261201` | see branch ref | 25 | 272 | `cd1b014...` | 5 | 0 | 2 | Yes |
| `codex/dpdp-authenticated-privacy-api` | see branch ref | 45 | 467 | `b714c7a...` | 14 | 1 | 4 | Yes |
| `codex/dpdp-privacy-request-management-ui` | see branch ref | 48 | 467 | `b714c7a...` | 19 | 1 | 5 | Yes |
| `codex/dpdp-privacy-request-persistence` | see branch ref | 29 | 467 | `b714c7a...` | 10 | 1 | 3 | Yes |
| `codex/exhaustive-worker-route-parity-and-tenant-inventory-20261127` | see branch ref | 205 | 467 | `b714c7a...` | 119 | 11 | 44 | Yes |
| `codex/finance-register-ui-server-pagination-20261128` | see branch ref | 336 | 467 | `b714c7a...` | 204 | 45 | 75 | Yes |

All eight comparisons returned complete file metadata (`too_large=false/null`). Triage flags: critical 5; useful 3; duplicate/superseded proven 0; conflict/blocked 3; irrelevant/obsolete certified 0. Critical: XLSX XML bounds, document encryption preflight, authenticated DPDP API, DPDP persistence, worker route/tenant parity. Useful: data portability import/export, DPDP management UI, finance register pagination. Conflict flags: XLSX/import-export overlap; DPDP API/persistence/UI schema-route overlap; finance SQL plus deployment-workflow boundary. Categories may overlap and are review flags, not proven unique-change counts. No recovery PR created pending patch-level and migration dependency review.

---

# RecruitOS baseline exception ledger — 2026-12-16

Repository: `recruitosapp-collab/RecruitOS`

## Baseline under evaluation
- Coverage candidate: `codex/recruitos-clean-consolidation-20261129`
- Pinned integration base SHA: `170be91318aefc710859b38461ea705fb9a88795`
- Main: 247 ahead / 1 behind; 201 changed files.
- Development: 247 ahead / 48 behind; 201 changed files.
- Alternative: [PR #115](https://github.com/recruitosapp-collab/RecruitOS/pull/115), branch `codex/recruitos-consolidation-2026-11-27`, SHA `d3fff523ef4f3a681fb0dfec975b230d3a94681f`; 122 ahead / 1 behind main, 108 changed files.
- Neither baseline has exact-head CI evidence. Integration is broader but has open critical corrections; #115 explicitly defers substantial ATS/CRM, DPDP, billing and runtime work. No development PR created.

## Critical — unique changes not yet represented in integration candidate
| PR | Branch / head | Unique change | Evidence / gate |
|---|---|---|---|
| [#318](https://github.com/recruitosapp-collab/RecruitOS/pull/318) | `codex/backup-restore-fix-current-integration-20261215` / `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85` | Repair unterminated `creditsDelta` validation and duplicated SQL tail in `20261130150000_recruitos_backup_restore_atomic.sql`. | PR workflows 49548882565 and 49548882199 success; PostgreSQL 17 replay, rollback, ACL/RLS and compensation tests pending. |
| [#316](https://github.com/recruitosapp-collab/RecruitOS/pull/316) | `codex/owner-bootstrap-search-path-hardening-20261214` / `2e59266fdf3e9401da533189f8d564923d86ed2e` | Forward hardening for owner bootstrap SECURITY DEFINER search_path and strict JSON booleans. | PR workflows 49272730924 and 49272730933 success; replay/catalog/caller-compatibility tests pending. |
| [#317](https://github.com/recruitosapp-collab/RecruitOS/pull/317) | `codex/cashfree-order-reference-hardening-20261215` / `802131ffeef1b4e88aad2e7763c0416046bc2616` | Require persisted provider-order reference match and add regression test. | Base is integration SHA; current-head CI not checked in this run. |

## Useful
- [#319](https://github.com/recruitosapp-collab/RecruitOS/pull/319) and [#320](https://github.com/recruitosapp-collab/RecruitOS/pull/320): migration/webhook audit handoff documentation on the same review branch family. Count as one documentation change family until PR head SHA reconciliation is complete.

## Duplicate / superseded
- **0 confirmed duplicate branches.**
- [#315](https://github.com/recruitosapp-collab/RecruitOS/pull/315) and #318 modify the same backup-restore migration with overlapping correction hunks. Their histories are not identical: #315 has 40 unique commits and #318 has 4 relative to the integration base. Do not merge both blindly; review exact full patches and dependency sets before selecting one path.

## Conflict / blocked
1. PR #115 and integration are sibling candidates from merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; candidate-vs-integration compare reports 122 #115-only commits and 247 integration-only commits.
2. #315 and #318 compete on the same SQL migration path.
3. Integration is 48 commits behind development; candidate-to-development PR is blocked pending reconciliation and exact-head CI.
4. Current integration exact SHA has no push or pull_request workflow run/status in this lookup; #115 exact head likewise has none.

## Irrelevant / obsolete
- 0 confirmed. Do not label branches obsolete based on names, age or matching tips alone.

## Comparison coverage
- Current branch-name inventory: **329** (pagination 100 + 100 + 100 + 29; final cursor empty).
- Branch search returns names only; this run did not obtain fresh exact HEAD SHA for all 329.
- Branch-to-candidate comparisons: **0/328** completed in this run. The following targeted comparisons were completed: integration vs main; integration vs development; #115 vs main; #115 vs development; #115 vs integration; #316 vs integration; #317 vs integration; #318 vs integration; #319/#320 review branch vs integration; #315 vs #318.
- Branch-level exception counts remain unclassified for 328 branches. The counts above are PR-evidence counts, not full repository-wide exception totals.
- The prior 2026-12-12 330-branch / 313-PR census is stale. Current PR search returned only 100 most-recent records; complete PR pagination was not available in this search action.

## Test and migration evidence
- Main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`: push runs 48246463881 and 48246463918 completed success.
- Development SHA `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`: no push run returned.
- Integration SHA `170be91318aefc710859b38461ea705fb9a88795`: no push or pull_request run; no status entries.
- PR #115 SHA `d3fff523ef4f3a681fb0dfec975b230d3a94681f`: no push or pull_request run; no status entries.
- PR #315 SHA `d4209575fae356381735ca8705055ed15c067765`: PR runs 49489289914 and 49489283736 completed success.
- PR #318 SHA `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`: PR runs 49548882565 and 49548882199 completed success.
- PR #316 SHA `2e59266fdf3e9401da533189f8d564923d86ed2e`: PR runs 49272730924 and 49272730933 completed success.
- Migration manifest verification is 41/41 path/blob matches at pinned source commit `2c1660cfe0726cba198129cee6e5a4ffc46f3ed6`; this is not SQL replay evidence.
- No exact numeric test count was available in workflow-run summaries. PostgreSQL 17 ordered replay, rollback and catalog checks remain unverified.

## Safe policy
No branch deletion, force-push, merge, retarget, production/shared Supabase write, migration execution, deployment, secret/DNS/payment change. Preserve main, development, integration and backups.


## Post-ledger refresh (2026-12-16)
- The ledger's earlier comparison was at integration SHA `170be91318aefc710859b38461ea705fb9a88795`. The evidence commits moved the integration ref to `5e8adb4f38b1d57c83add85c46ef564901dba995`; the subsequent handoff-only refresh is recorded in `docs/RECRUITOS_CONTINUOUS_HANDOFF.md`.
- Recompare after the ledger commit: integration **249 ahead / 1 behind main**, **249 ahead / 48 behind development**, **202 changed files**, merge base unchanged `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- No push workflow run returned for the ledger commit.
- PR #318 exact head: RecruitOS CI run 49548882199 passed `npm ci`, `npm test`, `npm run build`, `npm run lint`; Quality checks 49548882565 passed locked install, tests, build and lint.
- PR #316 exact head: RecruitOS CI run 49272730924 passed `npm ci`, `npm test`, `npm run build`, `npm run lint`; Quality checks 49272730933 passed locked install, tests, build and lint.
- Neither PR's green application workflows constitute SQL replay or PostgreSQL catalog evidence. Full branch comparisons remain 0/328; no unique-change consolidation claim is made.


## Candidate re-ranking — 2026-12-16

### Current coverage leader in inspected sample
- Branch: `codex/admin-integrations-ui-20261128`
- Exact head: `0bf5fd032aee55a3eaf4040517f8115931f2a1ba`
- PR: [#189 — Add owner-only Admin Integrations management UI](https://github.com/recruitosapp-collab/RecruitOS/pull/189), Open / Draft, 9 commits / 12 files, 712 additions / 31 deletions.
- Main compare: 623 ahead / 1 behind, 266 changed files; development compare: 623 ahead / 48 behind, 266 changed files.
- Main-relative diff path counts: 29 migration files, 91 test files, 78 worker-api files, 64 server files, 9 UI files.
- Stacked parents: #186 → #187 → #191 → #192 → #189. All remain open Draft; #189 depends on #192, #191, #187 and the atomic workspace persistence chain.
- Exact #189 head workflows 46110824364 and 46110824351 failed. Their jobs `verify` and `checks` exposed no steps/logs; PR text reports failure before steps. Focused isolated harness: 10/10 API-helper/no-proxy tests and 2/2 role handler tests; full repo tests/build/lint/browser E2E remain unrun. **Not stable / not merge-ready.**

### Comparison sample against #189 candidate
| Other branch | Ahead of #189 | Behind #189 | Changed files | Migration paths | Test paths |
|---|---:|---:|---:|---:|---:|
| `codex/recruitos-clean-consolidation-20261129` | 251 | 623 | 202 | 33 | 79 |
| `codex/agency-onboarding-invitations` | 135 | 623 | 45 | 3 | 13 |
| `codex/agreement-registry-worker-read-api-20261128` | 138 | 393 | 46 | 4 | 19 |
| `codex/agreement-ui-export-worker-20261128` | 170 | 393 | 55 | 5 | 23 |
| `codex/ai-billing-current-worker-integration-20261129-r1` | 398 | 623 | 151 | 19 | 59 |
| `codex/backup-restore-fix-current-integration-20261215` | 250 | 623 | 202 | 33 | 79 |
| `codex/owner-bootstrap-search-path-hardening-20261214` | 252 | 623 | 202 | 34 | 79 |
| `codex/cashfree-order-reference-hardening-20261215` | 249 | 623 | 201 | 33 | 79 |
| `codex/migration-audit-handoff-20261215-run11` | 247 | 623 | 201 | 33 | 79 |
| `codex/backup-restore-migration-fix-20261213` | 286 | 623 | 201 | 33 | 79 |

The compare endpoint's ahead/behind values establish distinct commit ancestry, not semantic equivalence. Changed-path counts are diff coverage, not unique feature counts.

### Exception groups (sampled only)
- **Critical: 4 families** — integration baseline (33 migration/79 test paths); AI billing branch (398 commits ahead of candidate, 19 migration/59 test paths); #316 owner-bootstrap security hardening; #318 backup-restore migration repair; #317 Cashfree order-reference guard. (The integration baseline is one family; the three child fixes are separate.)
- **Useful: 3 sampled families** — agency onboarding; agreement registry read; agreement export.
- **Duplicate/superseded: 1 overlapping SQL correction pair** — #315/#318 edit the same migration with overlapping fix hunks, but branch histories are different (40 vs 4 commits relative to integration base). Not safe to discard either branch.
- **Conflict/blocked: 3** — #189 is a failed-CI Draft parent stack; admin and integration candidates are sibling histories; #315/#318 compete on one migration file. Candidate-to-development is 48 commits behind.
- **Irrelevant/obsolete: 0 confirmed.**
- These are sampled change families, not final repository-wide totals.

### Coverage and decision
- Current branch names: **329**. Candidate comparisons completed: **10/328**; **318 remain**.
- No stable baseline is established. #189 is the breadth leader in this sample, but CI failed before steps and full tests/build/lint are unrun. Integration has 251 commits and 33 migration paths absent by ancestry from #189, but has no exact-head CI. #115 is smaller and has no full verification.
- No PR targeting development created. Wait for a candidate with reconciled feature/migration coverage and passing exact-head CI plus disposable PostgreSQL replay.


## Second comparison batch — 2026-12-16
Compared against #189 coverage leader:
| Other branch | Ahead | Behind | Files | Migration paths | Test paths |
|---|---:|---:|---:|---:|---:|
| `codex/ai-billing-owner-role-lock-20261129-r1` | 364 | 623 | 120 | 20 | 42 |
| `codex/ai-consent-ui-idempotency-20261128-r1` | 296 | 422 | 61 | 7 | 25 |
| `codex/ai-credit-adjustment-ui-contract-20261128-r1` | 258 | 422 | 47 | 6 | 19 |
| `codex/ai-credit-backup-export-completeness` | 175 | 623 | 54 | 4 | 17 |
| `codex/ai-credit-backup-payload-preflight-20261127` | 63 | 474 | 35 | 4 | 11 |

Candidate comparison coverage is now **15/328**; **313 remain**. The critical sampled change-family count is **5**, not 4: integration baseline, AI-billing-current-worker, #316 owner-bootstrap hardening, #318 backup-restore SQL repair, and #317 Cashfree order-reference guard. Useful sampled families: 3; overlapping #315/#318 correction pair: 1; conflict/blocked families: 3; irrelevant/obsolete confirmed: 0. These remain sample counts only, not final repository-wide exception totals.


## 2026-12-16 — third comparison batch and candidate refresh

Candidate: codex/admin-integrations-ui-20261128 @ 0bf5fd032aee55a3eaf4040517f8115931f2a1ba, [PR #189](https://github.com/recruitosapp-collab/RecruitOS/pull/189), Open/Draft. 623 ahead / 1 behind main; 623 ahead / 48 behind development; 266 changed files; merge base b714c7a6840ca05a1760b106e3437d2c2667beba.
Stack: #186 → #187 → #191 → #192 → #189, all open Draft. Exact-head workflows 46110824364 and 46110824351 failed; status API empty; push workflow lookup 0. Isolated harness 10/10 API helper/no-proxy and 2/2 owner-role handler; full npm test/build/lint/E2E not evidenced. Candidate is breadth leader in inspected sample only, not stable.

Fresh branch inventory: 329 refs (100+100+100+29; final empty page). Candidate comparisons now 25/328; 303 remain.

| Branch | Ahead | Behind | Files | Migrations | Tests |
|---|---:|---:|---:|---:|---:|
| integration | 255 | 623 | 202 | 33 | 79 |
| AI billing current-worker | 398 | 623 | 151 | 19 | 59 |
| AI billing owner-role-lock | 364 | 623 | 120 | 20 | 42 |
| backup-restore-fix-current-integration | 250 | 623 | 202 | 33 | 79 |
| backup-restore-migration-fix | 286 | 623 | 201 | 33 | 79 |
| owner-bootstrap hardening | 252 | 623 | 202 | 34 | 79 |
| Cashfree order-reference hardening | 249 | 623 | 201 | 33 | 79 |
| migration-audit-handoff | 247 | 623 | 201 | 33 | 79 |
| agency-onboarding | 135 | 623 | 45 | 3 | 13 |
| agreement-registry-read | 138 | 393 | 46 | 4 | 19 |
| agreement-export | 170 | 393 | 55 | 5 | 23 |
| AI-credit backup snapshot export | 186 | 623 | 56 | 5 | 18 |
| AI-credit DB reservations v2 | 9 | 515 | 9 | 1 | 1 |
| AI-credit DB reservations v3 | 14 | 511 | 9 | 1 | 1 |
| AI-credit DB reservations original | 11 | 531 | 9 | 1 | 1 |
| AI-credit FIFO admin adjustments | 208 | 422 | 37 | 6 | 15 |
| AI-credit ledger fail-closed | 86 | 474 | 36 | 4 | 12 |
| AI-credit ledger month validation | 210 | 422 | 39 | 6 | 16 |
| AI-credit owner-approved refunds | 274 | 623 | 64 | 4 | 24 |
| AI-credit purchased admin spend order | 269 | 623 | 65 | 5 | 23 |
| AI-credit reservation backup quiescence | 16 | 511 | 21 | 2 | 6 |

Counts are ancestry/path evidence, not semantic unique-feature counts. AI-credit branches await exact patch/PR reconciliation.

Sampled exception families: critical 5 established; useful 3; duplicate/superseded 1 overlapping SQL correction pair (#315/#318, not identical history); conflict/blocked 3; irrelevant/obsolete 0 confirmed; safe-to-clean 0 certified. These are not repository-wide totals.

#316/#317/#318 remain open Draft and target integration at stale base SHA 170be91318aefc710859b38461ea705fb9a88795; mergeable=false. Historical #316/#318 app CI passed; PostgreSQL replay/rollback/catalog checks pending. #317 exact-head CI not verified. No branch deletion, PR merge/retarget, production/shared Supabase access, migration execution, deployment or secret/DNS/payment change.


## Automation run 11 — current inventory and AI-credit comparison batch (2026-12-16)

### Fresh inventory
- Branches: **329**; pagination 100 + 100 + 100 + 29, followed by final empty page/null cursor.
- Pull requests: **319**; REST pages 100 + 100 + 100 + 19. State totals: **287 open, 32 closed, 20 merged, 12 closed-unmerged**.
- Current main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`; development SHA `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`.

### Baseline ranking
- Best coverage candidate: existing integration `codex/recruitos-clean-consolidation-20261129` @ `cef1fa228708b926e8a700dac3016818004f51f2`; 259 ahead / 1 behind main, 259 ahead / 48 behind development, 202 changed paths, common base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Full recursive tree: 289 entries, 41 SQL migrations. Exact integration SHA has zero push workflow runs; no full test/build/lint result. Coverage leader only; not stable/approved.
- #189 admin integrations candidate @ `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` is Open/Draft with actual PR diff 12 files / 9 commits and base `codex/integrations-role-catalog-worker-20261128`. Its tree has 37 SQL migrations. Workflows 46110824364 and 46110824351 failed; focused harness 10/10 + 2/2 only; full suite unverified. It is an incremental feature PR, not the product baseline.

### New comparison batch (against #189 exact SHA)
| Branch | Ahead | Behind | Paths | Migration paths | Test paths |
|---|---:|---:|---:|---:|---:|
| AI credit reservation lifecycle | 165 | 623 | 52 | 3 | 18 |
| AI credit reservation refresh | 40 | 474 | 30 | 3 | 9 |
| AI credit schema readiness gate | 266 | 623 | 63 | 4 | 23 |
| AI credit settlement invariants | 31 | 511 | 26 | 3 | 8 |
| AI credit snapshot-lock contract | 189 | 623 | 56 | 5 | 18 |
| AI credit stale-hold reconciliation | 247 | 623 | 61 | 4 | 21 |
| AI entitlements/FIFO migration stack | 354 | 623 | 118 | 19 | 41 |
| AI interview evidence summaries | 144 | 623 | 42 | 2 | 13 |

Exact heads and merge bases are recorded in `docs/RECRUITOS_CONTINUOUS_HANDOFF.md`. These metrics do not prove semantic uniqueness. Current branch comparisons: **33/328**, 295 remaining.

### Exception categories — sampled only
- Critical candidates pending dependency-aware reconciliation: AI-credit reservation lifecycle, schema readiness, settlement invariants, snapshot-lock, stale-hold, entitlements/FIFO stack, and integration's full migration baseline.
- Useful candidates: AI interview evidence summaries and reservation refresh.
- Duplicate/superseded: no new duplicate confirmed in this batch.
- Conflict/blocked: #189 failed-CI Draft; integration no exact-head CI and 48 commits behind development; divergent AI-credit refs require patch-level review.
- Irrelevant/obsolete: none confirmed. Safe-to-clean: none certified.
- Not repository-wide final counts.

### Migration and test gates
- Integration: 41 SQL files; #189: 37. Ordered filename/blob reconciliation and dependency closure still required.
- PostgreSQL 17 ordered replay, rollback, ACL/RLS/SECURITY DEFINER catalog checks remain unverified. No DB execution performed.
- #315/#318 share a migration path; do not merge both. #316/#317 are separate hardening candidates.

No branches or PRs deleted/merged/retargeted; no production/shared Supabase, deploy, migration execution, live payment or config changes.


## Automation run 13 — evidence refresh (2026-12-16 04:27 IST)

| Ledger dimension | Current verified state |
|---|---|
| Branch inventory | 329 refs; pagination 100 + 100 + 100 + 29, final cursor `MzI5` |
| Comparison baseline | Integration coverage leader; code-evidence SHA `cef1fa228708b926e8a700dac3016818004f51f2` |
| Main comparison | 262 ahead / 1 behind; 202 changed paths |
| Development comparison | 262 ahead / 48 behind; 202 changed paths |
| Migration inventory | 41 integration SQL files vs 37 on #189 (last complete recursive-tree evidence) |
| Exact latest docs commit workflow | 0 push runs returned for `7dc75142a91be47b1e18fb85d577b3a1ef69f0dc` |
| #189 CI | RecruitOS CI #46110824364 failed (`verify`); Quality checks #46110824351 failed (`checks`) |
| New semantic branch comparisons | 0 this run; previous 33/328 remains the recorded sample |
| Complete PR census | 319 remains prior complete snapshot; current open-search connector result was unsuitable for recount |

### Classification remains provisional
- **Critical:** integrated migration/application baseline; AI-credit lifecycle/FIFO/entitlement and reservation invariants; owner-bootstrap hardening #316; Cashfree order-reference guard #317; backup/restore correction alternatives #315/#318.
- **Useful:** agency onboarding, agreement registry/export and AI-interview evidence summaries, pending semantic patch review.
- **Duplicate/superseded:** #315/#318 overlap the same backup/restore migration path; they are competing corrections, not proven identical branches. Recover at most one after Migration Audit & Fix chooses the reviewed patch.
- **Conflict/blocked:** integration diverges from development by 48 commits; #189 is a narrow stacked Draft PR with failed CI; exact integration-head full CI and disposable PostgreSQL replay remain missing.
- **Irrelevant/obsolete:** none confirmed.
- **Safe-to-clean:** none certified.

No branch or PR was deleted, merged, retargeted or force-pushed. No development PR was opened because the integration candidate has not passed exact-head CI and disposable database gates. This ledger is not a claim that all 329 branch changes have been semantically reconciled.


## Automation run 14 — 2026-12-16 05:24 IST

### Current evidence
- Branch inventory remains 329 in the last complete four-page enumeration. This run refreshed pages 1–2; page 2 cursor remains available for continuation.
- PR search: 100 open results returned (connector cap; total open count not established), 32 closed results returned. No complete current PR total claimed; latest observed PR is #320.
- Integration candidate `codex/recruitos-clean-consolidation-20261129`, pinned code SHA `cef1fa228708b926e8a700dac3016818004f51f2`.
- Main compare: 264 ahead / 1 behind; 202 changed paths. Development compare: 264 ahead / 48 behind; 202 changed paths. Merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Exact pinned candidate push workflow lookup: 0 runs returned; no tests/build/lint/DB replay run in this audit.

### Newly compared exception families
| Family | Ahead | Behind | Paths | Migration paths | Test paths |
|---|---:|---:|---:|---:|---:|
| Reservation lifecycle | 165 | 264 | 52 | 3 | 18 |
| Reservation refresh | 189 | 264 | 126 | 11 | 47 |
| Schema readiness | 266 | 264 | 63 | 4 | 23 |
| Settlement invariants | 143 | 264 | 121 | 11 | 45 |
| Snapshot lock | 189 | 264 | 56 | 5 | 18 |
| Stale-hold reconciliation | 247 | 264 | 61 | 4 | 21 |
| Entitlements/FIFO | 354 | 264 | 118 | 19 | 41 |
| Backup restore current-integration fix | 4 | 18 | 3 | 1 | 0 |
| Backup restore migration fix | 40 | 18 | 2 | 1 | 0 |
| Cashfree order-reference hardening | 3 | 18 | 3 | 0 | 1 |

AI-credit refs share the integration merge base; the three later review branches share the later integration ancestor. Path overlap is not proof of equivalent implementation.

### Categories (sampled only)
- Critical: AI-credit/FIFO migration and reservation families; one reviewed backup-restore migration repair; owner-bootstrap SECURITY DEFINER hardening (#316); Cashfree order-reference guard (#317).
- Useful: interview evidence summaries, agency onboarding, agreement registry/export.
- Duplicate/superseded: #315 and #318 compete on the same backup-restore migration path; choose one after exact patch review, do not combine both.
- Conflict/blocked: 48-commit development divergence, absent exact-SHA CI, missing PostgreSQL replay/catalog proof, #189 stacked failed-CI feature.
- Irrelevant/obsolete: none newly proven. Safe-to-clean: none certified.

No source migration, app code, database, branch or PR was modified. No tests/build/lint were run in this inventory-only batch. No merge, retarget, deletion, force-push, deployment, production/shared DB access or payment/config action.


## Automation run 16 correction — migration body already represented

The entitlements/FIFO branch's `20261128120000_recruitos_data_migration_commit_reconciliation.sql` has the exact Git blob `a86ced58fe0eba4bd57ff5e3eefc7996e3c1f0e2`, identical to integration's `20261128122000_recruitos_data_migration_commit_reconciliation.sql`. Integration reserves `20261128120000` as a compatibility marker and relocates the body to `20261128122000`; it separately places the team-store audit at `20261128121000`. The branch's stale 12:00 filename must not be imported: it would reintroduce a duplicate version prefix. Classify this one migration as **duplicate/superseded**, but keep the remaining FIFO/entitlements branch under critical review (comparison: 19 migration paths, 41 test paths). Manifest 41/41 verification is only a pinned path/blob check, not SQL replay. PostgreSQL 17 ordered replay, rollback and catalog checks remain pending.

Current run 16: 329 branch names enumerated via 100+100+100+29; complete current PR inventory unavailable because search returned issue #281 for an `is:pr` query and no closed PR records. Integration ref compare: 267 ahead/1 behind main; 267 ahead/48 behind development; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Pinned code-evidence SHA `cef1fa228708b926e8a700dac3016818004f51f2` has zero push workflow runs. Five new branch comparisons are recorded in the handoff. No app tests/build/lint or database replay were run. No changes to source migrations or protected environments.

## Automation run 11 — current-head delta (2026-12-16 07:25 IST)

Candidate: codex/recruitos-clean-consolidation-20261129 @ 7271ef746c76ef576b141463873518af16069016. It is **271 ahead / 1 behind main** and **271 ahead / 48 behind development**, common base b714c7a6840ca05a1760b106e3437d2c2667beba. Recursive tree: 289 entries (not truncated), 41 SQL migrations and 94 test-related paths. Exact-head push workflow lookup: 0 runs.

| Branch | Ahead | Behind | Files | Migration paths | Test paths |
|---|---:|---:|---:|---:|---:|
| AI billing current worker | 398 | 271 | 151 | 19 | 59 |
| AI entitlements/FIFO | 354 | 271 | 118 | 19 | 41 |
| Backup restore current-integration fix | 4 | 25 | 3 | 1 | 0 |
| Cashfree order-reference hardening | 3 | 25 | 3 | 0 | 1 |
| Owner-bootstrap search-path hardening | 6 | 25 | 2 | 1 | 0 |

PR snapshot: #189 Open/Draft (9 commits, 12 files, mergeable=true; recorded CI failures 46110824364 and 46110824351); #319 and #320 Open/Draft, mergeable=false, documentation-only, stale base SHA 170be91318aefc710859b38461ea705fb9a88795. Latest observed PR #320; no complete current PR total claimed.

Sampled exceptions: critical AI-credit/FIFO, #316, one of #315/#318, #317; useful agency/agreement/interview feature families; duplicate/superseded stale FIFO migration body already represented and competing #315/#318 migration path; conflict/blocked 48-commit development divergence, failed #189 CI and stale-base Draft PRs; irrelevant/obsolete 0 confirmed; safe-to-clean 0 certified. Not repository-wide final counts.

No full tests/build/lint or PostgreSQL 17 replay ran. No development PR opened; no source recovery, merge, retarget, deletion, force-push, production/shared Supabase action, deployment or configuration/payment change.

## 2026-12-16 automation run 11 — current integration comparison

### Repository inventory
- Branches: 329 (complete pagination 100 + 100 + 100 + 29; final page empty).
- Pull requests: 319 (287 open, 32 closed; 20 merged, 12 closed unmerged); highest observed #320.
- PR #313 is now merged into the canonical integration branch (merge commit `e854cf5a5f0448aee8ad3c26fa71ecbabe345e99`), not development.

### Current comparison base
- Branch: `codex/recruitos-clean-consolidation-20261129`
- HEAD: `70e497115b661877ea428662f85c845cbcd29e52`
- Main: 273 ahead / 1 behind; 202 changed paths (33 migration paths, 79 test paths).
- Development: 273 ahead / 48 behind; same merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Candidate tree: 41 SQL migration files. Candidate exact-HEAD push workflow lookup: 0 runs.

### New targeted branch comparisons
| Branch | Ahead | Behind | Files | Migration paths | Test paths |
|---|---:|---:|---:|---:|---:|
| backup-restore-migration-fix-20261213 | 40 | 27 | 2 | 1 | 0 |
| cashfree-order-reference-hardening-20261215 | 3 | 27 | 3 | 0 | 1 |
| backup-restore-fix-current-integration-20261215 | 4 | 27 | 3 | 1 | 0 |
| migration-audit-evidence-20261215-run11 | 1 | 27 | 1 | 0 | 0 |
| migration-audit-handoff-20261215-run11 | 4 | 27 | 1 | 0 | 0 |
| ai-entitlements-and-fifo-credit-migrations-20261129-r1 | 354 | 273 | 118 | 19 | 41 |
| billing-durable-read-plan-catalogue-current-data-migration-20261201-r1 | 412 | 273 | 195 | 30 | 64 |

### Classification updates (sampled only)
- **Critical:** owner-bootstrap SECURITY DEFINER hardening (#316; fetch actual head ref before comparison); backup-restore SQL repair (choose exactly one of #315/#318); Cashfree provider-order reference guard (#317); billing durable-read catalogue branch requires full dependency review before classification/recovery.
- **Useful:** migration audit evidence/handoff PRs #319/#320 (documentation only); retain as traceability, not application feature recovery.
- **Duplicate/superseded:** #315 and #318 are competing corrections to the same backup-restore migration; not both recoverable. PR #313's owner-setup migration filename correction is already merged into integration.
- **Conflict/blocked:** candidate is 48 commits behind development; exact current integration HEAD has no push CI run; PostgreSQL replay/rollback/catalog evidence absent.
- **Irrelevant/obsolete:** none newly confirmed.
- **Safe-to-clean:** none certified.

PR #313 exact historical CI head `495e415c7a3eb4f12170aaba825f65dd934ef799` passed RecruitOS CI #47518703879 and Quality checks #47518703869. These results do not prove current candidate HEAD `70e4971...` is green. No full repository-wide semantic exception count is claimed; all 329 branch refs are enumerated but only selected branches have been compared in this run.


## Automation run 13 — exact-head and exception refresh (2026-12-16 09:24 IST)

Candidate base: `38e695be3c6849f0b03736d0858458ce7f1ed13c` on `codex/recruitos-clean-consolidation-20261129`.

### Confirmed inventory
- 329 branches (100 + 100 + 100 + 29; terminal page empty).
- 319 PRs: 287 open, 32 closed (20 merged, 12 closed unmerged).
- #313 merged into integration at `e854cf5a5f0448aee8ad3c26fa71ecbabe345e99`.

### Candidate comparisons
- Main `c2c47cbd062e3427bb21c05bebce2554c35290d6`: 276 ahead / 1 behind; 202 changed paths.
- Development `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`: 276 ahead / 48 behind; 202 changed paths.
- Merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Recursive tree: 289 entries, not truncated; 41 SQL migrations; 94 test-related paths.

### Current validation
- Current HEAD push workflows: 0 returned; combined statuses: 0.
- Full tests/build/lint and disposable PostgreSQL 17 replay/rollback/catalog checks: not run.
- Historical #313 code head `495e415c7a3eb4f12170aaba825f65dd934ef799` had successful runs 47518703879 and 47518703869; not current-head evidence.

### Critical exceptions and patch-level evidence
- #315 head `d4209575fae356381735ca8705055ed15c067765`: 40 ahead / 30 behind; 2 paths, including backup-restore migration.
- #318 head `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`: 4 ahead / 30 behind; 3 paths, same backup-restore migration. Mutually exclusive alternatives; choose at most one after disposable tests.
- #316 head `2e59266fdf3e9401da533189f8d564923d86ed2e`: 6 ahead / 30 behind; separate owner-bootstrap SECURITY DEFINER hardening migration.
- #317 head `802131ffeef1b4e88aad2e7763c0416046bc2616`: 3 ahead / 30 behind; Cashfree Worker provider-order guard and regression test.
- #320 head `19d7b0e9121fb721bbbabff78cc30f4ae67122ac`: documentation-only.
- AI entitlements/FIFO: 354 ahead / 276 behind, 118 paths (19 migrations, 41 tests).
- Billing durable-read catalogue: 412 ahead / 276 behind, 195 paths (30 migrations, 64 tests).

### Classification (sample only; not global totals)
- Critical: #316, #317, one of #315/#318, AI entitlements/FIFO, billing durable-read.
- Useful: #319/#320 audit handoffs and other feature increments pending review.
- Duplicate/superseded: #315/#318 compete on the same migration path; previously verified FIFO migration body must not be reintroduced at its stale colliding version.
- Conflict/blocked: 48-commit development divergence, missing exact-head CI, stale-base open Draft PRs, pending database validation.
- Irrelevant/obsolete: 0 newly confirmed. Safe-to-clean: 0 certified.

Do not open a development baseline PR until current-head CI and PostgreSQL gates pass. No merge, retarget, deletion, force-push, production/shared database write, deployment, secret/DNS/payment change.


## Automation run 11 — 2026-12-16 10:26 IST: fresh exact-head and PR patch ledger

### Inventory
- Branches: 329 (REST pages 100/100/100/29).
- PRs: 319 (REST pages 100/100/100/19); 287 open, 32 closed, 20 merged, 12 closed unmerged; highest #320.

### Candidate comparison anchor
- Branch: `codex/recruitos-clean-consolidation-20261129`.
- Current HEAD: `6125e541702a7af0b59739ab81fbd179c445b86e`.
- Main: 279 ahead / 1 behind; Development: 279 ahead / 48 behind; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Both comparisons list 202 changed paths. Candidate remains coverage-leading in the inspected sample only.

### Patch-level exceptions
| Class | Item | Evidence / disposition |
|---|---|---|
| Critical | Backup restore SQL | Candidate blob `2e6f692a29a40898e353e6806f6fb4fea2508118` has an unterminated creditsDelta regex and duplicated SQL tail. #315 and #318 both change this same migration; mutually exclusive. #318 has a recorded corrected source commit `69066bf7b02c930044ee79ba822b42f88b189fc8`; historical CI runs 49515949383 and 49515949588 passed on that exact commit. Still needs PostgreSQL 17 parser/replay/rollback. |
| Critical | Owner-bootstrap security | #316 head `2e59266fdf3e9401da533189f8d564923d86ed2e`; forward-only hardened migration `20261214130000_recruitos_owner_bootstrap_search_path_hardening.sql`; disposable catalog/runtime validation pending. |
| Critical | Cashfree order guard | #317 head `802131ffeef1b4e88aad2e7763c0416046bc2616`; requires missing incoming provider order reference to fail closed when stored reference exists; regression test included. Exact-head CI and webhook replay evidence not established in this run. |
| Critical | AI/FIFO + durable billing | Prior comparisons: 118 and 195 changed paths respectively. Large divergent stacks; dependency and migration review required; no wholesale merge. |
| Useful | Audit handoff docs | #318 contains migration audit evidence; documentation is not a substitute for SQL execution evidence. |
| Duplicate/superseded | #315 vs #318 | Same migration path; do not combine. Select one correction only after source review and disposable DB validation. |
| Conflict/blocked | Current baseline | 48 commits behind development; no current-head push workflow run; malformed migration; stale PR bases. |
| Irrelevant/obsolete | None confirmed | No branch certified obsolete. |

### Test evidence
- Candidate HEAD `6125e541702a7af0b59739ab81fbd179c445b86e`: push event 0 runs; pull_request event no usable run collection.
- No local app tests/build/lint or disposable PostgreSQL run in this automation execution.
- Historical corrected migration commit `69066bf7b02c930044ee79ba822b42f88b189fc8`: CI 49515949383 and Quality 49515949588 succeeded for npm ci, test, build and lint. Scope is only that exact commit.

### Final status
- No development PR created; baseline not certified.
- No unique changes claimed consolidated beyond exact source/ancestry evidence.
- No merge, retarget, deletion, force-push, database write/migration, deploy, secret/DNS/payment change.


## 2026-12-16 11:26 IST — fresh evidence update

Candidate branch `codex/recruitos-clean-consolidation-20261129`, exact HEAD `c2c47cbd062e3427bb21c05bebce2554c35290d6`. Main comparison: 282 ahead / 1 behind, 202 changed paths (35 SQL paths, 79 test/spec paths). Development comparison: 282 ahead / 48 behind. Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`.

### CI evidence
- Candidate push: RecruitOS CI **48246463881 success**; Quality checks **48246463918 success**.
- PR #318 head `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85`: CI **49548882199 success**, Quality **49548882565 success**.
- PR #317 head `802131ffeef1b4e88aad2e7763c0416046bc2616`: CI **49505350498 success**, Quality **49505350522 success**.
- No local test/build/lint or disposable PostgreSQL replay/rollback in this run.

### Exception ledger (confirmed families, not all-branch final counts)
- **Critical:** #318 backup/restore SQL repair candidate; #316 owner-bootstrap SECURITY DEFINER/search_path hardening; #317 Cashfree provider-order fail-closed guard; AI-credit/FIFO and durable billing divergent stacks requiring dependency reconciliation.
- **Useful:** migration audit/handoff documentation and non-blocking feature branches.
- **Duplicate/superseded:** #315 and #318 edit the same backup/restore migration; select one repair only.
- **Conflict/blocked:** candidate migration still contains an unterminated creditsDelta regex and duplicated SQL tail; #315/#316/#317/#318 are stale-base Draft PRs and report mergeable=false; development is 48 commits ahead of candidate.
- **Irrelevant/obsolete:** none newly proven.
- **Safe-to-clean:** none certified.

### Inventory limitations
- Branch listing fully paginated: 329 refs (100 + 100 + 100 + 29).
- PR search refresh: 100 open results (search cap) and 32 closed results. Last complete PR census remains 319 from prior run; this run did not establish a new complete all-state PR total.
- Exhaustive semantic comparison of every non-candidate branch is still outstanding; do not treat commit/path overlap as semantic equivalence.

### Decision
Keep the integration candidate as coverage leader, but do not create the development baseline PR until one backup migration repair passes disposable PostgreSQL 17 replay/rollback and full migration/security validation. No merges, retargets, ref updates, deletions, production/shared database writes, deployments, or configuration changes.


## Automation comparison batch — 2026-12-16 12:24 IST

Candidate ref: `codex/recruitos-clean-consolidation-20261129`. The GitHub compare endpoint returned 285 commits ahead / 1 behind `main` and 285 ahead / 48 behind `development`, common base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths in both. Candidate exact application SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6` has push CI: RecruitOS CI `48246463881` success; Quality checks `48246463918` success. No pull_request runs returned; no database replay/rollback.

### 20 newly compared refs

| Branch | Ahead | Behind | Changed paths | Migration paths | Test/spec paths |
|---|---:|---:|---:|---:|---:|
| `codex/ai-billing-current-worker-integration-20261129-r1` | 398 | 285 | 151 | 19 | 59 |
| `codex/ai-billing-owner-role-lock-20261129-r1` | 364 | 285 | 120 | 20 | 42 |
| `codex/ai-credit-db-reservations-2026-11-27-v3` | 126 | 285 | 109 | 9 | 40 |
| `codex/ai-credit-fifo-admin-adjustments-20261128-r1` | 409 | 285 | 147 | 14 | 56 |
| `codex/ai-credit-schema-readiness-gate` | 266 | 285 | 63 | 4 | 23 |
| `codex/ai-credit-settlement-invariants-20261127` | 143 | 285 | 121 | 11 | 45 |
| `codex/ai-credit-snapshot-lock-contract-postflight` | 189 | 285 | 56 | 5 | 18 |
| `codex/ai-credit-stale-hold-reconciliation` | 247 | 285 | 61 | 4 | 21 |
| `codex/ai-entitlements-and-fifo-credit-migrations-20261129-r1` | 354 | 285 | 118 | 19 | 41 |
| `codex/billing-durable-read-plan-catalogue-current-data-migration-20261201-r1` | 412 | 285 | 195 | 30 | 64 |
| `codex/backup-restore-migration-fix-20261213` | 40 | 39 | 2 | 1 | 0 |
| `codex/backup-restore-fix-current-integration-20261215` | 4 | 39 | 3 | 1 | 0 |
| `codex/owner-bootstrap-search-path-hardening-20261214` | 6 | 39 | 2 | 1 | 0 |
| `codex/cashfree-order-reference-hardening-20261215` | 3 | 39 | 3 | 0 | 1 |
| `codex/migration-audit-evidence-20261215-run11` | 1 | 39 | 1 | 0 | 0 |
| `codex/migration-audit-handoff-20261215-run11` | 4 | 39 | 1 | 0 | 0 |
| `codex/cloudflare-only-backend-migration-20261127` | 1 | 285 | 1 | 0 | 0 |
| `codex/core-ats-crm-on-worker-platform-20261127` | 210 | 285 | 172 | 18 | 61 |
| `codex/candidate-intake-cv-bulk-281` | 230 | 90 | 23 | 1 | 7 |
| `codex/agency-onboarding-invitations` | 135 | 285 | 45 | 3 | 13 |

Counts are GitHub compare API commit and changed-path statistics, not proof every path is semantically unique. `behind` is relative to the candidate ref.

### Exception grouping (sampled)
- **Critical:** AI billing/current Worker and owner-role locks; reservation lifecycle; FIFO admin adjustments; schema readiness; settlement invariants; snapshot-lock; stale-hold; entitlements/FIFO; durable billing catalogue; owner-bootstrap security; Cashfree order-reference guard; backup restore (choose only one correction).
- **Useful:** Core ATS/CRM Worker platform; candidate intake/CV bulk; agency onboarding; migration audit handoff docs.
- **Duplicate/superseded:** backup restore PR #315 and #318 are mutually exclusive edits to the same migration; do not merge both. Prior exact blob evidence for a stale FIFO migration body remains duplicate/superseded; retain other FIFO changes for semantic review.
- **Conflict/blocked:** multiple large divergent stacks share overlapping paths/migration histories; do not batch merge. Development remains 48 commits divergent from candidate. #316/#317/#318 remain Draft and `mergeable=false` on stale base. PostgreSQL 17 ordered replay, rollback, RLS/grants/SECURITY DEFINER catalog checks remain pending.
- **Irrelevant/obsolete:** none confirmed. **Safe-to-clean:** none certified.

The 20 comparisons are incremental progress only; all alternative branches have not yet been semantically reconciled. No branch or PR was modified, merged, deleted, force-pushed or retargeted.


## Final comparison pin — 2026-12-16 12:24 IST

Latest branch HEAD after audit docs: `cb52ed64e2a5208237f63808ee251743a0a1661a`. Fresh compare: 287 ahead / 1 behind main; 287 ahead / 48 behind development; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths. Application CI remains pinned to `c2c47cbd062e3427bb21c05bebce2554c35290d6` (RecruitOS CI `48246463881` success; Quality checks `48246463918` success). Latest documentation HEAD push run lookup: 0. The 20-branch batch above is incremental; no all-branch semantic completion claim.


## Incremental comparison ledger — 2026-12-16 13:30 IST

### Fresh inventory pin
- 329 branches (four REST pages); 319 PRs: 287 open, 20 merged, 12 closed unmerged.
- Candidate codex/recruitos-clean-consolidation-20261129 SHA 973fd086137b9c1413bd88b7f30ef74916ef8bde.
- Candidate vs main: 293 ahead / 1 behind; vs development: 293 ahead / 48 behind; 202 changed paths; merge base b714c7a6840ca05a1760b106e3437d2c2667beba.
- Tree: 289 entries, 41 SQL migrations, 94 test/spec-like paths.
- Exact candidate SHA CI: push runs 0, PR runs 0, combined status entries 0. Historical c2c47cbd... green runs 48246463881 and 48246463918 are not current-head evidence.

### Ten additional branch comparisons
| Branch | Ahead | Behind | Paths | Migrations | Tests |
|---|---:|---:|---:|---:|---:|
| admin integrations UI | 623 | 293 | 266 | 29 | 91 |
| agreement registry Worker read API | 368 | 293 | 212 | 23 | 79 |
| agreement UI/export Worker | 400 | 293 | 221 | 24 | 83 |
| AI consent UI idempotency | 497 | 293 | 167 | 15 | 66 |
| AI credit adjustment UI contract | 459 | 293 | 155 | 14 | 60 |
| AI credit backup export completeness | 175 | 293 | 54 | 4 | 17 |
| AI credit backup payload preflight | 212 | 293 | 131 | 12 | 49 |
| AI credit backup snapshot export | 186 | 293 | 56 | 5 | 18 |
| AI credit DB reservations v3 | 126 | 293 | 109 | 9 | 40 |
| AI credit ledger fail-closed | 235 | 293 | 132 | 12 | 50 |

All ten share merge base b714c7a6840ca05a1760b106e3437d2c2667beba. Ahead/behind and path counts are not proof that every listed path is unique or that every commit is unrecoverable in the candidate. The 10 comparisons are incremental; no full 328-branch semantic completion claim.

### Exception groups (current evidence)
- **Critical:** backup restore SQL correction; owner-bootstrap search_path/strict boolean hardening; Cashfree provider-order reference guard; AI credit reservation/ledger/FIFO/entitlement and billing durable-read stacks.
- **Useful:** ATS/CRM Worker, candidate intake/CV bulk, agency onboarding, agreement registry/UI/export, AI consent and interview evidence.
- **Duplicate/superseded:** #315 and #318 are competing edits to the same backup migration; retain one only after isolated DB validation. Previously identified exact identical FIFO migration blob is duplicate; other FIFO changes remain in scope.
- **Conflict/blocked:** 48 commits on development not in candidate; stale base for #318; overlapping AI/billing migration histories; exact candidate HEAD has no CI/status and no disposable PostgreSQL replay.
- **Irrelevant/obsolete:** none confirmed. **Safe-to-clean:** none certified.

No source recovery batch was applied because the reviewed backup corrections require disposable PostgreSQL validation first; #316/#317 require separate security/payment-path validation. Original refs and PRs remain intact.


## Automation turn 11 — 2026-12-16 14:26 IST (40 incremental branch comparisons)
- Complete inventory refreshed: **329 branches** (100+100+100+29; terminal cursor exhausted) and **319 PRs** (287 open, 32 closed; 20 merged and 12 closed-unmerged).
- Coverage candidate branch `codex/recruitos-clean-consolidation-20261129`, exact live HEAD `9d2adcd21ac30340a98af3594507baa936c6e05f` (documentation-only audit commit). Main `c2c47cbd062e3427bb21c05bebce2554c35290d6`; development `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`. Candidate compare: 295 ahead / 1 behind main; 295 ahead / 48 behind development; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Candidate tree inventory: 41 SQL migration files; 94 test/spec-related paths. Exact candidate HEAD has zero GitHub Actions push runs and zero combined status entries. Ancestor `973fd086137b9c1413bd88b7f30ef74916ef8bde` has one successful automatic Cloudflare Workers Build check (`153254888442`); this is not a full test/build/lint workflow. Historical main SHA `c2c47cbd...` has two successful application workflows, but does not certify candidate code.
- 40 branch comparisons completed this run: 20 AI/billing/platform/security/critical PR branches and 20 data-migration branches. Full branch-by-branch semantic accounting for 328 alternatives remains pending. Detailed per-branch ancestry, file, migration and test-path counts are recorded in `RECRUITOS_CONTINUOUS_HANDOFF.md`.
- Critical sample families: backup restore (#315/#318 competing alternatives), owner-bootstrap security (#316), Cashfree provider-order guard (#317), AI-credit/FIFO, billing durable-read, data-migration security/owner/authorization, attachment durability and source-manifest/idempotency. Useful: ATS/CRM, candidate intake, agency onboarding, agreements and AI consent. Duplicate: only the #315/#318 same-file conflict is confirmed; 0 branches certified irrelevant/obsolete; 0 safe-to-delete.
- Candidate backup restore migration remains malformed (unterminated `creditsDelta` regex and duplicate SQL tail). #318 corrected source blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`; #318 CI runs `49548882199` and `49548882565` success. #316 CI runs `49272730924`, `49272730933` success; #317 CI runs `49505350498`, `49505350522` success. These are source/application CI, not PostgreSQL replay/catalog proof. #315 and #318 remain Draft/Open, both base on stale `170be913...`; do not combine.
- No Development baseline PR created. Blockers: exact candidate CI, disposable PostgreSQL 17 replay/rollback of all 41 migrations, RLS/grants/SECURITY DEFINER catalog checks, owner revocation/tenant isolation/attachment compensation, and 48 commits of development divergence.
- No merge, branch deletion, force-push, deployment, Production/shared Supabase/Preview write, secrets/DNS/payment configuration change or live payment action. Original branches, PRs, backups and worktrees remain intact.


## Automation audit update — 2026-12-16, run 12

### Verified inventory
- Branches: **329**, complete pagination; terminal page empty.
- Pull requests: **319** complete records: **287 open**, **20 merged**, **12 closed unmerged**.

### Candidate pin and ancestry
- Branch: `codex/recruitos-clean-consolidation-20261129`
- Exact live HEAD recorded in handoff: `f06663d35d353a5a2e0e96c7fe97bf1233cfe885` (documentation-only audit commit).
- Last application-source snapshot documented: `1192888b965b090cd449bcca3796be00e8492f20`; exact push runs/statuses returned: 0/0.
- Main comparison: 298 ahead / 1 behind; Development: 298 ahead / 48 behind; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.

### Corrected classification
- **Critical:** backup restore SQL repair (PR #315/#318 are competing alternatives to one path), owner-bootstrap SECURITY DEFINER forward hardening (PR #316), Cashfree provider-order guard (PR #317), and separately reconciled AI-credit/FIFO and billing/data-migration feature families.
- **Useful:** migration/webhook audit documentation (#319/#320) and feature branches awaiting dependency review.
- **Duplicate/superseded:** one confirmed overlapping backup-migration correction path (#315/#318); do not merge both. **Do not claim duplicate migration timestamp prefixes or duplicate CREATE POLICY statements:** PR #315's latest static 41-file inventory explicitly found none. Full semantic duplication/dependency audit is still pending.
- **Conflict/blocked:** competing backup migration patches; owner-bootstrap regression requires forward-only fix; stale PR bases; missing exact-candidate CI; Development ancestry divergence.
- **Irrelevant/obsolete:** none certified.

### Exact gates and safety
- Candidate exact-SHA CI: no push run or combined status returned for documented application snapshot; no new test/build/lint execution in this run.
- PostgreSQL 17 replay/rollback, catalog ACL/RLS/FORCE RLS, owner-revocation, idempotency, tenant isolation and attachment compensation: not run.
- No complete semantic classification of all 328 alternatives yet. No branch is certified safe to delete.
- No Development PR created and no source recovery merged. All original branches, PRs, worktrees, backups and history remain intact. No database writes, deployments, payments, DNS or secret changes.

### Run 12 follow-up: exact post-audit commit and 10 targeted comparisons
- The prior run-12 entry's live-HEAD SHA was the pre-update documentation commit. Sequential handoff/ledger updates advanced the branch; the pinned application-source snapshot remains 1192888b965b090cd449bcca3796be00e8492f20 and is still the CI evidence target to verify. Exact branch-tip CI is not implied by documentation commits.
- Recomputed candidate-vs-main at post-ledger SHA e957f7179808eb47f9f3bfc666223095fdbdbe30: 301 ahead / 1 behind, 202 changed paths, merge base b714c7a6840ca05a1760b106e3437d2c2667beba. Candidate-vs-development: 301 ahead / 48 behind on the same merge base.
- Ten further automated comparisons against the post-ledger candidate SHA:
| Branch | Ahead | Behind | Files | Migration paths | Test paths |
|---|---:|---:|---:|---:|---:|
| backup-restore-migration-fix-20261213 | 40 | 55 | 2 | 1 | 0 |
| backup-restore-fix-current-integration-20261215 | 4 | 55 | 3 | 1 | 0 |
| owner-bootstrap-search-path-hardening-20261214 | 6 | 55 | 2 | 1 | 0 |
| cashfree-order-reference-hardening-20261215 | 3 | 55 | 3 | 0 | 1 |
| ai-credit-db-reservations-v3 | 126 | 301 | 109 | 9 | 40 |
| ai-credit-fifo-admin-adjustments | 409 | 301 | 147 | 14 | 56 |
| ai-entitlements-and-fifo-credit-migrations | 354 | 301 | 118 | 19 | 41 |
| billing-durable-read-plan-catalogue | 412 | 301 | 195 | 30 | 64 |
| core-ats-crm-on-worker-platform | 210 | 301 | 172 | 18 | 61 |
| ai-credit-reservation-lifecycle | 165 | 301 | 52 | 3 | 18 |
- The four short-lived review branches share merge base 170be91318aefc710859b38461ea705fb9a88795; larger feature families share b714c7a6840ca05a1760b106e3437d2c2667beba. Ahead/behind and path counts are not semantic equivalence proof.
- Total alternative branches compared cannot be certified from incremental samples alone; full 328-branch semantic ledger remains incomplete. No branch is classified irrelevant/obsolete or safe to delete.

## 2026-12-16 16:25 IST — Run 11 incremental exception ledger

- Fresh repository census: 329 branches; 319 PRs (287 open, 20 merged, 12 closed unmerged).
- Candidate exact HEAD: `a922f988b1b4c7b0546aee42d7aced82c2a11168`; source comparison snapshot `1192888b965b090cd449bcca3796be00e8492f20`.
- Main comparison: 303 ahead / 1 behind. Development: 303 ahead / 48 behind. Merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Fifteen fresh branch comparisons succeeded: `codex/admin-integrations-ui-20261128`, `codex/agency-onboarding-invitations`, `codex/agreement-registry-worker-read-api-20261128`, `codex/agreement-ui-export-worker-20261128`, `codex/ai-billing-current-worker-integration-20261129-r1`, `codex/ai-billing-owner-role-lock-20261129-r1`, `codex/ai-consent-ui-idempotency-20261128-r1`, `codex/ai-credit-adjustment-ui-contract-20261128-r1`, `codex/ai-credit-backup-export-completeness`, `codex/ai-credit-backup-payload-preflight-20261127`, `codex/ai-credit-backup-snapshot-export`, `codex/ai-credit-db-reservations-2026-11-27-v2`, `codex/ai-credit-db-reservations-2026-11-27-v3`, `codex/ai-credit-db-reservations-2026-11-27`, `codex/ai-credit-fifo-admin-adjustments-20261128-r1`.
- These are ancestry/path-level exception candidates, not yet semantically certified unique features. Do not add all changed paths as unique exceptions without patch-level review.
- Critical: backup restore SQL defect; owner-bootstrap hardening; Cashfree order-reference guard; AI credit/FIFO and billing migration stacks needing dependency audit.
- Useful: agency onboarding, agreement registry/UI, admin integrations, AI consent UI, backup export/preflight/snapshot improvements.
- Duplicate/superseded: PR #315 and #318 both modify the same backup-restore migration; keep one correction only.
- Conflict/blocked: candidate 48 commits behind development; overlapping migration stacks; current candidate head has zero workflow runs/statuses.
- Irrelevant/obsolete: 0 confirmed. Safe-to-delete: 0 certified.
- Exact candidate migration blob `2e6f692a29a40898e353e6806f6fb4fea2508118` has unterminated regex and repeated privilege/comment tail. PR #318 correction blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46` is the review candidate; its historical source CI passed, but PostgreSQL replay/rollback is pending.
- Current-head CI: 0 push runs, 0 PR runs, 0 combined status entries. No test success claimed for current head.
- Development PR: none created pending SQL and CI gates.


## 2026-12-16 17:24 IST — Run 13 delta

- Fresh complete inventory: 329 branches; 319 PRs (287 open, 20 merged, 12 closed unmerged).
- Candidate live HEAD `adb56576a1ac51898c0a8c918f1879d747ff6f1e`; Main compare 306 ahead / 1 behind; Development 306 ahead / 48 behind; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths each.
- Current candidate CI: 0 push runs, 0 pull_request runs, 0 combined status entries. No current SHA tests/build/lint certified.
- One fresh comparison: `codex/backup-restore-fix-current-integration-20261215`: 4 ahead / 60 behind, 3 changed paths including the backup restore SQL correction. Do not merge automatically.
- Candidate backup SQL blob `2e6f692a29a40898e353e6806f6fb4fea2508118` remains blocked by the unterminated creditsDelta regex and duplicated privilege/comment tail. #315/#318 compete for same path; choose one only after independent patch review and disposable PostgreSQL 17 replay/rollback.
- Critical: backup restore; owner-bootstrap hardening #316; Cashfree provider-order guard #317; AI-credit/FIFO and billing durable-read reconciliation. Useful: agency onboarding, agreement registry, admin integrations, backup export, AI consent. Duplicate/superseded: competing #315/#318 same-file corrections only. Conflict/blocked: 48-commit Development divergence, missing current candidate CI, migration dependency overlap. Irrelevant/obsolete: 0 certified. Safe-to-delete: 0 certified.
- Full semantic comparison of all 328 alternatives remains incomplete. No development PR created; no code recovery merged. No branch/PR/history deletion, force-push, deployment, database write, secret/DNS/payment change.


### Run 13 final HEAD correction
- After documentation-only updates, live candidate branch HEAD is `7f6683487589a7dcfb79a668b4acafb5080fbb8e`.
- Exact compare at that HEAD: Main 308 ahead / 1 behind; Development 308 ahead / 48 behind; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths. Push workflow runs: 0.


## Automation run 11 — incremental exception ledger update (2026-12-16)

- Fresh inventory: 329 branches and 319 PRs (287 open, 32 closed; prior full reconciliation: 20 merged, 12 closed unmerged).
- Candidate exact live HEAD: `d563e6fe3b52dd50cab74a9639825297802b5e97`; application comparison snapshot remains `1192888b965b090cd449bcca3796be00e8492f20`. Main: 312 ahead/1 behind; Development: 312 ahead/48 behind; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Exact live HEAD CI: push 0, pull_request 0, combined statuses 0. No local tests/build/lint or PostgreSQL execution performed.
- Ten new branch comparisons completed: admin integrations, agency onboarding, agreement registry Worker API, agreement UI/export, AI billing Worker, AI billing owner role, AI consent UI, AI credit adjustment UI, backup export completeness, backup payload preflight. These are divergent path/ancestry candidates; semantic unique-change status is not yet certified.
- Critical: backup restore correction (#315/#318 competing same-file fixes); owner-bootstrap SECURITY DEFINER hardening (#316); Cashfree provider-order validation (#317); AI-credit/FIFO and billing/data-migration dependency stacks.
- Useful: agency/agreement/admin integrations, ATS/CRM, AI consent and backup export/preflight features.
- Duplicate/superseded: #315/#318 only, as competing corrections to the same migration path. Conflict/blocked: Development 48 commits divergent; PR #315–#318 stale/non-mergeable; candidate CI absent; migration dependency/replay proof absent. Irrelevant/obsolete: 0 certified; safe-to-delete: 0.
- Branch census complete; full semantic comparison of all 328 alternatives and final unique-change counts remain incomplete.
- Preserve all branches, PRs, worktrees, backups and history. No merges, PR state changes, branch updates, direct main/development pushes, database writes, deployments, secret/DNS/payment changes.


## Fresh automated comparison batch — 2026-12-16 19:25 IST

- Exact candidate branch HEAD: `5870f9fb5b70b5f7ed329c0b371269c113606b5d` (documentation-only tip).
- Main: 314 ahead / 1 behind; Development: 314 ahead / 48 behind; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Exact candidate HEAD: 0 push workflow runs, 0 pull_request runs, 0 combined status entries.
- Ten comparisons added: backup restore fix (#315 family) 40 ahead/68 behind/2 paths; current integration backup fix 4/68/3; owner-bootstrap hardening 6/68/2; Cashfree order guard 3/68/3; AI DB reservations v3 126/314/109 (9 migration, 40 test paths); AI FIFO admin adjustments 409/314/147 (14 migration, 56 test paths); AI entitlements/FIFO 354/314/118 (19 migration, 41 test paths); billing durable-read 412/314/195 (30 migration, 64 test paths); core ATS/CRM Worker 210/314/172 (18 migration, 61 test paths); agency onboarding 135/314/45 (3 migration, 13 test paths).
- Critical: backup restore SQL correction; owner-bootstrap SECURITY DEFINER search_path/strict-boolean correction; Cashfree stored provider-order fail-closed guard; AI credit/FIFO and billing/data-migration stacks requiring dependency-aware reconciliation.
- Useful: ATS/CRM, agency onboarding, agreement/admin integrations, candidate intake, AI consent, backup export/preflight.
- Duplicate/superseded: only competing #315/#318 edits to the same backup migration are confirmed; preserve both source PRs, select at most one after isolated validation.
- Conflict/blocked: development is 48 commits divergent; correction PR branches have separate merge base `170be913...`; current candidate has no exact-SHA CI; PostgreSQL 17 replay/rollback and RLS/grants/SECURITY DEFINER catalog proof absent.
- Irrelevant/obsolete: none certified. Safe-to-delete: none.
- Branch inventory pagination complete: 329 (100+100+100+29). PR search this run returned 100 open results (search cap) and 32 closed; retain last complete 319 census (287 open, 20 merged, 12 closed-unmerged) as prior verified inventory, not a fresh complete open-record fetch.
- Full semantic classification of all 328 alternatives remains incomplete; this batch is ten comparisons, not full consolidation.
- No PR/source recovery created, no merge, branch update/deletion, force-push, database write, deployment, payment, DNS or secret changes.


## Automation run 11 — live-ref refresh and AI-credit exception batch (2026-12-16)

### Candidate and inventory
- Branch census freshly completed: **329** (100 + 100 + 100 + 29). Candidate branch `codex/recruitos-clean-consolidation-20261129` resolves to exact live HEAD `dc8a1b3cd774802898c1f92896c53d6eddbaadf4`; this commit is documentation-only.
- Candidate vs main: 319 ahead / 1 behind; vs development: 319 ahead / 48 behind; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths in each comparison.
- Current exact-head workflow evidence: 0 push runs, 0 pull_request runs, 0 combined statuses. No test/build/lint or PostgreSQL execution is claimed.
- PR search returned 100 open results (capped) and 32 closed. Last complete PR census remains 319 total: 287 open, 20 merged, 12 closed unmerged; not freshly re-enumerated completely.

### Ten additional compare results (candidate SHA above)
| Branch | Ahead / behind | Changed paths | Migration paths | Test/spec paths |
|---|---:|---:|---:|---:|
| ai-credit-owner-approved-refunds | 274 / 319 | 64 | 4 | 24 |
| ai-credit-purchased-admin-spend-order | 269 / 319 | 65 | 5 | 23 |
| ai-credit-reservation-backup-quiescence | 128 / 319 | 116 | 10 | 43 |
| ai-credit-reservation-lifecycle | 165 / 319 | 52 | 3 | 18 |
| ai-credit-reservation-refresh | 189 / 319 | 126 | 11 | 47 |
| ai-credit-schema-readiness-gate | 266 / 319 | 63 | 4 | 23 |
| ai-credit-settlement-invariants | 143 / 319 | 121 | 11 | 45 |
| ai-credit-snapshot-lock-postflight | 189 / 319 | 56 | 5 | 18 |
| ai-credit-stale-hold-reconciliation | 247 / 319 | 61 | 4 | 21 |
| billing-durable-read-projection | 45 / 124 | 8 | 1 | 3 |

- First nine branches share merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; billing projection has separate merge base `cd1b014badfa050fdf91e8ed2acec613d41e069b`.
- Treat these as dependency-related exception families, not nine independent merge candidates. Compare actual patches and migration dependencies before classifying unique behavior.

### Migration audit correction (supersedes earlier false-positive note)
- Latest PR #320 audit comment identifies a real duplicate migration version prefix `20261130100000` in the recorded canonical tree:
  - `20261130100000_recruitos_ai_entitlement_period_fail_closed.sql` — blob `9eb9ae1fd21ae42f85f4ae78643a7020677b2d5c`.
  - `20261130100000_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql` — blob `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a`.
- Do not renumber either migration until dependency ordering and the applied migration ledger are reconciled. This explicitly supersedes the earlier claim that the duplicate version prefix was absent.
- Backup/restore migration remains malformed at recorded candidate blob `2e6f692a29a40898e353e6806f6fb4fea2508118`; correction branches #315/#318 are competing same-file fixes. PostgreSQL 17 replay/rollback and catalog ACL/RLS checks are still pending.
- Owner-bootstrap search_path/strict-boolean hardening and Cashfree provider-order fail-closed checks remain separate critical exceptions.

### Classification
- Critical: backup restore; duplicate migration-version ordering; owner-bootstrap security; Cashfree order binding; AI-credit reservation/FIFO/settlement/owner-refund stack; billing durable-read.
- Useful: backup quiescence, schema readiness, snapshot lock, reservation lifecycle increments pending semantic deduplication.
- Duplicate/superseded: #315/#318 same migration-path alternatives only.
- Conflict/blocked: development 48 commits divergent; AI-credit stack overlapping migration histories; billing projection separate base; no current candidate CI; no disposable PostgreSQL evidence.
- Irrelevant/obsolete: none newly certified. Safe-to-delete: none.
- Total comparisons in this batch: 10. Full semantic accounting of all 328 alternatives remains incomplete.


## 2026-12-16 automation run 12 — live inventory, exact HEAD and 15 more comparisons

### Repository inventory
- Branch search cursor pagination completed: 100 + 100 + 100 + 29 = **329 branches**; final cursor was `MzI5` and returned 29 on page 4.
- Fresh PR search returned 100 open results (search cap) and 32 closed results. The previous complete PR census remains 319 (287 open, 20 merged, 12 closed-unmerged), but a new complete PR inventory was **not** obtained in this run; do not label the 319 figure as freshly reverified.
- Repository is public, default branch `main`; connected GitHub account has admin/maintain/push permissions.

### Candidate and ancestry
- Candidate: `codex/recruitos-clean-consolidation-20261129`.
- Exact live branch HEAD: `f06e5d31f066a094aac25a3416d7e74c37699112` (commit message: `docs: record fresh baseline and migration audit run 11`, 2026-12-16T15:56:34Z). Documentation-only update relative to the application source snapshot.
- Compare against `main`: 322 ahead / 1 behind; merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Compare against `development`: 322 ahead / 48 behind; same merge base; 202 changed paths.
- Candidate recursive Git tree at tree SHA `65477ecd76d671b88dcdd40c6bc3bb7a34ac0f23`: 289 entries, 41 SQL migration files, 95 test/spec-named paths. The main comparison contains 33 changed migration paths and 79 changed test/spec paths; these are different measures from total tree inventory.

### Exact CI/test evidence
- For exact live HEAD `f06e5d31f066a094aac25a3416d7e74c37699112`: push workflow runs = 0; pull_request workflow runs = 0; combined status entries = 0.
- No local tests, build, lint, SQL parser, disposable PostgreSQL 17 replay, rollback/replay, RLS/ACL catalog inspection, tenant-isolation or failure-injection test ran in this run.
- Historical PR #315 CI success belongs to its own head, not this candidate. PR #318/#316/#317 remain open Draft and mergeable=false; none is treated as candidate CI evidence.

### 15 new branch comparisons against candidate
All 15 share merge base `b714c7a6840ca05a1760b106e3437d2c2667beba` and are 322 commits behind candidate; ahead counts below are branch-specific ancestry counts, not unique feature counts.
| Branch | Ahead | Changed paths | Migration paths | Test/spec paths |
|---|---:|---:|---:|---:|
| admin-integrations-ui | 623 | 266 | 29 | 91 |
| agency-onboarding-invitations | 135 | 45 | 3 | 13 |
| agreement-registry-worker-read-api | 368 | 212 | 23 | 79 |
| agreement-ui-export-worker | 400 | 221 | 24 | 83 |
| AI billing current Worker | 398 | 151 | 19 | 59 |
| AI billing owner role | 364 | 120 | 20 | 42 |
| AI consent UI idempotency | 497 | 167 | 15 | 66 |
| AI credit adjustment UI contract | 459 | 155 | 14 | 60 |
| AI backup export completeness | 175 | 54 | 4 | 17 |
| AI backup payload preflight | 212 | 131 | 12 | 49 |
| AI backup snapshot export | 186 | 56 | 5 | 18 |
| AI DB reservations v2 | 117 | 107 | 9 | 39 |
| AI DB reservations v3 | 126 | 109 | 9 | 40 |
| AI DB reservations original | 103 | 96 | 6 | 34 |
| AI FIFO admin adjustments | 409 | 147 | 14 | 56 |

### Exception classification for this comparison batch
- Critical review families: 6 (AI billing current/owner role, consent idempotency, credit adjustment, reservation stack, FIFO adjustments). Treat overlapping reservation/credit branches as dependency families, not independent merge candidates.
- Useful review families: 7 (admin integrations, agency onboarding, agreement registry, agreement UI/export, backup export completeness, payload preflight, snapshot export).
- Duplicate/superseded: 0 newly proven by exact patch equivalence in this batch.
- Conflict/blocked: 2 overlap clusters requiring semantic patch and migration-order reconciliation (AI credit/reservation/FIFO; agreement/admin integration overlap).
- Irrelevant/obsolete: 0 certified.
- These are 15 sampled branches only; 313 other alternatives still require comparison and semantic accounting. Do not call this the final repository-wide exception total.

### Migration and PR coordination
- Current candidate tree enumeration confirms 41 SQL migration files. Do not conflate that total with 33 changed migration paths in the main comparison.
- Backup/restore migration remains malformed in candidate source: unterminated `creditsDelta` regex and duplicated SQL tail. PR #315 and #318 are competing same-file corrections; #318 proposes JSON numeric/integer/range checks, but its own description still requires disposable PostgreSQL 17 replay, rollback, ACL/RLS catalog review and attachment compensation tests.
- PR #316 is a separate forward-only owner-bootstrap SECURITY DEFINER/search_path and strict JSON boolean hardening migration; replay/catalog/idempotency/caller-compatibility tests pending.
- PR #317 is a separate Cashfree provider-order fail-closed guard with a regression test; local Node/PostgreSQL tests not run. Its Cloudflare preview bot comment is not a production deployment authorization or application test proof.
- PR #320 is documentation-only migration/webhook audit handoff. Its latest PR body records backup defect and says full semantic/dependency audit and PostgreSQL replay remain pending. The alleged duplicate migration prefix needs current full-tree verification before renumbering; no renumbering performed.

### PR inventory limitation and integration decision
- Open PR search returned 100 results (cap); closed search returned 32. Previous complete census 319 (287 open, 20 merged, 12 closed-unmerged) is retained as last complete census, not fresh complete evidence.
- No existing PR targets development from this candidate. No baseline PR was created because exact-head CI is absent, candidate is 48 commits behind/deviant from development, backup SQL is malformed, and database replay/catalog evidence is missing.
- No branch/PR merge, ref update, deletion, force-push, deployment, database write, Preview/Production/shared Supabase access, payment, DNS or secret mutation occurred.


### Run 12 PR inventory correction — complete REST pagination
A direct GitHub REST `pulls?state=all&per_page=100&page=N` enumeration was completed after the capped search query. This supersedes the search-cap limitation recorded earlier in the run 12 section.

| REST page | Records | Open | Closed | Merged |
|---|---:|---:|---:|---:|
| 1 | 100 | 90 | 10 | 4 |
| 2 | 100 | 99 | 1 | 0 |
| 3 | 100 | 96 | 4 | 0 |
| 4 | 19 | 2 | 17 | 16 |
| **Total** | **319** | **287** | **32** | **20** |

Of the 32 closed PRs, 20 are merged and 12 closed without merge. This is a fresh complete PR census, not a historical estimate.


### Run 12 migration filename audit correction — current candidate tree
A recursive tree read of exact application tree `65477ecd76d671b88dcdd40c6bc3bb7a34ac0f23` returned all 289 entries (not truncated). It contains **41 SQL migration files**, all 41 with 14-digit timestamp prefixes, and **zero duplicate timestamp groups**. This directly verifies filename-prefix uniqueness for this exact tree and supersedes the earlier provisional duplicate-version concern. It does not establish SQL dependency correctness, applied-ledger reconciliation, parseability, replay, rollback, or catalog security. Keep the separate malformed backup/restore SQL and owner-bootstrap hardening findings open.


## Automation run 11 — live comparison ledger (2026-12-16)

- Live candidate: `codex/recruitos-clean-consolidation-20261129` @ `b2ece99c1f4bb6717eab0eea1aa926a0fc25d95a`.
- Live inventory: 329 branches; 319 PRs (287 open, 20 merged, 12 closed-unmerged).
- Candidate vs main: 329 ahead / 1 behind. Candidate vs development: 329 ahead / 48 behind. Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Candidate exact-head workflow runs: push 0; pull_request 0. No local tests or PostgreSQL replay run.
- **Coverage accounting:** 16/328 alternative branches compared this run; 312 remain. Do not describe this ledger as complete.

### Sampled unique-change review families
- **Critical review:** AI billing current Worker; AI billing owner-role; AI consent idempotency; AI credit adjustment; reservation v2/v3/original; FIFO admin adjustments; ledger fail-closed. These are related dependency stacks, not independent merge candidates.
- **Useful review:** agency onboarding; agreement registry; backup export completeness; backup payload preflight; backup snapshot export; admin integrations (large cross-cutting feature set requiring finer semantic split).
- **Duplicate/superseded:** none newly proven by exact patch equivalence in the 16-branch sample. The separate #315/#318 same-file backup SQL correction conflict remains.
- **Conflict/blocked:** AI reservation/credit/FIFO migration overlap; admin/agreement cross-cutting overlap. Require patch-level and migration dependency reconciliation.
- **Irrelevant/obsolete:** none certified.

These labels are triage signals derived from changed paths and feature families; they are not a proof that every file is unique or that all branches have been accounted for. GitHub Compare responses show each sampled feature branch diverges from the candidate (candidate is 329 commits ahead in the comparison's behind count); common merge base is the same foundation commit. No code was recovered or merged in this run.

### Migration source reconciliation
- Exact candidate recursive tree: 289 entries, 41 SQL migrations, 0 missing 14-digit filename prefixes, 0 duplicate timestamp prefixes.
- This filename audit does not prove SQL parseability, migration dependency closure, source-manifest hash parity, applied-ledger reconciliation, rollback, RLS/ACL correctness or runtime safety.
- Backup restore defect, owner-bootstrap security hardening and Cashfree provider-order guard remain critical independent review items; #315/#318 are competing corrections to one migration file.

### Remaining work
- Compare the remaining 312 branches against the exact candidate SHA.
- For every branch, classify unique code/migration changes by patch/content equivalence, not only filename overlap or commit count.
- Re-pin and verify the 41-file migration manifest at candidate SHA; perform disposable PostgreSQL 17 replay/rollback and catalog checks before any development integration PR.


### Run 11 continuation — eight further branch comparisons and final live ref
- Additional comparisons completed: 8 (branches: AI credit ledger month validation, owner-approved refunds, purchased/admin spend order, reservation backup quiescence, reservation lifecycle, reservation refresh, schema readiness gate, settlement invariants). Each is diverged from candidate with common merge base `b714c7a...`; file/migration/test path counts respectively: 149/14/57, 64/4/24, 65/5/23, 116/10/43, 52/3/18, 126/11/47, 63/4/23, 121/11/45.
- Cumulative automated branch comparisons this run: **24/328**; **304 alternatives remain**. Comparisons are ancestry/path inventories, not yet semantic proof of unique changes.
- Documentation updates moved candidate branch tip after the earlier snapshot. Final live branch tip must be read from the branch ref; this continuation's final audit-doc update is on the candidate branch. The application tree remains unchanged by documentation-only commits.

- Cumulative sample for run 11: 24/328 alternatives compared; 304 remain. The added eight branches extend the AI-credit/reservation dependency family; no automatic merge/recovery performed.


## Scheduled automation run — 2026-12-16 23:26 IST (40-branch comparison batch)

Candidate pinned at `b0257d2183909a2d6ab809418d8c4b0e500ac07e`; all results below compare branch HEAD against that commit. Ahead/behind counts are ancestry counts and must not be compared as completeness scores across different merge bases.

| Branch | Ahead | Behind | Merge base | Changed paths | Migration paths | Test/spec paths |
|---|---:|---:|---|---:|---:|---:|
| core-candidate-consent-ledger-atomic | 86 | 333 | b714c7a | 21 | 1 | 6 |
| core-candidate-cv-retention-api-guard | 43 | 333 | b714c7a | 16 | 0 | 3 |
| core-candidate-document-ledger | 225 | 333 | b714c7a | 47 | 3 | 14 |
| core-candidate-profile-relational-ledger | 141 | 333 | b714c7a | 37 | 2 | 11 |
| core-candidate-registry-owner-filters | 183 | 333 | b714c7a | 43 | 3 | 14 |
| core-candidate-registry-paginated-read | 175 | 333 | b714c7a | 43 | 3 | 14 |
| core-candidate-registry-relational | 1355 | 523 | 49da3a2 | 180 | 27 | 49 |
| core-candidate-retention-owner-guard | 147 | 333 | b714c7a | 37 | 2 | 11 |
| core-candidate-submission-pipeline-atomic | 117 | 333 | b714c7a | 28 | 1 | 8 |
| core-client-crm-relational-ledger | 1161 | 523 | 49da3a2 | 148 | 24 | 36 |
| core-collection-followup-event-log | 965 | 523 | 49da3a2 | 118 | 21 | 28 |
| core-collection-receipt-audit-lifecycle | 941 | 523 | 49da3a2 | 113 | 21 | 26 |
| core-interview-consent-conflict-guards | 116 | 333 | b714c7a | 20 | 0 | 5 |
| core-interview-lifecycle-validation | 874 | 523 | 49da3a2 | 105 | 21 | 23 |
| core-interview-relational-atomic | 133 | 333 | b714c7a | 32 | 2 | 10 |
| core-interview-scheduling-audit | 104 | 333 | b714c7a | 20 | 0 | 5 |
| core-issued-invoice-integrity-guard | 1082 | 523 | 49da3a2 | 130 | 23 | 31 |
| core-offer-document-completion-guard | 912 | 523 | 49da3a2 | 111 | 21 | 25 |
| core-offer-document-lifecycle | 75 | 333 | b714c7a | 21 | 0 | 6 |
| core-payment-allocation-atomic-ledger | 1069 | 523 | 49da3a2 | 130 | 23 | 31 |
| core-placement-guarantee-relational-atomic | 172 | 333 | b714c7a | 38 | 3 | 14 |
| core-placement-lifecycle-validation | 835 | 523 | 49da3a2 | 101 | 21 | 21 |
| core-recruiter-incentive-ledger-atomic | 228 | 333 | b714c7a | 47 | 4 | 19 |
| core-recruiter-incentive-validation | 818 | 523 | 49da3a2 | 99 | 21 | 20 |
| core-registry-search-path-hardening | 1300 | 523 | 49da3a2 | 174 | 27 | 46 |
| core-replacement-guarantee-lifecycle | 33 | 333 | b714c7a | 14 | 0 | 2 |
| core-reporting-regressions | 8 | 138 | cd1b014 | 6 | 0 | 3 |
| core-requirement-registry-relational-ledger | 1279 | 523 | 49da3a2 | 170 | 26 | 45 |
| core-split-payment-allocations | 959 | 523 | 49da3a2 | 116 | 21 | 27 |
| core-vendor-invoice-document-lock | 309 | 333 | b714c7a | 59 | 6 | 25 |
| core-vendor-payout-atomic-ledger | 287 | 335 | b714c7a | 55 | 5 | 23 |
| core-vendor-payout-ledger-reconciliation | 931 | 525 | 49da3a2 | 114 | 21 | 26 |
| core-vendor-payout-payment-ledger | 1005 | 525 | 49da3a2 | 120 | 21 | 29 |
| core-vendor-payout-tax-reconciliation | 983 | 525 | 49da3a2 | 119 | 21 | 28 |
| credit-note-net-gross-tax-reconciliation | 1097 | 525 | 49da3a2 | 133 | 23 | 31 |
| data-migration-active-owner-membership-guard | 321 | 335 | b714c7a | 100 | 11 | 34 |
| data-migration-ambiguous-commit-recovery | 703 | 335 | b714c7a | 280 | 31 | 97 |
| data-migration-atomic-attachments-current-api | 341 | 335 | b714c7a | 106 | 13 | 37 |
| data-migration-atomic-owner-rpc-guard | 346 | 335 | b714c7a | 108 | 13 | 35 |
| data-migration-attachment-preview-authorization | 701 | 335 | b714c7a | 280 | 31 | 97 |

### Sample classification (not repository-wide final counts)
- Critical review: candidate consent/retention; registry search-path hardening; payment allocation, vendor payout, issued-invoice and credit-note integrity; data-migration owner guard, ambiguous-commit recovery, atomic attachment and preview authorization.
- Useful review: interview consent/scheduling/lifecycle, offer lifecycle/completion, placement/replacement guarantees, recruiter incentive, client CRM, collection event/receipt audit, vendor document lock.
- Duplicate/superseded: no exact patch-equivalence pair proven in this batch.
- Conflict/blocked: three ancestry clusters (b714c7a, 49da3a2, cd1b014) and shared migration dependencies; semantic patch matching required.
- Irrelevant/obsolete: none certified.
- 40 comparisons added to the prior 24; cumulative 64/328 alternatives compared, 264 remaining. No code recovery or merge performed.


### Final application snapshot note
- The 40-branch batch was compared to application snapshot `b0257d2183909a2d6ab809418d8c4b0e500ac07e`. The handoff/ledger commits added after the batch contain documentation only; no application paths or migration files changed.
- Draft baseline PR: https://github.com/recruitosapp-collab/RecruitOS/pull/321 (target `development`; remain Draft; not mergeable at last check).


## Automation run 11 supplement — 2026-12-17 00:31 IST

### Exact baseline pin
- Candidate: `codex/recruitos-clean-consolidation-20261129` @ `425a3397f3cef276059bf02ea40228c238d66e42` (confirmed by open Draft PR #321).
- PR #321 targets `development`, base SHA `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`, 339 commits / 202 changed files; GitHub mergeable=false.
- Exact compare: main 339 ahead / 1 behind; development 339 ahead / 48 behind; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Exact-head workflows: push 0; pull_request 0; combined statuses 0. No tests/build/lint or PostgreSQL replay run.

### New comparison batch (10 branches)
| Branch | Ahead / behind | Changed paths | SQL paths | Test paths | Triage |
|---|---:|---:|---:|---:|---|
| billing invoice/refund registry | 401 / 339 | 190 | 29 | 62 | Critical |
| Cashfree payment verification | 9 / 339 | 6 | 0 | 2 | Critical |
| Cloudflare-only backend migration | 1 / 339 | 1 | 0 | 0 | Useful / inspect |
| Core ATS/CRM consolidation | 147 / 339 | 131 | 14 | 44 | Critical / dependency review |
| Client inactive-status edit | 4 / 144 | 3 | 0 | 1 | Useful |
| Collections issued-invoice guard | 6 / 144 | 5 | 0 | 2 | Useful / billing dependency |
| Concurrent tenant-store session isolation v2 | 4 / 339 | 4 | 0 | 2 | Critical security review |
| Candidate registry pipeline reconciliation | 206 / 339 | 158 | 18 | 56 | Critical / dependency review |
| Billing PostgreSQL verification bootstrap | 1 / 339 | 1 | 0 | 0 | Useful / inspect |
| Atomic vendor-partner session revocation | 839 / 529 | 111 | 25 | 21 | Critical security review |

Merge bases: first four, #7–#9 use `b714c7a...`; client inactive-status and collections issued-invoice use `cd1b014...`; atomic vendor-partner revocation uses `49da3a2...`. Do not rank raw ahead counts across different merge bases.

### Current cumulative coverage and categories
- Automated comparisons recorded: **74/328 alternatives**; **254 remain**. This count is path/ancestry comparisons, not semantic unique-change accounting.
- Critical sampled families: billing invoice/refund registry, Cashfree verification, Core ATS/CRM, tenant session isolation, candidate registry pipeline, atomic vendor-partner revocation, plus previously recorded backup/owner-bootstrap/AI-credit/data-migration families.
- Useful sampled families: client inactive status, issued-invoice guard, Cloudflare-only backend migration, billing verification bootstrap.
- Duplicate/superseded: 0 newly proven by exact patch equivalence in this batch.
- Conflict/blocked: three ancestry clusters (`b714c7a`, `cd1b014`, `49da3a2`), overlapping billing/registry/vendor migration stacks, 48 commits of development divergence, absent exact-head CI.
- Irrelevant/obsolete: 0 certified. No branch is certified safe to delete.

### PR inventory caveat
- Branch pagination freshly confirmed 329 refs (100 + 100 + 100 + 29; terminal empty page).
- The current PR search action returned only 100 open results and did not expose full REST pagination. Last complete PR census remains 319 (287 open, 20 merged, 12 closed-unmerged); not freshly reverified in this run.

### Migration gates and safety
- Keep backup migration corrections #315/#318 as competing changes; select at most one after disposable PostgreSQL 17 replay/rollback and ACL/RLS review.
- #316 owner-bootstrap SECURITY DEFINER/search_path and strict-boolean hardening; #317 Cashfree provider-order matching remain independent critical items.
- No migration rename/reorder/execution, database access/write, deployment, merge, branch deletion, force-push, DNS/secret/payment change performed.


## Scheduled audit continuation — 2026-12-17 01:26 IST

- Fresh branch enumeration confirmed 329 refs. PR search returned 100 open (search cap) and 32 closed; last complete REST census remains 319 (287 open, 20 merged, 12 closed-unmerged), not newly fully paginated this run.
- PR #321 remains open/Draft; pinned head in its current indexed body: `425a3397f3cef276059bf02ea40228c238d66e42`. Keep Draft. https://github.com/recruitosapp-collab/RecruitOS/pull/321
- Fresh candidate-to-development compare: 344 ahead / 48 behind, common base `b714c7a6840ca05a1760b106e3437d2c2667beba`, 202 changed paths. Main comparison from last complete recorded run: 341 ahead / 1 behind; should be refreshed alongside development before any PR update.
- Pinned-head CI: push 0 runs; pull_request 0 runs; combined statuses 0. No fresh tests/build/lint or SQL replay.
- No additional branch comparisons were safely completed in this run; comparison progress remains 74/328, 254 outstanding. A branch-listing call returned names only; a subsequent multi-call batch exceeded the execution call budget before yielding comparison evidence.
- Categories remain provisional: critical (backup restore, owner-bootstrap, Cashfree, billing/AI-credit/FIFO/reservation, tenant/session and data-migration security); useful (ATS/CRM, agency, agreement, interview/offer/placement, vendor/accounting and backup export); duplicate/superseded (#315/#318 same-file competing correction); conflict/blocked (development divergence, ancestry/migration overlap, absent current-head CI); irrelevant/obsolete 0 certified.
- No unique changes recovered, no merge, no force-push, no branch deletion, no database write, deployment, payment, DNS or secret change.


## Automation run 11 supplement — 2026-12-17 02:24 IST

- Fresh inventory: 329 branches; 320 PRs (288 open, 20 merged, 12 closed-unmerged). Complete branch pagination reached terminal empty cursor; PR listing returned 320.
- Candidate/PR #321 actual live head: `818470bdd4cb9c9863ae09b5c7f22f5f4bf73e45`, branch `codex/recruitos-clean-consolidation-20261129`, Draft/Open, base `development`, mergeable=false. Corrected stale PR body. Application comparison snapshot `b0257d2183909a2d6ab809418d8c4b0e500ac07e`.
- Exact comparisons: main 346 ahead / 1 behind; development 346 ahead / 48 behind; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Exact-head CI for `818470...`: push 0, pull_request 0, combined statuses 0. No new application tests/build/lint or PostgreSQL validation.
- New comparisons (12): candidate consent ledger atomic (86 ahead/21 paths); CV retention API guard (43/16); candidate document ledger (225/47); profile relational ledger (141/37); registry owner filters (183/43); registry paginated read (175/43); registry relational (1355/180; merge base `49da3a2...`); retention owner guard (147/37); submission pipeline atomic (117/28); client CRM relational ledger (1161/148); collection follow-up event log (965/118); collection receipt audit lifecycle (941/113). Other 11 use merge base `b714c7a...`.
- Cumulative ancestry/path comparisons: 86/328; 242 remain. Do not equate changed paths with unique unrepresented changes. Semantic classification incomplete.
- Critical review: candidate consent/document/registry/retention, submission pipeline, CRM, receipt audit, plus backup restore, owner-bootstrap, Cashfree, billing/AI-credit/FIFO, data migration and tenant/session security. Useful: CV retention guard, profile/paginated registry, collection follow-up audit. Conflict/blocked: 48 development commits, separate registry ancestry, overlapping migration dependencies, absent exact-head CI. Duplicate/superseded: #315/#318 same backup migration; choose one only after source/patch/replay review. Irrelevant/obsolete: 0 certified.
- PR #321 remains Draft; no code recovery or merge. No direct target push, force-push, deletion, database access/write, deployment, payment, DNS or secret changes.


## Automation run 11 — 2026-12-17 03:24 IST

Comparison progress is now 98/328 alternatives (29.9%); 230 remain. Fresh branch inventory is 329. Fresh PR inventory is 320 total: 288 open, 32 closed (20 merged, 12 closed unmerged).

Candidate: `codex/recruitos-clean-consolidation-20261129`; PR #321 remains Draft/Open against development, 350 commits, 202 changed files, mergeable=false. Candidate vs main: 350 ahead/1 behind; vs development: 350 ahead/48 behind; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`.

New 12-branch batch: ai-interview-evidence-summaries (42 files/2 migrations/13 tests); ai-resume-candidate-import-review (15/0/5); ai-resume-pdf-docx-extraction (8/0/2); ai-resume-profile-evidence-validation (11/0/3); ai-worker-legacy-fallback-guard (210/22/73); api-rate-limit-recovery (7/0/2, distinct merge base); atomic-backup-ai-ledger-import (51/3/16); atomic-cv-retention-audit (13/1/3); atomic-settings-store-audit (241/25/84); atomic-team-store-audit (233/24/81); atomic-vendor-partner-session-revocation (111/25/23, distinct merge base); atomic-workspace-store-audit (246/26/85). Counts are GitHub Compare API changed-path totals, not unique semantic changes.

Classification for inspected sample only: Critical review—atomic team/workspace/settings security and persistence, AI billing/ledger/backup, vendor session revocation, interview evidence. Useful—resume import/extraction/profile validation and CV retention. Duplicate/superseded—no new exact equivalence proven. Conflict/blocked—distinct merge bases for API rate-limit and vendor session branch; overlapping migration-heavy atomic store stacks; 48 development-only commits. Irrelevant/obsolete—none newly certified.

Exact SHA checked this run (PR body head `0b56d3debc33258b73fb0948f10be3c079b5d19c`): push workflow runs 0; pull_request workflow runs 0; combined statuses 0. No fresh tests/build/lint or PostgreSQL replay/rollback.

Migration blockers unchanged: backup migration malformed creditsDelta regex/duplicated tail (#315 vs #318, choose one only); owner-bootstrap SECURITY DEFINER search_path and boolean validation (#316); Cashfree provider-order fail-closed guard (#317). PostgreSQL 17 replay, rollback, RLS/ACL/catalog validation and dependency closure remain pending. No database/deployment/configuration actions.


## Automation run 11 — 2026-12-17 04:31 IST

- Branch census corrected to 330 (100 + 100 + 100 + 30 + terminal empty page); PR census 320 (288 open, 20 merged, 12 closed-unmerged).
- Candidate exact PR head at comparison: 5ac174ea81d0e1420f6c5d444bdaa41bb90e4ac4; main 354 ahead/1 behind, development 354 ahead/48 behind; common merge base b714c7a6840ca05a1760b106e3437d2c2667beba; 202 changed paths.
- Exact tree: 289 entries, 41 timestamped SQL migrations, no duplicate prefixes, 94 test/spec paths. Exact-head push runs 0; pull_request runs 0. No full tests/build/lint or PostgreSQL replay/rollback.
- Eight new branch comparisons recorded in continuous handoff: backup export quiescence (244 ahead/182 paths/19 migrations/63 tests); backup compensation (143/108/8/40); backup route fail-closed (132/108/8/40); billing entitlement guard (12/5/0/1); billing invoice/payment registry (32/20/2/5); Cashfree verification (9/6/0/2); tenant isolation foundation (804/96/21/19, distinct merge base 49da3a2...); worker no-fallback rollback (117/38/2/12).
- Cumulative comparison ledger 106/329 alternatives (32.2%); 223 remain. This is not semantic completion.
- Critical sampled exceptions: backup/export/compensation, fail-closed routes, entitlement, invoice/payment registry, Cashfree, tenant/session isolation. Useful: worker rollback contract pending overlap review. Duplicate/superseded: backup compensation and route branches have overlapping file sets but exact patch equivalence not certified; #315/#318 remain competing corrections. Conflict/blocked: tenant-isolation stack has separate ancestry and 21 migrations; development has 48 divergent commits. Irrelevant/obsolete: 0 certified.
- Backup migration defect remains at blob 2e6f692a29a40898e353e6806f6fb4fea2508118; owner-bootstrap #316 and Cashfree #317 remain separate. No PostgreSQL 17 replay, rollback, RLS/ACL/FORCE RLS or SECURITY DEFINER catalog tests.
- No merge, force-push, deletion, database write, deployment, payment, DNS or secrets change.

### Run 11 — exact branch refs for the eight new comparisons

| Exact branch | Ahead | Changed paths | Migration paths | Test/spec paths |
|---|---:|---:|---:|---:|
| codex/backup-export-quiescence-budget-20261127 | 244 | 182 | 19 | 63 |
| codex/backup-restore-compensation-completeness-20261127 | 143 | 108 | 8 | 40 |
| codex/backup-route-fail-closed-no-legacy-fallback-20261127 | 132 | 108 | 8 | 40 |
| codex/billing-entitlement-fail-closed-guards | 12 | 5 | 0 | 1 |
| codex/billing-invoice-payment-source-registry | 32 | 20 | 2 | 5 |
| codex/cashfree-payment-verification-fail-closed | 9 | 6 | 0 | 2 |
| codex/tenant-isolation-foundation | 804 | 96 | 21 | 19 |
| codex/worker-no-fallback-rollback-contract | 117 | 38 | 2 | 12 |

All eight comparisons were against candidate source/head 5ac174ea81d0e1420f6c5d444bdaa41bb90e4ac4. Seven share merge base b714c7a6840ca05a1760b106e3437d2c2667beba; tenant-isolation-foundation uses 49da3a27bcbf6578707fc375585223d3f5024480. Changed-path overlap is not proof of exact patch equivalence.

## Automation run 12 — 2026-12-17 05:24 IST

Candidate exact head: `6a3ffdfc860895560c1efe0c6bbb571bb2f09a2b` on `codex/recruitos-clean-consolidation-20261129`. Candidate-vs-main: 358 ahead/1 behind; candidate-vs-development: 358 ahead/48 behind; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths. Main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`; development SHA `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`.

Fresh branch inventory is 330 (100+100+100+30; page 5 empty); 329 alternatives exclude the candidate. PR census is 320 (288 open, 20 merged, 12 closed-unmerged). PR #321 remains Open/Draft, targets development, exact head matches candidate, mergeable=false.

Exact candidate CI evidence: push runs 0, pull_request runs 0, combined statuses 0. No full tests/build/lint or PostgreSQL 17 replay/rollback/catalog validation run.

### New comparison records
| Branch | Ahead | Behind | Files | SQL | Test/spec | Merge base |
|---|---:|---:|---:|---:|---:|---|
| `codex/core-bank-statement-atomic-ledger` | 1022 | 548 | 125 | 22 | 30 | `49da3a27...` |
| `codex/core-bank-statement-reconciliation` | 995 | 548 | 122 | 21 | 29 | `49da3a27...` |
| `codex/billing-refund-postgres-ledger` | 29 | 358 | 15 | 1 | 4 | `b714c7a...` |
| `codex/cashfree-refund-dual-control-20261201-r1` | 589 | 358 | 248 | 36 | 92 | `b714c7a...` |
| `codex/cashfree-refund-reconciliation-ledger` | 15 | 358 | 9 | 0 | 3 | `b714c7a...` |
| `codex/cashfree-webhook-raw-byte-verification-20261128` | 449 | 358 | 151 | 15 | 58 | `b714c7a...` |
| `codex/core-agreement-relational-ledger` | 1233 | 548 | 160 | 25 | 41 | `49da3a27...` |
| `codex/candidate-intake-cv-bulk-281` | 230 | 163 | 23 | 1 | 7 | `cd1b014...` |

Progress: 114/329 alternatives (34.7%); 215 remain. This records ancestry/path differences, not semantic uniqueness.

### Classification
- Critical review: bank-statement atomic ledger/reconciliation, billing refund ledger, Cashfree refund dual-control/raw-byte verification/reconciliation, candidate bulk intake.
- Useful: none newly certified; agreement relational ledger requires dependency/security review.
- Duplicate/superseded: no exact patch equivalence proven in this batch.
- Conflict/blocked: separate ancestry for bank-statement/agreement (`49da3a27...`) and candidate intake (`cd1b014...`); Cashfree refund stacks overlap in trust-boundary scope and require reconciliation.
- Irrelevant/obsolete: none certified.

Preserve #315/#318 as competing fixes for the same backup SQL; #316 owner-bootstrap hardening and #317 Cashfree provider-order guard remain separate. No migrations were applied. No database, deployment, payment, DNS, secrets, branch refs or PR merge state changed. Exact-head CI, PostgreSQL 17 replay/rollback, RLS/ACL verification, 48 development-only commit reconciliation and remaining 215 alternatives are blockers.


### Run 12 final documentation-head reconciliation
- The 8 new branch comparisons were run against candidate snapshot `6a3ffdfc860895560c1efe0c6bbb571bb2f09a2b`; the two subsequent commits only update these audit documents. The live branch tip after the writes is documentation-only and must be pinned in PR #321 after re-fetch.
- Inventory: 330 branches, 320 PRs (288 open, 20 merged, 12 closed-unmerged). Alternative comparison ledger: 114/329 recorded, 215 remaining.
- Exact snapshot validation: 0 push workflow runs, 0 pull_request workflow runs, 0 combined statuses. No fresh tests/build/lint or PostgreSQL replay/rollback.


## Automation run 11 — 2026-12-17 06:24 IST (fresh connected-GitHub verification)

- Fresh branch pagination: 330 refs (100 + 100 + 100 + 30; terminal page empty). Candidate excluded leaves 329 alternative refs under the ledger's counting convention.
- PR #321 re-fetched from GitHub: Open/Draft, base `development`, head branch `codex/recruitos-clean-consolidation-20261129`, exact head `17c6f2b9e1536b16dfde1f0a6f3b4dcaf58457ad`, 362 commits, 202 changed files, mergeable=false. PR search action did not return a complete PR listing (it returned one issue and zero closed PRs), so the previous complete 320-PR census (288 open, 20 merged, 12 closed-unmerged) is retained as last-known, not newly re-certified.
- Exact head comparisons refreshed: main 362 ahead / 1 behind; development 362 ahead / 48 behind; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. GitHub Compare reports 202 changed paths against main; development comparison is the same ancestry relationship. The PR diff includes workflow/deployment configuration changes and requires explicit security/deployment-boundary review; no deployment was run.
- Exact-head CI: push workflow runs 0; pull_request workflow runs 0. No fresh tests, build/lint, SQL replay, rollback, RLS/ACL catalog checks.

### New eight branch comparisons (against exact candidate head 17c6f2b9e1536b16dfde1f0a6f3b4dcaf58457ad)
| Branch | Ahead | Behind | Changed paths | SQL/migration paths | Test/spec paths | Merge base |
|---|---:|---:|---:|---:|---:|---|
| `codex/backup-restore-fix-current-integration-20261215` | 4 | 116 | 3 | 1 | 0 | `170be91318aefc710859b38461ea705fb9a88795` |
| `codex/backup-restore-migration-fix-20261213` | 40 | 116 | 2 | 1 | 0 | `170be91318aefc710859b38461ea705fb9a88795` |
| `codex/billing-durable-read-plan-catalogue-current-data-migration-20261201-r1` | 412 | 362 | 195 | 33 | 64 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/billing-durable-read-projection-20261130-r1` | 45 | 167 | 8 | 1 | 3 | `cd1b014badfa050fdf91e8ed2acec613d41e069b` |
| `codex/billing-invoice-refund-registry-current-data-migration-20261201-r1` | 401 | 362 | 190 | 32 | 62 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/billing-invoice-refund-registry-worker-20261201-r1` | 80 | 167 | 33 | 7 | 13 | `cd1b014badfa050fdf91e8ed2acec613d41e069b` |
| `codex/cashfree-order-reference-hardening-20261215` | 3 | 116 | 3 | 0 | 1 | `170be91318aefc710859b38461ea705fb9a88795` |
| `codex/continuous-handoff-audit-20261217-run11` | 2 | 8 | 1 | 0 | 0 | `5ac174ea81d0e1420f6c5d444bdaa41bb90e4ac4` |

- Cumulative ancestry/path comparisons: **122/329 alternatives (37.1%)**; **207 remain**. This is not semantic unique-change completion.
- Provisional triage: Critical—backup restore correction candidates, durable billing/plan catalogue and invoice/refund registry, billing read projection, Cashfree order-reference hardening. Useful—none newly certified as safe without patch review. Duplicate/superseded—backup branches both touch the same migration, but exact patch equivalence has not been proven; do not label duplicate yet. Conflict/blocked—backup and Cashfree fixes have separate older merge base `170be913...`; billing registry/plan-catalogue and worker projection branches have two ancestry stacks (`b714c7a...` and `cd1b014...`); reconcile SQL source and dependencies before recovery. Handoff-only branch is documentation-only. Irrelevant/obsolete—0 certified.
- Migration coordination: 41 candidate migration filenames remain the last inventory; no SQL executed. Backup correction must be chosen only after disposable PostgreSQL 17 ordered replay/rollback. #316 owner-bootstrap hardening and #317 Cashfree provider-order guard remain separate outstanding fixes. Billing migrations need manifest/applied-ledger reconciliation and dependency closure before any recovery.
- Safety: no merge, direct push to main/development, force-push, branch deletion, DB access/write, deployment, payment, DNS or secret changes. Preserve original branches and PRs.


## Automation run 11 — 2026-12-17 06:24 IST: source-level migration reconciliation

### Backup restore source comparison (exact blob evidence)
- Candidate migration `supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql` blob: `2e6f692a29a40898e353e6806f6fb4fea2508118`.
- Both `codex/backup-restore-fix-current-integration-20261215` and `codex/backup-restore-migration-fix-20261213` resolve that same migration path to identical blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`. This proves patch equivalence for the migration file itself (not for the full PRs).
- The candidate contains an unterminated `creditsDelta` regex at the JSON ledger validation. The shared correction uses JSON numeric type, integral-value validation and pre-cast +/-1,000,000 numeric bounds; the corrected source is shorter and removes the duplicated SQL tail seen in candidate source.
- Existing PRs #315 and #318 are both Open/Draft, target the candidate branch, and are not mergeable. #315 has 2 changed files; #318 has 3. Keep both open for history, but treat #318 as the preferred review path because it carries the same corrected SQL blob plus the fuller handoff/audit context. Do not merge either until disposable PostgreSQL 17 replay, rollback, ACL/RLS and backup/restore compensation tests pass. Do not create a third duplicate PR.

### Cashfree provider-order source comparison
- Candidate `worker-api/cashfreeBillingRoutes.js` blob: `d6a09cfbf7a5b87110c98e72125e3aca8c0712ea`.
- `codex/cashfree-order-reference-hardening-20261215` route blob: `df4a1d8939b6ac6f2dc2fdce77721fe876aafd9f`; regression test blob: `566e0fcf49b6e1fcd175b044139c7245ccd82edf`.
- Candidate rejects a mismatched incoming `cf_order_id` only when an incoming value exists; the hardening branch also rejects a missing incoming value whenever the stored intent has a provider-order reference. The regression test covers that missing-reference case.
- Existing PR #317 is Open/Draft against the candidate, 3 changed files, mergeable=false. It is the existing review path; no duplicate recovery PR created. Automated CI and local Node/PostgreSQL tests remain unverified.

### Triage refinement
- Duplicate/superseded: #315 and #318 are duplicate for the corrected backup migration file (identical Git blob); keep both records/PRs intact, prefer #318 for review, and do not infer the remaining PR files are identical.
- Critical: backup restore SQL correction and Cashfree missing provider-order fail-closed guard are confirmed absent from the candidate source and already represented by reviewable Draft PRs #318 and #317.
- Conflict/blocked: both PRs have stale base snapshots and GitHub reports mergeable=false; source-level equivalence does not replace base refresh, PostgreSQL replay, tests or independent review.
- No recovery merge was performed. No database, deployment, payment, DNS or secret operation was performed.


## Run 13 — 2026-12-17 07:25 IST

- Fresh complete inventory: 330 branches (329 alternatives excluding candidate); 320 PRs (288 open, 20 merged, 12 closed unmerged).
- Exact candidate/PR #321 head at comparison: `2284b85117330e5669e141f0522f7c685b1851ea`. Candidate vs main: 368 ahead/1 behind; vs development: 368 ahead/48 behind; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths. PR remains Open/Draft and mergeable=false.
- Exact-head CI: 0 combined statuses, 0 push runs, 0 pull_request runs. No new tests/build/lint or SQL execution.
- New comparisons (12), all against the exact candidate SHA: worker-backup-restore (109 ahead, 38 paths, 2 SQL, 12 tests); worker-billing-lifecycle-cashfree-sandbox (295, 141, 15, 53); worker-billing-lifecycle-integrated (413, 231, 47, 83); worker-billing-read-api (10, 6, 0, 2); worker-billing-route-registration (356, 142, 16, 53); worker-billing-subscription-cashfree (402, 149, 26, 50); worker-cashfree-sandbox-routes (442, 159, 26, 55); worker-concurrent-tenant-context-regression (144, 47, 2, 14); worker-cross-tenant-store-session-tests (118, 40, 2, 13); worker-cutover-integration-main (401, 141, 16, 40); worker-data-migration-current-foundation (271, 76, 8, 28); worker-gemini-current-data-migration (436, 128, 20, 43). All 12 use merge base `b714c7a...`.
- Cumulative comparisons 134/329 (40.7%); 195 remain. Changed-path counts do not establish semantic uniqueness. Critical review: billing lifecycle/Cashfree, tenant context/session regression, data migration and backup restore. Useful review: read API/Gemini integration. No new exact duplicate proof; no obsolete branch certified.
- Existing migration-source evidence retained: #315/#318 identical corrected backup SQL blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46` (file-level only); #318 preferred review context. Candidate backup SQL defect remains. #317 missing Cashfree order-reference guard and #316 owner-bootstrap security remain separate Draft recovery paths.
- Blockers: exact-head CI absent; PostgreSQL 17 replay/rollback and RLS/ACL/SECURITY DEFINER checks absent; 48 development-only commits unreconciled; 195 alternative branches un-compared.
- No merge, direct target push, force-push, deletion, database access/write, deployment, payment, DNS or secrets changes.


## Automation run 11 — 2026-12-17
- Exact candidate HEAD: `b5b85286940bb5b490fa0795ea78cbe194ee5406`; PR #321 Open/Draft targeting development. Main comparison 371 ahead/1 behind; development 371 ahead/48 behind; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Fresh inventory: 330 branches and 320 PRs (100+100+100+20). Exact-head CI: 0 combined statuses, 0 push runs, 0 pull_request runs; no fresh test/build/lint/SQL execution.
- Eight additional comparisons: `codex/core-candidate-consent-guard` (854 ahead/561 behind, 103 changed paths, merge base 49da3a27bcbf6578707fc375585223d3f5024480); `codex/core-candidate-consent-ledger-atomic` (86 ahead/371 behind, 21 changed paths, merge base b714c7a6840ca05a1760b106e3437d2c2667beba); `codex/core-candidate-cv-retention-api-guard` (43 ahead/371 behind, 16 changed paths, merge base b714c7a6840ca05a1760b106e3437d2c2667beba); `codex/core-candidate-document-ledger` (225 ahead/371 behind, 47 changed paths, merge base b714c7a6840ca05a1760b106e3437d2c2667beba); `codex/core-candidate-profile-relational-ledger` (141 ahead/371 behind, 37 changed paths, merge base b714c7a6840ca05a1760b106e3437d2c2667beba); `codex/core-candidate-registry-owner-filters-20261127` (183 ahead/371 behind, 43 changed paths, merge base b714c7a6840ca05a1760b106e3437d2c2667beba); `codex/core-candidate-registry-paginated-read` (175 ahead/371 behind, 43 changed paths, merge base b714c7a6840ca05a1760b106e3437d2c2667beba); `codex/core-candidate-registry-relational` (1355 ahead/561 behind, 180 changed paths, merge base 49da3a27bcbf6578707fc375585223d3f5024480).
- Cumulative inspected alternatives 142/329; 187 remain. Path/ancestry deltas are not semantic uniqueness proof. Critical review: candidate consent/retention/document ledger/registry authorization. Useful review: profile and paginated registry. Duplicate/superseded: no new exact patch equivalence established. Conflict/blocked: relational registry branch has distinct ancestry; review dependencies before recovery. Irrelevant/obsolete: none certified.
- Existing migration evidence unchanged: #315/#318 same corrected backup migration blob (file-level equivalence only; #318 preferred); candidate backup SQL defect; #317 Cashfree order-reference guard; #316 owner-bootstrap security hardening. PostgreSQL 17 replay/rollback and RLS/ACL/SECURITY DEFINER validation pending.
- No merges, target-branch pushes, force-pushes, deletions, database writes, deployments, or configuration changes.


## Run 11 refresh — 2026-12-17 09:25 IST
- Candidate exact HEAD: `55f1fc30353904ac55c5afecc6ffc1204e1ff149`; main 373 ahead/1 behind; development 373 ahead/48 behind; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Fresh inventory: 330 branches; 320 PRs (288 open, 20 merged, 12 closed unmerged); 329 alternatives excluding candidate.
- Eight new comparisons recorded: (a) migration-audit-evidence run11: 1 ahead/127 behind, 1 documentation file, base `170be913...`; (b) migration-audit-handoff run11: 4/127, 1 documentation file, same base; (c) node AI-credit reservation atomic data migration base: 369/373, 118 paths, 17 SQL, 40 tests; (d) current billing registry: 458/373, 213 paths, 34 SQL, 74 tests; (e) current migration stack: 330/373, 107 paths, 15 SQL, 37 tests; (f) current worker: 226/373, 53 paths, 4 SQL, 17 tests; (g) versioned current data migration: 454/373, 208 paths, 34 SQL, 71 tests; (h) node cloud AI-credit reservations: 509/373, 170 paths, 18 SQL, 67 tests. Items (c)-(h) share merge base `b714c7a...`; items (a)-(b) use `170be913...` and contain only handoff documentation changes.
- Cumulative comparisons: 151/329; 178 remain. Classify reservation/billing/migration stacks as critical-review candidates; worker branch useful pending patch review; audit-only branches as documentation-only; separate ancestry and overlapping migration stacks as conflict/blocked. No new exact patch equivalence asserted.
- Exact-head CI: 0 combined statuses, 0 push runs, 0 pull_request runs; no fresh test/build/lint/PostgreSQL replay. Migration gates #315/#318, #316, #317 remain pending validation.


## Automation run 11 — 2026-12-17 10:24 IST
- Candidate application comparison snapshot: `72ff8a9d92a9927c4bfe631a613132f0b91af915`; candidate branch/PR head at audit start: same SHA.
- Fresh branch inventory: 330 total; 329 alternatives excluding candidate. Last complete PR census remains 320 (288 open, 20 merged, 12 closed unmerged); current PR search action did not provide a PR listing, so not re-certified.
- Candidate comparison: main 375 ahead/1 behind; development 375 ahead/48 behind; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Eight comparisons: (1) `codex/worker-gemini-current-platform-data-migration-20261129-r4`, 393/375, 142 paths, 22 SQL, 47 test/spec; (2) `codex/worker-gemini-current-public-api-stack-20261129-r1`, 335/375, 109 paths, 16 SQL, 37 tests; (3) `codex/worker-gemini-model-discovery-20261128-r12`, 474/375, 158 paths, 17 SQL, 61 tests; (4) `codex/worker-main-data-migration-integration-20261129-r1`, 213/375, 69 paths, 8 SQL, 26 tests; (5) `codex/worker-main-data-migration-integration-20261129-r2`, 211/375, 70 paths, 8 SQL, 26 tests; (6) `codex/worker-native-ai-gemini-reservations-20261127`, 261/375, 139 paths, 19 SQL, 53 tests; (7) `codex/worker-native-fallback-guard-and-ai-route-registry-20261127`, 247/375, 182 paths, 39 SQL, 64 tests; (8) `codex/worker-preview-tenant-isolation-guard`, 117/375, 40 paths, 2 SQL, 12 tests. All share merge base `b714c7a...`.
- Cumulative comparison register: 159/329; 170 remain. Critical-review candidates: Gemini/public API migration stack, AI reservations, fallback/route registry and tenant isolation. Useful: model discovery and Worker platform integration. Duplicate/superseded: main data-migration r1/r2 overlap; exact patch equivalence not proven. Conflict/blocked: overlapping migration dependencies. Irrelevant/obsolete: none newly certified.
- Exact-head statuses: 0 combined statuses; 0 push runs; 0 pull_request runs. No fresh tests/build/lint or PostgreSQL replay/rollback. 48 development-only commits remain unresolved. Existing critical PRs #316/#317/#318 remain unmerged pending validation.
- No merge, target-branch push, force-push, deletion, database write, deployment, payment, DNS or secrets changes.


## Automation run 11 — 2026-12-17 11:26 IST; candidate `60c43d135b776620f75f22130be699a61f394d3c`

| Alternative branch | Ahead | Behind | Changed paths | SQL paths | Test/spec paths | Merge base |
|---|---:|---:|---:|---:|---:|---|
| `codex/core-agreement-invoice-billing-models` | 896 | 568 | 111 | 21 | 25 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/core-ats-crm-on-worker-platform-20261127` | 210 | 378 | 172 | 18 | 61 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/core-candidate-consent-evidence` | 74 | 378 | 17 | 0 | 4 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/candidate-duplicate-phone-review-20261128` | 427 | 378 | 232 | 25 | 88 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/candidate-registry-pipeline-reconciliation-20261127` | 206 | 378 | 158 | 18 | 56 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/collections-issued-invoice-guard-20261201` | 6 | 183 | 5 | 0 | 2 | `cd1b014badfa050fdf91e8ed2acec613d41e069b` |
| `codex/cloudflare-route-parity-data-inventory-20261127` | 125 | 378 | 112 | 8 | 41 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/client-inactive-status-edit-20261202` | 4 | 183 | 3 | 0 | 1 | `cd1b014badfa050fdf91e8ed2acec613d41e069b` |

### Classification for this batch (provisional; path deltas are not proof of semantic uniqueness)
- **Critical review:** consent evidence; duplicate-phone safeguards; candidate registry pipeline reconciliation; issued-invoice eligibility guard; Cloudflare route parity/security review.
- **Useful review:** ATS/CRM Worker platform integration; agreement/invoice/billing model stack, subject to migration ordering and ownership review.
- **Duplicate/superseded:** no new exact patch or blob equivalence proven in this batch.
- **Conflict/blocked:** agreement/invoice model branch has independent `49da3a27...` ancestry; collections and client-status branches use `cd1b014...`; registry/ATS and Cloudflare paths overlap other migration families and need dependency-aware reconciliation.
- **Irrelevant/obsolete:** none certified.

Cumulative comparisons now **167/329**; **162 remain**. No branch was merged, rebased, deleted or force-pushed. No database/deployment/configuration action.


## Fresh comparison batch — 2026-12-17 12:24 IST

Candidate: `codex/recruitos-clean-consolidation-20261129` at `5f821cc638681deeea8a24c79d0cb3ee1d82163d`; merge base for all eight branches below: `b714c7a6840ca05a1760b106e3437d2c2667beba`.

| Alternative branch | Ahead | Behind | Changed paths | SQL paths | Test/spec paths | Provisional classification |
|---|---:|---:|---:|---:|---:|---|
| `codex/ai-credit-ledger-fail-closed-20261127` | 235 | 380 | 132 | 19 | 50 | Critical review |
| `codex/ai-credit-ledger-month-validation-20261129-r1` | 411 | 380 | 149 | 17 | 57 | Critical review |
| `codex/ai-credit-owner-approved-refunds` | 274 | 380 | 64 | 5 | 24 | Critical review |
| `codex/ai-credit-purchased-admin-spend-order` | 269 | 380 | 65 | 6 | 23 | Critical review |
| `codex/ai-credit-reservation-backup-quiescence` | 128 | 380 | 116 | 15 | 43 | Critical review |
| `codex/ai-credit-reservation-lifecycle` | 165 | 380 | 52 | 3 | 18 | Critical review |
| `codex/ai-credit-reservation-refresh-20261127` | 189 | 380 | 126 | 17 | 47 | Useful; dependency review |
| `codex/ai-interview-evidence-summaries` | 144 | 380 | 42 | 4 | 13 | Useful |

All eight compare results are diverged from the candidate and share the merge base above. Ahead counts are not a feature ranking. The six critical-review branches have overlapping AI-credit ledger/reservation migration and Worker paths; do not cherry-pick them as independent units. No exact patch-equivalence finding is asserted. The refresh and interview-evidence branches are useful candidates for later review. No branch was merged, rebased, deleted or force-pushed.

Cumulative ancestry/path comparison register: **175/329 alternatives (53.2%); 154 remain**. This is not complete semantic uniqueness accounting.


## Fresh comparison batch — 2026-12-17 13:25 IST

Candidate exact HEAD: `4cd8c8957fd086c49d1f6c2366c2abc2fd1c68f7`; common base for main/development: `b714c7a6840ca05a1760b106e3437d2c2667beba`. Main 383 ahead/1 behind; development 383 ahead/48 behind; 202 changed paths.

| Alternative branch | Ahead | Behind | Changed paths | SQL paths | Test/spec paths | Merge base | Provisional grouping |
|---|---:|---:|---:|---:|---:|---|---|
| `codex/core-candidate-consent-guard` | 854 | 573 | 103 | 26 | 22 | `49da3a27...` | Critical review; ancestry conflict |
| `codex/core-candidate-consent-ledger-atomic` | 86 | 383 | 21 | 1 | 6 | `b714c7a...` | Critical review |
| `codex/core-candidate-cv-retention-api-guard` | 43 | 383 | 16 | 0 | 3 | `b714c7a...` | Critical review |
| `codex/core-candidate-document-ledger` | 225 | 383 | 47 | 7 | 14 | `b714c7a...` | Critical review |
| `codex/core-candidate-profile-relational-ledger` | 141 | 383 | 37 | 4 | 11 | `b714c7a...` | Useful |
| `codex/core-candidate-registry-owner-filters-20261127` | 183 | 383 | 43 | 6 | 14 | `b714c7a...` | Critical review |
| `codex/core-candidate-registry-paginated-read` | 175 | 383 | 43 | 6 | 14 | `b714c7a...` | Useful |
| `codex/core-candidate-registry-relational` | 1355 | 573 | 180 | 43 | 49 | `49da3a27...` | Critical review; ancestry conflict |

No exact patch equivalence or obsolete classification is asserted. These are path/ancestry deltas, not semantic uniqueness certificates. Cumulative comparisons **183/329 (55.6%); 146 remain**. No branch was merged, rebased, deleted or force-pushed.


## Fresh comparison batch — 2026-12-17 14:24 IST

Candidate exact PR HEAD: `d4dd12379d6694c9f5a2b33fee150838720a4b56`; merge base for seven branches below is `b714c7a6840ca05a1760b106e3437d2c2667beba`, except API rate-limit recovery which uses `0cd97f2836372dc1ab495c0718feb73c46d7b749`.

| Alternative branch | Ahead | Behind | Changed paths | SQL paths | Test/spec paths | Merge base | Provisional classification |
|---|---:|---:|---:|---:|---:|---|---|
| `codex/ai-resume-candidate-import-review` | 41 | 385 | 15 | 0 | 5 | `b714c7a...` | Useful; resume intake review |
| `codex/ai-resume-pdf-docx-extraction` | 17 | 385 | 8 | 0 | 2 | `b714c7a...` | Useful; extraction validation |
| `codex/ai-resume-profile-evidence-validation` | 31 | 385 | 11 | 0 | 3 | `b714c7a...` | Useful; profile evidence |
| `codex/ai-worker-legacy-fallback-guard-20261127` | 346 | 385 | 210 | 44 | 73 | `b714c7a...` | Critical review; fallback and migration safety |
| `codex/api-rate-limit-recovery` | 7 | 399 | 7 | 0 | 2 | `0cd97f2...` | Useful/blocked pending API security review |
| `codex/atomic-backup-ai-ledger-import` | 161 | 385 | 51 | 3 | 16 | `b714c7a...` | Critical review; backup/ledger atomicity |
| `codex/atomic-cv-retention-audit` | 33 | 385 | 13 | 1 | 3 | `b714c7a...` | Critical review; retention evidence |
| `codex/atomic-settings-store-audit-20261128-r11` | 528 | 385 | 241 | 47 | 84 | `b714c7a...` | Critical review; atomic settings/migration stack |

These are diverged ancestry/path comparisons; ahead counts do not rank completeness. The substantial SQL overlap in the legacy-fallback and atomic settings/backup families requires dependency-aware migration reconciliation. No exact patch equivalence was established in this batch. No branch was merged, rebased, deleted or force-pushed.

Cumulative comparison register: **191/329 (58.1%); 138 remain**. This is not semantic unique-change completion.


## Fresh exception comparison batch — 2026-12-17 15:33 IST

Candidate application-source snapshot: `5a50d44485abc96d04578f5c7211f2e35004c63d`; final live documentation-updated candidate HEAD at start of this run: `6666acfab3c9ac2278bd49821405639bd369ebd6`. All eight exact branch names below were absent from the preceding ledger and were compared directly against the application snapshot.

| Alternative branch | Ahead | Behind | Changed paths | SQL paths | Test/spec paths | Merge base | Provisional classification |
|---|---:|---:|---:|---:|---:|---|---|
| `codex/atomic-vendor-partner-session-revocation-20261127` | 839 | 578 | 111 | 36 | 23 | `49da3a27...` | Critical review; separate ancestry/security stack |
| `codex/candidate-consent-ledger-worker-parity-20261128` | 496 | 388 | 241 | 53 | 93 | `b714c7a...` | Critical review; consent and Worker parity |
| `codex/cashfree-refund-raw-body-signature-tests-20261202-r1` | 757 | 388 | 263 | 45 | 101 | `b714c7a...` | Critical review; webhook signature/payment integrity |
| `codex/cashfree-webhook-hardening-current-data-migration-20261129-r1` | 396 | 388 | 180 | 28 | 59 | `b714c7a...` | Critical review; webhook and migration hardening |
| `codex/core-candidate-retention-owner-guard-20261127` | 147 | 388 | 37 | 4 | 11 | `b714c7a...` | Critical review; candidate retention/ownership |
| `codex/core-candidate-submission-pipeline-atomic` | 117 | 388 | 28 | 1 | 8 | `b714c7a...` | Useful/dependency review; submission lifecycle |
| `codex/core-registry-search-path-hardening-20261127` | 1300 | 578 | 174 | 42 | 46 | `49da3a27...` | Critical review; separate ancestry/SQL security stack |
| `codex/data-migration-security-hardening-20261128-r1` | 579 | 388 | 172 | 18 | 67 | `b714c7a...` | Critical review; migration authorization/integrity |

These are ancestry/path deltas; ahead counts do not rank completeness. Seven critical-review branches and one useful/dependency-review branch were identified; two ancestry-stack conflict flags overlap those classifications. Exact duplicate/superseded: 0 proven. Irrelevant/obsolete: 0 certified. No semantic equivalence is claimed from file-path overlap alone.

Cumulative comparison register: **199/329 (60.5%); 130 remain**. Do not treat this as complete unique-change accounting. No branch was merged, rebased, deleted or force-pushed. Recovery deferred pending exact candidate CI and disposable PostgreSQL/migration validation.


## Fresh exception comparison batch — 2026-12-17 16:24 IST
Application-source comparison snapshot: `5a50d44485abc96d04578f5c7211f2e35004c63d`. Eight exact branch refs absent from the prior ledger were compared:

| Alternative branch | Ahead | Behind | Changed paths | SQL | Test/spec paths | Merge base | Provisional review class |
|---|---:|---:|---:|---:|---:|---|---|
| `codex/core-client-crm-relational-ledger` | 1161 | 577 | 148 | 34 | 36 | `49da3a27...` | Critical review; client CRM relational persistence |
| `codex/core-collection-followup-event-log` | 965 | 577 | 118 | 26 | 28 | `49da3a27...` | Critical review; collection event audit |
| `codex/core-collection-receipt-audit-lifecycle` | 941 | 577 | 113 | 26 | 26 | `49da3a27...` | Critical review; receipt/collection lifecycle |
| `codex/core-interview-consent-conflict-guards` | 116 | 387 | 20 | 0 | 5 | `b714c7a...` | Critical review; interview consent/conflict guards |
| `codex/core-interview-lifecycle-validation` | 874 | 577 | 105 | 26 | 23 | `49da3a27...` | Critical review; interview lifecycle and migration stack |
| `codex/core-interview-relational-atomic` | 133 | 387 | 32 | 2 | 10 | `b714c7a...` | Useful/critical dependency review; relational interview persistence |
| `codex/core-interview-scheduling-audit` | 104 | 387 | 20 | 0 | 5 | `b714c7a...` | Useful review; scheduling audit and lifecycle overlap |
| `codex/core-issued-invoice-integrity-guard` | 1082 | 577 | 130 | 30 | 31 | `49da3a27...` | Critical review; issued-invoice integrity |

- New batch: critical review 6; useful/dependency review 2; exact duplicate/superseded 0 proven; conflict/blocked 2 ancestry-family flags (overlap with review classes); irrelevant/obsolete 0 certified.
- Cumulative comparison register: **207/329 (62.9%); 122 remain**. These are ancestry/path comparisons only, not proof of semantic uniqueness or completion. Ahead counts do not rank completeness. No patch equivalence was inferred from overlapping paths.
- Dependency warning: the six `49da3a27...` ancestry paths contain overlapping CRM/collections/interview/invoice SQL stacks; the two `b714c7a...` interview branches are a separate family. Do not cherry-pick as one batch; reconcile migration order, ownership and Worker/UI dependencies first.
- No branches merged, rebased, deleted or force-pushed. No recovery PR created because candidate exact-head CI and disposable PostgreSQL validation remain absent.


## Fresh exception comparison batch — 2026-12-17 17:26 IST
Comparison base candidate: `codex/recruitos-clean-consolidation-20261129` at `e358d82e39b3a5bb4680ff769948417a9df88cee`.

| Exception branch | Ahead | Behind | Changed paths | Merge base | Potentially valuable payload |
|---|---:|---:|---:|---|---|
| `codex/backup-restore-fix-current-integration-20261215` | 4 | 147 | 3 | `170be913...` | Corrected `20261130150000_recruitos_backup_restore_atomic.sql` only; blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`. |
| `codex/owner-bootstrap-search-path-hardening-20261214` | 6 | 147 | 2 | `170be913...` | Forward-hardening migration only; blob `b2cbe911c3787515656910e16d7b215928f9a3dc`. |
| `codex/cashfree-order-reference-hardening-20261215` | 3 | 147 | 3 | `170be913...` | Worker provider-order guard and regression test; inspect semantics before recovery. |

All three comparisons share the same ancestry base. Changed paths include documentation; do not count those as unique application features. Preserve all source branches and PRs. No merge/cherry-pick performed. Recover only the specific migration or route/test payload after SQL dependency, replay, and exact-head CI validation. These three focused comparisons are not a full comparison of all 329 alternatives.


## Fresh exception comparison batch — 2026-12-17 17:33 IST
Candidate: `codex/recruitos-clean-consolidation-20261129`, exact comparison head `a1d0f2ea6b87af6fc6c0f401d2e44402dea069b4`; application-source snapshot `e358d82e39b3a5bb4680ff769948417a9df88cee`. All eight refs below were absent from both prior handoff and exception ledger and were compared directly against this candidate.

| Alternative branch | Ahead | Behind | Changed paths | SQL paths | Test/spec paths | Merge base | Provisional class |
|---|---:|---:|---:|---:|---:|---|---|
| `codex/atomic-team-store-audit-20261128-r11` | 468 | 395 | 233 | 46 | 81 | `b714c7a...` | Critical review; atomic team persistence |
| `codex/atomic-workspace-store-audit-20261128-r11` | 535 | 395 | 246 | 49 | 85 | `b714c7a...` | Critical review; atomic workspace persistence |
| `codex/backup-export-quiescence-budget-20261127` | 244 | 395 | 182 | 40 | 63 | `b714c7a...` | Critical review; backup/export consistency |
| `codex/backup-restore-compensation-completeness-20261127` | 143 | 395 | 108 | 11 | 40 | `b714c7a...` | Critical review; restore compensation |
| `codex/backup-route-fail-closed-no-legacy-fallback-20261127` | 132 | 395 | 108 | 11 | 40 | `b714c7a...` | Critical review; backup route fail-closed behavior |
| `codex/billing-entitlement-fail-closed-guards` | 12 | 395 | 5 | 0 | 1 | `b714c7a...` | Critical review; entitlement denial semantics |
| `codex/billing-invoice-payment-source-registry` | 32 | 395 | 20 | 4 | 5 | `b714c7a...` | Critical review; payment-source registry integrity |
| `codex/billing-invoice-registry-read-ui-current-data-migration-20261201-r1` | 447 | 395 | 206 | 34 | 70 | `b714c7a...` | Useful/dependency review; invoice registry read/UI and data migration |

- New batch: critical review **7**; useful/dependency review **1**; exact duplicate/superseded **0 proven**; conflict/blocked **3 overlapping dependency-family flags** (overlap with review classifications); irrelevant/obsolete **0 certified**.
- Cumulative ancestry/path comparison register: **215/329 (65.3%); 114 remain**. This does not prove semantic uniqueness or consolidation. Ahead counts are not quality rankings; changed-path overlap does not prove equivalence.
- Dependency warnings: team/workspace atomic-store migrations overlap; backup export, restore compensation and fail-closed route changes must be reconciled as one ordered backup integrity family; billing entitlement and invoice payment-source/read migrations require billing-ledger and Worker/UI dependency review. Do not cherry-pick whole branches.
- Candidate exact-head validation at `a1d0f2ea6b87af6fc6c0f401d2e44402dea069b4`: combined statuses 0; push workflow runs 0; pull_request workflow runs 0. No fresh tests/build/lint or PostgreSQL 17 replay/rollback.
- Existing critical review PRs #315/#318 (prefer #318 for review, preserve #315), #316 owner-bootstrap, and #317 Cashfree remain unmerged pending migration/security validation. No migration executed and no branch recovered in this batch.
- No branch merged, rebased, deleted or force-pushed. No deployment, Production/shared Supabase write, payment, DNS or secrets change.


## Scheduled comparison batch — 2026-12-17 18:24 IST (run 11)
Application snapshot: `e358d82e39b3a5bb4680ff769948417a9df88cee`; exact candidate branch/PR #321 HEAD: `e1f17e25b40a1433073a8c69a9f1d8d1da5bf17e` (documentation-only child commit).

| Alternative | Ahead | Behind | Paths | SQL | Test/spec paths | Merge base |
|---|---:|---:|---:|---:|---:|---|
| `codex/core-offer-document-completion-guard` | 912 | 583 | 111 | 26 | 25 | `49da3a27...` |
| `codex/core-offer-document-lifecycle` | 75 | 393 | 21 | 0 | 6 | `b714c7a...` |
| `codex/core-payment-allocation-atomic-ledger` | 1069 | 583 | 130 | 30 | 31 | `49da3a27...` |
| `codex/core-placement-guarantee-relational-atomic` | 172 | 393 | 38 | 3 | 14 | `b714c7a...` |
| `codex/core-placement-lifecycle-validation` | 835 | 583 | 101 | 26 | 21 | `49da3a27...` |
| `codex/core-recruiter-incentive-ledger-atomic` | 228 | 393 | 47 | 4 | 19 | `b714c7a...` |
| `codex/core-recruiter-incentive-validation` | 818 | 583 | 99 | 26 | 20 | `49da3a27...` |
| `codex/core-requirement-registry-relational-ledger` | 1279 | 583 | 170 | 40 | 45 | `49da3a27...` |

Provisional categories: critical review 6 (payment allocation, placement guarantee/lifecycle, recruiter incentive ledger/validation, requirement registry); useful/dependency review 2 (offer-document completion/lifecycle); exact duplicate/superseded proof 0; two ancestry/conflict families (`49da3a27...`, `b714c7a...`); irrelevant/obsolete certified 0. Conflict flags overlap the branch triage; do not add them as separate branch counts.

These compare responses establish divergence and changed-path inventory only. Semantic uniqueness, patch equivalence and whether each change is absent from the candidate still require targeted diff/content review. Do not cherry-pick whole branches. No recovery PR created because exact candidate CI and disposable PostgreSQL migration/security validation are absent.

Cumulative alternative comparison register: **223/329 (67.8%); 106 remaining**. Exact candidate checks: 0 combined statuses, 0 pull_request workflow runs, 0 push workflow runs; no fresh tests/build/lint. Candidate vs main 397/1; vs development 397/48; common base `b714c7a...`.


## Scheduled comparison batch — 2026-12-17 19:33 IST
Candidate exact head: 5af40b4eb3892460bb63f1835afc617af27b3e99 (PR #321, target development). Main 400 ahead/1 behind; development 400 ahead/48 behind; common base b714c7a...

| Branch | Ahead | Behind | Paths | SQL | Tests |
|---|---:|---:|---:|---:|---:|
| admin-integrations-ui | 623 | 400 | 266 | 53 | 91 |
| agency-onboarding-invitations | 135 | 400 | 45 | 3 | 13 |
| agreement-registry-worker-read-api | 368 | 400 | 212 | 47 | 79 |
| agreement-ui-export-worker | 400 | 400 | 221 | 49 | 83 |
| ai-billing-current-worker-integration | 398 | 400 | 151 | 21 | 59 |
| ai-billing-owner-role-lock | 364 | 400 | 120 | 22 | 42 |
| ai-consent-ui-idempotency | 497 | 400 | 167 | 18 | 66 |
| ai-credit-adjustment-ui-contract | 459 | 400 | 155 | 17 | 60 |

Provisional triage: critical review 2; useful/dependency review 3; conflict/blocked 3; exact duplicates proven 0; irrelevant/obsolete certified 0. Conflict flags overlap triage and are not additional branches.

Cumulative ancestry/path comparisons: **231/329 (70.2%); 98 remain**. Not semantic accounting completion. Exact candidate checks: 0 combined statuses, 0 push runs, 0 pull_request runs; no fresh tests/build/lint. PostgreSQL replay/rollback and RLS/ACL/SECURITY DEFINER checks pending. No recovery PR or merge.

## Scheduled comparison batch — 2026-12-17 20:31 IST
Candidate: `codex/recruitos-clean-consolidation-20261129`, exact branch and PR #321 HEAD `4ea6ea9694dfd7748892a88c0957a4ad310d45f3`. PR #321 remains Open/Draft against development, 402 commits / 202 changed files, mergeable=false. Candidate comparison: main 402/1 and development 402/48; common merge base `b714c7a...`.

| Alternative | Ahead | Behind | Paths | SQL | Test/spec | Merge base |
|---|---:|---:|---:|---:|---:|---|
| worker-concurrent-tenant-context-regression | 144 | 402 | 47 | 0 | 14 | b714c7a... |
| worker-cross-tenant-store-session-tests | 118 | 402 | 40 | 0 | 13 | b714c7a... |
| worker-cutover-integration-main-20261128-r11 | 401 | 402 | 141 | 0 | 40 | b714c7a... |
| worker-data-migration-current-foundation-20261129-r1 | 271 | 402 | 76 | 0 | 28 | b714c7a... |
| worker-gemini-current-data-migration-20261129-r1 | 436 | 402 | 128 | 0 | 43 | b714c7a... |
| worker-gemini-current-platform-data-migration-20261129-r4 | 393 | 402 | 142 | 0 | 47 | b714c7a... |
| worker-gemini-current-public-api-stack-20261129-r1 | 335 | 402 | 109 | 0 | 37 | b714c7a... |
| worker-gemini-model-discovery-20261128-r12 | 474 | 402 | 158 | 0 | 61 | b714c7a... |

All eight are divergent. Triage: critical review 5 (tenant-context, cross-tenant session isolation, cutover integration, data migration foundation, Gemini migration/platform); useful/dependency review 3 (Gemini public API/model discovery/platform integration); duplicate/superseded proven 0; conflict/blocked 3 overlapping dependency families; irrelevant/obsolete certified 0. These are review classifications, not final semantic uniqueness proof. SQL filename filter returned zero paths in this batch; do not infer absence of migration-related code from that alone.

Cumulative comparison register: **239/329 (72.6%), 90 remaining**. Exact candidate status contexts 0; push runs 0; pull_request runs 0; no fresh tests/build/lint. PostgreSQL 17 replay/rollback, RLS/ACL, SECURITY DEFINER and tenant-isolation E2E remain pending. Development remains 48 commits ahead of candidate; PR #321 stays Draft. No recovery PR or merge.


## Scheduled comparison batch — 2026-12-17 21:24 IST
Candidate source ref: `6e156a6fa44ba18fb9a9c25c5260f9e616b619cf`; branch `codex/recruitos-clean-consolidation-20261129`. Main comparison 407 ahead/1 behind; development 407 ahead/48 behind; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`.

| Alternative branch | Ahead | Behind | Changed paths | SQL | Test/spec paths | Merge base | Provisional review |
|---|---:|---:|---:|---:|---:|---|---|
| `codex/worker-backup-restore` | 109 | 407 | 38 | 2 | 12 | `b714c7a...` | Critical review; backup/restore and AI usage routes |
| `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | 295 | 407 | 141 | 15 | 53 | `b714c7a...` | Critical review; billing lifecycle/Cashfree sandbox |
| `codex/worker-billing-lifecycle-integrated-20261128` | 413 | 407 | 231 | 47 | 83 | `b714c7a...` | Critical review; integrated billing lifecycle and migration stack |
| `codex/worker-billing-read-api` | 10 | 407 | 6 | 0 | 2 | `b714c7a...` | Useful/dependency review; narrow billing read route |
| `codex/worker-billing-route-registration-20261128-r1` | 356 | 407 | 142 | 16 | 53 | `b714c7a...` | Critical review; Worker route registration and migration dependencies |
| `codex/worker-billing-subscription-cashfree-current-20261129-r5` | 402 | 407 | 149 | 26 | 50 | `b714c7a...` | Critical review; subscription/Cashfree migration family |
| `codex/worker-cashfree-sandbox-routes-20261129-r1` | 442 | 407 | 159 | 26 | 55 | `b714c7a...` | Critical review; sandbox route and payment lifecycle |
| `codex/worker-main-data-migration-integration-20261129-r1` | 213 | 407 | 69 | 8 | 26 | `b714c7a...` | Useful/dependency review; data migration integration foundation |

- Batch classification: critical review **6**; useful/dependency review **2**; exact duplicate/superseded proof **0**; conflict/blocked dependency-family flags **3** (overlap with the review classes); irrelevant/obsolete certified **0**.
- Cumulative ancestry/path comparison register: **247/329 (75.1%); 82 remain**. These are GitHub compare results, not proof every change is semantically unique or absent from candidate. Ahead counts are not quality rankings.
- Dependency warning: billing lifecycle, route registration, subscription/Cashfree and data-migration branches share the same ancestry base but overlap heavily in SQL and Worker files. Review exact patches and migration order before any recovery; do not cherry-pick whole branches.
- PR #321 metadata still reports head `e358d82...`, while the live candidate branch ref is `6e156a6...`; compare shows 14 intervening commits modify only the handoff and exception ledger. This synchronization discrepancy is recorded, not silently treated as resolved.
- Exact source-head checks at `6e156a6...`: 0 combined statuses, 0 push workflow runs, 0 pull_request workflow runs. No fresh tests/build/lint or PostgreSQL 17 replay/rollback.
- No recovery PR or merge created. Keep PR #321 Draft. No direct target-branch push, force-push, deletion, database write, deployment, payment, DNS or secrets change.


## Final verification correction — 2026-12-17 21:24 IST
- Fresh PR census completed by creation-date partition: **288 open**, **20 merged**, **12 closed unmerged**; **320 total**. The open search was split into non-overlapping date windows because a single search caps at 100.
- Candidate branch final audit-document HEAD: `76d8d6e3f10cdf72f9af96452ad0281267bb52d7`; PR #321 now reports this same head, Open/Draft, base `development`, 409 commits / 202 files, mergeable=false.
- Candidate vs main: 409 ahead / 1 behind; vs development: 409 ahead / 48 behind; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Final-head status: 0 combined statuses, 0 pull_request runs, 0 push runs. No fresh tests/build/lint or PostgreSQL 17 replay/rollback.
- Handoff and ledger were both fetched back after writes; final blobs are recorded by the commit verification in the audit run.


## Scheduled baseline audit — 2026-12-17 22:26 IST (fresh connected GitHub verification)

### Live inventory and candidate
- Repository: `recruitosapp-collab/RecruitOS`; default branch `main`; repository permissions include admin/push, but no target-branch write was performed.
- Branch pagination: REST pages 1–3 returned 100 + 100 + 30; page 4 empty. **330 branches total / 329 alternatives**.
- Pull requests: REST open pages 1–3 returned 100 + 100 + 88; page 4 empty. Closed page 1 returned 32; page 2 empty. **320 PRs total: 288 open, 20 merged, 12 closed unmerged**.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`.
- Exact live candidate HEAD and PR #321 HEAD at start of this audit: `22023c879d411e63b32e1656012a364359baaa9d`. PR metadata and branch ref agree.
- Application-source comparison snapshot: `6e156a6fa44ba18fb9a9c25c5260f9e616b619cf`. A recursive Git-tree comparison from this snapshot to the live head found only the two audit-document leaf files changed (handoff and exception ledger); the additional `docs` entry is the directory tree object, not an application file.
- Candidate vs `main`: **412 ahead / 1 behind**. Candidate vs `development`: **412 ahead / 48 behind**. Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`. Compare API reports **202 changed paths**. PR #321: Open/Draft, base `development`, **412 commits / 202 changed files**, mergeable=false. Keep Draft; do not create a duplicate PR.

### Exact-head CI and migration evidence
- Exact live head `22023c879d411e63b32e1656012a364359baaa9d`: **0 combined status entries; 0 push workflow runs; 0 pull_request workflow runs**.
- Fresh full tests: **not run**. Build: **not run**. Lint: **not run**. PostgreSQL 17 ordered migration replay: **not run**. Rollback/replay-after-rollback: **not run**.
- Existing source inventory recorded earlier: 41 timestamped SQL migration files and 94 test/spec-named paths. This is file inventory only, not proof of SQL validity or execution.
- Migration/security PRs remain Open/Draft and candidate-targeted: #318 backup/restore correction (preferred review path; #315 alternative preserved), #317 Cashfree order-reference hardening, #316 owner-bootstrap search-path hardening. All report mergeable=false. No migration was executed.

### Eight new alternative branch comparisons against application snapshot `6e156a6fa44ba18fb9a9c25c5260f9e616b619cf`
The GitHub compare API provided ancestry/path statistics. Recursive Git-tree blob SHA comparison then measured branch paths absent from the candidate tree and paths with a different blob SHA. These are path/content deltas, **not semantic uniqueness proof**; review patches and dependencies before recovery.

| Alternative branch | Ahead | Behind | Changed blob paths | Paths absent from candidate | Existing paths with different blob | SQL paths | Test/spec paths | Merge base |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| `codex/data-migration-xlsx-bounded-decompression-20261128-r1` | 686 | 407 | 284 | 177 | 107 | 49 | 92 | `b714c7a...` |
| `codex/data-migration-export-integrity-20261129-r12` | 227 | 407 | 70 | 10 | 60 | 3 | 18 | `b714c7a...` |
| `codex/dpdp-privacy-request-workflow` | 3 | 407 | 49 | 3 | 46 | 0 | 12 | `b714c7a...` |
| `codex/encrypted-tenant-backup-export-20261127-v2` | 237 | 407 | 198 | 124 | 74 | 40 | 65 | `b714c7a...` |
| `codex/fail-closed-cloud-store-context` | 815 | 597 | 109 | 71 | 38 | 26 | 20 | `49da3a27...` |
| `codex/finance-approval-permission-guard` | 1110 | 597 | 147 | 102 | 45 | 30 | 32 | `49da3a27...` |
| `codex/invoice-adjustment-webhook-outbox-20261129` | 1077 | 407 | 412 | 315 | 97 | 117 | 139 | `b714c7a...` |
| `codex/tenant-session-rpc-active-membership-guard-20261127` | 821 | 597 | 110 | 72 | 38 | 28 | 19 | `49da3a27...` |

### Run 12 exception triage (provisional; counts are branch-level, categories do not certify patch uniqueness)
- **Critical review: 6** — XLSX bounded-decompression/parser limits; encrypted tenant backup export; fail-closed cloud-store context; finance approval permission guard; invoice adjustment/webhook outbox; tenant-session active-membership guard.
- **Useful/dependency review: 2** — data-migration export-integrity follow-up; DPDP privacy-request workflow.
- **Duplicate/superseded proven: 0** — no exact semantic/patch equivalence established in this batch.
- **Conflict/blocked: 3 dependency-family flags** — migration/backup stack; tenant/store/session authorization stack; invoice/webhook/finance ledger stack. These overlap the review categories and are not additional branches.
- **Irrelevant/obsolete certified: 0**.
- Cumulative ancestry/path comparison register: **255/329 (77.5%); 74 alternatives remain**. This cumulative figure counts the previous 247 recorded comparisons plus these eight branch refs. It is not completion of semantic unique-change accounting.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI/build/test/lint evidence is absent; do not claim candidate is build-certified.
- PostgreSQL 17 ordered replay, rollback, RLS/FORCE RLS, grants, SECURITY DEFINER search-path, tenant-isolation and webhook/idempotency validation remain pending.
- 74 alternative branches remain to compare; prior and current branch-path deltas still need semantic review to determine truly unique changes.
- Review Cloudflare production-deploy workflow boundaries separately before any merge/release.
- No merge, direct push to `main` or `development`, force-push, branch deletion, worktree/backup/history deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


## Run 13 — 2026-12-17 23:25 IST: eight additional branch comparisons

Candidate: `codex/recruitos-clean-consolidation-20261129` @ `535f3242344f5548f835d365f90d16a51eb4c480`; PR #321 Open/Draft -> `development`. Candidate vs main 416/1 ahead/behind; vs development 416/48; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Branch inventory 330 (329 alternatives); PR census 320 (288 open, 20 merged, 12 closed unmerged). Exact-head statuses: 0 combined, 0 push runs, 0 PR runs; tests/build/lint and PostgreSQL replay not run.

| Branch | Ahead | Behind | Changed paths | SQL | Test/spec |
|---|---:|---:|---:|---:|---:|
| migration-audit-evidence-20261215-run11 (#319) | 1 | 170 | 1 | 0 | 0 |
| backup-restore-fix-current-integration-20261215 (#318) | 4 | 170 | 3 | 1 | 0 |
| cashfree-order-reference-hardening-20261215 (#317) | 3 | 170 | 3 | 0 | 1 |
| owner-bootstrap-search-path-hardening-20261214 (#316) | 6 | 170 | 2 | 1 | 0 |
| backup-restore-migration-fix-20261213 (#315) | 40 | 170 | 2 | 1 | 0 |
| cashfree-refund-raw-body-signature-tests-20261202-r1 (#312) | 757 | 416 | 263 | 45 | 101 |
| requirements-safe-tat-deadline-20261202 (#311) | 4 | 221 | 3 | 0 | 1 |
| client-inactive-status-edit-20261202 (#310) | 4 | 221 | 3 | 0 | 1 |

Cumulative comparison register: **263/329 (79.9%), 66 remaining**; ancestry/path count only, not semantic completion.

### Run 13 branch-level exception counts
- Critical review: **4** (#318 backup restore; #317 Cashfree provider-order validation; #316 owner-bootstrap search-path; #312 refund raw-body signature stack).
- Useful/dependency review: **3** (#319 audit evidence doc; #311 safe TAT deadline; #310 inactive-client edit).
- Duplicate/superseded: **1** (#315 migration payload byte-identical to #318; both blob SHA `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`). Preserve both PRs; apply the migration once only.
- Conflict/blocked: **2 overlapping dependency-family flags** (backup restore; Cashfree webhook/refund). Irrelevant/obsolete certified: **0**.
- #316 migration blob: `b2cbe911c3787515656910e16d7b215928f9a3dc`. No SQL execution or recovery performed.

48 development-only commits, exact-head CI, tests/build/lint, PostgreSQL replay/rollback and semantic review of 66 remaining alternatives are blockers. No merge, protected-branch direct push, force-push, deletion, deployment, Production/shared Supabase write, payment, DNS or secrets change.


### Run 13 post-write ref verification
- Re-fetch after the initial documentation writes found candidate/PR #321 HEAD `6851c91d3a1e2f6f869eff7b8a8480f786f127df`, 419 commits / 202 changed files, Open/Draft, base development, mergeable=false.
- At that ref: main 419 ahead / 1 behind; development 419 ahead / 48 behind; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Exact-head CI: 0 combined statuses, 0 push runs, 0 pull_request runs. Tests/build/lint and PostgreSQL replay/rollback not run.
- The candidate source snapshot remains `535f3242344f5548f835d365f90d16a51eb4c480`; the nine commits since `6e156a6...` touch only handoff and exception-ledger documents. This addendum is documentation-only; final ledger commit is the new branch tip.


### Run 13 accounting correction
A full-prefix audit confirmed all eight branches revalidated in run 13 were already listed in earlier ledger tables. The prior statement “8 new comparisons / 263 of 329” was an overcount. Correct cumulative register: **255/329 (77.5%), 74 remaining**. Run 13 adds zero new branch-count progress; live diff revalidation and exact #315/#318 migration blob equality remain valid. Do not double-count these exceptions.


## Automation run 14 — fresh GitHub audit — 2026-12-18 00:24 IST

### Live inventory and baseline pin
- Repository: `recruitosapp-collab/RecruitOS`. Branch pagination verified: 100 + 100 + 100 + 30 + terminal empty page = **330 branches**, including the candidate and **329 alternatives**.
- Open PR search was split into creation-date windows: 100 results for 2020-01-01..2026-12-10 and 7 for 2026-12-11..2026-12-17; 0 in 2026-12-18..2026-12-31. The search connector did not expose a complete open-PR enumeration; do not certify a fresh 288-open total from this result. Closed search returned 32. PR #321 was independently located and remains Open/Draft, targeting development. Its historical body contains stale audit snapshots; this run adds a current comment rather than overwriting its audit history.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; exact live HEAD from branch self-compare: **`db72246991fe8f95216f49361899a8ad2ef9ef2f`**. PR #321's indexed body still references earlier snapshots; a direct PR head field was not returned by the search connector, so exact PR-head equality cannot be freshly asserted from that response.
- Candidate vs main: **423 ahead / 1 behind**, 202 changed paths. Candidate vs development: **423 ahead / 48 behind**, 202 changed paths. Both comparisons share merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- The prior verified application comparison snapshot is `535f3242344f5548f835d365f90d16a51eb4c480`. Live compare from that snapshot to the current candidate shows **7 commits, all limited to the two audit documents**; application source therefore remains unchanged since that snapshot.

### Exact current-head validation
At exact live candidate HEAD `db72246991fe8f95216f49361899a8ad2ef9ef2f`:
- Combined status entries: **0**.
- Push workflow runs: **0**.
- Pull-request workflow runs: **0**.
- Fresh full tests/build/lint: **not run**.
- PostgreSQL 17 replay/rollback: **not run**.
- These are absence-of-evidence results, not passing CI.

### New branch comparisons in this run
Seven previously unrecorded branch refs were compared; one branch was already present in the prior ledger and is not double-counted.

| Branch | Ahead | Behind | Changed paths | SQL paths | Test/spec paths | Merge base |
|---|---:|---:|---:|---:|---:|---|
| `codex/platform-foundation-migration-ledger-reconcile-20261130` | 15 | 228 | 18 | 3 | 6 | `cd1b014...` |
| `codex/privacy-request-worker-api-20261128` | 499 | 423 | 239 | 53 | 91 | `b714c7a...` |
| `codex/webhook-receiver-transactional-inbox-20261128` | 662 | 423 | 273 | 54 | 94 | `b714c7a...` |
| `codex/normalized-partner-registry-webhooks-20261129` | 1,098 | 423 | 300 | 116 | 80 | `b714c7a...` |
| `codex/private-file-tenant-prefix-isolation-20261127` | 165 | 423 | 109 | 11 | 41 | `b714c7a...` |
| `codex/payment-ledger-webhook-outbox-20261129` | 988 | 423 | 300 | 114 | 81 | `b714c7a...` |
| `codex/public-api-agreement-detail-outbox-20261129` | 968 | 423 | 300 | 106 | 85 | `b714c7a...` |

Already recorded and revalidated, not counted again: `codex/tenant-session-rpc-active-membership-guard-20261127` (821 ahead / 613 behind, 98 paths, 28 SQL, 19 test/spec; merge base `49da3a27...`).

### Run 14 exception triage — provisional, branch-level
- **Critical review: 5** — migration-ledger reconciliation/postflight; DPDP privacy-request Worker workflow; transactional webhook inbox/claim/finalization; normalized partner registry/webhook authorization; tenant-prefix private-file isolation.
- **Useful/dependency review: 2** — payment-ledger webhook outbox and agreement-detail outbox/read integration. Their large diffs include substantial shared baseline paths; do not treat all changed paths as unique feature code.
- **Duplicate/superseded proven: 0** — no patch/blob equivalence proof established in this batch.
- **Conflict/blocked: 3 dependency-family flags** — distinct migration ancestry (`cd1b014...` versus `b714c7a...`); webhook inbox/partner/payment outbox overlap; private-document tenant isolation/privacy workflow overlap. These flags overlap the review categories, not additional branches.
- **Irrelevant/obsolete certified: 0**.
- Cumulative ancestry/path register: **262/329 (79.6%); 67 alternatives remain**. This is path/ancestry coverage, not semantic unique-change completion.

### Migration Audit & Fix coordination
- The platform-foundation migration-ledger branch has a distinct merge base `cd1b014...` and adds three SQL paths plus migration-ledger/postflight scripts and six test/spec paths. Reconcile its applied-version manifest and postflight assumptions against the candidate migration inventory before recovery.
- The privacy, webhook, partner, payment and agreement branches share merge base `b714c7a...` but contain 53–116 SQL paths in several large stacks. Review ordered migration dependencies, RLS/ACL, SECURITY DEFINER search paths, idempotency and tenant ownership at patch level; do not wholesale cherry-pick.
- Existing #315/#318 backup migration payload remains previously proven byte-identical; preserve both PRs and apply that payload once only after disposable PostgreSQL validation. #316 owner-bootstrap and #317 Cashfree remain review-only.
- No SQL was executed and no critical recovery PR was created because exact-head CI and disposable database evidence remain absent.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI/build/test/lint and PostgreSQL 17 replay/rollback are not certified.
- PR search did not provide a complete fresh open-PR census; PR #321 is confirmed open/draft via search, but current head equality was not exposed as a dedicated PR field.
- 67 alternatives remain for ancestry/path comparison; all prior deltas still require semantic patch-level accounting.
- Keep PR #321 Draft. No merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


## Scheduled baseline audit — 2026-12-18 01:26 IST (fresh connected GitHub run)

### Authoritative current pin (supersedes older snapshots above)
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`.
- Exact live candidate branch HEAD and PR #321 head SHA: `80c44fa966772f138b71c3bda4faff89021ad711`. GitHub PR metadata reports #321 Open/Draft, unmerged, base `development`, 427 commits, 202 changed files, mergeable=false. A direct compare of PR head SHA to the candidate branch ref returns identical (0 ahead/0 behind).
- Candidate vs `main`: 427 ahead / 1 behind; vs `development`: 427 ahead / 48 behind; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths. PR #321 remains the single reviewable baseline PR; keep Draft.
- Branch inventory fully paginated: 100 + 100 + 100 + 30 = **330 unique branches**, candidate excluded = **329 alternatives**.
- Fresh PR search returned 100 open results in the oldest broad date partition and 7 in 2026-12-11..2026-12-18; this connector's search result cap prevents a complete current open-PR census. Closed search returned 32; do not claim 288 open as freshly verified. #321 was independently fetched.

### Exact-head validation at `80c44fa966772f138b71c3bda4faff89021ad711`
- Combined status entries: **0**.
- Pull-request workflow runs: **0**.
- Push workflow runs: **0**.
- Fresh full tests/build/lint: **not run**.
- PostgreSQL 17 replay/rollback: **not run**.
- This is absence of CI evidence, not a passing result. Candidate remains not build-certified.

### Eight new branch comparisons against the exact candidate SHA
| Alternative branch | Ahead | Behind | Changed paths | SQL paths | Test/spec paths | Merge base | Provisional triage |
|---|---:|---:|---:|---:|---:|---|---|
| `codex/billing-owner-read-draft-catalogue-guard-20261130` | 13 | 232 | 5 | 0 | 2 | `cd1b014...` | Useful; billing read guard |
| `codex/billing-postgres-verification-bootstrap-20261202-r1` | 1 | 427 | 1 | 0 | 0 | `b714c7a...` | Useful/blocked; adds dedicated verification workflow |
| `codex/billing-preview-draft-catalogue-20261130` | 16 | 232 | 19 | 3 | 8 | `cd1b014...` | Critical review; billing preview/catalogue plus migration changes |
| `codex/billing-preview-draft-catalogue-clean-20261130` | 1 | 232 | 1 | 0 | 0 | `cd1b014...` | Conflict review; same Billing.jsx area, equivalence not proven |
| `codex/billing-refund-tax-review-ui-20261201-r1` | 657 | 427 | 257 | 42 | 99 | `b714c7a...` | Critical review; refund/tax UI and ledger integration |
| `codex/candidate-consent-relational-ledger-20261128` | 77 | 427 | 27 | 4 | 7 | `b714c7a...` | Critical review; consent relational persistence |
| `codex/candidate-registry-ats-reconciliation-20261127` | 228 | 427 | 168 | 37 | 60 | `b714c7a...` | Critical review; ATS/registry reconciliation |
| `codex/candidate-registry-integration-20261127` | 240 | 427 | 159 | 36 | 56 | `b714c7a...` | Critical review; overlapping registry integration stack |

- Cumulative ancestry/path comparison register: **270/329 (82.1%); 59 alternatives remain**. The eight refs above were not present in either prior handoff or exception ledger; no previously recorded branch was counted again. This is path/ancestry coverage, not semantic uniqueness certification.
- Batch counts: critical review **5**; useful/dependency review **2**; duplicate/superseded proven **0**; conflict/blocked family flags **3** (billing preview variants, separate `cd1b014...` vs `b714c7a...` ancestry, overlapping candidate-registry/ATS integration); irrelevant/obsolete certified **0**. Conflict flags overlap the review categories, not extra branches.

### Migration Audit & Fix coordination
- Two billing-preview branches have a distinct `cd1b014...` base and overlapping `Billing.jsx`, Worker billing routes, and migration paths. Reconcile against the candidate and each other at patch/blob level; do not cherry-pick the full branch.
- Candidate consent and ATS registry stacks share `b714c7a...` ancestry but add SQL and persistence paths. Validate ordered migration dependencies, RLS/grants, tenant scoping and rollback in a disposable PostgreSQL 17 environment before any selective recovery.
- The billing PostgreSQL verification workflow branch is not a test pass; inspect its workflow boundary and make it a reviewable change only after validating that it does not target Production/shared Supabase.
- No recovery PR was created because exact-head tests and disposable database evidence are absent.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI/build/tests/lint absent; 41-migration inventory is source verification, not replay evidence.
- PostgreSQL 17 ordered replay/rollback, RLS/FORCE RLS, effective grants, SECURITY DEFINER search-path, tenant isolation and webhook/payment idempotency remain uncertified.
- PR #321 remains Open/Draft/unmerged. No merge, direct push to `main` or `development`, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


### Inventory pagination correction — 2026-12-18 01:26 IST
The earlier statement that the current open-PR census was incomplete is superseded by finer non-overlapping creation-date partitions completed later in this same run. Open PR results: 17 (Nov 21–25) + 63 (Nov 26) + 76 (Nov 27) + 56 (Nov 28) + 39 (Nov 29) + 14 (Nov 30) + 16 (Dec 1–10) + 7 (Dec 11–18) = **288 open PRs**. July–October and Nov 1–20 returned zero. Closed search returned **20 merged + 12 closed-unmerged = 32**. Fresh total **320 PRs**. Branch inventory remains 330 total / 329 alternatives. Search partitions were non-overlapping; each individual result set remained below the 100-result cap.


## Scheduled baseline audit — 2026-12-18 02:25 IST (fresh GitHub connector run)

### Authoritative baseline and inventory
- Repository: `recruitosapp-collab/RecruitOS` only.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`.
- Exact branch HEAD and PR #321 head SHA: `1eb109d5150f3d5182b5ac113d61f7963f6c01f7`. Direct compare of the PR head SHA to the candidate branch ref is identical (0 ahead / 0 behind).
- PR #321: Open, Draft, unmerged, base `development`, 431 commits, 202 changed files, mergeable=false. Keep the existing PR; no duplicate PR created.
- Candidate vs `main`: 431 ahead / 1 behind; vs `development`: 431 ahead / 48 behind. Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Branch inventory fully paginated: 100 + 100 + 100 + 30 = **330 unique branches**, including candidate, so **329 alternatives**.
- Fresh non-overlapping PR search partitions: 17 (Nov 21–25), 63 (Nov 26), 76 (Nov 27), 56 (Nov 28), 39 (Nov 29), 14 (Nov 30), 16 (Dec 1–10), 7 (Dec 11–18) = **288 open PRs**. Closed search: **32**; last complete classification is 20 merged + 12 closed-unmerged. Total **320 PRs**.

### Exact-head CI evidence
At exact candidate/PR SHA `1eb109d5150f3d5182b5ac113d61f7963f6c01f7`:
- Combined status entries: **0**.
- Push workflow runs: **0**.
- Pull-request workflow runs: **0**.
- Fresh full tests/build/lint: **not run**.
- PostgreSQL 17 ordered migration replay and rollback: **not run**.
- Zero status/workflow entries are absence of evidence, not passing CI.

### Seven new branch comparisons (exact candidate SHA)
| Alternative branch | Ahead | Behind | Changed paths | SQL paths | Test/spec paths | Merge base |
|---|---:|---:|---:|---:|---:|---|
| `codex/candidate-registry-pipeline-integration-20261127` | 222 | 431 | 154 | 35 | 54 | `b714c7a...` |
| `codex/cashfree-ai-credit-topups-20261128-r1` | 426 | 431 | 149 | 18 | 57 | `b714c7a...` |
| `codex/cashfree-contract-fix-on-worker-route-chain-20261128` | 361 | 431 | 142 | 16 | 53 | `b714c7a...` |
| `codex/cashfree-payment-evidence-read-20261201-r1` | 578 | 431 | 245 | 39 | 91 | `b714c7a...` |
| `codex/cashfree-payment-verification-fail-closed` | 9 | 431 | 6 | 0 | 2 | `b714c7a...` |
| `codex/cashfree-refund-billing-ui-20261201-r1` | 647 | 431 | 257 | 42 | 99 | `b714c7a...` |
| `codex/cashfree-refund-evidence-read-20261201-r1` | 539 | 431 | 234 | 37 | 85 | `b714c7a...` |

Already-recorded branch revalidation, not counted: `codex/cashfree-node-sandbox-only-20261129-r1` (3 ahead / 431 behind; 3 paths; 0 SQL; 1 test/spec). All eight compared refs share merge base `b714c7a...`.

### Exception triage for this batch (provisional, not semantic equivalence proof)
- **Critical review: 6** — candidate-registry pipeline integration; Cashfree AI-credit top-ups; Cashfree Worker route-contract fix; payment-evidence read; fail-closed payment verification; refund billing UI and evidence-read integration (the last two overlap and must be reviewed together).
- **Useful/dependency review: 1** — Cashfree Node sandbox-only guard.
- **Duplicate/superseded proven: 0** — no exact patch/blob equivalence established in this batch.
- **Conflict/blocked dependency flags: 3** — payment evidence/top-up/refund ledger overlap; Cashfree route-contract/payment-verification overlap; candidate-registry pipeline versus prior ATS/registry integration stack. Flags overlap review categories and are not extra branches.
- **Irrelevant/obsolete certified: 0**.

### Comparison-count accounting correction
- The prior handoff/ledger stated **270/329** comparisons. A fresh full-branch-list versus exception-ledger name audit found only **148 distinct fully qualified `codex/...` refs** traceably present in the ledger text; 7 previously unlisted alternative branch refs were added above. To avoid carrying forward an unsupported cumulative count, the conservative traceable branch-name register is corrected to **155/329 (47.1%)**, with **174 alternatives not yet individually traceable by full branch ref** in the ledger. This is a documentation/accounting correction, not a claim that earlier tool comparisons did not happen; earlier runs may have compared branches without recording every full ref. Continue from the traceable register and do not reuse the unsupported 270 count unless a branch-by-branch source register is reconstructed.
- The other 177 branches (including non-`codex/` refs and candidate exclusion) are not counted as completed comparisons merely because their names appear elsewhere in narrative text.

### Migration Audit & Fix coordination
- The candidate source inventory previously verified 41/41 migration blobs against the recursive Git tree, with unique ordered timestamp prefixes. This proves source-byte consistency only, not SQL validity or replay success.
- The candidate backup-restore migration remains a known blocker: the source verification record identifies a malformed/unterminated `creditsDelta` regex and duplicated SQL tail in the candidate migration. Corrected alternative blob `c456bdff95cd880f97f7af2ff04e99df6e2c1d46` is preserved in #318; #315 carries the byte-identical migration payload. Do not apply twice; both PRs remain review-only.
- Candidate owner-bootstrap hardening #316 and Cashfree order-reference hardening #317 remain unvalidated by disposable PostgreSQL/regression tests.
- New Cashfree payment/top-up/refund branches add overlapping SQL and Worker paths (16–42 SQL paths per branch). Reconcile migration ordering, payment idempotency, webhook signature/raw-body validation, owner/tenant authorization, refund terminal-source rules and rollback in disposable PostgreSQL 17 before any selective recovery.
- Candidate-registry pipeline adds 35 SQL paths and 54 test/spec paths; reconcile against the already-recorded consent/ATS registry work before recovery.
- No migration was executed and no recovery PR was created because exact-head CI and disposable database evidence remain absent.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI/build/test/lint absent; candidate is not build-certified.
- PostgreSQL 17 ordered replay/rollback, RLS/FORCE RLS, effective grants, SECURITY DEFINER search-path, tenant isolation, webhook/payment idempotency and refund reconciliation remain uncertified.
- 174 alternative refs remain outside the conservative full-name traceable register; all path deltas still require semantic patch-level accounting.
- Keep PR #321 Draft and unmerged. No merge, direct push to `main`/`development`, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


## Scheduled comparison batch — 2026-12-18 03:24 IST

**Candidate:** `codex/recruitos-clean-consolidation-20261129` at exact SHA `58d32241d6e5d933411424becb74f6d388debd74`. Candidate-to-main: 434 ahead / 1 behind. Candidate-to-development: 434 ahead / 48 behind. Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`. Each comparison below is against that exact candidate SHA.

| Alternative branch | Ahead | Behind | Changed paths | SQL | Test/spec | Provisional classification |
|---|---:|---:|---:|---:|---:|---|
| `codex/cashfree-refund-evidence-read-projection-20261201-r1` | 536 | 434 | 231 | 38 | 81 | Useful/dependency review |
| `codex/cashfree-refund-initiation-20261201-r1` | 636 | 434 | 254 | 42 | 97 | Critical review |
| `codex/cashfree-refund-terminal-source-guard-20261201-r1` | 699 | 434 | 263 | 45 | 101 | Critical review |
| `codex/cashfree-refund-webhook-reconciliation-current-billing-20261201-r1` | 526 | 434 | 228 | 36 | 80 | Critical review |
| `codex/cashfree-sandbox-guard-current-worker-20261129-r1` | 229 | 434 | 56 | 4 | 18 | Useful/dependency review |
| `codex/cashfree-subscription-tax-snapshot-20261201-r1` | 572 | 434 | 239 | 38 | 87 | Useful/dependency review |
| `codex/cashfree-webhook-contract-fix-20261128` | 299 | 434 | 141 | 15 | 53 | Critical review |
| `codex/cashfree-webhook-event-status-consistency-20261129-r1` | 378 | 434 | 168 | 27 | 57 | Critical review |

All eight share merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Ahead/behind and path counts show divergence, not semantic uniqueness. Do not recover whole branches.

### Category counts for this batch
- Critical review: **5**.
- Useful/dependency review: **3**.
- Duplicate/superseded proven: **0**.
- Conflict/blocked family flags: **2** (refund lifecycle/evidence/reconciliation overlap; webhook contract/event-status overlap). These overlap the review categories and are not extra branches.
- Irrelevant/obsolete certified: **0**.
- **Confirmed semantically unique missing changes: not yet established**; all eight remain patch/blob-level review candidates until file-level semantic comparison is complete.

### Traceability correction
The preceding ledger's conservative register had 155/329 distinct fully qualified alternative refs. This batch adds 8 previously unlisted refs, producing **163/329 (49.5%)** traceable branch-name records and **166 remaining**. This is an auditable register count, not a claim that only 163 branches have ever had a mechanical compare. Do not revive unsupported 270/329 or 262/329 narrative counts without a full branch-to-result source register.

### Dependency and migration notes
- Refund initiation, evidence projection, terminal-source guard and refund/webhook reconciliation must be reviewed as one dependency family. Their 36–45 SQL paths overlap; inspect migration ordering, refund state machine, provider event idempotency, ledger invariants, terminal-source constraints, authorization and rollback in disposable PostgreSQL 17.
- Webhook contract and event-status consistency must be reviewed alongside existing PR #317. Candidate-vs-#317 source note: candidate handler blob `d6a09cfbf7a5b87110c98e72125e3aca8c0712ea`; #317 handler blob `df4a1d8939b6ac6f2dc2fdce77721fe876aafd9f`; regression test blob `566e0fcf49b6e1fcd175b044139c7245ccd82edf`. Candidate accepts missing incoming `cf_order_id` when a stored provider order exists; #317 rejects it. Keep #317 Draft pending automated regression and payment-event idempotency checks.
- Candidate backup migration remains defective per source audit; corrected byte-identical #315/#318 payload SHA is `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`. #316 owner-bootstrap security migration also awaits disposable PostgreSQL ACL/search_path validation.
- No SQL was executed and no recovery PR was created.


## Scheduled baseline consolidation audit — 2026-12-18 04:24 IST (fresh connected GitHub run)

### Authoritative baseline and inventory
- Repository: `recruitosapp-collab/RecruitOS` only.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; exact live branch HEAD and PR #321 head SHA at audit start: `430a9179a76a383766f8ba8b24b20ef62975fbe0`. Direct branch-ref/PR-head equality verified.
- PR #321: Open, Draft, unmerged, base `development`, 436 commits, 202 changed files, mergeable=false. Keep this as the single reviewable baseline PR; no duplicate PR created.
- Candidate vs `main`: 436 ahead / 1 behind; vs `development`: 436 ahead / 48 behind. Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Branch inventory fully paginated: 100 + 100 + 100 + 30 = **330 unique branches**, next cursor empty; candidate excluded = **329 alternatives**.
- Fresh non-overlapping open-PR date partitions: 17 (Nov 21–25), 63 (Nov 26), 76 (Nov 27), 56 (Nov 28), 39 (Nov 29), 14 (Nov 30), 16 (Dec 1–10), 7 (Dec 11–18) = **288 open PRs**. Closed search: **32**; prior closed-PR classification is 20 merged + 12 closed-unmerged. Total **320 PRs**.
- Candidate remains the coverage-leading inspected integration baseline (202 changed paths; prior source inventory 41 migration files and 94 test/spec paths). This is not a stability/release certification; 48 development-only commits remain unreconciled.

### Exact-head CI evidence
At exact candidate/PR SHA `430a9179a76a383766f8ba8b24b20ef62975fbe0`:
- Combined status entries: **0**.
- Pull-request workflow runs: **0**.
- Push workflow runs: **0**.
- Fresh full tests/build/lint: **not run**.
- PostgreSQL 17 ordered migration replay/rollback: **not run**.
- Zero status/workflow entries are absence of evidence, not a passing result. Candidate remains not CI/build-certified.

### Eight newly traceable alternative-branch comparisons
All compare against exact candidate SHA `430a9179a76a383766f8ba8b24b20ef62975fbe0`:

| Alternative branch | Ahead | Behind | Changed paths | SQL | Test/spec | Merge base | Provisional review |
|---|---:|---:|---:|---:|---:|---|---|
| `codex/cloudflare-api-health-endpoint-20261127` | 2 | 436 | 2 | 0 | 1 | `b714c7a...` | Useful; Worker health endpoint and test |
| `codex/concurrent-tenant-store-session-isolation-v2` | 4 | 436 | 4 | 0 | 2 | `b714c7a...` | Critical security review; session/tenant stores |
| `codex/core-ats-crm-consolidation-20261127` | 147 | 436 | 131 | 27 | 44 | `b714c7a...` | Critical review; broad ATS/CRM + registry/migration stack |
| `codex/core-replacement-guarantee-lifecycle` | 33 | 436 | 14 | 0 | 2 | `b714c7a...` | Useful; replacement-guarantee lifecycle |
| `codex/core-reporting-regressions-20261130` | 8 | 241 | 6 | 0 | 3 | `cd1b014...` | Useful but blocked for ancestry reconciliation |
| `codex/core-split-payment-allocations` | 959 | 626 | 116 | 26 | 27 | `49da3a27...` | Critical review; distinct payment allocation ancestry and workflow changes |
| `codex/core-vendor-invoice-document-lock` | 309 | 436 | 59 | 6 | 25 | `b714c7a...` | Critical review; invoice-document locking and vendor payout dependencies |
| `codex/core-vendor-payout-atomic-ledger` | 287 | 436 | 55 | 5 | 23 | `b714c7a...` | Critical review; atomic vendor payout ledger |

The branch-list-to-ledger reconciliation found 160 previously recorded full branch refs that still exist among the 329 alternatives. These 8 new refs increase the conservative traceable register to **168/329 (51.1%)**, leaving **161 alternatives** not yet individually traceable. This is a conservative register count, not a claim that earlier unregistered mechanical comparisons never occurred. Do not reuse the unsupported 270/329 narrative total.

### Exception triage for this batch (provisional; semantic uniqueness not yet proven)
- **Critical review: 5** — tenant/session isolation; core ATS/CRM consolidation; split payment allocations; vendor invoice-document lock; vendor payout atomic ledger.
- **Useful/dependency review: 3** — Cloudflare health endpoint; replacement-guarantee lifecycle; reporting regression tests.
- **Duplicate/superseded proven: 0** — no exact patch/blob equivalence established in this batch.
- **Conflict/blocked dependency flags: 3** — split-payment branch has a distinct `49da3a27...` ancestry and includes CI/Cloudflare production workflow paths that require security boundary review; reporting branch has distinct `cd1b014...` ancestry; vendor invoice-lock and payout-ledger branches overlap on shared vendor payout files/migrations and require patch-level reconciliation. Flags overlap review groups, not extra branches.
- **Irrelevant/obsolete certified: 0**.
- Ahead/behind and path counts are divergence evidence only. The 131-file ATS/CRM branch and 116-file split-payment branch are not confirmed as wholly unique missing features; compare patches/blob content and migration dependency closure before selective recovery.

### Migration Audit & Fix coordination
- ATS/CRM branch adds 27 SQL paths and 44 test/spec paths. Reconcile candidate registry, candidate/interview/placement/recruiter-incentive, agreement/client/requirement registry, AI-credit and tenant-session migrations; validate RLS/grants and SECURITY DEFINER search paths.
- Split-payment branch adds 26 SQL paths and has distinct merge base `49da3a27...`; its diff also changes `.github/workflows/ci.yml` and `.github/workflows/cloudflare-production-deploy.yml`. Treat this as blocked until workflow permissions/targets and payment allocation idempotency/ledger constraints are reviewed. Do not run or merge its workflow changes.
- Vendor invoice-document lock and vendor payout atomic-ledger branches overlap on `server/vendorPayout*`, invoice-lock code and migrations. Compare exact patch/blob changes and establish ordering/rollback in disposable PostgreSQL 17 before selective recovery.
- Existing backup restore defect remains: candidate migration has malformed/unterminated `creditsDelta` validation and duplicated SQL tail; corrected payload SHA `c456bdff95cd880f97f7af2ff04e99df6e2c1d46` is preserved by #318 and byte-identical in #315. Do not apply twice. #316 owner-bootstrap and #317 Cashfree provider-order hardening remain review-only.
- No SQL was executed and no recovery PR was created because exact-head CI and disposable PostgreSQL evidence are absent.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI/build/test/lint evidence absent.
- PostgreSQL 17 ordered replay/rollback, RLS/FORCE RLS, effective grants, SECURITY DEFINER search-path, tenant isolation, payment allocation and vendor payout idempotency remain uncertified.
- 161 alternative refs remain outside the conservative full-name register; all path deltas still require semantic patch-level accounting.
- Keep PR #321 Draft and unmerged. No merge, direct push to `main`/`development`, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


## 2026-12-18 05:30 IST — run 11 comparison batch

Candidate exact head / PR #321 head: `d8110196cecd86c6e1c701368e1de97567e4342b`. Candidate is 439 ahead / 1 behind `main`, 439 ahead / 48 behind `development`; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`. PR #321 remains Open/Draft/unmerged, target development, 439 commits, 202 changed files, mergeable=false.

Twenty branch comparisons and exact ahead/behind/path/SQL/test counts are recorded in `RECRUITOS_CONTINUOUS_HANDOFF.md` under the run 11 section. All twenty share the common base. Provisional triage: 7 critical review, 5 useful/dependency review, 4 overlapping conflict flags; 0 exact duplicates proven; 0 obsolete certified. No whole branch is certified as semantically unique based only on path counts.

Traceable branch register: 168 prior + 20 newly named branches = **188/329 (57.1%)**; 141 alternative refs remain unregistered. This is branch-name traceability, not full semantic accounting. Do not repeat the unsupported 270/329 figure.

Exact candidate-head CI: 0 combined statuses, 0 pull_request runs, 0 push runs; tests/build/lint and PostgreSQL 17 replay/rollback not run. Known blockers: 48 development-only commits; backup migration defect (#318 corrected payload identical to #315); #316 owner-bootstrap and #317 Cashfree hardening pending; agreement registry SQL and AI-credit reservation/FIFO/refund/backup migration variants require disposable PostgreSQL 17 ordering/rollback review.

No SQL, recovery PR, merge, protected-branch write, deployment, Production/shared Supabase write, payment, DNS or secrets/configuration change.


## Scheduled comparison batch — 2026-12-18 06:27 IST

Candidate `codex/recruitos-clean-consolidation-20261129` exact HEAD `7005711f2fa5d8f1cd3e1e704b5d1b428d1c381a`; main 441 ahead/1 behind; development 441 ahead/48 behind; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Twenty branch comparisons, exact metrics, provisional triage, migration notes and blockers are recorded in the Continuous Handoff dated 06:27 IST. The full-name traceable register is now 190/329, leaving 139 unregistered; this is not semantic consolidation completion. PR #321 remains Open/Draft/unmerged and its head equals the candidate SHA. Exact-head combined statuses 0, pull_request runs 0, push runs 0; tests/build/lint and PostgreSQL replay/rollback not run. No migration execution, recovery PR, merge, deployment, Production/shared Supabase write, or configuration change.

## Scheduled baseline consolidation — 2026-12-18 07:24 IST (fresh connected GitHub run)

### Candidate and inventory
- Repository: recruitosapp-collab/RecruitOS only.
- Candidate: codex/recruitos-clean-consolidation-20261129; exact live branch HEAD and PR #321 HEAD verified as 87890f7e693e226eb4dc67565d4db33a414bd446.
- PR #321: Open, Draft, unmerged; base development; 443 commits; 202 changed files; mergeable=false. Keep the existing PR as the single reviewable baseline; no duplicate PR created.
- Candidate vs main: 443 ahead / 1 behind. Candidate vs development: 443 ahead / 48 behind. Common merge base: b714c7a6840ca05a1760b106e3437d2c2667beba; 202 changed paths.
- Fresh branch pagination: 100 + 100 + 100 + 30 = 330 branches; terminal page reached; 329 alternatives after excluding candidate.
- Fresh non-overlapping open PR partitions: 17, 63, 76, 56, 39, 14, 16, 7 = 288 open PRs. Closed census remains 32; prior full classification 20 merged + 12 closed unmerged; total 320.
- Candidate remains the coverage-leading inspected integration baseline: 202 changed paths; prior source inventory 41 migration SQL files and 94 test/spec paths. This is not a stability/release certification.

### Exact-head CI evidence
At exact candidate/PR HEAD 87890f7e693e226eb4dc67565d4db33a414bd446:
- Combined status entries: 0.
- Pull-request workflow runs: 0.
- Push workflow runs: 0.
- Fresh full tests/build/lint: not run.
- PostgreSQL 17 ordered migration replay/rollback: not run.
- Zero status/workflow entries mean no current evidence, not passing CI. Candidate is not CI/build-certified.

### Eight newly compared alternatives
| Alternative branch | Ahead | Behind | Changed paths | SQL paths | Test/spec paths | Merge base |
|---|---:|---:|---:|---:|---:|---|
| codex/core-vendor-payout-ledger-reconciliation | 931 | 633 | 114 | 26 | 26 | 49da3a27... |
| codex/core-vendor-payout-payment-ledger | 1005 | 633 | 120 | 26 | 29 | 49da3a27... |
| codex/core-vendor-payout-tax-reconciliation | 983 | 633 | 119 | 26 | 28 | 49da3a27... |
| codex/credit-note-net-gross-tax-reconciliation | 1097 | 633 | 133 | 30 | 31 | 49da3a27... |
| codex/data-migration-active-owner-membership-guard-20261129-r1 | 321 | 443 | 100 | 13 | 34 | b714c7a... |
| codex/data-migration-ambiguous-commit-recovery-20261128-r2 | 703 | 443 | 280 | 55 | 97 | b714c7a... |
| codex/data-migration-atomic-attachments-current-api-20261129-r1 | 341 | 443 | 106 | 15 | 37 | b714c7a... |
| codex/data-migration-atomic-owner-rpc-guard-20261129-r1 | 346 | 443 | 108 | 15 | 35 | b714c7a... |

Four payout/credit-note branches share separate 49da3a27 ancestry. Four data-migration branches share b714c7a. Ahead/behind and path counts show divergence, not semantic uniqueness.

### Exception triage (provisional)
- Critical review: 6 — vendor payout reconciliation/payment ledger/tax reconciliation (one coupled finance family); credit-note net/gross/tax reconciliation; active owner/membership guard; ambiguous commit recovery.
- Useful/dependency review: 2 — atomic attachments/current API; atomic owner-RPC guard.
- Duplicate/superseded proven: 0 — no exact patch/blob equivalence established.
- Conflict/blocked flags: 3 — separate payout/credit-note ancestry; overlapping payout/payment/tax/credit-note accounting invariants; ambiguous-commit recovery overlaps data migration and attachment/current API transaction boundaries. Flags overlap review categories, not extra branches.
- Irrelevant/obsolete certified: 0.
- Semantic uniqueness must be established by patch/blob and dependency comparison before recovery.

### Migration Audit & Fix coordination
- Vendor payout family has 26 SQL paths per branch across payout reconciliation, payment ledger and tax reconciliation; credit-note branch has 30 SQL paths. Reconcile migration order, gross/net/tax arithmetic, payout allocation idempotency, invoice/credit-note linkage, tenant ownership, RLS/grants, rollback and replay in disposable PostgreSQL 17.
- Vendor finance family has separate 49da3a27 ancestry; do not cherry-pick into the main integration family until its base and dependency closure are reconciled.
- Data-migration active-owner guard has 13 SQL and 34 test/spec paths. Verify effective membership/owner checks and fail-closed behavior across RPC/Worker routes.
- Ambiguous commit recovery has 55 SQL and 97 test/spec paths; review transaction outcome detection, idempotency keys, retry safety, partial commit recovery and attachment consistency before selective recovery.
- Attachment/current API and owner-RPC guards have 15 SQL paths each; reconcile with ambiguous-commit recovery and current candidate API contracts.
- No SQL was executed; no recovery PR was created because exact-head CI and disposable PostgreSQL evidence remain absent.

### Traceable progress and blockers
- Previous authoritative conservative register: 190/329. Eight branch refs above were absent from the prior full-name register and are now added: 198/329 (60.2%); 131 alternatives remain unregistered individually. This is branch-name traceability, not semantic consolidation completion.
- Blockers: 48 development-only commits; exact-head CI/build/test/lint absent; PostgreSQL 17 ordered replay/rollback and RLS/grant/SECURITY DEFINER checks absent; #315/#318 backup correction selection and #316/#317 security regressions pending; finance and data-migration ancestry/dependency families unresolved; 131 alternative refs remain to compare and semantically account.
- Keep PR #321 Draft and unmerged. No merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.

## Scheduled baseline exception batch — 2026-12-18 08:26 IST (fresh connected GitHub run)

### Authoritative candidate and inventory
- Repository: `recruitosapp-collab/RecruitOS` only.
- Candidate: `codex/recruitos-clean-consolidation-20261129`; exact live branch HEAD: `f0b7cb8321a1292fe5f4bff169fdc70b436db7f8`.
- PR #321: Open, Draft, unmerged; base `development`; exact PR head equals branch HEAD; 445 commits, 202 changed files, mergeable=false. Keep as the single reviewable baseline PR.
- Candidate vs `main`: 445 ahead / 1 behind; vs `development`: 445 ahead / 48 behind. Common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Branch inventory freshly paginated: 100 + 100 + 100 + 30 = **330 unique branches**, terminal cursor empty; 329 alternatives excluding candidate.
- Open PR census freshly re-run in non-overlapping date partitions: 17 (Nov 21–25), 63 (Nov 26), 76 (Nov 27), 56 (Nov 28), 39 (Nov 29), 14 (Nov 30), 16 (Dec 1–10), 7 (Dec 11–18) = **288 open**. Closed PR search: **32**. Total 320. Historical closed split 20 merged / 12 closed unmerged was not independently re-derived in this run.
- Candidate remains the coverage-leading inspected baseline: 202 changed paths; prior source inventory 41 timestamped SQL migrations and 94 test/spec paths. Candidate superiority is relative coverage/ancestry evidence, not release stability certification. Candidate is 445 commits ahead of main and development; development still has 48 commits absent from candidate.

### Exact-head validation
At exact branch/PR SHA `f0b7cb8321a1292fe5f4bff169fdc70b436db7f8`:
- Combined status entries: **0**.
- Pull-request workflow runs: **0**.
- Push workflow runs: **0**.
- Fresh full tests/build/lint: **not run**.
- PostgreSQL 17 ordered replay/rollback and RLS/ACL/SECURITY DEFINER checks: **not run**.
- Zero status/workflow entries are absence of evidence, not successful CI. Candidate is not CI/build-certified.

### Eight newly traceable alternative branch comparisons
Each comparison is against exact candidate SHA `f0b7cb8321a1292fe5f4bff169fdc70b436db7f8`:

| Alternative branch | Ahead | Behind | Changed paths | SQL paths | Test/spec paths | Merge base |
|---|---:|---:|---:|---:|---:|---|
| `codex/data-migration-attachment-preview-authorization-20261128-r1` | 701 | 445 | 280 | 55 | 97 | `b714c7a...` |
| `codex/data-migration-chunk-context-aad-20261128-r1` | 687 | 445 | 280 | 55 | 97 | `b714c7a...` |
| `codex/data-migration-client-owner-mapping-20261129-r13` | 217 | 445 | 70 | 8 | 26 | `b714c7a...` |
| `codex/data-migration-csv-parser-strict-20261128-r6` | 744 | 445 | 284 | 57 | 99 | `b714c7a...` |
| `codex/data-migration-csv-spreadsheet-formula-guard-20261129-r1` | 381 | 445 | 168 | 27 | 57 | `b714c7a...` |
| `codex/data-migration-current-platform-owner-attachments-20261129-r3` | 364 | 445 | 124 | 17 | 40 | `b714c7a...` |
| `codex/data-migration-database-manifest-guard-20261128-r5` | 739 | 445 | 284 | 57 | 99 | `b714c7a...` |
| `codex/data-migration-durable-attachment-resume-20261129-r1` | 366 | 445 | 112 | 16 | 37 | `b714c7a...` |

All eight share merge base `b714c7a...`. The attachment-preview and chunk-context variants share 280 paths / 55 SQL / 97 test paths; CSV-parser and database-manifest variants share 284 / 57 / 99. These are overlapping candidate families, not proven duplicates. Ahead/behind and path counts alone do not establish semantic uniqueness.

### Exception triage for this batch (provisional; patch-level semantic uniqueness pending)
- Critical review: **5** — attachment preview authorization; chunk-context AAD; strict CSV parser; spreadsheet formula guard; database migration manifest guard.
- Useful/dependency review: **3** — client-owner mapping; current platform-owner attachments; durable attachment resume.
- Duplicate/superseded proven: **0** — similar path/count profiles are not exact patch/blob equivalence.
- Conflict/blocked family flags: **3** — attachment preview vs chunk-context AAD; CSV parser vs database manifest guard; owner mapping/current-owner attachment/resume transaction dependencies. Flags overlap review categories and are not extra branches.
- Irrelevant/obsolete certified: **0**.
- New branch refs absent from the prior register: 8. Previous conservative traceable register 198/329; now **206/329 (62.6%)**, leaving **123 alternatives** not yet individually registered. This is traceable branch-name coverage, not semantic consolidation completion.

### Migration Audit & Fix coordination
- Attachment-preview authorization and chunk-context AAD require tenant-bound object authorization, authenticated encryption AAD binding, key/version compatibility, no cross-tenant path traversal, and backward-compatible restore tests.
- Strict CSV parsing and spreadsheet-formula protection require parser limits, delimiter/encoding edge cases, formula-prefix neutralization, upload size/decompression limits and regression tests. Database-manifest guard must validate expected migration identities/checksums and fail closed without silently skipping applied migrations.
- Client-owner mapping, current platform-owner attachments and durable resume require owner/member authorization, object ownership checks, retry/idempotency and partial-resume consistency. Reconcile the shared 8/17/16 SQL-path families in disposable PostgreSQL 17 before recovery.
- These branches include `.github/workflows/cloudflare-production-deploy.yml` in their changed paths; do not recover workflow edits without a separate permissions/target review. No workflow/deployment change was made.
- Existing backup correction (#315/#318), owner-bootstrap (#316) and Cashfree order guard (#317) remain pending disposable replay/security regression validation. No SQL was executed and no recovery PR was created.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI/build/test/lint evidence absent; PostgreSQL 17 replay/rollback, RLS/grants/FORCE RLS and SECURITY DEFINER checks absent.
- #315/#318 backup correction selection and #316/#317 security regression validation pending.
- 123 alternative branch refs remain outside the conservative individually traceable register; all deltas still require semantic accounting.
- Keep PR #321 Draft and unmerged. No merge, direct push to `main`/`development`, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


## 2026-12-18 09:29 IST — export/import/owner migration comparison batch

Candidate exact branch/PR HEAD: `505128205a70996472cd155771b6003ae74538cc`; PR #321 remains Open/Draft/unmerged, base development, 447 commits, 202 changed files, mergeable=false. Candidate vs main 447 ahead/1 behind; vs development 447 ahead/48 behind; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`. Fresh branch inventory 330 (329 alternatives). Last complete PR census 320 (288 open, 32 closed); current created-on-2026-12-18 open PR search returned zero.

| Alternative branch | Ahead | Behind | Paths | SQL | Test/spec | Merge base | Provisional class |
|---|---:|---:|---:|---:|---:|---|---|
| `codex/data-migration-export-snapshot-consistency-20261129-r1` | 376 | 447 | 168 | 27 | 57 | `b714c7a...` | Critical review |
| `codex/data-migration-export-snapshot-current-main-20261129-r1` | 391 | 447 | 142 | 18 | 43 | `b714c7a...` | Useful/conflict family |
| `codex/data-migration-import-submission-conflicts-20261129-r1` | 318 | 447 | 100 | 13 | 34 | `b714c7a...` | Critical review |
| `codex/data-migration-jobs-foundation-20261128-r1` | 553 | 447 | 170 | 18 | 66 | `b714c7a...` | Critical review |
| `codex/data-migration-owner-attachments-current-main-20261129-r1` | 388 | 447 | 142 | 18 | 43 | `b714c7a...` | Useful/conflict family |
| `codex/data-migration-owner-attachments-main-r1-20261129` | 368 | 447 | 130 | 17 | 41 | `b714c7a...` | Useful/conflict family |
| `codex/data-migration-preserve-business-owner-links-20261129-r12` | 797 | 447 | 284 | 57 | 99 | `b714c7a...` | Critical review |
| `codex/data-migration-preview-tenant-e2e-20261129-r1` | 223 | 447 | 70 | 8 | 26 | `b714c7a...` | Useful |

All eight share b714c7a ancestry and all change `.github/workflows/cloudflare-production-deploy.yml`. Three blocked/conflict families: export snapshot variants; owner-attachment variants; production deployment workflow boundary. Exact duplicates proven: 0. Irrelevant/obsolete certified: 0. Counts are provisional review triage; path overlap is not semantic duplicate proof.

Migration review: export snapshot consistency needs watermark/quiescence/retry/restore checks; import/submission conflict handling needs idempotency and duplicate prevention; migration-jobs foundation needs lease/retry/tenant-state validation; owner attachments and business-owner links need authorization, encrypted AAD and tenant-path checks. The 57-SQL/99-test business-owner branch requires migration ordering/dependency mapping. No SQL or workflow executed, no recovery PR.

Traceable branch register: prior 206/329 + 8 new = 214/329 (65.0%); 115 remain individually unregistered. This is not semantic consolidation completion. Exact candidate-head CI: 0 combined statuses, 0 pull_request runs, 0 push runs; tests/build/lint and PostgreSQL 17 replay/rollback not run. Blockers also include 48 development-only commits and pending #315/#318, #316, #317 validation. No merge, protected-branch write, force-push, deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


## 2026-12-18 10:25 IST — fresh ten-branch comparison batch

The authoritative run evidence and complete per-branch ahead/behind/path/SQL/test counts are recorded in `RECRUITOS_CONTINUOUS_HANDOFF.md` under the 10:25 IST section. This batch contains four ancestry families (`170be913...`, `cd1b014...`, `b714c7a...`, `5ac174ea...`), so changes are not safe to cherry-pick as one stack. Provisional triage: critical review — backup correction, Cashfree order-reference hardening, raw-body webhook signature verification, tenant-store/session isolation; useful/dependency review — client inactive status, issued-invoice collection guard, Cloudflare route parity, Cloudflare-only marker; exact duplicates proven 0; conflict/blocked ancestry/workflow families 3; irrelevant/obsolete certified 0. No recovery PR or migration execution. Existing backup #315/#318, owner-bootstrap #316 and Cashfree #317 remain review-only pending disposable PostgreSQL/security tests. The branch-name register remains 214/329 pending overlap reconciliation; do not inflate it by counting revalidations as new refs.


## 2026-12-18 12:24 IST — scheduled fresh baseline/exception run — eight-branch comparison batch

Candidate exact SHA `ab007c1bd71ea77e3beeab6047c49c4d6aeba386`; PR #321 Open/Draft/unmerged targeting development. Inventory: 330 branches (329 alternatives); 320 PRs (288 open, 20 merged, 12 closed unmerged). Candidate/main 452 ahead/1 behind; candidate/development 452 ahead/48 behind; common merge base `b714c7a...`.

| Branch | Head SHA | Ahead | Behind | Paths returned | SQL | Test/spec | Merge base |
|---|---|---:|---:|---:|---:|---:|---|
| `codex/normalized-partner-registry-webhooks-20261129` | `0c2c001e266622a1fe7a2154212384fdcc09a529` | 1098 | 452 | 300 (cap) | 116 | 80 | `b714c7a...` |
| `codex/payment-ledger-webhook-outbox-20261129` | `45cc2672a1474297b9abee794d78e32bd7e3c9bc` | 988 | 452 | 300 (cap) | 114 | 81 | `b714c7a...` |
| `codex/platform-foundation-migration-ledger-reconcile-20261130` | `9bbf862c2a8376b296d95825da678373c7799494` | 15 | 257 | 18 | 3 | 6 | `cd1b014...` |
| `codex/preview-shared-db-write-guard-20261202-r1` | `18cce8a8449691bb5e17ce5436ea025ac7a91e8a` | 749 | 452 | 265 | 45 | 102 | `b714c7a...` |
| `codex/public-api-active-owner-membership-guard-20261129-r1` | `c43184799fe72d68c608f150d3cbf4f0e7ea4c69` | 327 | 452 | 101 | 14 | 34 | `b714c7a...` |
| `codex/data-migration-root-attachment-authorization-20261129-r14` | `5ffe5547c49b5a0a6fc532219d62fad0df9fd2e3` | 220 | 452 | 70 | 8 | 26 | `b714c7a...` |
| `codex/data-migration-security-hardening-20261128-r1` | `f8e2c845ea62b10044f96679ef08dd8d7063db42` | 579 | 452 | 172 | 18 | 67 | `b714c7a...` |
| `codex/data-migration-source-manifest-idempotency-20261128-r4` | `3da056aecdc3e2729139970743168b94d48e4960` | 728 | 452 | 282 | 56 | 98 | `b714c7a...` |

Provisional triage: critical review 5 (preview DB write guard, active-owner membership, root attachment authorization, data-migration security, source-manifest idempotency); useful/dependency review 3 (partner registry/webhooks, payment-ledger outbox, platform-foundation ledger); exact duplicates proven 0; conflict/blocked flags 3 (separate cd1b014 ancestry, overlapping finance/webhook contracts, production/preview workflow boundary); irrelevant/obsolete certified 0. Four names are new to the prior register: 218/329 traceable, 111 unregistered. These are triage categories, not semantic uniqueness claims.

Migration review: no shared Supabase access; inspect owner/member and attachment authorization, RLS/grants, SECURITY DEFINER search_path and migration manifest identity/checksum; disposable PostgreSQL 17 replay/rollback only after source/dependency review. Separate platform-foundation ancestry before recovery. No SQL execution, recovery PR, workflow modification, merge or production/configuration write.

Exact candidate-head CI: 0 combined status entries, 0 pull_request runs, 0 push runs; fresh tests/build/lint and PostgreSQL replay/rollback not run. Keep PR #321 Draft. 48 development-only commits remain; all remaining alternatives require semantic accounting.


## 2026-12-18 13:25 IST — scheduled baseline refresh and eight-branch comparison batch

### Authoritative candidate and inventory
- Repository scope: `recruitosapp-collab/RecruitOS` only.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`.
- Exact branch HEAD and PR #321 HEAD before this run's documentation-only commits: `ff8501ce3d0fa42df5a32497ceb59d7912b14f95`.
- PR #321: Open, Draft, unmerged; base `development`; 454 commits; 202 changed files; mergeable=false. Retain this single reviewable baseline PR.
- Candidate vs `main`: 454 ahead / 1 behind. Candidate vs `development`: 454 ahead / 48 behind. Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Branch inventory freshly paginated: 100 + 100 + 100 + 30 = **330 unique branches**; terminal cursor returned zero additional branches; 329 alternatives excluding candidate.
- Open PRs freshly rechecked in eight non-overlapping created-date partitions: 17 + 63 + 76 + 56 + 39 + 14 + 16 + 7 = **288 open**. Closed PR search: **32**, split freshly rechecked as **20 merged + 12 closed unmerged**. Total unique PR census: **320**. A separate unpartitioned open search returned 100 due result cap; date partitions remove that truncation.

### Exact-head CI evidence
At candidate SHA `ff8501ce3d0fa42df5a32497ceb59d7912b14f95`:
- Combined status entries: **0**.
- Pull-request workflow runs: **0**.
- Push workflow runs: **0**.
- Fresh full tests/build/lint: **not run**.
- PostgreSQL 17 ordered replay/rollback and RLS/ACL/SECURITY DEFINER catalog checks: **not run**.
- Zero statuses/runs are absence of evidence, not a passing result. Keep PR #321 Draft.

### Eight automated comparisons against the exact candidate SHA
| Alternative branch | Ahead | Behind | Changed paths returned | SQL paths | Test/spec paths | Merge base | New to register? |
|---|---:|---:|---:|---:|---:|---|---|
| `codex/data-migration-public-api-integration-20261129-r1` | 316 | 454 | 100 | 13 | 34 | `b714c7a...` | Yes |
| `codex/data-migration-reconcile-current-worker-20261129-r1` | 254 | 454 | 77 | 8 | 28 | `b714c7a...` | Yes |
| `codex/data-migration-serialized-reconcile-20261128-r3` | 711 | 454 | 282 | 56 | 98 | `b714c7a...` | Yes |
| `codex/data-migration-source-row-errors-20261129-r11` | 786 | 454 | 284 | 57 | 99 | `b714c7a...` | Yes |
| `codex/data-migration-submission-portability-20261129-r10` | 777 | 454 | 284 | 57 | 99 | `b714c7a...` | Yes |
| `codex/data-migration-tabular-bounds-20261128-r7` | 750 | 454 | 284 | 57 | 99 | `b714c7a...` | Yes |
| `codex/data-migration-xlsx-bounded-decompression-20261128-r1` | 686 | 454 | 278 | 54 | 96 | `b714c7a...` | No — already registered |
| `codex/data-migration-xlsx-row-integrity-20261128-r8` | 761 | 454 | 284 | 57 | 99 | `b714c7a...` | Yes |

All eight share merge base `b714c7a...`. Every compared branch's changed-file list includes `.github/workflows/cloudflare-production-deploy.yml`; workflow/deployment edits remain blocked from recovery pending separate permissions, branch-filter and target review. Path counts are Compare API returned paths, not proof of semantic uniqueness.

### Exception triage for this batch (provisional)
- Critical review: **5** — serialized reconciliation; source-row error preservation; submission portability; tabular bounds; XLSX row integrity. Validate transaction ordering, idempotency, source-row provenance, bounded parsing/decompression, and tenant-safe import/export behavior.
- Useful/dependency review: **2** — Public API integration; current Worker reconciliation. Check route parity, active-owner authorization and API compatibility.
- Revalidated/previously registered: **1** — XLSX bounded decompression; no new register credit.
- Duplicate/superseded proven: **0**. Shared merge base and similar path counts do not prove duplicate implementation.
- Conflict/blocked flags: **2** — overlapping serialized reconcile/import/export migration families; production workflow changes in all eight branches. Flags overlap review categories, not extra branches.
- Irrelevant/obsolete certified: **0**.
- Previous authoritative traceable register: 214/329. Seven branch refs were absent from both existing handoff and exception ledger and are added in this run: **221/329 (67.2%)**, with **108** alternatives not yet individually registered. This remains branch-name traceability, not complete semantic accounting.

### Migration Audit & Fix coordination
- Reconcile the 56–57 SQL-path branches as a dependency family before selecting any patch. Verify source manifest ordering/checksum, serialized transaction outcome detection, retry idempotency, partial-commit recovery, and rollback in disposable PostgreSQL 17.
- Source-row errors and submission portability: preserve original CSV/XLSX rows, deterministic error mapping, duplicate-submission guards, tenant/owner linkage, and import retry semantics.
- Tabular bounds/XLSX row integrity: enforce file/row/cell/decompression limits, XML boundary checks, malformed archive rejection and regression tests.
- Public API/current Worker branches: compare route/method/auth parity and active membership enforcement; do not import production workflow changes.
- No SQL executed, no shared/Production Supabase accessed, no workflow changed, no recovery PR created, and no merge/deployment performed.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI/build/test/lint and disposable PostgreSQL 17 replay/rollback/security-catalog evidence remain absent.
- Existing #315/#318 backup migration choice, #316 owner-bootstrap and #317 Cashfree security regression validation remain pending.
- 108 alternative branch refs remain outside the conservative individually traceable register; all branch deltas still require semantic accounting.
- Preserve PR #321 as Draft. No direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration changes.


## 2026-12-18 14:26 IST — worker/billing/migration branch comparison batch

Comparison target: candidate branch `codex/recruitos-clean-consolidation-20261129`, exact live HEAD `89559b8b7901874a873a239091902a7d91f596c3`; application-source snapshot `ff8501ce3d0fa42df5a32497ceb59d7912b14f95`. Common merge base for the eight compared branches: `b714c7a6840ca05a1760b106e3437d2c2667beba`.

| Branch | Ahead | Behind | Changed paths | New in ledger? |
|---|---:|---:|---:|---|
| `codex/worker-backup-restore` | 109 | 456 | 38 | No |
| `codex/worker-billing-lifecycle-cashfree-sandbox-20261127` | 295 | 456 | 141 | No |
| `codex/worker-billing-lifecycle-integrated-20261128` | 413 | 456 | 231 | No |
| `codex/worker-billing-read-api` | 10 | 456 | 6 | No |
| `codex/worker-billing-route-registration-20261128-r1` | 356 | 456 | 142 | No |
| `codex/worker-billing-subscription-cashfree-current-20261129-r5` | 402 | 456 | 149 | No |
| `codex/worker-cashfree-sandbox-routes-20261129-r1` | 442 | 456 | 159 | No |
| `codex/worker-concurrent-tenant-context-regression` | 144 | 456 | 47 | No |
| `codex/worker-cross-tenant-store-session-tests` | 118 | 456 | 40 | Yes |
| `codex/worker-cutover-integration-main-20261128-r11` | 401 | 456 | 141 | Yes |
| `codex/worker-data-migration-current-foundation-20261129-r1` | 271 | 456 | 76 | Yes |
| `codex/worker-gemini-current-data-migration-20261129-r1` | 436 | 456 | 128 | Yes |

### Provisional exception classification for newly registered changes
- Critical review (3): cross-tenant/session test family; current data-migration foundation; Gemini/data-migration integration. Require code-level patch review, tenant negative tests, manifest identity and disposable PostgreSQL 17 ordered replay/rollback before recovery.
- Useful/dependency review (1): cutover integration inventory; do not treat deployment workflow changes as application-only.
- Duplicate/superseded proven (0): same ancestry or overlapping path names are not proof of equivalent patches.
- Conflict/blocked (2): production deployment workflow changes; overlapping worker/billing/migration stacks with dependency-sensitive SQL and route registration.
- Irrelevant/obsolete certified (0).

Four new branch names were added; four previously recorded branches were re-compared. This ledger's earlier coverage section records 0/328 branch-to-candidate comparisons, while prior conversational summaries claimed larger cumulative totals. Do not manufacture a cumulative percentage: rebuild the full unique-name comparison register from source evidence before claiming total coverage. Fresh repository inventory: 330 branches (329 alternatives). Open PR search returned 100 (cap); closed search returned 32. The earlier 320-PR / 288-open census is historical, not newly fully verified.

Exact candidate-head CI (89559b8b7901874a873a239091902a7d91f596c3): combined statuses 0; pull_request runs 0; push runs 0. Fresh tests/build/lint not run. PostgreSQL 17 replay/rollback not run. No SQL or Production/shared Supabase operation performed.


## Fresh automated comparison batch — 2026-12-18 16:24 IST

Candidate comparison SHA: `a6ab13073371de620c2181ffc1419d720c7d466b` (exact live branch/PR #321 head at comparison time).

| Alternative branch | Head SHA | Ahead | Behind | Merge base | Files | SQL | Test/spec paths | Provisional disposition |
|---|---|---:|---:|---|---:|---:|---:|---|
| `codex/core-vendor-payout-ledger-reconciliation` | `685e32441cc609c267450e8f35038c37517bf0bf` | 931 | 649 | `49da3a27...` | 114 | 26 | 26 | Critical review: vendor payout ledger/reconciliation |
| `codex/core-vendor-payout-payment-ledger` | `c21d77f75d83cc49e9af78c1d74c854ba3977338` | 1005 | 649 | `49da3a27...` | 120 | 26 | 29 | Critical review: payout payment ledger/lifecycle |
| `codex/core-vendor-payout-tax-reconciliation` | `7e7d4644e9b083fbb63daeee70180a2c01ee7c02` | 983 | 649 | `49da3a27...` | 119 | 26 | 28 | Critical review: payout tax reconciliation |
| `codex/credit-note-net-gross-tax-reconciliation` | `4807ea352b4b7018756528ba9abea6c12b012607` | 1097 | 649 | `49da3a27...` | 133 | 30 | 31 | Critical review: credit-note net/gross tax handling |
| `codex/data-migration-active-owner-membership-guard-20261129-r1` | `f16b97ef00e7bf86a439a9fe250135f53283a107` | 321 | 459 | `b714c7a...` | 100 | 13 | 34 | Critical review: migration active-owner guard |
| `codex/data-migration-ambiguous-commit-recovery-20261128-r2` | `8f54d40522c63dd8499e62f79c35c4a73b502363` | 703 | 459 | `b714c7a...` | 280 | 55 | 97 | Critical review: ambiguous-commit recovery/idempotency |
| `codex/data-migration-atomic-attachments-current-api-20261129-r1` | `9a806dec566eb693dff11d428727f3ac73b4fa10` | 341 | 459 | `b714c7a...` | 106 | 15 | 37 | Useful/dependency review: attachment manifest/API; shared migrations |
| `codex/data-migration-atomic-owner-rpc-guard-20261129-r1` | `8b37c5ff499786c5163936ee9c3fdce3932bf0d1` | 346 | 459 | `b714c7a...` | 108 | 15 | 35 | Useful/dependency review: owner RPC guard; overlapping owner migrations |

### Batch classification
- Critical review: **5** (four finance/tax/credit-note branch families plus active-owner and ambiguous-commit migration safety; review counts are branch-level, not independent feature counts).
- Useful/dependency review: **3** (the remaining attachment and owner-RPC integration branches; one of the finance branches is a closely related payout-ledger variant and should be reconciled as a family before recovery).
- Duplicate/superseded proven: **0**. Similar file lists and common ancestry do not prove patch equivalence.
- Conflict/blocked flags: **3** — separate `49da3a27...` ancestry family; overlapping vendor payout/payment/tax/credit-note ledger schema; overlapping data-migration owner/attachment/recovery migrations. All eight branches also include `.github/workflows/cloudflare-production-deploy.yml` changes requiring separate workflow review.
- Irrelevant/obsolete certified: **0**.

No recovery PR was created in this batch. The branches are far ahead and divergent; first reconcile migration ordering, constraints, idempotency, tax arithmetic, provider/payment semantics and deployment workflow diffs. Preserve all source branches and existing PRs.

### Coverage accounting correction
The ledger contains 202 distinct branch-name references before this batch; these are not all proven completed semantic comparisons. Add these eight exact comparison records, but do not convert the name count into a cumulative completion percentage. After this append, 210 distinct branch names are represented in the ledger text; 121 of the 329 alternative names are not represented. Rebuild a canonical one-row-per-branch status register (compared / pending / duplicate-of-evidence / blocked) before reporting a percentage.

### Exact candidate validation
At candidate SHA `a6ab13073371de620c2181ffc1419d720c7d466b`: combined statuses **0**; pull_request workflow runs **0**; push workflow runs **0**. Fresh tests/build/lint and PostgreSQL 17 replay/rollback not run. No SQL or shared/production database operation performed.


## Scheduled refresh 2026-12-18 17:24 IST — eight branch comparisons against PR #321 HEAD fc717be4e8fee54b25b740049c32af2aefd26600

| Branch | Ahead | Behind | Merge base | Paths | SQL | Test/spec paths | Provisional review |
|---|---:|---:|---|---:|---:|---:|---|
| codex/core-candidate-consent-guard | 854 | 651 | 49da3a27... | 103 | 26 | 22 | Critical; ancestry conflict |
| codex/core-candidate-consent-ledger-atomic | 86 | 461 | b714c7a... | 21 | 1 | 6 | Useful |
| codex/core-candidate-cv-retention-api-guard | 43 | 461 | b714c7a... | 16 | 0 | 3 | Useful |
| codex/core-candidate-document-ledger | 225 | 461 | b714c7a... | 47 | 7 | 14 | Critical |
| codex/core-candidate-profile-relational-ledger | 141 | 461 | b714c7a... | 37 | 4 | 11 | Critical |
| codex/core-client-crm-relational-ledger | 1,161 | 651 | 49da3a27... | 148 | 34 | 36 | Critical; ancestry conflict |
| codex/core-collection-followup-event-log | 965 | 651 | 49da3a27... | 118 | 26 | 28 | Useful; ancestry conflict |
| codex/worker-preview-tenant-isolation-guard | 117 | 461 | b714c7a... | 40 | 2 | 12 | Critical |

Batch review counts: critical 5; useful 3; duplicate/superseded proven 0; conflict/blocked flags 3; irrelevant/obsolete certified 0. Counts are provisional and may overlap; path overlap is not proof of semantic equivalence. No recovery PR created pending patch-level and migration dependency review. Exact-head statuses: 0; pull_request runs: 0; push runs: 0; tests/build/lint and PostgreSQL 17 replay/rollback not run.


## 2026-12-18 18:26 IST — scheduled run 11

Compared eight additional alternatives against live candidate `codex/recruitos-clean-consolidation-20261129` at SHA `05a5ee9f6b935677e4fc8e09353adab94a819360` (verified by self-compare). Candidate ancestry: main 463 ahead/1 behind; development 463 ahead/48 behind; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 returned changed paths.

| Branch | Ahead | Behind | Merge base | Paths | SQL | Test/spec |
|---|---:|---:|---|---:|---:|---:|
| `codex/atomic-team-store-audit-20261128-r11` | 468 | 463 | `b714c7a...` | 233 | 46 | 81 |
| `codex/atomic-settings-store-audit-20261128-r11` | 528 | 463 | `b714c7a...` | 241 | 47 | 84 |
| `codex/atomic-workspace-store-audit-20261128-r11` | 535 | 463 | `b714c7a...` | 246 | 49 | 85 |
| `codex/backup-restore-fix-current-integration-20261215` | 4 | 217 | `170be913...` | 3 | 1 | 0 |
| `codex/billing-postgres-verification-bootstrap-20261202-r1` | 1 | 463 | `b714c7a...` | 1 | 0 | 0 |
| `codex/cashfree-order-reference-hardening-20261215` | 3 | 217 | `170be913...` | 3 | 0 | 1 |
| `codex/concurrent-tenant-store-session-isolation-v2` | 4 | 463 | `b714c7a...` | 4 | 0 | 2 |
| `codex/candidate-registry-ats-reconciliation-20261127` | 228 | 463 | `b714c7a...` | 168 | 37 | 60 |

Provisional review flags: critical 5; useful 2; duplicate/superseded proven 0; conflict/blocked flags 4; irrelevant/obsolete certified 0. These are not proof of unique implementation; no recovery PR created. Candidate exact-head CI: 0 combined status entries, 0 pull_request runs, 0 push runs; tests/build/lint and PostgreSQL 17 replay/rollback not run. Branch inventory 330 (329 alternatives). PR #321 is directly verified Open/Draft; current complete PR census unavailable in this run. PR issue body contains stale SHA; exact PR head not returned by issue-fetch endpoint. Keep PR Draft; do not claim branch/PR head synchronization.


## 2026-12-18 19:26 IST — eight branch re-comparisons (all already registered)

Candidate branch `codex/recruitos-clean-consolidation-20261129`, exact current HEAD `e49376c52b765ff8c5fa76cc2d5264ae23c86099`. Candidate/main: 465 ahead/1 behind; candidate/development: 465 ahead/48 behind; common base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.

| Branch | Head SHA | Ahead | Behind | Paths | SQL | Test/spec | New name? |
|---|---|---:|---:|---:|---:|---:|---|
| `codex/admin-integrations-ui-20261128` | `0bf5fd032aee55a3eaf4040517f8115931f2a1ba` | 623 | 465 | 266 | 53 | 91 | No |
| `codex/agency-onboarding-invitations` | `033c6aa6422ebf4ddfab1a76c170001c6bd461a2` | 135 | 465 | 45 | 3 | 13 | No |
| `codex/agreement-registry-worker-read-api-20261128` | `ae32fc4eb18e2bf8390e603803046e48d8a68a3d` | 368 | 465 | 212 | 47 | 79 | No |
| `codex/agreement-ui-export-worker-20261128` | `305bcf1b879ec9119c9bd766458d62f6afcdc718` | 400 | 465 | 221 | 49 | 83 | No |
| `codex/ai-billing-current-worker-integration-20261129-r1` | `3362f3519ca22391e8756e45183de40f0e8210f8` | 398 | 465 | 151 | 21 | 59 | No |
| `codex/ai-billing-owner-role-lock-20261129-r1` | `3d9adf876a0e938cb9caf6564570cf7d5b3e958d` | 364 | 465 | 120 | 22 | 42 | No |
| `codex/ai-consent-ui-idempotency-20261128-r1` | `e48a342ccee5c31dfabe1921f93a0799569ae955` | 497 | 465 | 167 | 18 | 66 | No |
| `codex/ai-credit-adjustment-ui-contract-20261128-r1` | `1a9073b26dcd8dff6f25b5140d53398a2bced9ec` | 459 | 465 | 155 | 17 | 60 | No |

All eight share merge base `b714c7a...`; no Compare API too-large flag. All eight names were already in both existing documents; **0 new branch references**. Revalidation only.

Provisional triage: critical review **4** (agreement registry read API, agreement UI/export worker, AI billing worker integration, consent UI idempotency); useful/dependency review **4** (admin integrations UI, agency onboarding invitations, AI billing owner-role lock, AI credit-adjustment UI contract); duplicate/superseded proven **0**; conflict/blocked flags **3** (Cloudflare production workflow boundary, agreement registry/export overlap, AI billing/consent migration/API overlap); irrelevant/obsolete certified **0**. Categories are review flags, may overlap, and do not prove semantic uniqueness. No recovery PR created pending patch and migration dependency review.

Inventory refresh: 330 unique branches (100+100+100+30; terminal page 0), 329 alternatives. Open PR date partitions total **288** (0 + 0 + 17 + 63 + 76 + 56 + 39 + 14 + 16 + 7); closed PRs **32**; total **320**. Merged/closed-unmerged split not re-derived. PR #321 appears in open search, but the connected issue-search result contains stale body SHA and no live `head.sha`; do not claim synchronization.

Exact candidate SHA checks: combined statuses **0**, pull_request workflow runs **0**, push workflow runs **0**. Fresh tests/build/lint and PostgreSQL 17 replay/rollback not run. No shared Supabase or production operation. No merge/deploy/configuration changes.


## 2026-12-18 21:25 IST — fresh scheduled baseline refresh and eight new branch comparisons

### Live candidate and PR verification
- Repository: `recruitosapp-collab/RecruitOS`; default branch `main`; repository is public and connected account has admin/push permission. No target-branch write was made.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; exact live PR #321 head SHA: `1e99e30f8bcc7078e6dfc6d4bebce0b3ec66c7e1` (obtained from PR-detail metadata, not copied from prior prose).
- PR #321: https://github.com/recruitosapp-collab/RecruitOS/pull/321 — Open, Draft, unmerged; base `development`; head branch matches candidate; 471 commits; 202 changed files; mergeable=false.
- Compare API from candidate SHA to main: main is 1 commit ahead of candidate, candidate is 471 ahead; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths. Candidate vs development: development is 48 commits ahead of candidate, candidate is 471 ahead; same merge base; 202 changed paths. (Compare API was queried with candidate as base, so ahead/behind is interpreted in that direction.)
- Candidate selection remains provisional: broad integrated application surface (202 paths), extensive SQL/test-named path coverage in the historical ledger, and one existing reviewable PR. Global superiority/stability is not proven because exact-head CI is absent, 48 development-only commits remain, and 329 alternatives are not semantically accounted for.

### Fresh inventory
- Branch pages: 100 + 100 + 100 + 30 + terminal 0 = **330 unique branches**, including **329 alternatives**.
- Open PRs were re-enumerated using non-overlapping created-date partitions: 0 + 17 + 63 + 76 + 56 + 39 + 14 + 16 + 7 = **288 open PRs**.
- Closed PR search: **32**. Total current PR inventory: **320**. The merged vs closed-unmerged split was not separately re-derived in this run.

### Exact-head validation
- Candidate SHA `1e99e30f8bcc7078e6dfc6d4bebce0b3ec66c7e1`: combined status entries **0**; push workflow runs **0**; pull_request workflow runs **0**.
- Fresh full tests/build/lint: **not run**. PostgreSQL 17 disposable ordered replay/rollback, RLS/ACL and SECURITY DEFINER catalog checks: **not run**. Zero checks/runs are absence of evidence, not a pass.

### Eight new alternative comparisons against exact candidate SHA
| Branch | Ahead | Behind | Merge base | Paths | SQL paths | Test/spec paths | Review bucket |
|---|---:|---:|---|---:|---:|---:|---|
| `codex/encrypted-tenant-backup-export-20261127` | 216 | 471 | `b714c7a...` | 123 | 12 | 46 | Critical review: encrypted tenant backup/export safety |
| `codex/finance-registry-worker-read-api-20261127` | 331 | 471 | `b714c7a...` | 202 | 45 | 74 | Useful/dependency review: finance registry read API |
| `codex/fix-ai-assistant-jsx-build-blocker` | 810 | 661 | `49da3a27...` | 98 | 28 | 19 | Useful/blocked review: build blocker on divergent ancestry |
| `codex/fix-ai-credit-month-validation` | 137 | 471 | `b714c7a...` | 46 | 3 | 15 | Critical review: AI credit month validation |
| `codex/fix-platform-admin-controls-migration-sql-20261128` | 423 | 471 | `b714c7a...` | 219 | 45 | 76 | Critical review: platform-admin migration SQL |
| `codex/fix-requirement-registry-sql-delimiters-20261127` | 1291 | 661 | `49da3a27...` | 170 | 40 | 45 | Critical review: requirement-registry SQL correctness |
| `codex/fix-worker-route-parity-test-20261127` | 206 | 471 | `b714c7a...` | 119 | 11 | 44 | Critical review: Worker route parity regression coverage |
| `codex/gemini-api-integration-20261127` | 6 | 471 | `b714c7a...` | 5 | 0 | 1 | Useful/dependency review: Gemini integration |

All eight returned complete file metadata (no too-large flag). Six share merge base `b714c7a...`; two use `49da3a27...` and are ancestry-divergent. Path counts are not proof of semantic uniqueness.

### Provisional exception triage for this batch
- Critical review: **5** — encrypted tenant backup/export; AI credit month validation; platform-admin migration SQL; requirement-registry SQL delimiters; Worker route parity tests.
- Useful/dependency review: **3** — finance registry read API; JSX build blocker; Gemini API integration.
- Duplicate/superseded proven: **0**. Similar path overlap or ancestry does not prove equivalent implementation.
- Conflict/blocked flags: **3** — two ancestry families; overlapping platform-admin/requirement/finance SQL migration families; build/Worker/Gemini route integration dependencies. Flags may overlap review buckets.
- Irrelevant/obsolete certified: **0**.
- These eight names were absent from the existing ledger text and are newly registered. The current branch search inventory had **103 names absent from the prior ledger**, so **95 alternative names remain unregistered by name** after this batch. This is traceability, not completed semantic comparison of every branch.
- No recovery PR created: patch-level unique-diff review and migration dependency ordering have not been established. Preserve every original branch and PR.

### Migration Audit & Fix coordination / blockers
- Review backup encryption/export key handling and tenant scoping without touching Production/shared Supabase.
- Validate AI credit month boundaries, ledger idempotency and refund/adjustment invariants.
- Review platform-admin and requirement-registry SQL delimiters, function search_path, grants/RLS and migration ordering.
- Validate Worker route/method/auth parity with negative cross-tenant tests.
- Resolve 48 development-only commits; run exact-head CI/build/test/lint; run disposable PostgreSQL 17 replay/rollback and security catalog checks; review existing #315/#318 backup, #316 owner-bootstrap and #317 Cashfree patches.
- Keep PR #321 Draft and unmerged. No direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


---

## Automation run 11 — new exact-head exception batch (2026-12-18 22:27 IST)

Candidate baseline at comparison time: `6f5d23c5f78ccbe7e0bd8e5476b969c6bb858364` (`codex/recruitos-clean-consolidation-20261129`). The following eight alternatives were self-head-pinned and compared against that exact candidate. Compare API returned complete file lists; none was marked too-large.

| Branch | Exact branch SHA | Ahead | Changed paths | SQL | Test/spec | Merge base |
|---|---|---:|---:|---:|---:|---|
| `codex/backup-restore-fix-current-integration-20261215` | `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85` | 4 | 3 | 1 | 0 | `170be91318aefc710859b38461ea705fb9a88795` |
| `codex/backup-restore-migration-fix-20261213` | `d4209575fae356381735ca8705055ed15c067765` | 40 | 2 | 1 | 0 | `170be913...` |
| `codex/billing-postgres-verification-bootstrap-20261202-r1` | `c18cbf3e16a6cc2264f60f89c87aeb458ead3b5d` | 1 | 1 | 0 | 0 | `b714c7a6840ca05a1760b106e3437d2c2667beba` |
| `codex/candidate-registry-ats-reconciliation-20261127` | `16c69e8c676b9e328c776aa005f489b1272d97c4` | 228 | 168 | 37 | 60 | `b714c7a...` |
| `codex/cashfree-order-reference-hardening-20261215` | `802131ffeef1b4e88aad2e7763c0416046bc2616` | 3 | 3 | 0 | 1 | `170be913...` |
| `codex/cloudflare-route-parity-data-inventory-20261127` | `96ae3925b655a86c0202a6b16492080f35c10c74` | 125 | 112 | 12 | 41 | `b714c7a...` |
| `codex/continuous-handoff-audit-20261217-run11` | `067b4c61d7178ce9e5844ba08b8df79a88bd3d4d` | 18 | 2 | 0 | 0 | `5ac174ea81d0e1420f6c5d444bdaa41bb90e4ac4` |
| `codex/migration-audit-evidence-20261215-run11` | `c9a8a30fb32f15bb4f72a1b4b4fa14725d795c5f` | 1 | 1 | 0 | 0 | `170be913...` |

### Provisional exception triage — run 11
- **Critical review (4):** backup restore current integration; backup migration correction; candidate registry ATS reconciliation; Cloudflare Worker route parity/tenant inventory.
- **Useful/dependency review (4):** billing PostgreSQL verification bootstrap; Cashfree order-reference hardening; continuous-handoff audit; migration-audit evidence.
- **Duplicate/superseded proven (0):** none asserted without patch-level comparison.
- **Conflict/blocked flags (4):** backup branch ancestry/dependency overlap; broad candidate-registry divergent change set; Worker route/security and deployment-boundary checks; Cashfree payment-path sandbox-only gate.
- **Irrelevant/obsolete certified (0):** none asserted.

Counts are review flags, not proof that each branch contains a semantically unique feature; one branch can carry both useful and blocked dependencies. No recovery PR created. Required next evidence: exact patch comparison against candidate paths, migration ordering/replay/rollback in disposable PostgreSQL 17, and tenant/RLS/grants/SECURITY DEFINER validation. Never use Production/shared Supabase for this work.


---

## Automation run 12 — exact-head exception batch (2026-12-18 23:28 IST)

Candidate comparison baseline: `76883e0d5550c5208733cbfe1f78907ba3a9f619` (`codex/recruitos-clean-consolidation-20261129`). Each branch below was compared against that exact SHA and separately self-compared to pin its current branch HEAD. Compare responses were not marked too-large.

| Branch | Exact branch SHA | Ahead | Changed paths | SQL | Test/spec | Merge base |
|---|---|---:|---:|---:|---:|---|
| `codex/backup-restore-fix-current-integration-20261215` | `21096fdac3a962c78ba9ab4ce4e6be846a8fbc85` | 4 | 3 | 1 | 0 | `170be913...` |
| `codex/backup-restore-migration-fix-20261213` | `d4209575fae356381735ca8705055ed15c067765` | 40 | 2 | 1 | 0 | `170be913...` |
| `codex/billing-postgres-verification-bootstrap-20261202-r1` | `c18cbf3e16a6cc2264f60f89c87aeb458ead3b5d` | 1 | 1 | 0 | 0 | `b714c7a...` |
| `codex/candidate-registry-ats-reconciliation-20261127` | `16c69e8c676b9e328c776aa005f489b1272d97c4` | 228 | 168 | 37 | 60 | `b714c7a...` |
| `codex/cashfree-order-reference-hardening-20261215` | `802131ffeef1b4e88aad2e7763c0416046bc2616` | 3 | 3 | 0 | 1 | `170be913...` |
| `codex/cloudflare-route-parity-data-inventory-20261127` | `96ae3925b655a86c0202a6b16492080f35c10c74` | 125 | 112 | 12 | 41 | `b714c7a...` |
| `codex/concurrent-tenant-store-session-isolation-v2` | `5c68e5d2648691f6b48a042a047e1d37b40bb943` | 4 | 4 | 0 | 2 | `b714c7a...` |
| `codex/continuous-handoff-audit-20261217-run11` | `067b4c61d7178ce9e5844ba08b8df79a88bd3d4d` | 18 | 2 | 0 | 0 | `5ac174ea...` |

### Provisional triage — run 12
- **Critical review (4):** backup restore migration correction/current integration pair; candidate registry ATS reconciliation; Cloudflare route/tenant parity; concurrent tenant/session isolation.
- **Useful/dependency review (4):** billing PostgreSQL verification workflow; Cashfree order-reference hardening; documentation audit branch; migration evidence/support.
- **Duplicate/superseded proven (0):** none; path overlap and shared ancestry alone are insufficient proof.
- **Conflict/blocked flags (4):** alternate backup ancestry; registry/Cloudflare SQL dependency overlap; Cashfree payment path sandbox-only; production deploy workflow boundary.
- **Irrelevant/obsolete certified (0):** none.

Counts are review flags, not semantic unique implementation counts; a branch can be in more than one review bucket. No recovery PR created. Required evidence: patch-level comparison, migration ordering and disposable PostgreSQL 17 replay/rollback, RLS/grants/SECURITY DEFINER review, and cross-tenant negative tests. Keep #315/#318, #316 and #317 intact and unmerged.


## Scheduled automation run — 2026-12-19 00:24 IST

### Live repository inventory and candidate verification
- Repository default branch: `main`; branch pagination: 100 + 100 + 100 + 30 = **330 unique branches**, including 329 alternatives.
- Pull requests: REST pagination returned **288 open** (100 + 100 + 88) and **32 closed**; closed set contains **20 merged** and **12 closed-unmerged**, total **320**.
- Candidate branch: `codex/recruitos-clean-consolidation-20261129`; PR #321 exact live head SHA: `26d873480b60d2e972c2981589df6c1dca5ce024` (direct REST PR detail). PR #321 is Open, Draft, unmerged, targets `development`, 477 commits, 202 changed files, mergeable=false. Branch name matches PR head; PR head SHA is the authoritative candidate SHA for this run.
- Candidate vs main: **477 ahead / 1 behind**; vs development: **477 ahead / 48 behind**; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths; neither compare response marked too-large.
- Candidate remains the broadest previously inspected integration candidate, but global superiority/stability is not certified: 48 development-only commits remain, alternative semantic accounting is incomplete, and exact-head CI is absent.

### Exact-head validation
- Candidate SHA `26d873480b60d2e972c2981589df6c1dca5ce024`: combined status entries **0**; pull_request workflow runs **0**; push workflow runs **0**.
- Fresh full tests/build/lint: **not run**. PostgreSQL 17 disposable ordered replay/rollback and RLS/ACL/SECURITY DEFINER checks: **not run**. Zero checks/runs are absence of evidence, not a pass.

### Eight fresh branch comparisons against the exact candidate SHA
All eight comparisons returned complete file metadata and no too-large flag. All share merge base `b714c7a...`.

| Branch | Ahead | Changed paths | SQL paths | Test/spec paths | Review |
|---|---:|---:|---:|---:|---|
| `codex/admin-integrations-ui-20261128` | 623 | 266 | 53 | 91 | Useful/dependency; broad UI overlap |
| `codex/agency-onboarding-invitations` | 135 | 45 | 3 | 13 | Useful; onboarding integration |
| `codex/agreement-registry-worker-read-api-20261128` | 368 | 212 | 47 | 79 | Critical review; agreement registry/API migrations |
| `codex/agreement-ui-export-worker-20261128` | 400 | 221 | 49 | 83 | Critical review; export/registry dependency overlap |
| `codex/ai-billing-current-worker-integration-20261129-r1` | 398 | 151 | 21 | 59 | Critical review; billing lifecycle integration |
| `codex/ai-billing-owner-role-lock-20261129-r1` | 364 | 120 | 22 | 42 | Useful/security dependency review |
| `codex/ai-consent-ui-idempotency-20261128-r1` | 497 | 167 | 18 | 66 | Critical review; consent idempotency |
| `codex/ai-credit-adjustment-ui-contract-20261128-r1` | 459 | 155 | 17 | 60 | Useful/dependency; credit adjustment contract |

Batch review flags (not semantic unique-change counts; buckets can overlap): critical **4**, useful **4**, duplicate/superseded proven **0**, conflict/blocked **3**, irrelevant/obsolete certified **0**. Conflicts: agreement registry/export migration overlap; AI billing/consent API and migration dependencies; Cloudflare production workflow boundary. No recovery PR created pending patch-equivalence, dependency-order and disposable migration/test evidence.

### Remaining blockers and safety
- 48 development-only commits require reconciliation.
- Exact-head CI, tests, build and lint are absent; disposable PostgreSQL 17 replay/rollback and RLS/ACL/SECURITY DEFINER validation remain pending.
- Review existing #315/#318 backup corrections, #316 owner-bootstrap and #317 Cashfree changes without merging prematurely.
- This run performed 8 of 329 alternative comparisons; **321 alternatives remain** for automated comparison and semantic exception accounting. Previous runs' records remain in the exception ledger; no cumulative completion percentage is asserted.
- Keep PR #321 Draft and unmerged. No merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.


## Scheduled automation run — 2026-12-19 01:27 IST

### Live inventory and candidate
- Branch search pagination: 100 + 100 + 100 + 30 + terminal empty cursor = **330 unique branches** (329 alternatives).
- Open PR search partitioned by creation date: 17 + 63 + 76 + 56 + 39 + 14 + 16 + 7 = **288 open PRs**. Closed PR search returned **32**, of which **20 merged** and **12 closed-unmerged**. Total **320 PRs**.
- PR #321 direct detail: Open / Draft / unmerged; base `development`; head `codex/recruitos-clean-consolidation-20261129`; exact head SHA **`96ad7575d5317469660bc385564c4dd1ffff2418`**; 479 commits; 202 changed files; mergeable=false.
- Exact-SHA compare: main **479 ahead / 1 behind**; development **479 ahead / 48 behind**; common merge base **`b714c7a6840ca05a1760b106e3437d2c2667beba`**; 202 changed paths; no too-large flag. Candidate remains the broadest inspected integration baseline, but 48 development-only commits, absent CI and incomplete semantic branch accounting prevent a stability/global-superiority certification.

### Exact-head CI evidence
- SHA `96ad7575d5317469660bc385564c4dd1ffff2418`: combined status entries **0**; pull_request workflow runs **0**; push workflow runs **0**.
- Fresh tests/build/lint: **not run**. PostgreSQL 17 disposable ordered replay/rollback and RLS/ACL/SECURITY DEFINER checks: **not run**. Zero statuses/runs are absence of evidence, not a pass.

### Eight alternative comparisons revalidated
All eight branches below were compared against exact candidate SHA `96ad7575...`; every response had complete file metadata and no too-large flag. All comparison records were already present in the exception ledger, so no duplicate branch references or new cumulative coverage claim were added.

| Alternative | Exact HEAD | Ahead | Behind | Merge base | Paths | SQL | Test/spec |
|---|---|---:|---:|---|---:|---:|---:|
| `codex/core-candidate-retention-owner-guard-20261127` | `fcbe44ab0f534cfbf9817248e7fbc14514533733` | 147 | 479 | `b714c7a...` | 37 | 4 | 11 |
| `codex/core-candidate-submission-pipeline-atomic` | `d9790a4498eb432fe2d5ee9afe79087b951c9a74` | 117 | 479 | `b714c7a...` | 28 | 1 | 8 |
| `codex/core-client-crm-relational-ledger` | `892cf6071e4c0838011989a331ab89ef4440db09` | 1161 | 669 | `49da3a2...` | 148 | 34 | 36 |
| `codex/core-collection-followup-event-log` | `a185fb524a269069722872a907101216ce3ae5b4` | 965 | 669 | `49da3a2...` | 118 | 26 | 28 |
| `codex/core-collection-receipt-audit-lifecycle` | `c3c542f7acf62590fd0d40a2a3680f24db228d28` | 941 | 669 | `49da3a2...` | 113 | 26 | 26 |
| `codex/core-interview-consent-conflict-guards` | `ffff3d6811cf79553517086edf09c14747df758e` | 116 | 479 | `b714c7a...` | 20 | 0 | 5 |
| `codex/core-interview-lifecycle-validation` | `59324b0716ef40333b34385c1eaf8861f406cef6` | 874 | 669 | `49da3a2...` | 105 | 26 | 23 |
| `codex/core-interview-relational-atomic` | `6a97a5cf30f2686e234b281a6b03db2addbac88c` | 133 | 479 | `b714c7a...` | 32 | 2 | 10 |

Batch review flags (not proven semantic unique-change totals; categories can overlap): critical **4** (CRM, collection follow-up/receipt lifecycle, interview lifecycle); useful **4** (retention guard, submission pipeline, interview consent conflict guards, interview relational atomic); duplicate/superseded proven **0**; conflict/blocked **3** (separate `49da3a...` ancestry for CRM/collections/interview lifecycle; overlapping relational SQL/event-ledger dependencies; consent and interview lifecycle contract alignment); irrelevant/obsolete certified **0**. No recovery PR created: first reconcile SQL dependency order, tenant ownership/RLS and event/idempotency semantics, then run disposable PostgreSQL 17 replay/rollback and cross-tenant negative tests.

### Blockers and safety
- 48 development-only commits remain unreconciled.
- Exact-head CI/test/build/lint and disposable PostgreSQL 17 replay/rollback/security catalog evidence are absent.
- Preserve #315/#318 backup correction, #316 owner-bootstrap and #317 Cashfree reviews; no blind recovery.
- Eight branch comparisons were revalidated; these eight names were already registered. Remaining semantic accounting is incomplete; no cumulative percentage asserted.
- PR #321 remains Draft and unmerged. No merge, direct push to main/development, force-push, branch deletion, Production/shared Supabase write, deployment, payment, DNS or secrets/configuration change.
