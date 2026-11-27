import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const migration = await readFile(new URL('../supabase/migrations/20261127110000_recruitos_ai_credit_reservations.sql', import.meta.url), 'utf8')
const reserveStart = migration.indexOf('create or replace function public.recruitos_ai_credit_reserve')
const settleStart = migration.indexOf('create or replace function public.recruitos_ai_credit_settle_reservation', reserveStart)
const reserveSql = reserveStart >= 0 && settleStart > reserveStart ? migration.slice(reserveStart, settleStart) : ''

test('reservation validates an existing monthly grant against the current entitlement snapshot', () => {
  assert.ok(reserveSql.length > 0)
  const lock = reserveSql.indexOf("pg_advisory_xact_lock(hashtext('ai-credit-ledger:'")
  const grantInsert = reserveSql.indexOf('insert into public.ai_credit_ledger')
  const grantCheck = reserveSql.indexOf('select * into v_existing_grant')
  const legacyUsage = reserveSql.indexOf('-- Preserve usage recorded by the legacy monthly meter')
  const balance = reserveSql.indexOf('into v_included_balance')
  assert.ok(lock >= 0 && grantInsert > lock && grantCheck > grantInsert)
  assert.ok(legacyUsage > grantCheck && balance > grantCheck)
  assert.match(reserveSql, /v_existing_grant\.entry_type is distinct from 'included_grant'/)
  assert.match(reserveSql, /v_existing_grant\.bucket is distinct from 'included'/)
  assert.match(reserveSql, /v_existing_grant\.credits_delta is distinct from p_included_credits/)
  assert.match(reserveSql, /v_existing_grant\.month is distinct from p_month/)
  assert.match(reserveSql, /v_existing_grant\.expires_at is distinct from v_grant_expires/)
  assert.match(reserveSql, /p_included_credits = 0/)
  assert.match(reserveSql, /Monthly AI credit grant conflicts with the current entitlement snapshot/)
})

test('monthly grant guard remains tenant-scoped and under the shared reservation lock', () => {
  assert.match(reserveSql, /where tenant_id = p_tenant_id and idempotency_key = v_grant_key/)
  assert.ok(reserveSql.indexOf("pg_advisory_xact_lock(hashtext('ai-credit-ledger:'") < reserveSql.indexOf('select * into v_existing_grant'))
  assert.match(reserveSql, /if found and p_included_credits is not null then/)
})
