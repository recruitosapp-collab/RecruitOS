import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')

const sources = [
  {
    path: '../supabase/migrations/20261126230000_recruitos_bank_statement_reconciliation.sql',
    functions: [
      'public.recruitos_guard_bank_statement_import()',
      'public.recruitos_guard_bank_statement_row()',
      'public.recruitos_reject_bank_statement_event_mutation()',
      'public.recruitos_record_bank_statement_reconciliation(uuid,jsonb,jsonb)',
    ],
  },
  {
    path: '../supabase/migrations/20261127001000_recruitos_payment_allocation_ledger.sql',
    functions: [
      'public.recruitos_guard_payment()',
      'public.recruitos_reject_payment_allocation_mutation()',
      'public.recruitos_reject_payment_event_mutation()',
      'public.recruitos_link_bank_statement_payment()',
      'public.recruitos_link_bank_statement_event_payment()',
      'public.recruitos_reject_bank_statement_event_payment_link_mutation()',
      'public.recruitos_record_bank_statement_event_payment_link()',
      'public.recruitos_record_collection_finance(uuid,jsonb,jsonb)',
    ],
  },
  {
    path: '../supabase/migrations/20261127022000_recruitos_client_registry.sql',
    functions: [
      'public.recruitos_guard_client_registry_row()',
      'public.recruitos_guard_client_contact()',
      'public.recruitos_reject_client_history_mutation()',
      'public.recruitos_record_client_registry(uuid,jsonb,jsonb,text)',
    ],
  },
  {
    path: '../supabase/migrations/20261127033000_recruitos_agreement_registry.sql',
    functions: [
      'public.recruitos_agreement_minor_units(text)',
      'public.recruitos_guard_agreement_row()',
      'public.recruitos_reject_agreement_history_mutation()',
      'public.recruitos_record_agreement_registry(uuid,jsonb,jsonb,text)',
    ],
  },
  {
    path: '../supabase/migrations/20261127043000_recruitos_requirement_registry.sql',
    functions: [
      'public.recruitos_guard_requirement_row()',
      'public.recruitos_reject_requirement_event_mutation()',
      'public.recruitos_record_requirement_registry(uuid,jsonb,jsonb,text)',
    ],
  },
]

const signatures = sources.flatMap((source) => source.functions)
const migrationPath = '../supabase/migrations/20261127044000_recruitos_core_registry_search_path_hardening.sql'
const postflightPath = '../supabase/verification/core_registry_search_path_postflight.sql'

test('parent registry migrations have paired PostgreSQL dollar quotes', async () => {
  for (const source of sources) {
    const sql = await read(source.path)
    const delimiters = sql.match(/\$\$/g) || []
    assert.equal(delimiters.length % 2, 0, source.path + ' must have paired $$ delimiters')
  }
})

test('every expected function exists in its original parent migration', async () => {
  for (const source of sources) {
    const sql = await read(source.path)
    for (const signature of source.functions) {
      const name = signature.slice('public.'.length).split('(')[0]
      const declaration = new RegExp('create\\s+or\\s+replace\\s+function\\s+public\\.' + name + '\\s*\\(', 'i')
      assert.match(sql, declaration, signature + ' must exist in ' + source.path)
    }
  }
})

test('additive hardening preflights all parent functions before changing any path', async () => {
  const sql = await read(migrationPath)
  const firstAlter = sql.toLowerCase().indexOf('alter function')
  assert.ok(firstAlter > 0, 'expected ALTER FUNCTION statements')
  const preflight = sql.slice(0, firstAlter)
  for (const signature of signatures) {
    assert.ok(preflight.includes("'" + signature + "'"), 'missing preflight dependency ' + signature)
  }
  assert.match(preflight, /to_regprocedure\(expected\.signature\)\s+is\s+null/i)
  assert.match(preflight, /raise exception using[\s\S]*errcode\s*=\s*'55000'/i)
})

test('every function in the dependency chain is pinned outside writable public', async () => {
  const sql = await read(migrationPath)
  for (const signature of signatures) {
    const escaped = signature.replace(/[.()]/g, '\\signature.replace(/[.*+?^$\{\}()|[\]\\]/g, '\\$&')')
    const statement = new RegExp('alter\\s+function\\s+' + escaped + '\\s+set\\s+search_path\\s*=\\s*pg_catalog\\s*,\\s*pg_temp\\s*;', 'i')
    assert.match(sql, statement, signature + ' must be pinned')
  }
  assert.doesNotMatch(sql, /set\s+search_path\s*=\s*pg_catalog\s*,\s*public/i)
})

test('the follow-up changes function configuration only and postflight covers the same set', async () => {
  const sql = await read(migrationPath)
  const postflight = await read(postflightPath)
  assert.doesNotMatch(sql, /\b(create|drop)\s+(table|function)\b|\balter\s+table\b/i)
  for (const signature of signatures) {
    assert.ok(postflight.includes("'" + signature + "'"), 'postflight missing ' + signature)
  }
  assert.match(postflight, /search_path=pg_catalog, pg_temp/)
})

test('bank statement reconciliation migration has one balanced RPC and no detached tail', async () => {
  const sql = await read(sources[0].path)
  const rpc = /create\s+or\s+replace\s+function\s+public\.recruitos_record_bank_statement_reconciliation\s*\(/gi
  assert.equal((sql.match(rpc) || []).length, 1, 'the reconciliation RPC must be defined exactly once')
  assert.equal((sql.match(/revoke\s+all\s+on\s+function\s+public\.recruitos_record_bank_statement_reconciliation/gi) || []).length, 1)
  assert.equal((sql.match(/grant\s+execute\s+on\s+function\s+public\.recruitos_record_bank_statement_reconciliation/gi) || []).length, 1)
  assert.equal((sql.match(/\$\$/g) || []).length, 8, 'four function bodies must each have one opening and closing $$')
  assert.match(sql, /comment on function public\.recruitos_record_bank_statement_reconciliation\([\s\S]*projection\.';\s*$/i)
})
