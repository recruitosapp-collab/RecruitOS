-- READ-ONLY postflight for 20261201100000_recruitos_cashfree_refund_webhook_reconciliation.sql.
-- Run only against a disposable, isolated non-production database after applying the migration.
-- This script performs SELECTs only; it does not create fixtures or mutate billing records.

with function_state as (
  select p.oid, p.prosecdef, p.proconfig, p.proargnames
  from pg_catalog.pg_proc p
  where p.oid = pg_catalog.to_regprocedure(
    'public.recruitos_reconcile_cashfree_refund_webhook(text,text,text,text,text,bigint,text,text,timestamptz,text)'
  )
),
provider_table as (
  select c.oid, c.relrowsecurity, c.relforcerowsecurity
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'billing_refund_provider_events'
),
actor_columns as (
  select
    max(case when column_name = 'actor_id' then is_nullable end) as actor_id_nullable,
    max(case when column_name = 'event_source' then is_nullable end) as event_source_nullable
  from information_schema.columns
  where table_schema = 'public' and table_name = 'billing_refund_events'
),
append_only_trigger as (
  select exists (
    select 1
    from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'billing_refund_provider_events'
      and t.tgname = 'billing_refund_provider_events_append_only'
      and not t.tgisinternal
      and t.tgenabled = 'O'
  ) as enabled
)
select
  (select oid is not null from function_state) as rpc_installed,
  (select prosecdef from function_state) as rpc_security_definer,
  (select array_position(proconfig, 'search_path=pg_catalog, pg_temp') is not null from function_state) as rpc_fixed_search_path,
  (select not (proargnames && array['p_tenant_id', 'p_actor_id']) from function_state) as rpc_does_not_accept_tenant_or_actor,
  has_function_privilege('service_role',
    'public.recruitos_reconcile_cashfree_refund_webhook(text,text,text,text,text,bigint,text,text,timestamptz,text)',
    'EXECUTE') as service_role_can_execute_rpc,
  not has_function_privilege('anon',
    'public.recruitos_reconcile_cashfree_refund_webhook(text,text,text,text,text,bigint,text,text,timestamptz,text)',
    'EXECUTE') as anon_cannot_execute_rpc,
  not has_function_privilege('authenticated',
    'public.recruitos_reconcile_cashfree_refund_webhook(text,text,text,text,text,bigint,text,text,timestamptz,text)',
    'EXECUTE') as authenticated_cannot_execute_rpc,
  (select relrowsecurity from provider_table) as provider_events_rls_enabled,
  (select relforcerowsecurity from provider_table) as provider_events_force_rls,
  not has_table_privilege('service_role', 'public.billing_refund_provider_events', 'SELECT') as service_role_cannot_read_provider_events_directly,
  not has_table_privilege('service_role', 'public.billing_refund_provider_events', 'INSERT') as service_role_cannot_insert_directly,
  not has_table_privilege('service_role', 'public.billing_refund_provider_events', 'UPDATE') as service_role_cannot_update_directly,
  not has_table_privilege('service_role', 'public.billing_refund_provider_events', 'DELETE') as service_role_cannot_delete_directly,
  (select enabled from append_only_trigger) as provider_events_append_only_trigger_enabled,
  (select actor_id_nullable = 'YES' and event_source_nullable = 'NO' from actor_columns) as provider_events_use_system_actor_source,
  exists (
    select 1 from pg_catalog.pg_constraint
    where conname = 'billing_refund_events_actor_source_ck'
      and convalidated
  ) as actor_source_constraint_validated,
  exists (
    select 1 from pg_catalog.pg_constraint
    where conname = 'billing_refund_provider_events_idempotency_uq'
      and convalidated
  ) as provider_idempotency_constraint_validated,
  exists (
    select 1 from pg_catalog.pg_constraint
    where conname = 'billing_refund_provider_events_payment_fk'
      and convalidated
  ) as provider_payment_tenant_fk_validated;
