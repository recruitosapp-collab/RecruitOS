import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import {
  cashfreeConfiguration,
  verifyCashfreeWebhook,
  cashfreePayloadHash,
  parseCashfreePaymentWebhook,
} from './cashfreePayments.js'

test('Cashfree configuration selects sandbox by default and rejects incomplete credentials', () => {
  const previous = {
    id: process.env.RECRUITOS_CASHFREE_CLIENT_ID,
    secret: process.env.RECRUITOS_CASHFREE_CLIENT_SECRET,
    env: process.env.RECRUITOS_CASHFREE_ENV,
    webhook: process.env.RECRUITOS_CASHFREE_WEBHOOK_SECRET,
  }
  try {
    process.env.RECRUITOS_CASHFREE_CLIENT_ID = 'test-client'
    process.env.RECRUITOS_CASHFREE_CLIENT_SECRET = 'test-secret'
    delete process.env.RECRUITOS_CASHFREE_ENV
    delete process.env.RECRUITOS_CASHFREE_WEBHOOK_SECRET
    assert.deepEqual(cashfreeConfiguration(), {
      clientId: 'test-client',
      clientSecret: 'test-secret',
      mode: 'sandbox',
      baseUrl: 'https://sandbox.cashfree.com/pg',
      webhookSecret: 'test-secret',
    })
    process.env.RECRUITOS_CASHFREE_ENV = 'production'
    process.env.RECRUITOS_CASHFREE_WEBHOOK_SECRET = 'separate-webhook-secret'
    assert.equal(cashfreeConfiguration().baseUrl, 'https://api.cashfree.com/pg')
    assert.equal(cashfreeConfiguration().webhookSecret, 'separate-webhook-secret')
    process.env.RECRUITOS_CASHFREE_ENV = 'invalid'
    assert.equal(cashfreeConfiguration(), null)
    delete process.env.RECRUITOS_CASHFREE_CLIENT_SECRET
    assert.equal(cashfreeConfiguration(), null)
  } finally {
    if (previous.id === undefined) delete process.env.RECRUITOS_CASHFREE_CLIENT_ID
    else process.env.RECRUITOS_CASHFREE_CLIENT_ID = previous.id
    if (previous.secret === undefined) delete process.env.RECRUITOS_CASHFREE_CLIENT_SECRET
    else process.env.RECRUITOS_CASHFREE_CLIENT_SECRET = previous.secret
    if (previous.env === undefined) delete process.env.RECRUITOS_CASHFREE_ENV
    else process.env.RECRUITOS_CASHFREE_ENV = previous.env
    if (previous.webhook === undefined) delete process.env.RECRUITOS_CASHFREE_WEBHOOK_SECRET
    else process.env.RECRUITOS_CASHFREE_WEBHOOK_SECRET = previous.webhook
  }
})

test('webhook signature validates the exact timestamp + raw body and rejects tampering', () => {
  const secret = 'webhook-secret'
  const timestamp = '1730000000'
  const rawBody = '{"type":"PAYMENT_SUCCESS","data":{"payment":{"cf_payment_id":123}}}'
  const signature = createHmac('sha256', secret).update(timestamp + rawBody).digest('base64')
  assert.equal(verifyCashfreeWebhook({ signature, timestamp, rawBody, secret }), true)
  assert.equal(verifyCashfreeWebhook({ signature, timestamp, rawBody: rawBody + ' ', secret }), false)
  assert.equal(verifyCashfreeWebhook({ signature: 'not-base64', timestamp, rawBody, secret }), false)
  assert.equal(verifyCashfreeWebhook({ signature, timestamp, rawBody, secret: 'wrong-secret' }), false)
})

test('webhook signature rejects missing inputs', () => {
  assert.equal(verifyCashfreeWebhook({ signature: '', timestamp: '1', rawBody: '{}', secret: 's' }), false)
  assert.equal(verifyCashfreeWebhook({ signature: 'x', timestamp: '', rawBody: '{}', secret: 's' }), false)
  assert.equal(verifyCashfreeWebhook({ signature: 'x', timestamp: '1', rawBody: '', secret: 's' }), false)
  assert.equal(verifyCashfreeWebhook({ signature: 'x', timestamp: '1', rawBody: '{}', secret: '' }), false)
})

test('payment webhook parser extracts successful payment data and uses payment-scoped event id', () => {
  const rawBody = '{"type":"PAYMENT_SUCCESS","data":{"order":{"order_id":"order-42","order_amount":149,"order_currency":"INR"},"payment":{"cf_payment_id":987,"payment_status":"SUCCESS","payment_amount":149,"payment_currency":"INR","payment_time":"2026-11-22T10:00:00Z"}}}'
  const parsed = parseCashfreePaymentWebhook(JSON.parse(rawBody), rawBody)
  assert.equal(parsed.type, 'PAYMENT_SUCCESS')
  assert.equal(parsed.orderId, 'order-42')
  assert.equal(parsed.paymentId, '987')
  assert.equal(parsed.status, 'SUCCESS')
  assert.equal(parsed.amount, 149)
  assert.equal(parsed.currency, 'INR')
  assert.equal(parsed.eventKey, 'cashfree:987:PAYMENT_SUCCESS')
  assert.equal(parsed.paidAt, '2026-11-22T10:00:00.000Z')
})

test('webhook parser falls back to payload hash for events without payment id', () => {
  const rawBody = '{"type":"PAYMENT_FAILED","data":{"order":{"order_id":"order-43","order_amount":149},"payment":{"payment_status":"FAILED"}}}'
  const parsed = parseCashfreePaymentWebhook(JSON.parse(rawBody), rawBody)
  assert.equal(parsed.orderId, 'order-43')
  assert.equal(parsed.paymentId, '')
  assert.equal(parsed.status, 'FAILED')
  assert.equal(parsed.eventKey, 'cashfree:order-43:PAYMENT_FAILED:' + cashfreePayloadHash(rawBody))
})

test('payload hash is stable and changes when payload changes', () => {
  const rawBody = '{"event":"one"}'
  assert.equal(cashfreePayloadHash(rawBody), cashfreePayloadHash(rawBody))
  assert.notEqual(cashfreePayloadHash(rawBody), cashfreePayloadHash(rawBody + ' '))
  assert.match(cashfreePayloadHash(rawBody), /^[a-f0-9]{64}$/)
})

test('webhook parser safely handles missing fields and invalid payment time', () => {
  const rawBody = '{}'
  const parsed = parseCashfreePaymentWebhook({}, rawBody)
  assert.equal(parsed.orderId, '')
  assert.equal(parsed.paymentId, '')
  assert.equal(parsed.status, '')
  assert.equal(Number.isNaN(parsed.amount), true)
  assert.equal(parsed.currency, 'INR')
  assert.equal(parsed.paidAt, null)
  assert.equal(parsed.eventKey, 'cashfree::UNKNOWN:' + cashfreePayloadHash(rawBody))
})
