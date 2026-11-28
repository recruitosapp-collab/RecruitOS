# RecruitOS Agreement Registry Read API

## Scope

Adds a bounded, tenant-scoped Agreement Registry read view over the normalized `agreements`, `agreement_versions` and `agreement_events` tables introduced by the existing client/agreement write-side chain. It reuses the existing `GET /api/workspace` route and does not add a Render-dependent endpoint.

## API contract

- Existing workspace registry: `GET /api/workspace?view=agreements`.
- Public integration API: `GET /api/v1/agreements` (tenant selected only from the verified API credential; bounded filters are documented in `docs/RecruitOS-Public-API-and-Webhooks.md`).

Supported filters:

- `q`: full-text search, maximum 120 characters.
- `status`: Draft, Pending, Active or Expired.
- `type`: MSA, NDA, SOW, Retainer, Contingency, Contract Staffing or Other.
- `clientId`: stable tenant-local client ID, maximum 128 characters.
- `effectiveFrom` / `effectiveTo`: inclusive effective-date range.
- `expiryFrom` / `expiryTo`: inclusive expiry-date range.
- `page`: 1–10,000; `pageSize`: 1–50 (default 25); maximum offset 500,000.

Rows contain agreement identity, client snapshot, type/status, commercial summary, effective/expiry dates, current version, approval attribution and bounded history counts. They do not expose source snapshots, client GSTIN/address, document bytes or full event payloads.

## Authorization and tenant boundary

- Node and Worker routes authenticate before reading the registry.
- The actor must have Agreements module permission and, when plan enforcement is enabled, Agreements entitlement.
- The browser cannot supply a tenant identifier.
- Node requires an explicit `RECRUITOS_TENANT_ID` for the relational read. Worker uses the tenant closure resolved for the authenticated request.
- The database RPC is SECURITY DEFINER, requires `auth.role() = service_role`, uses `search_path = pg_catalog, pg_temp`, and is executable only by `service_role`.
- All table predicates include the request-scoped tenant ID.

## Projection compatibility

The RPC locks the tenant row and workspace store for a consistent read. It returns `projection_ready=false` with no rows unless the full workspace Agreement ID set exactly matches the relational table, codes are unambiguous, and every current version exists. The API then uses the complete validated workspace compatibility register. Partial relational results are never mixed with legacy rows.

## Search and ordering

A tenant-scoped GIN full-text index supports agreement/client/code/type/commercial-term search. Status, type, client and date filters have tenant-prefixed B-tree indexes. Ordering is deterministic: `updated_at DESC, agreement_id ASC`.

## Release validation

Apply `20261128010000_recruitos_agreement_registry_read_api.sql` only in a disposable PostgreSQL/Supabase environment after the existing client/agreement write-side migrations. Run `supabase/verification/agreement_registry_read_postflight.sql`, migration replay/rollback, query-plan checks and two-tenant signed-in Worker tests. No production migration or route switch is part of this increment.


## Public API v1 agreement detail

- Endpoint: GET /api/v1/agreements/{id}.
- Tenant identity is fixed by the verified API credential and the Worker-created tenant repository closure; the path contains only the agreement record ID.
- The service-role RPC verifies the complete tenant agreement ID set, exact source snapshot and normalized commercial columns. It also verifies all immutable version rows and append-only approval-history event snapshots before returning a detail.
- The detail contains allowlisted commercial terms, current version, at most 50 safe version summaries and at most 50 status/time history entries. It excludes client address/GSTIN, private document asset IDs, actor identifiers, event/source snapshots and document bytes.
- The explicit empty projection_ready=false marker is the only compatibility fallback path. RPC errors or malformed responses fail closed with HTTP 503.
- Apply 20261129070000_recruitos_agreement_registry_detail_read.sql only in disposable PostgreSQL/Supabase. Run supabase/verification/agreement_registry_detail_read_postflight.sql; rollback only in disposable staging with the supplied rollback script.

## Agreement lifecycle webhooks

- 20261129080000_recruitos_agreement_webhook_outbox.sql emits agreement.created, agreement.updated and agreement.status_changed from the normalized agreement write transaction.
- The workspace compatibility trigger suppresses a generic event when the precise row event exists; the row trigger replaces only an unattempted generic event if the workspace write ran first.
- Payloads contain agreement/client IDs, code, allowlisted commercial fields, version/status and changed-field names. Client address/GSTIN, private document IDs, actor IDs/names, notes and source snapshots are excluded.
- Verify both event orderings, duplicate idempotency, rollback and two-tenant delivery in disposable staging before enabling delivery.
