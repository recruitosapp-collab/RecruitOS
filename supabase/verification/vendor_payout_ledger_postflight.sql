-- Read-only vendor payout ledger postflight. Run only after the migration is applied in disposable staging.
with expected_tables(table_name) as (
  values ('vendor_payouts'), ('vendor_payout_payments'), ('vendor_payout_events')
), table_state as (
  select e.table_name, c.oid is not null as exists,
         coalesce(c.relrowsecurity, false) as rls_enabled,
         coalesce(c.relforcerowsecurity, false) as force_rls
  from expected_tables e
  left join pg_class c on c.relname=e.table_name and c.relnamespace='public'::regnamespace
), expected_functions(function_name, argument_count) as (
  values
    ('recruitos_guard_vendor_payout_mutation', 0),
    ('recruitos_reject_vendor_payout_ledger_mutation', 0),
    ('recruitos_guard_placement_vendor_payout_link', 0),
    ('recruitos_record_placement_workflow', 16),
    ('recruitos_record_placement_workflow', 19)
), function_state as (
  select e.function_name, e.argument_count, p.oid is not null as exists,
         coalesce(p.prosecdef, false) as security_definer,
         p.proconfig,
         case when p.oid is null then false else has_function_privilege('anon', p.oid, 'EXECUTE') end as anon_execute,
         case when p.oid is null then false else has_function_privilege('authenticated', p.oid, 'EXECUTE') end as authenticated_execute,
         case when p.oid is null then false else has_function_privilege('service_role', p.oid, 'EXECUTE') end as service_role_execute
  from expected_functions e
  left join pg_proc p on p.proname=e.function_name and p.pronamespace='public'::regnamespace and p.pronargs=e.argument_count
)
select 'table' as object_type, table_name as object_name, exists, rls_enabled, force_rls,
       null::boolean as security_definer, null::text[] as search_path, null::boolean as anon_execute,
       null::boolean as authenticated_execute, null::boolean as service_role_execute
from table_state
union all
select 'function', function_name, exists, null, null, security_definer,
       proconfig, anon_execute, authenticated_execute, service_role_execute
from function_state
order by object_type, object_name;
