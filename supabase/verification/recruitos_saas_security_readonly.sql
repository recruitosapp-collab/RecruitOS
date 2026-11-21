-- RecruitOS SaaS security verification (READ-ONLY).
-- Run only after applying migrations in an isolated staging project.
-- This script performs checks and reports results; it does not change data.

-- 1) RLS is enabled on tenant/platform tables.
with expected(table_name) as (
  values
    ('platform_tenants'),
    ('platform_tenant_memberships'),
    ('platform_plans'),
    ('platform_subscriptions'),
    ('platform_tenant_sessions'),
    ('platform_tenant_invitations'),
    ('platform_credit_ledger'),
    ('platform_audit_events'),
    ('platform_subscription_change_requests'),
    ('platform_tenant_notifications'),
    ('platform_subscription_payments'),
    ('platform_cashfree_webhook_events')
)
select e.table_name,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced,
       case when c.oid is null then 'MISSING'
            when c.relrowsecurity then 'PASS'
            else 'FAIL: RLS disabled' end as check_result
from expected e
left join pg_class c on c.relname=e.table_name and c.relnamespace='public'::regnamespace
order by e.table_name;

-- 2) Browser roles must not have direct table access to sensitive registry/ledger tables.
select table_name,
       has_table_privilege('anon','public.'||table_name,'SELECT') as anon_select,
       has_table_privilege('authenticated','public.'||table_name,'SELECT') as authenticated_select,
       has_table_privilege('service_role','public.'||table_name,'SELECT') as service_role_select
from (values
  ('platform_tenants'),
  ('platform_tenant_memberships'),
  ('platform_tenant_sessions'),
  ('platform_tenant_invitations'),
  ('platform_credit_ledger'),
  ('platform_subscription_payments'),
  ('platform_cashfree_webhook_events')
) as expected(table_name)
order by table_name;

-- 3) Tenant integrity counts (no customer data values returned).
select
  (select count(*) from public.platform_tenants) as tenants_total,
  (select count(*) from public.platform_tenants where status='active') as tenants_active,
  (select count(*) from public.platform_tenant_memberships where status='active') as memberships_active,
  (select count(*) from public.platform_tenant_sessions where expires_at>now()) as sessions_not_expired,
  (select count(*) from public.platform_tenant_invitations where status='pending' and expires_at>now()) as invitations_pending,
  (select count(*) from public.platform_subscription_payments where status='pending') as payments_pending;

-- 4) Active tenants should have exactly one active owner membership.
select t.id, t.slug, t.status, count(m.id) as active_owner_count,
       case when t.status<>'active' then 'N/A'
            when count(m.id)=1 then 'PASS'
            else 'FAIL: owner count must equal 1' end as check_result
from public.platform_tenants t
left join public.platform_tenant_memberships m
  on m.tenant_id=t.id and m.role_code='owner' and m.status='active'
group by t.id,t.slug,t.status
order by t.slug;

-- 5) Orphan memberships and payments should be absent.
select 'orphan_memberships' as check_name, count(*) as count
from public.platform_tenant_memberships m
left join public.platform_tenants t on t.id=m.tenant_id
where t.id is null
union all
select 'orphan_payments', count(*)
from public.platform_subscription_payments p
left join public.platform_tenants t on t.id=p.tenant_id
where t.id is null;

-- 6) Critical RPC security: service role should execute; browser roles should not.
select routine_name,
       has_function_privilege('anon', 'public.'||routine_name||'('||argument_types||')', 'EXECUTE') as anon_execute,
       has_function_privilege('authenticated', 'public.'||routine_name||'('||argument_types||')', 'EXECUTE') as authenticated_execute,
       has_function_privilege('service_role', 'public.'||routine_name||'('||argument_types||')', 'EXECUTE') as service_role_execute
from (values
  ('recruitos_process_cashfree_payment_event','text,text,text,text,text,numeric,text,timestamp with time zone,text'),
  ('recruitos_consume_ai_credits','uuid,uuid,integer,text,text'),
  ('recruitos_refund_ai_credits','uuid,uuid,uuid'),
  ('recruitos_admin_topup_ai_credits','uuid,integer,text,text')
) as expected(routine_name,argument_types)
order by routine_name;

-- 7) Tenant plans must be active and have nonnegative quotas/prices.
select code, active, seat_limit, storage_limit_bytes, active_job_limit, candidate_limit,
       monthly_ai_credits, monthly_price_inr, annual_price_inr,
       case when monthly_ai_credits<0 then 'FAIL: negative credits'
            when monthly_price_inr<0 or annual_price_inr<0 then 'FAIL: negative price'
            when annual_price_inr is not null and monthly_price_inr is not null and annual_price_inr>monthly_price_inr*12 then 'FAIL: annual price exceeds monthly x12'
            else 'REVIEW' end as check_result
from public.platform_plans
order by code;
