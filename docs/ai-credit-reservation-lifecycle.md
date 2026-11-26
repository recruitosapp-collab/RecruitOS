# RecruitOS AI credit reservation lifecycle

Status: the browser-local Ollama flow now calls authenticated Worker reserve/settle/release/refund actions backed by tenant-scoped Supabase RPC adapters. The SQL migration is still draft and unapplied, so the Worker route remains feature-flagged and fails closed until non-production PostgreSQL validation is complete. The legacy Node API keeps its local JSON lifecycle and does not enable cloud generation.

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

1. Apply the draft migration only to a disposable non-production Supabase project after SQL review; never apply it to production/shared databases from this workflow.
2. Run PostgreSQL concurrency/idempotency, duplicate/retry, grant/constraint and cross-tenant isolation tests in that non-production project.
3. Verify the existing Worker AI usage feature flag, browser reserve-before-generate flow and pending settlement/release retries in signed-in Preview with an isolated tenant.
4. Define purchased/admin credit spend order and tenant-persisted plan snapshot behavior before consuming those buckets.
5. Run the full repository test/build/lint and a safe backup/restore drill before enabling billing enforcement.

No database migration is applied by this change. No payment credentials, production settings, production data or deployment are changed.

## Local generation integration

The local `POST /api/ai/generate` route now uses the durable JSON-backed ledger lifecycle instead of a process-memory reservation counter:

1. Validate the caller's generation idempotency key and reserve one credit in the workspace settings ledger before contacting Ollama.
2. Reject duplicate/in-progress generation keys with HTTP 409 and enforce exhausted finite limits before model execution.
3. Settle the reservation into one usage debit and update the legacy monthly usage summary only after Ollama returns a successful response.
4. Release the outstanding reservation when model discovery or generation fails before a successful response.
5. If Ollama succeeds but settlement persistence fails, keep the reservation held for reconciliation rather than silently releasing a possibly consumed generation.

The legacy Node generation route still returns `AI_CREDIT_RESERVATION_UNAVAILABLE` (HTTP 503) when cloud persistence is enabled; its local JSON path is not used as a substitute for cross-instance atomicity. The Worker-native browser-local flow described below uses the new tenant-scoped RPC adapter. Keep its feature flag off until the migration has been applied and validated in an isolated non-production database. No production migration or deployment is part of this change.


The local generation route also records actor-attributed reservation, successful-generation and pre-success release audit events. Audit entries contain task/model/generation metadata only; prompt and CV contents are not stored in audit history.

## Draft cloud RPC implementation

The new migration `20261126094000_recruitos_ai_credit_reservation_rpcs.sql` adds:

- `recruitos_ai_credit_reserve`: validates the calendar month, plan limit and request identity; serializes by tenant; creates the included monthly grant/backfill once; and appends a negative reservation hold before generation.
- `recruitos_ai_credit_settle`: in one transaction, appends the positive reservation release and matching negative usage debit after a successful generation.
- `recruitos_ai_credit_release`: releases only an outstanding reservation after a pre-success failure; it refuses to release a settled generation and requires a workspace-owner approval identity plus reference because the Worker cannot independently verify browser-local model failure.
- `recruitos_ai_credit_refund`: refunds only a verified settled generation and requires a human approval identity plus approval reference. The service/API layer must authenticate and authorize that approval before calling the RPC.

All RPCs are tenant-scoped, use the same tenant advisory lock and the ledger's unique `(tenant_id, idempotency_key)` constraint, and are executable only by `service_role`. New reservation event types are added through a not-yet-validated check constraint. A read-only verification script is provided under `supabase/verification/ai_credit_reservation_rpcs.sql`.

Purchased and admin-adjustment balances are deliberately not consumed: the billing implementation plan still marks the commercial spend order as unresolved. Finite-plan enforcement uses included credits; explicit unlimited entitlements use the unmetered bucket. This migration does not enable cloud generation, apply itself to a database, or deploy anything. The authenticated owner-approved refund endpoint is wired in a separate Worker follow-up; staging PostgreSQL concurrency/idempotency tests and signed-in integration remain required.


## Cloud RPC integrity follow-up

A review of the draft SQL found two edge cases and the migration/tests now guard them:

- A zero-credit enforced plan cannot spend an older, still-unexpired included grant. Included balance is scoped to the requested ledger month so a caller cannot mix balances across billing months.
- An idempotent settlement retry validates the full refund entry (type, amount, bucket, month, task, generation reference and approval attribution) before reporting the generation as refunded. A malformed refund row fails closed instead of being treated as a successful refund.

These are static migration safeguards only; PostgreSQL execution and non-production concurrency validation remain release gates.


## Worker browser-local generation integration

The Worker `POST /api/ai/usage` handler now accepts four authenticated actions. The browser sends only the action, task and UUID generation ID; prompts, CV text and generated content continue directly between the browser and local Ollama.

1. `reserve` is called before local Ollama is contacted. The Worker resolves the current tenant's plan entitlement and legacy monthly usage, then calls the service-role-only tenant reservation RPC. Exhausted credits or duplicate generation IDs stop inference.
2. `settle` is called only after Ollama returns a non-empty draft. The database transaction converts the hold to one usage debit. The draft remains reviewable and is not automatically saved, imported, sent or used to make a hiring decision.
3. A browser-reported local inference failure never releases credits automatically. It leaves the hold reserved and asks the workspace owner to review the failure, enter a reason and approval reference, and explicitly approve release. The Worker rejects release requests from non-owners; the database records the approving actor/reference.
4. If settlement fails after a usable draft is returned, the draft stays visible while the reservation remains held. The UI offers an idempotent settlement retry and blocks a new generation until the pending action is resolved.
5. If an owner-approved release cannot be confirmed, the UI retains a retry action. A lost reserve response is treated as an unknown hold and remains pending owner review; no browser-side failure report can trigger an automatic release or refund.

The tenant repository binds every RPC to its configured tenant UUID and validates the returned ledger event type, bucket, amount, task, month/idempotency key and generation reference before returning it to the route. Reserve and settle rows are actor-bound; settlement remains available to the original authenticated actor even if mutable role/settings reads later fail. Pre-success release is owner-only and requires a reason plus approval reference, recorded in the ledger and audit history. The existing session, role and origin checks remain in place. The Worker entrypoint and tenant/session resolution logic are unchanged.

## Cloud RPC integrity follow-up

The draft migration also avoids double-debiting legacy monthly usage when a usage entry for that tenant/month already exists. Reservation retries verify approval actor/reference markers on refund rows; settlement and refund paths verify the linked release/usage event types. These safeguards are static source checks only. PostgreSQL execution, concurrency and Preview validation remain deferred.


## Release configuration hold

The branch now sets `RECRUITOS_WORKER_AI_USAGE_ROUTES_ENABLED=false` in both the preview and production variable blocks. This is a configuration safeguard only; no deployment was performed, so it does not change an already-running Worker. Keep the flag off until the draft migration is reviewed and validated in a disposable non-production database, PostgreSQL concurrency/idempotency and tenant-isolation tests pass, and a separately approved rollout plan exists. If the flag is manually enabled before the RPCs exist, the route fails closed with HTTP 503 and does not fall back to the legacy post-generation debit path.


## Validation evidence for Worker integration increment

- 8 browser credit-client tests and 11 authenticated Worker route tests passed in an isolated Node.js 22 harness (19/19). The route harness used stubbed entitlement and store adapters, so this is not a full repository integration result.
- V8 syntax parsing passed for the changed Worker route, tenant store, client module and focused test files. Static SQL contract/dollar-quote/signature checks passed; PostgreSQL execution was not available.
- Tenant-store RPC adapter and SQL source tests are committed but have not been executed against a live PostgreSQL instance.
- Full repository test/build/lint and browser Preview checks are intentionally deferred under the CI hold. No GitHub Actions workflow was triggered.


## Owner stale-reservation reconciliation (draft)

The Worker exposes a read-only owner report through GET /api/ai/usage?view=reconciliation. It runs the strict reservation lifecycle validator against the tenant-scoped ledger and returns counts plus stale outstanding holds after a fixed 15-minute threshold. The report contains only generation ID, task, bucket, amount, month and timestamps; it never includes prompts, CV text or generated output.

The Worker tenant repository now provides a separate count-verified, stable-order reader using 500-row pages and PostgREST exact counts. The reconciliation endpoint supports up to 10,000 rows and returns HTTP 503 if an exact count is missing, the count changes between pages, the limit is exceeded, the adapter is unavailable, or any ledger row/lifecycle is invalid. It never presents a partial report as complete. Non-owners receive HTTP 403 before the ledger is read.

Staleness is a review signal only, not proof that the generation failed. The UI does not auto-release or auto-refund any hold. A workspace owner must verify the local model/job is no longer running, inspect whether a usable draft exists, enter a reason and approval reference, and explicitly approve a pre-success release. Settled generations remain ineligible for this release path; post-settlement refunds use the separate owner-approved `refund` action and verified settlement RPC.

## Reconciliation increment validation

- Added owner-only, read-only Worker reconciliation route and bounded-ledger fail-closed behavior.
- Added client response-shape validation and an AI Assistant stale-hold review panel.
- Added focused route/client regression cases for owner authorization, stale detection, invalid ledger rows, and potentially truncated ledger reads.
- GitHub Actions/workflow runs are intentionally deferred under the active CI hold. Full repository tests/build/lint, PostgreSQL execution, and signed-in Preview verification remain outstanding.


The reconciliation read uses 500-row pages ordered by creation time and row ID, requests PostgREST exact counts on every page, verifies each Content-Range start/end matches the requested offset and page length, and verifies the total remains unchanged until the full ledger is assembled. The legacy bounded reader remains unchanged for its existing callers; the reconciliation endpoint exclusively uses the complete reader.


## Owner-approved post-settlement refund API

The Worker `POST /api/ai/usage` route now supports an explicit `refund` action for a previously settled generation.

- Only an authenticated active workspace owner can request a refund.
- Every request requires a bounded reason and an owner approval reference; the Worker supplies the authenticated actor ID and never accepts an actor identity from the browser.
- The tenant repository calls the service-role-only `recruitos_ai_credit_refund` RPC with the configured tenant ID. It validates the returned tenant, positive refund event, original generation/task, deterministic idempotency key, approval actor and exact approval-reference marker.
- The database RPC verifies the original reservation, matching settlement release and usage debit before appending one refund to the original bucket with its original expiry. A repeated request with the same approval details is idempotent; a changed reason/reference under the same generation key is rejected.
- A successful refund writes an actor-attributed audit event with reason/reference metadata only. Prompts, CV text and generated drafts are not recorded.
- The AI Assistant exposes the refund action only to the workspace owner for the most recently settled generation in the current UI session. After an ambiguous response, the UI locks the original reason/reference and retries the same idempotent request. This is not a payment-gateway refund and does not reverse any Cashfree/payment transaction.
- Historical settled-generation discovery and post-refresh refund recovery are not yet exposed in the UI; the owner-only reconciliation report currently focuses on outstanding reservations.

The route, tenant adapter and client regression tests were added. They are included by the existing Node test globs but were not executed in this automation run. PostgreSQL execution, the complete repository suite, build/lint and signed-in Preview verification remain release gates. No migration or deployment was performed.

## Historical refund discovery and recovery

The owner-only Worker endpoint `GET /api/ai/usage?view=refund-history&limit=25&offset=0` reads the same count-verified complete tenant ledger used by reconciliation. It returns only settled and refunded generation metadata (generation ID, task, original bucket, credit amount, billing month, generation timestamp and optional refund timestamp). It never returns prompts, generated content, refund reasons, approval references or actor identifiers.

The ledger helper validates the complete reservation lifecycle before deriving history, sorts newest first and bounds pages to 1–100 rows with offsets no greater than 10,000. Non-owners are rejected before the ledger is read; malformed pagination, incomplete reads or lifecycle corruption fail closed with no partial result.

The AI Assistant now loads this history for workspace owners, supports bounded pagination, lets an owner select a previously settled generation for explicit reason/reference approval, and shows already-refunded rows as read-only history. After a page refresh, an unresolved refund can be selected again if it remains settled; if the earlier request committed but its response was lost, the row appears as refunded instead of offering a second credit. The existing deterministic refund RPC remains the final idempotency and authorization boundary.

This feature restores RecruitOS AI credits only. It is not a Cashfree/payment refund. PostgreSQL execution, full repository tests/build/lint, signed-in Preview and the unapplied migration remain release blockers.
