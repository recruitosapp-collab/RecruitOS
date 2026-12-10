import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const migration = await readFile(new URL('../supabase/migrations/20261210030000_ai_credit_adjustment_idempotency_conflict.sql', import.meta.url), 'utf8')

test('cloud AI credit adjustment compares all business identity fields on duplicate keys', () => {
  for (const field of [
    'v_entry.credits_delta is distinct from p_credits_delta',
    'v_entry.month is distinct from v_month',
    'v_entry.reason is distinct from v_reason',
    'v_entry.actor_id is distinct from p_actor_id',
    "v_entry.entry_type is distinct from 'admin_adjustment'",
    "v_entry.bucket is distinct from 'admin'",
  ]) assert.ok(migration.includes(field), 'missing conflict comparison: ' + field)
})

test('cloud AI credit adjustment uses one UTC month value for insert and replay comparison', () => {
  assert.match(migration, /v_month text := to_char\(now\(\) at time zone 'UTC', 'YYYY-MM'\)/)
  assert.match(migration, /'admin', p_credits_delta,\s*v_month,/)
  assert.match(migration, /v_entry\.month is distinct from v_month/)
})

test('cloud AI credit adjustment serializes by tenant and returns conflict without another write', () => {
  assert.match(migration, /pg_advisory_xact_lock\(hashtext\('ai-credit-ledger:'/)
  assert.match(migration, /on conflict \(tenant_id, idempotency_key\) do nothing/)
  assert.match(migration, /'conflict', v_conflict/)
  assert.match(migration, /security invoker/i)
  assert.match(migration, /grant execute .* to service_role/i)
  assert.match(migration, /revoke execute .* from public, anon, authenticated/i)
})
