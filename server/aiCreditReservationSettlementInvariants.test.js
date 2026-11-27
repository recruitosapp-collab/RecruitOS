import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { normalizeAiCreditSettlementResult } from './aiCreditReservation.js'

const migration = await readFile(new URL('../supabase/migrations/20261127123000_recruitos_ai_credit_settlement_metadata_guard.sql', import.meta.url), 'utf8')
const postflight = await readFile(new URL('../supabase/verification/ai_credit_settlement_metadata_postflight.sql', import.meta.url), 'utf8')
const functionBody = migration.match(/create or replace function public\\.recruitos_ai_credit_settle_reservation\\([\\s\\S]*?as \\$function\\$([\\s\\S]*?)\\$function\\$/i)?.[1] || ''

test('settlement adapter rejects an expired reservation reported as allowed', () => {
  assert.throws(() => normalizeAiCreditSettlementResult({ allowed: true, status: 'expired' }), /expired AI credit reservation/)
})

test('settlement adapter requires the immutable ledger row for committed success', () => {
  assert.throws(() => normalizeAiCreditSettlementResult({ allowed: true, status: 'committed' }), /must include its immutable ledger entry/)
  const value = normalizeAiCreditSettlementResult({ allowed: true, status: 'committed', entry: { id: 'ledger-1', credits_delta: -1 } })
  assert.equal(value.entry.id, 'ledger-1')
})

test('settlement adapter rejects ledger entries on release or expiry', () => {
  for (const status of ['released', 'expired']) {
    assert.throws(() => normalizeAiCreditSettlementResult({ allowed: false, status, entry: { id: 'unexpected' } }), /non-committed AI credit reservation/)
  }
})

test('hardening migration replaces only the durable settlement RPC', () => {
  assert.equal((migration.match(/create or replace function/gi) || []).length, 1)
  assert.match(migration, /to_regclass\\('public\\.ai_credit_ledger'\\)/)
  assert.match(migration, /to_regclass\\('public\\.ai_credit_reservations'\\)/)
  assert.match(migration, /to_regprocedure\\('public\\.recruitos_ai_credit_settle_reservation\\(uuid,text,text\\)'\\)/)
  assert.doesNotMatch(migration, /\\b(create|drop|alter)\\s+table\\b/i)
})

test('settlement keeps tenant lock and row lock before immutable ledger comparison', () => {
  assert.ok(functionBody.indexOf("pg_catalog.pg_advisory_xact_lock(") >= 0)
  assert.ok(functionBody.indexOf('for update') > functionBody.indexOf('pg_advisory_xact_lock'))
  assert.ok(functionBody.indexOf('v_entry.month is distinct from v_reservation.month') > functionBody.indexOf('select * into v_entry'))
  assert.ok(functionBody.indexOf("raise exception 'Existing AI ledger entry conflicts with its reservation'") > functionBody.indexOf('v_entry.expires_at is distinct from v_reservation.credit_expires_at'))
})

test('settlement verifies every immutable accounting field before accepting an existing usage row', () => {
  for (const fragment of [
    "v_entry.entry_type <> 'usage'",
    'v_entry.reference_id is distinct from p_generation_id',
    'v_entry.task is distinct from v_reservation.task',
    'v_entry.bucket is distinct from v_reservation.bucket',
    'v_entry.credits_delta <> -v_reservation.credits',
    'v_entry.month is distinct from v_reservation.month',
    'v_entry.actor_id is distinct from v_reservation.actor_id',
    'v_entry.expires_at is distinct from v_reservation.credit_expires_at',
  ]) assert.ok(functionBody.includes(fragment), `missing immutable comparison: ${fragment}`)
})

test('settlement remains append-only and uses the reservation expiry snapshot', () => {
  assert.match(functionBody, /insert into public\\.ai_credit_ledger/)
  assert.match(functionBody, /v_reservation\\.credit_expires_at/)
  assert.doesNotMatch(functionBody, /update public\\.ai_credit_ledger|delete from public\\.ai_credit_ledger/i)
})

test('migration retains fixed search path and service-role-only settlement execution', () => {
  assert.match(migration, /security invoker\\s+set search_path = pg_catalog, pg_temp/i)
  assert.match(migration, /revoke all on function public\\.recruitos_ai_credit_settle_reservation\\(uuid, text, text\\)\\s+from public, anon, authenticated/i)
  assert.match(migration, /grant execute on function public\\.recruitos_ai_credit_settle_reservation\\(uuid, text, text\\)\\s+to service_role/i)
})

test('settlement postflight is catalog-only and checks all immutable metadata guards', () => {
  assert.match(postflight, /pg_catalog\\.pg_get_functiondef/)
  for (const fragment of ['checks_month', 'checks_actor', 'checks_credit_expiry', 'checks_generation_reference', 'checks_amount', 'service_can_settle', 'not g.anon_can_settle', 'not g.authenticated_can_settle']) {
    assert.ok(postflight.includes(fragment))
  }
  assert.doesNotMatch(postflight, /\\b(insert|update|delete|truncate)\\s+(into\\s+)?public\\./i)
})
