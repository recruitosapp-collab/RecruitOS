import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const sql = await readFile(new URL('../supabase/migrations/20261129150000_recruitos_normalized_partner_ownership.sql', import.meta.url), 'utf8');
const rollback = await readFile(new URL('../supabase/verification/partner_ownership_rollback.sql', import.meta.url), 'utf8');

test('creates tenant-scoped non-contact recruiter and vendor master tables', () => {
  assert.match(sql, /create table if not exists public\.recruiters\s*\(/i);
  assert.match(sql, /create table if not exists public\.vendors\s*\(/i);
  assert.match(sql, /primary key \(tenant_id,recruiter_id\)/i);
  assert.match(sql, /primary key \(tenant_id,vendor_id\)/i);
  assert.match(sql, /alter table public\.recruiters enable row level security/i);
  assert.match(sql, /alter table public\.vendors enable row level security/i);
  assert.match(sql, /revoke all on table public\.recruiters,public\.vendors/i);
  assert.doesNotMatch(sql, /\b(email|phone|gstin|billing_address|contact_name)\b/i);
});

test('backfills legacy assignments and adds tenant-composite foreign keys', () => {
  for (const table of ['candidates','submissions','placements','requirements','recruiter_incentives','recruiter_incentive_events']) {
    assert.match(sql, new RegExp('alter table public\\.' + table + '[\\s\\S]{0,500}generated always as', 'i'));
  }
  assert.match(sql, /foreign key \(tenant_id,recruiter_registry_id\) references public\.recruiters\(tenant_id,recruiter_id\)/i);
  assert.match(sql, /foreign key \(tenant_id,vendor_registry_id\) references public\.vendors\(tenant_id,vendor_id\)/i);
  assert.match(sql, /source_kind='legacy_reference'/i);
  assert.match(sql, /validate constraint recruiter_incentive_events_recruiter_partner_fk/i);
  assert.match(sql, /with ordinality as specialty\(item,ordinality\)/i);
  assert.ok(sql.indexOf("update public.recruiters r set") < sql.indexOf("insert into public.recruiters("));
  assert.ok(sql.indexOf("update public.recruiters set recruiter_code=null") < sql.indexOf("insert into public.recruiters("));
  assert.ok(sql.indexOf("update public.vendors v set") < sql.indexOf("insert into public.vendors("));
  assert.ok(sql.indexOf("update public.vendors set vendor_code=null") < sql.indexOf("insert into public.vendors("));
});

test('workspace projection sync is transactional and fails closed on incomplete registers', () => {
  assert.match(sql, /create or replace function public\.recruitos_sync_partner_registry\(/i);
  assert.match(sql, /create trigger workspace_stores_partner_registry_sync[\s\S]*?after insert or update on public\.workspace_stores/i);
  assert.match(sql, /projection_ready=false/);
  assert.match(sql, /source_payload_hash/);
  assert.match(sql, /lock table public\.workspace_stores,public\.candidates,public\.submissions,public\.placements,[\s\S]*?in share row exclusive mode/i);
  assert.ok(sql.indexOf('lock table public.workspace_stores') < sql.indexOf('select public.recruitos_sync_partner_registry(tenant_id,payload,updated_at)'));
  assert.match(sql, /create or replace function public\.recruitos_partner_registry_projection_current/i);
  assert.match(sql, /md5\(w\.payload::text\)/i);
});

test('new assignments cannot target archived partners while historical assignments remain valid', () => {
  assert.match(sql, /create or replace function public\.recruitos_guard_partner_assignment_active/i);
  assert.match(sql, /New recruiter assignments must reference an active tenant recruiter/i);
  assert.match(sql, /New vendor assignments must reference an active tenant vendor/i);
  assert.match(sql, /if tg_op='INSERT' or v_recruiter_id is distinct from v_old_recruiter_id/i);
});

test('public partner RPCs are bounded, service-role-only and return allowlisted fields', () => {
  assert.match(sql, /create or replace function public\.recruitos_list_partner_registry\(/i);
  assert.match(sql, /create or replace function public\.recruitos_get_partner_registry_record\(/i);
  assert.match(sql, /p_view is null or p_view not in \('recruiters','vendors'\)/i);
  assert.match(sql, /p_limit<1 or p_limit>50/i);
  assert.match(sql, /grant execute on function public\.recruitos_list_partner_registry/i);
  assert.match(sql, /grant execute on function public\.recruitos_get_partner_registry_record/i);
  assert.doesNotMatch(sql, /grant execute on function public\.recruitos_(?:sync_partner_registry|guard_partner_assignment_active)/i);
  assert.doesNotMatch(sql, /grant (?:select|insert|update|delete)[\s\S]{0,80}to (?:anon|authenticated)/i);
});

test('every security-definer function pins search_path and migration does not drop source tables', () => {
  const functions = [...sql.matchAll(/create or replace function public\.[\s\S]*?security definer[\s\S]*?\$function\$/gi)].map((m) => m[0]);
  assert.ok(functions.length >= 6);
  for (const body of functions) {
    assert.match(body, /security definer[\s\S]*?set search_path=pg_catalog,pg_temp/i);
  }
  assert.doesNotMatch(sql, /drop table/i);
});


test('rollback is disposable-only and removes only objects introduced by this migration', () => {
  assert.match(rollback, /current_setting\('app\.recruitos_disposable_staging',true\) is distinct from 'true'/i);
  assert.match(rollback, /drop index if exists public\.placements_tenant_partner_assignment_registry_idx/i);
  assert.match(rollback, /drop index if exists public\.recruiter_incentive_events_tenant_partner_registry_idx/i);
  assert.doesNotMatch(rollback, /drop table public\.(?:workspace_stores|candidates|submissions|placements|requirements|recruiter_incentives)/i);
});
