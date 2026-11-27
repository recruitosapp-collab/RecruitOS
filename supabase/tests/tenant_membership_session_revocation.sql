-- Transactional regression test for membership disable and tenant-scoped session revocation.
-- Run only in a disposable non-production database after the ordered tenant/session
-- migrations. All fixture rows are rolled back at the end of this script.

begin;
set local lock_timeout = '5s';

do $test$
declare
  v_tenant_a uuid := pg_catalog.gen_random_uuid();
  v_tenant_b uuid := pg_catalog.gen_random_uuid();
  v_user_id uuid := pg_catalog.gen_random_uuid();
  v_email text := 'session-revocation-' || pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 12) || '@example.invalid';
  v_digest_a text := pg_catalog.repeat('a', 64);
  v_digest_b text := pg_catalog.repeat('b', 64);
begin
  insert into public.platform_tenants (id, name, slug, status, plan_code)
  values
    (v_tenant_a, 'Session Revocation Test A', 'session-revocation-a-' || pg_catalog.substr(v_tenant_a::text, 1, 8), 'active', 'free'),
    (v_tenant_b, 'Session Revocation Test B', 'session-revocation-b-' || pg_catalog.substr(v_tenant_b::text, 1, 8), 'active', 'free');

  -- The same app user is deliberately active in two different tenants.
  perform public.recruitos_sync_tenant_membership(v_tenant_a, v_user_id, v_email, 'recruiter', 'active');
  perform public.recruitos_sync_tenant_membership(v_tenant_b, v_user_id, v_email, 'recruiter', 'active');

  perform public.recruitos_upsert_tenant_session(
    v_tenant_a, v_digest_a, v_user_id, pg_catalog.clock_timestamp() + interval '30 minutes'
  );
  perform public.recruitos_upsert_tenant_session(
    v_tenant_b, v_digest_b, v_user_id, pg_catalog.clock_timestamp() + interval '30 minutes'
  );

  if not exists (
    select 1 from public.platform_tenant_sessions
    where tenant_id = v_tenant_a and token_digest = v_digest_a and app_user_id = v_user_id
  ) or not exists (
    select 1 from public.platform_tenant_sessions
    where tenant_id = v_tenant_b and token_digest = v_digest_b and app_user_id = v_user_id
  ) then
    raise exception 'Test setup failed: both tenant sessions must exist before disable';
  end if;

  perform public.recruitos_sync_tenant_membership(
    v_tenant_a, v_user_id, v_email, 'recruiter', 'disabled'
  );

  if exists (
    select 1 from public.platform_tenant_sessions
    where tenant_id = v_tenant_a and app_user_id = v_user_id
  ) then
    raise exception 'Tenant A disable did not revoke its durable sessions';
  end if;

  if not exists (
    select 1 from public.platform_tenant_sessions
    where tenant_id = v_tenant_b and token_digest = v_digest_b and app_user_id = v_user_id
  ) then
    raise exception 'Tenant A disable incorrectly removed Tenant B session';
  end if;

  if not exists (
    select 1 from public.platform_tenant_memberships
    where tenant_id = v_tenant_a and app_user_id = v_user_id and status = 'disabled'
  ) or not exists (
    select 1 from public.platform_tenant_memberships
    where tenant_id = v_tenant_b and app_user_id = v_user_id and status = 'active'
  ) then
    raise exception 'Membership status changed outside the requested tenant';
  end if;
end;
$test$;

rollback;
