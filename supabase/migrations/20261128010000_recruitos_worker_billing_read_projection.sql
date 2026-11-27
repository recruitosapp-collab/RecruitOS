-- RecruitOS Worker-native, tenant-locked billing/AI-credit read projection.
-- Draft only. Apply after PR #118/#132, AI entitlement and subscription lifecycle migrations in disposable PostgreSQL staging.
do $migration$
begin
  if pg_catalog.to_regclass('public.ai_credit_ledger') is null
    or pg_catalog.to_regclass('public.plans') is null
    or pg_catalog.to_regclass('public.plan_versions') is null
    or pg_catalog.to_regclass('public.subscriptions') is null
    or pg_catalog.to_regclass('public.workspace_memberships') is null
    or pg_catalog.to_regclass('public.workspace_stores') is null
    or pg_catalog.to_regprocedure('public.recruitos_assert_subscription_owner(uuid,text)') is null then
    raise exception 'Apply tenant, AI ledger, entitlement and subscription lifecycle migrations before billing reads';
  end if;
end;
$migration$;

create or replace function public.recruitos_billing_read(
  p_tenant_id uuid,
  p_actor_id text,
  p_limit integer default 50
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := statement_timestamp();
  v_month text := to_char(statement_timestamp() at time zone 'UTC', 'YYYY-MM');
  v_subscription public.subscriptions%rowtype;
  v_plan public.plan_versions%rowtype;
  v_plan_name text;
  v_plan_status text;
  v_has_subscription boolean := false;
  v_has_plan boolean := false;
  v_included integer;
  v_used bigint := 0;
  v_remaining bigint;
  v_enforcement boolean := false;
  v_entitlement_active boolean := false;
  v_bucket_balances jsonb := '{}'::jsonb;
  v_by_task jsonb := '{}'::jsonb;
  v_updated_at timestamptz;
  v_entries jsonb := '[]'::jsonb;
  v_total_entries bigint := 0;
  v_limit integer;
begin
  if p_tenant_id is null
    or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
    or p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'Invalid billing read request' using errcode = '22023';
  end if;

  -- Shared lock gives the read projection a stable view against tenant writers
  -- that use the same advisory key with the exclusive transaction lock.
  perform pg_advisory_xact_lock_shared(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);

  select * into v_subscription
  from public.subscriptions s
  where s.tenant_id = p_tenant_id
  for share;
  v_has_subscription := found;

  if v_has_subscription then
    select * into v_plan
    from public.plan_versions pv
    where pv.id = v_subscription.plan_version_id;
    v_has_plan := found;
    if not v_has_plan then
      raise exception 'Subscription plan version is missing' using errcode = '23503';
    end if;

    select p.name, p.status into v_plan_name, v_plan_status
    from public.plans p
    where p.id = v_plan.plan_id;
    if not found then
      raise exception 'Subscription plan catalogue entry is missing' using errcode = '23503';
    end if;
    v_included := v_plan.included_ai_credits;
    v_entitlement_active := v_subscription.status = 'free'
      or (v_subscription.status = 'trialing'
        and v_subscription.trial_started_at <= v_now and v_subscription.trial_ends_at > v_now)
      or (v_subscription.status = 'active'
        and v_subscription.current_period_start <= v_now and v_subscription.current_period_end > v_now)
      or (v_subscription.status in ('past_due', 'grace_period') and v_subscription.grace_ends_at > v_now);
    v_enforcement := v_plan.enforcement_enabled and v_entitlement_active;
  end if;

  select greatest(0, -coalesce(sum(l.credits_delta), 0))::bigint
  into v_used
  from public.ai_credit_ledger l
  where l.tenant_id = p_tenant_id
    and l.month = v_month
    and l.bucket = 'included'
    and l.entry_type in ('usage', 'refund');

  select jsonb_build_object(
    'included', coalesce(sum(l.credits_delta) filter (
      where l.bucket = 'included'
        and (l.entry_type in ('usage', 'refund', 'expiration') or l.expires_at is null or l.expires_at > v_now)
    ), 0),
    'purchased', coalesce(sum(l.credits_delta) filter (
      where l.bucket = 'purchased'
        and (l.entry_type in ('usage', 'refund', 'expiration') or l.expires_at is null or l.expires_at > v_now)
    ), 0),
    'admin', coalesce(sum(l.credits_delta) filter (
      where l.bucket = 'admin'
        and (l.entry_type in ('usage', 'refund', 'expiration') or l.expires_at is null or l.expires_at > v_now)
    ), 0),
    'unmetered', coalesce(sum(l.credits_delta) filter (
      where l.bucket = 'unmetered'
        and (l.entry_type in ('usage', 'refund', 'expiration') or l.expires_at is null or l.expires_at > v_now)
    ), 0)
  ) into v_bucket_balances
  from public.ai_credit_ledger l
  where l.tenant_id = p_tenant_id;

  select coalesce(jsonb_object_agg(t.task, t.credits), '{}'::jsonb)
  into v_by_task
  from (
    select coalesce(l.task, original.task) as task,
      greatest(0, -sum(l.credits_delta))::bigint as credits
    from public.ai_credit_ledger l
    left join public.ai_credit_ledger original
      on l.entry_type = 'refund' and original.tenant_id = l.tenant_id
      and original.idempotency_key = 'ai-generation:' || l.reference_id
      and original.month = l.month and original.bucket = l.bucket
      and original.entry_type = 'usage'
    where l.tenant_id = p_tenant_id
      and l.month = v_month
      and l.bucket = 'included'
      and coalesce(l.task, original.task) is not null
      and l.entry_type in ('usage', 'refund')
    group by coalesce(l.task, original.task)
  ) t;

  select max(l.created_at) into v_updated_at
  from public.ai_credit_ledger l
  where l.tenant_id = p_tenant_id and l.month = v_month
    and l.bucket = 'included' and l.entry_type in ('usage', 'refund');

  select count(*) into v_total_entries
  from public.ai_credit_ledger l
  where l.tenant_id = p_tenant_id;

  v_limit := p_limit;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id,
    'entryType', e.entry_type,
    'bucket', e.bucket,
    'creditsDelta', e.credits_delta,
    'month', e.month,
    'task', e.task,
    'referenceId', e.reference_id,
    'reason', e.reason,
    'actorId', e.actor_id,
    'createdAt', e.created_at,
    'expiresAt', e.expires_at
  ) order by e.created_at desc, e.id desc), '[]'::jsonb)
  into v_entries
  from (
    select l.id, l.entry_type, l.bucket, l.credits_delta, l.month, l.task,
      l.reference_id, l.reason, l.actor_id, l.created_at, l.expires_at
    from public.ai_credit_ledger l
    where l.tenant_id = p_tenant_id
    order by l.created_at desc, l.id desc
    limit v_limit
  ) e;

  if v_included is null then
    v_remaining := null;
  else
    v_remaining := greatest(0, v_included::bigint - v_used);
  end if;

  return jsonb_build_object(
    'available', true,
    'subscriptionAvailable', v_has_subscription,
    'entitlementActive', v_entitlement_active,
    'subscription', case when v_has_subscription then jsonb_build_object(
      'status', v_subscription.status,
      'planVersionId', v_subscription.plan_version_id,
      'billingInterval', v_subscription.billing_interval,
      'trialUsed', v_subscription.trial_used,
      'trialStartedAt', v_subscription.trial_started_at,
      'trialEndsAt', v_subscription.trial_ends_at,
      'currentPeriodStart', v_subscription.current_period_start,
      'currentPeriodEnd', v_subscription.current_period_end,
      'graceEndsAt', v_subscription.grace_ends_at,
      'cancelAtPeriodEnd', v_subscription.cancel_at_period_end,
      'cancelledAt', v_subscription.cancelled_at,
      'revision', v_subscription.revision
    ) else null end,
    'plan', case when v_has_plan then jsonb_build_object(
      'id', v_plan.plan_id,
      'name', v_plan_name,
      'status', v_plan_status,
      'version', v_plan.version,
      'currency', v_plan.currency,
      'monthlyPricePaise', v_plan.monthly_price_paise,
      'annualPricePaise', v_plan.annual_price_paise,
      'includedAiCredits', v_plan.included_ai_credits,
      'trialDays', v_plan.trial_days,
      'entitlements', v_plan.entitlements
    ) else null end,
    'aiCredits', jsonb_build_object(
      'month', v_month,
      'includedCredits', v_included,
      'usedCredits', v_used,
      'remainingIncludedCredits', v_remaining,
      'byTask', v_by_task,
      'updatedAt', v_updated_at,
      'bucketBalances', v_bucket_balances,
      'enforcementEnabled', v_enforcement
    ),
    'entries', v_entries,
    'totalEntries', v_total_entries
  );
end;
$$;

revoke all on function public.recruitos_billing_read(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.recruitos_billing_read(uuid, text, integer) to service_role;
comment on function public.recruitos_billing_read(uuid, text, integer) is
  'Owner-only, tenant-locked read projection for plan-versioned entitlements and append-only AI credit ledger. Service role RPC only.';
