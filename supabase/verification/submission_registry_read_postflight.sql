-- Read-only postflight for the tenant-scoped Submission/Pipeline Registry read RPC.
with target as (select to_regprocedure('public.recruitos_list_submission_registry(uuid,text,text,text,text,text,text,text,text,date,date,integer,integer)') as function_oid)
select function_oid is not null as submission_read_rpc_present,
 case when function_oid is not null then has_function_privilege('service_role',function_oid,'EXECUTE') else false end as service_role_can_execute,
 case when function_oid is not null then not has_function_privilege('anon',function_oid,'EXECUTE') else false end as anon_cannot_execute,
 case when function_oid is not null then not has_function_privilege('authenticated',function_oid,'EXECUTE') else false end as authenticated_cannot_execute,
 case when function_oid is not null then position('search_path = pg_catalog, pg_temp' in pg_get_functiondef(function_oid))>0 else false end as fixed_search_path,
 to_regclass('public.candidates_submission_search_read_gin_idx') is not null as candidate_search_index_present,
 to_regclass('public.submissions_tenant_search_read_gin_idx') is not null as submission_search_index_present,
 to_regclass('public.submissions_tenant_client_updated_read_idx') is not null as client_filter_index_present,
 to_regclass('public.submissions_tenant_source_updated_read_idx') is not null as source_filter_index_present,
 to_regclass('public.submissions_tenant_date_read_idx') is not null as date_filter_index_present;
