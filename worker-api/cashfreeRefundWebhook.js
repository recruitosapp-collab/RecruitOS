const REFUND_STATUSES = new Set([
  'SUCCESS',
  'PENDING',
  'PENDING_APPROVAL',
  'CANCELLED',
  'ONHOLD',
  'REJECTED',
]);
const AUTO_REFUND_TYPES = new Set(['PAYMENT_AUTO_REFUND', 'UNRECONCILED_AUTO_REFUND']);
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

function normalizedIdentifier(value, pattern, maxLength) {
  const text = String(value ?? '').trim();
  return text && text.length <= maxLength && pattern.test(text) && !CONTROL_CHARACTERS.test(text)
    ? text
    : '';
}

function amountToPaise(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'number' && !Number.isFinite(value)) return null;
  const raw = String(value).trim();
  const match = /^(\d{1,13})(?:\.(\d{1,2}))?$/.exec(raw);
  if (!match) return null;
  const whole = BigInt(match[1]);
  const fraction = BigInt((match[2] || '').padEnd(2, '0'));
  const paise = whole * 100n + fraction;
  return paise > 0n && paise <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(paise) : null;
}

function eventTime(value) {
  const text = String(value ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(text)) return '';
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : '';
}

function invalid(message = 'Cashfree refund webhook is incomplete or invalid.') {
  return { kind: 'invalid', message };
}

/**
 * Normalizes only Cashfree's documented refund-status webhook envelope.
 * It does not infer a tenant or mutate billing state.
 */
export function normalizeCashfreeRefundWebhook(event) {
  const type = typeof event?.type === 'string' ? event.type.trim() : '';

  if (type === 'AUTO_REFUND_STATUS_WEBHOOK') {
    const refund = event?.data?.auto_refund;
    const providerRefundId = normalizedIdentifier(refund?.cf_refund_id, /^\d{1,32}$/, 32);
    const paymentId = normalizedIdentifier(refund?.cf_payment_id, /^\d{1,32}$/, 32);
    const amountPaise = amountToPaise(refund?.refund_amount);
    const currency = String(refund?.refund_currency || '').trim().toUpperCase();
    const status = String(refund?.refund_status || '').trim().toUpperCase();
    const typeValue = String(refund?.refund_type || '').trim().toUpperCase();
    const autoEvent = String(refund?.event || '').trim().toUpperCase();
    if (!refund || typeof refund !== 'object' || Array.isArray(refund)
      || autoEvent !== 'AUTO-REFUND' || !providerRefundId || !paymentId || !amountPaise || currency !== 'INR'
      || status !== 'SUCCESS' || !AUTO_REFUND_TYPES.has(typeValue) || !eventTime(event?.event_time)) {
      return invalid();
    }
    // Cashfree documents auto-refunds separately; they may precede order creation
    // and have no merchant refund_id. They must not settle an invoice refund ledger.
    return { kind: 'ignored', reason: 'auto_refund_not_invoice_refund' };
  }

  if (type !== 'REFUND_STATUS_WEBHOOK') return { kind: 'not_refund' };

  const refund = event?.data?.refund;
  if (!refund || typeof refund !== 'object' || Array.isArray(refund)) return invalid();

  const refundType = String(refund.refund_type || '').trim().toUpperCase();
  if (refundType !== 'MERCHANT_INITIATED') {
    return { kind: 'ignored', reason: 'unsupported_refund_type' };
  }

  const entity = String(refund.entity || '').trim().toLowerCase();
  const orderId = normalizedIdentifier(refund.order_id, /^[A-Za-z0-9._:-]+$/, 160);
  const cfPaymentId = normalizedIdentifier(refund.cf_payment_id, /^\d{1,32}$/, 32);
  const merchantRefundId = normalizedIdentifier(refund.refund_id, /^[A-Za-z0-9_-]{3,40}$/, 40);
  const providerRefundId = normalizedIdentifier(refund.cf_refund_id, /^\d{1,32}$/, 32);
  const amountPaise = amountToPaise(refund.refund_amount);
  const currency = String(refund.refund_currency || '').trim().toUpperCase();
  const status = String(refund.refund_status || '').trim().toUpperCase();
  const occurredAt = eventTime(event?.event_time);

  if (entity !== 'refund' || !orderId || !cfPaymentId || !merchantRefundId
    || !providerRefundId || !amountPaise || currency !== 'INR'
    || !REFUND_STATUSES.has(status) || !occurredAt) {
    return invalid();
  }

  return {
    kind: 'refund',
    eventKind: 'refund_status',
    orderId,
    cfPaymentId,
    merchantRefundId,
    providerRefundId,
    amountPaise,
    currency,
    status,
    eventTime: occurredAt,
  };
}
