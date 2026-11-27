import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')

const coreMigrations = [
  '../supabase/migrations/20261126230000_recruitos_bank_statement_reconciliation.sql',
  '../supabase/migrations/20261127001000_recruitos_payment_allocation_ledger.sql',
  '../supabase/migrations/20261127022000_recruitos_client_registry.sql',
  '../supabase/migrations/20261127033000_recruitos_agreement_registry.sql',
  '../supabase/migrations/20261127043000_recruitos_requirement_registry.sql',
  '../supabase/migrations/20261127044000_recruitos_core_registry_search_path_hardening.sql',
]

test('core registry chain uses the current PR #115 agency/workspace tenancy prerequisites', async () => {
  const workspace = await read('../supabase/migrations/20261118131529_recruitos_workspace_store.sql')
  const memberships = await read('../supabase/migrations/20261120170000_recruitos_tenant_admin_foundation.sql')
  const sessions = await read('../supabase/migrations/20261124100000_recruitos_worker_sessions.sql')

  assert.match(workspace, /create table if not exists public\.agencies/i)
  assert.match(workspace, /create table if not exists public\.workspace_stores/i)
  assert.match(memberships, /create table if not exists public\.workspace_memberships/i)
  assert.match(sessions, /create table if not exists public\.recruitos_sessions/i)

  for (const path of coreMigrations) {
    const sql = await read(path)
    assert.doesNotMatch(sql, /platform_tenants|platform_tenant_memberships/i, path + ' must not introduce a second tenant model')
  }
})

test('existing PR #115 recruitment lifecycle migrations are retained and ordered before the CRM overlay', async () => {
  const pipeline = await read('../supabase/migrations/20261126140000_recruitos_candidate_pipeline_atomic.sql')
  const interviews = await read('../supabase/migrations/20261126150000_recruitos_interview_lifecycle_atomic.sql')
  const placements = await read('../supabase/migrations/20261126160000_recruitos_placement_lifecycle_atomic.sql')
  const incentives = await read('../supabase/migrations/20261126170000_recruitos_recruiter_incentive_ledger.sql')

  assert.match(pipeline, /create table if not exists public\.submissions/i)
  assert.match(pipeline, /create table if not exists public\.pipeline_events/i)
  assert.match(interviews, /create table if not exists public\.interviews/i)
  assert.match(placements, /create table if not exists public\.placements/i)
  assert.match(incentives, /create table if not exists public\.[a-z_]*incentive[a-z_]*/i)

  const ordered = [
    '20261126140000',
    '20261126150000',
    '20261126160000',
    '20261126170000',
    '20261126230000',
    '20261127001000',
    '20261127022000',
    '20261127033000',
    '20261127043000',
    '20261127044000',
  ]
  assert.deepEqual([...ordered].sort(), ordered)
})

test('bank statement migration has one complete reconciliation RPC and balanced bodies', async () => {
  const sql = await read(coreMigrations[0])
  const rpc = /create\s+or\s+replace\s+function\s+public\.recruitos_record_bank_statement_reconciliation\s*\(/gi
  assert.equal((sql.match(rpc) || []).length, 1)
  assert.equal((sql.match(/\$\$/g) || []).length, 8)
  assert.match(sql, /comment on function public\.recruitos_record_bank_statement_reconciliation[\s\S]*;\s*$/i)
  assert.doesNotMatch(sql, /\bor\s+v_imported_at\s+is\s+null\s*;/i)
})

test('payment, client, agreement and requirement migrations compose in dependency order', async () => {
  const payment = await read(coreMigrations[1])
  const client = await read(coreMigrations[2])
  const agreement = await read(coreMigrations[3])
  const requirement = await read(coreMigrations[4])

  assert.match(payment, /create table if not exists public\.payments/i)
  assert.match(payment, /public\.bank_statement_rows/i)
  assert.match(payment, /recruitos_record_collection_finance/i)

  assert.match(client, /create table if not exists public\.clients/i)
  assert.match(client, /public\.recruitos_record_collection_finance/i)

  assert.match(agreement, /create table if not exists public\.agreements/i)
  assert.match(agreement, /public\.recruitos_record_client_registry/i)

  assert.match(requirement, /create table if not exists public\.requirements/i)
  assert.match(requirement, /public\.recruitos_record_agreement_registry/i)

  for (const path of coreMigrations) {
    const sql = await read(path)
    const delimiters = sql.match(/\$\$/g) || []
    assert.equal(delimiters.length % 2, 0, path + ' must have paired PostgreSQL dollar quotes')
  }
})

test('the additive hardening migration preflights the complete 23-function dependency set', async () => {
  const sql = await read(coreMigrations[5])
  const preflight = sql.slice(0, sql.toLowerCase().indexOf('alter function'))
  const signatures = [
    'public.recruitos_guard_bank_statement_import()',
    'public.recruitos_guard_bank_statement_row()',
    'public.recruitos_reject_bank_statement_event_mutation()',
    'public.recruitos_record_bank_statement_reconciliation(uuid,jsonb,jsonb)',
    'public.recruitos_guard_payment()',
    'public.recruitos_reject_payment_allocation_mutation()',
    'public.recruitos_reject_payment_event_mutation()',
    'public.recruitos_link_bank_statement_payment()',
    'public.recruitos_link_bank_statement_event_payment()',
    'public.recruitos_reject_bank_statement_event_payment_link_mutation()',
    'public.recruitos_record_bank_statement_event_payment_link()',
    'public.recruitos_record_collection_finance(uuid,jsonb,jsonb)',
    'public.recruitos_guard_client_registry_row()',
    'public.recruitos_guard_client_contact()',
    'public.recruitos_reject_client_history_mutation()',
    'public.recruitos_record_client_registry(uuid,jsonb,jsonb,text)',
    'public.recruitos_agreement_minor_units(text)',
    'public.recruitos_guard_agreement_row()',
    'public.recruitos_reject_agreement_history_mutation()',
    'public.recruitos_record_agreement_registry(uuid,jsonb,jsonb,text)',
    'public.recruitos_guard_requirement_row()',
    'public.recruitos_reject_requirement_event_mutation()',
    'public.recruitos_record_requirement_registry(uuid,jsonb,jsonb,text)',
  ]

  assert.equal(signatures.length, 23)
  for (const signature of signatures) {
    assert.ok(preflight.includes("'" + signature + "'"), 'missing preflight: ' + signature)
    const escaped = signature.replace(/[.()]/g, '\\$&')
    assert.match(sql, new RegExp('alter\\s+function\\s+' + escaped + '\\s+set\\s+search_path\\s*=\\s*pg_catalog\\s*,\\s*pg_temp\\s*;', 'i'))
  }
  assert.doesNotMatch(sql, /set\s+search_path\s*=\s*pg_catalog\s*,\s*public/i)
  assert.doesNotMatch(sql, /\b(create|drop)\s+(table|function)\b|\balter\s+table\b/i)
})
