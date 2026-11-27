-- Read-only verification for the Requirements Registry list-read RPC.
-- Run after 20261127070000_recruitos_requirement_registry_read_api.sql in disposable staging.
with expected as (
  select
    to_regprocedure('public.recruitos_list_requirement_registry(uuid,text,text,text,text,text,text,date,date,integer,integer)') as function_oid,
    to_regclass('public.requirements') as requirements_oid,
    to_regclass('public.interviews') as interviews_oid
),
function_check as (
  select
    p.oid,
    p.prosecdef,
    coalesce(array_to_string(p.proconfig, ','), '') as function_config,
    has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_execute,
    has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
    has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
    p.prosrc
  from expected e
  join pg_proc p on p.oid = e.function_oid
)
select
  'requirement_registry_read_rpc' as check_name,
  (e.function_oid is not null) as function_exists,
  coalesce(f.prosecdef, false) as security_definer,
  coalesce(f.function_config like '%search_path=pg_catalog, pg_temp%', false) as pinned_search_path,
  coalesce(f.service_role_execute, false) as service_role_execute,
  coalesce(f.anon_execute, false) as anon_execute,
  coalesce(f.authenticated_execute, false) as authenticated_execute,
  coalesce(f.prosrc !~* '\m(insert|update|delete|truncate)\M', false) as read_only_body,
  (e.requirements_oid is not null) as requirements_table_exists,
  (e.interviews_oid is not null) as interviews_table_exists
from expected e
left join function_check f on true;

select
  indexname,
  indexdef
from pg_indexes
where schemaname = 'public'
  and indexname in (
    'requirements_tenant_updated_read_idx',
    'requirements_tenant_status_updated_read_idx',
    'requirements_tenant_priority_updated_read_idx',
    'requirements_tenant_client_updated_read_idx',
    'requirements_tenant_recruiter_updated_read_idx',
    'requirements_tenant_manager_updated_read_idx',
    'requirements_tenant_due_read_idx',
    'requirements_tenant_search_read_idx',
    'interviews_tenant_requirement_read_idx'
  )
order by indexname;

select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('requirements', 'requirement_events')
order by c.relname;
