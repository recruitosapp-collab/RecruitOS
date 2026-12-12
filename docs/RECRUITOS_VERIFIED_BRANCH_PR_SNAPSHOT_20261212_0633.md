# RecruitOS Verified Branch/PR Snapshot — 2026-12-12 06:33 IST

Repository: `recruitosapp-collab/RecruitOS`
Inventory branch: `codex/recruitos-clean-consolidation-20261129`
Scope: metadata and comparison only. No merges, retargets, branch deletions, CI reruns, database writes/migrations, payments, or deployments.

## 1. Complete branch-name pagination

Fresh `search_branches` pagination was resumed and exhausted in this run:
- Page 1: 100 names; continuation cursor `MTAw`.
- Page 2: 100 names; continuation cursor `MjAw`.
- Page 3: 100 names; continuation cursor `MzAw`.
- Page 4: 30 names; continuation cursor `MzMw`.
- Terminal page: 0 names; cursor null.

Total: **330 branch names** (327 `codex/*`, plus `main`, `development`, and `fix/demo-e2e-findings-2026-11-26`).

Important limitation: this connector returns branch names but no ref object/HEAD SHA. Therefore this is a complete name census, NOT a per-branch SHA, ancestry, unique-commit, patch-equivalence, or safe-deletion audit. Similar names such as AI-credit reservation variants, billing migration/worker variants, Cashfree refund variants, data-migration variants, and worker-AI-billing variants are **duplicate candidates only**, not confirmed duplicates.

## 2. Fresh integration comparisons

Direct GitHub compare:
- `main...codex/recruitos-clean-consolidation-20261129`: **diverged, 241 ahead / 1 behind**.
- Main SHA: `c2c47cbd062e3427bb21c05bebce2554c35290d6`.
- Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Compare returned a broad source delta, including Worker/API, Cashfree, billing, data migrations, UI, CI/deployment workflows, and documentation. This is not a docs-only branch.

Direct GitHub compare:
- `development...codex/recruitos-clean-consolidation-20261129`: **diverged, 241 ahead / 48 behind**.
- Development SHA: `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`.
- Common merge base: `b714c7a6840ca05a1760b106e3437d2c2667beba`.

Decision: do not reset or wholesale-merge the consolidation branch into main/development. Preserve main, development, integration, and backup/rollback refs.

## 3. PR search and direct metadata evidence

Fresh repository-scoped open PR search returned a bounded 100-record recent slice, not a full PR census and no continuation cursor. Fresh closed search was also requested; search results must not be treated as a complete all-time listing.

Direct PR metadata already captured in the branch map establishes:
- **#313 merged** (merge commit recorded previously as `e854cf5a5f0448aee8ad3c26fa71ecbabe345e99`; merge timestamp 2026-12-11 11:20:35Z).
- **#314 closed without merge**; do not count it as integrated.
- **#115 remains open**, main-based, head branch `codex/recruitos-consolidation-2026-11-27`, head SHA `d3fff523ef4f3a681fb0dfec975b230d3a94681f`, base main SHA `c2c47cbd062e3427bb21c05bebce2554c35290d6`. It is a separate main-based consolidation candidate, not the 2026-11-29 integration branch.
- **#284 and #285** are open and based on the integration branch at base SHA `e854cf5a5f0448aee8ad3c26fa71ecbabe345e99`; their heads are `b5c3b05480b4a59d97b95ea6f80fad86530f4557` and `0fdf388c4d8d4df3338d6efab6749ccf801cc48b`.
- **#310 and #311** are open on the same recorded integration base SHA; heads `4633308cce36c3779c2094a149ebe9de3cdb34c2` and `839fdcc87f62576a886421ff5445f8e512f57d00`.
- **#308** is open and main-based, head `c18cbf3e16a6cc2264f60f89c87aeb458ead3b5d`; it is a disposable-PostgreSQL verifier candidate, not evidence of passing CI.

Fresh open search also returned #284 (billing preview), #285 (reporting/dashboard regression coverage), #310 (Inactive client status edit), and #311 (malformed TAT date handling). Their PR descriptions report focused isolated tests, but not a full current integration-head run. In particular #311 records historical full-suite runs with migration/billing failures; these are historical PR-body evidence, not proof of the current head's state.

## 4. Exact stacked refund dependency chain

Previously fetched direct PR head/base SHA matching establishes:
`#296 → #299 → #300 → #301 → #302 → #303 → #304 → #305 → #306`.
- #307 also branches from #305.
- #309 and #312 branch from #306.
- #308 is a separate main-based PostgreSQL verifier.

These are stacked dependencies. Do not retarget or merge child PRs independently merely because GitHub reports a mergeable flag. Require fresh diff review and exact-head CI.

## 5. Migration and billing blocker evidence — carefully bounded

The current integration compare includes:
- `supabase/migrations/20261128120000_recruitos_migration_version_collision_marker.sql`;
- later renumbered migration files including `20261128121000`, `20261128122000`, and `20261130084827`;
- `server/migrationVersionUniqueness.test.js`.

It also contains `supabase/migrations/20261130100000_recruitos_ai_entitlement_period_fail_closed.sql`. The existence of one file with that prefix does not alone prove a duplicate in the current tree. Historical #311 CI notes reported a duplicate prefix `20261130100000` and a billing entitlement expected-3/actual-0 failure in an older run. A later #313 description records migration renumbering and passing checks at a specific earlier head. Neither historical note proves the current integration HEAD has a clean full migration replay or passing billing suite.

Ownership: the separate CI-validation workstream owns inspecting exact current migration ordering/source, fixing any verified collision or billing fixture issue, and running exact-head validation. This inventory workstream did not change SQL/tests or run CI.

## 6. Final classification

- **Merged:** #313 is directly verified merged. Do not extrapolate a complete merged-PR total from bounded search snapshots.
- **Closed unmerged:** #314 is directly verified closed without merge.
- **Pending:** #115, #284, #285, #308, #310, #311 and other open PRs in the bounded search; verify each PR individually before final state transitions.
- **Dependency-blocked/stacked:** #296–#306 chain, with #307 on #305 and #309/#312 on #306. #308 is independent but gated on disposable PostgreSQL CI evidence.
- **Confirmed duplicate branches:** none proven.
- **Duplicate candidates:** AI-credit reservation variants; billing registry/migration/worker variants; Cashfree refund variants; data-migration variants; worker-AI-billing variants. Patch equivalence and unique commits have not been established.
- **Safe-to-clean branches:** **none proven**. Exact per-branch HEAD SHAs are not available from this branch-search connector; no deletion decision can be evidence-based yet.

## 7. Safety and next evidence required

Preserve `main`, `development`, `codex/recruitos-clean-consolidation-20261129`, the demo backup branch, and all unclassified refs.

To certify safe cleanup, obtain a refs/heads listing that includes every branch's object SHA (or equivalent per-branch metadata), then compare ancestry and unique commits/patches. To certify a complete PR inventory, obtain complete PR pagination and direct metadata (base/head SHA, merged_at, merge_commit_sha) for every relevant PR.

No branch deletion, PR merge/retarget/close, CI rerun, production migration/write, live payment action, or deployment was performed in this run.


## 8. Follow-up verification — 2026-12-12 07:26 IST

Fresh direct GitHub compare was repeated after the 06:33 snapshot:
- `main...codex/recruitos-clean-consolidation-20261129`: **diverged, 242 ahead / 1 behind** (previous snapshot said 241 ahead; this is the newer comparison).
- Main HEAD remains `c2c47cbd062e3427bb21c05bebce2554c35290d6`.
- Merge base remains `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- `development...codex/recruitos-clean-consolidation-20261129`: **diverged, 242 ahead / 48 behind**.
- Development HEAD remains `ed4616a47aa95a3269ec9d4a4d711279a8ddc2e6`.
- Both compares return a broad application/API, migration, billing, security, CI/deployment and documentation delta. The integration branch is not documentation-only.

Direct PR fetch reconfirmed:
- #313: closed and merged; merged_at `2026-12-11T11:20:35Z`; merge SHA `e854cf5a5f0448aee8ad3c26fa71ecbabe345e99`.
- #314: closed, not merged.
- #115, #284, #285, #308, #310, #311: open and draft at this check. #115 is a separate consolidation candidate; #308 is main-based verifier; #284/#285/#310/#311 are not integrated merely because their PRs remain open.

No new evidence was obtained for per-branch HEAD SHAs or complete all-time PR pagination. Thus 330 is a complete branch-name census from the exhausted branch-search cursor, but not a complete ref-SHA/unique-commit audit. No duplicate branch is confirmed and no branch is certified safe to delete.

No merge, retarget, close, branch deletion, CI rerun, production migration/write, payment action or deployment was performed.
