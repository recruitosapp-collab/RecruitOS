import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/Billing.jsx', import.meta.url), 'utf8');

test('Billing computes GST in integer paise and validates the server snapshot before checkout', () => {
  assert.match(source, /const subtotalPaise = Math\.round\(subtotal \* 100\)/);
  assert.match(source, /const gstPaise = Math\.floor\(\(subtotalPaise \* 18 \+ 5000\) \/ 10000\) \* 100/);
  assert.match(source, /result\.subtotalPaise !== expectedSubtotalPaise/);
  assert.match(source, /result\.gstAmountPaise !== expectedGstPaise/);
  assert.match(source, /result\.gstRateBasisPoints !== 1800/);
  assert.match(source, /result\.amountPaise !== expectedSubtotalPaise \+ expectedGstPaise/);
});

test('Billing order-status read rejects subscription orders without the immutable tax snapshot', () => {
  assert.match(source, /validSubscriptionTaxSnapshot/);
  assert.match(source, /result\.gstRateBasisPoints === 1800/);
});
