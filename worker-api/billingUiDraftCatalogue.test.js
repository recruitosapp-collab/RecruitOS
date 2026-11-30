import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const billingSource = readFileSync(new URL('../src/Billing.jsx', import.meta.url), 'utf8');

test('Billing UI treats missing catalogue publication metadata as draft', () => {
  assert.match(billingSource, /data\?\.catalogue\?\.draft !== false/);
  assert.match(billingSource, /result\.catalogue\?\.draft === false/);
  assert.doesNotMatch(billingSource, /const draftPlans = \[/);
});

test('draft catalogue cannot start checkout or collect payment phone details', () => {
  assert.match(billingSource, /data\?\.catalogue\?\.draft !== false \|\| !checkoutAvailable/);
  assert.match(billingSource, /disabled=\{busy \|\| showingDraftPlans \|\| !checkoutAvailable\}/);
  assert.match(billingSource, /!showingDraftPlans && <label className="billing-phone-label">/);
  assert.match(billingSource, /Proposed total \(not payable\)/);
});

test('published checkout uses the tenant-scoped Cashfree sandbox contract', () => {
  assert.match(billingSource, /\/api\/billing\/cashfree\/checkout/);
  assert.match(billingSource, /planVersionId/);
  assert.match(billingSource, /idempotencyKey: crypto\.randomUUID\(\)/);
  assert.match(billingSource, /result\.mode !== 'sandbox'/);
  assert.doesNotMatch(billingSource, /verify_checkout/);
});

test('payment return reads the exact tenant-scoped order projection and never verifies payment client-side', () => {
  assert.match(billingSource, /loadOrderStatus\(orderId\)/);
  assert.match(billingSource, /\/api\/billing\/cashfree\/orders\//);
  assert.match(billingSource, /signed server-side payment webhook can confirm payment/);
  assert.match(billingSource, /Refresh payment status/);
  assert.match(billingSource, /CASHFREE_ROUTES_DISABLED/);
  assert.doesNotMatch(billingSource, /action: 'verify_checkout'/);
  assert.doesNotMatch(billingSource, /cashfree\.orders\.get/);
});
