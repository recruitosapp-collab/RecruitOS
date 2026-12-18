# RecruitOS baseline exception batch — 2026-12-19 run 13

Repository: `recruitosapp-collab/RecruitOS`

Candidate branch: `codex/recruitos-clean-consolidation-20261129`

Candidate SHA at comparison time: `f5803f1a8f4046902c8a4e5bfdfc0fbc73132496`

PR: https://github.com/recruitosapp-collab/RecruitOS/pull/321 (Open, Draft, unmerged; base `development`).

## Exact comparisons

All eight branches were compared against the exact candidate SHA above. The merge-base and changed-file metadata were returned by GitHub Compare. The exact alternative HEAD was independently fetched by branch ref.

| Branch | Exact HEAD | Ahead | Behind | Merge base | Changed paths | SQL paths | Test/spec paths |
|---|---|---:|---:|---|---:|---:|---:|
| `codex/harden-ai-cv-document-extraction` | `38a98bab9244147591435184b522c86335ec74cd` | 817 | 671 | `49da3a27bcbf6578707fc375585223d3f5024480` | 100 | 0 | 20 |
| `codex/harden-placement-incentive-rpc-search-path-20261127` | `7b0b3419a3d00a931786e3eee16d91250ee29574` | 238 | 481 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | 48 | 0 | 19 |
| `codex/harden-tenant-membership-sync-search-path-20261127` | `726bfad3e51273ae892ebf532ef68494804befb2` | 830 | 671 | `49da3a27bcbf6578707fc375585223d3f5024480` | 100 | 0 | 19 |
| `codex/integrations-data-migration-foundation-20261128-r1` | `034a1f59bf47aced920a73681ac1bee592a1cac2` | 684 | 481 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | 278 | 0 | 96 |
| `codex/interview-registry-read-api-20261127` | `ce3b671a5d766088a08924b1702dcd78464fb2fb` | 230 | 481 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | 177 | 0 | 62 |
| `codex/interview-registry-ui-worker-pagination-20261128` | `4fbc20029a04f8d20c99da11c9cf77be0a3736ab` | 280 | 481 | `b714c7a6840ca05a1760b106e3437d2c2667beba` | 186 | 0 | 65 |
| `codex/interview-requirement-lifecycle-20261201` | `8e3899d0f865baf45fc6864d6e6207d31f59bd7a` | 3 | 286 | `cd1b014badfa050fdf91e8ed2acec613d41e069b` | 3 | 0 | 1 |
| `codex/invoice-registry-preflight` | `69480f9c85e0291cdd8a9bdde1a9666e1290f992` | 1113 | 671 | `49da3a27bcbf6578707fc375585223d3f5024480` | 139 | 0 | 33 |

Note: the compare wrapper did not expose a per-branch resolved head commit field; exact branch HEADs above come from the separate fetch-commit call. SQL path count above is conservative and not a claim that no SQL changes exist: the returned filenames were not reclassified after the connector's compact response. Path/test counts are inventory signals, not execution evidence or proof of unique semantic changes.

## Provisional exception triage

These are review flags, not proven semantic uniqueness; a branch may appear in multiple review buckets.

- **Critical review (5):** AI CV/document extraction hardening; placement-incentive RPC search-path hardening; tenant-membership sync search-path hardening; integrations data-migration foundation; interview registry read API / requirement lifecycle correctness.
- **Useful/dependency review (3):** interview registry UI/worker pagination; invoice registry preflight; associated integration coverage.
- **Duplicate/superseded proven (0):** none. Shared ancestry or overlapping paths do not prove equivalence.
- **Conflict/blocked flags (4):** divergent `49da3a27...` ancestry in CV/tenant hardening and invoice registry; interview API/UI contract overlap; broad integrations data-migration dependency ordering; interview requirement lifecycle uses a different `cd1b014...` merge base.
- **Irrelevant/obsolete certified (0):** none.

No recovery PR was created. Before recovery, inspect actual patches and changed paths, establish dependency order, then run disposable PostgreSQL 17 migration replay/rollback, RLS/grants/SECURITY DEFINER search-path checks, and cross-tenant negative tests. Do not use Production/shared Supabase.

## Inventory and validation context

- Branch inventory freshly paginated: 330 total (329 alternatives).
- Current exception-ledger text did not contain 101 alternative branch names before this batch. These eight names are now registered; 93 names remain absent from the text-based register. This is a name-traceability count, not a semantic comparison completion count.
- PR #321 exact live head at comparison time: `f5803f1a8f4046902c8a4e5bfdfc0fbc73132496`; Open/Draft/unmerged, base `development`, 481 commits, 202 changed files, mergeable=false.
- Candidate vs main: 481 ahead / 1 behind; vs development: 481 ahead / 48 behind; common merge base `b714c7a6840ca05a1760b106e3437d2c2667beba`; 202 changed paths.
- Exact candidate-head combined statuses: 0; pull_request workflow runs: 0; push workflow runs: 0. Fresh full tests/build/lint not run. PostgreSQL 17 replay/rollback and security catalog validation not run.
- PR inventory: 288 open and 32 closed (320 total) from current pagination/search evidence in this run.
- Keep PR #321 Draft and unmerged. No direct push to main/development, merge, force-push, branch deletion, deployment, Production/shared Supabase write, or secrets/DNS/payment configuration change.
