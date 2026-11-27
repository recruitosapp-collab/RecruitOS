-- Read-only agreement registry read API postflight. Run only after the migration in disposable staging.
with function_state as (
  select p.oid, p.proconfig
    from pg_proc p
   where p.oid = to_regprocedure('public.recruitos_list_agreement_registry(uuid,text,text,text,text,date,date,date,date,integer,integer)')
),
indexes as (
  select
    to_regclass('public.agreements_tenant_search_gin_idx') is not null as search_index,
    to_regclass('public.agreements_tenant_status_updated_idx') is not null as status_index,
    to_regclass('public.agreements_tenant_type_status_idx') is not null as type_index,
    to_regclass('public.agreements_tenant_effective_date_idx') is not null as effective_index,
    to_regclass('public.agreements_tenant_client_updated_idx') is not null as client_index
)
select
  to_regclass('public.agreements') is not null as agreements_table,
  to_regclass('public.agreement_versions') is not null as versions_table,
  to_regclass('public.agreement_events') is not null as events_table,
  (select relrowsecurity from pg_class where oid = 'public.agreements'::regclass) as agreements_rls_enabled,
  (select relrowsecurity from pg_class where oid = 'public.agreement_versions'::regclass) as versions_rls_enabled,
  (select relrowsecurity from pg_class where oid = 'public.agreement_events'::regclass) as events_rls_enabled,
  indexes.*,
  function_state.oid is not null as rpc_exists,
  coalesce(function_state.proconfig @> array['search_path=pg_catalog, pg_temp'], false) as fixed_search_path,
  case when function_state.oid is not null then
    has_function_privilege('service_role', 'public.recruitos_list_agreement_registry(uuid,text,text,text,text,date,date,date,date,integer,integer)', 'EXECUTE')
      and not has_function_privilege('anon', 'public.recruitos_list_agreement_registry(uuid,text,text,text,text,date,date,date,date,integer,integer)', 'EXECUTE')
      and not has_function_privilege('authenticated', 'public.recruitos_list_agreement_registry(uuid,text,text,text,text,date,date,date,date,integer,integer)', 'EXECUTE')
    else false end as service_role_only
from indexes left join function_state on true;
