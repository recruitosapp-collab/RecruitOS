-- Read-only catalog verification for the RecruitOS SaaS refund ledger.
-- Run only after the migration is applied to a disposable non-production database.

select
  'table'::text as object_type,
  c.relname as object_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced,
  has_table_privilege('service_role', c.oid, 'SELECT') as service_role_select,
  has_table_privilege('anon', c.oid, 'SELECT') as anon_select,
  has_table_privilege('authenticated', c.oid, 'SELECT') as authenticated_select,
  null::boolean as security_definer,
  null::text as configured_search_path,
  null::boolean as service_role_execute,
  null::boolean as anon_execute,
  null::boolean as authenticated_execute,
  null::text as trigger_state
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('billing_refund_accounts', 'billing_refund_events')
  and c.relkind = 'r'

union all

select
  'function',
  p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ')',
  null, null, null, null, null,
  p.prosecdef,
  array_to_string(p.proconfig, ', '),
  has_function_privilege('service_role', p.oid, 'EXECUTE'),
  has_function_privilege('anon', p.oid, 'EXECUTE'),
  has_function_privilege('authenticated', p.oid, 'EXECUTE'),
  null
from pg_catalog.pg_proc p
join pg_catalog.pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'recruitos_reject_billing_refund_mutation',
    'recruitos_register_billing_refund_account',
    'recruitos_apply_billing_refund_event'
  )

union all

select
  'trigger',
  t.tgname,
  null, null, null, null, null, null, null, null, null, null,
  case t.tgenabled when 'O' then 'enabled' when 'D' then 'disabled' else t.tgenabled::text end
from pg_catalog.pg_trigger t
join pg_catalog.pg_class c on c.oid = t.tgrelid
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('billing_refund_accounts', 'billing_refund_events')
  and not t.tgisinternal
order by object_type, object_name;