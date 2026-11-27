-- Read-only inventory of every public base table against the tenant backup export scope.
-- Run with a read-only database role. This query reads schema metadata only and never
-- reads tenant payloads or returns tenant UUIDs, private data, or secrets.
--
-- Any row with blocks_tenant_backup = true must be reviewed and explicitly classified
-- in scripts/renderDataBackup.js before an encrypted tenant export is attempted.
-- platform_admins is intentionally excluded from the tenant archive because it is a
-- global control-plane allowlist; back it up separately under a reviewed global scope.

with expected(table_name, scope_column, export_disposition) as (
  values
    ('agencies', 'id', 'tenant-row'),
    ('workspace_stores', 'tenant_id', 'tenant-store'),
    ('workspace_memberships', 'tenant_id', 'tenant-relation'),
    ('recruitos_sessions', 'tenant_id', 'tenant-relation'),
    ('ai_credit_ledger', 'tenant_id', 'tenant-relation'),
    ('platform_workspace_controls', 'tenant_id', 'tenant-relation'),
    ('platform_admin_audit_events', 'target_tenant_id', 'tenant-relation'),
    ('platform_admins', null, 'global-excluded')
),
actual as (
  select
    c.table_name,
    bool_or(c.column_name = 'tenant_id') as has_tenant_id,
    bool_or(c.column_name = 'target_tenant_id') as has_target_tenant_id
  from information_schema.columns c
  join information_schema.tables t
    on t.table_schema = c.table_schema
   and t.table_name = c.table_name
  where c.table_schema = 'public'
    and t.table_type = 'BASE TABLE'
  group by c.table_name
),
classified as (
  select
    coalesce(a.table_name, e.table_name) as table_name,
    case
      when e.table_name is not null then e.scope_column
      when a.has_tenant_id then 'tenant_id'
      when a.has_target_tenant_id then 'target_tenant_id'
      else null
    end as scope_column,
    case
      when a.table_name is null then 'expected-table-missing'
      when e.table_name is not null then e.export_disposition
      when a.has_tenant_id or a.has_target_tenant_id then 'unclassified-tenant-table'
      else 'unclassified-public-table'
    end as export_disposition
  from actual a
  full outer join expected e using (table_name)
)
select
  table_name,
  scope_column,
  export_disposition,
  export_disposition in (
    'expected-table-missing',
    'unclassified-tenant-table',
    'unclassified-public-table'
  ) as blocks_tenant_backup
from classified
order by table_name;
