-- Read-only postflight for the refund dual-control trigger.
-- Run only against a disposable, isolated non-production database after applying
-- 20261201140000_recruitos_billing_refund_dual_control.sql.

with function_state as (
  select
    p.oid,
    p.prosecdef,
    p.proconfig,
    pg_catalog.pg_get_functiondef(p.oid) as definition
  from pg_catalog.pg_proc p
  where p.oid = pg_catalog.to_regprocedure(
    'public.recruitos_enforce_billing_refund_dual_control()'
  )
),
trigger_state as (
  select
    t.tgenabled,
    pg_catalog.pg_get_triggerdef(t.oid) as definition
  from pg_catalog.pg_trigger t
  join pg_catalog.pg_class c on c.oid = t.tgrelid
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname = 'billing_refund_events'
    and t.tgname = 'billing_refund_events_dual_control'
    and not t.tgisinternal
),
legacy_violations as (
  select
    count(*) filter (
      where request.actor_id is not distinct from approval.actor_id
    ) as same_actor_approvals,
    count(*) filter (
      where submitted.id is not null
        and submitted.actor_id is distinct from approval.actor_id
    ) as non_approver_submissions
  from public.billing_refund_events request
  join public.billing_refund_events approval
    on approval.tenant_id = request.tenant_id
   and approval.invoice_id = request.invoice_id
   and approval.payment_reference = request.payment_reference
   and approval.refund_id = request.refund_id
   and approval.event_type = 'refund_approved'
  left join public.billing_refund_events submitted
    on submitted.tenant_id = request.tenant_id
   and submitted.invoice_id = request.invoice_id
   and submitted.payment_reference = request.payment_reference
   and submitted.refund_id = request.refund_id
   and submitted.event_type = 'refund_submitted'
  where request.event_type = 'refund_requested'
)
select
  (select oid is not null from function_state) as trigger_function_installed,
  (select prosecdef from function_state) as trigger_function_security_definer,
  (select array_position(proconfig, 'search_path=pg_catalog, pg_temp') is not null from function_state) as fixed_search_path,
  not has_function_privilege('anon',
    'public.recruitos_enforce_billing_refund_dual_control()', 'EXECUTE') as anon_cannot_execute,
  not has_function_privilege('authenticated',
    'public.recruitos_enforce_billing_refund_dual_control()', 'EXECUTE') as authenticated_cannot_execute,
  not has_function_privilege('service_role',
    'public.recruitos_enforce_billing_refund_dual_control()', 'EXECUTE') as service_role_cannot_execute_directly,
  (select tgenabled = 'O' from trigger_state) as insert_trigger_enabled,
  (select definition ilike '%before insert on public.billing_refund_events%' from trigger_state) as before_insert_trigger,
  (select position('v_requester_id is not distinct from new.actor_id' in definition) > 0 from function_state) as requester_cannot_approve_self,
  (select position('new.actor_id is distinct from v_approver_id' in definition) > 0 from function_state) as approver_must_submit,
  (select same_actor_approvals from legacy_violations) as historical_same_actor_approvals,
  (select non_approver_submissions from legacy_violations) as historical_non_approver_submissions;
