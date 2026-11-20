import test from 'node:test'
import assert from 'node:assert/strict'
import { quotePaidPlan, matchVerifiedCashfreePayment } from './cashfreeSubscriptionService.js'

test('plan quote uses server catalogue price and adds GST', () => {
  assert.deepEqual(quotePaidPlan('growth', 'monthly'), { ok: true, planId: 'growth', planName: 'Growth', billingInterval: 'monthly', currency: 'INR', subtotalInr: 1499, gstPercent: 18, gstInr: 270, totalInr: 1769 })
  assert.equal(quotePaidPlan('free', 'monthly').ok, false)
  assert.equal(quotePaidPlan('growth', 'weekly').ok, false)
})

test('payment verification requires matching order, amount, currency, PAID status and successful transaction', () => {
  const pendingPayment = { orderId: 'rc-order', totalInr: 1769 }
  const order = { order_id: 'rc-order', order_amount: 1769, order_currency: 'INR', order_status: 'PAID' }
  const payments = [{ order_id: 'rc-order', payment_status: 'SUCCESS', payment_amount: 1769, payment_currency: 'INR', cf_payment_id: 'cf-123' }]
  assert.deepEqual(matchVerifiedCashfreePayment({ pendingPayment, order, payments }), { ok: true, paid: true, paymentReference: 'cf-123', paidAt: payments[0].payment_time || assert.anything, orderStatus: 'PAID', paymentStatus: 'SUCCESS' })
})

test('payment verification rejects amount, currency, and order tampering', () => {
  const pendingPayment = { orderId: 'rc-order', totalInr: 1769 }
  const order = { order_id: 'rc-order', order_amount: 1769, order_currency: 'INR', order_status: 'PAID' }
  const payments = [{ payment_status: 'SUCCESS', payment_amount: 1769, payment_currency: 'INR', cf_payment_id: 'cf-123' }]
  assert.equal(matchVerifiedCashfreePayment({ pendingPayment, order: { ...order, order_amount: 1 }, payments }).code, 'AMOUNT_MISMATCH')
  assert.equal(matchVerifiedCashfreePayment({ pendingPayment, order: { ...order, order_currency: 'USD' }, payments }).code, 'CURRENCY_MISMATCH')
  assert.equal(matchVerifiedCashfreePayment({ pendingPayment, order: { ...order, order_id: 'other' }, payments }).code, 'ORDER_ID_MISMATCH')
})

test('pending payment does not activate when order or payment is not successful', () => {
  const pendingPayment = { orderId: 'rc-order', totalInr: 1769 }
  const order = { order_id: 'rc-order', order_amount: 1769, order_currency: 'INR', order_status: 'ACTIVE' }
  const payments = [{ payment_status: 'FAILED', payment_amount: 1769 }]
  const result = matchVerifiedCashfreePayment({ pendingPayment, order, payments })
  assert.equal(result.ok, true)
  assert.equal(result.paid, false)
})
