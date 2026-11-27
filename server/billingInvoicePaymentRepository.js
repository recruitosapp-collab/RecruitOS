const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/
const INVOICE_NUMBER_RE = /^[A-Za-z0-9][A-Za-z0-9/-]{0,79}$/
const MAX_PAISE = Number.MAX_SAFE_INTEGER

function requireUuid(value, label) {
  if (typeof value !== 'string' || !UUID_RE.test(value.trim())) throw new TypeError(label + ' must be a UUID.')
  return value.trim().toLowerCase()
}
function requireText(value, label, max) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new TypeError(label + ' is invalid.')
  return value.trim()
}
function requirePaise(value, label, allowZero = false) {
  if (!Number.isSafeInteger(value) || value > MAX_PAISE || (allowZero ? value < 0 : value < 1)) {
    throw new TypeError(label + ' must be a safe integer amount in paise.')
  }
  return value
}
function requireIsoDate(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)
      || new Date(value + 'T00:00:00.000Z').toISOString().slice(0, 10) !== value) {
    throw new TypeError(label + ' must be a valid YYYY-MM-DD date.')
  }
  return value
}
function requireIsoTimestamp(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value)) throw new TypeError(label + ' must be an ISO timestamp.')
  const date = new Date(value)
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value) throw new TypeError(label + ' must be a canonical UTC ISO timestamp.')
  return value
}
function requirePlainObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) {
    throw new TypeError(label + ' must be a plain object.')
  }
  return value
}
function unwrap(result) {
  if (!result || result.error || result.data == null) throw new Error('Billing invoice/payment storage operation failed.')
  return result.data
}
function validateInvoiceSnapshot(snapshot, subtotalPaise, gstPaise, totalPaise) {
  requirePlainObject(snapshot, 'Invoice snapshot')
  requirePlainObject(snapshot.billTo, 'Invoice bill-to snapshot')
  if (!Array.isArray(snapshot.lineItems) || snapshot.lineItems.length < 1 || snapshot.lineItems.length > 100) {
    throw new TypeError('Invoice snapshot must contain between 1 and 100 line items.')
  }
  let subtotal = 0
  let gst = 0
  let total = 0
  for (const [index, item] of snapshot.lineItems.entries()) {
    requirePlainObject(item, 'Invoice line item')
    requireText(item.description, 'Invoice line description', 240)
    const lineSubtotal = requirePaise(item.subtotalPaise, 'Line subtotal', true)
    const lineGst = requirePaise(item.gstAmountPaise, 'Line GST', true)
    const lineTotal = requirePaise(item.totalPaise, 'Line total', true)
    if (lineTotal !== lineSubtotal + lineGst) throw new TypeError('Invoice line item ' + (index + 1) + ' does not reconcile.')
    subtotal += lineSubtotal
    gst += lineGst
    total += lineTotal
    if (![subtotal, gst, total].every(Number.isSafeInteger)) throw new TypeError('Invoice line totals exceed safe integer bounds.')
  }
  if (subtotal !== subtotalPaise || gst !== gstPaise || total !== totalPaise) {
    throw new TypeError('Invoice line items do not reconcile to invoice header totals.')
  }
  let serialized
  try { serialized = JSON.stringify(snapshot) } catch { throw new TypeError('Invoice snapshot is not serializable.') }
  if (new TextEncoder().encode(serialized).byteLength > 65536) throw new TypeError('Invoice snapshot exceeds the 64 KB limit.')
  return snapshot
}

export function createBillingInvoicePaymentRepository({ supabase, tenantId }) {
  const scopedTenantId = requireUuid(tenantId, 'Tenant ID')
  if (!supabase || typeof supabase.rpc !== 'function') throw new TypeError('A server-side Supabase client is required.')

  async function registerInvoiceSnapshot(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Invoice registration input is required.')
    const invoiceId = requireUuid(input.invoiceId, 'Invoice ID')
    const registeredBy = requireUuid(input.registeredBy, 'Invoice registrar ID')
    const invoiceNumber = requireText(input.invoiceNumber, 'Invoice number', 80)
    if (!INVOICE_NUMBER_RE.test(invoiceNumber)) throw new TypeError('Invoice number contains unsupported characters.')
    if (typeof input.planCode !== 'string' || !SLUG_RE.test(input.planCode)) throw new TypeError('Plan code is invalid.')
    if (!Number.isSafeInteger(input.planVersion) || input.planVersion < 1) throw new TypeError('Plan version must be a positive integer.')
    const periodStart = requireIsoDate(input.billingPeriodStart, 'Billing period start')
    const periodEnd = requireIsoDate(input.billingPeriodEnd, 'Billing period end')
    if (periodEnd < periodStart) throw new TypeError('Billing period end cannot precede its start.')
    if (input.currency !== 'INR') throw new TypeError('Only INR SaaS invoices are supported.')
    const subtotalPaise = requirePaise(input.subtotalPaise, 'Invoice subtotal', true)
    const gstAmountPaise = requirePaise(input.gstAmountPaise, 'Invoice GST', true)
    const totalAmountPaise = requirePaise(input.totalAmountPaise, 'Invoice total')
    if (totalAmountPaise !== subtotalPaise + gstAmountPaise) throw new TypeError('Invoice header arithmetic is invalid.')
    const issuedAt = requireIsoTimestamp(input.issuedAt, 'Invoice issue time')
    const dueAt = requireIsoTimestamp(input.dueAt, 'Invoice due time')
    if (Date.parse(dueAt) < Date.parse(issuedAt)) throw new TypeError('Invoice due time cannot precede issue time.')
    const invoiceSnapshot = validateInvoiceSnapshot(input.invoiceSnapshot, subtotalPaise, gstAmountPaise, totalAmountPaise)
    return unwrap(await supabase.rpc('recruitos_register_billing_invoice', {
      p_tenant_id: scopedTenantId, p_invoice_id: invoiceId, p_invoice_number: invoiceNumber,
      p_plan_code: input.planCode, p_plan_version: input.planVersion,
      p_billing_period_start: periodStart, p_billing_period_end: periodEnd,
      p_currency: 'INR', p_subtotal_paise: subtotalPaise, p_gst_amount_paise: gstAmountPaise,
      p_total_amount_paise: totalAmountPaise, p_issued_at: issuedAt, p_due_at: dueAt,
      p_invoice_snapshot: invoiceSnapshot, p_registered_by: registeredBy,
    }))
  }

  async function registerVerifiedPayment(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Verified payment input is required.')
    const invoiceId = requireUuid(input.invoiceId, 'Invoice ID')
    const verifiedBy = requireUuid(input.verifiedBy, 'Payment verifier ID')
    const paymentReference = requireText(input.paymentReference, 'Provider payment reference', 160)
    if (typeof input.providerCode !== 'string' || !SLUG_RE.test(input.providerCode) || input.providerCode.length > 40) {
      throw new TypeError('Payment provider code is invalid.')
    }
    const providerOrderReference = requireText(input.providerOrderReference, 'Provider order reference', 160)
    if (input.currency !== 'INR') throw new TypeError('Only INR verified payments are supported.')
    const paidAmountPaise = requirePaise(input.paidAmountPaise, 'Paid amount')
    const gstAmountPaise = requirePaise(input.gstAmountPaise, 'Payment GST', true)
    if (gstAmountPaise > paidAmountPaise) throw new TypeError('Payment GST cannot exceed the paid amount.')
    const paidAt = requireIsoTimestamp(input.paidAt, 'Payment time')
    const verificationReference = requireText(input.verificationReference, 'Payment verification reference', 120)
    return unwrap(await supabase.rpc('recruitos_register_billing_payment', {
      p_tenant_id: scopedTenantId, p_invoice_id: invoiceId, p_payment_reference: paymentReference,
      p_provider_code: input.providerCode, p_provider_order_reference: providerOrderReference,
      p_currency: 'INR', p_paid_amount_paise: paidAmountPaise, p_gst_amount_paise: gstAmountPaise,
      p_paid_at: paidAt, p_verified_by: verifiedBy, p_verification_reference: verificationReference,
    }))
  }

  return Object.freeze({ registerInvoiceSnapshot, registerVerifiedPayment })
}
