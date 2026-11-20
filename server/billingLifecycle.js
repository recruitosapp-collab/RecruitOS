import { getDraftPlan } from './billingPlans.js'

const iso = (value) => {
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString() : null
}
const addPeriod = (date, interval) => {
  const next = new Date(date)
  const day = next.getUTCDate()
  if (interval === 'annual') {
    const month = next.getUTCMonth()
    next.setUTCDate(1)
    next.setUTCFullYear(next.getUTCFullYear() + 1)
    next.setUTCMonth(month)
    next.setUTCDate(Math.min(day, new Date(Date.UTC(next.getUTCFullYear(), month + 1, 0)).getUTCDate()))
  } else {
    const month = next.getUTCMonth()
    next.setUTCDate(1)
    next.setUTCMonth(month + 1)
    next.setUTCDate(Math.min(day, new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate()))
  }
  return next
}
const validId = (value) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 200

export function activatePaidSubscription({ planId, billingInterval, now = new Date(), paymentReference, provider = null }) {
  const plan = getDraftPlan(planId)
  if (!plan || plan.id === 'free' || plan.id === 'enterprise') return { ok: false, code: 'INVALID_PAID_PLAN', error: 'Select a supported paid plan.' }
  if (!['monthly', 'annual'].includes(billingInterval)) return { ok: false, code: 'INVALID_BILLING_INTERVAL', error: 'Select monthly or annual billing.' }
  if (!validId(paymentReference)) return { ok: false, code: 'PAYMENT_REFERENCE_REQUIRED', error: 'A verified payment reference is required before activating a paid subscription.' }
  const start = new Date(now)
  if (!Number.isFinite(start.getTime())) return { ok: false, code: 'INVALID_DATE', error: 'Subscription start date is invalid.' }
  const end = addPeriod(start, billingInterval)
  return { ok: true, subscription: {
    status: 'active', planId: plan.id, billingInterval, trialUsed: false,
    startedAt: start.toISOString(), currentPeriodStart: start.toISOString(), currentPeriodEnd: end.toISOString(),
    trialStartedAt: null, trialEndsAt: null, cancelledAt: null, cancelAtPeriodEnd: false, graceEndsAt: null,
    paymentProvider: provider, lastPaymentReference: paymentReference.trim(), updatedAt: start.toISOString(),
  } }
}

export function recordPaymentFailure(subscription = {}, { now = new Date(), graceDays = 7, failureCode = null } = {}) {
  const current = { ...subscription }
  if (!['active', 'past_due', 'grace_period'].includes(current.status)) return { ok: false, code: 'INVALID_SUBSCRIPTION_STATE', error: 'Only an active paid subscription can enter payment recovery.' }
  const timestamp = new Date(now)
  if (!Number.isFinite(timestamp.getTime())) return { ok: false, code: 'INVALID_DATE', error: 'Payment failure date is invalid.' }
  const graceEnd = new Date(timestamp.getTime() + Math.max(1, Math.min(30, Number(graceDays) || 7)) * 86400000)
  return { ok: true, subscription: { ...current, status: 'past_due', graceEndsAt: graceEnd.toISOString(), lastPaymentFailureAt: timestamp.toISOString(), lastPaymentFailureCode: failureCode ? String(failureCode).slice(0, 100) : null, updatedAt: timestamp.toISOString() } }
}

export function enterGracePeriod(subscription = {}, now = new Date()) {
  if (subscription.status !== 'past_due' || !subscription.graceEndsAt) return { changed: false, subscription: { ...subscription } }
  const timestamp = new Date(now)
  if (!Number.isFinite(timestamp.getTime()) || new Date(subscription.graceEndsAt).getTime() > timestamp.getTime()) return { changed: false, subscription: { ...subscription } }
  return { changed: true, subscription: { ...subscription, status: 'grace_period', updatedAt: timestamp.toISOString() } }
}

export function cancelPaidSubscription(subscription = {}, { now = new Date(), immediately = false } = {}) {
  if (!['active', 'past_due', 'grace_period', 'trialing'].includes(subscription.status)) return { ok: false, code: 'INVALID_SUBSCRIPTION_STATE', error: 'This subscription cannot be cancelled from its current state.' }
  const timestamp = new Date(now)
  if (!Number.isFinite(timestamp.getTime())) return { ok: false, code: 'INVALID_DATE', error: 'Cancellation date is invalid.' }
  if (!immediately && subscription.status === 'active' && subscription.currentPeriodEnd && new Date(subscription.currentPeriodEnd).getTime() > timestamp.getTime()) {
    return { ok: true, subscription: { ...subscription, cancelAtPeriodEnd: true, cancelledAt: timestamp.toISOString(), updatedAt: timestamp.toISOString() }, effectiveAt: subscription.currentPeriodEnd }
  }
  return { ok: true, subscription: { ...subscription, status: 'cancelled', planId: 'free', billingInterval: null, cancelAtPeriodEnd: false, cancelledAt: timestamp.toISOString(), currentPeriodEnd: timestamp.toISOString(), updatedAt: timestamp.toISOString() }, effectiveAt: timestamp.toISOString() }
}

export function applyPaidRenewal(subscription = {}, { paymentReference, now = new Date(), billingInterval = subscription.billingInterval } = {}) {
  if (!['active', 'past_due', 'grace_period'].includes(subscription.status)) return { ok: false, code: 'INVALID_SUBSCRIPTION_STATE', error: 'This subscription is not eligible for renewal.' }
  if (!validId(paymentReference)) return { ok: false, code: 'PAYMENT_REFERENCE_REQUIRED', error: 'A verified payment reference is required for renewal.' }
  if (!['monthly', 'annual'].includes(billingInterval)) return { ok: false, code: 'INVALID_BILLING_INTERVAL', error: 'The billing interval is invalid.' }
  const timestamp = new Date(now)
  if (!Number.isFinite(timestamp.getTime())) return { ok: false, code: 'INVALID_DATE', error: 'Renewal date is invalid.' }
  const previousEnd = subscription.currentPeriodEnd ? new Date(subscription.currentPeriodEnd) : timestamp
  const start = previousEnd > timestamp ? previousEnd : timestamp
  const end = addPeriod(start, billingInterval)
  return { ok: true, subscription: { ...subscription, status: 'active', billingInterval, currentPeriodStart: start.toISOString(), currentPeriodEnd: end.toISOString(), graceEndsAt: null, cancelAtPeriodEnd: false, cancelledAt: null, lastPaymentReference: paymentReference.trim(), updatedAt: timestamp.toISOString() } }
}

export function createBillingInvoice({ invoiceId, subscription, planId = subscription?.planId, billingInterval = subscription?.billingInterval, issuedAt = new Date(), dueAt, amountInr, gstPercent = 18, paymentReference = null, provider = null }) {
  if (!validId(invoiceId)) throw new TypeError('Invoice ID is required.')
  const plan = getDraftPlan(planId)
  if (!plan || plan.id === 'free') throw new TypeError('Invoice plan is invalid.')
  const amount = Number(amountInr)
  const gst = Number(gstPercent)
  if (!Number.isInteger(amount) || amount < 0 || !Number.isFinite(gst) || gst < 0 || gst > 100) throw new TypeError('Invoice amount or GST is invalid.')
  const issue = iso(issuedAt)
  if (!issue) throw new TypeError('Invoice issue date is invalid.')
  return { id: invoiceId, invoiceNumber: null, status: 'issued', currency: 'INR', planId: plan.id, planName: plan.name, billingInterval, subtotalInr: amount, gstPercent: gst, gstInr: Math.round(amount * gst / 100), totalInr: amount + Math.round(amount * gst / 100), issuedAt: issue, dueAt: iso(dueAt) || issue, paidAt: null, paymentReference: paymentReference ? String(paymentReference).slice(0, 200) : null, provider, periodStart: iso(subscription?.currentPeriodStart), periodEnd: iso(subscription?.currentPeriodEnd), createdAt: issue, updatedAt: issue }
}

export function updateInvoicePayment(invoice = {}, { status, paidAt = new Date(), paymentReference } = {}) {
  if (!['paid', 'failed', 'void'].includes(status)) return { ok: false, code: 'INVALID_INVOICE_STATUS', error: 'Choose a valid invoice payment status.' }
  if (invoice.status === 'paid' && status !== 'paid') return { ok: false, code: 'INVOICE_ALREADY_PAID', error: 'A paid invoice cannot be reversed by this operation.' }
  const timestamp = iso(paidAt)
  if (!timestamp) return { ok: false, code: 'INVALID_DATE', error: 'Invoice payment date is invalid.' }
  return { ok: true, invoice: { ...invoice, status, paidAt: status === 'paid' ? timestamp : null, paymentReference: paymentReference ? String(paymentReference).slice(0, 200) : invoice.paymentReference || null, updatedAt: timestamp } }
}
