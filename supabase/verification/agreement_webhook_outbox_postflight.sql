-- Read-only postflight for 20261129080000_recruitos_agreement_webhook_outbox.sql.
select
  t.tgname as trigger_name,
  t.tgenabled as trigger_enabled,
  t.tgrelid::regclass as trigger_table,
  p.oid::regprocedure as trigger_function,
  p.prosecdef as security_definer,
  p.proconfig as function_settings,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_can_execute
from pg_trigger t
join pg_proc p on p.oid = t.tgfoid
where not t.tgisinternal
  and t.tgname in ('recruitos_agreement_webhook_outbox', 'recruitos_workspace_webhook_outbox')
order by t.tgname;

select
  to_regprocedure('public.recruitos_emit_agreement_workspace_changes(uuid,timestamptz,jsonb,jsonb)') is not null as agreement_workspace_helper_exists,
  to_regprocedure('public.recruitos_agreement_row_webhook_outbox_trigger()') is not null as agreement_row_trigger_function_exists,
  to_regprocedure('public.recruitos_workspace_webhook_outbox_trigger()') is not null as workspace_trigger_function_exists;
