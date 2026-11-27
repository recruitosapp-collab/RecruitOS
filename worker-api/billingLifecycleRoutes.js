const MAX_BODY_BYTES = 16384;
const encoder = new TextEncoder();
const EVENT_TYPE_ALIASES = Object.freeze({
  PAYMENT_SUCCESS: 'PAYMENT_SUCCESS',
  PAYMENT_FAILED: 'PAYMENT_FAILED',
  PAYMENT_USER_DROPPED: 'PAYMENT_USER_DROPPED',
  PAYMENT_SUCCESS_WEBHOOK: 'PAYMENT_SUCCESS',
  PAYMENT_FAILED_WEBHOOK: 'PAYMENT_FAILED',
  PAYMENT_USER_DROPPED_WEBHOOK: 'PAYMENT_USER_DROPPED',
});

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}
function cookieValue(request, name) {
  const parts = String(request.headers.get('cookie') || '').split(';');
  const entry = parts.map((part) => part.trim()).find((part) => part.startsWith(name + '='));
  if (!entry) return '';
  try { return decodeURIComponent(entry.slice(name.length + 1)); } catch { return ''; }
}
async function readTextLimited(request, maxBytes) {
  const declaredLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) return { error: 'Request body is too large.', status: 413 };
  const reader = request.body?.getReader();
  if (!reader) return { text: '' };
  const decoder = new TextDecoder();
  let total = 0;
  let text = '';
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      total += chunk.value?.byteLength || 0;
      if (total > maxBytes) {
        await reader.cancel();
        return { error: 'Request body is too large.', status: 413 };
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    text += decoder.decode();
    return { text };
  } catch {
    try { await reader.cancel(); } catch { /* already closed */ }
    return { error: 'Request body could not be read.', status: 400 };
  }
}
async function readJson(request) {
  const limited = await readTextLimited(request, MAX_BODY_BYTES);
  if (limited.error) return limited;
  try {
    const value = limited.text ? JSON.parse(limited.text) : {};
    return value && typeof value === 'object' && !Array.isArray(value) ? { value } : { error: 'Request body must be a JSON object.', status: 400 };
  } catch { return { error: 'Invalid JSON.', status: 400 }; }
}
function originAllowed(request, url) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try { return new URL(origin).origin === url.origin; }
  catch { return false; }
}
function validPlanVersionId(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
function validHttpsUrl(value, requireOrderId = false) {
  const raw = typeof value === 'string' ? value.trim() : '';
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.username && !url.password && !url.hash
      && (!requireOrderId || raw.includes('{order_id}'));
  } catch { return false; }
}
function idempotencyKey(request, body) {
  const header = String(request.headers.get('idempotency-key') || '').trim();
  const fromBody = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
  if (header && fromBody && header !== fromBody) return null;
  const value = header || fromBody;
  return /^[A-Za-z0-9._:-]{8,122}$/.test(value) ? value : null;
}
async function authenticateOwner(request, { sessions, stores, now }) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token || !sessions || !stores) return { response: json({ error: 'Sign in required.' }, 401) };
  let session;
  let users;
  try {
    session = await sessions.get(token);
    users = await stores.readStore('users');
  } catch { return { response: json({ error: 'Billing authorization is unavailable.' }, 503) }; }
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) {
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  if (!Array.isArray(users)) return { response: json({ error: 'Workspace users are unavailable.' }, 503) };
  const actor = users.find((user) => user?.id === session.userId && user.active === true);
  if (!actor) return { response: json({ error: 'Sign in required.' }, 401) };
  if (actor.isOwner !== true) return { response: json({ error: 'Only the workspace owner can manage billing.' }, 403) };
  return { actor };
}
function inrToPaise(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    const scaled = value * 100;
    const rounded = Math.round(scaled);
    return Number.isSafeInteger(rounded) && rounded > 0 && Math.abs(scaled - rounded) < 1e-7 ? rounded : null;
  }
  if (typeof value !== 'string') return null;
  const match = /^(0|[1-9][0-9]{0,8})(?:\.([0-9]{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const paise = Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0') || 0);
  return Number.isSafeInteger(paise) && paise > 0 ? paise : null;
}
async function sha256Hex(cryptoImpl, text) {
  if (!cryptoImpl?.subtle) throw new Error('Web Crypto is unavailable.');
  const digest = await cryptoImpl.subtle.digest('SHA-256', encoder.encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
function webhookPayment(event) {
  const data = event?.data;
  const order = data?.order;
  const payment = data?.payment || data;
  const orderId = order?.order_id || data?.order_id;
  const paymentId = payment?.cf_payment_id;
  const amount = payment?.payment_amount;
  const currency = payment?.payment_currency || order?.order_currency;
  const status = payment?.payment_status;
  if (typeof orderId !== 'string' || !orderId.trim()
    || (typeof paymentId !== 'string' && typeof paymentId !== 'number')
    || !String(paymentId).trim()) return null;
  const amountPaise = inrToPaise(amount);
  if (!amountPaise || currency !== 'INR') return null;
  if (event.type === 'PAYMENT_SUCCESS' && status !== 'SUCCESS') return null;
  if (event.type === 'PAYMENT_FAILED' && status !== 'FAILED') return null;
  if (event.type === 'PAYMENT_USER_DROPPED' && status !== 'USER_DROPPED') return null;
  return {
    orderId: orderId.trim(),
    providerOrderId: order?.cf_order_id == null ? null : String(order.cf_order_id),
    paymentId: String(paymentId),
    amountPaise,
    currency,
  };
}

/**
 * Cloudflare Worker-native billing routes. The Platform Foundation dispatcher
 * owns registration; this module never proxies to the legacy Node API.
 */
export async function handleBillingLifecycleRoute(request, {
  sessions, stores, billing, provider, env = {}, now = () => Date.now(), cryptoImpl = globalThis.crypto,
} = {}) {
  const url = new URL(request.url);
  const webhookPath = url.pathname === '/api/billing/cashfree/webhook';
  const subscriptionPath = url.pathname === '/api/billing/subscription';
  const entitlementsPath = url.pathname === '/api/billing/entitlements';
  const aiLedgerPath = url.pathname === '/api/billing/ai-ledger';
  if (!webhookPath && !subscriptionPath && !entitlementsPath && !aiLedgerPath) return null;

  if (webhookPath) {
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
    if (!provider || provider.webhookReady !== true || provider.orderReady !== true
      || typeof provider.verifyWebhook !== 'function' || typeof provider.verifyPayment !== 'function'
      || !billing || typeof billing.resolveWebhookOrder !== 'function'
      || (typeof billing.applyPaymentEvent !== 'function' && typeof billing.applyAiCreditTopupPaymentEvent !== 'function')) {
      return json({ error: 'Cashfree sandbox webhook is not configured.', code: 'CASHFREE_WEBHOOK_NOT_CONFIGURED' }, 503);
    }
    const limitedBody = await readTextLimited(request, 131072);
    if (limitedBody.error) return json({ error: limitedBody.error }, limitedBody.status);
    const rawBody = limitedBody.text;
    const signature = request.headers.get('x-webhook-signature') || '';
    const timestamp = request.headers.get('x-webhook-timestamp') || '';
    let valid = false;
    try { valid = await provider.verifyWebhook({ signature, timestamp, rawBody }); } catch { valid = false; }
    if (!valid) return json({ error: 'Invalid Cashfree webhook signature.' }, 401);

    let event;
    try { event = JSON.parse(rawBody); } catch { return json({ error: 'Invalid webhook JSON.' }, 400); }
    if (!event || typeof event !== 'object' || typeof event.type !== 'string') return json({ error: 'Invalid webhook event.' }, 400);
    const eventType = EVENT_TYPE_ALIASES[event.type];
    if (!eventType) return json({ ok: true, ignored: true, reason: 'UNSUPPORTED_EVENT' }, 202);
    const payment = webhookPayment({ ...event, type: eventType });
    if (!payment) return json({ error: 'Cashfree payment details are invalid.' }, 400);

    try {
      const order = await billing.resolveWebhookOrder({ orderId: payment.orderId });
      if (!order?.found) return json({ ok: true, ignored: true, reason: 'UNKNOWN_ORDER' }, 202);
      if (!order.providerOrderId) return json({ error: 'Cashfree provider order attachment is pending; retry webhook.' }, 503);
      if (payment.providerOrderId && order.providerOrderId !== payment.providerOrderId) {
        return json({ error: 'Cashfree provider order reference does not match.' }, 409);
      }
      if (order.amountPaise !== payment.amountPaise || order.currency !== payment.currency) {
        return json({ error: 'Cashfree payment amount does not match the durable order intent.' }, 409);
      }
      const verified = await provider.verifyPayment({
        orderId: payment.orderId, expectedAmountPaise: order.amountPaise,
        expectedProviderOrderId: order.providerOrderId, expectedPaymentId: payment.paymentId,
        eventType: eventType,
      });
      if (!verified?.ok) return json({ error: 'Cashfree provider payment verification failed.', code: verified?.code || 'CASHFREE_PAYMENT_UNVERIFIED' }, 409);
      if (verified.pending === true) return json({ error: 'Cashfree order is not yet marked PAID; retry webhook delivery.' }, 503);
      if (eventType === 'PAYMENT_SUCCESS' && verified.paid !== true) {
        return json({ error: 'Cashfree order is not PAID with exactly one verified successful payment.' }, 409);
      }
      if (eventType !== 'PAYMENT_SUCCESS' && verified.terminalFailure !== true) {
        return json({ error: 'Cashfree failure event does not match the verified provider payment state.' }, 409);
      }
      const payloadSha256 = await sha256Hex(cryptoImpl, rawBody);
      const providerEventKey = payment.paymentId + ':' + eventType;
      const paymentInput = {
        tenantId: order.tenantId,
        orderId: payment.orderId,
        providerEventKey,
        eventType,
        paymentId: payment.paymentId,
        amountPaise: payment.amountPaise,
        currency: payment.currency,
        payloadSha256,
      };
      let result;
      if (order.orderKind === 'ai_credit_topup') {
        if (typeof billing.applyAiCreditTopupPaymentEvent !== 'function') {
          return json({ error: 'Durable AI credit top-up settlement is unavailable.' }, 503);
        }
        result = await billing.applyAiCreditTopupPaymentEvent(paymentInput);
      } else if (order.orderKind === 'subscription' || order.orderKind == null) {
        if (typeof billing.applyPaymentEvent !== 'function') {
          return json({ error: 'Durable subscription payment settlement is unavailable.' }, 503);
        }
        result = await billing.applyPaymentEvent(paymentInput);
      } else {
        return json({ error: 'Cashfree order type is unsupported.' }, 409);
      }
      return json({ ok: true, duplicate: result.duplicate === true, outcome: result.outcome || 'applied' });
    } catch {
      return json({ error: 'Cashfree webhook could not be reconciled. Retry delivery safely.' }, 503);
    }
  }

  if (!originAllowed(request, url)) return json({ error: 'Origin is not allowed.' }, 403);
  if (request.method !== 'GET' && request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  if ((entitlementsPath || aiLedgerPath) && request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
  if (!billing) return json({ error: 'Durable billing repository is unavailable.' }, 503);
  const auth = await authenticateOwner(request, { sessions, stores, now });
  if (auth.response) return auth.response;
  const actor = auth.actor;

  if (request.method === 'GET') {
    if (subscriptionPath) {
      try {
        if (typeof billing.reconcileExpiry === 'function') await billing.reconcileExpiry();
        const result = await billing.readSubscription({ actorId: actor.id });
        return json(result, result?.available === false ? 404 : 200);
      } catch { return json({ error: 'Durable subscription state is unavailable.' }, 503); }
    }
    if (entitlementsPath || aiLedgerPath) {
      if (typeof billing.readBillingSnapshot !== 'function') {
        return json({ error: 'Durable billing read projection is unavailable.', code: 'BILLING_READ_RPC_NOT_READY' }, 503);
      }
      try {
        if (entitlementsPath && typeof billing.reconcileExpiry === 'function') await billing.reconcileExpiry();
        const requested = Number(url.searchParams.get('limit')) || 50;
        const limit = aiLedgerPath ? Math.max(1, Math.min(100, Math.trunc(requested))) : 1;
        const snapshot = await billing.readBillingSnapshot({ actorId: actor.id, limit });
        if (aiLedgerPath) {
          return json({ entries: snapshot.entries, summary: snapshot.aiCredits, totalEntries: snapshot.totalEntries });
        }
        if (snapshot.subscriptionAvailable !== true || !snapshot.plan || !snapshot.subscription) {
          return json({ error: 'A published plan version and subscription are not provisioned for this workspace.', code: 'SUBSCRIPTION_NOT_PROVISIONED' }, 503);
        }
        if (snapshot.entitlementActive !== true) {
          return json({ error: 'The subscription period or grace window is not active.', code: 'SUBSCRIPTION_NOT_ACTIVE' }, 402);
        }
        const plan = snapshot.plan;
        const credits = snapshot.aiCredits;
        return json({
          plan: { id: plan.id, name: plan.name, status: plan.status, version: plan.version },
          subscription: snapshot.subscription,
          entitlements: plan.entitlements,
          usage: { seats: null, activeJobs: null, storageBytes: null, aiCredits: credits.usedCredits },
          aiCredits: {
            month: credits.month, used: credits.usedCredits, limit: credits.includedCredits,
            remaining: credits.remainingIncludedCredits, byTask: credits.byTask,
            updatedAt: credits.updatedAt, unit: 'successful_generation', ledger: credits.bucketBalances,
          },
          enforcement: {
            enabled: credits.enforcementEnabled,
            activeJobs: false,
            reason: credits.enforcementEnabled
              ? 'Plan-versioned AI credit enforcement is enabled.'
              : 'Plan-versioned entitlements are informational; no workspace limit is enforced by this read route.',
          },
        });
      } catch { return json({ error: 'Durable billing read projection is unavailable.' }, 503); }
    }
  }

  const parsed = await readJson(request);
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const body = parsed.value;
  if (body.action === 'verify_checkout') {
    return json({ error: 'Payment verification is server-side; refresh subscription state after the signed Cashfree webhook is reconciled.', code: 'PAYMENT_VERIFICATION_SERVER_ONLY' }, 409);
  }
  if (body.action === 'change_plan' && body.planId !== 'free') {
    return json({ error: 'Paid plan changes must use a new versioned sandbox checkout.', code: 'PAID_PLAN_CHANGE_REQUIRES_CHECKOUT' }, 409);
  }
  const key = idempotencyKey(request, body);
  if (!key) return json({ error: 'A valid idempotency key is required.' }, 400);

  try {
    if (body.action === 'start_trial') {
      if (!validPlanVersionId(body.planVersionId)) return json({ error: 'A published plan version ID is required.', code: 'PLAN_VERSION_REQUIRED' }, 400);
      if (typeof billing.startTrial !== 'function') return json({ error: 'Trial RPC is unavailable.' }, 503);
      const result = await billing.startTrial({ actorId: actor.id, planVersionId: body.planVersionId, idempotencyKey: key });
      return json(result, 200);
    }
    if (body.action === 'switch_free' || body.action === 'switch_to_free' || (body.action === 'change_plan' && body.planId === 'free')) {
      if (!validPlanVersionId(body.planVersionId)) return json({ error: 'A published Free plan version ID is required.', code: 'FREE_PLAN_VERSION_REQUIRED' }, 400);
      if (typeof billing.switchFree !== 'function') return json({ error: 'Free-plan RPC is unavailable.' }, 503);
      const result = await billing.switchFree({ actorId: actor.id, planVersionId: body.planVersionId, idempotencyKey: key });
      return json(result, 200);
    }
    if (body.action === 'cancel') {
      if (typeof billing.cancel !== 'function') return json({ error: 'Cancellation RPC is unavailable.' }, 503);
      if (typeof body.cancelAtPeriodEnd !== 'boolean') return json({ error: 'Cancellation mode is required.' }, 400);
      const result = await billing.cancel({ actorId: actor.id, cancelAtPeriodEnd: body.cancelAtPeriodEnd, idempotencyKey: key });
      return json(result, 200);
    }
    if (body.action === 'ai_credit_topup') {
      if (!validPlanVersionId(body.packageVersionId)) {
        return json({ error: 'A published AI credit package version ID is required.', code: 'AI_CREDIT_PACKAGE_REQUIRED' }, 400);
      }
      if (!provider || provider.orderReady !== true || typeof provider.createOrder !== 'function') {
        return json({ error: 'Cashfree sandbox checkout is not configured.', code: 'CASHFREE_SANDBOX_NOT_CONFIGURED' }, 503);
      }
      if (!validHttpsUrl(env.RECRUITOS_BILLING_RETURN_URL, true) || !validHttpsUrl(env.RECRUITOS_BILLING_WEBHOOK_URL)) {
        return json({ error: 'RecruitOS billing return/webhook URLs are not configured safely.' }, 503);
      }
      if (typeof billing.createAiCreditTopupIntent !== 'function'
        || typeof billing.attachAiCreditTopupProviderOrder !== 'function') {
        return json({ error: 'Durable AI credit top-up RPCs are unavailable.' }, 503);
      }
      const phone = typeof body.customerPhone === 'string' ? body.customerPhone.trim() : '';
      if (!/^\+?[0-9]{10,15}$/.test(phone)) return json({ error: 'A valid customer phone is required for sandbox checkout.' }, 400);
      const intent = await billing.createAiCreditTopupIntent({
        actorId: actor.id, packageVersionId: body.packageVersionId, idempotencyKey: key,
      });
      const providerOrder = await provider.createOrder({
        orderId: intent.orderId, amountPaise: intent.amountPaise,
        customerId: actor.id, customerName: actor.name, customerEmail: actor.email,
        customerPhone: phone, returnUrl: env.RECRUITOS_BILLING_RETURN_URL,
        notifyUrl: env.RECRUITOS_BILLING_WEBHOOK_URL, orderPurpose: 'ai_credit_topup',
      });
      await billing.attachAiCreditTopupProviderOrder({
        actorId: actor.id, orderId: intent.orderId, providerOrderId: providerOrder.providerOrderId,
      });
      return json({
        ok: true, orderId: intent.orderId, paymentSessionId: providerOrder.paymentSessionId,
        amountPaise: intent.amountPaise, currency: intent.currency, credits: intent.credits,
        validityDays: intent.validityDays, mode: 'sandbox',
      }, 201);
    }
    if (body.action === 'checkout' || body.action === 'start_checkout') {
      if (!validPlanVersionId(body.planVersionId)) return json({ error: 'A published plan version ID is required.', code: 'PLAN_VERSION_REQUIRED' }, 400);
      if (!provider || provider.orderReady !== true || typeof provider.createOrder !== 'function') {
        return json({ error: 'Cashfree sandbox checkout is not configured.', code: 'CASHFREE_SANDBOX_NOT_CONFIGURED' }, 503);
      }
      if (!validHttpsUrl(env.RECRUITOS_BILLING_RETURN_URL, true) || !validHttpsUrl(env.RECRUITOS_BILLING_WEBHOOK_URL)) {
        return json({ error: 'RecruitOS billing return/webhook URLs are not configured safely.' }, 503);
      }
      if (typeof billing.createOrderIntent !== 'function' || typeof billing.attachProviderOrder !== 'function') {
        return json({ error: 'Durable Cashfree order RPCs are unavailable.' }, 503);
      }
      const phone = typeof body.customerPhone === 'string' ? body.customerPhone.trim() : '';
      if (!/^\+?[0-9]{10,15}$/.test(phone)) return json({ error: 'A valid customer phone is required for sandbox checkout.' }, 400);
      const intent = await billing.createOrderIntent({
        actorId: actor.id, planVersionId: body.planVersionId,
        billingInterval: body.billingInterval, idempotencyKey: key,
      });
      const providerOrder = await provider.createOrder({
        orderId: intent.orderId, amountPaise: intent.amountPaise,
        customerId: actor.id, customerName: actor.name, customerEmail: actor.email,
        customerPhone: phone, returnUrl: env.RECRUITOS_BILLING_RETURN_URL,
        notifyUrl: env.RECRUITOS_BILLING_WEBHOOK_URL,
      });
      await billing.attachProviderOrder({
        actorId: actor.id, orderId: intent.orderId, providerOrderId: providerOrder.providerOrderId,
      });
      return json({
        ok: true, orderId: intent.orderId, paymentSessionId: providerOrder.paymentSessionId,
        amountPaise: intent.amountPaise, currency: intent.currency, mode: 'sandbox',
      }, 201);
    }
    return json({ error: 'Unsupported subscription action.' }, 400);
  } catch (error) {
    const status = Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599 ? error.status : 503;
    const code = typeof error?.code === 'string' ? error.code : 'BILLING_OPERATION_FAILED';
    return json({ error: 'Billing operation could not be completed.', code }, status);
  }
}
