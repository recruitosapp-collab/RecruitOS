const SANDBOX_ORIGIN = 'https://sandbox.cashfree.com/pg';

function equalConstantTime(left, right) {
  const a = String(left || '');
  const b = String(right || '');
  let difference = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    difference |= (a.charCodeAt(index % (a.length || 1)) || 0)
      ^ (b.charCodeAt(index % (b.length || 1)) || 0);
  }
  return difference === 0;
}

function base64(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function createCashfreeSandboxProvider({
  mode,
  clientId,
  clientSecret,
  webhookSecret,
  apiVersion = '2025-01-01',
  fetchImpl = globalThis.fetch,
  cryptoImpl = globalThis.crypto,
} = {}) {
  const id = String(clientId || '').trim();
  const secret = String(clientSecret || '').trim();
  // Cashfree's PG webhook verifier uses the App Secret Key. Allow a separately
  // configured webhook override, but fall back to the required sandbox API secret.
  const hookSecret = String(webhookSecret || clientSecret || '').trim();
  const version = String(apiVersion || '').trim();
  const ready = mode === 'sandbox'
    && Boolean(id && secret && hookSecret)
    && id.length <= 512 && secret.length <= 4096 && hookSecret.length <= 4096
    && !/[\r\n]/.test(id + secret + hookSecret)
    && /^\d{4}-\d{2}-\d{2}$/.test(version)
    && typeof fetchImpl === 'function'
    && Boolean(cryptoImpl?.subtle?.importKey && cryptoImpl?.subtle?.sign && cryptoImpl?.subtle?.digest);

  async function request(path, { method = 'GET', body, idempotencyKey } = {}) {
    if (!ready) {
      throw Object.assign(new Error('Cashfree sandbox is not explicitly configured.'), {
        status: 503,
        code: 'CASHFREE_NOT_CONFIGURED',
      });
    }
    const response = await fetchImpl(SANDBOX_ORIGIN + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': id,
        'x-client-secret': secret,
        'x-api-version': version,
        ...(idempotencyKey ? { 'x-idempotency-key': idempotencyKey } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error('Cashfree sandbox order request failed.');
      error.status = 502;
      error.code = 'CASHFREE_PROVIDER_ERROR';
      throw error;
    }
    return payload;
  }

  return Object.freeze({
    ready,
    mode: ready ? 'sandbox' : 'disabled',
    async createOrder({
      orderId,
      amountPaise,
      customerId,
      customerName,
      customerEmail,
      customerPhone,
      returnUrl,
      notifyUrl,
    } = {}) {
      if (!ready) throw Object.assign(new Error('Cashfree sandbox is not configured.'), { status: 503, code: 'CASHFREE_NOT_CONFIGURED' });
      if (!/^rco_[0-9a-f-]{36}$/i.test(String(orderId || ''))
        || !Number.isSafeInteger(amountPaise) || amountPaise <= 0 || amountPaise > 100000000000
        || !customerId || !/^\d{8,15}$/.test(String(customerPhone || ''))
        || !/^https:\/\//.test(String(returnUrl || ''))
        || !/^https:\/\//.test(String(notifyUrl || ''))) {
        throw Object.assign(new Error('Cashfree checkout details are invalid.'), { status: 400, code: 'INVALID_CASHFREE_ORDER' });
      }
      const payload = await request('/orders', {
        method: 'POST',
        idempotencyKey: orderId,
        body: {
          order_id: orderId,
          order_amount: Number((amountPaise / 100).toFixed(2)),
          order_currency: 'INR',
          customer_details: {
            customer_id: String(customerId),
            customer_phone: String(customerPhone),
            ...(customerName ? { customer_name: String(customerName).slice(0, 100) } : {}),
            ...(customerEmail ? { customer_email: String(customerEmail).slice(0, 254) } : {}),
          },
          order_meta: { return_url: returnUrl, notify_url: notifyUrl },
          order_note: 'RecruitOS sandbox checkout',
        },
      });
      const paymentSessionId = typeof payload.payment_session_id === 'string' ? payload.payment_session_id.trim() : '';
      const providerOrderId = payload.cf_order_id == null ? '' : String(payload.cf_order_id).trim();
      if (!paymentSessionId || !providerOrderId || providerOrderId.length > 128) {
        throw Object.assign(new Error('Cashfree did not return a complete sandbox order.'), {
          status: 502,
          code: 'CASHFREE_ORDER_RESPONSE_INVALID',
        });
      }
      return { paymentSessionId, providerOrderId };
    },

    async getPaymentsForOrder({ orderId } = {}) {
      if (!ready) {
        throw Object.assign(new Error('Cashfree sandbox is not configured.'), {
          status: 503,
          code: 'CASHFREE_NOT_CONFIGURED',
        });
      }
      const safeOrderId = String(orderId || '').trim();
      if (!/^rco_[0-9a-f-]{36}$/i.test(safeOrderId)) {
        throw Object.assign(new Error('Cashfree order ID is invalid.'), {
          status: 400,
          code: 'INVALID_CASHFREE_ORDER_ID',
        });
      }
      const payments = await request('/orders/' + encodeURIComponent(safeOrderId) + '/payments');
      if (!Array.isArray(payments) || payments.length > 100) {
        throw Object.assign(new Error('Cashfree returned an invalid payments list.'), {
          status: 502,
          code: 'CASHFREE_PAYMENTS_RESPONSE_INVALID',
        });
      }
      return payments;
    },

    async verifyWebhook(headers, rawBody) {
      if (!ready || typeof rawBody !== 'string') return false;
      const signature = String(headers?.get?.('x-webhook-signature') || '').trim();
      const timestamp = String(headers?.get?.('x-webhook-timestamp') || '').trim();
      if (!signature || !timestamp || signature.length > 512 || timestamp.length > 64 || /[\r\n]/.test(timestamp)) return false;
      try {
        const key = await cryptoImpl.subtle.importKey(
          'raw',
          new TextEncoder().encode(hookSecret),
          { name: 'HMAC', hash: 'SHA-256' },
          false,
          ['sign'],
        );
        const signed = await cryptoImpl.subtle.sign(
          'HMAC',
          key,
          new TextEncoder().encode(timestamp + rawBody),
        );
        return equalConstantTime(signature, base64(new Uint8Array(signed)));
      } catch {
        return false;
      }
    },

    async sha256Hex(value) {
      if (!cryptoImpl?.subtle?.digest) throw new Error('Cashfree webhook hashing is unavailable.');
      const digest = new Uint8Array(await cryptoImpl.subtle.digest('SHA-256', new TextEncoder().encode(value)));
      return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    },
  });
}
