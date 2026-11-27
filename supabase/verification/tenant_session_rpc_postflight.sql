-- Catalog-only verification for the durable tenant-session RPC contract.
-- Run after the complete registry/session migration chain in disposable non-production.
-- This query reads PostgreSQL catalogs only; it does not inspect application rows or mutate state.

with expected(function_name, signature) as (
  values
    ('upsert', 'public.recruitos_upsert_tenant_session(uuid,text,uuid,timestamptz)'),
    ('revoke_one', 'public.recruitos_revoke_tenant_session(uuid,text)'),
    ('revoke_user', 'public.recruitos_revoke_tenant_user_sessions(uuid,uuid)')
)
select
  e.function_name,
  p.oid is not null as function_exists,
  coalesce(p.prosecdef, false) as security_definer,
  coalesce(p.proconfig @> array['search_path=pg_catalog, pg_temp'], false) as fixed_search_path,
  case
    when p.oid is null or anon_role.oid is null then false
    else not has_function_privilege(anon_role.oid, p.oid, 'EXECUTE')
  end as anon_execute_denied,
  case
    when p.oid is null or authenticated_role.oid is null then false
    else not has_function_privilege(authenticated_role.oid, p.oid, 'EXECUTE')
  end as authenticated_execute_denied,
  case
    when p.oid is null then false
    else not exists (
      select 1
      from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) as acl
      where acl.grantee = 0 and acl.privilege_type = 'EXECUTE'
    )
  end as public_execute_denied,
  case
    when p.oid is null or service_role.oid is null then false
    else has_function_privilege(service_role.oid, p.oid, 'EXECUTE')
  end as service_role_execute_granted,
  case
    when p.oid is null then false
    when e.function_name = 'upsert' then
      position('public.platform_tenants' in lower(p.prosrc)) > 0
      and position('t.status = ''active''' in lower(p.prosrc)) > 0
      and position('public.platform_tenant_memberships' in lower(p.prosrc)) > 0
      and position('m.status = ''active''' in lower(p.prosrc)) > 0
      and length(lower(p.prosrc)) - length(replace(lower(p.prosrc), 'for share', '')) >= 2 * length('for share')
      and position('isfinite(p_expires_at)' in lower(p.prosrc)) > 0
      and position('statement_timestamp()' in lower(p.prosrc)) > 0
      and position('existing.app_user_id = excluded.app_user_id' in lower(p.prosrc)) > 0
    when e.function_name = 'revoke_one' then
      position('s.tenant_id = p_tenant_id' in lower(p.prosrc)) > 0
      and position('s.token_digest = p_token_digest' in lower(p.prosrc)) > 0
    else
      position('s.tenant_id = p_tenant_id' in lower(p.prosrc)) > 0
      and position('s.app_user_id = p_app_user_id' in lower(p.prosrc)) > 0
  end as expected_scope_guard_present
from expected e
left join pg_proc p on p.oid = to_regprocedure(e.signature)
left join pg_roles anon_role on anon_role.rolname = 'anon'
left join pg_roles authenticated_role on authenticated_role.rolname = 'authenticated'
left join pg_roles service_role on service_role.rolname = 'service_role'
order by e.function_name;
