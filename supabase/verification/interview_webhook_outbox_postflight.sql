-- Read-only postflight after ordered migration replay in disposable PostgreSQL.
select
  t.tgname as trigger_name,
  pg_get_triggerdef(t.oid) as trigger_definition,
  p.prosecdef as trigger_function_security_definer,
  p.proconfig as trigger_function_settings
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
join pg_proc p on p.oid = t.tgfoid
where n.nspname = 'public'
  and t.tgname = 'recruitos_interview_event_webhook_outbox'
  and not t.tgisinternal;

select
  p.oid::regprocedure as function_signature,
  p.prosecdef as security_definer,
  p.proconfig as function_settings,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_can_execute,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute
from pg_proc p
where p.oid in (
  to_regprocedure('public.recruitos_emit_interview_workspace_changes(uuid,timestamptz,jsonb,jsonb)'),
  to_regprocedure('public.recruitos_interview_event_webhook_outbox_trigger()'),
  to_regprocedure('public.recruitos_workspace_webhook_outbox_trigger()')
);

select
  count(*) filter (where event_type = 'interview.scheduled') as scheduled_events,
  count(*) filter (where event_type = 'interview.updated') as updated_events,
  count(*) filter (where event_type = 'interview.completed') as completed_events
from public.recruitos_webhook_events
where resource_type = 'Interview'
  and created_at >= now() - interval '24 hours';
