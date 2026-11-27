import test from 'node:test'
import assert from 'node:assert/strict'
import { quotePaidPlan, matchVerifiedCashfreePayment } from './cashfreeSubscriptionService.js'

const pendingPayment = { orderId: 'rc-order', totalInr: 1769 }
const order = { order_id: 'rc-order', order_amount: '1769.00', order_currency: 'INR', order_status: 'PAID' }
const payment = { order_id: 'rc-order', payment_status: 'SUCCESS', payment_amount: '1769.00', payment_currency: 'INR', cf_payment_id: 'cf-123', payment_time: '2026-11-27T00:00:00Z' }

test('plan quote uses server catalogue price and adds GST', () => {
  assert.deepEqual(quotePaidPlan('growth', 'monthly'), { ok: true, planId: 'growth', planName: 'Growth', billingInterval: 'monthly', currency: 'INR', subtotalInr: 1499, gstPercent: 18, gstInr: 270, totalInr: 1769 })
  assert.equal(quotePaidPlan('free', 'monthly').ok, false)
  assert.equal(quotePaidPlan('growth', 'weekly').ok, false)
})

test('payment verification requires matching order, paise amount, currency, PAID status and provider payment reference', () => {
  const verified = matchVerifiedCashfreePayment({ pendingPayment, order, payments: [payment] })
  assert.equal(verified.ok, true)
  assert.equal(verified.paid, true)
  assert.equal(verified.paymentReference, 'cf-123')
  assert.equal(verified.orderStatus, 'PAID')
  assert.equal(verified.paymentStatus, 'SUCCESS')
  assert.equal(verified.paidAt, payment.payment_time)
})

test('payment verification rejects order, currency and amount tampering', () => {
  assert.equal(matchVerifiedCashfreePayment({ pendingPayment, order: { ...order, order_id: 'other' }, payments: [payment] }).code, 'ORDER_ID_MISMATCH')
  assert.equal(matchVerifiedCashfreePayment({ pendingPayment, order: { ...order, order_currency: 'USD' }, payments: [payment] }).code, 'CURRENCY_MISMATCH')
  assert.equal(matchVerifiedCashfreePayment({ pendingPayment, order: { ...order, order_amount: '1.00' }, payments: [payment] }).code, 'AMOUNT_MISMATCH')
})

test('successful payment must explicitly identify the pending order and INR currency', () => {
  assert.equal(matchVerifiedCashfreePayment({ pendingPayment, order, payments: [{ ...payment, order_id: undefined }] }).code, 'PAYMENT_ORDER_ID_MISSING')
  assert.equal(matchVerifiedCashfreePayment({ pendingPayment, order, payments: [{ ...payment, payment_currency: undefined }] }).code, 'PAYMENT_CURRENCY_MISSING')
  assert.equal(matchVerifiedCashfreePayment({ pendingPayment, order, payments: [{ ...payment, order_id: 'other' }] }).code, 'PAYMENT_ORDER_ID_MISMATCH')
})

test('successful payment amount must match exactly to the paise', () => {
  assert.equal(matchVerifiedCashfreePayment({ pendingPayment, order, payments: [{ ...payment, payment_amount: '1769.01' }] }).code, 'PAYMENT_AMOUNT_MISMATCH')
  assert.equal(matchVerifiedCashfreePayment({ pendingPayment, order, payments: [{ ...payment, payment_amount: '1769.001' }] }).code, 'PAYMENT_AMOUNT_INVALID')
  assert.equal(matchVerifiedCashfreePayment({ pendingPayment: { ...pendingPayment, totalInr: '1e3' }, order, payments: [payment] }).code, 'INVALID_AMOUNT')
  assert.equal(matchVerifiedCashfreePayment({ pendingPayment: { ...pendingPayment, totalInr: '9'.repeat(100) }, order, payments: [payment] }).code, 'INVALID_AMOUNT')
})

test('a provider payment reference is mandatory; the order ID is not a payment reference', () => {
  assert.equal(matchVerifiedCashfreePayment({ pendingPayment, order, payments: [{ ...payment, cf_payment_id: undefined, payment_id: undefined }] }).code, 'PAYMENT_REFERENCE_MISSING')
})

test('multiple successful payment attempts are ambiguous and never activate', () => {
  const result = matchVerifiedCashfreePayment({ pendingPayment, order, payments: [payment, { ...payment, cf_payment_id: 'cf-456' }] })
  assert.deepEqual(result, { ok: false, code: 'MULTIPLE_SUCCESS_PAYMENTS' })
})

test('a PAID order without a successful payment record fails closed', () => {
  assert.equal(matchVerifiedCashfreePayment({ pendingPayment, order, payments: [{ order_id: 'rc-order', payment_status: 'FAILED' }] }).code, 'SUCCESS_PAYMENT_MISSING')
})

test('a successful payment does not activate until the provider order is PAID', () => {
  const result = matchVerifiedCashfreePayment({ pendingPayment, order: { ...order, order_status: 'ACTIVE' }, payments: [payment] })
  assert.equal(result.ok, true)
  assert.equal(result.paid, false)
  assert.equal(result.orderStatus, 'ACTIVE')
})

test('decimal INR amounts are compared in integer paise without float rounding', () => {
  const pending = { orderId: 'rc-order', totalInr: 1769.5 }
  const decimalOrder = { ...order, order_amount: '1769.50' }
  const decimalPayment = { ...payment, payment_amount: '1769.5' }
  const result = matchVerifiedCashfreePayment({ pendingPayment: pending, order: decimalOrder, payments: [decimalPayment] })
  assert.equal(result.ok, true)
  assert.equal(result.paid, true)
})

test('pending or failed payment does not activate a subscription', () => {
  const result = matchVerifiedCashfreePayment({ pendingPayment, order: { ...order, order_status: 'ACTIVE' }, payments: [{ payment_status: 'FAILED', payment_amount: 1769 }] })
  assert.equal(result.ok, true)
  assert.equal(result.paid, false)
})
