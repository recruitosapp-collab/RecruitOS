-- Read-only postflight for the invoice/collections workspace registry read API.
with function_check as (
  select to_regprocedure(
    'public.recruitos_list_finance_workspace_registry(uuid,text,text,text,text,text,text,text,text,text,date,date,date,date,integer,integer)'
  ) as function_oid
),
checks as (
  select 'finance_search_index_exists'::text as check_name,
    exists (
      select 1 from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'workspace_stores_finance_search_gin_idx'
        and c.relkind = 'i'
    ) as passed
  union all
  select 'finance_registry_function_exists',
    function_oid is not null
  from function_check
  union all
  select 'finance_registry_fixed_search_path',
    exists (
      select 1 from pg_proc p, function_check f
      where p.oid = f.function_oid
        and coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=pg_catalog, pg_temp%'
    )
  union all
  select 'finance_registry_service_role_only',
    exists (
      select 1 from function_check f
      where f.function_oid is not null
        and has_function_privilege('service_role', f.function_oid, 'EXECUTE')
        and not has_function_privilege('anon', f.function_oid, 'EXECUTE')
        and not has_function_privilege('authenticated', f.function_oid, 'EXECUTE')
    )
)
select check_name, passed
from checks
order by check_name;
