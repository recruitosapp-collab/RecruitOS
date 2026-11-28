import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAiCreditAdjustmentRequest,
  getAdminCreditGrantOptions,
  getAiCreditAdjustmentMode,
} from './aiCreditAdjustment.js';

const grantId = '323e4567-e89b-42d3-a456-426614174000';
const now = Date.parse('2026-11-28T06:00:00.000Z');
const key = 'adjustment-test-0001';

test('Worker UI contract is enabled only when the Worker advertises the FIFO grant/revoke version', () => {
  assert.equal(getAiCreditAdjustmentMode('cloudflare-worker', 'fifo-grant-revoke-v1'), 'worker');
  assert.equal(getAiCreditAdjustmentMode('cloudflare-worker', null), 'disabled');
  assert.equal(getAiCreditAdjustmentMode('node-api', null), 'legacy');
  assert.equal(getAiCreditAdjustmentMode('loading', null), 'loading');
  assert.equal(getAiCreditAdjustmentMode('unknown', null), 'disabled');
});

test('grant options include only positive admin grant ledger entries with valid IDs', () => {
  const options = getAdminCreditGrantOptions([
    { id: grantId, type: 'admin_adjustment', bucket: 'admin', creditsDelta: 25, expiresAt: '2026-12-31T00:00:00Z' },
    { id: 'not-a-uuid', type: 'admin_adjustment', bucket: 'admin', creditsDelta: 10 },
    { id: grantId, type: 'usage', bucket: 'admin', creditsDelta: 10 },
    { id: grantId, type: 'admin_adjustment', bucket: 'included', creditsDelta: 10 },
    { id: grantId, type: 'admin_adjustment', bucket: 'admin', creditsDelta: -5 },
  ]);
  assert.deepEqual(options, [{
    id: grantId, credits: 25, expiresAt: '2026-12-31T00:00:00Z', reason: '', createdAt: null,
  }]);
});

test('grant request uses the Worker route, explicit confirmation, future expiry and matching idempotency header', () => {
  const request = buildAiCreditAdjustmentRequest({
    action: 'grant', credits: '25', reason: 'Approved onboarding allowance',
    expiresAt: '2026-12-31T00:00', idempotencyKey: key, confirmed: true, now,
  });
  assert.equal(request.url, '/api/billing/ai-credits/admin-adjustment');
  assert.equal(request.init.method, 'POST');
  assert.equal(request.init.credentials, 'same-origin');
  assert.equal(request.init.headers['Idempotency-Key'], key);
  const body = JSON.parse(request.init.body);
  assert.equal(body.confirm, 'ADJUST_AI_CREDITS');
  assert.equal(body.action, 'grant');
  assert.equal(body.credits, 25);
  assert.equal(body.expiresAt, new Date('2026-12-31T00:00').toISOString());
  assert.equal(body.idempotencyKey, key);
});

test('revoke request is bound to the selected grant lot', () => {
  const request = buildAiCreditAdjustmentRequest({
    action: 'revoke', credits: 5, reason: 'Unused onboarding allowance',
    grantEntryId: grantId, idempotencyKey: key, confirmed: true, now,
  });
  const body = JSON.parse(request.init.body);
  assert.equal(body.action, 'revoke');
  assert.equal(body.grantEntryId, grantId);
  assert.equal(body.credits, 5);
  assert.equal('expiresAt' in body, false);
});

test('rejects non-positive, fractional and excessive credit quantities', () => {
  for (const credits of [0, -1, 1.5, 1_000_001, '']) {
    assert.throws(() => buildAiCreditAdjustmentRequest({
      action: 'grant', credits, reason: 'Valid reason', expiresAt: '2026-12-31T00:00Z',
      idempotencyKey: key, confirmed: true, now,
    }));
  }
});

test('rejects past expiry, missing confirmation, invalid reason and malformed idempotency key', () => {
  const base = { action: 'grant', credits: 1, reason: 'Valid reason', expiresAt: '2026-12-31T00:00Z', idempotencyKey: key, confirmed: true, now };
  assert.throws(() => buildAiCreditAdjustmentRequest({ ...base, expiresAt: '2026-11-01T00:00Z' }));
  assert.throws(() => buildAiCreditAdjustmentRequest({ ...base, confirmed: false }));
  assert.throws(() => buildAiCreditAdjustmentRequest({ ...base, reason: 'x' }));
  assert.throws(() => buildAiCreditAdjustmentRequest({ ...base, idempotencyKey: 'bad' }));
});

test('rejects a revoke without a valid grant reference', () => {
  assert.throws(() => buildAiCreditAdjustmentRequest({
    action: 'revoke', credits: 1, reason: 'Valid reason', grantEntryId: 'invalid',
    idempotencyKey: key, confirmed: true, now,
  }));
});
