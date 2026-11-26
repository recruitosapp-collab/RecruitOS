import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('requirement migration enforces tenant FKs, RLS, immutable history and service-role RPC', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20261127043000_recruitos_requirement_registry.sql', import.meta.url), 'utf8')
  for (const token of [
    'create table if not exists public.requirements',
    'create table if not exists public.requirement_events',
    'foreign key (tenant_id, client_id)',
    'foreign key (tenant_id, agreement_id, agreement_version)',
    'requirements_tenant_code_ci_uq',
    'enable row level security',
    'recruitos_guard_requirement_row',
    'one-time agreement link requires a versioned terms snapshot',
    'Requirement agreement snapshot must exactly match the immutable agreement version terms.',
    'recruitos_reject_requirement_event_mutation',
    'recruitos_record_requirement_registry',
    "coalesce(auth.role(), '') <> 'service_role'",
    'recruitos_record_agreement_registry',
    'for update',
    'source_snapshot',
    'grant execute on function public.recruitos_record_requirement_registry',
  ]) assert.ok(sql.toLowerCase().includes(token.toLowerCase()), token)
})

test('preflight and postflight scripts are read-only', async () => {
  const preflight = await readFile(new URL('../supabase/verification/requirement_registry_preflight.sql', import.meta.url), 'utf8')
  const postflight = await readFile(new URL('../supabase/verification/requirement_registry_postflight.sql', import.meta.url), 'utf8')
  for (const sql of [preflight, postflight]) {
    assert.match(sql.trim().toLowerCase(), /^--[\s\S]*?select/)
    assert.doesNotMatch(sql, /\b(insert|update|delete|alter|create|drop|grant|revoke)\s+/i)
  }
})
