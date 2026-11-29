const CHECKOUT_PATH = '/api/billing/cashfree/checkout';
const TOPUP_PATH = '/api/billing/cashfree/ai-topups';
const WEBHOOK_PATH = '/api/billing/cashfree/webhook';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_CHECKOUT_BODY = 16_000;
const MAX_WEBHOOK_BODY = 128_000;
const EVENT_TYPES = new Set(['PAYMENT_SUCCESS', 'PAYMENT_FAILED', 'PAYMENT_USER_DROPPED']);

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function cookieValue(request, name) {
  const cookies = String(request.headers.get('cookie') || '').split(';');
  const item = cookies.map((part) => part.trim()).find((part) => part.startsWith(name + '='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

function sameOrigin(request, url) {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try { return new URL(origin).origin === url.origin; }
  catch { return false; }
}

async function readJson(request, maxBytes) {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > maxBytes) return { error: 'Request is too large.', status: 413 };
  try {
    const value = raw ? JSON.parse(raw) : {};
    return value && typeof value === 'object' && !Array.isArray(value)
      ? { value }
      : { error: 'Request body must be a JSON object.', status: 400 };
  } catch {
    return { error: 'Invalid JSON.', status: 400 };
  }
}

async function authenticateOwner(request, { sessions, stores, repository, now }) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) };
  const users = await stores.readStore('users');
  if (!Array.isArray(users)) return { response: json({ error: 'Worker authentication store is unavailable.' }, 503) };
  const session = await sessions.get(token);
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) {
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  const actor = users.find((user) => user?.id === session.userId && user.active === true);
  if (!actor) {
    await sessions.revoke(token);
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  if (!(actor.isOwner === true || actor.isOwner === 'true') || !UUID.test(String(actor.id || ''))) {
    return { response: json({ error: 'Only the active workspace owner can manage billing.' }, 403) };
  }
  try {
    await repository.assertOwner({ actorId: actor.id });
  } catch (error) {
    const status = [400, 401, 403, 404].includes(Number(error?.status)) ? 403 : 503;
    return { response: json({ error: 'Current workspace owner membership could not be verified.', code: 'BILLING_OWNER_AUTHORIZATION_UNAVAILABLE' }, status) };
  }
  return { actor };
}

function validIdempotencyKey(value) {
  return typeof value === 'string' && /^[A-Za-z0-9._:-]{8,128}$/.test(value);
}

async function createCheckout(request, {
  sessions, stores, repository, provider, tenantId, now, topup = false,
}) {
  const url = new URL(request.url);
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  if (!sameOrigin(request, url)) return json({ error: 'A same-origin request is required.' }, 403);
  if (!provider?.ready || provider.mode !== 'sandbox') {
    return json({ error: 'Cashfree sandbox is not explicitly configured.', code: 'CASHFREE_NOT_CONFIGURED' }, 503);
  }
  const auth = await authenticateOwner(request, { sessions, stores, repository, now });
  if (auth.response) return auth.response;
  const parsed = await readJson(request, MAX_CHECKOUT_BODY);
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const input = parsed.value;
  if (input.tenantId !== undefined || input.amount !== undefined || input.amountPaise !== undefined
    || input.price !== undefined || input.credits !== undefined || input.orderId !== undefined) {
    return json({ error: 'Tenant, amount, credits and order identifiers are server-derived.' }, 400);
  }
  const idempotencyKey = typeof input.idempotencyKey === 'string' ? input.idempotencyKey.trim() : '';
  const customerPhone = typeof input.customerPhone === 'string' ? input.customerPhone.trim() : '';
  if (!validIdempotencyKey(idempotencyKey) || !/^\d{8,15}$/.test(customerPhone)) {
    return json({ error: 'A valid idempotency key and customer phone are required.' }, 400);
  }

  let intent;
  try {
    if (topup) {
      const packageVersionId = typeof input.packageVersionId === 'string' ? input.packageVersionId.trim() : '';
      if (!UUID.test(packageVersionId)) return json({ error: 'Select a published AI credit package.' }, 400);
      intent = await repository.createAiTopupIntent({
        actorId: auth.actor.id,
        packageVersionId,
        idempotencyKey,
      });
    } else {
      const planVersionId = typeof input.planVersionId === 'string' ? input.planVersionId.trim() : '';
      const billingInterval = typeof input.billingInterval === 'string' ? input.billingInterval : '';
      if (!UUID.test(planVersionId) || !['monthly', 'annual'].includes(billingInterval)) {
        return json({ error: 'Select a published plan version and billing interval.' }, 400);
      }
      intent = await repository.createSubscriptionOrderIntent({
        actorId: auth.actor.id,
        planVersionId,
        billingInterval,
        idempotencyKey,
      });
    }
  } catch {
    return json({ error: 'A published billing option is unavailable or the checkout intent could not be created.', code: 'BILLING_INTENT_UNAVAILABLE' }, 503);
  }

  if (!intent || intent.ok !== true || !/^rco_[0-9a-f-]{36}$/i.test(String(intent.orderId || ''))
    || !Number.isSafeInteger(Number(intent.amountPaise)) || Number(intent.amountPaise) <= 0
    || intent.currency !== 'INR') {
    return json({ error: 'Billing intent response is invalid.', code: 'BILLING_INTENT_INVALID' }, 503);
  }

  let providerOrder;
  try {
    providerOrder = await provider.createOrder({
      orderId: intent.orderId,
      amountPaise: Number(intent.amountPaise),
      customerId: tenantId,
      customerName: typeof auth.actor.name === 'string' ? auth.actor.name : '',
      customerEmail: typeof auth.actor.email === 'string' ? auth.actor.email : '',
      customerPhone,
      returnUrl: url.origin + '/?order_id={order_id}',
      notifyUrl: url.origin + WEBHOOK_PATH,
    });
  } catch (error) {
    const status = Number(error?.status) === 400 ? 400 : 502;
    return json({ error: 'Cashfree sandbox could not create the order. Retry with the same idempotency key.', code: error?.code || 'CASHFREE_ORDER_FAILED' }, status);
  }

  try {
    const attached = topup
      ? await repository.attachAiTopupProviderOrder({
        actorId: auth.actor.id,
        orderId: intent.orderId,
        providerOrderId: providerOrder.providerOrderId,
      })
      : await repository.attachSubscriptionProviderOrder({
        actorId: auth.actor.id,
        orderId: intent.orderId,
        providerOrderId: providerOrder.providerOrderId,
      });
    if (!attached || attached.ok !== true) throw new Error('Provider order attachment was not confirmed.');
  } catch {
    return json({ error: 'Cashfree order was created but could not be attached to the billing intent. Retry with the same idempotency key.', code: 'CASHFREE_ORDER_ATTACH_UNCONFIRMED' }, 503);
  }

  return json({
    ok: true,
    duplicate: intent.duplicate === true,
    orderId: intent.orderId,
    paymentSessionId: providerOrder.paymentSessionId,
    amountPaise: Number(intent.amountPaise),
    currency: 'INR',
    mode: 'sandbox',
    ...(topup ? { credits: Number(intent.credits), validityDays: Number(intent.validityDays) } : {}),
  }, intent.duplicate === true ? 200 : 201);
}

function normalizeEventType(event) {
  const direct = typeof event?.type === 'string' ? event.type : '';
  if (EVENT_TYPES.has(direct)) return direct;
  const status = String(event?.data?.payment?.payment_status || '').toUpperCase();
  if (status === 'SUCCESS') return 'PAYMENT_SUCCESS';
  if (status === 'FAILED') return 'PAYMENT_FAILED';
  if (status === 'USER_DROPPED') return 'PAYMENT_USER_DROPPED';
  return '';
}

async function handleWebhook(request, { repository, provider }) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  if (!provider?.ready || provider.mode !== 'sandbox') {
    return json({ error: 'Cashfree sandbox webhook verification is not configured.', code: 'CASHFREE_NOT_CONFIGURED' }, 503);
  }
  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_WEBHOOK_BODY) return json({ error: 'Webhook is too large.' }, 413);
  if (!(await provider.verifyWebhook(request.headers, rawBody))) {
    return json({ error: 'Invalid Cashfree webhook signature.' }, 401);
  }

  let event;
  try { event = JSON.parse(rawBody); }
  catch { return json({ error: 'Invalid webhook JSON.' }, 400); }

  const eventType = normalizeEventType(event);
  const orderId = String(event?.data?.order?.order_id || event?.data?.order_id || '').trim();
  const payment = event?.data?.payment;
  const paymentId = String(payment?.cf_payment_id ?? payment?.payment_id ?? '').trim();
  const amount = Number(payment?.payment_amount);
  const currency = String(payment?.payment_currency || '').trim();
  const amountPaise = Math.round(amount * 100);
  if (!EVENT_TYPES.has(eventType) || !/^rco_[0-9a-f-]{36}$/i.test(orderId)
    || !paymentId || paymentId.length > 128 || !Number.isFinite(amount)
    || !Number.isSafeInteger(amountPaise) || Math.abs(amount * 100 - amountPaise) > 0.000001
    || currency !== 'INR') {
    return json({ error: 'Cashfree payment event is incomplete or invalid.' }, 400);
  }
  if (eventType === 'PAYMENT_SUCCESS' && String(payment?.payment_status || '').toUpperCase() !== 'SUCCESS') {
    return json({ error: 'Cashfree success event does not contain a successful payment.' }, 400);
  }

  let resolved;
  try { resolved = await repository.resolveWebhookOrder({ orderId }); }
  catch { return json({ error: 'Cashfree order reconciliation is temporarily unavailable.' }, 503); }
  if (!resolved?.found) return json({ ok: true, ignored: true });

  const providerOrderId = event?.data?.order?.cf_order_id;
  if (providerOrderId != null && resolved.providerOrderId != null
    && String(providerOrderId) !== String(resolved.providerOrderId)) {
    return json({ error: 'Cashfree provider order reference does not match the stored intent.' }, 409);
  }
  if (resolved.amountPaise !== amountPaise || resolved.currency !== currency) {
    return json({ error: 'Cashfree payment amount does not match the stored intent.' }, 409);
  }

  const payloadSha256 = await provider.sha256Hex(rawBody);
  const providerEventKey = 'cashfree:' + paymentId + ':' + eventType;
  try {
    const args = {
      tenantId: resolved.tenantId,
      orderId,
      providerEventKey,
      eventType,
      paymentId,
      amountPaise,
      currency,
      payloadSha256,
    };
    const result = resolved.orderKind === 'ai_credit_topup'
      ? await repository.applyAiTopupPaymentEvent(args)
      : await repository.applyPaymentEvent(args);
    if (!result || result.ok !== true) throw new Error('Cashfree payment reconciliation was not confirmed.');
    return json({
      ok: true,
      duplicate: result.duplicate === true,
      outcome: String(result.outcome || ''),
    });
  } catch {
    return json({ error: 'Cashfree payment reconciliation is temporarily unavailable.' }, 503);
  }
}

export async function handleCashfreeBillingRoute(request, {
  sessions,
  stores,
  repository,
  provider,
  tenantId,
  now = () => Date.now(),
} = {}) {
  const path = new URL(request.url).pathname;
  if (path === WEBHOOK_PATH) return handleWebhook(request, { repository, provider });
  if (path === CHECKOUT_PATH) {
    return createCheckout(request, { sessions, stores, repository, provider, tenantId, now });
  }
  if (path === TOPUP_PATH) {
    return createCheckout(request, { sessions, stores, repository, provider, tenantId, now, topup: true });
  }
  return null;
}
