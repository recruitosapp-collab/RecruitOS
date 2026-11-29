-- Read-only prerequisite inspection for 20261129140000_recruitos_partner_lifecycle_webhooks.sql.
select current_database() as database_name, current_setting('server_version') as postgres_version;

select
  to_regclass('public.workspace_stores') as workspace_stores,
  to_regclass('public.recruitos_webhook_events') as webhook_events,
  to_regclass('public.recruitos_webhook_subscriptions') as webhook_subscriptions,
  to_regclass('public.recruitos_webhook_deliveries') as webhook_deliveries,
  to_regclass('public.recruitos_integration_audit_events') as integration_audit_events;

select
  to_regprocedure('public.recruitos_enqueue_webhook_event(uuid,uuid,uuid,text,text,text,text,jsonb)') as enqueue_rpc,
  to_regprocedure('public.recruitos_create_webhook_subscription(uuid,uuid,uuid,text,text,text,text[],text,text,text,integer)') as subscription_rpc,
  to_regprocedure('public.recruitos_assert_integration_owner(uuid,uuid)') as owner_guard,
  to_regprocedure('public.recruitos_emit_invoice_workspace_changes(uuid,timestamptz,jsonb,jsonb)') as invoice_emitter,
  to_regprocedure('public.recruitos_emit_collection_workspace_changes(uuid,timestamptz,jsonb,jsonb)') as collection_emitter,
  to_regprocedure('public.recruitos_emit_agreement_workspace_changes(uuid,timestamptz,jsonb,jsonb)') as agreement_emitter,
  to_regprocedure('public.recruitos_emit_placement_workspace_changes(uuid,timestamptz,jsonb,jsonb)') as placement_emitter,
  to_regprocedure('public.recruitos_emit_interview_workspace_changes(uuid,timestamptz,jsonb,jsonb)') as interview_emitter,
  to_regprocedure('public.recruitos_emit_submission_workspace_changes(uuid,timestamptz,jsonb,jsonb)') as submission_emitter;

select tgname, pg_get_triggerdef(oid) as trigger_definition
from pg_catalog.pg_trigger
where tgrelid = 'public.workspace_stores'::regclass
  and tgname = 'recruitos_workspace_webhook_outbox'
  and not tgisinternal;

-- Inspect existing event constraint before applying the migration.
select conname, pg_get_constraintdef(oid) as constraint_definition
from pg_catalog.pg_constraint
where conrelid = 'public.recruitos_webhook_events'::regclass
  and conname = 'recruitos_webhook_event_type_check';
