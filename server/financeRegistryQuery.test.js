import assert from 'node:assert/strict';
import test from 'node:test';
import {
  listFinanceRegistryFromWorkspace,
  normalizeFinanceRegistryPage,
  normalizeFinanceRegistryRecord,
  parseFinanceRegistryQuery,
} from './financeRegistryQuery.js';

const invoice = (overrides = {}) => ({
  id: 'invoice-1', invoice: 'INV-001', clientId: 'client-1', client: 'Northstar',
  candidateIds: ['candidate-1'], issued: '2026-11-01', dueDate: '2026-12-01',
  amount: 1180, status: 'Sent', updatedAt: '2026-11-01T10:00:00.000Z', ...overrides,
});
const collection = (overrides = {}) => ({
  id: 'receipt-1', invoiceId: 'invoice-1', invoice: 'INV-001', clientId: 'client-1',
  client: 'Northstar', dueDate: '2026-11-30', received: 500, paymentReference: 'UTR-001',
  followUpDate: '2026-11-28', followUpOwnerId: 'finance-1', followUpOwner: 'Finance Team', status: 'Partial',
  updatedAt: '2026-11-27T10:00:00.000Z', ...overrides,
});
const workspace = (invoices = [invoice()], collections = [collection()]) => ({
  workspaceData: { Invoices: invoices, Collections: collections },
});

test('parses bounded invoice filters and defaults to stable page size', () => {
  const parsed = parseFinanceRegistryQuery(new URLSearchParams('q=Northstar&status=sent&clientId=client-1&page=2'), 'invoices');
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.value, {
    view: 'invoices', query: 'Northstar', status: 'Sent', clientId: 'client-1',
    invoiceId: null, agreementId: null, candidateId: null, ownerId: null, owner: null,
    dateFrom: null, dateTo: null, followUpFrom: null, followUpTo: null,
    page: 2, pageSize: 25, offset: 25,
  });
});

test('parses collection invoice and follow-up filters', () => {
  const parsed = parseFinanceRegistryQuery(new URLSearchParams('invoiceId=invoice-1&ownerId=finance-1&followUpFrom=2026-11-28&followUpTo=2026-11-30'), 'collections');
  assert.equal(parsed.ok, true);
  assert.equal(parsed.value.invoiceId, 'invoice-1');
  assert.equal(parsed.value.ownerId, 'finance-1');
  assert.equal(parsed.value.followUpFrom, '2026-11-28');
  assert.equal(parsed.value.followUpTo, '2026-11-30');
});

test('rejects invalid view, status, date ranges, owner scope and excessive offsets', () => {
  assert.equal(parseFinanceRegistryQuery(new URLSearchParams(), 'payments').ok, false);
  assert.match(parseFinanceRegistryQuery(new URLSearchParams('status=Refunded'), 'invoices').error, /status filter is invalid/i);
  assert.equal(parseFinanceRegistryQuery(new URLSearchParams('status=Voided'), 'collections').ok, true);
  assert.equal(parseFinanceRegistryQuery(new URLSearchParams('status=Voided'), 'collections').value.status, 'Voided');
  assert.match(parseFinanceRegistryQuery(new URLSearchParams('owner=Finance%20Team'), 'collections').error, /owner name filtering is not supported/i);
  assert.match(parseFinanceRegistryQuery(new URLSearchParams('dateFrom=2026-02-30'), 'invoices').error, /valid calendar date/i);
  assert.match(parseFinanceRegistryQuery(new URLSearchParams('dateFrom=2026-12-02&dateTo=2026-12-01'), 'invoices').error, /cannot be later/i);
  assert.match(parseFinanceRegistryQuery(new URLSearchParams('ownerId=finance-1'), 'invoices').error, /not valid for invoices/i);
  assert.match(parseFinanceRegistryQuery(new URLSearchParams('page=10002&pageSize=50'), 'collections').error, /outside the allowed range/i);
});

test('filters invoice rows by client, candidate, status and search text', () => {
  const parsed = parseFinanceRegistryQuery(new URLSearchParams('q=Northstar&clientId=client-1&candidateId=candidate-1&status=Sent'), 'invoices');
  const result = listFinanceRegistryFromWorkspace(workspace([
    invoice(),
    invoice({ id: 'invoice-2', invoice: 'INV-002', status: 'Draft', candidateIds: ['candidate-2'] }),
  ], []), parsed.value);
  assert.equal(result.total, 1);
  assert.equal(result.rows[0].invoice, 'INV-001');
  assert.equal(result.projectionReady, false);
});

test('matches multi-field invoice search terms across client and invoice number', () => {
  const parsed = parseFinanceRegistryQuery(new URLSearchParams('q=Northstar%20INV-001'), 'invoices');
  const result = listFinanceRegistryFromWorkspace(workspace([invoice()], []), parsed.value);
  assert.equal(result.total, 1);
  assert.equal(result.rows[0].id, 'invoice-1');
});

test('filters collections by invoice, owner ID, due date and follow-up date', () => {
  const parsed = parseFinanceRegistryQuery(new URLSearchParams('invoiceId=invoice-1&ownerId=finance-1&dateFrom=2026-11-01&followUpFrom=2026-11-28'), 'collections');
  const result = listFinanceRegistryFromWorkspace(workspace([], [collection(), collection({ id: 'receipt-2', followUpOwnerId: 'finance-2' })]), parsed.value);
  assert.equal(result.total, 1);
  assert.equal(result.rows[0].id, 'receipt-1');
});

test('collection search does not match private owner names or follow-up notes', () => {
  const parsed = parseFinanceRegistryQuery(new URLSearchParams('q=Finance%20Team'), 'collections');
  const result = listFinanceRegistryFromWorkspace(workspace([], [collection({ followUpNote: 'private collection escalation' })]), parsed.value);
  assert.equal(result.total, 0);
});

test('rejects missing and duplicate record IDs before pagination', () => {
  const parsed = parseFinanceRegistryQuery(new URLSearchParams(), 'collections');
  assert.throws(() => listFinanceRegistryFromWorkspace(workspace([], [collection({ id: '' })]), parsed.value), /missing record ID/i);
  assert.throws(() => listFinanceRegistryFromWorkspace(workspace([], [collection(), collection()] ), parsed.value), /duplicate record IDs/i);
});

test('rejects duplicate invoice numbers and invalid receipt amounts', () => {
  const invoiceQuery = parseFinanceRegistryQuery(new URLSearchParams(), 'invoices');
  assert.throws(() => listFinanceRegistryFromWorkspace(workspace([invoice(), invoice({ id: 'invoice-2' })], []), invoiceQuery.value), /duplicate invoice number/i);
  const collectionQuery = parseFinanceRegistryQuery(new URLSearchParams(), 'collections');
  assert.throws(() => listFinanceRegistryFromWorkspace(workspace([], [collection({ received: -1 })]), collectionQuery.value), /invalid received amount/i);
});

test('invoice and collection pages have deterministic tie breakers', () => {
  const invoiceQuery = parseFinanceRegistryQuery(new URLSearchParams('pageSize=1'), 'invoices');
  const invoices = [invoice({ id: 'z-invoice', invoice: 'INV-Z' }), invoice({ id: 'a-invoice', invoice: 'INV-A' })];
  assert.equal(listFinanceRegistryFromWorkspace(workspace(invoices, []), invoiceQuery.value).rows[0].id, 'a-invoice');
  const collectionQuery = parseFinanceRegistryQuery(new URLSearchParams('pageSize=1'), 'collections');
  const collections = [collection({ id: 'z-receipt' }), collection({ id: 'a-receipt' })];
  assert.equal(listFinanceRegistryFromWorkspace(workspace([], collections), collectionQuery.value).rows[0].id, 'a-receipt');
});

test('keeps invoices without an issue date after dated invoices', () => {
  const parsed = parseFinanceRegistryQuery(new URLSearchParams('pageSize=2'), 'invoices');
  const result = listFinanceRegistryFromWorkspace(workspace([
    invoice({ id: 'undated', invoice: 'INV-UNDATED', issued: '', createdAt: '' }),
    invoice({ id: 'dated', invoice: 'INV-DATED', issued: '2026-11-01' }),
  ], []), parsed.value);
  assert.deepEqual(result.rows.map((row) => row.id), ['dated', 'undated']);
});

test('normalizes a bounded finance RPC page and preserves source facts', () => {
  const query = parseFinanceRegistryQuery(new URLSearchParams('page=1&pageSize=2'), 'invoices').value;
  const row = invoice();
  const page = normalizeFinanceRegistryPage({ projection_ready: true, total: 1, rows: [row] }, query);
  assert.equal(page.projectionReady, true);
  assert.equal(page.source, 'normalized_finance');
  assert.deepEqual(page.rows, [row]);
});

test('accepts only an empty explicit compatibility marker', () => {
  const query = parseFinanceRegistryQuery(new URLSearchParams(), 'collections').value;
  assert.equal(normalizeFinanceRegistryPage({ projection_ready: false, total: 0, rows: [] }, query).projectionReady, false);
  assert.throws(() => normalizeFinanceRegistryPage({ projection_ready: false, total: 1, rows: [collection()] }, query), /inconsistent compatibility marker/i);
});

test('normalizes adjustment-derived invoice credit balances', () => {
  const normalized = normalizeFinanceRegistryRecord({
    projection_ready: true,
    record: {
      id: 'invoice-1', invoice: 'INV-001', clientId: 'client-1', agreementId: 'agreement-1',
      issued: '2026-11-01', dueDate: '2026-12-01', currency: 'INR',
      subtotal: 1000, tax: 180, tds: 0, total: 1180, balance: 0, creditBalance: 200,
      status: 'Credited', lineItemCount: 2, adjustmentCount: 1,
      createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-29T10:00:00.000Z',
    },
  }, 'invoices', 'invoice-1');
  assert.equal(normalized.record.creditBalance, 200);
});

test('rejects malformed pages and invalid invoice financial facts', () => {
  const query = parseFinanceRegistryQuery(new URLSearchParams(), 'invoices').value;
  assert.throws(() => normalizeFinanceRegistryPage({ projection_ready: true, total: 1, rows: [invoice(), invoice()] }, query), /invalid page size|duplicate record/i);
  assert.throws(() => normalizeFinanceRegistryPage({ projection_ready: true, total: 1, rows: [invoice({ amount: 0 })] }, query), /invalid financial facts/i);
});
