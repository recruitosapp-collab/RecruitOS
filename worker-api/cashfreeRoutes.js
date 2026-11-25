import { quotePaidPlan, matchVerifiedCashfreePayment } from '../server/cashfreeSubscriptionService.js';
import { activatePaidSubscription, createBillingInvoice } from '../server/billingLifecycle.js';

const SANDBOX_BASE = 'https://sandbox.cashfree.com/pg';
const PRODUCTION_BASE = 'https://api.cashfree.com/pg';
const API_VERSION = '2025-01-01';

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function cookieValue(request) {
  const item = String(request.headers.get('cookie') || '').split(';').map((part) => part.trim()).find((part) => part.startsWith('recruitos_session='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice('recruitos_session='.length)); } catch { return ''; }
}

function configFromEnv(env) {
  const mode = env.CASHFREE_ENV === 'production' ? 'production' : 'sandbox';
  const clientId = String(env.CASHFREE_CLIENT_ID || '').trim();
  const clientSecret = String(env.CASHFREE_CLIENT_SECRET || '').trim();
  return {
    enabled: Boolean(clientId && clientSecret),
    mode, clientId, clientSecret,
    apiVersion: String(env.CASHFREE_API_VERSION || API_VERSION),
    webhookSecret: String(env.CASHFREE_WEBHOOK_SECRET || clientSecret).trim(),
    baseUrl: mode === 'production' ? PRODUCTION_BASE : SANDBOX_BASE,
  };
}

async function readJson(request) {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > 16_384) return { error: 'Request is too large.', status: 413 };
  try {
    const value = raw ? JSON.parse(raw) : {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'JSON body must be an object.', status: 400 };
    return { value };
  } catch { return { error: 'Invalid JSON.', status: 400 }; }
}

async function authenticateOwner(request, sessions, stores, now) {
  const token = cookieValue(request);
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) };
  const users = await stores.readStore('users');
  if (users == null) return { fallback: true };
  if (!Array.isArray(users)) return { response: json({ error: 'Workspace user store is unavailable.' }, 503) };
  const session = await sessions.get(token);
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) return { response: json({ error: 'Sign in required.' }, 401) };
  const actor = users.find((user) => user.id === session.userId && user.active === true);
  if (!actor) {
    await sessions.revoke(token);
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  if (actor.isOwner !== true) return { response: json({ error: 'Only the workspace owner can manage the subscription.' }, 403) };
  return { actor };
}

async function cashfreeRequest(config, path, { method = 'GET', body, idempotencyKey, fetchImpl = globalThis.fetch } = {}) {
  if (!config.enabled) throw Object.assign(new Error('Cashfree is not configured.'), { status: 503, code: 'CASHFREE_NOT_CONFIGURED' });
  let response;
  try {
    response = await fetchImpl(config.baseUrl + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': config.clientId,
        'x-client-secret': config.clientSecret,
        'x-api-version': config.apiVersion,
        ...(idempotencyKey ? { 'x-idempotency-key': idempotencyKey } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw Object.assign(new Error('Cashfree could not be reached.'), { status: 502, code: 'CASHFREE_NETWORK_ERROR' });
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(payload.message || payload.error_description || 'Cashfree request failed.'), {
    status: response.status >= 500 ? 502 : response.status,
    code: payload.code || 'CASHFREE_API_ERROR',
  });
  return payload;
}

async function verifyWebhookSignature({ request, rawBody, secret, cryptoImpl = globalThis.crypto }) {
  const signature = request.headers.get('x-webhook-signature') || '';
  const timestamp = request.headers.get('x-webhook-timestamp') || '';
  if (!signature || !timestamp || !secret || !cryptoImpl?.subtle) return false;
  try {
    const key = await cryptoImpl.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const digest = new Uint8Array(await cryptoImpl.subtle.sign('HMAC', key, new TextEncoder().encode(timestamp + rawBody)));
    let binary = '';
    for (const byte of digest) binary += String.fromCharCode(byte);
    const expected = btoa(binary);
    if (expected.length !== signature.length) return false;
    let difference = 0;
    for (let index = 0; index < expected.length; index++) difference |= expected.charCodeAt(index) ^ signature.charCodeAt(index);
    return difference === 0;
  } catch { return false; }
}

async function audit(stores, actor, action, orderId, now) {
  const events = await stores.readStore('audit-events') ?? [];
  if (!Array.isArray(events)) throw new Error('Workspace audit store is unavailable.');
  await stores.writeStore('audit-events', [...events, {
    id: globalThis.crypto.randomUUID(),
    actorId: actor?.id || null,
    actorName: actor?.name || 'Cashfree webhook',
    action,
    entityType: 'Subscription payment',
    entityId: String(orderId),
    changedFields: ['status', 'planId', 'paymentReference'],
    at: new Date(now()).toISOString(),
  }]);
}

async function verifyOrderPayment(config, orderId, pendingPayment, fetchImpl) {
  const encoded = encodeURIComponent(orderId);
  const [order, payments] = await Promise.all([
    cashfreeRequest(config, '/orders/' + encoded, { fetchImpl }),
    cashfreeRequest(config, '/orders/' + encoded + '/payments', { fetchImpl }),
  ]);
  return matchVerifiedCashfreePayment({ pendingPayment, order, payments });
}

async function finalizeVerifiedPayment({ stores, pendingPayment, verified, actor, now }) {
  if (!verified.ok) return { status: 409, body: { error: 'Payment details do not match our checkout record.', code: verified.code } };
  if (!verified.paid) return { status: 200, body: { ok: true, paid: false, paymentStatus: verified.paymentStatus, orderStatus: verified.orderStatus } };
  const activated = activatePaidSubscription({
    planId: pendingPayment.planId,
    billingInterval: pendingPayment.billingInterval,
    now: verified.paidAt || new Date(now()),
    paymentReference: verified.paymentReference,
    provider: 'cashfree',
  });
  if (!activated.ok) return { status: 409, body: { error: activated.error, code: activated.code } };
  const invoice = createBillingInvoice({
    invoiceId: globalThis.crypto.randomUUID(),
    subscription: activated.subscription,
    planId: pendingPayment.planId,
    billingInterval: pendingPayment.billingInterval,
    issuedAt: verified.paidAt || new Date(now()),
    amountInr: pendingPayment.subtotalInr,
    gstPercent: pendingPayment.gstPercent,
    paymentReference: verified.paymentReference,
    provider: 'cashfree',
  });
  invoice.status = 'paid';
  invoice.paidAt = verified.paidAt || new Date(now()).toISOString();
  const result = await stores.finalizeCashfreePayment({
    orderId: pendingPayment.orderId,
    paymentReference: verified.paymentReference,
    paidAt: invoice.paidAt,
    subscription: activated.subscription,
    invoice,
  });
  if (result.alreadyPaid) return { status: 200, body: { ok: true, alreadyPaid: true, subscription: result.subscription } };
  await audit(stores, actor, 'activated', pendingPayment.orderId, now).catch(() => {});
  return {
    status: 200,
    body: {
      ok: true, paid: true, alreadyPaid: false,
      subscription: activated.subscription,
      plan: { id: pendingPayment.planId, name: pendingPayment.planName },
      invoice,
    },
  };
}

async function handleWebhook(request, { config, stores, now, fetchImpl }) {
  if (!config.enabled) return json({ error: 'Cashfree is not configured.', code: 'CASHFREE_NOT_CONFIGURED' }, 503);
  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > 512_000) return json({ error: 'Request is too large.' }, 413);
  if (!await verifyWebhookSignature({ request, rawBody, secret: config.webhookSecret })) return json({ error: 'Invalid Cashfree webhook signature.' }, 401);
  let event;
  try { event = JSON.parse(rawBody); } catch { return json({ error: 'Invalid webhook JSON.' }, 400); }
  const orderId = String(event?.data?.order?.order_id || event?.data?.order_id || '');
  if (!orderId) return json({ error: 'Webhook order ID is missing.' }, 400);
  try {
    const saved = await stores.readStore('settings') ?? {};
    const pendingPayment = saved.billing?.pendingPayments?.find((item) => item.orderId === orderId);
    if (!pendingPayment) return json({ ok: true, ignored: true, reason: 'Unknown order.' });
    if (pendingPayment.status === 'paid') return json({ ok: true, alreadyPaid: true });
    const verified = await verifyOrderPayment(config, orderId, pendingPayment, fetchImpl);
    const result = await finalizeVerifiedPayment({ stores, pendingPayment, verified, actor: null, now });
    return json(result.body, result.status);
  } catch {
    return json({ error: 'Cashfree webhook processing could not be completed. It can be retried safely.' }, 503);
  }
}

/** Worker-native Cashfree checkout, verification and webhook routes; disabled unless explicitly configured. */
export async function handleCashfreeRoute(request, { sessions, stores, env = {}, now = () => Date.now(), fetchImpl = globalThis.fetch }) {
  const url = new URL(request.url);
  if (request.method === 'POST' && url.pathname === '/api/billing/cashfree/webhook') {
    return handleWebhook(request, { config: configFromEnv(env), stores, now, fetchImpl });
  }
  if (url.pathname !== '/api/billing/subscription' || request.method !== 'POST') return null;

  const parsed = await readJson(request.clone());
  if (parsed.error) return null;
  const action = String(parsed.value.action || '');
  if (!['start_checkout', 'verify_checkout'].includes(action)) return null;

  const origin = request.headers.get('origin');
  if (origin) {
    try { if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403); }
    catch { return json({ error: 'Origin is not allowed.' }, 403); }
  }

  let auth;
  try { auth = await authenticateOwner(request, sessions, stores, now); }
  catch { return json({ error: 'Billing access could not be verified.' }, 503); }
  if (auth.fallback) return null;
  if (auth.response) return auth.response;

  const config = configFromEnv(env);
  if (!config.enabled) return json({ error: 'Cashfree checkout is not configured yet.', code: 'CASHFREE_NOT_CONFIGURED' }, 503);

  try {
    const saved = await stores.readStore('settings') ?? {};
    const billing = saved.billing || {};
    const current = billing.subscription || { status: 'free', planId: billing.planId || 'free', trialUsed: false };

    if (action === 'start_checkout') {
      const quote = quotePaidPlan(String(parsed.value.planId || ''), String(parsed.value.billingInterval || 'monthly'));
      if (!quote.ok) return json({ error: 'Invalid plan or billing interval.', code: quote.code }, 400);
      if (['active', 'past_due', 'grace_period'].includes(current.status) && current.planId !== 'free') {
        return json({ error: 'A paid subscription already exists. Use plan-change billing flow instead.', code: 'PAID_SUBSCRIPTION_EXISTS' }, 409);
      }
      const phone = String(parsed.value.customerPhone || '').trim();
      if (!/^\\+?[6-9]\\d{9,12}$/.test(phone.replace(/[\\s-]/g, ''))) return json({ error: 'Enter a valid mobile number for Cashfree checkout.', code: 'INVALID_CUSTOMER_PHONE' }, 400);
      const appUrl = String(env.RECRUITOS_APP_URL || url.origin).replace(/\/$/, '');
      let appOrigin;
      try { appOrigin = new URL(appUrl); } catch { return json({ error: 'Application return URL is not configured.', code: 'RETURN_URL_NOT_CONFIGURED' }, 503); }
      if (appOrigin.protocol !== 'https:' || appOrigin.username || appOrigin.password || appOrigin.pathname !== '/' || appOrigin.search || appOrigin.hash) {
        return json({ error: 'Application return URL must be a trusted HTTPS origin.', code: 'RETURN_URL_NOT_CONFIGURED' }, 503);
      }
      const orderId = 'rc_' + globalThis.crypto.randomUUID().replaceAll('-', '');
      const returnUrl = appOrigin.origin + '/?order_id={order_id}';
      const notifyUrl = url.origin + '/api/billing/cashfree/webhook';
      const order = await cashfreeRequest(config, '/orders', {
        method: 'POST',
        idempotencyKey: orderId,
        fetchImpl,
        body: {
          order_id: orderId,
          order_amount: Number(Number(quote.totalInr).toFixed(2)),
          order_currency: 'INR',
          customer_details: {
            customer_id: String(env.RECRUITOS_TENANT_ID || auth.actor.id),
            customer_phone: phone,
            ...(parsed.value.customerName ? { customer_name: String(parsed.value.customerName).slice(0, 100) } : {}),
            ...(parsed.value.customerEmail ? { customer_email: String(parsed.value.customerEmail).slice(0, 254) } : { customer_email: String(auth.actor.email || '') }),
          },
          order_meta: { return_url: returnUrl, notify_url: notifyUrl },
          order_note: 'RecruitOS ' + quote.planName + ' ' + quote.billingInterval + ' subscription',
        },
      });
      if (!order.payment_session_id) return json({ error: 'Cashfree did not return a payment session.', code: 'PAYMENT_SESSION_MISSING' }, 502);
      const pendingPayment = {
        ...quote, orderId, paymentSessionId: order.payment_session_id, status: 'pending',
        createdAt: new Date(now()).toISOString(), expiresAt: order.order_expiry_time || null,
      };
      const stored = await stores.addCashfreePendingPayment(pendingPayment);
      if (!stored.created && !stored.duplicate) return json({ error: 'Checkout order could not be saved.' }, 503);
      await audit(stores, auth.actor, 'checkout_started', orderId, now).catch(() => {});
      return json({ ok: true, orderId, paymentSessionId: order.payment_session_id, mode: config.mode, quote }, 201);
    }

    const orderId = String(parsed.value.orderId || '');
    if (!orderId || orderId.length > 45) return json({ error: 'Checkout order ID is invalid.' }, 400);
    const pendingPayment = billing.pendingPayments?.find((item) => item.orderId === orderId);
    if (!pendingPayment) return json({ error: 'Checkout order was not found.', code: 'ORDER_NOT_FOUND' }, 404);
    if (pendingPayment.status === 'paid') return json({ ok: true, paid: true, alreadyPaid: true, subscription: current });
    const verified = await verifyOrderPayment(config, orderId, pendingPayment, fetchImpl);
    const result = await finalizeVerifiedPayment({ stores, pendingPayment, verified, actor: auth.actor, now });
    return json(result.body, result.status);
  } catch (error) {
    return json({ error: error?.message || 'Cashfree payment could not be completed.', code: error?.code || 'CASHFREE_PAYMENT_FAILED' }, Number(error?.status) || 502);
  }
}
