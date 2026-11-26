-- Read-only verification for the durable tenant-session RPC hardening.
-- Run only after applying the reviewed migration in an isolated non-production project.
-- The query inspects function metadata/definition and effective EXECUTE grants only.

with target as (
  select to_regprocedure(
    'public.recruitos_upsert_tenant_session(uuid,text,uuid,timestamptz)'
  ) as function_oid
),
definition as (
  select
    t.function_oid,
    p.prosecdef as security_definer,
    coalesce(p.proconfig @> array['search_path=pg_catalog, public, pg_temp'], false) as fixed_search_path,
    coalesce(position('platform_tenants' in pg_get_functiondef(t.function_oid)) > 0, false) as checks_tenant_registry,
    coalesce(position('platform_tenant_memberships' in pg_get_functiondef(t.function_oid)) > 0, false) as checks_membership,
    coalesce(position('8 hours 1 minute' in pg_get_functiondef(t.function_oid)) > 0, false) as bounds_session_lifetime
  from target t
  left join pg_proc p on p.oid = t.function_oid
)
select
  function_oid is not null as function_exists,
  coalesce(security_definer, false) as security_definer,
  fixed_search_path,
  checks_tenant_registry,
  checks_membership,
  bounds_session_lifetime,
  coalesce(has_function_privilege('anon', function_oid, 'EXECUTE'), false) as anon_can_execute,
  coalesce(has_function_privilege('authenticated', function_oid, 'EXECUTE'), false) as authenticated_can_execute,
  coalesce(has_function_privilege('service_role', function_oid, 'EXECUTE'), false) as service_role_can_execute
from definition;
