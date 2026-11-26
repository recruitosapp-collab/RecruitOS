import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const sql = await readFile(new URL('../supabase/migrations/20261126190000_recruitos_vendor_invoice_document_lock.sql', import.meta.url), 'utf8');
test('creates a tenant-scoped append-only vendor invoice lock ledger', () => { assert.match(sql, /create table if not exists public\.vendor_invoice_document_locks/i); assert.match(sql, /primary key \(tenant_id, payout_id\)/i); assert.match(sql, /enable row level security/i); assert.match(sql, /vendor_invoice_document_locks_append_only/i); });
test('backfills only unique private invoices with matching ownership and gross value', () => { assert.match(sql, /jsonb_array_elements\(v_documents\)/i); assert.match(sql, /v_count<>1/i); assert.match(sql, /privateFileKey/i); assert.match(sql, /v_gross_minor<v_payout\.amount_minor/i); assert.match(sql, /sum\(p\.amount_minor\)/i); assert.match(sql, /p\.status<>'Cancelled'/i); });
test('serializes payout creation with document-store writes', () => { assert.match(sql, /after insert on public\.vendor_payouts/i); assert.match(sql, /store_key='documents'[\s\S]*for update/i); assert.match(sql, /vendorInvoiceDocumentSnapshot/i); });
test('rejects document-store mutation and file replacement', () => { assert.match(sql, /before insert or update or delete on public\.workspace_stores/i); assert.match(sql, /document store cannot be deleted/i); assert.match(sql, /file_data_md5/i); });
test('permits only a legacy snapshot backfill matching the lock ledger', () => { assert.match(sql, /old\.snapshot->'vendorInvoiceDocumentSnapshot' is null/i); assert.match(sql, /document_snapshot is not distinct from new\.snapshot/i); });
