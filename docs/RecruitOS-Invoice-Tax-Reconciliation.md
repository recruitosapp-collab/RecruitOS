# RecruitOS invoice adjustment tax reconciliation

## Purpose

Credit/debit notes on an issued invoice must distinguish the gross note value from the net amount that changes the receivable. An invoice with TDS can have a net payable (subtotal + GST - TDS) that is lower than its gross invoice value (subtotal + GST). Treating a gross note amount as a net receivable adjustment can overstate or understate the remaining balance.

## Current single-rate projection

New credit/debit notes created from the invoice UI store:

- `amount`: gross note value including GST;
- `taxableAmount`: proportional taxable base;
- `gstAmount`: GST portion of the gross note;
- `tdsAmount`: TDS impact calculated on the taxable base;
- `netAmount`: gross note value less the TDS impact;
- `taxRate` and `tdsRate`: copied from the issued invoice;
- `taxBasis`: `invoice-rate-proportional-v1`.

The calculation is deterministic and rounded to two decimal places:

1. `taxableAmount = round(amount / (1 + taxRate / 100), 2)`
2. `gstAmount = round(amount - taxableAmount, 2)`
3. `tdsAmount = round(taxableAmount * tdsRate / 100, 2)`
4. `netAmount = round(amount - tdsAmount, 2)`

Receivable balances, credit-note caps and payment allocations use the net impact. The gross cap is checked against the original gross invoice value. The tax fields and basis version are immutable once the note is created.

## Fail-closed invoice basis

An invoice that declares a non-zero GST or TDS rate must also carry a complete subtotal/GST/TDS amount snapshot that reconciles to its net payable. New mutations and note creation are rejected when that basis is incomplete. A zero-rate legacy invoice may continue to use its amount as the gross/net base when no tax components were stored.

## Compatibility

Legacy adjustment records without a tax snapshot retain the historical behavior in which `amount` is treated as the net receivable impact. No automatic rewrite/backfill of historical notes is performed.

## Explicit limitations and release gates

This implementation is only for invoices represented by one invoice-level GST rate and one invoice-level TDS rate. It does not determine or certify:

- HSN/SAC classification or applicable statutory rate;
- intra-state versus inter-state supply, place of supply, or CGST/SGST/IGST split;
- mixed-rate or item-level tax treatment;
- exemptions, zero-rated/export supply, reverse charge, cess, or special TDS bases;
- statutory credit/debit-note eligibility, time limits, numbering, return reporting, or e-invoice/e-way-bill obligations.

Invoices with mixed rates or special tax treatment must not use this proportional helper as a substitute for item-level tax computation. Finance/tax review and statutory document validation remain mandatory before a note is issued externally. This change does not submit GST returns, issue an external document, initiate a refund, or change payment records.
