# Invoice registry normalization preflight

Status: read-only rollout gate for the next finance persistence slice.

## Why this exists

The current invoice register remains in the tenant workspace JSON snapshot. The payment-allocation ledger stores immutable invoice IDs and invoice-number snapshots, but its invoice ID is not yet a foreign key to a normalized invoice row. Client IDs are also tenant-local workspace references rather than foreign keys to a normalized client registry.

The next migration must not infer or silently repair legacy identity conflicts. This preflight reports the blockers before creating normalized client/invoice records or adding the payment-allocation invoice foreign key.

## Run boundary

1. Use a disposable, non-production PostgreSQL/Supabase project.
2. Apply the prerequisite tenant, bank-statement and payment-allocation migrations in that disposable project only.
3. Run supabase/verification/invoice_registry_preflight.sql using a read-only database role that can inspect the relevant tables.
4. Do not proceed to the normalized invoice migration while any blocker count is non-zero.
5. Treat client-ID mapping warnings as manual review items; never map by company name alone.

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
