-- Read-only postflight for 20261127170000_recruitos_worker_billing_entitlements.sql.
-- Run only after the full prerequisite reservation migration chain has been applied
-- to a disposable non-production database. This script performs SELECTs only.

select required.table_name,
       (to_regclass('public.' || required.table_name) is not null) as exists
from (values
  ('recruitos_plan_versions'),
  ('recruitos_tenant_subscriptions'),
  ('recruitos_entitlement_snapshots'),
  ('recruitos_subscription_events'),
  ('recruitos_subject_consents'),
  ('recruitos_ai_processing_audit_events'),
  ('recruitos_usage_events'),
  ('recruitos_usage_meters')
) as required(table_name)
order by required.table_name;

select c.relname as table_name,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as force_rls,
       count(p.policyname)::integer as policy_count
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
left join pg_catalog.pg_policies p
  on p.schemaname = n.nspname and p.tablename = c.relname
where n.nspname = 'public'
  and c.relname in (
    'recruitos_plan_versions',
    'recruitos_tenant_subscriptions',
    'recruitos_entitlement_snapshots',
    'recruitos_subscription_events',
    'recruitos_subject_consents',
    'recruitos_ai_processing_audit_events',
    'recruitos_usage_events',
    'recruitos_usage_meters'
  )
group by c.relname, c.relrowsecurity, c.relforcerowsecurity
order by c.relname;

select p.proname as function_name,
       pg_catalog.pg_get_function_identity_arguments(p.oid) as arguments,
       p.prosecdef as security_definer,
       p.proconfig as function_settings,
       has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_can_execute,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute
from pg_catalog.pg_proc p
join pg_catalog.pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'recruitos_billing_get_snapshot',
    'recruitos_billing_get_ai_credit_snapshot',
    'recruitos_ai_credit_reserve_with_snapshot',
    'recruitos_authorize_external_ai_processing',
    'recruitos_billing_start_trial',
    'recruitos_billing_switch_to_free',
    'recruitos_billing_cancel_at_period_end',
    'recruitos_billing_reconcile_lifecycle',
    'recruitos_billing_record_usage'
  )
order by p.proname;

select
  count(*) filter (where column_name = 'entitlement_snapshot_id')::integer as snapshot_id_columns,
  count(*) filter (where column_name = 'plan_code')::integer as plan_code_columns,
  count(*) filter (where column_name = 'plan_version')::integer as plan_version_columns
from information_schema.columns
where table_schema = 'public'
  and table_name = 'ai_credit_reservations';

select
  (select count(*) from public.recruitos_plan_versions) as plan_versions,
  (select count(*) from public.recruitos_tenant_subscriptions) as tenant_subscriptions,
  (select count(*) from public.recruitos_entitlement_snapshots) as entitlement_snapshots,
  (select count(*) from public.recruitos_subject_consents) as subject_consents,
  (select count(*) from public.recruitos_ai_processing_audit_events) as ai_processing_audit_events;
