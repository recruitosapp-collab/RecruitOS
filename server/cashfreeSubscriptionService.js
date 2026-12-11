import { getDraftPlan } from './billingPlans.js'

export const GST_PERCENT = 18

function inrPaise(value) {
  const raw = typeof value === 'number'
    ? (Number.isFinite(value) ? String(value) : '')
    : typeof value === 'string' ? value.trim() : ''
  if (!raw || raw.length > 20) return null
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(raw)
  if (!match) return null
  const paise = BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2, '0') || '0')
  return paise <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(paise) : null
}

export function quotePaidPlan(planId, billingInterval) {
  const plan = getDraftPlan(planId)
  if (!plan || plan.id === 'free' || plan.id === 'enterprise') return { ok: false, code: 'INVALID_PAID_PLAN' }
  if (!['monthly', 'annual'].includes(billingInterval)) return { ok: false, code: 'INVALID_BILLING_INTERVAL' }
  const subtotalInr = billingInterval === 'annual' ? plan.annualPriceInr : plan.monthlyPriceInr
  if (!Number.isFinite(subtotalInr) || subtotalInr <= 0) return { ok: false, code: 'INVALID_PLAN_PRICE' }
  const gstInr = Math.round(subtotalInr * GST_PERCENT / 100)
  return { ok: true, planId: plan.id, planName: plan.name, billingInterval, currency: 'INR', subtotalInr, gstPercent: GST_PERCENT, gstInr, totalInr: subtotalInr + gstInr }
}

export function matchVerifiedCashfreePayment({ pendingPayment, order, payments }) {
  if (!pendingPayment || !order || !Array.isArray(payments)) return { ok: false, code: 'PAYMENT_DATA_MISSING' }

  const expectedOrderId = String(pendingPayment.orderId ?? '').trim()
  const actualOrderId = String(order.order_id ?? '').trim()
  if (!expectedOrderId) return { ok: false, code: 'PENDING_ORDER_ID_MISSING' }
  if (!actualOrderId) return { ok: false, code: 'ORDER_ID_MISSING' }
  if (actualOrderId !== expectedOrderId) return { ok: false, code: 'ORDER_ID_MISMATCH' }

  const orderCurrency = String(order.order_currency ?? '').trim().toUpperCase()
  if (!orderCurrency) return { ok: false, code: 'CURRENCY_MISSING' }
  if (orderCurrency !== 'INR') return { ok: false, code: 'CURRENCY_MISMATCH' }

  const expectedAmountPaise = inrPaise(pendingPayment.totalInr)
  const orderAmountPaise = inrPaise(order.order_amount)
  if (expectedAmountPaise === null || expectedAmountPaise <= 0 || orderAmountPaise === null) {
    return { ok: false, code: 'INVALID_AMOUNT' }
  }
  if (orderAmountPaise !== expectedAmountPaise) return { ok: false, code: 'AMOUNT_MISMATCH' }

  const orderStatus = String(order.order_status || 'UNKNOWN').trim().toUpperCase()
  const successfulPayments = payments.filter((payment) =>
    String(payment?.payment_status ?? '').trim().toUpperCase() === 'SUCCESS',
  )
  if (successfulPayments.length > 1) return { ok: false, code: 'MULTIPLE_SUCCESS_PAYMENTS' }
  if (successfulPayments.length === 0) {
    if (orderStatus === 'PAID') return { ok: false, code: 'SUCCESS_PAYMENT_MISSING' }
    return { ok: true, paid: false, orderStatus, paymentStatus: 'PENDING' }
  }

  const successPayment = successfulPayments[0]
  const paymentOrderId = String(successPayment.order_id ?? '').trim()
  if (!paymentOrderId) return { ok: false, code: 'PAYMENT_ORDER_ID_MISSING' }
  if (paymentOrderId !== expectedOrderId) return { ok: false, code: 'PAYMENT_ORDER_ID_MISMATCH' }

  const paymentCurrency = String(successPayment.payment_currency ?? '').trim().toUpperCase()
  if (!paymentCurrency) return { ok: false, code: 'PAYMENT_CURRENCY_MISSING' }
  if (paymentCurrency !== 'INR') return { ok: false, code: 'CURRENCY_MISMATCH' }

  const paymentAmountPaise = inrPaise(successPayment.payment_amount)
  if (paymentAmountPaise === null) return { ok: false, code: 'PAYMENT_AMOUNT_INVALID' }
  if (paymentAmountPaise !== expectedAmountPaise) return { ok: false, code: 'PAYMENT_AMOUNT_MISMATCH' }

  const paymentReference = String(successPayment.cf_payment_id ?? successPayment.payment_id ?? '').trim()
  if (!paymentReference) return { ok: false, code: 'PAYMENT_REFERENCE_MISSING' }

  if (orderStatus !== 'PAID') {
    return { ok: true, paid: false, orderStatus, paymentStatus: 'SUCCESS' }
  }

  return {
    ok: true,
    paid: true,
    paymentReference,
    paidAt: successPayment.payment_time || new Date().toISOString(),
    orderStatus: 'PAID',
    paymentStatus: 'SUCCESS',
  }
}
