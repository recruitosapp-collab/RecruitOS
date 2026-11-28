import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const consentSql = await readFile(new URL('../supabase/migrations/20261128150000_recruitos_candidate_consent_ledger.sql', import.meta.url), 'utf8');
const hardeningSql = await readFile(new URL('../supabase/migrations/20261128160000_recruitos_consent_ledger_hardening.sql', import.meta.url), 'utf8');
const documentSql = await readFile(new URL('../supabase/migrations/20261126130000_recruitos_atomic_document_audit.sql', import.meta.url), 'utf8');

test('candidate consent tables are tenant-scoped, RLS-enabled and append-only', () => {
  assert.match(consentSql, /create table public\.candidate_consent_events[\s\S]*?primary key \(tenant_id, event_id\)/i);
  assert.match(consentSql, /create table public\.candidate_consent_current[\s\S]*?primary key \(tenant_id, candidate_id\)/i);
  assert.match(consentSql, /alter table public\.candidate_consent_events enable row level security/i);
  assert.match(consentSql, /alter table public\.candidate_consent_current enable row level security/i);
  assert.match(consentSql, /before update or delete on public\.candidate_consent_events/i);
  assert.match(consentSql, /revoke all on table public\.candidate_consent_events from public, anon, authenticated, service_role/i);
  assert.match(hardeningSql, /action <> 'captured' or method is not null/i);
});

test('consent transaction pins search_path, serializes tenant writes and compares expected workspace', () => {
  assert.match(consentSql, /recruitos_record_candidate_consent[\s\S]*?set search_path = pg_catalog, public, pg_temp/i);
  assert.match(consentSql, /from public\.agencies where id = p_tenant_id for update/i);
  assert.match(consentSql, /v_current_workspace is distinct from p_expected_workspace/i);
  assert.match(consentSql, /return jsonb_build_object\('saved', true, 'duplicate', true\)/i);
});

test('consent transaction validates history and atomically writes ledger, projection, workspace and audit', () => {
  for (const fragment of [
    'public.candidate_consent_events',
    'public.candidate_consent_current',
    "store_key = 'workspace'",
    "store_key = 'audit-events'",
    "'consent_captured'",
    "'consent_withdrawn'",
  ]) assert.ok(consentSql.includes(fragment), fragment);
  assert.match(consentSql, /Candidate consent history is not initialized in the relational ledger/i);
  assert.match(consentSql, /grant execute on function public\.recruitos_record_candidate_consent[\s\S]*to service_role/i);
  assert.doesNotMatch(consentSql, /insert into public\.candidate_consent_events\s+select/i);
});

test('document review migration uses tenant locking and atomic audit append with a pinned path', () => {
  assert.match(documentSql, /set search_path = pg_catalog, public, pg_temp/i);
  assert.match(documentSql, /from public\.agencies where id = p_tenant_id for update/i);
  assert.match(documentSql, /v_current_documents[\s\S]*is distinct from p_expected_documents/i);
  assert.match(documentSql, /coalesce\(v_current_audit, '\[\]'::jsonb\) \|\| p_audit_events/i);
  assert.match(documentSql, /grant execute on function public\.recruitos_update_documents_with_audit[\s\S]*to service_role/i);
});
