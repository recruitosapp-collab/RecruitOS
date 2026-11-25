-- RecruitOS tenant-registry migration preflight.
-- READ ONLY: this query inspects catalogs and table metadata only.
-- Run before applying the draft registry/reconciliation/session migrations.
-- A missing registry/session table is reported as NOT_READY, not treated as an SQL error.
-- This does not prove cross-tenant row authorization or RPC concurrency; use the
-- separate post-migration verification and application-level isolation tests for those gates.

with expected_tables(table_name, phase) as (
  values
    ('agencies', 'legacy'),
    ('workspace_stores', 'legacy'),
    ('workspace_memberships', 'legacy'),
    ('platform_admins', 'legacy'),
    ('platform_admin_audit_events', 'legacy'),
    ('platform_tenants', 'registry'),
    ('platform_tenant_memberships', 'registry'),
    ('platform_plans', 'registry'),
    ('platform_tenant_sessions', 'sessions')
),
table_state as (
  select
    table_name,
    phase,
    to_regclass(format('public.%I', table_name)) as relation
  from expected_tables
),
expected_columns(table_name, column_name, expected_udt, expected_nullable) as (
  values
    ('agencies', 'id', 'uuid', null),
    ('workspace_stores', 'tenant_id', 'uuid', null),
    ('workspace_stores', 'store_key', 'text', null),
    ('workspace_stores', 'payload', 'jsonb', null),
    ('workspace_memberships', 'tenant_id', 'uuid', null),
    ('workspace_memberships', 'user_id', 'text', null),
    ('workspace_memberships', 'role_key', 'text', null),
    ('workspace_memberships', 'status', 'text', null),
    ('platform_admins', 'email', 'text', null),
    ('platform_admins', 'status', 'text', null),
    ('platform_admin_audit_events', 'target_tenant_id', 'uuid', null),
    ('platform_tenants', 'id', 'uuid', null),
    ('platform_tenants', 'name', 'text', null),
    ('platform_tenants', 'slug', 'text', null),
    ('platform_tenants', 'plan_code', 'text', null),
    ('platform_tenants', 'status', 'text', null),
    ('platform_tenant_memberships', 'tenant_id', 'uuid', null),
    ('platform_tenant_memberships', 'app_user_id', 'uuid', null),
    ('platform_tenant_memberships', 'email', 'text', 'YES'),
    ('platform_tenant_memberships', 'role_code', 'text', null),
    ('platform_tenant_memberships', 'status', 'text', null),
    ('platform_plans', 'code', 'text', null),
    ('platform_plans', 'active', 'bool', null),
    ('platform_plans', 'limits', 'jsonb', null),
    ('platform_tenant_sessions', 'tenant_id', 'uuid', null),
    ('platform_tenant_sessions', 'token_digest', 'text', null),
    ('platform_tenant_sessions', 'app_user_id', 'uuid', null),
    ('platform_tenant_sessions', 'expires_at', 'timestamptz', null)
),
column_state as (
  select
    ec.table_name,
    ec.column_name,
    ec.expected_udt,
    ts.relation is not null as table_present,
    exists (
      select 1
      from information_schema.columns c
      where c.table_schema = 'public'
        and c.table_name = ec.table_name
        and c.column_name = ec.column_name
        and c.udt_name = ec.expected_udt
        and (ec.expected_nullable is null or c.is_nullable = ec.expected_nullable)
    ) as column_matches
  from expected_columns ec
  join table_state ts on ts.table_name = ec.table_name
),
rls_targets(table_name) as (
  values
    ('workspace_stores'),
    ('workspace_memberships'),
    ('platform_admins'),
    ('platform_admin_audit_events'),
    ('platform_tenants'),
    ('platform_tenant_memberships'),
    ('platform_plans'),
    ('platform_tenant_sessions')
),
rls_state as (
  select
    rt.table_name,
    ts.relation is not null as table_present,
    coalesce(pc.relrowsecurity, false) as rls_enabled
  from rls_targets rt
  join table_state ts on ts.table_name = rt.table_name
  left join pg_class pc on pc.oid = ts.relation
),
grant_state as (
  select
    rt.table_name,
    ts.relation is not null as table_present,
    count(tp.privilege_type) filter (
      where upper(tp.grantee) in ('PUBLIC', 'ANON', 'AUTHENTICATED')
        and tp.privilege_type in ('SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')
    ) as client_privilege_count,
    count(tp.privilege_type) filter (
      where upper(tp.grantee) = 'SERVICE_ROLE'
    ) as service_role_privilege_count
  from rls_targets rt
  join table_state ts on ts.table_name = rt.table_name
  left join information_schema.table_privileges tp
    on tp.table_schema = 'public' and tp.table_name = rt.table_name
  group by rt.table_name, ts.relation
),
migration_history as (
  select to_regclass('supabase_migrations.schema_migrations') as relation
),
checks as (
  select
    'table'::text as category,
    table_name as object_name,
    case
      when relation is not null then 'PASS'
      when phase = 'legacy' then 'FAIL'
      else 'NOT_READY'
    end as status,
    case
      when relation is not null then 'Table exists in public schema.'
      when phase = 'legacy' then 'Required legacy source table is missing.'
      else 'Expected from the draft tenant registry/session migration sequence; not present yet.'
    end as detail
  from table_state

  union all

  select
    'column',
    table_name || '.' || column_name,
    case
      when not table_present then 'NOT_READY'
      when column_matches then 'PASS'
      else 'FAIL'
    end,
    case
      when not table_present then 'Parent table is not present yet.'
      when column_matches then 'Column type/nullability matches the expected migration contract.'
      else 'Column is missing or its type/nullability differs from the expected migration contract.'
    end
  from column_state

  union all

  select
    'row_level_security',
    table_name,
    case
      when not table_present then 'NOT_READY'
      when rls_enabled then 'PASS'
      else 'FAIL'
    end,
    case
      when not table_present then 'Table is not present yet.'
      when rls_enabled then 'RLS is enabled.'
      else 'RLS is disabled on a server-only table.'
    end
  from rls_state

  union all

  select
    'client_table_privileges',
    table_name,
    case
      when not table_present then 'NOT_READY'
      when client_privilege_count = 0 then 'PASS'
      else 'FAIL'
    end,
    case
      when not table_present then 'Table is not present yet.'
      when client_privilege_count = 0 then 'No direct table privileges are granted to PUBLIC, anon, or authenticated.'
      else client_privilege_count::text || ' direct client-role table privilege(s) must be reviewed/revoked.'
    end
  from grant_state

  union all

  select
    'service_role_access',
    table_name,
    case
      when not table_present then 'NOT_READY'
      when service_role_privilege_count > 0 then 'PASS'
      else 'FAIL'
    end,
    case
      when not table_present then 'Table is not present yet.'
      when service_role_privilege_count > 0 then 'Service role has an explicit table privilege.'
      else 'Service role has no explicit table privilege.'
    end
  from grant_state

  union all

  select
    'migration_history',
    'supabase_migrations.schema_migrations',
    case when relation is null then 'NOT_VERIFIABLE' else 'AVAILABLE' end,
    case
      when relation is null then 'Migration history table is not visible to this SQL role; verify applied versions in Supabase migration history.'
      else 'Migration history table is visible; compare applied versions with the reviewed migration files.'
    end
  from migration_history
)
select category, object_name, status, detail
from checks
order by
  case status when 'FAIL' then 1 when 'NOT_READY' then 2 when 'NOT_VERIFIABLE' then 3 when 'AVAILABLE' then 4 else 5 end,
  category,
  object_name;
