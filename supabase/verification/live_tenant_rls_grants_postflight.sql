-- RecruitOS live tenant-table RLS/grant postflight.
-- READ ONLY: catalog and privilege inspection only; no application rows are read.
-- Run against the intended RecruitOS Supabase project using a read-only SQL role.
-- A PASS means browser roles have no direct table privileges and the server role
-- can bypass RLS. It does NOT prove tenant predicates in Worker code or RPCs.

with expected_tables(table_name) as (
  values
    ('agencies'),
    ('workspace_stores'),
    ('ai_credit_ledger'),
    ('workspace_memberships'),
    ('platform_admins'),
    ('platform_admin_audit_events'),
    ('platform_workspace_controls'),
    ('recruitos_sessions')
),
role_state as (
  select
    coalesce(bool_or(rolname = 'anon'), false) as anon_exists,
    coalesce(bool_or(rolname = 'authenticated'), false) as authenticated_exists,
    coalesce(bool_or(rolname = 'service_role'), false) as service_role_exists,
    coalesce(bool_or(rolname = 'service_role' and rolbypassrls), false) as service_role_bypassrls
  from pg_roles
),
table_state as (
  select
    e.table_name,
    c.oid as table_oid,
    coalesce(c.relrowsecurity, false) as rls_enabled,
    coalesce(c.relforcerowsecurity, false) as rls_forced
  from expected_tables e
  left join pg_class c
    on c.relnamespace = to_regnamespace('public')
   and c.relname = e.table_name
   and c.relkind in ('r', 'p')
),
policy_state as (
  select
    t.table_name,
    count(p.policyname)::integer as policy_count,
    count(p.policyname) filter (
      where coalesce(p.roles, array[]::name[])
        && array['public', 'anon', 'authenticated']::name[]
    )::integer as client_policy_count,
    string_agg(p.policyname, ', ' order by p.policyname) filter (
      where coalesce(p.roles, array[]::name[])
        && array['public', 'anon', 'authenticated']::name[]
    ) as client_policy_names
  from table_state t
  left join pg_policies p
    on p.schemaname = 'public'
   and p.tablename = t.table_name
  group by t.table_name
),
privilege_state as (
  select
    t.table_name,
    case when t.table_oid is not null and r.anon_exists then has_table_privilege('anon', t.table_oid, 'SELECT') end as anon_select,
    case when t.table_oid is not null and r.anon_exists then has_table_privilege('anon', t.table_oid, 'INSERT') end as anon_insert,
    case when t.table_oid is not null and r.anon_exists then has_table_privilege('anon', t.table_oid, 'UPDATE') end as anon_update,
    case when t.table_oid is not null and r.anon_exists then has_table_privilege('anon', t.table_oid, 'DELETE') end as anon_delete,
    case when t.table_oid is not null and r.anon_exists then has_table_privilege('anon', t.table_oid, 'TRUNCATE') end as anon_truncate,
    case when t.table_oid is not null and r.anon_exists then has_table_privilege('anon', t.table_oid, 'REFERENCES') end as anon_references,
    case when t.table_oid is not null and r.anon_exists then has_table_privilege('anon', t.table_oid, 'TRIGGER') end as anon_trigger,
    case when t.table_oid is not null and r.authenticated_exists then has_table_privilege('authenticated', t.table_oid, 'SELECT') end as authenticated_select,
    case when t.table_oid is not null and r.authenticated_exists then has_table_privilege('authenticated', t.table_oid, 'INSERT') end as authenticated_insert,
    case when t.table_oid is not null and r.authenticated_exists then has_table_privilege('authenticated', t.table_oid, 'UPDATE') end as authenticated_update,
    case when t.table_oid is not null and r.authenticated_exists then has_table_privilege('authenticated', t.table_oid, 'DELETE') end as authenticated_delete,
    case when t.table_oid is not null and r.authenticated_exists then has_table_privilege('authenticated', t.table_oid, 'TRUNCATE') end as authenticated_truncate,
    case when t.table_oid is not null and r.authenticated_exists then has_table_privilege('authenticated', t.table_oid, 'REFERENCES') end as authenticated_references,
    case when t.table_oid is not null and r.authenticated_exists then has_table_privilege('authenticated', t.table_oid, 'TRIGGER') end as authenticated_trigger,
    case when t.table_oid is not null and r.service_role_exists then has_table_privilege('service_role', t.table_oid, 'SELECT') end as service_role_select,
    case when t.table_oid is not null and r.service_role_exists then has_table_privilege('service_role', t.table_oid, 'INSERT') end as service_role_insert,
    case when t.table_oid is not null and r.service_role_exists then has_table_privilege('service_role', t.table_oid, 'UPDATE') end as service_role_update,
    case when t.table_oid is not null and r.service_role_exists then has_table_privilege('service_role', t.table_oid, 'DELETE') end as service_role_delete,
    case when t.table_oid is not null and r.service_role_exists then has_table_privilege('service_role', t.table_oid, 'TRUNCATE') end as service_role_truncate,
    case when t.table_oid is not null and r.service_role_exists then has_table_privilege('service_role', t.table_oid, 'REFERENCES') end as service_role_references,
    case when t.table_oid is not null and r.service_role_exists then has_table_privilege('service_role', t.table_oid, 'TRIGGER') end as service_role_trigger
  from table_state t
  cross join role_state r
)
select
  t.table_name,
  (t.table_oid is not null) as table_exists,
  t.rls_enabled,
  t.rls_forced,
  p.policy_count,
  p.client_policy_count,
  p.client_policy_names,
  r.anon_exists,
  r.authenticated_exists,
  r.service_role_exists,
  r.service_role_bypassrls,
  v.anon_select, v.anon_insert, v.anon_update, v.anon_delete, v.anon_truncate, v.anon_references, v.anon_trigger,
  v.authenticated_select, v.authenticated_insert, v.authenticated_update, v.authenticated_delete,
  v.authenticated_truncate, v.authenticated_references, v.authenticated_trigger,
  v.service_role_select, v.service_role_insert, v.service_role_update, v.service_role_delete,
  v.service_role_truncate, v.service_role_references, v.service_role_trigger,
  case
    when t.table_oid is null then 'NOT_READY'
    when not r.anon_exists or not r.authenticated_exists or not r.service_role_exists then 'NOT_READY'
    when not t.rls_enabled then 'FAIL'
    when coalesce(v.anon_select, false) or coalesce(v.anon_insert, false)
      or coalesce(v.anon_update, false) or coalesce(v.anon_delete, false)
      or coalesce(v.anon_truncate, false) or coalesce(v.anon_references, false)
      or coalesce(v.anon_trigger, false)
      or coalesce(v.authenticated_select, false) or coalesce(v.authenticated_insert, false)
      or coalesce(v.authenticated_update, false) or coalesce(v.authenticated_delete, false)
      or coalesce(v.authenticated_truncate, false) or coalesce(v.authenticated_references, false)
      or coalesce(v.authenticated_trigger, false) then 'FAIL'
    when not r.service_role_bypassrls then 'FAIL'
    when coalesce(p.client_policy_count, 0) > 0 then 'REVIEW'
    else 'PASS'
  end as check_result
from table_state t
join role_state r on true
join policy_state p on p.table_name = t.table_name
join privilege_state v on v.table_name = t.table_name
order by
  case
    when t.table_oid is null then 1
    when not t.rls_enabled then 2
    when coalesce(v.anon_select, false) or coalesce(v.anon_insert, false)
      or coalesce(v.anon_update, false) or coalesce(v.anon_delete, false)
      or coalesce(v.authenticated_select, false) or coalesce(v.authenticated_insert, false)
      or coalesce(v.authenticated_update, false) or coalesce(v.authenticated_delete, false) then 3
    when not r.service_role_bypassrls then 4
    when coalesce(p.client_policy_count, 0) > 0 then 5
    else 6
  end,
  t.table_name;
