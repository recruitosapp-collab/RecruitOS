import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const migrationUrl = new URL('../supabase/migrations/20261126094000_recruitos_ai_credit_reservation_rpcs.sql', import.meta.url)
const verificationUrl = new URL('../supabase/verification/ai_credit_reservation_rpcs.sql', import.meta.url)

test('cloud AI reservation migration adds append-only reservation ledger event types', async () => {
  const sql = await readFile(migrationUrl, 'utf8')
  assert.match(sql, /'reservation',\s*'reservation_release'/)
  assert.match(sql, /credits_delta < 0/)
  assert.match(sql, /credits_delta > 0/)
  assert.match(sql, /ai_credit_ledger_generation_lookup_idx/)
  assert.match(sql, /not valid/i)
})

test('reserve RPC validates calendar month, explicit unlimited semantics and tenant serialization', async () => {
  const sql = await readFile(migrationUrl, 'utf8')
  assert.match(sql, /recruitos_ai_credit_reserve/)
  assert.ok(sql.includes("p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])
  assert.match(sql, /p_included_credits is not null and p_included_credits < 0/)
  assert.match(sql, /pg_advisory_xact_lock/)
  assert.match(sql, /ai-reservation:/)
  assert.match(sql, /included-grant:/)
  assert.match(sql, /'unmetered'/)
  assert.match(sql, /for update/i)
  assert.match(sql, /on conflict \(tenant_id, idempotency_key\) do nothing/i)
  assert.match(sql, /Purchased\/admin buckets are intentionally not spent/)
  assert.match(sql, /security invoker/i)
})

test('settlement and pre-success release are separate atomic ledger transitions', async () => {
  const sql = await readFile(migrationUrl, 'utf8')
  assert.match(sql, /recruitos_ai_credit_settle/)
  assert.match(sql, /recruitos_ai_credit_release/)
  assert.match(sql, /Released reservation when settling successful AI generation/)
  assert.match(sql, /Successful AI generation \(reservation settled\)/)
  assert.match(sql, /AI credit reservation was already released before settlement/)
  assert.match(sql, /A settled AI generation cannot be released as a pre-success failure/)
})

test('refund RPC requires explicit approval attribution and only refunds settled generations', async () => {
  const sql = await readFile(migrationUrl, 'utf8')
  assert.match(sql, /recruitos_ai_credit_refund/)
  assert.match(sql, /p_approved_by is null/)
  assert.match(sql, /p_approval_reference is null/)
  assert.match(sql, /Only a verified settled AI generation can be refunded/)
  assert.match(sql, /v_refund_reason/)
})

test('all cloud reservation RPCs are service-role-only', async () => {
  const sql = await readFile(migrationUrl, 'utf8')
  for (const name of [
    'recruitos_ai_credit_reserve',
    'recruitos_ai_credit_settle',
    'recruitos_ai_credit_release',
    'recruitos_ai_credit_refund',
  ]) {
    assert.match(sql, new RegExp('revoke execute on function public\\.' + name + '[\\s\\S]*?from public, anon, authenticated', 'i'))
    assert.match(sql, new RegExp('grant execute on function public\\.' + name + '[\\s\\S]*?to service_role', 'i'))
  }
})

test('verification query is read-only and checks RPC grants and ledger constraints', async () => {
  const sql = await readFile(verificationUrl, 'utf8')
  assert.match(sql, /to_regprocedure/)
  assert.match(sql, /has_function_privilege/)
  assert.match(sql, /pg_constraint/)
  assert.match(sql, /ai_credit_ledger_reservation_shape_check/)
  assert.doesNotMatch(sql, /^\s*(insert|update|delete|alter|create|drop|truncate)\b/im)
})
"))
  assert.match(sql, /p_included_credits is not null and p_included_credits < 0/)
  assert.match(sql, /pg_advisory_xact_lock/)
  assert.match(sql, /ai-reservation:/)
  assert.match(sql, /included-grant:/)
  assert.match(sql, /'unmetered'/)
  assert.match(sql, /for update/i)
  assert.match(sql, /on conflict \(tenant_id, idempotency_key\) do nothing/i)
})

test('settlement and pre-success release are separate atomic ledger transitions', async () => {
  const sql = await readFile(migrationUrl, 'utf8')
  assert.match(sql, /recruitos_ai_credit_settle/)
  assert.match(sql, /recruitos_ai_credit_release/)
  assert.match(sql, /Released reservation when settling successful AI generation/)
  assert.match(sql, /Successful AI generation \(reservation settled\)/)
  assert.match(sql, /AI credit reservation was already released before settlement/)
  assert.match(sql, /A settled AI generation cannot be released as a pre-success failure/)
})

test('refund RPC requires explicit approval attribution and only refunds settled generations', async () => {
  const sql = await readFile(migrationUrl, 'utf8')
  assert.match(sql, /recruitos_ai_credit_refund/)
  assert.match(sql, /p_approved_by is null/)
  assert.match(sql, /p_approval_reference is null/)
  assert.match(sql, /Only a verified settled AI generation can be refunded/)
  assert.match(sql, /v_refund_reason/)
})

test('all cloud reservation RPCs are service-role-only', async () => {
  const sql = await readFile(migrationUrl, 'utf8')
  for (const name of [
    'recruitos_ai_credit_reserve',
    'recruitos_ai_credit_settle',
    'recruitos_ai_credit_release',
    'recruitos_ai_credit_refund',
  ]) {
    assert.match(sql, new RegExp('revoke execute on function public\\.' + name + '[\\s\\S]*?from public, anon, authenticated', 'i'))
    assert.match(sql, new RegExp('grant execute on function public\\.' + name + '[\\s\\S]*?to service_role', 'i'))
  }
})

test('verification query is read-only and checks RPC grants and ledger constraints', async () => {
  const sql = await readFile(verificationUrl, 'utf8')
  assert.match(sql, /to_regprocedure/)
  assert.match(sql, /has_function_privilege/)
  assert.match(sql, /pg_constraint/)
  assert.match(sql, /ai_credit_ledger_reservation_shape_check/)
  assert.doesNotMatch(sql, /^\s*(insert|update|delete|alter|create|drop|truncate)\b/im)
})
