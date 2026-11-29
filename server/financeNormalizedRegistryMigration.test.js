import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const migrationBase = await readFile(new URL('supabase/migrations/20261129110000_recruitos_normalized_invoice_collection_registry.sql', root), 'utf8');
const migrationReads = await readFile(new URL('supabase/migrations/20261129120000_recruitos_normalized_finance_api_reads.sql', root), 'utf8');
const migration = migrationBase + '\n' + migrationReads;
const preflight = await readFile(new URL('supabase/verification/finance_normalized_registry_preflight.sql', root), 'utf8');
const postflight = await readFile(new URL('supabase/verification/finance_normalized_registry_postflight.sql', root), 'utf8');
const rollback = await readFile(new URL('supabase/verification/finance_normalized_registry_rollback.sql', root), 'utf8');

test('creates tenant-scoped invoice, line, adjustment, event and follow-up tables', () => {
  for (const table of ['invoices','invoice_items','invoice_adjustments','invoice_events','invoice_adjustment_events','collection_followups','collection_followup_events','recruitos_finance_registry_state']) {
    assert.ok(migration.toLowerCase().includes('create table if not exists public.' + table));
  }
  assert.match(migration, /primary key \(tenant_id, invoice_id\)/i);
  assert.match(migration, /foreign key \(tenant_id, payment_id\) references public\.payments/i);
});

test('workspace writes project invoice and follow-up state in the same transaction', () => {
  assert.match(migration, /after insert or update of payload on public\.workspace_stores/i);
  assert.match(migration, /recruitos_sync_finance_workspace_registry\(new\.tenant_id,new\.payload,new\.updated_at\)/i);
  assert.match(migration, /perform public\.recruitos_sync_finance_workspace_registry\(v_store\.tenant_id,v_store\.payload,v_store\.updated_at\)/i);
});

test('unrelated workspace writes advance the projection watermark without taking the agency lock', () => {
  assert.match(migration, /set workspace_updated_at=new\.updated_at,synced_at=clock_timestamp\(\)/i);
  assert.match(migration, /if found then return new/i);
  assert.match(migration, /perform 1 from public\.agencies where id = p_tenant_id;/i);
  assert.doesNotMatch(migration, /perform 1 from public\.agencies where id = p_tenant_id for update/i);
});

test('finance reads lock workspace then projection state to match the write-trigger order', () => {
  assert.match(migration, /select updated_at into v_workspace_updated_at from public\.workspace_stores[\s\S]*for share/i);
  assert.match(migration, /select workspace_updated_at into v_state_updated_at from public\.recruitos_finance_registry_state[\s\S]*for share/i);
  assert.doesNotMatch(migration, /for share of ws,s/i);
});

test('normalized public list projections omit client names, candidate identifiers and follow-up notes', () => {
  const listStart = migration.indexOf('create or replace function public.recruitos_list_finance_workspace_registry');
  const detailStart = migration.indexOf('create or replace function public.recruitos_get_finance_workspace_record');
  const listSql = migration.slice(listStart, detailStart);
  assert.doesNotMatch(listSql, /'client',page\.client_name_snapshot|'candidateIds'|'followUpOwner',|'followUpNote',/i);
});

test('payment allocations gain a validated tenant-aware invoice foreign key', () => {
  assert.match(migration, /foreign key \(tenant_id,invoice_id\) references public\.invoices\(tenant_id,invoice_id\)/i);
  assert.match(migration, /validate constraint payment_allocations_invoice_fk/i);
});

test('issued invoice commercial facts and line items cannot be rewritten', () => {
  assert.match(migration, /Issued invoice identity and tax facts are immutable/i);
  assert.match(migration, /Issued invoice line items are immutable/i);
  assert.match(migration, /Issued invoice line items cannot be removed/i);
});

test('credit and debit notes have monotonic approval and immutable issue history', () => {
  assert.match(migration, /Invoice adjustment status cannot move backwards/i);
  assert.match(migration, /Issued credit and debit notes are immutable/i);
  assert.match(migration, /invoice_adjustment_events_append_only/i);
});

test('invoice reads preserve adjustment-derived credit balances separately from outstanding balance', () => {
  assert.match(migration, /creditBalance/i);
  assert.match(migration, /greatest\(0,-\(page\.total_minor\+page\.adjustment_minor\)\)/i);
  assert.doesNotMatch(migration, /active payment allocations do not reconcile/i);
});

test('invoice balance derives from issued adjustments and recorded payment allocations', () => {
  assert.match(migration, /n\.status='Issued'/i);
  assert.match(migration, /p\.status='Recorded'/i);
  assert.match(migration, /greatest\(0,total_minor\+adjustment_minor-allocated_minor\)/i);
});

test('collection follow-ups are tied to immutable normalized payments', () => {
  assert.match(migration, /references public\.payments\(tenant_id,payment_id\)/i);
  assert.match(migration, /collection_followup_events_append_only/i);
  assert.match(migration, /collection and immutable payment ledger do not reconcile/i);
});

test('list and detail RPCs read normalized tables and fail closed on stale projection state', () => {
  assert.match(migration, /from public\.invoices i/i);
  assert.match(migration, /from public\.payments p/i);
  assert.match(migration, /join public\.recruitos_finance_registry_state/i);
  assert.match(migration, /return jsonb_build_object\('projection_ready',false/i);
  assert.match(migration, /recruitos_get_finance_workspace_record/i);
  assert.match(migration, /p_view is null/i);
});

test('tables and helper functions are not exposed directly to application roles', () => {
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /from public,anon,authenticated,service_role/i);
  assert.match(migration, /grant execute on function public\.recruitos_list_finance_workspace_registry[\s\S]*to service_role/i);
});

test('preflight and postflight are read-only catalog/count checks', () => {
  assert.doesNotMatch(preflight, /\b(insert|update|delete|truncate|alter|drop)\b/i);
  assert.doesNotMatch(postflight, /\b(insert|update|delete|truncate|alter|drop)\b/i);
});

test('rollback requires an explicit disposable staging guard and restores the previous read migrations', () => {
  assert.match(rollback, /DISPOSABLE STAGING ONLY/i);
  assert.match(rollback, /current_setting\('recruitos\.allow_disposable_finance_rollback'/i);
  assert.match(rollback, /reapply 20261127200000[\s\S]*20261129090000/i);
});
