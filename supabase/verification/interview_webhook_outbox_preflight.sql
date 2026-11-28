-- Read-only preflight for the interview webhook outbox migration.
select
  to_regclass('public.interview_events') as interview_events_table,
  to_regclass('public.recruitos_webhook_events') as webhook_events_table,
  to_regclass('public.recruitos_webhook_deliveries') as webhook_deliveries_table,
  to_regprocedure('public.recruitos_enqueue_webhook_event(uuid,uuid,uuid,text,text,text,text,jsonb)') as enqueue_rpc,
  to_regprocedure('public.recruitos_workspace_webhook_outbox_trigger()') as workspace_trigger_function;
