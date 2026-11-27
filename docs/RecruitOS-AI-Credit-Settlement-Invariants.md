# RecruitOS AI Credit Settlement Invariants

**Status:** Draft safety hardening, stacked on durable reservation PR #118 and backup-quiescence PR #120.  
**Scope:** AI credit reservation/settlement only. No purchased/admin credit policy or UI is enabled by this slice.

## Finding

The durable settlement RPC already used a tenant advisory transaction lock, row-locked the reservation, and treated the generation key as idempotent. Its defensive path for a pre-existing `ai-generation:<generation_id>` ledger entry compared entry type, generation reference, task, bucket and debit amount, but did not compare the UTC usage month, actor attribution or included-credit expiry snapshot.

That left a corrupted, manually restored or otherwise conflicting row with the same idempotency key able to be attached to a reservation even if its monthly usage attribution, actor or expiry differed.

## Change

Migration `20261127123000_recruitos_ai_credit_settlement_metadata_guard.sql` replaces only the existing settlement function body. It retains the tenant advisory lock, reservation `FOR UPDATE`, expiry handling, failure release, append-only usage insert and atomic reservation-to-ledger link. Before accepting an existing usage row it additionally requires exact equality for:

- `month` ↔ reservation `month`;
- `actor_id` ↔ reservation `actor_id`;
- `expires_at` ↔ reservation `credit_expires_at`.

It continues to compare entry type, generation reference, task, bucket and exact one-credit debit. A mismatch raises a constraint error and the PostgreSQL transaction rolls back without changing the reservation or ledger.

The provider-independent reference model now enforces the same immutable metadata comparison. Its backup replay comparison also includes `createdAt` when supplied, in addition to type, bucket, amount, month, task, reference, reason, actor and expiry.

The server response normalizer now rejects impossible settlement responses: an expired reservation cannot be reported as allowed; a successful committed result must carry its immutable ledger entry; non-committed results cannot carry a ledger entry.

## Regression coverage

The reference-model suite covers concurrent reservation caps, duplicate reservation keys, expiry, failure release, successful/idempotent settlement, duplicate generation, tenant isolation, rollback after simulated ledger insertion, backup/restore quiescence, idempotent restore, conflicting backup rollback, concurrent settlement, success/failure terminal-state races, backup/reservation ordering and mismatched settlement metadata.

The SQL postflight is read-only. It checks the installed function's invoker mode, pinned search path, service-role-only execution and all immutable metadata comparisons.

## Validation boundary

Node.js provider-independent tests can validate the reference model and response normalizer. Static SQL assertions can inspect the migration and postflight source. Neither proves PostgreSQL parsing, grants/RLS runtime, two-session advisory-lock behavior or transaction rollback in PostgreSQL.

No disposable staging PostgreSQL target is configured/documented for this run. The connected Supabase project is treated as shared/live. Do not apply this migration there. Run the migration and postflight only in a disposable non-production database, then run two independent database sessions for reserve/settle/backup races before enabling any billing path.

CI is intentionally deferred under the runner hold. No GitHub Actions workflow was dispatched, rerun or retried. No production deployment, shared migration, secret change, payment, Cashfree request or customer-data operation is part of this change.
