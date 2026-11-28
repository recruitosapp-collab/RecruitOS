-- Read-only verification for the partner detail RPC.
-- Run only against disposable staging after the migration is applied.
select
  p.oid::regprocedure as function_signature,
  p.prosecdef as security_definer,
  p.proconfig as function_settings,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_can_execute,
  p.proacl as acl
from pg_catalog.pg_proc p
join pg_catalog.pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'recruitos_get_partner_workspace_record'
  and pg_catalog.pg_get_function_identity_arguments(p.oid) = 'p_tenant_id uuid, p_view text, p_record_id text';

select
  to_regclass('public.agencies') is not null as agencies_exists,
  to_regclass('public.workspace_stores') is not null as workspace_stores_exists,
  to_regprocedure('public.recruitos_get_partner_workspace_record(uuid,text,text)') is not null as detail_rpc_exists;
