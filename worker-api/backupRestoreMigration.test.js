import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const sql = await readFile(new URL('../supabase/migrations/20261126221000_recruitos_atomic_ai_credit_ledger_import.sql', import.meta.url), 'utf8');

test('backup ledger import is one tenant-bound transaction and serializes with normal ledger writers', () => {
  assert.match(sql, /create or replace function public\.recruitos_import_ai_credit_ledger\s*\(\s*p_tenant_id uuid,\s*p_entries jsonb/is);
  assert.match(sql, /security invoker/i);
  assert.match(sql, /set search_path = pg_catalog, pg_temp/i);
  assert.match(sql, /pg_advisory_xact_lock[\s\S]*ai-credit-ledger:/i);
  assert.match(sql, /select\s+p_tenant_id,[\s\S]*from pg_catalog\.jsonb_to_recordset\(p_entries\)/i);
  assert.match(sql, /on conflict \(tenant_id, idempotency_key\) do nothing/i);
  assert.match(sql, /get diagnostics v_imported = row_count/i);
  assert.equal((sql.match(/insert\s+into public\.ai_credit_ledger/gi) || []).length, 1);
});

test('backup ledger import rejects duplicate and conflicting idempotency history', () => {
  assert.match(sql, /group by entry\.idempotency_key\s+having count\(\*\) > 1/i);
  assert.match(sql, /existing\.tenant_id = p_tenant_id/i);
  assert.match(sql, /existing\.entry_type is distinct from incoming\.entry_type/i);
  assert.match(sql, /existing\.expires_at is distinct from incoming\.expires_at/i);
  assert.match(sql, /exceeds the 10000-entry limit/i);
});

test('backup ledger import is executable only by the server service role', () => {
  assert.match(sql, /revoke all on function public\.recruitos_import_ai_credit_ledger\(uuid, jsonb\) from public, anon, authenticated/i);
  assert.match(sql, /grant execute on function public\.recruitos_import_ai_credit_ledger\(uuid, jsonb\) to service_role/i);
  assert.doesNotMatch(sql, /\b(delete|update)\s+public\.ai_credit_ledger/i);
});
