-- Read-only catalog postflight for atomic vendor partner/session synchronization.
-- Run after 20261127082000_recruitos_vendor_partner_session_revocation.sql
-- in a disposable non-production PostgreSQL/Supabase database.

with expected as (
  select pg_catalog.to_regprocedure(
    'public.recruitos_sync_vendor_partner_access(uuid,text,text)'
  ) as function_oid
),
function_state as (
  select
    p.oid,
    p.proowner,
    p.proacl,
    p.prosecdef,
    p.proconfig,
    lower(p.prosrc) as source,
    anon_role.oid as anon_role_id,
    authenticated_role.oid as authenticated_role_id,
    service_role.oid as service_role_id,
    position('from public.platform_tenants as t' in lower(p.prosrc)) as tenant_read_position,
    position('from public.platform_tenant_vendor_partners as p' in lower(p.prosrc)) as partner_read_position,
    position('update public.platform_tenant_vendor_partners as p' in lower(p.prosrc)) as partner_update_position,
    position('update public.platform_tenant_vendor_members as m' in lower(p.prosrc)) as vendor_member_update_position,
    position('update public.platform_tenant_memberships as m' in lower(p.prosrc)) as tenant_membership_update_position,
    position('delete from public.platform_tenant_sessions as s' in lower(p.prosrc)) as session_delete_position
  from expected as e
  left join pg_catalog.pg_proc as p on p.oid = e.function_oid
  left join pg_catalog.pg_roles as anon_role on anon_role.rolname = 'anon'
  left join pg_catalog.pg_roles as authenticated_role on authenticated_role.rolname = 'authenticated'
  left join pg_catalog.pg_roles as service_role on service_role.rolname = 'service_role'
),
positions as (
  select
    *,
    case when tenant_read_position > 0
      then tenant_read_position
        + position('for update' in substring(source from tenant_read_position)) - 1
      else 0
    end as tenant_lock_position,
    case when partner_read_position > 0
      then partner_read_position
        + position('for update' in substring(source from partner_read_position)) - 1
      else 0
    end as partner_lock_position
  from function_state
)
select
  oid is not null as function_exists,
  coalesce(prosecdef, false) as security_definer,
  coalesce(proconfig @> array['search_path=pg_catalog, pg_temp'], false) as fixed_search_path,
  case when oid is null or anon_role_id is null then false
    else not pg_catalog.has_function_privilege(anon_role_id, oid, 'EXECUTE')
  end as anon_execute_denied,
  case when oid is null or authenticated_role_id is null then false
    else not pg_catalog.has_function_privilege(authenticated_role_id, oid, 'EXECUTE')
  end as authenticated_execute_denied,
  case when oid is null then false
    else not exists (
      select 1
      from pg_catalog.aclexplode(coalesce(proacl, pg_catalog.acldefault('f', proowner))) as acl
      where acl.grantee = 0 and acl.privilege_type = 'EXECUTE'
    )
  end as public_execute_denied,
  case when oid is null or service_role_id is null then false
    else pg_catalog.has_function_privilege(service_role_id, oid, 'EXECUTE')
  end as service_role_execute_granted,
  (
    tenant_read_position > 0
    and tenant_lock_position > tenant_read_position
    and partner_read_position > tenant_lock_position
    and partner_lock_position > partner_read_position
    and partner_update_position > partner_lock_position
    and vendor_member_update_position > partner_update_position
    and tenant_membership_update_position > vendor_member_update_position
    and session_delete_position > tenant_membership_update_position
  ) as tenant_first_atomic_update_order,
  (
    position('p.tenant_id = p_tenant_id' in source) > 0
    and position('m.tenant_id = p_tenant_id' in source) > 0
    and position('s.tenant_id = p_tenant_id' in source) > 0
    and position('m.app_user_id = any(v_app_user_ids)' in source) > 0
    and position('vendor tenant membership mapping is incomplete' in source) > 0
  ) as tenant_closed_membership_and_session_scope,
  (
    position('p_status not in (''active'', ''suspended'', ''removed'')' in source) > 0
    and position('if v_member_status = ''disabled'' then' in source) > 0
  ) as status_and_revocation_guards
from positions;
