-- Read-only postflight checks for the normalized Client CRM registry.
-- Run after applying 20261127022000_recruitos_client_registry.sql
-- in a disposable non-production PostgreSQL/Supabase project.

select
  to_regclass('public.clients') is not null as clients_table_exists,
  to_regclass('public.client_contacts') is not null as client_contacts_table_exists,
  to_regclass('public.client_activities') is not null as client_activities_table_exists,
  to_regclass('public.client_events') is not null as client_events_table_exists,
  coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.clients')), false) as clients_rls_enabled,
  coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.client_contacts')), false) as client_contacts_rls_enabled,
  coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.client_activities')), false) as client_activities_rls_enabled,
  coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.client_events')), false) as client_events_rls_enabled,
  to_regprocedure('public.recruitos_record_client_registry(uuid,jsonb,jsonb,text)') is not null as client_registry_rpc_exists,
  has_function_privilege('service_role', 'public.recruitos_record_client_registry(uuid,jsonb,jsonb,text)', 'execute') as service_role_can_execute_rpc,
  not has_function_privilege('anon', 'public.recruitos_record_client_registry(uuid,jsonb,jsonb,text)', 'execute') as anon_cannot_execute_rpc,
  not has_function_privilege('authenticated', 'public.recruitos_record_client_registry(uuid,jsonb,jsonb,text)', 'execute') as authenticated_cannot_execute_rpc,
  not has_table_privilege('anon', 'public.clients', 'select') as anon_cannot_read_clients,
  not has_table_privilege('authenticated', 'public.client_contacts', 'select') as authenticated_cannot_read_client_contacts,
  not has_table_privilege('service_role', 'public.clients', 'select') as service_role_cannot_read_clients_directly,
  not has_table_privilege('service_role', 'public.client_activities', 'select') as service_role_cannot_read_client_activities_directly,
  exists (
    select 1 from pg_trigger where tgrelid = 'public.client_activities'::regclass
      and tgname = 'client_activities_append_only' and not tgisinternal and tgenabled <> 'D'
  ) as client_activities_append_only_trigger_enabled,
  exists (
    select 1 from pg_trigger where tgrelid = 'public.client_events'::regclass
      and tgname = 'client_events_append_only' and not tgisinternal and tgenabled <> 'D'
  ) as client_events_append_only_trigger_enabled,
  exists (
    select 1 from pg_constraint where conrelid = 'public.payments'::regclass
      and conname = 'payments_client_fk' and contype = 'f'
  ) as payments_client_fk_exists,
  coalesce((
    select convalidated from pg_constraint
    where conrelid = 'public.payments'::regclass and conname = 'payments_client_fk'
  ), false) as payments_client_fk_validated;
