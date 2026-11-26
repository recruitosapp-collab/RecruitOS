-- Read-only post-migration verification for the AI credit ledger append-only contract.
-- Run only against a disposable non-production Supabase project before backup rollout.

with target as (
  select pg_catalog.to_regclass('public.ai_credit_ledger') as table_oid
),
checks as (
  select 'table_exists'::text as check_name,
         (table_oid is not null) as passed
  from target

  union all
  select 'row_level_security_enabled',
         coalesce((
           select relation.relrowsecurity
           from pg_catalog.pg_class as relation
           where relation.oid = target.table_oid
         ), false)
  from target

  union all
  select 'append_only_update_delete_trigger_enabled',
         exists (
           select 1
           from pg_catalog.pg_trigger as trigger_row
           where trigger_row.tgrelid = target.table_oid
             and trigger_row.tgname = 'recruitos_ai_credit_ledger_append_only'
             and trigger_row.tgisinternal = false
             and trigger_row.tgenabled in ('O', 'A')
             and (trigger_row.tgtype::integer & 27) = 27
         )
  from target

  union all
  select 'service_role_select',
         coalesce(pg_catalog.has_table_privilege('service_role', target.table_oid, 'SELECT'), false)
  from target

  union all
  select 'service_role_insert',
         coalesce(pg_catalog.has_table_privilege('service_role', target.table_oid, 'INSERT'), false)
  from target

  union all
  select 'service_role_no_update',
         not coalesce(pg_catalog.has_table_privilege('service_role', target.table_oid, 'UPDATE'), false)
  from target

  union all
  select 'service_role_no_delete',
         not coalesce(pg_catalog.has_table_privilege('service_role', target.table_oid, 'DELETE'), false)
  from target

  union all
  select 'service_role_no_truncate',
         not coalesce(pg_catalog.has_table_privilege('service_role', target.table_oid, 'TRUNCATE'), false)
  from target

  union all
  select 'anon_no_table_access',
         not coalesce(pg_catalog.has_table_privilege('anon', target.table_oid, 'SELECT'), false)
         and not coalesce(pg_catalog.has_table_privilege('anon', target.table_oid, 'INSERT'), false)
         and not coalesce(pg_catalog.has_table_privilege('anon', target.table_oid, 'UPDATE'), false)
         and not coalesce(pg_catalog.has_table_privilege('anon', target.table_oid, 'DELETE'), false)
         and not coalesce(pg_catalog.has_table_privilege('anon', target.table_oid, 'TRUNCATE'), false)
  from target

  union all
  select 'authenticated_no_table_access',
         not coalesce(pg_catalog.has_table_privilege('authenticated', target.table_oid, 'SELECT'), false)
         and not coalesce(pg_catalog.has_table_privilege('authenticated', target.table_oid, 'INSERT'), false)
         and not coalesce(pg_catalog.has_table_privilege('authenticated', target.table_oid, 'UPDATE'), false)
         and not coalesce(pg_catalog.has_table_privilege('authenticated', target.table_oid, 'DELETE'), false)
         and not coalesce(pg_catalog.has_table_privilege('authenticated', target.table_oid, 'TRUNCATE'), false)
  from target
)
select check_name,
       case when passed then 'PASS' else 'FAIL' end as status
from checks
order by check_name;
