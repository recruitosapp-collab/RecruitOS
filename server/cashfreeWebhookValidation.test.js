import test from 'node:test';
import assert from 'node:assert/strict';
import { validateCashfreeWebhookEvent } from '../shared/cashfreeWebhook.js';
import { readCashfreeRawBody } from './cashfreeWebhookBody.js';

const orderId = 'rco_00000000-0000-4000-8000-000000000001';
const successEvent = (overrides = {}) => ({
  type: 'PAYMENT_SUCCESS',
  data: { order: { order_id: orderId }, payment: {
    cf_payment_id: 'payment-1', payment_status: 'SUCCESS', payment_amount: 499, payment_currency: 'INR',
  }, ...overrides },
});

test('Cashfree validation accepts a consistent success event', () => {
  const result = validateCashfreeWebhookEvent(successEvent());
  assert.equal(result.ok, true);
  assert.equal(result.eventType, 'PAYMENT_SUCCESS');
  assert.equal(result.orderId, orderId);
  assert.equal(result.paymentId, 'payment-1');
  assert.equal(result.amountPaise, 49900);
  assert.equal(result.currency, 'INR');
});

test('Cashfree validation derives type only when no direct type is supplied', () => {
  const event = successEvent();
  delete event.type;
  assert.equal(validateCashfreeWebhookEvent(event).eventType, 'PAYMENT_SUCCESS');
});

test('Cashfree validation rejects contradictory event type and payment status', () => {
  const event = successEvent();
  event.type = 'PAYMENT_FAILED';
  assert.equal(validateCashfreeWebhookEvent(event).ok, false);
});

test('Cashfree validation rejects invalid order, payment, amount and currency fields', () => {
  const invalid = [
    successEvent({ order: { order_id: 'other-order' } }),
    successEvent({ payment: { cf_payment_id: '', payment_status: 'SUCCESS', payment_amount: 499, payment_currency: 'INR' } }),
    successEvent({ payment: { cf_payment_id: 'payment-1', payment_status: 'SUCCESS', payment_amount: 499.001, payment_currency: 'INR' } }),
    successEvent({ payment: { cf_payment_id: 'payment-1', payment_status: 'SUCCESS', payment_amount: 499, payment_currency: 'USD' } }),
  ];
  for (const event of invalid) assert.equal(validateCashfreeWebhookEvent(event).ok, false);
});

test('Node raw body reader preserves bytes and enforces byte limits', async () => {
  const bytes = Buffer.from('{"amount":"₹499"}', 'utf8');
  const request = { headers: { 'content-length': String(bytes.byteLength) }, async *[Symbol.asyncIterator]() {
    yield bytes.subarray(0, 5); yield bytes.subarray(5);
  } };
  assert.deepEqual(await readCashfreeRawBody(request, bytes.byteLength), bytes);
  let drained = 0;
  const oversized = { headers: {}, async *[Symbol.asyncIterator]() { drained += 1; yield Buffer.from('ééé'); drained += 1; yield Buffer.from('discarded'); } };
  await assert.rejects(() => readCashfreeRawBody(oversized, 5), { status: 413 });
  assert.equal(drained, 2);
});

test('Node raw body reader rejects malformed Content-Length before reading', async () => {
  let consumed = false;
  const request = { headers: { 'content-length': 'not-a-number' }, async *[Symbol.asyncIterator]() {
    consumed = true; yield Buffer.from('{}');
  } };
  await assert.rejects(() => readCashfreeRawBody(request, 128), { status: 400 });
  assert.equal(consumed, false);
});
