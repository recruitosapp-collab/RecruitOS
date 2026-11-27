const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const EVENT_SUFFIX = Object.freeze({
  refund_requested: 'requested',
  refund_approved: 'approved',
  refund_submitted: 'submitted',
  refund_succeeded: 'succeeded',
  refund_failed: 'failed',
  refund_tax_reviewed: 'tax-reviewed',
})
const EVENT_COLUMNS = [
  'id', 'tenant_id', 'invoice_id', 'payment_reference', 'refund_id', 'sequence_no',
  'event_type', 'amount_paise', 'currency', 'idempotency_key', 'actor_id',
  'reason', 'approval_reference', 'provider_refund_id', 'provider_idempotency_key',
  'tax_disposition', 'tax_review_reference', 'credit_note_reference', 'created_at',
].join(',')

function requireUuid(value, label) {
  if (typeof value !== 'string' || !UUID_RE.test(value.trim())) throw new TypeError(label + ' must be a UUID.')
  return value.trim().toLowerCase()
}

function requireText(value, label, max) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new TypeError(label + ' is invalid.')
  return value.trim()
}

function requirePaise(value, label, { allowZero = false } = {}) {
  if (!Number.isSafeInteger(value) || (allowZero ? value < 0 : value < 1)) throw new TypeError(label + ' must be a safe integer amount in paise.')
  return value
}

function unwrap(result) {
  if (!result || result.error) throw new Error('Billing refund storage operation failed.')
  return result.data
}

export function createBillingRefundRepository({ supabase, tenantId }) {
  const scopedTenantId = requireUuid(tenantId, 'Tenant ID')
  if (!supabase || typeof supabase.rpc !== 'function' || typeof supabase.from !== 'function') {
    throw new TypeError('A server-side Supabase client is required.')
  }

  async function registerInvoiceSnapshot({ invoiceId, paymentReference, currency = 'INR', paidAmountPaise, gstAmountPaise = 0, registeredBy }) {
    const normalizedInvoiceId = requireUuid(invoiceId, 'Invoice ID')
    const normalizedPaymentReference = requireText(paymentReference, 'Payment reference', 160)
    const normalizedActorId = requireUuid(registeredBy, 'Snapshot registrar ID')
    if (currency !== 'INR') throw new TypeError('Only verified INR payments are supported by the refund repository.')
    const paid = requirePaise(paidAmountPaise, 'Paid amount')
    const gst = requirePaise(gstAmountPaise, 'GST amount', { allowZero: true })
    if (gst > paid) throw new TypeError('GST amount cannot exceed the paid amount.')

    const result = await supabase.rpc('recruitos_register_billing_refund_account', {
      p_tenant_id: scopedTenantId,
      p_invoice_id: normalizedInvoiceId,
      p_payment_reference: normalizedPaymentReference,
      p_currency: 'INR',
      p_paid_amount_paise: paid,
      p_gst_amount_paise: gst,
      p_registered_by: normalizedActorId,
    })
    return unwrap(result)
  }

  async function appendEvent({ invoiceId, paymentReference, event }) {
    const normalizedInvoiceId = requireUuid(invoiceId, 'Invoice ID')
    const normalizedPaymentReference = requireText(paymentReference, 'Payment reference', 160)
    if (!event || typeof event !== 'object' || Array.isArray(event)) throw new TypeError('A refund event is required.')
    if (event.invoiceId != null && requireUuid(event.invoiceId, 'Refund event invoice ID') !== normalizedInvoiceId) throw new TypeError('Refund event invoice does not match the repository scope.')
    if (event.paymentReference != null && requireText(event.paymentReference, 'Refund event payment reference', 160) !== normalizedPaymentReference) throw new TypeError('Refund event payment does not match the repository scope.')
    if (!Object.hasOwn(EVENT_SUFFIX, event.type)) throw new TypeError('Refund event type is invalid.')

    const refundId = requireUuid(event.refundId, 'Refund ID')
    const actorId = requireUuid(event.actorId, 'Refund actor ID')
    const amountPaise = requirePaise(event.amountPaise, 'Refund amount')
    if (event.currency !== 'INR') throw new TypeError('Refund event currency must be INR.')
    const expectedKey = 'billing-refund:' + refundId + ':' + EVENT_SUFFIX[event.type]
    if (event.idempotencyKey !== expectedKey) throw new TypeError('Refund event idempotency key is invalid.')

    const result = await supabase.rpc('recruitos_apply_billing_refund_event', {
      p_tenant_id: scopedTenantId,
      p_invoice_id: normalizedInvoiceId,
      p_payment_reference: normalizedPaymentReference,
      p_refund_id: refundId,
      p_event_type: event.type,
      p_amount_paise: amountPaise,
      p_idempotency_key: expectedKey,
      p_actor_id: actorId,
      p_reason: event.reason ?? null,
      p_approval_reference: event.approvalReference ?? null,
      p_provider_refund_id: event.providerRefundId ?? null,
      p_provider_idempotency_key: event.providerIdempotencyKey ?? null,
      p_tax_disposition: event.taxDisposition ?? null,
      p_tax_review_reference: event.taxReviewReference ?? null,
      p_credit_note_reference: event.creditNoteReference ?? null,
    })
    return unwrap(result)
  }

  async function listEvents({ invoiceId, paymentReference, limit = 250 }) {
    const normalizedInvoiceId = requireUuid(invoiceId, 'Invoice ID')
    const normalizedPaymentReference = requireText(paymentReference, 'Payment reference', 160)
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000) throw new TypeError('Refund event page limit must be between 1 and 1000.')

    const result = await supabase.from('billing_refund_events')
      .select(EVENT_COLUMNS)
      .eq('tenant_id', scopedTenantId)
      .eq('invoice_id', normalizedInvoiceId)
      .eq('payment_reference', normalizedPaymentReference)
      .order('sequence_no', { ascending: true })
      .limit(limit + 1)
    const rows = unwrap(result)
    if (!Array.isArray(rows)) throw new Error('Billing refund storage returned an invalid event list.')
    for (const row of rows) {
      if (String(row.tenant_id).toLowerCase() !== scopedTenantId
        || String(row.invoice_id).toLowerCase() !== normalizedInvoiceId
        || row.payment_reference !== normalizedPaymentReference) {
        throw new Error('Billing refund storage returned a row outside the requested scope.')
      }
    }
    return { events: rows.slice(0, limit), truncated: rows.length > limit }
  }

  return Object.freeze({ registerInvoiceSnapshot, appendEvent, listEvents })
}