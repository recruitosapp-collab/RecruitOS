-- Read-only verification for the tenant-scoped interview registry read RPC.
with target_function as (
  select p.oid, p.prosecdef, p.proconfig, p.pronargs
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'recruitos_list_interview_registry'
    and p.pronargs = 12
),
checks as (
  select
    exists(select 1 from target_function) as function_exists,
    coalesce((select prosecdef from target_function limit 1), false) as security_definer,
    coalesce((select proconfig @> array['search_path=pg_catalog, pg_temp'] from target_function limit 1), false) as pinned_search_path,
    coalesce((select pg_catalog.has_function_privilege('service_role', oid, 'EXECUTE') from target_function limit 1), false) as service_role_can_execute,
    coalesce((select not pg_catalog.has_function_privilege('anon', oid, 'EXECUTE') from target_function limit 1), false) as anon_cannot_execute,
    coalesce((select not pg_catalog.has_function_privilege('authenticated', oid, 'EXECUTE') from target_function limit 1), false) as authenticated_cannot_execute,
    exists(select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='interviews' and c.relrowsecurity) as interview_rls_enabled,
    pg_catalog.to_regclass('public.interviews_tenant_search_gin_idx') is not null as search_index_exists,
    pg_catalog.to_regclass('public.interviews_tenant_schedule_order_idx') is not null as stable_order_index_exists,
    pg_catalog.to_regclass('public.interviews_tenant_local_date_idx') is not null as local_date_index_exists,
    pg_catalog.to_regclass('public.interviews_tenant_type_start_idx') is not null as type_index_exists,
    pg_catalog.to_regclass('public.interviews_tenant_requirement_start_idx') is not null as requirement_index_exists
)
select * from checks;
