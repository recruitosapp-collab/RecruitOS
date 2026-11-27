const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const ENTRY_TYPES = new Set(['included_grant', 'usage', 'refund', 'purchase', 'admin_adjustment', 'expiration']);
const BUCKETS = new Set(['included', 'purchased', 'admin', 'unmetered']);

function validLedgerSemantics(type, bucket, creditsDelta) {
  if (type === 'included_grant') return bucket === 'included' && creditsDelta > 0;
  if (type === 'purchase') return bucket === 'purchased' && creditsDelta > 0;
  if (type === 'usage') return creditsDelta < 0;
  if (type === 'expiration') return bucket !== 'unmetered' && creditsDelta < 0;
  if (type === 'admin_adjustment') return bucket === 'admin';
  if (type === 'refund') return true;
  return false;
}

function validDate(value) {
  return typeof value === 'string' && value.length <= 64 && Number.isFinite(Date.parse(value));
}

function validateCommon(entry, { requireId = true } = {}) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)
    || (requireId && (typeof entry.id !== 'string' || !UUID.test(entry.id)))
    || !ENTRY_TYPES.has(entry.type ?? entry.entry_type)
    || !BUCKETS.has(entry.bucket)
    || !Number.isSafeInteger(entry.creditsDelta ?? entry.credits_delta)
    || (entry.creditsDelta ?? entry.credits_delta) === 0
    || Math.abs(entry.creditsDelta ?? entry.credits_delta) > 1_000_000
    || typeof entry.month !== 'string' || !MONTH.test(entry.month)
    || typeof (entry.idempotencyKey ?? entry.idempotency_key) !== 'string'
    || !(entry.idempotencyKey ?? entry.idempotency_key).trim()
    || (entry.idempotencyKey ?? entry.idempotency_key).length > 128) {
    throw new TypeError('AI credit ledger backup contains an invalid entry.');
  }
  const type = entry.type ?? entry.entry_type;
  const bucket = entry.bucket;
  const creditsDelta = entry.creditsDelta ?? entry.credits_delta;
  if (!validLedgerSemantics(type, bucket, creditsDelta)) {
    throw new TypeError('AI credit ledger backup contains an invalid event sign or bucket.');
  }
  const task = entry.task;
  const referenceId = entry.referenceId ?? entry.reference_id;
  const reason = entry.reason;
  const actorId = entry.actorId ?? entry.actor_id;
  const createdAt = entry.createdAt ?? entry.created_at;
  const expiresAt = entry.expiresAt ?? entry.expires_at;
  if ((task != null && (typeof task !== 'string' || task.length > 80))
    || (referenceId != null && (typeof referenceId !== 'string' || referenceId.length > 128))
    || (reason != null && (typeof reason !== 'string' || reason.length > 300))
    || (actorId != null && (typeof actorId !== 'string' || actorId.length > 128))
    || (createdAt != null && !validDate(createdAt))
    || (expiresAt != null && !validDate(expiresAt))) {
    throw new TypeError('AI credit ledger backup contains invalid metadata.');
  }
}

export function validateAiCreditLedgerBackupSnapshot(snapshot, tenantId, limit = 10_000) {
  const expectedTenant = typeof tenantId === 'string' ? tenantId.trim().toLowerCase() : '';
  if (!UUID.test(expectedTenant) || !Number.isInteger(limit) || limit < 1 || limit > 10_000
    || !snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)
    || !Number.isSafeInteger(snapshot.total) || snapshot.total < 0 || snapshot.total > limit
    || !Array.isArray(snapshot.entries) || snapshot.entries.length !== snapshot.total) {
    throw new TypeError('AI credit backup snapshot is incomplete or exceeds the configured limit.');
  }
  const ids = new Set();
  const keys = new Set();
  for (const row of snapshot.entries) {
    if (!row || typeof row !== 'object' || Array.isArray(row)
      || typeof row.tenant_id !== 'string' || !UUID.test(row.tenant_id)
      || row.tenant_id.toLowerCase() !== expectedTenant
      || typeof row.created_at !== 'string' || !validDate(row.created_at)) {
      throw new TypeError('AI credit backup contains an invalid or cross-tenant ledger row.');
    }
    validateCommon(row);
    if (ids.has(row.id) || keys.has(row.idempotency_key)) {
      throw new TypeError('AI credit backup contains duplicate ledger identities.');
    }
    ids.add(row.id);
    keys.add(row.idempotency_key);
  }
  return snapshot.entries;
}

export function normalizeAiCreditLedgerRestoreEntries(entries) {
  if (!Array.isArray(entries) || entries.length > 10_000) {
    throw new TypeError('AI credit ledger backup must contain at most 10000 entries.');
  }
  const ids = new Set();
  const keys = new Set();
  return entries.map((entry) => {
    validateCommon(entry);
    const key = entry.idempotencyKey ?? entry.idempotency_key;
    if (ids.has(entry.id) || keys.has(key)) {
      throw new TypeError('AI credit ledger backup contains duplicate ledger identities.');
    }
    ids.add(entry.id);
    keys.add(key);
    return {
      entry_type: entry.type ?? entry.entry_type,
      bucket: entry.bucket,
      credits_delta: entry.creditsDelta ?? entry.credits_delta,
      month: entry.month,
      task: entry.task || null,
      idempotency_key: key,
      reference_id: entry.referenceId ?? entry.reference_id ?? null,
      reason: entry.reason || null,
      actor_id: entry.actorId ?? entry.actor_id ?? null,
      created_at: entry.createdAt ?? entry.created_at ?? null,
      expires_at: entry.expiresAt ?? entry.expires_at ?? null,
    };
  });
}
