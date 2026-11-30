-- Read-only postflight for the RecruitOS invoice/payment/refund registry.
-- Run only in a disposable, isolated database after both migrations have been replayed.
-- The script returns metadata and aggregate orphan counts only; no customer values.

with expected_tables(object_name) as (
  values
    ('billing_invoices'::text),
    ('billing_payments'),
    ('billing_refund_accounts'),
    ('billing_refund_events')
),
table_state as (
  select e.object_name,
    c.oid is not null as object_exists,
    coalesce(c.relrowsecurity, false) as rls_enabled,
    coalesce(c.relforcerowsecurity, false) as rls_forced,
    case when c.oid is null then false else has_table_privilege('service_role', c.oid, 'SELECT') end as service_select,
    case when c.oid is null then false else has_table_privilege('service_role', c.oid, 'INSERT') end as service_insert,
    case when c.oid is null then false else has_table_privilege('service_role', c.oid, 'UPDATE') end as service_update,
    case when c.oid is null then false else has_table_privilege('service_role', c.oid, 'DELETE') end as service_delete,
    case when c.oid is null then false else has_table_privilege('anon', c.oid, 'SELECT') end as anon_select,
    case when c.oid is null then false else has_table_privilege('authenticated', c.oid, 'SELECT') end as auth_select
  from expected_tables e
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_class c on c.relname = e.object_name and c.relnamespace = n.oid and c.relkind = 'r'
),
expected_functions(object_name) as (
  values
    ('recruitos_register_billing_refund_account'::text),
    ('recruitos_apply_billing_refund_event'),
    ('recruitos_register_billing_invoice'),
    ('recruitos_register_billing_payment')
),
function_state as (
  select e.object_name,
    p.oid is not null as object_exists,
    coalesce(p.prosecdef, false) as security_definer,
    array_to_string(p.proconfig, ', ') as configured_path,
    case when p.oid is null then false else has_function_privilege('service_role', p.oid, 'EXECUTE') end as service_execute,
    case when p.oid is null then false else has_function_privilege('anon', p.oid, 'EXECUTE') end as anon_execute,
    case when p.oid is null then false else has_function_privilege('authenticated', p.oid, 'EXECUTE') end as auth_execute,
    case when p.oid is null then false else pg_catalog.position('recruitos_assert_subscription_owner' in pg_catalog.pg_get_functiondef(p.oid)) > 0 end as owner_guarded
  from expected_functions e
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_proc p on p.proname = e.object_name and p.pronamespace = n.oid
),
expected_triggers(object_name, table_name) as (
  values
    ('billing_invoices_append_only'::text, 'billing_invoices'::text),
    ('billing_payments_append_only', 'billing_payments'),
    ('billing_refund_accounts_append_only', 'billing_refund_accounts'),
    ('billing_refund_events_append_only', 'billing_refund_events'),
    ('billing_refund_accounts_source_guard', 'billing_refund_accounts')
),
trigger_state as (
  select e.object_name,
    t.oid is not null as object_exists,
    case t.tgenabled when 'O' then 'enabled' when 'D' then 'disabled' else t.tgenabled::text end as trigger_status
  from expected_triggers e
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_class c on c.relname = e.table_name and c.relnamespace = n.oid
  left join pg_catalog.pg_trigger t on t.tgname = e.object_name and t.tgrelid = c.oid and not t.tgisinternal
),
expected_constraints(object_name, table_name) as (
  values
    ('billing_payments_invoice_fk'::text, 'billing_payments'::text),
    ('billing_refund_accounts_invoice_fk', 'billing_refund_accounts'),
    ('billing_refund_accounts_payment_fk', 'billing_refund_accounts'),
    ('billing_refund_events_account_fk', 'billing_refund_events')
),
constraint_state as (
  select e.object_name, c.oid is not null as object_exists, coalesce(c.convalidated, false) as validated
  from expected_constraints e
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_class r on r.relname = e.table_name and r.relnamespace = n.oid
  left join pg_catalog.pg_constraint c on c.conname = e.object_name and c.conrelid = r.oid
),
data_state as (
  select
    (select count(*) from public.billing_refund_accounts a
      left join public.billing_invoices i on i.tenant_id = a.tenant_id and i.id = a.invoice_id
      where i.id is null) as refund_accounts_missing_invoice,
    (select count(*) from public.billing_refund_accounts a
      left join public.billing_payments p on p.tenant_id = a.tenant_id and p.invoice_id = a.invoice_id
        and p.payment_reference = a.payment_reference
      where p.payment_reference is null) as refund_accounts_missing_payment,
    (select count(*) from public.billing_refund_accounts a
      join public.billing_payments p on p.tenant_id = a.tenant_id and p.invoice_id = a.invoice_id
        and p.payment_reference = a.payment_reference
      where a.currency is distinct from p.currency
        or a.paid_amount_paise is distinct from p.paid_amount_paise
        or a.gst_amount_paise is distinct from p.gst_amount_paise) as refund_accounts_mismatched_snapshot,
    (select count(*) from public.billing_invoices i
      left join lateral (
        select coalesce(sum(p.paid_amount_paise), 0) as paid_total,
          coalesce(sum(p.gst_amount_paise), 0) as gst_total
        from public.billing_payments p
        where p.tenant_id = i.tenant_id and p.invoice_id = i.id
      ) totals on true
      where totals.paid_total > i.total_amount_paise
        or totals.gst_total > i.gst_amount_paise
        or (totals.paid_total = i.total_amount_paise and totals.gst_total <> i.gst_amount_paise)
    ) as invoices_payment_total_mismatch
)
select 'table'::text as object_type, object_name,
  case when not object_exists then 'FAIL'
    when rls_enabled and rls_forced and service_select
      and not service_insert and not service_update and not service_delete
      and not anon_select and not auth_select then 'PASS'
    else 'FAIL' end as status,
  'exists=' || object_exists || '; RLS=' || rls_enabled || '; forced=' || rls_forced
    || '; service_select=' || service_select || '; service_write='
    || (service_insert or service_update or service_delete) as detail
from table_state
union all
select 'function', object_name,
  case when not object_exists then 'FAIL'
    when security_definer and configured_path like '%search_path=pg_catalog, pg_temp%'
      and service_execute and not anon_execute and not auth_execute and owner_guarded then 'PASS'
    else 'FAIL' end,
  'exists=' || object_exists || '; definer=' || security_definer
    || '; owner_guard=' || owner_guarded || '; path=' || coalesce(configured_path, 'unset')
from function_state
union all
select 'trigger', object_name,
  case when not object_exists then 'FAIL' when trigger_status = 'enabled' then 'PASS' else 'FAIL' end,
  'exists=' || object_exists || '; state=' || coalesce(trigger_status, 'missing')
from trigger_state
union all
select 'constraint', object_name,
  case when not object_exists then 'FAIL' when validated then 'PASS' else 'REVIEW' end,
  'exists=' || object_exists || '; validated=' || validated
from constraint_state
union all
select 'data', 'refund_accounts_missing_invoice', case when refund_accounts_missing_invoice = 0 then 'PASS' else 'FAIL' end,
  'count=' || refund_accounts_missing_invoice from data_state
union all
select 'data', 'refund_accounts_missing_payment', case when refund_accounts_missing_payment = 0 then 'PASS' else 'FAIL' end,
  'count=' || refund_accounts_missing_payment from data_state
union all
select 'data', 'refund_accounts_mismatched_snapshot', case when refund_accounts_mismatched_snapshot = 0 then 'PASS' else 'FAIL' end,
  'count=' || refund_accounts_mismatched_snapshot from data_state
union all
select 'data', 'invoices_payment_total_mismatch', case when invoices_payment_total_mismatch = 0 then 'PASS' else 'FAIL' end,
  'count=' || invoices_payment_total_mismatch from data_state
order by object_type, object_name;
