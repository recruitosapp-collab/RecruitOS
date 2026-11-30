import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const sql = await readFile(new URL('../supabase/migrations/20261130160000_recruitos_legacy_cashfree_search_path_hardening.sql', import.meta.url), 'utf8');

const functions = [
  'recruitos_add_cashfree_pending_payment(uuid,jsonb)',
  'recruitos_finalize_cashfree_payment(uuid,text,text,timestamptz,jsonb,jsonb)',
];

test('legacy Cashfree hardening checks each exact existing function signature before alteration', () => {
  for (const signature of functions) {
    assert.ok(sql.includes(`pg_catalog.to_regprocedure('public.${signature}')`));
    assert.ok(sql.includes(`alter function public.${signature} set search_path = pg_catalog, public, pg_temp`));
  }
});

test('legacy Cashfree hardening is conditional and does not rewrite function bodies or grants', () => {
  assert.equal((sql.match(/execute 'alter function/g) || []).length, 2);
  assert.doesNotMatch(sql, /create\s+or\s+replace\s+function|grant\s+execute|revoke\s+execute|insert\s+into|update\s+public\.|delete\s+from|drop\s+/i);
  assert.match(sql, /if pg_catalog\.to_regprocedure\(/);
});
