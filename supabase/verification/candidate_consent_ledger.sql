-- Read-only postflight for the candidate consent ledger migration.
select
  to_regclass('public.candidate_consent_events') is not null as consent_events_table_exists,
  to_regclass('public.candidate_consent_current') is not null as consent_current_table_exists,
  coalesce((select relrowsecurity from pg_class where oid = 'public.candidate_consent_events'::regclass), false) as events_rls_enabled,
  coalesce((select relrowsecurity from pg_class where oid = 'public.candidate_consent_current'::regclass), false) as current_rls_enabled,
  exists (
    select 1 from pg_trigger
    where tgrelid = 'public.candidate_consent_events'::regclass
      and tgname = 'candidate_consent_events_append_only'
      and not tgisinternal and tgenabled = 'O'
  ) as append_only_trigger_enabled,
  exists (
    select 1 from pg_constraint
    where conrelid = 'public.candidate_consent_events'::regclass
      and conname = 'candidate_consent_events_capture_method_required'
  ) as capture_method_constraint_enabled,
  has_function_privilege('service_role', 'public.recruitos_record_candidate_consent(uuid,jsonb,jsonb,jsonb,jsonb)', 'EXECUTE') as service_role_can_execute,
  has_function_privilege('anon', 'public.recruitos_record_candidate_consent(uuid,jsonb,jsonb,jsonb,jsonb)', 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', 'public.recruitos_record_candidate_consent(uuid,jsonb,jsonb,jsonb,jsonb)', 'EXECUTE') as authenticated_can_execute,
  (select proconfig from pg_proc where oid = 'public.recruitos_record_candidate_consent(uuid,jsonb,jsonb,jsonb,jsonb)'::regprocedure) as consent_rpc_config,
  (select count(*) from public.candidate_consent_events) as consent_event_rows,
  (select count(*) from public.candidate_consent_current) as consent_current_rows;
