# Invoice registry normalization preflight

Status: read-only rollout gate for the next finance persistence slice.

## Why this exists

The current invoice register remains in the tenant workspace JSON snapshot. The payment-allocation ledger stores immutable invoice IDs and invoice-number snapshots, but its invoice ID is not yet a foreign key to a normalized invoice row. Client IDs are also tenant-local workspace references rather than foreign keys to a normalized client registry.

The next migration must not infer or silently repair legacy identity conflicts. This preflight reports the blockers before creating normalized client/invoice records or adding the payment-allocation invoice foreign key.

## Run boundary

1. Use a disposable, non-production PostgreSQL/Supabase project.
2. Apply the prerequisite tenant, bank-statement and payment-allocation migrations in that disposable project only.
3. Run supabase/verification/client_registry_preflight.sql and supabase/verification/invoice_registry_preflight.sql using a read-only database role.
4. Do not apply the client registry migration while any client/payment mapping blocker is non-zero.
5. Treat invoice client-ID warnings as manual mapping work; never map by company name alone.
6. After client projection in the disposable project, run client_registry_postflight.sql and validate payments_client_fk only after all historical references resolve.

The SQL checks schema prerequisites and reads only. It does not create tables, alter constraints, update workspace payloads, backfill records or issue financial documents. Its result contains severity, issue code and count only, not invoice/client names or document data.

## Checks

| Severity | Check | Required action |
| --- | --- | --- |
| Blocker | Missing/invalid or duplicate invoice ID | Resolve identity before relational backfill |
| Blocker | Missing/duplicate invoice number | Resolve tenant-scoped uniqueness |
| Blocker | Missing client-name snapshot | Review legacy invoice source |
| Warning | Missing client ID | Manually map to an authoritative client record |
| Blocker | One client ID has conflicting names | Resolve identity; do not auto-merge |
| Blocker | Invalid currency, status or amount precision | Correct source data through an audited workflow |
| Blocker | Issued invoice lacks subtotal/GST/TDS snapshot | Finance review; do not reconstruct from current rates |
| Blocker | Allocation references no invoice or mismatched invoice number | Reconcile receipt evidence |
| Blocker | Payment and invoice client/currency mismatch | Reconcile before adding foreign keys |
| Blocker | Allocations do not equal immutable receipt amount | Reconcile the allocation ledger |

The preflight bounds each tenant to 10,000 invoices, 10,000 payments and 500,000 allocation rows before expanding or joining the JSON/register data. Oversized tenants are reported as blockers and are not row-expanded by the verifier. The provider-independent server/invoiceRegistryPreflight.js helper runs the same core identity and allocation checks against a supplied tenant workspace snapshot and normalized payment rows. It returns counts and issue codes only; it deliberately omits names, invoice numbers and document content.

## What remains out of scope

- This is not the normalized invoice/client migration.
- No legacy records are changed or automatically mapped.
- No invoice, credit note, debit note, refund or payment is issued.
- No GST/TDS classification or statutory eligibility is inferred.
- No read-side cutover occurs.

## Next finance slice

After a clean preflight, implement tenant-scoped normalized client and invoice rows, immutable invoice-item/adjustment snapshots, composite foreign keys from payment allocations, a transactional projection/backfill, and a bounded relational read model. Validate rollback and concurrent workspace/payment writes in disposable PostgreSQL before marking the schema ready.


## Client CRM projection added
Migration 20261127022000_recruitos_client_registry.sql adds tenant-scoped client, contact, activity and event tables. The first client, collection or bank-statement mutation projects the current client register atomically with the workspace snapshot. It does not backfill at migration time and does not switch client reads away from workspace JSON.

The client preflight checks that each non-empty invoice/payment client ID resolves to a tenant client record. Invoice company-name snapshot differences are warnings for manual review because historical invoices preserve the name at issue time; they never trigger automatic identity mapping. Missing invoice client IDs remain warnings for manual mapping; the system never guesses identity from a matching company name. Historical activity without a verifiable actor is labelled legacy-import. New activity actor/time are server-stamped.

Run client_registry_preflight.sql before applying the migration and client_registry_postflight.sql after applying it. The payments_client_fk constraint is initially NOT VALID; validate it only after all historical client references have been reconciled in the disposable project.
