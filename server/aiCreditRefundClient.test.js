import test from 'node:test';
import assert from 'node:assert/strict';
import { requestAiCreditAction, fetchAiCreditRefundHistory } from '../src/aiCreditClient.js';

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

const historyRow = (overrides = {}) => ({
  generationId: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566',
  task: 'cv',
  status: 'settled',
  bucket: 'included',
  credits: 1,
  month: '2026-11',
  createdAt: '2026-11-25T10:00:00.000Z',
  refundedAt: null,
  ...overrides,
});

test('client fetches paginated owner refund history with same-origin credentials and safe metadata', async () => {
  let captured;
  const history = {
    total: 1, offset: 0, limit: 25, hasMore: false,
    items: [historyRow()],
  };
  const result = await fetchAiCreditRefundHistory({
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return Response.json({ ok: true, history });
    },
  });
  assert.equal(captured.url, '/api/ai/usage?view=refund-history&limit=25&offset=0');
  assert.equal(captured.options.method, 'GET');
  assert.equal(captured.options.credentials, 'same-origin');
  assert.deepEqual(result, history);
});

test('client rejects malformed historical refund rows and invalid pagination metadata', async () => {
  await assert.rejects(fetchAiCreditRefundHistory({
    fetchImpl: async () => Response.json({
      ok: true,
      history: { total: 1, offset: 0, limit: 25, hasMore: false, items: [historyRow({ generationId: 'bad' })] },
    }),
  }), /history row is invalid/);

  await assert.rejects(fetchAiCreditRefundHistory({
    fetchImpl: async () => Response.json({
      ok: true,
      history: { total: 2, offset: 0, limit: 25, hasMore: false, items: [historyRow()] },
    }),
  }), /history response is invalid/);

  await assert.rejects(fetchAiCreditRefundHistory({ limit: 101 }), /pagination is invalid/);
});
