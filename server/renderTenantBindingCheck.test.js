import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../supabase/verification/render_tenant_binding_check.sql', import.meta.url), 'utf8');

test('reads the Render tenant binding from the local psql process environment', () => {
  assert.match(sql, /\\getenv render_tenant_id RECRUITOS_TENANT_ID/);
  assert.match(sql, /:\'render_tenant_id\'::uuid/);
  assert.match(sql, /\\if :\{\?render_tenant_id\}/);
  assert.match(sql, /\\quit 2/);
});

test('never selects or prints the raw tenant UUID', () => {
  assert.match(sql, /as tenant_sha256_fingerprint/i);
  assert.match(sql, /as binding_status/i);
  assert.doesNotMatch(sql, /candidate\.id\s+as\s+tenant_id/i);
  assert.doesNotMatch(sql, /select\s+[^;]*\btenant_id\b\s+from\s+candidate/i);
  assert.doesNotMatch(sql, /[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i);
});

test('checks the authoritative agency, store, membership, session and AI ledger relations', () => {
  for (const relation of [
    'public.agencies',
    'public.workspace_stores',
    'public.workspace_memberships',
    'public.recruitos_sessions',
    'public.ai_credit_ledger',
  ]) assert.ok(sql.includes(relation), 'missing relation: ' + relation);
});

test('reports a match only when the supplied UUID is an agency primary key', () => {
  assert.match(sql, /join supplied s on s\.tenant_id = a\.id/i);
  assert.match(sql, /'NO_MATCH' else 'MATCH'/i);
});

test('uses a one-way SHA-256 fingerprint for tenant comparison', () => {
  assert.match(sql, /extensions\.digest\(convert_to\(candidate\.id::text, 'UTF8'\), 'sha256'\)/i);
  assert.doesNotMatch(sql, /encode\([^;]*candidate\.id::text[^;]*,\s*'base64'\)/i);
});

test('contains no database mutation statement', () => {
  const executable = sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--') && !line.trim().startsWith('\\'))
    .join('\n');
  assert.doesNotMatch(executable, /^\s*(insert|update|delete|merge|alter|drop|create|truncate|grant|revoke|copy)\b/im);
  assert.match(executable, /^\s*with supplied as materialized/im);
});
