# RecruitOS AI credit reservation lifecycle

Status: local Node API generation flow uses the JSON-backed reservation lifecycle. A draft tenant-scoped Supabase RPC migration now defines cloud reserve/settle/release/approved-refund operations, but it is not applied or wired to Worker/Node cloud generation; cloud persistence remains fail-closed.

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

## Draft cloud RPC implementation

The new migration `20261126094000_recruitos_ai_credit_reservation_rpcs.sql` adds:

- `recruitos_ai_credit_reserve`: validates the calendar month, plan limit and request identity; serializes by tenant; creates the included monthly grant/backfill once; and appends a negative reservation hold before generation.
- `recruitos_ai_credit_settle`: in one transaction, appends the positive reservation release and matching negative usage debit after a successful generation.
- `recruitos_ai_credit_release`: releases only an outstanding reservation after a pre-success failure; it refuses to release a settled generation.
- `recruitos_ai_credit_refund`: refunds only a verified settled generation and requires a human approval identity plus approval reference. The service/API layer must authenticate and authorize that approval before calling the RPC.

All RPCs are tenant-scoped, use the same tenant advisory lock and the ledger's unique `(tenant_id, idempotency_key)` constraint, and are executable only by `service_role`. New reservation event types are added through a not-yet-validated check constraint. A read-only verification script is provided under `supabase/verification/ai_credit_reservation_rpcs.sql`.

Purchased and admin-adjustment balances are deliberately not consumed: the billing implementation plan still marks the commercial spend order as unresolved. Finite-plan enforcement uses included credits; explicit unlimited entitlements use the unmetered bucket. This migration does not enable cloud generation, expose a refund endpoint, apply itself to a database, or deploy anything. Staging PostgreSQL concurrency/idempotency tests and Worker integration remain required.


## Cloud RPC integrity follow-up

A review of the draft SQL found two edge cases and the migration/tests now guard them:

- A zero-credit enforced plan cannot spend an older, still-unexpired included grant. Included balance is scoped to the requested ledger month so a caller cannot mix balances across billing months.
- An idempotent settlement retry validates the full refund entry (type, amount, bucket, month, task, generation reference and approval attribution) before reporting the generation as refunded. A malformed refund row fails closed instead of being treated as a successful refund.

These are static migration safeguards only; PostgreSQL execution and non-production concurrency validation remain release gates.
