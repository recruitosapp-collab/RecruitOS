import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const sql = await readFile(new URL('../supabase/migrations/20261128050000_recruitos_ai_processing_consent_lifecycle.sql', import.meta.url), 'utf8')

test('creates tenant-scoped append-only AI consent change history', () => {
  assert.match(sql, /create table if not exists public\.ai_processing_consent_events/i)
  assert.match(sql, /unique \(tenant_id, idempotency_key\)/i)
  assert.match(sql, /alter table public\.ai_processing_consent_events enable row level security/i)
  assert.match(sql, /alter table public\.ai_processing_consent_events force row level security/i)
  assert.match(sql, /before update or delete on public\.ai_processing_consent_events/i)
})
test('keeps consent persistence RPCs service-role-only and browser table access revoked', () => {
  assert.match(sql, /revoke all on table public\.ai_processing_consent_events from public, anon, authenticated, service_role/i)
  assert.match(sql, /revoke all on function public\.recruitos_set_ai_processing_consent[\s\S]*?from public, anon, authenticated, service_role/i)
  assert.match(sql, /grant execute on function public\.recruitos_set_ai_processing_consent[\s\S]*?to service_role/i)
  assert.match(sql, /grant execute on function public\.recruitos_read_ai_processing_consent[\s\S]*?to service_role/i)
})
test('binds consent changes to an active tenant member and current candidate record', () => {
  assert.match(sql, /workspace_memberships[\s\S]*?status = 'active'/i)
  assert.match(sql, /workspace_stores[\s\S]*?store_key = 'workspace'[\s\S]*?jsonb_array_elements/i)
  assert.match(sql, /p_subject_ref::text/i)
})
test('uses the same tenant lock as AI generation plus idempotency and hashed evidence', () => {
  assert.match(sql, /pg_advisory_xact_lock\(hashtext\('ai-credit-ledger:'/i)
  assert.match(sql, /evidence_ref_hash/i)
  assert.match(sql, /request_hash/i)
  assert.match(sql, /unique \(tenant_id, idempotency_key\)/i)
  assert.match(sql, /where e\.tenant_id = p_tenant_id and e\.idempotency_key = p_idempotency_key/i)
})
test('rechecks candidate existence during AI authorization so stale consent cannot authorize a deleted record', () => {
  const start = sql.indexOf('create or replace function public.recruitos_authorize_ai_processing')
  const end = sql.indexOf('\n$$;', start)
  assert.ok(start >= 0 && end > start)
  const body = sql.slice(start, end)
  assert.match(body, /workspace_stores/i)
  assert.match(body, /store_key = 'workspace'/i)
  assert.match(body, /jsonb_array_elements/i)
})


test('requires the preceding Cashfree AI top-up schema to preserve migration ordering', () => {
  assert.match(sql, /to_regclass\('public\.ai_credit_topup_package_versions'\) is null/i)
  assert.match(sql, /to_regclass\('public\.cashfree_ai_credit_topup_order_intents'\) is null/i)
  assert.match(sql, /to_regclass\('public\.ai_credit_purchases'\) is null/i)
  assert.match(sql, /to_regclass\('public\.ai_credit_purchase_events'\) is null/i)
})
