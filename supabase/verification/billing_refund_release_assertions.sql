-- READ-ONLY release assertions for the RecruitOS billing/refund schema.
-- Run only after a fresh local Supabase migration replay.
-- A failed invariant raises a division-by-zero error in this read-only SELECT.

with expected_tables(table_name) as (
  values
    ('billing_invoices'::text),
    ('billing_payments'),
    ('billing_refund_accounts'),
    ('billing_refund_events'),
    ('billing_refund_provider_events'),
    ('cashfree_order_intents'),
    ('cashfree_webhook_events')
),
table_state as (
  select
    expected.table_name,
    table_row.oid is not null as table_exists,
    coalesce(table_row.relrowsecurity, false) as rls_enabled,
    coalesce(table_row.relforcerowsecurity, false) as rls_forced
  from expected_tables expected
  left join pg_catalog.pg_class table_row
    on table_row.oid = pg_catalog.to_regclass('public.' || pg_catalog.quote_ident(expected.table_name))
),
expected_triggers(trigger_name, table_name) as (
  values
    ('billing_invoices_append_only'::text, 'billing_invoices'::text),
    ('billing_payments_append_only', 'billing_payments'),
    ('billing_refund_accounts_append_only', 'billing_refund_accounts'),
    ('billing_refund_accounts_source_guard', 'billing_refund_accounts'),
    ('billing_refund_events_append_only', 'billing_refund_events'),
    ('billing_refund_events_dual_control', 'billing_refund_events'),
    ('billing_refund_events_source_guard', 'billing_refund_events'),
    ('billing_refund_provider_events_append_only', 'billing_refund_provider_events')
),
trigger_state as (
  select
    expected.trigger_name,
    exists (
      select 1
      from pg_catalog.pg_trigger trigger_row
      join pg_catalog.pg_class table_row on table_row.oid = trigger_row.tgrelid
      join pg_catalog.pg_namespace namespace_row on namespace_row.oid = table_row.relnamespace
      where namespace_row.nspname = 'public'
        and table_row.relname = expected.table_name
        and trigger_row.tgname = expected.trigger_name
        and not trigger_row.tgisinternal
        and trigger_row.tgenabled in ('O', 'A')
    ) as trigger_enabled
  from expected_triggers expected
),
expected_functions(signature, security_definer) as (
  values
    ('public.recruitos_reject_billing_refund_mutation()'::text, false),
    ('public.recruitos_reject_billing_invoice_payment_mutation()', false),
    ('public.recruitos_validate_billing_refund_account_source()', false),
    ('public.recruitos_enforce_billing_refund_dual_control()', true),
    ('public.recruitos_enforce_billing_refund_event_source()', false),
    ('public.recruitos_reconcile_cashfree_refund_webhook(text,text,text,text,text,bigint,text,text,timestamptz,text)', true)
),
function_state as (
  select
    expected.signature,
    proc_row.oid is not null
      and proc_row.prosecdef = expected.security_definer
      and coalesce(
        pg_catalog.array_position(proc_row.proconfig, 'search_path=pg_catalog, pg_temp'),
        0
      ) > 0 as function_security_valid
  from expected_functions expected
  left join pg_catalog.pg_proc proc_row
    on proc_row.oid = pg_catalog.to_regprocedure(expected.signature)
),
expected_rpcs(signature) as (
  values
    ('public.recruitos_register_billing_invoice(uuid,uuid,text,text,integer,date,date,text,bigint,bigint,bigint,timestamptz,timestamptz,jsonb,uuid)'::text),
    ('public.recruitos_register_billing_payment(uuid,uuid,text,text,text,text,bigint,bigint,timestamptz,uuid,text)'),
    ('public.recruitos_register_billing_refund_account(uuid,uuid,text,text,bigint,bigint,uuid)'),
    ('public.recruitos_apply_billing_refund_event(uuid,uuid,text,uuid,text,bigint,text,uuid,text,text,text,text,text,text,text)'),
    ('public.recruitos_prepare_cashfree_refund(uuid,text,uuid,bigint)'),
    ('public.recruitos_reconcile_cashfree_refund_webhook(text,text,text,text,text,bigint,text,text,timestamptz,text)')
),
rpc_state as (
  select
    expected.signature,
    proc_row.oid is not null
      and proc_row.prosecdef
      and coalesce(
        pg_catalog.array_position(proc_row.proconfig, 'search_path=pg_catalog, pg_temp'),
        0
      ) > 0
      and pg_catalog.has_function_privilege('service_role', proc_row.oid, 'EXECUTE')
      and not pg_catalog.has_function_privilege('anon', proc_row.oid, 'EXECUTE')
      and not pg_catalog.has_function_privilege('authenticated', proc_row.oid, 'EXECUTE')
      as service_role_only
  from expected_rpcs expected
  left join pg_catalog.pg_proc proc_row
    on proc_row.oid = pg_catalog.to_regprocedure(expected.signature)
),
expected_constraints(constraint_name, table_name, definition_fragment) as (
  values
    ('billing_refund_events_idempotency_uq'::text, 'billing_refund_events'::text, 'UNIQUE (tenant_id, idempotency_key)'::text),
    ('billing_refund_events_transition_uq', 'billing_refund_events', 'UNIQUE (tenant_id, refund_id, event_type)'),
    ('billing_refund_events_sequence_uq', 'billing_refund_events', 'UNIQUE (tenant_id, refund_id, sequence_no)'),
    ('billing_refund_provider_events_idempotency_uq', 'billing_refund_provider_events', 'UNIQUE (tenant_id, idempotency_key)')
),
constraint_state as (
  select
    expected.constraint_name,
    exists (
      select 1
      from pg_catalog.pg_constraint constraint_row
      join pg_catalog.pg_class table_row on table_row.oid = constraint_row.conrelid
      join pg_catalog.pg_namespace namespace_row on namespace_row.oid = table_row.relnamespace
      where namespace_row.nspname = 'public'
        and table_row.relname = expected.table_name
        and constraint_row.conname = expected.constraint_name
        and constraint_row.contype = 'u'
        and pg_catalog.pg_get_constraintdef(constraint_row.oid) ilike '%' || expected.definition_fragment || '%'
    ) as constraint_valid
  from expected_constraints expected
),
expected_indexes(index_name, table_name, column_fragment, predicate_fragment) as (
  values
    ('billing_refund_events_provider_refund_uq'::text, 'billing_refund_events'::text, '(tenant_id, provider_refund_id)'::text, 'provider_refund_id IS NOT NULL'::text),
    ('billing_refund_events_provider_key_uq', 'billing_refund_events', '(tenant_id, provider_idempotency_key)', 'provider_idempotency_key IS NOT NULL')
),
index_state as (
  select
    expected.index_name,
    exists (
      select 1
      from pg_catalog.pg_index index_row
      join pg_catalog.pg_class index_class on index_class.oid = index_row.indexrelid
      join pg_catalog.pg_class table_row on table_row.oid = index_row.indrelid
      join pg_catalog.pg_namespace namespace_row on namespace_row.oid = table_row.relnamespace
      where namespace_row.nspname = 'public'
        and table_row.relname = expected.table_name
        and index_class.relname = expected.index_name
        and index_row.indisunique
        and index_row.indisvalid
        and index_row.indisready
        and pg_catalog.pg_get_indexdef(index_row.indexrelid) ilike '%' || expected.column_fragment || '%'
        and coalesce(pg_catalog.pg_get_expr(index_row.indpred, index_row.indrelid), '') ilike '%' || expected.predicate_fragment || '%'
        and coalesce(pg_catalog.pg_get_expr(index_row.indpred, index_row.indrelid), '') ilike '%refund_submitted%'
    ) as index_valid
  from expected_indexes expected
),
refund_webhook_function as (
  select pg_catalog.pg_get_functiondef(
    pg_catalog.to_regprocedure('public.recruitos_reconcile_cashfree_refund_webhook(text,text,text,text,text,bigint,text,text,timestamptz,text)')
  ) as definition
),
refund_webhook_contract as (
  select
    coalesce(
      pg_catalog.strpos(pg_catalog.lower(definition), 'join public.billing_refund_accounts account') > 0
      and pg_catalog.strpos(pg_catalog.lower(definition), 'account.tenant_id = submitted.tenant_id') > 0
      and pg_catalog.strpos(pg_catalog.lower(definition), 'join public.billing_payments payment') > 0
      and pg_catalog.strpos(pg_catalog.lower(definition), 'payment.tenant_id = submitted.tenant_id') > 0
      and pg_catalog.strpos(pg_catalog.lower(definition), 'payment.provider_order_reference = trim(p_order_id)') > 0
      and pg_catalog.strpos(pg_catalog.lower(definition), 'payment.payment_reference = trim(p_cf_payment_id)') > 0
      and pg_catalog.strpos(pg_catalog.lower(definition), 'submitted.provider_refund_id = trim(p_merchant_refund_id)') > 0
      and pg_catalog.strpos(pg_catalog.lower(definition), 'if v_match_count <> 1') > 0
      and pg_catalog.strpos(pg_catalog.lower(definition), 'cashfree-refund-webhook:') > 0
      and pg_catalog.strpos(pg_catalog.lower(definition), 'p_payload_sha256') > 0,
      false
    ) as identity_and_replay_valid
  from refund_webhook_function
),
refund_owner_rpc_functions as (
  select
    pg_catalog.pg_get_functiondef(
      pg_catalog.to_regprocedure('public.recruitos_register_billing_refund_account(uuid,uuid,text,text,bigint,bigint,uuid)')
    ) as register_account,
    pg_catalog.pg_get_functiondef(
      pg_catalog.to_regprocedure('public.recruitos_apply_billing_refund_event(uuid,uuid,text,uuid,text,bigint,text,uuid,text,text,text,text,text,text,text)')
    ) as apply_event,
    pg_catalog.pg_get_functiondef(
      pg_catalog.to_regprocedure('public.recruitos_prepare_cashfree_refund(uuid,text,uuid,bigint)')
    ) as prepare_refund
),
refund_owner_rpc_contract as (
  select
    coalesce(
      pg_catalog.strpos(pg_catalog.lower(register_account), 'recruitos_assert_subscription_owner(p_tenant_id, p_registered_by::text)') > 0
      and pg_catalog.strpos(pg_catalog.lower(register_account), 'where tenant_id = p_tenant_id') > 0
      and pg_catalog.strpos(pg_catalog.lower(apply_event), 'recruitos_assert_subscription_owner(p_tenant_id, p_actor_id::text)') > 0
      and pg_catalog.strpos(pg_catalog.lower(apply_event), 'where tenant_id = p_tenant_id') > 0
      and pg_catalog.strpos(pg_catalog.lower(apply_event), 'where e.tenant_id = p_tenant_id and e.refund_id = p_refund_id') > 0
      and pg_catalog.strpos(pg_catalog.lower(prepare_refund), 'recruitos_assert_subscription_owner(p_tenant_id, v_actor_id::text)') > 0
      and pg_catalog.strpos(pg_catalog.lower(prepare_refund), 'where payment.tenant_id = p_tenant_id') > 0
      and pg_catalog.strpos(pg_catalog.lower(prepare_refund), 'where invoice.tenant_id = p_tenant_id') > 0,
      false
    ) as owner_tenant_scoped
  from refund_owner_rpc_functions
),
table_grants as (
  select pg_catalog.bool_and(
    not coalesce(pg_catalog.has_table_privilege('anon', table_row.oid, 'SELECT'), false)
    and not coalesce(pg_catalog.has_table_privilege('authenticated', table_row.oid, 'SELECT'), false)
    and not coalesce(pg_catalog.has_table_privilege('anon', table_row.oid, 'INSERT'), false)
    and not coalesce(pg_catalog.has_table_privilege('anon', table_row.oid, 'UPDATE'), false)
    and not coalesce(pg_catalog.has_table_privilege('anon', table_row.oid, 'DELETE'), false)
    and not coalesce(pg_catalog.has_table_privilege('authenticated', table_row.oid, 'INSERT'), false)
    and not coalesce(pg_catalog.has_table_privilege('authenticated', table_row.oid, 'UPDATE'), false)
    and not coalesce(pg_catalog.has_table_privilege('authenticated', table_row.oid, 'DELETE'), false)
    and not coalesce(pg_catalog.has_table_privilege('service_role', table_row.oid, 'INSERT'), false)
    and not coalesce(pg_catalog.has_table_privilege('service_role', table_row.oid, 'UPDATE'), false)
    and not coalesce(pg_catalog.has_table_privilege('service_role', table_row.oid, 'DELETE'), false)
    and not coalesce(pg_catalog.has_table_privilege('service_role', table_row.oid, 'TRUNCATE'), false)
  ) as grants_valid
  from expected_tables expected
  left join pg_catalog.pg_class table_row
    on table_row.oid = pg_catalog.to_regclass('public.' || pg_catalog.quote_ident(expected.table_name))
),
service_role_read_denied as (
  select pg_catalog.bool_and(
    not coalesce(pg_catalog.has_table_privilege(
      'service_role',
      pg_catalog.to_regclass('public.' || pg_catalog.quote_ident(table_name)),
      'SELECT'
    ), false)
  ) as denied
  from (values
    ('cashfree_order_intents'::text),
    ('cashfree_webhook_events'),
    ('billing_refund_provider_events')
  ) restricted_tables(table_name)
),
checks as (
  select
    'all billing/refund tables exist with RLS enabled and forced'::text as check_name,
    pg_catalog.count(*) = 7
      and pg_catalog.bool_and(table_exists and rls_enabled and rls_forced) as passed
  from table_state
  union all
  select
    'all append-only, dual-control and provenance triggers are enabled',
    pg_catalog.count(*) = 8 and pg_catalog.bool_and(trigger_enabled)
  from trigger_state
  union all
  select
    'trigger and webhook functions have expected security mode and pinned search_path',
    pg_catalog.count(*) = 6 and pg_catalog.bool_and(function_security_valid)
  from function_state
  union all
  select
    'invoice/payment registration and interactive/provider refund RPCs are service_role-only',
    pg_catalog.count(*) = 6 and pg_catalog.bool_and(service_role_only)
  from rpc_state
  union all
  select
    'refund idempotency and transition unique constraints exist',
    pg_catalog.count(*) = 4 and pg_catalog.bool_and(constraint_valid)
  from constraint_state
  union all
  select
    'provider refund ID and provider idempotency partial unique indexes exist',
    pg_catalog.count(*) = 2 and pg_catalog.bool_and(index_valid)
  from index_state
  union all
  select
    'refund webhook resolves exact tenant/payment/order identity and payload-hash replay key',
    pg_catalog.coalesce(identity_and_replay_valid, false)
  from refund_webhook_contract
  union all
  select
    'interactive refund RPCs recheck owner identity and scope every lookup by tenant',
    pg_catalog.coalesce(owner_tenant_scoped, false)
  from refund_owner_rpc_contract
  union all
  select
    'no direct public/authenticated table access or service_role table writes',
    pg_catalog.coalesce(grants_valid, false)
  from table_grants
  union all
  select
    'sensitive provider event tables deny direct service_role reads',
    pg_catalog.coalesce(denied, false)
  from service_role_read_denied
)
select
  1 / case when pg_catalog.bool_and(passed) then 1 else 0 end as all_checks_passed,
  pg_catalog.string_agg(check_name, ', ' order by check_name)
    filter (where not passed) as failed_checks
from checks;
