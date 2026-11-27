import test from 'node:test'
import assert from 'node:assert/strict'
import { generateGeminiText } from './geminiProvider.js'

test('sends Gemini Interactions request with server-side API key header', async () => {
  let captured
  const result = await generateGeminiText({
    apiKey: 'server-test-key',
    model: 'gemini-3.8-flash',
    prompt: 'Return OK',
    fetchImpl: async (url, init) => {
      captured = { url, init }
      return Response.json({
        model: 'gemini-3.8-flash',
        steps: [{ type: 'model_output', content: [{ type: 'text', text: 'OK' }] }],
        usage: { total_tokens: 2 },
      })
    },
  })
  assert.equal(captured.url, 'https://generativelanguage.googleapis.com/v1beta/interactions')
  assert.equal(captured.init.headers['x-goog-api-key'], 'server-test-key')
  assert.deepEqual(JSON.parse(captured.init.body), { model: 'gemini-3.8-flash', input: 'Return OK' })
  assert.equal(result.content, 'OK')
  assert.equal(result.model, 'gemini-3.8-flash')
})

test('rejects missing Gemini key before making a network request', async () => {
  let called = false
  await assert.rejects(
    generateGeminiText({ apiKey: '', model: 'gemini-3.8-flash', prompt: 'x', fetchImpl: async () => { called = true } }),
    { code: 'GEMINI_NOT_CONFIGURED' },
  )
  assert.equal(called, false)
})

test('maps Gemini rate limits to a safe user-facing error', async () => {
  await assert.rejects(
    generateGeminiText({
      apiKey: 'server-test-key',
      model: 'gemini-3.8-flash',
      prompt: 'x',
      fetchImpl: async () => Response.json({ error: { message: 'internal detail' } }, { status: 429 }),
    }),
    (error) => error.status === 429 && error.message.includes('rate limit') && !error.message.includes('internal detail'),
  )
})

test('rejects invalid model names without calling Gemini', async () => {
  let called = false
  await assert.rejects(
    generateGeminiText({ apiKey: 'server-test-key', model: '../bad', prompt: 'x', fetchImpl: async () => { called = true } }),
    { code: 'GEMINI_INVALID_MODEL' },
  )
  assert.equal(called, false)
})
