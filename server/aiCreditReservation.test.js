import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  AI_CREDIT_RESERVATION_TTL_SECONDS,
  normalizeAiCreditReservationInput,
  normalizeAiCreditReservationResult,
  normalizeAiCreditSettlementResult,
} from './aiCreditReservation.js'

const migration = await readFile(new URL('../supabase/migrations/20261127110000_recruitos_ai_credit_reservations.sql', import.meta.url), 'utf8')
const postflight = await readFile(new URL('../supabase/verification/ai_credit_reservation_postflight.sql', import.meta.url), 'utf8')
const serverIndex = await readFile(new URL('./index.js', import.meta.url), 'utf8')
const cloudStore = await readFile(new URL('./cloudStore.js', import.meta.url), 'utf8')
const backupRoutes = await readFile(new URL('../worker-api/backupRoutes.js', import.meta.url), 'utf8')
const reservationId = 'a7f4c8d1-2e3b-4a5c-8d9e-0123456789ab'

test('reservation input normalizes the generation key and defaults the TTL', () => {
  const value = normalizeAiCreditReservationInput({
    month: '2026-11', task: 'cv', generationId: ' generation-1 ',
    includedCredits: 50, priorUsageCredits: 4, enforcementEnabled: true, actorId: 'owner-1',
  })
  assert.equal(value.generationId, 'generation-1')
  assert.equal(value.ttlSeconds, AI_CREDIT_RESERVATION_TTL_SECONDS)
  assert.equal(value.includedCredits, 50)
  assert.equal(value.actorId, 'owner-1')
})

test('reservation input supports explicitly unlimited entitlements', () => {
  const value = normalizeAiCreditReservationInput({
    month: '2026-11', task: 'match', generationId: 'generation-2',
    includedCredits: null, priorUsageCredits: 0, enforcementEnabled: true,
  })
  assert.equal(value.includedCredits, null)
})

test('reservation input rejects invalid months, tasks, keys and numeric bounds', () => {
  const base = { month: '2026-11', task: 'cv', generationId: 'generation-3', includedCredits: 50, enforcementEnabled: false }
  for (const patch of [
    { month: '2026-13' }, { month: '2026-1' }, { task: 'delete' },
    { generationId: '   ' }, { generationId: 'x'.repeat(129) },
    { includedCredits: -1 }, { includedCredits: 1.5 }, { priorUsageCredits: -1 },
    { enforcementEnabled: 'true' }, { ttlSeconds: 59 }, { ttlSeconds: 1801 },
  ]) assert.throws(() => normalizeAiCreditReservationInput({ ...base, ...patch }))
})

test('allowed reservation requires a durable ID, status and supported bucket', () => {
  const value = normalizeAiCreditReservationResult({
    allowed: true, duplicate: false, status: 'reserved', reservationId,
    bucket: 'included', check: { limit: 50, used: 4, remaining: 45 },
  })
  assert.equal(value.allowed, true)
  assert.equal(value.reservationId, reservationId)
  assert.equal(value.check.remaining, 45)
})

test('blocked reservation preserves a safe credit check without exposing content', () => {
  const value = normalizeAiCreditReservationResult({
    allowed: false, blocked: true, duplicate: false, reason: 'AI credits exhausted',
    check: { limit: 50, used: 50, remaining: 0 },
  })
  assert.equal(value.allowed, false)
  assert.equal(value.check.used, 50)
  assert.equal(value.reason, 'AI credits exhausted')
})

test('duplicate in-progress reservations are denied and identified', () => {
  const value = normalizeAiCreditReservationResult({
    allowed: false, duplicate: true, status: 'reserved', reservationId,
    reason: 'Generation is already in progress',
  })
  assert.equal(value.allowed, false)
  assert.equal(value.duplicate, true)
  assert.equal(value.status, 'reserved')
})

test('duplicate completed generations are denied before invoking the model again', () => {
  const value = normalizeAiCreditReservationResult({
    allowed: false, duplicate: true, status: 'committed',
    reason: 'Generation already exists in the AI credit ledger',
  })
  assert.equal(value.allowed, false)
  assert.equal(value.status, 'committed')
})

test('reservation result rejects malformed IDs, buckets, statuses and missing fields', () => {
  assert.throws(() => normalizeAiCreditReservationResult({ allowed: true, status: 'reserved', bucket: 'included' }))
  assert.throws(() => normalizeAiCreditReservationResult({ allowed: true, status: 'reserved', reservationId: 'bad', bucket: 'included' }))
  assert.throws(() => normalizeAiCreditReservationResult({ allowed: true, status: 'reserved', reservationId, bucket: 'admin' }))
  assert.throws(() => normalizeAiCreditReservationResult({ allowed: false, duplicate: true }))
  assert.throws(() => normalizeAiCreditReservationResult({ allowed: 'yes' }))
})

test('successful settlement returns the committed ledger entry', () => {
  const entry = { id: 'ledger-id', entry_type: 'usage', credits_delta: -1 }
  const value = normalizeAiCreditSettlementResult({ allowed: true, duplicate: false, status: 'committed', entry })
  assert.equal(value.status, 'committed')
  assert.equal(value.entry, entry)
})

test('failed settlement releases the reservation without a ledger entry', () => {
  const value = normalizeAiCreditSettlementResult({ allowed: true, duplicate: false, status: 'released' })
  assert.equal(value.status, 'released')
  assert.equal(value.entry, null)
})

test('expired settlement is not treated as a successful charge', () => {
  const value = normalizeAiCreditSettlementResult({
    allowed: false, duplicate: false, status: 'expired', reason: 'AI credit reservation expired before settlement',
  })
  assert.equal(value.allowed, false)
  assert.equal(value.status, 'expired')
})

test('settlement rejects unknown terminal states and malformed responses', () => {
  assert.throws(() => normalizeAiCreditSettlementResult({ allowed: true, status: 'reserved' }))
  assert.throws(() => normalizeAiCreditSettlementResult({ allowed: 1, status: 'committed' }))
})

test('reservation and settlement serialize on the same tenant ledger advisory lock', () => {
  const functions = migration.match(/create or replace function public\.recruitos_ai_credit_(?:reserve|settle_reservation)\([\s\S]*?as \$\$[\s\S]*?\$\$;/g) || []
  assert.equal(functions.length, 2)
  assert.ok(functions.every((body) => body.includes("pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text))")))
})

test('active reservations are subtracted before a new credit is granted', () => {
  assert.match(migration, /status = 'reserved'[\s\S]*?expires_at > v_now/)
  assert.match(migration, /v_available := v_included_balance - v_reserved/)
  assert.match(migration, /if p_enforcement_enabled and p_included_credits is not null and v_available < 1 then/)
})

test('abandoned reservations expire before balance calculation', () => {
  assert.match(migration, /set status = 'expired', settled_at = v_now[\s\S]*?status = 'reserved'[\s\S]*?expires_at <= v_now/)
  assert.match(migration, /p_ttl_seconds < 60 or p_ttl_seconds > 1800/)
})

test('successful settlement inserts one idempotent usage entry and links it to the reservation', () => {
  assert.match(migration, /v_usage_key text := 'ai-generation:' \|\| p_generation_id/)
  assert.match(migration, /on conflict \(tenant_id, idempotency_key\)/)
  assert.match(migration, /set status = 'committed', ledger_entry_id = v_entry\.id, settled_at = v_now/)
})

test('failed settlement releases a reservation without inserting a usage entry', () => {
  const start = migration.indexOf("if p_outcome = 'failure' then")
  const end = migration.indexOf("select * into v_entry", start)
  assert.ok(start >= 0 && end > start)
  const failureBranch = migration.slice(start, end)
  assert.match(failureBranch, /set status = 'released', settled_at = v_now/)
  assert.doesNotMatch(failureBranch, /insert into public\.ai_credit_ledger/)
})

test('reservation identity is immutable and only terminal transitions are allowed', () => {
  assert.match(migration, /recruitos_guard_ai_credit_reservation_update/)
  assert.match(migration, /AI credit reservation identity is immutable/)
  assert.match(migration, /old\.status <> 'reserved' or new\.status not in \('committed', 'released', 'expired'\)/)
})

test('legacy post-generation usage RPC is revoked to prevent reservation bypass', () => {
  assert.match(migration, /revoke execute on function public\.recruitos_ai_credit_record_usage[\s\S]*?from public, anon, authenticated, service_role/)
  assert.match(migration, /grant execute on function public\.recruitos_ai_credit_reserve[\s\S]*?to service_role/)
  assert.match(migration, /grant execute on function public\.recruitos_ai_credit_settle_reservation[\s\S]*?to service_role/)
})

test('reservation table is forced RLS and browser roles receive no privileges', () => {
  assert.match(migration, /alter table public\.ai_credit_reservations enable row level security/)
  assert.match(migration, /alter table public\.ai_credit_reservations force row level security/)
  assert.match(migration, /revoke all on table public\.ai_credit_reservations from public, anon, authenticated/)
})

test('postflight is catalog-only and does not mutate billing data', () => {
  assert.match(postflight, /pg_class/)
  assert.match(postflight, /pg_proc/)
  assert.match(postflight, /ai_credit_reservation_postflight/)
  assert.doesNotMatch(postflight, /\b(insert|update|delete|truncate)\s+(into\s+)?public\./i)
})

test('reservation RPCs pin search_path to pg_catalog and pg_temp', () => {
  assert.equal((migration.match(/set search_path = pg_catalog, pg_temp/g) || []).length, 3)
  assert.match(postflight, /search_path=pg_catalog, pg_temp/)
  assert.doesNotMatch(migration, /search_path = public/)
})

test('settlement remains compatible with the append-only AI credit ledger', () => {
  assert.match(migration, /insert into public\.ai_credit_ledger/)
  assert.doesNotMatch(migration, /update public\.ai_credit_ledger|delete from public\.ai_credit_ledger/i)
})

test('cloud adapter uses only the durable reserve and settle RPCs', () => {
  assert.match(cloudStore, /recruitos_ai_credit_reserve/)
  assert.match(cloudStore, /recruitos_ai_credit_settle_reservation/)
  assert.doesNotMatch(cloudStore, /recordCloudAiCreditUsage/)
})

test('AI API reserves and rejects duplicate keys before contacting Ollama', () => {
  const start = serverIndex.indexOf("if (request.method === 'POST' && url.pathname === '/api/ai/generate')")
  const end = serverIndex.indexOf("return send(response, 404, { error: 'AI endpoint not found.' })", start)
  const route = serverIndex.slice(start, end)
  assert.ok(start >= 0 && end > start)
  assert.ok(route.indexOf('reserveAiCredit(usageMonth, task, generationId, actor.id)') < route.indexOf("fetch('http://127.0.0.1:11434/api/tags'"))
  assert.ok(route.indexOf('if (reservation.duplicate)') < route.indexOf("fetch('http://127.0.0.1:11434/api/tags'"))
})

test('AI API settles non-empty output and releases unsuccessful generations', () => {
  const start = serverIndex.indexOf("if (request.method === 'POST' && url.pathname === '/api/ai/generate')")
  const end = serverIndex.indexOf("return send(response, 404, { error: 'AI endpoint not found.' })", start)
  const route = serverIndex.slice(start, end)
  assert.ok(route.indexOf('if (!generatedContent)') < route.indexOf('commitAiCreditUsage(usageMonth, task, generationId)'))
  assert.match(route, /releaseAiCreditReservation\(usageMonth, reservation\)/)
  assert.match(serverIndex, /settleCloudAiCreditReservation\(\{ generationId: reservation\.generationId, outcome: 'failure' \}\)/)
})

test('workspace backups include settled AI ledger history but not in-flight reservations', () => {
  assert.match(backupRoutes, /readAiCreditLedgerForBackup\(\)/)
  assert.match(backupRoutes, /ai_credit_ledger/)
  assert.doesNotMatch(backupRoutes, /ai_credit_reservations|aiCreditReservations/)
})
