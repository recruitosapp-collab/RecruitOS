-- Read-only postflight for normalized invoice and adjustment webhook delivery.
select
  exists (
    select 1 from pg_catalog.pg_trigger
    where tgrelid = 'public.invoice_events'::regclass
      and tgname = 'recruitos_invoice_event_webhook_outbox'
      and not tgisinternal
  ) as invoice_event_trigger_present,
  exists (
    select 1 from pg_catalog.pg_trigger
    where tgrelid = 'public.invoice_adjustment_events'::regclass
      and tgname = 'recruitos_invoice_adjustment_event_webhook_outbox'
      and not tgisinternal
  ) as adjustment_event_trigger_present,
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
      and pg_catalog.pg_get_constraintdef(c.oid) like '%invoice.adjustment.status_changed%'
  ) as adjustment_event_registered,
  position('invoice.adjustment.status_changed' in pg_catalog.pg_get_functiondef(
    'public.recruitos_enqueue_webhook_event(uuid,uuid,uuid,text,text,text,text,jsonb)'::regprocedure
  )) > 0 as enqueue_allowlist_registered,
  position('invoice.adjustment.status_changed' in pg_catalog.pg_get_functiondef(
    'public.recruitos_create_webhook_subscription(uuid,uuid,uuid,text,text,text,text[],text,text,text,integer)'::regprocedure
  )) > 0 as subscription_allowlist_registered,
  pg_catalog.has_function_privilege(
    'service_role',
    'public.recruitos_enqueue_webhook_event(uuid,uuid,uuid,text,text,text,text,jsonb)',
    'EXECUTE'
  ) as service_role_can_enqueue,
  pg_catalog.has_function_privilege(
    'anon',
    'public.recruitos_invoice_event_webhook_outbox_trigger()',
    'EXECUTE'
  ) as anon_can_call_invoice_trigger,
  pg_catalog.has_function_privilege(
    'authenticated',
    'public.recruitos_replace_generic_invoice_webhook_events(uuid,text)',
    'EXECUTE'
  ) as authenticated_can_call_replacement_helper;
