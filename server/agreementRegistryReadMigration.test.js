import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261128010000_recruitos_agreement_registry_read_api.sql', import.meta.url), 'utf8');
const postflight = readFileSync(new URL('../supabase/verification/agreement_registry_read_postflight.sql', import.meta.url), 'utf8');

test('agreement read migration preflights the existing tenant and immutable write-side chain', () => {
  assert.match(migration, /to_regclass\('public\.agencies'\)/);
  assert.match(migration, /to_regclass\('public\.workspace_stores'\)/);
  assert.match(migration, /to_regclass\('public\.agreement_versions'\)/);
  assert.match(migration, /recruitos_record_agreement_registry/);
});

test('agreement read migration adds bounded search and tenant-prefixed filter indexes', () => {
  assert.match(migration, /agreements_tenant_search_gin_idx/);
  assert.match(migration, /using gin/);
  assert.match(migration, /agreements_tenant_status_updated_idx/);
  assert.match(migration, /agreements_tenant_type_status_idx/);
  assert.match(migration, /agreements_tenant_effective_date_idx/);
  assert.match(migration, /agreements_tenant_client_updated_idx/);
});

test('agreement read RPC is service-role-only with a pinned search path', () => {
  assert.match(migration, /security definer[\s\S]*?set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /auth\.role\(\) <> 'service_role'/);
  assert.match(migration, /revoke all on function public\.recruitos_list_agreement_registry/);
  assert.match(migration, /grant execute on function public\.recruitos_list_agreement_registry[\s\S]*?to service_role/);
});

test('agreement read RPC fails closed until legacy IDs and current versions reconcile', () => {
  assert.match(migration, /v_legacy_count <> v_legacy_unique/);
  assert.match(migration, /v_relational_count <> v_legacy_count/);
  assert.match(migration, /agreement_versions av/);
  assert.match(migration, /projection_ready', false/);
});

test('agreement read postflight is read-only and checks indexes, RLS and grants', () => {
  assert.match(postflight.trim().toLowerCase(), /^--[\s\S]*?with/);
  assert.doesNotMatch(postflight, /\b(insert|update|delete|alter|create|drop|grant|revoke)\s+/i);
  assert.match(postflight, /agreements_rls_enabled/);
  assert.match(postflight, /service_role_only/);
});

test('agreement read projection does not select private client or source snapshots', () => {
  const start = migration.indexOf('with matched as (');
  const end = migration.indexOf('from public.agreements a', start);
  assert.ok(start >= 0 && end > start);
  const projection = migration.slice(start, end);
  assert.equal(projection.includes('a.*'), false);
  for (const field of ['client_address_snapshot', 'client_gstin_snapshot', 'source_snapshot']) assert.equal(projection.includes(field), false);
  assert.match(projection, /client_name_snapshot/);
});
