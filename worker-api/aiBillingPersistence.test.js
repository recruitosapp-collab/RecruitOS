import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migrationUrl = new URL('../supabase/migrations/20261127200000_recruitos_worker_ai_entitlement_consent.sql', import.meta.url);

test('Worker AI migration binds plan snapshots, consent and reservations to one tenant', async () => {
  const sql = await readFile(migrationUrl, 'utf8');
  for (const name of [
    'ai_credit_entitlement_snapshots',
    'ai_credit_reservation_entitlement_links',
    'ai_processing_consents',
    'tenant_ai_processing_consents',
    'ai_processing_audit_events',
    'recruitos_get_ai_credit_snapshot',
    'recruitos_authorize_ai_processing',
    'recruitos_ai_credit_reserve_versioned',
    'recruitos_ai_credit_settle_versioned',
    'recruitos_ai_credit_refund',
  ]) assert.ok(sql.includes(name), name);
  assert.match(sql, /pg_advisory_xact_lock\(hashtext\('ai-credit-ledger:'/);
  assert.match(sql, /workspace_memberships m[\s\S]*?m\.tenant_id = p_tenant_id[\s\S]*?m\.user_id = p_actor_id[\s\S]*?m\.status = 'active'/);
  assert.match(sql, /tenant_ai_processing_consents tc[\s\S]*?tc\.status = 'granted'/);
});

test('AI audit/snapshot/link history is append-only and browser roles receive no access', async () => {
  const sql = await readFile(migrationUrl, 'utf8');
  assert.match(sql, /enable row level security/);
  assert.match(sql, /force row level security/);
  assert.match(sql, /revoke all on table public\.%I from public, anon, authenticated/);
  assert.match(sql, /before update or delete on public\.%I/);
  assert.match(sql, /'subscription_events','ai_credit_entitlement_snapshots','ai_credit_reservation_entitlement_links'/);
  assert.match(sql, /recruitos_bump_subscription_revision/);
  assert.match(sql, /join public\.ai_credit_reservations r[\s\S]*?r\.status = 'expired'/);
  assert.match(sql, /grant select on public\.subscriptions, public\.tenant_entitlement_overrides, public\.usage_meters to service_role/);
  assert.doesNotMatch(sql, /grant select, insert, update on public\.subscriptions/);
  assert.match(sql, /grant select on public\.subscription_events to service_role/);
  assert.match(sql, /revoke all on function public\.recruitos_authorize_ai_processing[\s\S]*?from public, anon, authenticated/);
  assert.doesNotMatch(sql, /grant\s+execute[\s\S]{0,100}\bto\s+(public|anon|authenticated)\b/i);
});

test('refund RPC is tenant-locked, references committed usage and enforces idempotency', async () => {
  const sql = await readFile(migrationUrl, 'utf8');
  const refund = sql.slice(sql.indexOf('create or replace function public.recruitos_ai_credit_refund'));
  assert.match(refund, /pg_advisory_xact_lock/);
  assert.match(refund, /idempotency_key = 'ai-generation:' \|\| p_generation_id/);
  assert.match(refund, /entry_type = 'usage' and l\.credits_delta < 0/);
  assert.match(refund, /entry_type = 'refund'/);
});
