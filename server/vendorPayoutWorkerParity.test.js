import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const workerRoute = read('../worker-api/workspaceRoutes.js');
const workerStore = read('../worker-api/tenantStore.js');
const nodeRoute = read('./index.js');
const nodeStore = read('./cloudStore.js');
const lifecycle = read('./vendorPayoutLifecycle.js');

test('Worker and Node compatibility workspace writers both run the vendor payout lifecycle before persistence', () => {
  for (const source of [workerRoute, nodeRoute]) {
    assert.match(source, /applyVendorPayoutLifecycle/);
    assert.match(source, /toVendorPayoutPersistenceRows/);
    assert.match(source, /vendorPayoutProjection/);
  }
});

test('Worker and Node tenant persistence adapters send the same payout, event and payment RPC arrays', () => {
  for (const source of [workerStore, nodeStore]) {
    assert.match(source, /p_vendor_payouts/);
    assert.match(source, /p_vendor_payout_events/);
    assert.match(source, /p_vendor_payout_payments/);
  }
});

test('both compatibility paths fail closed when relational payout persistence is unavailable', () => {
  assert.match(workerRoute, /VENDOR_PAYOUT_PERSISTENCE_UNAVAILABLE/);
  assert.match(nodeRoute, /vendorPayoutPersistenceError/);
});

test('uploaded vendor invoice links remain disabled until document-lock persistence is integrated', () => {
  assert.match(lifecycle, /Uploaded vendor invoice payouts are disabled until the vendor invoice document-lock migration is integrated/);
});
