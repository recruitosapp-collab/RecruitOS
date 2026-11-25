# RecruitOS AI credit reservation lifecycle

Status: isolated ledger-helper foundation; not yet wired into the browser-local Ollama generation flow or Worker/Supabase RPCs.

## Event model

- `reservation` debits the selected bucket before generation and keeps the amount visible in `reservedByBucket`.
- Successful generation appends a `reservation_release` for the hold and a `usage` debit. The net available balance remains reduced by the consumed amount, while the reserved balance returns to zero.
- Failed generation before settlement appends only `reservation_release`, returning the hold.
- A confirmed failure after settlement appends one idempotent `refund` entry to the original bucket. Included-credit expiry is preserved.
- `ai-reservation:<generationId>`, `ai-reservation-release:<generationId>`, `ai-generation:<generationId>` and `ai-refund:<generationId>` are deterministic idempotency keys.

## Reconciliation safety

`reconcileAiCreditReservations` reports reserved, settled, released, refunded and stale reservations. It deliberately does not release stale holds automatically: the generation/job outcome must be checked first, otherwise a still-running AI task could be refunded while it is consuming provider resources.

## Rollout gates still open

1. Add tenant-scoped Supabase reservation persistence and atomic reserve/settle/refund RPCs under the existing service-role-only boundary.
2. Expose authenticated Worker endpoints with origin, permission, tenant and request-id validation.
3. Integrate the browser-local Ollama client to reserve before generation, settle only after a successful response, and release/refund on failure/abort.
4. Add database concurrency/idempotency tests and signed-in multi-tenant staging tests.
5. Run full repository test/build/lint and complete a safe backup/restore drill before enabling billing enforcement.

No database migration is applied by this change. No payment credentials, production settings, production data or deployment are changed.
