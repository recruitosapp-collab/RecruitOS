import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { cashfreeConfig, cashfreeSandboxReadiness, createCashfreeOrder, fetchCashfreeOrder, fetchCashfreePayments, verifyCashfreeWebhook } from './cashfreeGateway.js'

const config = cashfreeConfig({ CASHFREE_ENV: 'sandbox', CASHFREE_CLIENT_ID: 'test-id', CASHFREE_CLIENT_SECRET: 'test-secret' })
const fakeFetch = async (url, init) => ({
  ok: true,
  status: 200,
  json: async () => ({ url, method: init.method, headers: init.headers, body: init.body ? JSON.parse(init.body) : null }),
})

test('Cashfree defaults to sandbox and remains disabled without credentials', () => {
  const empty = cashfreeConfig({})
  assert.equal(empty.enabled, false)
  assert.equal(empty.mode, 'sandbox')
  assert.equal(empty.baseUrl, 'https://sandbox.cashfree.com/pg')
  assert.equal(cashfreeConfig({ CASHFREE_ENV: 'production', CASHFREE_CLIENT_ID: 'id', CASHFREE_CLIENT_SECRET: 'secret' }).baseUrl, 'https://api.cashfree.com/pg')
})

test('sandbox readiness reports only missing names and never exposes credentials', () => {
  const missing = cashfreeSandboxReadiness({})
  assert.deepEqual(missing, {
    ready: false,
    mode: 'sandbox',
    baseUrl: 'https://sandbox.cashfree.com/pg',
    missing: ['CASHFREE_CLIENT_ID', 'CASHFREE_CLIENT_SECRET'],
  })
  const ready = cashfreeSandboxReadiness({ CASHFREE_ENV: 'sandbox', CASHFREE_CLIENT_ID: 'test-id', CASHFREE_CLIENT_SECRET: 'sandbox-secret' })
  assert.deepEqual(ready, { ready: true, mode: 'sandbox', baseUrl: 'https://sandbox.cashfree.com/pg', missing: [] })
  assert.equal(JSON.stringify(ready).includes('sandbox-secret'), false)
})

test('sandbox readiness blocks production and unknown modes even when credentials exist', () => {
  const production = cashfreeSandboxReadiness({ CASHFREE_ENV: 'production', CASHFREE_CLIENT_ID: 'id', CASHFREE_CLIENT_SECRET: 'secret' })
  assert.equal(production.ready, false)
  assert.equal(production.reason, 'PRODUCTION_MODE_NOT_ALLOWED_FOR_SANDBOX')
  assert.equal('baseUrl' in production, false)
  const unknown = cashfreeSandboxReadiness({ CASHFREE_ENV: 'live', CASHFREE_CLIENT_ID: 'id', CASHFREE_CLIENT_SECRET: 'secret' })
  assert.equal(unknown.ready, false)
  assert.equal(unknown.reason, 'UNSUPPORTED_CASHFREE_ENVIRONMENT')
})

test('create order sends server-calculated INR amount and required headers', async () => {
  const result = await createCashfreeOrder(config, {
    orderId: 'recruitos_order_1', amountInr: 1769, customerId: 'workspace_1', customerName: 'Test User',
    customerEmail: 'test@example.com', customerPhone: '9876543210',
    returnUrl: 'https://app.example.com/billing/return?order_id={order_id}', notifyUrl: 'https://api.example.com/api/billing/cashfree/webhook',
    idempotencyKey: 'idem-1',
  }, { fetchImpl: fakeFetch })
  assert.equal(result.method, 'POST')
  assert.equal(result.url, 'https://sandbox.cashfree.com/pg/orders')
  assert.equal(result.headers['x-client-id'], 'test-id')
  assert.equal(result.headers['x-api-version'], '2025-01-01')
  assert.equal(result.headers['x-idempotency-key'], 'idem-1')
  assert.equal(result.body.order_amount, 1769)
  assert.equal(result.body.order_currency, 'INR')
  assert.equal(result.body.customer_details.customer_phone, '9876543210')
})

test('order creation validates inputs and refuses missing credentials', async () => {
  await assert.rejects(createCashfreeOrder(config, { orderId: 'x', amountInr: 0, customerId: 'w', customerPhone: '123', returnUrl: 'x' }), { code: 'INVALID_ORDER_INPUT' })
  await assert.rejects(createCashfreeOrder(cashfreeConfig({}), {}), { code: 'CASHFREE_NOT_CONFIGURED' })
})

test('fetch order and payments use expected endpoints', async () => {
  const order = await fetchCashfreeOrder(config, 'order id', { fetchImpl: fakeFetch })
  const payments = await fetchCashfreePayments(config, 'order-2', { fetchImpl: fakeFetch })
  assert.equal(order.url, 'https://sandbox.cashfree.com/pg/orders/order%20id')
  assert.equal(payments.url, 'https://sandbox.cashfree.com/pg/orders/order-2/payments')
})

test('webhook signature validates raw timestamp plus body and rejects tampering', () => {
  const timestamp = '1700000000'
  const rawBody = '{"type":"PAYMENT_SUCCESS","data":{"order_id":"o1"}}'
  const signature = createHmac('sha256', 'webhook-secret').update(timestamp).update(rawBody).digest('base64')
  assert.equal(verifyCashfreeWebhook({ signature, timestamp, rawBody, secret: 'webhook-secret' }), true)
  assert.equal(verifyCashfreeWebhook({ signature, timestamp, rawBody: rawBody + ' ', secret: 'webhook-secret' }), false)
  assert.equal(verifyCashfreeWebhook({ signature, timestamp, rawBody, secret: 'wrong' }), false)
})
