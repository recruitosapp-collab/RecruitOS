import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import {
  RecruitOSWebhookVerificationError,
  verifyRecruitOSWebhook,
} from '../examples/webhooks/node-receiver.mjs';

const secret = 'recruitos-reference-secret-' + 'x'.repeat(24);
const now = Date.parse('2026-11-28T08:00:00.000Z');

function signedRequest(overrides = {}) {
  const eventId = overrides.eventId || randomUUID();
  const deliveryId = overrides.deliveryId || randomUUID();
  const timestamp = String(overrides.timestamp ?? Math.floor(now / 1000));
  const body = Buffer.from(overrides.body ?? JSON.stringify({
    id: eventId,
    type: 'candidate.updated',
    created_at: new Date(now).toISOString(),
    data: { id: 'candidate-123', changed_fields: ['status'] },
  }));
  const signature = createHmac('sha256', secret)
    .update(Buffer.from(timestamp + '.' + deliveryId + '.'))
    .update(body)
    .digest('hex');
  return {
    body,
    headers: new Headers({
      'X-RecruitOS-Event-Id': eventId,
      'X-RecruitOS-Delivery-Id': deliveryId,
      'X-RecruitOS-Delivered-At': timestamp,
      'X-RecruitOS-Attempt': String(overrides.attempt ?? 1),
      'X-RecruitOS-Signature': 't=' + timestamp + ',v1=' + signature,
    }),
    eventId,
    deliveryId,
    timestamp,
  };
}

test('verifies exact raw request bytes and returns stable event and delivery identifiers', () => {
  const request = signedRequest();
  const verified = verifyRecruitOSWebhook({ rawBody: request.body, headers: request.headers, secret, now: () => now });
  assert.equal(verified.event.id, request.eventId);
  assert.equal(verified.eventId, request.eventId);
  assert.equal(verified.deliveryId, request.deliveryId);
  assert.equal(verified.attempt, 1);

  // Node IncomingMessage exposes lower-case header names on a plain object.
  const nodeHeaders = Object.fromEntries(request.headers);
  const fromNodeHeaders = verifyRecruitOSWebhook({
    rawBody: request.body, headers: nodeHeaders, secret, now: () => now,
  });
  assert.equal(fromNodeHeaders.eventId, request.eventId);
});

test('rejects a body changed after signing', () => {
  const request = signedRequest();
  const tampered = Buffer.from(request.body);
  tampered[tampered.length - 2] ^= 1;
  assert.throws(
    () => verifyRecruitOSWebhook({ rawBody: tampered, headers: request.headers, secret, now: () => now }),
    RecruitOSWebhookVerificationError,
  );
});

test('rejects stale and future timestamps outside the five-minute replay window', () => {
  for (const timestamp of [Math.floor(now / 1000) - 301, Math.floor(now / 1000) + 301]) {
    const request = signedRequest({ timestamp });
    assert.throws(
      () => verifyRecruitOSWebhook({ rawBody: request.body, headers: request.headers, secret, now: () => now }),
      RecruitOSWebhookVerificationError,
    );
  }
});

test('rejects signature/header timestamp mismatch and malformed duplicate headers', () => {
  const request = signedRequest();
  const mismatched = new Headers(request.headers);
  mismatched.set('X-RecruitOS-Delivered-At', String(Number(request.timestamp) + 1));
  assert.throws(
    () => verifyRecruitOSWebhook({ rawBody: request.body, headers: mismatched, secret, now: () => now }),
    RecruitOSWebhookVerificationError,
  );
  assert.throws(
    () => verifyRecruitOSWebhook({
      rawBody: request.body,
      headers: { ...Object.fromEntries(request.headers), 'x-recruitos-attempt': ['1', '2'] },
      secret,
      now: () => now,
    }),
    RecruitOSWebhookVerificationError,
  );
});

test('rejects event ID mismatch, invalid attempt and malformed payloads', () => {
  const request = signedRequest({ body: JSON.stringify({
    id: randomUUID(), type: 'candidate.updated', created_at: new Date(now).toISOString(), data: {},
  }) });
  assert.throws(
    () => verifyRecruitOSWebhook({ rawBody: request.body, headers: request.headers, secret, now: () => now }),
    RecruitOSWebhookVerificationError,
  );
  const badAttempt = signedRequest({ attempt: 9 });
  assert.throws(
    () => verifyRecruitOSWebhook({ rawBody: badAttempt.body, headers: badAttempt.headers, secret, now: () => now }),
    RecruitOSWebhookVerificationError,
  );
  const invalidJson = signedRequest({ body: '{' });
  assert.throws(
    () => verifyRecruitOSWebhook({ rawBody: invalidJson.body, headers: invalidJson.headers, secret, now: () => now }),
    RecruitOSWebhookVerificationError,
  );
});

test('rejects missing, weak and oversized input without exposing verification details', () => {
  const request = signedRequest();
  assert.throws(
    () => verifyRecruitOSWebhook({ rawBody: request.body, headers: request.headers, secret: 'weak', now: () => now }),
    (error) => error instanceof RecruitOSWebhookVerificationError
      && error.message === 'RecruitOS webhook verification failed.',
  );
  assert.throws(
    () => verifyRecruitOSWebhook({ rawBody: Buffer.alloc(262_145), headers: request.headers, secret, now: () => now }),
    RecruitOSWebhookVerificationError,
  );
});
