-- Read-only metadata verification for the candidate detail read RPC.
select p.oid::regprocedure as function_signature, p.prosecdef as security_definer, p.proconfig as function_settings,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_can_execute,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute
from pg_proc p
where p.oid = to_regprocedure('public.recruitos_get_candidate_registry_record(uuid,text,boolean)');
