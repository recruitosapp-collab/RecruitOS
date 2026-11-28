-- Read-only postflight for 20261129070000_recruitos_agreement_registry_detail_read.sql.
select
  p.oid::regprocedure as function_signature,
  p.prosecdef as security_definer,
  p.proconfig as function_settings,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_can_execute
from pg_proc p
where p.oid = to_regprocedure('public.recruitos_get_agreement_registry_record(uuid,text)');

select
  to_regclass('public.agreements') is not null as agreements_exists,
  to_regclass('public.agreement_versions') is not null as versions_exists,
  to_regclass('public.agreement_events') is not null as events_exists;
