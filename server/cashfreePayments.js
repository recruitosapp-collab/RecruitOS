import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

const CASHFREE_API_VERSION = '2023-08-01'

export function cashfreeConfiguration() {
  const clientId = process.env.RECRUITOS_CASHFREE_CLIENT_ID
  const clientSecret = process.env.RECRUITOS_CASHFREE_CLIENT_SECRET
  const mode = String(process.env.RECRUITOS_CASHFREE_ENV || 'sandbox').toLowerCase()
  if (!clientId || !clientSecret || !['sandbox', 'production'].includes(mode)) return null
  return {
    clientId,
    clientSecret,
    mode,
    baseUrl: mode === 'production' ? 'https://api.cashfree.com/pg' : 'https://sandbox.cashfree.com/pg',
    webhookSecret: process.env.RECRUITOS_CASHFREE_WEBHOOK_SECRET || clientSecret,
  }
}

export function verifyCashfreeWebhook({ signature, timestamp, rawBody, secret }) {
  if (!signature || !timestamp || !rawBody || !secret) return false
  const expected = createHmac('sha256', secret).update(String(timestamp) + rawBody).digest()
  let actual
  try { actual = Buffer.from(String(signature), 'base64') } catch { return false }
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

export function cashfreePayloadHash(rawBody) {
  return createHash('sha256').update(rawBody).digest('hex')
}

export function parseCashfreePaymentWebhook(payload, rawBody) {
  const type = String(payload?.type || 'UNKNOWN')
  const order = payload?.data?.order || {}
  const payment = payload?.data?.payment || {}
  const orderId = String(order.order_id || payload?.data?.order_id || '').trim()
  const paymentId = payment.cf_payment_id == null ? '' : String(payment.cf_payment_id)
  const status = String(payment.payment_status || payload?.data?.payment_status || '').toUpperCase()
  const amount = Number(payment.payment_amount ?? order.order_amount ?? payload?.data?.payment_amount)
  const currency = String(payment.payment_currency || order.order_currency || 'INR').toUpperCase()
  const eventKey = paymentId ? 'cashfree:' + paymentId + ':' + type : 'cashfree:' + orderId + ':' + type + ':' + cashfreePayloadHash(rawBody)
  const paidAtValue = payment.payment_time || payload?.data?.payment_time || null
  const paidAt = paidAtValue && Number.isFinite(Date.parse(paidAtValue)) ? new Date(paidAtValue).toISOString() : null
  return { type, orderId, paymentId, status, amount, currency, eventKey, paidAt }
}

export async function createCashfreeOrder({ orderId, amount, tenantId, customerName, customerEmail, customerPhone, returnUrl, notifyUrl }) {
  const config = cashfreeConfiguration()
  if (!config) throw Object.assign(new Error('Cashfree payment credentials are not configured.'), { code: 'PAYMENT_NOT_CONFIGURED' })
  const requestBody = {
    order_id: orderId,
    order_amount: Number(amount),
    order_currency: 'INR',
    customer_details: {
      customer_id: String(tenantId).replace(/-/g, '').slice(0, 30),
      customer_name: String(customerName || 'RecruitOS Customer').slice(0, 100),
      customer_email: customerEmail,
      customer_phone: customerPhone,
    },
    order_meta: {
      return_url: returnUrl,
      ...(notifyUrl ? { notify_url: notifyUrl } : {}),
    },
  }
  const response = await fetch(config.baseUrl + '/orders', {
    method: 'POST',
    headers: {
      'x-client-id': config.clientId,
      'x-client-secret': config.clientSecret,
      'x-api-version': CASHFREE_API_VERSION,
      'x-idempotency-key': orderId,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(requestBody),
    signal: AbortSignal.timeout(15_000),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok || !result.payment_session_id) {
    throw Object.assign(new Error('Cashfree could not create the payment order.'), { code: 'PAYMENT_PROVIDER_ERROR', status: response.status })
  }
  return { providerOrderId: result.cf_order_id || result.order_id, paymentSessionId: result.payment_session_id, orderStatus: result.order_status || 'ACTIVE' }
}

export async function fetchCashfreeOrderPayments({ orderId }) {
  const config = cashfreeConfiguration()
  if (!config) throw Object.assign(new Error('Cashfree payment credentials are not configured.'), { code: 'PAYMENT_NOT_CONFIGURED' })
  const response = await fetch(config.baseUrl + '/orders/' + encodeURIComponent(orderId) + '/payments', {
    method: 'GET',
    headers: {
      'x-client-id': config.clientId,
      'x-client-secret': config.clientSecret,
      'x-api-version': CASHFREE_API_VERSION,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(15_000),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok || !Array.isArray(result)) {
    throw Object.assign(new Error('Cashfree payment status could not be fetched.'), { code: 'PAYMENT_PROVIDER_ERROR', status: response.status })
  }
  return result
}
