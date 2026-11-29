const EVENT_TYPES = new Set(['PAYMENT_SUCCESS', 'PAYMENT_FAILED', 'PAYMENT_USER_DROPPED']);
const ORDER_ID = /^rco_[0-9a-f-]{36}$/i;

export function validateCashfreeWebhookEvent(event) {
  const hasDirectType = event !== null && typeof event === 'object'
    && Object.prototype.hasOwnProperty.call(event, 'type');
  if (hasDirectType && (typeof event.type !== 'string' || !event.type.trim())) {
    return { ok: false, error: 'Cashfree payment event is incomplete or invalid.' };
  }
  const payment = event?.data?.payment;
  const status = String(payment?.payment_status || '').trim().toUpperCase();
  const fromStatus = status === 'SUCCESS' ? 'PAYMENT_SUCCESS'
    : status === 'FAILED' ? 'PAYMENT_FAILED'
      : status === 'USER_DROPPED' ? 'PAYMENT_USER_DROPPED' : '';
  const direct = hasDirectType ? event.type.trim() : '';
  const eventType = hasDirectType ? (EVENT_TYPES.has(direct) && direct === fromStatus ? direct : '') : fromStatus;
  const orderId = String(event?.data?.order?.order_id || event?.data?.order_id || '').trim();
  const paymentId = String(payment?.cf_payment_id ?? payment?.payment_id ?? '').trim();
  const amount = Number(payment?.payment_amount);
  const amountPaise = Math.round(amount * 100);
  const currency = String(payment?.payment_currency || '').trim();
  if (!EVENT_TYPES.has(eventType) || !ORDER_ID.test(orderId) || !paymentId || paymentId.length > 128
    || !Number.isFinite(amount) || !Number.isSafeInteger(amountPaise)
    || Math.abs(amount * 100 - amountPaise) > 0.000001 || currency !== 'INR') {
    return { ok: false, error: 'Cashfree payment event is incomplete or invalid.' };
  }
  if (eventType === 'PAYMENT_SUCCESS' && status !== 'SUCCESS') {
    return { ok: false, error: 'Cashfree success event does not contain a successful payment.' };
  }
  return { ok: true, eventType, orderId, paymentId, amountPaise, currency, paymentStatus: status };
}
