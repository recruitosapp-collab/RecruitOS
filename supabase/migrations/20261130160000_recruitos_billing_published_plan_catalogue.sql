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
    if new.status = 'retired' and new.retired_at is null then
      new.retired_at := statement_timestamp();
    end if;
    return new;
  end if;

  if new.status = 'published' and (
    new.published_at is null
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
      p.name,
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
      and pv.published_at is not null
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
