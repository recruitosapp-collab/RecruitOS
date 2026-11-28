-- Read-only metadata postflight for the bounded Recruiter/Vendor workspace JSONB read RPC.
-- Run only after replaying the source migration in a disposable RecruitOS database.
select
  p.oid::regprocedure as function_signature,
  p.prosecdef as security_definer,
  p.proconfig as function_settings,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_can_execute
from pg_proc p
where p.oid = to_regprocedure(
  'public.recruitos_list_partner_workspace_registry(uuid,text,text,text,integer,integer)'
);

select indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename = 'workspace_stores'
  and indexname = 'workspace_stores_partner_search_gin_idx';
