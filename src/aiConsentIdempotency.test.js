import test from 'node:test';
import assert from 'node:assert/strict';
import { createAiConsentRequestFingerprint, selectAiConsentIdempotencyKey } from './aiConsentIdempotency.js';

const keyA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const keyB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function request(overrides = {}) {
  return {
    scope: 'candidate', subjectRef: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    action: 'grant', consentVersion: 'external-ai-processing-v1', evidenceRef: 'consent-doc-123',
    ...overrides,
  };
}

test('AI consent retries reuse the same idempotency key for an identical request', () => {
  const fingerprint = createAiConsentRequestFingerprint(request());
  const first = selectAiConsentIdempotencyKey(null, fingerprint, () => keyA);
  const retry = selectAiConsentIdempotencyKey({ fingerprint, key: first }, fingerprint, () => keyB);
  assert.equal(first, keyA);
  assert.equal(retry, keyA);
});

test('AI consent idempotency rotates when scope, subject, action, version or evidence changes', () => {
  const original = createAiConsentRequestFingerprint(request());
  const changed = [
    request({ scope: 'tenant', subjectRef: null }),
    request({ subjectRef: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' }),
    request({ action: 'withdraw' }),
    request({ consentVersion: 'external-ai-processing-v2' }),
    request({ evidenceRef: 'consent-doc-456' }),
  ];
  for (const input of changed) {
    const fingerprint = createAiConsentRequestFingerprint(input);
    assert.notEqual(fingerprint, original);
    assert.equal(selectAiConsentIdempotencyKey({ fingerprint: original, key: keyA }, fingerprint, () => keyB), keyB);
  }
});

test('tenant consent fingerprints do not depend on a stale candidate selector', () => {
  const first = createAiConsentRequestFingerprint(request({ scope: 'tenant', subjectRef: null }));
  const second = createAiConsentRequestFingerprint(request({ scope: 'tenant', subjectRef: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' }));
  assert.equal(first, second);
});

test('invalid pending or generated keys are never reused', () => {
  const fingerprint = createAiConsentRequestFingerprint(request());
  assert.equal(selectAiConsentIdempotencyKey({ fingerprint, key: 'not-a-uuid' }, fingerprint, () => keyB), keyB);
  assert.throws(() => selectAiConsentIdempotencyKey(null, fingerprint, () => 'invalid'), /invalid UUID/);
});
