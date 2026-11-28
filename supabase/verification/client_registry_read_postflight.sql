-- Read-only postflight for the normalized Client CRM list read RPC.
-- Run only after replaying the source migration in a disposable PostgreSQL database.

select
  to_regclass('public.clients') is not null as clients_table_exists,
  coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.clients')), false) as clients_rls_enabled,
  to_regprocedure('public.recruitos_list_client_registry(uuid,text,text,text,text,date,date,integer,integer)') is not null as client_read_rpc_exists,
  coalesce((
    select p.prosecdef
      from pg_proc p
     where p.oid = to_regprocedure('public.recruitos_list_client_registry(uuid,text,text,text,text,date,date,integer,integer)')
  ), false) as client_read_rpc_security_definer,
  coalesce((
    select p.proconfig @> array['search_path=pg_catalog, pg_temp']
      from pg_proc p
     where p.oid = to_regprocedure('public.recruitos_list_client_registry(uuid,text,text,text,text,date,date,integer,integer)')
  ), false) as client_read_rpc_search_path_pinned,
  has_function_privilege('service_role', 'public.recruitos_list_client_registry(uuid,text,text,text,text,date,date,integer,integer)', 'execute') as service_role_can_execute_rpc,
  not has_function_privilege('anon', 'public.recruitos_list_client_registry(uuid,text,text,text,text,date,date,integer,integer)', 'execute') as anon_cannot_execute_rpc,
  not has_function_privilege('authenticated', 'public.recruitos_list_client_registry(uuid,text,text,text,text,date,date,integer,integer)', 'execute') as authenticated_cannot_execute_rpc,
  not has_function_privilege('public', 'public.recruitos_list_client_registry(uuid,text,text,text,text,date,date,integer,integer)', 'execute') as public_cannot_execute_rpc,
  exists (
    select 1 from pg_indexes
     where schemaname = 'public' and tablename = 'clients'
       and indexname = 'clients_tenant_search_gin_idx'
  ) as client_search_index_exists;
