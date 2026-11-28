const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function createAiConsentRequestFingerprint({ scope, subjectRef = null, action, consentVersion, evidenceRef } = {}) {
  return JSON.stringify([
    String(scope || ''),
    scope === 'candidate' ? String(subjectRef || '').trim() : null,
    String(action || ''),
    String(consentVersion || '').trim(),
    String(evidenceRef || '').trim(),
  ]);
}

/** Reuse a key only for the exact consent mutation whose outcome may be unknown. */
export function selectAiConsentIdempotencyKey(pending, fingerprint, createKey = () => globalThis.crypto.randomUUID()) {
  if (typeof fingerprint !== 'string' || !fingerprint) throw new TypeError('AI consent request fingerprint is required.');
  if (pending && pending.fingerprint === fingerprint && typeof pending.key === 'string' && UUID.test(pending.key)) {
    return pending.key;
  }
  const key = createKey();
  if (typeof key !== 'string' || !UUID.test(key)) throw new TypeError('AI consent idempotency key generator returned an invalid UUID.');
  return key;
}
