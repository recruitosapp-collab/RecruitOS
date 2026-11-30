import { validateCashfreeWebhookEvent } from '../shared/cashfreeWebhook.js'

const CHECKOUT_PATH = '/api/billing/cashfree/checkout';
const TOPUP_PATH = '/api/billing/cashfree/ai-topups';
const VERIFY_PATH = '/api/billing/cashfree/verify';
const WEBHOOK_PATH = '/api/billing/cashfree/webhook';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_CHECKOUT_BODY = 16_000;
const MAX_WEBHOOK_BODY = 128_000;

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

async function readBodyText(request, maxBytes) {
  const declaredLength = request.headers.get('content-length');
  if (declaredLength !== null) {
    const normalizedLength = declaredLength.trim();
    if (!/^\d+$/.test(normalizedLength)) return { error: 'Invalid Content-Length.', status: 400 };
    if (Number(normalizedLength) > maxBytes) return { error: 'Request is too large.', status: 413 };
  }

  const reader = request.body?.getReader();
  if (!reader) return { text: '' };
  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        try { await reader.cancel(); } catch {}
        return { error: 'Request is too large.', status: 413 };
      }
      chunks.push(value);
    }
  } catch {
    return { error: 'Request body could not be read.', status: 400 };
  } finally {
    try { reader.releaseLock(); } catch {}
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return { error: 'Request body must be valid UTF-8.', status: 400 };
  }
}

async function readJson(request, maxBytes) {
  const body = await readBodyText(request, maxBytes);
  if (body.error) return body;
  try {
    const value = body.text ? JSON.parse(body.text) : {};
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
  const session = await sessions.get(token);
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) {
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  const users = await stores.readStore('users');
  if (!Array.isArray(users)) return { response: json({ error: 'Worker authentication store is unavailable.' }, 503) };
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

function amountToPaise(value) {
  const amount = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const scaled = amount * 100;
  const paise = Math.round(scaled);
  if (!Number.isSafeInteger(paise) || Math.abs(scaled - paise) > 0.000001) return null;
  return paise;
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

async function verifyCheckout(request, {
  sessions, stores, repository, provider, tenantId, now,
}) {
  const url = new URL(request.url);
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  if (!sameOrigin(request, url)) return json({ error: 'A same-origin request is required.' }, 403);
  const auth = await authenticateOwner(request, { sessions, stores, repository, now });
  if (auth.response) return auth.response;
  const parsed = await readJson(request, MAX_CHECKOUT_BODY);
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const input = parsed.value;
  if (Object.keys(input).some((key) => key !== 'orderId')) {
    return json({ error: 'Only the server-issued order ID may be supplied for verification.' }, 400);
  }
  const orderId = typeof input.orderId === 'string' ? input.orderId.trim() : '';
  if (!/^rco_[0-9a-f-]{36}$/i.test(orderId)) {
    return json({ error: 'Cashfree order ID is invalid.' }, 400);
  }
  if (!UUID.test(String(tenantId || ''))) {
    return json({ error: 'Preview tenant binding is unavailable.', code: 'BILLING_TENANT_UNAVAILABLE' }, 503);
  }

  let resolved;
  try {
    resolved = await repository.resolveWebhookOrder({ orderId });
  } catch {
    return json({ error: 'Cashfree order ownership could not be verified.', code: 'BILLING_ORDER_LOOKUP_UNAVAILABLE' }, 503);
  }
  if (!resolved?.found || resolved.orderId !== orderId
    || String(resolved.tenantId || '').toLowerCase() !== String(tenantId).toLowerCase()
    || (resolved.orderKind && resolved.orderKind !== 'subscription')) {
    return json({ error: 'Cashfree order was not found for this workspace.' }, 404);
  }
  const expectedAmountPaise = Number(resolved.amountPaise);
  if (!Number.isSafeInteger(expectedAmountPaise) || expectedAmountPaise <= 0 || resolved.currency !== 'INR') {
    return json({ error: 'Stored billing intent is invalid.', code: 'BILLING_INTENT_INVALID' }, 503);
  }
  if (resolved.status === 'paid') {
    return json({ ok: true, paid: true, alreadyPaid: true, paymentStatus: 'SUCCESS' });
  }
  if (!provider?.ready || provider.mode !== 'sandbox' || typeof provider.getPaymentsForOrder !== 'function') {
    return json({ error: 'Cashfree sandbox payment verification is not configured.', code: 'CASHFREE_NOT_CONFIGURED' }, 503);
  }

  let payments;
  try {
    payments = await provider.getPaymentsForOrder({ orderId });
  } catch {
    return json({
      error: 'Cashfree sandbox payment status is temporarily unavailable.',
      code: 'CASHFREE_PAYMENT_LOOKUP_FAILED',
    }, 502);
  }
  if (!Array.isArray(payments) || payments.length > 100) {
    return json({ error: 'Cashfree payment response is invalid.', code: 'CASHFREE_PAYMENTS_RESPONSE_INVALID' }, 502);
  }

  const matching = payments.filter((payment) => payment && typeof payment === 'object'
    && payment.entity === 'payment' && payment.order_id === orderId);
  if (!matching.length) return json({ ok: true, paid: false, paymentStatus: 'PENDING' });

  const successful = matching.filter((payment) => payment.payment_status === 'SUCCESS');
  if (successful.length > 1) {
    return json({ error: 'Multiple successful payments require manual reconciliation.', code: 'CASHFREE_MULTIPLE_SUCCESS_PAYMENTS' }, 409);
  }
  if (!successful.length) {
    const latest = [...matching].sort((left, right) => {
      const leftAt = Date.parse(left.payment_completion_time || left.payment_time || '') || 0;
      const rightAt = Date.parse(right.payment_completion_time || right.payment_time || '') || 0;
      return rightAt - leftAt;
    })[0];
    const knownStatuses = new Set(['PENDING', 'NOT_ATTEMPTED', 'FAILED', 'USER_DROPPED', 'VOID', 'CANCELLED']);
    return json({
      ok: true,
      paid: false,
      paymentStatus: knownStatuses.has(latest.payment_status) ? latest.payment_status : 'PENDING',
    });
  }

  const payment = successful[0];
  const paymentId = String(payment.cf_payment_id || '').trim();
  const orderAmountPaise = amountToPaise(payment.order_amount);
  const paymentAmountPaise = amountToPaise(payment.payment_amount);
  if (!paymentId || paymentId.length > 128 || /[\r\n]/.test(paymentId)
    || (payment.order_currency != null && payment.order_currency !== 'INR') || payment.payment_currency !== 'INR'
    || orderAmountPaise !== expectedAmountPaise || paymentAmountPaise !== expectedAmountPaise) {
    return json({ error: 'Cashfree payment does not match the stored INR order amount.', code: 'CASHFREE_PAYMENT_MISMATCH' }, 409);
  }
  if (payment.is_captured !== true) {
    return json({ ok: true, paid: false, paymentStatus: 'PENDING' });
  }

  let payloadSha256;
  try {
    payloadSha256 = await provider.sha256Hex(JSON.stringify({
      orderId,
      paymentId,
      orderAmountPaise,
      paymentAmountPaise,
      currency: 'INR',
      paymentStatus: 'SUCCESS',
      isCaptured: true,
    }));
  } catch {
    return json({ error: 'Verified payment could not be fingerprinted.', code: 'CASHFREE_PAYMENT_FINGERPRINT_UNAVAILABLE' }, 503);
  }
  if (typeof payloadSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(payloadSha256)) {
    return json({ error: 'Verified payment fingerprint is invalid.', code: 'CASHFREE_PAYMENT_FINGERPRINT_INVALID' }, 503);
  }

  const providerEventKey = 'cashfree-verify:' + paymentId + ':PAYMENT_SUCCESS';
  if (providerEventKey.length > 160) {
    return json({ error: 'Cashfree payment reference is invalid.' }, 502);
  }
  let applied;
  try {
    applied = await repository.applyPaymentEvent({
      tenantId: resolved.tenantId,
      orderId,
      providerEventKey,
      eventType: 'PAYMENT_SUCCESS',
      paymentId,
      amountPaise: expectedAmountPaise,
      currency: 'INR',
      payloadSha256,
    });
  } catch {
    return json({ error: 'Verified payment could not be persisted safely.', code: 'PAYMENT_RECONCILIATION_UNAVAILABLE' }, 503);
  }
  if (!applied || applied.ok !== true || applied.orderStatus !== 'paid') {
    return json({ error: 'Payment reconciliation was not confirmed.', code: 'PAYMENT_RECONCILIATION_UNCONFIRMED' }, 503);
  }
  return json({
    ok: true,
    paid: true,
    alreadyPaid: applied.duplicate === true || applied.outcome === 'ignored',
    paymentStatus: 'SUCCESS',
    outcome: String(applied.outcome || ''),
  });
}

async function handleWebhook(request, { repository, provider }) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  if (!provider?.ready || provider.mode !== 'sandbox') {
    return json({ error: 'Cashfree sandbox webhook verification is not configured.', code: 'CASHFREE_NOT_CONFIGURED' }, 503);
  }
  const body = await readBodyText(request, MAX_WEBHOOK_BODY);
  if (body.error) return json({ error: body.error === 'Request is too large.' ? 'Webhook is too large.' : body.error }, body.status);
  const rawBody = body.text;
  let signatureValid;
  try {
    signatureValid = await provider.verifyWebhook(request.headers, rawBody);
  } catch {
    return json({
      error: 'Cashfree webhook signature verification is temporarily unavailable.',
      code: 'CASHFREE_SIGNATURE_VERIFICATION_UNAVAILABLE',
    }, 503);
  }
  if (signatureValid !== true) {
    return json({ error: 'Invalid Cashfree webhook signature.' }, 401);
  }

  let event;
  try { event = JSON.parse(rawBody); }
  catch { return json({ error: 'Invalid webhook JSON.' }, 400); }

  const validation = validateCashfreeWebhookEvent(event);
  if (!validation.ok) return json({ error: validation.error }, 400);
  const { eventType, orderId, paymentId, amountPaise, currency } = validation;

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

  let payloadSha256;
  try {
    payloadSha256 = await provider.sha256Hex(rawBody);
  } catch {
    return json({
      error: 'Cashfree webhook could not be fingerprinted for idempotent processing.',
      code: 'CASHFREE_WEBHOOK_FINGERPRINT_UNAVAILABLE',
    }, 503);
  }
  if (typeof payloadSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(payloadSha256)) {
    return json({
      error: 'Cashfree webhook fingerprint is invalid.',
      code: 'CASHFREE_WEBHOOK_FINGERPRINT_INVALID',
    }, 503);
  }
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
  if (path === VERIFY_PATH) return verifyCheckout(request, { sessions, stores, repository, provider, tenantId, now });
  if (path === WEBHOOK_PATH) return handleWebhook(request, { repository, provider });
  if (path === CHECKOUT_PATH) {
    return createCheckout(request, { sessions, stores, repository, provider, tenantId, now });
  }
  if (path === TOPUP_PATH) {
    return createCheckout(request, { sessions, stores, repository, provider, tenantId, now, topup: true });
  }
  return null;
}
