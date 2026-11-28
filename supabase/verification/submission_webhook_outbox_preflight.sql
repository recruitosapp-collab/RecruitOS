-- Read-only preflight for the source-only Submission webhook outbox migration.
select to_regclass('public.pipeline_events') is not null as pipeline_events_present,
 to_regclass('public.recruitos_webhook_events') is not null as webhook_events_present,
 to_regclass('public.recruitos_webhook_deliveries') is not null as webhook_deliveries_present,
 to_regprocedure('public.recruitos_enqueue_webhook_event(uuid,uuid,uuid,text,text,text,text,jsonb)') is not null as enqueue_rpc_present,
 to_regprocedure('public.recruitos_workspace_webhook_outbox_trigger()') is not null as workspace_trigger_present;
