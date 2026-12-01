import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/Billing.jsx', import.meta.url), 'utf8');

test('Billing requests and renders the owner-only refund attention projection', () => {
  assert.match(source, /\/api\/billing\/refund-reconciliation\?limit=50/);
  assert.match(source, /event\.invoiceNumber/);
  assert.match(source, /event\.providerStatus/);
  assert.match(source, /event\.outcome/);
  assert.match(source, /event\.amountPaise/);
  assert.match(source, /event\.attentionRequired/);
});

test('Billing UI does not render raw provider or tenant references', () => {
  assert.doesNotMatch(source, /event\.(?:providerOrderReference|cfPaymentId|merchantRefundId|providerRefundId|payloadSha256|tenantId)/);
});
