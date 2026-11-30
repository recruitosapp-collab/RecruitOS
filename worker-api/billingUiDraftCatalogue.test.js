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
