-- RecruitOS tenant-registry security postflight.
-- READ ONLY: one catalog-only SELECT; no application rows or secrets are returned.
-- Run only after the complete draft tenant-registry/session migration chain
-- has been applied to an isolated, non-production Supabase project.
-- This checks server-only table/RPC grants and configuration; it does not prove
-- application-level tenant predicates or cross-tenant request authorization.
with expected_tables(table_name) as (
  values
    ('agencies'),
    ('workspace_stores'),
    ('workspace_memberships'),
    ('platform_tenants'),
    ('platform_tenant_memberships'),
    ('platform_plans'),
    ('platform_subscriptions'),
    ('platform_credit_ledger'),
    ('platform_audit_events'),
    ('platform_tenant_sessions'),
    ('platform_tenant_invitations')
),
table_state as (
  select e.table_name, c.oid, coalesce(c.relrowsecurity, false) as rls_enabled
  from expected_tables e
  left join pg_class c
    on c.relnamespace = 'public'::regnamespace
   and c.relname = e.table_name
   and c.relkind in ('r', 'p')
),
policy_state as (
  select
    e.table_name,
    count(p.policyname) filter (
      where exists (
        select 1
        from unnest(coalesce(p.roles, array[]::name[])) as role_entry(role_name)
        where lower(role_entry.role_name::text) in ('public', 'anon', 'authenticated')
      )
    )::integer as client_policy_count,
    string_agg(p.policyname, ', ' order by p.policyname) filter (
      where exists (
        select 1
        from unnest(coalesce(p.roles, array[]::name[])) as role_entry(role_name)
        where lower(role_entry.role_name::text) in ('public', 'anon', 'authenticated')
      )
    ) as client_policy_names
  from expected_tables e
  left join pg_policies p on p.schemaname = 'public' and p.tablename = e.table_name
  group by e.table_name
),
expected_functions(function_name) as (
  values
    ('recruitos_begin_tenant_owner_provisioning'),
    ('recruitos_provision_tenant_owner'),
    ('recruitos_cancel_tenant_owner_provisioning'),
    ('recruitos_upsert_tenant_session'),
    ('recruitos_revoke_tenant_session'),
    ('recruitos_revoke_tenant_user_sessions'),
    ('recruitos_sync_tenant_membership'),
    ('recruitos_create_tenant_invitation'),
    ('recruitos_accept_tenant_invitation'),
    ('recruitos_update_tenant_admin')
),
function_acl as (
  select
    p.oid,
    count(*) filter (
      where acl.privilege_type = 'EXECUTE'
        and (acl.grantee = 0 or grantee_role.rolname in ('anon', 'authenticated'))
    )::integer as client_execute_count,
    count(*) filter (
      where acl.privilege_type = 'EXECUTE'
        and grantee_role.rolname = 'service_role'
    )::integer as service_execute_count
  from pg_proc p
  cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
  left join pg_roles grantee_role on grantee_role.oid = acl.grantee
  where p.pronamespace = 'public'::regnamespace
  group by p.oid
),
function_state as (
  select
    e.function_name,
    count(p.oid)::integer as function_count,
    coalesce(bool_and(p.prosecdef) filter (where p.oid is not null), false) as all_security_definer,
    coalesce(bool_and(
      exists (
        select 1
        from unnest(coalesce(p.proconfig, array[]::text[])) as cfg(setting)
        where lower(trim(cfg.setting)) in (
          'search_path=public',
          'search_path=public, pg_temp',
          'search_path=public,pg_temp'
        )
      )
    ) filter (where p.oid is not null), false) as all_fixed_search_path,
    coalesce(sum(a.client_execute_count), 0)::integer as client_execute_count,
    coalesce(sum(a.service_execute_count), 0)::integer as service_execute_count
  from expected_functions e
  left join pg_proc p
    on p.pronamespace = 'public'::regnamespace
   and p.proname = e.function_name
  left join function_acl a on a.oid = p.oid
  group by e.function_name
),
checks as (
  select
    'rls_enabled'::text as category,
    t.table_name as object_name,
    case when t.oid is null then 'NOT_READY' when t.rls_enabled then 'PASS' else 'FAIL' end as status,
    case
      when t.oid is null then 'Expected tenant table is missing.'
      when t.rls_enabled then 'Row-level security is enabled.'
      else 'RLS is disabled on a server-only tenant table.'
    end as detail
  from table_state t

  union all

  select
    'client_policy',
    p.table_name,
    case when t.oid is null then 'NOT_READY' when p.client_policy_count = 0 then 'PASS' else 'FAIL' end,
    case
      when t.oid is null then 'Expected tenant table is missing.'
      when p.client_policy_count = 0 then 'No RLS policy targets PUBLIC, anon, or authenticated.'
      else p.client_policy_count::text || ' client-targeted policy/policies: ' || coalesce(p.client_policy_names, '')
    end
  from policy_state p
  join table_state t on t.table_name = p.table_name

  union all

  select 'rpc_present', f.function_name,
    case when f.function_count > 0 then 'PASS' else 'NOT_READY' end,
    case when f.function_count > 0 then f.function_count::text || ' matching function overload(s) found.'
         else 'Expected tenant RPC is missing.' end
  from function_state f

  union all

  select 'rpc_security_definer', f.function_name,
    case when f.function_count = 0 then 'NOT_READY' when f.all_security_definer then 'PASS' else 'FAIL' end,
    case when f.function_count = 0 then 'Expected tenant RPC is missing.'
         when f.all_security_definer then 'All matching overloads use SECURITY DEFINER.'
         else 'At least one matching overload is not SECURITY DEFINER.' end
  from function_state f

  union all

  select 'rpc_fixed_search_path', f.function_name,
    case when f.function_count = 0 then 'NOT_READY' when f.all_fixed_search_path then 'PASS' else 'FAIL' end,
    case when f.function_count = 0 then 'Expected tenant RPC is missing.'
         when f.all_fixed_search_path then 'All matching overloads pin search_path to public (optionally pg_temp).'
         else 'At least one matching overload has no approved fixed search_path.' end
  from function_state f

  union all

  select 'rpc_client_execute', f.function_name,
    case when f.function_count = 0 then 'NOT_READY' when f.client_execute_count = 0 then 'PASS' else 'FAIL' end,
    case when f.function_count = 0 then 'Expected tenant RPC is missing.'
         when f.client_execute_count = 0 then 'PUBLIC, anon, and authenticated have no EXECUTE grant.'
         else f.client_execute_count::text || ' client EXECUTE grant(s) remain.' end
  from function_state f

  union all

  select 'rpc_service_execute', f.function_name,
    case when f.function_count = 0 then 'NOT_READY' when f.service_execute_count > 0 then 'PASS' else 'FAIL' end,
    case when f.function_count = 0 then 'Expected tenant RPC is missing.'
         when f.service_execute_count > 0 then 'service_role has an explicit EXECUTE grant.'
         else 'service_role has no explicit EXECUTE grant.' end
  from function_state f
)
select category, object_name, status, detail
from checks
order by
  case status when 'FAIL' then 1 when 'NOT_READY' then 2 else 3 end,
  category,
  object_name;
