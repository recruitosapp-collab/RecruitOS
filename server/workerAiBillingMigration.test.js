import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261127160000_recruitos_worker_ai_billing.sql', import.meta.url), 'utf8');

test('AI entitlement, consent and refund records are tenant-scoped and forced through RLS', () => {
  for (const table of [
    'recruitos_ai_entitlement_snapshots',
    'recruitos_external_ai_consent_events',
    'recruitos_ai_processing_audit_events',
    'recruitos_ai_credit_refund_audit_events',
  ]) {
    assert.ok(migration.includes('create table if not exists public.' + table));
    assert.ok(migration.includes('alter table public.' + table + ' enable row level security'));
    assert.ok(migration.includes('alter table public.' + table + ' force row level security'));
  }
});

test('reservation, snapshot creation and refunds share the existing AI ledger advisory-lock namespace', () => {
  const lock = "pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text))";
  assert.ok(migration.split(lock).length - 1 >= 3);
  assert.ok(migration.includes('superseded before reservation'));
  assert.ok(migration.includes('Monthly included grant metadata conflicts with the current plan-version snapshot'));
  assert.ok(migration.includes('Legacy included usage conflicts with the current plan-version snapshot'));
});

test('consent grant and authorization serialize on the same subject-specific lock', () => {
  const lock = "hashtextextended('ai-consent:' || p_tenant_id::text || ':' || p_subject_ref::text, 0)";
  assert.ok(migration.includes(lock));
  assert.ok(migration.includes('for v_subject_ref in'));
  assert.ok(migration.includes("latest.event_type = 'granted'"));
  assert.ok(migration.includes('latest.evidence_reference is not null'));
});

test('refunds append a compensating ledger entry and require a committed versioned reservation', () => {
  assert.ok(migration.includes("v_reservation.status <> 'committed'"));
  assert.ok(migration.includes('v_reservation.entitlement_snapshot_id is null'));
  assert.ok(migration.includes("'refund', v_usage.bucket"));
  assert.ok(migration.includes('unique (tenant_id, generation_id)'));
  assert.doesNotMatch(migration, /update public\.ai_credit_ledger|delete from public\.ai_credit_ledger/i);
});

test('service RPCs pin search_path and restrict execution to service_role', () => {
  const functions = [
    'recruitos_create_ai_entitlement_snapshot',
    'recruitos_get_ai_entitlement_snapshot',
    'recruitos_ai_credit_reserve_versioned',
    'recruitos_record_external_ai_consent_event',
    'recruitos_authorize_external_ai_processing',
    'recruitos_ai_credit_refund_generation',
    'recruitos_list_ai_credit_ledger',
  ];
  for (const name of functions) assert.ok(migration.includes('function public.' + name));
  assert.ok((migration.match(/set search_path = pg_catalog, pg_temp/g) || []).length >= functions.length);
  assert.ok(migration.includes('to service_role'));
  assert.doesNotMatch(migration, /drop table/i);
});
