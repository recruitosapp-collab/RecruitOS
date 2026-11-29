-- Read-only postflight for 20261129140000_recruitos_partner_lifecycle_webhooks.sql.
select
  proname,
  prosecdef as security_definer,
  proconfig as function_settings
from pg_catalog.pg_proc
where oid in (
  'public.recruitos_enqueue_webhook_event(uuid,uuid,uuid,text,text,text,text,jsonb)'::regprocedure,
  'public.recruitos_create_webhook_subscription(uuid,uuid,uuid,text,text,text,text[],text,text,text,integer)'::regprocedure,
  'public.recruitos_partner_public_projection(jsonb,text)'::regprocedure,
  'public.recruitos_emit_partner_workspace_changes(uuid,timestamptz,text,jsonb,jsonb)'::regprocedure,
  'public.recruitos_workspace_webhook_outbox_trigger()'::regprocedure
)
order by proname;

select conname, pg_get_constraintdef(oid) as constraint_definition
from pg_catalog.pg_constraint
where conrelid = 'public.recruitos_webhook_events'::regclass
  and conname = 'recruitos_webhook_event_type_check';

select tgname, pg_get_triggerdef(oid) as trigger_definition
from pg_catalog.pg_trigger
where tgrelid = 'public.workspace_stores'::regclass
  and tgname = 'recruitos_workspace_webhook_outbox'
  and not tgisinternal;

select
  has_function_privilege('anon', 'public.recruitos_emit_partner_workspace_changes(uuid,timestamptz,text,jsonb,jsonb)', 'EXECUTE') as anon_can_emit_partner_events,
  has_function_privilege('authenticated', 'public.recruitos_emit_partner_workspace_changes(uuid,timestamptz,text,jsonb,jsonb)', 'EXECUTE') as authenticated_can_emit_partner_events,
  has_function_privilege('service_role', 'public.recruitos_emit_partner_workspace_changes(uuid,timestamptz,text,jsonb,jsonb)', 'EXECUTE') as service_role_can_emit_partner_events;

-- Expected: all three application-role EXECUTE checks are false.
-- PostgreSQL transaction ordering, idempotent enqueue and two-tenant isolation
-- must still be exercised in a disposable database; this catalog query is not an E2E test.
