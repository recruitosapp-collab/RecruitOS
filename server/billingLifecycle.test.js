import test from 'node:test'
import assert from 'node:assert/strict'
import { activatePaidSubscription, recordPaymentFailure, enterGracePeriod, cancelPaidSubscription, applyPaidRenewal, createBillingInvoice, updateInvoicePayment } from './billingLifecycle.js'

const at = (value) => new Date(value)

test('paid subscription activation requires verified payment reference and valid plan', () => {
  assert.equal(activatePaidSubscription({ planId: 'growth', billingInterval: 'monthly' }).code, 'PAYMENT_REFERENCE_REQUIRED')
  const result = activatePaidSubscription({ planId: 'growth', billingInterval: 'monthly', paymentReference: 'cf-order-1', now: at('2026-11-21T00:00:00Z'), provider: 'cashfree' })
  assert.equal(result.ok, true)
  assert.equal(result.subscription.status, 'active')
  assert.equal(result.subscription.currentPeriodEnd, '2026-12-21T00:00:00.000Z')
  assert.equal(result.subscription.planId, 'growth')
})

test('payment failure enters past_due with bounded recovery window', () => {
  const active = activatePaidSubscription({ planId: 'starter', billingInterval: 'annual', paymentReference: 'pay-1', now: at('2026-01-01T00:00:00Z') }).subscription
  const failed = recordPaymentFailure(active, { now: at('2026-01-05T00:00:00Z'), graceDays: 7, failureCode: 'declined' })
  assert.equal(failed.ok, true)
  assert.equal(failed.subscription.status, 'past_due')
  assert.equal(failed.subscription.graceEndsAt, '2026-01-12T00:00:00.000Z')
  assert.equal(enterGracePeriod(failed.subscription, at('2026-01-11T23:59:59Z')).changed, false)
  assert.equal(enterGracePeriod(failed.subscription, at('2026-01-12T00:00:00Z')).subscription.status, 'grace_period')
})

test('cancellation schedules at period end by default and supports immediate cancel', () => {
  const active = activatePaidSubscription({ planId: 'growth', billingInterval: 'monthly', paymentReference: 'pay-1', now: at('2026-01-01T00:00:00Z') }).subscription
  const scheduled = cancelPaidSubscription(active, { now: at('2026-01-10T00:00:00Z') })
  assert.equal(scheduled.subscription.cancelAtPeriodEnd, true)
  assert.equal(scheduled.effectiveAt, '2026-02-01T00:00:00.000Z')
  const immediate = cancelPaidSubscription(active, { now: at('2026-01-10T00:00:00Z'), immediately: true })
  assert.equal(immediate.subscription.status, 'cancelled')
  assert.equal(immediate.subscription.planId, 'free')
})

test('renewal resets recovery state and extends from later of now or prior period end', () => {
  const active = activatePaidSubscription({ planId: 'starter', billingInterval: 'monthly', paymentReference: 'pay-1', now: at('2026-01-01T00:00:00Z') }).subscription
  const failed = recordPaymentFailure(active, { now: at('2026-01-20T00:00:00Z') }).subscription
  const renewed = applyPaidRenewal(failed, { paymentReference: 'pay-2', now: at('2026-01-21T00:00:00Z') })
  assert.equal(renewed.ok, true)
  assert.equal(renewed.subscription.status, 'active')
  assert.equal(renewed.subscription.graceEndsAt, null)
  assert.equal(renewed.subscription.currentPeriodEnd, '2026-03-01T00:00:00.000Z')
})

test('invoice calculates GST and records provider-neutral fields', () => {
  const subscription = { currentPeriodStart: '2026-11-01T00:00:00Z', currentPeriodEnd: '2026-12-01T00:00:00Z' }
  const invoice = createBillingInvoice({ invoiceId: 'inv-1', subscription, planId: 'growth', billingInterval: 'monthly', amountInr: 1499, gstPercent: 18, issuedAt: at('2026-11-01T00:00:00Z') })
  assert.equal(invoice.subtotalInr, 1499)
  assert.equal(invoice.gstInr, 270)
  assert.equal(invoice.totalInr, 1769)
  assert.equal(invoice.status, 'issued')
})

test('invoice payment status is valid and paid invoices cannot be downgraded', () => {
  const invoice = createBillingInvoice({ invoiceId: 'inv-1', planId: 'starter', amountInr: 799 })
  const paid = updateInvoicePayment(invoice, { status: 'paid', paymentReference: 'payment-1', paidAt: at('2026-11-21T00:00:00Z') })
  assert.equal(paid.ok, true)
  assert.equal(paid.invoice.status, 'paid')
  assert.equal(updateInvoicePayment(paid.invoice, { status: 'failed' }).code, 'INVOICE_ALREADY_PAID')
  assert.equal(updateInvoicePayment(invoice, { status: 'unknown' }).code, 'INVALID_INVOICE_STATUS')
})
