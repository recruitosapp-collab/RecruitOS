const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY = /^[A-Za-z0-9._:-]{8,128}$/;

function originOf(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch { throw new Error('RecruitOS Supabase URL is invalid.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  }
  return url;
}
function requiredText(value, label, max = 128) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\r\n]/.test(value)) {
    throw new TypeError(label + ' is invalid.');
  }
  return value.trim();
}
function requireUuid(value, label) {
  const text = requiredText(value, label, 64).toLowerCase();
  if (!UUID.test(text)) throw new TypeError(label + ' must be a UUID.');
  return text;
}
function requireIdempotency(value) {
  const key = requiredText(value, 'Idempotency key', 128);
  if (!IDEMPOTENCY.test(key)) throw new TypeError('Idempotency key is invalid.');
  return key;
}
function objectResult(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(label + ' RPC returned invalid data.');
  return value;
}

/** Tenant-bound service-role RPC client. Webhook order resolution is the only
 * cross-tenant lookup and returns the minimum order routing metadata after the
 * webhook signature has already been verified by the caller. */
export function createCashfreeBillingRepository({ supabaseUrl, serviceRoleKey, tenantId, fetchImpl = globalThis.fetch } = {}) {
  const origin = originOf(supabaseUrl);
  const secret = requiredText(serviceRoleKey, 'Supabase service key', 4096);
  const tenant = tenantId ? requireUuid(tenantId, 'RecruitOS tenant ID') : null;
  if (typeof fetchImpl !== 'function') throw new Error('RecruitOS billing fetch implementation is unavailable.');

  async function rpc(name, payload) {
    let response;
    try {
      response = await fetchImpl(new URL('/rest/v1/rpc/' + name, origin), {
        method: 'POST',
        headers: {
          apikey: secret,
          Authorization: 'Bearer ' + secret,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
    } catch {
      throw Object.assign(new Error('RecruitOS billing database request failed.'), { code: 'BILLING_DATABASE_UNAVAILABLE', status: 503 });
    }
    if (!response?.ok) {
      throw Object.assign(new Error('RecruitOS billing database operation failed.'), {
        code: 'BILLING_DATABASE_RPC_FAILED', status: 503,
      });
    }
    try { return objectResult(await response.json(), 'RecruitOS billing'); }
    catch (error) {
      if (error?.code) throw error;
      throw Object.assign(new Error('RecruitOS billing database returned invalid JSON.'), { code: 'BILLING_DATABASE_INVALID_RESPONSE', status: 503 });
    }
  }
  function scoped() {
    if (!tenant) throw new Error('Tenant-bound billing repository is required.');
    return tenant;
  }

  return Object.freeze({
    async readBillingSnapshot({ actorId, limit = 50 }) {
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new TypeError('Billing read limit is invalid.');
      const data = await rpc('recruitos_billing_read', {
        p_tenant_id: scoped(), p_actor_id: requiredText(actorId, 'Actor ID'), p_limit: limit,
      });
      const credits = data.aiCredits;
      const nullableInteger = (value) => value === null || Number.isSafeInteger(value) && value >= 0;
      if (data.available !== true || typeof data.subscriptionAvailable !== 'boolean' || typeof data.entitlementActive !== 'boolean'
        || !credits || !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(credits.month || ''))
        || !Number.isSafeInteger(credits.usedCredits) || credits.usedCredits < 0
        || !nullableInteger(credits.includedCredits) || !nullableInteger(credits.remainingIncludedCredits)
        || typeof credits.enforcementEnabled !== 'boolean'
        || !credits.byTask || typeof credits.byTask !== 'object' || Array.isArray(credits.byTask)
        || !credits.bucketBalances || typeof credits.bucketBalances !== 'object' || Array.isArray(credits.bucketBalances)
        || !Array.isArray(data.entries) || data.entries.length > limit
        || !Number.isSafeInteger(data.totalEntries) || data.totalEntries < data.entries.length
        || (data.subscriptionAvailable && (!data.subscription || typeof data.subscription !== 'object' || Array.isArray(data.subscription)
          || !data.plan || typeof data.plan !== 'object' || Array.isArray(data.plan)
          || !data.plan.entitlements || typeof data.plan.entitlements !== 'object' || Array.isArray(data.plan.entitlements)))) {
        throw new Error('Durable billing read projection is unavailable or invalid.');
      }
      return data;
    },
    async readSubscription({ actorId }) {
      const data = await rpc('recruitos_subscription_read', {
        p_tenant_id: scoped(), p_actor_id: requiredText(actorId, 'Actor ID'),
      });
      return data;
    },
    async reconcileExpiry() {
      return rpc('recruitos_subscription_reconcile_expiry', { p_tenant_id: scoped() });
    },
    async startTrial({ actorId, planVersionId, idempotencyKey }) {
      return rpc('recruitos_subscription_start_trial', {
        p_tenant_id: scoped(), p_actor_id: requiredText(actorId, 'Actor ID'),
        p_plan_version_id: requireUuid(planVersionId, 'Plan version ID'),
        p_idempotency_key: requireIdempotency(idempotencyKey),
      });
    },
    async switchFree({ actorId, planVersionId, idempotencyKey }) {
      return rpc('recruitos_subscription_switch_free', {
        p_tenant_id: scoped(), p_actor_id: requiredText(actorId, 'Actor ID'),
        p_free_plan_version_id: requireUuid(planVersionId, 'Free plan version ID'),
        p_idempotency_key: requireIdempotency(idempotencyKey),
      });
    },
    async cancel({ actorId, cancelAtPeriodEnd, idempotencyKey }) {
      if (typeof cancelAtPeriodEnd !== 'boolean') throw new TypeError('Cancellation mode is invalid.');
      return rpc('recruitos_subscription_cancel', {
        p_tenant_id: scoped(), p_actor_id: requiredText(actorId, 'Actor ID'),
        p_cancel_at_period_end: cancelAtPeriodEnd,
        p_idempotency_key: requireIdempotency(idempotencyKey),
      });
    },
    async createOrderIntent({ actorId, planVersionId, billingInterval, idempotencyKey }) {
      if (!['monthly', 'annual'].includes(billingInterval)) throw new TypeError('Billing interval is invalid.');
      const data = await rpc('recruitos_cashfree_create_order_intent', {
        p_tenant_id: scoped(), p_actor_id: requiredText(actorId, 'Actor ID'),
        p_plan_version_id: requireUuid(planVersionId, 'Plan version ID'),
        p_billing_interval: billingInterval, p_idempotency_key: requireIdempotency(idempotencyKey),
      });
      if (data.ok !== true || typeof data.orderId !== 'string' || !/^rco_[0-9a-f-]{36}$/.test(data.orderId)
        || !Number.isSafeInteger(data.amountPaise) || data.amountPaise <= 0 || data.currency !== 'INR') {
        throw new Error('Cashfree order intent is invalid.');
      }
      return { orderId: data.orderId, amountPaise: data.amountPaise, currency: data.currency, duplicate: data.duplicate === true, status: data.status };
    },
    async createAiCreditTopupIntent({ actorId, packageVersionId, idempotencyKey }) {
      const data = await rpc('recruitos_cashfree_create_ai_credit_topup_intent', {
        p_tenant_id: scoped(), p_actor_id: requiredText(actorId, 'Actor ID'),
        p_package_version_id: requireUuid(packageVersionId, 'AI credit package version ID'),
        p_idempotency_key: requireIdempotency(idempotencyKey),
      });
      if (data.ok !== true || typeof data.orderId !== 'string' || !/^rco_[0-9a-f-]{36}$/.test(data.orderId)
        || !Number.isSafeInteger(data.amountPaise) || data.amountPaise <= 0 || data.currency !== 'INR'
        || !Number.isSafeInteger(data.credits) || data.credits < 1 || data.credits > 1000000
        || !Number.isSafeInteger(data.validityDays) || data.validityDays < 1 || data.validityDays > 3650) {
        throw new Error('Cashfree AI credit top-up intent is invalid.');
      }
      return {
        orderId: data.orderId, amountPaise: data.amountPaise, currency: data.currency,
        credits: data.credits, validityDays: data.validityDays,
        duplicate: data.duplicate === true, status: data.status,
      };
    },
    async attachAiCreditTopupProviderOrder({ actorId, orderId, providerOrderId }) {
      return rpc('recruitos_cashfree_attach_ai_credit_topup_provider_order', {
        p_tenant_id: scoped(), p_actor_id: requiredText(actorId, 'Actor ID'),
        p_order_id: requiredText(orderId, 'Order ID', 128),
        p_provider_order_id: requiredText(providerOrderId, 'Cashfree provider order ID', 128),
      });
    },
    async attachProviderOrder({ actorId, orderId, providerOrderId }) {
      return rpc('recruitos_cashfree_attach_provider_order', {
        p_tenant_id: scoped(), p_actor_id: requiredText(actorId, 'Actor ID'),
        p_order_id: requiredText(orderId, 'Order ID', 128),
        p_provider_order_id: requiredText(providerOrderId, 'Cashfree provider order ID', 128),
      });
    },
    async resolveWebhookOrder({ orderId }) {
      const data = await rpc('recruitos_cashfree_resolve_webhook_order', {
        p_order_id: requiredText(orderId, 'Cashfree order ID', 128),
      });
      if (data.found !== true) return { found: false };
      const orderKind = data.orderKind == null ? 'subscription' : String(data.orderKind);
      const amountPaise = Number(data.amountPaise);
      if (!['subscription', 'ai_credit_topup'].includes(orderKind)
        || !Number.isSafeInteger(amountPaise) || amountPaise <= 0 || data.currency !== 'INR') {
        throw new Error('Cashfree webhook order snapshot is invalid.');
      }
      return {
        found: true,
        tenantId: requireUuid(data.tenantId, 'Webhook tenant ID'),
        orderId: requiredText(data.orderId, 'Order ID', 128),
        amountPaise,
        currency: data.currency,
        providerOrderId: data.providerOrderId == null ? null : requiredText(String(data.providerOrderId), 'Provider order ID', 128),
        status: String(data.status || ''),
        orderKind,
      };
    },
    async applyAiCreditTopupPaymentEvent({ tenantId, orderId, providerEventKey, eventType, paymentId, amountPaise, currency, payloadSha256 }) {
      return rpc('recruitos_cashfree_apply_ai_credit_topup_payment_event', {
        p_tenant_id: requireUuid(tenantId, 'Webhook tenant ID'),
        p_order_id: requiredText(orderId, 'Order ID', 128),
        p_provider_event_key: requiredText(providerEventKey, 'Provider event key', 160),
        p_event_type: eventType,
        p_payment_id: requiredText(paymentId, 'Payment ID', 128),
        p_amount_paise: amountPaise,
        p_currency: currency,
        p_payload_sha256: payloadSha256,
      });
    },
    async applyPaymentEvent({ tenantId, orderId, providerEventKey, eventType, paymentId, amountPaise, currency, payloadSha256 }) {
      return rpc('recruitos_cashfree_apply_payment_event', {
        p_tenant_id: requireUuid(tenantId, 'Webhook tenant ID'),
        p_order_id: requiredText(orderId, 'Order ID', 128),
        p_provider_event_key: requiredText(providerEventKey, 'Provider event key', 160),
        p_event_type: eventType,
        p_payment_id: requiredText(paymentId, 'Payment ID', 128),
        p_amount_paise: amountPaise,
        p_currency: currency,
        p_payload_sha256: payloadSha256,
      });
    },
  });
}
