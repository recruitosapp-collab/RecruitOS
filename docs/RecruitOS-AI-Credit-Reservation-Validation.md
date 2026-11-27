# RecruitOS AI Credit Reservation — Safety Validation

Scope: `recruitosapp-collab/RecruitOS` only. This document is a release-validation artifact for PR #118 and its follow-up PR #119. It is not a production-readiness or legal-compliance declaration.

## Existing durable reservation contract reviewed

PR #118 adds `ai_credit_reservations` and two service-role-only, fixed-search-path PostgreSQL RPCs:

- `recruitos_ai_credit_reserve`: tenant advisory lock, expiry of abandoned reservations, duplicate-generation rejection, active-reservation subtraction, and one-credit reservation before local Ollama generation.
- `recruitos_ai_credit_settle_reservation`: the same tenant advisory lock, row-locked terminal transition, one append-only usage debit on success, and release without a debit on failure.

The Node API reserves before calling Ollama, rejects duplicate generation keys before model execution, settles only non-empty output, and attempts release on every unsuccessful path. The legacy post-generation-only usage RPC is revoked by the reservation migration. The Worker billing read path does not call that legacy usage RPC; it reads the ledger snapshot and performs separately authorized adjustments.

## Backup/restore boundary hardened in PR #119

Reservation rows are deliberately not serialized into `recruitos-backup-v2`. A backup or restore must not cross an active generation because an omitted in-flight reservation could otherwise become detached from the ledger snapshot.

The follow-up migration adds two service-role-only `SECURITY INVOKER` wrappers:

- `recruitos_export_ai_credit_ledger_for_backup`: takes the same tenant advisory transaction lock, rejects any unexpired `reserved` generation, then calls the existing snapshot export RPC.
- `recruitos_import_ai_credit_ledger_for_restore`: takes the same tenant lock, rejects any unexpired `reserved` generation, then calls the existing atomic import RPC.

The Worker billing read path continues to use the ordinary snapshot RPC. Only backup export uses the quiescence wrapper, so a normal billing page does not become unavailable merely because a generation is in progress. Restore uses the guarded import wrapper for both the empty-array readiness probe and the final import; if a reservation starts after the probe, the final transactional import rejects it and the existing compensating restore path rolls workspace stores and staged files back.

Expired-but-not-yet-marked reservations are not considered active (`expires_at <= statement_timestamp()`) and do not block backup. They remain terminalizable by the reservation RPC on the next reservation attempt.

## Provider-independent verification executed

Executed with Node.js built-in test runner in an isolated local harness:

```sh
node --test server/aiCreditReservationReferenceModel.test.js server/aiCreditReservationBackupSql.test.js
```

Result: **16/16 passed**.

The reference-model cases cover:

1. Concurrent reservations never exceed the included balance.
2. Concurrent retries of one generation key create one reservation.
3. Expiry releases reserved capacity.
4. Failed generation releases without a usage debit.
5. Successful settlement appends one debit; duplicate settlement is idempotent.
6. A committed generation key cannot be reserved again.
7. Tenant isolation for identical generation keys.
8. Transaction rollback after a simulated ledger insert leaves reservation and ledger unchanged.
9. Backup export refuses active reservations and contains settled ledger entries only.
10. Restore refuses active target reservations before changing history.
11. Restore imports ledger history idempotently and never restores reservation rows.
12. Conflicting backup replay rolls back the entire import transaction.

Four SQL source-contract tests verify lock-before-check ordering, active/unexpired reservation predicates, service-role-only grants, invoker security, fixed search paths and the read-only postflight contract. These are source checks, not PostgreSQL execution.

Additional Worker wiring regression tests were added to the repository. They verify that ordinary billing reads remain separate from backup-only quiescence, backup export fails closed without the new adapter method, and restore performs the guarded empty-array preflight before workspace reads or private-file staging. The Worker test files have not been executed in a full repository checkout during this run. They are available through `npm run test:worker-api` (added in PR #120); the main `npm test` suite also runs the server-side Worker wiring contract test.

## Not executed / release blockers

- PostgreSQL migration compilation/application and two-session concurrency/rollback tests.
- Actual Supabase RPC behavior, RLS/grants postflight, and backup/restore drill.
- Signed-in Worker/browser E2E.
- Full `npm test`, Vite build and oxlint.
- Cashfree sandbox lifecycle (not required for this increment; no safe sandbox credentials were configured or inspected).

The connected Supabase project documented by the current launch checklist is the active `RecruitOS` project and is treated as shared/live. No disposable non-production PostgreSQL/Supabase target is documented for this run. Therefore no database credentials were read, no connection was attempted, and no migration was applied. A disposable staging target is required before claiming SQL runtime/concurrency verification.

## Safety

- No GitHub Actions dispatch, run, rerun, retry or manual trigger; CI is intentionally deferred.
- New commit uses `[skip ci]`.
- No production/shared database migration, deployment, secret change, real payment or customer-data operation.
- No reservation rows are added to backup payloads; backups are blocked while a non-expired generation is active.
- No Worker routing/session foundation or ATS/CRM workflow is changed.
- No Recruzant AI repository, code or PRD is accessed.

## Restore payload validation before mutation

The cloud Node restore path now runs `normalizeAiCreditLedgerRestoreEntries` from the backup validator inside `validBackupPayload`. Malformed IDs, duplicate ledger IDs/idempotency keys, unsupported buckets/event types, invalid amounts/months, oversized batches and invalid optional metadata are rejected before the reservation-aware empty-array preflight and before workspace/document writes. Local JSON backup now fails closed rather than silently omitting semantically invalid ledger rows; local restore checks event semantics and duplicate IDs/idempotency keys before any workspace write. The server-supplied tenant remains authoritative; cloud restore rows do not accept a client tenant ID.

This is a source-level ordering safeguard. It does not replace the atomic database import RPC or a disposable PostgreSQL rollback drill.

## Append-only ledger event semantics

A review of the backup import path found that the existing ledger normalizer and SQL import RPC accepted event types with economically impossible signs (for example, a positive `usage` or negative `included_grant`). This could distort a restored balance even when IDs and idempotency keys were unique.

The follow-up now:
- Requires `included_grant` to be a positive entry in the `included` bucket.
- Requires `purchase` to be positive in `purchased`.
- Requires `usage` to be negative.
- Requires `expiration` to be negative and excludes the `unmetered` bucket.
- Requires `admin_adjustment` to use the `admin` bucket; its signed direction remains explicit.
- Preserves signed `refund` entries because a refund may restore credits or reverse an unused purchase.

The server normalizer, strict backup validator and a new database check constraint enforce the same rules for new writes/imports; zero-value events are rejected. The constraint is deliberately `NOT VALID`: existing append-only history is not rewritten or silently discarded. Run `supabase/verification/ai_credit_ledger_semantics_postflight.sql` in disposable staging, reconcile any reported legacy rows with compensating entries and an explicit accounting decision, and validate the constraint only after the existing-row count is zero. No migration has been applied.

## Local AI credit accounting integrity

The local ledger normalizer remains available for diagnostics, but balance calculation, appends and local AI usage generation now call `assertAiCreditLedgerIntegrity` first. An accounting operation fails closed if any historical row is malformed, has a duplicate ID or idempotency key, has an invalid month/timestamp/metadata, or has an unsafe/out-of-range credit delta. This prevents a corrupt row from being silently filtered and producing an understated balance.

Idempotent local appends now compare immutable event fields (type, bucket, signed amount, month, task, reference, reason, actor, creation time and expiry). A repeated key with different metadata is a conflict, not a successful duplicate. Generation replay also verifies the original task, month, reference, one-credit debit, bucket and included-credit expiry before returning the existing usage entry. Monthly included-grant replay verifies the grant identity and expiry. Zero-credit grants are rejected.

The local and cloud ledger contracts now share a maximum absolute event delta of 1,000,000 credits. Migration `20261127133000_recruitos_ai_credit_ledger_semantics.sql` and its read-only postflight enforce/report the same bound for new writes and historical reconciliation. The check remains `NOT VALID` until an isolated-staging postflight confirms no legacy violations; no existing history is rewritten.

These are source and provider-independent safeguards. They do not establish PostgreSQL transaction/concurrency correctness; the disposable-database release gates above remain open.

## Disposable PostgreSQL availability check — 2026-11-27

A read-only Supabase account inventory returned only the existing `RecruitOS` project in `ap-south-1` with status `ACTIVE_HEALTHY`; the project's development-branch list was empty. This project is treated as shared/live, not as a disposable test database. No staging project/branch is configured. No database credentials were read, no SQL connection was attempted and no migration was applied. Actual PostgreSQL concurrency, rollback and backup/restore tests therefore remain blocked until a separately provisioned disposable non-production target exists.

## Monthly included-grant entitlement snapshot

The reservation RPC now reads the deterministic `included-grant:YYYY-MM` event again under the shared tenant advisory lock after its idempotent insert. When the current entitlement is finite, the existing grant must still be an `included_grant` in the `included` bucket with the same amount, month and UTC expiry. A zero-credit entitlement cannot continue spending an existing positive monthly grant. The local JSON accounting helper enforces the same rule.

Until P0-3 plan-versioned entitlement snapshots and explicit mid-cycle plan-change adjustments are implemented, a mid-month change that conflicts with the already-issued grant fails closed instead of silently over-granting or reusing a stale balance. Unlimited (`null`) entitlements retain their existing unmetered behaviour. This is a safety gate, not a subscription downgrade/proration implementation.
