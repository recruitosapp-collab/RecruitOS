import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261130120000_recruitos_platform_admin_controls_atomic.sql', import.meta.url), 'utf8');

test('platform workspace controls RPC preflights dependencies and locks active platform-admin and target tenant rows', () => {
  for (const table of ['agencies', 'platform_admins', 'platform_workspace_controls', 'platform_admin_audit_events', 'workspace_stores']) {
    assert.match(migration, new RegExp(`to_regclass\\('public\\.${table}'\\)`));
  }
  assert.match(migration, /security definer[\\s\\S]*set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /platform_admins[\\s\\S]*status = 'active'[\\s\\S]*for share/i);
  assert.match(migration, /public\\.agencies[\\s\\S]*for update/i);
});

test('platform workspace controls validates feature keys/values and requires an audit reason', () => {
  assert.match(migration, /jsonb_each\\(p_feature_overrides\\)/);
  assert.match(migration, /replacementTracking/);
  assert.match(migration, /configurable/);
  assert.match(migration, /A reason is required for workspace control changes/);
});

test('platform workspace controls, settings overrides and audit event are written by one RPC transaction', () => {
  assert.match(migration, /insert into public\\.platform_workspace_controls/);
  assert.match(migration, /insert into public\\.workspace_stores/);
  assert.match(migration, /insert into public\\.platform_admin_audit_events/);
  assert.match(migration, /workspace\\.controls\\.updated/);
  assert.match(migration, /return pg_catalog\\.jsonb_build_object/);
  assert.match(migration, /v_settings is null/);
  assert.match(migration, /v_billing is null/);
  assert.match(migration, /v_platform_overrides is null/);
});

test('platform workspace controls migration does not change RLS and grants the RPC only to service_role', () => {
  assert.match(migration, /revoke all[\\s\\S]*from public, anon, authenticated/i);
  assert.match(migration, /grant execute[\\s\\S]*to service_role/i);
  assert.doesNotMatch(migration, /\\b(create|alter|drop) policy\\b/i);
  assert.doesNotMatch(migration, /enable row level security/i);
});
