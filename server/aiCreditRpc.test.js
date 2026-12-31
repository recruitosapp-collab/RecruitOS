import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeAiCreditUsageRpcResult, resolveAiGenerationIdempotencyKey } from './aiCreditRpc.js'

const request = { month: '2026-12', task: 'cv', generationId: 'generation-123' }
const entry = {
  id: 'entry-1',
  entry_type: 'usage',
  bucket: 'included',
  credits_delta: -1,
  month: request.month,
  task: request.task,
  idempotency_key: 'ai-generation:' + request.generationId,
  reference_id: request.generationId,
}

test('AI usage RPC accepts a new matching ledger entry', () => {
  assert.deepEqual(normalizeAiCreditUsageRpcResult({ duplicate: false, entry }, request), {
    duplicate: false, blocked: false, conflict: false, entry,
  })
})

test('AI usage RPC treats an identical idempotent replay as a duplicate', () => {
  assert.deepEqual(normalizeAiCreditUsageRpcResult({ duplicate: true, entry }, request), {
    duplicate: true, blocked: false, conflict: false, entry,
  })
})

test('AI usage RPC reports a conflicting replay when generation identity differs', () => {
  const conflicting = { ...entry, task: 'jd' }
  assert.deepEqual(normalizeAiCreditUsageRpcResult({ duplicate: true, entry: conflicting }, request), {
    duplicate: true, blocked: false, conflict: true, entry: conflicting,
  })
})

test('AI usage RPC reports a conflicting replay when the month differs', () => {
  const conflicting = { ...entry, month: '2026-11' }
  assert.equal(normalizeAiCreditUsageRpcResult({ duplicate: true, entry: conflicting }, request).conflict, true)
})

test('AI usage RPC preserves a blocked result without creating an entry', () => {
  assert.deepEqual(normalizeAiCreditUsageRpcResult({ blocked: true, reason: 'AI credits exhausted' }, request), {
    duplicate: false, blocked: true, conflict: false, entry: null,
  })
})

test('AI usage RPC rejects malformed or mismatched non-duplicate results', () => {
  assert.throws(() => normalizeAiCreditUsageRpcResult(null, request), /invalid result/)
  assert.throws(() => normalizeAiCreditUsageRpcResult({ duplicate: false }, request), /invalid result/)
  assert.throws(() => normalizeAiCreditUsageRpcResult({ duplicate: false, entry: { ...entry, task: 'jd' } }, request), /does not match/)
  assert.throws(() => normalizeAiCreditUsageRpcResult({ blocked: true, duplicate: true }, request), /inconsistent blocked/)
})


test('AI usage replay preflight allows an identical existing entry', async () => {
  const { isAiCreditUsageReplayConflict } = await import('./aiCreditRpc.js')
  assert.equal(isAiCreditUsageReplayConflict({
    type: 'usage',
    idempotencyKey: 'ai-generation:' + request.generationId,
    referenceId: request.generationId,
    month: request.month,
    task: request.task,
    creditsDelta: -1,
  }, request), false)
})

test('AI usage replay preflight rejects existing entries with mismatched identity or delta', async () => {
  const { isAiCreditUsageReplayConflict } = await import('./aiCreditRpc.js')
  const matching = {
    type: 'usage',
    idempotencyKey: 'ai-generation:' + request.generationId,
    referenceId: request.generationId,
    month: request.month,
    task: request.task,
    creditsDelta: -1,
  }
  for (const change of [
    { task: 'jd' },
    { month: '2026-11' },
    { referenceId: 'another-generation' },
    { idempotencyKey: 'ai-generation:another-generation' },
    { creditsDelta: -2 },
    { type: 'adjustment' },
  ]) {
    assert.equal(isAiCreditUsageReplayConflict({ ...matching, ...change }, request), true)
  }
})


test('AI generation idempotency key preserves valid client keys without truncation', () => {
  assert.equal(resolveAiGenerationIdempotencyKey('generation-123', 'fallback-id'), 'generation-123')
  const maximum = 'x'.repeat(128)
  assert.equal(resolveAiGenerationIdempotencyKey(maximum, 'fallback-id'), maximum)
})

test('AI generation idempotency key rejects malformed and overlong client keys', () => {
  for (const value of [42, {}, 'x'.repeat(129), ' leading', 'trailing ', '\\t']) {
    assert.equal(resolveAiGenerationIdempotencyKey(value, 'fallback-id'), null)
  }
})

test('AI generation idempotency key uses a fresh fallback when omitted or empty', () => {
  assert.equal(resolveAiGenerationIdempotencyKey(undefined, 'fallback-id'), 'fallback-id')
  assert.equal(resolveAiGenerationIdempotencyKey(null, 'fallback-id'), 'fallback-id')
  assert.equal(resolveAiGenerationIdempotencyKey('', 'fallback-id'), 'fallback-id')
})
