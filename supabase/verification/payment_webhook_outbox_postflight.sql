-- Read-only postflight for the normalized payment lifecycle webhook outbox.
select
  exists (
    select 1 from pg_catalog.pg_trigger
    where tgrelid = 'public.payment_events'::regclass
      and tgname = 'recruitos_payment_event_webhook_outbox'
      and not tgisinternal
  ) as payment_event_trigger_present,
  exists (
    select 1 from pg_catalog.pg_trigger
    where tgrelid = 'public.workspace_stores'::regclass
      and tgname = 'recruitos_workspace_webhook_outbox'
      and not tgisinternal
  ) as workspace_outbox_trigger_present,
  exists (
    select 1 from pg_catalog.pg_constraint c
    where c.conrelid = 'public.recruitos_webhook_events'::regclass
      and c.conname = 'recruitos_webhook_event_type_check'
      and pg_catalog.pg_get_constraintdef(c.oid) like '%collection.voided%'
  ) as collection_voided_event_registered,
  pg_catalog.has_function_privilege(
    'service_role',
    'public.recruitos_enqueue_webhook_event(uuid,uuid,uuid,text,text,text,text,jsonb)',
    'EXECUTE'
  ) as service_role_can_enqueue,
  pg_catalog.has_function_privilege(
    'anon',
    'public.recruitos_payment_event_webhook_outbox_trigger()',
    'EXECUTE'
  ) as anon_can_call_trigger_helper,
  pg_catalog.has_function_privilege(
    'authenticated',
    'public.recruitos_emit_collection_workspace_changes(uuid,timestamp with time zone,jsonb,jsonb)',
    'EXECUTE'
  ) as authenticated_can_call_workspace_helper,
  pg_catalog.to_regprocedure('public.recruitos_payment_event_webhook_outbox_trigger()') is not null as payment_trigger_function_present,
  pg_catalog.to_regprocedure('public.recruitos_emit_collection_workspace_changes(uuid,timestamp with time zone,jsonb,jsonb)') is not null as collection_helper_present;
