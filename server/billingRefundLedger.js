const EVENT_TYPES = new Set([
  'refund_requested',
  'refund_approved',
  'refund_submitted',
  'refund_succeeded',
  'refund_failed',
  'refund_tax_reviewed',
])

const EVENT_SUFFIX = Object.freeze({
  refund_requested: 'requested',
  refund_approved: 'approved',
  refund_submitted: 'submitted',
  refund_succeeded: 'succeeded',
  refund_failed: 'failed',
  refund_tax_reviewed: 'tax-reviewed',
})

const identifier = (value, label, max = 200) => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new TypeError(label + ' is invalid.')
  }
  return value.trim()
}

function parseInrPaise(value, label) {
  const raw = typeof value === 'number'
    ? (Number.isFinite(value) ? String(value) : '')
    : typeof value === 'string' ? value.trim() : ''
  if (!raw || raw.length > 20) throw new TypeError(label + ' is invalid.')
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(raw)
  if (!match) throw new TypeError(label + ' must be a non-negative INR amount with at most two decimals.')
  const paise = BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2, '0') || '0')
  if (paise > BigInt(Number.MAX_SAFE_INTEGER)) throw new TypeError(label + ' exceeds the safe currency range.')
  return Number(paise)
}

function addSafe(total, amount, label) {
  const next = total + amount
  if (!Number.isSafeInteger(next)) throw new TypeError(label + ' exceeds the safe currency range.')
  return next
}

function validateInvoice(invoice) {
  if (!invoice || typeof invoice !== 'object' || Array.isArray(invoice)) throw new TypeError('A billing invoice is required.')
  const invoiceId = identifier(invoice.id, 'Invoice ID')
  if (!['paid', 'partially_refunded'].includes(invoice.status)) throw new Error('Only a paid invoice can be refunded.')
  if (String(invoice.currency || '').toUpperCase() !== 'INR') throw new Error('Only INR invoices are supported by this refund ledger.')
  const paymentReference = identifier(invoice.paymentReference, 'Invoice payment reference')
  const paidPaise = parseInrPaise(invoice.totalInr, 'Invoice total')
  if (paidPaise < 1) throw new Error('A paid invoice must have a positive total.')
  const gstPaise = invoice.gstInr == null ? 0 : parseInrPaise(invoice.gstInr, 'Invoice GST amount')
  if (gstPaise > paidPaise) throw new Error('Invoice GST cannot exceed the paid invoice total.')
  return { invoiceId, paymentReference, paidPaise, gstPaise }
}

function validateEvent(event) {
  if (!event || typeof event !== 'object' || Array.isArray(event) || !EVENT_TYPES.has(event.type)) {
    throw new TypeError('Billing refund ledger contains an invalid event.')
  }
  identifier(event.id, 'Refund event ID')
  identifier(event.invoiceId, 'Refund invoice ID')
  identifier(event.refundId, 'Refund ID', 128)
  identifier(event.paymentReference, 'Refund payment reference')
  identifier(event.actorId, 'Refund actor ID', 128)
  if (event.currency !== 'INR' || !Number.isSafeInteger(event.amountPaise) || event.amountPaise < 1) {
    throw new TypeError('Billing refund ledger contains an invalid amount or currency.')
  }
  const expectedKey = 'billing-refund:' + event.refundId + ':' + EVENT_SUFFIX[event.type]
  if (event.idempotencyKey !== expectedKey) throw new TypeError('Billing refund ledger contains an invalid idempotency key.')
  const createdAt = new Date(event.createdAt)
  if (!Number.isFinite(createdAt.getTime()) || createdAt.toISOString() !== event.createdAt) {
    throw new TypeError('Billing refund ledger contains an invalid timestamp.')
  }
  if (event.type === 'refund_requested' && (typeof event.reason !== 'string' || event.reason.trim().length < 3 || event.reason.trim().length > 300)) {
    throw new TypeError('Billing refund ledger contains an invalid request reason.')
  }
  if (event.type === 'refund_approved') identifier(event.approvalReference, 'Refund approval reference', 80)
  if (event.type === 'refund_submitted') {
    identifier(event.providerRefundId, 'Provider refund ID')
    identifier(event.providerIdempotencyKey, 'Provider refund idempotency key', 128)
  }
  if (event.type === 'refund_succeeded' || event.type === 'refund_failed') {
    identifier(event.providerRefundId, 'Provider refund ID')
    if (event.creditNoteReference != null) identifier(event.creditNoteReference, 'Credit note reference', 100)
  }
  if (event.type === 'refund_tax_reviewed') {
    if (!['credit_note_issued', 'no_adjustment_required', 'not_applicable'].includes(event.taxDisposition)) {
      throw new TypeError('Billing refund tax disposition is invalid.')
    }
    identifier(event.taxReviewReference, 'Tax review reference', 100)
    if (event.taxDisposition === 'credit_note_issued') identifier(event.creditNoteReference, 'Credit note reference', 100)
  }
}

function groupRefundEvents(ledger) {
  if (!Array.isArray(ledger)) throw new TypeError('Billing refund ledger must be an array.')
  const ids = new Set()
  const keys = new Set()
  const providerRefundIds = new Map()
  const providerIdempotencyKeys = new Map()
  const groups = new Map()
  for (const event of ledger) {
    validateEvent(event)
    if (ids.has(event.id)) throw new TypeError('Billing refund ledger contains duplicate event IDs.')
    if (keys.has(event.idempotencyKey)) throw new TypeError('Billing refund ledger contains duplicate idempotency keys.')
    ids.add(event.id)
    keys.add(event.idempotencyKey)
    if (event.type === 'refund_submitted') {
      const priorRefund = providerRefundIds.get(event.providerRefundId)
      const priorKey = providerIdempotencyKeys.get(event.providerIdempotencyKey)
      if (priorRefund && priorRefund !== event.refundId) throw new TypeError('Provider refund ID is reused by another refund.')
      if (priorKey && priorKey !== event.refundId) throw new TypeError('Provider refund idempotency key is reused by another refund.')
      providerRefundIds.set(event.providerRefundId, event.refundId)
      providerIdempotencyKeys.set(event.providerIdempotencyKey, event.refundId)
    }
    const group = groups.get(event.refundId) || []
    group.push(event)
    groups.set(event.refundId, group)
  }

  for (const [refundId, events] of groups) {
    const first = events[0]
    if (events.some((event) => event.invoiceId !== first.invoiceId
      || event.paymentReference !== first.paymentReference
      || event.amountPaise !== first.amountPaise
      || event.currency !== first.currency)) {
      throw new TypeError('Refund ' + refundId + ' changes its invoice, payment reference, amount, or currency.')
    }
    const byType = new Map()
    for (const event of events) {
      if (byType.has(event.type)) throw new TypeError('Refund ' + refundId + ' contains a duplicate state transition.')
      byType.set(event.type, event)
    }
    if (!byType.has('refund_requested')) throw new TypeError('Refund ' + refundId + ' is missing its request event.')
    if (byType.has('refund_submitted') && !byType.has('refund_approved')) throw new TypeError('Refund ' + refundId + ' was submitted without approval.')
    if ((byType.has('refund_succeeded') || byType.has('refund_failed')) && !byType.has('refund_submitted')) {
      throw new TypeError('Refund ' + refundId + ' has an outcome without a provider submission.')
    }
    if (byType.has('refund_succeeded') && byType.has('refund_failed')) throw new TypeError('Refund ' + refundId + ' has conflicting provider outcomes.')
    const positions = new Map(events.map((event, index) => [event.type, index]))
    if (positions.get('refund_requested') !== 0
      || (positions.has('refund_approved') && positions.get('refund_approved') < positions.get('refund_requested'))
      || (positions.has('refund_submitted') && positions.get('refund_submitted') < positions.get('refund_approved'))
      || (positions.has('refund_succeeded') && positions.get('refund_succeeded') < positions.get('refund_submitted'))
      || (positions.has('refund_failed') && positions.get('refund_failed') < positions.get('refund_submitted'))
      || (positions.has('refund_tax_reviewed') && positions.get('refund_tax_reviewed') < positions.get('refund_succeeded'))) {
      throw new TypeError('Refund ' + refundId + ' contains an out-of-order state transition.')
    }
    if (byType.has('refund_tax_reviewed') && !byType.has('refund_succeeded')) {
      throw new TypeError('Refund ' + refundId + ' has tax review without a successful refund.')
    }
    const submitted = byType.get('refund_submitted')
    for (const outcomeType of ['refund_succeeded', 'refund_failed']) {
      const outcome = byType.get(outcomeType)
      if (outcome && outcome.providerRefundId !== submitted.providerRefundId) {
        throw new TypeError('Refund ' + refundId + ' has a provider reference mismatch.')
      }
    }
  }
  return groups
}

function refundState(events) {
  const byType = new Map(events.map((event) => [event.type, event]))
  const status = byType.has('refund_succeeded') ? 'succeeded'
    : byType.has('refund_failed') ? 'failed'
      : byType.has('refund_submitted') ? 'submitted'
        : byType.has('refund_approved') ? 'approved' : 'requested'
  return { status, byType, request: byType.get('refund_requested') }
}

function makeEvent({ type, invoice, refundId, amountPaise, actorId, at, idFactory, ...details }) {
  const id = idFactory()
  identifier(id, 'Refund event ID')
  const event = {
    id,
    type,
    invoiceId: invoice.invoiceId,
    refundId,
    paymentReference: invoice.paymentReference,
    amountPaise,
    currency: 'INR',
    idempotencyKey: 'billing-refund:' + refundId + ':' + EVENT_SUFFIX[type],
    actorId,
    createdAt: at.toISOString(),
    ...details,
  }
  validateEvent(event)
  return event
}

function requireRuntime({ at, idFactory }) {
  if (!(at instanceof Date) || !Number.isFinite(at.getTime())) throw new TypeError('Refund timestamp is invalid.')
  if (typeof idFactory !== 'function') throw new TypeError('Refund event ID factory is required.')
}

function appendEvent(ledger, event) {
  const existing = ledger.find((item) => item.idempotencyKey === event.idempotencyKey)
  if (existing) {
    const comparable = { ...existing, id: null, createdAt: null }
    const incoming = { ...event, id: null, createdAt: null }
    if (JSON.stringify(comparable) !== JSON.stringify(incoming)) {
      throw new Error('Billing refund idempotency key was reused with different details.')
    }
    return { ledger, event: existing, duplicate: true }
  }
  return { ledger: [...ledger, event], event, duplicate: false }
}

export function requestBillingRefund({ ledger = [], invoice, refundId, amountInr, reason, requestedBy, at = new Date(), idFactory }) {
  requireRuntime({ at, idFactory })
  const invoiceData = validateInvoice(invoice)
  const id = identifier(refundId, 'Refund ID', 128)
  const actorId = identifier(requestedBy, 'Refund requester ID', 128)
  const normalizedReason = typeof reason === 'string' ? reason.trim() : ''
  if (normalizedReason.length < 3 || normalizedReason.length > 300) throw new TypeError('Refund reason must be between 3 and 300 characters.')
  const amountPaise = parseInrPaise(amountInr, 'Refund amount')
  if (amountPaise < 1) throw new TypeError('Refund amount must be greater than zero.')
  const groups = groupRefundEvents(ledger)
  const existing = groups.get(id)
  if (existing) {
    const state = refundState(existing)
    const request = state.request
    if (request.invoiceId !== invoiceData.invoiceId || request.paymentReference !== invoiceData.paymentReference
      || request.amountPaise !== amountPaise || request.reason !== normalizedReason || request.actorId !== actorId) {
      throw new Error('Refund ID was reused with different request details.')
    }
    return { ledger, event: request, duplicate: true, status: state.status }
  }
  const event = makeEvent({ type: 'refund_requested', invoice: invoiceData, refundId: id, amountPaise, actorId, at, idFactory, reason: normalizedReason })
  const appended = appendEvent(ledger, event)
  return { ...appended, status: 'requested' }
}

export function approveBillingRefund({ ledger = [], invoice, refundId, approvedBy, approvalReference, at = new Date(), idFactory }) {
  requireRuntime({ at, idFactory })
  const invoiceData = validateInvoice(invoice)
  const id = identifier(refundId, 'Refund ID', 128)
  const actorId = identifier(approvedBy, 'Refund approver ID', 128)
  const reference = identifier(approvalReference, 'Refund approval reference', 80)
  const groups = groupRefundEvents(ledger)
  const events = groups.get(id)
  if (!events) throw new Error('Refund request was not found.')
  const state = refundState(events)
  if (state.request.invoiceId !== invoiceData.invoiceId || state.request.paymentReference !== invoiceData.paymentReference) {
    throw new Error('Refund request does not belong to this invoice payment.')
  }
  const existingApproval = state.byType.get('refund_approved')
  if (existingApproval) {
    if (existingApproval.actorId !== actorId || existingApproval.approvalReference !== reference) {
      throw new Error('Refund approval cannot be changed after it is recorded.')
    }
    return { ledger, event: existingApproval, duplicate: true, status: state.status }
  }
  if (state.status !== 'requested') throw new Error('Only a pending refund request can be approved.')
  const summary = summarizeBillingRefunds({ ledger, invoice })
  if (state.request.amountPaise > summary.refundablePaise) throw new Error('Approved refunds cannot exceed the remaining paid invoice balance.')
  const event = makeEvent({ type: 'refund_approved', invoice: invoiceData, refundId: id, amountPaise: state.request.amountPaise, actorId, at, idFactory, approvalReference: reference })
  const appended = appendEvent(ledger, event)
  return { ...appended, status: 'approved' }
}

export function submitBillingRefund({ ledger = [], invoice, refundId, providerRefundId, providerIdempotencyKey, submittedBy, at = new Date(), idFactory }) {
  requireRuntime({ at, idFactory })
  const invoiceData = validateInvoice(invoice)
  const id = identifier(refundId, 'Refund ID', 128)
  const actorId = identifier(submittedBy, 'Refund submitter ID', 128)
  const providerId = identifier(providerRefundId, 'Provider refund ID')
  const providerKey = identifier(providerIdempotencyKey, 'Provider refund idempotency key', 128)
  const groups = groupRefundEvents(ledger)
  const events = groups.get(id)
  if (!events) throw new Error('Refund request was not found.')
  const state = refundState(events)
  if (state.request.invoiceId !== invoiceData.invoiceId || state.request.paymentReference !== invoiceData.paymentReference) {
    throw new Error('Refund request does not belong to this invoice payment.')
  }
  const existing = state.byType.get('refund_submitted')
  if (existing) {
    if (existing.providerRefundId !== providerId || existing.providerIdempotencyKey !== providerKey) {
      throw new Error('Refund provider submission cannot be changed after it is recorded.')
    }
    return { ledger, event: existing, duplicate: true, status: state.status }
  }
  if (state.status !== 'approved') throw new Error('A refund must be explicitly approved before provider submission.')
  const event = makeEvent({ type: 'refund_submitted', invoice: invoiceData, refundId: id, amountPaise: state.request.amountPaise, actorId, at, idFactory, providerRefundId: providerId, providerIdempotencyKey: providerKey })
  const appended = appendEvent(ledger, event)
  return { ...appended, status: 'submitted' }
}

export function recordBillingRefundOutcome({ ledger = [], invoice, refundId, outcome, providerRefundId, creditNoteReference = null, recordedBy, at = new Date(), idFactory }) {
  requireRuntime({ at, idFactory })
  const invoiceData = validateInvoice(invoice)
  const id = identifier(refundId, 'Refund ID', 128)
  const actorId = identifier(recordedBy, 'Refund outcome actor ID', 128)
  const providerId = identifier(providerRefundId, 'Provider refund ID')
  const creditNote = creditNoteReference == null ? null : identifier(creditNoteReference, 'Credit note reference', 100)
  if (!['succeeded', 'failed'].includes(outcome)) throw new TypeError('Refund outcome must be succeeded or failed.')
  const groups = groupRefundEvents(ledger)
  const events = groups.get(id)
  if (!events) throw new Error('Refund request was not found.')
  const state = refundState(events)
  if (state.request.invoiceId !== invoiceData.invoiceId || state.request.paymentReference !== invoiceData.paymentReference) {
    throw new Error('Refund request does not belong to this invoice payment.')
  }
  const submitted = state.byType.get('refund_submitted')
  if (!submitted || submitted.providerRefundId !== providerId) throw new Error('Provider refund outcome does not match the submitted refund.')
  const eventType = outcome === 'succeeded' ? 'refund_succeeded' : 'refund_failed'
  const existing = state.byType.get(eventType)
  if (existing) {
    if (existing.providerRefundId !== providerId || (existing.creditNoteReference ?? null) !== creditNote) {
      throw new Error('Refund outcome cannot be changed after it is recorded.')
    }
    return { ledger, event: existing, duplicate: true, status: state.status }
  }
  const oppositeOutcome = state.byType.get(outcome === 'succeeded' ? 'refund_failed' : 'refund_succeeded')
  if (oppositeOutcome) throw new Error('A conflicting provider outcome is already recorded for this refund.')
  if (state.status !== 'submitted') throw new Error('Only a submitted refund can receive a provider outcome.')
  if (outcome === 'failed' && creditNote !== null) throw new TypeError('A failed refund cannot carry a credit note reference.')
  const event = makeEvent({ type: eventType, invoice: invoiceData, refundId: id, amountPaise: state.request.amountPaise, actorId, at, idFactory, providerRefundId: providerId, ...(creditNote ? { creditNoteReference: creditNote } : {}) })
  const appended = appendEvent(ledger, event)
  return { ...appended, status: outcome }
}

export function recordBillingRefundTaxReview({ ledger = [], invoice, refundId, disposition, creditNoteReference = null, reviewReference, reviewedBy, at = new Date(), idFactory }) {
  requireRuntime({ at, idFactory })
  const invoiceData = validateInvoice(invoice)
  const id = identifier(refundId, 'Refund ID', 128)
  const actorId = identifier(reviewedBy, 'Tax reviewer ID', 128)
  const reference = identifier(reviewReference, 'Tax review reference', 100)
  const groups = groupRefundEvents(ledger)
  const events = groups.get(id)
  if (!events) throw new Error('Refund request was not found.')
  const state = refundState(events)
  if (state.request.invoiceId !== invoiceData.invoiceId || state.request.paymentReference !== invoiceData.paymentReference) {
    throw new Error('Refund request does not belong to this invoice payment.')
  }
  if (state.status !== 'succeeded') throw new Error('Tax review is available only after a successful provider refund.')
  const allowed = invoiceData.gstPaise > 0
    ? ['credit_note_issued', 'no_adjustment_required']
    : ['not_applicable']
  if (!allowed.includes(disposition)) throw new TypeError('Tax review disposition is not valid for this invoice.')
  const creditNote = disposition === 'credit_note_issued'
    ? identifier(creditNoteReference, 'Credit note reference', 100)
    : null
  if (disposition !== 'credit_note_issued' && creditNoteReference != null) {
    throw new TypeError('A credit note reference is only valid when a credit note was issued.')
  }
  const existing = state.byType.get('refund_tax_reviewed')
  if (existing) {
    if (existing.actorId !== actorId || existing.taxDisposition !== disposition
      || existing.taxReviewReference !== reference || (existing.creditNoteReference ?? null) !== creditNote) {
      throw new Error('Refund tax review cannot be changed after it is recorded.')
    }
    return { ledger, event: existing, duplicate: true, status: state.status }
  }
  const event = makeEvent({ type: 'refund_tax_reviewed', invoice: invoiceData, refundId: id,
    amountPaise: state.request.amountPaise, actorId, at, idFactory,
    taxDisposition: disposition, taxReviewReference: reference, ...(creditNote ? { creditNoteReference: creditNote } : {}) })
  const appended = appendEvent(ledger, event)
  return { ...appended, status: state.status }
}

export function summarizeBillingRefunds({ ledger = [], invoice }) {
  const invoiceData = validateInvoice(invoice)
  const groups = groupRefundEvents(ledger)
  let requestedPaise = 0
  let pendingPaise = 0
  let refundedPaise = 0
  const refunds = []
  for (const events of groups.values()) {
    const request = events.find((event) => event.type === 'refund_requested')
    if (request.invoiceId !== invoiceData.invoiceId) continue
    if (request.paymentReference !== invoiceData.paymentReference) throw new Error('Refund ledger payment reference does not match the invoice.')
    const state = refundState(events)
    requestedPaise = addSafe(requestedPaise, request.amountPaise, 'Requested refund total')
    if (state.status === 'approved' || state.status === 'submitted') pendingPaise = addSafe(pendingPaise, request.amountPaise, 'Pending refund total')
    if (state.status === 'succeeded') refundedPaise = addSafe(refundedPaise, request.amountPaise, 'Refunded total')
    refunds.push({
      refundId: request.refundId,
      status: state.status,
      amountPaise: request.amountPaise,
      requestedAt: request.createdAt,
      approvedAt: state.byType.get('refund_approved')?.createdAt || null,
      submittedAt: state.byType.get('refund_submitted')?.createdAt || null,
      completedAt: state.byType.get('refund_succeeded')?.createdAt || state.byType.get('refund_failed')?.createdAt || null,
      providerRefundId: state.byType.get('refund_submitted')?.providerRefundId || null,
      creditNoteReference: state.byType.get('refund_tax_reviewed')?.creditNoteReference
        || state.byType.get('refund_succeeded')?.creditNoteReference || null,
      taxReviewed: Boolean(state.byType.get('refund_tax_reviewed')),
      taxDisposition: state.byType.get('refund_tax_reviewed')?.taxDisposition || null,
    })
  }
  const committedPaise = addSafe(refundedPaise, pendingPaise, 'Committed refund total')
  if (committedPaise > invoiceData.paidPaise) throw new Error('Refund ledger exceeds the paid invoice balance.')
  return {
    invoiceId: invoiceData.invoiceId,
    currency: 'INR',
    paidPaise: invoiceData.paidPaise,
    requestedPaise,
    pendingPaise,
    refundedPaise,
    refundablePaise: invoiceData.paidPaise - committedPaise,
    taxReviewRequired: invoiceData.gstPaise > 0 && refunds.some((refund) => refund.status === 'succeeded' && !refund.taxReviewed),
    refunds,
  }
}
