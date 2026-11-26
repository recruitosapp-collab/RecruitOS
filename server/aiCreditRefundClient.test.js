import test from 'node:test';
import assert from 'node:assert/strict';
import { requestAiCreditAction } from '../src/aiCreditClient.js';

const generationId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';

test('client requires a reason and approval reference for refunds', async () => {
  await assert.rejects(requestAiCreditAction({
    action: 'refund', task: 'cv', generationId,
  }), /details are invalid/);
});

test('client sends owner refund approval details through the same-origin Worker API', async () => {
  let captured;
  const result = await requestAiCreditAction({
    action: 'refund',
    task: 'cv',
    generationId,
    reason: 'Confirmed duplicate generation',
    approvalReference: 'FIN-REFUND-2026-11-26',
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return Response.json({ ok: true, action: 'refund', status: 'refunded' });
    },
  });

  assert.equal(captured.url, '/api/ai/usage');
  assert.equal(captured.options.method, 'POST');
  assert.equal(captured.options.credentials, 'same-origin');
  assert.deepEqual(JSON.parse(captured.options.body), {
    action: 'refund',
    task: 'cv',
    generationId,
    reason: 'Confirmed duplicate generation',
    approvalReference: 'FIN-REFUND-2026-11-26',
  });
  assert.equal(result.status, 'refunded');
});
