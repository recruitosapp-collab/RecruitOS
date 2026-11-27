import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const migration = await readFile(new URL('../supabase/migrations/20261127133000_recruitos_ai_credit_ledger_semantics.sql', import.meta.url), 'utf8')
const postflight = await readFile(new URL('../supabase/verification/ai_credit_ledger_semantics_postflight.sql', import.meta.url), 'utf8')

test('AI credit ledger semantics migration is idempotent and adds an unvalidated bounded check constraint', () => {
  assert.match(migration, /if not exists \\([\\s\\S]*pg_constraint[\\s\\S]*ai_credit_ledger_event_semantics_check/)
  assert.match(migration, /add constraint ai_credit_ledger_event_semantics_check[\\s\\S]*\\) not valid/i)
  assert.match(migration, /entry_type = 'included_grant' and bucket = 'included' and credits_delta > 0/)
  assert.match(migration, /entry_type = 'purchase' and bucket = 'purchased' and credits_delta > 0/)
  assert.match(migration, /credits_delta <> 0/)
  assert.match(migration, /credits_delta between -1000000 and 1000000/)
  assert.match(migration, /entry_type = 'usage' and credits_delta < 0/)
  assert.match(migration, /entry_type = 'expiration' and bucket in \\('included', 'purchased', 'admin'\\) and credits_delta < 0/)
  assert.match(migration, /entry_type = 'admin_adjustment' and bucket = 'admin'/)
  assert.match(migration, /or entry_type = 'refund'/)
})

test('ledger semantics postflight is read-only and reports legacy sign and amount violations', () => {
  assert.doesNotMatch(postflight, /^\\s*(insert|update|delete|alter|create|drop|grant|revoke|truncate)\\b/gim)
  assert.match(postflight, /semantics_constraint_exists/)
  assert.match(postflight, /semantics_constraint_validated/)
  assert.match(postflight, /invalid_existing_rows/)
  assert.equal((postflight.match(/credits_delta <> 0/g) || []).length, 2)
  assert.equal((postflight.match(/credits_delta between -1000000 and 1000000/g) || []).length, 2)
  assert.match(postflight, /sample_invalid_entry_ids/)
})
