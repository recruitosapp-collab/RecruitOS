const CASHFREE_SANDBOX_ORIGIN = 'https://sandbox.cashfree.com/pg';
const DEFAULT_API_VERSION = '2025-01-01';
const encoder = new TextEncoder();

function httpsUrl(value, name, requireOrderId = false) {
  const raw = typeof value === 'string' ? value.trim() : '';
  let url;
  try { url = new URL(raw); } catch { throw new TypeError(name + ' must be an HTTPS URL.'); }
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password || url.hash
    || (requireOrderId && !raw.includes('{order_id}'))) {
    throw new TypeError(name + (requireOrderId ? ' must be HTTPS and contain the {order_id} placeholder.' : ' must be an HTTPS URL.'));
  }
  // Preserve Cashfree's literal placeholder; URL#toString would percent-encode braces.
  return raw;
}

function base64(bytes) {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function constantTimeTextEqual(left, right) {
  const a = encoder.encode(String(left || ''));
  const b = encoder.encode(String(right || ''));
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

function inrPaise(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    const scaled = value * 100;
    const rounded = Math.round(scaled);
    return Number.isSafeInteger(rounded) && rounded > 0 && Math.abs(scaled - rounded) < 1e-7 ? rounded : null;
  }
  if (typeof value !== 'string') return null;
  const match = /^(0|[1-9][0-9]{0,8})(?:\.([0-9]{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const amount = Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0') || 0);
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

async function providerJson(fetchImpl, headers, path) {
  let response;
  try {
    response = await fetchImpl(new URL(CASHFREE_SANDBOX_ORIGIN + path), {
      method: 'GET', headers,
      ...(typeof AbortSignal?.timeout === 'function' ? { signal: AbortSignal.timeout(8000) } : {}),
    });
  } catch {
    throw Object.assign(new Error('Cashfree sandbox verification request failed.'), { code: 'CASHFREE_VERIFY_NETWORK_ERROR', status: 503 });
  }
  let payload = {};
  try { payload = await response.json(); } catch { /* fail closed */ }
  if (!response?.ok || !payload || typeof payload !== 'object') {
    throw Object.assign(new Error('Cashfree sandbox payment verification is unavailable.'), { code: 'CASHFREE_VERIFY_FAILED', status: 503 });
  }
  return payload;
}

/**
 * Cashfree integration deliberately supports sandbox only.
 * Production mode is rejected even when production credentials are present.
 * Webhook verification uses the Cashfree client secret as specified by the
 * provider's signed-webhook contract; the value remains a Worker secret only.
 */
export function createCashfreeSandboxProvider({ env = {}, fetchImpl = globalThis.fetch, cryptoImpl = globalThis.crypto } = {}) {
  const sandbox = env.CASHFREE_ENV === 'sandbox';
  const clientId = typeof env.CASHFREE_CLIENT_ID === 'string' ? env.CASHFREE_CLIENT_ID.trim() : '';
  const clientSecret = typeof env.CASHFREE_CLIENT_SECRET === 'string' ? env.CASHFREE_CLIENT_SECRET.trim() : '';
  const apiVersion = typeof env.CASHFREE_API_VERSION === 'string' && env.CASHFREE_API_VERSION.trim()
    ? env.CASHFREE_API_VERSION.trim() : DEFAULT_API_VERSION;
  const orderReady = Boolean(sandbox && clientId && clientSecret && typeof fetchImpl === 'function');
  const webhookReady = Boolean(sandbox && clientId && clientSecret && cryptoImpl?.subtle);

  return Object.freeze({
    orderReady,
    webhookReady,
    mode: sandbox ? 'sandbox' : 'disabled',

    async createOrder({ orderId, amountPaise, customerId, customerName, customerEmail, customerPhone, returnUrl, notifyUrl, orderPurpose = 'subscription' } = {}) {
      if (!orderReady) throw Object.assign(new Error('Cashfree sandbox is not configured.'), { code: 'CASHFREE_SANDBOX_NOT_CONFIGURED', status: 503 });
      if (typeof orderId !== 'string' || !/^rco_[0-9a-f-]{36}$/.test(orderId)
        || !Number.isSafeInteger(amountPaise) || amountPaise <= 0
        || typeof customerId !== 'string' || !customerId.trim() || customerId.length > 50
        || typeof customerPhone !== 'string' || !/^\+?[0-9]{10,15}$/.test(customerPhone)
        || (customerEmail && (typeof customerEmail !== 'string' || customerEmail.length > 254))
        || (customerName && (typeof customerName !== 'string' || customerName.length > 100))
        || !['subscription', 'ai_credit_topup'].includes(orderPurpose)) {
        throw Object.assign(new Error('Cashfree order details are invalid.'), { code: 'CASHFREE_ORDER_INPUT_INVALID', status: 400 });
      }
      const safeReturnUrl = httpsUrl(returnUrl, 'Billing return URL', true);
      const safeNotifyUrl = notifyUrl ? httpsUrl(notifyUrl, 'Cashfree webhook URL') : undefined;
      const body = {
        order_id: orderId,
        order_amount: Number((amountPaise / 100).toFixed(2)),
        order_currency: 'INR',
        customer_details: {
          customer_id: customerId.trim(),
          customer_phone: customerPhone,
          ...(customerName ? { customer_name: customerName.trim() } : {}),
          ...(customerEmail ? { customer_email: customerEmail.trim() } : {}),
        },
        order_meta: {
          return_url: safeReturnUrl,
          ...(safeNotifyUrl ? { notify_url: safeNotifyUrl } : {}),
        },
        order_note: orderPurpose === 'ai_credit_topup' ? 'RecruitOS AI credit top-up' : 'RecruitOS subscription checkout',
      };
      let response;
      try {
        response = await fetchImpl(new URL(CASHFREE_SANDBOX_ORIGIN + '/orders'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-client-id': clientId,
            'x-client-secret': clientSecret,
            'x-api-version': apiVersion,
            'x-idempotency-key': orderId,
          },
          body: JSON.stringify(body),
          ...(typeof AbortSignal?.timeout === 'function' ? { signal: AbortSignal.timeout(8000) } : {}),
        });
      } catch {
        throw Object.assign(new Error('Cashfree sandbox order request failed.'), { code: 'CASHFREE_ORDER_NETWORK_ERROR', status: 502 });
      }
      let payload = {};
      try { payload = await response.json(); } catch { /* fail closed below */ }
      if (!response?.ok || !payload || typeof payload !== 'object'
        || typeof payload.payment_session_id !== 'string' || !payload.payment_session_id.trim()
        || (payload.cf_order_id === undefined || payload.cf_order_id === null)) {
        throw Object.assign(new Error('Cashfree sandbox did not return a valid payment session.'), { code: 'CASHFREE_ORDER_RESPONSE_INVALID', status: 502 });
      }
      return {
        providerOrderId: String(payload.cf_order_id),
        paymentSessionId: payload.payment_session_id,
      };
    },

    async verifyPayment({ orderId, expectedAmountPaise, expectedProviderOrderId, expectedPaymentId, eventType } = {}) {
      if (!orderReady) throw Object.assign(new Error('Cashfree sandbox verification is not configured.'), { code: 'CASHFREE_SANDBOX_NOT_CONFIGURED', status: 503 });
      if (typeof orderId !== 'string' || !/^rco_[0-9a-f-]{36}$/.test(orderId)
        || !Number.isSafeInteger(expectedAmountPaise) || expectedAmountPaise <= 0
        || !expectedProviderOrderId || !expectedPaymentId
        || !['PAYMENT_SUCCESS','PAYMENT_FAILED','PAYMENT_USER_DROPPED'].includes(eventType)) {
        return { ok: false, code: 'CASHFREE_VERIFY_INPUT_INVALID' };
      }
      const headers = {
        'x-client-id': clientId,
        'x-client-secret': clientSecret,
        'x-api-version': apiVersion,
        Accept: 'application/json',
      };
      const encodedOrderId = encodeURIComponent(orderId);
      const [order, payments] = await Promise.all([
        providerJson(fetchImpl, headers, '/orders/' + encodedOrderId),
        providerJson(fetchImpl, headers, '/orders/' + encodedOrderId + '/payments'),
      ]);
      if (String(order.order_id || '').trim() !== orderId) return { ok: false, code: 'ORDER_ID_MISMATCH' };
      if (order.cf_order_id != null && String(order.cf_order_id) !== String(expectedProviderOrderId)) return { ok: false, code: 'PROVIDER_ORDER_ID_MISMATCH' };
      if (String(order.order_currency || '').trim().toUpperCase() !== 'INR') return { ok: false, code: 'ORDER_CURRENCY_MISMATCH' };
      if (inrPaise(order.order_amount) !== expectedAmountPaise) return { ok: false, code: 'ORDER_AMOUNT_MISMATCH' };
      if (!Array.isArray(payments)) return { ok: false, code: 'PAYMENT_LIST_INVALID' };

      const successful = payments.filter((payment) => String(payment?.payment_status || '').trim().toUpperCase() === 'SUCCESS');
      if (successful.length > 1) return { ok: false, code: 'MULTIPLE_SUCCESS_PAYMENTS' };
      const payment = payments.find((item) => String(item?.cf_payment_id ?? item?.payment_id ?? '').trim() === String(expectedPaymentId));
      if (!payment) return { ok: false, code: 'PAYMENT_REFERENCE_NOT_FOUND' };
      if (String(payment.order_id || '').trim() !== orderId) return { ok: false, code: 'PAYMENT_ORDER_ID_MISMATCH' };
      if (payment.cf_order_id != null && String(payment.cf_order_id) !== String(expectedProviderOrderId)) return { ok: false, code: 'PAYMENT_PROVIDER_ORDER_ID_MISMATCH' };
      if (String(payment.payment_currency || '').trim().toUpperCase() !== 'INR') return { ok: false, code: 'PAYMENT_CURRENCY_MISMATCH' };
      if (inrPaise(payment.payment_amount) !== expectedAmountPaise) return { ok: false, code: 'PAYMENT_AMOUNT_MISMATCH' };

      const paymentStatus = String(payment.payment_status || '').trim().toUpperCase();
      const orderStatus = String(order.order_status || '').trim().toUpperCase();
      if (successful.length === 1) {
        if (successful[0] !== payment) return { ok: false, code: 'DIFFERENT_SUCCESS_PAYMENT' };
        if (orderStatus !== 'PAID') return { ok: true, paid: false, pending: true, paymentStatus, orderStatus };
        if (eventType !== 'PAYMENT_SUCCESS') return { ok: false, code: 'PAYMENT_EVENT_STATUS_MISMATCH' };
        return { ok: true, paid: true, paymentStatus, orderStatus, paymentId: String(expectedPaymentId), paidAt: payment.payment_time || null };
      }
      if (orderStatus === 'PAID') return { ok: false, code: 'SUCCESS_PAYMENT_MISSING' };
      const expectedStatus = eventType === 'PAYMENT_FAILED' ? 'FAILED' : eventType === 'PAYMENT_USER_DROPPED' ? 'USER_DROPPED' : 'SUCCESS';
      if (paymentStatus !== expectedStatus || expectedStatus === 'SUCCESS') return { ok: false, code: 'PAYMENT_EVENT_STATUS_MISMATCH' };
      return { ok: true, paid: false, pending: false, terminalFailure: true, paymentStatus, orderStatus, paymentId: String(expectedPaymentId) };
    },

    async verifyWebhook({ signature, timestamp, rawBody } = {}) {
      const rawBytes = rawBody instanceof Uint8Array
        ? rawBody
        : typeof rawBody === 'string' ? encoder.encode(rawBody) : null;
      if (!webhookReady || typeof signature !== 'string' || !signature.trim()
        || typeof timestamp !== 'string' || !/^[0-9]{1,20}$/.test(timestamp)
        || !rawBytes || rawBytes.byteLength > 131072) return false;
      try {
        const key = await cryptoImpl.subtle.importKey(
          'raw', encoder.encode(clientSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
        );
        const timestampBytes = encoder.encode(timestamp);
        const signedBytes = new Uint8Array(timestampBytes.byteLength + rawBytes.byteLength);
        signedBytes.set(timestampBytes, 0);
        signedBytes.set(rawBytes, timestampBytes.byteLength);
        const digest = await cryptoImpl.subtle.sign('HMAC', key, signedBytes);
        return constantTimeTextEqual(signature.trim(), base64(digest));
      } catch {
        return false;
      }
    },
  });
}

export const cashfreeSandboxOrigin = CASHFREE_SANDBOX_ORIGIN;
