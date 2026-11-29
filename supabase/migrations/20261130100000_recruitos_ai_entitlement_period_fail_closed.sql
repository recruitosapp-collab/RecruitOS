begin;

create or replace function public.recruitos_get_ai_credit_snapshot(p_tenant_id uuid, p_actor_id text, p_generation_id uuid, p_month text)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare
  v_subscription public.subscriptions%rowtype; v_plan public.plan_versions%rowtype;
  v_snapshot public.ai_credit_entitlement_snapshots%rowtype;
  v_prior_usage integer := 0; v_legacy_usage integer := 0; v_month_end timestamptz;
begin
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
    or p_generation_id is null or p_month is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
    or p_month <> to_char(statement_timestamp() at time zone 'UTC', 'YYYY-MM') then
    raise exception 'Invalid AI entitlement snapshot request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  if not exists (select 1 from public.workspace_memberships m where m.tenant_id = p_tenant_id and m.user_id = p_actor_id and m.status = 'active') then
    raise exception 'Active tenant membership is required' using errcode = '42501';
  end if;
  select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for share;
  if not found then return jsonb_build_object('available', false, 'reason', 'SUBSCRIPTION_NOT_PROVISIONED'); end if;
  if v_subscription.status not in ('free','trialing','active','past_due','grace_period')
    or (v_subscription.status = 'trialing' and (v_subscription.trial_started_at is null or v_subscription.trial_started_at > statement_timestamp() or v_subscription.trial_ends_at is null or v_subscription.trial_ends_at <= statement_timestamp()))
    or (v_subscription.status in ('past_due','grace_period') and (v_subscription.grace_ends_at is null or v_subscription.grace_ends_at <= statement_timestamp()))
    or (v_subscription.status = 'active' and (v_subscription.current_period_start is null or v_subscription.current_period_start > statement_timestamp() or v_subscription.current_period_end is null or v_subscription.current_period_end <= statement_timestamp())) then
    return jsonb_build_object('available', false, 'reason', 'SUBSCRIPTION_NOT_ENTITLED');
  end if;
  select * into v_plan from public.plan_versions pv where pv.id = v_subscription.plan_version_id
    and pv.status in ('published','retired') and pv.effective_at <= statement_timestamp();
  if not found then return jsonb_build_object('available', false, 'reason', 'PLAN_VERSION_NOT_PUBLISHED'); end if;
  select case
    when coalesce(ws.payload #>> array['billing','aiUsageMonthly',p_month,'creditsUsed'], '') ~ '^(0|[1-9][0-9]{0,6})$'
      then (ws.payload #>> array['billing','aiUsageMonthly',p_month,'creditsUsed'])::integer else 0 end
  into v_legacy_usage from public.workspace_stores ws where ws.tenant_id = p_tenant_id and ws.store_key = 'settings';
  v_legacy_usage := coalesce(v_legacy_usage, 0);
  select coalesce(greatest(0, -sum(l.credits_delta)), 0)::integer into v_prior_usage
  from public.ai_credit_ledger l where l.tenant_id = p_tenant_id and l.month = p_month and l.entry_type = 'usage' and l.bucket = 'included';
  v_month_end := ((to_date(p_month || '-01', 'YYYY-MM-DD') + interval '1 month')::timestamp at time zone 'UTC');
  insert into public.ai_credit_entitlement_snapshots
    (tenant_id, actor_id, month, subscription_revision, plan_version_id, plan_id, plan_version, included_credits, prior_usage_credits, enforcement_enabled, expires_at)
  values (p_tenant_id, p_actor_id, p_month, v_subscription.revision, v_plan.id, v_plan.plan_id, v_plan.version,
    v_plan.included_ai_credits, greatest(v_prior_usage, v_legacy_usage), v_plan.enforcement_enabled, v_month_end)
  on conflict (tenant_id, actor_id, month, subscription_revision) do nothing;
  select * into v_snapshot from public.ai_credit_entitlement_snapshots s
  where s.tenant_id = p_tenant_id and s.actor_id = p_actor_id and s.month = p_month and s.subscription_revision = v_subscription.revision;
  return jsonb_build_object('available', true, 'snapshotId', v_snapshot.id, 'planId', v_snapshot.plan_id,
    'planVersion', v_snapshot.plan_id || ':' || v_snapshot.plan_version::text, 'includedCredits', v_snapshot.included_credits,
    'priorUsageCredits', v_snapshot.prior_usage_credits, 'enforcementEnabled', v_snapshot.enforcement_enabled);
end;
$$;

revoke all on function public.recruitos_get_ai_credit_snapshot(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.recruitos_get_ai_credit_snapshot(uuid,text,uuid,text) to service_role;

commit;
