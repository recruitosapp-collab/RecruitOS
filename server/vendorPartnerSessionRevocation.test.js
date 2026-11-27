import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const migrationDirectory = fileURLToPath(new URL('../supabase/migrations/', import.meta.url))
const verificationDirectory = fileURLToPath(new URL('../supabase/verification/', import.meta.url))
const sqlTestDirectory = fileURLToPath(new URL('../supabase/tests/', import.meta.url))
const read = (path) => readFile(path, 'utf8')

test('vendor partner access RPC serializes tenant changes and revokes only tenant-local sessions', async () => {
  const source = await read(join(migrationDirectory, '20261127082000_recruitos_vendor_partner_session_revocation.sql'))
  const start = source.indexOf('create or replace function public.recruitos_sync_vendor_partner_access')
  const end = source.indexOf('$function$;', start)
  assert.ok(start >= 0 && end > start, 'vendor partner RPC body must exist')
  const fn = source.slice(start, end)

  const tenantRead = fn.indexOf('from public.platform_tenants as t')
  const tenantLock = fn.indexOf('for update', tenantRead)
  const partnerRead = fn.indexOf('from public.platform_tenant_vendor_partners as p')
  const partnerLock = fn.indexOf('for update', partnerRead)
  const partnerUpdate = fn.indexOf('update public.platform_tenant_vendor_partners as p')
  const memberUpdate = fn.indexOf('update public.platform_tenant_vendor_members as m')
  const membershipUpdate = fn.indexOf('update public.platform_tenant_memberships as m')
  const sessionDelete = fn.indexOf('delete from public.platform_tenant_sessions as s')

  assert.ok(tenantRead >= 0 && tenantLock > tenantRead)
  assert.ok(partnerRead > tenantLock && partnerLock > partnerRead)
  assert.ok(partnerUpdate > partnerLock)
  assert.ok(memberUpdate > partnerUpdate)
  assert.ok(membershipUpdate > memberUpdate)
  assert.ok(sessionDelete > membershipUpdate)
  assert.equal((source.match(/set search_path = pg_catalog, pg_temp/gi) || []).length, 1)
  assert.match(fn, /p_status not in \('active', 'suspended', 'removed'\)/)
  assert.match(fn, /m\.tenant_id = p_tenant_id/)
  assert.match(fn, /m\.app_user_id = any\(v_app_user_ids\)/)
  assert.match(fn, /s\.tenant_id = p_tenant_id/)
  assert.match(fn, /s\.app_user_id = any\(v_app_user_ids\)/)
  assert.match(fn, /vendor tenant membership mapping is incomplete/)
  assert.match(source, /revoke all on function public\.recruitos_sync_vendor_partner_access[\s\S]*?from public, anon, authenticated;/)
  assert.match(source, /grant execute on function public\.recruitos_sync_vendor_partner_access[\s\S]*?to service_role;/)
})

test('workspace vendor status route uses the request tenant and one atomic RPC', async () => {
  const source = await read(join(fileURLToPath(new URL('./', import.meta.url)), 'index.js'))
  const start = source.indexOf("if (changedVendorRecords.length && tenantId && cloudPersistenceEnabled && supabase) {")
  const end = source.indexOf('        await persistAuditEvents(auditEvents)', start)
  assert.ok(start >= 0 && end > start, 'vendor status route block must exist')
  const route = source.slice(start, end)

  assert.match(route, /supabase\.rpc\('recruitos_sync_vendor_partner_access'/)
  assert.match(route, /p_tenant_id: tenantId/)
  assert.match(route, /p_vendor_record_id: vendorRecordId/)
  assert.match(route, /p_status: nextPartnerStatus/)
  assert.match(route, /String\(sync\.tenant_id \|\| ''\)\.toLowerCase\(\)/)
  assert.match(route, /sync\.vendor_record_id/)
  assert.match(route, /sync\.status !== nextPartnerStatus/)
  assert.match(route, /Number\(sync\.vendor_member_count\) !== Number\(sync\.tenant_membership_count\)/)
  assert.match(route, /if \(syncRows\.length === 0\) continue/)
  assert.doesNotMatch(route, /supabase\.from\(/)
  assert.doesNotMatch(route, /recruitos_revoke_tenant_user_sessions/)
})

test('vendor partner postflight is read-only and checks definer, tenant lock order, and grants', async () => {
  const source = await read(join(verificationDirectory, 'vendor_partner_session_sync_postflight.sql'))
  assert.match(source, /to_regprocedure/)
  assert.match(source, /join pg_catalog\.pg_proc/)
  assert.match(source, /has_function_privilege/)
  assert.match(source, /fixed_search_path/)
  assert.match(source, /tenant_first_atomic_update_order/)
  assert.match(source, /tenant_closed_membership_and_session_scope/)
  assert.match(source, /service_role_execute_granted/)
  assert.doesNotMatch(source, /^\s*(?:insert|update|delete|alter|create|drop|grant|revoke|call|do)\b/im)
})

test('vendor suspension SQL regression is two-tenant, rollback-only, and checks reactivation', async () => {
  const source = await read(join(sqlTestDirectory, 'vendor_partner_session_revocation.sql'))
  assert.match(source, /begin;[\s\S]*do \$test\$/i)
  assert.match(source, /v_tenant_a[\s\S]*v_tenant_b/)
  assert.match(source, /same app user and vendor-record identifier deliberately exist in two tenants/)
  assert.match(source, /recruitos_sync_vendor_partner_access\(v_tenant_a, 'vendor-shared-record', 'suspended'\)/)
  assert.match(source, /recruitos_sync_vendor_partner_access\(v_tenant_a, 'vendor-shared-record', 'active'\)/)
  assert.match(source, /tenant_id = v_tenant_b[\s\S]*token_digest/)
  assert.match(source, /rollback;\s*$/i)
})
