-- Read-only prerequisite check for the payment lifecycle webhook migration.
select
  to_regclass('public.payments') is not null as payments_present,
  to_regclass('public.payment_allocations') is not null as allocations_present,
  to_regclass('public.payment_events') is not null as payment_events_present,
  to_regclass('public.recruitos_webhook_events') is not null as webhook_events_present,
  to_regclass('public.recruitos_webhook_deliveries') is not null as webhook_deliveries_present,
  to_regprocedure('public.recruitos_enqueue_webhook_event(uuid,uuid,uuid,text,text,text,text,jsonb)') is not null as enqueue_rpc_present,
  to_regprocedure('public.recruitos_emit_webhook_array_changes(uuid,timestamptz,text,text,text,jsonb,jsonb)') is not null as workspace_event_helper_present,
  exists (
    select 1 from pg_catalog.pg_trigger
    where tgrelid = 'public.workspace_stores'::regclass
      and tgname = 'recruitos_workspace_webhook_outbox'
      and not tgisinternal
  ) as workspace_outbox_trigger_present;
