-- Read-only prerequisites for normalized invoice and adjustment webhook events.
select
  to_regclass('public.invoices') is not null as invoices_present,
  to_regclass('public.invoice_events') is not null as invoice_events_present,
  to_regclass('public.invoice_adjustments') is not null as invoice_adjustments_present,
  to_regclass('public.invoice_adjustment_events') is not null as adjustment_events_present,
  to_regclass('public.recruitos_webhook_events') is not null as webhook_events_present,
  to_regclass('public.recruitos_webhook_deliveries') is not null as webhook_deliveries_present,
  to_regclass('public.recruitos_webhook_delivery_attempts') is not null as delivery_attempts_present,
  to_regprocedure('public.recruitos_enqueue_webhook_event(uuid,uuid,uuid,text,text,text,text,jsonb)') is not null as enqueue_rpc_present,
  to_regprocedure('public.recruitos_create_webhook_subscription(uuid,uuid,uuid,text,text,text,text[],text,text,text,integer)') is not null as subscription_rpc_present,
  to_regprocedure('public.recruitos_emit_invoice_workspace_changes(uuid,timestamptz,jsonb,jsonb)') is not null as invoice_workspace_helper_present,
  exists (
    select 1 from pg_catalog.pg_trigger
    where tgrelid = 'public.workspace_stores'::regclass
      and tgname = 'recruitos_workspace_webhook_outbox'
      and not tgisinternal
  ) as workspace_outbox_trigger_present,
  exists (
    select 1 from pg_catalog.pg_trigger
    where tgrelid = 'public.workspace_stores'::regclass
      and tgname = 'recruitos_workspace_finance_registry_sync'
      and not tgisinternal
  ) as finance_projection_trigger_present;
