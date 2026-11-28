-- Read-only metadata postflight after replay in disposable PostgreSQL.
select p.oid::regprocedure,p.prosecdef,p.proconfig,
 has_function_privilege('anon',p.oid,'EXECUTE') as anon_can_execute,
 has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_can_execute,
 has_function_privilege('service_role',p.oid,'EXECUTE') as service_role_can_execute
from pg_proc p where p.oid=to_regprocedure('public.recruitos_get_submission_registry_record(uuid,text,boolean)');
