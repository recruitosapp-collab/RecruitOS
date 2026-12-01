const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function projectOrigin(value) {
  let url;
  try { url = new URL(String(value || '').trim()); }
  catch { throw new Error('RecruitOS Supabase URL is invalid.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  }
  return url;
}

function actorId(value) {
  const actor = String(value || '').trim();
  if (!UUID.test(actor)) throw new TypeError('Cashfree actor ID must be a UUID.');
  return actor;
}

const REFUND_STATUSES = new Set(['SUCCESS', 'PENDING', 'PENDING_APPROVAL', 'CANCELLED', 'ONHOLD', 'REJECTED']);

function providerReference(value, pattern, maxLength, label) {
  const reference = String(value ?? '').trim();
  if (!reference || reference.length > maxLength || !pattern.test(reference) || /[\r\n\u0000-\u001f\u007f]/.test(reference)) {
    throw new TypeError(label + ' is invalid.');
  }
  return reference;
}

function normalizeSubscriptionTaxSnapshot(value) {
  const subtotalPaise = Number(value?.subtotalPaise);
  const gstAmountPaise = Number(value?.gstAmountPaise);
  const gstRateBasisPoints = Number(value?.gstRateBasisPoints);
  const amountPaise = Number(value?.amountPaise);
  if (!Number.isSafeInteger(subtotalPaise) || subtotalPaise < 1
    || !Number.isSafeInteger(gstAmountPaise) || gstAmountPaise < 0
    || gstRateBasisPoints !== 1800
    || !Number.isSafeInteger(amountPaise) || amountPaise !== subtotalPaise + gstAmountPaise
    || gstAmountPaise !== Math.floor((subtotalPaise * 18 + 5000) / 10000) * 100
    || amountPaise > 1_000_000_000) {
    throw new Error('Cashfree subscription tax snapshot is invalid.');
  }
  return { subtotalPaise, gstAmountPaise, gstRateBasisPoints, amountPaise };
}

function orderId(value) {
  const order = String(value || '').trim();
  if (!/^rco_[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(order)) {
    throw new TypeError('Cashfree order ID is invalid.');
  }
  return order;
}

export function createCashfreeBillingRepository({
  supabaseUrl,
  serviceRoleKey,
  tenantId,
  fetchImpl = globalThis.fetch,
} = {}) {
  const origin = projectOrigin(supabaseUrl);
  const secret = String(serviceRoleKey || '').trim();
  const tenant = String(tenantId || '').trim().toLowerCase();
  if (!secret || secret.length > 4096 || /[\r\n]/.test(secret)) {
    throw new Error('RecruitOS Supabase service key is invalid.');
  }
  if (!UUID.test(tenant)) throw new Error('RecruitOS tenant ID must be a valid UUID.');
  if (typeof fetchImpl !== 'function') throw new Error('Cashfree billing RPC transport is unavailable.');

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
    if (!response?.ok) {
      const error = new Error('RecruitOS billing persistence is unavailable.');
      error.status = Number(response?.status) || 502;
      error.code = 'BILLING_RPC_FAILED';
      throw error;
    }
    if (response.status === 204) return null;
    let data;
    try { data = await response.json(); }
    catch { throw new Error('RecruitOS billing RPC returned invalid JSON.'); }
    return Array.isArray(data) && data.length === 1 ? data[0] : data;
  }

  return Object.freeze({
    async assertOwner({ actorId: actor }) {
      await rpc('recruitos_assert_subscription_owner', {
        p_tenant_id: tenant,
        p_actor_id: actorId(actor),
      });
      return { allowed: true };
    },

    async createSubscriptionOrderIntent({ actorId: actor, planVersionId, billingInterval, idempotencyKey }) {
      if (!UUID.test(String(planVersionId || '')) || !['monthly', 'annual'].includes(billingInterval)
        || !/^[A-Za-z0-9._:-]{8,128}$/.test(String(idempotencyKey || ''))) {
        throw new TypeError('Subscription checkout identity is invalid.');
      }
      const data = await rpc('recruitos_cashfree_create_order_intent', {
        p_tenant_id: tenant,
        p_actor_id: actorId(actor),
        p_plan_version_id: planVersionId,
        p_billing_interval: billingInterval,
        p_idempotency_key: idempotencyKey,
      });
      if (!data || data.ok !== true || !/^rco_[0-9a-f-]{36}$/i.test(String(data.orderId || ''))
        || data.currency !== 'INR') {
        throw new Error('Cashfree subscription order intent is invalid.');
      }
      return { ...data, ...normalizeSubscriptionTaxSnapshot(data) };
    },

    async attachSubscriptionProviderOrder({ actorId: actor, orderId: order, providerOrderId }) {
      const provider = String(providerOrderId || '').trim();
      if (!provider || provider.length > 128 || /[\r\n]/.test(provider)) throw new TypeError('Cashfree provider order reference is invalid.');
      return rpc('recruitos_cashfree_attach_provider_order', {
        p_tenant_id: tenant,
        p_actor_id: actorId(actor),
        p_order_id: orderId(order),
        p_provider_order_id: provider,
      });
    },

    async createAiTopupIntent({ actorId: actor, packageVersionId, idempotencyKey }) {
      if (!UUID.test(String(packageVersionId || ''))
        || !/^[A-Za-z0-9._:-]{8,128}$/.test(String(idempotencyKey || ''))) {
        throw new TypeError('AI credit top-up identity is invalid.');
      }
      return rpc('recruitos_cashfree_create_ai_credit_topup_intent', {
        p_tenant_id: tenant,
        p_actor_id: actorId(actor),
        p_package_version_id: packageVersionId,
        p_idempotency_key: idempotencyKey,
      });
    },

    async attachAiTopupProviderOrder({ actorId: actor, orderId: order, providerOrderId }) {
      const provider = String(providerOrderId || '').trim();
      if (!provider || provider.length > 128 || /[\r\n]/.test(provider)) throw new TypeError('Cashfree provider order reference is invalid.');
      return rpc('recruitos_cashfree_attach_ai_credit_topup_provider_order', {
        p_tenant_id: tenant,
        p_actor_id: actorId(actor),
        p_order_id: orderId(order),
        p_provider_order_id: provider,
      });
    },

    async resolveWebhookOrder({ orderId: order }) {
      const data = await rpc('recruitos_cashfree_resolve_webhook_order', { p_order_id: orderId(order) });
      if (!data || data.found !== true) return { found: false };
      const orderKind = data.orderKind || 'subscription';
      if (!UUID.test(String(data.tenantId || '')) || data.orderId !== order
        || !['subscription', 'ai_credit_topup'].includes(orderKind)
        || !Number.isSafeInteger(Number(data.amountPaise)) || Number(data.amountPaise) <= 0
        || data.currency !== 'INR') {
        throw new Error('Cashfree webhook order resolution is invalid.');
      }
      const result = {
        found: true,
        tenantId: String(data.tenantId).toLowerCase(),
        orderId: data.orderId,
        orderKind,
        amountPaise: Number(data.amountPaise),
        currency: data.currency,
        providerOrderId: data.providerOrderId == null ? null : String(data.providerOrderId),
        status: String(data.status || ''),
      };
      if (orderKind === 'subscription') {
        if (!UUID.test(String(data.actorId || '')) || !UUID.test(String(data.planVersionId || ''))
          || !['monthly', 'annual'].includes(data.billingInterval)) {
          throw new Error('Cashfree subscription order context is invalid.');
        }
        Object.assign(result, {
          actorId: String(data.actorId).toLowerCase(),
          planVersionId: String(data.planVersionId).toLowerCase(),
          billingInterval: data.billingInterval,
          ...normalizeSubscriptionTaxSnapshot(data),
        });
      }
      return result;
    },

    async readOrderStatus({ actorId: actor, orderId: order } = {}) {
      const normalizedOrderId = orderId(order);
      const data = await rpc('recruitos_cashfree_read_order_status', {
        p_tenant_id: tenant,
        p_actor_id: actorId(actor),
        p_order_id: normalizedOrderId,
      });
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Cashfree order status projection is invalid.');
      if (data.found === false) return { found: false };
      const status = String(data.status || '');
      const orderKind = String(data.orderKind || '');
      const amountPaise = Number(data.amountPaise);
      const updatedAt = String(data.updatedAt || '');
      if (data.found !== true || data.orderId !== normalizedOrderId
        || !['subscription', 'ai_credit_topup'].includes(orderKind)
        || !['intent', 'provider_created', 'paid', 'failed', 'expired'].includes(status)
        || !Number.isSafeInteger(amountPaise) || amountPaise <= 0
        || data.currency !== 'INR' || !Number.isFinite(Date.parse(updatedAt))) {
        throw new Error('Cashfree order status projection is invalid.');
      }
      const result = { found: true, orderId: normalizedOrderId, orderKind, status, amountPaise, currency: 'INR', updatedAt };
      if (orderKind === 'subscription') {
        if (!UUID.test(String(data.planVersionId || '')) || !['monthly', 'annual'].includes(data.billingInterval)) {
          throw new Error('Cashfree subscription order projection is invalid.');
        }
        result.planVersionId = String(data.planVersionId).toLowerCase();
        result.billingInterval = data.billingInterval;
        Object.assign(result, normalizeSubscriptionTaxSnapshot(data));
      } else {
        const credits = Number(data.credits);
        const validityDays = Number(data.validityDays);
        if (!Number.isSafeInteger(credits) || credits < 1 || !Number.isSafeInteger(validityDays) || validityDays < 1) {
          throw new Error('Cashfree AI top-up order projection is invalid.');
        }
        result.credits = credits;
        result.validityDays = validityDays;
      }
      return result;
    },

    async applyPaymentEvent({ tenantId, orderId: order, providerEventKey, eventType, paymentId, amountPaise, currency, payloadSha256 }) {
      const resolvedTenant = String(tenantId || '').trim().toLowerCase();
      if (!UUID.test(resolvedTenant)) throw new Error('Cashfree webhook tenant binding is invalid.');
      return rpc('recruitos_cashfree_apply_payment_event', {
        p_tenant_id: resolvedTenant,
        p_order_id: orderId(order),
        p_provider_event_key: providerEventKey,
        p_event_type: eventType,
        p_payment_id: paymentId,
        p_amount_paise: amountPaise,
        p_currency: currency,
        p_payload_sha256: payloadSha256,
      });
    },

    async applyAiTopupPaymentEvent({ tenantId, orderId: order, providerEventKey, eventType, paymentId, amountPaise, currency, payloadSha256 }) {
      const resolvedTenant = String(tenantId || '').trim().toLowerCase();
      if (!UUID.test(resolvedTenant)) throw new Error('Cashfree webhook tenant binding is invalid.');
      return rpc('recruitos_cashfree_apply_ai_credit_topup_payment_event', {
        p_tenant_id: resolvedTenant,
        p_order_id: orderId(order),
        p_provider_event_key: providerEventKey,
        p_event_type: eventType,
        p_payment_id: paymentId,
        p_amount_paise: amountPaise,
        p_currency: currency,
        p_payload_sha256: payloadSha256,
      });
    },

    async reconcileCashfreeRefundWebhook({
      orderId: order,
      cfPaymentId,
      merchantRefundId,
      providerRefundId,
      amountPaise,
      currency,
      status,
      eventKind,
      eventTime,
      payloadSha256,
    } = {}) {
      const normalizedOrderId = providerReference(order, /^[A-Za-z0-9._:-]+$/, 160, 'Cashfree refund order reference');
      const normalizedPaymentId = providerReference(cfPaymentId, /^\d{1,32}$/, 32, 'Cashfree payment ID');
      const normalizedMerchantRefundId = providerReference(merchantRefundId, /^[A-Za-z0-9_-]{3,40}$/, 40, 'Cashfree merchant refund ID');
      const normalizedProviderRefundId = providerReference(providerRefundId, /^\d{1,32}$/, 32, 'Cashfree provider refund ID');
      const normalizedStatus = String(status || '').trim().toUpperCase();
      const normalizedCurrency = String(currency || '').trim().toUpperCase();
      const normalizedEventKind = String(eventKind || '').trim();
      const normalizedEventTime = String(eventTime || '').trim();
      const normalizedPayloadHash = String(payloadSha256 || '').trim().toLowerCase();
      if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0
        || !REFUND_STATUSES.has(normalizedStatus)
        || normalizedCurrency !== 'INR'
        || normalizedEventKind !== 'refund_status'
        || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(normalizedEventTime)
        || !/^[0-9a-f]{64}$/.test(normalizedPayloadHash)) {
        throw new TypeError('Cashfree refund webhook projection is invalid.');
      }
      const data = await rpc('recruitos_reconcile_cashfree_refund_webhook', {
        p_order_id: normalizedOrderId,
        p_cf_payment_id: normalizedPaymentId,
        p_merchant_refund_id: normalizedMerchantRefundId,
        p_provider_refund_id: normalizedProviderRefundId,
        p_refund_status: normalizedStatus,
        p_amount_paise: amountPaise,
        p_currency: normalizedCurrency,
        p_event_kind: normalizedEventKind,
        p_event_time: normalizedEventTime,
        p_payload_sha256: normalizedPayloadHash,
      });
      if (!data || typeof data !== 'object' || Array.isArray(data) || typeof data.found !== 'boolean') {
        throw new Error('Cashfree refund reconciliation response is invalid.');
      }
      if (data.found === false) return { found: false, ignored: true };
      if (typeof data.duplicate !== 'boolean'
        || !['pending', 'applied_success', 'applied_failure', 'duplicate', 'stale', 'conflict'].includes(data.outcome)) {
        throw new Error('Cashfree refund reconciliation response is invalid.');
      }
      return { found: true, duplicate: data.duplicate, outcome: data.outcome };
    },
  });
}
