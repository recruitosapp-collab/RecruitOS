import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const [server, cloudStore] = await Promise.all([
  readFile(new URL('./index.js', import.meta.url), 'utf8'),
  readFile(new URL('./cloudStore.js', import.meta.url), 'utf8'),
])

const routeStart = server.indexOf("if (request.method === 'POST' && url.pathname === '/api/ai/generate')")
const routeEnd = server.indexOf("\n      return send(response, 404, { error: 'AI endpoint not found.' })", routeStart)
const route = routeStart >= 0 && routeEnd > routeStart ? server.slice(routeStart, routeEnd) : ''

test('cloud-backed AI generation reserves before calling the local model and settles the same generation ID', () => {
  assert.ok(route, 'AI generation route must exist')
  const reserve = route.indexOf('reserveAiCredit(usageMonth, task, generationId, actor.id)')
  const modelCall = route.indexOf("fetch('http://127.0.0.1:11434/api/tags'")
  const settle = route.indexOf('commitAiCreditUsage(usageMonth, task, generationId)')
  const release = route.indexOf('releaseAiCreditReservation(usageMonth, generationId)')
  assert.ok(reserve >= 0 && modelCall > reserve, 'durable reservation must precede provider execution')
  assert.ok(settle > modelCall, 'successful generation must settle the reservation')
  assert.ok(release > modelCall, 'failed generation must release the same reservation')
  assert.doesNotMatch(server, /recordCloudAiCreditUsage|recruitos_ai_credit_record_usage/)
  assert.doesNotMatch(cloudStore, /recordCloudAiCreditUsage|recruitos_ai_credit_record_usage/)
})

test('duplicate generation IDs are rejected before any local model call', () => {
  assert.ok(route.indexOf('if (reservation.duplicate)') >= 0)
  assert.ok(route.indexOf('if (reservation.duplicate)') < route.indexOf("fetch('http://127.0.0.1:11434/api/tags'"))
  assert.match(route, /AI_GENERATION_ALREADY_EXISTS/)
})

test('unlimited plan entitlements remain explicit null through the cloud RPC contract', () => {
  assert.match(server, /includedCredits: entitlements\.includedAiCredits,/)
  assert.doesNotMatch(server, /includedAiCredits\s*\?\?\s*0/)
  assert.match(cloudStore, /createAiCreditReservationClient\(\{ tenantId, rpc:/)
  assert.match(cloudStore, /reserveCloudAiCredit/)
  assert.match(cloudStore, /settleCloudAiCreditReservation/)
})

test('local-only generation keeps an in-process idempotency guard for concurrent duplicate requests', () => {
  assert.match(server, /const aiCreditReservationKeys = new Set\(\)/)
  assert.match(server, /aiCreditReservationKeys\.has\(generationId\)/)
  assert.match(server, /aiCreditReservationKeys\.add\(generationId\)/)
  assert.match(server, /aiCreditReservationKeys\.delete\(generationId\)/)
})
