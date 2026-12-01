import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/Billing.jsx', import.meta.url), 'utf8');

test('Billing requests and renders the read-only Cashfree payment reconciliation projection', () => {
  assert.match(source, /\/api\/billing\/cashfree-payment-reconciliation\?limit=50/);
  assert.match(source, /paymentReconciliation/);
  assert.match(source, /event\.billingInterval/);
  assert.match(source, /event\.outcome/);
  assert.match(source, /event\.reason/);
  assert.match(source, /event\.amountPaise/);
  assert.match(source, /event\.expectedAmountPaise/);
  assert.match(source, /event\.receivedAt/);
  assert.match(source, /does not issue invoices, change payment state or grant credits/);
});

test('Billing UI never renders raw Cashfree order/payment identifiers or payload hashes', () => {
  assert.doesNotMatch(source, /event\.(?:orderId|paymentId|providerOrderReference|payloadSha256|tenantId|actorId)/);
});
