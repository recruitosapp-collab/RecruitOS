# RecruitOS Cloudflare migration PR dependency reconciliation — 2026-11-27

## Repository baseline

- Repository: `recruitosapp-collab/RecruitOS`
- Current `main`: `b714c7a6840ca05a1760b106e3437d2c2667beba`
- Platform consolidation base: PR #115 head
- Current platform/data-inventory branch: `codex/encrypted-tenant-backup-export-20261127-v2` (PR #146)
- Backup hardening child: `codex/backup-export-quiescence-budget-20261127` (PR #149)

All comparisons below were made against GitHub pull refs at this inspection. “Ahead/behind” is relative to the comparison direction stated; it is commit ancestry evidence, not a review or test result.

## Ancestry evidence

| Comparison | Result | Interpretation |
|---|---|---|
| `main` → PR #115 | 122 ahead, 0 behind | PR #115 is based directly on current main |
| `main` → PR #118 | 126 ahead, 0 behind | Reservation PR is also based on current main |
| `main` → PR #132 | 235 ahead, 0 behind | Ledger-hardening branch is based on current main |
| `main` → PR #136 | 261 ahead, 0 behind | Worker Gemini branch is based on current main |
| PR #115 → PR #146 | 115 ahead, 0 behind | PR #146 contains the PR #115 ancestry |
| PR #139 → PR #146 | 36 ahead, 0 behind | PR #146 contains the PR #139 platform-route work |
| PR #118 → PR #146 | PR #146 ahead 125, behind 14 | PR #118 has 14 commits not present in PR #146 |
| PR #132 → PR #146 | PR #146 ahead 86, behind 88 | The ledger-hardening and platform branches diverged |
| PR #136 → PR #146 | PR #146 ahead 88, behind 112 | The Gemini/AI and platform branches diverged |

The #146 platform branch is therefore not yet a coherent integration of the durable reservation, latest ledger-hardening and Gemini branches. Do not merge #146 alone and describe AI/billing parity as complete.

## Outstanding sibling work not contained in PR #146

### Durable AI reservation — PR #118

The comparison identifies these reservation-specific files on the #118 side but not on #146:

- `server/aiCreditReservation.js`
- `server/aiCreditReservation.test.js`
- `supabase/migrations/20261127110000_recruitos_ai_credit_reservations.sql`
- `supabase/verification/ai_credit_reservation_postflight.sql`

The #118 branch is missing 14 commits relative to #146's ancestry. Reconcile the reservation implementation and migration with the current #146 backup/RPC code before route activation.

### Ledger hardening — PR #132

The #132 side contains additional work not present on #146, including:

- `server/aiCreditReservationReferenceModel.js` and tests.
- `server/aiCreditBackupValidation.js` and tests.
- Settlement metadata and append-only ledger invariants.
- Backup quiescence, settlement metadata and ledger semantic migrations/postflights.
- Reservation/backup integration regression coverage.

The #132 and #146 histories diverge by 88 commits in each direction. Review the SQL function definitions and exact RPC names/arguments before combining them; do not resolve migration conflicts by filename order alone.

### Worker-native Gemini — PR #136

The #136 side contains Worker-native AI modules not present on #146:

- `worker-api/aiCreditRepository.js`
- `worker-api/aiGenerationRoutes.js`
- `worker-api/geminiProvider.js`
- Their provider-independent tests.
- `docs/RecruitOS-Worker-AI-Generation.md`

The current #146 route-parity inventory still records `POST /api/ai/generate`, `POST /api/ai/extract-resume` and `GET /api/ai/models` as lacking complete Worker dispatch on that branch. The #136 handlers are not evidence of route registration or staging parity. Register them only through the coordinated Platform Foundation route-registry change, with durable entitlement and DPDP consent dependencies wired first.

### Billing

Relative to PR #146, these independent branches still have unique commits:

| PR | Commits not in #146 | Main outstanding files |
|---|---:|---|
| #104 | 9 | Cashfree gateway/subscription verification and tests |
| #107 | 15 | Refund ledger and reconciliation |
| #110 | 29 | Refund repository, persistence migration and postflight |
| #113 | 32 | Invoice-payment registry, refund persistence and migrations |

The #146 branch contains some earlier billing foundations from PR #115, but not the complete refund/invoice persistence branches above. Cashfree remains fail-closed; no sandbox credential or payment is assumed.

### DPDP

| PR | Commits not in #146 | Main outstanding work |
|---|---:|---|
| #66 | 3 | Privacy request workflow |
| #68 | 29 | Durable privacy-request store and migration |
| #71 | 45 | Authenticated privacy API |
| #74 | 48 | Privacy request client/UI and workflow completion |

The #146 branch includes the initial privacy-request service from #115 but not the full persistence/API/UI chain. Candidate/interview consent and file lifecycle conflicts must be reviewed with Core Modules before integration.

## Current backup hardening child

PR #149 is stacked on PR #146 and adds:

- Explicit write-quiescence attestation.
- Explicit local-data-root absence attestation.
- Explicit missing-workspace-store reconciliation attestation.
- Shared source-byte budget across Supabase rows, Storage objects and local files.
- Bounded local-file reads and pre-materialization Storage size checks.
- Regression tests and roadmap evidence.

PR #149 does not change production routes, apply migrations, create a production backup or deploy.

## Required integration order

1. Resolve the exact Render production tenant and all source files; create and restore-verify the encrypted backup before cutover.
2. Reconcile #118 reservation SQL/RPC and #132 ledger hardening onto the platform branch, reviewing exact function definitions, tenant locks, RLS/grants and backup semantics.
3. Integrate #136 Gemini modules without enabling them; add the route registration through the Platform Foundation PR only after durable entitlement snapshots and DPDP external-AI consent/audit contracts are available.
4. Reconcile Cashfree/refund/invoice PRs #104/#107/#110/#113 and DPDP #66/#68/#71/#74, resolving overlapping files and migration dependencies with explicit diffs.
5. Run the complete Node tests, Vite build, lint and isolated Cloudflare/PostgreSQL staging E2E. No GitHub Actions workflow runs are permitted under the current CI hold.
6. Keep all PRs Draft until tenant identity, backup/restore, route parity, two-tenant isolation and production rollback gates are evidenced.

## Environment and safety evidence

- Supabase project inventory shows 10 applied migrations and 0 disposable development branches at this inspection.
- The connected Render service metadata confirms the exact `recruitos-api` service remains active with auto-deploy disabled; its environment values and attached disk contents are not readable through the available connector.
- No production tenant UUID has been inferred from Preview or store counts.
- No encrypted production backup or isolated restore has been executed.
- No shared/production migration, deployment, payment, secret change or Render deletion has occurred.
- CI remains intentionally deferred; commits use `[skip ci]`.
