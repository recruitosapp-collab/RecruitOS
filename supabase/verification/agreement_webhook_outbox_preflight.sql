-- Read-only prerequisite check. Run before the agreement webhook outbox migration.
select
  to_regclass('public.agreements') is not null as agreements_exists,
  to_regclass('public.workspace_stores') is not null as workspace_stores_exists,
  to_regclass('public.recruitos_webhook_events') is not null as webhook_events_exists,
  to_regclass('public.recruitos_webhook_deliveries') is not null as webhook_deliveries_exists,
  to_regprocedure('public.recruitos_enqueue_webhook_event(uuid,uuid,uuid,text,text,text,text,jsonb)') is not null as enqueue_rpc_exists,
  to_regprocedure('public.recruitos_emit_webhook_array_changes(uuid,timestamptz,text,text,text,jsonb,jsonb)') is not null as workspace_emitter_exists;
