const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLAN_CODE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const INVOICE_NUMBER = /^[A-Za-z0-9][A-Za-z0-9/-]{0,79}$/;
const MAX_PAISE = Number.MAX_SAFE_INTEGER;
const EVENT_SUFFIX = Object.freeze({
  refund_requested: 'requested',
  refund_approved: 'approved',
  refund_submitted: 'submitted',
  refund_succeeded: 'succeeded',
  refund_failed: 'failed',
  refund_tax_reviewed: 'tax-reviewed',
});
const INVOICE_COLUMNS = [
  'tenant_id', 'id', 'invoice_number', 'plan_code', 'plan_version',
  'billing_period_start', 'billing_period_end', 'currency',
  'subtotal_paise', 'gst_amount_paise', 'total_amount_paise',
  'issued_at', 'due_at', 'invoice_snapshot', 'registered_by', 'registered_at',
].join(',');
const PAYMENT_COLUMNS = [
  'tenant_id', 'invoice_id', 'payment_reference', 'provider_code',
  'provider_order_reference', 'currency', 'paid_amount_paise',
  'gst_amount_paise', 'paid_at', 'verified_by', 'verification_reference', 'registered_at',
].join(',');
const REFUND_EVENT_COLUMNS = [
  'id', 'tenant_id', 'invoice_id', 'payment_reference', 'refund_id', 'sequence_no',
  'event_type', 'amount_paise', 'currency', 'idempotency_key', 'actor_id', 'event_source',
  'reason', 'approval_reference', 'provider_refund_id', 'provider_idempotency_key',
  'tax_disposition', 'tax_review_reference', 'credit_note_reference', 'created_at',
].join(',');

function projectOrigin(value) {
  let url;
  try { url = new URL(String(value || '').trim()); }
  catch { throw new Error('RecruitOS Supabase URL is invalid.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  }
  return url;
}

function requireUuid(value, label) {
  const normalized = String(value || '').trim();
  if (!UUID.test(normalized)) throw new TypeError(label + ' must be a UUID.');
  return normalized.toLowerCase();
}

function requireText(value, label, max) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max
    || /[\u0000-\u001f\u007f]/.test(value)) throw new TypeError(label + ' is invalid.');
  return value.trim();
}

function optionalText(value, label, max) {
  if (value === null || value === undefined || value === '') return null;
  return requireText(value, label, max);
}

function requirePaise(value, label, allowZero = false) {
  if (!Number.isSafeInteger(value) || value > MAX_PAISE || (allowZero ? value < 0 : value < 1)) {
    throw new TypeError(label + ' must be a safe integer amount in paise.');
  }
  return value;
}

function requireDate(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new TypeError(label + ' must be a valid YYYY-MM-DD date.');
  }
  let normalized;
  try { normalized = new Date(value + 'T00:00:00.000Z').toISOString().slice(0, 10); }
  catch { throw new TypeError(label + ' must be a valid YYYY-MM-DD date.'); }
  if (normalized !== value) throw new TypeError(label + ' must be a valid YYYY-MM-DD date.');
  return value;
}

function requireTimestamp(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value)) {
    throw new TypeError(label + ' must be a canonical UTC ISO timestamp.');
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value) {
    throw new TypeError(label + ' must be a canonical UTC ISO timestamp.');
  }
  return value;
}

function requirePlainObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) {
    throw new TypeError(label + ' must be a plain object.');
  }
  return value;
}

function validateInvoiceSnapshot(snapshot, subtotalPaise, gstPaise, totalPaise) {
  requirePlainObject(snapshot, 'Invoice snapshot');
  requirePlainObject(snapshot.billTo, 'Invoice bill-to snapshot');
  if (!Array.isArray(snapshot.lineItems) || snapshot.lineItems.length < 1 || snapshot.lineItems.length > 100) {
    throw new TypeError('Invoice snapshot must contain between 1 and 100 line items.');
  }
  let subtotal = 0;
  let gst = 0;
  let total = 0;
  for (const [index, item] of snapshot.lineItems.entries()) {
    requirePlainObject(item, 'Invoice line item');
    requireText(item.description, 'Invoice line description', 240);
    const lineSubtotal = requirePaise(item.subtotalPaise, 'Line subtotal', true);
    const lineGst = requirePaise(item.gstAmountPaise, 'Line GST', true);
    const lineTotal = requirePaise(item.totalPaise, 'Line total', true);
    if (lineTotal !== lineSubtotal + lineGst) {
      throw new TypeError('Invoice line item ' + (index + 1) + ' does not reconcile.');
    }
    subtotal += lineSubtotal;
    gst += lineGst;
    total += lineTotal;
    if (![subtotal, gst, total].every(Number.isSafeInteger)) {
      throw new TypeError('Invoice line totals exceed safe integer bounds.');
    }
  }
  if (subtotal !== subtotalPaise || gst !== gstPaise || total !== totalPaise) {
    throw new TypeError('Invoice line items do not reconcile to invoice header totals.');
  }
  let serialized;
  try { serialized = JSON.stringify(snapshot); }
  catch { throw new TypeError('Invoice snapshot is not serializable.'); }
  if (new TextEncoder().encode(serialized).byteLength > 65536) {
    throw new TypeError('Invoice snapshot exceeds the 64 KB limit.');
  }
  return snapshot;
}

function validateRefundEvent(event, invoiceId, paymentReference) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) throw new TypeError('A refund event is required.');
  if (!Object.hasOwn(EVENT_SUFFIX, event.type)) throw new TypeError('Refund event type is invalid.');
  if (event.invoiceId != null && requireUuid(event.invoiceId, 'Refund event invoice ID') !== invoiceId) {
    throw new TypeError('Refund event invoice does not match the repository scope.');
  }
  if (event.paymentReference != null && requireText(event.paymentReference, 'Refund event payment reference', 160) !== paymentReference) {
    throw new TypeError('Refund event payment does not match the repository scope.');
  }
  const refundId = requireUuid(event.refundId, 'Refund ID');
  const actorId = requireUuid(event.actorId, 'Refund actor ID');
  const amountPaise = requirePaise(event.amountPaise, 'Refund amount');
  if (event.currency !== 'INR') throw new TypeError('Refund event currency must be INR.');
  const idempotencyKey = 'billing-refund:' + refundId + ':' + EVENT_SUFFIX[event.type];
  if (event.idempotencyKey !== idempotencyKey) throw new TypeError('Refund event idempotency key is invalid.');

  const reason = optionalText(event.reason, 'Refund reason', 300);
  const approvalReference = optionalText(event.approvalReference, 'Refund approval reference', 80);
  const providerRefundId = optionalText(event.providerRefundId, 'Provider refund ID', 160);
  const providerIdempotencyKey = optionalText(event.providerIdempotencyKey, 'Provider idempotency key', 128);
  const taxDisposition = optionalText(event.taxDisposition, 'Tax disposition', 40);
  const taxReviewReference = optionalText(event.taxReviewReference, 'Tax review reference', 100);
  const creditNoteReference = optionalText(event.creditNoteReference, 'Credit note reference', 100);

  const requested = event.type === 'refund_requested';
  const approved = event.type === 'refund_approved';
  const submitted = event.type === 'refund_submitted';
  const providerOutcome = event.type === 'refund_succeeded' || event.type === 'refund_failed';
  const taxReviewed = event.type === 'refund_tax_reviewed';
  if ((reason !== null) !== requested
    || (approvalReference !== null) !== approved
    || (providerRefundId !== null) !== (submitted || providerOutcome)
    || (providerIdempotencyKey !== null) !== submitted
    || (taxDisposition !== null) !== taxReviewed
    || (taxReviewReference !== null) !== taxReviewed) {
    throw new TypeError('Refund event contains fields for another transition.');
  }
  if (creditNoteReference !== null && !(event.type === 'refund_succeeded' || taxReviewed)) {
    throw new TypeError('Credit note reference is not valid for this refund transition.');
  }
  if (event.type === 'refund_failed' && creditNoteReference !== null) {
    throw new TypeError('Failed refunds cannot carry a credit note reference.');
  }
  if (taxReviewed) {
    if (!['credit_note_issued', 'no_adjustment_required', 'not_applicable'].includes(taxDisposition)) {
      throw new TypeError('Refund tax disposition is invalid.');
    }
    if ((taxDisposition === 'credit_note_issued') !== (creditNoteReference !== null)) {
      throw new TypeError('Credit note reference must match the tax disposition.');
    }
  }
  return {
    refundId, actorId, amountPaise, idempotencyKey, reason, approvalReference,
    providerRefundId, providerIdempotencyKey, taxDisposition, taxReviewReference, creditNoteReference,
  };
}

export function createBillingRegistryRepository({
  supabaseUrl,
  serviceRoleKey,
  tenantId,
  fetchImpl = globalThis.fetch,
} = {}) {
  const origin = projectOrigin(supabaseUrl);
  const secret = String(serviceRoleKey || '').trim();
  const tenant = requireUuid(tenantId, 'Tenant ID');
  if (!secret || secret.length > 4096 || /[\r\n]/.test(secret)) {
    throw new Error('RecruitOS Supabase service key is invalid.');
  }
  if (typeof fetchImpl !== 'function') throw new Error('Billing registry transport is unavailable.');

  async function rpc(name, payload) {
    const response = await fetchImpl(new URL('/rest/v1/rpc/' + name, origin), {
      method: 'POST',
      headers: {
        apikey: secret,
        Authorization: 'Bearer ' + secret,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    let data = null;
    try { data = await response.json(); } catch {}
    if (!response?.ok) {
      const code = String(data?.code || '');
      const error = new Error('RecruitOS billing registry persistence is unavailable.');
      error.status = code === '42501' ? 403
        : code === 'P0002' ? 404
          : code === '22023' ? 400
            : ['23505', '23514', '23503', '40001', 'P0001', '0A000'].includes(code) ? 409
              : Number(response?.status) === 401 ? 401
                : Number(response?.status) === 403 ? 403
                  : Number(response?.status) === 404 ? 404
                    : Number(response?.status) === 409 ? 409
                      : Number(response?.status) >= 500 ? 503 : 503;
      error.code = code || 'BILLING_REGISTRY_RPC_FAILED';
      throw error;
    }
    if (response.status === 204) return null;
    if (Array.isArray(data) && data.length === 1) data = data[0];
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('RecruitOS billing registry RPC returned an invalid response.');
    }
    return data;
  }

  async function readRows(table, columns, filters, limit) {
    const url = new URL('/rest/v1/' + table, origin);
    url.searchParams.set('select', columns);
    url.searchParams.set('tenant_id', 'eq.' + tenant);
    for (const [key, value] of Object.entries(filters || {})) {
      if (value === null || value === undefined) continue;
      if (key === 'order') url.searchParams.set('order', value);
      else url.searchParams.set(key, 'eq.' + value);
    }
    url.searchParams.set('limit', String(limit + 1));
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: {
        apikey: secret,
        Authorization: 'Bearer ' + secret,
        Accept: 'application/json',
      },
    });
    if (!response?.ok) throw new Error('RecruitOS billing registry read is unavailable.');
    let rows;
    try { rows = await response.json(); }
    catch { throw new Error('RecruitOS billing registry read returned invalid JSON.'); }
    if (!Array.isArray(rows)) throw new Error('RecruitOS billing registry read returned an invalid row list.');
    for (const row of rows) {
      if (String(row.tenant_id || '').toLowerCase() !== tenant
        || (filters?.id && String(row.id || '').toLowerCase() !== String(filters.id).toLowerCase())
        || (filters?.invoice_id && String(row.invoice_id || '').toLowerCase() !== String(filters.invoice_id).toLowerCase())
        || (filters?.payment_reference && row.payment_reference !== filters.payment_reference)) {
        throw new Error('Billing registry returned a row outside the requested tenant or invoice/payment scope.');
      }
    }
    return { rows: rows.slice(0, limit), truncated: rows.length > limit };
  }

  return Object.freeze({
    async registerInvoiceSnapshot(input) {
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Invoice registration input is required.');
      const invoiceId = requireUuid(input.invoiceId, 'Invoice ID');
      const registeredBy = requireUuid(input.registeredBy, 'Invoice registrar ID');
      const invoiceNumber = requireText(input.invoiceNumber, 'Invoice number', 80);
      if (!INVOICE_NUMBER.test(invoiceNumber)) throw new TypeError('Invoice number contains unsupported characters.');
      if (typeof input.planCode !== 'string' || !PLAN_CODE.test(input.planCode)) throw new TypeError('Plan code is invalid.');
      if (!Number.isSafeInteger(input.planVersion) || input.planVersion < 1) throw new TypeError('Plan version must be a positive integer.');
      const periodStart = requireDate(input.billingPeriodStart, 'Billing period start');
      const periodEnd = requireDate(input.billingPeriodEnd, 'Billing period end');
      if (periodEnd < periodStart) throw new TypeError('Billing period end cannot precede its start.');
      if (input.currency !== 'INR') throw new TypeError('Only INR SaaS invoices are supported.');
      const subtotalPaise = requirePaise(input.subtotalPaise, 'Invoice subtotal', true);
      const gstAmountPaise = requirePaise(input.gstAmountPaise, 'Invoice GST', true);
      const totalAmountPaise = requirePaise(input.totalAmountPaise, 'Invoice total');
      if (totalAmountPaise !== subtotalPaise + gstAmountPaise) throw new TypeError('Invoice header arithmetic is invalid.');
      const issuedAt = requireTimestamp(input.issuedAt, 'Invoice issue time');
      const dueAt = requireTimestamp(input.dueAt, 'Invoice due time');
      if (Date.parse(dueAt) < Date.parse(issuedAt)) throw new TypeError('Invoice due time cannot precede issue time.');
      const invoiceSnapshot = validateInvoiceSnapshot(input.invoiceSnapshot, subtotalPaise, gstAmountPaise, totalAmountPaise);
      return rpc('recruitos_register_billing_invoice', {
        p_tenant_id: tenant,
        p_invoice_id: invoiceId,
        p_invoice_number: invoiceNumber,
        p_plan_code: input.planCode,
        p_plan_version: input.planVersion,
        p_billing_period_start: periodStart,
        p_billing_period_end: periodEnd,
        p_currency: 'INR',
        p_subtotal_paise: subtotalPaise,
        p_gst_amount_paise: gstAmountPaise,
        p_total_amount_paise: totalAmountPaise,
        p_issued_at: issuedAt,
        p_due_at: dueAt,
        p_invoice_snapshot: invoiceSnapshot,
        p_registered_by: registeredBy,
      });
    },

    async registerVerifiedPayment(input) {
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Verified payment input is required.');
      const invoiceId = requireUuid(input.invoiceId, 'Invoice ID');
      const verifiedBy = requireUuid(input.verifiedBy, 'Payment verifier ID');
      const paymentReference = requireText(input.paymentReference, 'Provider payment reference', 160);
      if (typeof input.providerCode !== 'string' || !PLAN_CODE.test(input.providerCode) || input.providerCode.length > 40) {
        throw new TypeError('Payment provider code is invalid.');
      }
      const providerOrderReference = requireText(input.providerOrderReference, 'Provider order reference', 160);
      if (input.currency !== 'INR') throw new TypeError('Only INR verified payments are supported.');
      const paidAmountPaise = requirePaise(input.paidAmountPaise, 'Paid amount');
      const gstAmountPaise = requirePaise(input.gstAmountPaise, 'Payment GST', true);
      if (gstAmountPaise > paidAmountPaise) throw new TypeError('Payment GST cannot exceed the paid amount.');
      const paidAt = requireTimestamp(input.paidAt, 'Payment time');
      const verificationReference = requireText(input.verificationReference, 'Payment verification reference', 120);
      return rpc('recruitos_register_billing_payment', {
        p_tenant_id: tenant,
        p_invoice_id: invoiceId,
        p_payment_reference: paymentReference,
        p_provider_code: input.providerCode,
        p_provider_order_reference: providerOrderReference,
        p_currency: 'INR',
        p_paid_amount_paise: paidAmountPaise,
        p_gst_amount_paise: gstAmountPaise,
        p_paid_at: paidAt,
        p_verified_by: verifiedBy,
        p_verification_reference: verificationReference,
      });
    },

    async registerRefundAccount(input) {
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Refund account input is required.');
      const invoiceId = requireUuid(input.invoiceId, 'Invoice ID');
      const paymentReference = requireText(input.paymentReference, 'Payment reference', 160);
      const registeredBy = requireUuid(input.registeredBy, 'Refund account registrar ID');
      if (input.currency !== 'INR') throw new TypeError('Only verified INR refund accounts are supported.');
      const paidAmountPaise = requirePaise(input.paidAmountPaise, 'Verified paid amount');
      const gstAmountPaise = requirePaise(input.gstAmountPaise, 'Verified GST amount', true);
      if (gstAmountPaise > paidAmountPaise) throw new TypeError('Verified GST amount cannot exceed paid amount.');
      return rpc('recruitos_register_billing_refund_account', {
        p_tenant_id: tenant,
        p_invoice_id: invoiceId,
        p_payment_reference: paymentReference,
        p_currency: 'INR',
        p_paid_amount_paise: paidAmountPaise,
        p_gst_amount_paise: gstAmountPaise,
        p_registered_by: registeredBy,
      });
    },

    async prepareCashfreeRefundContext({ actorId: rawActorId, invoiceId: rawInvoiceId, requestedAmountPaise: rawRequestedAmountPaise = null } = {}) {
      const actor = requireUuid(rawActorId, 'Cashfree refund actor ID');
      const invoiceId = requireUuid(rawInvoiceId, 'Cashfree refund invoice ID');
      const requestedAmountPaise = rawRequestedAmountPaise == null
        ? null
        : requirePaise(rawRequestedAmountPaise, 'Requested Cashfree refund amount');
      const result = await rpc('recruitos_prepare_cashfree_refund', {
        p_tenant_id: tenant,
        p_actor_id: actor,
        p_invoice_id: invoiceId,
        p_requested_amount_paise: requestedAmountPaise,
      });
      if (!result || typeof result !== 'object' || Array.isArray(result) || typeof result.found !== 'boolean') {
        throw new Error('Cashfree refund payment context is invalid.');
      }
      if (result.found !== true) return { found: false, reason: String(result.reason || 'payment_not_exactly_reconciled') };
      if (result.eligible !== true) {
        return {
          found: true,
          eligible: false,
          reason: String(result.reason || 'refund_not_eligible'),
          invoiceId,
          invoiceNumber: String(result.invoiceNumber || ''),
          paidAt: result.paidAt == null ? null : String(result.paidAt),
        };
      }
      const providerOrderReference = String(result.providerOrderReference || '');
      const paymentReference = String(result.paymentReference || '');
      const invoiceNumber = String(result.invoiceNumber || '');
      const paidAmountPaise = Number(result.paidAmountPaise);
      const gstAmountPaise = Number(result.gstAmountPaise);
      const paidAt = Date.parse(String(result.paidAt || ''));
      if (String(result.invoiceId || '').toLowerCase() !== invoiceId
        || !/^rco_[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(providerOrderReference)
        || !/^[0-9]{1,32}$/.test(paymentReference)
        || !/^[A-Za-z0-9][A-Za-z0-9/-]{0,79}$/.test(invoiceNumber)
        || !Number.isSafeInteger(paidAmountPaise) || paidAmountPaise < 1
        || !Number.isSafeInteger(gstAmountPaise) || gstAmountPaise < 0 || gstAmountPaise > paidAmountPaise
        || !Number.isFinite(paidAt)) {
        throw new Error('Cashfree refund payment context failed validation.');
      }
      return {
        found: true,
        eligible: true,
        invoiceId,
        invoiceNumber,
        paymentReference,
        providerOrderReference,
        paidAmountPaise,
        gstAmountPaise,
        paidAt: new Date(paidAt).toISOString(),
        refundAccountDuplicate: result.refundAccountDuplicate === true,
      };
    },

    async appendRefundEvent({ invoiceId: rawInvoiceId, paymentReference: rawPaymentReference, event } = {}) {
      const invoiceId = requireUuid(rawInvoiceId, 'Invoice ID');
      const paymentReference = requireText(rawPaymentReference, 'Payment reference', 160);
      const normalized = validateRefundEvent(event, invoiceId, paymentReference);
      return rpc('recruitos_apply_billing_refund_event', {
        p_tenant_id: tenant,
        p_invoice_id: invoiceId,
        p_payment_reference: paymentReference,
        p_refund_id: normalized.refundId,
        p_event_type: event.type,
        p_amount_paise: normalized.amountPaise,
        p_idempotency_key: normalized.idempotencyKey,
        p_actor_id: normalized.actorId,
        p_reason: normalized.reason,
        p_approval_reference: normalized.approvalReference,
        p_provider_refund_id: normalized.providerRefundId,
        p_provider_idempotency_key: normalized.providerIdempotencyKey,
        p_tax_disposition: normalized.taxDisposition,
        p_tax_review_reference: normalized.taxReviewReference,
        p_credit_note_reference: normalized.creditNoteReference,
      });
    },

    async listInvoices({ limit = 100 } = {}) {
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 200) {
        throw new TypeError('Invoice page limit must be between 1 and 200.');
      }
      const result = await readRows('billing_invoices', INVOICE_COLUMNS, { order: 'issued_at.desc' }, limit);
      return { invoices: result.rows, truncated: result.truncated };
    },

    async getInvoice({ invoiceId: rawInvoiceId } = {}) {
      const invoiceId = requireUuid(rawInvoiceId, 'Invoice ID');
      const result = await readRows('billing_invoices', INVOICE_COLUMNS, { id: invoiceId }, 1);
      if (result.rows.length > 1) throw new Error('Billing registry returned duplicate invoice identities.');
      return result.rows[0] || null;
    },

    async listInvoicePayments({ invoiceId: rawInvoiceId, limit = 250 } = {}) {
      const invoiceId = requireUuid(rawInvoiceId, 'Invoice ID');
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 999) throw new TypeError('Payment page limit must be between 1 and 999.');
      const result = await readRows('billing_payments', PAYMENT_COLUMNS, { invoice_id: invoiceId, order: 'paid_at.asc' }, limit);
      return { payments: result.rows, truncated: result.truncated };
    },

    async listInvoiceRefundEvents({ invoiceId: rawInvoiceId, limit = 100 } = {}) {
      const invoiceId = requireUuid(rawInvoiceId, 'Invoice ID');
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 500) {
        throw new TypeError('Invoice refund event page limit must be between 1 and 500.');
      }
      const result = await readRows('billing_refund_events', REFUND_EVENT_COLUMNS, {
        invoice_id: invoiceId,
        order: 'sequence_no.asc',
      }, limit);
      return { events: result.rows, truncated: result.truncated };
    },

    async listCashfreeRefundProviderEvidence({ actorId: rawActorId, limit = 50 } = {}) {
      const actor = requireUuid(rawActorId, 'Billing evidence actor ID');
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
        throw new TypeError('Refund evidence page limit must be between 1 and 100.');
      }
      const result = await rpc('recruitos_billing_refund_provider_evidence_read', {
        p_tenant_id: tenant,
        p_actor_id: actor,
        p_limit: limit,
      });
      if (!result || !Array.isArray(result.events) || typeof result.truncated !== 'boolean') {
        throw new Error('Billing refund evidence projection is invalid.');
      }
      return { events: result.events, truncated: result.truncated };
    },

    async listCashfreePaymentEvidence({ actorId: rawActorId, limit = 50 } = {}) {
      const actor = requireUuid(rawActorId, 'Billing payment evidence actor ID');
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
        throw new TypeError('Cashfree payment evidence page limit must be between 1 and 100.');
      }
      const result = await rpc('recruitos_billing_cashfree_payment_evidence_read', {
        p_tenant_id: tenant,
        p_actor_id: actor,
        p_limit: limit,
      });
      if (!result || !Array.isArray(result.events) || typeof result.truncated !== 'boolean') {
        throw new Error('Cashfree payment evidence projection is invalid.');
      }
      return { events: result.events, truncated: result.truncated };
    },

    async listRefundEvents({ invoiceId: rawInvoiceId, paymentReference: rawPaymentReference, limit = 250 } = {}) {
      const invoiceId = requireUuid(rawInvoiceId, 'Invoice ID');
      const paymentReference = requireText(rawPaymentReference, 'Payment reference', 160);
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 999) throw new TypeError('Refund event page limit must be between 1 and 999.');
      const result = await readRows('billing_refund_events', REFUND_EVENT_COLUMNS, {
        invoice_id: invoiceId,
        payment_reference: paymentReference,
        order: 'sequence_no.asc',
      }, limit);
      return { events: result.rows, truncated: result.truncated };
    },
  });
}
