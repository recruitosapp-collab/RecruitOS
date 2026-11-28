const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_PATTERN = /^[A-Za-z0-9._:-]{8,122}$/;

export function getAiCreditAdjustmentMode(runtime, contract) {
  if (runtime === 'cloudflare-worker') {
    return contract === 'fifo-grant-revoke-v1' ? 'worker' : 'disabled';
  }
  if (runtime === 'node-api') return 'legacy';
  if (runtime === 'loading') return 'loading';
  return 'disabled';
}

export function getAdminCreditGrantOptions(entries) {
  if (!Array.isArray(entries)) return [];
  return entries.filter((entry) => entry
    && entry.bucket === 'admin'
    && entry.type === 'admin_adjustment'
    && Number.isSafeInteger(Number(entry.creditsDelta))
    && Number(entry.creditsDelta) > 0
    && typeof entry.id === 'string'
    && UUID_PATTERN.test(entry.id))
    .map((entry) => ({
      id: entry.id,
      credits: Number(entry.creditsDelta),
      expiresAt: entry.expiresAt || null,
      reason: typeof entry.reason === 'string' ? entry.reason : '',
      createdAt: entry.createdAt || null,
    }));
}

export function buildAiCreditAdjustmentRequest({
  action, credits, reason, expiresAt, grantEntryId, idempotencyKey, confirmed, now = Date.now(),
} = {}) {
  if (!['grant', 'revoke'].includes(action)) throw new Error('Choose a valid credit action.');
  const amount = Number(credits);
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1_000_000) {
    throw new Error('Enter a whole credit amount between 1 and 1,000,000.');
  }
  const cleanReason = typeof reason === 'string' ? reason.trim() : '';
  if (cleanReason.length < 3 || cleanReason.length > 500) {
    throw new Error('Enter an audit reason between 3 and 500 characters.');
  }
  if (typeof idempotencyKey !== 'string' || !IDEMPOTENCY_PATTERN.test(idempotencyKey)) {
    throw new Error('A valid idempotency key is required.');
  }
  if (confirmed !== true) throw new Error('Confirm the credit adjustment before submitting.');

  const body = {
    confirm: 'ADJUST_AI_CREDITS',
    action,
    credits: amount,
    reason: cleanReason,
    idempotencyKey,
  };
  if (action === 'grant') {
    const expiry = typeof expiresAt === 'string' ? Date.parse(expiresAt) : NaN;
    if (!Number.isFinite(expiry) || expiry <= now) throw new Error('Choose a future expiry for this credit grant.');
    body.expiresAt = new Date(expiry).toISOString();
  } else {
    const grantId = typeof grantEntryId === 'string' ? grantEntryId.trim() : '';
    if (!UUID_PATTERN.test(grantId)) throw new Error('Choose a valid admin grant lot to revoke.');
    body.grantEntryId = grantId;
  }

  return {
    url: '/api/billing/ai-credits/admin-adjustment',
    init: {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(body),
    },
  };
}
