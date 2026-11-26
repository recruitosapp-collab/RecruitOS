# RecruitOS AI credit reservation lifecycle

Status: local Node API generation flow now reserves before Ollama, settles only after a successful response, and releases pre-success failures in the local JSON ledger. Cloud persistence remains fail-closed until tenant-scoped atomic reservation/settlement/refund RPCs are available.

## Event model

- `reservation` debits the selected bucket before generation and keeps the amount visible in `reservedByBucket`.
- Successful generation appends a `reservation_release` for the hold and a `usage` debit. The net available balance remains reduced by the consumed amount, while the reserved balance returns to zero.
- Failed generation before settlement appends only `reservation_release`, returning the hold.
- A confirmed failure after settlement appends one idempotent `refund` entry to the original bucket. Included-credit expiry is preserved.
- `ai-reservation:<generationId>`, `ai-reservation-release:<generationId>`, `ai-generation:<generationId>` and `ai-refund:<generationId>` are deterministic idempotency keys.

## Reconciliation and ledger-integrity safety

`reconcileAiCreditReservations` reports reserved, settled, released, refunded and stale reservations. It deliberately does not release stale holds automatically: the generation/job outcome must be checked first, otherwise a still-running AI task could be refunded while it is consuming provider resources.

Financial read and mutation paths now validate the complete ledger before calculating balances or appending entries. A malformed row is no longer silently filtered out of a balance calculation; duplicate idempotency keys, invalid month/timestamp fields, unsafe integer amounts and aggregate overflow fail closed. The tolerant `normalizeAiCreditLedger` helper remains available for non-financial display/cleanup paths, but must not be used as the source of truth for credit authorization.

Reservation reconciliation also checks the state transition chain. A settled reservation must have both its matching release and usage debit; a post-settlement refund must match the original reservation. Orphan releases/refunds, unlinked release/refund idempotency keys and a settlement release whose usage debit is missing are rejected. The local JSON API uses the strict validator for credit reads, adjustments, usage commits, backup export and restore, so a corrupt stored ledger is reported as a server-side integrity failure rather than silently repaired by dropping rows. This detects ledger corruption but does not provide database-level atomicity or persistence. Cloud Worker/Supabase reads and RPCs still require their own strict database-side integrity enforcement.

## Rollout gates still open

1. Add tenant-scoped Supabase reservation persistence and atomic reserve/settle/refund RPCs under the existing service-role-only boundary.
2. Expose authenticated Worker endpoints with origin, permission, tenant and request-id validation.
3. Implement tenant-scoped Supabase reserve/settle/release RPCs and integrate the cloud-backed generation path only after database concurrency and idempotency tests pass.
4. Add database concurrency/idempotency tests and signed-in multi-tenant staging tests.
5. Run full repository test/build/lint and complete a safe backup/restore drill before enabling billing enforcement.

No database migration is applied by this change. No payment credentials, production settings, production data or deployment are changed.

## Local generation integration

The local `POST /api/ai/generate` route now uses the durable JSON-backed ledger lifecycle instead of a process-memory reservation counter:

1. Validate the caller's generation idempotency key and reserve one credit in the workspace settings ledger before contacting Ollama.
2. Reject duplicate/in-progress generation keys with HTTP 409 and enforce exhausted finite limits before model execution.
3. Settle the reservation into one usage debit and update the legacy monthly usage summary only after Ollama returns a successful response.
4. Release the outstanding reservation when model discovery or generation fails before a successful response.
5. If Ollama succeeds but settlement persistence fails, keep the reservation held for reconciliation rather than silently releasing a possibly consumed generation.

Cloud persistence deliberately returns `AI_CREDIT_RESERVATION_UNAVAILABLE` (HTTP 503) for this Node generation route. The existing process-local reservation map is not safe across instances. Re-enable cloud generation only after tenant-scoped atomic Supabase reserve/settle/release RPCs and their concurrency tests are implemented. No production migration or deployment is part of this change.


The local generation route also records actor-attributed reservation, successful-generation and pre-success release audit events. Audit entries contain task/model/generation metadata only; prompt and CV contents are not stored in audit history.