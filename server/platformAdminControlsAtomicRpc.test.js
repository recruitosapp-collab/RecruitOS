import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261130120000_recruitos_platform_admin_controls_atomic.sql', import.meta.url), 'utf8');

test('platform workspace controls RPC preflights dependencies and locks active platform-admin and target tenant rows', () => {
  for (const table of ['agencies', 'platform_admins', 'platform_workspace_controls', 'platform_admin_audit_events', 'workspace_stores']) {
    assert.ok(migration.includes(`to_regclass('public.${table}')`), table);
  }
  assert.ok(migration.includes('security definer\nset search_path = pg_catalog, pg_temp'));
  assert.ok(migration.includes("from public.platform_admins"));
  assert.ok(migration.includes("where email = v_actor_email and status = 'active'"));
  assert.ok(migration.includes('for share;'));
  assert.ok(migration.includes('from public.agencies'));
  assert.ok(migration.includes('for update;'));
});

test('platform workspace controls validates feature keys/values and requires an audit reason', () => {
  assert.ok(migration.includes('jsonb_each(p_feature_overrides)'));
  assert.ok(migration.includes('replacementTracking'));
  assert.ok(migration.includes('configurable'));
  assert.ok(migration.includes('A reason is required for workspace control changes'));
});

test('platform workspace controls, settings overrides and audit event are written by one RPC transaction', () => {
  for (const statement of [
    'insert into public.platform_workspace_controls',
    'insert into public.workspace_stores',
    'insert into public.platform_admin_audit_events',
    "'workspace.controls.updated'",
    "return pg_catalog.jsonb_build_object",
    'v_settings is null',
    'v_billing is null',
    'v_platform_overrides is null',
  ]) assert.ok(migration.includes(statement), statement);
});

test('platform workspace controls migration does not change RLS and grants the RPC only to service_role', () => {
  assert.ok(migration.includes('revoke all on function'));
  assert.ok(migration.includes('from public, anon, authenticated'));
  assert.ok(migration.includes('grant execute on function'));
  assert.ok(migration.includes('to service_role'));
  assert.equal(/\b(create|alter|drop) policy\b/i.test(migration), false);
  assert.equal(/enable row level security/i.test(migration), false);
});
