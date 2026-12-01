import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const sql = await readFile(new URL('../supabase/migrations/20261129193000_recruitos_worker_ai_tenant_consent.sql', import.meta.url), 'utf8');

function functionBody(name) {
  const start = sql.indexOf('create or replace function public.' + name);
  assert.ok(start >= 0, name + ' must be created or replaced');
  const end = sql.indexOf('\n$$;', start);
  assert.ok(end > start, name + ' must have a closed function body');
  return sql.slice(start, end + 4);
}

test('tenant AI consent events are tenant-scoped, idempotent and append-only', () => {
  assert.match(sql, /unique \(tenant_id, idempotency_key\)/);
  assert.match(sql, /evidence_ref_hash text not null check \(evidence_ref_hash ~ '\^\[0-9a-f\]\{64\}\$'\)/);
  assert.match(sql, /request_hash text not null check \(request_hash ~ '\^\[0-9a-f\]\{64\}\$'\)/);
  assert.match(sql, /alter table public\.ai_processing_consent_events enable row level security/);
  assert.match(sql, /alter table public\.ai_processing_consent_events force row level security/);
  assert.match(sql, /before update or delete on public\.ai_processing_consent_events/);
});

test('consent mutation locks the tenant, requires an active Owner membership and owner snapshot', () => {
  const owner = functionBody('recruitos_assert_ai_consent_owner');
  assert.match(owner, /m\.status = 'active'/);
  assert.match(owner, /m\.role_key = 'owner'/);
  assert.match(owner, /for share/);
  assert.match(owner, /store_key = 'users'/);
  assert.match(owner, /isOwner' = 'true'/);
  assert.match(owner, /active' = 'true'/);

  const mutation = functionBody('recruitos_set_ai_processing_consent');
  assert.match(mutation, /pg_advisory_xact_lock\(hashtext\('ai-credit-ledger:'/);
  assert.match(mutation, /recruitos_assert_ai_consent_owner/);
  assert.match(mutation, /p_scope not in \('tenant', 'candidate'\)/);
  assert.match(mutation, /p_scope = 'tenant' and p_subject_ref is not null/);
  assert.match(mutation, /p_scope = 'candidate' and p_subject_ref is null/);
  assert.match(mutation, /lower\(candidates\.candidate ->> 'id'\) = lower\(p_subject_ref::text\)/);
  assert.match(mutation, /insert into public\.ai_processing_consents/);
  assert.match(mutation, /p_subject_ref is not null/);
  assert.match(mutation, /v_event\.request_hash <> p_request_hash/);
  assert.match(mutation, /insert into public\.ai_processing_consent_events/);
  assert.match(mutation, /on conflict \(tenant_id, purpose\) do update/);
});

test('consent read is restricted to active membership and does not expose evidence references', () => {
  const body = functionBody('recruitos_read_ai_processing_consent');
  assert.match(body, /m\.status = 'active'/);
  assert.match(body, /tenant_ai_processing_consents/);
  assert.match(body, /ai_processing_consents/);
  assert.doesNotMatch(body, /evidence_ref/);
});

test('consent RPC execution is service-role-only and candidate references stay tenant-bound', () => {
  assert.match(sql, /revoke all on function public\.recruitos_set_ai_processing_consent\([^;]+from public, anon, authenticated, service_role/);
  assert.match(sql, /grant execute on function public\.recruitos_set_ai_processing_consent\([^;]+to service_role/);
  assert.match(sql, /revoke all on function public\.recruitos_read_ai_processing_consent\([^;]+from public, anon, authenticated, service_role/);
  assert.match(sql, /grant execute on function public\.recruitos_read_ai_processing_consent\([^;]+to service_role/);
  assert.match(sql, /p_scope not in \('tenant', 'candidate'\)/);
  assert.match(sql, /p_scope = 'tenant' and p_subject_ref is not null/);
  assert.match(sql, /p_scope = 'candidate' and p_subject_ref is null/);
});
