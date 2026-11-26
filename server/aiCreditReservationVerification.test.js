import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const verificationUrl = new URL('../supabase/verification/ai_credit_reservation_rpcs.sql', import.meta.url)

test('staging verification checks all four RPCs and their execution/security posture', async () => {
  const sql = await readFile(verificationUrl, 'utf8')
  for (const name of [
    'recruitos_ai_credit_reserve',
    'recruitos_ai_credit_settle',
    'recruitos_ai_credit_release',
    'recruitos_ai_credit_refund',
  ]) assert.ok(sql.includes(name), name + ' must be inspected')
  assert.match(sql, /security_definer/)
  assert.match(sql, /fixed_search_path/)
  assert.match(sql, /tenant_advisory_lock_present/)
  assert.match(sql, /anon_can_execute/)
  assert.match(sql, /authenticated_can_execute/)
  assert.match(sql, /service_role_can_execute/)
})

test('staging verification reconciles every tenant-linked reservation lifecycle event', async () => {
  const sql = await readFile(verificationUrl, 'utf8')
  for (const alias of [
    'malformed_reservations',
    'inconsistent_usage_entries',
    'settlements_missing_release',
    'inconsistent_release_entries',
    'inconsistent_refund_entries',
    'orphan_generation_usage',
    'orphan_reservation_releases',
    'orphan_ai_refunds',
  ]) assert.ok(sql.includes(alias), alias + ' must be reported')
  assert.match(sql, /u\.tenant_id = r\.tenant_id/)
  assert.match(sql, /rel\.tenant_id = r\.tenant_id/)
  assert.match(sql, /f\.tenant_id = r\.tenant_id/)
})

test('stale holds are reported for human review and never mutated by the verification script', async () => {
  const sql = await readFile(verificationUrl, 'utf8')
  assert.match(sql, /stale_outstanding_reservations/)
  assert.match(sql, /now\(\) - interval '15 minutes'/)
  assert.match(sql, /human-review signal/)
  assert.doesNotMatch(sql, /^\s*(insert|update|delete|alter|create|drop|truncate)\b/im)
})

test('release and refund integrity checks require actor attribution and approval references', async () => {
  const sql = await readFile(verificationUrl, 'utf8')
  assert.match(sql, /unapproved_pre_success_releases/)
  assert.match(sql, /release_actor_id/)
  assert.match(sql, /approval-ref:/)
  assert.match(sql, /refund_actor_id/)
  assert.match(sql, /inconsistent_refund_entries/)
})
