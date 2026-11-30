-- RecruitOS tenant-owner billing read and immutable published plan catalogue projection.
-- Draft only. Apply after the subscription, entitlement and billing-read migrations in disposable PostgreSQL.
-- No plan rows, prices, credit quantities or commercial approvals are seeded here.

do $migration$
begin
  if pg_catalog.to_regclass('public.plans') is null
    or pg_catalog.to_regclass('public.plan_versions') is null
    or pg_catalog.to_regprocedure('public.recruitos_assert_subscription_owner(uuid,text)') is null then
    raise exception 'Apply RecruitOS plan, subscription and owner-authorization migrations before billing catalogue projection';
  end if;
end;
$migration$;

alter table public.plan_versions
  add column if not exists display_name text,
  add column if not exists is_public boolean not null default false,
  add column if not exists signup_enabled boolean not null default false,
  add column if not exists published_at timestamptz,
  add column if not exists published_by text,
  add column if not exists publication_reason text,
  add column if not exists retired_at timestamptz;

create index if not exists plan_versions_public_catalogue_idx
  on public.plan_versions (plan_id, version desc, effective_at desc)
  where status = 'published' and is_public = true and published_at is not null;

create or replace function public.recruitos_guard_published_plan_version()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $function$
begin
  if tg_op = 'DELETE' then
    if old.status in ('published', 'retired') then
      raise exception 'Published RecruitOS plan versions are immutable' using errcode = '23514';
    end if;
    return old;
  end if;

  if old.status in ('published', 'retired') then
    if (pg_catalog.to_jsonb(new) - 'status' - 'retired_at')
      is distinct from (pg_catalog.to_jsonb(old) - 'status' - 'retired_at') then
      raise exception 'Published RecruitOS plan-version terms are immutable' using errcode = '23514';
    end if;
    if old.status = 'retired' and new.status <> 'retired' then
      raise exception 'Retired RecruitOS plan versions cannot be reactivated' using errcode = '23514';
    end if;
    if old.status = 'published' and new.status not in ('published', 'retired') then
      raise exception 'Published RecruitOS plan versions cannot return to draft' using errcode = '23514';
    end if;
    if old.status = 'retired' and new.retired_at is distinct from old.retired_at then
      raise exception 'Retired RecruitOS plan-version metadata is immutable' using errcode = '23514';
    end if;
    if old.status = 'published' and new.status = 'published' and new.retired_at is distinct from old.retired_at then
      raise exception 'Published RecruitOS plan-version retirement metadata is immutable' using errcode = '23514';
    end if;
    if new.status = 'published' and new.retired_at is not null then
      raise exception 'Published RecruitOS plan versions cannot carry retirement metadata' using errcode = '23514';
    end if;
    if new.status = 'retired' and new.retired_at is null then
      new.retired_at := statement_timestamp();
    end if;
    return new;
  end if;

  if new.status = 'published' and (
    new.display_name is null or length(pg_catalog.btrim(new.display_name)) not between 2 and 120
    or new.published_at is null
    or new.published_by is null
    or length(pg_catalog.btrim(new.published_by)) not between 3 and 320
    or new.publication_reason is null
    or length(pg_catalog.btrim(new.publication_reason)) not between 3 and 500
  ) then
    raise exception 'Publishing a RecruitOS plan version requires timestamp, actor and audit reason' using errcode = '23514';
  end if;

  if new.status = 'draft' and (
    new.published_at is not null or new.published_by is not null or new.publication_reason is not null
  ) then
    raise exception 'Draft RecruitOS plan versions cannot carry publication metadata' using errcode = '23514';
  end if;

  return new;
end;
$function$;

revoke all on function public.recruitos_guard_published_plan_version() from public, anon, authenticated, service_role;
drop trigger if exists plan_versions_immutable_guard on public.plan_versions;
create trigger plan_versions_immutable_guard
before update or delete on public.plan_versions
for each row execute function public.recruitos_guard_published_plan_version();

create or replace function public.recruitos_billing_plan_catalogue_read(
  p_tenant_id uuid,
  p_actor_id text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_now timestamptz := statement_timestamp();
  v_plans jsonb := '[]'::jsonb;
  v_version integer := 0;
begin
  if p_tenant_id is null or p_actor_id is null
    or length(pg_catalog.btrim(p_actor_id)) not between 1 and 128 then
    raise exception 'Invalid RecruitOS billing catalogue read request' using errcode = '22023';
  end if;

  -- Keep the published catalogue read consistent with tenant billing writers.
  perform pg_catalog.pg_advisory_xact_lock_shared(
    pg_catalog.hashtext('ai-credit-ledger:' || p_tenant_id::text)
  );
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);

  with current_public_versions as (
    select distinct on (pv.plan_id)
      p.id as plan_id,
      pv.display_name as name,
      pv.id as version_id,
      pv.version,
      pv.currency,
      pv.monthly_price_paise,
      pv.annual_price_paise,
      pv.included_ai_credits,
      pv.trial_days,
      pv.entitlements,
      pv.signup_enabled,
      pv.effective_at
    from public.plan_versions pv
    join public.plans p on p.id = pv.plan_id
    where p.status = 'active'
      and pv.status = 'published'
      and pv.is_public = true
      and length(pg_catalog.btrim(pv.display_name)) between 2 and 120
      and pv.published_at is not null
      and length(pg_catalog.btrim(pv.published_by)) between 3 and 320
      and length(pg_catalog.btrim(pv.publication_reason)) between 3 and 500
      and pv.published_at <= v_now
      and pv.effective_at <= v_now
    order by pv.plan_id, pv.version desc, pv.effective_at desc, pv.published_at desc, pv.id desc
  )
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'id', c.plan_id,
      'name', c.name,
      'versionId', c.version_id,
      'version', c.version,
      'currency', c.currency,
      'monthlyPricePaise', c.monthly_price_paise,
      'annualPricePaise', c.annual_price_paise,
      'includedAiCredits', c.included_ai_credits,
      'trialDays', c.trial_days,
      'limits', coalesce(c.entitlements -> 'limits', '{}'::jsonb),
      'features', coalesce(c.entitlements -> 'features', '{}'::jsonb),
      'signupEnabled', c.signup_enabled,
      'effectiveAt', c.effective_at
    ) order by c.plan_id), '[]'::jsonb),
    coalesce(max(c.version), 0)
  into v_plans, v_version
  from current_public_versions c;

  return jsonb_build_object(
    'available', true,
    'draft', pg_catalog.jsonb_array_length(v_plans) = 0,
    'version', v_version,
    'publicPlans', v_plans
  );
end;
$function$;

revoke all on function public.recruitos_billing_plan_catalogue_read(uuid, text) from public, anon, authenticated;
grant execute on function public.recruitos_billing_plan_catalogue_read(uuid, text) to service_role;

comment on column public.plan_versions.display_name is
  'Versioned public plan display name; captured with the immutable commercial plan version.';
comment on column public.plan_versions.is_public is
  'Whether this immutable plan version may be displayed in the tenant-owner billing catalogue; defaults false.';
comment on column public.plan_versions.signup_enabled is
  'Whether this published plan version may be selected for new signup/checkout; defaults false.';
comment on column public.plan_versions.published_at is
  'Publication timestamp required before a plan version is exposed by the billing catalogue.';
comment on column public.plan_versions.published_by is
  'Platform-admin actor recorded for plan-version publication; never a secret.';
comment on column public.plan_versions.publication_reason is
  'Required audit reason for plan-version publication.';
comment on function public.recruitos_billing_plan_catalogue_read(uuid, text) is
  'Tenant-owner-authorized read of active, public, effective immutable plan versions. Draft and private versions are never returned; no commercial values are seeded.';


-- Enforce publication visibility and signup policy at the mutation boundary too.
-- A hidden or non-signup plan must not become purchasable by bypassing the read API.
create or replace function public.recruitos_subscription_start_trial(
  p_tenant_id uuid, p_actor_id text, p_plan_version_id uuid, p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_plan public.plan_versions%rowtype; v_subscription public.subscriptions%rowtype; v_event public.subscription_events%rowtype;
  v_existing boolean := false; v_start timestamptz := statement_timestamp(); v_end timestamptz; v_old_status text;
begin
  if p_tenant_id is null or p_plan_version_id is null or p_idempotency_key is null
    or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,122}$' then
    raise exception 'Invalid trial request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_event from public.subscription_events e
    where e.tenant_id = p_tenant_id and e.idempotency_key = 'trial:' || p_idempotency_key;
  if found then
    if v_event.event_type <> 'trial_started' or v_event.actor_id <> p_actor_id
      or v_event.plan_version_id <> p_plan_version_id then
      raise exception 'Trial idempotency key conflict' using errcode = '23505';
    end if;
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'status', v_event.to_status,
      'trialEndsAt', v_event.metadata ->> 'trialEndsAt',
      'revision', (v_event.metadata ->> 'subscriptionRevision')::bigint);
  end if;
  select pv.* into v_plan from public.plan_versions pv join public.plans p on p.id = pv.plan_id
    where pv.id = p_plan_version_id and pv.status = 'published' and pv.is_public = true
      and pv.signup_enabled = true and pv.published_at is not null
      and length(pg_catalog.btrim(pv.display_name)) between 2 and 120
      and length(pg_catalog.btrim(pv.published_by)) between 3 and 320
      and length(pg_catalog.btrim(pv.publication_reason)) between 3 and 500
      and pv.published_at <= v_start
      and p.status = 'active' and pv.effective_at <= v_start and pv.trial_days between 1 and 30;
  if not found then raise exception 'Published signup-enabled trial plan is unavailable' using errcode = 'P0002'; end if;
  v_end := v_start + make_interval(days => v_plan.trial_days);
  select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
  v_existing := found;
  if v_existing and (v_subscription.trial_used or v_subscription.status not in ('free','cancelled','expired')
      or v_subscription.provider_subscription_id is not null) then
    raise exception 'Trial is already used or subscription is not eligible' using errcode = '23514';
  end if;
  v_old_status := case when v_existing then v_subscription.status else null end;
  if v_existing then
    update public.subscriptions set plan_version_id = p_plan_version_id, status = 'trialing',
      billing_interval = null, trial_used = true, trial_started_at = v_start, trial_ends_at = v_end,
      current_period_start = null, current_period_end = null, grace_ends_at = null,
      cancel_at_period_end = false, cancelled_at = null, provider = null,
      provider_customer_id = null, provider_subscription_id = null
    where tenant_id = p_tenant_id returning * into v_subscription;
  else
    insert into public.subscriptions (tenant_id, plan_version_id, status, trial_used, trial_started_at, trial_ends_at)
    values (p_tenant_id, p_plan_version_id, 'trialing', true, v_start, v_end)
    returning * into v_subscription;
  end if;
  insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status, plan_version_id, idempotency_key, metadata)
  values (p_tenant_id, p_actor_id, 'trial_started', v_old_status,
    'trialing', p_plan_version_id, 'trial:' || p_idempotency_key,
    jsonb_build_object('trialDays', v_plan.trial_days, 'trialEndsAt', v_subscription.trial_ends_at,
      'subscriptionRevision', v_subscription.revision));
  return jsonb_build_object('ok', true, 'duplicate', false, 'status', v_subscription.status,
    'trialEndsAt', v_subscription.trial_ends_at, 'revision', v_subscription.revision);
end;
$$;

create or replace function public.recruitos_subscription_switch_free(
  p_tenant_id uuid, p_actor_id text, p_free_plan_version_id uuid, p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_plan public.plan_versions%rowtype; v_subscription public.subscriptions%rowtype;
  v_event public.subscription_events%rowtype; v_existing boolean := false; v_old_status text;
  v_key text;
begin
  if p_tenant_id is null or p_free_plan_version_id is null or p_idempotency_key is null
    or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,122}$' then
    raise exception 'Invalid free-plan transition' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  v_key := 'free:' || p_idempotency_key;
  select * into v_event from public.subscription_events e where e.tenant_id = p_tenant_id and e.idempotency_key = v_key;
  if found then
    if v_event.event_type <> 'downgraded' or v_event.actor_id <> p_actor_id or v_event.plan_version_id <> p_free_plan_version_id then
      raise exception 'Free-plan idempotency conflict' using errcode = '23505';
    end if;
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'status', v_event.to_status,
      'revision', (v_event.metadata ->> 'subscriptionRevision')::bigint);
  end if;
  select pv.* into v_plan from public.plan_versions pv join public.plans p on p.id = pv.plan_id
    where pv.id = p_free_plan_version_id and pv.status = 'published' and pv.is_public = true
      and pv.published_at is not null
      and length(pg_catalog.btrim(pv.display_name)) between 2 and 120
      and length(pg_catalog.btrim(pv.published_by)) between 3 and 320
      and length(pg_catalog.btrim(pv.publication_reason)) between 3 and 500
      and pv.published_at <= statement_timestamp()
      and p.status = 'active' and pv.effective_at <= statement_timestamp()
      and coalesce(pv.monthly_price_paise,0) = 0 and coalesce(pv.annual_price_paise,0) = 0;
  if not found then raise exception 'Published zero-price public Free plan version is unavailable' using errcode = 'P0002'; end if;
  select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
  v_existing := found;
  if v_existing then
    v_old_status := v_subscription.status;
    if v_subscription.status in ('past_due','grace_period')
      and (v_subscription.grace_ends_at is null or v_subscription.grace_ends_at > statement_timestamp()) then
      raise exception 'Grace period has not ended; downgrade is not yet eligible' using errcode = '23514';
    end if;
    if v_subscription.status = 'active'
      and (v_subscription.current_period_start is null or v_subscription.current_period_end is null or v_subscription.current_period_end > statement_timestamp()) then
      raise exception 'Paid subscription period is still active' using errcode = '23514';
    end if;
    update public.subscriptions set plan_version_id = p_free_plan_version_id, status = 'free',
      billing_interval = null, trial_started_at = null, trial_ends_at = null,
      current_period_start = null, current_period_end = null, grace_ends_at = null,
      cancel_at_period_end = false, cancelled_at = null, provider = null,
      provider_customer_id = null, provider_subscription_id = null
      where tenant_id = p_tenant_id returning * into v_subscription;
  else
    v_old_status := null;
    insert into public.subscriptions (tenant_id, plan_version_id, status)
      values (p_tenant_id, p_free_plan_version_id, 'free') returning * into v_subscription;
  end if;
  insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
    plan_version_id, idempotency_key, metadata)
  values (p_tenant_id, p_actor_id, 'downgraded', v_old_status, 'free',
    p_free_plan_version_id, v_key,
    jsonb_build_object('subscriptionRevision', v_subscription.revision, 'source', 'owner_request'));
  return jsonb_build_object('ok', true, 'duplicate', false, 'status', v_subscription.status, 'revision', v_subscription.revision);
end;
$$;

create or replace function public.recruitos_cashfree_create_order_intent(
  p_tenant_id uuid, p_actor_id text, p_plan_version_id uuid, p_billing_interval text, p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_plan public.plan_versions%rowtype; v_amount bigint; v_existing public.cashfree_order_intents%rowtype;
  v_order_id text;
begin
  if p_tenant_id is null or p_plan_version_id is null or p_billing_interval is null or p_billing_interval not in ('monthly','annual')
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' then
    raise exception 'Invalid Cashfree order intent' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_existing from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.idempotency_key = p_idempotency_key for update;
  if found then
    if v_existing.actor_id <> p_actor_id or v_existing.plan_version_id <> p_plan_version_id
      or v_existing.billing_interval <> p_billing_interval then
      raise exception 'Cashfree order idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('ok', true, 'duplicate', true, 'orderId', v_existing.order_id,
      'amountPaise', v_existing.amount_paise, 'currency', v_existing.currency, 'status', v_existing.status);
  end if;
  select pv.* into v_plan from public.plan_versions pv join public.plans p on p.id = pv.plan_id
    where pv.id = p_plan_version_id and pv.status = 'published' and pv.is_public = true
      and pv.signup_enabled = true and pv.published_at is not null
      and length(pg_catalog.btrim(pv.display_name)) between 2 and 120
      and length(pg_catalog.btrim(pv.published_by)) between 3 and 320
      and length(pg_catalog.btrim(pv.publication_reason)) between 3 and 500
      and pv.published_at <= statement_timestamp() and p.status = 'active'
      and pv.effective_at <= statement_timestamp();
  if not found then raise exception 'Published signup-enabled plan version is unavailable' using errcode = 'P0002'; end if;
  v_amount := case when p_billing_interval = 'monthly' then v_plan.monthly_price_paise else v_plan.annual_price_paise end;
  if v_amount is null or v_amount <= 0 or v_amount > 1000000000 then
    raise exception 'Plan price is not configured for this billing interval' using errcode = '23514';
  end if;
  v_order_id := 'rco_' || gen_random_uuid()::text;
  insert into public.cashfree_order_intents (tenant_id, actor_id, order_id, plan_version_id, billing_interval, amount_paise, idempotency_key)
  values (p_tenant_id, p_actor_id, v_order_id, p_plan_version_id, p_billing_interval, v_amount, p_idempotency_key)
  returning * into v_existing;
  return jsonb_build_object('ok', true, 'duplicate', false, 'orderId', v_existing.order_id,
    'amountPaise', v_existing.amount_paise, 'currency', v_existing.currency, 'status', v_existing.status);
end;
$$;
