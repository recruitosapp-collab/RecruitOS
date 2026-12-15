# RecruitOS migration audit evidence — 2026-12-15 run 11

Repository: `recruitosapp-collab/RecruitOS`

Scope is limited to this repository. No Production/shared Supabase or Preview writes, deployments, payment actions, secret/DNS changes, branch deletion, or merges were performed.

## Canonical migration source comparison

Canonical integration ref: `codex/recruitos-clean-consolidation-20261129`

Path: `supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql`

Original blob: `2e6f692a29a40898e353e6806f6fb4fea2508118`; 19282 bytes; 365 lines.

Fresh full-file read confirms:
- The `creditsDelta` regex literal is unterminated: `!~ '^-?[0-9]+` continues across the newline.
- A duplicate SQL tail follows the first function REVOKE/GRANT/COMMENT block. It repeats ledger validation/insertion logic and a second privilege/comment block.

## Review correction

Review ref: `codex/backup-restore-fix-current-integration-20261215`

Corrected blob: `c456bdff95cd880f97f7af2ff04e99df6e2c1d46`; 13715 bytes; 268 lines.

Fresh full-file checks:
- Bad unterminated regex absent: true.
- JSON numeric integrality check via `trunc(...::numeric)`: true.
- Pre-cast lower/upper numeric bounds: true.
- Function definitions: 1.
- REVOKE blocks: 1.
- EXECUTE GRANT blocks: 1.
- COMMENT blocks: 1.
- File ends at the single final COMMENT: true.

This is source-level evidence only. It is not a PostgreSQL parser, migration replay, or rollback result.

## CI evidence for correction commit

Commit: `69066bf7b02c930044ee79ba822b42f88b189fc8`

GitHub Actions returned two completed successful runs for this exact commit:
- RecruitOS CI run [49515949383](https://github.com/recruitosapp-collab/RecruitOS/actions/runs/49515949383), job `verify` (#1048): `npm ci`, `npm test`, `npm run build`, `npm run lint` all completed successfully.
- Quality checks run [49515949588](https://github.com/recruitosapp-collab/RecruitOS/actions/runs/49515949588), job `checks` (#1647): locked dependency install, tests, production build and lint all completed successfully.

These workflows validate repository Node/build/lint checks at the PR head; they do not execute the SQL migration against PostgreSQL.

## Remaining release gates

- Obtain a disposable local PostgreSQL 17 instance and replay the full migration sequence in order.
- Verify rollback/transaction behavior, effective function ACLs, RLS/FORCE RLS catalog state, SECURITY DEFINER search_path and EXECUTE exposure.
- Test owner revocation, ledger idempotency/conflict handling, and backup attachment compensation with failure injection.
- Reconcile the requested 33-migration scope against the repository inventory: prior committed inventory evidence reports 41 SQL migration files. Do not silently omit files.
- Finish dependency-aware semantic review of all migrations and Cashfree/actor-identity trust boundaries.

Do not apply this migration to Production/shared Supabase or Preview. Preview writes remain prohibited until database isolation and tenant separation are proven.
