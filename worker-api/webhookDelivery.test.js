import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptWebhookSecret,
  deliverDueWebhooks,
  encryptWebhookSecret,
  isSafeWebhookEndpoint,
  parseWebhookAllowedHosts,
  signWebhookPayload,
  webhookRetryDelayMs,
} from './webhookDelivery.js';

const encryptionKey = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
const deliveryId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const eventId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const subscriptionId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const claimToken = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

test('encrypts and decrypts webhook signing secrets with AES-GCM', async () => {
  const secret = 'recruitos-webhook-secret-' + 'x'.repeat(24);
  const encrypted = await encryptWebhookSecret(secret, encryptionKey);
  assert.equal(encrypted.keyVersion, 1);
  assert.equal(encrypted.fingerprint.length, 64);
  assert.notEqual(encrypted.ciphertext, secret);
  assert.equal(await decryptWebhookSecret(encrypted.ciphertext, encrypted.iv, encryptionKey), secret);
});

test('signs the timestamp, stable delivery ID and exact body using HMAC-SHA256', async () => {
  const body = JSON.stringify({ id: eventId, type: 'test.ping', data: { ok: true } });
  const first = await signWebhookPayload('signing-secret', '1795840000', deliveryId, body);
  const same = await signWebhookPayload('signing-secret', '1795840000', deliveryId, body);
  const replayWindowChanged = await signWebhookPayload('signing-secret', '1795840001', deliveryId, body);
  assert.equal(first, same);
  assert.notEqual(first, replayWindowChanged);
  assert.match(first, /^[0-9a-f]{64}$/);
});

test('rejects unsafe webhook destinations including private address literals', () => {
  assert.equal(isSafeWebhookEndpoint('https://hooks.partner.com/events'), true);
  for (const value of [
    'http://hooks.partner.com/events',
    'https://localhost/events',
    'https://127.0.0.1/events',
    'https://8.8.8.8/events',
    'https://localhost./events',
    'https://10.0.0.8/events',
    'https://192.168.1.2/events',
    'https://169.254.169.254/latest/meta-data',
    'https://[::1]/events',
    'https://hooks.partner.com:8443/events',
    'https://user:pass@hooks.partner.com/events',
    'https://hooks.partner.com/events?token=secret',
  ]) assert.equal(isSafeWebhookEndpoint(value), false, value);
});

test('parses exact platform egress hostnames and rejects wildcard or malformed entries', () => {
  const allowed = parseWebhookAllowedHosts('hooks.partner.com,api.partner.com');
  assert.ok(allowed instanceof Set);
  assert.deepEqual([...allowed], ['hooks.partner.com', 'api.partner.com']);
  assert.equal(parseWebhookAllowedHosts('*.example.com'), null);
  assert.equal(parseWebhookAllowedHosts('https://hooks.partner.com'), null);
  assert.equal(parseWebhookAllowedHosts('hooks.partner.com:443'), null);
  assert.equal(parseWebhookAllowedHosts('127.0.0.1'), null);
  assert.equal(parseWebhookAllowedHosts('hooks.example.com'), null);
  assert.equal(parseWebhookAllowedHosts('hooks.partner.com,hooks.partner.com'), null);
  assert.equal(parseWebhookAllowedHosts('hooks.partner.com,metadata.internal'), null);
  assert.equal(isSafeWebhookEndpoint('https://hooks.partner.com/events', allowed), true);
  assert.equal(isSafeWebhookEndpoint('https://other.partner.com/events', allowed), false);
});

test('uses bounded exponential retry with jitter and a twelve-hour cap', () => {
  assert.equal(webhookRetryDelayMs(1, () => 0), 30_000);
  assert.equal(webhookRetryDelayMs(2, () => 0), 60_000);
  assert.equal(webhookRetryDelayMs(2, () => 1), 72_000);
  assert.equal(webhookRetryDelayMs(16, () => 1), 43_200_000);
});

test('delivers signed webhook and records a successful attempt without following redirects', async () => {
  const secret = 'delivery-signing-secret-' + 'z'.repeat(20);
  const encrypted = await encryptWebhookSecret(secret, encryptionKey);
  let request;
  let completion;
  const repository = {
    claimDueWebhookDeliveries: async () => [{
      delivery_id: deliveryId, event_id: eventId, subscription_id: subscriptionId,
      claim_token: claimToken, attempt_number: 1, endpoint_url: 'https://hooks.partner.com/events',
      secret_ciphertext: encrypted.ciphertext, secret_iv: encrypted.iv,
      event_type: 'test.ping', event_created_at: '2026-11-28T04:00:00.000Z', payload: { ok: true },
    }],
    completeWebhookDelivery: async (input) => { completion = input; return { completed: true, status: 'delivered' }; },
  };
  const result = await deliverDueWebhooks({
    repository,
    encryptionKey,
    environment: 'production', allowedHosts: new Set(['hooks.partner.com']),
    now: () => Date.parse('2026-11-28T04:01:00.000Z'),
    fetchImpl: async (url, init) => {
      request = { url, init };
      return new Response('', { status: 204 });
    },
  });
  assert.deepEqual(result, { claimed: 1, delivered: 1, retrying: 0, failed: 0 });
  assert.equal(request.url, 'https://hooks.partner.com/events');
  assert.equal(request.init.redirect, 'manual');
  assert.equal(request.init.headers['X-RecruitOS-Event-Id'], eventId);
  assert.equal(request.init.headers['X-RecruitOS-Delivery-Id'], deliveryId);
  assert.match(request.init.headers['X-RecruitOS-Signature'], /^t=1795838460,v1=[0-9a-f]{64}$/);
  assert.equal(completion.httpStatus, 204);
  assert.equal(completion.retryable, false);
  assert.equal(completion.nextAttemptAt, null);
});

test('retries transient HTTP errors with a new bounded next-attempt time', async () => {
  const encrypted = await encryptWebhookSecret('another-secret-' + 'q'.repeat(24), encryptionKey);
  let completion;
  const repository = {
    claimDueWebhookDeliveries: async () => [{
      delivery_id: deliveryId, event_id: eventId, subscription_id: subscriptionId,
      claim_token: claimToken, attempt_number: 2, endpoint_url: 'https://hooks.partner.com/events',
      secret_ciphertext: encrypted.ciphertext, secret_iv: encrypted.iv,
      event_type: 'candidate.updated', payload: { id: 'candidate-1' },
    }],
    completeWebhookDelivery: async (input) => { completion = input; return { completed: true, status: 'retrying' }; },
  };
  const result = await deliverDueWebhooks({
    repository, encryptionKey, environment: 'production', allowedHosts: new Set(['hooks.partner.com']), now: () => Date.parse('2026-11-28T04:01:00.000Z'), random: () => 0,
    fetchImpl: async () => new Response('ignored provider body', { status: 503 }),
  });
  assert.deepEqual(result, { claimed: 1, delivered: 0, retrying: 1, failed: 0 });
  assert.equal(completion.httpStatus, 503);
  assert.equal(completion.retryable, true);
  assert.equal(completion.nextAttemptAt, '2026-11-28T04:02:00.000Z');
  assert.equal(completion.errorCode, 'HTTP_503');
});

test('does not retry permanent 4xx responses and never persists provider response bodies', async () => {
  const encrypted = await encryptWebhookSecret('permanent-secret-' + 'q'.repeat(24), encryptionKey);
  let completion;
  const repository = {
    claimDueWebhookDeliveries: async () => [{
      delivery_id: deliveryId, event_id: eventId, subscription_id: subscriptionId,
      claim_token: claimToken, attempt_number: 1, endpoint_url: 'https://hooks.partner.com/events',
      secret_ciphertext: encrypted.ciphertext, secret_iv: encrypted.iv,
      event_type: 'test.ping', payload: {},
    }],
    completeWebhookDelivery: async (input) => { completion = input; return { completed: true, status: 'failed' }; },
  };
  const result = await deliverDueWebhooks({
    repository, encryptionKey, environment: 'production', allowedHosts: new Set(['hooks.partner.com']), now: () => Date.parse('2026-11-28T04:01:00.000Z'),
    fetchImpl: async () => new Response('sensitive receiver body', { status: 400 }),
  });
  assert.deepEqual(result, { claimed: 1, delivered: 0, retrying: 0, failed: 1 });
  assert.equal(completion.retryable, false);
  assert.equal(completion.errorCode, 'HTTP_400');
  assert.equal(Object.prototype.hasOwnProperty.call(completion, 'responseBody'), false);
});


test('rechecks the exact-host allowlist at delivery time and records a permanent policy failure', async () => {
  const encrypted = await encryptWebhookSecret('blocked-secret-' + 'q'.repeat(24), encryptionKey);
  let completion;
  let fetchCalled = false;
  const repository = {
    claimDueWebhookDeliveries: async () => [{
      delivery_id: deliveryId, event_id: eventId, subscription_id: subscriptionId,
      claim_token: claimToken, attempt_number: 1, endpoint_url: 'https://removed.partner.com/events',
      secret_ciphertext: encrypted.ciphertext, secret_iv: encrypted.iv,
      event_type: 'test.ping', payload: {},
    }],
    completeWebhookDelivery: async (input) => { completion = input; return { completed: true, status: 'failed' }; },
  };
  const result = await deliverDueWebhooks({
    repository, encryptionKey, environment: 'production',
    allowedHosts: new Set(['hooks.partner.com']),
    now: () => Date.parse('2026-11-28T04:01:00.000Z'),
    fetchImpl: async () => { fetchCalled = true; return new Response('', { status: 204 }); },
  });
  assert.deepEqual(result, { claimed: 1, delivered: 0, retrying: 0, failed: 1 });
  assert.equal(fetchCalled, false);
  assert.equal(completion.errorCode, 'DESTINATION_NOT_ALLOWED');
  assert.equal(completion.retryable, false);
  assert.equal(completion.nextAttemptAt, null);
});

test('refuses to claim deliveries when the egress allowlist is missing', async () => {
  let claimed = false;
  const repository = {
    claimDueWebhookDeliveries: async () => { claimed = true; return []; },
    completeWebhookDelivery: async () => ({ completed: true }),
  };
  await assert.rejects(deliverDueWebhooks({
    repository, encryptionKey, environment: 'production',
  }), /destination allowlist is required/);
  assert.equal(claimed, false);
});

test('refuses to claim webhook deliveries without an explicit environment', async () => {
  const repository = {
    claimDueWebhookDeliveries: async () => [],
    completeWebhookDelivery: async () => ({ completed: true }),
  };
  await assert.rejects(deliverDueWebhooks({ repository, encryptionKey }), /environment is invalid/);
});
