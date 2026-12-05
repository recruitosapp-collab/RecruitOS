# RecruitOS Phased Development Plan

Date: 2026-12-05
Repository: `recruitosapp-collab/RecruitOS`
Scope: RecruitOS only. Do not import or reference the separate Recruzant AI project.

## Environment boundaries

- Production Supabase project: `smabksaqfsnycavanyyv`. Preserve existing data and migration history; do not reset or use it for development validation.
- Development Supabase project: `pwgmfghqmujgvofjmyqf` (`RecruitOS-Development`, Mumbai / ap-south-1). It is newly created and currently has zero applied migrations and zero public tables.
- The previously deployed Stable Preview Worker was found to share the Production Supabase project. It is not an acceptable write-capable test environment until the Worker is configured with the isolated Development project and a separate tenant identity, and the isolation guard is verified.
- No Production database, Worker, DNS, secrets, payment provider, or paid resource changes are authorized by this plan.

## Baseline decision

- Do not restart the product from zero and do not create a second GitHub repository.
- Use the existing clean integration candidate as the source baseline: `codex/recruitos-clean-consolidation-20261129`.
- Work on the reviewable baseline branch: `codex/recruitos-phase0-baseline-20261205`.
- The repository default branch `main` is older and must not be treated as the complete product baseline.
- Keep existing feature branches and Draft PRs intact. Integrate changes selectively after checking ancestry, overlapping files, migrations, tests, and security gates.

## Phase sequence

1. **Phase 0 — Baseline and architecture audit:** inventory source, branches, PR ancestry, SQL migrations, environment bindings, tests, and release blockers; publish a repeatable handoff and package manifest.
2. **Phase 1 — Foundation and tenant security:** workspace/auth/session contracts, role hierarchy, tenant identity, private document access, isolated Development DB migrations, and backup/restore foundations.
3. **Phase 2 — Agency OS:** client CRM, leads, agreements, requirements, recruiter and vendor management.
4. **Phase 3 — Candidate intake:** candidate records, CV extraction, CSV/XLSX/legacy XLS review-preview, duplicate detection, ownership checks, explicit confirmation, private CV storage and bulk import.
5. **Phase 4 — Recruitment delivery:** submissions, stage history, interview scheduling/feedback, offers, placements and replacements.
6. **Phase 5 — Commercial operations:** agreements, documents, invoices, collections, payment reconciliation and vendor payouts.
7. **Phase 6 — Dashboard and reporting:** accurate metrics, activity history, TAT, recruiter/vendor productivity and exports.
8. **Phase 7 — AI Suite:** CV analysis/matching and consent-gated AI interviews, with usage ledger and limits.
9. **Phase 8 — SaaS billing and platform administration:** plans, subscriptions, Cashfree sandbox flows, entitlements and admin controls.
10. **Phase 9 — Migration, backup and security:** controlled data migration, restore drills, privacy, audit and tenant-isolation evidence.
11. **Phase 10 — Release readiness:** full tests, build, lint, isolated Preview E2E, Cloudflare parity, rollback and production cutover review.

## Per-phase deliverables

Every phase must produce:
- A full source ZIP containing the complete project state through that phase, not only changed files.
- Ordered Supabase SQL migration files and a separate SQL bundle when schema changes exist.
- README with setup, environment variables (names only; never values), migration order, and rollback notes.
- Changelog and ADD / UPDATE / DELETE file manifest.
- Focused tests and recorded exact commands/results.
- A versioned handoff with completed, pending, blocked and deferred items.

Do not create empty or misleading SQL bundles when a phase has no schema change; explicitly record “No new SQL migration in this phase.”

## Migration safety

- Never apply Development migrations until the full ordered migration chain has unique 14-digit versions and has been replayed successfully against a disposable PostgreSQL database.
- Reconcile migration filenames with remote migration history before any apply.
- Production migrations require a separate approval gate, a backup, a tested rollback/recovery plan and verified data compatibility.
- No Preview tenant-backed writes while Preview and Production can resolve to the same Supabase project or tenant.

## Current Phase 0 findings

- The clean integration candidate contains the newer source work; `main` is not the complete baseline.
- The baseline migration tree contained two SQL files with version prefix `20261130100000`. The owner-setup reconciliation migration has been renamed to `20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql`, matching the version already recorded in the Production migration history. The SQL body is unchanged.
- The baseline branch currently has 41 SQL migration files and zero duplicate version prefixes.
- The same migration filename correction has been applied to the Candidate Intake PR branch so that its migration tree also has 41 files and zero duplicate version prefixes.
- PR #282 Candidate Intake remains Draft and requires exact-head focused tests, full suite, build, lint, security review and isolated Preview acceptance.
- PR #312 Cashfree webhook hardening is stacked on a separate billing parent chain and must not be merged directly into this baseline.
- No SQL migration has been applied to Development or Production. No application code has been deployed from this branch.

## Acceptance gate for Phase 0

Phase 0 is complete only when:
- The canonical baseline and all retained PR dependencies are documented.
- Migration versions are unique and the ordered migration chain is validated on disposable PostgreSQL.
- Full source archive and migration package are generated from the exact tagged commit.
- Current test/build/lint status is known, with failures accurately classified.
- Production and Preview environment isolation risks are explicitly controlled.

Until these checks pass, the branch is an integration candidate only, not a release or deployment baseline.
