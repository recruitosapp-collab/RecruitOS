-- Read-only agreement registry postflight. Run after the migration in a
-- disposable non-production database. No records or privileges are changed here.
select
  exists (select 1 from pg_class where oid = 'public.agreements'::regclass and relrowsecurity) as agreements_rls_enabled,
  exists (select 1 from pg_class where oid = 'public.agreement_versions'::regclass and relrowsecurity) as agreement_versions_rls_enabled,
  exists (select 1 from pg_class where oid = 'public.agreement_events'::regclass and relrowsecurity) as agreement_events_rls_enabled,
  not has_table_privilege('anon', 'public.agreements', 'select') as anon_cannot_read_agreements,
  not has_table_privilege('authenticated', 'public.agreement_versions', 'select') as authenticated_cannot_read_versions,
  not has_table_privilege('service_role', 'public.agreements', 'select') as service_role_cannot_read_agreements_directly,
  exists (
    select 1 from pg_trigger where tgrelid = 'public.agreements'::regclass
      and tgname = 'agreements_guard_row' and not tgisinternal and tgenabled <> 'D'
  ) as agreements_guard_trigger_enabled,
  exists (
    select 1 from pg_trigger where tgrelid = 'public.agreement_versions'::regclass
      and tgname = 'agreement_versions_append_only' and not tgisinternal and tgenabled <> 'D'
  ) as agreement_versions_append_only_trigger_enabled,
  exists (
    select 1 from pg_trigger where tgrelid = 'public.agreement_events'::regclass
      and tgname = 'agreement_events_append_only' and not tgisinternal and tgenabled <> 'D'
  ) as agreement_events_append_only_trigger_enabled,
  exists (
    select 1 from pg_constraint where conrelid = 'public.agreements'::regclass
      and conname = 'agreements_tenant_id_client_id_fkey' and contype = 'f'
  ) as agreement_client_fk_exists,
  has_function_privilege('service_role', 'public.recruitos_record_agreement_registry(uuid,jsonb,jsonb,text)', 'execute') as service_role_can_execute_rpc,
  not has_function_privilege('anon', 'public.recruitos_record_agreement_registry(uuid,jsonb,jsonb,text)', 'execute') as anon_cannot_execute_rpc,
  not has_function_privilege('authenticated', 'public.recruitos_record_agreement_registry(uuid,jsonb,jsonb,text)', 'execute') as authenticated_cannot_execute_rpc,
  exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'recruitos_record_agreement_registry'
      and p.prosecdef and p.proconfig @> array['search_path=pg_catalog, public, pg_temp']
  ) as agreement_rpc_is_security_definer_with_fixed_search_path;
