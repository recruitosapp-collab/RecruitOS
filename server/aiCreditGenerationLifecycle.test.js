import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { getAiCreditLedgerBalances } from './aiCreditLedger.js'
import {
  reserveLocalAiGeneration,
  settleLocalAiGeneration,
  releaseLocalAiGeneration,
} from './aiCreditGenerationLifecycle.js'

const at = new Date('2026-11-26T08:00:00.000Z')
const makeIds = (prefix = 'generation-test') => {
  let next = 0
  return () => prefix + '-' + (++next)
}
const settingsWithCredits = (credits = 2, enforcementEnabled = true) => ({
  billing: {
    planId: 'free',
    enforcementEnabled,
    entitlementOverrides: { includedAiCredits: credits },
  },
})

function reserve(settings = settingsWithCredits(), generationId = 'generation-1', overrides = {}) {
  return reserveLocalAiGeneration({
    settings,
    month: '2026-11',
    task: 'cv',
    generationId,
    at,
    idFactory: makeIds(),
    ...overrides,
  })
}

test('generation reserves a credit durably before the model call', () => {
  const result = reserve()
  const balances = getAiCreditLedgerBalances(result.settings.billing.aiCreditLedger, { month: '2026-11', at })
  assert.equal(result.state, 'reserved')
  assert.equal(result.changed, true)
  assert.equal(balances.availableByBucket.included, 1)
  assert.equal(balances.reservedByBucket.included, 1)
  assert.equal(result.settings.billing.aiUsageMonthly, undefined)
})

test('reservation idempotency prevents a retried request from starting a second generation', () => {
  const first = reserve()
  const retry = reserve(first.settings, 'generation-1')
  assert.equal(retry.duplicate, true)
  assert.equal(retry.state, 'reserved')
  assert.equal(retry.changed, false)
  assert.equal(retry.settings.billing.aiCreditLedger.length, first.settings.billing.aiCreditLedger.length)
})

test('finite entitlement blocks a second outstanding generation without overspending', () => {
  const first = reserve(settingsWithCredits(1), 'generation-a')
  const second = reserve(first.settings, 'generation-b')
  assert.equal(second.blocked, true)
  assert.equal(second.changed, false)
  const balances = getAiCreditLedgerBalances(second.settings.billing.aiCreditLedger, { month: '2026-11', at })
  assert.equal(balances.reservedByBucket.included, 1)
  assert.equal(balances.availableByBucket.included, 0)
})

test('successful generation settles once and increments the legacy usage summary once', () => {
  const first = reserve()
  const settled = settleLocalAiGeneration({
    settings: first.settings,
    month: '2026-11',
    task: 'cv',
    generationId: 'generation-1',
    at,
    idFactory: makeIds('settle'),
  })
  const duplicate = settleLocalAiGeneration({
    settings: settled.settings,
    month: '2026-11',
    task: 'cv',
    generationId: 'generation-1',
    at,
    idFactory: makeIds('retry'),
  })
  const balances = getAiCreditLedgerBalances(settled.settings.billing.aiCreditLedger, { month: '2026-11', at })
  assert.equal(settled.duplicate, false)
  assert.equal(duplicate.duplicate, true)
  assert.equal(duplicate.changed, false)
  assert.equal(settled.settings.billing.aiUsageMonthly['2026-11'].creditsUsed, 1)
  assert.equal(balances.availableByBucket.included, 1)
  assert.equal(balances.reservedByBucket.included, 0)
})

test('failed generation releases the hold and does not increment usage', () => {
  const first = reserve()
  const released = releaseLocalAiGeneration({
    settings: first.settings,
    generationId: 'generation-1',
    reason: 'Ollama returned an error before a successful response',
    at,
    idFactory: makeIds('release'),
  })
  const duplicate = releaseLocalAiGeneration({
    settings: released.settings,
    generationId: 'generation-1',
    at,
    idFactory: makeIds('retry-release'),
  })
  const balances = getAiCreditLedgerBalances(released.settings.billing.aiCreditLedger, { month: '2026-11', at })
  assert.equal(released.state, 'released')
  assert.equal(duplicate.duplicate, true)
  assert.equal(released.settings.billing.aiUsageMonthly, undefined)
  assert.equal(balances.availableByBucket.included, 2)
  assert.equal(balances.reservedByBucket.included, 0)
})

test('release cannot silently refund a generation that was already settled', () => {
  const first = reserve()
  const settled = settleLocalAiGeneration({
    settings: first.settings,
    month: '2026-11',
    task: 'cv',
    generationId: 'generation-1',
    at,
    idFactory: makeIds('settle'),
  })
  assert.throws(() => releaseLocalAiGeneration({
    settings: settled.settings,
    generationId: 'generation-1',
    at,
    idFactory: makeIds('release'),
  }), /Only an outstanding AI reservation/)
})

test('settlement rejects a task or month that differs from the original reservation', () => {
  const first = reserve()
  assert.throws(() => settleLocalAiGeneration({
    settings: first.settings,
    month: '2026-10',
    task: 'cv',
    generationId: 'generation-1',
    at,
    idFactory: makeIds('settle'),
  }), /does not match its reserved task and month/)
})

test('malformed stored ledger fails closed before another generation is reserved', () => {
  const malformed = settingsWithCredits()
  malformed.billing.aiCreditLedger = [{
    id: 'bad',
    type: 'usage',
    bucket: 'included',
    creditsDelta: 'one',
    month: '2026-11',
    idempotencyKey: 'bad-entry',
    createdAt: at.toISOString(),
  }]
  assert.throws(() => reserve(malformed), /malformed entries/)
})

test('unlimited plan credits use the unmetered bucket while still recording reservations', () => {
  const result = reserve(settingsWithCredits(null))
  const reservation = result.settings.billing.aiCreditLedger.find((entry) => entry.type === 'reservation')
  assert.equal(reservation.bucket, 'unmetered')
  assert.equal(reservation.creditsDelta, -1)
});

test('AI generation route reserves before Ollama and fails closed for cloud persistence', async () => {
  const source = await readFile(new URL('./index.js', import.meta.url), 'utf8')
  const reservation = source.indexOf('const reservation = await reserveAiCredit(usageMonth, task, generationId)')
  const ollama = source.indexOf("fetch('http://127.0.0.1:11434/api/chat'")
  const settlement = source.indexOf('const usageCommit = await commitAiCreditUsage(usageMonth, task, generationId)')
  assert.ok(reservation >= 0 && ollama > reservation && settlement > ollama)
  assert.match(source, /AI_CREDIT_RESERVATION_UNAVAILABLE/)
  assert.doesNotMatch(source, /const aiCreditReservations = new Map\\(\\)/)
  assert.match(source, /auditEvent\\(actor, 'reserved', 'AI credit reservation'/)
  assert.match(source, /auditEvent\\(actor, 'released', 'AI credit reservation'/)
})
