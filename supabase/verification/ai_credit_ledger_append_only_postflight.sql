-- Read-only post-migration verification for the AI credit ledger append-only contract.
-- Run only against a disposable non-production Supabase project before backup rollout.

with target as (
  select pg_catalog.to_regclass('public.ai_credit_ledger') as table_oid
),
lock_functions as (
  select
    (
      select function_row.prosrc
      from pg_catalog.pg_proc as function_row
      where function_row.oid = pg_catalog.to_regprocedure('public.recruitos_ai_credit_ledger_serialize_insert()')
    ) as insert_source,
    (
      select function_row.prosrc
      from pg_catalog.pg_proc as function_row
      where function_row.oid = pg_catalog.to_regprocedure('public.recruitos_export_ai_credit_ledger(uuid,integer)')
    ) as export_source,
    (
      select function_row.prosrc
      from pg_catalog.pg_proc as function_row
      where function_row.oid = pg_catalog.to_regprocedure('public.recruitos_import_ai_credit_ledger(uuid,jsonb)')
    ) as import_source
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
  select 'append_only_insert_serialization_trigger_enabled',
         exists (
           select 1
           from pg_catalog.pg_trigger as trigger_row
           where trigger_row.tgrelid = target.table_oid
             and trigger_row.tgname = 'recruitos_ai_credit_ledger_serialize_insert'
             and trigger_row.tgisinternal = false
             and trigger_row.tgenabled in ('O', 'A')
             and (trigger_row.tgtype::integer & 7) = 7
         )
  from target

  union all
  select 'insert_trigger_uses_tenant_lock_key',
         coalesce(
           pg_catalog.strpos(pg_catalog.lower(lock_functions.insert_source), 'pg_advisory_xact_lock') > 0
           and pg_catalog.strpos(
             pg_catalog.lower(lock_functions.insert_source),
             'hashtext(''ai-credit-ledger:'' || new.tenant_id::text)'
           ) > 0,
           false
         )
  from lock_functions

  union all
  select 'snapshot_export_rpc_uses_tenant_lock_key',
         coalesce(
           pg_catalog.strpos(pg_catalog.lower(lock_functions.export_source), 'pg_advisory_xact_lock') > 0
           and pg_catalog.strpos(
             pg_catalog.lower(lock_functions.export_source),
             'hashtext(''ai-credit-ledger:'' || p_tenant_id::text)'
           ) > 0,
           false
         )
  from lock_functions

  union all
  select 'snapshot_export_lock_precedes_count',
         coalesce(
           pg_catalog.strpos(pg_catalog.lower(lock_functions.export_source), 'pg_advisory_xact_lock') > 0
           and pg_catalog.strpos(pg_catalog.lower(lock_functions.export_source), 'select count(*)') > 0
           and pg_catalog.strpos(pg_catalog.lower(lock_functions.export_source), 'pg_advisory_xact_lock')
             < pg_catalog.strpos(pg_catalog.lower(lock_functions.export_source), 'select count(*)'),
           false
         )
  from lock_functions

  union all
  select 'atomic_import_rpc_uses_tenant_lock_key',
         coalesce(
           pg_catalog.strpos(pg_catalog.lower(lock_functions.import_source), 'pg_advisory_xact_lock') > 0
           and pg_catalog.strpos(
             pg_catalog.lower(lock_functions.import_source),
             'hashtext(''ai-credit-ledger:'' || p_tenant_id::text)'
           ) > 0,
           false
         )
  from lock_functions

  union all
  select 'atomic_import_lock_precedes_insert',
         coalesce(
           pg_catalog.strpos(pg_catalog.lower(lock_functions.import_source), 'pg_advisory_xact_lock') > 0
           and pg_catalog.strpos(pg_catalog.lower(lock_functions.import_source), 'insert into public.ai_credit_ledger') > 0
           and pg_catalog.strpos(pg_catalog.lower(lock_functions.import_source), 'pg_advisory_xact_lock')
             < pg_catalog.strpos(pg_catalog.lower(lock_functions.import_source), 'insert into public.ai_credit_ledger'),
           false
         )
  from lock_functions

  union all
  select 'snapshot_export_rpc_service_role_execute',
         exists (
           select 1
           from pg_catalog.pg_proc as function_row
           join pg_catalog.pg_namespace as namespace_row on namespace_row.oid = function_row.pronamespace
           where namespace_row.nspname = 'public'
             and function_row.oid = pg_catalog.to_regprocedure('public.recruitos_export_ai_credit_ledger(uuid,integer)')
             and pg_catalog.has_function_privilege('service_role', function_row.oid, 'EXECUTE')
             and function_row.prosecdef = false
             and coalesce(function_row.proconfig, array[]::text[]) @> array['search_path=pg_catalog, pg_temp']
         )

  union all
  select 'snapshot_export_rpc_browser_roles_denied',
         exists (
           select 1
           from pg_catalog.pg_proc as function_row
           join pg_catalog.pg_namespace as namespace_row on namespace_row.oid = function_row.pronamespace
           where namespace_row.nspname = 'public'
             and function_row.oid = pg_catalog.to_regprocedure('public.recruitos_export_ai_credit_ledger(uuid,integer)')
             and not pg_catalog.has_function_privilege('anon', function_row.oid, 'EXECUTE')
             and not pg_catalog.has_function_privilege('authenticated', function_row.oid, 'EXECUTE')
         )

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
