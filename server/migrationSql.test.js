import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const migrationDirectory = fileURLToPath(new URL('../supabase/migrations/', import.meta.url))

test('Supabase migration files contain real line breaks, not escaped newline text', async () => {
  const entries = await readdir(migrationDirectory, { withFileTypes: true })
  const migrationFiles = entries.filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
  assert.ok(migrationFiles.length > 0, 'Supabase migrations must be present')

  for (const entry of migrationFiles) {
    const source = await readFile(join(migrationDirectory, entry.name), 'utf8')
    assert.equal(source.includes('\\n'), false, entry.name + ' contains a literal escaped newline sequence')
    assert.equal(source.endsWith('\n'), true, entry.name + ' must end with a newline')
  }
})


test('vendor invitation acceptance cannot convert an existing agency staff membership', async () => {
  const source = await readFile(join(migrationDirectory, '20261121261000_recruitos_vendor_invitation_foundation.sql'), 'utf8')
  const guard = source.indexOf("existing agency staff membership cannot be converted to vendor")
  const membershipWrite = source.indexOf("insert into public.platform_tenant_memberships")
  assert.ok(guard >= 0, 'vendor acceptance must reject an existing non-vendor membership')
  assert.ok(membershipWrite > guard, 'membership creation must occur only after the staff-membership guard')
  assert.match(source, /select \* into v_existing from public\.platform_tenant_memberships[\s\S]*?for update;/)
  assert.match(source, /if found and v_existing\.role_code <> 'vendor' then/)
  assert.match(source, /if p_app_user_id is null or p_email is null or lower\(trim\(p_email\)\)<>v_inv\.email then/)
  assert.match(source, /if found then[\s\S]*?update public\.platform_tenant_memberships[\s\S]*?else[\s\S]*?insert into public\.platform_tenant_memberships[\s\S]*?end if;/)
  assert.doesNotMatch(source, /on conflict\s*\(tenant_id,app_user_id\)\s*do update/)
})

test('durable tenant session migration stores only digests and restricts RPC access', async () => {
  const source = await readFile(join(migrationDirectory, '20261121220000_recruitos_tenant_sessions.sql'), 'utf8')
  assert.match(source, /token_digest text not null check \(token_digest ~ '\^\[a-f0-9\]\{64\}\$'\)/)
  assert.match(source, /revoke all on public\.platform_tenant_sessions from public, anon, authenticated;/)
  assert.match(source, /grant execute on function public\.recruitos_upsert_tenant_session[\s\S]*?to service_role;/)
  assert.match(source, /grant execute on function public\.recruitos_revoke_tenant_session[\s\S]*?to service_role;/)
  assert.match(source, /grant execute on function public\.recruitos_revoke_tenant_user_sessions[\s\S]*?to service_role;/)
})

test('tenant session RPC rejects inactive tenant membership and caps session expiry', async () => {
  const source = await readFile(
    join(migrationDirectory, '20261126200000_recruitos_tenant_session_membership_guard.sql'),
    'utf8',
  )

  assert.match(source, /p_tenant_id is null or p_app_user_id is null or p_expires_at is null/)
  assert.match(source, /p_token_digest !~ '\^\[a-f0-9\]\{64\}\$'/)
  assert.match(source, /p_expires_at > now\(\) \+ interval '8 hours 1 minute'/)
  assert.match(source, /set search_path = pg_catalog, public, pg_temp/i)
  assert.doesNotMatch(source, /set search_path = public\s*$/im)
  assert.match(source, /select status into v_tenant_status[\s\S]*?from public\.platform_tenants[\s\S]*?for share;/)
  assert.match(source, /v_tenant_status <> 'active'/)
  assert.match(source, /select status into v_membership_status[\s\S]*?from public\.platform_tenant_memberships[\s\S]*?for share;/)
  assert.match(source, /v_membership_status <> 'active'/)
  assert.match(source, /where platform_tenant_sessions\.app_user_id = excluded\.app_user_id/)
  assert.match(source, /if not found then[\s\S]*?Session digest is already bound to a different tenant user/)
  assert.match(source, /revoke all on function public\.recruitos_upsert_tenant_session[\s\S]*?from public, anon, authenticated;/)
  assert.match(source, /grant execute on function public\.recruitos_upsert_tenant_session[\s\S]*?to service_role;/)
})

test('tenant session RPC verification query is read-only and checks effective grants', async () => {
  const source = await readFile(
    new URL('../supabase/verification/tenant_session_rpc_guard.sql', import.meta.url),
    'utf8',
  )
  const executableSql = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*--.*$/gm, '')
    .trim()

  assert.match(executableSql, /^with\s+/i)
  assert.doesNotMatch(executableSql, /\b(?:create|alter|drop|truncate|insert|update|delete|grant|revoke|do|call)\b/i)
  assert.match(source, /platform_tenant_memberships/)
  assert.match(source, /8 hours 1 minute/)
  assert.match(source, /pg_catalog, public, pg_temp/)
  assert.match(source, /has_function_privilege/)
  assert.match(source, /anon_can_execute/)
  assert.match(source, /authenticated_can_execute/)
  assert.match(source, /service_role_can_execute/)
})
