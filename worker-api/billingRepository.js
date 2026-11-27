const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HASH_PATTERN = /^[0-9a-f]{64}$/;

function projectOrigin(value) {
  let url;
  try { url = new URL(String(value || '').trim()); }
  catch { throw new Error('RecruitOS Supabase URL is invalid.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  }
  return url;
}

function requiredText(value, label, max = 128) {
  const result = typeof value === 'string' ? value.trim() : '';
  if (!result || result.length > max || /[\r\n]/.test(result)) throw new TypeError(label + ' is invalid.');
  return result;
}

/** Tenant-bound Worker RPC adapter. Webhooks deliberately use a separate global order lookup RPC. */
export function createBillingRepository({ supabaseUrl, serviceRoleKey, tenantId, fetchImpl = globalThis.fetch }) {
  const origin = projectOrigin(supabaseUrl);
  const secret = requiredText(serviceRoleKey, 'Supabase service key', 4096);
  const tenant = typeof tenantId === 'string' ? tenantId.trim().toLowerCase() : '';
  if (tenant && !UUID_PATTERN.test(tenant)) throw new TypeError('RecruitOS tenant ID must be a UUID.');
  if (typeof fetchImpl !== 'function') throw new TypeError('RecruitOS billing fetch implementation is unavailable.');
  const requireTenant = () => {
    if (!tenant) throw new Error('A request-scoped RecruitOS tenant is required for this billing operation.');
    return tenant;
  };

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
    if (!response?.ok) throw new Error('RecruitOS billing RPC failed (HTTP ' + (Number(response?.status) || 502) + ').');
    try { return await response.json(); }
    catch { throw new Error('RecruitOS billing RPC returned invalid JSON.'); }
  }

  return Object.freeze({
    async getSnapshot({ actorId }) {
      return rpc('recruitos_get_billing_snapshot_v1', {
        p_tenant_id: requireTenant(),
        p_actor_id: requiredText(actorId, 'Actor ID'),
      });
    },

    async getAiCreditSnapshot({ actorId, month }) {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ''))) throw new TypeError('AI credit month is invalid.');
      const result = await rpc('recruitos_get_ai_credit_entitlement_snapshot_v1', {
        p_tenant_id: tenant,
        p_actor_id: requiredText(actorId, 'Actor ID'),
        p_month: month,
      });
      if (!result || result.source !== 'durable' || !UUID_PATTERN.test(String(result.snapshotId || ''))
        || !UUID_PATTERN.test(String(result.planVersionId || ''))) {
        throw new Error('RecruitOS durable AI entitlement snapshot is unavailable.');
      }
      return result;
    },

    async authorizeAndAudit(input) {
      if (!Array.isArray(input?.subjectRefs) || input.subjectRefs.length > 50
        || input.subjectRefs.some((id) => !UUID_PATTERN.test(String(id || '')))) {
        throw new TypeError('AI processing subject references are invalid.');
      }
      return rpc('recruitos_authorize_ai_processing_v1', {
        p_tenant_id: tenant,
        p_actor_id: requiredText(input.actorId, 'Actor ID'),
        p_generation_id: requiredText(input.generationId, 'Generation ID'),
        p_task: requiredText(input.task, 'AI task', 32),
        p_provider: requiredText(input.provider, 'AI provider', 32),
        p_purpose: requiredText(input.purpose, 'AI purpose', 64),
        p_subject_refs: input.subjectRefs,
      });
    },

    async startTrial({ actorId, planVersionId, idempotencyKey }) {
      if (!UUID_PATTERN.test(String(planVersionId || ''))) throw new TypeError('Plan version ID is invalid.');
      return rpc('recruitos_subscription_start_trial_v1', {
        p_tenant_id: tenant,
        p_actor_id: requiredText(actorId, 'Actor ID'),
        p_plan_version_id: planVersionId,
        p_idempotency_key: requiredText(idempotencyKey, 'Idempotency key'),
      });
    },

    async cancelSubscription({ actorId, atPeriodEnd = true, idempotencyKey }) {
      if (typeof atPeriodEnd !== 'boolean') throw new TypeError('Cancellation timing is invalid.');
      return rpc('recruitos_subscription_cancel_v1', {
        p_tenant_id: tenant,
        p_actor_id: requiredText(actorId, 'Actor ID'),
        p_at_period_end: atPeriodEnd,
        p_idempotency_key: requiredText(idempotencyKey, 'Idempotency key'),
      });
    },

    async switchToFree({ actorId, idempotencyKey }) {
      return rpc('recruitos_subscription_switch_free_v1', {
        p_tenant_id: tenant,
        p_actor_id: requiredText(actorId, 'Actor ID'),
        p_idempotency_key: requiredText(idempotencyKey, 'Idempotency key'),
      });
    },

    async prepareCashfreeOrder({ actorId, planVersionId, billingInterval, idempotencyKey }) {
      if (!UUID_PATTERN.test(String(planVersionId || ''))) throw new TypeError('Plan version ID is invalid.');
      if (!['monthly', 'annual'].includes(billingInterval)) throw new TypeError('Billing interval is invalid.');
      return rpc('recruitos_billing_prepare_cashfree_order_v1', {
        p_tenant_id: tenant,
        p_actor_id: requiredText(actorId, 'Actor ID'),
        p_plan_version_id: planVersionId,
        p_billing_interval: billingInterval,
        p_idempotency_key: requiredText(idempotencyKey, 'Idempotency key'),
      });
    },

    async attachCashfreeOrder({ orderId, gatewayOrderId, paymentSessionId }) {
      return rpc('recruitos_billing_attach_cashfree_order_v1', {
        p_tenant_id: tenant,
        p_order_id: requiredText(orderId, 'Order ID', 45),
        p_gateway_order_id: requiredText(gatewayOrderId, 'Cashfree order ID', 45),
        p_payment_session_id: requiredText(paymentSessionId, 'Cashfree payment session', 2048),
      });
    },

    async failCashfreeOrder({ orderId, reason }) {
      return rpc('recruitos_billing_fail_cashfree_order_v1', {
        p_tenant_id: tenant,
        p_order_id: requiredText(orderId, 'Order ID', 45),
        p_reason: requiredText(reason, 'Failure reason', 200),
      });
    },

    async applyCashfreeWebhook(input) {
      if (!['PAYMENT_SUCCESS', 'PAYMENT_FAILED'].includes(input?.eventType)) throw new TypeError('Cashfree webhook event type is not supported.');
      if (!HASH_PATTERN.test(String(input?.payloadSha256 || ''))) throw new TypeError('Webhook payload digest is invalid.');
      if (input?.signatureVerified !== true) throw new TypeError('A verified Cashfree signature is required.');
      return rpc('recruitos_cashfree_webhook_apply_v1', {
        p_event_key: requiredText(input.eventKey, 'Webhook event key', 128),
        p_event_type: requiredText(input.eventType, 'Webhook event type', 64),
        p_order_id: requiredText(input.orderId, 'Cashfree order ID', 45),
        p_payment_status: requiredText(input.paymentStatus, 'Payment status', 32),
        p_payment_reference: input.paymentReference ? requiredText(input.paymentReference, 'Payment reference', 200) : null,
        p_amount_paise: input.amountPaise,
        p_currency: requiredText(input.currency, 'Payment currency', 3).toUpperCase(),
        p_payload_sha256: input.payloadSha256,
        p_signature_verified: true,
      });
    },

    async refundAiCredit({ actorId, generationId, credits = 1, reason, idempotencyKey }) {
      if (!Number.isSafeInteger(credits) || credits < 1 || credits > 1_000_000) throw new TypeError('Refund credit amount is invalid.');
      return rpc('recruitos_ai_credit_refund_v1', {
        p_tenant_id: tenant,
        p_actor_id: requiredText(actorId, 'Actor ID'),
        p_generation_id: requiredText(generationId, 'Generation ID'),
        p_credits: credits,
        p_reason: requiredText(reason, 'Refund reason', 300),
        p_idempotency_key: requiredText(idempotencyKey, 'Idempotency key'),
      });
    },

    async adjustAiCredit({ actorId, creditsDelta, reason, idempotencyKey }) {
      if (!Number.isSafeInteger(creditsDelta) || creditsDelta === 0 || Math.abs(creditsDelta) > 1_000_000) {
        throw new TypeError('AI credit adjustment is invalid.');
      }
      return rpc('recruitos_ai_credit_adjust_v1', {
        p_tenant_id: tenant,
        p_actor_id: requiredText(actorId, 'Actor ID'),
        p_credits_delta: creditsDelta,
        p_reason: requiredText(reason, 'Adjustment reason', 300),
        p_idempotency_key: requiredText(idempotencyKey, 'Idempotency key'),
      });
    },
  });
}
