-- Rollback-only two-tenant regression for vendor suspension and durable sessions.
-- Run only in a disposable non-production database after the ordered tenant,
-- session, vendor foundation, and vendor-session synchronization migrations.

begin;
set local lock_timeout = '5s';

do $test$
declare
  v_tenant_a uuid := pg_catalog.gen_random_uuid();
  v_tenant_b uuid := pg_catalog.gen_random_uuid();
  v_user_id uuid := pg_catalog.gen_random_uuid();
  v_partner_a uuid;
  v_partner_b uuid;
  v_email text := 'vendor-session-' || pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 12) || '@example.invalid';
  v_revoked bigint;
begin
  insert into public.platform_tenants (id, name, slug, status, plan_code)
  values
    (v_tenant_a, 'Vendor Session Test A', 'vendor-session-a-' || pg_catalog.substr(v_tenant_a::text, 1, 8), 'active', 'free'),
    (v_tenant_b, 'Vendor Session Test B', 'vendor-session-b-' || pg_catalog.substr(v_tenant_b::text, 1, 8), 'active', 'free');

  insert into public.platform_tenant_vendor_partners
    (tenant_id, vendor_record_id, vendor_name, status)
  values (v_tenant_a, 'vendor-shared-record', 'Vendor A', 'active')
  returning id into v_partner_a;

  insert into public.platform_tenant_vendor_partners
    (tenant_id, vendor_record_id, vendor_name, status)
  values (v_tenant_b, 'vendor-shared-record', 'Vendor B', 'active')
  returning id into v_partner_b;

  -- The same app user and vendor-record identifier deliberately exist in two tenants.
  insert into public.platform_tenant_memberships
    (tenant_id, app_user_id, email, role_code, status)
  values
    (v_tenant_a, v_user_id, v_email, 'vendor', 'active'),
    (v_tenant_b, v_user_id, v_email, 'vendor', 'active');

  insert into public.platform_tenant_vendor_members
    (tenant_id, vendor_partner_id, app_user_id, email, role_code, status)
  values
    (v_tenant_a, v_partner_a, v_user_id, v_email, 'vendor_owner', 'active'),
    (v_tenant_b, v_partner_b, v_user_id, v_email, 'vendor_owner', 'active');

  insert into public.platform_tenant_sessions (tenant_id, token_digest, app_user_id, expires_at)
  values
    (v_tenant_a, pg_catalog.repeat('c', 64), v_user_id, pg_catalog.clock_timestamp() + interval '30 minutes'),
    (v_tenant_b, pg_catalog.repeat('d', 64), v_user_id, pg_catalog.clock_timestamp() + interval '30 minutes');

  select sync.revoked_session_count
  into v_revoked
  from public.recruitos_sync_vendor_partner_access(v_tenant_a, 'vendor-shared-record', 'suspended') as sync;

  if v_revoked is distinct from 1 then
    raise exception 'Expected exactly one Tenant A durable session to be revoked, got %', v_revoked;
  end if;

  if not exists (
    select 1 from public.platform_tenant_vendor_partners
    where tenant_id = v_tenant_a and id = v_partner_a and status = 'suspended'
  ) or not exists (
    select 1 from public.platform_tenant_vendor_partners
    where tenant_id = v_tenant_b and id = v_partner_b and status = 'active'
  ) then
    raise exception 'Vendor partner status escaped the requested tenant';
  end if;

  if not exists (
    select 1 from public.platform_tenant_vendor_members
    where tenant_id = v_tenant_a and vendor_partner_id = v_partner_a and app_user_id = v_user_id and status = 'disabled'
  ) or not exists (
    select 1 from public.platform_tenant_vendor_members
    where tenant_id = v_tenant_b and vendor_partner_id = v_partner_b and app_user_id = v_user_id and status = 'active'
  ) then
    raise exception 'Vendor member status was not tenant-isolated';
  end if;

  if not exists (
    select 1 from public.platform_tenant_memberships
    where tenant_id = v_tenant_a and app_user_id = v_user_id and role_code = 'vendor' and status = 'disabled'
  ) or not exists (
    select 1 from public.platform_tenant_memberships
    where tenant_id = v_tenant_b and app_user_id = v_user_id and role_code = 'vendor' and status = 'active'
  ) then
    raise exception 'Tenant membership status was not tenant-isolated';
  end if;

  if exists (
    select 1 from public.platform_tenant_sessions
    where tenant_id = v_tenant_a and app_user_id = v_user_id
  ) or not exists (
    select 1 from public.platform_tenant_sessions
    where tenant_id = v_tenant_b and token_digest = pg_catalog.repeat('d', 64) and app_user_id = v_user_id
  ) then
    raise exception 'Vendor suspension did not revoke only Tenant A sessions';
  end if;

  -- Reactivation restores access state but deliberately does not recreate old sessions.
  perform public.recruitos_sync_vendor_partner_access(v_tenant_a, 'vendor-shared-record', 'active');

  if not exists (
    select 1 from public.platform_tenant_vendor_members
    where tenant_id = v_tenant_a and vendor_partner_id = v_partner_a and app_user_id = v_user_id and status = 'active'
  ) or not exists (
    select 1 from public.platform_tenant_memberships
    where tenant_id = v_tenant_a and app_user_id = v_user_id and role_code = 'vendor' and status = 'active'
  ) or exists (
    select 1 from public.platform_tenant_sessions
    where tenant_id = v_tenant_a and app_user_id = v_user_id
  ) then
    raise exception 'Vendor reactivation must not restore a revoked session';
  end if;
end;
$test$;

rollback;
