-- Read-only postflight for the tenant-scoped Submission/Pipeline Registry read RPC.
with target as (
  select p.oid,p.prosecdef,p.proconfig,p.prosrc
  from pg_proc p
  where p.oid=to_regprocedure('public.recruitos_list_submission_registry(uuid,text,text,text,text,text,text,text,text,date,date,integer,integer)')
)
select
  exists(select 1 from target) as function_exists,
  coalesce((select prosecdef from target),false) as security_definer,
  coalesce((select array_to_string(proconfig,',') like '%search_path=pg_catalog, pg_temp%' from target),false) as pinned_search_path,
  coalesce((select position('auth.role()' in prosrc)>0 and position('service_role' in prosrc)>0 from target),false) as service_role_guard,
  coalesce((select prosrc !~* '\\m(insert|update|delete|truncate)\\M' from target),false) as read_only_body,
  coalesce((select has_function_privilege('service_role',oid,'EXECUTE') from target),false) as service_role_execute,
  coalesce((select has_function_privilege('anon',oid,'EXECUTE') from target),true) as anon_execute,
  coalesce((select has_function_privilege('authenticated',oid,'EXECUTE') from target),true) as authenticated_execute,
  to_regclass('public.candidates_submission_search_read_gin_idx') is not null as candidate_search_index_present,
  to_regclass('public.submissions_tenant_search_read_gin_idx') is not null as submission_search_index_present,
  to_regclass('public.submissions_tenant_client_updated_read_idx') is not null as client_filter_index_present,
  to_regclass('public.submissions_tenant_source_updated_read_idx') is not null as source_filter_index_present,
  to_regclass('public.submissions_tenant_date_read_idx') is not null as date_filter_index_present;
