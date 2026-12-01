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
      error.providerStatus = response.status;
      error.code = response.status === 404 ? 'CASHFREE_RESOURCE_NOT_FOUND' : 'CASHFREE_PROVIDER_ERROR';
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

    async createRefund({
      orderId,
      paymentReference,
      amountPaise,
      refundId,
      idempotencyKey,
    } = {}) {
      if (!ready) throw Object.assign(new Error('Cashfree sandbox is not configured.'), { status: 503, code: 'CASHFREE_NOT_CONFIGURED' });
      if (!/^rco_[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(orderId || ''))
        || !/^[0-9]{1,32}$/.test(String(paymentReference || ''))
        || !Number.isSafeInteger(amountPaise) || amountPaise <= 0 || amountPaise > 100000000000
        || !/^[A-Za-z0-9_-]{3,40}$/.test(String(refundId || ''))
        || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(idempotencyKey || ''))) {
        throw Object.assign(new Error('Cashfree refund details are invalid.'), { status: 400, code: 'INVALID_CASHFREE_REFUND' });
      }

      const raw = await request('/orders/' + encodeURIComponent(orderId) + '/refunds', {
        method: 'POST',
        idempotencyKey,
        body: {
          refund_amount: Number((amountPaise / 100).toFixed(2)),
          refund_id: refundId,
          refund_note: 'RecruitOS approved refund',
          refund_speed: 'STANDARD',
        },
      });
      const payload = Array.isArray(raw) && raw.length === 1 ? raw[0] : raw;
      const providerPaymentId = String(payload?.cf_payment_id ?? '');
      const providerRefundId = String(payload?.cf_refund_id ?? '');
      const providerOrderId = String(payload?.order_id ?? '');
      const merchantRefundId = String(payload?.refund_id ?? '');
      const providerAmountPaise = Math.round(Number(payload?.refund_amount) * 100);
      const refundStatus = String(payload?.refund_status || '').toUpperCase();
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)
        || !/^[0-9]{1,32}$/.test(providerPaymentId)
        || !/^[0-9]{1,32}$/.test(providerRefundId)
        || providerOrderId !== orderId
        || merchantRefundId !== refundId
        || String(payload.entity || '').toLowerCase() !== 'refund'
        || String(payload.refund_type || '').toUpperCase() !== 'MERCHANT_INITIATED'
        || !Number.isSafeInteger(providerAmountPaise) || providerAmountPaise !== amountPaise
        || payload.refund_currency !== 'INR'
        || !['SUCCESS', 'PENDING', 'PENDING_APPROVAL', 'CANCELLED', 'ONHOLD', 'REJECTED'].includes(refundStatus)
        || providerPaymentId !== String(paymentReference)) {
        throw Object.assign(new Error('Cashfree refund response did not match the approved payment and refund.'), {
          status: 502,
          code: 'CASHFREE_REFUND_RESPONSE_MISMATCH',
        });
      }
      return { refundStatus, providerRefundId };
    },

    async getRefund({
      orderId,
      paymentReference,
      amountPaise,
      refundId,
    } = {}) {
      if (!ready) throw Object.assign(new Error('Cashfree sandbox is not configured.'), { status: 503, code: 'CASHFREE_NOT_CONFIGURED' });
      if (!/^rco_[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(orderId || ''))
        || !/^[0-9]{1,32}$/.test(String(paymentReference || ''))
        || !Number.isSafeInteger(amountPaise) || amountPaise <= 0 || amountPaise > 100000000000
        || !/^[A-Za-z0-9_-]{3,40}$/.test(String(refundId || ''))) {
        throw Object.assign(new Error('Cashfree refund lookup details are invalid.'), { status: 400, code: 'INVALID_CASHFREE_REFUND_LOOKUP' });
      }

      let raw;
      try {
        raw = await request('/orders/' + encodeURIComponent(orderId) + '/refunds/' + encodeURIComponent(refundId));
      } catch (error) {
        if (Number(error?.providerStatus) === 404) return null;
        throw error;
      }
      const payload = Array.isArray(raw) && raw.length === 1 ? raw[0] : raw;
      const providerPaymentId = String(payload?.cf_payment_id ?? '');
      const providerRefundId = String(payload?.cf_refund_id ?? '');
      const providerOrderId = String(payload?.order_id ?? '');
      const merchantRefundId = String(payload?.refund_id ?? '');
      const providerAmountPaise = Math.round(Number(payload?.refund_amount) * 100);
      const refundStatus = String(payload?.refund_status || '').toUpperCase();
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)
        || !/^[0-9]{1,32}$/.test(providerPaymentId)
        || !/^[0-9]{1,32}$/.test(providerRefundId)
        || providerOrderId !== orderId
        || merchantRefundId !== refundId
        || String(payload.entity || '').toLowerCase() !== 'refund'
        || String(payload.refund_type || '').toUpperCase() !== 'MERCHANT_INITIATED'
        || !Number.isSafeInteger(providerAmountPaise) || providerAmountPaise !== amountPaise
        || payload.refund_currency !== 'INR'
        || !['SUCCESS', 'PENDING', 'PENDING_APPROVAL', 'CANCELLED', 'ONHOLD', 'REJECTED'].includes(refundStatus)
        || providerPaymentId !== String(paymentReference)) {
        throw Object.assign(new Error('Cashfree refund lookup did not match the approved payment and refund.'), {
          status: 502,
          code: 'CASHFREE_REFUND_LOOKUP_MISMATCH',
        });
      }
      return { refundStatus, providerRefundId };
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
