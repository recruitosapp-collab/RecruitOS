import test from 'node:test'
import assert from 'node:assert/strict'
import { fetchAiCreditReconciliation, generateWithReservedCredits, requestAiCreditAction } from '../src/aiCreditClient.js'

const generationId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566'

test('reserves before local inference and settles only after a usable draft', async () => {
  const order = []
  const result = await generateWithReservedCredits({
    task: 'cv',
    generationId,
    requestAction: async ({ action }) => { order.push(action); return { ok: true, action } },
    generate: async () => { order.push('generate'); return { content: '{"name":"Candidate"}', model: 'local-model' } },
  })
  assert.deepEqual(order, ['reserve', 'generate', 'settle'])
  assert.equal(result.ok, true)
  assert.equal(result.pendingAction, null)
  assert.equal(result.content, '{"name":"Candidate"}')
})

test('does not automatically release a hold when browser-local inference fails', async () => {
  const order = []
  const result = await generateWithReservedCredits({
    task: 'match',
    generationId,
    requestAction: async ({ action }) => { order.push(action); return { ok: true } },
    generate: async () => { order.push('generate'); throw new Error('Ollama unavailable') },
  })
  assert.deepEqual(order, ['reserve', 'generate'])
  assert.equal(result.ok, false)
  assert.equal(result.pendingAction, 'release')
  assert.match(result.error.message, /Ollama unavailable/)
})

test('keeps a generated draft visible and marks settlement for retry when settlement fails', async () => {
  const result = await generateWithReservedCredits({
    task: 'jd',
    generationId,
    requestAction: async ({ action }) => {
      if (action === 'settle') throw new Error('Supabase temporarily unavailable')
      return { ok: true }
    },
    generate: async () => ({ content: 'Reviewable job description', model: 'local-model' }),
  })
  assert.equal(result.ok, true)
  assert.equal(result.content, 'Reviewable job description')
  assert.equal(result.pendingAction, 'settle')
  assert.match(result.pendingError.message, /temporarily unavailable/)
})

test('does not run inference when reservation is denied', async () => {
  let generated = false
  const result = await generateWithReservedCredits({
    task: 'email',
    generationId,
    requestAction: async () => { const error = new Error('Credits exhausted'); error.status = 429; throw error },
    generate: async () => { generated = true; return { content: 'should not run' } },
  })
  assert.equal(result.ok, false)
  assert.equal(result.pendingAction, null)
  assert.equal(generated, false)
})

test('keeps an ambiguous reservation held for owner review when reserve response is lost', async () => {
  const actions = []
  const result = await generateWithReservedCredits({
    task: 'email',
    generationId,
    requestAction: async ({ action }) => {
      actions.push(action)
      if (action === 'reserve') { const error = new Error('network'); error.status = 0; throw error }
      return { ok: true }
    },
    generate: async () => { assert.fail('generation must not start') },
  })
  assert.deepEqual(actions, ['reserve'])
  assert.equal(result.ok, false)
  assert.equal(result.pendingAction, 'release')
})

test('posts only action, task and generation identity for a reservation', async () => {
  let captured
  const result = await requestAiCreditAction({
    action: 'reserve',
    task: 'cv',
    generationId,
    fetchImpl: async (url, options) => {
      captured = { url, options }
      return Response.json({ ok: true, action: 'reserve', status: 'reserved' }, { status: 201 })
    },
  })
  assert.equal(captured.url, '/api/ai/usage')
  assert.equal(captured.options.credentials, 'same-origin')
  assert.deepEqual(JSON.parse(captured.options.body), { action: 'reserve', task: 'cv', generationId })
  assert.equal(result.status, 'reserved')
})

test('requires and sends an explicit release reason and approval reference', async () => {
  await assert.rejects(requestAiCreditAction({ action: 'release', task: 'cv', generationId }), /details are invalid/)
  let body
  await requestAiCreditAction({
    action: 'release', task: 'cv', generationId,
    reason: 'Ollama failed before a usable response',
    approvalReference: 'OWNER-REVIEW-2026-11-26',
    fetchImpl: async (_url, options) => {
      body = JSON.parse(options.body)
      return Response.json({ ok: true, action: 'release', status: 'released' })
    },
  })
  assert.deepEqual(body, {
    action: 'release', task: 'cv', generationId,
    reason: 'Ollama failed before a usable response',
    approvalReference: 'OWNER-REVIEW-2026-11-26',
  })
})

test('surfaces Worker denial without silently proceeding', async () => {
  await assert.rejects(requestAiCreditAction({
    action: 'reserve', task: 'cv', generationId,
    fetchImpl: async () => Response.json({ error: 'Monthly AI credits exhausted.', code: 'AI_CREDITS_EXHAUSTED' }, { status: 429 }),
  }), (error) => error.status === 429 && error.code === 'AI_CREDITS_EXHAUSTED')
})


test('loads a read-only reconciliation report with same-origin credentials', async () => {
  let request;
  const report = {
    total: 1, reserved: 1, settled: 0, released: 0, refunded: 0, staleAfterMs: 900_000,
    staleReservations: [{
      generationId, task: 'cv', status: 'reserved', bucket: 'included', credits: 1,
      month: '2026-11', createdAt: '2026-11-24T00:00:00.000Z', ageMs: 86_400_000, stale: true,
    }],
  };
  const result = await fetchAiCreditReconciliation({
    fetchImpl: async (url, options) => {
      request = { url, options };
      return Response.json({ ok: true, report });
    },
  });
  assert.equal(request.url, '/api/ai/usage?view=reconciliation');
  assert.equal(request.options.method, 'GET');
  assert.equal(request.options.credentials, 'same-origin');
  assert.deepEqual(result, report);
});

test('rejects incomplete or malformed reconciliation reports', async () => {
  await assert.rejects(fetchAiCreditReconciliation({
    fetchImpl: async () => Response.json({ ok: true, report: { total: 2, reserved: 1, settled: 0, released: 0, refunded: 0, staleAfterMs: 900_000, staleReservations: [] } }),
  }), /response is invalid/);
  const invalidRow = {
    generationId, task: 'cv', status: 'reserved', bucket: 'included', credits: 1,
    month: '2026-11', createdAt: '2026-11-24T00:00:00.000Z', ageMs: 86_400_000, stale: true,
  };
  await assert.rejects(fetchAiCreditReconciliation({
    fetchImpl: async () => Response.json({ ok: true, report: { total: 1, reserved: 1, settled: 0, released: 0, refunded: 0, staleAfterMs: 900_000, staleReservations: [{ ...invalidRow, generationId: 'not-a-uuid' }] } }),
  }), /row is invalid/);
});

test('surfaces owner authorization and truncated-ledger reconciliation failures', async () => {
  await assert.rejects(fetchAiCreditReconciliation({
    fetchImpl: async () => Response.json({ error: 'Only the workspace owner can review AI credit reservations.' }, { status: 403 }),
  }), (error) => error.status === 403 && error.code === 'AI_CREDIT_RECONCILIATION_OWNER_REQUIRED');
  await assert.rejects(fetchAiCreditReconciliation({
    fetchImpl: async () => Response.json({ error: 'The AI credit ledger is too large to verify completely.' }, { status: 503 }),
  }), (error) => error.status === 503);
});
