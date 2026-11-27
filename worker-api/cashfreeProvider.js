function validHttpsUrl(value) {
  try {
    const url = new URL(String(value || '').trim());
    return url.protocol === 'https:' && !url.username && !url.password && !url.hash;
  } catch { return false; }
}

function base64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function constantTimeEqual(left, right) {
  const a = new TextEncoder().encode(String(left || ''));
  const b = new TextEncoder().encode(String(right || ''));
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export function cashfreeSandboxReadiness(env = {}) {
  const missing = [];
  const invalid = [];
  if (String(env.CASHFREE_ENV || '').trim().toLowerCase() !== 'sandbox') invalid.push('CASHFREE_ENV');
  for (const name of ['CASHFREE_CLIENT_ID', 'CASHFREE_CLIENT_SECRET', 'CASHFREE_WEBHOOK_SECRET']) {
    if (typeof env[name] !== 'string' || !env[name].trim()) missing.push(name);
  }
  if (!validHttpsUrl(env.CASHFREE_RETURN_URL)) invalid.push('CASHFREE_RETURN_URL');
  return {
    ready: missing.length === 0 && invalid.length === 0,
    webhookReady: String(env.CASHFREE_ENV || '').trim().toLowerCase() === 'sandbox'
      && typeof env.CASHFREE_WEBHOOK_SECRET === 'string' && Boolean(env.CASHFREE_WEBHOOK_SECRET.trim()),
    mode: 'sandbox', missing, invalid,
  };
}

/** Cashfree adapter is sandbox-only. Production endpoints are intentionally not represented. */
export function createCashfreeSandboxProvider({
  env = {},
  fetchImpl = globalThis.fetch,
  cryptoImpl = globalThis.crypto,
  timeoutSignal,
} = {}) {
  const readiness = cashfreeSandboxReadiness(env);
  const clientId = String(env.CASHFREE_CLIENT_ID || '').trim();
  const clientSecret = String(env.CASHFREE_CLIENT_SECRET || '').trim();
  const webhookSecret = String(env.CASHFREE_WEBHOOK_SECRET || '').trim();
  const apiVersion = String(env.CASHFREE_API_VERSION || '2025-01-01').trim();
  const returnUrl = String(env.CASHFREE_RETURN_URL || '').trim();
  const makeTimeoutSignal = typeof timeoutSignal === 'function'
    ? timeoutSignal
    : (ms) => {
      if (typeof globalThis.AbortSignal?.timeout !== 'function') throw new Error('Cashfree timeout is unavailable.');
      return globalThis.AbortSignal.timeout(ms);
    };
  const timeoutReady = typeof timeoutSignal === 'function' || typeof globalThis.AbortSignal?.timeout === 'function';
  const webhookReady = readiness.webhookReady && webhookSecret.length <= 4096
    && !/[\r\n]/.test(webhookSecret) && Boolean(cryptoImpl?.subtle);
  const ready = readiness.ready && clientId.length <= 512 && clientSecret.length <= 4096
    && webhookReady && !/[\r\n]/.test(clientId + clientSecret)
    && /^[0-9-]{4,32}$/.test(apiVersion) && typeof fetchImpl === 'function'
    && timeoutReady;

  async function sign(timestamp, rawBody) {
    const key = await cryptoImpl.subtle.importKey(
      'raw',
      new TextEncoder().encode(webhookSecret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const signature = await cryptoImpl.subtle.sign(
      'HMAC',
      key,
      new TextEncoder().encode(String(timestamp) + rawBody),
    );
    return base64(new Uint8Array(signature));
  }

  return Object.freeze({
    provider: 'cashfree',
    mode: 'sandbox',
    ready,
    webhookReady,

    async createOrder({ orderId, amountInr, customerId, customerName, customerEmail, customerPhone, idempotencyKey }) {
      if (!ready) throw Object.assign(new Error('Cashfree sandbox is not configured.'), { code: 'CASHFREE_SANDBOX_NOT_READY' });
      const order = String(orderId || '').trim();
      const customer = String(customerId || '').trim();
      const phone = String(customerPhone || '').replace(/[^\d+]/g, '');
      const amount = typeof amountInr === 'number' ? amountInr : Number(amountInr);
      const key = String(idempotencyKey || '').trim();
      if (!/^[A-Za-z0-9_-]{3,45}$/.test(order) || !customer || customer.length > 64
        || !/^\+?[1-9]\d{7,14}$/.test(phone) || !Number.isFinite(amount) || amount <= 0
        || amount > 10_000_000 || !key || key.length > 128) {
        throw Object.assign(new Error('Cashfree sandbox order input is invalid.'), { code: 'INVALID_ORDER_INPUT' });
      }
      const url = new URL('https://sandbox.cashfree.com/pg/orders');
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-client-id': clientId,
          'x-client-secret': clientSecret,
          'x-api-version': apiVersion,
          'x-idempotency-key': key,
        },
        signal: makeTimeoutSignal(15_000),
        body: JSON.stringify({
          order_id: order,
          order_amount: Number(amount.toFixed(2)),
          order_currency: 'INR',
          customer_details: {
            customer_id: customer,
            customer_phone: phone,
            ...(customerName ? { customer_name: String(customerName).slice(0, 100) } : {}),
            ...(customerEmail ? { customer_email: String(customerEmail).slice(0, 254) } : {}),
          },
          order_meta: { return_url: returnUrl },
          order_note: 'RecruitOS subscription checkout',
        }),
      });
      if (!response?.ok) throw new Error('Cashfree sandbox order request failed (HTTP ' + (Number(response?.status) || 502) + ').');
      let payload;
      try { payload = await response.json(); } catch { throw new Error('Cashfree sandbox returned invalid JSON.'); }
      const sessionId = typeof payload?.payment_session_id === 'string' ? payload.payment_session_id.trim() : '';
      const providerOrderId = typeof payload?.order_id === 'string' ? payload.order_id.trim() : '';
      if (!sessionId || sessionId.length > 2048 || providerOrderId !== order) {
        throw new Error('Cashfree sandbox order response is incomplete.');
      }
      return { orderId: providerOrderId, paymentSessionId: sessionId };
    },

    async verifyWebhook({ signature, timestamp, rawBody }) {
      if (!webhookReady || typeof rawBody !== 'string' || rawBody.length > 65_536
        || !signature || !timestamp || String(timestamp).length > 32) return false;
      let expected;
      try { expected = await sign(timestamp, rawBody); } catch { return false; }
      return constantTimeEqual(expected, signature);
    },

    async hashWebhook(rawBody) {
      if (!webhookReady || typeof rawBody !== 'string' || rawBody.length > 65_536) throw new TypeError('Cashfree webhook body is invalid.');
      const digest = await cryptoImpl.subtle.digest('SHA-256', new TextEncoder().encode(rawBody));
      return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    },
  });
}
