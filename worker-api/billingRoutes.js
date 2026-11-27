const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_WEBHOOK_BYTES = 65_536;

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function cookieValue(request, name) {
  const cookies = String(request.headers.get('cookie') || '').split(';');
  const item = cookies.map((part) => part.trim()).find((part) => part.startsWith(name + '='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

async function authenticate(request, sessions, stores, now) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) };
  let users;
  try { users = await stores.readStore('users'); }
  catch { return { response: json({ error: 'Workspace authentication is unavailable.' }, 503) }; }
  if (!Array.isArray(users)) return { response: json({ error: 'Workspace authentication is unavailable.' }, 503) };
  let session;
  try { session = await sessions.get(token); }
  catch { return { response: json({ error: 'Session verification is unavailable.' }, 503) }; }
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) {
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  const actor = users.find((user) => user?.id === session.userId && user.active === true);
  if (!actor) {
    try { await sessions.revoke(token); } catch {}
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  return { actor };
}

async function readJson(request, maxBytes = 16_384) {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > maxBytes) return { error: 'Request is too large.', status: 413 };
  try {
    const value = raw ? JSON.parse(raw) : {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'Request body must be a JSON object.', status: 400 };
    return { value };
  } catch { return { error: 'Invalid JSON.', status: 400 }; }
}

function idempotencyKey(request, body) {
  const header = String(request.headers.get('idempotency-key') || '').trim();
  const value = typeof body?.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
  if (header && value && header !== value) return '';
  const key = header || value;
  return UUID_PATTERN.test(key) ? key : '';
}

function amountToPaise(value) {
  const raw = typeof value === 'number' && Number.isFinite(value) ? String(value)
    : typeof value === 'string' ? value.trim() : '';
  const match = /^(0|[1-9]\d{0,10})(?:\.(\d{1,2}))?$/.exec(raw);
  if (!match) return null;
  const paise = BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2, '0') || '0');
  return paise <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(paise) : null;
}

async function handleCashfreeWebhook(request, { billing, cashfree }) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  if (!cashfree?.webhookReady || typeof cashfree.verifyWebhook !== 'function'
    || typeof cashfree.hashWebhook !== 'function') {
    return json({ error: 'Cashfree sandbox webhook verification is not configured.', code: 'CASHFREE_SANDBOX_NOT_READY' }, 503);
  }

  let rawBody;
  try { rawBody = await request.text(); }
  catch { return json({ error: 'Webhook body could not be read.' }, 400); }
  if (new TextEncoder().encode(rawBody).byteLength > MAX_WEBHOOK_BYTES) return json({ error: 'Webhook body is too large.' }, 413);

  const signature = request.headers.get('x-webhook-signature') || '';
  const timestamp = request.headers.get('x-webhook-timestamp') || '';
  let verified = false;
  try { verified = await cashfree.verifyWebhook({ signature, timestamp, rawBody }); } catch {}
  if (!verified) return json({ error: 'Cashfree webhook signature is invalid.' }, 401);

  let payload;
  try { payload = JSON.parse(rawBody); } catch { return json({ error: 'Cashfree webhook JSON is invalid.' }, 400); }
  const data = payload?.data || {};
  const order = data.order || {};
  const payment = data.payment || {};
  const orderId = typeof order.order_id === 'string' ? order.order_id.trim() : '';
  const providerType = String(payload?.type || payload?.event_type || '').trim().toUpperCase();
  const paymentStatus = String(payment.payment_status || '').trim().toUpperCase();
  if (!/^[A-Za-z0-9_-]{3,45}$/.test(orderId)) return json({ error: 'Cashfree order reference is invalid.' }, 400);

  if (providerType.includes('REFUND') || providerType.includes('CHARGEBACK')) {
    return json({ received: true, ignored: true, code: 'CASHFREE_REFUND_RECONCILIATION_REQUIRED' }, 202);
  }
  let eventType;
  if (paymentStatus === 'SUCCESS' || providerType.includes('PAYMENT_SUCCESS')) eventType = 'PAYMENT_SUCCESS';
  else if (paymentStatus === 'FAILED' || paymentStatus === 'USER_DROPPED' || providerType.includes('PAYMENT_FAILED')) eventType = 'PAYMENT_FAILED';
  else return json({ received: true, ignored: true }, 202);

  const amountSource = eventType === 'PAYMENT_SUCCESS' ? payment.payment_amount : (payment.payment_amount ?? order.order_amount);
  const currencySource = eventType === 'PAYMENT_SUCCESS' ? payment.payment_currency : (payment.payment_currency || order.order_currency);
  const amountPaise = amountToPaise(amountSource);
  const currency = String(currencySource || '').trim().toUpperCase();
  const paymentReference = String(payment.cf_payment_id || payment.payment_id || '').trim() || null;
  if (amountPaise === null || amountPaise <= 0 || currency !== 'INR') {
    return json({ error: 'Cashfree webhook amount or currency is invalid.' }, 400);
  }
  if (eventType === 'PAYMENT_SUCCESS' && !paymentReference) {
    return json({ error: 'Cashfree successful payment reference is missing.' }, 400);
  }

  const eventTime = String(payload?.event_time || payment.payment_time || '').trim();
  const providerEventId = String(payload?.event_id || payload?.cf_event_id || request.headers.get('x-webhook-id') || '').trim();
  let payloadSha256;
  let eventKey;
  try {
    payloadSha256 = await cashfree.hashWebhook(rawBody);
    eventKey = providerEventId || await cashfree.hashWebhook([orderId, providerType, paymentReference || '', eventTime].join('|'));
  } catch {
    return json({ error: 'Cashfree webhook integrity could not be verified.' }, 503);
  }
  if (!eventKey || eventKey.length > 128) return json({ error: 'Cashfree webhook event identity is invalid.' }, 400);

  try {
    const result = await billing.applyCashfreeWebhook({
      eventKey,
      eventType,
      orderId,
      paymentStatus: eventType === 'PAYMENT_SUCCESS' ? 'SUCCESS' : eventType === 'PAYMENT_FAILED' ? 'FAILED' : 'REFUNDED',
      paymentReference,
      amountPaise,
      currency,
      payloadSha256,
      signatureVerified: true,
    });
    return json({ received: true, applied: result?.applied === true, duplicate: result?.duplicate === true });
  } catch {
    return json({ error: 'Cashfree webhook could not be reconciled. Retry safely.', code: 'CASHFREE_RECONCILIATION_PENDING' }, 503);
  }
}

/** Durable Worker-native billing APIs. No JSON settings writes or isolate-local queues. */
export async function handleBillingRoute(request, {
  sessions, stores, billing, cashfree, now = () => Date.now(),
} = {}) {
  const url = new URL(request.url);
  const webhookPath = url.pathname === '/api/billing/cashfree/webhook';
  const supported = new Set([
    '/api/billing/entitlements',
    '/api/billing/subscription',
    '/api/billing/ai-ledger',
    '/api/billing/ai-credit/refund',
    '/api/billing/ai-credit/adjust',
    '/api/billing/cashfree/webhook',
  ]);
  if (!supported.has(url.pathname)) return null;
  if (!billing) return json({ error: 'Durable billing repository is unavailable.' }, 503);
  if (webhookPath) return handleCashfreeWebhook(request, { billing, cashfree });

  const origin = request.headers.get('origin');
  if (origin) {
    try { if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403); }
    catch { return json({ error: 'Origin is not allowed.' }, 403); }
  }

  let auth;
  try { auth = await authenticate(request, sessions, stores, now); }
  catch { return json({ error: 'Billing access could not be verified.' }, 503); }
  if (auth.response) return auth.response;
  const actor = auth.actor;

  if (request.method === 'GET' && (url.pathname === '/api/billing/entitlements' || url.pathname === '/api/billing/subscription')) {
    try {
      const snapshot = await billing.getSnapshot({ actorId: actor.id });
      if (!snapshot || snapshot.source !== 'durable' || snapshot.available !== true) {
        return json({ error: 'Published plan-versioned billing data is unavailable.', code: 'BILLING_SNAPSHOT_UNAVAILABLE' }, 503);
      }
      return json(snapshot);
    } catch { return json({ error: 'Billing snapshot could not be loaded.' }, 503); }
  }

  if (request.method === 'GET' && url.pathname === '/api/billing/ai-ledger') {
    if (actor.isOwner !== true) return json({ error: 'Only the workspace owner can view AI credit ledger entries.' }, 403);
    try {
      const entries = await stores.readAiCreditLedger();
      const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit')) || 50));
      return json({ entries: entries.slice(-limit).reverse(), totalEntries: entries.length });
    } catch { return json({ error: 'AI credit ledger is unavailable.' }, 503); }
  }

  if (request.method === 'POST' && url.pathname === '/api/billing/subscription') {
    if (actor.isOwner !== true) return json({ error: 'Only the workspace owner can manage the subscription.' }, 403);
    const parsed = await readJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const key = idempotencyKey(request, parsed.value);
    if (!key) return json({ error: 'A UUID idempotency key is required.' }, 400);
    const action = String(parsed.value.action || '');
    try {
      if (action === 'start_trial') {
        const planVersionId = String(parsed.value.planVersionId || '').trim();
        if (!UUID_PATTERN.test(planVersionId)) return json({ error: 'A published plan version is required.' }, 400);
        const result = await billing.startTrial({ actorId: actor.id, planVersionId, idempotencyKey: key });
        return json(result, result?.created ? 201 : 200);
      }
      if (action === 'cancel') {
        const result = await billing.cancelSubscription({ actorId: actor.id, atPeriodEnd: parsed.value.atPeriodEnd !== false, idempotencyKey: key });
        return json(result);
      }
      if (action === 'switch_to_free') {
        const result = await billing.switchToFree({ actorId: actor.id, idempotencyKey: key });
        return json(result);
      }
      if (action === 'checkout') {
        if (!cashfree?.ready || typeof cashfree.createOrder !== 'function') {
          return json({ error: 'Cashfree sandbox is not configured; no payment order was created.', code: 'CASHFREE_SANDBOX_NOT_READY' }, 503);
        }
        const planVersionId = String(parsed.value.planVersionId || '').trim();
        const billingInterval = String(parsed.value.billingInterval || '');
        if (!UUID_PATTERN.test(planVersionId) || !['monthly', 'annual'].includes(billingInterval)) {
          return json({ error: 'A published plan version and billing interval are required.' }, 400);
        }
        const phone = typeof actor.phone === 'string' ? actor.phone : '';
        if (!phone) return json({ error: 'An owner contact phone is required for Cashfree checkout.' }, 400);
        const order = await billing.prepareCashfreeOrder({ actorId: actor.id, planVersionId, billingInterval, idempotencyKey: key });
        if (!order || typeof order.orderId !== 'string' || !Number.isSafeInteger(order.totalPaise)
          || order.totalPaise <= 0 || !Number.isFinite(Number(order.amountInr))) {
          return json({ error: 'The durable billing order could not be prepared.' }, 503);
        }
        if (order.status === 'paid') {
          return json({ ok: true, alreadyPaid: true, orderId: order.orderId }, 200);
        }
        if (['failed', 'expired', 'refunded'].includes(order.status)) {
          return json({ error: 'This billing order is no longer payable.', code: 'BILLING_ORDER_NOT_PAYABLE' }, 409);
        }
        if (order.status === 'created' && typeof order.paymentSessionId === 'string' && order.paymentSessionId) {
          return json({
            ok: true, orderId: order.orderId, paymentSessionId: order.paymentSessionId,
            amountInr: Number(order.amountInr), currency: 'INR', checkoutMode: 'cashfree-sandbox',
            duplicate: true,
          }, 200);
        }
        let providerOrder;
        try {
          providerOrder = await cashfree.createOrder({
            orderId: order.orderId,
            amountInr: Number(order.amountInr),
            customerId: actor.id,
            customerName: actor.name || '',
            customerEmail: actor.email || '',
            customerPhone: phone,
            idempotencyKey: key,
          });
        } catch {
          try { await billing.failCashfreeOrder({ orderId: order.orderId, reason: 'Cashfree sandbox order creation failed.' }); } catch {}
          return json({ error: 'Cashfree sandbox order creation failed.', code: 'CASHFREE_ORDER_FAILED' }, 502);
        }
        try {
          await billing.attachCashfreeOrder({
            orderId: order.orderId,
            gatewayOrderId: providerOrder.orderId,
            paymentSessionId: providerOrder.paymentSessionId,
          });
        } catch {
          return json({ error: 'Cashfree order was created but durable attachment is pending reconciliation.', code: 'BILLING_ORDER_RECONCILIATION_PENDING' }, 503);
        }
        return json({
          ok: true,
          orderId: order.orderId,
          paymentSessionId: providerOrder.paymentSessionId,
          amountInr: Number(order.amountInr),
          currency: 'INR',
          checkoutMode: 'cashfree-sandbox',
        }, 201);
      }
      return json({ error: 'Unsupported subscription action.' }, 400);
    } catch { return json({ error: 'Subscription operation could not be confirmed.' }, 503); }
  }

  if (request.method === 'POST' && (url.pathname === '/api/billing/ai-credit/refund' || url.pathname === '/api/billing/ai-credit/adjust')) {
    if (actor.isOwner !== true) return json({ error: 'Only the workspace owner can change AI credits.' }, 403);
    const parsed = await readJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const key = idempotencyKey(request, parsed.value);
    if (!key) return json({ error: 'A UUID idempotency key is required.' }, 400);
    try {
      if (url.pathname.endsWith('/refund')) {
        const result = await billing.refundAiCredit({
          actorId: actor.id,
          generationId: parsed.value.generationId,
          credits: parsed.value.credits ?? 1,
          reason: parsed.value.reason,
          idempotencyKey: key,
        });
        return json(result);
      }
      const result = await billing.adjustAiCredit({
        actorId: actor.id,
        creditsDelta: parsed.value.creditsDelta,
        reason: parsed.value.reason,
        idempotencyKey: key,
      });
      return json(result);
    } catch { return json({ error: 'AI credit operation could not be confirmed.' }, 503); }
  }

  return json({ error: 'Method not allowed.' }, 405);
}
