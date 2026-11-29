# RecruitOS Node AI credit reservation lifecycle

The Node API's local Ollama generation path uses the same tenant-scoped durable reservation pair as the AI credit ledger migration. This keeps the legacy API fallback from calling the retired post-generation-only `recruitos_ai_credit_record_usage` RPC.

## Lifecycle

1. The API derives one generation idempotency key from the `Idempotency-Key` header or request body. If both are present, they must match.
2. Before contacting local Ollama, the API calls `recruitos_ai_credit_reserve` with the server-bound tenant ID, current UTC month, task, entitlement snapshot values, prior legacy usage, enforcement flag, actor ID and bounded TTL.
3. A successful reservation is committed with `recruitos_ai_credit_settle_reservation(..., 'success')` only after generation succeeds.
4. Any provider or generation failure attempts `settle(..., 'failure')` to release the reservation. If the settlement response is ambiguous, the database's tenant lock, idempotent terminal state and reservation expiry remain authoritative.
5. Reusing an in-flight or terminal generation key returns HTTP 409 before another model call. Exhausted enforced credits return HTTP 429.

## Safety

- The RPC client captures the configured tenant ID; callers cannot override it.
- `includedCredits: null` is preserved for an unlimited entitlement. It is not coerced to zero.
- Credit counts, month, task, actor, generation key and TTL are validated before the RPC.
- RPC errors or malformed responses fail closed; the model is not called without an accepted durable reservation.
- The local-file development path retains an in-process duplicate-reservation guard.
- This Node route calls only the local Ollama endpoint. Gemini/external-provider processing uses the separate Worker consent and AI-generation lifecycle.

## Required database state

The non-production database must have the AI credit reservation migrations applied, including the reservation and settlement RPCs. The older post-generation-only RPC is intentionally revoked. Do not apply migrations to production as part of this change.


## Production tenant binding

The Node API is intentionally one configured tenant per process. Every cloud-backed process (including Preview/staging) and every Production process now requires an explicitly configured, valid `RECRUITOS_TENANT_ID`; only local-file development may fall back to the development fixture tenant. Client-supplied `x-tenant-id` values must still match the server-pinned tenant and cannot select another workspace. The reservation client also requires the authenticated actor ID to be a UUID before calling the tenant-pinned RPC.

This is a fail-closed startup requirement. Configure `RECRUITOS_TENANT_ID` for each isolated Node process before deployment; do not copy a Preview tenant ID or use a shared default for multiple tenants.
