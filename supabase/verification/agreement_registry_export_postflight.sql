-- Read-only Agreement Registry export postflight.
with target as (
  select to_regprocedure('public.recruitos_export_agreement_registry(uuid,text,text,text,text,date,date,date,date,integer)') as function_oid
)
select
  function_oid is not null as export_rpc_present,
  case when function_oid is not null then has_function_privilege('service_role', function_oid, 'EXECUTE') else false end as service_role_can_execute,
  case when function_oid is not null then not has_function_privilege('anon', function_oid, 'EXECUTE') else false end as anon_cannot_execute,
  case when function_oid is not null then not has_function_privilege('authenticated', function_oid, 'EXECUTE') else false end as authenticated_cannot_execute,
  case when function_oid is not null then position('search_path = pg_catalog, pg_temp' in pg_get_functiondef(function_oid)) > 0 else false end as fixed_search_path;
