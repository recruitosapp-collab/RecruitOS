-- Read-only post-migration verification for a non-production Supabase environment.
-- Run only after tenant registry, owner-provisioning, and durable-session migrations.
do $$
declare
  v_missing_agencies bigint;
  v_missing_stores bigint;
  v_missing_plans bigint;
  v_missing_memberships bigint;
  v_rls_disabled bigint;
  v_public_grants bigint;
begin
  select count(*) into v_missing_agencies
  from public.agencies a
  left join public.platform_tenants t on t.id = a.id
  where t.id is null;

  select count(*) into v_missing_stores
  from public.workspace_stores s
  left join public.platform_tenants t on t.id = s.tenant_id
  where t.id is null;

  select count(*) into v_missing_plans
  from public.platform_tenants t
  left join public.platform_plans p on p.code = t.plan_code
  where p.code is null or not p.active;

  select count(*) into v_missing_memberships
  from public.workspace_memberships wm
  join public.platform_tenants t on t.id = wm.tenant_id
  where wm.user_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    and not exists (
      select 1 from public.platform_tenant_memberships m
      where m.tenant_id = wm.tenant_id and m.app_user_id = wm.user_id::uuid
    );

  select count(*) into v_rls_disabled
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname in ('platform_plans','platform_tenants','platform_tenant_memberships','platform_tenant_sessions')
    and c.relrowsecurity = false;

  select count(*) into v_public_grants
  from information_schema.table_privileges
  where table_schema = 'public'
    and table_name in ('platform_plans','platform_tenants','platform_tenant_memberships','platform_tenant_sessions')
    and upper(grantee) in ('ANON','AUTHENTICATED','PUBLIC')
    and privilege_type in ('SELECT','INSERT','UPDATE','DELETE');

  if v_missing_agencies > 0 then
    raise exception 'Tenant registry verification failed: % agencies are unmapped', v_missing_agencies;
  end if;
  if v_missing_stores > 0 then
    raise exception 'Tenant registry verification failed: % workspace stores have unknown tenant IDs', v_missing_stores;
  end if;
  if v_missing_plans > 0 then
    raise exception 'Tenant registry verification failed: % tenants have missing/inactive plans', v_missing_plans;
  end if;
  if v_missing_memberships > 0 then
    raise exception 'Tenant registry verification failed: % UUID-shaped legacy memberships are unmapped', v_missing_memberships;
  end if;
  if v_rls_disabled > 0 then
    raise exception 'Tenant registry verification failed: RLS disabled on % registry/session tables', v_rls_disabled;
  end if;
  if v_public_grants > 0 then
    raise exception 'Tenant registry verification failed: % public/authenticated registry/session table grants remain', v_public_grants;
  end if;

  raise notice 'Tenant registry verification passed: mappings, RLS, and restricted grants are valid.';
end;
$$;

-- Optional result counts (still read-only):
select
  (select count(*) from public.agencies) as agency_count,
  (select count(*) from public.platform_tenants) as tenant_count,
  (select count(*) from public.workspace_stores) as workspace_store_count,
  (select count(*) from public.platform_tenant_memberships) as tenant_membership_count,
  (select count(*) from public.platform_plans where active) as active_plan_count,
  (select count(*) from public.platform_tenant_sessions where expires_at > now()) as active_durable_session_count;
