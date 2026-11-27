const SANDBOX_BASE = 'https://sandbox.cashfree.com/pg';
const ORDER_ID = /^[A-Za-z0-9_-]{3,45}$/;
const IDEMPOTENCY = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^@\\s]{1,128}@[^@\\s.]{1,128}(?:\\.[^@\\s.]{1,63})+$/;

function safeOrigin(value) {
  try {
    const url = new URL(String(value || '').trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
    return url;
  } catch { return null; }
}

function paiseAmount(value) {
  return Number.isSafeInteger(value) && value > 0 && value <= 100_000_000;
}

function base64(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function constantTimeEqual(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string' || left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return difference === 0;
}

function validApiVersion(value) {
  return typeof value === 'string' && /^20\\d{2}-\\d{2}-\\d{2}$/.test(value);
}

/** Cashfree adapter is deliberately sandbox-only; production API origin is not represented. */
export function createCashfreeSandboxProvider({
  env = {},
  fetchImpl = globalThis.fetch,
  cryptoImpl = globalThis.crypto,
  now = () => Date.now(),
} = {}) {
  const mode = String(env.CASHFREE_ENV || '').trim().toLowerCase();
  const clientId = String(env.CASHFREE_CLIENT_ID || '').trim();
  const clientSecret = String(env.CASHFREE_CLIENT_SECRET || '').trim();
  const webhookSecret = String(env.CASHFREE_WEBHOOK_SECRET || '').trim();
  const apiVersion = String(env.CASHFREE_API_VERSION || '').trim();
  const returnUrl = safeOrigin(env.CASHFREE_RETURN_URL);
  const allowedReturnOrigin = safeOrigin(env.CASHFREE_RETURN_ORIGIN);
  const ready = mode === 'sandbox'
    && Boolean(clientId && clientId.length <= 512 && !/[\\r\\n]/.test(clientId))
    && Boolean(clientSecret && clientSecret.length <= 4096 && !/[\\r\\n]/.test(clientSecret))
    && Boolean(webhookSecret && webhookSecret.length <= 4096 && !/[\\r\\n]/.test(webhookSecret))
    && validApiVersion(apiVersion)
    && Boolean(returnUrl && allowedReturnOrigin && returnUrl.origin === allowedReturnOrigin.origin)
    && typeof fetchImpl === 'function'
    && typeof cryptoImpl?.subtle?.importKey === 'function'
    && typeof cryptoImpl?.subtle?.sign === 'function';

  async function request(path, init) {
    if (!ready) throw new Error('Cashfree sandbox is not configured.');
    const response = await fetchImpl(new URL(path, SANDBOX_BASE), {
      ...init,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'x-client-id': clientId,
        'x-client-secret': clientSecret,
        'x-api-version': apiVersion,
        ...(init?.headers || {}),
      },
    });
    if (!response?.ok) throw new Error('Cashfree sandbox request failed (HTTP ' + (Number(response?.status) || 502) + ').');
    try { return await response.json(); }
    catch { throw new Error('Cashfree sandbox returned invalid JSON.'); }
  }

  return Object.freeze({
    ready,
    mode: mode === 'sandbox' ? 'sandbox' : 'disabled',

    async createOrder({ orderId, amountPaise, idempotencyKey, customerId, customerEmail, customerPhone }) {
      if (!ready) throw new Error('Cashfree sandbox is not configured.');
      const email = String(customerEmail || '').trim().toLowerCase();
      const phone = String(customerPhone || '').replace(/[^0-9]/g, '');
      const customer = String(customerId || '').trim();
      if (!ORDER_ID.test(String(orderId || '')) || !paiseAmount(amountPaise)
        || !IDEMPOTENCY.test(String(idempotencyKey || ''))
        || !customer || customer.length > 128 || !EMAIL.test(email)
        || !/^\\d{10,15}$/.test(phone)) {
        throw new TypeError('Cashfree sandbox order input is invalid.');
      }
      const data = await request('/orders', {
        method: 'POST',
        headers: { 'x-idempotency-key': idempotencyKey },
        body: JSON.stringify({
          order_id: orderId,
          order_amount: amountPaise / 100,
          order_currency: 'INR',
          customer_details: {
            customer_id: customer,
            customer_email: email,
            customer_phone: phone,
          },
          order_meta: { return_url: env.CASHFREE_RETURN_URL },
        }),
      });
      if (String(data?.order_id || '') !== orderId
        || typeof data?.payment_session_id !== 'string'
        || !data.payment_session_id.trim()
        || data.payment_session_id.length > 4096) {
        throw new Error('Cashfree sandbox order response is invalid.');
      }
      return {
        orderId,
        paymentSessionId: data.payment_session_id,
        orderStatus: String(data.order_status || 'UNKNOWN').toUpperCase(),
      };
    },

    async verifyWebhookSignature({ rawBody, timestamp, signature }) {
      if (!ready || typeof rawBody !== 'string' || rawBody.length > 65_536
        || typeof timestamp !== 'string' || !/^\\d{13}$/.test(timestamp)
        || typeof signature !== 'string' || signature.length > 256) return false;
      const timestampMs = Number(timestamp);
      if (!Number.isSafeInteger(timestampMs) || Math.abs(now() - timestampMs) > 300_000) return false;
      const key = await cryptoImpl.subtle.importKey(
        'raw',
        new TextEncoder().encode(webhookSecret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign'],
      );
      const signed = await cryptoImpl.subtle.sign('HMAC', key, new TextEncoder().encode(timestamp + rawBody));
      return constantTimeEqual(base64(new Uint8Array(signed)), signature);
    },

    async verifyOrderPayment({ orderId, expectedAmountPaise }) {
      if (!ready || !ORDER_ID.test(String(orderId || '')) || !paiseAmount(expectedAmountPaise)) {
        throw new TypeError('Cashfree payment verification input is invalid.');
      }
      const [order, payments] = await Promise.all([
        request('/orders/' + encodeURIComponent(orderId), { method: 'GET' }),
        request('/orders/' + encodeURIComponent(orderId) + '/payments', { method: 'GET' }),
      ]);
      if (String(order?.order_id || '') !== orderId || String(order?.order_currency || '').toUpperCase() !== 'INR'
        || Math.round(Number(order?.order_amount) * 100) !== expectedAmountPaise || !Array.isArray(payments)) {
        return { ok: false, code: 'CASHFREE_ORDER_MISMATCH' };
      }
      const successful = payments.filter((item) => String(item?.payment_status || '').toUpperCase() === 'SUCCESS');
      if (successful.length > 1) return { ok: false, code: 'CASHFREE_MULTIPLE_SUCCESS_PAYMENTS' };
      if (successful.length === 0) return { ok: true, paid: false, orderStatus: String(order.order_status || 'UNKNOWN').toUpperCase() };
      const payment = successful[0];
      const paymentOrder = String(payment.order_id || '');
      const paymentCurrency = String(payment.payment_currency || '').toUpperCase();
      const paymentPaise = Math.round(Number(payment.payment_amount) * 100);
      const paymentReference = String(payment.cf_payment_id || payment.payment_id || '').trim();
      if (paymentOrder !== orderId || paymentCurrency !== 'INR' || paymentPaise !== expectedAmountPaise || !paymentReference) {
        return { ok: false, code: 'CASHFREE_PAYMENT_MISMATCH' };
      }
      if (String(order.order_status || '').toUpperCase() !== 'PAID') {
        return { ok: true, paid: false, orderStatus: String(order.order_status || 'UNKNOWN').toUpperCase() };
      }
      return {
        ok: true, paid: true, orderId, paymentReference,
        amountPaise: paymentPaise, currency: 'INR',
        paidAt: payment.payment_time || null,
      };
    },
  });
}
