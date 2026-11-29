import { createHmac, timingSafeEqual } from 'node:crypto'

const API_VERSION = process.env.CASHFREE_API_VERSION || '2025-01-01'
const SANDBOX_BASE = 'https://sandbox.cashfree.com/pg'

export function cashfreeConfig(env = process.env) {
  const sandboxMode = String(env.CASHFREE_ENV ?? '').trim().toLowerCase() === 'sandbox'
  const clientId = sandboxMode ? env.CASHFREE_CLIENT_ID?.trim() || '' : ''
  const clientSecret = sandboxMode ? env.CASHFREE_CLIENT_SECRET?.trim() || '' : ''
  const enabled = Boolean(sandboxMode && clientId && clientSecret)
  return {
    enabled,
    mode: sandboxMode ? 'sandbox' : 'disabled',
    clientId,
    clientSecret,
    apiVersion: env.CASHFREE_API_VERSION || API_VERSION,
    // The Node fallback is permanently pinned to Cashfree sandbox.
    baseUrl: SANDBOX_BASE,
    webhookSecret: enabled ? env.CASHFREE_WEBHOOK_SECRET?.trim() || clientSecret : '',
  }
}

function headers(config, idempotencyKey) {
  return {
    'Content-Type': 'application/json',
    'x-client-id': config.clientId,
    'x-client-secret': config.clientSecret,
    'x-api-version': config.apiVersion,
    ...(idempotencyKey ? { 'x-idempotency-key': idempotencyKey } : {}),
  }
}

async function cashfreeRequest(config, path, { method = 'GET', body, idempotencyKey, fetchImpl = fetch } = {}) {
  if (!config?.enabled || config.mode !== 'sandbox' || !config.clientId?.trim() || !config.clientSecret?.trim()) {
    throw Object.assign(new Error('Cashfree sandbox is not explicitly configured.'), { code: 'CASHFREE_NOT_CONFIGURED', status: 503 })
  }
  const response = await fetchImpl(`${SANDBOX_BASE}${path}`, {
    method,
    headers: headers(config, idempotencyKey),
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(payload.message || payload.error_description || 'Cashfree request failed.')
    error.status = response.status
    error.code = payload.code || 'CASHFREE_API_ERROR'
    error.details = payload
    throw error
  }
  return payload
}

export function createCashfreeOrder(config, {
  orderId, amountInr, customerId, customerName, customerEmail, customerPhone,
  returnUrl, notifyUrl, idempotencyKey, orderNote,
}, options = {}) {
  if (!config.enabled) return Promise.reject(Object.assign(new Error('Cashfree is not configured.'), { code: 'CASHFREE_NOT_CONFIGURED', status: 503 }))
  if (!orderId || !Number.isFinite(Number(amountInr)) || Number(amountInr) <= 0 || !customerId || !customerPhone || !returnUrl) {
    return Promise.reject(Object.assign(new Error('Missing or invalid Cashfree order details.'), { code: 'INVALID_ORDER_INPUT', status: 400 }))
  }
  const body = {
    order_id: String(orderId),
    order_amount: Number(Number(amountInr).toFixed(2)),
    order_currency: 'INR',
    customer_details: {
      customer_id: String(customerId),
      customer_phone: String(customerPhone),
      ...(customerName ? { customer_name: String(customerName).slice(0, 100) } : {}),
      ...(customerEmail ? { customer_email: String(customerEmail) } : {}),
    },
    order_meta: {
      return_url: returnUrl,
      ...(notifyUrl ? { notify_url: notifyUrl } : {}),
    },
    ...(orderNote ? { order_note: String(orderNote).slice(0, 250) } : {}),
  }
  return cashfreeRequest(config, '/orders', { method: 'POST', body, idempotencyKey, ...options })
}

export function fetchCashfreeOrder(config, orderId, options = {}) {
  if (!orderId) return Promise.reject(Object.assign(new Error('Order ID is required.'), { code: 'INVALID_ORDER_ID', status: 400 }))
  return cashfreeRequest(config, `/orders/${encodeURIComponent(orderId)}`, options)
}

export function fetchCashfreePayments(config, orderId, options = {}) {
  if (!orderId) return Promise.reject(Object.assign(new Error('Order ID is required.'), { code: 'INVALID_ORDER_ID', status: 400 }))
  return cashfreeRequest(config, `/orders/${encodeURIComponent(orderId)}/payments`, options)
}

export function verifyCashfreeWebhook({ signature, timestamp, rawBody, secret }) {
  if (!signature || !timestamp || typeof rawBody !== 'string' || !secret) return false
  const expected = createHmac('sha256', secret).update(String(timestamp)).update(rawBody).digest('base64')
  const actualBuffer = Buffer.from(String(signature))
  const expectedBuffer = Buffer.from(expected)
  return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer)
}

export function verifyCashfreeWebhookFromConfig(config, headers, rawBody) {
  if (!config?.enabled || config.mode !== 'sandbox' || !config.webhookSecret) return false
  return verifyCashfreeWebhook({
    signature: headers['x-webhook-signature'],
    timestamp: headers['x-webhook-timestamp'],
    rawBody,
    secret: config.webhookSecret,
  })
}

export const cashfreeApiVersion = API_VERSION
