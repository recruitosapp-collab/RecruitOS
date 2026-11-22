import { getDraftPlan } from './billingPlans.js'

export const GST_PERCENT = 18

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
  if (String(order.order_id) !== String(pendingPayment.orderId)) return { ok: false, code: 'ORDER_ID_MISMATCH' }
  if (String(order.order_currency || '').toUpperCase() !== 'INR') return { ok: false, code: 'CURRENCY_MISMATCH' }
  const amount = Number(order.order_amount)
  if (!Number.isFinite(amount) || amount !== Number(pendingPayment.totalInr)) return { ok: false, code: 'AMOUNT_MISMATCH' }
  const successPayment = payments.find((payment) =>
    String(payment.order_id || pendingPayment.orderId) === String(pendingPayment.orderId) &&
    String(payment.payment_status || '').toUpperCase() === 'SUCCESS' &&
    Number(payment.payment_amount) === Number(pendingPayment.totalInr) &&
    String(payment.payment_currency || 'INR').toUpperCase() === 'INR',
  )
  if (String(order.order_status || '').toUpperCase() !== 'PAID' || !successPayment) {
    return { ok: true, paid: false, orderStatus: order.order_status || 'UNKNOWN', paymentStatus: successPayment?.payment_status || 'PENDING' }
  }
  return { ok: true, paid: true, paymentReference: String(successPayment.cf_payment_id || successPayment.payment_id || pendingPayment.orderId), paidAt: successPayment.payment_time || new Date().toISOString(), orderStatus: 'PAID', paymentStatus: 'SUCCESS' }
}
