-- Read-only catalog verification. Run after applying the source migration in disposable staging.
select p.oid::regprocedure as function_signature,p.prosecdef as security_definer,p.proconfig as function_settings,
       has_function_privilege('service_role',p.oid,'EXECUTE') as service_role_can_execute,
       has_function_privilege('anon',p.oid,'EXECUTE') as anon_can_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_can_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname='recruitos_get_finance_workspace_record';
