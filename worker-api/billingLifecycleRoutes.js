const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function publicSubscription(snapshot) {
  const value = snapshot?.subscription;
  if (!value || typeof value !== 'object') return null;
  return {
    planCode: value.planCode,
    planVersion: value.planVersion,
    status: value.status,
    billingInterval: value.billingInterval,
    trialUsed: value.trialUsed,
    trialStartedAt: value.trialStartedAt,
    trialEndsAt: value.trialEndsAt,
    currentPeriodStart: value.currentPeriodStart,
    currentPeriodEnd: value.currentPeriodEnd,
    cancelAtPeriodEnd: value.cancelAtPeriodEnd,
    cancelledAt: value.cancelledAt,
    graceUntil: value.graceUntil,
    version: value.version,
  };
}

function cookieValue(request, name) {
  const item = String(request.headers.get('cookie') || '').split(';').map((part) => part.trim()).find((part) => part.startsWith(name + '='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

async function authenticate(request, sessions, stores, now) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) };
  const users = await stores.readStore('users');
  if (!Array.isArray(users)) return { response: json({ error: 'Worker authentication store is unavailable.', code: 'BILLING_AUTH_STORE_UNAVAILABLE' }, 503) };
  const session = await sessions.get(token);
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) return { response: json({ error: 'Sign in required.' }, 401) };
  const actor = users.find((user) => user?.id === session.userId && user.active === true);
  if (!actor) {
    await sessions.revoke(token);
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  return { actor };
}

async function readJson(request) {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > 16_384) return { error: 'Request is too large.', status: 413 };
  try {
    const value = raw ? JSON.parse(raw) : {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'Request body must be a JSON object.', status: 400 };
    return { value };
  } catch { return { error: 'Invalid JSON.', status: 400 }; }
}

function sameOrigin(request, url) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try { return new URL(origin).origin === url.origin; } catch { return false; }
}

export async function handleBillingLifecycleRoute(request, { sessions, stores, billing, now = () => Date.now() } = {}) {
  const url = new URL(request.url);
  const isAiUsage = url.pathname === '/api/ai/usage';
  const isEntitlements = url.pathname === '/api/billing/entitlements';
  const isSubscription = url.pathname === '/api/billing/subscription';
  const isLedger = url.pathname === '/api/billing/ai-ledger';
  if (!isAiUsage && !isEntitlements && !isSubscription && !isLedger) return null;
  if (!sameOrigin(request, url)) return json({ error: 'Origin is not allowed.' }, 403);
  if (!sessions || !stores || !billing || typeof billing.getSnapshot !== 'function') {
    return json({ error: 'Worker-native durable billing is not configured.', code: 'BILLING_WORKER_NOT_CONFIGURED' }, 503);
  }
  let auth;
  try { auth = await authenticate(request, sessions, stores, now); }
  catch { return json({ error: 'Billing access could not be verified. Try again.' }, 503); }
  if (auth.response) return auth.response;
  const actor = auth.actor;

  if (isAiUsage) {
    if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET' });
    try {
      if (typeof billing.getAiCreditSnapshot !== 'function') {
        return json({ error: 'Durable AI entitlement metering is unavailable.' }, 503);
      }
      const month = new Date(now()).toISOString().slice(0, 7);
      const snapshot = await billing.getAiCreditSnapshot(month);
      if (!snapshot.ready) return json({
        error: 'A durable AI entitlement snapshot is not available.',
        code: snapshot.reason || 'AI_ENTITLEMENT_UNAVAILABLE',
      }, 503);
      const remaining = snapshot.includedCredits === null || !snapshot.enforcementEnabled
        ? null
        : Math.max(0, snapshot.includedCredits - snapshot.usedCredits);
      return json({
        source: 'durable',
        month,
        planId: snapshot.planId,
        planVersion: snapshot.planVersion,
        entitlementSnapshotId: snapshot.snapshotId,
        enforcementEnabled: snapshot.enforcementEnabled,
        includedCredits: snapshot.includedCredits,
        usedCredits: snapshot.usedCredits,
        remainingCredits: remaining,
        supportedBuckets: ['included'],
        pendingBuckets: ['purchased', 'admin'],
      });
    } catch {
      return json({ error: 'Durable AI usage could not be loaded. Try again.' }, 503);
    }
  }

  if (isEntitlements || (isSubscription && request.method === 'GET')) {
    if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET' });
    try {
      const snapshot = await billing.getSnapshot();
      if (!snapshot.ready) return json({
        error: 'A durable plan-versioned subscription snapshot is not available.',
        code: snapshot.reason || 'BILLING_SNAPSHOT_UNAVAILABLE',
      }, 503);
      return json({
        subscription: snapshot.subscription,
        plan: snapshot.plan,
        entitlements: snapshot.snapshot.entitlements,
        entitlementSnapshot: {
          id: snapshot.snapshot.id,
          planCode: snapshot.snapshot.planCode,
          planVersion: snapshot.snapshot.planVersion,
          includedAiCredits: snapshot.snapshot.includedAiCredits,
          enforcementEnabled: snapshot.snapshot.enforcementEnabled,
          effectiveAt: snapshot.snapshot.effectiveAt,
        },
        source: 'durable',
      });
    } catch { return json({ error: 'Durable billing snapshot could not be loaded. Try again.' }, 503); }
  }

  if (isLedger) {
    if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET' });
    if (actor.isOwner !== true) return json({ error: 'Only the workspace owner can view AI credit ledger entries.' }, 403);
    try {
      const rawLimit = Number(url.searchParams.get('limit') || 50);
      const entries = await billing.listLedger(Number.isSafeInteger(rawLimit) ? rawLimit : 50);
      return json({ entries, totalReturned: entries.length, source: 'durable_append_only_ledger' });
    } catch { return json({ error: 'AI credit ledger could not be loaded. Try again.' }, 503); }
  }

  if (isSubscription && request.method === 'POST') {
    if (actor.isOwner !== true) return json({ error: 'Only the workspace owner can manage the subscription.' }, 403);
    const idempotencyKey = String(request.headers.get('idempotency-key') || '').trim();
    if (!idempotencyKey || idempotencyKey.length > 128) return json({ error: 'A valid Idempotency-Key header is required.' }, 400);
    const parsed = await readJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const action = String(parsed.value.action || '');
    try {
      let result;
      if (action === 'start_trial') {
        const planCode = String(parsed.value.planCode || '');
        const planVersion = Number(parsed.value.planVersion);
        if (!/^[a-z][a-z0-9_-]{1,31}$/.test(planCode) || !Number.isSafeInteger(planVersion) || planVersion < 1) {
          return json({ error: 'A valid versioned trial plan is required.' }, 400);
        }
        if (typeof billing.startTrial !== 'function') return json({ error: 'Durable trial lifecycle is unavailable.' }, 503);
        result = await billing.startTrial({ planCode, planVersion, actorId: actor.id, idempotencyKey });
      } else if (action === 'switch_to_free') {
        if (typeof billing.switchToFree !== 'function') return json({ error: 'Durable free-plan transition is unavailable.' }, 503);
        result = await billing.switchToFree({ actorId: actor.id, idempotencyKey });
      } else if (action === 'cancel_at_period_end') {
        if (typeof billing.cancelAtPeriodEnd !== 'function') return json({ error: 'Durable cancellation is unavailable.' }, 503);
        result = await billing.cancelAtPeriodEnd({ actorId: actor.id, idempotencyKey });
      } else {
        return json({ error: 'Unsupported subscription action.' }, 400);
      }
      if (!result?.ok) return json({ error: 'Subscription transition was not approved.', code: result?.code || 'SUBSCRIPTION_TRANSITION_REJECTED' }, 409);
      let snapshot = null;
      try { snapshot = await billing.getSnapshot(); } catch {}
      return json({
        ok: true,
        action,
        duplicate: result.duplicate === true,
        subscription: snapshot?.ready ? publicSubscription(snapshot) : null,
        entitlementSnapshot: snapshot?.ready ? {
          id: snapshot.snapshot.id,
          planCode: snapshot.snapshot.planCode,
          planVersion: snapshot.snapshot.planVersion,
          includedAiCredits: snapshot.snapshot.includedAiCredits,
          enforcementEnabled: snapshot.snapshot.enforcementEnabled,
          effectiveAt: snapshot.snapshot.effectiveAt,
        } : null,
        source: 'durable',
      }, result.duplicate ? 200 : 202);
    } catch { return json({ error: 'Durable subscription transition could not be confirmed. Try again with the same idempotency key.' }, 503); }
  }

  if (isSubscription) return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET, POST' });
  return null;
}
