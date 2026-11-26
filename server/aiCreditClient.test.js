import test from 'node:test'
import assert from 'node:assert/strict'
import { generateWithReservedCredits, requestAiCreditAction } from '../src/aiCreditClient.js'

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

test('releases a reservation when local inference fails before a usable draft', async () => {
  const order = []
  const result = await generateWithReservedCredits({
    task: 'match',
    generationId,
    requestAction: async ({ action }) => { order.push(action); return { ok: true } },
    generate: async () => { order.push('generate'); throw new Error('Ollama unavailable') },
  })
  assert.deepEqual(order, ['reserve', 'generate', 'release'])
  assert.equal(result.ok, false)
  assert.equal(result.pendingAction, null)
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

test('marks failed reservation release for retry after a model failure', async () => {
  const result = await generateWithReservedCredits({
    task: 'cv',
    generationId,
    requestAction: async ({ action }) => {
      if (action === 'release') throw new Error('Release RPC unavailable')
      return { ok: true }
    },
    generate: async () => { throw new Error('Model failed') },
  })
  assert.equal(result.ok, false)
  assert.equal(result.pendingAction, 'release')
  assert.match(result.pendingError.message, /Release RPC unavailable/)
})

test('attempts idempotent release when the reserve response is lost on the network', async () => {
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
  assert.deepEqual(actions, ['reserve', 'release'])
  assert.equal(result.ok, false)
  assert.equal(result.pendingAction, null)
})

test('posts only action, task and generation identity to the Worker', async () => {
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

test('surfaces Worker denial without silently proceeding', async () => {
  await assert.rejects(requestAiCreditAction({
    action: 'reserve', task: 'cv', generationId,
    fetchImpl: async () => Response.json({ error: 'Monthly AI credits exhausted.', code: 'AI_CREDITS_EXHAUSTED' }, { status: 429 }),
  }), (error) => error.status === 429 && error.code === 'AI_CREDITS_EXHAUSTED')
})
