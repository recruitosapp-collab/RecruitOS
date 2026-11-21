-- Platform Admin dashboard summary metrics.
create or replace function public.recruitos_platform_usage_summary()
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'tenants', jsonb_build_object(
      'total', (select count(*) from public.platform_tenants),
      'active', (select count(*) from public.platform_tenants where status='active'),
      'pending', (select count(*) from public.platform_tenants where status in ('pending','provisioning')),
      'suspended', (select count(*) from public.platform_tenants where status='suspended'),
      'closed', (select count(*) from public.platform_tenants where status='closed')
    ),
    'subscriptions', jsonb_build_object(
      'trial', (select count(*) from public.platform_subscriptions where status='trial'),
      'active', (select count(*) from public.platform_subscriptions where status='active'),
      'past_due', (select count(*) from public.platform_subscriptions where status='past_due'),
      'cancelled', (select count(*) from public.platform_subscriptions where status='cancelled'),
      'expired', (select count(*) from public.platform_subscriptions where status='expired')
    ),
    'team', jsonb_build_object(
      'active_members', (select count(*) from public.platform_tenant_memberships where status='active'),
      'pending_invitations', (select count(*) from public.platform_tenant_invitations where status='pending' and expires_at>now())
    ),
    'ai', jsonb_build_object(
      'credits_used_this_month', (select greatest(0,-coalesce(sum(delta),0))::integer from public.platform_credit_ledger where credit_type='ai' and reason in ('ai_usage','ai_refund') and created_at>=date_trunc('month',now())),
      'credits_topups_this_month', (select coalesce(sum(delta),0)::integer from public.platform_credit_ledger where credit_type='ai' and reason='top_up' and created_at>=date_trunc('month',now()))
    ),
    'plans', (select coalesce(jsonb_agg(jsonb_build_object('code',p.code,'name',p.name,'active',p.active,'tenants',coalesce(t.tenant_count,0)) order by p.code),'[]'::jsonb)
      from public.platform_plans p
      left join (select plan_code,count(*) tenant_count from public.platform_tenants group by plan_code) t on t.plan_code=p.code)
  );
$$;

revoke all on function public.recruitos_platform_usage_summary() from public, anon, authenticated;
grant execute on function public.recruitos_platform_usage_summary() to service_role;
