import test from 'node:test'
import assert from 'node:assert/strict'
import {
  requestBillingRefund,
  approveBillingRefund,
  submitBillingRefund,
  recordBillingRefundOutcome,
  recordBillingRefundTaxReview,
  summarizeBillingRefunds,
} from './billingRefundLedger.js'

const invoice = {
  id: 'saas-invoice-1', status: 'paid', currency: 'INR', totalInr: 1769,
  gstInr: 270, paymentReference: 'cashfree-payment-1',
}
const at = new Date('2026-11-27T07:00:00.000Z')
const makeIds = () => { let id = 0; return () => 'refund-test-' + (++id) }
const ids = makeIds()

function requested(ledger = [], overrides = {}) {
  return requestBillingRefund({
    ledger, invoice, refundId: 'refund-1', amountInr: '500.00',
    reason: 'Customer requested a verified partial refund', requestedBy: 'finance-1',
    at, idFactory: ids, ...overrides,
  })
}
function approved(ledger, overrides = {}) {
  return approveBillingRefund({ ledger, invoice, refundId: 'refund-1', approvedBy: 'owner-1', approvalReference: 'FIN-REF-001', at, idFactory: ids, ...overrides })
}
function submitted(ledger, overrides = {}) {
  return submitBillingRefund({ ledger, invoice, refundId: 'refund-1', providerRefundId: 'cf-refund-1', providerIdempotencyKey: 'cashfree-refund-idem-1', submittedBy: 'owner-1', at, idFactory: ids, ...overrides })
}
function outcome(ledger, overrides = {}) {
  return recordBillingRefundOutcome({ ledger, invoice, refundId: 'refund-1', outcome: 'succeeded', providerRefundId: 'cf-refund-1', recordedBy: 'billing-reconciler', at, idFactory: ids, ...overrides })
}

test('refund request is a non-executing draft and does not reduce refundable balance', () => {
  const result = requested()
  const summary = summarizeBillingRefunds({ ledger: result.ledger, invoice })
  assert.equal(result.status, 'requested')
  assert.equal(summary.requestedPaise, 50_000)
  assert.equal(summary.pendingPaise, 0)
  assert.equal(summary.refundedPaise, 0)
  assert.equal(summary.refundablePaise, 176_900)
  assert.equal(result.event.type, 'refund_requested')
  assert.equal('providerRefundId' in result.event, false)
})

test('request retry is idempotent and a reused refund ID with changed details is rejected', () => {
  const first = requested()
  const duplicate = requested(first.ledger)
  assert.equal(duplicate.duplicate, true)
  assert.equal(duplicate.ledger.length, first.ledger.length)
  assert.throws(() => requested(first.ledger, { amountInr: 600 }), /reused with different request details/)
})

test('refund requests require a paid INR invoice and a verified payment reference', () => {
  assert.throws(() => requested([], { invoice: { ...invoice, status: 'issued' } }), /Only a paid invoice/)
  assert.throws(() => requested([], { invoice: { ...invoice, paymentReference: '' } }), /payment reference/)
  assert.throws(() => requested([], { invoice: { ...invoice, currency: 'USD' } }), /Only INR/)
})

test('refund amount uses exact paise and rejects zero, negative, sub-paise and unsafe values', () => {
  for (const amountInr of [0, -1, '1.001', '1e3', '9'.repeat(100)]) {
    assert.throws(() => requested([], { amountInr }))
  }
  assert.equal(requested([], { amountInr: '0.01', refundId: 'refund-one-paise' }).event.amountPaise, 1)
})

test('approval requires an owner identity and an explicit approval reference', () => {
  const first = requested()
  assert.throws(() => approved(first.ledger, { approvedBy: '' }), /approver ID/)
  assert.throws(() => approved(first.ledger, { approvalReference: '' }), /approval reference/)
  const result = approved(first.ledger)
  assert.equal(result.status, 'approved')
  assert.equal(result.event.actorId, 'owner-1')
  assert.equal(result.event.approvalReference, 'FIN-REF-001')
})

test('provider submission is blocked until an approved refund exists', () => {
  const first = requested()
  assert.throws(() => submitted(first.ledger), /explicitly approved/)
})

test('approved and submitted refunds reserve paid balance against over-refund', () => {
  const first = requested([], { amountInr: 1000 })
  const firstApproved = approveBillingRefund({ ledger: first.ledger, invoice, refundId: 'refund-1', approvedBy: 'owner-1', approvalReference: 'FIN-1', at, idFactory: ids })
  const second = requestBillingRefund({ ledger: firstApproved.ledger, invoice, refundId: 'refund-2', amountInr: 800, reason: 'Another refund request', requestedBy: 'finance-1', at, idFactory: ids })
  assert.throws(() => approveBillingRefund({ ledger: second.ledger, invoice, refundId: 'refund-2', approvedBy: 'owner-1', approvalReference: 'FIN-2', at, idFactory: ids }), /remaining paid invoice balance/)
  const summary = summarizeBillingRefunds({ ledger: second.ledger, invoice })
  assert.equal(summary.pendingPaise, 100_000)
  assert.equal(summary.refundablePaise, 76_900)
})

test('submitted refund remains pending until a provider outcome is recorded', () => {
  const first = requested()
  const second = approved(first.ledger)
  const third = submitted(second.ledger)
  const summary = summarizeBillingRefunds({ ledger: third.ledger, invoice })
  assert.equal(summary.refunds[0].status, 'submitted')
  assert.equal(summary.pendingPaise, 50_000)
  assert.equal(summary.refundedPaise, 0)
  assert.equal(summary.refundablePaise, 126_900)
})

test('successful provider outcome records a refund and flags missing GST credit-note evidence', () => {
  const first = submitted(approved(requested().ledger).ledger)
  const result = outcome(first.ledger)
  const summary = summarizeBillingRefunds({ ledger: result.ledger, invoice })
  assert.equal(result.status, 'succeeded')
  assert.equal(summary.refundedPaise, 50_000)
  assert.equal(summary.pendingPaise, 0)
  assert.equal(summary.refundablePaise, 126_900)
  assert.equal(summary.taxReviewRequired, true)
})

test('successful refund remains tax-review-pending until finance records a credit-note disposition', () => {
  const first = submitted(approved(requested().ledger).ledger)
  const result = outcome(first.ledger, { creditNoteReference: 'CN-2026-001' })
  const pending = summarizeBillingRefunds({ ledger: result.ledger, invoice })
  assert.equal(pending.taxReviewRequired, true)
  const reviewed = recordBillingRefundTaxReview({ ledger: result.ledger, invoice, refundId: 'refund-1', disposition: 'credit_note_issued', creditNoteReference: 'CN-2026-001', reviewReference: 'TAX-REVIEW-001', reviewedBy: 'finance-1', at, idFactory: ids })
  const summary = summarizeBillingRefunds({ ledger: reviewed.ledger, invoice })
  assert.equal(summary.taxReviewRequired, false)
  assert.equal(summary.refunds[0].taxReviewed, true)
  assert.equal(summary.refunds[0].creditNoteReference, 'CN-2026-001')
})

test('finance may explicitly record that no GST adjustment is required', () => {
  const first = submitted(approved(requested().ledger).ledger)
  const paid = outcome(first.ledger)
  const reviewed = recordBillingRefundTaxReview({ ledger: paid.ledger, invoice, refundId: 'refund-1', disposition: 'no_adjustment_required', reviewReference: 'TAX-EXEMPT-REVIEW-1', reviewedBy: 'finance-1', at, idFactory: ids })
  assert.equal(summarizeBillingRefunds({ ledger: reviewed.ledger, invoice }).taxReviewRequired, false)
})

test('tax review cannot be recorded before provider success or without required references', () => {
  const first = requested()
  assert.throws(() => recordBillingRefundTaxReview({ ledger: first.ledger, invoice, refundId: 'refund-1', disposition: 'credit_note_issued', creditNoteReference: 'CN-1', reviewReference: 'TAX-1', reviewedBy: 'finance-1', at, idFactory: ids }), /only after a successful provider refund/)
  const success = outcome(submitted(approved(first.ledger).ledger).ledger)
  assert.throws(() => recordBillingRefundTaxReview({ ledger: success.ledger, invoice, refundId: 'refund-1', disposition: 'credit_note_issued', reviewReference: 'TAX-1', reviewedBy: 'finance-1', at, idFactory: ids }), /Credit note reference/)
  assert.throws(() => recordBillingRefundTaxReview({ ledger: success.ledger, invoice, refundId: 'refund-1', disposition: 'not_applicable', reviewReference: 'TAX-1', reviewedBy: 'finance-1', at, idFactory: ids }), /not valid for this invoice/)
})

test('tax review retry is idempotent and immutable', () => {
  const first = submitted(approved(requested().ledger).ledger)
  const success = outcome(first.ledger)
  const input = { ledger: success.ledger, invoice, refundId: 'refund-1', disposition: 'credit_note_issued', creditNoteReference: 'CN-1', reviewReference: 'TAX-1', reviewedBy: 'finance-1', at, idFactory: ids }
  const reviewed = recordBillingRefundTaxReview(input)
  assert.equal(recordBillingRefundTaxReview({ ...input, ledger: reviewed.ledger }).duplicate, true)
  assert.throws(() => recordBillingRefundTaxReview({ ...input, ledger: reviewed.ledger, reviewReference: 'TAX-2' }), /cannot be changed/)
})

test('failed provider outcome releases the reserved amount without reducing the paid balance', () => {
  const first = submitted(approved(requested().ledger).ledger)
  const result = outcome(first.ledger, { outcome: 'failed' })
  const summary = summarizeBillingRefunds({ ledger: result.ledger, invoice })
  assert.equal(result.status, 'failed')
  assert.equal(summary.pendingPaise, 0)
  assert.equal(summary.refundedPaise, 0)
  assert.equal(summary.refundablePaise, 176_900)
})

test('submission and provider outcome retries are idempotent', () => {
  const first = submitted(approved(requested().ledger).ledger)
  const duplicateSubmit = submitted(first.ledger)
  assert.equal(duplicateSubmit.duplicate, true)
  const second = outcome(first.ledger)
  const duplicateOutcome = outcome(second.ledger)
  assert.equal(duplicateOutcome.duplicate, true)
  assert.equal(duplicateOutcome.ledger.length, second.ledger.length)
})

test('empty credit-note references are rejected instead of silently ignored', () => {
  const first = submitted(approved(requested().ledger).ledger)
  assert.throws(() => outcome(first.ledger, { creditNoteReference: '' }), /Credit note reference is invalid/)
})

test('provider outcome must match the submitted provider refund reference', () => {
  const first = submitted(approved(requested().ledger).ledger)
  assert.throws(() => outcome(first.ledger, { providerRefundId: 'other-refund' }), /does not match/)
})

test('conflicting provider outcomes cannot be appended', () => {
  const first = submitted(approved(requested().ledger).ledger)
  const success = outcome(first.ledger)
  assert.throws(() => outcome(success.ledger, { outcome: 'failed' }), /conflicting provider outcome/)
})

test('unapproved requests do not reserve refundable balance', () => {
  const first = requested([], { amountInr: 1000 })
  const second = requested(first.ledger, { refundId: 'refund-2', amountInr: 1000, reason: 'Second pending request' })
  const summary = summarizeBillingRefunds({ ledger: second.ledger, invoice })
  assert.equal(summary.requestedPaise, 200_000)
  assert.equal(summary.pendingPaise, 0)
  assert.equal(summary.refundablePaise, 176_900)
})

test('refund ledger rejects duplicate IDs, duplicate idempotency keys and changed invoice identity', () => {
  const first = requested()
  assert.throws(() => summarizeBillingRefunds({ ledger: [...first.ledger, first.ledger[0]], invoice }), /duplicate event IDs/)
  const changed = first.ledger.map((event) => ({ ...event, paymentReference: 'other-payment' }))
  assert.throws(() => summarizeBillingRefunds({ ledger: changed, invoice }), /payment reference/)
})

test('refund history is scoped to the supplied invoice and never infers a different payment reference', () => {
  const first = requested()
  const otherInvoice = { ...invoice, id: 'saas-invoice-2', paymentReference: 'cashfree-payment-2' }
  assert.deepEqual(summarizeBillingRefunds({ ledger: first.ledger, invoice: otherInvoice }).refunds, [])
})

test('approval and submission retries cannot change recorded attribution', () => {
  const first = approved(requested().ledger)
  assert.equal(approved(first.ledger).duplicate, true)
  assert.throws(() => approved(first.ledger, { approvalReference: 'FIN-OTHER' }), /cannot be changed/)
  const second = submitted(first.ledger)
  assert.equal(submitted(second.ledger).duplicate, true)
  assert.throws(() => submitted(second.ledger, { providerRefundId: 'cf-refund-other' }), /cannot be changed/)
})

test('provider refund identifiers and idempotency keys cannot be reused across refunds', () => {
  const first = submitted(approved(requested().ledger).ledger)
  const secondRequest = requestBillingRefund({ ledger: first.ledger, invoice, refundId: 'refund-2', amountInr: 100, reason: 'Second refund request', requestedBy: 'finance-1', at, idFactory: ids })
  const secondApproval = approveBillingRefund({ ledger: secondRequest.ledger, invoice, refundId: 'refund-2', approvedBy: 'owner-1', approvalReference: 'FIN-2', at, idFactory: ids })
  const forged = [...secondApproval.ledger, {
    id: 'refund-2-submit', type: 'refund_submitted', invoiceId: invoice.id, refundId: 'refund-2',
    paymentReference: invoice.paymentReference, amountPaise: 10_000, currency: 'INR',
    idempotencyKey: 'billing-refund:refund-2:submitted', actorId: 'owner-1',
    providerRefundId: 'cf-refund-1', providerIdempotencyKey: 'cashfree-refund-idem-2', createdAt: at.toISOString(),
  }]
  assert.throws(() => summarizeBillingRefunds({ ledger: forged, invoice }), /Provider refund ID is reused/)
})

test('ledger rejects an outcome without approval and provider submission', () => {
  const first = requested()
  const forged = [...first.ledger, {
    ...first.event, id: 'forged-outcome', type: 'refund_succeeded',
    idempotencyKey: 'billing-refund:refund-1:succeeded', providerRefundId: 'cf-refund-1',
  }]
  assert.throws(() => summarizeBillingRefunds({ ledger: forged, invoice }), /outcome without a provider submission/)
})
