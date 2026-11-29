import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { verifyRecruitOSWebhook, RecruitOSWebhookVerificationError } from '../examples/webhooks/node-receiver.mjs';

const NOW_MS = Date.parse('2026-11-29T05:30:00.000Z');
const SECRET = 'recruitos-receiver-test-secret-' + 'x'.repeat(24);
const EVENT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DELIVERY_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function signedRequest(overrides = {}) {
  const timestamp = String(Math.floor(NOW_MS / 1000));
  const event = {
    id: EVENT_ID,
    type: 'submission.stage_changed',
    created_at: '2026-11-29T05:29:00.000Z',
    data: { submission_id: 'submission-1', stage: 'Screening' },
  };
  const rawBody = Buffer.from(JSON.stringify(event), 'utf8');
  const signature = createHmac('sha256', SECRET)
    .update(Buffer.from(timestamp + '.' + DELIVERY_ID + '.', 'utf8'))
    .update(rawBody)
    .digest('hex');
  const base = {
    rawBody,
    headers: {
      'x-recruitos-signature': 't=' + timestamp + ',v1=' + signature,
      'x-recruitos-delivered-at': timestamp,
      'x-recruitos-event-id': EVENT_ID,
      'x-recruitos-delivery-id': DELIVERY_ID,
      'x-recruitos-attempt': '1',
    },
    secret: SECRET,
    now: () => NOW_MS,
  };
  return {
    ...base,
    ...overrides,
    headers: { ...base.headers, ...(overrides.headers || {}) },
  };
}

function resign(input) {
  const timestamp = input.headers['x-recruitos-delivered-at'];
  const deliveryId = input.headers['x-recruitos-delivery-id'];
  const signature = createHmac('sha256', input.secret)
    .update(Buffer.from(timestamp + '.' + deliveryId + '.', 'utf8'))
    .update(input.rawBody)
    .digest('hex');
  input.headers['x-recruitos-signature'] = 't=' + timestamp + ',v1=' + signature;
  return input;
}

function assertVerificationFailure(input) {
  assert.throws(
    () => verifyRecruitOSWebhook(input),
    (error) => error instanceof RecruitOSWebhookVerificationError
      && error.code === 'RECRUITOS_WEBHOOK_VERIFICATION_FAILED',
  );
}

test('verifies exact raw bytes and returns the authenticated event and delivery identity', () => {
  const input = signedRequest();
  const verified = verifyRecruitOSWebhook(input);
  assert.equal(verified.eventId, EVENT_ID);
  assert.equal(verified.deliveryId, DELIVERY_ID);
  assert.equal(verified.attempt, 1);
  assert.equal(verified.timestamp, Math.floor(NOW_MS / 1000));
  assert.equal(verified.event.type, 'submission.stage_changed');
  assert.equal(verified.event.data.stage, 'Screening');
  assert.equal(Object.isFrozen(verified), true);
  assert.equal(Object.isFrozen(verified.event), true);
});

test('accepts semantically identical JSON only when its exact raw bytes are signed', () => {
  const input = signedRequest();
  input.rawBody = Buffer.from(JSON.stringify(JSON.parse(input.rawBody.toString('utf8')), null, 2), 'utf8');
  resign(input);
  assert.equal(verifyRecruitOSWebhook(input).event.id, EVENT_ID);
});

test('rejects a body changed after the sender calculated its HMAC', () => {
  const input = signedRequest();
  input.rawBody = Buffer.from(input.rawBody.toString('utf8').replace('Screening', 'Selected'), 'utf8');
  assertVerificationFailure(input);
});

test('rejects an incorrect signing secret and a modified signature', () => {
  assertVerificationFailure(signedRequest({ secret: SECRET + '-wrong' }));
  const input = signedRequest();
  input.headers['x-recruitos-signature'] = input.headers['x-recruitos-signature'].split(',v1=')[0] + ',v1=' + '0'.repeat(64);
  assertVerificationFailure(input);
});

test('rejects timestamps outside the five-minute window in either direction', () => {
  for (const offsetSeconds of [-301, 301]) {
    const timestamp = String(Math.floor(NOW_MS / 1000) + offsetSeconds);
    const event = {
      id: EVENT_ID,
      type: 'test.ping',
      created_at: '2026-11-29T05:29:00.000Z',
      data: { ok: true },
    };
    const rawBody = Buffer.from(JSON.stringify(event));
    const signature = createHmac('sha256', SECRET)
      .update(Buffer.from(timestamp + '.' + DELIVERY_ID + '.', 'utf8'))
      .update(rawBody)
      .digest('hex');
    assertVerificationFailure(signedRequest({
      rawBody,
      headers: {
        'x-recruitos-signature': 't=' + timestamp + ',v1=' + signature,
        'x-recruitos-delivered-at': timestamp,
      },
    }));
  }
});

test('rejects timestamp header disagreement and duplicate signature headers', () => {
  const mismatch = signedRequest();
  mismatch.headers['x-recruitos-delivered-at'] = String(Number(mismatch.headers['x-recruitos-delivered-at']) + 1);
  assertVerificationFailure(mismatch);

  const duplicate = signedRequest();
  duplicate.headers['x-recruitos-signature'] = [
    duplicate.headers['x-recruitos-signature'],
    duplicate.headers['x-recruitos-signature'],
  ];
  assertVerificationFailure(duplicate);
});

test('rejects malformed event and delivery identifiers and attempt numbers outside 1 through 8', () => {
  assertVerificationFailure(signedRequest({
    headers: { 'x-recruitos-event-id': 'not-a-uuid' },
  }));
  assertVerificationFailure(signedRequest({
    headers: { 'x-recruitos-delivery-id': 'not-a-uuid' },
  }));
  for (const attempt of ['0', '9', '01', '1, 2']) {
    assertVerificationFailure(signedRequest({
      headers: { 'x-recruitos-attempt': attempt },
    }));
  }
});

test('rejects event/header ID mismatch, invalid JSON and invalid event shape', () => {
  const mismatch = signedRequest();
  const changed = JSON.parse(mismatch.rawBody.toString('utf8'));
  changed.id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  mismatch.rawBody = Buffer.from(JSON.stringify(changed));
  resign(mismatch);
  assertVerificationFailure(mismatch);

  const invalidJson = resign(signedRequest({ rawBody: Buffer.from('{not-json') }));
  assertVerificationFailure(invalidJson);

  const invalidShape = resign(signedRequest({
    rawBody: Buffer.from(JSON.stringify({
      id: EVENT_ID, type: 'test.ping', created_at: '2026-11-29T05:29:00.000Z', data: [],
    })),
  }));
  assertVerificationFailure(invalidShape);
});

test('rejects empty, oversized, non-byte bodies and invalid signing-secret lengths', () => {
  assertVerificationFailure(signedRequest({ rawBody: Buffer.alloc(0) }));
  assertVerificationFailure(signedRequest({ rawBody: Buffer.alloc(262_145, 0x61) }));
  assertVerificationFailure(signedRequest({ rawBody: '{}' }));
  assertVerificationFailure(signedRequest({ secret: 'short' }));
});
