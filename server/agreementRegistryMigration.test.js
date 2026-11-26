import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('agreement migration creates tenant-scoped terms, version and event tables', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20261127033000_recruitos_agreement_registry.sql', import.meta.url), 'utf8')
  for (const token of [
    'create table if not exists public.agreements',
    'create table if not exists public.agreement_versions',
    'create table if not exists public.agreement_events',
    'foreign key (tenant_id, client_id) references public.clients',
    'fee_rate_basis_points',
    'fixed_fee_minor',
    'retainer_amount_minor',
    'enable row level security',
    'recruitos_record_agreement_registry',
    'recruitos_record_client_registry',
    'auth.role()',
    'for update',
    'agreements_guard_row',
    'agreement_versions_append_only',
    'agreement_events_append_only',
    'on delete restrict',
    'legacy-import',
    'grant execute on function public.recruitos_record_agreement_registry',
  ]) assert.ok(sql.toLowerCase().includes(token.toLowerCase()), token)
  assert.match(sql, /set search_path\s*=\s*pg_catalog,\s*public,\s*pg_temp/i)
  assert.doesNotMatch(sql, /grant\s+(select|insert|update|delete)\s+on\s+table/i)
})

test('agreement preflight is read-only and checks tenant client mappings and legacy approval metadata', async () => {
  const sql = await readFile(new URL('../supabase/verification/agreement_registry_preflight.sql', import.meta.url), 'utf8')
  for (const token of [
    'workspace_agreement_register_invalid',
    'agreement_id_duplicate',
    'agreement_code_duplicate',
    'agreement_client_mapping_missing',
    'agreement_status_invalid',
    'agreement_date_order_invalid',
    'active_agreement_approval_metadata_missing',
    'requirement_agreement_reference_missing',
    'requirement_agreement_client_mismatch',
    'requirement_agreement_snapshot_missing',
  ]) assert.ok(sql.includes(token), token)
  assert.match(sql, /jsonb_array_elements/i)
  assert.match(sql, /public\.clients/i)
  assert.doesNotMatch(sql, /\b(insert\s+into|update\s+public|delete\s+from|alter\s+table|create\s+table|drop\s+table|truncate)\b/i)
})

test('agreement postflight reports RLS, foreign key, append-only triggers and RPC grants', async () => {
  const sql = await readFile(new URL('../supabase/verification/agreement_registry_postflight.sql', import.meta.url), 'utf8')
  for (const token of [
    'agreements_rls_enabled',
    'agreement_versions_rls_enabled',
    'agreement_events_rls_enabled',
    'agreement_client_fk_exists',
    'agreement_versions_append_only_trigger_enabled',
    'agreement_events_append_only_trigger_enabled',
    'service_role_can_execute_rpc',
    'anon_cannot_execute_rpc',
    'agreement_rpc_is_security_definer_with_fixed_search_path',
  ]) assert.ok(sql.includes(token), token)
})
