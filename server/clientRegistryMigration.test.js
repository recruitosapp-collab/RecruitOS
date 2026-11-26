import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('client CRM migration creates tenant-scoped tables and service-only atomic RPC', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20261127022000_recruitos_client_registry.sql', import.meta.url), 'utf8')
  for (const token of [
    'create table if not exists public.clients',
    'create table if not exists public.client_contacts',
    'create table if not exists public.client_activities',
    'create table if not exists public.client_events',
    'enable row level security',
    'recruitos_record_client_registry',
    'auth.role()',
    'for update',
    'recruitos_record_collection_finance',
    'payments_client_fk',
    'not valid',
    'on delete restrict',
    'client_activities_append_only',
    'client_events_append_only',
    'set is_active = false',
    'cannot be reused with different contact facts',
    'v_client_updated_actor',
    'legacy-import',
    'legacy-import',
  ]) assert.ok(sql.toLowerCase().includes(token.toLowerCase()), token)
  assert.match(sql, /set search_path\s*=\s*pg_catalog,\s*public,\s*pg_temp/i)
  assert.match(sql, /grant execute on function public\.recruitos_record_client_registry/i)
  assert.doesNotMatch(sql, /grant\s+(select|insert|update|delete)\s+on\s+table/i)
})

test('client preflight is read-only and checks invoice/payment client mappings', async () => {
  const sql = await readFile(new URL('../supabase/verification/client_registry_preflight.sql', import.meta.url), 'utf8')
  for (const token of [
    'workspace_client_register_invalid',
    'client_id_duplicate',
    'client_code_duplicate',
    'client_status_invalid',
    'invoice_client_reference_missing',
    'invoice_client_snapshot_mismatch',
    'payment_client_reference_missing',
  ]) assert.ok(sql.includes(token), token)
  assert.match(sql, /payload\s*->\s*'clients'/i)
  assert.match(sql, /public\.payments/i)
  assert.doesNotMatch(sql, /\b(insert\s+into|update\s+public|delete\s+from|alter\s+table|create\s+table|drop\s+table|truncate)\b/i)
})

test('client postflight reports RLS, RPC grants and the intentionally unvalidated payment FK', async () => {
  const sql = await readFile(new URL('../supabase/verification/client_registry_postflight.sql', import.meta.url), 'utf8')
  for (const token of [
    'clients_rls_enabled',
    'client_contacts_rls_enabled',
    'client_activities_append_only_trigger_enabled',
    'client_events_append_only_trigger_enabled',
    'service_role_can_execute_rpc',
    'anon_cannot_execute_rpc',
    'payments_client_fk_validated',
  ]) assert.ok(sql.includes(token), token)
})
