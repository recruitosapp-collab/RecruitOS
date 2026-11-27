-- READ ONLY. Run after 20261127065000_recruitos_candidate_registry_read_api.sql in disposable non-production PostgreSQL.
with target as (
  select p.oid, p.prosecdef, p.proconfig, p.prosrc
  from pg_proc p
  where p.oid = to_regprocedure('public.recruitos_list_candidate_registry(uuid,text,text,text,text,integer,integer)')
)
select
  exists(select 1 from target) as function_exists,
  coalesce((select prosecdef from target), false) as security_definer,
  coalesce((select array_to_string(proconfig, ',') from target), '') as function_config,
  coalesce((select position('search_path=public, pg_temp' in array_to_string(proconfig, ',')) > 0 from target), false) as fixed_search_path,
  coalesce((select position('auth.role()' in prosrc) > 0 and position('service_role' in prosrc) > 0 from target), false) as service_role_guard,
  coalesce((select position('insert into' in lower(prosrc)) = 0
    and position('update ' in lower(prosrc)) = 0
    and position('delete ' in lower(prosrc)) = 0
    and position('truncate ' in lower(prosrc)) = 0 from target), false) as read_only_body,
  coalesce(has_function_privilege('service_role', 'public.recruitos_list_candidate_registry(uuid,text,text,text,text,integer,integer)', 'EXECUTE'), false) as service_role_execute,
  coalesce(has_function_privilege('anon', 'public.recruitos_list_candidate_registry(uuid,text,text,text,text,integer,integer)', 'EXECUTE'), false) as anon_execute,
  coalesce(has_function_privilege('authenticated', 'public.recruitos_list_candidate_registry(uuid,text,text,text,text,integer,integer)', 'EXECUTE'), false) as authenticated_execute,
  coalesce(has_function_privilege('public', 'public.recruitos_list_candidate_registry(uuid,text,text,text,text,integer,integer)', 'EXECUTE'), false) as public_execute;

select indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename = 'candidates'
  and indexname in ('candidates_tenant_created_idx', 'candidates_tenant_status_created_idx')
order by indexname;
