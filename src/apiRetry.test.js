import test from 'node:test'
import assert from 'node:assert/strict'
import { fetchWithRetry } from './apiRetry.js'

test('retries transient 429 and succeeds without exposing the initial failure', async () => {
  let calls = 0
  const delays = []
  const fetchImpl = async () => {
    calls += 1
    return calls < 3 ? new Response('limited', { status: 429, headers: { 'Retry-After': '1' } }) : Response.json({ ok: true })
  }
  const response = await fetchWithRetry('/api/auth/setup-status', { fetchImpl, wait: async (ms) => delays.push(ms) })
  assert.equal(calls, 3)
  assert.deepEqual(delays, [1000, 1000])
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { ok: true })
})

test('honors Retry-After but caps the wait', async () => {
  const delays = []
  let calls = 0
  const response = await fetchWithRetry('/api/health', {
    fetchImpl: async () => { calls += 1; return new Response('limited', { status: 429, headers: { 'Retry-After': '45' } }) },
    wait: async (ms) => delays.push(ms),
    maxDelayMs: 3000,
  })
  assert.equal(calls, 3)
  assert.deepEqual(delays, [3000, 3000])
  assert.equal(response.status, 429)
})

test('does not retry non-transient responses', async () => {
  let calls = 0
  const response = await fetchWithRetry('/api/auth/session', {
    fetchImpl: async () => { calls += 1; return new Response('unauthorized', { status: 401 }) },
    wait: async () => assert.fail('should not wait'),
  })
  assert.equal(calls, 1)
  assert.equal(response.status, 401)
})
