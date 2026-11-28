-- Read-only metadata postflight after replay in disposable PostgreSQL.
select t.tgname,t.tgenabled,p.proname,p.prosecdef,p.proconfig
from pg_trigger t join pg_proc p on p.oid=t.tgfoid
where not t.tgisinternal and t.tgrelid='public.pipeline_events'::regclass and t.tgname='recruitos_pipeline_event_webhook_outbox';
select p.oid::regprocedure,p.prosecdef,p.proconfig,
 has_function_privilege('anon',p.oid,'EXECUTE') as anon_can_execute,
 has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_can_execute
from pg_proc p where p.oid in (
 to_regprocedure('public.recruitos_emit_submission_workspace_changes(uuid,timestamp with time zone,jsonb,jsonb)'),
 to_regprocedure('public.recruitos_pipeline_event_webhook_outbox_trigger()'),
 to_regprocedure('public.recruitos_workspace_webhook_outbox_trigger'));
