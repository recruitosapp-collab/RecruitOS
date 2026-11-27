import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migrationUrl = new URL('../supabase/migrations/20261127150000_recruitos_worker_billing_lifecycle.sql', import.meta.url);

async function migration() { return readFile(migrationUrl, 'utf8'); }

test('billing lifecycle migration uses invoker functions and pinned search paths', async () => {
  const sql = await migration();
  assert.equal(/security\s+definer/i.test(sql), false);
  const functions = [...sql.matchAll(/create\s+or\s+replace\s+function[\s\S]*?as\s+\$\$/gi)];
  assert.ok(functions.length >= 12);
  for (const match of functions) {
    const definition = match[0];
    assert.match(definition, /security\s+invoker/i);
    assert.match(definition, /set\s+search_path\s*=\s*pg_catalog,\s*pg_temp/i);
  }
});

test('all new billing and consent tables force RLS and revoke browser-role access', async () => {
  const sql = await migration();
  assert.match(sql, /alter table public\.%I force row level security/i);
  assert.match(sql, /revoke all on table public\.%I from public, anon, authenticated/i);
  for (const name of ['plans', 'plan_versions', 'subscriptions', 'billing_orders', 'billing_webhook_events',
    'ai_credit_entitlement_snapshots', 'ai_processing_consents', 'ai_processing_audit_events']) {
    assert.ok(sql.includes("'" + name + "'"), name);
  }
});

test('subscription, webhook, AI consent and billing audit streams are append-only', async () => {
  const sql = await migration();
  for (const trigger of ['subscription_events_append_only', 'billing_webhook_events_append_only',
    'ai_processing_audit_events_append_only', 'billing_audit_events_append_only']) {
    assert.ok(sql.includes(trigger), trigger);
  }
  assert.equal(/update\s+public\.billing_webhook_events/i.test(sql), false);
});

test('Cashfree webhook RPC derives tenant from the durable order and verifies signature state', async () => {
  const sql = await migration();
  const start = sql.indexOf('create or replace function public.recruitos_cashfree_webhook_apply_v1');
  const end = sql.indexOf('create or replace function public.recruitos_ai_credit_refund_v1', start);
  const fn = sql.slice(start, end);
  assert.match(fn, /select tenant_id into v_tenant from public\.billing_orders/i);
  assert.match(fn, /p_signature_verified is distinct from true/i);
  assert.match(fn, /pg_advisory_xact_lock/i);
  assert.match(fn, /v_order\.total_paise <> p_amount_paise/i);
  assert.doesNotMatch(fn, /p_tenant_id/);
});

test('AI reservation is linked immutably to a tenant-owned plan snapshot', async () => {
  const sql = await migration();
  assert.match(sql, /add column if not exists plan_version_id uuid/i);
  assert.match(sql, /add column if not exists entitlement_snapshot_id uuid/i);
  assert.match(sql, /recruitos_ai_credit_reserve_versioned_v1/i);
  assert.match(sql, /AI reservation does not match its durable entitlement snapshot/i);
  assert.match(sql, /AI reservation snapshot binding conflict/i);
});

test('AI refunds are bounded by original committed usage and append-only idempotency', async () => {
  const sql = await migration();
  const start = sql.indexOf('create or replace function public.recruitos_ai_credit_refund_v1');
  const end = sql.indexOf('create or replace function public.recruitos_ai_credit_adjust_v1', start);
  const fn = sql.slice(start, end);
  assert.match(fn, /entry_type = 'usage'/i);
  assert.match(fn, /entry_type = 'refund'/i);
  assert.match(fn, /v_refunded \+ p_credits > abs\(v_original\.credits_delta\)/i);
  assert.match(fn, /pg_advisory_xact_lock/i);
  assert.match(fn, /idempotency conflict/i);
});

test('draft plan versions cannot be used for checkout or AI entitlements', async () => {
  const sql = await migration();
  assert.match(sql, /pv\.status = 'published'/i);
  assert.match(sql, /pv\.effective_at <= v_now/i);
  assert.match(sql, /Selected plan version has no approved price/i);
  assert.match(sql, /No published effective plan version is available/i);
});

test('no provisional prices or published plan versions are seeded', async () => {
  const sql = await migration();
  assert.match(sql, /plan identities only; no provisional prices or plan versions are published/i);
  assert.doesNotMatch(sql, /insert into public\.plan_versions/i);
});
