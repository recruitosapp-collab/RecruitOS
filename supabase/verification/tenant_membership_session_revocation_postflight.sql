-- Catalog-only postflight for atomic membership-disable session revocation.
-- Run after 20261127081000_recruitos_membership_disable_revokes_sessions.sql
-- in disposable non-production staging. This query is read-only.

with expected as (
  select to_regprocedure(
    'public.recruitos_sync_tenant_membership(uuid,uuid,text,text,text)'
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
    position('from public.platform_tenant_memberships as m' in lower(p.prosrc)) as membership_read_position,
    position('insert into public.platform_tenant_memberships as current_membership' in lower(p.prosrc)) as membership_insert_position,
    position('if p_status = ''disabled'' then' in lower(p.prosrc)) as disable_guard_position,
    position('delete from public.platform_tenant_sessions as s' in lower(p.prosrc)) as session_delete_position,
    position('s.tenant_id = p_tenant_id' in lower(p.prosrc)) as session_tenant_filter_position,
    position('s.app_user_id = p_app_user_id' in lower(p.prosrc)) as session_user_filter_position,
    position('return query' in lower(p.prosrc)) as return_query_position
  from expected as e
  left join pg_proc as p on p.oid = e.function_oid
  left join pg_roles as anon_role on anon_role.rolname = 'anon'
  left join pg_roles as authenticated_role on authenticated_role.rolname = 'authenticated'
  left join pg_roles as service_role on service_role.rolname = 'service_role'
),
positions as (
  select
    *,
    case when tenant_read_position > 0
      then tenant_read_position
        + position('for update' in substring(source from tenant_read_position)) - 1
      else 0
    end as tenant_lock_position,
    case when membership_read_position > 0
      then membership_read_position
        + position('for update' in substring(source from membership_read_position)) - 1
      else 0
    end as membership_lock_position
  from function_state
)
select
  oid is not null as function_exists,
  coalesce(prosecdef, false) as security_definer,
  coalesce(proconfig @> array['search_path=pg_catalog, pg_temp'], false) as fixed_search_path,
  case when oid is null or anon_role_id is null then false
    else not has_function_privilege(anon_role_id, oid, 'EXECUTE')
  end as anon_execute_denied,
  case when oid is null or authenticated_role_id is null then false
    else not has_function_privilege(authenticated_role_id, oid, 'EXECUTE')
  end as authenticated_execute_denied,
  case when oid is null then false
    else not exists (
      select 1
      from aclexplode(coalesce(proacl, acldefault('f', proowner))) as acl
      where acl.grantee = 0 and acl.privilege_type = 'EXECUTE'
    )
  end as public_execute_denied,
  case when oid is null or service_role_id is null then false
    else has_function_privilege(service_role_id, oid, 'EXECUTE')
  end as service_role_execute_granted,
  (
    tenant_read_position > 0
    and tenant_lock_position > tenant_read_position
    and membership_read_position > tenant_lock_position
    and membership_lock_position > membership_read_position
    and membership_insert_position > membership_lock_position
  ) as tenant_first_lock_order,
  (
    membership_insert_position > 0
    and disable_guard_position > membership_insert_position
    and session_delete_position > disable_guard_position
    and session_tenant_filter_position > session_delete_position
    and session_user_filter_position > session_delete_position
    and return_query_position > session_delete_position
  ) as disabled_membership_revokes_only_its_tenant_user_sessions,
  (
    position('v_active_count + v_pending_invites >= v_plan.seat_limit' in source) > 0
    and position('public.platform_tenant_invitations' in source) > 0
  ) as seat_and_pending_invitation_guard_preserved
from positions;
