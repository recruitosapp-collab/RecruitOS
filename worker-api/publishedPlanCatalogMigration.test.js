import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../supabase/migrations/20261129196500_recruitos_published_plan_catalog.sql', import.meta.url), 'utf8');

test('published plan catalogue migration validates existing billing tables without applying RLS changes', () => {
  assert.match(sql, /to_regclass\('public\.plans'\)/);
  assert.match(sql, /to_regclass\('public\.plan_versions'\)/);
  assert.doesNotMatch(sql, /enable row level security|force row level security|create policy|alter table/i);
});

test('catalogue selects only active plans and currently effective published versions', () => {
  assert.match(sql, /pv\.status\s*=\s*'published'/);
  assert.match(sql, /pv\.effective_at\s*<=\s*statement_timestamp\(\)/);
  assert.match(sql, /p\.status\s*=\s*'active'/);
  assert.match(sql, /order by pv\.version desc, pv\.effective_at desc/);
});

test('catalogue is bounded, INR-denominated and does not seed draft commercial values', () => {
  assert.match(sql, /p_limit < 1 or p_limit > 50/);
  assert.match(sql, /'currency', currency/);
  assert.match(sql, /monthly_price_paise::numeric \/ 100/);
  assert.match(sql, /annual_price_paise::numeric \/ 100/);
  assert.doesNotMatch(sql, /insert into public\.(plans|plan_versions)/i);
});

test('catalogue RPC is callable only by the Worker service role', () => {
  assert.match(sql, /revoke all on function public\.recruitos_published_plan_catalog\(integer\) from public, anon, authenticated, service_role/i);
  assert.match(sql, /grant execute on function public\.recruitos_published_plan_catalog\(integer\) to service_role/i);
});
