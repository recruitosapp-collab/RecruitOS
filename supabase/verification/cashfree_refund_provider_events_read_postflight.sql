-- READ-ONLY postflight for the tenant-owner Cashfree refund evidence projection.
-- Run only against a disposable/isolated database after applying the migration chain.

with function_state as (
  select
    p.oid,
    p.prosecdef,
    p.proconfig,
    p.proargnames,
    p.prosrc
  from pg_catalog.pg_proc p
  where p.oid = pg_catalog.to_regprocedure(
    'public.recruitos_billing_refund_provider_events_read(uuid,uuid,uuid,integer)'
  )
),
table_state as (
  select c.relrowsecurity, c.relforcerowsecurity
  from pg_catalog.pg_class c
  where c.oid = pg_catalog.to_regclass('public.billing_refund_provider_events')
)
select
  exists (select 1 from function_state) as read_function_exists,
  coalesce((select prosecdef from function_state), false) as read_function_is_security_definer,
  coalesce((select proconfig @> array['search_path=pg_catalog, pg_temp'] from function_state), false) as read_function_search_path_is_fixed,
  coalesce((select proargnames = array['p_tenant_id','p_actor_id','p_invoice_id','p_limit'] from function_state), false) as read_function_accepts_only_tenant_actor_invoice_limit,
  coalesce((select prosrc like '%recruitos_assert_subscription_owner%' from function_state), false) as read_function_asserts_current_owner,
  coalesce((select prosrc not ilike '%provider_refund_id%' and prosrc not ilike '%cf_payment_id%' and prosrc not ilike '%payload_sha256%' and prosrc not ilike '%provider_order_reference%' from function_state), false) as read_function_omits_provider_identifiers,
  has_function_privilege('service_role', 'public.recruitos_billing_refund_provider_events_read(uuid,uuid,uuid,integer)', 'EXECUTE') as service_role_can_execute,
  not has_function_privilege('anon', 'public.recruitos_billing_refund_provider_events_read(uuid,uuid,uuid,integer)', 'EXECUTE') as anon_cannot_execute,
  not has_function_privilege('authenticated', 'public.recruitos_billing_refund_provider_events_read(uuid,uuid,uuid,integer)', 'EXECUTE') as authenticated_cannot_execute_directly,
  not has_table_privilege('service_role', 'public.billing_refund_provider_events', 'SELECT') as service_role_cannot_read_provider_table_directly,
  coalesce((select relrowsecurity from table_state), false) as provider_table_rls_enabled,
  coalesce((select relforcerowsecurity from table_state), false) as provider_table_force_rls_enabled;
